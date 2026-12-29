// 남이 보는 선배 프로필의 공개 조건, 공개 설정, 활동 목록의 익명·차단 규칙을 HTTP 응답으로 확인한다.
package kr.timebar.diary.mentor;

import kr.timebar.diary.auth.*;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ApiExceptionHandler;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.security.AuthUserPrincipal;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

@SpringJUnitConfig(FeatureTestConfig.class)
class MentorPublicProfileTest {
    @Autowired MentorContentService content;
    @Autowired MentorProfileService profiles;
    @Autowired MentorApplicationService applications;
    @Autowired UserRoleStore roles;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;
    MentorTestAccounts accounts;
    MockMvc mvc;
    UserEntity mentor, asker, viewer;

    @BeforeEach void setup() {
        for (String table : List.of("feature_block", "feature_record", "mentor_helpful", "mentor_post", "mentor_reply", "mentor_rules_agreement", "mentor_profile", "mentor_application", "user_role", "users"))
            jdbc.update("DELETE FROM " + table);
        accounts = new MentorTestAccounts(users, jdbc, roles);
        mentor = accounts.mentor(UlidGenerator.newUlid(), "선배닉");
        asker = accounts.user(UlidGenerator.newUlid(), "질문자닉");
        viewer = accounts.user(UlidGenerator.newUlid(), "구경닉");
        for (var account : List.of(mentor, asker, viewer)) content.agree(account.getId());
        mvc = MockMvcBuilders.standaloneSetup(new MentorController(applications, profiles)).setControllerAdvice(new ApiExceptionHandler()).build();
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    @Test void onlyPublicProfilesAreVisible() throws Exception {
        assertEquals(404, read(viewer, mentor).status());
        publish(mentor, false, false);
        var shown = read(viewer, mentor);
        assertEquals(200, shown.status());
        assertEquals(mentor.getId(), shown.data().get("userId").asString());
        assertEquals("선배닉", shown.data().get("nickname").asString());
        assertEquals("verified", shown.data().get("badge").get("state").asString());
        assertEquals("소개", shown.data().get("intro").asString());
        assertEquals("면접", shown.data().get("topics").get(0).asString());
        for (String own : List.of("status", "version", "showCompany", "showEmployment")) assertFalse(shown.data().has(own), own);

        accounts.expire(mentor);
        assertEquals("expired", read(viewer, mentor).data().get("badge").get("state").asString());

        for (String status : List.of("DRAFT", "RESTING", "HIDDEN")) {
            jdbc.update("UPDATE mentor_profile SET status = ?", status);
            assertEquals(404, read(viewer, mentor).status(), status);
        }
        jdbc.update("UPDATE mentor_profile SET status = 'PUBLIC'");

        // 소개나 답변 주제가 없는 행은 PUBLIC이어도 남에게 없는 프로필이다(DEC-248)
        for (String column : List.of("intro", "topics")) {
            String kept = jdbc.queryForObject("SELECT " + column + " FROM mentor_profile", String.class);
            jdbc.update("UPDATE mentor_profile SET " + column + " = NULL");
            assertEquals(404, read(viewer, mentor).status(), column);
            jdbc.update("UPDATE mentor_profile SET " + column + " = ?", kept);
        }
        assertEquals(200, read(viewer, mentor).status());

        for (var pair : List.of(List.of(viewer, mentor), List.of(mentor, viewer))) {
            block(pair.get(0), pair.get(1));
            assertEquals(404, read(viewer, mentor).status());
            jdbc.update("DELETE FROM feature_block");
        }

        // 해제하면 승인 행이 없다
        jdbc.update("UPDATE mentor_application SET status = 'REVOKED'");
        assertEquals(404, read(viewer, mentor).status());
        jdbc.update("UPDATE mentor_application SET status = 'APPROVED'");

        accounts.withdraw(mentor);
        assertEquals(404, read(viewer, mentor).status());
        var suspended = accounts.mentor(UlidGenerator.newUlid(), "정지닉");
        publish(suspended, false, false);
        accounts.suspend(suspended);
        assertEquals(404, read(viewer, suspended).status());
        assertEquals(404, read(viewer, asker).status());
    }

    @Test void companyAndEmploymentFollowSwitches() throws Exception {
        publish(mentor, false, false);
        var hidden = read(viewer, mentor).data();
        assertFalse(hidden.get("badge").has("company"));
        assertFalse(hidden.has("employment"));

        publish(mentor, true, true);
        var shown = read(viewer, mentor).data();
        assertEquals("회사", shown.get("badge").get("company").asString());
        assertEquals("재직 중", shown.get("employment").asString());
    }

    @Test void activityNeverIncludesAnonymousContentOrComments() throws Exception {
        publish(mentor, false, false);
        String tip = post("TIP", mentor, false, "내 팁");
        String anonymous = post("QUESTION", mentor, true, "선배의 익명 질문");
        reply(mentor, anonymous, "COMMENT", "질문자 댓글");
        String named = post("QUESTION", asker, false, "남의 질문");
        String answer = reply(mentor, named, "ANSWER", "답변");
        reply(mentor, named, "COMMENT", "선배 댓글");
        String secret = post("QUESTION", asker, true, "남의 익명 질문");
        String toSecret = reply(mentor, secret, "ANSWER", "익명 질문의 답변");
        content.accept(asker.getId(), secret, Map.of("replyId", toSecret));
        content.helpful(viewer.getId(), "TIP", tip, true);

        var seen = read(viewer, mentor);
        assertEquals(List.of(tip), values(seen.data().get("tips"), "id"));
        assertEquals(1, seen.data().get("tips").get(0).get("helpfulCount").asInt());
        assertEquals(List.of(toSecret, answer), values(seen.data().get("answers"), "id"));
        assertEquals(List.of(secret, named), values(seen.data().get("answers"), "postId"));
        assertEquals("남의 익명 질문", seen.data().get("answers").get(0).get("title").asString());
        assertTrue(seen.data().get("answers").get(0).get("accepted").asBoolean());
        assertFalse(seen.data().get("answers").get(1).get("accepted").asBoolean());
        for (String leaked : List.of("선배의 익명 질문", anonymous, "댓글", asker.getId(), "질문자닉"))
            assertFalse(seen.raw().contains(leaked), leaked);

        // 이름이 보이는 질문자를 차단하면 그 답변만 빠진다. 익명 질문은 차단으로 숨기지 않는다
        block(viewer, asker);
        assertEquals(List.of(toSecret), values(read(viewer, mentor).data().get("answers"), "id"));
        jdbc.update("DELETE FROM feature_block");

        // 숨긴 글·답변과 지운 글은 활동에 없다
        jdbc.update("UPDATE mentor_post SET status = 'HIDDEN' WHERE id = ?", secret);
        jdbc.update("UPDATE mentor_reply SET status = 'HIDDEN' WHERE id = ?", answer);
        content.delete(mentor.getId(), tip);
        var after = read(viewer, mentor).data();
        assertEquals(0, after.get("tips").size());
        assertEquals(0, after.get("answers").size());
    }

    @Test void publishingNeedsIntroAndOneTopic() {
        var cases = Map.of(
            Map.<String, Object>of("topics", List.of("면접")), "소개",
            Map.<String, Object>of("intro", "  ", "topics", List.of("면접")), "소개",
            Map.<String, Object>of("intro", "소개"), "답변 주제",
            Map.<String, Object>of("intro", "소개", "topics", List.of()), "답변 주제",
            Map.<String, Object>of(), "소개·답변 주제");
        cases.forEach((fields, missing) -> {
            var body = new HashMap<String, Object>(fields);
            body.putAll(Map.of("status", "PUBLIC", "version", 0));
            var refused = assertThrows(ApiException.class, () -> profiles.save(mentor.getId(), body));
            assertEquals(ErrorCode.VALIDATION_FAILED, refused.errorCode());
            assertEquals("프로필을 공개하려면 " + missing + "가 필요해요.", refused.getMessage());
        });
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM mentor_profile", Integer.class));
        assertEquals(1L, profiles.save(mentor.getId(), Map.of("status", "DRAFT", "version", 0)).get("version"));
        assertEquals(2L, profiles.save(mentor.getId(), Map.of("status", "RESTING", "version", 1)).get("version"));
    }

    private record Read(int status, String raw, JsonNode data) { }

    private Read read(UserEntity as, UserEntity target) throws Exception {
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(
                new AuthUserPrincipal(as.getId(), as.getEmail(), as.getRole().name(), null, null, as.getAuthVersion()), null, List.of()));
        var response = mvc.perform(get("/api/mentor/users/{userId}", target.getId())).andReturn().getResponse();
        String raw = response.getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
        return new Read(response.getStatus(), raw, new ObjectMapper().readTree(raw).get("data"));
    }

