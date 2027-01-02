// 2단계 인증의 비밀 값(암호문)과 복구 코드(해시)를 V17 표에서 읽고 바꾼다. 표 이름은 admin_이지만 일반 사용자도 쓴다(DEC-270).
package kr.timebar.diary.auth;

import kr.timebar.diary.common.TokenHashSupporter;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.*;

/**
 * 여러 문장을 쓰는 메서드가 있다. 부르는 쪽이 users 행을 잠근 READ_COMMITTED 트랜잭션 안에서 부른다.
 * REPEATABLE READ면 잠그기 전의 일반 조회가 읽기 시점을 고정해, 앞 요청이 만든 복구 코드를 보지 못하고 남긴다. 두 계정이 동시에 다시 받을 때의 구간 잠금 교착도 READ_COMMITTED라야 없다.
 */
@Component
public class AdminTwoFactorStore {
    private final JdbcTemplate jdbc;

    public AdminTwoFactorStore(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    /** 코드를 확인해 등록을 마친 계정인지. 확인 전 값만 있으면 아니다. */
    public boolean registered(String userId) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM admin_totp WHERE user_id = ? AND secret_enc IS NOT NULL", Integer.class, userId) > 0;
    }

    /** ids 가운데 등록을 마친 계정. */
    public Set<String> registeredIds(Collection<String> ids) {
        if (ids.isEmpty()) return Set.of();
        String marks = String.join(",", Collections.nCopies(ids.size(), "?"));
        return new HashSet<>(jdbc.queryForList("SELECT user_id FROM admin_totp WHERE secret_enc IS NOT NULL AND user_id IN (" + marks + ")", String.class, ids.toArray()));
    }

    /** 등록한 비밀 값의 암호문. */
    public Optional<byte[]> secret(String userId) {
        return bytes("SELECT secret_enc FROM admin_totp WHERE user_id = ?", userId);
    }

    /** 코드를 확인하기 전 비밀 값의 암호문. */
    public Optional<byte[]> pending(String userId) {
        return bytes("SELECT pending_enc FROM admin_totp WHERE user_id = ?", userId);
    }

    /** 확인 전 비밀 값을 둔다. 등록한 값은 register까지 그대로라 예전 앱이 계속 통한다. */
    public void savePending(String userId, byte[] encrypted) {
        // 없는 행에 UPDATE·DELETE를 먼저 보내면 MySQL이 빈 구간을 잠가, 두 계정의 첫 등록이 INSERT에서 교착한다(IMP-057). 먼저 읽는다
        boolean exists = jdbc.queryForObject("SELECT COUNT(*) FROM admin_totp WHERE user_id = ?", Integer.class, userId) > 0;
        jdbc.update(exists ? "UPDATE admin_totp SET pending_enc = ? WHERE user_id = ?" : "INSERT INTO admin_totp (pending_enc, user_id) VALUES (?, ?)", encrypted, userId);
    }

    /**
     * 확인 전 값을 등록한 값으로 옮긴다. 확인 전 값이 없으면 아무것도 바꾸지 않고 false.
     * 새 비밀 값이라 옛 last_step과 견주지 않고 step으로 다시 시작한다.
     */
    public boolean register(String userId, long step) {
        // MySQL은 왼쪽부터 바꾸므로 secret_enc를 pending_enc보다 먼저 적는다
        return jdbc.update("UPDATE admin_totp SET secret_enc = pending_enc, pending_enc = NULL, last_step = ?, registered_at = ? WHERE user_id = ? AND pending_enc IS NOT NULL",
            step, LocalDateTime.now(ZoneOffset.UTC), userId) == 1;
    }

    /** step 칸의 코드를 쓴 것으로 적는다. 이미 쓴 칸이나 그보다 앞 칸이면 false. 동시에 두 번 불러도 하나만 true다. */
    public boolean useStep(String userId, long step) {
        return jdbc.update("UPDATE admin_totp SET last_step = ? WHERE user_id = ? AND secret_enc IS NOT NULL AND last_step < ?", step, userId, step) == 1;
    }

    /** 예전 복구 코드를 모두 지우고 codes의 해시를 둔다. */
    public void replaceRecoveryCodes(String userId, Collection<String> codes) {
        // 지울 행이 있을 때만 지운다(savePending과 같은 이유)
        if (recoveryLeft(userId) > 0) jdbc.update("DELETE FROM admin_recovery_code WHERE user_id = ?", userId);
        for (var code : codes) jdbc.update("INSERT INTO admin_recovery_code (user_id, code_hash) VALUES (?, ?)", userId, hash(code));
    }

    /** 맞으면 그 코드를 지우고 true. 공백·하이픈·대소문자는 가리지 않는다. */
    public boolean useRecoveryCode(String userId, String typed) {
        return jdbc.update("DELETE FROM admin_recovery_code WHERE user_id = ? AND code_hash = ?", userId, hash(typed)) == 1;
    }

    public int recoveryLeft(String userId) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM admin_recovery_code WHERE user_id = ?", Integer.class, userId);
    }

    /** 본인이 끄거나, 최고 관리자가 초기화하거나, 관리자 계정을 삭제할 때. 관리자 역할이 빠지는 것으로는 지우지 않는다(DEC-270). */
    public void deleteAll(String userId) {
        jdbc.update("DELETE FROM admin_totp WHERE user_id = ?", userId);
        jdbc.update("DELETE FROM admin_recovery_code WHERE user_id = ?", userId);
    }

    private Optional<byte[]> bytes(String sql, String userId) {
        return jdbc.query(sql, (rs, row) -> Optional.ofNullable(rs.getBytes(1)), userId).stream().findFirst().flatMap(value -> value);
    }

    /** 공백·하이픈·대소문자를 가리지 않는 코드의 해시. AccountRecoveryStore도 쓴다. */
    // 무작위 80비트라 느린 해시가 필요 없다(설계 4절)
    static String hash(String code) {
        return TokenHashSupporter.sha256Hex(code == null ? "" : code.replaceAll("[\\s-]", "").toUpperCase(Locale.ROOT));
    }
}
