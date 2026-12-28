// 선배 글 시험의 계정을 만든다. 가시성 SQL이 읽는 users 행과 작성자 표시가 읽는 저장소 mock을 함께 바꾼다.
package kr.timebar.diary.mentor;

import kr.timebar.diary.auth.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Duration;
import java.time.Instant;
import java.util.EnumSet;
import java.util.Optional;

import static org.mockito.Mockito.when;

final class MentorTestAccounts {
    private final UserRepository users;
    private final JdbcTemplate jdbc;
    private final UserRoleStore roles;

    MentorTestAccounts(UserRepository users, JdbcTemplate jdbc, UserRoleStore roles) {
        this.users = users;
        this.jdbc = jdbc;
        this.roles = roles;
    }

    UserEntity user(String id, String nick) {
        var account = new UserEntity(id + "@test.local", nick, "hash", UserRole.USER, UserStatus.ACTIVE);
        ReflectionTestUtils.setField(account, "id", id);
        when(users.findById(id)).thenReturn(Optional.of(account));
        jdbc.update("INSERT INTO users (id, nick) VALUES (?, ?)", id, nick);
        return account;
    }

    /** 만료가 100일 남은 승인 행과 MENTOR 역할까지 준다. */
    UserEntity mentor(String id, String nick) {
        var account = user(id, nick);
        var now = Instant.now();
        jdbc.update("INSERT INTO mentor_application (id, user_id, status, method, company, job_group, years_band, created_at, decided_at, expires_at)"
                        + " VALUES (?, ?, 'APPROVED', 'DOCUMENT', '회사', '개발', '4~6년', ?, ?, ?)",
                kr.timebar.diary.common.UlidGenerator.newUlid(), id, MentorStore.utc(now), MentorStore.utc(now), MentorStore.utc(now.plus(Duration.ofDays(100))));
        roles.replace(id, EnumSet.of(AccountRole.MENTOR), "seed");
        return account;
    }

    void expire(UserEntity account) {
        jdbc.update("UPDATE mentor_application SET expires_at = ? WHERE user_id = ?", MentorStore.utc(Instant.now().minusSeconds(1)), account.getId());
    }

    void suspend(UserEntity account) {
        account.changeAdminState(UserRole.USER, UserStatus.SUSPENDED);
        jdbc.update("UPDATE users SET st = 'SUSPENDED' WHERE id = ?", account.getId());
    }

    void withdraw(UserEntity account) {
        account.requestWithdrawal();
        jdbc.update("UPDATE users SET wd_req_utc = ? WHERE id = ?", MentorStore.utc(Instant.now()), account.getId());
    }
}
