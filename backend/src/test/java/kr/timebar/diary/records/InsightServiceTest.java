// 통계·홈 요약이 신형 일정·루틴만 집계하고 구형 모델을 중복으로 더하지 않는지 검증한다(IM-03, TS-07).
package kr.timebar.diary.records;

import kr.timebar.diary.event.EventVisibility;
import kr.timebar.diary.event.dto.EventResponse;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.planner.PlannerAggregationService;
import kr.timebar.diary.planner.PlannerItem;
import kr.timebar.diary.planner.PlannerService;
import kr.timebar.diary.planner.PlannerViewResponse;
import kr.timebar.diary.routine.dto.RoutineResponse;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@SpringJUnitConfig(FeatureTestConfig.class)
class InsightServiceTest {
    private static final LocalDate DAY = LocalDate.of(2026, 11, 18);

    @Autowired RecordService records;
    @Autowired ScheduleService schedules;
    @Autowired kr.timebar.diary.feature.FeatureStore store;
    @Autowired JdbcTemplate jdbc;
    @Autowired DayPolicy days;
    @Autowired kr.timebar.diary.auth.UserRepository users;

    private final PlannerAggregationService aggregation = mock(PlannerAggregationService.class);
    private final PlannerService planner = mock(PlannerService.class);
    private String user;
    private InsightService insight;

    @BeforeEach
    void setup() {
        user = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users(id) VALUES (?)", user);
        insight = new InsightService(store, aggregation, planner, schedules, days, jdbc);
    }

    /** UT-100: 구형 일정 60분·신형 일정 60분·겹치지 않는 계획 블록 30분이면 계획 시간은 90분이다. 겹침은 IMP-109 ② 시험이 본다. */
    @Test
    void plannedMinutesCountNewSchedulesAndPlanBlocksButNotLegacyEvents() {
        var legacy = new EventResponse(1L, "구형 회의", "업무", DAY, LocalTime.of(10, 0), LocalTime.of(11, 0),
                null, EventVisibility.PRIVATE, null, null, false);
        when(aggregation.range(eq(user), any(), any())).thenReturn(new PlannerViewResponse(List.of(legacy), List.of(), List.of()));
        createSchedule("신형 회의", "2026-11-18", null);
        var block = new PlannerItem(1L, PlannerItem.ItemType.EVENT, "회의 준비", "업무", DAY, LocalTime.of(11, 0), LocalTime.of(11, 30),
                PlannerItem.ItemStatus.SCHEDULED, false, null, 1L);
        when(planner.find(eq(user), isNull(), isNull(), isNull(), isNull())).thenReturn(List.of(block));

        var stats = insight.stats(user, "2026-11-18", "2026-11-18");

        assertEquals(90L, stats.get("plannedMinutes"));
        var categories = (List<?>) stats.get("categories");
        assertEquals(List.of(Map.of("category", "업무", "plannedMinutes", 90L, "actualMinutes", 0L)), categories);
    }

    /** UT-101: 신형 반복 일정은 회차마다 한 번씩만 더한다. */
    @Test
    void recurringScheduleCountsEachOccurrenceOnce() {
        when(aggregation.range(eq(user), any(), any())).thenReturn(new PlannerViewResponse(List.of(), List.of(), List.of()));
        // 2026-11-16(월) 시작, 월·수·금(0=일요일) 매주 반복 → 11-16~11-22 주간에 3회.
        createSchedule("주간 운동", "2026-11-16", Map.of("frequency", "weekly", "interval", 1, "weekdays", List.of(1, 3, 5), "endMode", "never"));

        var stats = insight.stats(user, "2026-11-16", "2026-11-22");

        assertEquals(180L, stats.get("plannedMinutes"));
    }

