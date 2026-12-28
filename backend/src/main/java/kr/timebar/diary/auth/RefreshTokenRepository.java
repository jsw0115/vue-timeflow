package kr.timebar.diary.auth;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;
import java.util.Optional;

public interface RefreshTokenRepository extends JpaRepository<RefreshTokenEntity, String> {
    Optional<RefreshTokenEntity> findByTokenHash(String tokenHash);
    java.util.List<RefreshTokenEntity> findByUserIdOrderByCreatedAtDesc(String userId);

    @Query("select t.userId from RefreshTokenEntity t where t.tokenHash = :tokenHash")
    Optional<String> findUserIdByTokenHash(@Param("tokenHash") String tokenHash);

    /** 갱신의 1회 소비. 묶음이 비어 있던 옛 토큰에는 이때 묶음을 적는다. */
    @Modifying
    @Query("update RefreshTokenEntity t set t.revokedAt = :now, t.deviceId = :family where t.tokenHash = :tokenHash and t.revokedAt is null")
    int rotate(@Param("tokenHash") String tokenHash, @Param("family") String family, @Param("now") LocalDateTime now);

    /** 갱신으로 바뀐 지 얼마 안 된 토큰의 한 번뿐인 재사용. */
    @Modifying
    @Query("update RefreshTokenEntity t set t.lastUsedAt = :now where t.tokenHash = :tokenHash and t.lastUsedAt is null and t.revokedAt > :since")
    int reuseOnce(@Param("tokenHash") String tokenHash, @Param("now") LocalDateTime now, @Param("since") LocalDateTime since);

    /** 이 로그인이 아직 로그아웃되지 않았는지. family가 null이면 언제나 false다. */
    @Query("select count(t) > 0 from RefreshTokenEntity t where t.userId = :userId and t.deviceId = :family and t.revokedAt is null")
    boolean existsLiveFamily(@Param("userId") String userId, @Param("family") String family);

    @Modifying
    @Query("update RefreshTokenEntity t set t.revokedAt = :now where t.userId = :userId and t.deviceId = :family and t.revokedAt is null")
    int revokeFamily(@Param("userId") String userId, @Param("family") String family, @Param("now") LocalDateTime now);

    @Modifying
    @Query("update RefreshTokenEntity t set t.revokedAt = :now where t.userId = :userId and t.revokedAt is null")
    int revokeAllActiveByUserId(@Param("userId") String userId, @Param("now") LocalDateTime now);

    @Modifying
    @Query("update RefreshTokenEntity t set t.revokedAt = :now where t.tokenHash = :tokenHash and t.revokedAt is null")
    int revokeByTokenHash(@Param("tokenHash") String tokenHash, @Param("now") LocalDateTime now);

    @Modifying
    @Query("delete from RefreshTokenEntity t where t.expiresAt < :before")
    int deleteByExpiresAtBefore(@Param("before") LocalDateTime before);
}
