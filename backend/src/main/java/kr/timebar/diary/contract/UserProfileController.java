// 실제 계정 프로필과 비밀번호 변경, 개인 데이터 내보내기, 탈퇴 신청·취소 API를 제공한다.
package kr.timebar.diary.contract;
import kr.timebar.diary.auth.AuthController;
import kr.timebar.diary.auth.dto.TokenPairResponse;
import kr.timebar.diary.operations.LiveLogin;
import kr.timebar.diary.operations.SettingsService;
import kr.timebar.diary.operations.WithdrawalService;
import kr.timebar.diary.common.ApiResponse;
import kr.timebar.diary.security.CurrentUser;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import java.util.Map;
@RestController
@RequestMapping("/api/user")
public class UserProfileController {
    private final SettingsService service;
    private final WithdrawalService withdrawals;
    private final LiveLogin liveLogin;
    public UserProfileController(SettingsService service, WithdrawalService withdrawals, LiveLogin liveLogin) { this.service = service; this.withdrawals = withdrawals; this.liveLogin = liveLogin; }
    @GetMapping("/profile")
    public ApiResponse<?> profile() { return ApiResponse.ok(service.profile(CurrentUser.id())); }
    @PutMapping("/profile")
    public ApiResponse<?> update(@RequestBody Map<String,Object> body) { return ApiResponse.ok(service.profile(CurrentUser.id(), body)); }
    @PatchMapping("/profile")
    public ApiResponse<?> change(@RequestBody Map<String,Object> body) { return ApiResponse.ok(service.changeProfile(CurrentUser.id(), body)); }
    @PutMapping("/password")
    public ResponseEntity<ApiResponse<TokenPairResponse>> password(@RequestBody Map<String,Object> body) {
        // 비밀번호를 바꾸면 앞의 토큰과 기기 표시가 모두 무효다. 이 기기가 이어 쓸 토큰은 본문으로, 표시는 쿠키로만 새로 준다
        var me = CurrentUser.principal();
        var session = service.password(me.userId(), body, me.a2(), me.authVersion(), me.sid());
        return ResponseEntity.ok().header(HttpHeaders.SET_COOKIE, AuthController.deviceCookie(session.getValue())).body(ApiResponse.ok(session.getKey()));
    }
    @GetMapping("/withdrawal")
    public ApiResponse<?> withdrawal() { return ApiResponse.ok(withdrawals.status(CurrentUser.id())); }
    @PostMapping("/withdrawal")
    public ApiResponse<?> requestWithdrawal(@RequestBody Map<String,Object> body) { return ApiResponse.ok(withdrawals.request(CurrentUser.id(), body)); }
    @DeleteMapping("/withdrawal")
    public ApiResponse<?> cancelWithdrawal() { return ApiResponse.ok(withdrawals.cancel(CurrentUser.id())); }
    @GetMapping("/data/export")
    @Transactional
    public ApiResponse<?> export() {
        liveLogin.require();
        return ApiResponse.ok(service.export(CurrentUser.id()));
    }
    @GetMapping("/sessions")
    public ApiResponse<?> sessions() { return ApiResponse.ok(service.sessions(CurrentUser.id(), CurrentUser.principal().sid())); }
    @DeleteMapping("/sessions/{id}")
    @org.springframework.web.bind.annotation.ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT)
    @Transactional(isolation = Isolation.READ_COMMITTED) // 안쪽 서비스의 격리 수준은 바깥 트랜잭션을 따른다
    public void revokeSession(@PathVariable String id) {
        liveLogin.require();
        service.revokeSession(CurrentUser.id(), id);
    }
    @DeleteMapping("/sessions")
    @Transactional
    public ResponseEntity<Void> revokeSessions() {
        liveLogin.require();
        return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, AuthController.deviceCookie(service.revokeSessions(CurrentUser.id()))).build();
    }
}
