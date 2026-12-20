// 시계를 고정해 일시정지·재개가 같은 밀리초에 몰리는 경계를 결정적으로 검증한다(PR-09, UF-122).
package kr.timebar.diary.records;

import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

@SpringJUnitConfig(FeatureTestConfig.class)
class RecordingClockTest {
    static final Instant T = Instant.parse("2026-11-18T01:00:00.123Z");
    @Autowired FeatureStore store;
    @Autowired JdbcTemplate jdbc;
    @Autowired RecordLinks links;

    /** 읽을 때마다 정해 둔 시각을 차례로 돌려주고, 다 쓰면 마지막 시각에 머무는 시계. 읽기 횟수로 경계를 정확히 만든다. */
    static Clock reads(Instant... instants) {
        var next = new int[] { 0 };
        return new Clock() {
            @Override public ZoneId getZone() { return ZoneOffset.UTC; }
            @Override public Clock withZone(ZoneId zone) { return this; }
            @Override public Instant instant() { return instants[Math.min(next[0]++, instants.length - 1)]; }
        };
    }

    Map<String,Object> startPausedRecording(ActualRecordingService service, String user) {
        jdbc.update("INSERT INTO users(id) VALUES (?)", user);
        var row = service.start(user, new LinkedHashMap<>(Map.of("requestId", UUID.randomUUID().toString(), "title", "기획안", "timeZone", "Asia/Seoul", "mode", "stopwatch")));
        return service.pause(user, row.get("id").toString(), Map.of("version", row.get("version")));
    }

    static Map<?,?> lastPause(Map<String,Object> row) { var pauses = (List<?>)row.get("pauses"); return (Map<?,?>)pauses.get(pauses.size() - 1); }

    /** 일시정지와 같은 밀리초에 재개를 요청하면 시계가 한 칸 지난 뒤의 시각으로 닫고, 그 기록을 바로 끝낼 수 있다. */
    @Test void sameMillisecondResumeWaitsForTheNextTick() {
        // 읽기 순서: 시작, 일시정지, 재개(같은 밀리초), 재개 대기 중 다음 칸, 이후 끝내기 확인
        var service = new ActualRecordingService(store, jdbc, links, reads(T, T, T, T.plusMillis(1)));
        String user = UUID.randomUUID().toString();
        var paused = startPausedRecording(service, user);
        var resumed = service.resume(user, paused.get("id").toString(), Map.of("version", paused.get("version")));
        assertEquals(T.toString(), lastPause(resumed).get("from"));
        assertEquals(T.plusMillis(1).toString(), lastPause(resumed).get("to"), "재개 시각은 시계가 지난 뒤 시각이다.");
        var done = service.finish(user, resumed.get("id").toString(), Map.of("requestId", UUID.randomUUID().toString(), "version", resumed.get("version"), "endedAt", T.plusMillis(1).toString()));
        assertEquals("COMPLETED", done.get("state"));
    }

    /** 시계가 멈춰 있으면 5ms 기다린 뒤 일시정지 시각 + 1ms로 닫는다. 서버 시각보다 앞선 값을 넘기지 않고 길이 0 구간을 만들지 않는다. */
    @Test void frozenClockFallsBackToOneMillisecondAfterThePause() {
        var service = new ActualRecordingService(store, jdbc, links, Clock.fixed(T, ZoneOffset.UTC));
        String user = UUID.randomUUID().toString();
        var paused = startPausedRecording(service, user);
        var resumed = service.resume(user, paused.get("id").toString(), Map.of("version", paused.get("version")));
        assertEquals(T.plusMillis(1).toString(), lastPause(resumed).get("to"));
        var done = service.finish(user, resumed.get("id").toString(), Map.of("requestId", UUID.randomUUID().toString(), "version", resumed.get("version"), "endedAt", T.plusMillis(1).toString()));
        assertEquals("COMPLETED", done.get("state"));
    }

    /** 시계가 일시정지 시각보다 뒤로 가면 재개를 거부한다(409). 길이가 음수인 구간을 저장하지 않는다. */
    @Test void clockGoingBackwardsRejectsResume() {
        var service = new ActualRecordingService(store, jdbc, links, reads(T, T, T.minusMillis(1)));
        String user = UUID.randomUUID().toString();
        var paused = startPausedRecording(service, user);
        var error = assertThrows(ApiException.class, () -> service.resume(user, paused.get("id").toString(), Map.of("version", paused.get("version"))));
        assertEquals(ErrorCode.CONFLICT, error.errorCode());
        assertEquals("PAUSED", service.get(user, paused.get("id").toString()).get("state"));
    }
}
