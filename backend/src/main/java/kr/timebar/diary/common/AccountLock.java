// 한 계정의 기록 상태를 바꾸거나 다른 항목에 잇는 요청이 차례로 처리되게 계정 행을 잡는다.
package kr.timebar.diary.common;

import org.springframework.jdbc.core.JdbcTemplate;

public final class AccountLock {
    private AccountLock() { }

    /** 트랜잭션 안에서, 상태를 읽기 전에 부른다. 계정이 없으면 404다. */
    public static void hold(JdbcTemplate jdbc, String userId) {
        if (jdbc.queryForList("SELECT id FROM users WHERE id=? FOR UPDATE", String.class, userId).isEmpty()) throw new ApiException(ErrorCode.NOT_FOUND);
    }
}
