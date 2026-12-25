// 관리자 정책 보기: 서버가 지금 실제로 적용하는 보안·업로드·보관 값을 읽기 전용으로 준다(Q-30). 화면에서 바꾸는 API는 두지 않는다.
package kr.timebar.diary.contract;

import kr.timebar.diary.auth.AccountRole;
import kr.timebar.diary.auth.LoginThrottleEntity;
import kr.timebar.diary.auth.PasswordPolicy;
import kr.timebar.diary.common.ApiResponse;
import kr.timebar.diary.common.IdempotencyKeys;
import kr.timebar.diary.operations.AdminService;
import kr.timebar.diary.operations.BackupService;
import kr.timebar.diary.records.AttachmentController;
import kr.timebar.diary.security.AdminTwoFactorProperties;
import kr.timebar.diary.security.JwtProperties;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/admin")
public class AdminPolicyController {
    /** 화면에 있었지만 서버가 적용하지 않는 항목. 화면은 "지원하지 않음"으로 보인다. */
    public static final List<String> UNSUPPORTED = List.of("ipAllowlist", "signupControl", "emailVerification", "dataRetention", "dormantAccounts");
    private final AdminService admin;
    private final JwtProperties jwt;
    private final AdminTwoFactorProperties twoFactor;
    public AdminPolicyController(AdminService admin, JwtProperties jwt, AdminTwoFactorProperties twoFactor) { this.admin = admin; this.jwt = jwt; this.twoFactor = twoFactor; }

    @GetMapping("/policy")
    public ApiResponse<?> policy() {
        admin.require(AccountRole.ADMIN_SYSTEM);
        var result = new LinkedHashMap<String,Object>();
        result.put("password", Map.of("minLength", PasswordPolicy.MIN_LENGTH, "maxLength", PasswordPolicy.MAX_LENGTH, "minKinds", PasswordPolicy.MIN_KINDS, "whitespaceAllowed", false));
        result.put("login", Map.of("maxFailures", LoginThrottleEntity.MAX_ATTEMPTS, "lockMinutes", LoginThrottleEntity.LOCK_MINUTES));
        result.put("session", Map.of("accessTtlSeconds", jwt.getAccessTtlSeconds(), "refreshTtlSeconds", jwt.getRefreshTtlSeconds()));
        result.put("adminTwoFactor", twoFactor.isEnabled());
        result.put("uploads", Map.of("attachmentMaxBytes", AttachmentController.MAX_BYTES, "backupMaxBytes", BackupService.MAX_BYTES));
        result.put("retention", Map.of("idempotencyKeyDays", IdempotencyKeys.RETENTION_DAYS));
        // 계정 역할(S1): 모든 계정의 기본 USER와 여러 개 가질 수 있는 역할. grantable은 지금 관리자 화면에서 줄 수 있는 역할이다
        result.put("roles", java.util.stream.Stream.concat(java.util.stream.Stream.of("USER"), Arrays.stream(AccountRole.values()).map(Enum::name)).toList());
        result.put("grantableRoles", Arrays.stream(AccountRole.values()).filter(AccountRole::isGrantable).map(Enum::name).toList());
        result.put("unsupported", UNSUPPORTED);
        return ApiResponse.ok(result);
    }
}
