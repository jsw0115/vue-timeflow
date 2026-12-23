// 업무일지를 덮어 저장할 때 직전 내용이 날짜마다 20건까지 남고, 본인만 읽고 지우는지 검증한다(업무일지 설계 11-1·11-8).
package kr.timebar.diary.work;

import com.fasterxml.jackson.databind.ObjectMapper;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ApiExceptionHandler;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.security.AuthUserPrincipal;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringJUnitConfig(FeatureTestConfig.class)
class WorkLogHistoryTest {
    private static final String DATE = "2026-12-17";
    @Autowired WorkLogService logs;
    @Autowired FeatureStore store;
    @Autowired ObjectMapper mapper;
    private MockMvc mvc;
    private String owner;
    private String other;

    @BeforeEach void setup() {
        owner = UUID.randomUUID().toString();
        other = UUID.randomUUID().toString();
        authenticate(owner);
        mvc = MockMvcBuilders.standaloneSetup(new WorkLogController(logs)).setControllerAdvice(new ApiExceptionHandler()).build();
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }
    private void authenticate(String user) { SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(new AuthUserPrincipal(user, "test@example.test", "USER"), null, List.of())); }

    private static Map<String, Object> item(String title, List<String> details) {
        return Map.of("id", "i1", "projectId", "p1", "title", title, "details", details, "status", "done");
    }
    private static Map<String, Object> log(String title) { return new LinkedHashMap<>(Map.of("items", List.of(item(title, List.of())), "shares", List.of())); }
    private Map<String, Object> save(String date, Map<String, Object> body, Long version) {
        var copy = new LinkedHashMap<>(body);
        if (version != null) copy.put("version", version);
        return logs.saveLog(owner, date, copy);
    }
    private List<?> titles(String user, String date) {
        return logs.history(user, date).stream().map(row -> ((Map<?, ?>) ((List<?>) ((Map<?, ?>) row.get("log")).get("items")).get(0)).get("title")).toList();
    }

    @Test void keepsTheLatestTwentyPerDateNewestFirst() throws Exception {
        save(DATE, log("T1"), null);
        for (long version = 1; version <= 21; version++) save(DATE, log("T" + (version + 1)), version);
        save("2026-12-18", log("다른 날 A"), null);
        save("2026-12-18", log("다른 날 B"), 1L);

        var expected = new ArrayList<String>();
        for (int version = 21; version >= 2; version--) expected.add("T" + version);
        assertEquals(expected, titles(owner, DATE));
        assertEquals(List.of("다른 날 A"), titles(owner, "2026-12-18"));
        mvc.perform(get("/api/work/logs/" + DATE + "/history")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(20))
                .andExpect(jsonPath("$.data[0].log.date").value(DATE))
                .andExpect(jsonPath("$.data[0].log.items[0].title").value("T21"))
                .andExpect(jsonPath("$.data[0].log.id").doesNotExist())
                .andExpect(jsonPath("$.data[0].savedAt").isString())
                .andExpect(jsonPath("$.data[0].date").doesNotExist());
    }

    @Test void savedAtIsWhenThatContentWasSaved() {
        var first = save(DATE, log("처음"), null);
        save(DATE, log("고침"), 1L);
        assertEquals(first.get("updatedAt"), logs.history(owner, DATE).get(0).get("savedAt"));
    }

    @Test void unchangedAndRejectedSavesLeaveNoHistory() {
        save(DATE, log("처음"), null);
        save(DATE, log("처음"), 1L);
        assertEquals(2L, store.get(owner, FeatureType.WORK_LOG, DATE).get("version"));
        assertThrows(ApiException.class, () -> save(DATE, log("옛 창"), 1L));
        assertThrows(ApiException.class, () -> save(DATE, log("version 없음"), null));
        assertThrows(ApiException.class, () -> save(DATE, log(""), 2L));
        assertTrue(logs.history(owner, DATE).isEmpty());
        assertEquals("처음", ((Map<?, ?>) ((List<?>) store.get(owner, FeatureType.WORK_LOG, DATE).get("items")).get(0)).get("title"));
    }

    @Test void historyIsOwnedClearedOnRequestAndWithTheLog() throws Exception {
        save(DATE, log("A"), null);
        save(DATE, log("B"), 1L);
        authenticate(other);
        mvc.perform(get("/api/work/logs/" + DATE + "/history")).andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(0));
        mvc.perform(delete("/api/work/logs/" + DATE + "/history")).andExpect(status().isNoContent());
        authenticate(owner);
        assertEquals(List.of("A"), titles(owner, DATE));
        mvc.perform(delete("/api/work/logs/" + DATE + "/history")).andExpect(status().isNoContent());
        assertTrue(logs.history(owner, DATE).isEmpty());
        assertEquals(2L, store.get(owner, FeatureType.WORK_LOG, DATE).get("version"));

        save(DATE, log("C"), 2L);
        assertThrows(ApiException.class, () -> logs.deleteLog(owner, DATE, 2));
        assertEquals(List.of("B"), titles(owner, DATE));
        logs.deleteLog(owner, DATE, 3);
        assertTrue(logs.history(owner, DATE).isEmpty());
        // 같은 날짜를 다시 만들면 version이 1부터라 지운 이력이 남아 있으면 겹친다
        save(DATE, log("D"), null);
        save(DATE, log("E"), 1L);
        assertEquals(List.of("D"), titles(owner, DATE));
        mvc.perform(get("/api/work/logs/2026-13-01/history")).andExpect(status().isBadRequest());
    }

    @Test void aLogNearTheSizeLimitCanStillBeOverwritten() {
        var items = new ArrayList<Map<String, Object>>(Collections.nCopies(5, item("큰 일지", Collections.nCopies(50, "a".repeat(500)))));
        var body = new LinkedHashMap<String, Object>(Map.of("date", DATE, "items", items, "shares", List.of()));
        var lines = new ArrayList<String>();
        items.add(item("마지막", lines));
        while (store.encodedSize(body) < 131072 - 600) lines.add("b".repeat(500));
        lines.add("c".repeat(131072 - 50 - store.encodedSize(body) - 3));
        assertTrue(store.encodedSize(body) > 131072 - 100 && store.encodedSize(body) <= 131072, String.valueOf(store.encodedSize(body)));
        save(DATE, body, null);

        save(DATE, log("작게"), 1L);

        assertEquals(List.of("큰 일지"), titles(owner, DATE));
    }
}
