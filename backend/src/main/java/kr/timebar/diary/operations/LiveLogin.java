// 요청한 계정의 행을 잠그고 그 로그인이 아직 살아 있는지 확인한다.
package kr.timebar.diary.operations;

import kr.timebar.diary.auth.RefreshTokenRepository;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.security.CurrentUser;
import org.springframework.stereotype.Component;

@Component
public class LiveLogin {
    private final UserRepository users;
    private final RefreshTokenRepository tokens;

    public LiveLogin(UserRepository users, RefreshTokenRepository tokens) { this.users = users; this.tokens = tokens; }

    /** 쓰기 트랜잭션의 첫 DB 문장으로 부른다. 첫 문장이 잠금 읽기라 기본 격리 수준에서도 뒤의 읽기는 잠금을 얻은 다음의 값을 본다. 잠금은 그 트랜잭션이 끝날 때까지 남는다. */
    public void require() {
        var me = CurrentUser.principal();
        var account = users.findByIdForUpdate(me.userId()).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        SettingsService.requireLiveLogin(account, me.authVersion(), me.sid(), tokens);
    }
}
