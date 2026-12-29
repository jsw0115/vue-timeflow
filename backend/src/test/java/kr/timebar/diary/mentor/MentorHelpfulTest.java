// 도움됐어요 남기기·되돌리기의 대상 검사와 비슷한 질문 추천을 H2로 확인한다.
package kr.timebar.diary.mentor;

import kr.timebar.diary.auth.*;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ApiExceptionHandler;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.security.AuthUserPrincipal;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringJUnitConfig(FeatureTestConfig.class)
class MentorHelpfulTest {
    @Autowired MentorContentService content;
    @Autowired UserRoleStore roles;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;
    MentorTestAccounts accounts;
    UserEntity mentor, asker, reader;

    @BeforeEach void setup() {
        for (String table : List.of("feature_block", "mentor_post", "mentor_reply", "mentor_helpful", "mentor_rules_agreement", "mentor_profile", "mentor_application", "user_role", "users"))
            jdbc.update("DELETE FROM " + table);
        accounts = new MentorTestAccounts(users, jdbc, roles);
        mentor = accounts.mentor(id(), "선배님");
        asker = accounts.user(id(), "질문자");
        reader = accounts.user(id(), "독자");
        for (var account : List.of(mentor, asker, reader)) content.agree(account.getId());
    }

    @Test void helpfulCountsOncePerPersonAndCanBeUndone() {
        String tip = tip("팁");
        assertMarks(1, true, content.helpful(reader.getId(), "TIP", tip, true));
        assertMarks(1, true, content.helpful(reader.getId(), "TIP", tip, true));
        assertMarks(2, true, content.helpful(asker.getId(), "TIP", tip, true));
        assertEquals(2L, content.get(reader.getId(), tip).get("helpfulCount"));
        assertEquals(true, content.get(reader.getId(), tip).get("helped"));
        assertMarks(1, false, content.helpful(reader.getId(), "TIP", tip, false));
        assertMarks(1, false, content.helpful(reader.getId(), "TIP", tip, false));

        String question = question(asker, "질문", false);
        String answer = answer(question);
        assertMarks(1, true, content.helpful(asker.getId(), "ANSWER", answer, true));
        assertMarks(0, false, content.helpful(asker.getId(), "ANSWER", answer, false));

        // 지운 질문의 답변은 상세에서 보이므로 도움됐어요도 남는다
        content.delete(asker.getId(), question);
        assertMarks(1, true, content.helpful(reader.getId(), "ANSWER", answer, true));

        // 정지 계정은 남기지 못한다
        accounts.suspend(reader);
        rejects(ErrorCode.ACCOUNT_DISABLED, () -> content.helpful(reader.getId(), "TIP", tip, true));
    }

