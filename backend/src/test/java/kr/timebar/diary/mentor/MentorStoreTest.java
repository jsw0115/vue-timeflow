// 선배 인증 저장소의 현재 승인·자격 판정과 신청 정리를 H2에서 확인한다.
package kr.timebar.diary.mentor;

import kr.timebar.diary.auth.*;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.mentor.MentorStore.ApplicationStatus;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.EnumSet;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

@SpringJUnitConfig(FeatureTestConfig.class)
class MentorStoreTest {
    private static final Instant NOW = Instant.parse("2026-12-26T00:00:00.123456Z");
    @Autowired MentorStore mentors;
    @Autowired UserRoleStore roles;
    @Autowired JdbcTemplate jdbc;

    @Test void approvalIsTheLatestDecidedApprovedRow() {
        var user = account().getId();
        // 늦게 신청한 쪽을 먼저 심사했다. 현재 승인은 신청 순서가 아니라 결정 시각이 정한다
        var decidedLast = insert(user, ApplicationStatus.APPROVED, "새 회사", days(-20), days(-1), days(364));
        insert(user, ApplicationStatus.APPROVED, "옛 회사", days(-10), days(-5), days(360));

        var approval = mentors.approval(user).orElseThrow();
        assertEquals(decidedLast, approval.id());
        assertEquals("새 회사", approval.company());
        assertEquals("개발", approval.jobGroup());
        assertEquals("4~6년", approval.yearsBand());
        assertEquals(days(-20), approval.createdAt());
        assertEquals(days(-1), approval.decidedAt());
        assertEquals(days(364), approval.expiresAt());
        // 읽을 때의 역변환을 거치지 않고, 저장된 값이 UTC 벽시계 값인지 직접 본다
        assertEquals("2027-12-25 00:00:00.123456", stored("expires_at", decidedLast));
    }

    @Test void revocationTimeOutranksAnEarlierRejectedReapplication() {
        var user = account().getId();
        assertTrue(mentors.lastRevokedAt(user).isEmpty());
        var approved = insert(user, ApplicationStatus.APPROVED, "회사", days(-40), days(-39), days(326));
        var rejected = insert(user, ApplicationStatus.REJECTED, "다음 회사", days(-3), days(-2), null);

        mentors.revokeAll(user, "reviewer", NOW);

        var latest = mentors.latest(user).orElseThrow();
        assertEquals(rejected, latest.id());
        assertEquals(NOW, mentors.lastRevokedAt(user).orElseThrow());
        assertFalse(mentors.lastRevokedAt(user).orElseThrow().isBefore(latest.decidedAt()));
        assertEquals("2026-12-26 00:00:00.123456", stored("revoked_at", approved));
        assertNull(stored("revoked_at", rejected));

        // 해제 뒤에 낸 신청이 반려되면 그 결정이 해제보다 나중이다
        insert(user, ApplicationStatus.REJECTED, "새 회사", days(1), days(2), null);
        assertTrue(mentors.latest(user).orElseThrow().decidedAt().isAfter(mentors.lastRevokedAt(user).orElseThrow()));
    }

    @Test void revokingWithoutApprovalLeavesNoRevocationTime() {
        var user = account().getId();
        insert(user, ApplicationStatus.PENDING, "회사", days(-2), null, null);

        mentors.revokeAll(user, "reviewer", NOW);

        assertTrue(mentors.lastRevokedAt(user).isEmpty());
    }

    @Test void expiredApprovalIsNotActive() {
        var user = account().getId();
        insert(user, ApplicationStatus.APPROVED, "회사", days(-366), days(-365), NOW);

        assertTrue(mentors.activeApproval(user, NOW.minus(1, ChronoUnit.MICROS)));
        assertFalse(mentors.activeApproval(user, NOW));
        assertTrue(mentors.approval(user).isPresent(), "만료된 승인도 현재 승인으로 읽혀야 만료 상태를 보일 수 있다");
    }

    @Test void latestSkipsCancelledApplications() {
        var user = account().getId();
        assertTrue(mentors.latest(user).isEmpty());
        insert(user, ApplicationStatus.CANCELLED, "취소", days(-1), null, null);
        assertTrue(mentors.latest(user).isEmpty());
        var revoked = insert(user, ApplicationStatus.REVOKED, "해제", days(-9), days(-8), days(357));
        insert(user, ApplicationStatus.REJECTED, "옛 반려", days(-30), days(-29), null);

        assertEquals(revoked, mentors.latest(user).orElseThrow().id());
    }

