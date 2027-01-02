// 자동화 알림(DEC-262·DEC-263): 켠 규칙만 알림함에 알림을 만들고, 같은 대상은 한 번만 알리며, 지운 알림은 다시 만들지 않는다.
package kr.timebar.diary.records;

import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.task.TaskEntity;
import kr.timebar.diary.task.TaskRepository;
import kr.timebar.diary.task.TaskStatus;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.*;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@SpringJUnitConfig(FeatureTestConfig.class)
class AutomationRemindersTest {
    private static final String STREAK = "routineStreakAlert", OVERDUE = "overdueTaskAlert", REVIEW = "eventReviewAlert", MEMO = "memoTodoAlert";
    private static final String NEVER = "9999-12-31T00:00:00Z";
    private static final List<Integer> EVERY_DAY = List.of(0, 1, 2, 3, 4, 5, 6);
    @Autowired FeatureStore store;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;
    final TaskRepository tasks = mock(TaskRepository.class);
    String user;

    @BeforeEach void setup() { user = UUID.randomUUID().toString(); jdbc.update("INSERT INTO users(id) VALUES (?)", user); }

    private static Instant seoul(String at) { return LocalDateTime.parse(at).atZone(ZoneId.of("Asia/Seoul")).toInstant(); }
    private DayPolicy days(Instant now) { return new DayPolicy(users, store, Clock.fixed(now, ZoneOffset.UTC)); }
    private AutomationReminders automation(DayPolicy days) { return new AutomationReminders(store, tasks, new ScheduleService(store, days), days); }
    private int run(String at) { var now = seoul(at); var days = days(now); return automation(days).generate(user, days.of(user), now); }
    private int runDue(String at) { var now = seoul(at); var days = days(now); return new DueReminders(store, tasks, days).generate(user, days.of(user), now); }

    private void setting(String section, Object value) {
        jdbc.update("DELETE FROM feature_record WHERE owner_id=? AND kind='SETTING' AND record_id=?", user, section);
        store.create(user, FeatureType.SETTING, section, Map.of("value", value));
    }
    private void rules(Map<String, Object> value) { setting("automation", value); }
    private void on(String rule) { rules(Map.of(rule, true)); }

    private List<Map<String, Object>> notes() { return store.all(user, FeatureType.NOTIFICATION).stream().filter(note -> note.get("id").toString().startsWith("auto:")).toList(); }
    private Map<String, Object> note(String id) { return store.get(user, FeatureType.NOTIFICATION, id); }
    private Set<String> ids() { return new TreeSet<>(notes().stream().map(note -> note.get("id").toString()).toList()); }
    private void clear(String... kinds) { for (String kind : kinds) jdbc.update("DELETE FROM feature_record WHERE owner_id=? AND kind=?", user, kind); }
    /** 사용자가 그 시각에 알림을 지운 상태를 만든다. */
    private void dismiss(String id, String at) {
        var note = note(id);
        store.delete(user, FeatureType.NOTIFICATION, id, ((Number) note.get("version")).longValue());
        DueReminders.markDismissed(store, user, note, seoul(at));
    }

    private String routine(String title, String start, Map<String, Object> extra) {
        var body = new HashMap<String, Object>(Map.of("title", title, "startDate", start, "time", "19:00", "duration", 30, "days", EVERY_DAY, "goal", Map.of("count", 1, "unit", "회")));
        body.putAll(extra);
        return store.create(user, FeatureType.ROUTINE_RECORD, body).get("id").toString();
    }
    private void completed(String routine, String date, boolean done) { store.create(user, FeatureType.ROUTINE_COMPLETION, routine + "@" + date, Map.of("date", date, "completed", done, "routineId", routine)); }
    private TaskEntity task(String title, String due, String time) {
        var task = new TaskEntity(user, title, null, null, null, 30, due == null ? null : LocalDate.parse(due), null, null, null, null);
        if (time != null) task.changeDueTime(LocalTime.parse(time));
        return task;
    }
    private void tasks(TaskEntity... list) { when(tasks.findByUserIdAndDeletedAtIsNullOrderByDueAscCreatedAtAsc(user)).thenReturn(List.of(list)); }
    private void event(String title, String category, String start, String end) {
        store.create(user, FeatureType.SCHEDULE, Map.of("title", title, "category", category, "startDate", start.substring(0, 10), "startTime", start.substring(11), "endDate", end.substring(0, 10), "endTime", end.substring(11)));
    }
    /** 저장소는 고친 시각을 실제 시각으로 적으므로 시험 시각으로 맞춘다. */
    private void edited(String memo, String at) { jdbc.update("UPDATE feature_record SET updated_at=? WHERE owner_id=? AND kind='MEMO' AND record_id=?", seoul(at).toString(), user, memo); }
    private String memo(String title, String body, String at) {
        String id = store.create(user, FeatureType.MEMO, Map.of("title", title, "body", body)).get("id").toString();
        edited(id, at);
        return id;
    }

