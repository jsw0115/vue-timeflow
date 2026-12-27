package kr.timebar.diary.auth;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;

public interface UserRepository extends JpaRepository<UserEntity, String>, UserRowLock {
    boolean existsByEmail(String email);

    Optional<UserEntity> findByEmail(String email);

    /** 계정을 읽어 두지 않고 id만 얻는다. 이어서 findByIdForUpdate로 잠근다. 없는 이메일은 아무것도 잠그지 않는다. */
    @Query("select u.id from UserEntity u where u.email = :email")
    Optional<String> findIdByEmail(@Param("email") String email);

    /** DB에 저장된 모양의 ID. MySQL은 대소문자·끝 공백이 달라도 같은 행을 주는데, ID로 읽은 엔티티는 요청한 ID를 그대로 갖는다. */
    @Query("select u.id from UserEntity u where u.id = :id")
    Optional<String> findStoredId(@Param("id") String id);

    /** 닫혔거나 삭제했는데 자료를 아직 지우지 않은 계정. 기한이 지났는지는 잠근 뒤 UserEntity.isPurgeDue가 본다. */
    @Query("select u.id from UserEntity u where u.purgedUtc is null and (u.withdrawalRequestedUtc is not null or u.status = kr.timebar.diary.auth.UserStatus.DELETED) order by u.id")
    java.util.List<String> findUnpurgedClosedIds();
}