    @Test void revokeAllLeavesNoApprovedRowAndRemovesRole() {
        var user = account().getId();
        var other = account().getId();
        roles.replace(user, EnumSet.of(AccountRole.MENTOR, AccountRole.ADMIN_OPS), "seed");
        insert(user, ApplicationStatus.APPROVED, "옛 회사", days(-400), days(-399), days(-34));
        insert(user, ApplicationStatus.APPROVED, "새 회사", days(-40), days(-39), days(326));
        var waiting = insert(user, ApplicationStatus.PENDING, "다음 회사", days(-2), null, null);
        evidence(waiting);
        var untouched = insert(other, ApplicationStatus.PENDING, "남의 회사", days(-2), null, null);
        evidence(untouched);

        mentors.revokeAll(user, "reviewer", NOW);

        assertTrue(mentors.approval(user).isEmpty());
        assertTrue(mentors.pending(user).isEmpty());
        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM mentor_application WHERE user_id = ? AND status = 'REVOKED' AND reviewer_id = 'reviewer' AND version = 1", Integer.class, user));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM mentor_application WHERE id = ? AND status = 'CANCELLED' AND version = 1 AND purged_at IS NOT NULL", Integer.class, waiting));
        assertEquals(0, evidenceCount(waiting));
        assertEquals(1, evidenceCount(untouched));
        assertEquals(untouched, mentors.pending(other).orElseThrow().id());
        assertEquals(EnumSet.of(AccountRole.ADMIN_OPS), roles.stored(user));
    }

    @Test void cancelPendingKeepsApprovalAndRole() {
        var user = account().getId();
        roles.replace(user, EnumSet.of(AccountRole.MENTOR), "seed");
        var approved = insert(user, ApplicationStatus.APPROVED, "회사", days(-40), days(-39), days(326));
        var waiting = insert(user, ApplicationStatus.PENDING, "다음 회사", days(-2), null, null);
        evidence(waiting);

        mentors.cancelPending(user, NOW);

        assertEquals(approved, mentors.approval(user).orElseThrow().id());
        assertEquals(approved, mentors.latest(user).orElseThrow().id());
        assertEquals(0, evidenceCount(waiting));
        assertEquals(EnumSet.of(AccountRole.MENTOR), roles.stored(user));
    }

    @Test void withdrawalOrSuspendedAccountIsNotActive() {
        var account = account();
        insert(account.getId(), ApplicationStatus.APPROVED, "회사", days(-2), days(-1), days(364));
        assertFalse(mentors.active(account, NOW), "MENTOR 역할이 없으면 선배가 아니다");
        roles.replace(account.getId(), EnumSet.of(AccountRole.MENTOR), "seed");
        assertTrue(mentors.active(account, NOW));
        assertFalse(mentors.active(account, days(364)));

        account.requestWithdrawal();
        assertFalse(mentors.active(account, NOW));
        account.cancelWithdrawal();
        assertTrue(mentors.active(account, NOW));

        account.changeAdminState(UserRole.USER, UserStatus.SUSPENDED);
        assertFalse(mentors.active(account, NOW));
    }

    @Test void sharedValuesAreTheAgreedOnes() {
        assertEquals(List.of("개발", "기획", "디자인", "마케팅", "영업", "경영지원", "연구", "기타"), MentorValues.JOB_GROUPS);
        assertEquals(List.of("1~3년", "4~6년", "7~9년", "10년+"), MentorValues.YEARS_BANDS);
        assertEquals(List.of("면접", "포트폴리오", "이력서", "연봉 협상", "회사 생활", "직무 소개", "법률·세무", "기타"), MentorValues.TOPICS);
    }

    private static UserEntity account() {
        return new UserEntity(java.util.UUID.randomUUID() + "@test.local", "선배", "hash", UserRole.USER, UserStatus.ACTIVE);
    }

    private static Instant days(long days) { return NOW.plus(days, ChronoUnit.DAYS); }

    private String insert(String userId, ApplicationStatus status, String company, Instant createdAt, Instant decidedAt, Instant expiresAt) {
        var id = kr.timebar.diary.common.UlidGenerator.newUlid();
        jdbc.update("INSERT INTO mentor_application (id, user_id, status, method, company, job_group, years_band, created_at, decided_at, expires_at) VALUES (?, ?, ?, 'DOCUMENT', ?, '개발', '4~6년', ?, ?, ?)",
            id, userId, status.name(), company, MentorStore.utc(createdAt), MentorStore.utc(decidedAt), MentorStore.utc(expiresAt));
        return id;
    }

    private String stored(String column, String applicationId) {
        return jdbc.queryForObject("SELECT CAST(" + column + " AS VARCHAR) FROM mentor_application WHERE id = ?", String.class, applicationId);
    }

    private void evidence(String applicationId) {
        jdbc.update("INSERT INTO mentor_evidence (id, application_id, name, media_type, size_bytes, content) VALUES (?, ?, 'a.pdf', 'application/pdf', 1, ?)",
            kr.timebar.diary.common.UlidGenerator.newUlid(), applicationId, new byte[]{1});
    }

    private int evidenceCount(String applicationId) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM mentor_evidence WHERE application_id = ?", Integer.class, applicationId);
    }
}
