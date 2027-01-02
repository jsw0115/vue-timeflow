// 비밀번호 재설정 코드와 임시 비밀번호의 해시, 발급·초기화 시각을 V26 표에서 읽고 바꾼다(DEC-344·346).
package kr.timebar.diary.auth;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.time.ZoneOffset;

/** 바꾸는 메서드는 users 행을 잠근 READ_COMMITTED 트랜잭션에서 부른다(AdminTwoFactorStore와 같다). 시각은 모두 UTC다. */
@Component
public class AccountRecoveryStore {
    /** codeChangedUtc는 코드를 받거나 지운 시각이다. temporaryLeft는 만료된 임시 비밀번호가 남아 있어도 true다. */
    public record Row(boolean codeIssued, LocalDateTime codeChangedUtc, boolean temporaryLeft, LocalDateTime temporaryIssuedUtc, LocalDateTime twoFactorResetUtc) { }

    private final JdbcTemplate jdbc;

    public AccountRecoveryStore(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public Row find(String userId) {
        return jdbc.query("SELECT code_hash, code_changed_utc, temp_hash, temp_issued_utc, two_factor_reset_utc FROM account_recovery WHERE user_id = ?",
                (rs, row) -> new Row(rs.getString(1) != null, rs.getObject(2, LocalDateTime.class), rs.getString(3) != null, rs.getObject(4, LocalDateTime.class), rs.getObject(5, LocalDateTime.class)), userId)
            .stream().findFirst().orElse(new Row(false, null, false, null, null));
    }

    /** 새 재설정 코드. 원문은 여기서만 돌려주고 앞의 코드는 통하지 않는다. */
    public String issueCode(String userId) {
        String code = newCode();
        ensureRow(userId);
        jdbc.update("UPDATE account_recovery SET code_hash = ?, code_changed_utc = ? WHERE user_id = ?", AdminTwoFactorStore.hash(code), now(), userId);
        return code;
    }

    public boolean codeMatches(String userId, String typed) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM account_recovery WHERE user_id = ? AND code_hash = ?", Integer.class, userId, AdminTwoFactorStore.hash(typed)) > 0;
    }

    /** 맞으면 쓴 것으로 하고 true. 같은 코드로 두 번 불러도 하나만 true다. */
    public boolean useCode(String userId, String typed) {
        return jdbc.update("UPDATE account_recovery SET code_hash = NULL, code_changed_utc = ? WHERE user_id = ? AND code_hash = ?", now(), userId, AdminTwoFactorStore.hash(typed)) == 1;
    }

    /** 새 임시 비밀번호. 원문은 여기서만 돌려주고 앞의 것은 통하지 않는다. */
    public String issueTemporary(String userId, LocalDateTime expiresUtc) {
        String temporary = newCode();
        ensureRow(userId);
        jdbc.update("UPDATE account_recovery SET temp_hash = ?, temp_expires_utc = ?, temp_issued_utc = ? WHERE user_id = ?", AdminTwoFactorStore.hash(temporary), expiresUtc, now(), userId);
        return temporary;
    }

    /** nowUtc가 만료 시각 전이고 값이 맞으면 true. 쓴 것으로 하지는 않는다. */
    public boolean temporaryMatches(String userId, String typed, LocalDateTime nowUtc) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM account_recovery WHERE user_id = ? AND temp_hash = ? AND temp_expires_utc > ?", Integer.class, userId, AdminTwoFactorStore.hash(typed), nowUtc) > 0;
    }

    /** 만료 전의 임시 비밀번호가 남아 있으면 true. */
    public boolean temporaryUsable(String userId, LocalDateTime nowUtc) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM account_recovery WHERE user_id = ? AND temp_hash IS NOT NULL AND temp_expires_utc > ?", Integer.class, userId, nowUtc) > 0;
    }

    public void dropTemporary(String userId) {
        if (find(userId).temporaryLeft()) jdbc.update("UPDATE account_recovery SET temp_hash = NULL, temp_expires_utc = NULL WHERE user_id = ?", userId);
    }

    /** 비밀번호가 바뀌면 재설정 코드와 임시 비밀번호를 모두 비운다. 코드가 없었으면 그 시각은 그대로다. */
    public void clear(String userId) {
        if (find(userId).codeIssued()) jdbc.update("UPDATE account_recovery SET code_hash = NULL, code_changed_utc = ? WHERE user_id = ?", now(), userId);
        dropTemporary(userId);
    }

    /** 2단계 인증을 초기화한 시각을 남긴다. */
    public void twoFactorReset(String userId) {
        ensureRow(userId);
        jdbc.update("UPDATE account_recovery SET two_factor_reset_utc = ? WHERE user_id = ?", now(), userId);
    }

    /** 없는 행에 UPDATE를 먼저 보내면 MySQL이 빈 구간을 잠근다(IMP-057). 먼저 읽는다. */
    private void ensureRow(String userId) {
        if (jdbc.queryForObject("SELECT COUNT(*) FROM account_recovery WHERE user_id = ?", Integer.class, userId) == 0) jdbc.update("INSERT INTO account_recovery (user_id) VALUES (?)", userId);
    }

    /** XXXX-XXXX-XXXX-XXXX. 비교할 때 하이픈은 보지 않는다. */
    private static String newCode() { return TwoFactorSecrets.newCode().replaceAll("(.{4})(?=.)", "$1-"); }

    private static LocalDateTime now() { return LocalDateTime.now(ZoneOffset.UTC); }
}
