// 실제 계정 프로필과 비밀번호 변경, 개인 데이터 내보내기, 탈퇴 신청·취소 API를 제공한다.
package kr.timebar.diary.contract;
import kr.timebar.diary.auth.AuthController;
import kr.timebar.diary.operations.SettingsService;
import kr.timebar.diary.operations.WithdrawalService;
import kr.timebar.diary.common.ApiResponse;
import kr.timebar.diary.security.CurrentUser;
import kr.timebar.diary.security.JwtTokenProvider;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import java.util.Map;
import java.util.UUID;
@RestController
@RequestMapping("/api/user")
public class UserProfileController {
    private final SettingsService service;
    private final WithdrawalService withdrawals;
    private final JwtTokenProvider tokens;
    public UserProfileController(SettingsService service, WithdrawalService withdrawals, JwtTokenProvider tokens) { this.service = service; this.withdrawals = withdrawals; this.tokens = tokens; }
    @GetMapping("/profile")
    public ApiResponse<?> profile() { return ApiResponse.ok(service.profile(CurrentUser.id())); }
    @PutMapping("/profile")
    public ApiResponse<?> update(@RequestBody Map<String,Object> body) { return ApiResponse.ok(service.profile(CurrentUser.id(), body)); }
    @PutMapping("/password")
    public ResponseEntity<ApiResponse<?>> password(@RequestBody Map<String,Object> body) {
        // 비밀번호를 바꾸면 앞의 기기 표시가 무효다. 이메일이 잠겨 있어도 바로 다시 로그인하도록 이 브라우저에 새로 준다
        String marker = tokens.createDeviceToken(CurrentUser.id(), service.password(CurrentUser.id(), body), UUID.randomUUID().toString());
        return ResponseEntity.ok().header(HttpHeaders.SET_COOKIE, AuthController.deviceCookie(marker)).body(ApiResponse.ok(null));
    }
    @GetMapping("/withdrawal")
    public ApiResponse<?> withdrawal() { return ApiResponse.ok(withdrawals.status(CurrentUser.id())); }
    @PostMapping("/withdrawal")
    public ApiResponse<?> requestWithdrawal(@RequestBody Map<String,Object> body) { return ApiResponse.ok(withdrawals.request(CurrentUser.id(), body)); }
    @DeleteMapping("/withdrawal")
    public ApiResponse<?> cancelWithdrawal() { return ApiResponse.ok(withdrawals.cancel(CurrentUser.id())); }
    @GetMapping("/data/export")
    public ApiResponse<?> export() { return ApiResponse.ok(service.export(CurrentUser.id())); }
    @GetMapping("/sessions")
    public ApiResponse<?> sessions() { return ApiResponse.ok(service.sessions(CurrentUser.id())); }
    @DeleteMapping("/sessions/{id}")
    @org.springframework.web.bind.annotation.ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT)
    public void revokeSession(@PathVariable String id) { service.revokeSession(CurrentUser.id(), id); }
    @DeleteMapping("/sessions")
    @org.springframework.web.bind.annotation.ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT)
    public void revokeSessions() { service.revokeSessions(CurrentUser.id()); }
}
