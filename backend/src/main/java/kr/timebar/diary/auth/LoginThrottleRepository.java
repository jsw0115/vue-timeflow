package kr.timebar.diary.auth;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.Optional;

public interface LoginThrottleRepository extends JpaRepository<LoginThrottleEntity, String> {

    boolean existsByKeyTypeAndKeyVal(ThrottleKeyType keyType, String keyVal);

    /** 보여 주기만 할 때 잠그지 않고 읽는다. 횟수를 바꾸는 쪽은 findForUpdate를 쓴다. */
    Optional<LoginThrottleEntity> findByKeyTypeAndKeyVal(ThrottleKeyType keyType, String keyVal);

    /**
     * 제한 행이 없을 때만 만든다. findForUpdate보다 먼저 부른다.
     * 없는 행을 FOR UPDATE로 잠그면 MySQL은 빈 구간만 잠가, 동시에 첫 로그인하는 요청끼리 INSERT에서 교착한다.
     * 있는 행에는 INSERT를 보내지 않는다. ON DUPLICATE KEY UPDATE도 커밋까지 인덱스 끝 구간을 잠가 다른 계정의 INSERT가 기다리고 교착한다(IMP-057).
     */
    default void createIfAbsent(String id, String keyType, String keyVal, LocalDateTime now) {
        if (!existsByKeyTypeAndKeyVal(ThrottleKeyType.valueOf(keyType), keyVal)) insertOrKeep(id, keyType, keyVal, now);
    }

    /**
     * createIfAbsent만 쓴다. 같은 행을 동시에 처음 만들면 뒤의 요청은 값을 그대로 둔다.
     * INSERT IGNORE는 있는 행에 공유 잠금만 얻어 뒤이은 배타 잠금에서 다시 교착할 수 있어 쓰지 않는다.
     */
    @Modifying
    @Transactional
    @Query(value = "INSERT INTO login_throttle (id, key_type, key_val, fail_cnt, u_at) VALUES (:id, :keyType, :keyVal, 0, :now) ON DUPLICATE KEY UPDATE key_val = key_val", nativeQuery = true)
    void insertOrKeep(@Param("id") String id, @Param("keyType") String keyType, @Param("keyVal") String keyVal, @Param("now") LocalDateTime now);

    /** 동시 로그인 실패 카운트 경합을 막기 위해 비관적 락(PESSIMISTIC_WRITE)으로 조회한다. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select t from LoginThrottleEntity t where t.keyType = :keyType and t.keyVal = :keyVal")
    Optional<LoginThrottleEntity> findForUpdate(@Param("keyType") ThrottleKeyType keyType, @Param("keyVal") String keyVal);

    @Modifying
    @Query("delete from LoginThrottleEntity t where t.updatedAt < :before and (t.lockedUntil is null or t.lockedUntil < :before)")
    int deleteByUpdatedAtBefore(@Param("before") LocalDateTime before);
}
