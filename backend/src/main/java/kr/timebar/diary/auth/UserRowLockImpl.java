// UserRowLock의 구현. Spring Data가 이름 끝의 Impl로 찾아 UserRepository에 붙인다.
package kr.timebar.diary.auth;

import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import jakarta.persistence.PersistenceContext;

import java.util.Optional;

class UserRowLockImpl implements UserRowLock {
    @PersistenceContext
    private EntityManager entityManager;

    @Override
    public Optional<UserEntity> findByIdForUpdate(String id) {
        UserEntity user = entityManager.find(UserEntity.class, id, LockModeType.PESSIMISTIC_WRITE);
        // 같은 트랜잭션에서 이미 읽어 둔 계정은 잠가도 값이 새로 읽히지 않는다(관리자가 자기 계정을 바꾸는 경우)
        if (user != null) entityManager.refresh(user, LockModeType.PESSIMISTIC_WRITE);
        return Optional.ofNullable(user);
    }
}
