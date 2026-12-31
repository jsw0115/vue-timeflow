// 인증 앱 등록과 앱 코드·복구 코드 확인, 틀린 횟수 제한을 관리자와 일반 사용자가 함께 쓰는 한 곳에서 처리한다(DEC-270).
package kr.timebar.diary.operations;

import kr.timebar.diary.auth.*;
import kr.timebar.diary.auth.dto.TwoFactorSetup;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.feature.FeatureInput;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.security.AdminTwoFactorProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.util.UriUtils;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/**
 * 부르는 쪽이 users 행을 잠그고 본인을 확인한 READ_COMMITTED 트랜잭션에서 부른다.
 * 틀린 횟수가 남도록 그 트랜잭션은 noRollbackFor = ApiException.class다. 여기에 @Transactional을 붙이면 거절할 때 바깥 트랜잭션이 되돌림으로 표시된다.
 */
@Component
public class TwoFactorCodes {
    private static final Logger LOGGER = LoggerFactory.getLogger(TwoFactorCodes.class);
    private static final String WRONG_CODE = "코드가 맞지 않아요. 앱에 보이는 코드를 다시 입력해 주세요. 계속 맞지 않으면 휴대폰의 시각이 자동으로 맞춰져 있는지 확인해 주세요.",
            UNAVAILABLE = "인증 앱 코드를 확인할 수 없는 상태예요. 복구 코드로 들어와 인증 앱을 다시 등록해 주세요.";
    /** 스위치를 끈 서버에 쓸 수 있는 키가 없으면 null이다. 복구 코드는 키 없이 확인한다. */
    private final TwoFactorSecrets secrets;
    private final AdminTwoFactorStore store;
    private final LoginThrottleRepository throttles;
    private final FeatureStore records;

    public TwoFactorCodes(AdminTwoFactorProperties properties, AdminTwoFactorStore store, LoginThrottleRepository throttles, FeatureStore records) {
        this.store = store; this.throttles = throttles; this.records = records;
        TwoFactorSecrets usable = null;
        try { usable = new TwoFactorSecrets(properties.getKey()); } catch (IllegalStateException unusable) {
            if (properties.isEnabled()) throw unusable; // 스위치를 켠 서버는 키가 없거나 짧으면 시작하지 않는다
        }
        secrets = usable;
    }

    /** 비밀 값을 암호화·복호화할 수 있는지. */
    boolean available() { return secrets != null; }

    void requireAvailable() {
        if (!available()) throw new ApiException(ErrorCode.SERVICE_UNAVAILABLE, "이 서버에서는 인증 앱을 등록할 수 없어요.");
    }

    /** 앱 코드나 복구 코드 하나를 확인한다. 돌려주는 값은 그 제한에서 지난 확인 뒤에 틀린 횟수다. 잠긴 동안에는 맞는 복구 코드만 통한다. */
    int check(UserEntity account, ThrottleKeyType type, String code, String recoveryCode) {
        String id = account.getId();
        boolean recovery = blank(code);
        if (recovery == blank(recoveryCode)) FeatureInput.fail("인증 앱 코드와 복구 코드 가운데 하나만 입력해 주세요.");
        var throttle = throttle(type, id);
        boolean locked = throttle.isLocked();
        if (locked && !recovery) throw locked();
        byte[] stored = store.secret(id).orElseThrow(TwoFactorCodes::notRegistered);
        if (recovery) {
            if (!store.useRecoveryCode(id, recoveryCode)) throw locked ? locked() : wrong(throttle, id, "복구 코드가 맞지 않아요. 이미 쓴 코드인지 확인해 주세요.");
        } else {
            if (!available()) throw new ApiException(ErrorCode.SERVICE_UNAVAILABLE, UNAVAILABLE);
            byte[] secret;
            try { secret = secrets.decrypt(stored); } catch (IllegalStateException unreadable) {
                warnUnreadable(id);
                throw new ApiException(ErrorCode.SERVICE_UNAVAILABLE, UNAVAILABLE);
            }
            long step = Totp.match(secret, code, Instant.now());
            if (step < 0) throw wrong(throttle, id, WRONG_CODE);
            // 맞은 코드라 추측이 아니다. 틀린 횟수로 세지 않는다
            if (!store.useStep(id, step)) FeatureInput.fail("이미 쓴 코드예요. 앱의 숫자가 바뀌면 새 코드를 입력해 주세요.");
        }
        int failedBefore = throttle.getFailCount();
        succeeded(throttle);
        // 일반 사용자의 로그인마다 관리자 감사 로그에 쌓이지 않게 한다
        if (account.getRole() == UserRole.ADMIN) audit("TWO_FACTOR_VERIFY", id, id, recovery ? Map.of("method", "RECOVERY", "recoveryLeft", store.recoveryLeft(id)) : Map.of("method", "APP"));
        return failedBefore;
    }

    /** 새 앱의 키를 만든다. register가 끝날 때까지 등록한 앱은 그대로 통한다. */
    TwoFactorSetup begin(UserEntity account) {
        requireAvailable();
        byte[] secret = TwoFactorSecrets.newSecret();
        store.savePending(account.getId(), secrets.encrypt(secret));
        String key = Totp.base32(secret);
        return new TwoFactorSetup(key, "otpauth://totp/Timebar%20Diary:" + UriUtils.encode(account.getEmail(), StandardCharsets.UTF_8)
                + "?secret=" + key + "&issuer=Timebar%20Diary&algorithm=SHA1&digits=6&period=30");
    }

