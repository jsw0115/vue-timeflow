// 선배 글 지우기, 자격이 바뀐 뒤의 지난 글, 계정 자료를 지울 때 남는 것을 확인한다.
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

import java.time.Instant;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

@SpringJUnitConfig(FeatureTestConfig.class)
class MentorDeletionTest {
    @Autowired MentorContentService content;
    @Autowired UserRoleStore roles;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;
    MentorTestAccounts accounts;
    UserEntity asker, mentor, other;

    @BeforeEach void setup() {
        for (String table : List.of("mentor_post", "mentor_reply", "mentor_helpful", "mentor_report", "mentor_rules_agreement", "mentor_profile", "mentor_application", "user_role", "users"))
            jdbc.update("DELETE FROM " + table);
        accounts = new MentorTestAccounts(users, jdbc, roles);
        asker = accounts.user(UUID.randomUUID().toString(), "질문자");
        mentor = accounts.mentor(UUID.randomUUID().toString(), "선배");
        other = accounts.mentor(UUID.randomUUID().toString(), "다른선배");
        for (var account : List.of(asker, mentor, other)) content.agree(account.getId());
    }

    @Test void deletingUnansweredQuestionRemovesIt() {
        String post = ask(false);
        reply(other, post, "COMMENT");
        assertEquals(List.of(post), listed());
        content.delete(asker.getId(), post);

        assertCode(ErrorCode.NOT_FOUND, () -> content.get(asker.getId(), post));
        assertEquals(List.of(), listed());
        assertEquals("|", jdbc.queryForObject("SELECT CONCAT(title, '|', body) FROM mentor_post WHERE id = ?", String.class, post));
    }

    @Test void deletingAnsweredQuestionKeepsAnswers() {
        String post = ask(false);
        String answer = reply(mentor, post, "ANSWER");
        assertEquals(List.of(post), listed());
        content.delete(asker.getId(), post);
        assertEquals("|", jdbc.queryForObject("SELECT CONCAT(title, '|', body) FROM mentor_post WHERE id = ?", String.class, post));

        var detail = content.get(other.getId(), post);
        assertEquals(true, detail.get("deleted"));
        assertFalse(detail.containsKey("title"));
        assertFalse(detail.containsKey("body"));
        assertEquals(List.of(answer), replyIds(detail));
        assertEquals(List.of(), listed());
        assertCode(ErrorCode.CONFLICT, () -> reply(other, post, "ANSWER"));
        assertCode(ErrorCode.CONFLICT, () -> reply(other, post, "COMMENT"));
        assertCode(ErrorCode.CONFLICT, () -> content.update(asker.getId(), post, edit("되살리기", 2)));
        assertCode(ErrorCode.CONFLICT, () -> content.accept(asker.getId(), post, Map.of("replyId", answer)));
        assertCode(ErrorCode.NOT_FOUND, () -> content.delete(asker.getId(), post));

        // 남은 답변까지 지워지면 글도 없어진다
        content.deleteReply(mentor.getId(), answer);
        assertCode(ErrorCode.NOT_FOUND, () -> content.get(other.getId(), post));
    }

    @Test void editedAcceptedAnswerIsMarked() {
        String post = ask(false);
        String answer = reply(mentor, post, "ANSWER");
        content.accept(asker.getId(), post, Map.of("replyId", answer));
        var edited = content.updateReply(mentor.getId(), answer, Map.of("body", "고친 답", "version", 1));
        assertEquals(true, edited.get("edited"));
        assertEquals(true, edited.get("accepted"));
    }

    @Test void deletingAcceptedAnswerClearsAcceptance() {
        String post = ask(false);
        String answer = reply(mentor, post, "ANSWER");
        content.accept(asker.getId(), post, Map.of("replyId", answer));
        content.deleteReply(mentor.getId(), answer);
        assertEquals(false, content.get(asker.getId(), post).get("solved"));
        assertNull(accepted(post));
    }

    /** MySQL은 ID를 대소문자 없이 비교한다. 받은 글자를 그대로 저장하면 채택 표시가 어느 답변에도 안 붙는다. */
    @Test void acceptStoresTheIdOfTheReplyRow() {
        String post = ask(false);
        String answer = reply(mentor, post, "ANSWER");
        jdbc.execute("ALTER TABLE mentor_reply ALTER COLUMN id SET DATA TYPE VARCHAR_IGNORECASE(26)");
        try {
            var detail = content.accept(asker.getId(), post, Map.of("replyId", answer.toLowerCase(Locale.ROOT)));
            assertEquals(answer, accepted(post));
            assertEquals(true, replies(detail).get(0).get("accepted"));
        } finally {
            jdbc.execute("ALTER TABLE mentor_reply ALTER COLUMN id SET DATA TYPE VARCHAR(26)");
        }
    }

    @Test void replyStoresTheIdOfThePostRow() {
        String post = ask(false);
        jdbc.execute("ALTER TABLE mentor_post ALTER COLUMN id SET DATA TYPE VARCHAR_IGNORECASE(26)");
        try {
            reply(mentor, post.toLowerCase(Locale.ROOT), "ANSWER");
            assertEquals(post, jdbc.queryForObject("SELECT post_id FROM mentor_reply", String.class));
        } finally {
            jdbc.execute("ALTER TABLE mentor_post ALTER COLUMN id SET DATA TYPE VARCHAR(26)");
        }
    }