    /** UT-252: 회차 하나만 시간을 바꾸면 계획 시간은 바뀐 시간으로, 건너뛴 회차는 빼고 센다(PR-22 2단계). */
    @Test
    void plannedMinutesFollowOccurrenceOverridesAndSkips() {
        when(aggregation.range(eq(user), any(), any())).thenReturn(new PlannerViewResponse(List.of(), List.of(), List.of()));
        // 월·수·금 10:00~11:00. 수요일(11-18)은 10:00~12:30으로, 금요일(11-20)은 건너뛴다 → 60 + 150 = 210분.
        createSchedule("주간 운동", "2026-11-16", Map.of("frequency", "weekly", "interval", 1, "weekdays", List.of(1, 3, 5), "endMode", "never",
                "exceptions", List.of(Map.of("date", "2026-11-18", "action", "override", "endTime", "12:30"),
                        Map.of("date", "2026-11-20", "action", "skip"))));

        var stats = insight.stats(user, "2026-11-16", "2026-11-22");

        assertEquals(210L, stats.get("plannedMinutes"));
    }

    /** UT-102: 홈 요약의 루틴은 신형 한 출처만 나오고, 구형 일정·루틴은 빠진다. */
    @Test
    void homeSummaryListsRoutinesFromTheNewModelOnly() {
        var legacyEvent = new EventResponse(2L, "구형 일정", "업무", DAY, LocalTime.of(9, 0), LocalTime.of(10, 0),
                null, EventVisibility.PRIVATE, null, null, false);
        var legacyRoutine = new RoutineResponse("r-legacy", "구형 스트레칭", "07:00", "", null, null, null, null, null, true, false, null);
        var legacyView = new PlannerViewResponse(List.of(legacyEvent), List.of(), List.of(legacyRoutine));
        when(aggregation.daily(eq(user), eq(DAY))).thenReturn(legacyView);
        when(aggregation.range(eq(user), any(), any())).thenReturn(legacyView);
        var routine = new LinkedHashMap<String, Object>(Map.of("title", "신형 스트레칭", "startDate", "2026-11-01", "time", "07:00",
                "duration", 10, "days", List.of(0, 1, 2, 3, 4, 5, 6), "goal", Map.of("count", 1, "unit", "회")));
        records.create(user, FeatureType.ROUTINE_RECORD, routine);

        var summary = insight.summary(user, "2026-11-18");

        var view = (PlannerViewResponse) summary.get("planner");
        assertTrue(view.routines().isEmpty(), "구형 루틴은 홈 요약에 나오지 않는다.");
        assertTrue(view.events().isEmpty(), "구형 일정은 홈 요약에 나오지 않는다.");
        var routines = (List<?>) summary.get("routineRecords");
        assertEquals(1, routines.size());
        assertEquals("신형 스트레칭", ((Map<?, ?>) routines.get(0)).get("title"));
    }

