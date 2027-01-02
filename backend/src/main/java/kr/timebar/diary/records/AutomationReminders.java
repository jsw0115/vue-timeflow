// 자동화 알림(DEC-262). 사용자가 앱·알림함을 열 때 켜 둔 규칙(루틴 연속 놓침, 밀린 할 일, 일정 회고, 메모의 할 일 제안)만 계산해 알림을 만든다.
package kr.timebar.diary.records;

import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.feature.FeatureInput;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.feature.RecurrenceRule;
import kr.timebar.diary.task.TaskEntity;
import kr.timebar.diary.task.TaskRepository;
import kr.timebar.diary.task.TaskStatus;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.text.Normalizer;
import java.time.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

@Service
public class AutomationReminders {
    private static final String STREAK = "routineStreakAlert", OVERDUE = "overdueTaskAlert", REVIEW = "eventReviewAlert", MEMO = "memoTodoAlert";
    private static final int DEFAULT_STREAK_DAYS = 3, TOP = 5;
    /** 끝이 없는 규칙의 알림 만료 시각. 지운 표지도 이때까지 남아 같은 알림을 다시 만들지 않는다(DEC-263). */
    private static final Instant NEVER = Instant.parse("9999-12-31T00:00:00Z");
    /** 화면의 parseTags(frontend/src/store/tagging.js)와 같은 태그 경계를 쓴다. */
    private static final Pattern TODO_TAG = Pattern.compile("(?:^|\\s)#(?:할일|todo)(?![\\p{L}\\p{N}_-])", Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CHARACTER_CLASS);
    private final FeatureStore store;
    private final TaskRepository tasks;
    private final ScheduleService schedules;
    private final DayPolicy days;
    private static final Logger log = LoggerFactory.getLogger(AutomationReminders.class);
    private final Map<String, Instant> lastRun = new ConcurrentHashMap<>();

    public AutomationReminders(FeatureStore store, TaskRepository tasks, ScheduleService schedules, DayPolicy days) { this.store = store; this.tasks = tasks; this.schedules = schedules; this.days = days; }

    /** 앱·알림함을 열 때 부른다. 켠 규칙이 있을 때만 계산하고, 5분 안에 다시 부르면 계산하지 않는다. 만든 알림 수를 돌려준다. */
    public int refresh(String user) {
        var settings = DueReminders.settings(store, user, "automation");
        if (!on(settings, STREAK) && !on(settings, OVERDUE) && !on(settings, REVIEW) && !on(settings, MEMO)) return 0;
        var day = days.of(user);
        Instant now = day.clock().instant(), previous = lastRun.get(user);
        if (previous != null && Duration.between(previous, now).compareTo(DueReminders.MIN_INTERVAL) < 0) return 0;
        lastRun.put(user, now);
        return generate(user, day, now, settings);
    }

    int generate(String user, DayPolicy.Day day, Instant now) { return generate(user, day, now, DueReminders.settings(store, user, "automation")); }
    private int generate(String user, DayPolicy.Day day, Instant now, Map<?,?> settings) {
        int created = 0;
        if (on(settings, STREAK)) created += createTop(user, streaks(user, day.today(), streakDays(settings)));
        if (on(settings, OVERDUE)) created += createTop(user, overdue(user, day, now));
        if (on(settings, REVIEW)) created += createTop(user, reviews(user, day, now));
        if (on(settings, MEMO)) created += createTop(user, memos(user, now));
        return created;
    }

    private static boolean on(Map<?,?> settings, String rule) { return Boolean.TRUE.equals(settings.get(rule)); }
    private static int streakDays(Map<?,?> settings) {
        return settings.get("routineStreakDays") instanceof Number n && n.doubleValue() == n.intValue() && n.intValue() >= 1 && n.intValue() <= 14 ? n.intValue() : DEFAULT_STREAK_DAYS;
    }

    private record Candidate<T extends Comparable<? super T>>(T recent, String id, String title, String link, Instant expiresAt) { }