    private void publish(UserEntity account, boolean company, boolean employment) {
        var version = jdbc.queryForList("SELECT version FROM mentor_profile WHERE user_id = ?", Long.class, account.getId()).stream().findFirst().orElse(0L);
        profiles.save(account.getId(), Map.of("status", "PUBLIC", "version", version, "intro", "소개", "topics", List.of("면접"),
                "employment", "재직 중", "showCompany", company, "showEmployment", employment));
    }

    private void block(UserEntity user, UserEntity target) {
        jdbc.update("INSERT INTO feature_block (user_id, target_id) VALUES (?, ?)", user.getId(), target.getId());
    }

    private String post(String kind, UserEntity author, boolean anonymous, String title) {
        return (String) content.create(author.getId(), new LinkedHashMap<>(Map.of("kind", kind, "title", title, "body", "본문",
                "topic", "면접", "jobGroup", "개발", "anonymous", anonymous))).get("id");
    }

    private String reply(UserEntity author, String post, String kind, String body) {
        return (String) content.reply(author.getId(), post, Map.of("kind", kind, "body", body)).get("id");
    }

    private static List<String> values(JsonNode items, String key) {
        var values = new ArrayList<String>();
        items.forEach(item -> values.add(item.get(key).asString()));
        return values;
    }
}
