// 관리자 2단계 인증의 로그인 단계(확인표)와 관리자 화면(다시 확인·앱 바꾸기·복구 코드·초기화) API를 제공한다.
package kr.timebar.diary.contract;

import kr.timebar.diary.auth.AuthController;
import kr.timebar.diary.auth.dto.TwoFactorRequest;
import kr.timebar.diary.auth.dto.TwoFactorResponse;
import kr.timebar.diary.auth.dto.TwoFactorSetup;
import kr.timebar.diary.common.ApiResponse;
import kr.timebar.diary.operations.AdminTwoFactorService;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api")
public class AdminTwoFactorController {
    private final AdminTwoFactorService service;
    public AdminTwoFactorController(AdminTwoFactorService service) { this.service = service; }

    @PostMapping("/auth/2fa/setup")
    public ApiResponse<TwoFactorSetup> loginSetup(@RequestBody TwoFactorRequest request) { return ApiResponse.ok(service.loginSetup(request)); }
    @PostMapping("/auth/2fa/confirm")
    public ResponseEntity<ApiResponse<TwoFactorResponse>> loginConfirm(@RequestBody TwoFactorRequest request) { return signedIn(service.loginConfirm(request)); }
    @PostMapping("/auth/2fa/verify")
    public ResponseEntity<ApiResponse<TwoFactorResponse>> loginVerify(@RequestBody TwoFactorRequest request) { return signedIn(service.loginVerify(request)); }

    @GetMapping("/admin/2fa")
    public ApiResponse<?> status() { return ApiResponse.ok(service.status()); }
    @PostMapping("/admin/2fa/verify")
    public ApiResponse<TwoFactorResponse> verify(@RequestBody Map<String,Object> body) { return ApiResponse.ok(service.verify(body)); }
    @PostMapping("/admin/2fa/setup")
    public ApiResponse<TwoFactorSetup> setup(@RequestBody Map<String,Object> body) { return ApiResponse.ok(service.setup(body)); }
    @PostMapping("/admin/2fa/confirm")
    public ResponseEntity<ApiResponse<TwoFactorResponse>> confirm(@RequestBody Map<String,Object> body) { return signedIn(service.confirm(body)); }
    @PostMapping("/admin/2fa/recovery-codes")
    public ApiResponse<TwoFactorResponse> recoveryCodes(@RequestBody Map<String,Object> body) { return ApiResponse.ok(service.recoveryCodes(body)); }
    @PostMapping("/admin/users/{id}/2fa-reset")
    public ApiResponse<?> reset(@PathVariable String id, @RequestBody Map<String,Object> body) { return ApiResponse.ok(service.reset(id, body)); }

    /** 기기 표시는 로그인과 같은 쿠키로만 준다. */
    private static ResponseEntity<ApiResponse<TwoFactorResponse>> signedIn(Map.Entry<TwoFactorResponse, String> session) {
        return ResponseEntity.ok().header(HttpHeaders.SET_COOKIE, AuthController.deviceCookie(session.getValue())).body(ApiResponse.ok(session.getKey()));
    }
}
