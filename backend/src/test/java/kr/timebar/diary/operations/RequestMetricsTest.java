// 요청 타이머를 관리자 수치로 더할 때 무엇을 넣고 빼는지 검증한다.
package kr.timebar.diary.operations;

import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.Test;
import java.time.Duration;
import java.util.Map;
import static org.junit.jupiter.api.Assertions.assertEquals;

class RequestMetricsTest {
    private final MeterRegistry registry = new SimpleMeterRegistry();

    private void request(String uri, int status, int millis) {
        Timer.builder("http.server.requests").tag("uri", uri).tag("status", String.valueOf(status)).register(registry).record(Duration.ofMillis(millis));
    }

    private static Map<String, Object> figures(long count, long serverErrors, long unavailable, long averageMs, long maxMs) {
        return Map.of("count", count, "serverErrors", serverErrors, "unavailable", unavailable, "averageMs", averageMs, "maxMs", maxMs);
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
}
