// 알림에서 바로 처리(UF-126·UF-127): 완료는 한 번만, 이미 처리·기간 지남·대상 없음은 자료를 바꾸지 않고, 처리 결과는 알림에 남는다.
package kr.timebar.diary.records;

import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.IdempotencyKeys;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.task.TaskService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import java.time.*;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@SpringJUnitConfig(FeatureTestConfig.class)
class NotificationActionsTest {
    static final Instant NOW = Instant.parse("2026-11-23T05:00:00Z");
    @Autowired FeatureStore store;
    @Autowired ScheduleService schedules;
    @Autowired UserRepository users;
    @Autowired IdempotencyKeys idempotency;
    final TaskService tasks = mock(TaskService.class);
    NotificationActions actions;
    String user;

    @BeforeEach void setup() {
        user = UUID.randomUUID().toString();
        // 루틴 저장의 retro 판단도 같은 고정 시계를 쓰도록 RoutineRules·RecordService를 시험 안에서 만든다
        var days = new DayPolicy(users, store, Clock.fixed(NOW, ZoneOffset.UTC));
        actions = new NotificationActions(store, tasks, schedules, new RecordService(store, idempotency, new RoutineRules(days, store), days), days, Clock.fixed(NOW, ZoneOffset.UTC));
    }
    private String note(String expiresAt, boolean withAction) {
        var data = new LinkedHashMap<String, Object>(Map.of("title", "‘치과’ 마감이 15:00이에요", "kind", "마감", "link", "/tasks/T1", "read", false, "expiresAt", expiresAt));
        if (withAction) data.put("action", Map.of("kind", "task", "id", "T1"));
        String id = "due:task:T1:" + UUID.randomUUID();
        store.create(user, FeatureType.NOTIFICATION, id, data);
        return id;
    }
    private ErrorCode error(Runnable run) { return assertThrows(ApiException.class, run::run).errorCode(); }

    /** UT-221·UT-222: 완료하면 할 일을 한 번만 완료하고 알림은 처리됨·읽음이 된다. 다시 누르면(다른 기기) "이미 완료했어요"이고 할 일은 다시 바꾸지 않는다. */
    @Test void completeRunsOnceAndRecordsTheResult() {
        when(tasks.completeFromReminder(user, "T1")).thenReturn(true);
        String id = note("2026-11-24T00:00:00Z", true);
        var first = actions.apply(user, id, "complete");
        assertEquals("completed", first.get("result"));
        var stored = store.get(user, FeatureType.NOTIFICATION, id);
        assertEquals("completed", stored.get("handled"));
        assertEquals(true, stored.get("read"));
        var again = assertThrows(ApiException.class, () -> actions.apply(user, id, "complete"));
        assertEquals(ErrorCode.CONFLICT, again.errorCode());
        assertEquals("이미 완료했어요.", again.getMessage());
        verify(tasks, times(1)).completeFromReminder(user, "T1");
    }

    /** 다른 화면에서 먼저 끝낸 할 일이면 알림만 처리됨으로 바꾸고 result=already다. */
    @Test void alreadyDoneTaskOnlyClosesTheNotification() {
        when(tasks.completeFromReminder(user, "T1")).thenReturn(false);
        String id = note("2026-11-24T00:00:00Z", true);
        assertEquals("already", actions.apply(user, id, "complete").get("result"));
        assertEquals("completed", store.get(user, FeatureType.NOTIFICATION, id).get("handled"));
    }

