// 계정 정지·삭제·탈퇴 신청이 선배 자격과 증빙을 정리하는지 H2로 확인한다.
package kr.timebar.diary.mentor;

import kr.timebar.diary.auth.*;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.operations.AdminService;
import kr.timebar.diary.operations.WithdrawalService;
import kr.timebar.diary.security.AuthUserPrincipal;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

@SpringJUnitConfig(FeatureTestConfig.class)
class MentorAccountLifecycleTest {
    private static final String PASSWORD = "right-pass-1";

    @Autowired AdminService admin;
    @Autowired WithdrawalService withdrawals;
    @Autowired MentorApplicationService applications;
    @Autowired MentorReviewService reviews;
    @Autowired MentorStore mentors;
    @Autowired UserRoleStore roles;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder encoder;
    @Autowired JdbcTemplate jdbc;
    UserEntity mentor, boss;

    @BeforeEach void setup() {
        for (String table : List.of("mentor_evidence", "mentor_application", "user_role", "feature_record")) jdbc.update("DELETE FROM " + table);
        mentor = account(UserRole.USER);
        boss = account(UserRole.ADMIN);
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(
                new AuthUserPrincipal(boss.getId(), "boss@test.local", "ADMIN", null, null, boss.getAuthVersion()), null, List.of()));
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    @Test void suspendRevokesAndPurges() {
        approvedWithPending();
        admin.updateUser(mentor.getId(), Map.of("status", "SUSPENDED"));
        assertRevokedAndPurged();
    }

    @Test void deleteRevokesAndPurges() {
        approvedWithPending();
        admin.deleteUser(mentor.getId());
        assertRevokedAndPurged();
    }

    @Test void reactivationDoesNotRestoreMentor() {
        approvedWithPending();
        admin.updateUser(mentor.getId(), Map.of("status", "SUSPENDED"));
        admin.updateUser(mentor.getId(), Map.of("status", "ACTIVE"));
        assertFalse(mentors.activeApproval(mentor.getId(), Instant.now()));
        assertFalse(mentors.active(mentor, Instant.now()));
    }

    @Test void nicknameOnlyUpdateKeepsMentor() {
        approvedWithPending();
        admin.updateUser(mentor.getId(), Map.of("nickname", "새 이름"));
        assertTrue(mentors.active(mentor, Instant.now()));
        assertTrue(mentors.pending(mentor.getId()).isPresent());
        assertEquals(1, evidence());
    }

    @Test void withdrawalCancelsPendingOnly() {
        approvedWithPending();
        withdrawals.request(mentor.getId(), Map.of("password", PASSWORD));
        assertEquals(List.of("APPROVED", "CANCELLED"), statuses());
        assertEquals(0, evidence());
        assertTrue(roles.stored(mentor.getId()).contains(AccountRole.MENTOR));
        assertFalse(mentors.active(mentor, Instant.now()));
    }

    @Test void cancellingWithdrawalRestoresMentor() {
        approvedWithPending();
        withdrawals.request(mentor.getId(), Map.of("password", PASSWORD));
        withdrawals.cancel(mentor.getId());
        assertTrue(mentors.active(mentor, Instant.now()));
        assertTrue(mentors.pending(mentor.getId()).isEmpty(), "취소한 대기 신청은 돌아오지 않는다");
    }

    /** 탈퇴 신청은 오류 응답에도 커밋하므로, 거절된 요청이 증빙을 먼저 지우면 안 된다. */
    @Test void refusedWithdrawalKeepsPendingEvidence() {
        approvedWithPending();
        assertThrows(ApiException.class, () -> withdrawals.request(mentor.getId(), Map.of("password", "wrong-pass-1")));
        assertTrue(mentors.pending(mentor.getId()).isPresent());
        assertEquals(1, evidence());
    }

    /** H2의 기본 격리 수준도 READ_COMMITTED라 빠져도 동작 시험으로는 드러나지 않는다. MySQL(REPEATABLE READ)에서는 잠금을 기다리는 사이의 커밋을 못 본다. */
    @Test void lockingTransactionsDeclareReadCommitted() throws Exception {
        for (var method : List.of(
                MentorReviewService.class.getMethod("decide", String.class, Map.class),
                MentorReviewService.class.getMethod("evidence", String.class, String.class),
                MentorReviewService.class.getMethod("revokeMentor", String.class),
                MentorReviewService.class.getMethod("revoke", String.class, String.class),
                MentorApplicationService.class.getMethod("apply", String.class, String.class, String.class, String.class, boolean.class, List.class),
                MentorApplicationService.class.getMethod("cancel", String.class),
                AdminService.class.getMethod("updateUser", String.class, Map.class),
                AdminService.class.getMethod("deleteUser", String.class),
                WithdrawalService.class.getMethod("request", String.class, Map.class))) {
            var tx = method.getAnnotation(Transactional.class);
            assertNotNull(tx, method.getName());
            assertEquals(Isolation.READ_COMMITTED, tx.isolation(), method.getDeclaringClass().getSimpleName() + "." + method.getName());
        }
    }

    private UserEntity account(UserRole role) {
        var account = new UserEntity(UUID.randomUUID() + "@test.local", "선배", encoder.encode(PASSWORD), role, UserStatus.ACTIVE);
        when(users.findById(account.getId())).thenReturn(Optional.of(account));
        return account;
    }

    /** 승인 하나와, 그 뒤에 새로 낸 대기 신청 하나(증빙 1개). */
    private void approvedWithPending() {
        apply();
        reviews.decide(mentors.pending(mentor.getId()).orElseThrow().id(), Map.of("action", "APPROVE", "version", 0));
        apply();
        assertTrue(mentors.active(mentor, Instant.now()));
        assertEquals(1, evidence());
    }

    private void apply() {
        applications.apply(mentor.getId(), "회사", "개발", "4~6년", true, List.of(new MentorApplicationService.Upload("a.pdf", "%PDF-1.4".getBytes())));
    }

    private void assertRevokedAndPurged() {
        assertEquals(List.of("CANCELLED", "REVOKED"), statuses());
        assertFalse(roles.stored(mentor.getId()).contains(AccountRole.MENTOR));
        assertEquals(0, evidence());
    }

    private List<String> statuses() {
        return jdbc.queryForList("SELECT status FROM mentor_application WHERE user_id = ? ORDER BY status", String.class, mentor.getId());
    }

    private int evidence() {
        return jdbc.queryForObject("SELECT COUNT(*) FROM mentor_evidence", Integer.class);
    }
}
