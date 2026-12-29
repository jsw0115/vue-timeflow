// 차단 관계가 이름이 보이는 선배 글만 가리고, 익명 질문에서는 작성자를 알 단서가 되지 않는지 확인한다.
package kr.timebar.diary.mentor;

import kr.timebar.diary.auth.*;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.feature.FeatureTestConfig;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

@SpringJUnitConfig(FeatureTestConfig.class)
class MentorBlockTest {
    @Autowired MentorContentService content;
    @Autowired UserRoleStore roles;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;
    UserEntity asker, mentor, other;

    @BeforeEach void setup() {
        for (String table : List.of("feature_block", "mentor_post", "mentor_reply", "mentor_helpful", "mentor_rules_agreement", "mentor_profile", "mentor_application", "user_role", "users"))
            jdbc.update("DELETE FROM " + table);
        var accounts = new MentorTestAccounts(users, jdbc, roles);
        asker = accounts.user(UlidGenerator.newUlid(), "질문자닉");
        mentor = accounts.mentor(UlidGenerator.newUlid(), "선배닉");
        other = accounts.mentor(UlidGenerator.newUlid(), "제삼자닉");
        for (var account : List.of(asker, mentor, other)) {
            content.agree(account.getId());
        }
    }

    @Test void namedContentIsHiddenBothWays() {
        String theirs = ask(mentor, false), tip = tip(mentor), mine = ask(asker, false);
        String answer = reply(mentor, mine, "ANSWER");
        String comment = reply(mentor, mine, "COMMENT");
        String kept = reply(other, mine, "ANSWER");
        helpful("ANSWER", answer, other);

        for (var pair : List.of(List.of(asker, mentor), List.of(mentor, asker))) {
            block(pair.get(0), pair.get(1));
            assertEquals(List.of(mine), ids(list(asker, null)));
            assertEquals(List.of(), ids(list(asker, "팁")));
            assertEquals(List.of(mine), ids(list(asker, "본문")));
            for (String hidden : List.of(theirs, tip)) status(ErrorCode.NOT_FOUND, () -> content.get(asker.getId(), hidden));
            // 상대도 내 글이 안 보인다
            status(ErrorCode.NOT_FOUND, () -> content.get(mentor.getId(), mine));
            assertFalse(ids(list(mentor, null)).contains(mine));
            var view = content.get(asker.getId(), mine);
            assertEquals(List.of(kept), replyIds(view));
            assertEquals(1L, view.get("answerCount"));
            assertEquals(0L, view.get("helpfulCount"));
            assertEquals(1L, list(asker, null).get(0).get("answerCount"));
            status(ErrorCode.VALIDATION_FAILED, () -> content.accept(asker.getId(), mine, Map.of("replyId", answer)));
            // 관계없는 사람은 그대로 본다
            assertEquals(List.of(answer, comment, kept), replyIds(content.get(other.getId(), mine)));
            jdbc.update("DELETE FROM feature_block");
        }
        assertEquals(1L, content.get(asker.getId(), mine).get("helpfulCount"));
    }

    @Test void cannotReplyToBlockedNamedPost() {
        String post = ask(asker, false);
        String comment = reply(mentor, post, "COMMENT");
        String foreign = reply(other, post, "COMMENT");
        for (var pair : List.of(List.of(asker, mentor), List.of(mentor, asker))) {
            block(pair.get(0), pair.get(1));
            for (String kind : List.of("ANSWER", "COMMENT")) status(ErrorCode.FORBIDDEN, () -> reply(mentor, post, kind));
            status(ErrorCode.FORBIDDEN, () -> content.updateReply(mentor.getId(), comment, Map.of("body", "고침", "version", 1)));
            // 글 지우기와 남의 답글 지우기는 읽기처럼 404, 채택은 글 잠금을 지나므로 403
            status(ErrorCode.NOT_FOUND, () -> content.delete(mentor.getId(), post));
            status(ErrorCode.FORBIDDEN, () -> content.accept(mentor.getId(), post, Map.of("replyId", comment)));
            status(ErrorCode.NOT_FOUND, () -> content.deleteReply(mentor.getId(), foreign));
            jdbc.update("DELETE FROM feature_block");
        }
        block(asker, mentor);
        // 숨긴 글은 차단 여부와 상관없이 없는 글이다
        jdbc.update("UPDATE mentor_post SET status = 'HIDDEN' WHERE id = ?", post);
        status(ErrorCode.NOT_FOUND, () -> reply(mentor, post, "COMMENT"));
        // 가려진 글에 단 자기 답글은 지울 수 있다
        jdbc.update("UPDATE mentor_post SET status = 'VISIBLE' WHERE id = ?", post);
        content.deleteReply(mentor.getId(), comment);
        assertEquals("DELETED", jdbc.queryForObject("SELECT status FROM mentor_reply WHERE id = ?", String.class, comment));
    }

    @Test void deletedNamedQuestionOfBlockedAuthorIsHidden() {
        String post = ask(asker, false);
        reply(mentor, post, "ANSWER");
        content.delete(asker.getId(), post);
        block(other, asker);
        status(ErrorCode.NOT_FOUND, () -> content.get(other.getId(), post));
        assertEquals(true, content.get(mentor.getId(), post).get("deleted"));
    }

