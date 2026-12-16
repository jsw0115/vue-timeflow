// 루틴 완료 기록과 이력의 "오늘"이 서울 고정이 아니라 사용자 시간대·하루 시작 시각 기준인지 검증한다(IMP-035, DEC-83).
package kr.timebar.diary.records;

import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@SpringJUnitConfig(FeatureTestConfig.class)
class ScheduleTimeZoneTest {
    private static final List<Integer> EVERY_DAY = List.of(0, 1, 2, 3, 4, 5, 6);
    private static final String REJECTED = "루틴 회차 날짜를 확인해주세요.";
    @Autowired FeatureStore store;
    @Autowired UserRepository users;
    @Autowired org.springframework.jdbc.core.JdbcTemplate jdbc;
    @Autowired com.fasterxml.jackson.databind.ObjectMapper mapper;
    String user;
    String routineId;

    @BeforeEach void setup() {
        user = UUID.randomUUID().toString();
        var body = new HashMap<String, Object>(Map.of("title", "스트레칭", "startDate", "2026-11-01", "time", "19:00", "duration", 30, "days", EVERY_DAY, "goal", Map.of("count", 1, "unit", "회")));
        routineId = store.create(user, FeatureType.ROUTINE_RECORD, body).get("id").toString();
    }

    /** 고정 시각(UTC)의 시계를 주입한 DayPolicy로 만든 서비스. */
    private ScheduleService at(String utc) { return new ScheduleService(store, new DayPolicy(users, store, Clock.fixed(Instant.parse(utc), ZoneOffset.UTC))); }
    private void zone(String zoneId) {
        var entity = mock(UserEntity.class);
        when(entity.getTimeZone()).thenReturn(zoneId);
        when(users.findById(user)).thenReturn(Optional.of(entity));
    }
    private void startHour(int hour) { store.create(user, FeatureType.SETTING, "profile", Map.of("value", Map.of("dayStartHour", hour))); }
    private Map<String, Object> complete(ScheduleService service, String date) { return service.complete(user, routineId, date, Map.of("completed", true)); }
    private void rejected(ScheduleService service, String date) {
        var error = assertThrows(ApiException.class, () -> complete(service, date), date);
        assertEquals(ErrorCode.VALIDATION_FAILED, error.errorCode());
        assertEquals(REJECTED, error.getMessage());
        assertTrue(store.optional(user, FeatureType.ROUTINE_COMPLETION, routineId + "@" + date).isEmpty(), date);
    }
    private void accepted(ScheduleService service, String date) {
        assertEquals(true, complete(service, date).get("completed"), date);
        assertTrue(store.optional(user, FeatureType.ROUTINE_COMPLETION, routineId + "@" + date).isPresent(), date);
    }
    @SuppressWarnings("unchecked")
    private Map<String, String> statuses(Map<String, Object> history) {
        var result = new LinkedHashMap<String, String>();
        for (var row : (List<Map<String, Object>>) history.get("items")) result.put(row.get("date").toString(), row.get("status").toString());
        return result;
    }

    /** 이력 조회 한 번이 읽는 사용자·프로필 설정은 각각 한 번뿐이다(IMP-038 (12) 측정). 루틴마다 요청하는 부담은 호출 안 중복이 아니라 요청 수에서 온다. */
    @Test void historyReadsAccountAndProfileOncePerCall() {
        zone("Pacific/Auckland"); startHour(3);
        var spy = spy(new FeatureStore(jdbc, mapper)); // 빈은 트랜잭션 프록시라 spy가 안 되므로 같은 DB를 보는 새 저장소를 감싼다
        var service = new ScheduleService(spy, new DayPolicy(users, spy, Clock.fixed(Instant.parse("2026-12-16T14:00:00Z"), ZoneOffset.UTC)));
        clearInvocations(users);
        service.history(user, routineId, "2026-12-15", "2026-12-18");
        verify(users, times(1)).findById(user);
        verify(spy, times(1)).optional(user, FeatureType.SETTING, "profile");
        verify(spy, times(1)).get(user, FeatureType.ROUTINE_RECORD, routineId);
        verify(spy, times(1)).all(user, FeatureType.ROUTINE_COMPLETION);
        verify(spy, times(2)).optional(eq(user), any(), any());
    }

