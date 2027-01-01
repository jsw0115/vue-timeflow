// 로그인(refresh 토큰 묶음)마다 브라우저·운영체제 이름과 로그인·마지막 이용 시각을 V23 표에 남긴다.
package kr.timebar.diary.auth;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.Map;

/** 쓰는 메서드는 부르는 쪽이 users 행을 잠근 트랜잭션 안에서 부른다. 시각은 UTC다. */
@Component
public class LoginSessionStore {
    /** createdUtc가 null이면 표가 생기기 전부터 있던 로그인이다. */
    public record Row(String client, String platform, LocalDateTime createdUtc, LocalDateTime lastSeenUtc) { }

    private final JdbcTemplate jdbc;

    public LoginSessionStore(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    /** 새 로그인. */
    void started(String userId, String familyId) {
        LocalDateTime now = now();
        insert(userId, familyId, now, now);
    }

    /** 이어 쓴 로그인. 이름과 로그인 시각은 바꾸지 않는다. */
    void seen(String userId, String familyId) {
        LocalDateTime now = now();
        // 없는 행에 UPDATE를 먼저 보내면 MySQL이 빈 구간을 잠근다(IMP-057). 먼저 읽는다
        boolean exists = jdbc.queryForObject("SELECT COUNT(*) FROM login_session WHERE user_id = ? AND family_id = ?", Integer.class, userId, familyId) > 0;
        if (exists) jdbc.update("UPDATE login_session SET last_seen_utc = ? WHERE user_id = ? AND family_id = ?", now, userId, familyId);
        else insert(userId, familyId, null, now);
    }

    /** 묶음 ID마다 한 줄. 끝난 로그인의 줄도 정리 전까지 들어 있다. */
    public Map<String, Row> byFamily(String userId) {
        var rows = new HashMap<String, Row>();
        jdbc.query("SELECT family_id, client, platform, created_utc, last_seen_utc FROM login_session WHERE user_id = ?", rs -> {
            rows.put(rs.getString(1), new Row(rs.getString(2), rs.getString(3), rs.getObject(4, LocalDateTime.class), rs.getObject(5, LocalDateTime.class)));
        }, userId);
        return rows;
    }

    /** 토큰이 모두 지워졌고 before(UTC)보다 전에 마지막으로 쓴 로그인의 줄을 지운다. */
    public int deleteEnded(LocalDateTime before) {
        // 조건으로 바로 지우면 훑은 구간이 잠기므로 후보를 읽고 기본 키로 지운다. 토큰이 없는 묶음은 다시 살아나지 않는다
        var ended = jdbc.query("SELECT s.user_id, s.family_id FROM login_session s WHERE s.last_seen_utc < ? AND NOT EXISTS (SELECT 1 FROM refresh_token t WHERE t.user_id = s.user_id AND t.device_id = s.family_id)",
            (rs, row) -> new Object[]{rs.getString(1), rs.getString(2)}, before);
        jdbc.batchUpdate("DELETE FROM login_session WHERE user_id = ? AND family_id = ?", ended);
        return ended.size();
    }

    private void insert(String userId, String familyId, LocalDateTime created, LocalDateTime seen) {
        var client = LoginClient.current();
        jdbc.update("INSERT INTO login_session (user_id, family_id, client, platform, created_utc, last_seen_utc) VALUES (?, ?, ?, ?, ?, ?)", userId, familyId, client.client(), client.platform(), created, seen);
    }

    private static LocalDateTime now() { return LocalDateTime.now(ZoneOffset.UTC); }
}
