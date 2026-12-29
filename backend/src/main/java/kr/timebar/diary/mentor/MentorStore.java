// 선배 인증 신청·증빙 표를 읽고 정리하며, 지금 선배 자격이 있는지 판단한다.
package kr.timebar.diary.mentor;

import kr.timebar.diary.auth.AccountRole;
import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRoleStore;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.Optional;

/**
 * 계정 행을 스스로 잠그지 않고 트랜잭션도 열지 않는다. {@link #cancelPending}·{@link #revokeAll}·{@link #purge}는
 * 호출자가 READ_COMMITTED 트랜잭션에서 그 계정 행을 먼저 잠근 뒤 불러야 한다. 조회 결과로 무엇을 쓸지 정할 때도 같다.
 */
@Component
public class MentorStore {
    public enum ApplicationStatus { PENDING, APPROVED, REJECTED, CANCELLED, EXPIRED, REVOKED }

    public record Application(String id, String userId, ApplicationStatus status, String company, String jobGroup, String yearsBand,
                              String rejectReason, Instant createdAt, Instant decidedAt, Instant expiresAt, long version) {
        /** 승인 신청이 보증하는 배지 값. 본인도 고치지 못한다. */
        Map<String, Object> badge() {
            return Map.of("company", company, "jobGroup", jobGroup, "yearsBand", yearsBand, "expiresAt", expiresAt.toString());
        }
    }

    private static final String SELECT = "SELECT id, user_id, status, company, job_group, years_band, reject_reason, created_at, decided_at, expires_at, version"
        + " FROM mentor_application WHERE user_id = ? AND ";

    private final JdbcTemplate jdbc;
    private final UserRoleStore roles;

    public MentorStore(JdbcTemplate jdbc, UserRoleStore roles) {
        this.jdbc = jdbc;
        this.roles = roles;
    }

    /** 취소한 신청을 뺀 마지막 신청. */
    public Optional<Application> latest(String userId) {
        return first(userId, "status <> 'CANCELLED' ORDER BY created_at DESC, id DESC");
    }

    /** 현재 승인: 승인 행 가운데 결정 시각이 가장 늦은 것. 만료됐어도 돌려준다. */
    public Optional<Application> approval(String userId) {
        return first(userId, "status = 'APPROVED' ORDER BY decided_at DESC, id DESC");
    }

    public Optional<Application> pending(String userId) {
        return first(userId, "status = 'PENDING' ORDER BY created_at DESC, id DESC");
    }

    /**
     * 마지막으로 자격을 해제한 시각. 해제한 적이 없으면 비어 있다.
     * 상태가 revoked인 조건: {@link #approval}이 없고, 이 값이 있으며, {@link #latest}가 없거나
     * 그 신청의 decidedAt(대기 중처럼 없으면 createdAt)이 이 시각 이하이다.
     */
    public Optional<Instant> lastRevokedAt(String userId) {
        return Optional.ofNullable(jdbc.queryForObject("SELECT MAX(revoked_at) FROM mentor_application WHERE user_id = ?", LocalDateTime.class, userId))
            .map(value -> value.toInstant(ZoneOffset.UTC));
    }

    /** 승인받은 적이 있는지. 해제는 승인 행을 REVOKED로 바꾸므로 함께 센다. */
    public boolean everApproved(String userId) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM mentor_application WHERE user_id = ? AND status IN ('APPROVED', 'REVOKED')", Integer.class, userId) > 0;
    }

    /** 글쓰기 규칙에 동의했는지. */
    public boolean rulesAgreed(String userId) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM mentor_rules_agreement WHERE user_id = ?", Integer.class, userId) > 0;
    }

    public boolean activeApproval(String userId, Instant now) {
        return approval(userId).map(found -> found.expiresAt() != null && found.expiresAt().isAfter(now)).orElse(false);
    }

    /** 지금 선배로서 쓸 수 있는 계정인지. 토큰의 역할이 아니라 저장된 값을 본다. */
    public boolean active(UserEntity account, Instant now) {
        return account.isActive() && account.getWithdrawalRequestedUtc() == null
            && roles.stored(account.getId()).contains(AccountRole.MENTOR) && activeApproval(account.getId(), now);
    }

    /** 대기 신청을 취소하고 증빙을 지운다. 기존 승인은 그대로다. 호출자가 계정 행을 잠가야 한다. */
    public void cancelPending(String userId, Instant now) {
        for (var id : jdbc.queryForList("SELECT id FROM mentor_application WHERE user_id = ? AND status = 'PENDING'", String.class, userId)) {
            jdbc.update("UPDATE mentor_application SET status = 'CANCELLED', version = version + 1 WHERE id = ?", id);
            purge(id, now);
        }
    }

    /** 선배 자격을 없앤다: 대기 신청 취소, 모든 승인 해제, MENTOR 역할 제거(다른 역할은 남김). 호출자가 계정 행을 잠가야 한다. */
    public void revokeAll(String userId, String reviewerId, Instant now) {
        cancelPending(userId, now);
        jdbc.update("UPDATE mentor_application SET status = 'REVOKED', reviewer_id = ?, revoked_at = ?, version = version + 1 WHERE user_id = ? AND status = 'APPROVED'", reviewerId, utc(now), userId);
        var kept = roles.stored(userId);
        if (kept.remove(AccountRole.MENTOR)) roles.replace(userId, kept, reviewerId);
    }

    /** 신청의 증빙 파일을 지우고 파기 시각을 남긴다. 호출자가 그 계정 행을 잠가야 한다. */
    public void purge(String applicationId, Instant now) {
        jdbc.update("DELETE FROM mentor_evidence WHERE application_id = ?", applicationId);
        jdbc.update("UPDATE mentor_application SET purged_at = ? WHERE id = ?", utc(now), applicationId);
    }

    /** 이 표의 시각은 UTC DATETIME(6)이다. 서버 시간대를 타지 않게 LocalDateTime으로 바꿔 쓴다. */
    static LocalDateTime utc(Instant instant) {
        return instant == null ? null : LocalDateTime.ofInstant(instant.truncatedTo(ChronoUnit.MICROS), ZoneOffset.UTC);
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        var value = rs.getObject(column, LocalDateTime.class);
        return value == null ? null : value.toInstant(ZoneOffset.UTC);
    }

    private Optional<Application> first(String userId, String condition) {
        return jdbc.query(SELECT + condition + " LIMIT 1", (rs, row) -> new Application(
            rs.getString("id"), rs.getString("user_id"), ApplicationStatus.valueOf(rs.getString("status")), rs.getString("company"),
            rs.getString("job_group"), rs.getString("years_band"), rs.getString("reject_reason"), instant(rs, "created_at"),
            instant(rs, "decided_at"), instant(rs, "expires_at"), rs.getLong("version")), userId).stream().findFirst();
    }
}
