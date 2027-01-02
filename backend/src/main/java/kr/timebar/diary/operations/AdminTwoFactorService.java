// 관리자 인증 앱의 등록·코드 확인·앱 바꾸기·복구 코드·초기화를 처리한다(설계 3~6·9절). 누구의 요청인지 확인하고 코드는 TwoFactorCodes에 맡긴다.
package kr.timebar.diary.operations;

import io.jsonwebtoken.Claims;
import kr.timebar.diary.auth.*;
import kr.timebar.diary.auth.dto.TokenPairResponse;
import kr.timebar.diary.auth.dto.TwoFactorRequest;
import kr.timebar.diary.auth.dto.TwoFactorResponse;
import kr.timebar.diary.auth.dto.TwoFactorSetup;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.feature.FeatureInput;
import kr.timebar.diary.security.AdminTwoFactorProperties;
import kr.timebar.diary.security.CurrentUser;
import kr.timebar.diary.security.JwtTokenProvider;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * 요청마다 users 행을 먼저 잠그고 계정 상태와 버전을 본 뒤에 2단계 인증 표를 읽는다. 격리 수준은 AdminTwoFactorStore의 조건이다.
 * 틀린 횟수가 남도록 오류 응답에도 커밋한다. 그래서 거절은 모두 다른 것을 바꾸기 전에 끝낸다.
 * AdminService의 메서드는 거절할 때 트랜잭션을 되돌림으로 표시해 이 커밋을 깬다. reset이 부르는 lockForTwoFactorReset처럼 noRollbackFor를 둔 메서드만 거절할 수 있다.
 */
@Service
@Transactional(isolation = Isolation.READ_COMMITTED, noRollbackFor = ApiException.class)
public class AdminTwoFactorService {
    private static final Logger LOGGER = LoggerFactory.getLogger(AdminTwoFactorService.class);
    private final AdminTwoFactorProperties properties;
    private final TwoFactorCodes codes;
    private final AdminTwoFactorStore store;
    private final AccountRecoveryStore recovery;
    private final UserRepository users;
    private final RefreshTokenRepository tokens;
    private final JwtTokenProvider jwt;
    private final AuthService auth;
    private final SettingsService settings;
    private final AdminService admin;

    public AdminTwoFactorService(AdminTwoFactorProperties properties, TwoFactorCodes codes, AdminTwoFactorStore store, AccountRecoveryStore recovery, UserRepository users, RefreshTokenRepository tokens,
            JwtTokenProvider jwt, AuthService auth, SettingsService settings, AdminService admin) {
        this.properties = properties; this.codes = codes; this.store = store; this.recovery = recovery; this.users = users; this.tokens = tokens;
        this.jwt = jwt; this.auth = auth; this.settings = settings; this.admin = admin;
        if (!properties.isEnabled()) LOGGER.warn("관리자 2단계 인증이 꺼져 있습니다(ADMIN_2FA_ENABLED=false). 관리자가 비밀번호만으로 로그인됩니다.{}",
                codes.available() ? "" : " ADMIN_2FA_KEY가 없거나 짧아 등록한 일반 사용자는 복구 코드로만 들어옵니다.");
    }

    // --- 로그인의 둘째 단계. 토큰이 없고 확인표가 증명이다. 등록은 관리자만, 코드 확인은 등록한 일반 사용자도 쓴다 ---

    public TwoFactorSetup loginSetup(TwoFactorRequest request) {
        requireEnabled();
        return codes.begin(unregistered(administrator(challenge(request))));
    }

    /** 돌려주는 값은 응답 본문과, 쿠키로만 보내는 기기 표시다(AuthService.login과 같다). */
    public Map.Entry<TwoFactorResponse, String> loginConfirm(TwoFactorRequest request) {
        requireEnabled();
        var claims = challenge(request);
        var account = unregistered(administrator(claims));
        return signIn(account, claims, codes.register(account, ThrottleKeyType.ADMIN_2FA, request.code()), null, null);
    }

    /** 스위치를 끈 서버에서도 등록한 일반 사용자는 확인한다. */
    public Map.Entry<TwoFactorResponse, String> loginVerify(TwoFactorRequest request) {
        var claims = challenge(request);
        var account = challenged(claims);
        int failedBefore = codes.check(account, ThrottleKeyType.ADMIN_2FA, request.code(), request.recoveryCode());
        return signIn(account, claims, null, failedBefore, store.recoveryLeft(account.getId()));
    }