    /** UT-200(서비스): 이번 주 수치마다 원본 행이 있고, 원본 분 합계가 수치와 같다. 기간·시간대·하루 시작 시각도 함께 온다(PR-10 6단계, UF-118). */
    @Test
    void everyFigureCarriesSourceRowsThatAddUpToIt() {
        when(aggregation.range(eq(user), any(), any())).thenReturn(new PlannerViewResponse(List.of(), List.of(), List.of()));
        createSchedule("신형 회의", "2026-11-18", null);
        var actualBlock = new PlannerItem(2L, PlannerItem.ItemType.ACTUAL, "보고서 작성", "업무", DAY, LocalTime.of(15, 0), LocalTime.of(15, 45),
                PlannerItem.ItemStatus.DONE, false, null, 1L);
        var planBlock = new PlannerItem(3L, PlannerItem.ItemType.EVENT, "회고 준비", "업무", DAY.plusDays(1), LocalTime.of(9, 0), LocalTime.of(9, 30),
                PlannerItem.ItemStatus.SCHEDULED, false, null, 1L);
        var outside = new PlannerItem(4L, PlannerItem.ItemType.ACTUAL, "다음 주 기록", "업무", LocalDate.of(2026, 11, 25), LocalTime.of(9, 0), LocalTime.of(10, 0),
                PlannerItem.ItemStatus.DONE, false, null, 1L);
        when(planner.find(eq(user), isNull(), isNull(), isNull(), isNull())).thenReturn(List.of(actualBlock, planBlock, outside));
        // 실제 기록 30분(KST 11-18 14:00~14:30)과 주 마지막 날 자정을 넘는 기록(KST 11-22 23:50~11-23 00:20, 이번 주에는 10분)
        store.create(user, FeatureType.ACTUAL_SESSION, Map.of("title", "독서", "state", "COMPLETED", "timeZone", "Asia/Seoul", "startedAt", "2026-11-18T05:00:00Z", "endedAt", "2026-11-18T05:30:00Z", "elapsedSeconds", 1800));
        store.create(user, FeatureType.ACTUAL_SESSION, Map.of("title", "밤 산책", "state", "COMPLETED", "timeZone", "Asia/Seoul", "startedAt", "2026-11-22T14:50:00Z", "endedAt", "2026-11-22T15:20:00Z", "elapsedSeconds", 1800));
        store.create(user, FeatureType.FOCUS, Map.of("title", "집중", "date", "2026-11-18", "mode", "pomodoro", "duration", 25, "startedAt", "2026-11-18T01:00:00Z", "endedAt", "2026-11-18T01:25:00Z"));

        var stats = insight.stats(user, "2026-11-16", "2026-11-22");

        assertEquals("2026-11-16", stats.get("from"));
        assertEquals("2026-11-22", stats.get("to"));
        assertEquals("Asia/Seoul", stats.get("timeZone"));
        assertEquals(0, stats.get("dayStartHour"));
        var sources = (Map<?, ?>) stats.get("sources");
        assertEquals(85L, stats.get("actualMinutes"));
        assertEquals(85L, sum(sources.get("actual")));
        assertEquals(3, ((List<?>) sources.get("actual")).size());
        assertEquals(90L, stats.get("plannedMinutes"));
        assertEquals(90L, sum(sources.get("planned")));
        assertEquals(List.of("schedule", "planner"), ((List<?>) sources.get("planned")).stream().map(row -> ((Map<?, ?>) row).get("kind")).toList());
        assertEquals(25L, stats.get("focusMinutes"));
        assertEquals(25L, sum(sources.get("focus")));
        var night = ((List<?>) sources.get("actual")).stream().map(row -> (Map<?, ?>) row).filter(row -> "밤 산책".equals(row.get("title"))).findFirst().orElseThrow();
        assertEquals("2026-11-22", night.get("date"));
        assertEquals(10L, night.get("minutes"));
    }

    /** UT-201(서버): 기록이 없는 주는 수치가 0이고 원본 목록이 비어 있다. 화면은 이 응답으로 "기록이 아직 없어요"를 보인다. */
    @Test
    void emptyWeekHasNoSources() {
        when(aggregation.range(eq(user), any(), any())).thenReturn(new PlannerViewResponse(List.of(), List.of(), List.of()));
        when(planner.find(eq(user), isNull(), isNull(), isNull(), isNull())).thenReturn(List.of());

        var stats = insight.stats(user, "2026-11-16", "2026-11-22");

        assertEquals(0L, stats.get("actualMinutes"));
        var sources = (Map<?, ?>) stats.get("sources");
        for (String key : List.of("planned", "actual", "focus", "tasks")) assertTrue(((List<?>) sources.get(key)).isEmpty(), key);
    }

    /** UT-241(서버): 계획 없이 남긴 실제 기록 2시간도 실제 기록 시간에 그대로 들어가고, 계획 시간은 0으로 따로 센다(PR-19 UF-136). */
    @Test
    void unplannedRecordCountsTowardActualTotalWithoutPlan() {
        when(aggregation.range(eq(user), any(), any())).thenReturn(new PlannerViewResponse(List.of(), List.of(), List.of()));
        when(planner.find(eq(user), isNull(), isNull(), isNull(), isNull())).thenReturn(List.of());
        store.create(user, FeatureType.ACTUAL_SESSION, Map.of("title", "가족 돌봄", "state", "COMPLETED", "timeZone", "Asia/Seoul", "startedAt", "2026-11-18T09:00:00Z", "endedAt", "2026-11-18T11:00:00Z", "elapsedSeconds", 7200));

        var stats = insight.stats(user, "2026-11-18", "2026-11-18");

        assertEquals(120L, stats.get("actualMinutes"));
        assertEquals(0L, stats.get("plannedMinutes"));
        var actual = (List<?>) ((Map<?, ?>) stats.get("sources")).get("actual");
        assertEquals(List.of("가족 돌봄"), actual.stream().map(row -> ((Map<?, ?>) row).get("title")).toList());
    }