    /** UT-223: 기간이 지난 알림, 처리 대상 없는 알림, 지워진 할 일은 자료를 바꾸지 않는다. 모르는 동작은 400이다. */
    @Test void expiredMissingOrDeletedTargetsChangeNothing() {
        String expired = note("2026-11-23T05:00:00Z", true);
        assertEquals(ErrorCode.CONFLICT, error(() -> actions.apply(user, expired, "complete")));
        assertNull(store.get(user, FeatureType.NOTIFICATION, expired).get("handled"));
        String plain = note("2026-11-24T00:00:00Z", false);
        assertEquals(ErrorCode.CONFLICT, error(() -> actions.apply(user, plain, "complete")));
        when(tasks.completeFromReminder(user, "T1")).thenThrow(new ApiException(ErrorCode.NOT_FOUND, "할 일을 찾을 수 없습니다."));
        String deleted = note("2026-11-24T00:00:00Z", true);
        assertEquals(ErrorCode.NOT_FOUND, error(() -> actions.apply(user, deleted, "complete")));
        assertNull(store.get(user, FeatureType.NOTIFICATION, deleted).get("handled"));
        assertEquals(ErrorCode.VALIDATION_FAILED, error(() -> actions.apply(user, deleted, "delete-task")));
        assertEquals(ErrorCode.NOT_FOUND, error(() -> actions.apply(UUID.randomUUID().toString(), deleted, "complete")), "다른 계정의 알림은 처리할 수 없다");
        verify(tasks, times(1)).completeFromReminder(user, "T1");
    }

    /** "10분 뒤"는 알림을 10분 뒤에 다시 보이게 하고 처리됨으로 바꾸지 않는다. 그 뒤에도 완료할 수 있다. */
    @Test void snoozeShowsTheNotificationAgainLater() {
        when(tasks.completeFromReminder(user, "T1")).thenReturn(true);
        String id = note("2026-11-24T00:00:00Z", true);
        assertEquals("snoozed", actions.apply(user, id, "snooze").get("result"));
        var stored = store.get(user, FeatureType.NOTIFICATION, id);
        assertEquals(NOW.plus(Duration.ofMinutes(10)).toString(), stored.get("showAfter"));
        assertNull(stored.get("handled"));
        assertEquals("completed", actions.apply(user, id, "complete").get("result"));
        assertNull(store.get(user, FeatureType.NOTIFICATION, id).get("showAfter"));
    }

    // ---- 루틴 알림(PR-09) ----
    static final String TODAY = "2026-11-23"; // NOW의 서울 날짜(월요일)

    private String routine(Map<String, Object> extra) {
        var data = new LinkedHashMap<String, Object>(Map.of("title", "스트레칭", "startDate", "2026-11-01", "time", "09:00", "duration", 20, "days", List.of(0, 1, 2, 3, 4, 5, 6), "goal", Map.of("count", 1, "unit", "회")));
        data.putAll(extra);
        String id = UUID.randomUUID().toString();
        store.create(user, FeatureType.ROUTINE_RECORD, id, data);
        return id;
    }
    private String routineNote(String routineId, String date, String expiresAt) {
        String id = "routine:" + routineId + ":" + date;
        store.create(user, FeatureType.NOTIFICATION, id, new LinkedHashMap<>(Map.of("title", "오늘 ‘스트레칭’ 루틴 09:00", "kind", "루틴", "link", "/routines", "read", false, "expiresAt", expiresAt,
                "action", Map.of("kind", "routine", "id", routineId, "date", date))));
        return id;
    }
    private String routineNote(String routineId) { return routineNote(routineId, TODAY, "2026-11-23T15:00:00Z"); }
    private Map<String, Object> routineRow(String id) { return store.get(user, FeatureType.ROUTINE_RECORD, id); }
    private List<?> exceptions(String id) { return (List<?>) ((Map<?, ?>) routineRow(id).get("recurrence")).get("exceptions"); }
    private Map<String, Object> note(String id) { return store.get(user, FeatureType.NOTIFICATION, id); }
    private void complete(String routineId, String date, boolean completed) { store.create(user, FeatureType.ROUTINE_COMPLETION, routineId + "@" + date, Map.of("routineId", routineId, "date", date, "completed", completed)); }
    private ApiException conflict(Runnable run, String message) { var e = assertThrows(ApiException.class, run::run); assertEquals(ErrorCode.CONFLICT, e.errorCode()); if (message != null) assertEquals(message, e.getMessage()); return e; }