    /** 오클랜드(UTC+13): 서울은 12-16 23:00이지만 오클랜드는 12-17 03:00이라 12-17 회차를 완료할 수 있다. */
    @Test void aheadOfSeoulAccountCanCompleteItsOwnToday() {
        zone("Pacific/Auckland");
        var service = at("2026-12-16T14:00:00Z");
        rejected(service, "2026-12-18");
        accepted(service, "2026-12-17");
    }

    /** 로스앤젤레스(UTC-8): 서울은 12-17 02:00이지만 로스앤젤레스는 12-16 09:00이라 12-17 회차는 미래다. */
    @Test void behindSeoulAccountCannotCompleteItsTomorrow() {
        zone("America/Los_Angeles");
        var service = at("2026-12-16T17:00:00Z");
        rejected(service, "2026-12-17");
        accepted(service, "2026-12-16");
    }

    /** 같은 시간대에서 자정을 넘기면 다음 날 회차가 거부에서 허용으로 바뀐다. */
    @Test void tomorrowOpensAtTheAccountMidnight() {
        zone("Pacific/Auckland");
        rejected(at("2026-12-17T10:59:00Z"), "2026-12-18"); // 오클랜드 12-17 23:59
        accepted(at("2026-12-17T11:00:00Z"), "2026-12-18"); // 오클랜드 12-18 00:00
    }

    /** 하루 시작 4시: 화요일 02:00은 아직 월요일이라 화요일 회차는 미래이고, 04:00부터 화요일이 허용된다. */
    @Test void beforeDayStartTodayIsStillYesterday() {
        startHour(4);
        // 2026-12-14는 월요일. 서울 화 02:00 = 월 17:00Z, 화 04:00 = 월 19:00Z
        rejected(at("2026-12-14T17:00:00Z"), "2026-12-15");
        accepted(at("2026-12-14T17:00:00Z"), "2026-12-14");
        accepted(at("2026-12-14T19:00:00Z"), "2026-12-15");
    }

    /** 서울·하루 시작 없음 계정은 전과 같이 오늘은 허용하고 내일은 거부한다. */
    @Test void seoulAccountKeepsTodayAllowedAndTomorrowRejected() {
        var service = at("2026-12-16T14:59:00Z"); // 서울 12-16 23:59
        rejected(service, "2026-12-17");
        accepted(service, "2026-12-16");
        accepted(at("2026-12-16T15:00:00Z"), "2026-12-17"); // 서울 12-17 00:00
    }

    /** 저장된 시간대가 Asia/Seoul인 계정도 폴백 계정과 같다. */
    @Test void explicitSeoulAccountKeepsTodayAllowedAndTomorrowRejected() {
        zone("Asia/Seoul");
        var service = at("2026-12-16T14:59:00Z");
        rejected(service, "2026-12-17");
        accepted(service, "2026-12-16");
        accepted(at("2026-12-16T15:00:00Z"), "2026-12-17");
    }

    /** 이력의 오늘도 같은 기준이다: 오클랜드는 12-16이 이미 지난 날(missed), 12-17이 오늘(pending). */
    @Test void historyUsesTheAccountToday() {
        zone("Pacific/Auckland");
        var items = statuses(at("2026-12-16T14:00:00Z").history(user, routineId, "2026-12-15", "2026-12-18"));
        assertEquals(Map.of("2026-12-15", "missed", "2026-12-16", "missed", "2026-12-17", "pending", "2026-12-18", "pending"), items);
    }

    /** 하루 시작 4시: 화 02:00에는 월요일이 오늘(pending), 일요일까지가 missed다. */
    @Test void historyBeforeDayStartTreatsYesterdayAsToday() {
        startHour(4);
        var items = statuses(at("2026-12-14T17:00:00Z").history(user, routineId, "2026-12-13", "2026-12-15"));
        assertEquals(Map.of("2026-12-13", "missed", "2026-12-14", "pending", "2026-12-15", "pending"), items);
    }
}
