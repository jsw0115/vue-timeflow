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
        var plans = new ArrayList<Plan>();
        for (var event : events.values()) {
            Instant eventStart = FeatureInput.date(event.get("startDate").toString()).atTime(FeatureInput.time(event.get("startTime").toString())).atZone(clock.zone()).toInstant();
            Instant eventEnd = FeatureInput.date(event.get("endDate").toString()).atTime(FeatureInput.time(event.get("endTime").toString())).atZone(clock.zone()).toInstant();
            // 여러 날 일정은 날짜마다 그날 몫만 센다
            var shares = minutesByDay(Map.of("startedAt", eventStart.toString(), "endedAt", eventEnd.toString()), clock, start, end);
            for (var day : shares.keySet()) plans.add(new Plan("schedule", event.get("occurrenceKey") + (shares.size() > 1 ? "@" + day : ""), event.get("sourceId"),
                    FeatureInput.text(event, "title"), day, FeatureInput.text(event, "category"), later(eventStart, clock.start(day)), earlier(eventEnd, clock.end(day))));
        }
        List<Map<String,Object>> blocks = new ArrayList<>();
        var done = new ArrayList<Done>();
        var entries = plannerEntries(user, clock, start, end);
        var parts = new HashMap<Long,Integer>(); // 계획 블록이 하루 경계를 넘으면 원본 행 id에 날짜를 붙인다
        for (var entry : entries) parts.merge(entry.item().id(), 1, Integer::sum);
        for (var entry : entries) {
            var item = entry.item();
            blocks.add(entry.block());
            if (item.type() == PlannerItem.ItemType.ACTUAL) {
                if (entry.start() == null) categories.computeIfAbsent(named(item.category()), key -> new long[2]);
                else done.add(new Done("planner", item.id() + "@" + entry.day(), item.id(), item.title(), entry.day(), item.category(), entry.minutes() * 60, List.<Instant[]>of(new Instant[]{entry.start(), entry.end()}), 0));
            } else if (entry.start() == null) categories.computeIfAbsent(named(item.category()), key -> new long[2]);
            else plans.add(new Plan("planner", parts.get(item.id()) > 1 ? item.id() + "@" + entry.day() : String.valueOf(item.id()), item.id(), item.title(), entry.day(), item.category(), entry.start(), entry.end()));
        }
        for (var piece : actualPieces(user, clock, start, end)) {
            var block = piece.block();
            blocks.add(block);
            // 집중 타이머로 남긴 기록은 집중 시간에도 더한다(PR-09, 2026-11-20 사용자 결정). 모드 없는 플래너 기록은 실제 시간에만 들어간다
            done.add(new Done("recording", block.get("id") + "@" + block.get("date"), block.get("id"), block.get("title").toString(), piece.day(), piece.category(),
                    piece.minutes() * 60 + piece.spare(), piece.spans(), FeatureInput.text(piece.record(), "mode").isEmpty() ? 0 : piece.minutes()));
        }
        // 겹친 시간은 한 번만 세고 먼저 시작한 원본의 것으로 한다(오늘 화면과 같은 합계, DEC-245). 시작이 같으면 일정이 계획 블록보다 앞이다
        plans.sort(Comparator.comparing(Plan::start));
        long[] plannedOverlap = overlapped(plans.stream().map(plan -> List.<Instant[]>of(new Instant[]{plan.start(), plan.end()})).toList());
        for (int i = 0; i < plans.size(); i++) {
            var plan = plans.get(i);
            // 서머타임 틈에 걸린 일정은 끝이 시작보다 앞설 수 있어 음수는 0으로 둔다
            long minutes = Math.max(0, Duration.between(plan.start(), plan.end()).getSeconds() - plannedOverlap[i]) / 60; planned += minutes;
            categories.computeIfAbsent(named(plan.category()), key -> new long[2])[0] += minutes;
            if (minutes > 0) plannedSources.add(source(plan.kind(), plan.id(), plan.recordId(), plan.title(), plan.day(), minutes, plan.category()));
        }
        done.sort(Comparator.comparing(item -> item.spans().isEmpty() ? clock.start(item.day()) : item.spans().get(0)[0]));
        long[] actualOverlap = overlapped(done.stream().map(Done::spans).toList());
        // 끝난 집중 기록은 저장된 날짜가 아니라 기간에 겹친 시각으로 고른다. 끝나지 않은 것은 셀 시간이 없어 날짜로 고른다
        List<Map<String,Object>> focus = store.all(user, FeatureType.FOCUS).stream().filter(row -> {
            if (row.get("endedAt") != null) return FeatureInput.instant(row.get("startedAt").toString()).isBefore(rangeEnd) && FeatureInput.instant(row.get("endedAt").toString()).isAfter(rangeStart);
            LocalDate date = FeatureInput.date(row.get("date").toString()); return !date.isBefore(start) && !date.isAfter(end);
        }).toList();
        // 같은 날 기록들의 남은 초는 모아서 센다. 기록마다 버리면 플래너 하루 화면(초를 더한 뒤 한 번 버림)보다 적다(IMP-067 (3))
        var spare = new HashMap<LocalDate,Long>();
        for (int i = 0; i < done.size(); i++) {
            var item = done.get(i);
            long own = item.seconds();
            // 겹친 기록은 겹치지 않고 남은 구간을 넘겨 세지 않는다. 날짜로 나눈 분의 반올림이 겹침에 더해지지 않게 한다
            if (actualOverlap[i] > 0) own = Math.max(0, Math.min(own, item.spans().stream().mapToLong(span -> Duration.between(span[0], span[1]).getSeconds()).sum() - actualOverlap[i]));
            long seconds = spare.getOrDefault(item.day(), 0L) + own;
            long minutes = seconds / 60;
            spare.put(item.day(), seconds % 60);
            actual += minutes;
            categories.computeIfAbsent(named(item.category()), key -> new long[2])[1] += minutes;
            if (minutes > 0) actualSources.add(source(item.kind(), item.id(), item.recordId(), item.title(), item.day(), minutes, item.category()));
            // 집중 시간에는 다른 기록에서 모인 초를 넣지 않고, 겹침도 빼지 않는다
            if (item.timerMinutes() > 0) {
                focused += item.timerMinutes();
                focusSources.add(source(item.kind(), item.id(), item.recordId(), item.title(), item.day(), item.timerMinutes(), item.category()));
            }
        }
        for (var row : focus) if (row.get("endedAt") != null) for (var part : minutesByDay(row, clock, start, end).entrySet()) {
            focused += part.getValue();
            if (part.getValue() > 0) focusSources.add(source("focus", row.get("id") + "@" + part.getKey(), row.get("id"), FeatureInput.text(row, "title"), part.getKey(), part.getValue(), FeatureInput.text(row, "category")));
        }
        List<Map<String,Object>> categoryRows = categories.entrySet().stream().map(e -> Map.<String,Object>of("category", e.getKey(), "plannedMinutes", e.getValue()[0], "actualMinutes", e.getValue()[1])).toList();
        long completed = view.tasks().stream().filter(task -> task.status() == TaskStatus.DONE).count();
        for (var task : view.tasks()) {
            var row = new LinkedHashMap<String,Object>(); row.put("kind", "task"); row.put("id", task.id()); row.put("recordId", task.id()); row.put("title", task.title());
            row.put("date", task.due() == null ? null : task.due().toString()); row.put("done", task.status() == TaskStatus.DONE); taskSources.add(row);
        }
        var result = new LinkedHashMap<String,Object>();
        result.put("from", start.toString()); result.put("to", end.toString());
        // 화면이 집계 기간과 함께 시간대·하루 시작 시각을 보이도록 준다(UF-118)
        result.put("timeZone", clock.zone().getId()); result.put("dayStartHour", clock.startHour());
        result.put("plannedMinutes", planned); result.put("actualMinutes", actual); result.put("focusMinutes", focused); result.put("completedTasks", completed); result.put("totalTasks", view.tasks().size());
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
    /** 계획 원본 하나가 하루에 차지한 구간. */
    private record Plan(String kind, String id, Object recordId, String title, LocalDate day, String category, Instant start, Instant end) { }
    /** 실제 원본 하나가 하루에 차지한 몫. timerMinutes는 집중 타이머 기록이 아니면 0이다. */
    private record Done(String kind, String id, Object recordId, String title, LocalDate day, String category, long seconds, List<Instant[]> spans, long timerMinutes) { }
    /** 원본마다 앞에서 이미 센 시간과 겹친 초. 모든 구간을 시작 순서로 훑으므로 겹친 시간은 먼저 시작한 쪽의 것이다. */
    private static long[] overlapped(List<List<Instant[]>> owners) {
        var slices = new ArrayList<Map.Entry<Integer,Instant[]>>();
        for (int i = 0; i < owners.size(); i++) for (var span : owners.get(i)) slices.add(Map.entry(i, span));
        slices.sort(Comparator.comparing(slice -> slice.getValue()[0]));
        var result = new long[owners.size()];
        Instant counted = Instant.MIN;
        for (var slice : slices) {
            Instant from = slice.getValue()[0], to = slice.getValue()[1], until = earlier(counted, to);
            if (until.isAfter(from)) result[slice.getKey()] += Duration.between(from, until).getSeconds();
            counted = later(counted, to);
        }
        return result;
    }
    private static Instant earlier(Instant a, Instant b) { return a.isBefore(b) ? a : b; }
    private static Instant later(Instant a, Instant b) { return a.isAfter(b) ? a : b; }
    /** 플래너 항목이 하루에 차지한 몫. 시각이 없는 항목은 start·end가 null이다. */
    private record Entry(PlannerItem item, LocalDate day, long minutes, Instant start, Instant end) {
        Map<String,Object> block() { return Map.of("id", item.id(), "title", item.title(), "date", day.toString(), "minutes", minutes, "type", item.type().name()); }
    }
    /** 취소한 것은 뺀다. 시각이 있으면 사용자 하루 경계로 기간의 앞뒤를 자르고, 없으면 달력 날짜의 0분이다. 실제 기록(ACTUAL)은 날짜별로 나눈다. */
    private List<Entry> plannerEntries(String user, DayPolicy.Day clock, LocalDate from, LocalDate to) {
        var result = new ArrayList<Entry>();
        for (PlannerItem item : planner.find(user, null, null, null, null)) {
            if (item.date() == null || item.status() == PlannerItem.ItemStatus.CANCELLED) continue;
            if (item.startTime() == null || item.endTime() == null) {
                if (!item.date().isBefore(from) && !item.date().isAfter(to)) result.add(new Entry(item, item.date(), 0, null, null));
                continue;
            }
            Instant start = item.date().atTime(item.startTime()).atZone(clock.zone()).toInstant(), end = item.date().atTime(item.endTime()).atZone(clock.zone()).toInstant();
            if (!end.isAfter(start)) continue;
            minutesByDay(Map.of("startedAt", start.toString(), "endedAt", end.toString()), clock, from, to)
                    .forEach((day, minutes) -> result.add(new Entry(item, day, minutes, later(start, clock.start(day)), earlier(end, clock.end(day)))));
        }
        return result;
    }
    /** 실제 기록 하나가 하루에 차지한 조각. record는 원래 기록, minutes는 그날 일시정지를 뺀 분, spare는 분에 들지 않은 초다. */
    private record Piece(Map<String,Object> record, String category, LocalDate day, long minutes, long spare, List<Instant[]> spans) {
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
                    RecordingTime.seconds(row, clock.start(day), clock.end(day)) == total ? total % 60 : 0,
                    RecordingTime.spans(row).stream().map(span -> new Instant[]{later(span[0], clock.start(day)), earlier(span[1], clock.end(day))}).filter(span -> span[1].isAfter(span[0])).toList())));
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
