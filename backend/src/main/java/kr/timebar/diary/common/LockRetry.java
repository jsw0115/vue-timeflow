// 잠금을 얻지 못해 되돌려진 트랜잭션을 한 번만 다시 실행한다.
package kr.timebar.diary.common;

import org.springframework.dao.PessimisticLockingFailureException;

import java.util.function.Supplier;

public final class LockRetry {
    private LockRetry() { }

    /** 트랜잭션 밖(컨트롤러)에서 트랜잭션 하나를 통째로 넘긴다. 버전 충돌은 다시 조회해야 하므로 다시 실행하지 않는다. */
    public static <T> T once(Supplier<T> transaction) {
        try {
            return transaction.get();
        } catch (PessimisticLockingFailureException rolledBack) {
            return transaction.get();
        }
    }
}