    /** 설정이 없거나 모두 꺼져 있으면 만들지 않고, 켠 규칙의 알림만 만든다. */
    @Test void nothingIsCreatedUntilARuleIsOn() {
        routine("스트레칭", "2026-11-01", Map.of());
        tasks(task("보고서", "2026-11-22", null));
        event("주간 회의", "업무", "2026-11-23T10:00", "2026-11-23T11:00");
        memo("장보기 #할일", "", "2026-11-23T09:00");
        assertEquals(0, run("2026-11-23T12:00"));
        rules(Map.of(STREAK, false, OVERDUE, false, REVIEW, false, MEMO, false));
        assertEquals(0, run("2026-11-23T12:00"));
        for (var rule : Map.of(STREAK, "auto:streak:", OVERDUE, "auto:overdue:", REVIEW, "auto:review:", MEMO, "auto:memo:").entrySet()) {
            on(rule.getKey());
            assertEquals(1, run("2026-11-23T12:00"), rule.getKey());
            assertTrue(notes().get(0).get("id").toString().startsWith(rule.getValue()), rule.getKey());
            assertEquals("자동화", notes().get(0).get("kind"));
            assertEquals(false, notes().get(0).get("read"));
            assertNull(notes().get(0).get("action"));
            clear("NOTIFICATION");
        }
    }

    @Test void streakNeedsExactlyNPlannedMisses() {
        String id = routine("스트레칭", "2026-11-20", Map.of());
        rules(Map.of(STREAK, true, "routineStreakDays", 4));
        assertEquals(0, run("2026-11-23T12:00"), "놓친 회차가 셋이고 오늘 회차는 세지 않는다");
        assertEquals(1, run("2026-11-24T00:00"));
        var note = note("auto:streak:" + id + ":start");
        assertEquals("‘스트레칭’ 루틴을 4번 연속 놓쳤어요", note.get("title"));
        assertEquals("/routines", note.get("link"));
        assertEquals(NEVER, note.get("expiresAt"));
        assertEquals(0, run("2026-11-25T00:00"), "같은 흐름에는 한 번만 알린다");
        assertEquals("‘스트레칭’ 루틴을 4번 연속 놓쳤어요", note("auto:streak:" + id + ":start").get("title"));
    }

    @Test void streakSkipsRestDaysAndPausedDays() {
        var rest = Map.of("frequency", "daily", "interval", 1, "endMode", "never", "exceptions", List.of(Map.of("date", "2026-11-21", "action", "skip")));
        String resting = routine("쉬는 날", "2026-11-20", Map.of("recurrence", rest));
        String paused = routine("중지한 기간", "2026-11-18", Map.of("pausedRanges", List.of(Map.of("from", "2026-11-19", "to", "2026-11-21"))));
        String weekdays = routine("월요일만", "2026-11-01", Map.of("days", List.of(1)));
        on(STREAK);
        // 11-23까지 쉬는 날 루틴은 20·22, 중지했던 루틴은 18·22를 놓쳤다. 월요일 루틴은 2·9·16을 놓쳤다
        assertEquals(1, run("2026-11-23T12:00"));
        assertEquals(Set.of("auto:streak:" + weekdays + ":start"), ids());
        assertEquals(2, run("2026-11-24T12:00"));
        assertEquals("‘쉬는 날’ 루틴을 3번 연속 놓쳤어요", note("auto:streak:" + resting + ":start").get("title"));
        assertEquals("‘중지한 기간’ 루틴을 3번 연속 놓쳤어요", note("auto:streak:" + paused + ":start").get("title"));
    }

