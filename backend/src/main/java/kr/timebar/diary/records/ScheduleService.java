// 여러 날 일정과 반복 루틴의 회차 조회 및 날짜별 완료 기록을 처리한다.
package kr.timebar.diary.records;

import kr.timebar.diary.feature.*;
import kr.timebar.diary.common.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
@Transactional
public class ScheduleService {
    private static final Logger log = LoggerFactory.getLogger(ScheduleService.class);
    private final FeatureStore store;
    private final DayPolicy days;
    @Autowired
    public ScheduleService(FeatureStore store, DayPolicy days) { this.store = store; this.days = days; }
    public List<Map<String,Object>> occurrences(String user, String from, String to) {
        LocalDate start = FeatureInput.date(from), end = FeatureInput.date(to);
        if (end.isBefore(start) || ChronoUnit.DAYS.between(start, end) > 366) FeatureInput.fail("조회 기간은 최대 367일입니다.");
        List<Map<String,Object>> result = new ArrayList<>();
        for (var event : store.all(user, FeatureType.SCHEDULE)) {
            // 날짜를 읽을 수 없는 일정은 그 행만 빼서 나머지 일정과 알림을 살린다
            LocalDate first = readDate(event.get("startDate")), last = readDate(event.get("endDate"));
            if (first == null || last == null) { log.warn("날짜를 읽을 수 없는 일정을 건너뜁니다. id={}", event.get("id")); continue; }
            long span = ChronoUnit.DAYS.between(first, last);
            var overrides = RecurrenceRule.overrides(event.get("recurrence"));
            for (LocalDate day : RecurrenceRule.dates(event.get("startDate").toString(), event.get("recurrence"), start.minusDays(span), end)) {
                var row = new LinkedHashMap<>(event); row.put("sourceId", event.get("id")); row.put("occurrenceKey", event.get("id") + ":" + day);
                row.put("startDate", day.toString()); row.put("endDate", day.plusDays(span).toString());
                // 회차 하나만 바꾼 제목·시각은 그 회차에만 적용한다. 통계도 이 값으로 계획 시간을 센다
                var changed = overrides.get(day);
                if (changed != null) { row.putAll(changed); row.put("overridden", true); }
                result.add(row);
            }
        }
        return result;
    }
    public Map<String,Object> complete(String user, String id, String date, Map<String,Object> body) {
        FeatureInput.keys(body, Set.of("completed", "version")); if (!(body.get("completed") instanceof Boolean)) FeatureInput.fail("completed는 boolean입니다.");
        var routine = store.lock(user, FeatureType.ROUTINE_RECORD, id); LocalDate day = FeatureInput.date(date);
        if (day.isAfter(days.of(user).today()) || !planned(routine, day)) FeatureInput.fail("루틴 회차 날짜를 확인해주세요.");
        if (RecurrenceRule.skipDates(routine.get("recurrence")).contains(day)) FeatureInput.fail("쉬는 날로 정한 날짜입니다. 쉬는 날을 해제한 뒤 기록해주세요.");
        var data = Map.of("routineId", id, "date", date, "completed", body.get("completed")); String key = id + "@" + date;
        var previous = store.optional(user, FeatureType.ROUTINE_COMPLETION, key);
        if (previous.isEmpty()) return store.create(user, FeatureType.ROUTINE_COMPLETION, key, data);
        if (previous.get().get("completed").equals(body.get("completed"))) return previous.get();
        return store.replace(user, FeatureType.ROUTINE_COMPLETION, key, FeatureInput.existingVersion(body), data);
    }
    /**
     * 알림에서 바로 완료한다(PR-09). 호출한 NotificationActions.day가 알림 날짜를 사용자 시간대·하루 시작 시각 기준 오늘과 비교해 확인하므로 여기서는 미래 검사를 하지 않는다.
     * 이미 완료한 날이면 false, 완료로 바꿨으면 true. 루틴이 없으면 NOT_FOUND, 회차가 아니거나 쉬는 날이면 CONFLICT.
     */
    public boolean completeFromReminder(String user, String routineId, LocalDate day) {
        var routine = store.lock(user, FeatureType.ROUTINE_RECORD, routineId);
        if (!planned(routine, day)) throw new ApiException(ErrorCode.CONFLICT, "오늘 회차가 아니라 처리하지 않았어요.");
        if (RecurrenceRule.skipDates(routine.get("recurrence")).contains(day)) throw new ApiException(ErrorCode.CONFLICT, "쉬는 날로 정한 날짜라 완료하지 않았어요.");
        String key = routineId + "@" + day;
        var previous = store.optional(user, FeatureType.ROUTINE_COMPLETION, key);
        if (previous.isPresent() && Boolean.TRUE.equals(previous.get().get("completed"))) return false;
        var data = Map.<String,Object>of("routineId", routineId, "date", day.toString(), "completed", true);
        if (previous.isEmpty()) store.create(user, FeatureType.ROUTINE_COMPLETION, key, data);
        else store.replace(user, FeatureType.ROUTINE_COMPLETION, key, ((Number) previous.get().get("version")).longValue(), data);
        return true;
    }
    public Map<String,Object> history(String user, String id, String from, String to) { return history(user, id, from, to, days.of(user).today()); }
    Map<String,Object> history(String user, String id, String from, String to, LocalDate today) {
        var routine = store.get(user, FeatureType.ROUTINE_RECORD, id); LocalDate start = FeatureInput.date(from), end = FeatureInput.date(to);
        if (end.isBefore(start) || ChronoUnit.DAYS.between(start, end) > 366) FeatureInput.fail("조회 기간은 최대 367일입니다.");
        // 화면이 완료를 바꿀 때 보낼 수 있게 그날 수행 기록의 version도 함께 준다(없으면 0, PR-07 5단계)
        Map<String,Boolean> logs = new HashMap<>(); Map<String,Long> versions = new HashMap<>();
        for (var row : store.all(user, FeatureType.ROUTINE_COMPLETION)) if (id.equals(row.get("routineId"))) { logs.put(row.get("date").toString(), Boolean.TRUE.equals(row.get("completed"))); versions.put(row.get("date").toString(), ((Number) row.get("version")).longValue()); }
        Set<LocalDate> skipped = RecurrenceRule.skipDates(routine.get("recurrence"));
        // Q-05: 쉬는 날과 반복에 없는 날은 계산에서 빼고, 지난 미완료 회차만 연속 기록을 끊는다. 오늘·미래의 미완료 회차는 아직 놓친 날이 아니다.
        List<Map<String,Object>> rows = new ArrayList<>(); int done = 0, total = 0, rest = 0, streak = 0, best = 0;
        for (LocalDate day = start; !day.isAfter(end); day = day.plusDays(1)) {
            if (!planned(routine, day)) continue;
            boolean completed = logs.getOrDefault(day.toString(), false); String status;
            if (skipped.contains(day)) { status = "skipped"; rest++; }
            else if (completed) { status = "done"; done++; total++; streak++; best = Math.max(best, streak); }
            else if (!day.isBefore(today)) status = "pending";
            else { status = "missed"; total++; streak = 0; }
            rows.add(Map.of("date", day.toString(), "completed", completed, "status", status, "version", versions.getOrDefault(day.toString(), 0L)));
        }
        return Map.of("routineId", id, "items", rows, "done", done, "total", total, "skipped", rest, "rate", total == 0 ? 0 : Math.round(100.0 * done / total), "streak", streak, "best", best);
    }
    /** 반복 규칙(없으면 요일)으로 정한 회차인지 본다. 쉬는 날 예외는 호출하는 쪽에서 따로 확인한다. */
    static boolean planned(Map<String,Object> routine, LocalDate day) {
        // 중지는 중지한 날부터, 지난 중지 기간은 그 기간만 뺀다(Q-20)
        LocalDate start = readDate(routine.get("startDate"));
        if (start == null || RoutineRules.paused(routine, day) || day.isBefore(start)) return false;
        if (routine.get("recurrence") != null && !"none".equals(FeatureInput.object(routine.get("recurrence")).get("frequency"))) return !RecurrenceRule.plannedDates(routine.get("startDate").toString(), routine.get("recurrence"), day, day).isEmpty();
        return routine.get("days") instanceof List<?> weekdays && weekdays.stream().anyMatch(value -> value instanceof Number number && number.intValue() == day.getDayOfWeek().getValue() % 7);
    }
    /** 저장된 날짜를 읽는다. 없거나 형식이 틀리면 null이다. */
    static LocalDate readDate(Object value) {
        try { return FeatureInput.date(String.valueOf(value)); } catch (ApiException e) { return null; }
    }
}
