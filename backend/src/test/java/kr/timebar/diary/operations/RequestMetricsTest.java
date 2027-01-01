// 요청 타이머를 관리자 수치로 더할 때 무엇을 넣고 빼는지 검증한다.
package kr.timebar.diary.operations;

import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.Test;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import static org.junit.jupiter.api.Assertions.assertEquals;

class RequestMetricsTest {
    /** application.yml의 구간과 같다. 마지막 1시간은 최근 창의 전체 건수를 얻는 칸이다. */
    private static final Duration[] EDGES = Stream.of(10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10_000, 3_600_000).map(Duration::ofMillis).toArray(Duration[]::new);
    private final MeterRegistry registry = new SimpleMeterRegistry();

    private void request(String uri, int status, int millis) {
        Timer.builder("http.server.requests").tag("uri", uri).tag("status", String.valueOf(status)).register(registry).record(Duration.ofMillis(millis));
    }

    private static Map<String, Object> figures(long count, long serverErrors, long unavailable, long averageMs, long maxMs) {
        return Map.of("count", count, "serverErrors", serverErrors, "unavailable", unavailable, "averageMs", averageMs, "maxMs", maxMs,
                "recentCount", 0L, "medianMs", 0L, "p95Ms", 0L);
    }

    private void timed(String uri, Duration time, int times) {
        var timer = Timer.builder("http.server.requests").tag("uri", uri).tag("status", "200").serviceLevelObjectives(EDGES).register(registry);
        for (int i = 0; i < times; i++) timer.record(time);
    }

    private void assertRecent(long count, long median, long p95) {
        var figures = RequestMetrics.read(registry);
        assertEquals(List.of(count, median, p95), List.of(figures.get("recentCount"), figures.get("medianMs"), figures.get("p95Ms")));
    }

    @Test void sumsEveryRouteAndStatus() {
        request("/api/tasks", 200, 10);
        request("/api/tasks", 200, 20);
        request("/api/tasks/{id}", 404, 30);
        request("/api/events", 500, 101);
        // 평균 161 / 4 = 40.25
        assertEquals(figures(4, 1, 0, 40, 101), RequestMetrics.read(registry));
    }

    @Test void countsFailuresBeforeRouting() {
        request("UNKNOWN", 500, 7);
        assertEquals(figures(1, 1, 0, 7, 7), RequestMetrics.read(registry));
    }

    @Test void leavesOutHealthChecksAndTheChatStream() {
        request("/actuator/health", 503, 900);
        request("/actuator", 200, 900);
        request("/api/chat/events", 200, 1_800_000);
        request("/api/chat/rooms", 200, 5);
        assertEquals(figures(1, 0, 0, 5, 5), RequestMetrics.read(registry));
    }

    @Test void reports503Separately() {
        request("/api/insight/generate", 503, 2);
        request("/api/events", 500, 4);
        assertEquals(figures(2, 2, 1, 3, 4), RequestMetrics.read(registry));
    }

    @Test void allZeroWithoutRequests() {
        assertEquals(figures(0, 0, 0, 0, 0), RequestMetrics.read(registry));
    }

    @Test void medianAndP95CoverEveryRoute() {
        timed("/api/a", Duration.ofMillis(20), 10);
        timed("/api/b", Duration.ofMillis(80), 9);
        timed("/api/b", Duration.ofMillis(400), 1);
        assertRecent(20, 25, 100);
        // 순위가 다음 구간으로 넘어간다. 그 구간의 경계 500보다 최댓값이 작아 최댓값이 나온다
        timed("/api/b", Duration.ofMillis(400), 1);
        assertRecent(21, 100, 400);
    }

    @Test void requestsShorterThanOneMillisecondAreNotZero() {
        timed("/api/a", Duration.ofNanos(400_000), 1);
        assertRecent(1, 1, 1);
    }

    @Test void theLastEdgeIsNeverShown() {
        timed("/api/a", Duration.ofSeconds(12), 1);
        assertRecent(1, 12_000, 12_000);
    }

    @Test void aRequestOnTheEdgeBelongsToThatRange() {
        timed("/api/a", Duration.ofMillis(10), 1);
        assertRecent(1, 10, 10);
    }

    @Test void recentFiguresLeaveOutTheSameRequests() {
        timed("/actuator/health", Duration.ofMillis(900), 5);
        timed("/api/chat/events", Duration.ofMillis(900), 5);
        timed("/api/a", Duration.ofMillis(20), 1);
        assertRecent(1, 20, 20);
    }
}