    @Test void anonymousQuestionIsNeverHiddenOrRefused() {
        String post = ask(asker, true);
        String comment = reply(asker, post, "COMMENT");
        helpful("ANSWER", reply(other, post, "ANSWER"), mentor);
        var detail = content.get(mentor.getId(), post);
        var listed = list(mentor, null);

        for (var pair : List.of(List.of(asker, mentor), List.of(mentor, asker))) {
            block(pair.get(0), pair.get(1));
            // 차단 전과 한 글자도 다르지 않아야 작성자를 알 수 없다
            assertEquals(detail, content.get(mentor.getId(), post));
            assertEquals(listed, list(mentor, null));
            status(ErrorCode.FORBIDDEN, () -> content.updateReply(mentor.getId(), comment, Map.of("body", "남의 것", "version", 1)));
            status(ErrorCode.FORBIDDEN, () -> content.deleteReply(mentor.getId(), comment));
            status(ErrorCode.FORBIDDEN, () -> content.delete(mentor.getId(), post));
            for (String kind : List.of("ANSWER", "COMMENT")) assertNotNull(reply(mentor, post, kind));
            jdbc.update("DELETE FROM feature_block");
            jdbc.update("DELETE FROM mentor_reply WHERE author_id = ?", mentor.getId());
        }
    }

    @Test void askerDoesNotSeeBlockedRepliesOnOwnAnonymousQuestion() {
        String post = ask(asker, true);
        String answer = reply(mentor, post, "ANSWER");
        String comment = reply(mentor, post, "COMMENT");
        String mine = reply(asker, post, "COMMENT");
        String kept = reply(other, post, "ANSWER");
        helpful("ANSWER", answer, other);
        block(asker, mentor);

        var view = content.get(asker.getId(), post);
        assertEquals(List.of(mine, kept), replyIds(view));
        assertEquals(1L, view.get("answerCount"));
        assertEquals(0L, view.get("helpfulCount"));
        assertEquals(1L, list(asker, null).get(0).get("answerCount"));
        assertEquals(0L, list(asker, null).get(0).get("helpfulCount"));
        status(ErrorCode.VALIDATION_FAILED, () -> content.accept(asker.getId(), post, Map.of("replyId", answer)));
        assertEquals(List.of(answer, comment, mine, kept), replyIds(content.get(mentor.getId(), post)));
        assertEquals(List.of(answer, comment, mine, kept), replyIds(content.get(other.getId(), post)));

        // 이름이 보이는 답글은 그 작성자를 차단한 제삼자에게서는 빠진다
        block(other, mentor);
        assertEquals(List.of(mine, kept), replyIds(content.get(other.getId(), post)));

        // 질문자만 지운 질문을 연다: 남은 답변이 모두 차단한 사람의 것이면 질문자에게는 없는 글이다
        content.deleteReply(other.getId(), kept);
        content.delete(asker.getId(), post);
        status(ErrorCode.NOT_FOUND, () -> content.get(asker.getId(), post));
        assertEquals(true, content.get(mentor.getId(), post).get("deleted"));
    }

    @Test void pageStaysFullWithBlockedItems() {
        for (int i = 0; i < 21; i++) tip(other);
        var blocked = new ArrayList<String>();
        for (int i = 0; i < 5; i++) blocked.add(tip(mentor)); // 가장 새 글이라 읽은 뒤에 거르면 쪽이 모자란다
        block(asker, mentor);
        var page = content.list(asker.getId(), null, null, null, null, "latest", 0);
        assertEquals(20, ((List<?>) page.get("items")).size());
        assertEquals(true, page.get("hasNext"));
        @SuppressWarnings("unchecked") var items = (List<Map<String, Object>>) page.get("items");
        assertTrue(Collections.disjoint(ids(items), blocked));
    }

    private void block(UserEntity user, UserEntity target) {
        jdbc.update("INSERT INTO feature_block (user_id, target_id) VALUES (?, ?)", user.getId(), target.getId());
    }

    private void helpful(String kind, String target, UserEntity user) {
        jdbc.update("INSERT INTO mentor_helpful (target_kind, target_id, user_id) VALUES (?, ?, ?)", kind, target, user.getId());
    }

    private String ask(UserEntity author, boolean anonymous) {
        return (String) content.create(author.getId(), new LinkedHashMap<>(Map.of("kind", "QUESTION", "title", "제목", "body", "본문",
                "topic", MentorValues.TOPICS.iterator().next(), "jobGroup", MentorValues.JOB_GROUPS.iterator().next(), "anonymous", anonymous))).get("id");
    }

    private String tip(UserEntity author) {
        return (String) content.create(author.getId(), new LinkedHashMap<>(Map.of("kind", "TIP", "title", "팁", "body", "본문",
                "topic", MentorValues.TOPICS.iterator().next(), "jobGroup", MentorValues.JOB_GROUPS.iterator().next()))).get("id");
    }

    private String reply(UserEntity author, String post, String kind) {
        return (String) content.reply(author.getId(), post, Map.of("kind", kind, "body", "답글")).get("id");
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> list(UserEntity viewer, String query) {
        return (List<Map<String, Object>>) content.list(viewer.getId(), null, null, null, query, "latest", 0).get("items");
    }

    private static List<Object> ids(List<Map<String, Object>> items) {
        return items.stream().map(item -> item.get("id")).toList();
    }

    @SuppressWarnings("unchecked")
    private static List<Object> replyIds(Map<String, Object> detail) {
        return ids((List<Map<String, Object>>) detail.get("replies"));
    }

    private static void status(ErrorCode expected, Runnable action) {
        assertEquals(expected, assertThrows(ApiException.class, action::run).errorCode());
    }
}