    /** 건너뛰기는 오늘을 쉬는 날로 한 번만 추가하고(retro 아님), 같은 알림을 다시 누르면 거부하며, 통계는 그날을 분모에서 뺀다. */
    @Test void skipAddsTodayAsARestDayOnce() {
        String routine = routine(Map.of());
        complete(routine, "2026-11-22", true);
        String id = routineNote(routine);
        assertEquals("skipped", actions.apply(user, id, "skip").get("result"));
        assertEquals(List.of(Map.of("date", TODAY, "action", "skip")), exceptions(routine));
        assertEquals("skipped", note(id).get("handled"));
        assertEquals(true, note(id).get("read"));
        conflict(() -> actions.apply(user, id, "skip"), "이미 건너뛰었어요.");
        assertEquals(1, exceptions(routine).size());
        var history = schedules.history(user, routine, "2026-11-21", TODAY, LocalDate.parse(TODAY));
        assertEquals(1, history.get("skipped"));
        assertEquals(2, history.get("total"), "21일 미완료 + 22일 완료만 센다");
        assertEquals(50L, history.get("rate"));
    }

    /** 보낸 값이 그대로 돌아온다: 중지 기록·알림 설정·예전 recurrence 필드·이전 쉬는 날이 건너뛰기로 바뀌지 않는다. */
    @Test void skipKeepsEveryOtherRoutineField() {
        var extra = new LinkedHashMap<String, Object>();
        extra.put("body", "목·어깨"); extra.put("category", "운동"); extra.put("notify", true); extra.put("reminderMinutes", 15);
        extra.put("paused", true); extra.put("pausedFrom", "2026-11-25"); // 내일부터 중지 예정이라 오늘은 아직 회차다
        extra.put("pausedRanges", List.of(Map.of("from", "2026-11-05", "to", "2026-11-10")));
        extra.put("recurrence", Map.of("frequency", "daily", "interval", 1, "endMode", "never", "exceptions", List.of(Map.of("date", "2026-11-12", "action", "skip", "retro", true), Map.of("date", "2026-12-01", "action", "skip"))));
        String routine = routine(extra);
        var before = new LinkedHashMap<>(routineRow(routine));
        actions.apply(user, routineNote(routine), "skip");
        var after = new LinkedHashMap<>(routineRow(routine));
        assertEquals(3, exceptions(routine).size());
        assertEquals(Map.of("date", "2026-11-12", "action", "skip", "retro", true), exceptions(routine).get(0));
        assertEquals(Map.of("date", TODAY, "action", "skip"), exceptions(routine).get(2));
        for (var key : List.of("recurrence", "version", "updatedAt")) { before.remove(key); after.remove(key); }
        assertEquals(before, after);
    }

    /** recurrence가 없는 예전 루틴은 frequency none 규칙에 쉬는 날만 담아 days 기준 회차가 그대로다. */
    @Test void skipOnRoutineWithoutRecurrenceKeepsOccurrenceDays() {
        String routine = routine(Map.of("days", List.of(1))); // 월요일만
        actions.apply(user, routineNote(routine), "skip");
        var stored = routineRow(routine);
        assertEquals("none", ((Map<?, ?>) stored.get("recurrence")).get("frequency"));
        assertTrue(kr.timebar.diary.feature.RecurrenceRule.skipDates(stored.get("recurrence")).contains(LocalDate.parse(TODAY)));
        assertTrue(ScheduleService.planned(stored, LocalDate.parse("2026-11-30")));
        assertFalse(ScheduleService.planned(stored, LocalDate.parse("2026-11-24")));
        assertEquals(1, exceptions(routine).size());
    }

    /** 이미 완료한 날은 건너뛸 수 없다(DEC-75). 루틴과 알림은 그대로다. */
    @Test void skipRefusesADayAlreadyCompleted() {
        String routine = routine(Map.of());
        complete(routine, TODAY, true);
        String id = routineNote(routine);
        long version = ((Number) routineRow(routine).get("version")).longValue();
        conflict(() -> actions.apply(user, id, "skip"), "이미 완료했어요.");
        assertNull(routineRow(routine).get("recurrence"));
        assertEquals(version, ((Number) routineRow(routine).get("version")).longValue());
        assertNull(note(id).get("handled"));
    }

