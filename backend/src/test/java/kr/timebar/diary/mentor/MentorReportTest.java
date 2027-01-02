// 선배 글 신고와 관리자 처리(숨김·무시·경고·자격 해제)가 익명 작성자와 신고자를 드러내지 않는지 H2와 HTTP 경계에서 확인한다.
package kr.timebar.diary.mentor;

import kr.timebar.diary.auth.*;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ApiExceptionHandler;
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
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

@SpringJUnitConfig(FeatureTestConfig.class)
class MentorReportTest {
    @Autowired MentorReportService reports;
    @Autowired MentorContentService content;
    @Autowired MentorReviewService reviews;
    @Autowired MentorProfileService profiles;
    @Autowired MentorStore mentors;
    @Autowired UserRoleStore roles;
    @Autowired FeatureStore store;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;
    private static final String ACTED = "신고한 내용을 확인하고 조치했어요.", GONE = "신고한 내용은 이미 지워졌어요.",
            KEPT = "신고한 내용을 확인했고, 운영 기준에 어긋나지 않아 그대로 두었어요.";
    MentorTestAccounts accounts;
    MockMvc mvc;
    UserEntity asker, mentor, other, ops;

    @BeforeEach void setup() {
        for (String table : List.of("feature_block", "feature_record", "mentor_report", "mentor_post", "mentor_reply", "mentor_helpful", "mentor_rules_agreement",
                "mentor_profile", "mentor_application", "user_role", "users"))
            jdbc.update("DELETE FROM " + table);
        accounts = new MentorTestAccounts(users, jdbc, roles);
        asker = accounts.user(UlidGenerator.newUlid(), "질문자닉");
        mentor = accounts.mentor(UlidGenerator.newUlid(), "선배닉");
        other = accounts.mentor(UlidGenerator.newUlid(), "제삼자닉");
        ops = admin("운영자닉", AccountRole.ADMIN_OPS);
        for (var account : List.of(asker, mentor, other, ops)) content.agree(account.getId());
        mvc = MockMvcBuilders.standaloneSetup(new MentorReportController(reports)).setControllerAdvice(new ApiExceptionHandler()).build();
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    @Test void reportOncePerPersonAndNotOwn() throws Exception {
        String question = ask(asker, false), answer = reply(mentor, question, "ANSWER");
        var body = Map.of("targetKind", "POST", "targetId", question, "reason", "욕설");
        as(other);
        assertEquals(201, send(post("/api/mentor/reports"), body).status());
        assertEquals(409, send(post("/api/mentor/reports"), body).status());
        fails(ErrorCode.VALIDATION_FAILED, () -> report(asker, "POST", question));
        fails(ErrorCode.VALIDATION_FAILED, () -> report(mentor, "REPLY", answer));
        fails(ErrorCode.NOT_FOUND, () -> report(other, "POST", "01NOPE"));
        fails(ErrorCode.NOT_FOUND, () -> report(other, "REPLY", question));
        fails(ErrorCode.NOT_FOUND, () -> report(other, "PROFILE", asker.getId()));
        fails(ErrorCode.VALIDATION_FAILED, () -> reports.report(other.getId(), Map.of("targetKind", "POST", "targetId", question, "reason", "그냥")));
        fails(ErrorCode.VALIDATION_FAILED, () -> report(other, "TIP", question));
        // 차단한 상대의 글은 안 보이므로 신고도 없는 대상이다
        jdbc.update("INSERT INTO feature_block (user_id, target_id) VALUES (?, ?)", other.getId(), mentor.getId());
        fails(ErrorCode.NOT_FOUND, () -> report(other, "REPLY", answer));
    }

    /** MySQL은 ID를 대소문자 없이 비교한다. H2는 가리므로 글·답글은 404를, 프로필은 저장소가 주는 저장된 ID를 흉내 낸다. */
    @Test void differentCasedTargetIdsAreNeverStored() {
        String question = ask(asker, false), answer = reply(mentor, question, "ANSWER");
        for (var target : List.of(Map.entry("POST", question), Map.entry("REPLY", answer))) {
            fails(ErrorCode.NOT_FOUND, () -> report(other, target.getKey(), target.getValue().toLowerCase()));
            report(other, target.getKey(), target.getValue());
        }
        String stored = mentor.getId(), asked = stored.equals(stored.toUpperCase()) ? stored.toLowerCase() : stored.toUpperCase();
        org.mockito.Mockito.doReturn(java.util.Optional.of(stored)).when(users).findStoredId(asked); // when()은 기본 응답의 findById를 덮어쓴다
        publish(mentor);
        fails(ErrorCode.VALIDATION_FAILED, () -> report(mentor, "PROFILE", asked));
        report(other, "PROFILE", asked);
        assertEquals(java.util.Set.of(question, answer, stored),
            java.util.Set.copyOf(jdbc.queryForList("SELECT target_id FROM mentor_report", String.class)));
    }

    @Test void answersUnderDeletedQuestionsCanBeReportedAndProfilesFollowVisibility() {
        String question = ask(asker, false), answer = reply(mentor, question, "ANSWER");
        content.delete(asker.getId(), question);
        fails(ErrorCode.NOT_FOUND, () -> report(other, "POST", question));
        report(other, "REPLY", answer);

        fails(ErrorCode.NOT_FOUND, () -> report(asker, "PROFILE", mentor.getId()));
        publish(mentor);
        fails(ErrorCode.VALIDATION_FAILED, () -> report(mentor, "PROFILE", mentor.getId()));
        report(asker, "PROFILE", mentor.getId());
        jdbc.update("UPDATE mentor_profile SET status = 'RESTING' WHERE user_id = ?", mentor.getId());
        fails(ErrorCode.NOT_FOUND, () -> report(other, "PROFILE", mentor.getId()));
    }

    @Test void listHidesReporterAndAnonymousAuthor() throws Exception {
        String anonymous = ask(asker, true);
        String theirs = reply(mentor, anonymous, "ANSWER");
        report(other, "POST", anonymous);
        report(asker, "REPLY", theirs);   // 익명 질문자가 신고자다
        String named = ask(mentor, false);
        report(other, "POST", named);

        as(ops);
        var response = send(get("/api/admin/mentor/reports"), null);
        assertEquals(200, response.status());
        assertNoTrace(response.body(), asker);
        assertNoTrace(response.body(), other);
        var rows = rows();
        assertEquals(List.of(anonymous, theirs, named), rows.stream().map(row -> row.get("targetId")).toList());
        assertEquals(true, rows.get(0).get("anonymous"));
        assertFalse(rows.get(0).containsKey("author"));
        assertEquals(false, rows.get(0).get("authorChecked"));
        assertEquals("제목", rows.get(0).get("title"));
        assertEquals(Map.of("userId", mentor.getId(), "nickname", "선배닉"), rows.get(1).get("author"));
        assertEquals(false, rows.get(1).get("anonymous"));
        assertEquals("답글", rows.get(1).get("body"));
        assertEquals(Set.of("id", "targetKind", "targetId", "reason", "title", "body", "anonymous", "authorChecked", "purged", "author", "createdAt", "hiddenAt", "reportedTitle", "reportedBody"), rows.get(2).keySet());
    }

    /** 신고를 받은 때의 글은 처리를 마칠 때까지만 남는다. 답글의 질문 제목은 남의 글이라 남기지 않는다. */
    @Test void reportKeepsTheWordingOfReportTimeUntilItIsClosed() throws Exception {
        String question = ask(asker, false), answer = reply(mentor, question, "ANSWER");
        publish(mentor);
        String onPost = report(other, "POST", question), onReply = report(other, "REPLY", answer), onProfile = report(other, "PROFILE", mentor.getId());
        content.update(asker.getId(), question, Map.of("title", "고친 제목", "body", "고친 본문", "topic", "면접", "jobGroup", "개발", "version", 1));
        content.deleteReply(mentor.getId(), answer);

        as(ops);
        var rows = rows();
        assertEquals(List.of("고친 제목", "고친 본문", "제목", "본문"), List.of(rows.get(0).get("title"), rows.get(0).get("body"), rows.get(0).get("reportedTitle"), rows.get(0).get("reportedBody")));
        assertEquals("답글", rows.get(1).get("reportedBody"));
        assertNull(rows.get(1).get("reportedTitle"));
        assertNull(rows.get(2).get("reportedBody"));

        for (String report : List.of(onPost, onReply, onProfile)) assertEquals(200, handle(report, "IGNORE").status());
        assertEquals(3, jdbc.queryForObject("SELECT COUNT(*) FROM mentor_report WHERE status = 'DONE' AND reported_title IS NULL AND reported_body IS NULL", Integer.class));
    }

    @Test void authorCheckIsAuditedWithoutAuthorId() throws Exception {
        String anonymous = ask(asker, true);
        String report = report(other, "POST", anonymous);
        String named = report(other, "POST", ask(mentor, false));
        as(ops);
        assertEquals(409, send(post("/api/admin/mentor/reports/" + named + "/author"), null).status());

        var response = send(post("/api/admin/mentor/reports/" + report + "/author"), null);
        assertEquals(200, response.status());
        assertEquals(Map.of("userId", asker.getId(), "nickname", "질문자닉"), json(response.body()).get("data"));

        assertEquals(List.of(Map.of("action", "MENTOR_ANON_AUTHOR_VIEW", "target", anonymous, "actor", ops.getId(), "detail", Map.of())), audits());
        assertNoTrace(audits().toString(), asker);
        var row = rows().get(0);
        assertEquals(true, row.get("authorChecked"));
        assertFalse(row.containsKey("author"));
        // 다른 관리자에게는 아직 확인 전이다
        as(admin("다른운영자", AccountRole.ADMIN_OPS));
        assertEquals(false, rows().get(0).get("authorChecked"));
    }

    @Test void revokeOnAnonymousNeedsAuthorCheck() throws Exception {
        String anonymous = ask(mentor, true);
        String report = report(other, "POST", anonymous);
        // 선배가 아닌 익명 작성자도 확인 전에는 같은 거절이다
        String plain = report(other, "POST", ask(asker, true));
        as(ops);
        var refused = handle(report, "REVOKE");
        assertEquals(409, refused.status());
        var refusedPlain = handle(plain, "REVOKE");
        assertEquals(json(refused.body()).get("message"), json(refusedPlain.body()).get("message"));
        assertNoTrace(refused.body() + refusedPlain.body(), asker);
        assertNoTrace(refused.body() + refusedPlain.body(), mentor);
        assertEquals("VISIBLE", postStatus(anonymous));

        assertEquals(200, send(post("/api/admin/mentor/reports/" + report + "/author"), null).status());
        assertEquals(200, handle(report, "REVOKE").status());

        assertEquals("HIDDEN", postStatus(anonymous));
        assertTrue(mentors.approval(mentor.getId()).isEmpty());
        assertNoTrace(audits().toString(), mentor);
        assertEquals(List.of("MENTOR_ANON_AUTHOR_VIEW", "MENTOR_REPORT", "MENTOR_REVOKE"), audits().stream().map(row -> (String) row.get("action")).sorted().toList());
        assertEquals(report, audit("MENTOR_REVOKE").get("target"));
    }

    @Test void pendingReportsComeInPagesOldestFirst() throws Exception {
        String question = ask(asker, false);
        var ids = new java.util.ArrayList<String>();
        for (int i = 0; i < 21; i++) {
            ids.add(report(other, "REPLY", reply(mentor, question, "COMMENT")));
            jdbc.update("UPDATE mentor_report SET reporter_id = ?, created_at = ? WHERE id = ?", "r" + i, java.time.LocalDateTime.of(2027, 1, 1, 0, 0, i), ids.get(i));
        }
        as(ops);
        for (var each : List.of(Map.entry("", ids.subList(0, 20)), Map.entry("?page=1", ids.subList(20, 21)), Map.entry("?page=2", List.<String>of()), Map.entry("?page=1&size=15", ids.subList(15, 21)))) {
            var page = page(each.getKey());
            assertEquals(List.of(21, each.getValue()), List.of(page.get("total"), ((List<?>) page.get("items")).stream().map(row -> ((Map<?, ?>) row).get("id")).toList()), each.getKey());
        }
        assertEquals(200, handle(ids.get(20), "IGNORE").status());
        assertEquals(Map.of("items", List.of(), "page", 1, "size", 20, "total", 20), page("?page=1"));
        for (String wrong : List.of("?page=-1", "?size=0", "?size=101")) assertEquals(400, send(get("/api/admin/mentor/reports" + wrong), null).status());
    }

    @Test void askerCommentOnAnonymousQuestionIsTreatedAsAnonymous() throws Exception {
        String anonymous = ask(mentor, true), comment = reply(mentor, anonymous, "COMMENT");
        String report = report(other, "REPLY", comment);
        as(ops);
        var response = send(get("/api/admin/mentor/reports"), null);
        assertNoTrace(response.body(), mentor);
        assertEquals(true, rows().get(0).get("anonymous"));
        assertEquals(409, handle(report, "REVOKE").status());
        assertEquals(200, handle(report, "HIDE").status());
        assertNoTrace(audits().toString(), mentor);
        as(admin("심사자", AccountRole.ADMIN_MENTOR_REVIEW));
        assertEquals(0L, reportCount(mentor));
    }

    @Test void hideAcceptedAnswerClearsAcceptanceAndClosesOthers() throws Exception {
        String question = ask(asker, false), answer = reply(mentor, question, "ANSWER");
        content.accept(asker.getId(), question, Map.of("replyId", answer));
        String first = report(asker, "REPLY", answer);
        report(other, "REPLY", answer);
        String elsewhere = report(other, "POST", question);

        as(ops);
        assertEquals(200, handle(first, "HIDE").status());

        assertEquals("HIDDEN", jdbc.queryForObject("SELECT status FROM mentor_reply WHERE id = ?", String.class, answer));
        assertNull(jdbc.queryForObject("SELECT accepted_reply_id FROM mentor_post WHERE id = ?", String.class, question));
        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM mentor_report WHERE target_id = ? AND status = 'DONE' AND action = 'HIDE' AND handler_id = ?", Integer.class, answer, ops.getId()));
        assertEquals(List.of(elsewhere), rows().stream().map(row -> row.get("id")).toList());
        for (var reporter : List.of(asker, other)) assertEquals(List.of("신고한 내용을 확인하고 조치했어요."), titles(reporter));
        assertEquals(List.of("운영 기준에 맞지 않아 내 선배 글이나 프로필을 숨겼어요. 이의가 있으면 문의로 알려 주세요."), titles(mentor));
        assertEquals(409, handle(first, "IGNORE").status());
        assertEquals(Map.of("action", "MENTOR_REPORT", "target", first, "actor", ops.getId(), "detail", Map.of("action", "HIDE")), audit("MENTOR_REPORT"));

        assertEquals(200, handle(elsewhere, "IGNORE").status());
        assertEquals("VISIBLE", postStatus(question));
        assertEquals("신고한 내용을 확인했고, 운영 기준에 어긋나지 않아 그대로 두었어요.", titles(other).get(0));
    }

    @Test void hidingADeletedQuestionHidesItsAnswers() throws Exception {
        for (String action : List.of("HIDE", "REVOKE")) {
            String question = ask(mentor, false), answer = reply(other, question, "ANSWER");
            String report = report(asker, "POST", question);
            content.delete(mentor.getId(), question);
            assertEquals(1, ((List<?>) content.get(asker.getId(), question).get("replies")).size());
            as(ops);
            assertEquals(200, handle(report, action).status());
            assertEquals("HIDDEN", postStatus(question));
            fails(ErrorCode.NOT_FOUND, () -> content.get(asker.getId(), question));
            assertEquals("VISIBLE", jdbc.queryForObject("SELECT status FROM mentor_reply WHERE id = ?", String.class, answer));
            assertEquals(ACTED, titles(asker).get(0));
        }
    }

    @Test void deletedRepliesAndGoneTargetsDoNotClaimAction() throws Exception {
        String question = ask(asker, false), answer = reply(mentor, question, "ANSWER"), comment = reply(mentor, question, "COMMENT");
        String hide = report(asker, "REPLY", answer), ignore = report(other, "REPLY", comment);
        content.deleteReply(mentor.getId(), answer);
        content.deleteReply(mentor.getId(), comment);
        as(ops);
        assertEquals(200, handle(hide, "HIDE").status());
        assertEquals("DELETED", jdbc.queryForObject("SELECT status FROM mentor_reply WHERE id = ?", String.class, answer));
        assertEquals(List.of(GONE), titles(asker));
        assertEquals(List.of(), titles(mentor));
        assertEquals(200, handle(ignore, "IGNORE").status());
        assertEquals(List.of(GONE), titles(other));
    }

    @Test void purgedAndMissingTargetsTellReportersTheyAreGone() throws Exception {
        String purged = ask(asker, false);
        String first = report(other, "POST", purged);
        String second = report(other, "REPLY", reply(mentor, ask(other, false), "COMMENT"));
        jdbc.update("UPDATE mentor_post SET status = 'DELETED', title = '', body = '', author_id = '' WHERE id = ?", purged);
        jdbc.update("DELETE FROM mentor_reply");
        as(ops);
        assertEquals(true, rows().get(0).get("purged"));
        assertEquals(true, rows().get(1).get("purged"));
        assertEquals(200, handle(first, "HIDE").status());
        assertEquals(200, handle(second, "IGNORE").status());
        assertEquals(List.of(GONE, GONE), titles(other));
    }

    @Test void alreadyHiddenTargetsCountAsActionTaken() throws Exception {
        String question = ask(asker, false), answer = reply(mentor, question, "ANSWER");
        String onPost = report(other, "POST", question), onReply = report(asker, "REPLY", answer);
        jdbc.update("UPDATE mentor_post SET status = 'HIDDEN' WHERE id = ?", question);
        as(ops);
        assertEquals(200, handle(onPost, "IGNORE").status());
        assertEquals(200, handle(onReply, "HIDE").status());
        assertEquals(List.of(ACTED), titles(other));
        assertEquals(List.of(ACTED), titles(asker).stream().filter(ACTED::equals).toList());
        assertFalse(titles(asker).contains(KEPT));
    }

    @Test void authorIsToldAboutHideAndRevokeWithoutTheReporter() throws Exception {
        String anonymous = ask(asker, true);
        String hide = report(other, "POST", anonymous);
        as(ops);
        assertEquals(200, handle(hide, "HIDE").status());
        assertEquals(List.of("운영 기준에 맞지 않아 내 선배 글이나 프로필을 숨겼어요. 이의가 있으면 문의로 알려 주세요."), titles(asker));
        assertEquals("/settings/support", notifications(asker).get(0).get("link"));
        assertNoTrace(notifications(asker).toString(), other);
        assertEquals(List.of(), titles(mentor));

        String revoke = report(other, "POST", tip(mentor));
        as(ops);
        assertEquals(200, handle(revoke, "REVOKE").status());
        assertEquals(List.of("운영 기준에 맞지 않아 내 선배 글이나 프로필을 숨기고 선배 자격을 해제했어요. 이의가 있으면 문의로 알려 주세요."), titles(mentor));
        assertNoTrace(notifications(mentor).toString(), other);
    }

    @Test void anotherAdminsAuthorCheckDoesNotCount() throws Exception {
        String anonymous = ask(mentor, true);
        String report = report(other, "POST", anonymous);
        as(ops);
        assertEquals(200, send(post("/api/admin/mentor/reports/" + report + "/author"), null).status());
        as(admin("다른운영자", AccountRole.ADMIN_OPS));
        assertEquals(409, handle(report, "REVOKE").status());
        assertEquals("VISIBLE", postStatus(anonymous));
        assertTrue(mentors.approval(mentor.getId()).isPresent());
    }

    @Test void hideProfileCannotBeUndoneByOwner() throws Exception {
        publish(mentor);
        String report = report(other, "PROFILE", mentor.getId());
        as(ops);
        assertEquals(200, handle(report, "HIDE").status());
        fails(ErrorCode.FORBIDDEN, () -> publish(mentor));
        assertEquals("HIDDEN", profiles.get(mentor.getId()).get("status"));
    }

    @Test void hideProfileBumpsVersion() throws Exception {
        publish(mentor);
        long version = (long) profiles.get(mentor.getId()).get("version");
        String report = report(other, "PROFILE", mentor.getId());
        as(ops);
        handle(report, "HIDE");
        assertEquals(version + 1, profiles.get(mentor.getId()).get("version"));
        var stale = new HashMap<String, Object>(Map.of("status", "DRAFT", "version", version));
        assertThrows(ApiException.class, () -> profiles.save(mentor.getId(), stale));
        assertEquals("HIDDEN", profiles.get(mentor.getId()).get("status"));
    }

    @Test void warnNotifiesAuthor() throws Exception {
        String anonymous = ask(asker, true);
        String report = report(other, "POST", anonymous);
        as(ops);
        assertEquals(200, handle(report, "WARN").status());
        assertEquals("VISIBLE", postStatus(anonymous));
        assertEquals(List.of("신고가 들어온 내 글이나 프로필을 확인한 운영자가 경고했어요. 글쓰기 규칙을 지켜 주세요."), titles(asker));
        assertEquals("선배", notifications(asker).get(0).get("kind"));
        assertEquals("/mentors", notifications(asker).get(0).get("link"));
        assertNoTrace(audits().toString(), asker);
    }

    @Test void revokeHidesItemAndRevokes() throws Exception {
        String tip = tip(mentor);
        String report = report(asker, "POST", tip);
        String plain = report(other, "POST", ask(asker, false));
        as(ops);
        assertEquals(409, handle(plain, "REVOKE").status());
        assertEquals("PENDING", jdbc.queryForObject("SELECT status FROM mentor_report WHERE id = ?", String.class, plain));

        assertEquals(200, handle(report, "REVOKE").status());
        assertEquals("HIDDEN", postStatus(tip));
        assertTrue(mentors.approval(mentor.getId()).isEmpty());
        assertFalse(roles.stored(mentor.getId()).contains(AccountRole.MENTOR));
        assertEquals(Map.of("action", "MENTOR_REVOKE", "target", report, "actor", ops.getId(), "detail", Map.of()), audit("MENTOR_REVOKE"));
    }

    @Test void purgedAndMissingTargetsCanOnlyBeClosed() throws Exception {
        String question = ask(asker, true), answer = reply(mentor, question, "ANSWER");
        String report = report(other, "POST", question);
        jdbc.update("UPDATE mentor_post SET status = 'HIDDEN', title = '', body = '', author_id = '' WHERE id = ?", question);
        String gone = report(other, "REPLY", reply(mentor, ask(other, false), "COMMENT"));
        jdbc.update("DELETE FROM mentor_reply WHERE id <> ?", answer);

        as(ops);
        var rows = rows();
        assertEquals(2, rows.size());
        assertEquals("", rows.get(0).get("body"));
        assertFalse(rows.get(0).containsKey("author"));
        assertNull(rows.get(1).get("body"));
        assertFalse(rows.get(1).containsKey("author"));
        for (String id : List.of(report, gone)) {
            assertEquals(409, send(post("/api/admin/mentor/reports/" + id + "/author"), null).status());
            assertEquals(409, handle(id, "WARN").status());
            assertEquals(409, handle(id, "REVOKE").status());
            assertEquals(200, handle(id, "IGNORE").status());
        }
        assertEquals(List.of(), rows());
    }

    @Test void onlyOpsAndNotOwnContent() throws Exception {
        String report = report(other, "POST", ask(asker, false));
        String own = report(other, "POST", ask(ops, false));
        as(admin("심사자", AccountRole.ADMIN_MENTOR_REVIEW));
        assertEquals(403, send(get("/api/admin/mentor/reports"), null).status());
        assertEquals(403, send(post("/api/admin/mentor/reports/" + report + "/author"), null).status());
        assertEquals(403, handle(report, "HIDE").status());
        as(ops);
        for (String action : List.of("HIDE", "IGNORE", "WARN", "REVOKE")) assertEquals(409, handle(own, action).status());
        assertEquals(400, handle(report, "DELETE").status());
        assertEquals(404, handle("01NOPE", "HIDE").status());
        assertEquals(List.of(), audits());
    }

    @Test void reviewCountExcludesAnonymous() {
        String named = tip(mentor), anonymous = ask(mentor, true), question = ask(asker, false);
        String answer = reply(mentor, question, "ANSWER");
        publish(mentor);
        report(other, "POST", named);
        report(asker, "POST", named);
        report(other, "REPLY", answer);
        report(other, "PROFILE", mentor.getId());
        report(other, "POST", anonymous);
        report(other, "REPLY", reply(mentor, anonymous, "COMMENT"));
        jdbc.update("UPDATE mentor_report SET status = 'DONE' WHERE target_id = ?", named);
        as(admin("심사자", AccountRole.ADMIN_MENTOR_REVIEW));
        assertEquals(4L, reportCount(mentor));
        assertEquals(0L, reportCount(other));
    }

    @Test void reviewListMarksWithdrawingAccounts() {
        accounts.withdraw(other);
        as(admin("심사자", AccountRole.ADMIN_MENTOR_REVIEW));
        assertEquals(Map.of(mentor.getId(), false, other.getId(), true),
                reviews.mentors().stream().collect(java.util.stream.Collectors.toMap(row -> row.get("userId"), row -> row.get("withdrawing"))));
    }

    private long reportCount(UserEntity account) {
        return ((Number) reviews.mentors().stream().filter(row -> row.get("userId").equals(account.getId())).findFirst().orElseThrow().get("reportCount")).longValue();
    }

    private UserEntity admin(String nick, AccountRole role) {
        var account = accounts.user(UlidGenerator.newUlid(), nick);
        roles.replace(account.getId(), EnumSet.of(role), "seed");
        return account;
    }

    private void as(UserEntity account) {
        var principal = new AuthUserPrincipal(account.getId(), "test@example.test", "ADMIN", null, null, account.getAuthVersion());
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(principal, null, List.of()));
    }

