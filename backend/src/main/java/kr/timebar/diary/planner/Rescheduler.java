// 재배치 제안(PR-19 UF-137, Q-36): 하루 계획이 밀렸을 때 그 뒤의 계획 블록과 마감 시각 있는 할 일을 밀린 만큼 뒤로 옮기는 안을 만들고,
// 사용자가 고른 항목만 version을 확인해 옮긴다. 일정(SCHEDULE)은 다른 사람과의 약속일 수 있어 언제나 고정이며 옮기지 않는다.
package kr.timebar.diary.planner;

import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.feature.FeatureInput;
import kr.timebar.diary.records.DayPolicy;
import kr.timebar.diary.records.ScheduleService;
import kr.timebar.diary.task.TaskEntity;
import kr.timebar.diary.task.TaskRepository;
import kr.timebar.diary.task.TaskStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.function.ToIntFunction;

@Service
@Transactional
public class Rescheduler {
    /** 밀린 시간은 5분~8시간, 한 번에 옮기는 항목은 50개까지다. 원문에 없는 제안값이다. */
    public static final int MIN_DELAY = 5, MAX_DELAY = 480, MAX_MOVES = 50;
    private static final int DAY = 24 * 60;
    private final PlannerItemRepository blocks;
    private final TaskRepository tasks;
    private final ScheduleService schedules;
    private final DayPolicy days;
    public Rescheduler(PlannerItemRepository blocks, TaskRepository tasks, ScheduleService schedules, DayPolicy days) { this.blocks = blocks; this.tasks = tasks; this.schedules = schedules; this.days = days; }

    private static int minutes(LocalTime time) { return time.getHour() * 60 + time.getMinute(); }
    /** 다음 날 새벽(1440분 이상)도 시계 시각으로 적는다. */
    private static String clock(int minutes) { return String.format("%02d:%02d", minutes % DAY / 60, minutes % 60); }
    /**
     * date 0시부터의 분. 하루는 [date의 하루 시작 시각, 다음 날 같은 시각)이라 다음 날 그 시각 전의 것까지 센다(IMP-060 (1)).
     * 그 밖의 날짜는 -1이다. date의 하루 시작 시각 전 것은 전날 몫이며 from보다 앞이라 옮기지 않는다.
     */
    private static int offset(LocalDate date, int dayStart, LocalDate on, LocalTime at) {
        if (date.equals(on)) return minutes(at);
        return date.plusDays(1).equals(on) && minutes(at) < dayStart ? DAY + minutes(at) : -1;
    }
    private static int at(LocalDate date, Object on, Object time) { return (int) ChronoUnit.DAYS.between(date, LocalDate.parse(on.toString())) * DAY + minutes(LocalTime.parse(time.toString())); }
    private static LocalTime time(Object value, String field) {
        String text = Objects.toString(value, "");
        if (!text.matches("\\d{2}:\\d{2}")) FeatureInput.fail(field + "는 HH:mm 시각이에요.");
        try { return LocalTime.parse(text); } catch (RuntimeException e) { FeatureInput.fail(field + "는 HH:mm 시각이에요."); return null; }
    }
    private static boolean open(PlannerItem.ItemStatus status) { return status != PlannerItem.ItemStatus.DONE && status != PlannerItem.ItemStatus.CANCELLED; }
    private static boolean open(TaskStatus status) { return status != TaskStatus.DONE && status != TaskStatus.CANCELED; }

    /** 그날 고정 구간(분). 여러 날에 걸친 일정은 그날의 하루 안으로 자른다. */
    private List<int[]> fixed(String user, LocalDate date, int dayStart, List<Map<String, Object>> titles) {
        var result = new ArrayList<int[]>();
        for (var row : schedules.occurrences(user, date.toString(), (dayStart == 0 ? date : date.plusDays(1)).toString())) {
            int start = Math.max(dayStart, at(date, row.get("startDate"), row.get("startTime")));
            int end = Math.min(DAY + dayStart, at(date, row.get("endDate"), row.get("endTime")));
            if (end <= start) continue;
            result.add(new int[]{start, end});
            titles.add(Map.of("title", Objects.toString(row.get("title"), ""), "startTime", clock(start), "endTime", end == DAY ? "24:00" : clock(end)));
        }
        return result;
    }