    @Test void streakIgnoresMutedPausedDoneTodayAndOldRoutines() {
        on(STREAK);
        routine("알림 끔", "2026-11-01", Map.of("notify", false));
        routine("오늘 중지", "2026-11-01", Map.of("paused", true, "pausedFrom", "2026-11-23"));
        completed(routine("오늘 완료", "2026-11-01", Map.of()), "2026-11-23", true);
        assertEquals(0, run("2026-11-23T12:00"));
        // 10-19가 마지막 회차다. 35일 뒤까지는 알리고 36일째부터는 알리지 않는다
        String old = routine("끝난 루틴", "2026-10-01", Map.of("recurrence", Map.of("frequency", "daily", "interval", 1, "endMode", "until", "until", "2026-10-19")));
        assertEquals(0, run("2026-11-24T12:00"), "36일");
        clear("NOTIFICATION");
        assertEquals(1, run("2026-11-23T12:00"), "35일");
        assertEquals(Set.of("auto:streak:" + old + ":start"), ids());
        assertEquals("‘끝난 루틴’ 루틴을 19번 연속 놓쳤어요", notes().get(0).get("title"));
    }

    @Test void completingStartsANewStreak() {
        String id = routine("스트레칭", "2026-11-15", Map.of());
        on(STREAK);
        assertEquals(1, run("2026-11-18T12:00"));
        completed(id, "2026-11-18", true);
        completed(id, "2026-11-20", false);
        assertEquals(0, run("2026-11-21T12:00"), "19·20 두 번");
        assertEquals(1, run("2026-11-22T12:00"));
        assertEquals(Set.of("auto:streak:" + id + ":start", "auto:streak:" + id + ":2026-11-18"), ids());
        assertEquals("‘스트레칭’ 루틴을 3번 연속 놓쳤어요", note("auto:streak:" + id + ":2026-11-18").get("title"));
    }

    /** 마감 알림이 끝나는 순간부터 알린다. 두 구간은 겹치지도, 비지도 않는다. */
    @Test void overdueStartsWhereTheDueReminderEnds() {
        setting("profile", Map.of("dayStartHour", 5));
        var dated = task("보고서", "2026-11-22", null);
        var timed = task("치과", "2026-11-22", "03:30");
        on(OVERDUE);
        for (var each : List.of(Map.entry(dated, "2026-11-23T05:00:00"), Map.entry(timed, "2026-11-23T03:30:00"))) {
            tasks(each.getKey());
            String before = LocalDateTime.parse(each.getValue()).minusSeconds(1).toString();
            assertEquals(1, runDue(before), "마감 알림의 마지막 순간");
            assertEquals(0, run(before));
            clear("NOTIFICATION");
            assertEquals(0, runDue(each.getValue()));
            assertEquals(1, run(each.getValue()));
            assertEquals(Set.of("auto:overdue:" + each.getKey().getId() + ":2026-11-22" + (each.getKey() == timed ? "T03:30" : "")), ids());
        }
        var note = note("auto:overdue:" + timed.getId() + ":2026-11-22T03:30");
        assertEquals("‘치과’ 마감이 지났어요 (11월 22일)", note.get("title"));
        assertEquals("/tasks/" + timed.getId(), note.get("link"));
        assertEquals(seoul("2026-11-30T05:00").toString(), note.get("expiresAt"));
    }

    @Test void overdueStopsOnTheEighthDay() {
        tasks(task("보고서", "2026-11-22", null), task("치과", "2026-11-22", "15:00"));
        on(OVERDUE);
        assertEquals(0, run("2026-11-30T00:00:00"));
        assertEquals(2, run("2026-11-29T23:59:59"));
    }

    @Test void overdueIgnoresDoneCanceledAndUndated() {
        var done = task("끝낸 일", "2026-11-22", null); done.toggleStatus();
        var canceled = task("취소한 일", "2026-11-22", null); ReflectionTestUtils.setField(canceled, "status", TaskStatus.CANCELED);
        tasks(done, canceled, task("마감 없음", null, null));
        on(OVERDUE);
        assertEquals(0, run("2026-11-23T12:00"));
    }