    @Test void expiredMentorCanOnlyDelete() {
        String tip = tip(mentor);
        String post = ask(false);
        String answer = reply(mentor, post, "ANSWER");
        accounts.expire(mentor);

        assertCode(ErrorCode.FORBIDDEN, () -> content.update(mentor.getId(), tip, edit("고침", 1)));
        assertCode(ErrorCode.FORBIDDEN, () -> content.updateReply(mentor.getId(), answer, Map.of("body", "고침", "version", 1)));
        assertEquals("expired", badge(content.get(asker.getId(), tip)).get("state"));
        content.delete(mentor.getId(), tip);
        content.deleteReply(mentor.getId(), answer);
    }

    @Test void revokedMentorPostsHaveNoBadge() {
        String tip = tip(mentor);
        jdbc.update("UPDATE mentor_application SET status = 'REVOKED' WHERE user_id = ?", mentor.getId());
        roles.replace(mentor.getId(), EnumSet.noneOf(AccountRole.class), "seed");

        var detail = content.get(asker.getId(), tip);
        assertEquals("member", author(detail).get("kind"));
        assertNull(author(detail).get("badge"));
        content.delete(mentor.getId(), tip);
    }

    @Test void suspendedAuthorsReplyIsClosed() {
        String post = ask(false);
        reply(mentor, post, "ANSWER");
        accounts.suspend(mentor);
        assertEquals(Map.of("kind", "closed"), replies(content.get(asker.getId(), post)).get(0).get("author"));
    }

    @Test void purgedAccountLeavesNoContentOrLink() {
        // asker를 지운다. 자기 글은 네 가지 상태이고, 남의 글에는 채택된 답변이 아닌 댓글을, 남의 답변에는 댓글을 달았다
        String answered = ask(false), anonymous = ask(true), deletedByAsker = ask(false), unanswered = ask(false), hidden = ask(false);
        String kept = reply(mentor, answered, "ANSWER");
        content.accept(asker.getId(), answered, Map.of("replyId", kept));
        reply(mentor, anonymous, "ANSWER");
        reply(mentor, deletedByAsker, "ANSWER");
        content.delete(asker.getId(), deletedByAsker);
        String strangersComment = reply(other, unanswered, "COMMENT");
        reply(mentor, hidden, "ANSWER");
        jdbc.update("UPDATE mentor_post SET status = 'HIDDEN' WHERE id = ?", hidden);
        String theirs = tip(mentor);
        String myComment = reply(asker, theirs, "COMMENT");
        reply(asker, answered, "COMMENT");

        helpful("TIP", theirs, asker);
        helpful("ANSWER", strangersComment, mentor);
        report("POST", unanswered, mentor.getId(), null);
        report("REPLY", strangersComment, mentor.getId(), null);
        report("REPLY", myComment, mentor.getId(), null);
        report("POST", theirs, asker.getId(), null);
        report("PROFILE", asker.getId(), mentor.getId(), null);
        String audited = report("POST", theirs, mentor.getId(), asker.getId());

        content.forget(asker.getId());

        for (String column : List.of("mentor_post.author_id", "mentor_reply.author_id", "mentor_helpful.user_id", "mentor_helpful.target_id",
                "mentor_report.reporter_id", "mentor_report.target_id", "mentor_rules_agreement.user_id")) {
            var at = column.split("\\.");
            assertEquals(0, count(at[0] + " WHERE " + at[1] + " = ?", asker.getId()), column);
        }
        assertEquals(List.of(audited), jdbc.queryForList("SELECT id FROM mentor_report", String.class));
        assertEquals(asker.getId(), jdbc.queryForObject("SELECT handler_id FROM mentor_report", String.class));
        assertEquals(0, count("mentor_helpful"));
        assertEquals(0, count("mentor_post WHERE id = ?", unanswered));
        assertEquals(0, count("mentor_reply WHERE id = ?", strangersComment));
        assertEquals(0, count("mentor_reply WHERE id = ?", myComment));
        assertEquals(0, count("mentor_post WHERE kind = 'QUESTION' AND (title <> '' OR body <> '')"), "남긴 질문의 제목·본문은 비운다");
        // 숨긴 질문은 숨긴 채 남는다. 남의 답변이 다시 열리지 않는다
        assertEquals("HIDDEN", jdbc.queryForObject("SELECT status FROM mentor_post WHERE id = ?", String.class, hidden));
        assertCode(ErrorCode.NOT_FOUND, () -> content.get(mentor.getId(), hidden));

        for (String post : List.of(answered, anonymous, deletedByAsker)) {
            var detail = content.get(mentor.getId(), post);
            assertEquals(true, detail.get("deleted"));
            assertFalse(detail.containsKey("body"));
            assertEquals(post.equals(anonymous) ? "anonymous" : "closed", author(detail).get("kind"));
            assertEquals(1, replies(detail).size(), "남의 답변만 남는다");
        }
    }

