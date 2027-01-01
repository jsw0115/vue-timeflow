// 로그인한 일반 사용자의 2단계 인증 상태·켜기·앱 바꾸기·복구 코드·끄기 API를 제공한다.
package kr.timebar.diary.contract;

import kr.timebar.diary.auth.AuthController;
import kr.timebar.diary.auth.dto.TwoFactorResponse;
import kr.timebar.diary.auth.dto.TwoFactorSetup;
import kr.timebar.diary.common.ApiResponse;
import kr.timebar.diary.operations.UserTwoFactorService;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/user/2fa")
public class UserTwoFactorController {
    private final UserTwoFactorService service;
    public UserTwoFactorController(UserTwoFactorService service) { this.service = service; }

    @GetMapping
    public ApiResponse<?> status() { return ApiResponse.ok(service.status()); }
    @PostMapping("/setup")
    public ApiResponse<TwoFactorSetup> setup(@RequestBody Map<String,Object> body) { return ApiResponse.ok(service.setup(body)); }
    @PostMapping("/confirm")
    public ResponseEntity<ApiResponse<TwoFactorResponse>> confirm(@RequestBody Map<String,Object> body) { return restarted(service.confirm(body)); }
    @PostMapping("/recovery-codes")
    public ApiResponse<TwoFactorResponse> recoveryCodes(@RequestBody Map<String,Object> body) { return ApiResponse.ok(service.recoveryCodes(body)); }
    @PostMapping("/disable")
    public ResponseEntity<ApiResponse<TwoFactorResponse>> disable(@RequestBody Map<String,Object> body) { return restarted(service.disable(body)); }

    /** 기기 표시는 로그인과 같은 쿠키로만 준다. */
    private static ResponseEntity<ApiResponse<TwoFactorResponse>> restarted(Map.Entry<TwoFactorResponse, String> session) {
        return ResponseEntity.ok().header(HttpHeaders.SET_COOKIE, AuthController.deviceCookie(session.getValue())).body(ApiResponse.ok(session.getKey()));
    }
}
