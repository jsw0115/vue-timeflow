// 한국 공휴일 목록. 넣어 둔 2025~2027 목록(holidays-kr, MIT)에서 시작해 시작할 때와 하루 한 번 올해·내년을 다시 받는다(업무일지 설계 4-4).
package kr.timebar.diary.work;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import kr.timebar.diary.records.DayPolicy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.NavigableMap;
import java.util.TreeMap;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.function.IntFunction;

@Component
public class HolidayCalendar {
    public record Holiday(String date, String name) { }

    private static final Logger LOGGER = LoggerFactory.getLogger(HolidayCalendar.class);
    /** 받는 곳은 고정이고 보내는 것은 연도뿐이다. */
    private static final String SOURCE = "https://holidays.hyunbin.page/%d.json";
    private static final int FIRST_BUNDLED = 2025, LAST_BUNDLED = 2027, MAX_BYTES = 100 * 1024, MIN_DAYS = 10, MAX_DAYS = 40;
    private static final Duration TIMEOUT = Duration.ofSeconds(5);

    private final ObjectMapper mapper;
    private final boolean refresh;
    private final IntFunction<String> fetch;
    private final Clock clock;
    /** 받은 값은 메모리에만 둔다. 연도 하나를 통째로 바꾼다. */
    private final Map<Integer, NavigableMap<LocalDate, String>> held = new ConcurrentHashMap<>();

    @Autowired
    public HolidayCalendar(ObjectMapper mapper, @Value("${app.holidays.refresh:true}") boolean refresh) {
        this(mapper, refresh, year -> download(URI.create(SOURCE.formatted(year))), Clock.system(DayPolicy.DEFAULT_ZONE));
    }

    HolidayCalendar(ObjectMapper mapper, boolean refresh, IntFunction<String> fetch, Clock clock) {
        this.mapper = mapper;
        this.refresh = refresh;
        this.fetch = fetch;
        this.clock = clock;
        for (int year = FIRST_BUNDLED; year <= LAST_BUNDLED; year++) {
            try (var in = new ClassPathResource("holidays/" + year + ".json").getInputStream()) {
                held.put(year, parse(year, new String(in.readAllBytes(), StandardCharsets.UTF_8)));
            } catch (IOException e) { throw new UncheckedIOException("공휴일 목록을 읽을 수 없습니다. " + year, e); }
        }
    }

    public List<Holiday> between(LocalDate from, LocalDate to) {
        var result = new ArrayList<Holiday>();
        for (int year = from.getYear(); year <= to.getYear(); year++) {
            var days = held.get(year);
            if (days != null) days.subMap(from, true, to, true).forEach((date, name) -> result.add(new Holiday(date.toString(), name)));
        }
        return result;
    }

    /** 자료가 있는 연도. 여기에 없는 연도는 화면이 "공휴일 자료 없음"을 보인다. */
    public List<Integer> years() { return held.keySet().stream().sorted().toList(); }

    /** 다른 정기 작업(채팅 발행 등)을 붙잡지 않도록 따로 돌린다. 첫 실행은 시작 직후다. */
    @Scheduled(fixedRate = 24, timeUnit = TimeUnit.HOURS)
    void daily() { CompletableFuture.runAsync(this::refresh); }

    /** 올해와 내년을 다시 받는다. 받지 못하거나 형식이 다르면 있던 값을 그대로 쓴다. */
    public void refresh() {
        if (!refresh) return;
        int thisYear = LocalDate.now(clock).getYear();
        for (int year = thisYear; year <= thisYear + 1; year++) {
            try {
                held.put(year, parse(year, fetch.apply(year)));
                LOGGER.info("공휴일 {}년 목록을 받았습니다. {}건", year, held.get(year).size());
            } catch (IOException | RuntimeException e) {
                LOGGER.warn("공휴일 {}년 목록을 받지 못해 있던 값을 씁니다. {}", year, e.toString().replaceAll("\\s+", " "));
            }
        }
    }

    /** 그 연도의 날짜 키와 이름 문자열 배열 10~40건만 받는다. */
    private NavigableMap<LocalDate, String> parse(int year, String text) throws IOException {
        JsonNode root = mapper.readTree(text);
        if (!root.isObject() || root.size() < MIN_DAYS || root.size() > MAX_DAYS) throw new IllegalArgumentException("형식");
        var result = new TreeMap<LocalDate, String>();
        for (var entry : root.properties()) {
            LocalDate date = LocalDate.parse(entry.getKey());
            if (date.getYear() != year || !entry.getValue().isArray() || entry.getValue().isEmpty()) throw new IllegalArgumentException("형식");
            var names = new ArrayList<String>();
            for (JsonNode name : entry.getValue()) {
                if (!name.isTextual() || name.asText().isBlank()) throw new IllegalArgumentException("형식");
                names.add(name.asText());
            }
            result.put(date, String.join(", ", names));
        }
        return result;
    }

    /** 200 응답만, 100 KiB까지, 본문을 포함해 5초 안에 받는다. 다른 주소로 넘기는 응답은 따라가지 않는다. */
    static String download(URI uri) { return download(uri, TIMEOUT); }

    /** 시험이 5초를 기다리지 않도록 제한 시간만 따로 받는다. */
    static String download(URI uri, Duration timeout) {
        var body = new ByteArrayOutputStream();
        var request = HttpRequest.newBuilder(uri).build();
        var exchange = HttpClient.newHttpClient().sendAsync(request, HttpResponse.BodyHandlers.ofByteArrayConsumer(chunk -> chunk.ifPresent(bytes -> {
            if (body.size() + bytes.length > MAX_BYTES) throw new IllegalStateException("응답이 너무 큽니다.");
            body.write(bytes, 0, bytes.length);
        })));
        try {
            int status = exchange.get(timeout.toMillis(), TimeUnit.MILLISECONDS).statusCode();
            if (status != 200) throw new IllegalStateException("응답 " + status);
            return body.toString(StandardCharsets.UTF_8);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(e);
        } catch (ExecutionException | TimeoutException e) {
            throw new IllegalStateException(e);
        } finally {
            exchange.cancel(true);
        }
    }
}