    // --- 로그인한 관리자 자신 ---

    @Transactional(readOnly = true)
    public Map<String, Object> status() {
        String id = CurrentUser.id();
        boolean on = properties.isEnabled();
        return Map.of("enabled", on, "locked", on && codes.locked(id, ThrottleKeyType.CODE_CHECK),
                "recoveryLeft", on ? store.recoveryLeft(id) : 0);
    }

    /** 다시 확인. 지금 로그인을 새 확인 시각으로 이어 간다. */
    public TwoFactorResponse verify(Map<String, Object> body) {
        var account = me();
        FeatureInput.keys(body, Set.of("code", "recoveryCode"));
        int failedBefore = codes.check(account, ThrottleKeyType.CODE_CHECK, FeatureInput.text(body, "code"), FeatureInput.text(body, "recoveryCode"));
        var pair = auth.renewSession(account, CurrentUser.principal().sid(), now());
        return new TwoFactorResponse(null, null, null, null, pair.accessToken(), pair.refreshToken(), null, failedBefore, store.recoveryLeft(account.getId()));
    }

    /** 앱 바꾸기의 시작. 새 앱의 코드를 확인할 때까지 예전 앱이 계속 통한다. */
    public TwoFactorSetup setup(Map<String, Object> body) {
        var account = me();
        confirmPassword(account, body, "password", "인증 앱 등록");
        return codes.begin(account);
    }

    /** 앱 바꾸기의 끝. 모든 로그인을 끊고 이 창에만 새 로그인을 준다. */
    public Map.Entry<TwoFactorResponse, String> confirm(Map<String, Object> body) {
        var account = me();
        FeatureInput.keys(body, Set.of("code"));
        var recoveryCodes = codes.register(account, ThrottleKeyType.CODE_CHECK, FeatureInput.text(body, "code"));
        endLogins(account);
        var session = auth.startSession(account, UUID.randomUUID().toString(), now());
        var pair = session.getKey();
        return Map.entry(new TwoFactorResponse(null, null, null, null, pair.accessToken(), pair.refreshToken(), recoveryCodes, null, null), session.getValue());
    }

    public TwoFactorResponse recoveryCodes(Map<String, Object> body) {
        var account = me();
        confirmPassword(account, body, "password", "복구 코드 재발급");
        return new TwoFactorResponse(null, null, null, null, null, null, codes.renewRecoveryCodes(account), null, null);
    }

    // --- 다른 계정 ---

    /** 현재 비밀번호를 확인한 뒤(DEC-195) 인증 앱과 복구 코드를 지우고 모든 로그인을 끊는다. 남이 틀려 잠근 것도 풀어 바로 다시 등록할 수 있게 한다. 등록한 일반 사용자도 대상이라 스위치와 키를 보지 않는다. */
    public Map<String, Object> reset(String id, Map<String, Object> body) {
        var account = admin.lockForTwoFactorReset(id);
        var actor = liveAdministrator(); // 로그아웃했거나 잠금을 기다리는 사이 끊긴 로그인은 거절한다. 먼저 부르면 자기 행부터 잠가 서로 초기화할 때 교착한다
        confirmPassword(actor, body, "currentPassword", "2단계 인증 초기화 작업");
        codes.deleteAndUnlock(id);
        recovery.twoFactorReset(id); // 임시 비밀번호 발급은 72시간 뒤부터다(DEC-347)
        endLogins(account);
        codes.audit("TWO_FACTOR_RESET", CurrentUser.id(), id, Map.of());
        return admin.getUser(id);
    }

    // --- 누구인지 ---

    private void requireEnabled() {
        if (!properties.isEnabled()) throw new ApiException(ErrorCode.SERVICE_UNAVAILABLE, "이 서버에서는 2단계 인증을 쓰지 않아요.");
    }

    /** 확인표가 통하지 않는 까닭은 여러 가지라 글자에 까닭을 적지 않는다. */
    private static ApiException challengeEnded() {
        return new ApiException(ErrorCode.TOKEN_EXPIRED, "로그인을 이어갈 수 없어요. 비밀번호부터 다시 입력해 주세요.");
    }

