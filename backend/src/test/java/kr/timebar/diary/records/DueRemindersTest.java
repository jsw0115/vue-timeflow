// 마감 알림(Q-32): 할 일·지원 마감을 정한 시점부터 한 번만 알리고, 설정·커리어 목표에 따라 시점이 바뀌며, 5분 안 재호출은 계산하지 않는다.
package kr.timebar.diary.records;

import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.task.TaskEntity;
import kr.timebar.diary.task.TaskRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import java.time.*;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@SpringJUnitConfig(FeatureTestConfig.class)
class DueRemindersTest {
    @Autowired FeatureStore store;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;
    final TaskRepository tasks = mock(TaskRepository.class);
    String user;

    @BeforeEach void setup() { user = UUID.randomUUID().toString(); jdbc.update("INSERT INTO users(id) VALUES (?)", user); }

    /** 서울 시각으로 시계를 고정한 서비스. */
    private DueReminders at(String seoul) {
        Instant now = LocalDateTime.parse(seoul).atZone(ZoneId.of("Asia/Seoul")).toInstant();
        return new DueReminders(store, tasks, new DayPolicy(users, store, Clock.fixed(now, ZoneOffset.UTC)));
    }
    private int run(String seoul) { var service = at(seoul); return service.generate(user, new DayPolicy(users, store, Clock.fixed(LocalDateTime.parse(seoul).atZone(ZoneId.of("Asia/Seoul")).toInstant(), ZoneOffset.UTC)).of(user), LocalDateTime.parse(seoul).atZone(ZoneId.of("Asia/Seoul")).toInstant()); }
    private TaskEntity task(String title, String due, String time) {
        var task = new TaskEntity(user, title, null, null, null, 30, LocalDate.parse(due), null, null, null, null);
        if (time != null) task.changeDueTime(LocalTime.parse(time));
        return task;
    }
    private List<Map<String, Object>> notes() { return store.all(user, FeatureType.NOTIFICATION); }

    /** 시각 있는 할 일은 기본 60분 전부터, 날짜만 있는 할 일은 그날 시작부터 알리고 같은 마감은 한 번만 만든다. 끝낸 할 일은 알리지 않는다. */
    @Test void tasksAreRemindedOnceFromTheirLeadTime() {
        var dentist = task("치과", "2026-11-23", "15:00");
        var report = task("보고서", "2026-11-23", null);
        var done = task("끝낸 일", "2026-11-23", null); done.toggleStatus();
        when(tasks.findByUserIdAndDeletedAtIsNullOrderByDueAscCreatedAtAsc(user)).thenReturn(List.of(dentist, report, done));
        assertEquals(0, run("2026-11-22T23:59"));
        assertEquals(1, run("2026-11-23T00:00"));
        assertEquals(0, run("2026-11-23T13:59"));
        assertEquals(1, run("2026-11-23T14:00"));
        assertEquals(0, run("2026-11-23T14:30"));
        assertEquals(List.of("‘보고서’ 오늘 마감이에요", "‘치과’ 마감이 15:00이에요"), notes().stream().map(n -> n.get("title").toString()).sorted().toList());
        assertTrue(notes().stream().allMatch(n -> "마감".equals(n.get("kind")) && Boolean.FALSE.equals(n.get("read"))));
    }

    /** 지원 마감은 커리어 목표가 취업 준비면 3일 전, 아니면 1일 전부터 알리고, 끝난 지원은 알리지 않는다. 설정으로 바꿀 수 있고 끌 수도 있다. */
    @Test void applicationLeadDependsOnGoalAndSettings() {
        when(tasks.findByUserIdAndDeletedAtIsNullOrderByDueAscCreatedAtAsc(user)).thenReturn(List.of());
        store.create(user, FeatureType.JOB_APPLICATION, Map.of("title", "프런트엔드", "company", "가회사", "status", "applied", "deadline", "2026-11-26"));
        store.create(user, FeatureType.JOB_APPLICATION, Map.of("title", "백엔드", "company", "나회사", "status", "rejected", "deadline", "2026-11-24"));
        assertEquals(0, run("2026-11-24T09:00"));
        assertEquals(1, run("2026-11-25T09:00"));
        jdbc.update("DELETE FROM feature_record WHERE owner_id=? AND kind='NOTIFICATION'", user);
        store.create(user, FeatureType.SETTING, "career", Map.of("value", Map.of("goal", "job-seeker")));
        assertEquals(1, run("2026-11-23T09:00"));
        jdbc.update("DELETE FROM feature_record WHERE owner_id=? AND kind='NOTIFICATION'", user);
        store.create(user, FeatureType.SETTING, "notifications", Map.of("value", Map.of("applicationLeadDays", 0)));
        assertEquals(0, run("2026-11-25T09:00"));
        assertEquals(1, run("2026-11-26T09:00"));
        jdbc.update("DELETE FROM feature_record WHERE owner_id=? AND kind='NOTIFICATION'", user);
        var row = store.get(user, FeatureType.SETTING, "notifications");
        store.replace(user, FeatureType.SETTING, "notifications", ((Number) row.get("version")).longValue(), Map.of("value", Map.of("dueReminders", false)));
        assertEquals(0, run("2026-11-26T09:00"));
    }

