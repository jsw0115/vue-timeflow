// 일반 사용자가 자기 계정의 2단계 인증을 켜고, 앱을 바꾸고, 복구 코드를 다시 받고, 끄는 일을 처리한다(DEC-270).
package kr.timebar.diary.operations;

import kr.timebar.diary.auth.*;
import kr.timebar.diary.auth.dto.TokenPairResponse;
import kr.timebar.diary.auth.dto.TwoFactorResponse;
import kr.timebar.diary.auth.dto.TwoFactorSetup;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.feature.FeatureInput;
import kr.timebar.diary.security.CurrentUser;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * 바꾸는 요청은 users 행을 먼저 잠그고 로그인이 살아 있는지 본 뒤에 2단계 인증 표를 읽는다. 격리 수준은 AdminTwoFactorStore의 조건이다.
 * 틀린 횟수가 남도록 오류 응답에도 커밋하므로 거절은 모두 다른 것을 바꾸기 전에 끝낸다.
 * 거절 순서는 관리자 409, 키 없음 503, 등록 상태 409, 비밀번호, 코드다. 뒤에서 거절될 요청에 코드를 쓰지 않는다.
 */
@Service
@Transactional(isolation = Isolation.READ_COMMITTED, noRollbackFor = ApiException.class)
public class UserTwoFactorService {
    private final TwoFactorCodes codes;
    private final AdminTwoFactorStore store;
    private final UserRepository users;
    private final RefreshTokenRepository tokens;
    private final AuthService auth;
    private final SettingsService settings;

    public UserTwoFactorService(TwoFactorCodes codes, AdminTwoFactorStore store, UserRepository users, RefreshTokenRepository tokens, AuthService auth, SettingsService settings) {
        this.codes = codes; this.store = store; this.users = users; this.tokens = tokens; this.auth = auth; this.settings = settings;
    }

    /** 보여 주기만 하므로 잠그지 않는다. 관리자 계정도 읽는다. */
    @Transactional(readOnly = true)
    public Map<String, Object> status() {
        String id = CurrentUser.id();
        var account = users.findById(id).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        var state = new LinkedHashMap<String, Object>();
        state.put("enrolled", store.registered(id)); state.put("required", auth.needsTwoFactor(account)); state.put("available", codes.available());
        state.put("managedByAdmin", account.getRole() == UserRole.ADMIN); state.put("recoveryLeft", store.recoveryLeft(id)); state.put("locked", codes.locked(id, ThrottleKeyType.CODE_CHECK));
        return state;
    }

    /** 켜기나 앱 바꾸기의 시작. 새 앱의 코드를 확인할 때까지 예전 앱이 계속 통한다. */
    public TwoFactorSetup setup(Map<String, Object> body) {
        var account = me();
        codes.requireAvailable();
        boolean registered = store.registered(account.getId());
        FeatureInput.keys(body, registered ? Set.of("currentPassword", "code", "recoveryCode") : Set.of("currentPassword"));
        confirmPassword(account, body, "인증 앱 등록");
        if (registered) codes.check(account, ThrottleKeyType.CODE_CHECK, FeatureInput.text(body, "code"), FeatureInput.text(body, "recoveryCode"));
        return codes.begin(account);
    }

    /** 켜기나 앱 바꾸기의 끝. 모든 로그인을 끊고 이 창에만 새 로그인을 준다. */
    public Map.Entry<TwoFactorResponse, String> confirm(Map<String, Object> body) {
        var account = me();
        codes.requireAvailable();
        FeatureInput.keys(body, Set.of("code"));
        var recoveryCodes = codes.register(account, ThrottleKeyType.CODE_CHECK, FeatureInput.text(body, "code"));
        var session = restart(account, Instant.now().getEpochSecond());
        return Map.entry(new TwoFactorResponse(null, null, null, null, session.getKey().accessToken(), session.getKey().refreshToken(), recoveryCodes, null, null), session.getValue());
    }

    /** 복구 코드만 가진 사람이 새 복구 코드를 받지 못하게 앱 코드만 받는다. */
    public TwoFactorResponse recoveryCodes(Map<String, Object> body) {
        var account = registered();
        FeatureInput.keys(body, Set.of("currentPassword", "code"));
        FeatureInput.requiredText(body, "code");
        confirmPassword(account, body, "복구 코드 재발급");
        codes.check(account, ThrottleKeyType.CODE_CHECK, FeatureInput.text(body, "code"), null);
        return new TwoFactorResponse(null, null, null, null, null, null, codes.renewRecoveryCodes(account), null, null);
    }

    /** 끄기. 모든 로그인을 끊고 이 창에만 확인 시각이 없는 새 로그인을 준다. */
    public Map.Entry<TwoFactorResponse, String> disable(Map<String, Object> body) {
        var account = registered();
        FeatureInput.keys(body, Set.of("currentPassword", "code", "recoveryCode"));
        confirmPassword(account, body, "2단계 인증 끄는 일");
        codes.check(account, ThrottleKeyType.CODE_CHECK, FeatureInput.text(body, "code"), FeatureInput.text(body, "recoveryCode"));
        String id = account.getId();
        store.deleteAll(id); // startSession보다 먼저 지워야 확인 시각 없는 로그인을 줄 수 있다
        codes.audit("TWO_FACTOR_DISABLE", id, id, Map.of());
        var session = restart(account, null);
        return Map.entry(new TwoFactorResponse(null, null, null, null, session.getKey().accessToken(), session.getKey().refreshToken(), null, null, null), session.getValue());
    }

    /** 요청한 계정을 잠근다. 기다리는 사이 끝난 로그인은 401이고, 관리자는 10분 재확인이 있는 관리자 화면에서만 바꾼다. */
    private UserEntity me() {
        var me = CurrentUser.principal();
        var account = users.findByIdForUpdate(me.userId()).orElseThrow(() -> new ApiException(ErrorCode.TOKEN_EXPIRED));
        if (!account.isActive()) throw new ApiException(ErrorCode.ACCOUNT_DISABLED);
        SettingsService.requireLiveLogin(account, me.authVersion(), me.sid(), tokens);
        if (account.getRole() == UserRole.ADMIN) throw new ApiException(ErrorCode.CONFLICT, "관리자 계정은 관리자 화면에서 관리해요.");
        return account;
    }

    private UserEntity registered() {
        var account = me();
        if (!store.registered(account.getId())) throw TwoFactorCodes.notRegistered();
        return account;
    }

    /** 틀린 횟수는 비밀번호 변경과 함께 센다. 틀리면 400이다(401이면 화면이 같은 요청을 다시 보내 두 번 세어진다). */
    private void confirmPassword(UserEntity account, Map<String, Object> body, String action) {
        FeatureInput.requiredText(body, "currentPassword"); // 비었는지만 본다. 비교는 로그인처럼 받은 그대로 한다
        String password = FeatureInput.text(body, "currentPassword");
        if (password.length() > 72 || !settings.passwordMatches(account, password, action)) FeatureInput.fail("비밀번호가 맞지 않아요.");
    }

    private Map.Entry<TokenPairResponse, String> restart(UserEntity account, Long a2) {
        account.invalidateSessions();
        tokens.revokeAllActiveByUserId(account.getId(), LocalDateTime.now(ZoneOffset.UTC));
        return auth.startSession(account, UUID.randomUUID().toString(), a2);
    }
}