    /** 최근 것부터(같으면 ID 순) 다섯 개만 만든다. 이미 만들었거나 사용자가 지운 것도 자리를 차지하므로 먼저 거르지 않는다. */
    private <T extends Comparable<? super T>> int createTop(String user, List<Candidate<T>> found) {
        found.sort(Comparator.comparing((Candidate<T> each) -> each.recent()).reversed().thenComparing(Candidate::id));
        int created = 0;
        for (var each : found.subList(0, Math.min(TOP, found.size())))
            created += DueReminders.create(store, user, each.id(), each.title(), each.link(), "자동화", Map.of("expiresAt", each.expiresAt().toString()));
        return created;
    }

    /** 마지막 완료 뒤 어제까지 놓친 회차가 needed번 이상인 루틴. 최대 366일을 세고, 마지막으로 놓친 회차가 35일보다 오래됐으면 뺀다. */
    private List<Candidate<LocalDate>> streaks(String user, LocalDate today, int needed) {
        var done = new HashMap<String, TreeSet<LocalDate>>();
        for (var row : store.all(user, FeatureType.ROUTINE_COMPLETION)) {
            if (!Boolean.TRUE.equals(row.get("completed"))) continue;
            LocalDate date = ScheduleService.readDate(row.get("date"));
            if (date == null) { skipped("루틴 완료 기록", row); continue; }
            done.computeIfAbsent(FeatureInput.text(row, "routineId"), id -> new TreeSet<>()).add(date);
        }
        var found = new ArrayList<Candidate<LocalDate>>();
        for (var routine : store.all(user, FeatureType.ROUTINE_RECORD)) {
            String id = routine.get("id").toString();
            var completed = done.getOrDefault(id, new TreeSet<>());
            if (Boolean.FALSE.equals(routine.get("notify")) || RoutineRules.paused(routine, today) || completed.contains(today)) continue;
            LocalDate base = completed.lower(today), from = today.minusDays(366), last = null;
            if (base != null && !base.isBefore(from)) from = base.plusDays(1);
            var rest = RecurrenceRule.skipDates(routine.get("recurrence"));
            int missed = 0;
            for (LocalDate date = today.minusDays(1); !date.isBefore(from) && (last != null || !date.isBefore(today.minusDays(35))); date = date.minusDays(1)) {
                if (rest.contains(date) || !ScheduleService.planned(routine, date)) continue;
                if (last == null) last = date;
                missed++;
            }
            if (missed >= needed) found.add(new Candidate<>(last, "auto:streak:" + id + ":" + (base == null ? "start" : base), "‘" + routine.get("title") + "’ 루틴을 " + missed + "번 연속 놓쳤어요", "/routines", NEVER));
        }
        return found;
    }

    /** 마감 알림(DueReminders)이 끝나는 때부터 마감일 8일 뒤 하루가 시작할 때까지의 끝나지 않은 할 일. */
    private List<Candidate<LocalDate>> overdue(String user, DayPolicy.Day day, Instant now) {
        var found = new ArrayList<Candidate<LocalDate>>();
        for (TaskEntity task : tasks.findByUserIdAndDeletedAtIsNullOrderByDueAscCreatedAtAsc(user)) {
            LocalDate due = task.getDue();
            if (due == null || task.getStatus() == TaskStatus.DONE || task.getStatus() == TaskStatus.CANCELED) continue;
            Instant from = task.getDueTime() == null ? day.start(due.plusDays(1)) : due.atTime(task.getDueTime()).atZone(day.zone()).toInstant().plus(Duration.ofHours(24));
            Instant until = day.start(due.plusDays(8));
            if (now.isBefore(from) || !now.isBefore(until)) continue;
            found.add(new Candidate<>(due, "auto:overdue:" + task.getId() + ":" + due + (task.getDueTime() == null ? "" : "T" + task.getDueTime()),
                    "‘" + task.getTitle() + "’ 마감이 지났어요 (" + due.getMonthValue() + "월 " + due.getDayOfMonth() + "일)", "/tasks/" + task.getId(), until));
        }
        return found;
    }

