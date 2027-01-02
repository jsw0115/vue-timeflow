// 비밀번호 재설정 코드를 주고, 로그인하지 못하는 사람이 그 코드로 새 비밀번호를 정하게 한다(DEC-346·347).
package kr.timebar.diary.operations;

import jakarta.validation.Validator;
import kr.timebar.diary.auth.*;
import kr.timebar.diary.auth.dto.LoginRequest;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.feature.FeatureInput;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.security.CurrentUser;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

/** 코드와 비밀번호는 알림·감사·로그·오류 문구에 넣지 않는다. */
@Service
public class PasswordRecoveryService {
    private final AccountRecoveryStore recovery;
    private final TwoFactorCodes codes;
    private final UserRepository users;
    private final RefreshTokenRepository tokens;
    private final LoginThrottleRepository throttles;
    private final PasswordPolicy passwords;
    private final AuthService auth;
    private final SettingsService settings;
    private final FeatureStore records;
    private final Validator validator;
    /** reset이 안쪽 메서드의 트랜잭션을 거치게 하는 자기 프록시(AuthService와 같다). */
    @Autowired @Lazy
    private PasswordRecoveryService self;

    public PasswordRecoveryService(AccountRecoveryStore recovery, TwoFactorCodes codes, UserRepository users, RefreshTokenRepository tokens, LoginThrottleRepository throttles, PasswordPolicy passwords, AuthService auth, SettingsService settings, FeatureStore records, Validator validator) {
        this.recovery = recovery; this.codes = codes; this.users = users; this.tokens = tokens; this.throttles = throttles; this.passwords = passwords; this.auth = auth; this.settings = settings; this.records = records; this.validator = validator;
    }

    /** 코드를 받아 두었는지와 마지막으로 받거나 지운 때. */
    public Map<String, Object> status() {
        var row = recovery.find(CurrentUser.id());
        var state = new LinkedHashMap<String, Object>();
        state.put("issued", row.codeIssued());
        state.put("changedAt", row.codeChangedUtc() == null ? null : row.codeChangedUtc().toInstant(ZoneOffset.UTC));
        return state;
    }

    /** 처음 받기와 다시 받기. 원문은 이 응답에만 있다. 틀린 횟수가 남도록 오류 응답에도 커밋한다. */
    @Transactional(isolation = Isolation.READ_COMMITTED, noRollbackFor = ApiException.class)
    public Map<String, Object> issue(Map<String, Object> body) {
        var me = CurrentUser.principal();
        var account = users.findByIdForUpdate(me.userId()).orElseThrow(() -> new ApiException(ErrorCode.TOKEN_EXPIRED));
        if (!account.isActive()) throw new ApiException(ErrorCode.ACCOUNT_DISABLED);
        SettingsService.requireLiveLogin(account, me.authVersion(), me.sid(), tokens);
        if (account.getRole() == UserRole.ADMIN) throw new ApiException(ErrorCode.CONFLICT, "관리자 계정은 재설정 코드를 쓰지 않아요.");
        FeatureInput.keys(body, Set.of("currentPassword", "code", "recoveryCode"));
        FeatureInput.requiredText(body, "currentPassword"); // 비었는지만 본다. 비교는 로그인처럼 받은 그대로 한다
        String password = FeatureInput.text(body, "currentPassword");
        if (password.length() > 72 || !settings.passwordMatches(account, password, "재설정 코드 발급")) FeatureInput.fail("비밀번호가 맞지 않아요.");
        settings.confirmCode(account, body);
        String code = recovery.issueCode(account.getId());
        notice(account.getId(), "새 재설정 코드를 받았어요. 직접 한 일이 아니면 비밀번호를 바꿔 주세요.");
        codes.audit("RESET_CODE_ISSUE", account.getId(), account.getId(), Map.of());
        return Map.of("resetCode", code);
    }