    /** 기기 표시와 다른 토큰도 같은 키로 서명돼 있어 종류를 반드시 본다. */
    private Claims challenge(TwoFactorRequest request) {
        Claims claims;
        try { claims = jwt.parse(request.challenge()); } catch (ApiException invalid) { throw challengeEnded(); }
        if (!"2fa".equals(claims.get("typ", String.class))) throw challengeEnded();
        return claims;
    }

    private UserEntity administrator(Claims claims) {
        var account = challenged(claims);
        if (account.getRole() != UserRole.ADMIN) throw challengeEnded();
        return account;
    }

    /** 확인표의 계정을 잠근다. 비밀번호·역할 변경, 강제 로그아웃, 초기화 전에 받은 확인표와, 이제 코드를 확인하지 않는 계정의 확인표는 받지 않는다. */
    private UserEntity challenged(Claims claims) {
        var account = users.findByIdForUpdate(claims.getSubject()).orElseThrow(AdminTwoFactorService::challengeEnded);
        Number version = claims.get("av", Number.class);
        if (version == null || version.longValue() != account.getAuthVersion() || !auth.needsTwoFactor(account)) throw challengeEnded();
        if (!account.isActive()) throw new ApiException(ErrorCode.ACCOUNT_DISABLED);
        return account;
    }

    /**
     * 로그인한 관리자 자신의 계정을 잠근다. 기다리는 사이 강제 로그아웃·초기화·역할 변경이 끝났으면 이 요청의 토큰은 이미 무효다.
     * 로그아웃은 계정 버전을 올리지 않으므로 이 로그인이 살아 있는지도 본다. 로그아웃한 뒤 15분까지 사는 access 토큰으로 새 로그인이나 복구 코드를 얻지 못한다.
     */
    private UserEntity me() {
        requireEnabled();
        return liveAdministrator();
    }

    private UserEntity liveAdministrator() {
        var me = CurrentUser.principal();
        return users.findByIdForUpdate(me.userId())
                .filter(account -> account.isActive() && account.getRole() == UserRole.ADMIN && account.getAuthVersion() == me.authVersion() && tokens.existsLiveFamily(me.userId(), me.sid()))
                .orElseThrow(() -> new ApiException(ErrorCode.TOKEN_EXPIRED));
    }

    /** 인증 앱 바꾸기·복구 코드 재발급·다른 계정 초기화 전에 요청하는 사람의 현재 비밀번호를 확인한다. 틀린 횟수는 비밀번호 변경과 함께 센다. */
    private void confirmPassword(UserEntity account, Map<String, Object> body, String key, String action) {
        FeatureInput.keys(body, Set.of(key));
        FeatureInput.requiredText(body, key); // 비었는지만 본다. 비교는 로그인처럼 받은 그대로 한다
        if (!settings.passwordMatches(account, FeatureInput.text(body, key), action)) FeatureInput.fail("비밀번호가 맞지 않아요.");
    }

    /** 로그인 단계에서는 이미 등록한 앱을 바꿀 수 없다. 비밀번호만 아는 사람이 앱을 바꿔치기한다. */
    private UserEntity unregistered(UserEntity account) {
        if (store.registered(account.getId())) throw new ApiException(ErrorCode.CONFLICT, "이미 인증 앱을 등록했어요. 앱에 보이는 코드로 로그인해 주세요.");
        return account;
    }

    private Map.Entry<TwoFactorResponse, String> signIn(UserEntity account, Claims challenge, List<String> recoveryCodes, Integer failedBefore, Integer recoveryLeft) {
        account.recordLogin();
        var session = auth.startSession(account, challenge.getId(), now());
        TokenPairResponse pair = session.getKey();
        return Map.entry(new TwoFactorResponse(account.getId(), account.getEmail(), account.getNickname(), account.getRole().name(), pair.accessToken(), pair.refreshToken(), recoveryCodes, failedBefore, recoveryLeft), session.getValue());
    }

    /** 확인 시각 a2. 코드가 맞은 곳에서만 부른다. */
    private static long now() { return Instant.now().getEpochSecond(); }

    private void endLogins(UserEntity account) {
        account.invalidateSessions();
        tokens.revokeAllActiveByUserId(account.getId(), LocalDateTime.now(ZoneOffset.UTC));
    }
}
