// 사용자 시간대·하루 경계로 기록의 날짜를 정하고, 저장된 시각은 바꾸지 않는지 검증한다(PR-08 2단계, TS-31).
package kr.timebar.diary.records;

import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.auth.UserRole;
import kr.timebar.diary.auth.UserStatus;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.operations.SettingsService;
import kr.timebar.diary.planner.PlannerAggregationService;
import kr.timebar.diary.planner.PlannerItem;
import kr.timebar.diary.planner.PlannerService;
import kr.timebar.diary.planner.PlannerViewResponse;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import java.time.*;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@SpringJUnitConfig(FeatureTestConfig.class)
class DayBoundaryTest {
    @Autowired FeatureStore store;
    @Autowired RecordService records;
    @Autowired ScheduleService schedules;
    @Autowired SettingsService settings;
    @Autowired UserRepository users;
    @Autowired DayPolicy days;
    @Autowired JdbcTemplate jdbc;
    String user;
    InsightService insight;
    final PlannerService planner = mock(PlannerService.class);

    @BeforeEach void setup() {
        user = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users(id) VALUES (?)", user);
        zone("Asia/Seoul");
        var aggregation = mock(PlannerAggregationService.class);
        when(aggregation.range(eq(user), any(), any())).thenReturn(new PlannerViewResponse(List.of(), List.of(), List.of()));
        insight = new InsightService(store, aggregation, planner, schedules, days, jdbc);
    }

    /** UT-146: 11-18 23:30~11-19 01:30 기록은 두 날짜에 30분·90분으로 나뉘고 기간 합계는 120분이다. 원본 ID는 하나다. */
    @Test void recordAcrossMidnightIsSplitButCountedOnce() {
        String id = actual("2026-11-18T14:30:00Z", "2026-11-18T16:30:00Z");
        assertEquals(30L, actualMinutes("2026-11-18", "2026-11-18"));
        assertEquals(90L, actualMinutes("2026-11-19", "2026-11-19"));
        assertEquals(120L, actualMinutes("2026-11-18", "2026-11-19"));
        assertEquals(List.of(id), insight.timeBlocks(user, "2026-11-19", null).stream().map(block -> block.get("id")).toList());
    }

    /** 자정과 하루 시작 시각을 넘긴 기록은 날짜별 조각이 모두 원본 분류를 따른다. */
    @Test void splitRecordKeepsItsSourceCategoryOnBothDays() {
        String source = records.create(user, FeatureType.SCHEDULE, Map.of("title", "야근", "category", "업무", "startDate", "2026-11-18", "endDate", "2026-11-19", "startTime", "23:00", "endTime", "06:00")).get("id").toString();
        store.create(user, FeatureType.ACTUAL_SESSION, Map.of("title", "야근", "state", "COMPLETED", "timeZone", "Asia/Seoul",
                "startedAt", "2026-11-18T18:30:00Z", "endedAt", "2026-11-18T19:30:00Z", "elapsedSeconds", 3600, "sourceKind", "schedule", "sourceId", source));
        profile(Map.of("nickname", "점검", "dayStartHour", 4));
        for (String day : List.of("2026-11-18", "2026-11-19")) {
            var rows = (List<?>) ((Map<?, ?>) insight.stats(user, day, day).get("sources")).get("actual");
            assertEquals(List.of("업무"), rows.stream().map(row -> ((Map<?, ?>) row).get("category")).toList(), day);
            assertEquals(1, insight.timeBlocks(user, day, "업무").size(), day);
        }
    }

    /** UT-147: 하루 경계를 04:00으로 정하면 11-19 03:00~03:30 기록은 11-18 기록이고 11-18 일간 통계에 들어간다. */
    @Test void earlyMorningRecordBelongsToPreviousDayWithBoundary() {
        actual("2026-11-18T18:00:00Z", "2026-11-18T18:30:00Z");
        profile(Map.of("nickname", "점검", "dayStartHour", 4));
        assertEquals(30L, actualMinutes("2026-11-18", "2026-11-18"));
        assertEquals(0L, actualMinutes("2026-11-19", "2026-11-19"));
        assertEquals(1, insight.timeBlocks(user, "2026-11-18", null).size());
    }