    /** IMP-060 (2): 계획 블록도 하루 시작 시각을 따르고, 취소한 블록은 세지 않는다. */
    @Test
    void planBlocksFollowTheDayStartAndSkipCancelled() {
        when(aggregation.range(eq(user), any(), any())).thenReturn(new PlannerViewResponse(List.of(), List.of(), List.of()));
        store.create(user, FeatureType.SETTING, "profile", Map.of("value", Map.of("dayStartHour", 4)));
        when(planner.find(eq(user), isNull(), isNull(), isNull(), isNull())).thenReturn(List.of(
                planBlock(1L, DAY, "01:00", "01:20", PlannerItem.ItemStatus.SCHEDULED),
                planBlock(2L, DAY, "10:00", "11:00", PlannerItem.ItemStatus.SCHEDULED),
                planBlock(3L, DAY, "12:00", "13:00", PlannerItem.ItemStatus.CANCELLED),
                planBlock(4L, DAY.plusDays(1), "02:00", "02:45", PlannerItem.ItemStatus.SCHEDULED)));

        var stats = insight.stats(user, "2026-11-18", "2026-11-18");

        assertEquals(105L, stats.get("plannedMinutes"));
        var rows = (List<?>) ((Map<?, ?>) stats.get("sources")).get("planned");
        assertEquals(List.of("2026-11-18", "2026-11-18"), rows.stream().map(row -> ((Map<?, ?>) row).get("date")).toList());
        assertEquals(List.of(2L, 4L), insight.timeBlocks(user, "2026-11-18", null).stream().map(row -> row.get("id")).toList());
    }

    /** IMP-060 (4): 받아 주는 가장 긴 367일 요청이 끝난다. 끝 날짜 다음 날 새벽까지 이어지는 일정은 한 번만 센다. */
    @Test
    void longestRangeFinishesAndCountsTheNextDawnOnce() {
        when(aggregation.range(eq(user), any(), any())).thenReturn(new PlannerViewResponse(List.of(), List.of(), List.of()));
        store.create(user, FeatureType.SETTING, "profile", Map.of("value", Map.of("dayStartHour", 4)));
        records.create(user, FeatureType.SCHEDULE, Map.of("title", "밤샘", "startDate", "2027-01-02", "endDate", "2027-01-03", "startTime", "22:00", "endTime", "01:00"));
        records.create(user, FeatureType.SCHEDULE, Map.of("title", "새벽", "startDate", "2027-01-03", "endDate", "2027-01-03", "startTime", "02:00", "endTime", "03:00"));
        // 하루 경계(04:00)를 넘는 몫은 기간 밖이다
        records.create(user, FeatureType.SCHEDULE, Map.of("title", "경계", "startDate", "2027-01-03", "endDate", "2027-01-03", "startTime", "03:30", "endTime", "05:00"));

        var stats = insight.stats(user, "2026-01-01", "2027-01-02");

        assertEquals(270L, stats.get("plannedMinutes"));
    }