    /** 로그인하지 않은 사람의 재설정. 토큰은 주지 않는다. 계정과 코드가 맞는지 드러내지 않도록 본문은 계정을 보기 전에 확인한다. */
    public void reset(Map<String, Object> body) {
        FeatureInput.keys(body, Set.of("email", "resetCode", "newPassword", "code", "recoveryCode"));
        String email = AuthService.normalizeEmail(FeatureInput.text(body, "email"));
        validator.validateValue(LoginRequest.class, "email", email).forEach(invalid -> FeatureInput.fail(invalid.getMessage())); // 로그인이 받는 이메일이면 여기서도 받는다
        if (email.length() > 255) FeatureInput.fail("이메일은 최대 255자입니다.");
        passwords.validateOrThrow(FeatureInput.text(body, "newPassword"));
        // 맞는 코드가 없으면 계정이 있든 없든 같은 조회 두 번으로 끝난다. 잠금과 해시 계산은 그 뒤에만 한다
        if (!recovery.codeMatches(users.findIdByEmail(email).orElse(""), FeatureInput.text(body, "resetCode"))) throw refused();
        throttles.createIfAbsent(UlidGenerator.newUlid(), ThrottleKeyType.EMAIL.name(), email, LocalDateTime.now()); // 본 트랜잭션 전에 만든다(AuthService.login)
        self.resetWithCode(email, body);
    }

    /** 로그인과 같은 순서(이메일 제한 행 → users)로 잠그고 모두 다시 확인한다. */
    @Transactional(isolation = Isolation.READ_COMMITTED, noRollbackFor = ApiException.class)
    protected void resetWithCode(String email, Map<String, Object> body) {
        var throttle = throttles.findForUpdate(ThrottleKeyType.EMAIL, email).orElseThrow();
        var account = users.findIdByEmail(email).flatMap(users::findByIdForUpdate).orElseThrow(PasswordRecoveryService::refused);
        String id = account.getId(), resetCode = FeatureInput.text(body, "resetCode");
        if (!recovery.codeMatches(id, resetCode) || !account.isActive() || account.getRole() == UserRole.ADMIN) throw refused();
        confirmTwoFactor(account, body);
        // 여기부터는 ApiException을 던지지 않는다. 거절해도 커밋하므로 앞의 쓰기가 남는다
        if (!recovery.useCode(id, resetCode)) throw new IllegalStateException("잠근 계정의 재설정 코드가 바뀌었습니다.");
        auth.changePassword(account, FeatureInput.text(body, "newPassword"));
        throttle.recordSuccess(); throttles.save(throttle);
        notice(id, "비밀번호가 바뀌었어요. 직접 한 일이 아니면 운영자에게 알려 주세요.");
        codes.audit("PASSWORD_RESET", id, id, Map.of("method", "CODE"));
    }

    /** 2단계 인증을 쓰는 계정이면 앱 코드나 복구 코드도 확인한다. 틀린 횟수는 로그인의 코드 단계와 함께 센다. 코드를 쓰므로 다른 거절을 모두 끝낸 뒤에 부른다. */
    private void confirmTwoFactor(UserEntity account, Map<String, Object> body) {
        if (!auth.needsTwoFactor(account)) return;
        String code = FeatureInput.text(body, "code"), recoveryCode = FeatureInput.text(body, "recoveryCode");
        if (code.isBlank() && recoveryCode.isBlank()) throw new ApiException(ErrorCode.TWO_FACTOR_REQUIRED);
        codes.check(account, ThrottleKeyType.ADMIN_2FA, code, recoveryCode);
    }

    private void notice(String userId, String title) {
        records.create(userId, FeatureType.NOTIFICATION, Map.of("title", title, "kind", "보안", "link", "/settings/security", "read", false));
    }

    private static ApiException refused() { return new ApiException(ErrorCode.VALIDATION_FAILED, "이메일 또는 재설정 코드가 맞지 않아요."); }
}