    @Test void reviewIsOnePerDateAndNoneWhenReviewed() {
        event("설계 회의", "업무", "2026-11-23T14:00", "2026-11-23T15:00");
        event("주간 회의", "업무", "2026-11-23T10:00", "2026-11-23T11:00");
        event("점심 약속", "개인", "2026-11-23T08:00", "2026-11-23T09:00");
        on(REVIEW);
        assertEquals(0, run("2026-11-23T10:59:59"));
        assertEquals(1, run("2026-11-23T15:00"));
        var note = note("auto:review:2026-11-23");
        assertEquals("‘주간 회의’ 외 1건의 회고를 남겨 보세요", note.get("title"));
        assertEquals("/planner/daily?date=2026-11-23", note.get("link"));
        assertEquals(seoul("2026-11-25T00:00").toString(), note.get("expiresAt"));
        clear("NOTIFICATION");
        assertEquals(1, run("2026-11-23T11:00"));
        assertEquals("‘주간 회의’ 회고를 남겨 보세요", note("auto:review:2026-11-23").get("title"));
        assertEquals(0, run("2026-11-23T15:00"), "뒤에 일정이 더 끝나도 다시 만들지 않는다");
        clear("NOTIFICATION");
        store.create(user, FeatureType.REVIEW, "2026-11-23", Map.of("date", "2026-11-23", "body", "잘했다"));
        assertEquals(0, run("2026-11-23T15:00"));
    }

    @Test void reviewFollowsTheWorkCategoryLabel() {
        event("새 이름 일정", "회사", "2026-11-23T10:00", "2026-11-23T11:00");
        event("옛 이름 일정", "업무", "2026-11-23T08:00", "2026-11-23T09:00");
        on(REVIEW);
        var work = Map.of("id", "work", "label", "회사", "color", "slate", "subs", List.of());
        var personal = Map.of("id", "personal", "label", "업무", "color", "sage", "subs", List.of());
        setting("categories", Map.of("items", List.of(personal, work)));
        assertEquals(1, run("2026-11-23T12:00"));
        assertEquals("‘새 이름 일정’ 회고를 남겨 보세요", notes().get(0).get("title"));
        clear("NOTIFICATION");
        setting("categories", Map.of("items", List.of(personal)));
        assertEquals(0, run("2026-11-23T12:00"), "업무 분류를 지웠다");
        setting("categories", Map.of("items", "모양이 다른 값"));
        assertEquals(1, run("2026-11-23T12:00"));
        assertEquals("‘옛 이름 일정’ 회고를 남겨 보세요", notes().get(0).get("title"));
    }

    @Test void reviewUsesTheAccountDayForLateEvents() {
        setting("profile", Map.of("dayStartHour", 5));
        on(REVIEW);
        event("야간 배포", "업무", "2026-11-23T01:00", "2026-11-23T03:00");
        assertEquals(1, run("2026-11-23T04:00"));
        assertEquals(Set.of("auto:review:2026-11-22"), ids(), "하루 시작 시각 전에 끝난 일정은 전날에 속한다");
        clear("NOTIFICATION", "SCHEDULE");
        event("새벽 당직", "업무", "2026-11-22T20:00", "2026-11-23T05:00");
        assertEquals(1, run("2026-11-24T04:59:59"), "하루가 끝나는 순간에 끝난 일정은 그 하루에 속한다");
        assertEquals(Set.of("auto:review:2026-11-22"), ids());
        clear("NOTIFICATION");
        assertEquals(0, run("2026-11-24T05:00"), "그저께 일정은 알리지 않는다");
    }

    @Test void memoMatchesFlagOrTag() {
        on(MEMO);
        String at = "2026-11-23T09:00";
        var expected = new TreeSet<String>();
        String flagged = store.create(user, FeatureType.MEMO, Map.of("title", "표시한 메모", "actionable", true)).get("id").toString();
        edited(flagged, at); expected.add("auto:memo:" + flagged);
        for (String title : List.of("장보기 #할일", "#TODO 우유", "＃할일 전각", "#할일, 우유")) expected.add("auto:memo:" + memo(title, "", at));
        assertEquals(5, run("2026-11-23T12:00"));
        assertEquals(expected, ids());
        var note = note("auto:memo:" + flagged);
        assertEquals("‘표시한 메모’ 메모를 할 일로 옮겨 볼까요?", note.get("title"));
        assertEquals("/memos", note.get("link"));
        assertEquals(NEVER, note.get("expiresAt"));
        clear("NOTIFICATION", "MEMO");
        String inBody = memo("본문에만", "우유 사기\n#todo", at);
        String wideSpace = memo("전각 공백", "우유　#할일", at);
        assertEquals(2, run("2026-11-23T12:00"));
        assertEquals(new TreeSet<>(Set.of("auto:memo:" + inBody, "auto:memo:" + wideSpace)), ids());
        clear("NOTIFICATION", "MEMO");
        for (String title : List.of("#할일목록", "a#할일", "#todo-x", "#할일_2", "할일", "제목 #")) memo(title, "할일 정리", at);
        store.create(user, FeatureType.MEMO, Map.of("title", "표시 안 함", "actionable", false));
        assertEquals(0, run("2026-11-23T12:00"));
    }

