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
}
