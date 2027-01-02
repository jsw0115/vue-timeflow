// 익명 질문자의 ID·닉네임이 목록·검색·상세·비슷한 질문·공개 프로필·알림·신고 목록·감사 기록에 새지 않는지 한 흐름으로 훑는다.
package kr.timebar.diary.mentor;

import kr.timebar.diary.auth.*;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.feature.FeatureStore;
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
import tools.jackson.databind.ObjectMapper;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

@SpringJUnitConfig(FeatureTestConfig.class)
class MentorLeakTest {
    @Autowired MentorContentService content;
    @Autowired MentorReportService reports;
    @Autowired MentorReviewService reviews;
    @Autowired MentorProfileService profiles;
    @Autowired UserRoleStore roles;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;

    MentorTestAccounts accounts;
    UserEntity asker, mentor, other, ops;

    @BeforeEach void setup() {
        for (String table : List.of("feature_block", "feature_record", "mentor_report", "mentor_post", "mentor_reply", "mentor_helpful", "mentor_rules_agreement",
                "mentor_profile", "mentor_application", "user_role", "users"))
            jdbc.update("DELETE FROM " + table);
        accounts = new MentorTestAccounts(users, jdbc, roles);
        // 질문자도 현직 선배다. 배지·회사·공개 프로필이 익명 글에 따라붙지 않아야 한다
        asker = accounts.mentor(UlidGenerator.newUlid(), "익명질문자닉");
        mentor = accounts.mentor(UlidGenerator.newUlid(), "답변선배닉");
        other = accounts.user(UlidGenerator.newUlid(), "구경꾼닉");
        ops = accounts.user(UlidGenerator.newUlid(), "운영자닉");
        // 신고 처리(ADMIN_OPS)와 선배 목록의 신고 수(심사 권한)를 한 계정으로 본다
        roles.replace(ops.getId(), EnumSet.of(AccountRole.SUPER_ADMIN), "seed");
        for (var account : List.of(asker, mentor, other)) content.agree(account.getId());
        profiles.save(asker.getId(), Map.of("status", "PUBLIC", "version", 0, "intro", "소개", "topics", List.of("면접"), "showCompany", true));
    }

    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    @Test void anonymousAskerNeverAppears() throws Exception {
        String question = (String) content.create(asker.getId(), Map.of("kind", "QUESTION", "title", "익명 고민 상담", "body", "본문", "topic", "면접", "jobGroup", "개발", "anonymous", true)).get("id");
        var seen = new ArrayList<>();
        String answer = id(see(seen, content.reply(mentor.getId(), question, Map.of("kind", "ANSWER", "body", "답변"))));
        see(seen, content.reply(other.getId(), question, Map.of("kind", "COMMENT", "body", "궁금해요")));
        String askerComment = id(content.reply(asker.getId(), question, Map.of("kind", "COMMENT", "body", "덧붙여요")));
        see(seen, content.updateReply(mentor.getId(), answer, Map.of("body", "고친 답변", "version", 1)));
        see(seen, content.helpful(other.getId(), "ANSWER", answer, true));
        see(seen, content.accept(asker.getId(), question, Map.of("replyId", answer)));

        see(seen, reports.report(other.getId(), Map.of("targetKind", "POST", "targetId", question, "reason", "욕설")));
        see(seen, reports.report(mentor.getId(), Map.of("targetKind", "REPLY", "targetId", askerComment, "reason", "욕설")));
        // 질문자가 낸 신고. 신고 목록에는 신고자가 없다
        see(seen, reports.report(asker.getId(), Map.of("targetKind", "REPLY", "targetId", answer, "reason", "욕설")));
        as(ops);
        var waiting = reports.list(0, 20).items();
        assertEquals(3, waiting.size());
        see(seen, waiting);
        assertEquals(0L, reviews.mentors().stream().filter(row -> row.get("userId").equals(asker.getId())).findFirst().orElseThrow().get("reportCount"));
        // 유일한 예외: 작성자 확인 응답. 그 감사 기록에는 ID가 없어야 한다
        var postReport = waiting.stream().filter(row -> "POST".equals(row.get("targetKind"))).findFirst().orElseThrow();
        assertEquals(asker.getId(), reports.author((String) postReport.get("id")).get("userId"));

        sweep(seen, question);
        assertEquals(1, ((List<?>) content.list(other.getId(), null, null, null, "고민", "latest", 0).get("items")).size());
        // 차단(양쪽 방향)과 정지 뒤에도 같다
        jdbc.update("INSERT INTO feature_block (user_id, target_id) VALUES (?, ?)", other.getId(), asker.getId());
        jdbc.update("INSERT INTO feature_block (user_id, target_id) VALUES (?, ?)", asker.getId(), mentor.getId());
        sweep(seen, question);
        accounts.suspend(asker);
        sweep(seen, question);

        as(ops);
        // 질문자 댓글은 경고, 질문은 숨김. 답변 신고는 질문을 숨기기 전에 무시로 닫는다
        for (var report : reports.list(0, 20).items().stream().sorted(Comparator.comparing((Map<String, Object> row) -> "POST".equals(row.get("targetKind")))).toList()) {
            String action = "POST".equals(report.get("targetKind")) ? "HIDE" : replyId(report).equals(answer) ? "IGNORE" : "WARN";
            see(seen, reports.handle((String) report.get("id"), Map.of("action", action)));
        }
        see(seen, content.list(other.getId(), null, null, null, null, "latest", 0));
        // 남의 알림함과 감사 기록. 질문자 자신의 알림함은 owner_id가 질문자라 뺀다
        see(seen, jdbc.queryForList("SELECT payload FROM feature_record WHERE owner_id <> ?", String.class, asker.getId()));
        assertTrue(jdbc.queryForObject("SELECT COUNT(*) FROM feature_record WHERE owner_id = ?", Integer.class, mentor.getId()) > 0);

        noTrace(seen);
    }