    /** UT-148: America/New_York의 2026-11-01은 25시간, 2026-03-08은 23시간이고 기록이 빠지거나 겹치지 않는다. */
    @Test void daylightSavingDaysHaveTheirRealLength() {
        zone("America/New_York");
        actual("2026-10-31T12:00:00Z", "2026-11-02T12:00:00Z");
        assertEquals(1500L, actualMinutes("2026-11-01", "2026-11-01"));
        assertEquals(actualMinutes("2026-10-31", "2026-11-02"), actualMinutes("2026-10-31", "2026-10-31") + 1500L + actualMinutes("2026-11-02", "2026-11-02"));
        assertEquals(2880L, actualMinutes("2026-10-31", "2026-11-02"));
        actual("2026-03-07T12:00:00Z", "2026-03-09T12:00:00Z");
        assertEquals(1380L, actualMinutes("2026-03-08", "2026-03-08"));
        assertEquals(2880L, actualMinutes("2026-03-07", "2026-03-09"));
    }

    /** UT-149: 경계를 00:00에서 04:00으로 바꿔도 저장된 시작·종료 시각은 그대로이고 날짜 귀속만 바뀐다. */
    @Test void changingBoundaryKeepsStoredTimes() {
        String id = actual("2026-11-18T18:00:00Z", "2026-11-18T18:30:00Z");
        var before = store.get(user, FeatureType.ACTUAL_SESSION, id);
        assertEquals(30L, actualMinutes("2026-11-19", "2026-11-19"));
        profile(Map.of("nickname", "점검", "dayStartHour", 4));
        var after = store.get(user, FeatureType.ACTUAL_SESSION, id);
        assertEquals(before, after);
        assertEquals(0L, actualMinutes("2026-11-19", "2026-11-19"));
        assertEquals(30L, actualMinutes("2026-11-18", "2026-11-18"));
    }

    /** 일정 계획 시간도 같은 경계를 쓴다. 경계 04:00이면 11-19 02:00~03:00 일정은 11-18 계획이다. */
    @Test void plannedSchedulesFollowTheSameBoundary() {
        records.create(user, FeatureType.SCHEDULE, new LinkedHashMap<>(Map.of("title", "야간 근무", "startDate", "2026-11-19", "endDate", "2026-11-19", "startTime", "02:00", "endTime", "03:00")));
        assertEquals(60L, insight.stats(user, "2026-11-19", "2026-11-19").get("plannedMinutes"));
        profile(Map.of("nickname", "점검", "dayStartHour", 4));
        assertEquals(60L, insight.stats(user, "2026-11-18", "2026-11-18").get("plannedMinutes"));
        assertEquals(0L, insight.stats(user, "2026-11-19", "2026-11-19").get("plannedMinutes"));
    }

    /** 경계는 0~6 정수만 받고, 오늘은 사용자 시간대와 경계로 정한다. */
    @Test void boundaryIsValidatedAndDecidesToday() {
        for (Object hour : List.of(7, -1, 2.5, "4")) {
            var body = new LinkedHashMap<String,Object>(Map.of("nickname", "점검")); body.put("dayStartHour", hour);
            assertEquals(ErrorCode.VALIDATION_FAILED, assertThrows(ApiException.class, () -> settings.profile(user, body)).errorCode());
        }
        assertEquals(4, ((Map<?,?>) profile(Map.of("nickname", "점검", "dayStartHour", 4)).get("extra")).get("dayStartHour"));
        var clock = Clock.fixed(Instant.parse("2026-11-18T18:00:00Z"), ZoneOffset.UTC); // 서울 11-19 03:00
        assertEquals(LocalDate.of(2026, 11, 18), new DayPolicy(users, store, clock).of(user).today());
        profile(Map.of("nickname", "점검", "dayStartHour", 0));
        assertEquals(LocalDate.of(2026, 11, 19), new DayPolicy(users, store, clock).of(user).today());
    }

