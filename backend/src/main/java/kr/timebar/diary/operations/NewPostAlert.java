// 새 커뮤니티·선배 글의 개수만 Discord 웹훅으로 알린다(§6-2). 웹훅 주소는 비밀값이라 로그에 남기지 않는다.
package kr.timebar.diary.operations;

import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureType;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

@Component
public class NewPostAlert {
    /** 웹훅에 본문을 보내고 응답 상태 코드를 돌려준다. */
    interface Sender { int send(URI target, String body) throws IOException, InterruptedException; }

    private static final Logger LOGGER = LoggerFactory.getLogger(NewPostAlert.class);
    private static final Duration TIMEOUT = Duration.ofSeconds(10);
    /** community 글의 created_at은 Instant 문자열이라 Z 없이 초까지 적어 글자로 견준다. */
    private static final DateTimeFormatter SECONDS = DateTimeFormatter.ofPattern("uuuu-MM-dd'T'HH:mm:ss");
    private static final String ID = "new-post-alert";
    // 리다이렉트는 따라가지 않는다
    private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(TIMEOUT).followRedirects(HttpClient.Redirect.NEVER).build();

    private final FeatureStore store;
    private final JdbcTemplate jdbc;
    private final URI target;
    private final Sender sender;
    private final Clock clock;

    @Autowired
    public NewPostAlert(FeatureStore store, JdbcTemplate jdbc, @Value("${app.alerts.discord-webhook-url:}") String url) {
        this(store, jdbc, url, NewPostAlert::post, Clock.systemUTC());
    }

    NewPostAlert(FeatureStore store, JdbcTemplate jdbc, String url, Sender sender, Clock clock) {
        this.store = store;
        this.jdbc = jdbc;
        this.target = httpsOrNull(url.strip());
        this.sender = sender;
        this.clock = clock;
        if (target == null && !url.isBlank()) LOGGER.warn("새 글 알림 주소가 https 주소가 아니라 보내지 않습니다.");
    }

    private static URI httpsOrNull(String url) {
        try {
            var uri = URI.create(url);
            return "https".equalsIgnoreCase(uri.getScheme()) && uri.getHost() != null ? uri : null;
        } catch (IllegalArgumentException e) { return null; } // 메시지에 주소가 담겨 남기지 않는다
    }

    /** 전송이 다른 정기 작업을 붙잡지 않도록 따로 돌린다. */
    @Scheduled(fixedDelay = 5, timeUnit = TimeUnit.MINUTES)
    void tick() {
        CompletableFuture.runAsync(this::check).exceptionally(e -> { LOGGER.warn("새 글 알림을 확인하지 못했습니다. {}", e.getCause().getClass().getSimpleName()); return null; }); // runAsync는 원인을 감싸서 준다
    }

    /** 지난 기준 시각부터 1분 전까지의 새 글을 센다. 보내기에 성공했거나 셀 글이 없을 때만 기준 시각을 옮긴다. */
    void check() {
        if (target == null) return;
        String until = LocalDateTime.ofInstant(clock.instant().minus(1, ChronoUnit.MINUTES), ZoneOffset.UTC).format(SECONDS);
        var state = store.optional(FeatureStore.SYSTEM, FeatureType.SETTING, ID);
        if (state.isEmpty()) {
            store.create(FeatureStore.SYSTEM, FeatureType.SETTING, ID, Map.of("since", until));
            return;
        }
        String since = state.get().get("since").toString();
        long community = store.countCreated(FeatureType.POST, since, until);
        long mentor = jdbc.queryForObject("SELECT COUNT(*) FROM mentor_post WHERE kind IN ('TIP','QUESTION') AND status <> 'DELETED' AND created_at >= ? AND created_at < ?",
                Long.class, LocalDateTime.parse(since), LocalDateTime.parse(until));
        if (community + mentor > 0 && !delivered(community, mentor)) return;
        store.replace(FeatureStore.SYSTEM, FeatureType.SETTING, ID, ((Number) state.get().get("version")).longValue(), Map.of("since", until));
    }

    private boolean delivered(long community, long mentor) {
        // 숫자만 끼워 넣어 JSON 이스케이프가 필요 없다
        String body = "{\"content\":\"[Timebar Diary] 새 글 %d건(커뮤니티 %d, 선배 %d). 관리자 화면에서 확인해 주세요.\"}".formatted(community + mentor, community, mentor);
        try {
            int status = sender.send(target, body);
            if (status / 100 == 2) return true;
            LOGGER.warn("새 글 알림을 보내지 못했습니다. 응답 {}", status);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (IOException | RuntimeException e) {
            LOGGER.warn("새 글 알림을 보내지 못했습니다. {}", e.getClass().getSimpleName()); // 메시지에 주소가 담길 수 있다
        }
        return false;
    }

    private static int post(URI target, String body) throws IOException, InterruptedException {
        var request = HttpRequest.newBuilder(target).timeout(TIMEOUT).header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body)).build();
        return HTTP.send(request, HttpResponse.BodyHandlers.discarding()).statusCode();
    }
}
