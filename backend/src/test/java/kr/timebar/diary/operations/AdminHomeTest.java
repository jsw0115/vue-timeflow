// 관리자 첫 화면의 수가 각 목록과 같고, 역할에 맞는 칸만 나가는지 확인한다(관리자 운영 설계 6-7).
package kr.timebar.diary.operations;

import kr.timebar.diary.auth.*;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.feature.*;
import kr.timebar.diary.mentor.MentorReportService;
import kr.timebar.diary.mentor.MentorReviewService;
import kr.timebar.diary.security.AuthUserPrincipal;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import java.time.*;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

@SpringJUnitConfig(FeatureTestConfig.class)
class AdminHomeTest {
    @Autowired AdminHomeService home;
    @Autowired AdminService admin;
    @Autowired MentorReportService mentorReports;
    @Autowired MentorReviewService mentorReviews;
    @Autowired FeatureStore store;
    @Autowired UserRepository users;
    @Autowired UserRoleStore roles;
    @Autowired JdbcTemplate jdbc;
    private final List<UserEntity> accounts = new ArrayList<>();
    private String member;

    @BeforeEach void setup() {
        // 시험이 저장소를 함께 쓴다
        jdbc.update("DELETE FROM feature_record WHERE kind IN ('TICKET', 'TICKET_TRIAGE', 'MODERATION', 'POST', 'AUDIT')");
        for (String table : List.of("mentor_report", "mentor_reply", "mentor_post", "mentor_application")) jdbc.update("DELETE FROM " + table);
        member = account(UserRole.USER);
        when(users.findAll()).thenReturn(accounts);
        when(users.count()).thenAnswer(call -> (long) accounts.size());
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    @Test void countsMatchTheListsTheyLinkTo() {
        Instant now = Instant.now();
        for (int i = 0; i < 2; i++) store.create(member, FeatureType.MODERATION, Map.of("targetUserId", "u" + i, "reason", "광고"));
        store.create(member, FeatureType.MODERATION, Map.of("targetUserId", "u9", "reason", "광고", "decision", "IGNORE"));
        report("PENDING"); report("RESOLVED");
        for (String status : List.of("PENDING", "PENDING", "APPROVED")) application(status);
        ticket("BUG", "OPEN", now.minus(Duration.ofHours(49)));
        ticket("BUG", "HOLD", now.minus(Duration.ofHours(47)));
        ticket("BUG", "ANSWERED", now.minus(Duration.ofDays(9)));
        ticket("불편", "HOLD", now.minus(Duration.ofDays(9)));
        for (long hours : new long[] {1, 23, 25, 24 * 6, 24 * 8}) post(now.minus(Duration.ofHours(hours)));
        mentorPost("TIP", "VISIBLE", 1); mentorPost("QUESTION", "HIDDEN", 30); mentorPost("TIP", "DELETED", 1);
        answer("ANSWER", "VISIBLE", 1); answer("ANSWER", "DELETED", 1); answer("COMMENT", "VISIBLE", 1); answer("ANSWER", "VISIBLE", 24 * 8);

        as(AccountRole.SUPER_ADMIN);
        var view = home.home();
        assertEquals(Map.of("mentorApplications", 2L, "reports", 3L, "overdueTickets", 2L, "openBugs", 2L, "newPosts", 3L), view.get("todo"));
        assertEquals(Map.of("communityPosts", 4L, "mentorPosts", 2L, "mentorAnswers", 1L), view.get("weekly"));
        assertEquals(Map.of("total", 2L, "active", 2L), view.get("members"));
        var todo = (Map<?, ?>) view.get("todo");
        assertEquals(admin.moderation("pending", 0, 20).total() + mentorReports.list(0, 20).total(), todo.get("reports"));
        assertEquals((long) mentorReviews.applications().size(), todo.get("mentorApplications"));
    }

    @Test void zeroIsAnAnswer() {
        as(AccountRole.SUPER_ADMIN);
        assertEquals(Map.of("mentorApplications", 0L, "reports", 0L, "overdueTickets", 0L, "openBugs", 0L, "newPosts", 0L), home.home().get("todo"));
        assertEquals(List.of(), home.home().get("recentAudit"));
    }

    @Test void eachRoleGetsOnlyItsOwnNumbers() {
        var expected = Map.of(
            AccountRole.ADMIN_OPS, List.of(Set.of("reports", "overdueTickets", "openBugs", "newPosts"), Set.of("todo", "weekly", "members")),
            AccountRole.ADMIN_MENTOR_REVIEW, List.of(Set.of("mentorApplications"), Set.of("todo", "members")),
            AccountRole.ADMIN_CONTENT, List.of(Set.of(), Set.of("todo", "members")),
            AccountRole.ADMIN_SYSTEM, List.of(Set.of(), Set.of("todo", "members", "recentAudit")));
        expected.forEach((role, keys) -> {
            as(role);
            var view = home.home();
            assertEquals(keys.get(0), ((Map<?, ?>) view.get("todo")).keySet(), role.name());
            assertEquals(keys.get(1), view.keySet(), role.name());
        });
        as(null);
        assertEquals(ErrorCode.FORBIDDEN, assertThrows(ApiException.class, home::home).errorCode());
    }

    @Test void recentAuditIsFiveShortLines() {
        for (int i = 0; i < 7; i++) {
            store.create(FeatureStore.SYSTEM, FeatureType.AUDIT, "audit" + i, Map.of("action", "ACTION" + i, "target", "대상", "actor", "admin", "detail", Map.of("userId", "u1")));
            jdbc.update("UPDATE feature_record SET created_at = ? WHERE record_id = ?", "2027-01-0" + (i + 1) + "T00:00:00Z", "audit" + i);
        }
        as(AccountRole.ADMIN_SYSTEM);
        var rows = (List<?>) home.home().get("recentAudit");
        assertEquals(5, rows.size());
        assertEquals(Map.of("action", "ACTION6", "actor", "admin", "createdAt", "2027-01-07T00:00:00Z"), rows.get(0));
    }

    /** 본인이 재설정 코드를 받거나 새 비밀번호를 정한 기록은 감사 로그에서 본다. */
    @Test void recentAuditShowsWhatAdministratorsDid() {
        store.create(FeatureStore.SYSTEM, FeatureType.AUDIT, Map.of("action", "USER_ROLES", "target", "u1", "actor", "admin", "detail", Map.of()));
        for (int i = 0; i < 6; i++) store.create(FeatureStore.SYSTEM, FeatureType.AUDIT, Map.of("action", i % 2 == 0 ? "RESET_CODE_ISSUE" : "PASSWORD_RESET", "target", "u" + i, "actor", "u" + i, "detail", Map.of()));
        as(AccountRole.ADMIN_SYSTEM);
        assertEquals(List.of("USER_ROLES"), ((List<?>) home.home().get("recentAudit")).stream().map(row -> ((Map<?, ?>) row).get("action")).toList());
    }

    private String account(UserRole role) {
        var user = new UserEntity(UUID.randomUUID() + "@example.test", "이름", "hash", role, UserStatus.ACTIVE);
        when(users.findById(user.getId())).thenReturn(Optional.of(user));
        accounts.add(user);
        return user.getId();
    }
    private void as(AccountRole role) {
        String id = account(role == null ? UserRole.USER : UserRole.ADMIN);
        if (role != null && role != AccountRole.SUPER_ADMIN) roles.replace(id, EnumSet.of(role), null);
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(new AuthUserPrincipal(id, "admin@example.test", "ADMIN", null, null, 0), null, List.of()));
    }
    private void at(Object id, Instant created) { jdbc.update("UPDATE feature_record SET created_at = ? WHERE record_id = ?", created.toString(), id); }
    private void ticket(String category, String status, Instant created) { at(store.create(member, FeatureType.TICKET, Map.of("title", "t", "body", "b", "category", category, "status", status)).get("id"), created); }
    private void post(Instant created) { at(store.create("space", FeatureType.POST, Map.of("body", "글")).get("id"), created); }
    private static LocalDateTime ago(long hours) { return LocalDateTime.ofInstant(Instant.now().minus(Duration.ofHours(hours)), ZoneOffset.UTC); }
    private static String id() { return kr.timebar.diary.common.UlidGenerator.newUlid(); }
    private void mentorPost(String kind, String status, long hours) { jdbc.update("INSERT INTO mentor_post (id, kind, author_id, title, body, topic, job_group, status, created_at) VALUES (?, ?, ?, 't', 'b', '기타', '개발', ?, ?)", id(), kind, member, status, ago(hours)); }
    private void answer(String kind, String status, long hours) { jdbc.update("INSERT INTO mentor_reply (id, post_id, author_id, kind, body, status, created_at) VALUES (?, (SELECT MIN(id) FROM mentor_post), ?, ?, 'b', ?, ?)", id(), member, kind, status, ago(hours)); }
    private void report(String status) { jdbc.update("INSERT INTO mentor_report (id, target_kind, target_id, reporter_id, reason, status, created_at) VALUES (?, 'POST', ?, ?, 'SPAM', ?, ?)", id(), id(), member, status, ago(1)); }
    private void application(String status) { jdbc.update("INSERT INTO mentor_application (id, user_id, method, company, job_group, years_band, status, created_at) VALUES (?, ?, 'DOC', '회사', '개발', '1~3', ?, ?)", id(), member, status, ago(1)); }
}