    /** 알림을 만든 뒤 루틴 화면에서 오늘을 쉬는 날로 바꿨으면 알림만 닫고 쉬는 날은 늘지 않는다. */
    @Test void skipOnAlreadyRestDayClosesTheNotification() {
        String routine = routine(Map.of("recurrence", Map.of("frequency", "daily", "interval", 1, "endMode", "never", "exceptions", List.of(Map.of("date", TODAY, "action", "skip")))));
        String id = routineNote(routine);
        var result = actions.apply(user, id, "skip");
        assertEquals("already", result.get("result"));
        assertEquals("skipped", note(id).get("handled"));
        assertEquals(1, exceptions(routine).size());
        assertEquals(1L, ((Number) routineRow(routine).get("version")).longValue(), "루틴은 다시 저장하지 않는다");
    }

    /** 완료는 오늘 회차 기록을 한 번 만들고, 이미 완료한 날은 already, 쉬는 날은 거부한다. 완료 안 함으로 남은 기록은 완료로 바꾼다. */
    @Test void completeRecordsTheRoutineOnceAndAlreadyWhenDone() {
        String routine = routine(Map.of());
        String id = routineNote(routine);
        assertEquals("completed", actions.apply(user, id, "complete").get("result"));
        var log = store.get(user, FeatureType.ROUTINE_COMPLETION, routine + "@" + TODAY);
        assertEquals(true, log.get("completed"));
        assertEquals("completed", note(id).get("handled"));
        assertEquals(true, note(id).get("read"));
        conflict(() -> actions.apply(user, id, "complete"), "이미 완료했어요.");

        String done = routine(Map.of()); complete(done, TODAY, true);
        String doneNote = routineNote(done);
        assertEquals("already", actions.apply(user, doneNote, "complete").get("result"));
        assertEquals("completed", note(doneNote).get("handled"));

        String unchecked = routine(Map.of()); complete(unchecked, TODAY, false);
        assertEquals("completed", actions.apply(user, routineNote(unchecked), "complete").get("result"));
        assertEquals(true, store.get(user, FeatureType.ROUTINE_COMPLETION, unchecked + "@" + TODAY).get("completed"));
        assertEquals(2L, ((Number) store.get(user, FeatureType.ROUTINE_COMPLETION, unchecked + "@" + TODAY).get("version")).longValue());

        String rest = routine(Map.of("recurrence", Map.of("frequency", "none", "exceptions", List.of(Map.of("date", TODAY, "action", "skip")))));
        String restNote = routineNote(rest);
        conflict(() -> actions.apply(user, restNote, "complete"), null);
        assertNull(note(restNote).get("handled"));
        assertTrue(store.optional(user, FeatureType.ROUTINE_COMPLETION, rest + "@" + TODAY).isEmpty());
    }

    /** 10분 뒤는 루틴 알림도 showAfter만 바꾸고 처리됨으로 만들지 않는다. */
    @Test void snoozeWorksForRoutineNotifications() {
        String routine = routine(Map.of());
        String id = routineNote(routine);
        assertEquals("snoozed", actions.apply(user, id, "snooze").get("result"));
        assertEquals(NOW.plus(Duration.ofMinutes(10)).toString(), note(id).get("showAfter"));
        assertNull(note(id).get("handled"));
        assertEquals("completed", actions.apply(user, id, "complete").get("result"));
    }

