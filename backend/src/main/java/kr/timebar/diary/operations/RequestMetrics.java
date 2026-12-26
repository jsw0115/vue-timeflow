// actuator가 재는 HTTP 요청 타이머를 관리자 모니터링 수치로 더한다.
package kr.timebar.diary.operations;

import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import java.util.Map;
import java.util.concurrent.TimeUnit;

public final class RequestMetrics {
    private RequestMetrics() {}

    /** 상태 확인과 채팅 실시간 연결(연결을 연 시간 전체가 재진다)은 뺀다. 경로를 모르는 요청(UNKNOWN)은 넣는다. */
    public static Map<String, Object> read(MeterRegistry registry) {
        long count = 0, serverErrors = 0, unavailable = 0;
        double totalMs = 0, maxMs = 0;
        for (Timer timer : registry.find("http.server.requests").timers()) {
            String uri = String.valueOf(timer.getId().getTag("uri")), status = String.valueOf(timer.getId().getTag("status"));
            if (uri.startsWith("/actuator") || uri.equals("/api/chat/events")) continue;
            long requests = timer.count();
            count += requests;
            if (status.startsWith("5")) serverErrors += requests;
            if (status.equals("503")) unavailable += requests;
            totalMs += timer.totalTime(TimeUnit.MILLISECONDS);
            maxMs = Math.max(maxMs, timer.max(TimeUnit.MILLISECONDS));
        }
        return Map.of("count", count, "serverErrors", serverErrors, "unavailable", unavailable,
                "averageMs", count == 0 ? 0L : Math.round(totalMs / count), "maxMs", Math.round(maxMs));
    }
}