    @Test void cannotMarkOwnOrInvisibleTarget() {
        String tip = tip("팁"), question = question(asker, "질문", false), answer = answer(question);
        String comment = reply(reader, question, "COMMENT");
        for (boolean on : new boolean[] {true, false}) {
            rejects(ErrorCode.VALIDATION_FAILED, () -> content.helpful(mentor.getId(), "TIP", tip, on));
            rejects(ErrorCode.VALIDATION_FAILED, () -> content.helpful(mentor.getId(), "ANSWER", answer, on));
        }
        rejects(ErrorCode.VALIDATION_FAILED, () -> content.helpful(reader.getId(), "QUESTION", question, true));
        rejects(ErrorCode.NOT_FOUND, () -> content.helpful(reader.getId(), "TIP", question, true));
        rejects(ErrorCode.NOT_FOUND, () -> content.helpful(reader.getId(), "ANSWER", comment, true));
        rejects(ErrorCode.NOT_FOUND, () -> content.helpful(reader.getId(), "ANSWER", tip, true));

        // 숨긴 질문의 답변, 숨긴 답변, 숨긴 팁
        jdbc.update("UPDATE mentor_post SET status = 'HIDDEN' WHERE id = ?", question);
        rejects(ErrorCode.NOT_FOUND, () -> content.helpful(reader.getId(), "ANSWER", answer, true));
        jdbc.update("UPDATE mentor_post SET status = 'VISIBLE' WHERE id = ?", question);
        jdbc.update("UPDATE mentor_reply SET status = 'HIDDEN' WHERE id = ?", answer);
        rejects(ErrorCode.NOT_FOUND, () -> content.helpful(reader.getId(), "ANSWER", answer, true));
        jdbc.update("UPDATE mentor_reply SET status = 'VISIBLE' WHERE id = ?", answer);

        jdbc.update("UPDATE mentor_post SET status = 'HIDDEN' WHERE id = ?", tip);
        rejects(ErrorCode.NOT_FOUND, () -> content.helpful(reader.getId(), "TIP", tip, true));
        jdbc.update("UPDATE mentor_post SET status = 'VISIBLE' WHERE id = ?", tip);

        // 차단은 어느 쪽이 걸었든 404
        for (var pair : List.of(List.of(reader, mentor), List.of(mentor, reader))) {
            block(pair.get(0), pair.get(1));
            rejects(ErrorCode.NOT_FOUND, () -> content.helpful(reader.getId(), "TIP", tip, true));
            rejects(ErrorCode.NOT_FOUND, () -> content.helpful(reader.getId(), "ANSWER", answer, true));
            jdbc.update("DELETE FROM feature_block");
        }
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM mentor_helpful", Integer.class));

        // 익명 질문자와의 차단은 다른 사람 답변에 영향이 없다
        String anonymous = question(asker, "익명 질문", true), other = answer(anonymous);
        block(reader, asker);
        assertMarks(1, true, content.helpful(reader.getId(), "ANSWER", other, true));
    }

    @Test void questionHelpfulSortUsesAnswerTotals() {
        String two = question(asker, "답변 둘", false), one = question(asker, "답변 하나", false), none = question(asker, "답변 없음", false);
        String first = answer(two), second = answer(two), only = answer(one);
        content.helpful(reader.getId(), "ANSWER", first, true);
        content.helpful(reader.getId(), "ANSWER", second, true);
        content.helpful(reader.getId(), "ANSWER", only, true);

        var items = items(content.list(reader.getId(), "QUESTION", null, null, null, "helpful", 0));
        assertEquals(List.of(two, one, none), items.stream().map(item -> item.get("id")).toList());
        assertEquals(List.of(2L, 1L, 0L), items.stream().map(item -> item.get("helpfulCount")).toList());
    }

    @Test void similarReturnsAtMostFiveByMatchedWords() {
        String three = question(asker, "이직 면접 준비", true);
        answer(three);
        String two = question(asker, "면접 준비 방법", false);
        var ones = new ArrayList<String>();
        for (int i = 0; i < 5; i++) ones.add(question(asker, "면접 후기 " + i, false));
        String deleted = question(asker, "이직 면접 준비 삭제", false);
        answer(deleted);
        content.delete(asker.getId(), deleted);
        String hidden = question(asker, "이직 면접 준비 숨김", false);
        jdbc.update("UPDATE mentor_post SET status = 'HIDDEN' WHERE id = ?", hidden);
        var blockedAuthor = accounts.user(id(), "차단");
        content.agree(blockedAuthor.getId());
        question(blockedAuthor, "이직 면접 준비 차단", false);
        block(reader, blockedAuthor);
        tip("이직 면접 준비 팁");

        // 많이 맞는 순, 같으면 최신순. 다섯 건까지
        var found = content.similar(reader.getId(), "이직 면접 준비");
        assertEquals(List.of(three, two, ones.get(4), ones.get(3), ones.get(2)), found.stream().map(item -> item.get("id")).toList());
        assertEquals(Set.of("id", "title", "answerCount"), found.get(0).keySet());
        assertEquals(1L, found.get(0).get("answerCount"));

        // 한 글자 낱말은 버리고, 다른 낱말 다섯 개까지만 본다. 같은 낱말은 한 번만 센다
        assertEquals(List.of(), content.similar(reader.getId(), "면 접 ?"));
        assertEquals(List.of(), content.similar(reader.getId(), "   "));
        assertEquals(List.of(), content.similar(reader.getId(), "가가 나나 다다 라라 마마 면접"));
        assertEquals(two, content.similar(reader.getId(), "후기 후기 면접 준비 방법").get(0).get("id"));
        // %와 _는 글자 그대로
        assertEquals(List.of(), content.similar(reader.getId(), "%% __"));
        // 질문자를 차단해도 익명 질문은 남는다. 함께 사라지면 작성자를 알 수 있다
        block(reader, asker);
        assertEquals(List.of(three), content.similar(reader.getId(), "이직 면접 준비").stream().map(item -> item.get("id")).toList());
    }

