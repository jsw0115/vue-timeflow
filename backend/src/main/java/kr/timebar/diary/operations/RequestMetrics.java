// actuator가 재는 HTTP 요청 타이머를 관리자 모니터링 수치로 더한다.
package kr.timebar.diary.operations;

import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import java.util.Map;
import java.util.SortedMap;
import java.util.TreeMap;
import java.util.concurrent.TimeUnit;

public final class RequestMetrics {
    private RequestMetrics() {}

    /** 상태 확인과 채팅 실시간 연결(연결을 연 시간 전체가 재진다)은 뺀다. 경로를 모르는 요청(UNKNOWN)은 넣는다. */
    public static Map<String, Object> read(MeterRegistry registry) {
        long count = 0, serverErrors = 0, unavailable = 0;
        double totalMs = 0, maxMs = 0;
        var buckets = new TreeMap<Double, Double>();
        for (Timer timer : registry.find("http.server.requests").timers()) {
            String uri = String.valueOf(timer.getId().getTag("uri")), status = String.valueOf(timer.getId().getTag("status"));
            if (uri.startsWith("/actuator") || uri.equals("/api/chat/events")) continue;
            long requests = timer.count();
            count += requests;
            if (status.startsWith("5")) serverErrors += requests;
            if (status.equals("503")) unavailable += requests;
            totalMs += timer.totalTime(TimeUnit.MILLISECONDS);
            maxMs = Math.max(maxMs, timer.max(TimeUnit.MILLISECONDS));
            for (var bucket : timer.takeSnapshot().histogramCounts()) buckets.merge(bucket.bucket(TimeUnit.MILLISECONDS), bucket.count(), Double::sum);
        }
        // 마지막 경계(1시간)의 건수가 최근 창의 전체다. timer.count()는 서버 시작 뒤의 누적이라 쓰지 않는다
        long recent = buckets.isEmpty() ? 0 : Math.round(buckets.lastEntry().getValue());
        return Map.of("count", count, "serverErrors", serverErrors, "unavailable", unavailable,
                "averageMs", count == 0 ? 0L : Math.round(totalMs / count), "maxMs", Math.round(maxMs),
                "recentCount", recent, "medianMs", upperEdge(buckets, recent, 50, maxMs), "p95Ms", upperEdge(buckets, recent, 95, maxMs));
    }

    /** 요청의 percent%가 든 구간의 위 끝(ms). 구간 건수는 그 경계 이하의 누적이고, 값은 최댓값을 넘지 않는다. */
    private static long upperEdge(SortedMap<Double, Double> buckets, long recent, int percent, double maxMs) {
        if (recent == 0) return 0;
        long rank = (recent * percent + 99) / 100;
        for (var bucket : buckets.entrySet()) if (bucket.getValue() >= rank) return (long) Math.min(bucket.getKey(), Math.ceil(maxMs));
        return 0;
    }
}