    /** 시작한 등록의 코드를 확인하고 마친다. 돌려주는 값은 새 복구 코드다. */
    List<String> register(UserEntity account, ThrottleKeyType type, String code) {
        requireAvailable();
        String id = account.getId();
        if (blank(code)) FeatureInput.fail("인증 앱 코드를 입력해 주세요.");
        var throttle = throttle(type, id);
        // 이 단계는 복구 코드를 받지 않아 check의 잠김 문구와 다르다
        if (throttle.isLocked()) throw new ApiException(ErrorCode.ACCOUNT_LOCKED, "코드를 여러 번 틀려 잠시 막았어요. 15분 뒤에 다시 시도해 주세요.");
        byte[] secret;
        // 등록하는 도중에 키가 바뀐 것도 처음부터 다시 하면 풀린다
        try { secret = secrets.decrypt(store.pending(id).orElseThrow(TwoFactorCodes::restart)); } catch (IllegalStateException unreadable) { warnUnreadable(id); throw restart(); }
        long step = Totp.match(secret, code, Instant.now());
        if (step < 0) throw wrong(throttle, id, WRONG_CODE);
        succeeded(throttle);
        store.register(id, step);
        audit("TWO_FACTOR_REGISTER", id, id, Map.of());
        return newRecoveryCodes(id);
    }

    /** 예전 복구 코드를 모두 무효로 하고 새로 만든다. 등록 전이면 409다. */
    List<String> renewRecoveryCodes(UserEntity account) {
        String id = account.getId();
        if (!store.registered(id)) throw notRegistered();
        var codes = newRecoveryCodes(id);
        audit("TWO_FACTOR_RECOVERY_CODES", id, id, Map.of());
        return codes;
    }

    /** 화면에 보이기만 한다. 횟수를 바꾸는 쪽은 행을 잠그고 본다. */
    boolean locked(String userId, ThrottleKeyType type) {
        return throttles.findByKeyTypeAndKeyVal(type, userId).filter(LoginThrottleEntity::isLocked).isPresent();
    }

    /** 비밀 값과 복구 코드를 지우고 두 제한을 푼다. */
    void deleteAndUnlock(String userId) {
        for (var type : List.of(ThrottleKeyType.ADMIN_2FA, ThrottleKeyType.CODE_CHECK)) succeeded(throttle(type, userId));
        store.deleteAll(userId);
    }

    /** 로그인 전에도 남기므로 AdminService.audit(CurrentUser)을 쓰지 않는다. detail에 코드·비밀 값·복구 코드를 넣지 않는다. */
    void audit(String action, String actor, String target, Map<String, Object> detail) {
        records.create(FeatureStore.SYSTEM, FeatureType.AUDIT, Map.of("action", action, "target", target, "actor", actor, "detail", detail));
    }

    /** 키가 잘못 바뀌어도 서버는 뜨므로 원인을 남긴다. 값과 예외(문구에 값이 실릴 수 있다)는 넣지 않는다. */
    private static void warnUnreadable(String id) {
        LOGGER.warn("2단계 인증의 저장한 비밀 값을 풀 수 없음, ADMIN_2FA_KEY 확인 필요: userId={}", id);
    }

    private List<String> newRecoveryCodes(String id) {
        var codes = TwoFactorSecrets.newRecoveryCodes();
        store.replaceRecoveryCodes(id, codes);
        return codes;
    }

    /** 제한 행은 SettingsService.passwordMatches처럼 잠그기 전에 만든다. */
    private LoginThrottleEntity throttle(ThrottleKeyType type, String id) {
        throttles.createIfAbsent(UlidGenerator.newUlid(), type.name(), id, LocalDateTime.now());
        return throttles.findForUpdate(type, id).orElseThrow();
    }

    private void succeeded(LoginThrottleEntity throttle) {
        if (throttle.getFailCount() > 0) { throttle.recordSuccess(); throttles.save(throttle); }
    }

    private ApiException wrong(LoginThrottleEntity throttle, String id, String message) {
        throttle.recordFailure(); throttles.save(throttle);
        if (throttle.getFailCount() == LoginThrottleEntity.MAX_ATTEMPTS) audit("TWO_FACTOR_LOCK", id, id, Map.of());
        return new ApiException(ErrorCode.VALIDATION_FAILED, message); // 401이면 화면이 같은 요청을 다시 보내 두 번 세어진다
    }

    private static ApiException locked() { return new ApiException(ErrorCode.ACCOUNT_LOCKED, "코드를 여러 번 틀려 15분 동안 막았어요. 복구 코드는 쓸 수 있어요"); }
    private static ApiException restart() { return new ApiException(ErrorCode.CONFLICT, "등록을 처음부터 다시 시작해 주세요."); }
    private static ApiException notRegistered() { return new ApiException(ErrorCode.CONFLICT, "아직 인증 앱을 등록하지 않았어요. 인증 앱을 먼저 등록해 주세요."); }
    private static boolean blank(String text) { return text == null || text.isBlank(); }
}