    private String write(UserEntity author, String kind, boolean anonymous) {
        return (String) content.create(author.getId(), Map.of("kind", kind, "title", "제목", "body", "본문", "topic", "면접", "jobGroup", "개발", "anonymous", anonymous)).get("id");
    }
    private String ask(UserEntity author, boolean anonymous) { return write(author, "QUESTION", anonymous); }
    private String tip(UserEntity author) { return write(author, "TIP", false); }
    private String reply(UserEntity author, String post, String kind) { return (String) content.reply(author.getId(), post, Map.of("kind", kind, "body", "답글")).get("id"); }
    private void publish(UserEntity account) {
        long version = (long) profiles.get(account.getId()).get("version");
        profiles.save(account.getId(), Map.of("status", "PUBLIC", "version", version, "intro", "소개", "topics", List.of("면접")));
    }

    private String report(UserEntity reporter, String kind, String target) {
        return (String) reports.report(reporter.getId(), Map.of("targetKind", kind, "targetId", target, "reason", "욕설")).get("id");
    }

    private record Response(int status, String body) { }

    private Response send(org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder request, Object body) throws Exception {
        if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(new ObjectMapper().writeValueAsString(body));
        var response = mvc.perform(request).andReturn().getResponse();
        return new Response(response.getStatus(), response.getContentAsString(java.nio.charset.StandardCharsets.UTF_8));
    }
    private Response handle(String report, String action) throws Exception { return send(put("/api/admin/mentor/reports/" + report), Map.of("action", action)); }
    @SuppressWarnings("unchecked")
    private Map<String, Object> json(String body) throws Exception { return new ObjectMapper().readValue(body, Map.class); }
    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> rows() throws Exception { return (List<Map<String, Object>>) page("").get("items"); }
    @SuppressWarnings("unchecked")
    private Map<String, Object> page(String query) throws Exception { return (Map<String, Object>) json(send(get("/api/admin/mentor/reports" + query), null).body()).get("data"); }