    @Test void deletedAnonymousQuestionStillHidesAsker() throws Exception {
        String question = (String) content.create(asker.getId(), Map.of("kind", "QUESTION", "title", "지울 고민", "body", "본문", "topic", "면접", "jobGroup", "개발", "anonymous", true)).get("id");
        content.reply(mentor.getId(), question, Map.of("kind", "ANSWER", "body", "답변"));
        content.reply(asker.getId(), question, Map.of("kind", "COMMENT", "body", "덧붙여요"));
        content.delete(asker.getId(), question);
        var detail = content.get(other.getId(), question);
        assertEquals(Map.of("kind", "anonymous"), detail.get("author"));
        assertTrue(replies(detail).stream().anyMatch(reply -> Map.of("kind", "asker").equals(reply.get("author"))));
        noTrace(detail);
    }

    /** 모든 조회 API를 질문자·선배·구경꾼·운영자로 부른다. 차단·정지로 못 읽는 것은 건너뛴다. */
    private void sweep(List<Object> seen, String question) throws Exception {
        for (var viewer : List.of(asker, mentor, other, ops)) {
            String id = viewer.getId();
            see(seen, content.list(id, null, null, null, null, "latest", 0));
            see(seen, content.list(id, "QUESTION", "면접", "개발", "고민", "helpful", 0));
            see(seen, content.similar(id, "익명 고민"));
            var detail = readable(() -> content.get(id, question));
            // 구경꾼은 차단·정지 뒤에도 익명 질문을 읽어야 한다. 거절을 건너뛰면 아래 확인이 빈 채로 통과한다
            if (viewer == other) assertNotNull(detail);
            if (detail != null) {
                see(seen, detail);
                assertEquals(Map.of("kind", "anonymous"), detail.get("author"));
                for (var reply : replies(detail))
                    if ("덧붙여요".equals(reply.get("body"))) assertEquals(Map.of("kind", "asker"), reply.get("author"));
            }
            // 공개 프로필의 활동에는 익명 질문이 없다(프로필 자체는 그 선배의 것이라 ID를 담는다)
            var profile = readable(() -> profiles.publicProfile(id, asker.getId()));
            if (profile != null) {
                String activity = json(List.of(profile.get("tips"), profile.get("answers")));
                assertFalse(activity.contains(question), activity);
            }
        }
    }

    private static <T> T readable(java.util.function.Supplier<T> read) {
        try {
            return read.get();
        } catch (kr.timebar.diary.common.ApiException refused) {
            return null;
        }
    }

    private String replyId(Map<String, Object> report) {
        return jdbc.queryForObject("SELECT target_id FROM mentor_report WHERE id = ?", String.class, report.get("id"));
    }

    private void noTrace(Object seen) throws Exception {
        String text = json(seen);
        assertFalse(text.contains(asker.getId()), text);
        assertFalse(text.contains(asker.getNickname()), text);
    }

    private static <T> T see(List<Object> seen, T response) { seen.add(response); return response; }
    private static String id(Map<String, Object> view) { return (String) view.get("id"); }
    private static String json(Object value) throws Exception { return new ObjectMapper().writeValueAsString(value); }
    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> replies(Map<String, Object> detail) { return (List<Map<String, Object>>) detail.get("replies"); }

    private void as(UserEntity account) {
        var principal = new AuthUserPrincipal(account.getId(), "test@example.test", "ADMIN", null, null, account.getAuthVersion());
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(principal, null, List.of()));
    }
}