    /**
     * 제안을 만든다. from 이후 시작하는 열린 계획 블록은 시작 순서대로 (원래 시작+밀린 분)과 앞 블록 끝 중 늦은 때에 놓고,
     * 고정 구간(일정과 from 전에 시작한 블록)과 겹치면 그 구간이 끝난 뒤로 민다. 마감 시각 있는 열린 할 일은 마감을 밀린 분만큼 늦춘다.
     * 날짜는 사용자 하루 시작 시각을 따른다. 옮긴 것은 자기 날짜에 남으므로, 자정이나 하루의 끝을 넘으면 옮기지 않고 unplaced로 돌려준다. 아무것도 바꾸지 않는다.
     */
    @Transactional(readOnly = true)
    public Map<String, Object> preview(String user, Map<String, Object> body) {
        if (body == null) FeatureInput.fail("요청 본문이 필요합니다.");
        FeatureInput.keys(body, Set.of("date", "from", "delayMinutes"));
        LocalDate date = FeatureInput.date(FeatureInput.requiredText(body, "date"));
        int from = minutes(time(body.get("from"), "from"));
        if (!(body.get("delayMinutes") instanceof Number n) || n.doubleValue() != n.intValue() || n.intValue() < MIN_DELAY || n.intValue() > MAX_DELAY) {
            FeatureInput.fail("밀린 시간은 " + MIN_DELAY + "~" + MAX_DELAY + "분이에요."); return null;
        }
        int delay = ((Number) body.get("delayMinutes")).intValue();
        int dayStart = days.startHour(user) * 60;
        if (from < dayStart) from += DAY; // 하루 시작 전의 시각은 그 하루의 끝(달력상 다음 날)이다
        int since = from;
        var fixedTitles = new ArrayList<Map<String, Object>>();
        var obstacles = fixed(user, date, dayStart, fixedTitles);
        ToIntFunction<PlannerItemEntity> begin = b -> offset(date, dayStart, b.getDate(), b.getStartTime());
        var dayBlocks = blocks.findByUserIdOrderByStartTimeAsc(user).stream()
                .filter(b -> b.getStartTime() != null && b.getEndTime() != null && open(b.getStatus()) && begin.applyAsInt(b) >= 0).toList();
        for (var b : dayBlocks) if (begin.applyAsInt(b) < since) obstacles.add(new int[]{begin.applyAsInt(b), begin.applyAsInt(b) + minutes(b.getEndTime()) - minutes(b.getStartTime())});
        var moves = new ArrayList<Map<String, Object>>(); var unplaced = new ArrayList<Map<String, Object>>();
        int cursor = 0;
        for (var b : dayBlocks.stream().filter(b -> begin.applyAsInt(b) >= since).sorted(Comparator.comparingInt(begin)).toList()) {
            int start = begin.applyAsInt(b), length = minutes(b.getEndTime()) - minutes(b.getStartTime());
            int next = Math.max(start + delay, cursor);
            for (boolean moved = true; moved; ) {
                moved = false;
                for (int[] o : obstacles) if (next < o[1] && next + length > o[0]) { next = o[1]; moved = true; }
            }
            if (next + length > (start < DAY ? DAY - 1 : DAY + dayStart)) { unplaced.add(Map.of("kind", "block", "id", String.valueOf(b.getId()), "title", b.getTitle(), "reason", "day-end")); continue; }
            cursor = next + length;
            moves.add(move("block", String.valueOf(b.getId()), b.getPublicVersion(), b.getTitle(), Map.of("startTime", clock(start), "endTime", clock(start + length)), Map.of("startTime", clock(next), "endTime", clock(next + length))));
        }
        ToIntFunction<TaskEntity> deadline = t -> offset(date, dayStart, t.getDue(), t.getDueTime());
        for (var t : tasks.findByUserIdAndDeletedAtIsNullOrderByDueAscCreatedAtAsc(user).stream().filter(t -> t.getDueTime() != null && open(t.getStatus()) && deadline.applyAsInt(t) >= since)
                .sorted(Comparator.comparingInt(deadline)).toList()) {
            int due = deadline.applyAsInt(t) + delay;
            if (due > (deadline.applyAsInt(t) < DAY ? DAY - 1 : DAY + dayStart - 1)) { unplaced.add(Map.of("kind", "task", "id", t.getId(), "title", t.getTitle(), "reason", "day-end")); continue; }
            moves.add(move("task", t.getId(), t.getPublicVersion(), t.getTitle(), Map.of("dueTime", clock(minutes(t.getDueTime()))), Map.of("dueTime", clock(due))));
        }
        var result = new LinkedHashMap<String, Object>();
        result.put("date", date.toString()); result.put("from", clock(since)); result.put("delayMinutes", delay);
        result.put("fixed", fixedTitles); result.put("moves", moves); result.put("unplaced", unplaced);
        return result;
    }
    private static Map<String, Object> move(String kind, String id, long version, String title, Map<String, Object> before, Map<String, Object> after) {
        var row = new LinkedHashMap<String, Object>();
        row.put("kind", kind); row.put("id", id); row.put("version", version); row.put("title", title); row.put("before", before); row.put("after", after);
        return row;
    }