    /** 실제 기록의 분류는 원본 할 일·일정의 지금 분류다. 원본이 없거나 지워졌거나 남의 것이거나 분류가 비면 "미분류"다. */
    @Test
    void actualCategoryFollowsItsSourceTaskOrSchedule() {
        when(aggregation.range(eq(user), any(), any())).thenReturn(new PlannerViewResponse(List.of(), List.of(), List.of()));
        when(planner.find(eq(user), isNull(), isNull(), isNull(), isNull())).thenReturn(List.of());
        String other = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users(id) VALUES (?)", other);
        String study = task(user, "공부"), blank = task(user, " "), none = task(user, null), removed = task(user, "업무"), foreign = task(other, "건강");
        jdbc.update("UPDATE task SET d_at=CURRENT_TIMESTAMP WHERE id=?", removed);
        String work = schedule(user, "업무"), dropped = schedule(user, "가족"), foreignSchedule = schedule(other, "휴식");
        store.delete(user, FeatureType.SCHEDULE, dropped, 1);
        actual("할 일", "01", "task", study);
        actual("일정", "02", "schedule", work);
        actual("원본 없음", "03", null, null);
        actual("지운 할 일", "04", "task", removed);
        actual("지운 일정", "05", "schedule", dropped);
        actual("빈 분류", "06", "task", blank);
        actual("분류 없음", "07", "task", none);
        actual("남의 할 일", "08", "task", foreign);
        actual("남의 일정", "09", "schedule", foreignSchedule);

        var stats = insight.stats(user, "2026-11-18", "2026-11-18");

        assertEquals(Map.of("할 일", "공부", "일정", "업무", "원본 없음", "미분류", "지운 할 일", "미분류", "지운 일정", "미분류",
                "빈 분류", "미분류", "분류 없음", "미분류", "남의 할 일", "미분류", "남의 일정", "미분류"), categoriesByTitle(stats, "actual"));
        assertEquals(List.of(row("공부", 0, 10), row("미분류", 0, 70), row("업무", 60, 10)), stats.get("categories"));
        assertEquals(90L, stats.get("actualMinutes"));
        assertEquals(60L, stats.get("plannedMinutes"));

        jdbc.update("UPDATE task SET cat_name='개인' WHERE id=?", study);
        assertEquals("개인", categoriesByTitle(insight.stats(user, "2026-11-18", "2026-11-18"), "actual").get("할 일"), "원본 분류를 바꾸면 지난 통계도 바뀐다.");
    }

    /** 타이머 기록의 집중 시간도 같은 분류를 쓰고, timeBlocks의 분류 거르기도 같은 분류를 쓴다. */
    @Test
    void focusRowsAndTimeBlockFilterUseTheResolvedCategory() {
        when(aggregation.range(eq(user), any(), any())).thenReturn(new PlannerViewResponse(List.of(), List.of(), List.of()));
        var plan = new PlannerItem(11L, PlannerItem.ItemType.EVENT, "분류 없는 블록", null, DAY, LocalTime.of(10, 0), LocalTime.of(10, 30), PlannerItem.ItemStatus.SCHEDULED, false, null, 1L);
        var spaced = new PlannerItem(12L, PlannerItem.ItemType.ACTUAL, "빈 분류 블록", "", DAY, LocalTime.of(11, 30), LocalTime.of(11, 50), PlannerItem.ItemStatus.DONE, false, null, 1L);
        var labelled = new PlannerItem(13L, PlannerItem.ItemType.EVENT, "공부 블록", "공부", DAY, LocalTime.of(12, 0), LocalTime.of(12, 15), PlannerItem.ItemStatus.SCHEDULED, false, null, 1L);
        when(planner.find(eq(user), isNull(), isNull(), isNull(), isNull())).thenReturn(List.of(plan, spaced, labelled));
        records.create(user, FeatureType.SCHEDULE, Map.of("title", "분류 없는 일정", "startDate", "2026-11-18", "endDate", "2026-11-18", "startTime", "15:00", "endTime", "16:00"));
        String focused = actual("타이머", "01", "task", task(user, "공부"), "pomodoro");
        String loose = actual("원본 없음", "02", null, null);

        var stats = insight.stats(user, "2026-11-18", "2026-11-18");

        assertEquals(List.of(row("공부", 15, 10), row("미분류", 90, 30)), stats.get("categories"));
        assertEquals(Map.of("타이머", "공부"), categoriesByTitle(stats, "focus"));
        assertEquals(105L, stats.get("plannedMinutes"));
        assertEquals(40L, stats.get("actualMinutes"));
        assertEquals(List.of(13L, focused), ids(insight.timeBlocks(user, "2026-11-18", "공부")));
        assertEquals(List.of(11L, 12L, loose), ids(insight.timeBlocks(user, "2026-11-18", "미분류")));
        assertEquals(List.of(), ids(insight.timeBlocks(user, "2026-11-18", "업무")));
        assertEquals(5, insight.timeBlocks(user, "2026-11-18", null).size());
    }