    /** 어제 알림·기간 지난 알림·지운 루틴·중지/비회차 루틴·할 일 알림 skip·모르는 action은 자료를 바꾸지 않는다. */
    @Test void routineActionsRejectStaleOrMissingTargets() {
        String routine = routine(Map.of());
        String yesterday = routineNote(routine, "2026-11-22", "2026-11-24T00:00:00Z");
        for (var action : List.of("complete", "skip")) conflict(() -> actions.apply(user, yesterday, action), "오늘 회차가 아니라 처리하지 않았어요.");
        assertNull(note(yesterday).get("handled"));
        assertNull(routineRow(routine).get("recurrence"));
        assertTrue(store.optional(user, FeatureType.ROUTINE_COMPLETION, routine + "@2026-11-22").isEmpty());

        String expired = routineNote(routine, TODAY, NOW.toString());
        conflict(() -> actions.apply(user, expired, "skip"), "기간이 지난 알림이라 처리하지 않았어요.");
        assertNull(routineRow(routine).get("recurrence"));

        String gone = routine(Map.of());
        String goneNote = routineNote(gone);
        store.delete(user, FeatureType.ROUTINE_RECORD, gone, ((Number) routineRow(gone).get("version")).longValue());
        for (var action : List.of("complete", "skip")) assertEquals(ErrorCode.NOT_FOUND, error(() -> actions.apply(user, goneNote, action)));
        assertNull(note(goneNote).get("handled"));

        String paused = routine(Map.of("paused", true)); String pausedNote = routineNote(paused);
        String wed = routine(Map.of("days", List.of(3))); String wedNote = routineNote(wed); // 수요일만
        for (var target : List.of(Map.entry(paused, pausedNote), Map.entry(wed, wedNote))) for (var action : List.of("complete", "skip")) {
            conflict(() -> actions.apply(user, target.getValue(), action), null);
            assertNull(note(target.getValue()).get("handled"));
            assertNull(routineRow(target.getKey()).get("recurrence"));
            assertTrue(store.optional(user, FeatureType.ROUTINE_COMPLETION, target.getKey() + "@" + TODAY).isEmpty());
        }

        String task = note("2026-11-24T00:00:00Z", true);
        conflict(() -> actions.apply(user, task, "skip"), "이 알림은 건너뛸 수 없어요.");
        assertNull(note(task).get("handled"));
        assertEquals(ErrorCode.VALIDATION_FAILED, error(() -> actions.apply(user, yesterday, "delete")));
    }

    /** "오늘"은 사용자 시간대 기준이다. 서울과 날짜가 다른 시간대에서도 그 시간대의 오늘 알림은 처리된다. */
    @Test void routineActionUsesTheUsersToday() {
        var entity = mock(UserEntity.class);
        when(entity.getTimeZone()).thenReturn("America/Los_Angeles");
        when(users.findById(user)).thenReturn(Optional.of(entity));
        String la = "2026-11-22"; // NOW(05:00Z)는 로스앤젤레스에서 11-22 21:00이다
        String doneRoutine = routine(Map.of()); String skipRoutine = routine(Map.of());
        assertEquals("completed", actions.apply(user, routineNote(doneRoutine, la, "2026-11-23T08:00:00Z"), "complete").get("result"));
        assertEquals("skipped", actions.apply(user, routineNote(skipRoutine, la, "2026-11-23T08:00:00Z"), "skip").get("result"));
        assertEquals(List.of(Map.of("date", la, "action", "skip")), exceptions(skipRoutine));
        String seoulDay = routineNote(routine(Map.of()), TODAY, "2026-11-24T08:00:00Z");
        conflict(() -> actions.apply(user, seoulDay, "complete"), "오늘 회차가 아니라 처리하지 않았어요.");
    }

    // ---- 하루 시작 시각·서울 밖 시간대 계정의 알림 처리 날짜(PR-09 후속 3, DEC-84) ----
    /** 정한 시각(UTC)으로 시계를 고정한 알림 처리 서비스. */
    private NotificationActions actionsAt(String utc) {
        var clock = Clock.fixed(Instant.parse(utc), ZoneOffset.UTC);
        var days = new DayPolicy(users, store, clock);
        return new NotificationActions(store, tasks, new ScheduleService(store, days), new RecordService(store, idempotency, new RoutineRules(days, store), days), days, clock);
    }
    private void account(String zoneId, int startHour) {
        var entity = mock(UserEntity.class);
        when(entity.getTimeZone()).thenReturn(zoneId);
        when(users.findById(user)).thenReturn(Optional.of(entity));
        if (startHour > 0) store.create(user, FeatureType.SETTING, "profile", Map.of("value", Map.of("dayStartHour", startHour)));
    }

