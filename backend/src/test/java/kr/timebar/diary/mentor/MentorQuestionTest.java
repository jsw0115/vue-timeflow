// 선배 질문·답변·댓글·채택과, 익명 질문자의 ID·닉네임이 어떤 응답에도 없는지 확인한다.
package kr.timebar.diary.mentor;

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
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringJUnitConfig(FeatureTestConfig.class)
class MentorQuestionTest {
    /** 응답의 다른 글자(author.kind의 anonymous·asker 등)와 겹치지 않는 값. */
    private static final String ASKER_NICK = "질문하는고래";

    @Autowired MentorContentService content;
    @Autowired UserRoleStore roles;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;
    private final ObjectMapper mapper = new ObjectMapper();
    MockMvc mvc;
    MentorTestAccounts accounts;
    UserEntity asker, mentor, reader;

    @BeforeEach void setup() throws Exception {
        for (String table : List.of("mentor_post", "mentor_reply", "mentor_helpful", "mentor_rules_agreement", "mentor_profile", "mentor_application", "user_role", "users"))
            jdbc.update("DELETE FROM " + table);
        accounts = new MentorTestAccounts(users, jdbc, roles);
        asker = accounts.user(id(), ASKER_NICK);
        mentor = accounts.mentor(id(), "답하는선배");
        reader = accounts.user(id(), "읽는사람");
        mvc = MockMvcBuilders.standaloneSetup(new MentorContentController(content)).setControllerAdvice(new ApiExceptionHandler()).build();
        for (var account : List.of(mentor, reader, asker)) {
            as(account);
            agree();
        }
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    @Test void anonymousQuestionHasNoAuthorIdentity() throws Exception {
        var created = send(post("/api/mentor/posts"), question("익명 고민", "본문", true)).andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.kind").value("QUESTION")).andExpect(jsonPath("$.data.author.kind").value("anonymous"))
                .andExpect(jsonPath("$.data.mine").value(true));
        String post = data(created).path("id").asString();
        noAsker(created);
        noAsker(send(put("/api/mentor/posts/" + post), edit("익명 고민 2", "본문", 1)).andExpect(status().isOk()));
        noAsker(reply(post, "COMMENT", "덧붙임").andExpect(status().isCreated()));

        as(mentor);
        var answered = reply(post, "ANSWER", "답변").andExpect(status().isCreated());
        noAsker(answered);
        String answer = data(answered).path("id").asString();

        as(asker);
        noAsker(accept(post, answer).andExpect(status().isOk()));

        for (var viewer : List.of(asker, mentor, reader)) {
            as(viewer);
            for (String path : List.of("/api/mentor/posts", "/api/mentor/posts?kind=QUESTION", "/api/mentor/posts?sort=helpful"))
                noAsker(perform(get(path)).andExpect(jsonPath("$.data.items[0].id").value(post))
                        .andExpect(jsonPath("$.data.items[0].author.kind").value("anonymous"))
                        .andExpect(jsonPath("$.data.items[0].mine").value(viewer == asker)));
            noAsker(perform(get("/api/mentor/posts").param("q", "익명 고민")).andExpect(jsonPath("$.data.items.length()").value(1)));
            perform(get("/api/mentor/posts").param("q", ASKER_NICK)).andExpect(jsonPath("$.data.items.length()").value(0));
            noAsker(perform(get("/api/mentor/posts/" + post)).andExpect(jsonPath("$.data.author.kind").value("anonymous"))
                    .andExpect(jsonPath("$.data.mine").value(viewer == asker)));
        }

        // 거절 응답에도 없다
        as(reader);
        noAsker(send(put("/api/mentor/posts/" + post), edit("남의 글", "본문", 2)).andExpect(status().isForbidden()));
        noAsker(perform(delete("/api/mentor/posts/" + post)).andExpect(status().isForbidden()));
        noAsker(accept(post, answer).andExpect(status().isForbidden()));
        noAsker(reply(post, "ANSWER", "자격 없음").andExpect(status().isForbidden()));

        // 대조: 익명이 아닌 질문은 닉네임이 보인다
        as(asker);
        String named = ask(false);
        as(reader);
        perform(get("/api/mentor/posts/" + named)).andExpect(jsonPath("$.data.author.kind").value("member"))
                .andExpect(jsonPath("$.data.author.nickname").value(ASKER_NICK)).andExpect(jsonPath("$.data.author.userId").value(asker.getId()));
    }

    @Test void askersCommentOnOwnAnonymousQuestionIsAsker() throws Exception {
        String post = ask(true);
        var created = reply(post, "COMMENT", "질문자의 덧글").andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.kind").value("COMMENT")).andExpect(jsonPath("$.data.author.kind").value("asker"))
                .andExpect(jsonPath("$.data.mine").value(true));
        noAsker(created);
        String comment = data(created).path("id").asString();
        noAsker(send(put("/api/mentor/replies/" + comment), Map.of("body", "고친 덧글", "version", 1)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.author.kind").value("asker")).andExpect(jsonPath("$.data.edited").value(true)));

        as(reader);
        reply(post, "COMMENT", "남의 덧글").andExpect(status().isCreated()).andExpect(jsonPath("$.data.author.kind").value("member"));
        noAsker(perform(get("/api/mentor/posts/" + post)).andExpect(jsonPath("$.data.replies.length()").value(2))
                .andExpect(jsonPath("$.data.replies[0].id").value(comment)).andExpect(jsonPath("$.data.replies[0].body").value("고친 덧글"))
                .andExpect(jsonPath("$.data.replies[0].author.kind").value("asker")).andExpect(jsonPath("$.data.replies[0].mine").value(false))
                .andExpect(jsonPath("$.data.replies[1].author.nickname").value("읽는사람")));
        noAsker(send(put("/api/mentor/replies/" + comment), Map.of("body", "남의 것", "version", 2)).andExpect(status().isForbidden()));
        noAsker(perform(delete("/api/mentor/replies/" + comment)).andExpect(status().isForbidden()));

        // 대조: 익명이 아닌 질문의 덧글은 이름이 보인다
        as(asker);
        reply(ask(false), "COMMENT", "덧글").andExpect(jsonPath("$.data.author.nickname").value(ASKER_NICK));
    }

    @Test void anonymitySurvivesSuspensionAndWithdrawal() throws Exception {
        String post = ask(true);
        reply(post, "COMMENT", "덧글").andExpect(status().isCreated());
        as(reader);
        reply(post, "COMMENT", "남의 덧글").andExpect(status().isCreated());

        accounts.withdraw(asker);
        accounts.withdraw(reader);
        for (boolean suspend : new boolean[] {false, true}) {
            if (suspend) { accounts.suspend(asker); accounts.suspend(reader); }
            as(mentor);
            noAsker(perform(get("/api/mentor/posts")).andExpect(jsonPath("$.data.items[0].id").value(post))
                    .andExpect(jsonPath("$.data.items[0].author.kind").value("anonymous")));
            noAsker(perform(get("/api/mentor/posts/" + post)).andExpect(jsonPath("$.data.author.kind").value("anonymous"))
                    .andExpect(jsonPath("$.data.replies[0].author.kind").value("asker"))
                    // 이름이 보이던 사람은 닫힌 계정이 된다
                    .andExpect(jsonPath("$.data.replies[1].author.kind").value("closed"))
                    .andExpect(jsonPath("$.data.replies[1].author.userId").doesNotExist())
                    .andExpect(jsonPath("$.data.replies[1].author.nickname").doesNotExist()));
        }
    }

    @Test void anonymousFlagCannotChange() throws Exception {
        String post = ask(true);
        for (Object value : new Object[] {false, true}) {
            var body = edit("제목", "본문", 1);
            body.put("anonymous", value);
            send(put("/api/mentor/posts/" + post), body).andExpect(status().isBadRequest());
        }
        // 참·거짓이 아닌 값을 거짓으로 읽으면 이름이 드러난다
        for (Object value : new Object[] {"true", "false", 1, 0}) {
            var body = question("제목", "본문", true);
            body.put("anonymous", value);
            send(post("/api/mentor/posts"), body).andExpect(status().isBadRequest());
        }
        assertEquals(1, count("SELECT COUNT(*) FROM mentor_post WHERE anonymous = TRUE AND version = 1"));
        assertEquals(1, count("SELECT COUNT(*) FROM mentor_post"));
    }

    @Test void cannotAnswerOwnQuestion() throws Exception {
        as(mentor);
        for (boolean anonymous : new boolean[] {false, true}) {
            String post = ask(anonymous);
            reply(post, "ANSWER", "자문자답").andExpect(status().isForbidden());
            reply(post, "COMMENT", "덧붙임").andExpect(status().isCreated());
        }
        assertEquals(0, count("SELECT COUNT(*) FROM mentor_reply WHERE kind = 'ANSWER'"));
    }

    @Test void onlyActiveMentorAnswers() throws Exception {
        String post = ask(false);
        var expired = accounts.mentor(id(), "만료");
        accounts.expire(expired);
        var revoked = accounts.mentor(id(), "해제");
        jdbc.update("UPDATE mentor_application SET status = 'REVOKED' WHERE user_id = ?", revoked.getId());
        var leaving = accounts.mentor(id(), "탈퇴 신청");
        for (var account : List.of(expired, revoked, leaving, reader)) {
            as(account);
            agree();
            if (account == leaving) accounts.withdraw(leaving);
            reply(post, "ANSWER", "답변").andExpect(status().isForbidden());
            reply(post, "COMMENT", "댓글").andExpect(status().isCreated());
        }
        assertEquals(0, count("SELECT COUNT(*) FROM mentor_reply WHERE kind = 'ANSWER'"));

        as(mentor);
        String answer = id(reply(post, "ANSWER", "답변").andExpect(status().isCreated()).andExpect(jsonPath("$.data.author.badge.state").value("verified"))
                .andExpect(jsonPath("$.data.accepted").value(false)).andExpect(jsonPath("$.data.helpfulCount").value(0)).andExpect(jsonPath("$.data.helped").value(false))
                .andExpect(jsonPath("$.data.version").value(1)).andExpect(jsonPath("$.data.createdAt").isString()));
        perform(get("/api/mentor/posts/" + post)).andExpect(jsonPath("$.data.answerCount").value(1)).andExpect(jsonPath("$.data.replies.length()").value(5));

        // 자격이 끝나면 답변은 지우기만 된다
        accounts.expire(mentor);
        send(put("/api/mentor/replies/" + answer), Map.of("body", "고침", "version", 1)).andExpect(status().isForbidden());
        reply(post, "ANSWER", "답변").andExpect(status().isForbidden());
        accounts.withdraw(mentor);
        perform(delete("/api/mentor/replies/" + answer)).andExpect(status().isNoContent());
        perform(delete("/api/mentor/replies/" + answer)).andExpect(status().isNotFound());
        assertEquals("", jdbc.queryForObject("SELECT body FROM mentor_reply WHERE id = ?", String.class, answer));
        perform(get("/api/mentor/posts/" + post)).andExpect(jsonPath("$.data.answerCount").value(0)).andExpect(jsonPath("$.data.replies.length()").value(4));
    }

    @Test void repliesNeedAVisiblePostAndAgreement() throws Exception {
        String post = ask(false);
        var silent = accounts.user(id(), "미동의");
        as(silent);
        reply(post, "COMMENT", "댓글").andExpect(status().isConflict());

        as(mentor);
        String tip = data(send(post("/api/mentor/posts"), tip()).andExpect(status().isCreated())).path("id").asString();
        reply(tip, "ANSWER", "팁에는 답변이 없다").andExpect(status().isBadRequest());
        reply(tip, "COMMENT", "팁의 댓글").andExpect(status().isCreated());
        reply(post, "REPLY", "모르는 종류").andExpect(status().isBadRequest());
        send(post("/api/mentor/posts/" + post + "/replies"), Map.of("kind", "COMMENT", "body", "댓글", "authorId", reader.getId())).andExpect(status().isBadRequest());
        reply(id(), "COMMENT", "없는 글").andExpect(status().isNotFound());

        String answer = id(reply(post, "ANSWER", "답변").andExpect(status().isCreated()));
        jdbc.update("UPDATE mentor_post SET status = 'HIDDEN' WHERE id = ?", post);
        reply(post, "COMMENT", "숨긴 글").andExpect(status().isNotFound());
        send(put("/api/mentor/replies/" + answer), Map.of("body", "숨긴 글", "version", 1)).andExpect(status().isNotFound());
        as(reader);
        perform(delete("/api/mentor/replies/" + answer)).andExpect(status().isNotFound());
        as(mentor);
        // 글이 지워지거나 숨겨져도 자기 답변은 지울 수 있다
        perform(delete("/api/mentor/replies/" + answer)).andExpect(status().isNoContent());
    }

    @Test void onlyOwnerEditsReplyWithTheCurrentVersion() throws Exception {
        String post = ask(false);
        String comment = id(reply(post, "COMMENT", "원래").andExpect(status().isCreated()));
        send(put("/api/mentor/replies/" + comment), Map.of("body", "고침", "version", 2)).andExpect(status().isConflict());
        send(put("/api/mentor/replies/" + comment), Map.of("body", "고침", "version", 1, "kind", "ANSWER")).andExpect(status().isBadRequest());
        send(put("/api/mentor/replies/" + comment), Map.of("body", "고침")).andExpect(status().isBadRequest());
        send(put("/api/mentor/replies/" + id()), Map.of("body", "고침", "version", 1)).andExpect(status().isNotFound());
        as(reader);
        send(put("/api/mentor/replies/" + comment), Map.of("body", "남의 것", "version", 1)).andExpect(status().isForbidden());
        perform(delete("/api/mentor/replies/" + comment)).andExpect(status().isForbidden());
        perform(delete("/api/mentor/replies/" + id())).andExpect(status().isNotFound());
        assertEquals("원래", jdbc.queryForObject("SELECT body FROM mentor_reply", String.class));

        // 댓글은 탈퇴 신청 중에도 고친다
        accounts.withdraw(asker);
        as(asker);
        send(put("/api/mentor/replies/" + comment), Map.of("body", "고침", "version", 1)).andExpect(status().isOk()).andExpect(jsonPath("$.data.version").value(2));
    }

    /** 탈퇴 유예 동안 질문·댓글은 다른 기능처럼 쓴다. 동의도 그때 할 수 있어야 한다. */
    @Test void withdrawingUserCanAgreeAskAndComment() throws Exception {
        var leaving = accounts.user(id(), "떠나는 사람");
        accounts.withdraw(leaving);
        as(leaving);
        agree();
        String post = ask(false);
        send(put("/api/mentor/posts/" + post), edit("고친 질문", "본문", 1)).andExpect(status().isOk());
        reply(post, "COMMENT", "댓글").andExpect(status().isCreated());

        accounts.suspend(leaving);
        send(post("/api/mentor/posts"), question("정지", "본문", false)).andExpect(status().isForbidden());
        reply(post, "COMMENT", "정지").andExpect(status().isForbidden());
    }

    @Test void eleventhQuestionInADayIsRefusedEvenAfterDeleting() throws Exception {
        var posts = new ArrayList<String>();
        for (int i = 0; i < 10; i++) posts.add(ask(i % 2 == 0));
        perform(delete("/api/mentor/posts/" + posts.get(0))).andExpect(status().isNoContent());
        jdbc.update("UPDATE mentor_post SET status = 'HIDDEN' WHERE id = ?", posts.get(1));
        send(post("/api/mentor/posts"), question("열한 번째", "본문", false)).andExpect(status().isTooManyRequests());
        assertEquals(10, count("SELECT COUNT(*) FROM mentor_post"));
        // 고치기는 세지 않는다
        send(put("/api/mentor/posts/" + posts.get(2)), edit("고침", "본문", 1)).andExpect(status().isOk());

        as(reader);
        ask(false);

        jdbc.update("UPDATE mentor_post SET created_at = ? WHERE id = ?", MentorStore.utc(java.time.Instant.now().minus(java.time.Duration.ofHours(25))), posts.get(3));
        as(asker);
        ask(false);
        send(post("/api/mentor/posts"), question("다시 열한 번째", "본문", false)).andExpect(status().isTooManyRequests());
    }

    @Test void onlyAskerAcceptsAndCanChange() throws Exception {
        String post = ask(true);
        String other = ask(false);
        as(mentor);
        String first = id(reply(post, "ANSWER", "첫 답변").andExpect(status().isCreated()));
        String second = id(reply(post, "ANSWER", "둘째 답변").andExpect(status().isCreated()));
        String elsewhere = id(reply(other, "ANSWER", "다른 글의 답변").andExpect(status().isCreated()));
        String comment = id(reply(post, "COMMENT", "댓글").andExpect(status().isCreated()));
        String tip = data(send(post("/api/mentor/posts"), tip()).andExpect(status().isCreated())).path("id").asString();
        accept(tip, first).andExpect(status().isBadRequest());
        accept(post, first).andExpect(status().isForbidden());
        as(reader);
        accept(post, first).andExpect(status().isForbidden());

        as(asker);
        for (String bad : List.of(elsewhere, comment, id())) accept(post, bad).andExpect(status().isBadRequest());
        send(put("/api/mentor/posts/" + post + "/accepted"), Map.of()).andExpect(status().isBadRequest());
        send(put("/api/mentor/posts/" + post + "/accepted"), Map.of("replyId", 1)).andExpect(status().isBadRequest());
        send(put("/api/mentor/posts/" + post + "/accepted"), Map.of("replyId", first, "anonymous", false)).andExpect(status().isBadRequest());
        accept(id(), first).andExpect(status().isNotFound());

        accept(post, second).andExpect(status().isOk()).andExpect(jsonPath("$.data.solved").value(true))
                .andExpect(jsonPath("$.data.replies[0].id").value(second)).andExpect(jsonPath("$.data.replies[0].accepted").value(true))
                .andExpect(jsonPath("$.data.replies[1].id").value(first)).andExpect(jsonPath("$.data.replies[1].accepted").value(false))
                .andExpect(jsonPath("$.data.version").value(1)).andExpect(jsonPath("$.data.edited").value(false));
        accept(post, first).andExpect(status().isOk()).andExpect(jsonPath("$.data.replies[0].id").value(first))
                .andExpect(jsonPath("$.data.replies[0].accepted").value(true)).andExpect(jsonPath("$.data.replies[1].accepted").value(false));
        var cleared = new LinkedHashMap<String, Object>();
        cleared.put("replyId", null);
        send(put("/api/mentor/posts/" + post + "/accepted"), cleared).andExpect(status().isOk()).andExpect(jsonPath("$.data.solved").value(false))
                .andExpect(jsonPath("$.data.replies[0].accepted").value(false));

        jdbc.update("UPDATE mentor_reply SET status = 'HIDDEN' WHERE id = ?", second);
        accept(post, second).andExpect(status().isBadRequest());

        // 채택한 답변을 지우면 채택이 풀린다
        accept(post, first).andExpect(status().isOk());
        as(mentor);
        perform(delete("/api/mentor/replies/" + first)).andExpect(status().isNoContent());
        perform(get("/api/mentor/posts/" + post)).andExpect(jsonPath("$.data.solved").value(false));
    }

    @Test void blockedWordsAndHiddenCharactersAreRejected() throws Exception {
        String post = ask(false);
        String comment = id(reply(post, "COMMENT", "댓글").andExpect(status().isCreated()));
        as(mentor);
        String answer = id(reply(post, "ANSWER", "답변").andExpect(status().isCreated()));
        for (String bad : List.of("시발", "보이지\u200B않는", "\u3164")) {
            as(asker);
            send(post("/api/mentor/posts"), question(bad, "본문", true)).andExpect(status().isBadRequest());
            send(post("/api/mentor/posts"), question("제목", bad, true)).andExpect(status().isBadRequest());
            send(put("/api/mentor/posts/" + post), edit(bad, "본문", 1)).andExpect(status().isBadRequest());
            send(put("/api/mentor/posts/" + post), edit("제목", bad, 1)).andExpect(status().isBadRequest());
            reply(post, "COMMENT", bad).andExpect(status().isBadRequest());
            send(put("/api/mentor/replies/" + comment), Map.of("body", bad, "version", 1)).andExpect(status().isBadRequest());
            as(mentor);
            reply(post, "ANSWER", bad).andExpect(status().isBadRequest());
            send(put("/api/mentor/replies/" + answer), Map.of("body", bad, "version", 1)).andExpect(status().isBadRequest());
        }
        assertEquals(1, count("SELECT COUNT(*) FROM mentor_post WHERE version = 1"));
        assertEquals(1, count("SELECT COUNT(*) FROM mentor_post"));
        assertEquals(2, count("SELECT COUNT(*) FROM mentor_reply WHERE version = 1"));
        assertEquals(2, count("SELECT COUNT(*) FROM mentor_reply"));
    }

    @Test void replyLengthLimitsDependOnTheStoredKind() throws Exception {
        String post = ask(false);
        reply(post, "COMMENT", "가".repeat(1001)).andExpect(status().isBadRequest());
        String comment = id(reply(post, "COMMENT", "가".repeat(1000)).andExpect(status().isCreated()));
        send(put("/api/mentor/replies/" + comment), Map.of("body", "가".repeat(1001), "version", 1)).andExpect(status().isBadRequest());
        reply(post, "COMMENT", "  ").andExpect(status().isBadRequest());
        as(mentor);
        reply(post, "ANSWER", "가".repeat(5001)).andExpect(status().isBadRequest());
        String answer = id(reply(post, "ANSWER", "첫 줄\r\n" + "가".repeat(4996)).andExpect(status().isCreated()));
        send(put("/api/mentor/replies/" + answer), Map.of("body", "가".repeat(5000), "version", 1)).andExpect(status().isOk());
    }

    private static String id() { return UUID.randomUUID().toString(); }
    private static Map<String, Object> question(String title, String body, boolean anonymous) {
        return new LinkedHashMap<>(Map.of("kind", "QUESTION", "title", title, "body", body, "topic", "면접", "jobGroup", "개발", "anonymous", anonymous));
    }
    private static Map<String, Object> tip() {
        return Map.of("kind", "TIP", "title", "팁", "body", "본문", "topic", "면접", "jobGroup", "개발");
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
    private static String raw(ResultActions result) throws Exception {
        return result.andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
    }
    private void noAsker(ResultActions result) throws Exception {
        String body = raw(result);
        assertFalse(body.isEmpty());
        assertFalse(body.contains(asker.getId()), body);
        assertFalse(body.contains(ASKER_NICK), body);
    }
    private JsonNode data(ResultActions result) throws Exception { return mapper.readTree(raw(result)).path("data"); }
    private String id(ResultActions result) throws Exception { return data(result).path("id").asString(); }
    private void agree() throws Exception { perform(post("/api/mentor/rules/agreement")).andExpect(status().isNoContent()); }
    private String ask(boolean anonymous) throws Exception {
        return id(send(post("/api/mentor/posts"), question("질문", "본문", anonymous)).andExpect(status().isCreated()));
    }
    private ResultActions reply(String post, String kind, String body) throws Exception {
        return send(post("/api/mentor/posts/" + post + "/replies"), Map.of("kind", kind, "body", body));
    }
    private ResultActions accept(String post, String reply) throws Exception {
        return send(put("/api/mentor/posts/" + post + "/accepted"), Map.of("replyId", reply));
    }
    private int count(String sql) { return jdbc.queryForObject(sql, Integer.class); }
}
