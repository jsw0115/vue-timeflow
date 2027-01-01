// 인계 문서 API의 생성·목록·삭제, 멱등 재전송, 100건·칸별 한도와 계정 소유를 검증한다(DEC-260).
package kr.timebar.diary.work;

import tools.jackson.databind.ObjectMapper;
import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.auth.UserRole;
import kr.timebar.diary.auth.UserStatus;
import kr.timebar.diary.common.ApiExceptionHandler;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.operations.SettingsService;
import kr.timebar.diary.security.AuthUserPrincipal;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.params.provider.Arguments.arguments;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringJUnitConfig(FeatureTestConfig.class)
class WorkHandoverHttpTest {
    private static final String PATH = "/api/work/handovers";
    @Autowired WorkLogService logs;
    @Autowired FeatureStore store;
    @Autowired SettingsService settings;
    @Autowired UserRepository users;
    @Autowired ObjectMapper mapper;
    private MockMvc mvc;
    private String owner;
    private String other;

    @BeforeEach void setup() {
        owner = account("handover@example.test");
        other = account("handover-other@example.test");
        authenticate(owner);
        mvc = MockMvcBuilders.standaloneSetup(new WorkLogController(logs)).setControllerAdvice(new ApiExceptionHandler()).build();
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }
    private String account(String email) {
        var user = new UserEntity(email, "테스터", "hash", UserRole.USER, UserStatus.ACTIVE);
        when(users.findById(user.getId())).thenReturn(Optional.of(user));
        return user.getId();
    }
    private void authenticate(String user) { SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(new AuthUserPrincipal(user, "test@example.test", "USER"), null, List.of())); }

    private static final Map<String, Object> ITEM = Map.of("projectId", "p1", "name", "A프로젝트", "md", 12.25, "tasks", "화면 개발, QA 대응");
    private static Map<String, Object> doc(String title) {
        return new LinkedHashMap<>(Map.of("title", title, "receiver", "받는 사람", "author", "쓰는 사람", "from", "2026-01-01", "to", "2026-12-31",
                "items", List.of(ITEM), "pending", "남은 일", "contacts", "API 문의 - 담당자", "cautions", "주의할 점"));
    }
    private static Map<String, Object> with(String key, Object value) { var doc = doc("문서"); doc.put(key, value); return doc; }
    private static Map<String, Object> without(String key) { var doc = doc("문서"); doc.remove(key); return doc; }
    private static Map<String, Object> item(String key, Object value) { var item = new LinkedHashMap<>(ITEM); item.put(key, value); return with("items", List.of(item)); }
    private static Map<String, Object> itemWithout(String key) { var item = new LinkedHashMap<>(ITEM); item.remove(key); return with("items", List.of(item)); }

    private ResultActions send(Object body, String key) throws Exception {
        var request = post(PATH).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body));
        return mvc.perform(key == null ? request : request.header("Idempotency-Key", key));
    }
    private String created(Object body, String key) throws Exception {
        return mapper.readTree(send(body, key).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).at("/data/id").asString();
    }

    @Test void 만들면_201이고_목록_맨_앞에_전체_내용으로_나온다() throws Exception {
        created(doc("앞 문서"), UUID.randomUUID().toString());
        Thread.sleep(2); // 만든 시각 순서로 줄을 세운다
        String id = created(doc("뒤 문서"), UUID.randomUUID().toString());
        mvc.perform(get(PATH)).andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(2)).andExpect(jsonPath("$.data.size").value(20))
                .andExpect(jsonPath("$.data.items[0].id").value(id)).andExpect(jsonPath("$.data.items[0].title").value("뒤 문서"))
                .andExpect(jsonPath("$.data.items[0].receiver").value("받는 사람")).andExpect(jsonPath("$.data.items[0].author").value("쓰는 사람"))
                .andExpect(jsonPath("$.data.items[0].from").value("2026-01-01")).andExpect(jsonPath("$.data.items[0].to").value("2026-12-31"))
                .andExpect(jsonPath("$.data.items[0].items[0].md").value(12.25)).andExpect(jsonPath("$.data.items[0].items[0].tasks").value("화면 개발, QA 대응"))
                .andExpect(jsonPath("$.data.items[0].pending").value("남은 일")).andExpect(jsonPath("$.data.items[0].contacts").value("API 문의 - 담당자"))
                .andExpect(jsonPath("$.data.items[0].cautions").value("주의할 점")).andExpect(jsonPath("$.data.items[0].version").value(1));
    }

    @Test void 쪽과_크기를_지킨다() throws Exception {
        for (int index = 0; index < 3; index++) created(doc("문서 " + index), null);
        mvc.perform(get(PATH + "?page=0&size=2")).andExpect(status().isOk()).andExpect(jsonPath("$.data.items.length()").value(2)).andExpect(jsonPath("$.data.total").value(3));
        mvc.perform(get(PATH + "?page=1&size=2")).andExpect(status().isOk()).andExpect(jsonPath("$.data.items.length()").value(1)).andExpect(jsonPath("$.data.total").value(3));
        for (String query : List.of("size=0", "size=101", "page=-1")) mvc.perform(get(PATH + "?" + query)).andExpect(status().isBadRequest());
    }

    @Test void 같은_키로_다시_보내면_처음_문서를_준다() throws Exception {
        String key = UUID.randomUUID().toString(), id = created(doc("문서"), key);
        assertEquals(id, created(doc("문서"), key));
        assertEquals(1, store.ids(owner, FeatureType.WORK_HANDOVER).size());
    }

    @Test void 같은_키의_다른_본문은_409다() throws Exception {
        String key = UUID.randomUUID().toString();
        created(doc("문서"), key);
        send(doc("다른 문서"), key).andExpect(status().isConflict());
        assertEquals(1, store.ids(owner, FeatureType.WORK_HANDOVER).size());
    }

    @Test void 같은_키의_문서를_지운_뒤_다시_보내면_404다() throws Exception {
        String key = UUID.randomUUID().toString(), id = created(doc("문서"), key);
        mvc.perform(delete(PATH + "/" + id + "?version=1")).andExpect(status().isNoContent());
        send(doc("문서"), key).andExpect(status().isNotFound());
    }

    @Test void 문서_101번째는_409이고_같은_키_재전송은_세지_않는다() throws Exception {
        for (int index = 0; index < 99; index++) store.create(owner, FeatureType.WORK_HANDOVER, doc("문서 " + index));
        String key = UUID.randomUUID().toString(), id = created(doc("100번째"), key);
        assertEquals(id, created(doc("100번째"), key));
        send(doc("101번째"), UUID.randomUUID().toString()).andExpect(status().isConflict()).andExpect(jsonPath("$.message").value("문서는 100건까지 저장해요. 지난 문서를 지워 주세요."));
        // 다른 계정의 수와 섞이지 않고, 지우면 다시 만들 수 있다
        authenticate(other);
        created(doc("다른 계정"), null);
        authenticate(owner);
        mvc.perform(delete(PATH + "/" + id + "?version=1")).andExpect(status().isNoContent());
        created(doc("다시"), null);
    }

    static Stream<Arguments> 칸() {
        return Stream.of(
                arguments(with("title", "가".repeat(200)), true), arguments(with("title", " "), false), arguments(with("title", "가".repeat(201)), false), arguments(without("title"), false),
                arguments(with("receiver", "가".repeat(100)), true), arguments(with("receiver", " "), false), arguments(with("receiver", "가".repeat(101)), false), arguments(without("receiver"), false),
                arguments(without("author"), true), arguments(with("author", "가".repeat(100)), true), arguments(with("author", "가".repeat(101)), false),
                arguments(with("items", Collections.nCopies(100, ITEM)), true), arguments(with("items", Collections.nCopies(101, ITEM)), false), arguments(with("items", List.of()), false), arguments(without("items"), false), arguments(with("items", List.of("글자")), false),
                arguments(item("name", "가".repeat(200)), true), arguments(item("name", "가".repeat(201)), false), arguments(item("name", " "), false), arguments(itemWithout("name"), false),
                arguments(item("projectId", "p".repeat(100)), true), arguments(item("projectId", "p".repeat(101)), false),
                arguments(item("md", 0), true), arguments(item("md", 400), true), arguments(item("md", 12.25), true), arguments(item("md", -1), false), arguments(item("md", 400.01), false), arguments(item("md", 0.001), false), arguments(itemWithout("md"), false),
                arguments(item("tasks", "가".repeat(1000)), true), arguments(item("tasks", "가".repeat(1001)), false), arguments(itemWithout("tasks"), true), arguments(item("memo", "모르는 칸"), false),
                arguments(with("pending", "가".repeat(5000)), true), arguments(with("pending", "가".repeat(5001)), false), arguments(without("pending"), true),
                arguments(with("contacts", "가".repeat(5000)), true), arguments(with("contacts", "가".repeat(5001)), false), arguments(without("contacts"), true),
                arguments(with("cautions", "가".repeat(5000)), true), arguments(with("cautions", "가".repeat(5001)), false), arguments(without("cautions"), true),
                arguments(with("ownerId", "모르는 칸"), false), arguments(with("body", "모르는 칸"), false));
    }
    @ParameterizedTest @MethodSource("칸")
    void 칸별_한도와_모르는_칸을_거절한다(Map<String, Object> doc, boolean ok) throws Exception {
        send(doc, null).andExpect(ok ? status().isCreated() : status().isBadRequest());
    }

    @Test void 기간은_순서가_맞고_400일까지다() throws Exception {
        var range = doc("문서");
        range.put("from", "2026-01-01"); range.put("to", "2027-02-04");
        send(range, null).andExpect(status().isCreated());
        range.put("to", "2027-02-05");
        send(range, null).andExpect(status().isBadRequest());
        range.put("to", "2025-12-31");
        send(range, null).andExpect(status().isBadRequest());
        for (String key : List.of("from", "to")) for (Object value : List.of("2026-1-1", "2026-02-30", "", 20260101)) send(with(key, value), null).andExpect(status().isBadRequest());
        range.put("to", "2026-01-01");
        send(range, null).andExpect(status().isCreated());
    }

    @Test void 다른_계정의_문서는_목록에_없고_삭제가_404다() throws Exception {
        String id = created(doc("내 문서"), null);
        authenticate(other);
        mvc.perform(get(PATH)).andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(0));
        mvc.perform(delete(PATH + "/" + id + "?version=1")).andExpect(status().isNotFound());
        authenticate(owner);
        mvc.perform(get(PATH)).andExpect(jsonPath("$.data.total").value(1));
    }

    @Test void 옛_version의_삭제는_409다() throws Exception {
        String id = created(doc("문서"), null);
        mvc.perform(delete(PATH + "/" + id + "?version=2")).andExpect(status().isConflict());
        mvc.perform(delete(PATH + "/" + id)).andExpect(status().isBadRequest());
        mvc.perform(delete(PATH + "/" + id + "?version=1")).andExpect(status().isNoContent());
        mvc.perform(delete(PATH + "/" + id + "?version=1")).andExpect(status().isNotFound());
    }

    @Test void 최대_크기의_문서를_저장하고_읽는다() throws Exception {
        var doc = doc("가".repeat(200));
        doc.put("items", Collections.nCopies(100, Map.of("projectId", "p".repeat(100), "name", "가".repeat(200), "md", 399.99, "tasks", "나".repeat(1000))));
        for (String key : List.of("pending", "contacts", "cautions")) doc.put(key, "다".repeat(5000));
        created(doc, UUID.randomUUID().toString());
        mvc.perform(get(PATH)).andExpect(status().isOk()).andExpect(jsonPath("$.data.items[0].items.length()").value(100)).andExpect(jsonPath("$.data.items[0].cautions").value("다".repeat(5000)));
    }

    @Test void 계정_내려받기에_두_종류가_들어간다() throws Exception {
        created(doc("문서"), null);
        mvc.perform(put("/api/work/labor/2026-12").contentType(MediaType.APPLICATION_JSON).content("{\"items\":[]}")).andExpect(status().isOk());
        assertTrue(settings.export(owner).keySet().containsAll(List.of("work_labor", "work_handover")));
    }
}
