// 선배 팁의 쓰기 조건, 입력 검사, 목록·검색·쪽 나누기, 가시성을 HTTP 경계에서 H2로 확인한다.
package kr.timebar.diary.mentor;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import kr.timebar.diary.auth.*;
import kr.timebar.diary.common.ApiExceptionHandler;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.security.AuthUserPrincipal;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringJUnitConfig(FeatureTestConfig.class)
class MentorTipTest {
    @Autowired MentorContentService content;
    @Autowired MentorApplicationService applications;
    @Autowired UserRoleStore roles;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;
    private final ObjectMapper mapper = new ObjectMapper();
    MockMvc mvc;
    MentorTestAccounts accounts;
    UserEntity mentor, reader;

    @BeforeEach void setup() {
        for (String table : List.of("mentor_post", "mentor_reply", "mentor_helpful", "mentor_rules_agreement", "mentor_profile", "mentor_application", "user_role", "users"))
            jdbc.update("DELETE FROM " + table);
        accounts = new MentorTestAccounts(users, jdbc, roles);
        mentor = accounts.mentor(id(), "선배님");
        reader = accounts.user(id(), "독자");
        mvc = MockMvcBuilders.standaloneSetup(new MentorContentController(content), new MentorController(applications, null))
                .setControllerAdvice(new ApiExceptionHandler()).build();
        as(mentor);
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    @Test void activeMentorWritesTipAndEveryoneLoggedInReadsIt() throws Exception {
        perform(get("/api/mentor/me")).andExpect(jsonPath("$.data.rulesAgreed").value(false));
        agree();
        agree();
        perform(get("/api/mentor/me")).andExpect(jsonPath("$.data.rulesAgreed").value(true));

        String post = data(send(post("/api/mentor/posts"), tip("면접 팁", "첫 줄\r\n둘째 줄")).andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.kind").value("TIP")).andExpect(jsonPath("$.data.version").value(1))).path("id").asString();

        as(reader);
        perform(get("/api/mentor/posts")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.page").value(0)).andExpect(jsonPath("$.data.hasNext").value(false))
                .andExpect(jsonPath("$.data.items.length()").value(1)).andExpect(jsonPath("$.data.items[0].id").value(post))
                .andExpect(jsonPath("$.data.items[0].title").value("면접 팁")).andExpect(jsonPath("$.data.items[0].topic").value("면접"))
                .andExpect(jsonPath("$.data.items[0].jobGroup").value("개발")).andExpect(jsonPath("$.data.items[0].createdAt").isString())
                .andExpect(jsonPath("$.data.items[0].edited").value(false)).andExpect(jsonPath("$.data.items[0].mine").value(false))
                .andExpect(jsonPath("$.data.items[0].answerCount").value(0)).andExpect(jsonPath("$.data.items[0].helpfulCount").value(0))
                .andExpect(jsonPath("$.data.items[0].solved").value(false)).andExpect(jsonPath("$.data.items[0].body").doesNotExist())
                .andExpect(jsonPath("$.data.items[0].author.kind").value("member"))
                .andExpect(jsonPath("$.data.items[0].author.userId").value(mentor.getId()))
                .andExpect(jsonPath("$.data.items[0].author.nickname").value("선배님"))
                .andExpect(jsonPath("$.data.items[0].author.badge.state").value("verified"))
                .andExpect(jsonPath("$.data.items[0].author.badge.jobGroup").value("개발"))
                .andExpect(jsonPath("$.data.items[0].author.badge.yearsBand").value("4~6년"))
                .andExpect(jsonPath("$.data.items[0].author.badge.company").doesNotExist())
                .andExpect(jsonPath("$.data.items[0].author.badge.expiresAt").doesNotExist());
        perform(get("/api/mentor/posts/" + post)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.body").value("첫 줄\n둘째 줄")).andExpect(jsonPath("$.data.version").value(1))
                .andExpect(jsonPath("$.data.helped").value(false)).andExpect(jsonPath("$.data.replies.length()").value(0));

        // 회사 이름은 프로필이 PUBLIC이고 공개를 고른 때만 준다
        jdbc.update("INSERT INTO mentor_profile (user_id, show_company, status, updated_at) VALUES (?, TRUE, 'PUBLIC', CURRENT_TIMESTAMP)", mentor.getId());
        perform(get("/api/mentor/posts/" + post)).andExpect(jsonPath("$.data.author.badge.company").value("회사"));
        for (String hidden : List.of("DRAFT", "RESTING", "HIDDEN")) {
            jdbc.update("UPDATE mentor_profile SET status = ? WHERE user_id = ?", hidden, mentor.getId());
            perform(get("/api/mentor/posts/" + post)).andExpect(jsonPath("$.data.author.badge.state").value("verified"))
                    .andExpect(jsonPath("$.data.author.badge.company").doesNotExist());
        }
        jdbc.update("UPDATE mentor_profile SET status = 'PUBLIC', show_company = FALSE WHERE user_id = ?", mentor.getId());
        perform(get("/api/mentor/posts/" + post)).andExpect(jsonPath("$.data.author.badge.company").doesNotExist());

        // 만료는 표시를 바꾸고, 해제하면 배지가 없다
        jdbc.update("UPDATE mentor_profile SET show_company = TRUE WHERE user_id = ?", mentor.getId());
        accounts.expire(mentor);
        perform(get("/api/mentor/posts/" + post)).andExpect(jsonPath("$.data.author.badge.company").value("회사"))
                .andExpect(jsonPath("$.data.author.badge.state").value("expired"));
        jdbc.update("UPDATE mentor_application SET status = 'REVOKED' WHERE user_id = ?", mentor.getId());
        perform(get("/api/mentor/posts/" + post)).andExpect(jsonPath("$.data.author.kind").value("member"))
                .andExpect(jsonPath("$.data.author.badge").doesNotExist());
    }

    @Test void onlyActiveMentorWritesOrEditsTip() throws Exception {
        agree();
        String post = write("원래 제목", "본문");

        var expired = accounts.mentor(id(), "만료");
        accounts.expire(expired);
        var revoked = accounts.mentor(id(), "해제");
        jdbc.update("UPDATE mentor_application SET status = 'REVOKED' WHERE user_id = ?", revoked.getId());
        var roleless = accounts.mentor(id(), "역할 없음");
        roles.replace(roleless.getId(), EnumSet.noneOf(AccountRole.class), "seed");
        var suspended = accounts.mentor(id(), "정지");
        accounts.suspend(suspended);
        var leaving = accounts.mentor(id(), "탈퇴 신청");
        accounts.withdraw(leaving);

        for (var account : List.of(reader, expired, revoked, roleless, suspended, leaving)) {
            as(account);
            send(post("/api/mentor/posts"), tip("제목", "본문")).andExpect(status().isForbidden());
            send(put("/api/mentor/posts/" + post), edit("바꾼 제목", "본문", 1)).andExpect(status().isForbidden());
        }
        assertEquals(1, count("SELECT COUNT(*) FROM mentor_post"));

        // 자기 팁이라도 자격이 끝났거나 탈퇴를 신청했으면 고치지 못한다
        as(mentor);
        accounts.expire(mentor);
        send(put("/api/mentor/posts/" + post), edit("바꾼 제목", "본문", 1)).andExpect(status().isForbidden());
        accounts.withdraw(mentor);
        send(put("/api/mentor/posts/" + post), edit("바꾼 제목", "본문", 1)).andExpect(status().isForbidden());
        assertEquals("원래 제목", jdbc.queryForObject("SELECT title FROM mentor_post", String.class));
    }

    @Test void ownerEditsAndDeletes() throws Exception {
        agree();
        String post = write("제목", "본문");
        var other = accounts.mentor(id(), "다른 선배");
        as(other);
        agree();
        send(put("/api/mentor/posts/" + post), edit("남의 글", "본문", 1)).andExpect(status().isForbidden());
        perform(delete("/api/mentor/posts/" + post)).andExpect(status().isForbidden());

        as(mentor);
        send(put("/api/mentor/posts/" + post), edit("바꾼 제목", "바꾼 본문", 2)).andExpect(status().isConflict());
        send(put("/api/mentor/posts/" + post), edit("바꾼 제목", "바꾼 본문", 1)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.title").value("바꾼 제목")).andExpect(jsonPath("$.data.edited").value(true))
                .andExpect(jsonPath("$.data.version").value(2)).andExpect(jsonPath("$.data.mine").value(true));

        // 자격이 끝나도 지우기는 된다. 행은 남기고 제목·본문을 비운다
        accounts.expire(mentor);
        accounts.withdraw(mentor);
        perform(delete("/api/mentor/posts/" + post)).andExpect(status().isNoContent());
        perform(get("/api/mentor/posts/" + post)).andExpect(status().isNotFound());
        perform(delete("/api/mentor/posts/" + post)).andExpect(status().isNotFound());
        assertEquals(1, count("SELECT COUNT(*) FROM mentor_post WHERE status = 'DELETED' AND title = '' AND body = ''"));
    }

    @Test void writingNeedsRulesAgreement() throws Exception {
        send(post("/api/mentor/posts"), tip("제목", "본문")).andExpect(status().isConflict());
        assertEquals(0, count("SELECT COUNT(*) FROM mentor_post"));
        agree();
        write("제목", "본문");
    }

    @Test void limitsAndUnknownValues() throws Exception {
        agree();
        List<Map.Entry<String, Object>> bad = List.of(
                Map.entry("title", "가".repeat(101)), Map.entry("title", ""), Map.entry("title", "   "), Map.entry("title", 1),
                Map.entry("body", "가".repeat(5001)), Map.entry("body", ""), Map.entry("topic", "요리"), Map.entry("jobGroup", "요리"),
                Map.entry("anonymous", true), Map.entry("anonymous", "false"), Map.entry("kind", "NEWS"), Map.entry("kind", "QUESTION"),
                Map.entry("status", "HIDDEN"), Map.entry("authorId", reader.getId()));
        for (var entry : bad) {
            var body = tip("제목", "본문");
            body.put(entry.getKey(), entry.getValue());
            send(post("/api/mentor/posts"), body).andExpect(status().isBadRequest());
        }
        for (String missing : List.of("kind", "title", "body", "topic", "jobGroup")) {
            var body = tip("제목", "본문");
            body.remove(missing);
            send(post("/api/mentor/posts"), body).andExpect(status().isBadRequest());
        }
        assertEquals(0, count("SELECT COUNT(*) FROM mentor_post"));

        String post = write("가".repeat(100), "가".repeat(5000));
        for (String fixed : List.of("kind", "anonymous")) {
            var body = edit("제목", "본문", 1);
            body.put(fixed, "kind".equals(fixed) ? "TIP" : false);
            send(put("/api/mentor/posts/" + post), body).andExpect(status().isBadRequest());
        }
        for (String query : List.of("kind=NEWS", "topic=요리", "jobGroup=요리", "sort=oldest", "page=-1", "page=x"))
            perform(get("/api/mentor/posts?" + query)).andExpect(status().isBadRequest());
        perform(get("/api/mentor/posts?page=2147483647")).andExpect(status().isOk()).andExpect(jsonPath("$.data.items.length()").value(0));
    }

    @Test void listFiltersSortsAndPages() throws Exception {
        agree();
        var ids = new ArrayList<String>();
        for (int i = 0; i < 21; i++) ids.add(write("팁 " + i, "본문"));
        perform(get("/api/mentor/posts")).andExpect(jsonPath("$.data.items.length()").value(20)).andExpect(jsonPath("$.data.hasNext").value(true))
                .andExpect(jsonPath("$.data.items[0].id").value(ids.get(20)));
        perform(get("/api/mentor/posts?page=1")).andExpect(jsonPath("$.data.items.length()").value(1)).andExpect(jsonPath("$.data.hasNext").value(false))
                .andExpect(jsonPath("$.data.page").value(1)).andExpect(jsonPath("$.data.items[0].id").value(ids.get(0)));

        jdbc.update("UPDATE mentor_post SET topic = '이력서' WHERE id = ?", ids.get(1));
        jdbc.update("UPDATE mentor_post SET job_group = '디자인' WHERE id = ?", ids.get(2));
        jdbc.update("UPDATE mentor_post SET body = '합격 비결' WHERE id = ?", ids.get(3));
        only("topic=이력서", ids.get(1));
        only("jobGroup=디자인", ids.get(2));
        only("q=비결", ids.get(3));
        only("q= 팁 3 ", ids.get(3));
        only("kind=TIP&topic=이력서&jobGroup=개발&q=팁&sort=helpful", ids.get(1));
        perform(get("/api/mentor/posts?kind=QUESTION")).andExpect(jsonPath("$.data.items.length()").value(0));

        helpful(ids.get(5), 2);
        helpful(ids.get(7), 1);
        perform(get("/api/mentor/posts?sort=helpful")).andExpect(jsonPath("$.data.items[0].id").value(ids.get(5)))
                .andExpect(jsonPath("$.data.items[0].helpfulCount").value(2)).andExpect(jsonPath("$.data.items[1].id").value(ids.get(7)))
                .andExpect(jsonPath("$.data.items[2].id").value(ids.get(20)));
        jdbc.update("INSERT INTO mentor_helpful (target_kind, target_id, user_id) VALUES ('TIP', ?, ?)", ids.get(5), reader.getId());
        as(reader);
        perform(get("/api/mentor/posts/" + ids.get(5))).andExpect(jsonPath("$.data.helped").value(true));
    }

    @Test void searchTreatsWildcardsLiterally() throws Exception {
        agree();
        String percent = write("100% 합격", "본문");
        write("100점", "본문");
        String underscore = write("파일_이름", "본문");
        write("파일 이름", "본문");
        String bang = write("주의!", "본문");
        only("q=100%", percent);
        only("q=_", underscore);
        only("q=!", bang);
    }

    @Test void closedAuthorsTipIsHidden() throws Exception {
        agree();
        String kept = write("남는 팁", "본문");
        for (boolean suspend : new boolean[] {true, false}) {
            var closing = accounts.mentor(id(), "닫힐 선배");
            as(closing);
            agree();
            String post = write("사라질 팁", "본문");
            if (suspend) accounts.suspend(closing);
            else accounts.withdraw(closing);
            as(reader);
            only("", kept);
            only("q=팁", kept);
            perform(get("/api/mentor/posts/" + post)).andExpect(status().isNotFound());
        }
        jdbc.update("UPDATE mentor_post SET status = 'HIDDEN' WHERE id = ?", kept);
        as(mentor);
        perform(get("/api/mentor/posts")).andExpect(jsonPath("$.data.items.length()").value(0));
        perform(get("/api/mentor/posts/" + kept)).andExpect(status().isNotFound());
        send(put("/api/mentor/posts/" + kept), edit("제목", "본문", 1)).andExpect(status().isNotFound());
        perform(delete("/api/mentor/posts/" + kept)).andExpect(status().isNotFound());
    }

    @Test void blockedWordsAndHiddenCharactersAreRejected() throws Exception {
        agree();
        String post = write("제목", "본문");
        List<Map.Entry<String, String>> bad = List.of(
                Map.entry("title", "시발 팁"), Map.entry("body", "이런 병신"), Map.entry("title", "첫 줄\n둘째 줄"), Map.entry("title", "제목\n"),
                Map.entry("title", "폭\u200B없음"), Map.entry("body", "방향\u202E문자"), Map.entry("title", "\u3164"), Map.entry("body", "\u3164\n\u3164"));
        for (var entry : bad) {
            var created = tip("제목", "본문");
            created.put(entry.getKey(), entry.getValue());
            send(post("/api/mentor/posts"), created).andExpect(status().isBadRequest());
            var changed = edit("제목", "본문", 1);
            changed.put(entry.getKey(), entry.getValue());
            send(put("/api/mentor/posts/" + post), changed).andExpect(status().isBadRequest());
        }
        assertEquals(1, count("SELECT COUNT(*) FROM mentor_post WHERE version = 1"));
    }

    @Test void closedAuthorsQuestionStaysVisible() throws Exception {
        var closing = accounts.user(id(), "닫힐 질문자");
        String question = kr.timebar.diary.common.UlidGenerator.newUlid();
        jdbc.update("INSERT INTO mentor_post (id, kind, author_id, anonymous, title, body, topic, job_group, status, created_at)"
                + " VALUES (?, 'QUESTION', ?, FALSE, '남는 질문', '본문', '면접', '개발', 'VISIBLE', CURRENT_TIMESTAMP)", question, closing.getId());
        as(reader);
        for (boolean suspend : new boolean[] {false, true}) {
            if (suspend) accounts.suspend(closing);
            else accounts.withdraw(closing);
            only("", question);
            perform(get("/api/mentor/posts/" + question)).andExpect(status().isOk()).andExpect(jsonPath("$.data.author.kind").value("closed"))
                    .andExpect(jsonPath("$.data.author.userId").doesNotExist()).andExpect(jsonPath("$.data.author.nickname").doesNotExist());
        }
    }

    /** 이모지는 UTF-16 두 칸이지만 한 글자로 센다. */
    @Test void lengthLimitsCountCodePoints() throws Exception {
        // H2의 VARCHAR 길이는 UTF-16 단위라 넓힌다. MySQL utf8mb4는 글자(코드 포인트)로 센다
        jdbc.execute("ALTER TABLE mentor_post ALTER COLUMN title VARCHAR(200)");
        jdbc.execute("ALTER TABLE mentor_post ALTER COLUMN body VARCHAR(10000)");
        agree();
        String post = write("😀".repeat(51), "본문");
        write("😀".repeat(100), "😀".repeat(5000));
        send(post("/api/mentor/posts"), tip("😀".repeat(101), "본문")).andExpect(status().isBadRequest());
        send(post("/api/mentor/posts"), tip("제목", "😀".repeat(5001))).andExpect(status().isBadRequest());
        send(put("/api/mentor/posts/" + post), edit("😀".repeat(101), "본문", 1)).andExpect(status().isBadRequest());
        send(put("/api/mentor/posts/" + post), edit("😀".repeat(100), "본문", 1)).andExpect(status().isOk());
        assertEquals(2, count("SELECT COUNT(*) FROM mentor_post"));
    }

    private static String id() { return UUID.randomUUID().toString(); }
    private static Map<String, Object> tip(String title, String body) {
        return new LinkedHashMap<>(Map.of("kind", "TIP", "title", title, "body", body, "topic", "면접", "jobGroup", "개발", "anonymous", false));
    }
    private static Map<String, Object> edit(String title, String body, long version) {
        return new LinkedHashMap<>(Map.of("title", title, "body", body, "topic", "면접", "jobGroup", "개발", "version", version));
    }

    private void as(UserEntity account) {
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(
                new AuthUserPrincipal(account.getId(), account.getEmail(), account.getRole().name(), null, null, account.getAuthVersion()), null, List.of()));
    }
    private ResultActions perform(MockHttpServletRequestBuilder request) throws Exception { return mvc.perform(request); }
    private ResultActions send(MockHttpServletRequestBuilder request, Object body) throws Exception {
        return mvc.perform(request.contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body)));
    }
    private JsonNode data(ResultActions result) throws Exception {
        return mapper.readTree(result.andReturn().getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8)).path("data");
    }
    private void agree() throws Exception { perform(post("/api/mentor/rules/agreement")).andExpect(status().isNoContent()); }
    private String write(String title, String body) throws Exception {
        return data(send(post("/api/mentor/posts"), tip(title, body)).andExpect(status().isCreated())).path("id").asString();
    }
    /** 검색 매개변수는 URL 템플릿이 아니라 값으로 넘겨야 %와 !가 그대로 간다. */
    private void only(String query, String post) throws Exception {
        var request = get("/api/mentor/posts");
        for (String pair : query.split("&")) if (!pair.isEmpty()) request.param(pair.substring(0, pair.indexOf('=')), pair.substring(pair.indexOf('=') + 1));
        perform(request).andExpect(status().isOk()).andExpect(jsonPath("$.data.items.length()").value(1)).andExpect(jsonPath("$.data.items[0].id").value(post));
    }
    private void helpful(String post, int people) {
        for (int i = 0; i < people; i++) jdbc.update("INSERT INTO mentor_helpful (target_kind, target_id, user_id) VALUES ('TIP', ?, ?)", post, id());
    }
    private int count(String sql) { return jdbc.queryForObject(sql, Integer.class); }
}
