// 공수 월 문서 API의 저장·확정·해제, 계정 소유, 칸별 한도와 버전 경계를 검증한다(DEC-259).
package kr.timebar.diary.work;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import kr.timebar.diary.common.ApiExceptionHandler;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.security.AuthUserPrincipal;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.IntStream;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.params.provider.Arguments.arguments;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringJUnitConfig(FeatureTestConfig.class)
class WorkLaborHttpTest {
    private static final String PATH = "/api/work/labor/2026-12";
    @Autowired WorkLogService logs;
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

    private static Map<String, Object> row(String id) {
        return new LinkedHashMap<>(Map.of("id", id, "title", "화면 개발", "role", "프런트엔드", "projectId", "p1", "people", 1, "days", 20, "ratio", 100, "rate", 300000, "actualMd", 12.25));
    }
    private static Map<String, Object> with(String key, Object value) { var row = row("r1"); row.put(key, value); return row; }
    private static Map<String, Object> without(String key) { var row = row("r1"); row.remove(key); return row; }
    private static Map<String, Object> body(Object items, Object version) {
        var body = new LinkedHashMap<String, Object>();
        body.put("items", items);
        if (version != null) body.put("version", version);
        return body;
    }
    private ResultActions save(String path, Object body) throws Exception {
        return mvc.perform(put(path).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body)));
    }
    private ResultActions send(String action, Object body) throws Exception {
        return mvc.perform(post(PATH + "/" + action).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body)));
    }
    private JsonNode saved() throws Exception {
        return mapper.readTree(mvc.perform(get(PATH)).andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).at("/data");
    }

    @Test void 저장한_달만_돌려주고_없는_달은_null이다() throws Exception {
        assertTrue(saved().isNull());
        save(PATH, body(List.of(row("r1")), null)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value("2026-12-01")).andExpect(jsonPath("$.data.date").value("2026-12-01"))
                .andExpect(jsonPath("$.data.version").value(1)).andExpect(jsonPath("$.data.createdAt").isString()).andExpect(jsonPath("$.data.updatedAt").isString())
                .andExpect(jsonPath("$.data.confirmedAt").doesNotExist());
        assertEquals("화면 개발", saved().at("/items/0/title").asString());
        assertEquals(12.25, saved().at("/items/0/actualMd").asDouble());
        mvc.perform(get("/api/work/labor/2026-11")).andExpect(status().isOk()).andExpect(jsonPath("$.data").isEmpty());
    }

    @Test void 다른_계정의_같은_달과_섞이지_않는다() throws Exception {
        save(PATH, body(List.of(row("r1")), null)).andExpect(status().isOk());
        authenticate(other);
        assertTrue(saved().isNull());
        send("confirm", Map.of("version", 1)).andExpect(status().isNotFound());
        send("unlock", Map.of("version", 1)).andExpect(status().isNotFound());
        save(PATH, body(List.of(with("title", "다른 계정")), null)).andExpect(status().isOk()).andExpect(jsonPath("$.data.version").value(1));
        authenticate(owner);
        assertEquals("화면 개발", saved().at("/items/0/title").asString());
    }

    @ParameterizedTest @ValueSource(strings = {"2026-13", "2026-1", "2026-12-01", "abcd-ef"})
    void 달_형식이_아니면_400이다(String month) throws Exception {
        String path = "/api/work/labor/" + month;
        mvc.perform(get(path)).andExpect(status().isBadRequest());
        save(path, body(List.of(row("r1")), null)).andExpect(status().isBadRequest());
        for (String action : List.of("confirm", "unlock"))
            mvc.perform(post(path + "/" + action).contentType(MediaType.APPLICATION_JSON).content("{\"version\":1}")).andExpect(status().isBadRequest());
    }

    @Test void 본문은_items와_version만_받는다() throws Exception {
        for (String key : List.of("date", "confirmedAt", "memo")) {
            var body = body(List.of(row("r1")), null);
            body.put(key, "2026-12-01");
            save(PATH, body).andExpect(status().isBadRequest());
        }
        save(PATH, Map.of("version", 1)).andExpect(status().isBadRequest());
        save(PATH, body(null, null)).andExpect(status().isBadRequest());
        save(PATH, body("글자", null)).andExpect(status().isBadRequest());
        assertTrue(saved().isNull());
        save(PATH, body(List.of(row("r1")), null)).andExpect(status().isOk());
        send("confirm", Map.of("version", 1, "items", List.of())).andExpect(status().isBadRequest());
        send("confirm", Map.of()).andExpect(status().isBadRequest());
    }

    static Stream<Arguments> 항목() {
        return Stream.of(
                arguments(with("id", "i".repeat(100)), true), arguments(without("id"), false), arguments(with("id", " "), false), arguments(with("id", "i".repeat(101)), false),
                arguments(with("title", "가".repeat(200)), true), arguments(with("title", " "), false), arguments(with("title", "가".repeat(201)), false), arguments(without("title"), false),
                arguments(with("role", "가".repeat(100)), true), arguments(with("role", "가".repeat(101)), false), arguments(without("role"), true),
                arguments(with("projectId", "p".repeat(100)), true), arguments(with("projectId", "p".repeat(101)), false), arguments(without("projectId"), true),
                arguments(with("people", 1), true), arguments(with("people", 100), true), arguments(with("people", 0), false), arguments(with("people", 101), false), arguments(with("people", 1.5), false), arguments(with("people", "1"), false), arguments(without("people"), false),
                arguments(with("days", 1), true), arguments(with("days", 31), true), arguments(with("days", 0), false), arguments(with("days", 32), false),
                arguments(with("ratio", 1), true), arguments(with("ratio", 100), true), arguments(with("ratio", 0), false), arguments(with("ratio", 101), false),
                arguments(with("rate", 0), true), arguments(with("rate", 100000000), true), arguments(with("rate", -1), false), arguments(with("rate", 100000001), false), arguments(with("rate", 1.5), false),
                arguments(with("actualMd", 0), true), arguments(with("actualMd", 0.25), true), arguments(with("actualMd", 3100), true),
                arguments(with("actualMd", -0.01), false), arguments(with("actualMd", 3100.01), false), arguments(with("actualMd", 0.001), false), arguments(without("actualMd"), false),
                arguments(with("memo", "모르는 칸"), false));
    }
    @ParameterizedTest @MethodSource("항목")
    void 항목의_칸별_한도를_지킨다(Map<String, Object> row, boolean ok) throws Exception {
        save(PATH, body(List.of(row), null)).andExpect(ok ? status().isOk() : status().isBadRequest());
    }

    @Test void 항목의_id는_문서_안에서_겹치지_않는다() throws Exception {
        save(PATH, body(List.of(row("r1"), row("r1")), null)).andExpect(status().isBadRequest());
        save(PATH, body(List.of(row("r1"), row("r2")), null)).andExpect(status().isOk());
    }

    @Test void 단가를_안_보내면_칸이_없고_0을_보내면_0이다() throws Exception {
        save(PATH, body(List.of(without("rate"), row("r2")), null)).andExpect(status().isOk());
        assertFalse(saved().at("/items/0").has("rate"));
        var zero = row("r1");
        zero.put("rate", 0);
        save(PATH, body(List.of(zero), 1)).andExpect(status().isOk());
        assertEquals(0, saved().at("/items/0/rate").asInt(-1));
    }

    @Test void version이_다르거나_첫_저장이_겹치면_409다() throws Exception {
        // 없는 달에 보낸 version은 보지 않고 새로 만든다(업무일지 저장과 같다)
        save(PATH, body(List.of(row("r1")), 3)).andExpect(status().isOk()).andExpect(jsonPath("$.data.version").value(1));
        save(PATH, body(List.of(row("r2")), null)).andExpect(status().isConflict());
        save(PATH, body(List.of(row("r2")), 1)).andExpect(status().isOk()).andExpect(jsonPath("$.data.version").value(2));
        save(PATH, body(List.of(row("r3")), 1)).andExpect(status().isConflict());
        assertEquals("r2", saved().at("/items/0/id").asString());
    }

    @Test void 확정한_달의_저장은_409이고_내용이_그대로다() throws Exception {
        save(PATH, body(List.of(row("r1")), null)).andExpect(status().isOk());
        send("confirm", Map.of("version", 1)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.version").value(2)).andExpect(jsonPath("$.data.confirmedAt").isString()).andExpect(jsonPath("$.data.items[0].id").value("r1"));
        var before = saved();
        for (Object version : List.of(1, 2)) save(PATH, body(List.of(row("r2")), version)).andExpect(status().isConflict());
        save(PATH, body(List.of(row("r2")), null)).andExpect(status().isConflict());
        assertEquals(before, saved());
        // 다른 달은 잠기지 않는다
        save("/api/work/labor/2026-11", body(List.of(row("r1")), null)).andExpect(status().isOk());
    }

    @Test void 해제하면_다시_저장된다() throws Exception {
        save(PATH, body(List.of(row("r1")), null)).andExpect(status().isOk());
        send("confirm", Map.of("version", 1)).andExpect(status().isOk());
        send("unlock", Map.of("version", 2)).andExpect(status().isOk()).andExpect(jsonPath("$.data.version").value(3)).andExpect(jsonPath("$.data.confirmedAt").doesNotExist());
        save(PATH, body(List.of(row("r2")), 3)).andExpect(status().isOk()).andExpect(jsonPath("$.data.version").value(4));
    }

    @Test void 확정과_해제를_다시_보내면_version과_무관하게_200이다() throws Exception {
        save(PATH, body(List.of(row("r1")), null)).andExpect(status().isOk());
        send("unlock", Map.of("version", 9)).andExpect(status().isOk()).andExpect(jsonPath("$.data.version").value(1));
        send("confirm", Map.of("version", 1)).andExpect(status().isOk());
        var before = saved();
        send("confirm", Map.of("version", 1)).andExpect(status().isOk()).andExpect(jsonPath("$.data.version").value(2));
        assertEquals(before, saved());
        send("unlock", Map.of("version", 2)).andExpect(status().isOk());
        send("unlock", Map.of("version", 2)).andExpect(status().isOk()).andExpect(jsonPath("$.data.version").value(3));
    }

    @Test void 항목이_없으면_확정이_400이고_문서가_없으면_404다() throws Exception {
        send("confirm", Map.of("version", 1)).andExpect(status().isNotFound());
        send("unlock", Map.of("version", 1)).andExpect(status().isNotFound());
        save(PATH, body(List.of(), null)).andExpect(status().isOk());
        send("confirm", Map.of("version", 1)).andExpect(status().isBadRequest());
        assertFalse(saved().has("confirmedAt"));
    }

    @Test void 옛_version의_확정과_해제는_409다() throws Exception {
        // 항목이 비어 있어도 version이 먼저다
        save(PATH, body(List.of(), null)).andExpect(status().isOk());
        save(PATH, body(List.of(), 1)).andExpect(status().isOk());
        send("confirm", Map.of("version", 1)).andExpect(status().isConflict());
        save(PATH, body(List.of(row("r1")), 2)).andExpect(status().isOk());
        send("confirm", Map.of("version", 2)).andExpect(status().isConflict());
        send("confirm", Map.of("version", 3)).andExpect(status().isOk());
        send("unlock", Map.of("version", 3)).andExpect(status().isConflict());
        assertTrue(saved().has("confirmedAt"));
    }

    private static List<Map<String, Object>> largest(int count) {
        return new ArrayList<>(IntStream.range(0, count).mapToObj(index -> {
            var row = row(UUID.randomUUID().toString());
            row.put("projectId", "p".repeat(26)); row.put("title", "가".repeat(200)); row.put("role", "나".repeat(100));
            row.put("people", 100); row.put("days", 31); row.put("rate", 100000000); row.put("actualMd", 3099.99);
            return row;
        }).toList());
    }
    @Test void 최대_크기의_문서를_저장하고_확정한다() throws Exception {
        save(PATH, body(largest(100), null)).andExpect(status().isOk());
        send("confirm", Map.of("version", 1)).andExpect(status().isOk());
        assertEquals(100, saved().at("/items").size());
    }

    @Test void 항목_101개는_400이다() throws Exception {
        save(PATH, body(largest(101), null)).andExpect(status().isBadRequest());
    }
}
