// 선배 인증 신청을 심사하고, 증빙을 내려주고, 선배 자격을 해제한다.
package kr.timebar.diary.mentor;

import kr.timebar.diary.auth.AccountRole;
import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.auth.UserRoleStore;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.feature.FeatureInput;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.mentor.MentorStore.ApplicationStatus;
import kr.timebar.diary.operations.AdminService;
import kr.timebar.diary.security.CurrentUser;
import kr.timebar.diary.work.PortfolioAttachmentService.Download;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 쓰기는 모두 {@link AdminService#lockedWithActor}로 관리자와 대상 계정을 잠그고 로그인을 다시 본 뒤에 역할을 확인한다(DEC-193).
 * 잠금 전에는 계정을 읽지 않는다. 계정 표와 선배 표는 MySQL에서 정렬 규칙이 달라 조인하지 않는다.
 */
@Service
public class MentorReviewService {
    private static final int REASON_LIMIT = 500;
    private static final AccountRole REVIEW = AccountRole.ADMIN_MENTOR_REVIEW;

    private final AdminService admin;
    private final UserRepository users;
    private final UserRoleStore roles;
    private final MentorStore mentors;
    private final FeatureStore store;
    private final JdbcTemplate jdbc;

    public MentorReviewService(AdminService admin, UserRepository users, UserRoleStore roles, MentorStore mentors, FeatureStore store, JdbcTemplate jdbc) {
        this.admin = admin;
        this.users = users;
        this.roles = roles;
        this.mentors = mentors;
        this.store = store;
        this.jdbc = jdbc;
    }

    /** 대기 신청(오래된 순). 증빙은 이름과 크기만 준다. revokedBefore는 지난 해제 횟수다. */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> applications() {
        admin.require(REVIEW);
        var files = new HashMap<String, List<Map<String, Object>>>();
        jdbc.query("SELECT e.id, e.application_id, e.name, e.size_bytes FROM mentor_evidence e JOIN mentor_application a ON a.id = e.application_id WHERE a.status = 'PENDING' ORDER BY e.id",
            rs -> {
                files.computeIfAbsent(rs.getString("application_id"), key -> new ArrayList<>())
                    .add(Map.of("id", rs.getString("id"), "name", rs.getString("name"), "sizeBytes", rs.getInt("size_bytes")));
            });
        var revoked = new HashMap<String, Integer>();
        // 한 번의 해제는 승인 행 모두에 같은 시각을 남긴다
        jdbc.query("SELECT user_id, COUNT(DISTINCT revoked_at) FROM mentor_application WHERE revoked_at IS NOT NULL GROUP BY user_id",
            rs -> { revoked.put(rs.getString(1), rs.getInt(2)); });
        var rows = jdbc.query("SELECT id, user_id, company, job_group, years_band, created_at, version FROM mentor_application WHERE status = 'PENDING' ORDER BY created_at, id", (rs, index) -> {
            var row = new LinkedHashMap<String, Object>();
            row.put("id", rs.getString("id"));
            row.put("userId", rs.getString("user_id"));
            row.put("company", rs.getString("company"));
            row.put("jobGroup", rs.getString("job_group"));
            row.put("yearsBand", rs.getString("years_band"));
            row.put("createdAt", instant(rs.getObject("created_at", LocalDateTime.class)));
            row.put("files", files.getOrDefault(rs.getString("id"), List.of()));
            row.put("revokedBefore", revoked.getOrDefault(rs.getString("user_id"), 0));
            row.put("version", rs.getLong("version"));
            return (Map<String, Object>) row;
        });
        withNicknames(rows);
        return rows;
    }

    /** 승인이 있는 계정마다 현재 승인 하나(만료 포함). reportCount는 이름이 보이는 글·답글·프로필이 받은 신고 수다. */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> mentors() {
        admin.require(REVIEW);
        var current = new LinkedHashMap<String, Map<String, Object>>(); // 결정 순으로 읽어 마지막 승인이 남는다
        jdbc.query("SELECT user_id, company, expires_at FROM mentor_application WHERE status = 'APPROVED' ORDER BY decided_at, id", rs -> {
            current.put(rs.getString("user_id"), new LinkedHashMap<>(Map.of("userId", rs.getString("user_id"), "company", rs.getString("company"),
                "expiresAt", instant(rs.getObject("expires_at", LocalDateTime.class)))));
        });
        var rows = new ArrayList<Map<String, Object>>(current.values());
        var accounts = withNicknames(rows);
        var counts = MentorReportService.namedCounts(jdbc);
        for (var row : rows) {
            var account = accounts.get((String) row.get("userId"));
            row.put("reportCount", counts.getOrDefault((String) row.get("userId"), 0L));
            row.put("withdrawing", account != null && account.getWithdrawalRequestedUtc() != null);
        }
        return rows;
    }

    /** 승인·반려. 증빙은 같은 트랜잭션에서 지운다. 이미 결정했거나 버전이 다르면 409다. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String, Object> decide(String applicationId, Map<String, Object> body) {
        String userId = applicant(applicationId);
        var locked = admin.lockedWithActor(userId, false);
        admin.require(REVIEW);
        FeatureInput.keys(body, Set.of("action", "reason", "version"));
        FeatureInput.choice(body, "action", "APPROVE", "REJECT");
        long version = (long) FeatureInput.number(body, "version", 0, Long.MAX_VALUE, true); // 새 신청의 버전은 0이다
        boolean approve = "APPROVE".equals(body.get("action"));
        String reason = approve ? null : reason(body);
        String reviewer = CurrentUser.id();
        if (userId.equals(reviewer)) throw new ApiException(ErrorCode.CONFLICT, "자신의 신청은 심사할 수 없어요.");
        UserEntity account = locked.get(userId);
        if (approve && (!account.isActive() || account.getWithdrawalRequestedUtc() != null)) throw new ApiException(ErrorCode.CONFLICT, "이용이 중지됐거나 탈퇴를 신청한 계정은 승인할 수 없어요.");
        var now = Instant.now().truncatedTo(ChronoUnit.MICROS);
        var expires = approve ? now.atOffset(ZoneOffset.UTC).plusYears(1).toInstant() : null;
        var status = approve ? ApplicationStatus.APPROVED : ApplicationStatus.REJECTED;
        int changed = jdbc.update("UPDATE mentor_application SET status = ?, reviewer_id = ?, decided_at = ?, expires_at = ?, reject_reason = ?, version = version + 1"
                + " WHERE id = ? AND status = 'PENDING' AND version = ?",
            status.name(), reviewer, MentorStore.utc(now), MentorStore.utc(expires), reason, applicationId, version);
        if (changed == 0) throw new ApiException(ErrorCode.CONFLICT);
        if (approve) {
            var held = roles.stored(userId);
            if (held.add(AccountRole.MENTOR)) roles.replace(userId, held, reviewer);
        }
        mentors.purge(applicationId, now);
        MentorNotices.send(store, userId, approve ? "선배 인증이 승인됐어요." : "선배 인증이 반려됐어요.", "/mentors/me");
        admin.audit(approve ? "MENTOR_APPROVE" : "MENTOR_REJECT", applicationId, Map.of("userId", userId));
        return Map.of("id", applicationId, "status", status.name());
    }

    /** 증빙 파일 하나. 열 때마다 감사 기록을 남기므로 다른 쓰기처럼 잠그고 로그인을 다시 본다. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Download evidence(String applicationId, String fileId) {
        String userId = applicant(applicationId);
        admin.lockedWithActor(userId, false);
        admin.require(REVIEW);
        var file = jdbc.query("SELECT name, content FROM mentor_evidence WHERE id = ? AND application_id = ?",
            (rs, row) -> new Download(rs.getString("name"), rs.getBytes("content")), fileId, applicationId)
            .stream().findFirst().orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        admin.audit("MENTOR_EVIDENCE_VIEW", applicationId, Map.of("userId", userId, "fileId", fileId));
        return file;
    }

    /** 심사 화면의 자격 해제. 승인이 없으면 404이고 대기 신청도 건드리지 않는다. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void revokeMentor(String userId) {
        admin.lockedWithActor(userId, false);
        admin.require(REVIEW);
        if (mentors.approval(userId).isEmpty()) throw new ApiException(ErrorCode.NOT_FOUND);
        revoke(userId, userId);
    }

    /**
     * 선배 자격을 없앤다. 역할 확인은 부르는 쪽이 한다. 감사 기록에는 auditTarget만 남긴다
     * (신고 처리에서 부를 때 익명 작성자의 계정 ID가 남지 않게).
     * 다른 트랜잭션 안에서 부르면 여기 적은 격리 수준은 무시된다. 그 트랜잭션은 READ_COMMITTED여야 하고,
     * 먼저 다른 계정 행을 잠그지 않았어야 한다(여기서 관리자와 대상을 ID 순서로 잠근다. 어긋나면 교착이 생길 수 있다).
     */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void revoke(String userId, String auditTarget) {
        admin.lockedWithActor(userId, false);
        mentors.revokeAll(userId, CurrentUser.id(), Instant.now());
        admin.audit("MENTOR_REVOKE", auditTarget, Map.of());
    }

    private String applicant(String applicationId) {
        return jdbc.queryForList("SELECT user_id FROM mentor_application WHERE id = ?", String.class, applicationId)
            .stream().findFirst().orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
    }

    /** 신청자에게 보이는 글이라 회사 이름과 같은 문자 규칙을 쓴다. */
    private static String reason(Map<String, Object> body) {
        String raw = FeatureInput.text(body, "reason");
        if (MentorApplicationService.HIDDEN.matcher(raw).find()) FeatureInput.fail("반려 사유에는 줄바꿈이나 보이지 않는 문자를 쓸 수 없어요.");
        String reason = raw.strip();
        if (MentorApplicationService.BLANK.matcher(reason).matches() || reason.length() > REASON_LIMIT) FeatureInput.fail("반려 사유는 1~500자로 써 주세요.");
        return reason;
    }

    /** 행에 닉네임을 넣고 읽은 계정을 돌려준다. */
    private Map<String, UserEntity> withNicknames(List<Map<String, Object>> rows) {
        var accounts = users.findAllById(rows.stream().map(row -> (String) row.get("userId")).distinct().toList()).stream()
            .collect(Collectors.toMap(UserEntity::getId, account -> account));
        for (var row : rows) {
            var account = accounts.get((String) row.get("userId"));
            row.put("nickname", account == null ? "" : account.getNickname());
        }
        return accounts;
    }

    private static String instant(LocalDateTime utc) {
        return utc.toInstant(ZoneOffset.UTC).toString();
    }
}
