// 서울 고정이 남아 있던 7곳이 사용자 시간대의 오늘을 쓰는지 고정 시계로 검증한다(IMP-038 (5), DEC-91).
package kr.timebar.diary.records;

import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.auth.UserRole;
import kr.timebar.diary.auth.UserStatus;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.event.EventRepository;
import kr.timebar.diary.event.EventService;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.operations.SupportController;
import kr.timebar.diary.planner.PlannerAggregationService;
import kr.timebar.diary.routine.RoutineEntity;
import kr.timebar.diary.routine.RoutineLogRepository;
import kr.timebar.diary.routine.RoutineRepository;
import kr.timebar.diary.routine.RoutineService;
import kr.timebar.diary.security.AuthUserPrincipal;
import kr.timebar.diary.social.SocialService;
import kr.timebar.diary.task.TaskRepository;
import kr.timebar.diary.task.TaskService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 시험 순간 두 개. 둘 다 로스앤젤레스 계정과 서울 계정의 날짜가 갈린다.
 * 중순: UTC 2026-12-16T20:00Z = 서울 12-17 05:00 = 로스앤젤레스 12-16 12:00.
 * 연말: UTC 2026-12-31T20:00Z = 서울 2027-01-01 05:00 = 로스앤젤레스 12-31 12:00(달 경계).
 */
@SpringJUnitConfig(FeatureTestConfig.class)
class UserTodayTest {
    private static final String MID = "2026-12-16T20:00:00Z";
    private static final String YEAR_END = "2026-12-31T20:00:00Z";
    @Autowired FeatureStore store;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;

    @AfterEach void clear() {
        SecurityContextHolder.clearContext();
        store.deleteAll(FeatureStore.SYSTEM, FeatureType.NOTICE);
    }

    private DayPolicy at(String utc) { return new DayPolicy(users, store, Clock.fixed(Instant.parse(utc), ZoneOffset.UTC)); }
    private String account(String zone) {
        var user = new UserEntity(UUID.randomUUID() + "@example.test", "점검", "hash", UserRole.USER, UserStatus.ACTIVE);
        user.changeTimeZone(zone);
        when(users.findById(user.getId())).thenReturn(Optional.of(user));
        return user.getId();
    }

    /** 1. 메모 기본 날짜. */
    @Test void memoDefaultDateIsTheAccountToday() {
        var records = new RecordService(store, null, null, at(MID));
        assertEquals("2026-12-16", records.create(account("America/Los_Angeles"), FeatureType.MEMO, new HashMap<>(Map.of("title", "메모"))).get("date"));
        assertEquals("2026-12-17", records.create(account("Asia/Seoul"), FeatureType.MEMO, new HashMap<>(Map.of("title", "메모"))).get("date"));
    }

    /** 2. 다가오는 일정의 시작일. */
    @Test void upcomingStartsFromTheAccountToday() {
        var events = mock(EventRepository.class);
        var planner = new PlannerAggregationService(events, mock(TaskRepository.class), mock(RoutineRepository.class), at(MID));
        String la = account("America/Los_Angeles"), seoul = account("Asia/Seoul");
        planner.upcoming(la, 7);
        planner.upcoming(seoul, 7);
        verify(events).findByUserIdAndDateBetweenOrderByDateAscStartTimeAsc(la, LocalDate.of(2026, 12, 16), LocalDate.of(2026, 12, 23));
        verify(events).findByUserIdAndDateBetweenOrderByDateAscStartTimeAsc(seoul, LocalDate.of(2026, 12, 17), LocalDate.of(2026, 12, 24));
    }

    /** 3. 일정 검색 기본 범위(from이 없으면 오늘이 속한 달 1일). */
    @Test void eventSearchDefaultsToTheMonthOfTheAccountToday() {
        var events = mock(EventRepository.class);
        var service = new EventService(events, at(YEAR_END));
        String la = account("America/Los_Angeles"), seoul = account("Asia/Seoul");
        service.search(la, null, null, null, null);
        service.search(seoul, null, null, null, null);
        verify(events).findByUserIdAndDateBetweenOrderByDateAscStartTimeAsc(la, LocalDate.of(2026, 12, 1), LocalDate.of(2027, 1, 1));
        verify(events).findByUserIdAndDateBetweenOrderByDateAscStartTimeAsc(seoul, LocalDate.of(2027, 1, 1), LocalDate.of(2027, 2, 1));
    }