    /**
     * 고른 항목만 옮긴다. 항목마다 보낸 version이 지금 값과 다르면 옮기지 않고 conflicts에 넣는다(다른 항목은 계속 옮긴다).
     * 되돌리기도 같은 경로로 원래 시각과 옮긴 뒤 version을 보내 같은 확인을 거친다. 일정은 받지 않는다.
     */
    public Map<String, Object> apply(String user, Map<String, Object> body) {
        if (body == null) FeatureInput.fail("요청 본문이 필요합니다.");
        FeatureInput.keys(body, Set.of("moves"));
        if (!(body.get("moves") instanceof List<?> list) || list.isEmpty() || list.size() > MAX_MOVES) { FeatureInput.fail("옮길 항목은 1~" + MAX_MOVES + "개예요."); return null; }
        var moved = new ArrayList<Map<String, Object>>(); var conflicts = new ArrayList<Map<String, Object>>();
        for (Object entry : list) {
            if (!(entry instanceof Map<?, ?> raw)) { FeatureInput.fail("moves는 객체 배열이에요."); return null; }
            @SuppressWarnings("unchecked") var m = (Map<String, Object>) raw;
            String kind = Objects.toString(m.get("kind"), ""), id = Objects.toString(m.get("id"), "");
            if (!(m.get("version") instanceof Number v)) { FeatureInput.fail("version이 필요해요."); return null; }
            long version = v.longValue();
            if (kind.equals("block")) {
                FeatureInput.keys(m, Set.of("kind", "id", "version", "startTime", "endTime"));
                LocalTime start = time(m.get("startTime"), "startTime"), end = time(m.get("endTime"), "endTime");
                if (!end.isAfter(start)) FeatureInput.fail("끝 시각은 시작 시각보다 뒤여야 해요.");
                Optional<PlannerItemEntity> found;
                try { found = blocks.findByIdAndUserId(Long.parseLong(id), user); } catch (NumberFormatException e) { found = Optional.empty(); }
                if (found.isEmpty()) { conflicts.add(Map.of("kind", kind, "id", id, "reason", "missing")); continue; }
                var b = found.get();
                if (b.getPublicVersion() != version) { conflicts.add(Map.of("kind", kind, "id", id, "title", b.getTitle(), "reason", "changed")); continue; }
                var before = Map.<String, Object>of("startTime", clock(minutes(b.getStartTime())), "endTime", clock(minutes(b.getEndTime())));
                b.moveTo(start, end); blocks.flush();
                moved.add(move(kind, id, b.getPublicVersion(), b.getTitle(), before, Map.of("startTime", clock(minutes(start)), "endTime", clock(minutes(end)))));
            } else if (kind.equals("task")) {
                FeatureInput.keys(m, Set.of("kind", "id", "version", "dueTime"));
                LocalTime due = time(m.get("dueTime"), "dueTime");
                var found = tasks.findByIdAndUserIdAndDeletedAtIsNull(id, user);
                if (found.isEmpty()) { conflicts.add(Map.of("kind", kind, "id", id, "reason", "missing")); continue; }
                var t = found.get();
                if (t.getPublicVersion() != version) { conflicts.add(Map.of("kind", kind, "id", id, "title", t.getTitle(), "reason", "changed")); continue; }
                if (t.getDue() == null || t.getDueTime() == null) { conflicts.add(Map.of("kind", kind, "id", id, "title", t.getTitle(), "reason", "changed")); continue; }
                var before = Map.<String, Object>of("dueTime", clock(minutes(t.getDueTime())));
                t.changeDueTime(due); tasks.flush();
                moved.add(move(kind, id, t.getPublicVersion(), t.getTitle(), before, Map.of("dueTime", clock(minutes(due)))));
            } else FeatureInput.fail("옮길 수 있는 것은 계획 블록(block)과 할 일(task)이에요. 일정은 옮기지 않아요.");
        }
        return Map.of("moved", moved, "conflicts", conflicts);
    }
}
