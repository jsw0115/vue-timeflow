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
import static org.mockito.ArgumentMatchers.any;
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

    /** D-Day는 고른 시점마다 한 번 알리고, 놓친 앞 시점은 몰아서 만들지 않으며, 지난 D-Day와 알림을 끈 계정에는 만들지 않는다. */
    @Test void ddaysAreRemindedAtTheChosenDays() {
        when(tasks.findByUserIdAndDeletedAtIsNullOrderByDueAscCreatedAtAsc(any())).thenReturn(List.of());
        var exam = store.create(user, FeatureType.DDAY, Map.of("title", "시험", "date", "2026-12-10", "notifyDays", List.of(7, 1, 0)));
        store.create(user, FeatureType.DDAY, Map.of("title", "알림 없음", "date", "2026-12-10", "notifyDays", List.of()));
        assertEquals(0, run("2026-12-02T23:59"));
        assertEquals(1, run("2026-12-03T00:00"));
        assertEquals(0, run("2026-12-08T09:00"));
        assertEquals(1, run("2026-12-09T09:00"));
        assertEquals(1, run("2026-12-10T09:00"));
        assertEquals(0, run("2026-12-11T09:00"));
        assertTrue(notes().stream().allMatch(n -> "‘시험’ D-Day가 2026-12-10이에요".equals(n.get("title")) && ("/dday/" + exam.get("id")).equals(n.get("link"))));
        setup(); // 새 계정: 당일에 처음 열면 하나만 만든다
        store.create(user, FeatureType.DDAY, Map.of("title", "시험", "date", "2026-12-10", "notifyDays", List.of(7, 1, 0)));
        assertEquals(1, run("2026-12-10T09:00"));
        setup(); // 새 계정: 마감 알림을 끄면 만들지 않는다
        store.create(user, FeatureType.DDAY, Map.of("title", "시험", "date", "2026-12-10", "notifyDays", List.of(0)));
        store.create(user, FeatureType.SETTING, "notifications", Map.of("value", Map.of("dueReminders", false)));
        assertEquals(0, run("2026-12-10T09:00"));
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

    // ---- 지운 알림은 다시 만들지 않는다(PR-09 후속, DEC-79) ----
    private int runFor(String who, String seoul) {
        Instant now = LocalDateTime.parse(seoul).atZone(ZoneId.of("Asia/Seoul")).toInstant();
        var policy = new DayPolicy(users, store, Clock.fixed(now, ZoneOffset.UTC));
        return new DueReminders(store, tasks, policy).generate(who, policy.of(who), now);
    }
    private void dismiss(String who, String noteId) { records.delete(who, FeatureType.NOTIFICATION, noteId, ((Number) store.get(who, FeatureType.NOTIFICATION, noteId).get("version")).longValue()); }
    private List<Map<String, Object>> marks() { return store.all(user, FeatureType.DISMISSED_REMINDER); }

    /** 지운 루틴 알림은 5분 뒤 새로고침해도 다시 만들지 않는다. 다른 계정의 같은 ID 알림은 영향이 없다. */
    @Test void aDeletedRoutineAlertIsNotRecreated() {
        String other = UUID.randomUUID().toString(); jdbc.update("INSERT INTO users(id) VALUES (?)", other);
        String routineId = routine("스트레칭", Map.of()).get("id").toString();
        store.create(other, FeatureType.ROUTINE_RECORD, routineId, new HashMap<>(Map.of("title", "스트레칭", "startDate", "2026-11-01", "time", "19:00", "duration", 30, "days", EVERY_DAY, "goal", Map.of("count", 1, "unit", "회"))));
        assertEquals(1, run("2026-11-23T18:50"));
        String noteId = notes().get(0).get("id").toString();
        dismiss(user, noteId);
        assertEquals(1, marks().size());
        assertEquals(0, run("2026-11-23T18:56"), "지운 알림은 다시 만들지 않는다");
        assertEquals(0, run("2026-11-23T23:00"));
        assertTrue(notes().isEmpty());
        assertEquals(1, runFor(other, "2026-11-23T18:56"), "다른 계정의 같은 ID는 영향이 없다");
        assertEquals(noteId, store.all(other, FeatureType.NOTIFICATION).get(0).get("id"));
        assertTrue(store.all(other, FeatureType.DISMISSED_REMINDER).isEmpty());
    }

    /** 할 일 마감 알림과 지원 마감 알림도 지우면 다시 만들지 않는다. */
    @Test void aDeletedTaskOrApplicationAlertIsNotRecreated() {
        var report = task("보고서", "2026-11-23", null);
        when(tasks.findByUserIdAndDeletedAtIsNullOrderByDueAscCreatedAtAsc(user)).thenReturn(List.of(report));
        store.create(user, FeatureType.JOB_APPLICATION, Map.of("title", "프런트엔드", "company", "가회사", "status", "applied", "deadline", "2026-11-23"));
        assertEquals(2, run("2026-11-23T09:00"));
        for (var note : notes()) dismiss(user, note.get("id").toString());
        assertEquals(2, marks().size());
        assertEquals(0, run("2026-11-23T09:06"));
        assertTrue(notes().isEmpty());
    }

    /** 사용자가 지운 알림만 표지가 남는다. 마감·루틴 알림이 아닌 알림이나 다른 종류를 지울 때는 남기지 않는다. */
    @Test void onlyDueAndRoutineAlertsLeaveAMark() {
        var plain = store.create(user, FeatureType.NOTIFICATION, Map.of("title", "x", "kind", "공지", "link", "/", "read", false));
        dismiss(user, plain.get("id").toString());
        assertTrue(marks().isEmpty());
        var memo = store.create(user, FeatureType.MEMO, Map.of("title", "메모"));
        records.delete(user, FeatureType.MEMO, memo.get("id").toString(), 1);
        assertTrue(marks().isEmpty());
    }

    /** 표지는 지운 뒤 7일(또는 알림이 끝나는 때 중 늦은 때)까지 두고 그 뒤 새로고침 때 정리한다. */
    @Test void marksAreCleanedAfterSevenDays() {
        when(tasks.findByUserIdAndDeletedAtIsNullOrderByDueAscCreatedAtAsc(user)).thenReturn(List.of());
        Instant at = Instant.parse("2026-11-23T10:00:00Z");
        var soon = Map.<String, Object>of("id", "routine:R1:2026-11-23", "expiresAt", "2026-11-23T15:00:00Z");
        var long_ = Map.<String, Object>of("id", "due:application:A1:2026-12-01", "expiresAt", "2026-12-02T00:00:00Z");
        DueReminders.markDismissed(store, user, soon, at);
        DueReminders.markDismissed(store, user, long_, at);
        DueReminders.markDismissed(store, user, soon, at); // 두 번 눌러도 하나
        assertEquals(2, marks().size());
        run("2026-11-30T18:00"); // 11-30 09:00Z, 7일이 아직 안 지났다
        assertEquals(2, marks().size());
        run("2026-11-30T20:00"); // 11-30 11:00Z, 7일 지남
        assertEquals(List.of("due:application:A1:2026-12-01"), marks().stream().map(m -> m.get("id").toString()).toList(), "알림 만료(12-02)가 더 늦은 표지는 남는다");
        run("2026-12-02T09:01");
        assertTrue(marks().isEmpty());
    }

    /** 다른 탭·서버가 표지를 먼저 지워 정리 삭제가 NOT_FOUND여도 새로고침은 새 알림을 만든다. */
    @Test void cleanupRaceDoesNotFailTheRefresh() {
        var stale = Map.<String, Object>of("id", "routine:GONE:2026-11-01", "version", 1L, "removeAfter", "2026-11-08T00:00:00Z");
        var racing = new FeatureStore(jdbc, new com.fasterxml.jackson.databind.ObjectMapper()) { // 목록에는 보이지만 지우려 하면 이미 없는 표지
            @Override public List<Map<String, Object>> all(String owner, FeatureType type) { return type == FeatureType.DISMISSED_REMINDER ? List.of(stale) : super.all(owner, type); }
        };
        routine("스트레칭", Map.of());
        Instant now = LocalDateTime.parse("2026-11-23T18:50").atZone(ZoneId.of("Asia/Seoul")).toInstant();
        var policy = new DayPolicy(users, store, Clock.fixed(now, ZoneOffset.UTC));
        assertEquals(1, new DueReminders(racing, tasks, policy).generate(user, policy.of(user), now));
        assertEquals(1, notes().size());
    }

    // ---- 쉬는 날을 풀면 건너뛴 알림을 되살린다(PR-09 후속 2, DEC-81) ----
    private static final Map<String, Object> SKIP_TODAY = Map.of("frequency", "daily", "interval", 1, "endMode", "never", "exceptions", List.of(Map.of("date", "2026-11-23", "action", "skip")));
    private static final Map<String, Object> NO_EXCEPTIONS = Map.of("frequency", "daily", "interval", 1, "endMode", "never");
    private Map<String, Object> setRecurrence(Map<String, Object> routine, Map<String, Object> rule) {
        var body = new HashMap<String, Object>(); for (String f : FeatureType.ROUTINE_RECORD.fields()) if (routine.get(f) != null) body.put(f, routine.get(f));
        body.put("recurrence", rule);
        return store.replace(user, FeatureType.ROUTINE_RECORD, routine.get("id").toString(), ((Number) routine.get("version")).longValue(), body);
    }
    /** 알림이 만들어진 상태에서 오늘을 쉬는 날로 하고 알림을 건너뜀 처리한 상태를 만든다. 루틴(최신 버전)을 돌려준다. */
    private Map<String, Object> skippedToday(String handled) {
        var saved = routine("스트레칭", Map.of("recurrence", NO_EXCEPTIONS));
        assertEquals(1, run("2026-11-23T18:50"));
        var rest = setRecurrence(saved, SKIP_TODAY);
        var note = notes().get(0); var data = new LinkedHashMap<String, Object>(FeatureStore.payload(note));
        data.put("handled", handled); data.put("read", true); data.put("showAfter", "2026-11-23T10:00:00Z");
        store.replace(user, FeatureType.NOTIFICATION, note.get("id").toString(), ((Number) note.get("version")).longValue(), data);
        assertEquals(0, run("2026-11-23T19:00"), "쉬는 날인 동안은 그대로");
        assertEquals(handled, notes().get(0).get("handled"));
        return rest;
    }

    /** 쉬는 날을 풀고 새로고침하면 건너뛴 알림의 처리 표시가 사라지고 안 읽음으로 돌아오며, 새로 만든 것으로 세지 않는다. */
    @Test void skippedAlertComesBackWhenTheRestDayIsReleased() {
        var rest = skippedToday("skipped");
        setRecurrence(rest, NO_EXCEPTIONS);
        assertEquals(0, run("2026-11-23T19:05"), "되살린 알림은 만든 수에 세지 않는다");
        var note = notes().get(0);
        assertFalse(note.containsKey("handled"));
        assertFalse(note.containsKey("showAfter"));
        assertEquals(false, note.get("read"));
        assertEquals(1, notes().size());
        assertEquals(0, run("2026-11-23T19:11"));
        assertEquals(note.get("version"), notes().get(0).get("version"), "되살린 뒤에는 다시 쓰지 않는다");
    }

    /** 사용자가 지운 알림(지운 표지가 있는 경우)은 쉬는 날을 풀어도 되살리지 않는다. */
    @Test void dismissedSkippedAlertStaysGone() {
        var rest = skippedToday("skipped");
        String noteId = notes().get(0).get("id").toString();
        store.create(user, FeatureType.DISMISSED_REMINDER, noteId, Map.of("removeAfter", "2026-11-30T00:00:00Z"));
        setRecurrence(rest, NO_EXCEPTIONS);
        assertEquals(0, run("2026-11-23T19:05"));
        assertEquals("skipped", notes().get(0).get("handled"));
    }

    /** 그날 완료 기록이 있으면 쉬는 날을 풀어도 되살리지 않는다. */
    @Test void completedDayIsNotRevived() {
        var rest = skippedToday("skipped");
        String id = rest.get("id").toString();
        store.create(user, FeatureType.ROUTINE_COMPLETION, id + "@2026-11-23", Map.of("routineId", id, "date", "2026-11-23", "completed", true));
        setRecurrence(rest, NO_EXCEPTIONS);
        assertEquals(0, run("2026-11-23T19:05"));
        assertEquals("skipped", notes().get(0).get("handled"));
    }

    /** 알림의 날짜가 오늘이 아니거나 만료 시각이 지났으면 되살리지 않는다. */
    @Test void expiredOrWrongDayAlertIsNotRevived() {
        for (var tweak : List.<Map<String, Object>>of(Map.of("expiresAt", "2026-11-23T10:05:00Z"), Map.of("action", Map.of("kind", "routine", "id", "x", "date", "2026-11-22")))) {
            clearAll();
            var rest = skippedToday("skipped");
            var note = notes().get(0); var data = new LinkedHashMap<String, Object>(FeatureStore.payload(note)); data.putAll(tweak);
            if (tweak.containsKey("action")) data.put("action", Map.of("kind", "routine", "id", rest.get("id"), "date", "2026-11-22"));
            store.replace(user, FeatureType.NOTIFICATION, note.get("id").toString(), ((Number) note.get("version")).longValue(), data);
            setRecurrence(rest, NO_EXCEPTIONS);
            assertEquals(0, run("2026-11-23T19:05"));
            assertEquals("skipped", notes().get(0).get("handled"), tweak.keySet().toString());
        }
    }

    /** 만료 시각이 없는 알림은 되살리지 않는다. */
    @Test void alertWithoutExpiresAtIsNotRevived() {
        var rest = skippedToday("skipped");
        var note = notes().get(0); var data = new LinkedHashMap<String, Object>(FeatureStore.payload(note)); data.remove("expiresAt");
        store.replace(user, FeatureType.NOTIFICATION, note.get("id").toString(), ((Number) note.get("version")).longValue(), data);
        setRecurrence(rest, NO_EXCEPTIONS);
        assertEquals(0, run("2026-11-23T19:05"));
        assertEquals("skipped", notes().get(0).get("handled"));
    }

    /** 알림 행을 읽은 직후 hook을 실행하는 저장소. 생성기가 루틴 목록을 읽은 뒤 다른 기기가 끼어드는 경우를 흉내 낸다. */
    private int runWithRace(String seoul, Runnable afterAlertRead) {
        var racing = new FeatureStore(jdbc, new com.fasterxml.jackson.databind.ObjectMapper()) {
            @Override public Optional<Map<String, Object>> optional(String owner, FeatureType type, String id) {
                var result = super.optional(owner, type, id);
                if (type == FeatureType.NOTIFICATION && result.isPresent()) afterAlertRead.run();
                return result;
            }
        };
        Instant now = LocalDateTime.parse(seoul).atZone(ZoneId.of("Asia/Seoul")).toInstant();
        var policy = new DayPolicy(users, store, Clock.fixed(now, ZoneOffset.UTC));
        return new DueReminders(racing, tasks, policy).generate(user, policy.of(user), now);
    }

    /** 생성기가 쉬는 날 없는 루틴을 읽은 뒤 다른 기기가 오늘을 쉬는 날로 건너뛰면, 되살리기 직전 다시 읽어 되살리지 않는다. */
    @Test void restDayAddedWhileReviveIsDecidingKeepsTheAlertSkipped() {
        var released = setRecurrence(skippedToday("skipped"), NO_EXCEPTIONS);
        assertEquals(0, runWithRace("2026-11-23T19:05", () -> setRecurrence(store.get(user, FeatureType.ROUTINE_RECORD, released.get("id").toString()), SKIP_TODAY)));
        assertEquals("skipped", notes().get(0).get("handled"));
        assertEquals(true, notes().get(0).get("read"));
    }

    /** 같은 틈에 다른 기기가 오늘을 완료해도 되살리지 않는다. */
    @Test void completionAddedWhileReviveIsDecidingKeepsTheAlertSkipped() {
        var released = setRecurrence(skippedToday("skipped"), NO_EXCEPTIONS);
        String id = released.get("id").toString();
        assertEquals(0, runWithRace("2026-11-23T19:05", () -> store.create(user, FeatureType.ROUTINE_COMPLETION, id + "@2026-11-23", Map.of("routineId", id, "date", "2026-11-23", "completed", true))));
        assertEquals("skipped", notes().get(0).get("handled"));
    }

    /** 다시 읽어도 루틴이 열려 있으면(훅 없음) 되살린다. 위 두 시험이 우연히 통과하지 않음을 확인한다. */
    @Test void reReadStillRevivesWhenNothingChanged() {
        setRecurrence(skippedToday("skipped"), NO_EXCEPTIONS);
        assertEquals(0, runWithRace("2026-11-23T19:05", () -> { }));
        assertFalse(notes().get(0).containsKey("handled"));
    }

    /** 완료로 처리한 알림은 건드리지 않는다. */
    @Test void completedAlertIsNotRevived() {
        var rest = skippedToday("completed");
        setRecurrence(rest, NO_EXCEPTIONS);
        assertEquals(0, run("2026-11-23T19:05"));
        assertEquals("completed", notes().get(0).get("handled"));
        assertEquals(true, notes().get(0).get("read"));
    }

    // ---- 하루 시작 시각보다 이른 새벽 루틴과 서울 밖 계정의 알림 시각(PR-09 후속 3, DEC-84) ----
    private int runIn(String zoneId, String local) {
        Instant now = LocalDateTime.parse(local).atZone(ZoneId.of(zoneId)).toInstant();
        var policy = new DayPolicy(users, store, Clock.fixed(now, ZoneOffset.UTC));
        return new DueReminders(store, tasks, policy).generate(user, policy.of(user), now);
    }
    /** 시간대와 하루 시작 시각을 가진 계정으로 만든다. */
    private void account(String zoneId, int startHour) {
        var entity = org.mockito.Mockito.mock(kr.timebar.diary.auth.UserEntity.class);
        when(entity.getTimeZone()).thenReturn(zoneId);
        when(users.findById(user)).thenReturn(Optional.of(entity));
        if (startHour > 0) store.create(user, FeatureType.SETTING, "profile", Map.of("value", Map.of("dayStartHour", startHour)));
    }
    private Instant at(String zoneId, String local) { return LocalDateTime.parse(local).atZone(ZoneId.of(zoneId)).toInstant(); }
    private Map<String, Object> routineAt(String time) { return routine("새벽", Map.of("time", time, "startDate", "2026-11-23")); }

    /** 시작 4시 계정의 매일 02:00 루틴: 월요일 회차는 화 02:00이라 알림은 화 01:50부터이고 월요일 날짜·화 04:00 만료로 한 번만 만든다. */
    @Test void dawnRoutineBelongsToTheEndOfItsDay() {
        account("Asia/Seoul", 4);
        String id = routineAt("02:00").get("id").toString();
        assertEquals(0, run("2026-11-23T04:00"));
        assertEquals(0, run("2026-11-23T23:59"));
        assertEquals(0, run("2026-11-24T01:49"));
        assertEquals(1, run("2026-11-24T01:50"));
        assertEquals(0, run("2026-11-24T02:30"));
        assertEquals(1, notes().size());
        var note = notes().get(0);
        assertEquals("routine:" + id + ":2026-11-23", note.get("id"));
        assertEquals(Map.of("kind", "routine", "id", id, "date", "2026-11-23"), note.get("action"));
        assertEquals(at("Asia/Seoul", "2026-11-24T04:00").toString(), note.get("expiresAt"));
        assertEquals(0, run("2026-11-24T04:00"), "화요일 하루가 시작되면 화요일 새벽 회차는 수요일 새벽에 있다");
    }

    /** 하루 시작 시각 이상(정확히 04:00, 05:30)은 달력 그날의 시각이고, 시작보다 1분 이른 03:59는 다음 날 새벽이다. 경계의 알림 시각이 이 셋을 가른다. */
    @Test void routinesAtOrAfterTheDayStartKeepTheirCalendarDay() {
        account("Asia/Seoul", 4);
        routineAt("04:00");
        assertEquals(0, run("2026-11-23T03:59"), "03:50에 알릴 일요일 회차는 시작일 전이라 없다");
        assertEquals(1, run("2026-11-23T04:00"), "04:00 루틴은 월요일 04:00이고 알림은 03:50이라 하루 시작에 바로 만든다");
        assertEquals(at("Asia/Seoul", "2026-11-24T04:00").toString(), notes().get(0).get("expiresAt"));
        clearAll();
        routineAt("05:30");
        assertEquals(0, run("2026-11-23T05:19"));
        assertEquals(1, run("2026-11-23T05:20"));
        clearAll();
        routineAt("03:59");
        assertEquals(0, run("2026-11-24T03:48"), "03:59 루틴은 화요일 03:59라 알림은 화 03:49부터");
        assertEquals(1, run("2026-11-24T03:49"));
        assertEquals("2026-11-23", ((Map<?, ?>) notes().get(0).get("action")).get("date"));
    }

    /** 시작 0시 계정은 02:00 루틴이 달력 그날 02:00이다(전과 같음). */
    @Test void dawnRoutineWithMidnightStartStaysOnTheCalendarDay() {
        String id = routineAt("02:00").get("id").toString();
        assertEquals(0, run("2026-11-23T01:49"));
        assertEquals(1, run("2026-11-23T01:50"));
        assertEquals("routine:" + id + ":2026-11-23", notes().get(0).get("id"));
        assertEquals(at("Asia/Seoul", "2026-11-24T00:00").toString(), notes().get(0).get("expiresAt"));
    }

    /** 서울 밖 계정은 그 계정 시간대의 시각으로 알림 시각을 계산한다. 오클랜드(UTC+13)는 현지 18:50부터, 로스앤젤레스(UTC-8, 시작 4시)는 화 현지 01:50부터. */
    @Test void reminderTimesFollowTheAccountsOwnTimeZone() {
        account("Pacific/Auckland", 0);
        String id = routine("저녁", Map.of()).get("id").toString();
        assertEquals(0, runIn("Pacific/Auckland", "2026-11-23T18:49"));
        assertEquals(1, runIn("Pacific/Auckland", "2026-11-23T18:50"));
        assertEquals(at("Pacific/Auckland", "2026-11-24T00:00").toString(), notes().get(0).get("expiresAt"));
        assertEquals("routine:" + id + ":2026-11-23", notes().get(0).get("id"));

        user = UUID.randomUUID().toString(); jdbc.update("INSERT INTO users(id) VALUES (?)", user);
        account("America/Los_Angeles", 4);
        id = routineAt("02:00").get("id").toString();
        assertEquals(0, runIn("America/Los_Angeles", "2026-11-23T04:00"));
        assertEquals(0, runIn("America/Los_Angeles", "2026-11-24T01:49"));
        assertEquals(1, runIn("America/Los_Angeles", "2026-11-24T01:50"));
        assertEquals("routine:" + id + ":2026-11-23", notes().get(0).get("id"));
        assertEquals(at("America/Los_Angeles", "2026-11-24T04:00").toString(), notes().get(0).get("expiresAt"));
    }

    // ---- 서머타임: 하루 시작 시각보다 이른 새벽 루틴의 알림 시각(PR-09 후속 4, IMP-038 (6)) ----
    private int runAtInstant(String instant) {
        Instant now = Instant.parse(instant);
        var policy = new DayPolicy(users, store, Clock.fixed(now, ZoneOffset.UTC));
        return new DueReminders(store, tasks, policy).generate(user, policy.of(user), now);
    }

    /** 봄 전환 전날(03-13) 회차는 달력상 03-14 02:30이라 존재하지 않는 시각이다. 알림이 사라지지 않고 하루 끝(03-14 03:00 PDT) 직전 창 안에서 만들어진다. */
    @Test void dawnRoutineInTheSpringGapStillGetsItsAlert() {
        account("America/Los_Angeles", 3);
        String id = routineAt("02:30").get("id").toString();
        assertEquals(0, runIn("America/Los_Angeles", "2027-03-14T01:30"), "하루 끝 11분 전 창이 열리기 전");
        assertEquals(1, runIn("America/Los_Angeles", "2027-03-14T01:55"), "01:55 PST는 하루 끝(03:00 PDT) 5분 전이다");
        assertEquals("routine:" + id + ":2027-03-13", notes().get(0).get("id"));
        assertEquals(at("America/Los_Angeles", "2027-03-14T03:00").toString(), notes().get(0).get("expiresAt"));
        assertEquals(0, runIn("America/Los_Angeles", "2027-03-14T03:00"), "03:00 PDT에 14일이 시작되면 13일 회차는 닫힌다");
    }

    /** 전환과 무관한 날(03-12, 03-14)은 02:30 루틴이 그날 끝에서 정상 시각(02:20)부터 알린다. 전환을 건너는 03-12→03-13 사이도 그대로다. */
    @Test void dawnRoutineOnOrdinaryDaysKeepsItsReminderTime() {
        account("America/Los_Angeles", 3);
        routineAt("02:30");
        assertEquals(0, runIn("America/Los_Angeles", "2027-03-13T02:19"));
        assertEquals(1, runIn("America/Los_Angeles", "2027-03-13T02:20"));
        assertEquals("routine", ((Map<?, ?>) notes().get(0).get("action")).get("kind"));
        assertEquals("2027-03-12", ((Map<?, ?>) notes().get(0).get("action")).get("date"));
        clearAll(); routineAt("02:30");
        assertEquals(0, runIn("America/Los_Angeles", "2027-03-15T02:19"));
        assertEquals(1, runIn("America/Los_Angeles", "2027-03-15T02:20"));
        assertEquals("2027-03-14", ((Map<?, ?>) notes().get(0).get("action")).get("date"));
        assertEquals(at("America/Los_Angeles", "2027-03-15T03:00").toString(), notes().get(0).get("expiresAt"));
    }

    /** 가을 전환(2026-11-01 01:00~02:00이 두 번): 02:30은 모호하지 않아 정상이고, 01:30은 이른 쪽(PDT)으로 읽어 하루 끝(03:00 PST) 안에서 한 번 알린다. */
    @Test void dawnRoutineAroundTheFallOverlapStaysInsideItsDay() {
        account("America/Los_Angeles", 3);
        routine("새벽", Map.of("time", "02:30", "startDate", "2026-10-01"));
        assertEquals(0, runAtInstant("2026-11-01T10:19:00Z"), "02:19 PST");
        assertEquals(1, runAtInstant("2026-11-01T10:20:00Z"), "02:20 PST");
        assertEquals("2026-10-31", ((Map<?, ?>) notes().get(0).get("action")).get("date"));
        assertEquals(at("America/Los_Angeles", "2026-11-01T03:00").toString(), notes().get(0).get("expiresAt"));
        clearAll(); routine("새벽", Map.of("time", "01:30", "startDate", "2026-10-01"));
        assertEquals(0, runAtInstant("2026-11-01T08:19:00Z"), "01:19 PDT");
        assertEquals(1, runAtInstant("2026-11-01T08:20:00Z"), "01:20 PDT");
        assertEquals(0, runAtInstant("2026-11-01T08:40:00Z"), "이미 만든 알림은 다시 만들지 않는다");
    }

    /** 시작 0시 계정은 전환 틈(02:30 → 03:30 PDT)의 루틴도 그날 안에서 03:20부터 알린다(전과 같음). */
    @Test void gapRoutineWithMidnightStartIsUnchanged() {
        account("America/Los_Angeles", 0);
        routineAt("02:30");
        assertEquals(0, runAtInstant("2027-03-14T10:19:00Z"), "03:19 PDT");
        assertEquals(1, runAtInstant("2027-03-14T10:20:00Z"), "03:20 PDT");
    }

    @Autowired RecordService records;
}