    @Test void routesExposeHelpfulAndSimilar() throws Exception {
        String tip = tip("팁");
        String question = question(asker, "이직 준비", false);
        var mvc = MockMvcBuilders.standaloneSetup(new MentorContentController(content)).setControllerAdvice(new ApiExceptionHandler()).build();
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(new AuthUserPrincipal(
                reader.getId(), reader.getEmail(), reader.getRole().name(), null, null, reader.getAuthVersion()), null, List.of()));
        try {
            mvc.perform(put("/api/mentor/helpful/TIP/" + tip)).andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.helpfulCount").value(1)).andExpect(jsonPath("$.data.helped").value(true));
            mvc.perform(delete("/api/mentor/helpful/TIP/" + tip)).andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.helpfulCount").value(0)).andExpect(jsonPath("$.data.helped").value(false));
            mvc.perform(get("/api/mentor/questions/similar").param("title", "이직")).andExpect(status().isOk())
                    .andExpect(jsonPath("$.data[0].id").value(question));
            mvc.perform(get("/api/mentor/questions/similar")).andExpect(status().isBadRequest());
        } finally {
            SecurityContextHolder.clearContext();
        }
    }

    private static String id() { return UUID.randomUUID().toString(); }
    private void block(UserEntity user, UserEntity target) {
        jdbc.update("INSERT INTO feature_block (user_id, target_id) VALUES (?, ?)", user.getId(), target.getId());
    }
    private String tip(String title) { return post(mentor, "TIP", title, false); }
    private String question(UserEntity author, String title, boolean anonymous) { return post(author, "QUESTION", title, anonymous); }
    private String post(UserEntity author, String kind, String title, boolean anonymous) {
        String post = (String) content.create(author.getId(), new LinkedHashMap<>(Map.of("kind", kind, "title", title, "body", "본문",
                "topic", "면접", "jobGroup", "개발", "anonymous", anonymous))).get("id");
        // 하루 질문 한도에 걸리지 않고 최신순이 흔들리지 않게 앞선 글을 과거로 민다
        jdbc.update("UPDATE mentor_post SET created_at = DATEADD('DAY', -2, created_at) WHERE id <> ?", post);
        return post;
    }
    private String answer(String question) { return reply(mentor, question, "ANSWER"); }
    private String reply(UserEntity author, String post, String kind) {
        return (String) content.reply(author.getId(), post, new LinkedHashMap<>(Map.of("kind", kind, "body", "답글"))).get("id");
    }
    private static void assertMarks(long count, boolean helped, Map<String, Object> result) {
        assertEquals(Map.of("helpfulCount", count, "helped", helped), result);
    }
    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> items(Map<String, Object> list) { return (List<Map<String, Object>>) list.get("items"); }
    private static void rejects(ErrorCode code, Runnable call) {
        assertEquals(code, assertThrows(ApiException.class, call::run).errorCode());
    }
}