    /** 4. 루틴 이력의 끝 날짜. */
    @Test void routineHistoryEndsAtTheAccountToday() {
        var routines = mock(RoutineRepository.class);
        var logs = mock(RoutineLogRepository.class);
        String la = account("America/Los_Angeles"), seoul = account("Asia/Seoul");
        var entity = mock(RoutineEntity.class);
        when(entity.isOwnedBy(la)).thenReturn(true);
        when(entity.isOwnedBy(seoul)).thenReturn(true);
        when(routines.findByIdAndUserIdAndDeletedAtIsNull("r1", la)).thenReturn(Optional.of(entity));
        when(routines.findByIdAndUserIdAndDeletedAtIsNull("r1", seoul)).thenReturn(Optional.of(entity));
        var service = new RoutineService(routines, logs, at(MID));
        service.history(la, "r1", 3);
        service.history(seoul, "r1", 3);
        verify(logs).findByRoutineIdAndDateBetweenOrderByDateAsc("r1", LocalDate.of(2026, 12, 14), LocalDate.of(2026, 12, 16));
        verify(logs).findByRoutineIdAndDateBetweenOrderByDateAsc("r1", LocalDate.of(2026, 12, 15), LocalDate.of(2026, 12, 17));
    }

    /** 5. 검색이 훑는 일정 범위는 계정 오늘 ±1년이다. */
    @Test void searchScansEventsAroundTheAccountToday() {
        var events = mock(EventService.class);
        var search = new SearchController(store, mock(TaskService.class), mock(RoutineService.class), events, at(MID));
        String la = account("America/Los_Angeles"), seoul = account("Asia/Seoul");
        search.rows(la);
        search.rows(seoul);
        verify(events).search(la, LocalDate.of(2025, 12, 16), LocalDate.of(2027, 12, 16), null, null);
        verify(events).search(seoul, LocalDate.of(2025, 12, 17), LocalDate.of(2027, 12, 17), null, null);
    }

    /** 6. 모집 마감은 지원자의 오늘과 비교한다. 마감일 당일까지는 지원할 수 있다. */
    @Test void recruitmentDeadlineUsesTheApplicantsToday() {
        var social = new SocialService(store, jdbc, users, mock(ApplicationEventPublisher.class), at(MID));
        String owner = account("Asia/Seoul"), la = account("America/Los_Angeles"), seoul = account("Asia/Seoul");
        String community = social.createSpace(owner, FeatureType.COMMUNITY, Map.of("title", "러닝", "joinPolicy", "open", "visibility", "public", "capacity", 10, "deadline", "2026-12-16")).get("id").toString();
        assertEquals("ACTIVE", social.join(la, FeatureType.COMMUNITY, community, Map.of()).get("membership"));
        assertEquals(ErrorCode.CONFLICT, assertThrows(ApiException.class, () -> social.join(seoul, FeatureType.COMMUNITY, community, Map.of())).errorCode());
    }

    /** 7. 공지 노출 기간은 요청한 계정의 오늘로 가른다. */
    @Test void noticePeriodUsesTheRequestersToday() throws Exception {
        store.deleteAll(FeatureStore.SYSTEM, FeatureType.NOTICE);
        store.create(FeatureStore.SYSTEM, FeatureType.NOTICE, new HashMap<>(Map.of("title", "오늘 시작", "body", "b", "published", true, "from", "2026-12-17")));
        store.create(FeatureStore.SYSTEM, FeatureType.NOTICE, new HashMap<>(Map.of("title", "어제 끝", "body", "b", "published", true, "to", "2026-12-16")));
        var mvc = MockMvcBuilders.standaloneSetup(new SupportController(null, store, at(MID))).build();
        authenticate(account("America/Los_Angeles"));
        mvc.perform(get("/api/notices")).andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(1)).andExpect(jsonPath("$.data[0].title").value("어제 끝"));
        authenticate(account("Asia/Seoul"));
        mvc.perform(get("/api/notices")).andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(1)).andExpect(jsonPath("$.data[0].title").value("오늘 시작"));
    }

    private void authenticate(String user) {
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(new AuthUserPrincipal(user, "test@example.test", "USER"), null, List.of()));
    }
}
