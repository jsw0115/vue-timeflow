// 통합 검색의 종류 거르기(types): 고른 종류만 읽고, 모르는 종류는 400이며, 다른 계정의 기록은 섞이지 않는지 검증한다(P13, FD-42).
package kr.timebar.diary.records;

import kr.timebar.diary.common.ApiExceptionHandler;
import kr.timebar.diary.event.EventService;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.routine.RoutineService;
import kr.timebar.diary.security.AuthUserPrincipal;
import kr.timebar.diary.task.TaskService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringJUnitConfig(FeatureTestConfig.class)
class SearchTypesTest {
    @Autowired FeatureStore store;
    @Autowired DayPolicy days;
    TaskService tasks;
    RoutineService routines;
    EventService events;
    MockMvc mvc;
    String owner;
    String other;

    @BeforeEach void setup() {
        owner = UUID.randomUUID().toString();
        other = UUID.randomUUID().toString();
        tasks = mock(TaskService.class);
        routines = mock(RoutineService.class);
        events = mock(EventService.class);
        mvc = MockMvcBuilders.standaloneSetup(new SearchController(store, tasks, routines, events, days)).setControllerAdvice(new ApiExceptionHandler()).build();
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(new AuthUserPrincipal(owner, "s@example.test", "USER"), null, List.of()));
        store.create(owner, FeatureType.CAREER, Map.of("title", "검색대상 경력", "role", "개발"));
        store.create(owner, FeatureType.PORTFOLIO, Map.of("title", "검색대상 포트폴리오", "kind", "project"));
        store.create(owner, FeatureType.JOB_APPLICATION, Map.of("title", "검색대상 지원", "company", "회사", "status", "interested"));
        store.create(owner, FeatureType.MEMO, Map.of("title", "검색대상 메모"));
        store.create(other, FeatureType.CAREER, Map.of("title", "검색대상 남의 경력", "role", "개발"));
        store.create(other, FeatureType.JOB_APPLICATION, Map.of("title", "검색대상 남의 지원", "company", "남", "status", "interested"));
    }

    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    @Test void onlyTheChosenKindsAreReturnedAndCountedAcrossPages() throws Exception {
        mvc.perform(get("/api/search").param("q", "검색대상").param("types", "career,job_application"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(2))
                .andExpect(jsonPath("$.data.items[*].title", containsInAnyOrder("검색대상 경력", "검색대상 지원")))
                .andExpect(jsonPath("$.data.items[*].domain", containsInAnyOrder("career", "job_application")));
        // 종류 순서가 고정이라 쪽을 넘겨도 겹치거나 빠지지 않는다
        mvc.perform(get("/api/search").param("types", "job_application", "career").param("size", "1"))
                .andExpect(jsonPath("$.data.total").value(2)).andExpect(jsonPath("$.data.items[0].domain").value("career"));
        mvc.perform(get("/api/search").param("types", "job_application", "career").param("size", "1").param("page", "1"))
                .andExpect(jsonPath("$.data.total").value(2)).andExpect(jsonPath("$.data.items[0].domain").value("job_application"));
        verifyNoInteractions(tasks, routines, events);
    }

    @Test void withoutTypesEverySourceIsStillRead() throws Exception {
        mvc.perform(get("/api/search").param("q", "검색대상")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.total").value(4))
                .andExpect(jsonPath("$.data.items[*].domain", containsInAnyOrder("career", "portfolio", "job_application", "memo")));
        verify(tasks).list(owner);
        verify(routines).list(owner);
        var today = days.today(owner);
        verify(events).search(owner, today.minusYears(1), today.plusYears(1), null, null);
    }

    @Test void aLegacySourceIsReadOnlyWhenChosen() throws Exception {
        mvc.perform(get("/api/search").param("types", "task")).andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(0));
        verify(tasks).list(owner);
        verifyNoInteractions(routines, events);
    }

    @ParameterizedTest
    @ValueSource(strings = {"nope", "career,nope", "CAREER", "", "career,,portfolio", "career_history"})
    void unknownOrBlankKindsAreRejectedBeforeAnythingIsRead(String types) throws Exception {
        mvc.perform(get("/api/search").param("types", types)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.success").value(false));
        verifyNoInteractions(tasks, routines, events);
    }
}
