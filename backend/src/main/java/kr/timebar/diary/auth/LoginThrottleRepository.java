package kr.timebar.diary.auth;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;
import java.util.Optional;

public interface LoginThrottleRepository extends JpaRepository<LoginThrottleEntity, String> {

    /**
     * 제한 행이 없으면 만들고, 있으면 값은 두고 배타 잠금만 얻는다. findForUpdate보다 먼저 부른다.
     * 없는 행을 FOR UPDATE로 잠그면 MySQL은 빈 구간만 잠가, 동시에 첫 로그인하는 요청끼리 INSERT에서 교착한다.
     * INSERT IGNORE는 있는 행에 공유 잠금만 얻어 뒤이은 배타 잠금에서 다시 교착할 수 있어 쓰지 않는다.
     */
    @Modifying
    @Query(value = "INSERT INTO login_throttle (id, key_type, key_val, fail_cnt, u_at) VALUES (:id, :keyType, :keyVal, 0, :now) ON DUPLICATE KEY UPDATE key_val = key_val", nativeQuery = true)
    void createIfAbsent(@Param("id") String id, @Param("keyType") String keyType, @Param("keyVal") String keyVal, @Param("now") LocalDateTime now);

    /** 동시 로그인 실패 카운트 경합을 막기 위해 비관적 락(PESSIMISTIC_WRITE)으로 조회한다. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select t from LoginThrottleEntity t where t.keyType = :keyType and t.keyVal = :keyVal")
    Optional<LoginThrottleEntity> findForUpdate(@Param("keyType") ThrottleKeyType keyType, @Param("keyVal") String keyVal);
}
