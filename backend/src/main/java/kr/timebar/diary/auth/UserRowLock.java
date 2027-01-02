// 계정 행(users)을 바꾸기 전에 잠그고 지금 값을 읽는다.
package kr.timebar.diary.auth;

import java.util.Optional;

public interface UserRowLock {
    /**
     * users 행을 바꾸는 코드는 모두 바꾸기 전에 이 메서드로 읽는다(IMP-050). 엔티티를 저장하면 행 전체가 쓰여,
     * 잠그지 않고 읽은 값은 그 사이의 비밀번호 변경·계정 정지·강제 로그아웃을 되돌린다.
     * 읽은 값으로 엔티티를 다시 채우므로 같은 계정을 바꾼 뒤에 다시 부르지 않는다.
     * 잠금 순서: users를 잠그기 전에 잡는 것은 로그인의 login_throttle(EMAIL·DEVICE 중 하나)과 로그인하지 않고 하는 비밀번호 재설정 두 길의 login_throttle(EMAIL)뿐이고, refresh_token을 바꾸기 전에 users를 잠근다.
     * 로그인한 뒤의 확인은 users → login_throttle(PASSWORD → ADMIN_2FA·CODE_CHECK) → admin_totp → refresh_token → login_session이다.
     * users 행을 여러 개 잠글 때는 ID가 작은 것부터 잠근다(AdminService.lockedWithActor, WithdrawalService.request, IMP-053).
     */
    Optional<UserEntity> findByIdForUpdate(String id);
}