    @Test void memoLooksBackSevenDays() {
        on(MEMO);
        String id = memo("장보기 #할일", "", "2026-11-16T12:00:00");
        assertEquals(0, run("2026-11-23T12:00:01"));
        assertEquals(1, run("2026-11-23T12:00:00"));
        clear("NOTIFICATION");
        edited(id, "2026-11-25T09:00");
        assertEquals(1, run("2026-11-26T12:00"), "고치면 고친 때부터 다시 센다");
    }

    /** 규칙마다 최근 것 다섯 개만 보고, 이미 만든 것과 지운 것도 자리를 차지한다. */
    @Test void everyRuleKeepsTheTopFive() {
        rules(Map.of(STREAK, true, OVERDUE, true, MEMO, true, REVIEW, true, "routineStreakDays", 1));
        var expected = new TreeSet<String>();
        var list = new ArrayList<TaskEntity>();
        for (int age = 6; age >= 1; age--) {
            LocalDate date = LocalDate.parse("2026-11-23").minusDays(age);
            String routine = routine("루틴 " + age, date.toString(), Map.of("recurrence", Map.of("frequency", "daily", "interval", 1, "endMode", "until", "until", date.toString())));
            String memo = memo("메모 " + age + " #할일", "", date + "T13:00");
            var task = task("할 일 " + age, date.toString(), null); list.add(task);
            event("회의 " + age, "업무", "2026-11-23T0" + age + ":00", "2026-11-23T0" + age + ":30");
            if (age < 6) expected.addAll(List.of("auto:streak:" + routine + ":start", "auto:memo:" + memo, "auto:overdue:" + task.getId() + ":" + date));
        }
        expected.add("auto:review:2026-11-23");
        tasks(list.toArray(TaskEntity[]::new));
        assertEquals(16, run("2026-11-23T12:00"));
        assertEquals(expected, ids());
        assertEquals("‘회의 1’ 외 5건의 회고를 남겨 보세요", note("auto:review:2026-11-23").get("title"), "회고는 날짜당 하나라 자르지 않고 건수로 센다");
        for (String id : expected) dismiss(id, "2026-11-23T12:00");
        assertEquals(0, run("2026-11-23T12:10"), "지운 것이 비운 자리를 여섯째가 채우지 않는다");
    }

    /** 지운 알림은 표지 기간이 지난 뒤 표지를 정리해도 다시 생기지 않는다. */
    @Test void dismissedOnesStayAwayForGood() {
        String routine = routine("스트레칭", "2026-11-19", Map.of());
        String memo = memo("장보기 #할일", "", "2026-11-22T09:00");
        var task = task("보고서", "2026-11-21", null); tasks(task);
        event("주간 회의", "업무", "2026-11-22T10:00", "2026-11-22T11:00");
        rules(Map.of(STREAK, true, OVERDUE, true, REVIEW, true, MEMO, true));
        assertEquals(4, run("2026-11-22T12:00"));
        for (String id : ids()) dismiss(id, "2026-11-22T12:00");
        assertEquals(0, run("2026-11-22T12:10"));
        runDue("2026-11-23T23:59:59");
        assertEquals(0, run("2026-11-23T23:59:59"), "회고를 만들 수 있는 마지막 순간");
        runDue("2026-11-28T23:59:59");
        assertEquals(0, run("2026-11-28T23:59:59"), "밀린 할 일을 만들 수 있는 마지막 순간");
        edited(memo, "2026-12-20T09:00");
        runDue("2026-12-20T12:00");
        assertEquals(0, run("2026-12-20T12:00"), "이어지는 흐름과 고친 메모");
        assertEquals(Set.of("auto:streak:" + routine + ":start", "auto:memo:" + memo), new TreeSet<>(store.all(user, FeatureType.DISMISSED_REMINDER).stream().map(mark -> mark.get("id").toString()).toList()), "끝난 규칙의 표지만 정리한다");
    }