    /** 같은 사용자의 재계산은 5분 간격이다. */
    @Test void refreshIsThrottledPerUser() {
        when(tasks.findByUserIdAndDeletedAtIsNullOrderByDueAscCreatedAtAsc(user)).thenReturn(List.of(task("오늘 일", "2026-11-23", null)));
        var service = at("2026-11-23T09:00");
        assertEquals(1, service.refresh(user));
        jdbc.update("DELETE FROM feature_record WHERE owner_id=? AND kind='NOTIFICATION'", user);
        assertEquals(0, service.refresh(user), "5분 안에 다시 부르면 계산하지 않는다");
    }

    private static final List<Integer> EVERY_DAY = List.of(0, 1, 2, 3, 4, 5, 6);
    private Map<String, Object> routine(String title, Map<String, Object> extra) {
        var body = new HashMap<String, Object>(Map.of("title", title, "startDate", "2026-11-01", "time", "19:00", "duration", 30, "days", EVERY_DAY, "goal", Map.of("count", 1, "unit", "회")));
        body.putAll(extra);
        return store.create(user, FeatureType.ROUTINE_RECORD, body);
    }
    private void clearAll() { jdbc.update("DELETE FROM feature_record WHERE owner_id=? AND kind IN ('NOTIFICATION','ROUTINE_RECORD','ROUTINE_COMPLETION')", user); }
    private void notificationSettings(Map<String, Object> value) { store.create(user, FeatureType.SETTING, "notifications", Map.of("value", value)); }

    /** 루틴은 자기 reminderMinutes 전부터 한 번만 알리고, 알림에는 바로 처리할 대상과 만료 시각이 붙는다. */
    @Test void routineIsRemindedFromItsOwnLeadTimeOnce() {
        var saved = routine("스트레칭", Map.of("reminderMinutes", 10, "notify", true));
        String id = saved.get("id").toString();
        assertEquals(0, run("2026-11-23T18:49"));
        assertEquals(1, run("2026-11-23T18:50"));
        assertEquals(0, run("2026-11-23T18:50"));
        assertEquals(1, notes().size());
        var note = notes().get(0);
        assertEquals("routine:" + id + ":2026-11-23", note.get("id"));
        assertEquals("루틴", note.get("kind"));
        assertEquals("/routines", note.get("link"));
        assertEquals("오늘 ‘스트레칭’ 루틴 19:00", note.get("title"));
        assertEquals(Map.of("kind", "routine", "id", id, "date", "2026-11-23"), note.get("action"));
        assertEquals(LocalDateTime.parse("2026-11-24T00:00").atZone(ZoneId.of("Asia/Seoul")).toInstant().toString(), note.get("expiresAt"));
    }

    /** 끈 루틴·중지한 루틴·시작 전·쉬는 날·오늘 요일이 아닌 루틴·오늘 이미 끝낸 루틴은 알리지 않는다. */
    @Test void routineReminderSkipsRoutinesThatDoNotApplyToday() {
        var skipToday = Map.<String, Object>of("frequency", "daily", "interval", 1, "endMode", "never", "exceptions", List.of(Map.of("date", "2026-11-23", "action", "skip")));
        record Case(String name, Map<String, Object> extra) {}
        for (var c : List.of(new Case("notify false", Map.of("notify", false)), new Case("paused", Map.of("paused", true)),
                new Case("starts tomorrow", Map.of("startDate", "2026-11-24")), new Case("rest day", Map.of("recurrence", skipToday)),
                new Case("other weekday", Map.of("days", List.of(2))))) {
            clearAll();
            routine("루틴", c.extra());
            assertEquals(0, run("2026-11-23T19:00"), c.name());
        }
        clearAll();
        var done = routine("끝낸 루틴", Map.of());
        String id = done.get("id").toString();
        store.create(user, FeatureType.ROUTINE_COMPLETION, id + "@2026-11-23", Map.of("routineId", id, "date", "2026-11-23", "completed", true));
        assertEquals(0, run("2026-11-23T19:00"), "completed today");
    }

