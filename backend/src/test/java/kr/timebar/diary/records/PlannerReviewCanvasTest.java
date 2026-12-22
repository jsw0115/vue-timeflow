// 플래너 회고 목록과 회고·캔버스의 계정 격리, 다른 기기에서 먼저 만든 기록과의 충돌을 실제 SQL 저장으로 검증한다.
package kr.timebar.diary.records;

import com.fasterxml.jackson.databind.ObjectMapper;
import kr.timebar.diary.common.ApiExceptionHandler;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.security.AuthUserPrincipal;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import java.util.List;
import java.util.Map;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringJUnitConfig(FeatureTestConfig.class)
class PlannerReviewCanvasTest {
    @Autowired FeatureStore store;
    @Autowired RecordService records;
    @Autowired ObjectMapper mapper;
    MockMvc mvc;

    @BeforeEach void setup() {
        authenticate(UlidGenerator.newUlid());
        mvc = MockMvcBuilders.standaloneSetup(new RecordActionsController(records, store, null, null, null)).setControllerAdvice(new ApiExceptionHandler()).build();
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    @Test void reviewListReturnsOnlyMyReviewsInPages() throws Exception {
        for (String date : List.of("2026-12-20", "2026-12-21", "2026-12-22")) save("/api/planner/reviews/" + date, Map.of("body", "회고 " + date)).andExpect(status().isOk());
        mvc.perform(get("/api/planner/reviews").param("size", "2")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.total").value(3)).andExpect(jsonPath("$.data.items.length()").value(2))
                .andExpect(jsonPath("$.data.items[0].id").exists()).andExpect(jsonPath("$.data.items[0].version").value(1));
        mvc.perform(get("/api/planner/reviews").param("size", "2").param("page", "1")).andExpect(jsonPath("$.data.items.length()").value(1));
        authenticate(UlidGenerator.newUlid());
        mvc.perform(get("/api/planner/reviews")).andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(0));
    }

    @Test void savingAReviewAnotherDeviceAlreadyWroteIsAConflict() throws Exception {
        save("/api/planner/reviews/2026-12-22", Map.of("body", "다른 기기")).andExpect(status().isOk());
        save("/api/planner/reviews/2026-12-22", Map.of("body", "이 기기")).andExpect(status().isConflict());
        save("/api/planner/reviews/2026-12-22", Map.of("body", "이 기기", "version", 9)).andExpect(status().isConflict());
        save("/api/planner/reviews/2026-12-22", Map.of("body", "이 기기", "version", "1")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/planner/reviews/2026-12-22")).andExpect(jsonPath("$.data.body").value("다른 기기"));
    }

    @Test void savingACanvasAnotherDeviceAlreadyMadeIsAConflict() throws Exception {
        save("/api/planner/canvas", board("다른 기기")).andExpect(status().isOk());
        save("/api/planner/canvas", board("이 기기")).andExpect(status().isConflict());
        mvc.perform(get("/api/planner/canvas")).andExpect(jsonPath("$.data.cards[0].title").value("다른 기기")).andExpect(jsonPath("$.data.version").value(1));
        authenticate(UlidGenerator.newUlid());
        mvc.perform(get("/api/planner/canvas")).andExpect(jsonPath("$.data.version").value(0)).andExpect(jsonPath("$.data.cards.length()").value(0));
    }

    private static Map<String, Object> board(String title) {
        return Map.of("columns", List.of(Map.of("id", "todo", "title", "할 일", "wip", 0)), "cards", List.of(Map.of("id", "1", "columnId", "todo", "title", title, "priority", "normal", "order", 1)));
    }
    private ResultActions save(String path, Map<String, Object> body) throws Exception {
        return mvc.perform(put(path).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body)));
    }
    private void authenticate(String user) {
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(new AuthUserPrincipal(user, "test@example.test", "USER"), null, List.of()));
    }
}