    /** IMP-064 (3): 자정을 넘긴 집중 기록도 시작한 날에 몰지 않고 두 날짜에 나눠 센다. 원본 기록은 하나다. */
    @Test void focusAcrossMidnightIsSplitLikeOtherRecords() {
        String id = focus("2026-11-18", "2026-11-18T14:30:00Z", "2026-11-18T16:30:00Z");
        assertEquals(Map.of("2026-11-18", 30L, "2026-11-19", 90L), daily("focus", "2026-11-18", "2026-11-19"));
        assertEquals(30L, minutes("focus", "2026-11-18", "2026-11-18"));
        assertEquals(90L, minutes("focus", "2026-11-19", "2026-11-19"));
        assertEquals(120L, minutes("focus", "2026-11-18", "2026-11-19"));
        assertEquals(1, ((List<?>) insight.stats(user, "2026-11-18", "2026-11-19").get("focusSessions")).size());
        assertEquals(1, ((List<?>) insight.stats(user, "2026-11-19", "2026-11-19").get("focusSessions")).size());
        assertOneRecordInManyRows("focus", id, 2, "2026-11-18", "2026-11-19");
    }

    /** 플래너에 적은 실제 기록은 달력 날짜를 넘지 않지만, 하루가 04:00에 시작하면 그 경계를 넘을 수 있다. */
    @Test void plannerActualAcrossTheDayStartIsSplit() {
        profile(Map.of("nickname", "점검", "dayStartHour", 4));
        when(planner.find(eq(user), any(), any(), any(), any())).thenReturn(List.of(new PlannerItem(7L, PlannerItem.ItemType.ACTUAL, "새벽 작업", "업무",
                LocalDate.of(2026, 11, 19), LocalTime.of(3, 0), LocalTime.of(5, 30), PlannerItem.ItemStatus.DONE, false, null, 1L)));
        assertEquals(Map.of("2026-11-18", 60L, "2026-11-19", 90L), daily("actual", "2026-11-18", "2026-11-19"));
        assertEquals(60L, actualMinutes("2026-11-18", "2026-11-18"));
        assertEquals(90L, actualMinutes("2026-11-19", "2026-11-19"));
        assertEquals(150L, actualMinutes("2026-11-18", "2026-11-19"));
        assertOneRecordInManyRows("actual", "7", 2, "2026-11-18", "2026-11-19");
    }

    /** 초가 분에 맞지 않아도 날짜로 나눈 합은 나누기 전과 같다. 일시정지도 그날 것만 뺀다. */
    @Test void splittingDoesNotLoseMinutes() {
        actual("2026-11-18T14:30:20Z", "2026-11-18T15:30:20Z");
        focus("2026-11-18", "2026-11-18T14:30:20Z", "2026-11-18T15:30:20Z");
        assertEquals(60L, actualMinutes("2026-11-18", "2026-11-19"));
        assertEquals(60L, actualMinutes("2026-11-18", "2026-11-18") + actualMinutes("2026-11-19", "2026-11-19"));
        assertEquals(60L, minutes("focus", "2026-11-18", "2026-11-19"));

        store.create(user, FeatureType.ACTUAL_SESSION, Map.of("title", "쉬며 한 일", "state", "COMPLETED", "timeZone", "Asia/Seoul", "startedAt", "2026-11-20T14:00:30Z", "endedAt", "2026-11-20T16:00:30Z", "elapsedSeconds", 5400,
                "pauses", List.of(Map.of("from", "2026-11-20T14:50:10Z", "to", "2026-11-20T15:20:10Z"))));
        assertEquals(90L, actualMinutes("2026-11-20", "2026-11-21"));
        assertEquals(49L, actualMinutes("2026-11-20", "2026-11-20"));
        assertEquals(41L, actualMinutes("2026-11-21", "2026-11-21"));
    }

