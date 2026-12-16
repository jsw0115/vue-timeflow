// 알림에서 바로 처리(UF-126): 할 일 마감 알림의 "완료"·"10분 뒤"와 루틴 알림의 "완료"·"오늘 건너뛰기"·"10분 뒤"(PR-09). 알림 행을 잠가 여러 기기에서 눌러도 한 번만 처리하고, 처리 결과는 알림에 남겨 다른 기기에도 보인다(UF-127).
package kr.timebar.diary.records;

import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.feature.FeatureInput;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.feature.RecurrenceRule;
import kr.timebar.diary.task.TaskService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import java.time.*;
import java.util.*;

@Service
@Transactional
public class NotificationActions {
    public static final Duration SNOOZE = Duration.ofMinutes(10);
    private final FeatureStore store;
    private final TaskService tasks;
    private final ScheduleService schedules;
    private final RecordService records;
    private final DayPolicy days;
    private final Clock clock;
    @Autowired
    public NotificationActions(FeatureStore store, TaskService tasks, ScheduleService schedules, RecordService records, DayPolicy days) { this(store, tasks, schedules, records, days, Clock.systemUTC()); }
    NotificationActions(FeatureStore store, TaskService tasks, ScheduleService schedules, RecordService records, DayPolicy days, Clock clock) {
        this.store = store; this.tasks = tasks; this.schedules = schedules; this.records = records; this.days = days; this.clock = clock;
    }

    /**
     * action은 complete·snooze·skip(루틴 알림만)이다. 처리한 알림·기간이 지난 알림·처리 대상이 없는 알림은 자료를 바꾸지 않고 409로 이유를 알린다.
     * 할 일·루틴이 이미 끝나 있었으면(skip은 이미 쉬는 날) 알림만 처리됨으로 바꾸고 result=already를 돌려준다.
     * 처리한 알림의 handled는 completed 또는 skipped다.
     * 격리 수준은 READ_COMMITTED다. 루틴 행 잠금을 기다리는 사이 다른 요청이 커밋한 완료 기록을 뒤이은 읽기가 보도록 한다(DEC-80).
     */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String,Object> apply(String user, String id, String action) {
        FeatureInput.choice(Map.of("action", action), "action", "complete", "snooze", "skip");
        var row = store.lock(user, FeatureType.NOTIFICATION, id);
        if (!(row.get("action") instanceof Map<?,?> target) || !(target.get("kind") instanceof String kind) || !(kind.equals("task") || kind.equals("routine"))) throw new ApiException(ErrorCode.CONFLICT, "이 알림에는 바로 처리할 일이 없어요.");
        boolean routine = kind.equals("routine");
        if (!routine && action.equals("skip")) throw new ApiException(ErrorCode.CONFLICT, "이 알림은 건너뛸 수 없어요.");
        Object handled = row.get("handled");
        if (handled != null) throw new ApiException(ErrorCode.CONFLICT, "completed".equals(handled) ? "이미 완료했어요." : "skipped".equals(handled) ? "이미 건너뛰었어요." : "이미 처리한 알림이에요.");
        Instant now = clock.instant();
        if (row.get("expiresAt") != null && !Instant.parse(row.get("expiresAt").toString()).isAfter(now)) throw new ApiException(ErrorCode.CONFLICT, "기간이 지난 알림이라 처리하지 않았어요.");
        var data = new LinkedHashMap<String,Object>(FeatureStore.payload(row));
        String result;
        if (action.equals("snooze")) {
            if (routine) day(user, target);
            data.put("showAfter", now.plus(SNOOZE).toString()); data.put("read", false);
            result = "snoozed";
        } else {
            if (routine) {
                LocalDate date = day(user, target);
                String routineId = target.get("id").toString();
                if (action.equals("complete")) result = schedules.completeFromReminder(user, routineId, date) ? "completed" : "already";
                else result = skipToday(user, routineId, date) ? "skipped" : "already";
            } else result = tasks.completeFromReminder(user, target.get("id").toString()) ? "completed" : "already";
            data.put("handled", action.equals("skip") ? "skipped" : "completed"); data.put("read", true); data.remove("showAfter");
        }
        var saved = store.replace(user, FeatureType.NOTIFICATION, id, ((Number) row.get("version")).longValue(), data);
        return Map.of("result", result, "notification", saved);
    }

    /** 루틴 알림의 날짜가 사용자의 오늘이 아니면 거부한다. 서울 고정이 아니라 사용자 시간대·하루 시작 시각 기준이다. */
    private LocalDate day(String user, Map<?,?> target) {
        LocalDate date;
        try { date = LocalDate.parse(String.valueOf(target.get("date"))); }
        catch (java.time.format.DateTimeParseException e) { throw new ApiException(ErrorCode.CONFLICT, "이 알림에는 바로 처리할 일이 없어요."); }
        if (!date.equals(days.of(user).today())) throw new ApiException(ErrorCode.CONFLICT, "오늘 회차가 아니라 처리하지 않았어요.");
        return date;
    }

    /**
     * 오늘을 쉬는 날로 추가한다. 이미 쉬는 날이면 false. 완료한 날은 거부한다(DEC-75).
     * 저장은 루틴 수정과 같은 경로(RecordService.update)로 해 검증·중지 기록·쉬는 날 한도를 그대로 거친다.
     * recurrence가 없는 예전 루틴은 frequency none 규칙에 쉬는 날만 담아, 회차는 계속 days로 정한다.
     */
    private boolean skipToday(String user, String routineId, LocalDate date) {
        var routine = store.lock(user, FeatureType.ROUTINE_RECORD, routineId);
        if (RecurrenceRule.skipDates(routine.get("recurrence")).contains(date)) return false;
        if (store.optional(user, FeatureType.ROUTINE_COMPLETION, routineId + "@" + date).map(log -> Boolean.TRUE.equals(log.get("completed"))).orElse(false)) throw new ApiException(ErrorCode.CONFLICT, "이미 완료했어요.");
        if (!ScheduleService.planned(routine, date)) throw new ApiException(ErrorCode.CONFLICT, "오늘 회차가 아니라 처리하지 않았어요.");
        var body = new LinkedHashMap<String,Object>();
        for (String field : FeatureType.ROUTINE_RECORD.fields()) if (routine.get(field) != null) body.put(field, routine.get(field));
        var rule = new LinkedHashMap<String,Object>(routine.get("recurrence") == null ? Map.of("frequency", "none") : FeatureInput.object(routine.get("recurrence")));
        var exceptions = new ArrayList<Object>(rule.get("exceptions") instanceof List<?> list ? list : List.of());
        exceptions.add(Map.of("date", date.toString(), "action", "skip"));
        rule.put("exceptions", exceptions);
        body.put("recurrence", rule);
        body.put("version", routine.get("version"));
        records.update(user, FeatureType.ROUTINE_RECORD, routineId, body);
        return true;
    }
}
