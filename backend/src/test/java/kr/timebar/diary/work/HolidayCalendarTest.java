// 넣어 둔 공휴일 목록, 다시 받기의 형식 검사(실패하면 있던 값 유지), 받는 크기·상태 제한을 검증한다. 밖으로 요청하지 않는다.
package kr.timebar.diary.work;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeoutException;
import java.util.function.IntFunction;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;
import static org.junit.jupiter.api.Assertions.assertTrue;

class HolidayCalendarTest {
    private static final Clock NOW = Clock.fixed(Instant.parse("2026-12-23T00:00:00Z"), ZoneId.of("Asia/Seoul"));

    private static HolidayCalendar calendar(boolean refresh, IntFunction<String> fetch) { return new HolidayCalendar(new ObjectMapper(), refresh, fetch, NOW); }
    private static List<HolidayCalendar.Holiday> year(HolidayCalendar calendar, int year) { return calendar.between(LocalDate.of(year, 1, 1), LocalDate.of(year, 12, 31)); }
    /** year년 6월 1일부터 count일이 공휴일인 응답. */
    private static String response(int year, int count) {
        return IntStream.rangeClosed(1, count).mapToObj(day -> "\"%d-06-%02d\":[\"시험일\",\"겹친 날\"]".formatted(year, day)).collect(Collectors.joining(",", "{", "}"));
    }

    @Test void bundledListsCoverThreeYears() {
        var calendar = calendar(true, ignored -> { throw new IllegalStateException(); });
        assertEquals(List.of(2025, 2026, 2027), calendar.years());
        var dates = year(calendar, 2027).stream().map(HolidayCalendar.Holiday::date).toList();
        assertTrue(dates.containsAll(List.of("2027-05-03", "2027-07-19")), dates.toString());
        assertEquals(List.of(new HolidayCalendar.Holiday("2027-05-03", "대체공휴일(노동절)")), calendar.between(LocalDate.of(2027, 5, 3), LocalDate.of(2027, 5, 3)));
        assertEquals("어린이날, 부처님 오신 날", calendar.between(LocalDate.of(2025, 5, 5), LocalDate.of(2025, 5, 5)).get(0).name());
        assertEquals(List.of("2026-12-25", "2027-01-01"), calendar.between(LocalDate.of(2026, 12, 20), LocalDate.of(2027, 1, 10)).stream().map(HolidayCalendar.Holiday::date).toList());
        assertTrue(year(calendar, 2024).isEmpty());
    }

    @Test void badResponsesKeepTheListAlreadyHeld() {
        var before = year(calendar(true, ignored -> ""), 2027);
        assertFalse(before.isEmpty());
        for (String bad : List.of("<html><body>503</body></html>", "{}", "", "[]", "null", response(2026, 12), response(2027, 9), response(2027, 30).replace("[\"시험일\",\"겹친 날\"]", "[1]"),
                response(2027, 12).replace("\"2027-06-01\"", "\"6월 1일\""), response(2027, 12).replace("[\"시험일\",\"겹친 날\"]", "\"시험일\""))) {
            var calendar = calendar(true, ignored -> bad);
            calendar.refresh();
            assertEquals(before, year(calendar, 2027), bad);
        }
        var failing = calendar(true, ignored -> { throw new IllegalStateException("연결 실패"); });
        failing.refresh();
        assertEquals(before, year(failing, 2027));
    }

    @Test void goodResponsesReplaceThisYearAndNext() {
        var asked = new ArrayList<Integer>();
        var calendar = calendar(true, year -> { asked.add(year); return response(year, 12); });
        calendar.refresh();
        assertEquals(List.of(2026, 2027), asked);
        assertEquals(12, year(calendar, 2027).size());
        assertEquals(new HolidayCalendar.Holiday("2027-06-01", "시험일, 겹친 날"), year(calendar, 2027).get(0));
        assertEquals(List.of(2025, 2026, 2027), calendar.years());
    }

    @Test void switchedOffItNeverAsks() {
        var calendar = calendar(false, ignored -> { throw new AssertionError("받으면 안 된다"); });
        calendar.refresh();
        assertEquals(List.of(2025, 2026, 2027), calendar.years());
    }

    @Test void downloadTakesOnlySmallSuccessfulBodies() throws IOException {
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            String path = exchange.getRequestURI().getPath();
            byte[] body = path.equals("/big") ? "a".repeat(100 * 1024 + 1).getBytes(StandardCharsets.UTF_8) : "정상".getBytes(StandardCharsets.UTF_8);
            if (path.equals("/moved")) exchange.getResponseHeaders().add("Location", "/ok");
            exchange.sendResponseHeaders(path.equals("/moved") ? 302 : path.equals("/missing") ? 404 : 200, body.length);
            try (var out = exchange.getResponseBody()) { out.write(body); }
        });
        server.start();
        try {
            String base = "http://127.0.0.1:" + server.getAddress().getPort();
            assertEquals("정상", HolidayCalendar.download(URI.create(base + "/ok")));
            for (String path : List.of("/big", "/moved", "/missing")) assertThrows(RuntimeException.class, () -> HolidayCalendar.download(URI.create(base + path)), path);
        } finally { server.stop(0); }
    }

    /** 연결만 되고 답이 없거나, 200을 준 뒤 본문을 끝내지 않는 곳에 붙잡히지 않는다. */
    @Test void downloadGivesUpWhenTheAnswerStallsBeforeOrInsideTheBody() throws IOException {
        var release = new CountDownLatch(1);
        var workers = Executors.newCachedThreadPool();
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.setExecutor(workers);
        server.createContext("/", exchange -> {
            try (exchange) {
                if (exchange.getRequestURI().getPath().equals("/half")) {
                    exchange.sendResponseHeaders(200, 100);
                    exchange.getResponseBody().write('{');
                    exchange.getResponseBody().flush();
                }
                release.await();
            } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
        });
        server.start();
        try {
            for (String path : List.of("/half", "/silent")) {
                var uri = URI.create("http://127.0.0.1:" + server.getAddress().getPort() + path);
                var failure = assertTimeoutPreemptively(Duration.ofSeconds(4), () -> assertThrows(IllegalStateException.class, () -> HolidayCalendar.download(uri, Duration.ofMillis(500))), path);
                assertInstanceOf(TimeoutException.class, failure.getCause(), path);
            }
        } finally { release.countDown(); server.stop(0); workers.shutdownNow(); }
    }
}
