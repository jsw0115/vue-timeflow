// 실제 일정·플래너·집중·할 일 데이터를 바탕으로 대시보드와 통계를 집계한다.
package kr.timebar.diary.records;

import kr.timebar.diary.feature.*;
import kr.timebar.diary.planner.*;
import kr.timebar.diary.task.TaskStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import java.time.*;
import java.util.*;

@Service
public class InsightService {
    private final FeatureStore store;
    private final PlannerAggregationService aggregation;
    private final PlannerService planner;
    private final ScheduleService schedules;
    private final DayPolicy days;
    private final JdbcTemplate jdbc;
    public InsightService(FeatureStore store, PlannerAggregationService aggregation, PlannerService planner, ScheduleService schedules, DayPolicy days, JdbcTemplate jdbc) { this.store = store; this.aggregation = aggregation; this.planner = planner; this.schedules = schedules; this.days = days; this.jdbc = jdbc; }
    /** 사용자 시간대와 하루 경계로 정한 오늘(Q-06·Q-12). */
    public LocalDate today(String user) { return days.of(user).today(); }
    public Map<String,Object> summary(String user, String date) {
        LocalDate day = date == null ? today(user) : FeatureInput.date(date);
        // 일정·루틴의 기준은 신형(schedules·routineRecords)이다. 구형 일정·루틴은 중복이므로 빼고 할 일만 남긴다(IM-03).
        var planned = new PlannerViewResponse(List.of(), aggregation.daily(user, day).tasks(), List.of());
        return Map.of("date", day.toString(), "planner", planned, "items", planner.find(user, day, null, null, null), "stats", stats(user, day.toString(), day.toString()),
                "unreadNotifications", store.all(user, FeatureType.NOTIFICATION).stream().filter(row -> !Boolean.TRUE.equals(row.get("read"))).count(), "schedules", schedules.occurrences(user, day.toString(), day.toString()), "routineRecords", store.all(user, FeatureType.ROUTINE_RECORD));
    }
    public Map<String,Object> stats(String user, String from, String to) {
        var clock = days.of(user);
        LocalDate start = from == null ? clock.today().withDayOfMonth(1) : FeatureInput.date(from);
        LocalDate end = to == null ? start.plusMonths(1).minusDays(1) : FeatureInput.date(to);
        if (end.isBefore(start) || java.time.temporal.ChronoUnit.DAYS.between(start, end) > 366) FeatureInput.fail("통계 기간은 최대 367일입니다.");
        // 구형 일정(view.events())은 신형 일정 회차와 중복되므로 계획 시간에 더하지 않는다(IM-03). view는 할 일 집계에만 쓴다.
        var view = aggregation.range(user, start, end);
        long planned = 0, actual = 0, focused = 0;
        Map<String,long[]> categories = new TreeMap<>();
        // 통계 수치마다 그 수치를 만든 원본 행을 함께 준다. 각 목록의 분 합계는 수치와 같다(PR-10 6단계, UF-118)
        List<Map<String,Object>> plannedSources = new ArrayList<>(), actualSources = new ArrayList<>(), focusSources = new ArrayList<>(), taskSources = new ArrayList<>();
        // 일정 시각은 사용자 시간대의 벽시계 시각이다. 기간은 첫날 경계부터 마지막 날 다음 경계까지이고, 경계가 0시가 아니면 다음 날 새벽 회차도 들어온다
        Instant rangeStart = clock.start(start), rangeEnd = clock.end(end);
        // 경계가 0시가 아니면 끝 날짜 다음 날 새벽 회차도 이 기간이다. occurrences는 367일까지라 그 하루는 따로 읽고, 두 번 나온 회차는 한 번만 센다
        var events = new LinkedHashMap<Object, Map<String,Object>>();
        for (var event : schedules.occurrences(user, start.toString(), end.toString())) events.put(event.get("occurrenceKey"), event);
        if (clock.startHour() > 0) for (var event : schedules.occurrences(user, end.plusDays(1).toString(), end.plusDays(1).toString())) events.putIfAbsent(event.get("occurrenceKey"), event);
        for (var event : events.values()) {
            Instant eventStart = FeatureInput.date(event.get("startDate").toString()).atTime(FeatureInput.time(event.get("startTime").toString())).atZone(clock.zone()).toInstant();
            Instant eventEnd = FeatureInput.date(event.get("endDate").toString()).atTime(FeatureInput.time(event.get("endTime").toString())).atZone(clock.zone()).toInstant();
            if (eventStart.isBefore(rangeStart)) eventStart = rangeStart;
            if (eventEnd.isAfter(rangeEnd)) eventEnd = rangeEnd;
            long minutes = Math.max(0, Duration.between(eventStart, eventEnd).toMinutes()); planned += minutes;
            categories.computeIfAbsent(named(FeatureInput.text(event, "category")), key -> new long[2])[0] += minutes;
            if (minutes > 0) plannedSources.add(source("schedule", event.get("occurrenceKey"), event.get("sourceId"), FeatureInput.text(event, "title"), clock.dateOf(eventStart), minutes, FeatureInput.text(event, "category")));
        }
        List<Map<String,Object>> blocks = new ArrayList<>();
        for (var entry : plannerEntries(user, clock, start, end)) {
            var item = entry.item();
            long minutes = entry.minutes();
            boolean isActual = item.type() == PlannerItem.ItemType.ACTUAL;
            if (isActual) actual += minutes; else planned += minutes;
            categories.computeIfAbsent(named(item.category()), key -> new long[2])[isActual ? 1 : 0] += minutes;
            if (minutes > 0) (isActual ? actualSources : plannedSources).add(source("planner", isActual ? item.id() + "@" + entry.day() : item.id(), item.id(), item.title(), entry.day(), minutes, item.category()));
            blocks.add(entry.block());
        }
        // 끝난 집중 기록은 저장된 날짜가 아니라 기간에 겹친 시각으로 고른다. 끝나지 않은 것은 셀 시간이 없어 날짜로 고른다
        List<Map<String,Object>> focus = store.all(user, FeatureType.FOCUS).stream().filter(row -> {
            if (row.get("endedAt") != null) return FeatureInput.instant(row.get("startedAt").toString()).isBefore(rangeEnd) && FeatureInput.instant(row.get("endedAt").toString()).isAfter(rangeStart);
            LocalDate date = FeatureInput.date(row.get("date").toString()); return !date.isBefore(start) && !date.isAfter(end);
        }).toList();
        // 같은 날 기록들의 남은 초는 모아서 센다. 기록마다 버리면 플래너 하루 화면(초를 더한 뒤 한 번 버림)보다 적다(IMP-067 (3))
        var spare = new HashMap<LocalDate,Long>();
        for (var piece : actualPieces(user, clock, start, end)) {
            var block = piece.block();
            long seconds = spare.getOrDefault(piece.day(), 0L) + piece.spare();
            long minutes = piece.minutes() + seconds / 60;
            spare.put(piece.day(), seconds % 60);
            actual += minutes;
            categories.computeIfAbsent(piece.category(), key -> new long[2])[1] += minutes;
            blocks.add(block);
            if (minutes <= 0) continue;
            String id = block.get("id") + "@" + block.get("date"), title = block.get("title").toString();
            actualSources.add(source("recording", id, block.get("id"), title, piece.day(), minutes, piece.category()));
            // 집중 타이머로 남긴 기록은 집중 시간에도 더한다(PR-09, 2026-11-20 사용자 결정). 모드 없는 플래너 기록은 실제 시간에만 들어간다
            // 집중 시간에는 다른 기록에서 모인 초를 넣지 않는다
            if (piece.minutes() > 0 && !FeatureInput.text(piece.record(), "mode").isEmpty()) {
                focused += piece.minutes();
                focusSources.add(source("recording", id, block.get("id"), title, piece.day(), piece.minutes(), piece.category()));
            }
        }
        for (var row : focus) if (row.get("endedAt") != null) for (var part : minutesByDay(row, clock, start, end).entrySet()) {
            focused += part.getValue();
            if (part.getValue() > 0) focusSources.add(source("focus", row.get("id") + "@" + part.getKey(), row.get("id"), FeatureInput.text(row, "title"), part.getKey(), part.getValue(), FeatureInput.text(row, "category")));
        }
        List<Map<String,Object>> categoryRows = categories.entrySet().stream().map(e -> Map.<String,Object>of("category", e.getKey(), "plannedMinutes", e.getValue()[0], "actualMinutes", e.getValue()[1])).toList();
        long done = view.tasks().stream().filter(task -> task.status() == TaskStatus.DONE).count();
        for (var task : view.tasks()) {
            var row = new LinkedHashMap<String,Object>(); row.put("kind", "task"); row.put("id", task.id()); row.put("recordId", task.id()); row.put("title", task.title());
            row.put("date", task.due() == null ? null : task.due().toString()); row.put("done", task.status() == TaskStatus.DONE); taskSources.add(row);
        }
        var result = new LinkedHashMap<String,Object>();
        result.put("from", start.toString()); result.put("to", end.toString());
        // 화면이 집계 기간과 함께 시간대·하루 시작 시각을 보이도록 준다(UF-118)
        result.put("timeZone", clock.zone().getId()); result.put("dayStartHour", clock.startHour());
        result.put("plannedMinutes", planned); result.put("actualMinutes", actual); result.put("focusMinutes", focused); result.put("completedTasks", done); result.put("totalTasks", view.tasks().size());
        result.put("categories", categoryRows); result.put("timeBlocks", blocks); result.put("focusSessions", focus);
        result.put("sources", Map.of("planned", plannedSources, "actual", actualSources, "focus", focusSources, "tasks", taskSources));
        return result;
    }
    public List<Map<String,Object>> timeBlocks(String user, String date, String category) {
        LocalDate day = FeatureInput.date(date);
        var clock = days.of(user);
        // 분류 없는 플래너 항목도 "미분류"로 거를 수 있게 읽은 뒤에 거른다
        String wanted = category == null ? null : named(category);
        var result = new ArrayList<>(plannerEntries(user, clock, day, day).stream()
                .filter(entry -> wanted == null || wanted.equals(named(entry.item().category()))).map(Entry::block).toList());
        result.addAll(actualPieces(user, clock, day, day).stream().filter(piece -> wanted == null || wanted.equals(piece.category())).map(Piece::block).toList());
        return result;
    }
    /** 플래너 항목이 기간에 차지한 몫. */
    private record Entry(PlannerItem item, LocalDate day, long minutes) {
        Map<String,Object> block() { return Map.of("id", item.id(), "title", item.title(), "date", day.toString(), "minutes", minutes, "type", item.type().name()); }
    }
    /** 취소한 것은 뺀다. 시각이 있으면 사용자 하루 경계로 기간의 앞뒤를 자르고, 없으면 달력 날짜의 0분이다. 실제 기록(ACTUAL)은 날짜별로 나눈다. */
    private List<Entry> plannerEntries(String user, DayPolicy.Day clock, LocalDate from, LocalDate to) {
        var result = new ArrayList<Entry>();
        Instant rangeStart = clock.start(from), rangeEnd = clock.end(to);
        for (PlannerItem item : planner.find(user, null, null, null, null)) {
            if (item.date() == null || item.status() == PlannerItem.ItemStatus.CANCELLED) continue;
            if (item.startTime() == null || item.endTime() == null) {
                if (!item.date().isBefore(from) && !item.date().isAfter(to)) result.add(new Entry(item, item.date(), 0));
                continue;
            }
            Instant start = item.date().atTime(item.startTime()).atZone(clock.zone()).toInstant(), end = item.date().atTime(item.endTime()).atZone(clock.zone()).toInstant();
            if (!end.isAfter(start)) continue;
            if (item.type() == PlannerItem.ItemType.ACTUAL) {
                minutesByDay(Map.of("startedAt", start.toString(), "endedAt", end.toString()), clock, from, to).forEach((day, minutes) -> result.add(new Entry(item, day, minutes)));
                continue;
            }
            if (start.isBefore(rangeStart)) start = rangeStart;
            if (end.isAfter(rangeEnd)) end = rangeEnd;
            if (end.isAfter(start)) result.add(new Entry(item, clock.dateOf(start), Duration.between(start, end).toMinutes()));
        }
        return result;
    }
    /** 실제 기록 하나가 하루에 차지한 조각. record는 원래 기록, minutes는 그날 일시정지를 뺀 분, spare는 분에 들지 않은 초다. */
    private record Piece(Map<String,Object> record, String category, LocalDate day, long minutes, long spare) {
        Map<String,Object> block() { return Map.of("id", record.get("id"), "title", record.get("title"), "date", day.toString(), "minutes", minutes, "type", "ACTUAL"); }
    }
    /**
     * 끝난 기록이 기간의 날짜마다 차지한 분. 저장된 시각은 바꾸지 않는다.
     * 그날까지 쌓인 분에서 전날까지 쌓인 분을 뺀다. 조각마다 초를 버리면 날짜로 나눈 합계가 나누기 전보다 줄어든다.
     */
    private static Map<LocalDate,Long> minutesByDay(Map<String,Object> row, DayPolicy.Day clock, LocalDate from, LocalDate to) {
        var result = new LinkedHashMap<LocalDate,Long>();
        LocalDate first = clock.dateOf(Instant.parse(row.get("startedAt").toString()));
        Instant end = Instant.parse(row.get("endedAt").toString());
        for (LocalDate day = first.isBefore(from) ? from : first; !day.isAfter(to) && clock.start(day).isBefore(end); day = day.plusDays(1))
            result.put(day, RecordingTime.seconds(row, Instant.MIN, clock.end(day)) / 60 - RecordingTime.seconds(row, Instant.MIN, clock.start(day)) / 60);
        return result;
    }
    /**
     * 실제 기록을 날짜별로 나눈다. 기록에 저장한 시간대가 아니라 사용자 시간대와 하루 경계를 쓴다(Q-06). 저장된 시작·종료 시각은 바꾸지 않는다.
     * 그날 구간에 겹친 일시정지는 뺀다(PR-09 UF-122).
     */
    private List<Piece> actualPieces(String user, DayPolicy.Day clock, LocalDate from, LocalDate to) {
        var result = new ArrayList<Piece>();
        var sourceCategories = sourceCategories(user);
        for (var row : store.all(user, FeatureType.ACTUAL_SESSION)) {
            if (!"COMPLETED".equals(row.get("state"))) continue;
            // 남은 초는 하루 안에 다 들어 있는 기록만 낸다. 날짜를 넘긴 기록의 초는 minutesByDay가 이미 다음 날로 넘겼다
            long total = RecordingTime.seconds(row);
            String category = named(sourceCategories.get(row.get("sourceKind") + ":" + row.get("sourceId")));
            minutesByDay(row, clock, from, to).forEach((day, minutes) -> result.add(new Piece(row, category, day, minutes,
                    RecordingTime.seconds(row, clock.start(day), clock.end(day)) == total ? total % 60 : 0)));
        }
        return result;
    }
    /**
     * 실제 기록의 분류는 원본 할 일·일정의 지금 분류를 따른다. 읽을 때 계산하고 기록에는 저장하지 않는다.
     * 기록 수만큼 조회가 늘지 않게 종류마다 한 번에 읽는다. 키는 "sourceKind:sourceId"다.
     */
    private Map<String,String> sourceCategories(String user) {
        var result = new HashMap<String,String>();
        jdbc.query("SELECT id,cat_name FROM task WHERE user_id=? AND d_at IS NULL", row -> { result.put(RecordLinks.TASK + ":" + row.getString(1), row.getString(2)); }, user);
        for (var schedule : store.all(user, FeatureType.SCHEDULE)) result.put(RecordLinks.SCHEDULE + ":" + schedule.get("id"), FeatureInput.text(schedule, "category"));
        return result;
    }
    private static String named(String category) { return category == null || category.isBlank() ? "미분류" : category; }
    /** 통계 원본 행. id는 목록 안에서 겹치지 않는 값, recordId는 원래 기록의 ID다. */
    private static Map<String,Object> source(String kind, Object id, Object recordId, String title, LocalDate date, long minutes, String category) {
        var row = new LinkedHashMap<String,Object>();
        row.put("kind", kind); row.put("id", String.valueOf(id)); row.put("recordId", String.valueOf(recordId)); row.put("title", title == null ? "" : title);
        row.put("date", date.toString()); row.put("minutes", minutes); row.put("category", named(category));
        return row;
    }
}