    /** 시작 4시 계정에서 화 01:55(서울)의 월요일 새벽 루틴 알림은 월요일 날짜로 완료·건너뛰기·10분 뒤가 모두 되고, 만료(화 04:00)가 지난 화 04:05에는 409다. */
    @Test void dawnRoutineAlertIsHandledOnItsOwnMondayDate() {
        account("Asia/Seoul", 4);
        String monday = "2026-11-23";
        var tuesdayDawn = actionsAt("2026-11-23T16:55:00Z"); // 서울 화 01:55
        String expires = "2026-11-23T19:00:00Z"; // 서울 화 04:00
        String done = routine(Map.of("time", "02:00")), skipped = routine(Map.of("time", "02:00")), snoozed = routine(Map.of("time", "02:00"));

        assertEquals("completed", tuesdayDawn.apply(user, routineNote(done, monday, expires), "complete").get("result"));
        assertEquals(true, store.get(user, FeatureType.ROUTINE_COMPLETION, done + "@" + monday).get("completed"));
        assertTrue(store.optional(user, FeatureType.ROUTINE_COMPLETION, done + "@2026-11-24").isEmpty(), "화요일 날짜로는 기록하지 않는다");

        assertEquals("skipped", tuesdayDawn.apply(user, routineNote(skipped, monday, expires), "skip").get("result"));
        assertEquals(List.of(Map.of("date", monday, "action", "skip")), exceptions(skipped));

        String snoozeNote = routineNote(snoozed, monday, expires);
        assertEquals("snoozed", tuesdayDawn.apply(user, snoozeNote, "snooze").get("result"));
        assertEquals(Instant.parse("2026-11-23T17:05:00Z").toString(), note(snoozeNote).get("showAfter"));
        assertNull(note(snoozeNote).get("handled"));

        var afterExpiry = actionsAt("2026-11-23T19:05:00Z"); // 서울 화 04:05
        for (var action : List.of("complete", "skip", "snooze")) conflict(() -> afterExpiry.apply(user, snoozeNote, action), "기간이 지난 알림이라 처리하지 않았어요.");
        assertNull(note(snoozeNote).get("handled"));
    }

    /** 오클랜드(UTC+13)·로스앤젤레스(UTC-8) 계정은 자기 오늘의 알림은 처리하고 서울 날짜의 알림은 409다. 서울과 날짜가 갈리는 시각으로 확인한다. */
    @Test void aheadAndBehindAccountsHandleOnlyTheirOwnToday() {
        account("Pacific/Auckland", 0);
        var auckland = actionsAt("2026-11-23T14:00:00Z"); // 서울 11-23 23:00, 오클랜드 11-24 03:00
        String routine = routine(Map.of());
        conflict(() -> auckland.apply(user, routineNote(routine, "2026-11-23", "2026-11-24T14:00:00Z"), "complete"), "오늘 회차가 아니라 처리하지 않았어요.");
        assertEquals("completed", auckland.apply(user, routineNote(routine, "2026-11-24", "2026-11-24T14:00:00Z"), "complete").get("result"));

        user = UUID.randomUUID().toString();
        account("America/Los_Angeles", 0);
        var la = actionsAt("2026-11-23T17:00:00Z"); // 서울 11-24 02:00, 로스앤젤레스 11-23 09:00
        String laRoutine = routine(Map.of());
        conflict(() -> la.apply(user, routineNote(laRoutine, "2026-11-24", "2026-11-24T17:00:00Z"), "skip"), "오늘 회차가 아니라 처리하지 않았어요.");
        assertEquals("skipped", la.apply(user, routineNote(laRoutine, "2026-11-23", "2026-11-24T17:00:00Z"), "skip").get("result"));
    }