    /** IMP-109 ②: 여러 날 일정은 날짜마다 그날 몫만 넣고, 겹친 시간은 한 번만 센다(오늘 화면과 같다). */
    @Test
    void multiDayScheduleIsSplitByDayAndOverlapIsCountedOnce() {
        when(aggregation.range(eq(user), any(), any())).thenReturn(new PlannerViewResponse(List.of(), List.of(), List.of()));
        records.create(user, FeatureType.SCHEDULE, Map.of("title", "워크숍", "category", "업무", "startDate", "2026-11-18", "endDate", "2026-11-19", "startTime", "22:00", "endTime", "02:00"));
        // 일정 안에 다 들어 있는 블록과, 30분만 겹치는 블록
        when(planner.find(eq(user), isNull(), isNull(), isNull(), isNull())).thenReturn(List.of(
                planBlock(1L, DAY, "23:00", "23:30", PlannerItem.ItemStatus.SCHEDULED),
                planBlock(2L, DAY, "21:30", "22:30", PlannerItem.ItemStatus.SCHEDULED)));
        // 10:00~11:00(10:20~10:40 일시정지)과 10:20~11:30: 합치면 90분
        store.create(user, FeatureType.ACTUAL_SESSION, Map.of("title", "먼저", "state", "COMPLETED", "timeZone", "Asia/Seoul", "startedAt", "2026-11-18T01:00:00Z", "endedAt", "2026-11-18T02:00:00Z",
                "pauses", List.of(Map.of("from", "2026-11-18T01:20:00Z", "to", "2026-11-18T01:40:00Z")), "elapsedSeconds", 2400));
        store.create(user, FeatureType.ACTUAL_SESSION, Map.of("title", "나중", "state", "COMPLETED", "timeZone", "Asia/Seoul", "startedAt", "2026-11-18T01:20:00Z", "endedAt", "2026-11-18T02:30:00Z", "elapsedSeconds", 4200));

        var stats = insight.stats(user, "2026-11-18", "2026-11-19");

        var sources = (Map<?, ?>) stats.get("sources");
        assertEquals(270L, stats.get("plannedMinutes"));
        assertEquals(270L, sum(sources.get("planned")));
        var planned = ((List<?>) sources.get("planned")).stream().map(row -> (Map<?, ?>) row).toList();
        assertEquals(List.of("2026-11-18 60", "2026-11-18 90", "2026-11-19 120"), planned.stream().map(row -> row.get("date") + " " + row.get("minutes")).toList());
        assertEquals(3, planned.stream().map(row -> row.get("kind") + ":" + row.get("id")).distinct().count(), "원본 행 id는 겹치지 않는다");
        assertEquals(90L, stats.get("actualMinutes"));
        assertEquals(90L, sum(sources.get("actual")));
        assertEquals(List.of(row("미분류", 0, 90), row("업무", 270, 0)), stats.get("categories"));
        // 뒷날만 물으면 그날 몫만
        assertEquals(120L, insight.stats(user, "2026-11-19", "2026-11-19").get("plannedMinutes"));
    }

    /** IMP-109 ②: 서머타임 틈에 걸려 끝이 시작보다 앞서게 된 일정은 음수로 세지 않는다. */
    @Test
    void scheduleInsideDstGapIsNotCountedAsNegative() {
        var account = new kr.timebar.diary.auth.UserEntity(user + "@example.test", "점검", "hash", kr.timebar.diary.auth.UserRole.USER, kr.timebar.diary.auth.UserStatus.ACTIVE);
        account.changeTimeZone("America/New_York");
        when(users.findById(user)).thenReturn(java.util.Optional.of(account));
        when(aggregation.range(eq(user), any(), any())).thenReturn(new PlannerViewResponse(List.of(), List.of(), List.of()));
        when(planner.find(eq(user), isNull(), isNull(), isNull(), isNull())).thenReturn(List.of());
        records.create(user, FeatureType.SCHEDULE, Map.of("title", "틈", "startDate", "2027-03-14", "endDate", "2027-03-14", "startTime", "02:30", "endTime", "03:00"));

        var stats = insight.stats(user, "2027-03-14", "2027-03-14");

        assertEquals("America/New_York", stats.get("timeZone"));
        assertEquals(0L, stats.get("plannedMinutes"));
    }

