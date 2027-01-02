package kr.timebar.diary.auth;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import kr.timebar.diary.auth.dto.LoginRequest;
import kr.timebar.diary.auth.dto.LoginResponse;
import kr.timebar.diary.auth.dto.MeResponse;
import kr.timebar.diary.auth.dto.RefreshRequest;
import kr.timebar.diary.auth.dto.SignupRequest;
import kr.timebar.diary.auth.dto.SignupResponse;
import kr.timebar.diary.auth.dto.TokenPairResponse;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ApiResponse;
import kr.timebar.diary.security.CurrentUser;
import kr.timebar.diary.security.JwtTokenProvider;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.web.util.WebUtils;

import java.util.Map;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
    /** 기기 표시 쿠키. 로그인 요청에만 실린다(DEC-161). */
    private static final String DEVICE_COOKIE = "tb_device";

    private final AuthService authService;
    private final UserRepository users;
    private final UserRoleStore roles;
    private final SignupLimiter signupLimiter;
    private final SignupLimiter loginFailures = new SignupLimiter(50, "로그인 시도가 너무 많았어요. 10분 뒤에 다시 해 주세요.");

    public AuthController(AuthService authService, UserRepository users, UserRoleStore roles, SignupLimiter signupLimiter) {
        this.authService = authService;
        this.users = users;
        this.roles = roles;
        this.signupLimiter = signupLimiter;
    }

    @PostMapping("/signup")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<SignupResponse> signup(@Valid @RequestBody SignupRequest request) {
        signupLimiter.check(clientAddress());
        return ApiResponse.ok(authService.signup(request), "회원가입이 완료되었습니다.");
    }

    // 요청과 쿠키를 매개변수로 받지 않는다. API 문서 스크립트는 모든 매개변수를 요청 값으로 읽는다.
    // @CookieValue String은 Spring이 URL 디코딩하다 잘못된 값에서 실패한다. 망가진 표시도 표시가 없는 것과 같아야 해 원본을 읽는다
    @PostMapping("/login")
    public ResponseEntity<ApiResponse<LoginResponse>> login(@Valid @RequestBody LoginRequest request) {
        Cookie device = WebUtils.getCookie(currentRequest(), DEVICE_COOKIE);
        loginFailures.check(clientAddress());
        Map.Entry<LoginResponse, String> result;
        try {
            result = authService.login(request, device == null ? null : device.getValue());
        } catch (ApiException refused) {
            throw refused;
        } catch (RuntimeException failed) {
            loginFailures.forget(clientAddress()); // 서버 오류는 로그인 실패가 아니다
            throw failed;
        }
        loginFailures.forget(clientAddress());
        // 코드를 확인해야 하는 계정은 확인표만 받는다. 아직 로그인이 아니라 기기 표시가 없다
        if (result.getValue() == null) return ResponseEntity.ok(ApiResponse.ok(result.getKey()));
        return ResponseEntity.ok().header(HttpHeaders.SET_COOKIE, deviceCookie(result.getValue())).body(ApiResponse.ok(result.getKey(), "로그인되었습니다."));
    }

    /** 기기 표시의 Set-Cookie 값. 로그인과 비밀번호 변경이 같은 속성·경로로 내려야 브라우저에서 앞의 표시를 덮는다. */
    public static String deviceCookie(String token) {
        HttpServletRequest http = currentRequest();
        return ResponseCookie.from(DEVICE_COOKIE, token).httpOnly(true).secure(http.isSecure()).sameSite("Strict")
                .path(http.getContextPath() + "/api/auth/login").maxAge(JwtTokenProvider.DEVICE_TTL).build().toString();
    }

    /** 횟수를 셀 접속 주소. Nginx가 확인해 덮어쓴 X-Forwarded-For다(infra/deploy/nginx.conf). 사용자가 보낸 값은 버린다. */
    public static String clientAddress() { return currentRequest().getRemoteAddr(); }

    private static HttpServletRequest currentRequest() {
        return ((ServletRequestAttributes) RequestContextHolder.currentRequestAttributes()).getRequest();
    }

    @PostMapping("/logout")
    public ApiResponse<Void> logout(@RequestBody(required = false) RefreshRequest request) {
        authService.logout(request == null ? null : request.refreshToken());
        return ApiResponse.ok(null, "로그아웃되었습니다.");
    }

    @PostMapping("/refresh")
    public ApiResponse<TokenPairResponse> refresh(@Valid @RequestBody RefreshRequest request) {
        return ApiResponse.ok(authService.refresh(request.refreshToken()));
    }

    @GetMapping("/me")
    public ApiResponse<MeResponse> me() {
        var me = authService.me(CurrentUser.id());
        var account = users.findById(me.userId()).orElseThrow();
        return ApiResponse.ok(me.withRoles(roles.effective(account).stream().map(Enum::name).sorted().toList()));
    }
}