    /** 다른 계정의 알림 id, 또는 다른 계정의 루틴을 가리키는 알림은 NOT_FOUND이고 아무것도 쓰지 않는다. */
    @Test void otherUsersNotificationOrRoutineIsNotFoundAndNothingIsWritten() {
        String routine = routine(Map.of());
        String id = routineNote(routine);
        String stranger = UUID.randomUUID().toString();
        for (String action : List.of("complete", "skip", "snooze")) assertEquals(ErrorCode.NOT_FOUND, error(() -> actions.apply(stranger, id, action)), action);
        assertNull(note(id).get("handled"));
        assertNull(routineRow(routine).get("recurrence"));
        // 낯선 사용자의 알림이 내 루틴 id를 가리키는 경우: 낯선 사용자에게는 그 루틴이 없다
        var other = new NotificationActions(store, tasks, schedules, new RecordService(store, idempotency, new RoutineRules(new DayPolicy(users, store, Clock.fixed(NOW, ZoneOffset.UTC)), store), new DayPolicy(users, store, Clock.fixed(NOW, ZoneOffset.UTC))), new DayPolicy(users, store, Clock.fixed(NOW, ZoneOffset.UTC)), Clock.fixed(NOW, ZoneOffset.UTC));
        store.create(stranger, FeatureType.NOTIFICATION, "routine:" + routine + ":" + TODAY, new LinkedHashMap<>(Map.of("title", "x", "kind", "루틴", "link", "/routines", "read", false, "expiresAt", "2026-11-23T15:00:00Z", "action", Map.of("kind", "routine", "id", routine, "date", TODAY))));
        for (String action : List.of("complete", "skip")) assertEquals(ErrorCode.NOT_FOUND, error(() -> other.apply(stranger, "routine:" + routine + ":" + TODAY, action)), action);
        assertNull(store.get(stranger, FeatureType.NOTIFICATION, "routine:" + routine + ":" + TODAY).get("handled"));
        assertNull(routineRow(routine).get("recurrence"));
        assertTrue(store.optional(stranger, FeatureType.ROUTINE_COMPLETION, routine + "@" + TODAY).isEmpty());
        assertTrue(store.optional(user, FeatureType.ROUTINE_COMPLETION, routine + "@" + TODAY).isEmpty());
    }

    // ---- PR-09 후속 ----
    /** 쉬는 날이 한도(366개)에 닿아 있으면 건너뛰기는 400으로 끝나고 알림·루틴은 처리되지 않은 채 남는다. */
    @Test void skipAtTheRestDayLimitFailsAndLeavesTheNotificationOpen() {
        var many = new ArrayList<Object>();
        for (int i = 0; i < 366; i++) many.add(Map.of("date", LocalDate.parse("2027-01-01").plusDays(i).toString(), "action", "skip"));
        String routine = routine(Map.of("recurrence", Map.of("frequency", "daily", "interval", 1, "endMode", "never", "exceptions", many)));
        String id = routineNote(routine);
        long version = ((Number) routineRow(routine).get("version")).longValue();
        var limit = assertThrows(ApiException.class, () -> actions.apply(user, id, "skip"));
        assertEquals(ErrorCode.VALIDATION_FAILED, limit.errorCode());
        assertEquals("쉬는 날·회차 변경은 반복마다 최대 366개입니다.", limit.getMessage());
        assertNull(note(id).get("handled"));
        assertEquals(false, note(id).get("read"));
        assertEquals(version, ((Number) routineRow(routine).get("version")).longValue());
        assertEquals(366, exceptions(routine).size());
    }

    /** 어제 날짜 알림은 10분 뒤로 미룰 수도 없다. 알림은 그대로 남는다. */
    @Test void snoozeRejectsAYesterdayRoutineNotification() {
        String routine = routine(Map.of());
        String yesterday = routineNote(routine, "2026-11-22", "2026-11-24T00:00:00Z");
        conflict(() -> actions.apply(user, yesterday, "snooze"), "오늘 회차가 아니라 처리하지 않았어요.");
        assertNull(note(yesterday).get("showAfter"));
        assertNull(note(yesterday).get("handled"));
    }

    /** 루틴 행 잠금을 기다리는 사이 커밋된 완료를 이어지는 읽기가 보도록 apply는 READ_COMMITTED로 돈다(DEC-80). 서비스를 new로 만드는 시험이라 애노테이션으로 확인하고, 실제 MySQL 확인은 scripts/tests/skip-vs-complete-race.mjs로 한다. */
    @Test void applyReadsCommittedSoItSeesCompletionsCommittedWhileWaitingOnTheLock() throws Exception {
        var tx = NotificationActions.class.getMethod("apply", String.class, String.class, String.class).getAnnotation(org.springframework.transaction.annotation.Transactional.class);
        assertNotNull(tx);
        assertEquals(org.springframework.transaction.annotation.Isolation.READ_COMMITTED, tx.isolation());
    }
}