    /** IMP-109 ②: 하루 경계를 넘는 같은 기록이 셋이어도 한 번 센 합계다(날짜별 분 반올림이 겹침에 더해지지 않는다). */
    @Test
    void identicalRecordsAcrossTheDayBoundaryAreCountedOnce() {
        when(aggregation.range(eq(user), any(), any())).thenReturn(new PlannerViewResponse(List.of(), List.of(), List.of()));
        when(planner.find(eq(user), isNull(), isNull(), isNull(), isNull())).thenReturn(List.of());
        for (String title : List.of("하나", "둘", "셋"))
            store.create(user, FeatureType.ACTUAL_SESSION, Map.of("title", title, "state", "COMPLETED", "timeZone", "Asia/Seoul", "startedAt", "2026-11-18T14:50:30Z", "endedAt", "2026-11-18T15:10:30Z", "elapsedSeconds", 1200));

        var stats = insight.stats(user, "2026-11-18", "2026-11-19");

        assertEquals(20L, stats.get("actualMinutes"));
    }

    private static List<Object> ids(List<Map<String, Object>> blocks) { return blocks.stream().map(block -> block.get("id")).toList(); }

    private static Map<String, Object> row(String category, long planned, long actual) {
        return Map.of("category", category, "plannedMinutes", planned, "actualMinutes", actual);
    }

    private static Map<Object, Object> categoriesByTitle(Map<String, Object> stats, String figure) {
        var result = new LinkedHashMap<>();
        for (var item : (List<?>) ((Map<?, ?>) stats.get("sources")).get(figure)) result.put(((Map<?, ?>) item).get("title"), ((Map<?, ?>) item).get("category"));
        return result;
    }

    private String task(String owner, String category) {
        String id = UUID.randomUUID().toString().replace("-", "").substring(0, 26);
        jdbc.update("INSERT INTO task(id,user_id,title,cat_name) VALUES (?,?,?,?)", id, owner, "할 일", category);
        return id;
    }

    /** 11-18 10:00~11:00(KST) 일정. */
    private String schedule(String owner, String category) {
        return records.create(owner, FeatureType.SCHEDULE, new LinkedHashMap<>(Map.of("title", "일정", "category", category,
                "startDate", "2026-11-18", "endDate", "2026-11-18", "startTime", "10:00", "endTime", "11:00"))).get("id").toString();
    }

    private String actual(String title, String hour, String sourceKind, String sourceId) { return actual(title, hour, sourceKind, sourceId, null); }

    /** 2026-11-18 hour시(UTC)부터 10분인 끝난 실제 기록. */
    private String actual(String title, String hour, String sourceKind, String sourceId, String mode) {
        var body = new LinkedHashMap<String, Object>(Map.of("title", title, "state", "COMPLETED", "timeZone", "Asia/Seoul",
                "startedAt", "2026-11-18T" + hour + ":00:00Z", "endedAt", "2026-11-18T" + hour + ":10:00Z", "elapsedSeconds", 600));
        if (sourceKind != null) { body.put("sourceKind", sourceKind); body.put("sourceId", sourceId); }
        if (mode != null) body.put("mode", mode);
        return store.create(user, FeatureType.ACTUAL_SESSION, body).get("id").toString();
    }

    private static PlannerItem planBlock(long id, LocalDate date, String from, String to, PlannerItem.ItemStatus status) {
        return new PlannerItem(id, PlannerItem.ItemType.EVENT, "블록", "업무", date, LocalTime.parse(from), LocalTime.parse(to), status, false, null, 1L);
    }

    private static long sum(Object rows) {
        return ((List<?>) rows).stream().mapToLong(row -> ((Number) ((Map<?, ?>) row).get("minutes")).longValue()).sum();
    }

    private void createSchedule(String title, String date, Map<String, Object> recurrence) {
        var body = new LinkedHashMap<String, Object>(Map.of("title", title, "category", title.contains("운동") ? "건강" : "업무",
                "startDate", date, "endDate", date, "startTime", "10:00", "endTime", "11:00"));
        if (recurrence != null) body.put("recurrence", recurrence);
        records.create(user, FeatureType.SCHEDULE, body);
    }
}
