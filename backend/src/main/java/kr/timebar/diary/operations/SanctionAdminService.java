// 커뮤니티 제재(경고·기간 정지·영구 정지)를 운영자가 만들고 더 센 것으로 바꾸고 해제한다.
package kr.timebar.diary.operations;

import kr.timebar.diary.auth.AccountRole;
import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.feature.FeatureInput;
import kr.timebar.diary.feature.FeaturePage;
import kr.timebar.diary.security.CurrentUser;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/** 계정마다 적용 중인 정지나 영구 정지는 하나다. 대상의 계정 행을 잠근 뒤에 보고 바꾼다. 누가 처리했는지는 응답에 넣지 않는다. */
@Service
public class SanctionAdminService {
    private static final AccountRole OPS = AccountRole.ADMIN_OPS;
    private static final Set<Object> DAYS = Set.of(1, 7, 30);
    private final AdminService admin;
    private final UserRepository users;
    private final JdbcTemplate jdbc;

    public SanctionAdminService(AdminService admin, UserRepository users, JdbcTemplate jdbc) { this.admin = admin; this.users = users; this.jdbc = jdbc; }

    /** 새것부터 한 쪽. active는 적용 중인 정지와 영구 정지, all은 경고와 끝난 것까지다. */
    @Transactional(readOnly = true)
    public FeaturePage list(String state, String userId, int page, int size) {
        admin.require(OPS);
        FeatureInput.choice(Map.of("state", state), "state", "active", "all");
        FeaturePage.check(page, size);
        var args = new ArrayList<>();
        String where = " FROM community_sanction WHERE 1 = 1";
        if (state.equals("active")) { where += " AND " + SanctionGate.ACTIVE; args.add(SanctionGate.utc(Instant.now())); }
        if (userId != null && !userId.isEmpty()) { where += " AND user_id = ?"; args.add(userId); }
        long total = jdbc.queryForObject("SELECT COUNT(*)" + where, Long.class, args.toArray());
        args.add(size); args.add((long) page * size);
        var rows = jdbc.query("SELECT *" + where + " ORDER BY starts_at DESC, id DESC LIMIT ? OFFSET ?", SanctionAdminService::view, args.toArray());
        return new FeaturePage(named(rows), page, size, total);
    }

