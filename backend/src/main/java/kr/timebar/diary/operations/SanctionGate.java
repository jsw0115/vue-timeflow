// 커뮤니티 이용이 제한된 계정인지 요청마다 DB에서 확인한다. 커뮤니티·선배·채팅의 쓰기가 함께 부른다.
package kr.timebar.diary.operations;

import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.records.DayPolicy;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.*;

/** AdminService가 SocialService를 받으므로 여기서는 JdbcTemplate만 쓴다. 만들기와 해제는 SanctionAdminService가 한다. */
@Component
public class SanctionGate {
    /** 적용 중인 정지와 영구 정지. 지금 시각(UTC)을 하나 바인딩한다. */
    static final String ACTIVE = "lifted_at IS NULL AND (kind = 'BAN' OR (kind = 'SUSPEND' AND ends_at > ?))";
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("M월 d일").withZone(DayPolicy.DEFAULT_ZONE);
    private final JdbcTemplate jdbc;

    public SanctionGate(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    /** 남이 보는 글을 쓰는 요청이 부른다. 제한 중이면 끝나는 날과 함께 403이다. */
    public void requireWritable(String userId) {
        current(userId).ifPresent(row -> { throw new ApiException(ErrorCode.COMMUNITY_RESTRICTED, notice((Instant) row.get("endsAt"))); });
    }

    /** 커뮤니티 방의 같이 하기에 참여하는 요청이 부른다(DEC-371). */
    public void requireJoinable(String userId) {
        current(userId).ifPresent(row -> {
            var endsAt = (Instant) row.get("endsAt");
            throw new ApiException(ErrorCode.COMMUNITY_RESTRICTED, "커뮤니티 이용이 정지된 동안에는 커뮤니티 방에 참여할 수 없어요." + (endsAt == null ? "" : " (" + DAY.format(endsAt) + "까지)"));
        });
    }

    /** 이 가운데 지금 제한된 계정. 여러 명을 한 번에 조회한다. */
    public Set<String> restricted(Collection<String> userIds) {
        if (userIds.isEmpty()) return Set.of();
        var args = new ArrayList<Object>(userIds);
        args.add(utc(Instant.now()));
        return new HashSet<>(jdbc.queryForList("SELECT user_id FROM community_sanction WHERE user_id IN (" + String.join(",", Collections.nCopies(userIds.size(), "?")) + ") AND " + ACTIVE, String.class, args.toArray()));
    }

    public boolean restricted(String userId) { return current(userId).isPresent(); }

    /** 본인에게 보일 지금의 제한({kind, endsAt, reason}). 영구 정지는 endsAt이 null이다. */
    Optional<Map<String, Object>> current(String userId) {
        return jdbc.query("SELECT kind, ends_at, reason FROM community_sanction WHERE user_id = ? AND " + ACTIVE, (rs, row) -> {
            Map<String, Object> view = new LinkedHashMap<>();
            view.put("kind", rs.getString("kind"));
            view.put("endsAt", instant(rs, "ends_at"));
            view.put("reason", rs.getString("reason"));
            return view;
        }, userId, utc(Instant.now())).stream().findFirst();
    }

    /** 본인이 내려받는 제재 기록. 만들고 해제한 운영자는 넣지 않는다. */
    List<Map<String, Object>> history(String userId) {
        return jdbc.query("SELECT kind, reason, starts_at, ends_at, lifted_at, lift_reason FROM community_sanction WHERE user_id = ? ORDER BY starts_at, id", (rs, row) -> {
            Map<String, Object> view = new LinkedHashMap<>();
            view.put("kind", rs.getString("kind"));
            view.put("reason", rs.getString("reason"));
            view.put("startsAt", instant(rs, "starts_at"));
            view.put("endsAt", instant(rs, "ends_at"));
            view.put("liftedAt", instant(rs, "lifted_at"));
            view.put("liftReason", rs.getString("lift_reason"));
            return view;
        }, userId);
    }

    /** 거절 문구와 알림이 함께 쓴다. 화면(restriction.mjs)도 앞 문장으로 이 거절을 알아본다. */
    static String notice(Instant endsAt) {
        return "커뮤니티 이용이 제한됐어요. " + (endsAt == null ? "" : DAY.format(endsAt) + "까지 ") + "글과 댓글을 쓸 수 없어요.";
    }

    static LocalDateTime utc(Instant at) { return LocalDateTime.ofInstant(at, ZoneOffset.UTC); }
    static Instant instant(ResultSet rs, String column) throws SQLException {
        var at = rs.getObject(column, LocalDateTime.class);
        return at == null ? null : at.toInstant(ZoneOffset.UTC);
    }
}
