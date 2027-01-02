// 비밀번호 재설정 코드의 상태·받기와, 로그인하지 않은 사람의 비밀번호 재설정 API를 제공한다(DEC-344·346).
package kr.timebar.diary.contract;

import kr.timebar.diary.auth.AuthController;
import kr.timebar.diary.auth.SignupLimiter;
import kr.timebar.diary.common.ApiResponse;
import kr.timebar.diary.operations.PasswordRecoveryService;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/** 본문은 칸 검사 애너테이션 없이 받는다. 검사 오류에는 거절한 값이 담겨 코드와 비밀번호가 로그로 갈 수 있다(TwoFactorRequest). */
@RestController
@RequestMapping("/api")
public class PasswordRecoveryController {
    private final PasswordRecoveryService service;
    private final SignupLimiter limiter = new SignupLimiter(20, "재설정 요청이 너무 많았어요. 10분 뒤에 다시 해 주세요.");
    public PasswordRecoveryController(PasswordRecoveryService service) { this.service = service; }

    @GetMapping("/user/password-reset-code")
    public ApiResponse<?> status() { return ApiResponse.ok(service.status()); }
    @PostMapping("/user/password-reset-code")
    public ResponseEntity<?> issue(@RequestBody Map<String,Object> body) { return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(ApiResponse.ok(service.issue(body))); }
    @PostMapping("/auth/password-reset")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void reset(@RequestBody Map<String,Object> body) {
        limiter.check(AuthController.clientAddress());
        service.reset(body);
    }
    @PostMapping("/auth/password-reset/temporary")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void resetTemporary(@RequestBody Map<String,Object> body) { service.resetTemporary(body); }
}