    @Test void refreshWaitsFiveMinutesOnlyWhenARuleIsOn() {
        tasks(task("보고서", "2026-11-22", null));
        var clock = new Clock() {
            Instant now = seoul("2026-11-23T12:00");
            @Override public ZoneId getZone() { return ZoneOffset.UTC; }
            @Override public Clock withZone(ZoneId zone) { return this; }
            @Override public Instant instant() { return now; }
        };
        var service = automation(new DayPolicy(users, store, clock));
        assertEquals(0, service.refresh(user));
        on(OVERDUE);
        assertEquals(1, service.refresh(user), "꺼져 있던 동안의 호출은 간격에 세지 않는다");
        clear("NOTIFICATION");
        clock.now = clock.now.plus(Duration.ofMinutes(5)).minusSeconds(1);
        assertEquals(0, service.refresh(user));
        clock.now = clock.now.plusSeconds(1);
        assertEquals(1, service.refresh(user));
    }

    @Test void missingOrOddlyTypedSettingsMeanDefaults() {
        routine("스트레칭", "2026-11-20", Map.of());
        tasks(task("보고서", "2026-11-23", null));
        for (Object value : List.of("글자", List.of(STREAK), Map.of(STREAK, "true"), Map.of(STREAK, 1), Map.of("routineStreakDays", 1))) {
            setting("automation", value);
            assertEquals(0, run("2026-11-24T12:00"), value.toString());
        }
        assertEquals(1, runDue("2026-11-23T12:00"), "마감 알림은 그대로 생긴다");
        for (Object times : List.of(0, 99, 2.5, "1")) {
            rules(Map.of(STREAK, true, "routineStreakDays", times));
            assertEquals(0, run("2026-11-22T12:00"), "두 번 놓침, 횟수 " + times);
            assertEquals(1, run("2026-11-23T12:00"), "세 번 놓침, 횟수 " + times);
            clear("NOTIFICATION");
        }
    }

    /** 읽을 수 없는 행은 그 행만 빠지고 나머지 알림은 그대로 만든다. */
    @Test void unreadableRowsAreSkippedOneByOne() {
        String id = routine("스트레칭", "2026-11-01", Map.of());
        store.create(user, FeatureType.ROUTINE_RECORD, Map.of("title", "시작일 없음", "days", EVERY_DAY));
        store.create(user, FeatureType.ROUTINE_RECORD, Map.of("title", "요일 없음", "startDate", "2026-11-01"));
        store.create(user, FeatureType.ROUTINE_COMPLETION, id + "@x", Map.of("routineId", id, "completed", true));
        store.create(user, FeatureType.ROUTINE_COMPLETION, id + "@y", Map.of("routineId", id, "completed", true, "date", "11월 3일"));
        event("주간 회의", "업무", "2026-11-23T10:00", "2026-11-23T11:00");
        store.create(user, FeatureType.SCHEDULE, Map.of("title", "날짜 없음", "category", "업무", "startTime", "10:00", "endTime", "11:00"));
        store.create(user, FeatureType.SCHEDULE, Map.of("title", "시각 없음", "category", "업무", "startDate", "2026-11-23", "endDate", "2026-11-23"));
        String good = memo("장보기 #할일", "", "2026-11-23T09:00"), bad = memo("읽을 수 없음 #할일", "", "2026-11-23T09:00");
        jdbc.update("UPDATE feature_record SET updated_at='-' WHERE owner_id=? AND kind='MEMO' AND record_id=?", user, bad);
        rules(Map.of(STREAK, true, REVIEW, true, MEMO, true));
        assertEquals(3, run("2026-11-23T12:00"));
        assertEquals(Set.of("auto:streak:" + id + ":start", "auto:review:2026-11-23", "auto:memo:" + good), ids());
        assertEquals("‘주간 회의’ 회고를 남겨 보세요", note("auto:review:2026-11-23").get("title"));
        assertDoesNotThrow(() -> runDue("2026-11-23T18:50"));
    }
}
