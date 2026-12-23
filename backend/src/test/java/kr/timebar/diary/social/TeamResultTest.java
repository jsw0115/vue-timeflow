// 팀 결과물의 권한·한 번만 가져오기·공개 승인·알림·상한과 API 경로를 실제 SQL 저장으로 검증한다(PR-26 ③).
package kr.timebar.diary.social;

import com.fasterxml.jackson.databind.ObjectMapper;
import kr.timebar.diary.auth.*;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ApiExceptionHandler;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.contract.TeamResultController;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.security.AuthUserPrincipal;
import kr.timebar.diary.work.WorkService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringJUnitConfig(FeatureTestConfig.class)
class TeamResultTest {
    @Autowired TeamResultService results;
    @Autowired SocialService social;
    @Autowired WorkService work;
    @Autowired FeatureStore store;
    @Autowired UserRepository users;
    @Autowired ObjectMapper mapper;
    /** a 방장, b 멤버, c 초대만 받은 사람, d 남. g는 a의 그룹이다. */
    String a, b, c, d, g;

    @BeforeEach void setup() {
        a = account("방장"); b = account("멤버"); c = account("초대"); d = account("남");
        g = group("사내 해커톤");
        social.addMember(a, FeatureType.GROUP, g, Map.of("userId", b));
        social.join(b, FeatureType.GROUP, g, Map.of());
        social.addMember(a, FeatureType.GROUP, g, Map.of("userId", c));
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    @Test void membersWriteAndCopyOnlyOnce() {
        var made = results.create(b, g, body("outcome", "예약 실패 감소"));
        assertEquals(false, made.get("approved"));
        assertEquals(false, made.get("copied"));
        String id = made.get("id").toString();

        var copy = results.copy(b, g, id);
        assertEquals(id, copy.get("teamResultId"));
        assertEquals(g, copy.get("teamGroupId"));
        assertEquals("pending", copy.get("teamStatus"));
        for (String key : List.of("title", "kind", "body", "outcome", "links")) assertEquals(made.get(key), copy.get(key), key);
        assertFalse(copy.containsKey("role"));
        assertFalse(copy.containsKey("contribution"));
        assertFalse(store.get(b, FeatureType.PORTFOLIO, copy.get("id").toString()).containsKey("teamStatus"), "상태는 저장하지 않는다");

        var again = assertThrows(ApiException.class, () -> results.copy(b, g, id));
        assertEquals(ErrorCode.CONFLICT, again.errorCode());
        assertEquals("이미 내 포트폴리오에 있어요", again.getMessage());
        assertEquals(true, results.list(b, g).get(0).get("copied"));
        assertEquals(false, results.list(a, g).get(0).get("copied"));

        results.update(a, g, id, body("title", "바뀐 제목", "version", 1));
        assertEquals("예약 개편", store.get(b, FeatureType.PORTFOLIO, copy.get("id").toString()).get("title"), "원본 수정은 복사본을 바꾸지 않는다");
        work.delete(b, FeatureType.PORTFOLIO, copy.get("id").toString(), 1);
        assertEquals("바뀐 제목", results.copy(b, g, id).get("title"), "지운 뒤에는 다시 가져올 수 있다");
    }

    /** 저장 한도(128 KiB)를 꽉 채운 결과물도 가져오고, 가져온 항목을 다시 저장할 수 있다(IMP-056). */
    @Test void aResultAtTheSizeLimitCanBeCopiedAndSavedAgain() {
        var full = body("body", "가".repeat(20000), "outcome", "가".repeat(20000), "process", "");
        int left = 131072 - store.encodedSize(full);
        full.put("process", "가".repeat(left / 3) + "a".repeat(left % 3));
        assertEquals(131072, store.encodedSize(full));
        var copy = results.copy(b, g, results.create(a, g, full).get("id").toString());
        assertEquals(full.get("process"), copy.get("process"));

        var again = new LinkedHashMap<>(full); again.put("version", 1);
        var saved = work.update(b, FeatureType.PORTFOLIO, copy.get("id").toString(), again);
        assertEquals(copy.get("teamResultId"), saved.get("teamResultId"));
        var tooBig = new LinkedHashMap<>(full); tooBig.put("contribution", "가".repeat(1000)); tooBig.put("version", 2);
        assertEquals(ErrorCode.VALIDATION_FAILED, error(() -> work.update(b, FeatureType.PORTFOLIO, copy.get("id").toString(), tooBig)));
        assertEquals(ErrorCode.VALIDATION_FAILED, error(() -> work.create(b, FeatureType.PORTFOLIO, with(full, "role", "개발"))), "직접 만든 항목의 한도는 그대로다");
    }
    private static Map<String,Object> with(Map<String,Object> base, String key, Object value) { var copy = new LinkedHashMap<>(base); copy.put(key, value); return copy; }

    @Test void outsidersCannotReadOrCopy() {
        String id = add(a);
        for (String outsider : List.of(c, d)) {
            assertEquals(ErrorCode.FORBIDDEN, error(() -> results.list(outsider, g)));
            assertEquals(ErrorCode.FORBIDDEN, error(() -> results.copy(outsider, g, id)));
            assertEquals(ErrorCode.FORBIDDEN, error(() -> results.create(outsider, g, body())));
        }
        social.removeMember(b, FeatureType.GROUP, g, b);
        assertEquals(ErrorCode.FORBIDDEN, error(() -> results.list(b, g)));
        assertEquals(ErrorCode.FORBIDDEN, error(() -> results.copy(b, g, id)));

        String other = group("다른 그룹");
        assertEquals(ErrorCode.NOT_FOUND, error(() -> results.copy(a, other, id)));
        assertEquals(ErrorCode.NOT_FOUND, error(() -> results.update(a, other, id, body("version", 1))));
        assertEquals(ErrorCode.NOT_FOUND, error(() -> results.delete(a, other, id, 1)));
        assertEquals(ErrorCode.NOT_FOUND, error(() -> results.approve(a, other, id, Map.of("version", 1))));
        assertEquals(ErrorCode.NOT_FOUND, error(() -> results.revoke(a, other, id)));
    }

    @Test void approvalIsOwnerOnlyAndVersionChecked() {
        String id = add(b);
        results.update(b, g, id, body("title", "고친 제목", "version", 1));
        assertEquals(ErrorCode.FORBIDDEN, error(() -> results.approve(b, g, id, Map.of("version", 2))));
        assertEquals(ErrorCode.FORBIDDEN, error(() -> results.delete(b, g, id, 2)));
        assertEquals(ErrorCode.CONFLICT, error(() -> results.approve(a, g, id, Map.of("version", 1))));
        assertEquals(ErrorCode.VALIDATION_FAILED, error(() -> results.approve(a, g, id, Map.of())));

        assertEquals(true, results.approve(a, g, id, Map.of("version", 2)).get("approved"));
        assertEquals(ErrorCode.FORBIDDEN, error(() -> results.revoke(b, g, id)));
        assertEquals(ErrorCode.FORBIDDEN, error(() -> results.update(b, g, id, body("version", 2))));
        var edited = results.update(a, g, id, body("title", "방장 수정", "version", 2));
        assertEquals(true, edited.get("approved"));
        assertEquals("방장 수정", edited.get("title"));

        results.revoke(a, g, id);
        assertEquals(false, results.list(a, g).get(0).get("approved"));
        results.delete(a, g, id, 3);
        assertTrue(results.list(a, g).isEmpty());
    }

    @Test void notifiesOnlyOnRealChange() {
        String id = add(b);
        results.approve(a, g, id, Map.of("version", 1));
        results.approve(a, g, id, Map.of("version", 1));
        assertEquals(List.of("'사내 해커톤'의 팀 결과물 '예약 개편' 공개가 승인됐어요. 가져간 항목은 공개 링크에 실릴 수 있어요."), notices(b));
        results.revoke(a, g, id);
        results.revoke(a, g, id);
        assertEquals(2, notices(b).size());
        assertTrue(notices(b).contains("'사내 해커톤'의 팀 결과물 '예약 개편' 공개 승인이 취소됐어요."));
        assertTrue(notices(a).isEmpty(), "누른 방장에게는 보내지 않는다");
        assertTrue(notices(c).isEmpty(), "초대만 받은 사람에게는 보내지 않는다");
    }

    @Test void limitsTwentyPerGroup() {
        for (int i = 0; i < 20; i++) add(i % 2 == 0 ? a : b);
        var full = assertThrows(ApiException.class, () -> results.create(b, g, body()));
        assertEquals(ErrorCode.CONFLICT, full.errorCode());
        assertEquals("팀 결과물은 20개까지 만들 수 있어요. 쓰지 않는 결과물을 먼저 지워 주세요.", full.getMessage());
        String other = group("다른 그룹");
        assertEquals(ErrorCode.VALIDATION_FAILED, error(() -> results.create(a, other, body("links", List.of("javascript:alert(1)")))));
        assertEquals(ErrorCode.VALIDATION_FAILED, error(() -> results.create(a, other, body("role", "백엔드"))));
    }

    /** 화면이 쓰는 주소·상태 코드(계획의 API 계약). */
    @Test void routesFollowTheContract() throws Exception {
        var mvc = MockMvcBuilders.standaloneSetup(new TeamResultController(results)).setControllerAdvice(new ApiExceptionHandler()).build();
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(new AuthUserPrincipal(a, "test@example.test", "USER"), null, List.of()));
        String base = "/api/share/groups/" + g + "/team-results";
        String created = mvc.perform(post(base).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body())))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String one = base + "/" + mapper.readTree(created).path("data").path("id").asText();
        mvc.perform(get(base)).andExpect(status().isOk()).andExpect(jsonPath("$.data[0].copied").value(false));
        mvc.perform(put(one).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body("version", 1))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.version").value(2));
        mvc.perform(put(one + "/approval").contentType(MediaType.APPLICATION_JSON).content("{\"version\":2}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.approved").value(true));
        mvc.perform(post(one + "/copy")).andExpect(status().isCreated()).andExpect(jsonPath("$.data.teamStatus").value("approved"));
        mvc.perform(delete(one + "/approval")).andExpect(status().isNoContent());
        mvc.perform(delete(one).param("version", "2")).andExpect(status().isNoContent());
    }

    private String account(String name) {
        var user = new UserEntity(UUID.randomUUID() + "@example.test", name, "hash", UserRole.USER, UserStatus.ACTIVE);
        when(users.findById(user.getId())).thenReturn(Optional.of(user));
        return user.getId();
    }
    private String group(String title) { return social.createSpace(a, FeatureType.GROUP, Map.of("title", title)).get("id").toString(); }
    private static Map<String, Object> body(Object... pairs) {
        var body = new LinkedHashMap<String, Object>(Map.of("title", "예약 개편", "kind", "케이스 스터디", "body", "요약", "links", List.of("https://example.test/a")));
        for (int i = 0; i < pairs.length; i += 2) body.put((String) pairs[i], pairs[i + 1]);
        return body;
    }
    private String add(String user) { return results.create(user, g, body()).get("id").toString(); }
    private ErrorCode error(Executable run) { return assertThrows(ApiException.class, run).errorCode(); }
    /** 이 그룹 상세를 여는 알림의 문구. 초대 알림은 링크가 달라 빠진다. */
    private List<String> notices(String user) {
        return store.all(user, FeatureType.NOTIFICATION).stream().filter(row -> ("/share/groups/" + g).equals(row.get("link")) && "공유".equals(row.get("kind")))
                .map(row -> row.get("title").toString()).toList();
    }
}