    /** IMP-067 (3): 같은 날 기록들의 남은 초는 더해서 센다. 플래너 하루 화면과 같은 값이고 원본 행의 합도 같다. */
    @Test void leftoverSecondsOfOneDayAreCountedTogether() {
        actual("2026-11-18T01:00:00Z", "2026-11-18T01:30:30Z");
        actual("2026-11-18T02:00:00Z", "2026-11-18T02:30:30Z");
        actual("2026-11-19T01:00:00Z", "2026-11-19T01:00:40Z");
        assertEquals(61L, actualMinutes("2026-11-18", "2026-11-18"));
        assertEquals(0L, actualMinutes("2026-11-19", "2026-11-19"), "다른 날의 초와는 합치지 않는다");
        assertEquals(61L, actualMinutes("2026-11-18", "2026-11-19"));
        assertEquals(61L, sources("actual", "2026-11-18", "2026-11-19").stream().mapToLong(row -> (Long) row.get("minutes")).sum());
    }

    /** 날짜를 넘긴 기록의 초는 날짜로 나눌 때 이미 셌다. 남은 초로 한 번 더 세지 않는다. */
    @Test void secondsOfARecordAcrossDaysAreNotCountedTwice() {
        actual("2026-11-18T14:30:20Z", "2026-11-18T15:30:20Z");
        actual("2026-11-18T01:00:00Z", "2026-11-18T01:30:30Z");
        assertEquals(90L, actualMinutes("2026-11-18", "2026-11-19"));
    }

    /** 집중 시간은 타이머 기록만의 값이다. 다른 기록의 남은 초가 넘어오지 않는다. */
    @Test void focusDoesNotTakeTheSecondsOfOtherRecords() {
        store.create(user, FeatureType.ACTUAL_SESSION, Map.of("title", "타이머", "state", "COMPLETED", "mode", "stopwatch", "timeZone", "Asia/Seoul",
                "startedAt", "2026-11-18T01:00:00Z", "endedAt", "2026-11-18T01:30:30Z", "elapsedSeconds", 1830));
        actual("2026-11-18T02:00:00Z", "2026-11-18T02:30:30Z");
        assertEquals(61L, actualMinutes("2026-11-18", "2026-11-18"));
        assertEquals(30L, minutes("focus", "2026-11-18", "2026-11-18"));
        assertEquals(30L, sources("focus", "2026-11-18", "2026-11-18").stream().mapToLong(row -> (Long) row.get("minutes")).sum());
    }

    /** 여러 날에 걸친 기록은 기간 안의 몫만 센다. 기간이 시작하기 전에 시작한 기록도 그렇다. */
    @Test void onlyThePartInsideTheRangeCounts() {
        actual("2026-11-16T14:00:00Z", "2026-11-20T01:00:00Z"); // 서울 11-16 23:00 ~ 11-20 10:00
        focus("2026-11-16", "2026-11-16T14:00:00Z", "2026-11-20T01:00:00Z");
        for (String figure : List.of("actual", "focus")) {
            assertEquals(Map.of("2026-11-17", 1440L, "2026-11-18", 1440L), daily(figure, "2026-11-17", "2026-11-18"), figure);
            assertEquals(Map.of("2026-11-16", 60L, "2026-11-17", 1440L, "2026-11-18", 1440L, "2026-11-19", 1440L, "2026-11-20", 600L), daily(figure, "2026-11-10", "2026-11-30"), figure);
            assertEquals(4980L, minutes(figure, "2026-11-10", "2026-11-30"), figure);
            assertEquals(0L, minutes(figure, "2026-11-21", "2026-11-22"), figure);
        }
    }