    /** replaceId를 주면 지금 제재를 끝내고 더 센 것으로 바꾼다. 둘은 함께 되거나 함께 안 되고 알림은 새 제재만 보낸다. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String, Object> create(Map<String, Object> body) {
        FeatureInput.keys(body, Set.of("userId", "kind", "days", "reason", "replaceId"));
        FeatureInput.choice(body, "kind", "WARN", "SUSPEND", "BAN");
        String userId = FeatureInput.requiredText(body, "userId"), kind = FeatureInput.text(body, "kind"), reason = reason(body), replaceId = FeatureInput.text(body, "replaceId");
        boolean warning = kind.equals("WARN"), suspension = kind.equals("SUSPEND");
        if (suspension ? !DAYS.contains(Objects.requireNonNullElse(body.get("days"), 0)) : body.get("days") != null) FeatureInput.fail("기간 정지는 1일, 7일, 30일 가운데 하나예요.");
        if (warning && !replaceId.isEmpty()) FeatureInput.fail("경고로는 지금 제재를 바꿀 수 없어요.");
        if (userId.equals(CurrentUser.id())) FeatureInput.fail("자신은 제재할 수 없어요.");
        lockTarget(userId);

        Instant now = Instant.now().truncatedTo(ChronoUnit.MICROS), endsAt = suspension ? now.plus(Duration.ofDays((Integer) body.get("days"))) : null;
        if (!warning) {
            var current = jdbc.query("SELECT * FROM community_sanction WHERE user_id = ? AND " + SanctionGate.ACTIVE, SanctionAdminService::view, userId, SanctionGate.utc(now)).stream().findFirst();
            if (!replaceId.equals(current.map(row -> row.get("id")).orElse(""))) throw new ApiException(ErrorCode.CONFLICT, "적용 중인 제재가 바뀌었어요. 목록을 새로 불러와 주세요.");
            current.ifPresent(row -> {
                if (row.get("kind").equals("BAN") || suspension && !endsAt.isAfter((Instant) row.get("endsAt"))) FeatureInput.fail("지금 제재보다 더 센 제재로만 바꿀 수 있어요.");
                end(replaceId, "더 센 제재로 바꿈", now);
            });
        }
        String id = UlidGenerator.newUlid();
        jdbc.update("INSERT INTO community_sanction (id, user_id, kind, reason, starts_at, ends_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)",
            id, userId, kind, reason, SanctionGate.utc(now), endsAt == null ? null : SanctionGate.utc(endsAt), CurrentUser.id());
        admin.tell(userId, warning ? "운영 기준에 따라 경고를 받았어요. 이유: " + reason : SanctionGate.notice(endsAt));
        admin.audit("SANCTION_CREATE", userId, replaceId.isEmpty() ? Map.of("kind", kind) : Map.of("kind", kind, "replaceId", replaceId));
        return find(id);
    }

    /** 적용 중인 정지와 영구 정지만 해제한다. 경고와 이미 끝난 것은 409다. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String, Object> lift(String id, Map<String, Object> body) {
        FeatureInput.keys(body, Set.of("reason"));
        String reason = reason(body);
        var found = find(id);
        String userId = found.get("userId").toString();
        lockTarget(userId);
        if (end(id, reason, Instant.now()) == 0) throw new ApiException(ErrorCode.CONFLICT, "이미 끝났거나 해제할 수 없는 제재예요.");
        admin.tell(userId, "커뮤니티 이용 제한이 해제됐어요.");
        admin.audit("SANCTION_LIFT", userId, Map.of("kind", found.get("kind")));
        return find(id);
    }

    /** 관리자 역할이 있는 계정은 최고 관리자만 다룬다. 자료를 지운 계정은 없는 계정이다. */
    private void lockTarget(String userId) {
        var target = admin.lockedWithActor(userId, false).get(userId);
        admin.guardAdminTarget(admin.require(OPS), target);
        if (target.getPurgedUtc() != null) throw new ApiException(ErrorCode.NOT_FOUND);
    }

    private int end(String id, String reason, Instant now) {
        return jdbc.update("UPDATE community_sanction SET lifted_at = ?, lifted_by = ?, lift_reason = ? WHERE id = ? AND " + SanctionGate.ACTIVE,
            SanctionGate.utc(now), CurrentUser.id(), reason, id, SanctionGate.utc(now));
    }

    private Map<String, Object> find(String id) {
        return named(jdbc.query("SELECT * FROM community_sanction WHERE id = ?", SanctionAdminService::view, id)).stream().findFirst()
            .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
    }

    /** users와 정렬 규칙이 달라 조인하지 않고 닉네임을 따로 읽는다. */
    private List<Map<String, Object>> named(List<Map<String, Object>> rows) {
        var names = users.findAllById(rows.stream().map(row -> row.get("userId").toString()).distinct().toList()).stream()
            .collect(Collectors.toMap(UserEntity::getId, UserEntity::getNickname));
        rows.forEach(row -> row.put("nickname", names.getOrDefault(row.get("userId").toString(), "")));
        return rows;
    }

    private static Map<String, Object> view(ResultSet rs, int index) throws SQLException {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("id", rs.getString("id"));
        row.put("userId", rs.getString("user_id"));
        row.put("nickname", "");
        row.put("kind", rs.getString("kind"));
        row.put("reason", rs.getString("reason"));
        row.put("startsAt", SanctionGate.instant(rs, "starts_at"));
        row.put("endsAt", SanctionGate.instant(rs, "ends_at"));
        row.put("liftedAt", SanctionGate.instant(rs, "lifted_at"));
        row.put("liftReason", rs.getString("lift_reason"));
        return row;
    }

    private static String reason(Map<String, Object> body) {
        String reason = FeatureInput.requiredText(body, "reason");
        if (reason.length() > 200) FeatureInput.fail("사유는 최대 200자입니다.");
        return reason;
    }
}
