// 계정-역할 표(user_role)를 읽고 바꾼다. 관리자 권한 검사와 /api/auth/me의 roles가 이 값을 쓴다(S1).
package kr.timebar.diary.auth;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.*;

@Component
public class UserRoleStore {
    private final JdbcTemplate jdbc;

    public UserRoleStore(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    /** 표에 저장된 역할. 모르는 값(예전·다음 단계 역할)은 건너뛴다. */
    public Set<AccountRole> stored(String userId) {
        return parse(jdbc.queryForList("SELECT role FROM user_role WHERE user_id = ?", String.class, userId));
    }

    /**
     * 실제로 쓰는 역할. users.role이 ADMIN인데 관리자 역할 행이 없으면 최고 관리자를 더한다(선배 같은 다른 역할 행이 있어도 같다).
     * 처음 관리자를 DB에서 ADMIN으로 지정하는 방식(V14 이전과 같음)을 그대로 쓰기 위해서다.
     */
    public Set<AccountRole> effective(UserEntity account) {
        return effective(account, stored(account.getId()));
    }

    public static Set<AccountRole> effective(UserEntity account, Set<AccountRole> stored) {
        var roles = EnumSet.noneOf(AccountRole.class);
        roles.addAll(stored);
        if (account.getRole() == UserRole.ADMIN && !AccountRole.hasAdmin(stored)) roles.add(AccountRole.SUPER_ADMIN);
        return roles;
    }

    /** accounts 가운데 target이 아닌 활성 최고 관리자가 있는지. 탈퇴를 신청한 사람은 곧 닫히므로 세지 않는다(탈퇴 설계 4절). */
    public boolean hasOtherSuperAdmin(UserEntity target, Collection<UserEntity> accounts) {
        var stored = storedByUser();
        return accounts.stream().anyMatch(user -> !user.getId().equals(target.getId()) && user.isActive() && user.getWithdrawalRequestedUtc() == null
            && effective(user, stored.getOrDefault(user.getId(), Set.of())).contains(AccountRole.SUPER_ADMIN));
    }

    /** accounts 가운데 최고 관리자의 ID. 정지됐거나 탈퇴를 신청한 사람도 넣는다. 최고 관리자가 줄어드는 요청이 함께 잠글 행이다. */
    public Set<String> superAdminIds(Collection<UserEntity> accounts) {
        var stored = storedByUser();
        return accounts.stream().filter(user -> effective(user, stored.getOrDefault(user.getId(), Set.of())).contains(AccountRole.SUPER_ADMIN))
            .map(UserEntity::getId).collect(java.util.stream.Collectors.toSet());
    }

    /** 모든 계정의 저장된 역할(사용자 목록용). 역할 행이 없는 계정은 빠진다. */
    public Map<String, Set<AccountRole>> storedByUser() {
        var result = new HashMap<String, Set<AccountRole>>();
        jdbc.query("SELECT user_id, role FROM user_role", rs -> {
            String user = rs.getString("user_id");
            parse(List.of(rs.getString("role"))).forEach(role -> result.computeIfAbsent(user, key -> EnumSet.noneOf(AccountRole.class)).add(role));
        });
        return result;
    }

    /** 역할을 roles로 바꾼다. 빠진 역할은 지우고, 새 역할은 넣는다. */
    public void replace(String userId, Set<AccountRole> roles, String grantedBy) {
        var current = stored(userId);
        for (var role : current) if (!roles.contains(role)) jdbc.update("DELETE FROM user_role WHERE user_id = ? AND role = ?", userId, role.name());
        var now = LocalDateTime.now(ZoneOffset.UTC);
        for (var role : roles) if (!current.contains(role)) jdbc.update("INSERT INTO user_role (user_id, role, granted_by, granted_at) VALUES (?, ?, ?, ?)", userId, role.name(), grantedBy, now);
    }

    private static Set<AccountRole> parse(Collection<String> names) {
        var roles = EnumSet.noneOf(AccountRole.class);
        for (var name : names) {
            try { roles.add(AccountRole.valueOf(name)); } catch (IllegalArgumentException | NullPointerException unknown) { /* 모르는 값은 권한으로 쓰지 않는다 */ }
        }
        return roles;
    }
}
