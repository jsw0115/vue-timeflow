// 할 일·지원 마감·D-Day 알림(Q-32). 모든 계정을 도는 예약 작업 없이, 사용자가 앱·알림함을 열 때 그 사용자의 다가오는 마감만 계산해 알림을 만든다.
package kr.timebar.diary.records;

import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.feature.FeatureInput;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.RecurrenceRule;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.task.TaskEntity;
import kr.timebar.diary.task.TaskRepository;
import kr.timebar.diary.task.TaskStatus;
import org.springframework.stereotype.Service;
import java.time.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class DueReminders {
    /** 시각 있는 할 일을 몇 분 전에 알릴지. 사용자 설정 notifications.dueLeadMinutes, 기본 60. */
    public static final List<Integer> LEAD_MINUTES = List.of(0, 10, 30, 60, 180, 1440);
    /** 지원 마감·면접을 며칠 전에 알릴지. 사용자 설정 notifications.applicationLeadDays, 기본은 커리어 목표에 따라 1 또는 3. */
    public static final List<Integer> LEAD_DAYS = List.of(0, 1, 3, 7);
    /** 같은 사용자는 5분에 한 번만 다시 계산한다. 서버 한 대의 메모리에 두며, 여러 대면 대마다 따로 센다. */
    static final Duration MIN_INTERVAL = Duration.ofMinutes(5);
    private static final Set<String> CLOSED = Set.of("accepted", "rejected", "withdrawn");
    private final FeatureStore store;
    private final TaskRepository tasks;
    private final DayPolicy days;
    private final Map<String, Instant> lastRun = new ConcurrentHashMap<>();

    public DueReminders(FeatureStore store, TaskRepository tasks, DayPolicy days) { this.store = store; this.tasks = tasks; this.days = days; }

    /** 앱·알림함을 열 때 부른다. 5분 안에 다시 부르면 계산하지 않는다. 만든 알림 수를 돌려준다. */
    public int refresh(String user) {
        var day = days.of(user);
        Instant now = day.clock().instant();
        Instant previous = lastRun.get(user);
        if (previous != null && Duration.between(previous, now).compareTo(MIN_INTERVAL) < 0) return 0;
        lastRun.put(user, now);
        return generate(user, day, now);
    }

    /** 지운 알림 표지를 남기는 기간. 마감·루틴 알림이 만들어지는 구간(할 일 마감 하루 뒤까지)보다 길다. */
    static final Duration DISMISSED_KEEP = Duration.ofDays(7);

    /** 사용자가 알림 행을 지울 때 부른다. due:·routine: 알림이면 같은 ID를 다시 만들지 않도록 표지를 남긴다. 알림이 사라질 때(expiresAt)와 지운 뒤 7일 중 늦은 때까지 둔다. */
    static void markDismissed(FeatureStore store, String user, Map<String,Object> note, Instant at) {
        String id = note.get("id").toString();
        if (!id.startsWith("due:") && !id.startsWith("routine:")) return;
        Instant until = at.plus(DISMISSED_KEEP);
        try { Instant expires = Instant.parse(String.valueOf(note.get("expiresAt"))); if (expires.isAfter(until)) until = expires; } catch (java.time.format.DateTimeParseException e) { /* expiresAt 없음 */ }
        if (store.optional(user, FeatureType.DISMISSED_REMINDER, id).isEmpty()) store.create(user, FeatureType.DISMISSED_REMINDER, id, Map.of("removeAfter", until.toString()));
    }

    int generate(String user, DayPolicy.Day day, Instant now) {
        for (var mark : store.all(user, FeatureType.DISMISSED_REMINDER)) {
            if (Instant.parse(mark.get("removeAfter").toString()).isAfter(now)) continue;
            // 다른 탭·서버가 먼저 지웠으면 이미 정리된 것이므로 새로고침을 막지 않는다
            try { store.delete(user, FeatureType.DISMISSED_REMINDER, mark.get("id").toString(), ((Number) mark.get("version")).longValue()); }
            catch (ApiException e) { if (e.errorCode() != ErrorCode.NOT_FOUND && e.errorCode() != ErrorCode.CONFLICT) throw e; }
        }
        var settings = settings(user);
        return generateDue(user, day, now, settings) + generateRoutines(user, day, now, settings);
    }

    private int generateDue(String user, DayPolicy.Day day, Instant now, Map<?,?> settings) {
        if (Boolean.FALSE.equals(settings.get("dueReminders"))) return 0;
        int leadMinutes = choice(settings.get("dueLeadMinutes"), LEAD_MINUTES, 60);
        int leadDays = choice(settings.get("applicationLeadDays"), LEAD_DAYS, defaultLeadDays(user));
        LocalDate today = day.today();
        int created = 0;
        for (TaskEntity task : tasks.findByUserIdAndDeletedAtIsNullOrderByDueAscCreatedAtAsc(user)) {
            if (task.getDue() == null || task.getStatus() == TaskStatus.DONE) continue;
            if (task.getDue().isBefore(today.minusDays(1)) || task.getDue().isAfter(today.plusDays(2))) continue;
            Instant remindAt, until; String title;
            if (task.getDueTime() != null) {
                Instant dueAt = task.getDue().atTime(task.getDueTime()).atZone(day.zone()).toInstant();
                remindAt = dueAt.minus(Duration.ofMinutes(leadMinutes)); until = dueAt.plus(Duration.ofHours(24));
                title = "‘" + task.getTitle() + "’ 마감이 " + task.getDueTime() + "이에요";
            } else {
                remindAt = day.start(task.getDue()); until = day.start(task.getDue().plusDays(1));
                title = "‘" + task.getTitle() + "’ 오늘 마감이에요";
            }
            if (!now.isBefore(remindAt) && now.isBefore(until))
                created += create(user, "due:task:" + task.getId() + ":" + task.getDue() + (task.getDueTime() == null ? "" : "T" + task.getDueTime()), title, "/tasks/" + task.getId(),
                        Map.of("action", Map.of("kind", "task", "id", task.getId()), "expiresAt", until.toString()));
        }
        for (var app : store.all(user, FeatureType.JOB_APPLICATION)) {
            if (CLOSED.contains(FeatureInput.text(app, "status"))) continue;
            String name = FeatureInput.text(app, "company") + " · " + FeatureInput.text(app, "title");
            for (var field : List.of("deadline", "interviewDate")) {
                String value = FeatureInput.text(app, field);
                if (value.isEmpty()) continue;
                LocalDate date = LocalDate.parse(value);
                Instant remindAt = day.start(date.minusDays(leadDays)), until = day.start(date.plusDays(1));
                if (now.isBefore(remindAt) || !now.isBefore(until)) continue;
                String what = field.equals("deadline") ? "지원 마감" : "면접";
                created += create(user, "due:" + field + ":" + app.get("id") + ":" + date, "‘" + name + "’ " + what + "이 " + date + "이에요", "/career/applications", Map.of("expiresAt", until.toString()));
            }
        }
        // D-Day마다 고른 시점(notifyDays) 가운데 지금 해당하는 가장 가까운 하나만 알린다. 오래 열지 않았어도 지난 시점을 몰아서 만들지 않는다(IMP-103)
        for (var dday : store.all(user, FeatureType.DDAY)) {
            LocalDate date;
            try { date = LocalDate.parse(FeatureInput.text(dday, "date")); } catch (java.time.format.DateTimeParseException e) { continue; }
            if (today.isAfter(date) || !(dday.get("notifyDays") instanceof List<?> leads)) continue;
            var lead = leads.stream().mapToInt(value -> ((Number) value).intValue()).filter(value -> !today.isBefore(date.minusDays(value))).min();
            if (lead.isEmpty()) continue;
            created += create(user, "due:dday:" + dday.get("id") + ":" + date + ":" + lead.getAsInt(), "‘" + dday.get("title") + "’ D-Day가 " + date + "이에요", "/dday/" + dday.get("id"),
                    Map.of("expiresAt", day.start(date.plusDays(1)).toString()));
        }
        return created;
    }

    /** 오늘 회차인 루틴을 시작 reminderMinutes분 전(기본 10, 루틴마다 notify·reminderMinutes)부터 하루 끝까지 한 번만 알린다(PR-09). 설정 routineReminders가 false면 건너뛴다. */
    private int generateRoutines(String user, DayPolicy.Day day, Instant now, Map<?,?> settings) {
        if (Boolean.FALSE.equals(settings.get("routineReminders"))) return 0;
        LocalDate today = day.today();
        Instant until = day.end(today);
        int created = 0;
        for (var routine : store.all(user, FeatureType.ROUTINE_RECORD)) {
            if (Boolean.FALSE.equals(routine.get("notify")) || !ScheduleService.planned(routine, today) || RecurrenceRule.skipDates(routine.get("recurrence")).contains(today)) continue;
            String id = routine.get("id").toString();
            LocalTime time;
            // 시각이 비었거나 깨진 루틴 한 건이 다른 알림까지 막지 않게 그 루틴만 건너뛴다
            try { time = LocalTime.parse(String.valueOf(routine.get("time"))); } catch (java.time.format.DateTimeParseException e) { continue; }
            int lead = routine.get("reminderMinutes") instanceof Number n ? Math.max(0, n.intValue()) : 10;
            Instant remindAt = day.at(today, time).minus(Duration.ofMinutes(lead));
            if (now.isBefore(remindAt) || !now.isBefore(until)) continue;
            if (store.optional(user, FeatureType.ROUTINE_COMPLETION, id + "@" + today).map(row -> Boolean.TRUE.equals(row.get("completed"))).orElse(false)) continue;
            if (reviveSkipped(user, id, "routine:" + id + ":" + today, today, now)) continue;
            created += create(user, "routine:" + id + ":" + today, "오늘 ‘" + routine.get("title") + "’ 루틴 " + time, "/routines", "루틴",
                    Map.of("action", Map.of("kind", "routine", "id", id, "date", today.toString()), "expiresAt", until.toString()));
        }
        return created;
    }

    /**
     * 건너뜀(handled=skipped)으로 닫은 오늘 루틴 알림을, 쉬는 날이 풀려 오늘 회차가 다시 열렸으면 되살린다(DEC-81). handled·showAfter를 지우고 안 읽음으로 돌린다.
     * 지운 표지가 있는 알림·만료된 알림·다른 날 알림·다른 처리 상태의 알림은 건드리지 않는다. 되살렸으면 true(새로 만든 것으로 세지 않는다).
     */
    private boolean reviveSkipped(String user, String routineId, String id, LocalDate today, Instant now) {
        String recordId = id.length() <= 100 ? id : id.substring(0, 100);
        var note = store.optional(user, FeatureType.NOTIFICATION, recordId).orElse(null);
        if (note == null || !"skipped".equals(note.get("handled")) || !(note.get("action") instanceof Map<?,?> target) || !today.toString().equals(String.valueOf(target.get("date")))) return false;
        try { if (!Instant.parse(String.valueOf(note.get("expiresAt"))).isAfter(now)) return false; } catch (java.time.format.DateTimeParseException e) { return false; }
        if (store.optional(user, FeatureType.DISMISSED_REMINDER, recordId).isPresent()) return false;
        // 생성기가 루틴·완료를 읽은 뒤 다른 기기가 건너뛰기·완료를 커밋했을 수 있어 되살리기 직전에 다시 읽는다. 루틴 행은 잠그지 않는다(apply는 알림→루틴 순으로 잠근다)
        var routine = store.optional(user, FeatureType.ROUTINE_RECORD, routineId).orElse(null);
        if (routine == null || !ScheduleService.planned(routine, today) || RecurrenceRule.skipDates(routine.get("recurrence")).contains(today)) return false;
        if (store.optional(user, FeatureType.ROUTINE_COMPLETION, routineId + "@" + today).map(log -> Boolean.TRUE.equals(log.get("completed"))).orElse(false)) return false;
        var data = new LinkedHashMap<String,Object>(FeatureStore.payload(note));
        data.remove("handled"); data.remove("showAfter"); data.put("read", false);
        try { store.replace(user, FeatureType.NOTIFICATION, recordId, ((Number) note.get("version")).longValue(), data); }
        catch (ApiException e) { if (e.errorCode() != ErrorCode.CONFLICT && e.errorCode() != ErrorCode.NOT_FOUND) throw e; return true; } // 다른 요청이 먼저 바꿨으면 그쪽을 따른다
        return true;
    }

    /** 같은 마감에는 알림을 한 번만 만든다. ID가 같으면 저장소 유일 키로 막힌다. */
    private int create(String user, String id, String title, String link, Map<String,Object> extra) { return create(user, id, title, link, "마감", extra); }
    private int create(String user, String id, String title, String link, String kind, Map<String,Object> extra) {
        String recordId = id.length() <= 100 ? id : id.substring(0, 100);
        var data = new LinkedHashMap<String,Object>(Map.of("title", title.length() > 200 ? title.substring(0, 200) : title, "kind", kind, "link", link, "read", false));
        // action: 알림에서 바로 처리할 대상(UF-126). expiresAt이 지나면 처리하지 않는다
        data.putAll(extra);
        if (store.optional(user, FeatureType.DISMISSED_REMINDER, recordId).isPresent()) return 0; // 사용자가 지운 알림은 다시 만들지 않는다
        try {
            store.create(user, FeatureType.NOTIFICATION, recordId, data);
            return 1;
        } catch (ApiException e) {
            if (e.errorCode() == ErrorCode.CONFLICT) return 0;
            throw e;
        }
    }

    private Map<?,?> settings(String user) {
        return store.optional(user, FeatureType.SETTING, "notifications").map(row -> row.get("value")).filter(Map.class::isInstance).map(value -> (Map<?,?>) value).orElse(Map.of());
    }
    /** 취업·이직 준비 중이면 지원 일정을 더 일찍(3일 전) 알린다. 그 밖은 하루 전이다. */
    private int defaultLeadDays(String user) {
        Object goal = store.optional(user, FeatureType.SETTING, "career").map(row -> row.get("value")).filter(Map.class::isInstance).map(value -> ((Map<?,?>) value).get("goal")).orElse(null);
        return "job-seeker".equals(goal) || "job-changer".equals(goal) ? 3 : 1;
    }
    private static int choice(Object value, List<Integer> allowed, int fallback) {
        return value instanceof Number number && allowed.contains(number.intValue()) ? number.intValue() : fallback;
    }
}