    private static void assertNoTrace(String text, UserEntity account) {
        assertFalse(text.contains(account.getId()), text);
        assertFalse(text.contains(account.getNickname()), text);
    }
    private String postStatus(String id) { return jdbc.queryForObject("SELECT status FROM mentor_post WHERE id = ?", String.class, id); }
    private List<Map<String, Object>> notifications(UserEntity account) {
        // 글을 만들 때 생기는 새 답변·채택 알림(MentorNotificationTest)은 빼고 신고·심사 알림만 본다
        return store.all(account.getId(), FeatureType.NOTIFICATION).stream().map(FeatureStore::payload)
            .filter(row -> !String.valueOf(row.get("link")).startsWith("/mentors/questions/")).toList();
    }
    private List<String> titles(UserEntity account) { return notifications(account).stream().map(row -> (String) row.get("title")).toList(); }
    private List<Map<String, Object>> audits() { return store.all(FeatureStore.SYSTEM, FeatureType.AUDIT).stream().map(FeatureStore::payload).toList(); }
    private Map<String, Object> audit(String action) { return audits().stream().filter(row -> action.equals(row.get("action"))).findFirst().orElseThrow(); }

    private static void fails(ErrorCode code, org.junit.jupiter.api.function.Executable run) {
        assertEquals(code, assertThrows(ApiException.class, run).errorCode());
    }
}
