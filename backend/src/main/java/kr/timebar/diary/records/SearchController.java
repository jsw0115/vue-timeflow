// 개인 기록과 일정·할 일·루틴의 통합 검색 및 태그 목록을 제공한다.
package kr.timebar.diary.records;

import kr.timebar.diary.feature.*;
import kr.timebar.diary.common.ApiResponse;
import kr.timebar.diary.security.CurrentUser;
import kr.timebar.diary.task.TaskService;
import kr.timebar.diary.routine.RoutineService;
import kr.timebar.diary.event.EventService;
import org.springframework.web.bind.annotation.*;
import java.time.*;
import java.util.*;
import java.util.regex.Pattern;
import java.util.stream.*;

@RestController
@RequestMapping("/api/search")
public class SearchController {
    private static final Set<FeatureType> TYPES = EnumSet.of(FeatureType.SCHEDULE, FeatureType.ROUTINE_RECORD, FeatureType.DIARY, FeatureType.MEMO, FeatureType.DDAY, FeatureType.MONEY, FeatureType.REVIEW, FeatureType.WORK_RECORD, FeatureType.WIKI, FeatureType.WBS, FeatureType.CAREER, FeatureType.PORTFOLIO, FeatureType.REPORT, FeatureType.CAREER_ACTIVITY, FeatureType.JOB_APPLICATION);
    /** types로 고를 수 있는 값. 응답의 domain과 같고, task·routine·event는 별도 서비스에서 읽는다. */
    private static final Set<String> DOMAINS = Stream.concat(TYPES.stream().map(SearchController::domain), Stream.of("task", "routine", "event")).collect(Collectors.toUnmodifiableSet());
    private final FeatureStore store;
    private final TaskService tasks;
    private final RoutineService routines;
    private final EventService events;
    private final DayPolicy days;
    public SearchController(FeatureStore store, TaskService tasks, RoutineService routines, EventService events, DayPolicy days) { this.store = store; this.tasks = tasks; this.routines = routines; this.events = events; this.days = days; }
    @GetMapping
    public ApiResponse<?> search(@RequestParam(required=false) String q, @RequestParam(required=false) String tag, @RequestParam(required=false) List<String> types, @RequestParam(defaultValue="0") int page, @RequestParam(defaultValue="20") int size) {
        if (types != null && (types.isEmpty() || !DOMAINS.containsAll(types))) FeatureInput.fail("검색 종류를 확인해주세요.");
        List<Map<String,Object>> rows = rows(CurrentUser.id(), q, types == null ? DOMAINS : Set.copyOf(types));
        if (tag != null) rows = rows.stream().filter(row -> tags(row).contains(tag)).toList();
        return ApiResponse.ok(FeaturePage.of(rows, null, null, q, null, page, size));
    }
    @GetMapping("/tags")
    public ApiResponse<?> tags() {
        Map<String,Long> counts = new TreeMap<>(); for (var row : rows(CurrentUser.id(), null)) for (String tag : tags(row)) counts.merge(tag, 1L, Long::sum);
        return ApiResponse.ok(counts.entrySet().stream().map(e -> Map.of("tag", e.getKey(), "count", e.getValue())).toList());
    }
    /** q가 있으면 기록은 검색어가 들어 있을 수 있는 것만 읽는다. 정확한 검색은 FeaturePage.of가 한다. */
    List<Map<String,Object>> rows(String user, String q) { return rows(user, q, DOMAINS); }
    private List<Map<String,Object>> rows(String user, String q, Set<String> wanted) {
        List<Map<String,Object>> result = new ArrayList<>();
        for (FeatureType type : TYPES) {
            if (!wanted.contains(domain(type))) continue;
            for (var row : store.candidates(user, type, q, null)) {
                if (row.get("id").toString().contains("@")) continue;
                var record = new LinkedHashMap<>(row); record.put("domain", domain(type)); result.add(record);
            }
        }
        if (wanted.contains("task")) for (var task : tasks.list(user)) result.add(row(task.id(), task.title(), task.note(), "task", task.due() == null ? "" : task.due().toString()));
        if (wanted.contains("routine")) for (var routine : routines.list(user)) result.add(row(routine.id(), routine.name(), "", "routine", ""));
        if (wanted.contains("event")) {
            LocalDate today = days.today(user);
            for (var event : events.search(user, today.minusYears(1), today.plusYears(1), null, null)) result.add(row(event.id().toString(), event.title(), event.note(), "event", event.date().toString()));
        }
        return result;
    }
    private static String domain(FeatureType type) { return type.name().toLowerCase(Locale.ROOT); }
    private Map<String,Object> row(String id, String title, String body, String domain, String date) { return Map.of("id", id, "title", title, "body", Objects.toString(body, ""), "domain", domain, "date", date, "createdAt", Instant.EPOCH.toString()); }
    private Set<String> tags(Map<String,Object> row) {
        Set<String> result = new TreeSet<>(); var matcher = Pattern.compile("#([\\p{L}\\p{N}_-]+)").matcher(FeatureInput.text(row, "title") + " " + FeatureInput.text(row, "body"));
        while (matcher.find()) result.add(matcher.group(1));
        if (row.get("tags") instanceof List<?> list) for (Object item : list) result.add(item.toString()); return result;
    }
}