    /** 질문과 남의 답변이 남아 신고도 남지만, 신고할 때의 글은 비운다. */
    @Test void purgeClearsTheReportedWordingOfAKeptQuestion() {
        String post = ask(false);
        reply(mentor, post, "ANSWER");
        String report = report("POST", post, mentor.getId(), null);
        jdbc.update("UPDATE mentor_report SET reported_title = '질문 제목', reported_body = '본문' WHERE id = ?", report);
        content.forget(asker.getId());
        assertEquals(1, count("mentor_report WHERE id = ? AND reported_title IS NULL AND reported_body IS NULL", report));
    }

    @Test void purgeKeepsAQuestionWithOnlyAHiddenAnswer() {
        String post = ask(false);
        String answer = reply(mentor, post, "ANSWER");
        jdbc.update("UPDATE mentor_reply SET status = 'HIDDEN' WHERE id = ?", answer);
        content.forget(asker.getId());
        assertEquals(1, count("mentor_post WHERE id = ? AND author_id = '' AND title = '' AND body = ''", post));
        assertEquals(1, count("mentor_reply WHERE id = ?", answer));
    }

    @Test void purgeRemovesAQuestionWithOnlyADeletedAnswer() {
        String post = ask(false);
        content.deleteReply(mentor.getId(), reply(mentor, post, "ANSWER"));
        content.forget(asker.getId());
        assertEquals(0, count("mentor_post"));
        assertEquals(0, count("mentor_reply"));
    }

    @Test void purgingAnAnswererClearsAcceptance() {
        String post = ask(false);
        String answer = reply(mentor, post, "ANSWER");
        content.accept(asker.getId(), post, Map.of("replyId", answer));
        String mine = tip(mentor);
        reply(other, mine, "COMMENT");
        helpful("ANSWER", answer, asker);
        helpful("TIP", mine, asker);

        content.forget(mentor.getId());

        assertNull(accepted(post));
        assertEquals(0, count("mentor_reply"));
        assertEquals(0, count("mentor_post WHERE kind = 'TIP'"));
        assertEquals(0, count("mentor_helpful"));
        assertEquals(1, count("mentor_post WHERE id = ? AND status = 'VISIBLE'", post));
    }

    private int count(String from, Object... args) { return jdbc.queryForObject("SELECT COUNT(*) FROM " + from, Integer.class, args); }
    private String accepted(String post) { return jdbc.queryForObject("SELECT accepted_reply_id FROM mentor_post WHERE id = ?", String.class, post); }
    private void helpful(String kind, String target, UserEntity by) { jdbc.update("INSERT INTO mentor_helpful VALUES (?, ?, ?)", kind, target, by.getId()); }
    private String report(String kind, String target, String reporter, String handler) {
        String id = UlidGenerator.newUlid();
        jdbc.update("INSERT INTO mentor_report (id, target_kind, target_id, reporter_id, reason, status, handler_id, created_at) VALUES (?, ?, ?, ?, 'SPAM', 'PENDING', ?, ?)",
                id, kind, target, reporter, handler, MentorStore.utc(Instant.now()));
        return id;
    }
    private String ask(boolean anonymous) {
        var body = body("질문 제목");
        body.put("kind", "QUESTION");
        body.put("anonymous", anonymous);
        return (String) content.create(asker.getId(), body).get("id");
    }
    private String tip(UserEntity by) {
        var body = body("팁 제목");
        body.put("kind", "TIP");
        return (String) content.create(by.getId(), body).get("id");
    }
    private static Map<String, Object> body(String title) {
        return new HashMap<>(Map.of("title", title, "body", "본문", "topic", MentorValues.TOPICS.iterator().next(), "jobGroup", MentorValues.JOB_GROUPS.iterator().next()));
    }
    private static Map<String, Object> edit(String title, int version) {
        var body = body(title);
        body.put("version", version);
        return body;
    }
    private String reply(UserEntity by, String post, String kind) {
        return (String) content.reply(by.getId(), post, Map.of("kind", kind, "body", "답글")).get("id");
    }
    @SuppressWarnings("unchecked") private List<Object> listed() {
        return ((List<Map<String, Object>>) content.list(asker.getId(), null, null, null, null, "latest", 0).get("items")).stream().map(item -> item.get("id")).toList();
    }
    @SuppressWarnings("unchecked") private static List<Map<String, Object>> replies(Map<String, Object> detail) { return (List<Map<String, Object>>) detail.get("replies"); }
    private static List<Object> replyIds(Map<String, Object> detail) { return replies(detail).stream().map(reply -> reply.get("id")).toList(); }
    @SuppressWarnings("unchecked") private static Map<String, Object> author(Map<String, Object> view) { return (Map<String, Object>) view.get("author"); }
    @SuppressWarnings("unchecked") private static Map<String, Object> badge(Map<String, Object> view) { return (Map<String, Object>) author(view).get("badge"); }
    private static void assertCode(ErrorCode code, org.junit.jupiter.api.function.Executable action) {
        assertEquals(code, assertThrows(ApiException.class, action).errorCode());
    }
}
