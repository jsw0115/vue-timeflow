// 관리자 인증 앱의 등록·코드 확인·앱 바꾸기·복구 코드·초기화를 처리한다(설계 3~6·9절). 서버가 뜰 때 스위치와 키도 확인한다.
package kr.timebar.diary.operations;

import io.jsonwebtoken.Claims;
import kr.timebar.diary.auth.*;
import kr.timebar.diary.auth.dto.TokenPairResponse;
import kr.timebar.diary.auth.dto.TwoFactorRequest;
import kr.timebar.diary.auth.dto.TwoFactorResponse;
import kr.timebar.diary.auth.dto.TwoFactorSetup;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.feature.FeatureInput;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.security.AdminTwoFactorProperties;
import kr.timebar.diary.security.CurrentUser;
import kr.timebar.diary.security.JwtTokenProvider;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.util.UriUtils;

import java.nio.charset.StandardCharsets;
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
    private static final String WRONG_CODE = "코드가 맞지 않아요. 앱에 보이는 코드를 다시 입력해 주세요. 계속 맞지 않으면 휴대폰의 시각이 자동으로 맞춰져 있는지 확인해 주세요.";
    private final AdminTwoFactorProperties properties;
    /** 꺼져 있으면 null이다. */
    private final TwoFactorSecrets secrets;
    private final AdminTwoFactorStore store;
    private final UserRepository users;
    private final LoginThrottleRepository throttles;
    private final RefreshTokenRepository tokens;
    private final JwtTokenProvider jwt;
    private final AuthService auth;
    private final SettingsService settings;
    private final AdminService admin;
    private final FeatureStore records;

    public AdminTwoFactorService(AdminTwoFactorProperties properties, AdminTwoFactorStore store, UserRepository users, LoginThrottleRepository throttles, RefreshTokenRepository tokens,
            JwtTokenProvider jwt, AuthService auth, SettingsService settings, AdminService admin, FeatureStore records) {
        this.properties = properties; this.store = store; this.users = users; this.throttles = throttles; this.tokens = tokens;
        this.jwt = jwt; this.auth = auth; this.settings = settings; this.admin = admin; this.records = records;
        // 키가 없거나 짧으면 여기서 예외가 나 서버가 시작하지 않는다
        secrets = properties.isEnabled() ? new TwoFactorSecrets(properties.getKey()) : null;
        if (secrets == null) LOGGER.warn("관리자 2단계 인증이 꺼져 있습니다(ADMIN_2FA_ENABLED=false). 관리자가 비밀번호만으로 로그인됩니다.");
    }

    // --- 로그인의 둘째 단계. 토큰이 없고 확인표가 증명이다 ---

    public TwoFactorSetup loginSetup(TwoFactorRequest request) {
        return begin(unregistered(challenged(challenge(request))));
    }

    /** 돌려주는 값은 응답 본문과, 쿠키로만 보내는 기기 표시다(AuthService.login과 같다). */
    public Map.Entry<TwoFactorResponse, String> loginConfirm(TwoFactorRequest request) {
        var claims = challenge(request);
        var account = unregistered(challenged(claims));
        return signIn(account, claims, register(account.getId(), request.code()), null, null);
    }

    public Map.Entry<TwoFactorResponse, String> loginVerify(TwoFactorRequest request) {
        var claims = challenge(request);
        var account = challenged(claims);
        int failedBefore = check(account.getId(), request.code(), request.recoveryCode());
        return signIn(account, claims, null, failedBefore, store.recoveryLeft(account.getId()));
    }

    // --- 로그인한 관리자 자신 ---

    @Transactional(readOnly = true)
    public Map<String, Object> status() {
        String id = CurrentUser.id();
        boolean on = properties.isEnabled();
        return Map.of("enabled", on, "locked", on && throttles.findByKeyTypeAndKeyVal(ThrottleKeyType.ADMIN_2FA, id).filter(LoginThrottleEntity::isLocked).isPresent(),
                "recoveryLeft", on ? store.recoveryLeft(id) : 0);
    }

    /** 다시 확인. 지금 로그인을 새 확인 시각으로 이어 간다. */
    public TwoFactorResponse verify(Map<String, Object> body) {
        var account = me();
        FeatureInput.keys(body, Set.of("code", "recoveryCode"));
        int failedBefore = check(account.getId(), FeatureInput.text(body, "code"), FeatureInput.text(body, "recoveryCode"));
        var pair = auth.renewSession(account, CurrentUser.principal().sid(), now());
        return new TwoFactorResponse(null, null, null, null, pair.accessToken(), pair.refreshToken(), null, failedBefore, store.recoveryLeft(account.getId()));
    }

    /** 앱 바꾸기의 시작. 새 앱의 코드를 확인할 때까지 예전 앱이 계속 통한다. */
    public TwoFactorSetup setup(Map<String, Object> body) {
        var account = me();
        confirmPassword(account, body, "password", "인증 앱 등록");
        return begin(account);
    }

    /** 앱 바꾸기의 끝. 모든 로그인을 끊고 이 창에만 새 로그인을 준다. */
    public Map.Entry<TwoFactorResponse, String> confirm(Map<String, Object> body) {
        var account = me();
        FeatureInput.keys(body, Set.of("code"));
        var codes = register(account.getId(), FeatureInput.text(body, "code"));
        endLogins(account);
        var session = auth.startSession(account, UUID.randomUUID().toString(), now());
        var pair = session.getKey();
        return Map.entry(new TwoFactorResponse(null, null, null, null, pair.accessToken(), pair.refreshToken(), codes, null, null), session.getValue());
    }

    public TwoFactorResponse recoveryCodes(Map<String, Object> body) {
        var account = me();
        confirmPassword(account, body, "password", "복구 코드 재발급");
        String id = account.getId();
        if (!store.registered(id)) throw notRegistered();
        var codes = newRecoveryCodes(id);
        audit("TWO_FACTOR_RECOVERY_CODES", id, id, Map.of());
        return new TwoFactorResponse(null, null, null, null, null, null, codes, null, null);
    }

    // --- 다른 관리자 ---

    /** 현재 비밀번호를 확인한 뒤(DEC-195) 인증 앱과 복구 코드를 지우고 모든 로그인을 끊는다. 남이 틀려 잠근 것도 풀어 바로 다시 등록할 수 있게 한다. */
    public Map<String, Object> reset(String id, Map<String, Object> body) {
        requireEnabled();
        var account = admin.lockForTwoFactorReset(id);
        var actor = me(); // 로그아웃했거나 잠금을 기다리는 사이 끊긴 로그인은 거절한다. 먼저 부르면 자기 행부터 잠가 서로 초기화할 때 교착한다
        confirmPassword(actor, body, "currentPassword", "2단계 인증 초기화 작업");
        succeeded(throttle(id));
        store.deleteAll(id);
        endLogins(account);
        audit("TWO_FACTOR_RESET", CurrentUser.id(), id, Map.of());
        return admin.getUser(id);
    }

    // --- 누구인지 ---

    private void requireEnabled() {
        if (secrets == null) throw new ApiException(ErrorCode.SERVICE_UNAVAILABLE, "이 서버에서는 2단계 인증을 쓰지 않아요.");
    }

    private static ApiException challengeEnded() {
        return new ApiException(ErrorCode.TOKEN_EXPIRED, "로그인을 시작한 지 10분이 지났어요. 비밀번호부터 다시 입력해 주세요.");
    }

    /** 기기 표시와 다른 토큰도 같은 키로 서명돼 있어 종류를 반드시 본다. */
    private Claims challenge(TwoFactorRequest request) {
        requireEnabled();
        Claims claims;
        try { claims = jwt.parse(request.challenge()); } catch (ApiException invalid) { throw challengeEnded(); }
        if (!"2fa".equals(claims.get("typ", String.class))) throw challengeEnded();
        return claims;
    }

    /** 확인표의 계정을 잠근다. 비밀번호·역할 변경, 강제 로그아웃, 초기화 전에 받은 확인표는 받지 않는다. */
    private UserEntity challenged(Claims claims) {
        var account = users.findByIdForUpdate(claims.getSubject()).orElseThrow(AdminTwoFactorService::challengeEnded);
        Number version = claims.get("av", Number.class);
        if (version == null || version.longValue() != account.getAuthVersion() || account.getRole() != UserRole.ADMIN) throw challengeEnded();
        if (!account.isActive()) throw new ApiException(ErrorCode.ACCOUNT_DISABLED);
        return account;
    }

    /**
     * 로그인한 관리자 자신의 계정을 잠근다. 기다리는 사이 강제 로그아웃·초기화·역할 변경이 끝났으면 이 요청의 토큰은 이미 무효다.
     * 로그아웃은 계정 버전을 올리지 않으므로 이 로그인이 살아 있는지도 본다. 로그아웃한 뒤 15분까지 사는 access 토큰으로 새 로그인이나 복구 코드를 얻지 못한다.
     */
    private UserEntity me() {
        requireEnabled();
        var me = CurrentUser.principal();
        return users.findByIdForUpdate(me.userId())
                .filter(account -> account.isActive() && account.getRole() == UserRole.ADMIN && account.getAuthVersion() == me.authVersion() && tokens.existsLiveFamily(me.userId(), me.sid()))
                .orElseThrow(() -> new ApiException(ErrorCode.TOKEN_EXPIRED));
    }

    /** 인증 앱 바꾸기·복구 코드 재발급·다른 관리자 초기화 전에 요청하는 사람의 현재 비밀번호를 확인한다. 틀린 횟수는 비밀번호 변경과 함께 센다. */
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

    // --- 코드 확인과 등록 ---

    /** 앱 코드나 복구 코드 하나를 확인한다. 돌려주는 값은 지난 확인 뒤에 틀린 횟수다. */
    private int check(String id, String code, String recoveryCode) {
        boolean recovery = blank(code);
        if (recovery == blank(recoveryCode)) FeatureInput.fail("인증 앱 코드와 복구 코드 가운데 하나만 입력해 주세요.");
        var throttle = throttle(id);
        if (throttle.isLocked()) throw locked();
        byte[] stored = store.secret(id).orElseThrow(AdminTwoFactorService::notRegistered);
        if (recovery) {
            if (!store.useRecoveryCode(id, recoveryCode)) throw wrong(throttle, id, "복구 코드가 맞지 않아요. 이미 쓴 코드인지 확인해 주세요.");
        } else {
            byte[] secret;
            try { secret = secrets.decrypt(stored); } catch (IllegalStateException unreadable) {
                warnUnreadable(id);
                throw new ApiException(ErrorCode.SERVICE_UNAVAILABLE, "인증 앱 코드를 확인할 수 없는 상태예요. 복구 코드로 들어와 인증 앱을 다시 등록해 주세요.");
            }
            long step = Totp.match(secret, code, Instant.now());
            if (step < 0) throw wrong(throttle, id, WRONG_CODE);
            // 맞은 코드라 추측이 아니다. 틀린 횟수로 세지 않는다
            if (!store.useStep(id, step)) FeatureInput.fail("이미 쓴 코드예요. 앱의 숫자가 바뀌면 새 코드를 입력해 주세요.");
        }
        int failedBefore = throttle.getFailCount();
        succeeded(throttle);
        audit("TWO_FACTOR_VERIFY", id, id, recovery ? Map.of("method", "RECOVERY", "recoveryLeft", store.recoveryLeft(id)) : Map.of("method", "APP"));
        return failedBefore;
    }

    /** 키가 잘못 바뀌어도 서버는 뜨므로 원인을 남긴다. 값과 예외(문구에 값이 실릴 수 있다)는 넣지 않는다. */
    private static void warnUnreadable(String id) {
        LOGGER.warn("2단계 인증의 저장한 비밀 값을 풀 수 없음, ADMIN_2FA_KEY 확인 필요: userId={}", id);
    }

    private TwoFactorSetup begin(UserEntity account) {
        byte[] secret = TwoFactorSecrets.newSecret();
        store.savePending(account.getId(), secrets.encrypt(secret));
        String key = Totp.base32(secret);
        return new TwoFactorSetup(key, "otpauth://totp/Timebar%20Diary:" + UriUtils.encode(account.getEmail(), StandardCharsets.UTF_8)
                + "?secret=" + key + "&issuer=Timebar%20Diary&algorithm=SHA1&digits=6&period=30");
    }

    /** 시작한 등록의 코드를 확인하고 마친다. 돌려주는 값은 새 복구 코드다. */
    private List<String> register(String id, String code) {
        if (blank(code)) FeatureInput.fail("인증 앱 코드를 입력해 주세요.");
        var throttle = throttle(id);
        if (throttle.isLocked()) throw locked();
        byte[] secret;
        // 등록하는 도중에 키가 바뀐 것도 처음부터 다시 하면 풀린다
        try { secret = secrets.decrypt(store.pending(id).orElseThrow(AdminTwoFactorService::restart)); } catch (IllegalStateException unreadable) { warnUnreadable(id); throw restart(); }
        long step = Totp.match(secret, code, Instant.now());
        if (step < 0) throw wrong(throttle, id, WRONG_CODE);
        succeeded(throttle);
        store.register(id, step);
        audit("TWO_FACTOR_REGISTER", id, id, Map.of());
        return newRecoveryCodes(id);
    }

    private List<String> newRecoveryCodes(String id) {
        var codes = TwoFactorSecrets.newRecoveryCodes();
        store.replaceRecoveryCodes(id, codes);
        return codes;
    }

    private Map.Entry<TwoFactorResponse, String> signIn(UserEntity account, Claims challenge, List<String> codes, Integer failedBefore, Integer recoveryLeft) {
        account.recordLogin();
        var session = auth.startSession(account, challenge.getId(), now());
        TokenPairResponse pair = session.getKey();
        return Map.entry(new TwoFactorResponse(account.getId(), account.getEmail(), account.getNickname(), account.getRole().name(), pair.accessToken(), pair.refreshToken(), codes, failedBefore, recoveryLeft), session.getValue());
    }

    /** 확인 시각 a2. 코드가 맞은 곳에서만 부른다. */
    private static long now() { return Instant.now().getEpochSecond(); }

    private void endLogins(UserEntity account) {
        account.invalidateSessions();
        tokens.revokeAllActiveByUserId(account.getId(), LocalDateTime.now(ZoneOffset.UTC));
    }

    // --- 틀린 횟수 ---

    /** 제한 행은 SettingsService.passwordMatches처럼 잠그기 전에 만든다. */
    private LoginThrottleEntity throttle(String id) {
        throttles.createIfAbsent(UlidGenerator.newUlid(), ThrottleKeyType.ADMIN_2FA.name(), id, LocalDateTime.now());
        return throttles.findForUpdate(ThrottleKeyType.ADMIN_2FA, id).orElseThrow();
    }

    private void succeeded(LoginThrottleEntity throttle) {
        if (throttle.getFailCount() > 0) { throttle.recordSuccess(); throttles.save(throttle); }
    }

    private ApiException wrong(LoginThrottleEntity throttle, String id, String message) {
        throttle.recordFailure(); throttles.save(throttle);
        if (throttle.isLocked()) audit("TWO_FACTOR_LOCK", id, id, Map.of());
        return new ApiException(ErrorCode.VALIDATION_FAILED, message); // 401이면 관리자 화면이 같은 요청을 다시 보내 두 번 세어진다
    }

    private static ApiException locked() { return new ApiException(ErrorCode.ACCOUNT_LOCKED, "코드를 여러 번 틀려 잠시 막았어요. 15분 뒤에 다시 시도해 주세요."); }
    private static ApiException restart() { return new ApiException(ErrorCode.CONFLICT, "등록을 처음부터 다시 시작해 주세요."); }
    private static ApiException notRegistered() { return new ApiException(ErrorCode.CONFLICT, "아직 인증 앱을 등록하지 않았어요. 인증 앱을 먼저 등록해 주세요."); }
    private static boolean blank(String text) { return text == null || text.isBlank(); }

    /** 로그인 전에도 남기므로 AdminService.audit(CurrentUser)을 쓰지 않는다. detail에 코드·비밀 값·복구 코드를 넣지 않는다. */
    private void audit(String action, String actor, String target, Map<String, Object> detail) {
        records.create(FeatureStore.SYSTEM, FeatureType.AUDIT, Map.of("action", action, "target", target, "actor", actor, "detail", detail));
    }
}