    /** 루틴 알림과 마감 알림은 서로의 설정에 영향을 받지 않는다. reminderMinutes가 없으면 10분 전, 0이면 시작 시각부터다. */
    @Test void routineReminderIsIndependentFromDueReminders() {
        when(tasks.findByUserIdAndDeletedAtIsNullOrderByDueAscCreatedAtAsc(user)).thenReturn(List.of(task("오늘 일", "2026-11-23", null)));
        routine("기본", Map.of());
        run("2026-11-23T18:49");
        assertEquals(List.of("마감"), kinds(), "reminderMinutes 없음: 10분 전 전에는 할 일만");
        run("2026-11-23T18:50");
        assertEquals(List.of("루틴", "마감"), kinds(), "reminderMinutes 없음: 10분 전부터");
        jdbc.update("DELETE FROM feature_record WHERE owner_id=? AND kind='NOTIFICATION'", user);
        notificationSettings(Map.of("dueReminders", false));
        run("2026-11-23T18:50");
        assertEquals(List.of("루틴"), kinds(), "dueReminders=false는 루틴 알림을 막지 않는다");
        jdbc.update("DELETE FROM feature_record WHERE owner_id=? AND kind='NOTIFICATION'", user);
        var row = store.get(user, FeatureType.SETTING, "notifications");
        store.replace(user, FeatureType.SETTING, "notifications", ((Number) row.get("version")).longValue(), Map.of("value", Map.of("routineReminders", false)));
        run("2026-11-23T19:00");
        assertEquals(List.of("마감"), kinds(), "routineReminders=false는 할 일 알림을 막지 않는다");
        clearAll();
        routine("정시", Map.of("reminderMinutes", 0));
        store.replace(user, FeatureType.SETTING, "notifications", ((Number) store.get(user, FeatureType.SETTING, "notifications").get("version")).longValue(), Map.of("value", Map.of()));
        run("2026-11-23T18:59");
        assertEquals(List.of("마감"), kinds(), "reminderMinutes 0: 시작 전에는 루틴 알림 없음");
        run("2026-11-23T19:00");
        assertEquals(List.of("루틴", "마감"), kinds(), "reminderMinutes 0: 시작 시각부터");
    }
    /** 시각이 비었거나 깨진 루틴 한 건이 나머지 알림을 막지 않는다. 할 일 알림도 그대로 만들어진다(순서와 상관없이). */
    @Test void aRoutineWithABadTimeIsSkippedAndTheRestStillGetAlerts() {
        when(tasks.findByUserIdAndDeletedAtIsNullOrderByDueAscCreatedAtAsc(user)).thenReturn(List.of(task("오늘 일", "2026-11-23", null)));
        for (String bad : new String[] { "", "abc", null }) for (boolean badFirst : new boolean[] { true, false }) {
            clearAll();
            var badExtra = new HashMap<String, Object>(); badExtra.put("time", bad);
            if (badFirst) store.create(user, FeatureType.ROUTINE_RECORD, new HashMap<>(Map.of("title", "깨진", "startDate", "2026-11-01", "days", EVERY_DAY, "goal", Map.of("count", 1, "unit", "회"))) {{ if (bad != null) put("time", bad); }});
            var good = routine("정상", Map.of());
            if (!badFirst) store.create(user, FeatureType.ROUTINE_RECORD, new HashMap<>(Map.of("title", "깨진", "startDate", "2026-11-01", "days", EVERY_DAY, "goal", Map.of("count", 1, "unit", "회"))) {{ if (bad != null) put("time", bad); }});
            assertEquals(2, run("2026-11-23T19:00"), "bad=" + bad + " badFirst=" + badFirst);
            assertEquals(List.of("루틴", "마감"), kinds());
            assertEquals("routine:" + good.get("id") + ":2026-11-23", notes().stream().filter(n -> "루틴".equals(n.get("kind"))).findFirst().orElseThrow().get("id"));
        }
    }

    /** 오늘 알릴 시각 밖인 루틴은 완료 기록을 읽지 않는다(동작은 그대로). */
    @Test void routineOutsideTheWindowIsNotLookedUpForCompletion() {
        routine("저녁", Map.of());
        assertEquals(0, run("2026-11-23T10:00"));
    }

    private List<String> kinds() { return notes().stream().map(n -> n.get("kind").toString()).sorted().toList(); }
}