    /** 뉴욕에서 하루가 02:00에 시작하면 23시간인 하루는 2026-03-08, 25시간인 하루는 2026-10-31이다. 어느 종류든 같게 나눈다. */
    @Test void daylightSavingWithALaterDayStartSplitsEveryKindTheSameWay() {
        zone("America/New_York");
        profile(Map.of("nickname", "점검", "timeZone", "America/New_York", "dayStartHour", 2));
        actual("2026-03-07T12:00:00Z", "2026-03-10T12:00:00Z"); focus("2026-03-07", "2026-03-07T12:00:00Z", "2026-03-10T12:00:00Z");
        actual("2026-10-30T12:00:00Z", "2026-11-02T12:00:00Z"); focus("2026-10-30", "2026-10-30T12:00:00Z", "2026-11-02T12:00:00Z");
        for (String figure : List.of("actual", "focus")) {
            assertEquals(Map.of("2026-03-07", 1140L, "2026-03-08", 1380L, "2026-03-09", 1440L, "2026-03-10", 360L), daily(figure, "2026-03-01", "2026-03-31"), figure);
            assertEquals(4320L, minutes(figure, "2026-03-01", "2026-03-31"), figure);
            assertEquals(Map.of("2026-10-30", 1080L, "2026-10-31", 1500L, "2026-11-01", 1440L, "2026-11-02", 300L), daily(figure, "2026-10-01", "2026-11-30"), figure);
            assertEquals(4320L, minutes(figure, "2026-10-01", "2026-11-30"), figure);
        }
    }

    private void zone(String zone) {
        var account = new UserEntity(user + "@example.test", "점검", "hash", UserRole.USER, UserStatus.ACTIVE);
        account.changeTimeZone(zone);
        when(users.findById(user)).thenReturn(Optional.of(account));
    }
    private Map<String,Object> profile(Map<String,Object> body) { return settings.profile(user, new LinkedHashMap<>(body)); }
    private String actual(String start, String end) {
        long seconds = Duration.between(Instant.parse(start), Instant.parse(end)).getSeconds();
        return store.create(user, FeatureType.ACTUAL_SESSION, Map.of("title", "기록", "state", "COMPLETED", "timeZone", "Asia/Seoul",
                "startedAt", start, "endedAt", end, "elapsedSeconds", seconds)).get("id").toString();
    }
    private String focus(String date, String start, String end) {
        return records.create(user, FeatureType.FOCUS, new LinkedHashMap<>(Map.of("title", "집중", "date", date, "mode", "free", "duration", 60, "startedAt", start, "endedAt", end))).get("id").toString();
    }
    private long actualMinutes(String from, String to) { return minutes("actual", from, to); }
    private long minutes(String figure, String from, String to) { return (Long) insight.stats(user, from, to).get(figure + "Minutes"); }
    private List<Map<?, ?>> sources(String figure, String from, String to) {
        return ((List<?>) ((Map<?, ?>) insight.stats(user, from, to).get("sources")).get(figure)).stream().<Map<?, ?>>map(row -> (Map<?, ?>) row).toList();
    }
    /** 원본 행의 분을 날짜별로 더한 값. */
    private Map<String, Long> daily(String figure, String from, String to) {
        var result = new TreeMap<String, Long>();
        for (var row : sources(figure, from, to)) result.merge(row.get("date").toString(), (Long) row.get("minutes"), Long::sum);
        return result;
    }
    /** 날짜마다 행은 따로지만(id) 모두 같은 기록(recordId)이라, 화면이 기록 수를 한 건으로 셀 수 있다. */
    private void assertOneRecordInManyRows(String figure, String recordId, int rows, String from, String to) {
        var found = sources(figure, from, to);
        assertEquals(rows, found.stream().map(row -> row.get("id")).distinct().count());
        assertEquals(rows, found.size());
        assertEquals(Set.of(recordId), new HashSet<>(found.stream().map(row -> row.get("recordId")).toList()));
    }
}