    /** 오늘과 어제 끝난 업무 일정이 있고 그날 회고가 없으면 날짜마다 하나. 자정이나 하루 시작 시각에 끝난 일정은 그 전 하루에 속한다. */
    private List<Candidate<LocalDate>> reviews(String user, DayPolicy.Day day, Instant now) {
        var found = new ArrayList<Candidate<LocalDate>>();
        String work = workLabel(user);
        if (work == null) return found;
        record Ended(Instant at, String key, Object title) { }
        var ended = new HashMap<LocalDate, List<Ended>>();
        LocalDate today = day.today();
        for (var event : schedules.occurrences(user, today.minusDays(2).toString(), today.plusDays(1).toString())) {
            if (!work.equals(event.get("category"))) continue;
            LocalTime endTime = readTime(event.get("endTime"));
            if (endTime == null) { skipped("일정", event); continue; }
            Instant at = FeatureInput.date(event.get("endDate").toString()).atTime(endTime).atZone(day.zone()).toInstant();
            LocalDate date = day.dateOf(at.minusSeconds(1));
            if (!at.isAfter(now) && !date.isBefore(today.minusDays(1))) ended.computeIfAbsent(date, key -> new ArrayList<>()).add(new Ended(at, event.get("occurrenceKey").toString(), event.get("title")));
        }
        ended.forEach((date, events) -> {
            if (store.optional(user, FeatureType.REVIEW, date.toString()).isPresent()) return;
            var first = Collections.min(events, Comparator.comparing(Ended::at).thenComparing(Ended::key));
            found.add(new Candidate<>(date, "auto:review:" + date, "‘" + first.title() + "’ " + (events.size() == 1 ? "" : "외 " + (events.size() - 1) + "건의 ") + "회고를 남겨 보세요", "/planner/daily?date=" + date, day.end(date.plusDays(1))));
        });
        return found;
    }

    /** 카테고리 설정에서 id가 work인 항목의 이름. 설정이 없으면 기본 이름이고, 그 항목을 지웠으면 null이다. */
    private String workLabel(String user) {
        if (!(DueReminders.settings(store, user, "categories").get("items") instanceof List<?> items)) return "업무";
        for (Object raw : items) if (raw instanceof Map<?,?> item && "work".equals(item.get("id")) && item.get("label") instanceof String label) return label;
        return null;
    }

    /** 7일 안에 고친 메모 가운데 할 일 표시나 태그가 있는 것. 메모마다 한 번만 알린다. */
    private List<Candidate<Instant>> memos(String user, Instant now) {
        var found = new ArrayList<Candidate<Instant>>();
        for (var memo : store.all(user, FeatureType.MEMO)) {
            Instant edited = readInstant(memo.get("updatedAt"));
            if (edited == null) { skipped("메모", memo); continue; }
            if (edited.isBefore(now.minus(Duration.ofDays(7))) || !Boolean.TRUE.equals(memo.get("actionable")) && !tagged(memo, "title") && !tagged(memo, "body")) continue;
            found.add(new Candidate<>(edited, "auto:memo:" + memo.get("id"), "‘" + memo.get("title") + "’ 메모를 할 일로 옮겨 볼까요?", "/memos", NEVER));
        }
        return found;
    }
    /** 읽을 수 없는 행은 그 행만 건너뛴다. 본문은 남기지 않는다. */
    private static void skipped(String what, Map<String,Object> row) { log.warn("값을 읽을 수 없는 {}을(를) 건너뜁니다. id={}", what, row.get("id")); }
    private static LocalTime readTime(Object value) { try { return FeatureInput.time(String.valueOf(value)); } catch (ApiException e) { return null; } }
    private static Instant readInstant(Object value) { try { return Instant.parse(String.valueOf(value)); } catch (java.time.format.DateTimeParseException e) { return null; } }
    private static boolean tagged(Map<String,Object> memo, String field) { return TODO_TAG.matcher(Normalizer.normalize(FeatureInput.text(memo, field), Normalizer.Form.NFKC)).find(); }
}
