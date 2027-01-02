// 신고된 선배 글·답글을 30일 동안 쓴 사람에게만 보이고, 그 뒤에 다시 보이며, 관리자가 한 번만 가릴 수 있는지 H2에서 확인한다.
package kr.timebar.diary.mentor;

import kr.timebar.diary.auth.AccountRole;
import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.auth.UserRoleStore;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.security.AuthUserPrincipal;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import java.time.Duration;
import java.time.Instant;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

@SpringJUnitConfig(FeatureTestConfig.class)
class MentorTempHideTest {
    @Autowired MentorReportService reports;
    @Autowired MentorContentService content;
    @Autowired MentorProfileService profiles;
    @Autowired UserRoleStore roles;
    @Autowired FeatureStore store;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;
    private static final String TOLD = "신고가 들어와 운영자가 확인하는 동안 내 글이나 댓글을 다른 사람에게 보이지 않게 했어요. 길어도 30일이에요. 의견이 있으면 문의로 알려 주세요.";
    MentorTestAccounts accounts;
    UserEntity asker, mentor, other, ops;

    @BeforeEach void setup() {
        for (String table : List.of("feature_block", "feature_record", "mentor_report", "mentor_post", "mentor_reply", "mentor_helpful", "mentor_rules_agreement",
                "mentor_profile", "mentor_application", "user_role", "users"))
            jdbc.update("DELETE FROM " + table);
        accounts = new MentorTestAccounts(users, jdbc, roles);
        asker = accounts.user(UlidGenerator.newUlid(), "질문자닉");
        mentor = accounts.mentor(UlidGenerator.newUlid(), "선배닉");
        other = accounts.mentor(UlidGenerator.newUlid(), "구경꾼닉");
        ops = accounts.user(UlidGenerator.newUlid(), "운영자닉");
        roles.replace(ops.getId(), EnumSet.of(AccountRole.ADMIN_OPS), "seed");
        for (var account : List.of(asker, mentor, other, ops)) content.agree(account.getId());
        profiles.save(mentor.getId(), Map.of("status", "PUBLIC", "version", 0, "intro", "소개", "topics", List.of("면접")));
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    @Test void aHiddenTipIsOnlyForItsAuthorFor30Days() {
        String tip = write(mentor, "TIP");
        assertFalse(content.get(mentor.getId(), tip).containsKey("hiddenAt"));
        String hiddenAt = (String) handle(report(other, "POST", tip), "TEMP_HIDE").get("hiddenAt");

        assertEquals(List.of(), listed(other, null));
        assertEquals(List.of(), listed(other, "면접"));
        assertEquals(List.of(), activity(other, "tips"));
        fails(ErrorCode.NOT_FOUND, () -> content.get(other.getId(), tip));
        fails(ErrorCode.NOT_FOUND, () -> content.helpful(other.getId(), "TIP", tip, true));
        fails(ErrorCode.NOT_FOUND, () -> report(asker, "POST", tip));
        fails(ErrorCode.NOT_FOUND, () -> reply(other, tip, "COMMENT"));
        fails(ErrorCode.NOT_FOUND, () -> content.update(other.getId(), tip, edit()));
        fails(ErrorCode.NOT_FOUND, () -> content.delete(other.getId(), tip));
        // 차단한 사이여도 가린 글은 없는 글이다
        jdbc.update("INSERT INTO feature_block (user_id, target_id) VALUES (?, ?)", other.getId(), mentor.getId());
        fails(ErrorCode.NOT_FOUND, () -> reply(other, tip, "COMMENT"));
        jdbc.update("DELETE FROM feature_block");

        // 쓴 사람은 보고 고칠 수 있고, 고쳐도 가린 때는 그대로다
        assertEquals(List.of(tip), listed(mentor, null));
        assertEquals(List.of(tip), activity(mentor, "tips"));
        assertEquals(hiddenAt, content.update(mentor.getId(), tip, edit()).get("hiddenAt"));
        assertEquals(hiddenAt, items(mentor).get(0).get("hiddenAt"));
        fails(ErrorCode.NOT_FOUND, () -> content.get(other.getId(), tip));

        pass(Duration.ofDays(29));
        fails(ErrorCode.NOT_FOUND, () -> content.get(other.getId(), tip));
        pass(Duration.ofDays(30));
        assertEquals(List.of(tip), listed(other, null));
        assertEquals(List.of(tip), activity(other, "tips"));
        assertFalse(content.get(mentor.getId(), tip).containsKey("hiddenAt"));
        content.helpful(other.getId(), "TIP", tip, true);
    }

    @Test void aHiddenQuestionTakesItsAnswersWithItEvenAfterItsAuthorDeletesIt() {
        String question = write(asker, "QUESTION"), answer = reply(mentor, question, "ANSWER");
        handle(report(other, "POST", question), "TEMP_HIDE");
        assertEquals(List.of(), content.similar(other.getId(), "면접 질문"));
        assertEquals(1, content.similar(asker.getId(), "면접 질문").size());
        assertEquals(List.of(), activity(other, "answers"));
        for (var viewer : List.of(other, mentor)) fails(ErrorCode.NOT_FOUND, () -> content.get(viewer.getId(), question));
        fails(ErrorCode.NOT_FOUND, () -> content.helpful(other.getId(), "ANSWER", answer, true));
        fails(ErrorCode.NOT_FOUND, () -> report(other, "REPLY", answer));

        content.delete(asker.getId(), question);
        fails(ErrorCode.NOT_FOUND, () -> content.get(other.getId(), question));
        pass(Duration.ofDays(30));
        assertEquals(List.of(answer), replyIds(content.get(other.getId(), question)));
    }

    @Test void aHiddenAnswerLeavesTheCountsAndTheAcceptanceAndComesBack() {
        String question = write(asker, "QUESTION"), answer = reply(mentor, question, "ANSWER");
        content.accept(asker.getId(), question, Map.of("replyId", answer));
        content.helpful(other.getId(), "ANSWER", answer, true);
        String report = report(other, "REPLY", answer);
        String hiddenAt = (String) handle(report, "TEMP_HIDE").get("hiddenAt");

        for (var viewer : List.of(other, asker)) {
            var detail = content.get(viewer.getId(), question);
            assertEquals(List.of(0L, 0L, false, List.of()), List.of(detail.get("answerCount"), detail.get("helpfulCount"), detail.get("solved"), detail.get("replies")));
            assertEquals(false, items(viewer).get(0).get("solved"));
        }
        assertEquals(List.of(), activity(other, "answers"));
        fails(ErrorCode.NOT_FOUND, () -> content.helpful(other.getId(), "ANSWER", answer, false));
        fails(ErrorCode.NOT_FOUND, () -> report(asker, "REPLY", answer));
        fails(ErrorCode.NOT_FOUND, () -> content.updateReply(other.getId(), answer, Map.of("body", "남의 답", "version", 1)));
        fails(ErrorCode.VALIDATION_FAILED, () -> content.accept(asker.getId(), question, Map.of("replyId", answer)));
        // 쓴 사람의 상세에는 가린 답변과 가린 때가 있고, 고쳐도 그대로다
        var own = content.updateReply(mentor.getId(), answer, Map.of("body", "고친 답", "version", 1));
        assertEquals(hiddenAt, own.get("hiddenAt"));
        assertEquals(hiddenAt, replies(content.get(mentor.getId(), question)).get(0).get("hiddenAt"));
        assertEquals(List.of(), replyIds(content.get(other.getId(), question)));

        handle(report, "IGNORE");
        var back = content.get(other.getId(), question);
        assertEquals(List.of(1L, 1L, true), List.of(back.get("answerCount"), back.get("helpfulCount"), back.get("solved")));
        assertEquals(true, replies(back).get(0).get("accepted"));
        assertFalse(replies(content.get(mentor.getId(), question)).get(0).containsKey("hiddenAt"));
    }

    @Test void aDeletedQuestionIsGoneWhileItsOnlyAnswerIsHidden() {
        String question = write(asker, "QUESTION"), answer = reply(mentor, question, "ANSWER");
        content.delete(asker.getId(), question);
        handle(report(other, "REPLY", answer), "TEMP_HIDE");
        fails(ErrorCode.NOT_FOUND, () -> content.get(other.getId(), question));
        assertEquals(List.of(answer), replyIds(content.get(mentor.getId(), question)));
        pass(Duration.ofDays(30));
        assertEquals(List.of(answer), replyIds(content.get(other.getId(), question)));
    }

    /** 가려도 신고는 대기로 남고 신고자에게는 알리지 않는다. 쓴 사람에게는 커뮤니티와 같은 문구로 알린다. */
    @Test void hidingKeepsTheReportOpenAndTellsOnlyTheAuthor() {
        String tip = write(mentor, "TIP"), report = report(other, "POST", tip);
        assertNull(row(report).get("hiddenAt"));
        var done = handle(report, "TEMP_HIDE");
        assertEquals(List.of("id", "action", "hiddenAt"), List.copyOf(done.keySet()));
        var row = row(report);
        assertEquals(List.of(done.get("hiddenAt"), "본문"), List.of(row.get("hiddenAt"), row.get("reportedBody")));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM mentor_report WHERE status = 'PENDING' AND action IS NULL AND handler_id IS NULL", Integer.class));
        assertEquals(List.of(TOLD), titles(mentor));
        assertEquals(List.of(), titles(other));
        var audit = FeatureStore.payload(store.all(FeatureStore.SYSTEM, FeatureType.AUDIT).get(0));
        assertEquals(Map.of("action", "MENTOR_REPORT", "target", report, "actor", ops.getId(), "detail", Map.of("action", "TEMP_HIDE")), audit);
    }

    @Test void aTargetIsHiddenOnceUntilAnOperatorReleasesIt() {
        for (String release : List.of("IGNORE", "WARN")) {
            String tip = write(mentor, "TIP"), report = report(other, "POST", tip);
            handle(report, "TEMP_HIDE");
            assertEquals("이미 30일 동안 가렸어요. 삭제하거나 문제없음으로 마쳐 주세요.", fails(ErrorCode.CONFLICT, () -> handle(report, "TEMP_HIDE")));
            pass(Duration.ofDays(31));
            assertNull(row(report).get("hiddenAt"), "지난 가리기는 화면에 가린 것으로 보이지 않는다");
            fails(ErrorCode.CONFLICT, () -> handle(report, "TEMP_HIDE"));
            handle(report, release);
            assertNull(jdbc.queryForObject("SELECT hidden_at FROM mentor_post WHERE id = ?", java.sql.Timestamp.class, tip));
            handle(report(asker, "POST", tip), "TEMP_HIDE");
            fails(ErrorCode.NOT_FOUND, () -> content.get(other.getId(), tip));
        }
    }

    @Test void onlyLivePostsAndRepliesCanBeHidden() {
        String profile = report(other, "PROFILE", mentor.getId());
        fails(ErrorCode.VALIDATION_FAILED, () -> handle(profile, "TEMP_HIDE"));
        String question = write(asker, "QUESTION"), answer = reply(mentor, question, "ANSWER");
        String onAnswer = report(other, "REPLY", answer), onPost = report(other, "POST", question);
        content.deleteReply(mentor.getId(), answer);
        content.delete(asker.getId(), question);
        for (String gone : List.of(onAnswer, onPost)) fails(ErrorCode.CONFLICT, () -> handle(gone, "TEMP_HIDE"));
        String tip = write(mentor, "TIP"), onTip = report(other, "POST", tip);
        jdbc.update("UPDATE mentor_post SET status = 'HIDDEN' WHERE id = ?", tip);
        fails(ErrorCode.CONFLICT, () -> handle(onTip, "TEMP_HIDE"));
        String own = report(other, "POST", write(ops, "QUESTION"));
        fails(ErrorCode.CONFLICT, () -> handle(own, "TEMP_HIDE"));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM mentor_post WHERE hidden_at IS NOT NULL", Integer.class));
        assertEquals(List.of(), titles(mentor));
    }

    /** 가린 지 그만큼 지난 것으로 바꾼다. */
    private void pass(Duration age) {
        var at = MentorStore.utc(Instant.now().minus(age));
        for (String table : List.of("mentor_post", "mentor_reply")) jdbc.update("UPDATE " + table + " SET hidden_at = ? WHERE hidden_at IS NOT NULL", at);
    }
    private String write(UserEntity author, String kind) {
        return (String) content.create(author.getId(), Map.of("kind", kind, "title", "면접 질문", "body", "본문", "topic", "면접", "jobGroup", "개발")).get("id");
    }
    private static Map<String, Object> edit() { return Map.of("title", "고친 제목", "body", "고친 본문", "topic", "면접", "jobGroup", "개발", "version", 1); }
    private String reply(UserEntity author, String post, String kind) { return (String) content.reply(author.getId(), post, Map.of("kind", kind, "body", "답글")).get("id"); }
    private String report(UserEntity reporter, String kind, String target) {
        return (String) reports.report(reporter.getId(), Map.of("targetKind", kind, "targetId", target, "reason", "욕설")).get("id");
    }
    private Map<String, Object> handle(String report, String action) { as(ops); return reports.handle(report, Map.of("action", action)); }
    private Map<String, Object> row(String report) {
        as(ops);
        return reports.list(0, 100).items().stream().filter(row -> report.equals(row.get("id"))).findFirst().orElseThrow();
    }
    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> items(UserEntity viewer) { return (List<Map<String, Object>>) content.list(viewer.getId(), null, null, null, null, "latest", 0).get("items"); }
    @SuppressWarnings("unchecked")
    private List<Object> listed(UserEntity viewer, String query) {
        return ((List<Map<String, Object>>) content.list(viewer.getId(), null, null, null, query, "latest", 0).get("items")).stream().map(item -> item.get("id")).toList();
    }
    @SuppressWarnings("unchecked")
    private List<Object> activity(UserEntity viewer, String part) {
        return ((List<Map<String, Object>>) profiles.publicProfile(viewer.getId(), mentor.getId()).get(part)).stream().map(item -> item.get("id")).toList();
    }
    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> replies(Map<String, Object> detail) { return (List<Map<String, Object>>) detail.get("replies"); }
    private static List<Object> replyIds(Map<String, Object> detail) { return replies(detail).stream().map(reply -> reply.get("id")).toList(); }
    private List<String> titles(UserEntity account) {
        return store.all(account.getId(), FeatureType.NOTIFICATION).stream().filter(row -> !String.valueOf(row.get("link")).startsWith("/mentors/questions/")).map(row -> (String) row.get("title")).toList();
    }
    private void as(UserEntity account) {
        var principal = new AuthUserPrincipal(account.getId(), "test@example.test", "ADMIN", null, null, account.getAuthVersion());
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(principal, null, List.of()));
    }
    private static String fails(ErrorCode code, org.junit.jupiter.api.function.Executable run) {
        var error = assertThrows(ApiException.class, run);
        assertEquals(code, error.errorCode());
        return error.getMessage();
    }
}
