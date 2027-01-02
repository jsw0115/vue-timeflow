// 같은 곳에서 몰아 보내는 가입과 로그인 실패를 묶되, 시간이 지나거나 다른 곳에서 오면 받는지 확인한다(IMP-096).
package kr.timebar.diary.auth;

import kr.timebar.diary.auth.dto.LoginRequest;
import kr.timebar.diary.auth.dto.LoginResponse;
import kr.timebar.diary.auth.dto.SignupRequest;
import kr.timebar.diary.auth.dto.SignupResponse;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.util.AbstractMap;
import java.util.Collections;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class SignupLimiterTest {
    private final AtomicLong now = new AtomicLong(1_000_000);
    private final SignupLimiter limiter = new SignupLimiter(now::get);

    @AfterEach void clear() { RequestContextHolder.resetRequestAttributes(); }

    private void fill(String address) { for (int i = 0; i < SignupLimiter.MAX_PER_WINDOW; i++) limiter.check(address); }

    private void rejected(String address) {
        assertEquals(ErrorCode.RATE_LIMITED, assertThrows(ApiException.class, () -> limiter.check(address)).errorCode());
    }

    @Test void blocksOnlyTheAddressThatWentOverAndOpensAgainAfterTheWindow() {
        fill("203.0.113.7");
        rejected("203.0.113.7");
        assertDoesNotThrow(() -> limiter.check("203.0.113.8"));
        now.addAndGet(SignupLimiter.WINDOW_MS - 1);
        rejected("203.0.113.7");
        now.addAndGet(1);
        assertDoesNotThrow(() -> limiter.check("203.0.113.7"));
    }

    @Test void refusedTriesDoNotExtendTheWait() {
        fill("203.0.113.7");
        now.addAndGet(SignupLimiter.WINDOW_MS / 2);
        rejected("203.0.113.7");
        now.addAndGet(SignupLimiter.WINDOW_MS / 2);
        assertDoesNotThrow(() -> limiter.check("203.0.113.7"));
    }

    @Test void countsOneIpv6NetworkTogether() {
        fill("2001:db8:1:2::1");
        rejected("2001:db8:1:2:aaaa:bbbb:cccc:dddd");
        assertDoesNotThrow(() -> limiter.check("2001:db8:1:3::1"));
    }

    @Test void forgetsOldAddresses() {
        for (int i = 0; i < 500; i++) limiter.check("198.51.100." + i);
        now.addAndGet(SignupLimiter.WINDOW_MS);
        limiter.check("203.0.113.7");
        assertEquals(1, limiter.remembered());
    }

    @Test void theSignupAddressIsCheckedBeforeTheAccountIsMade() {
        AuthService service = mock(AuthService.class);
        when(service.signup(any())).thenReturn(mock(SignupResponse.class));
        AuthController controller = new AuthController(service, null, null, limiter);
        MockHttpServletRequest http = new MockHttpServletRequest();
        http.setRemoteAddr("203.0.113.7");
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(http));
        SignupRequest request = mock(SignupRequest.class);
        for (int i = 0; i < SignupLimiter.MAX_PER_WINDOW; i++) controller.signup(request);
        assertThrows(ApiException.class, () -> controller.signup(request));
        verify(service, times(SignupLimiter.MAX_PER_WINDOW)).signup(any());
    }

    private static void from(String address) {
        MockHttpServletRequest http = new MockHttpServletRequest();
        http.setRemoteAddr(address);
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(http));
    }
    private static ErrorCode login(AuthController controller, String password) {
        try { controller.login(new LoginRequest("me@example.test", password)); return null; } catch (ApiException refused) { return refused.errorCode(); }
    }
    private static AuthController loginController(AuthService service) {
        when(service.login(any(), any())).thenAnswer(call -> {
            if (!"right".equals(call.<LoginRequest>getArgument(0).password())) throw new ApiException(ErrorCode.INVALID_CREDENTIALS);
            return new AbstractMap.SimpleEntry<LoginResponse, String>(mock(LoginResponse.class), null);
        });
        return new AuthController(service, null, null, new SignupLimiter());
    }

    @Test void oneAddressGetsFiftyFailedLoginsAndSuccessesAreNotCounted() {
        AuthController controller = loginController(mock(AuthService.class));
        from("203.0.113.7");
        for (int i = 0; i < 60; i++) assertNull(login(controller, "right"));
        for (int i = 0; i < 49; i++) assertEquals(ErrorCode.INVALID_CREDENTIALS, login(controller, "wrong"));
        for (int i = 0; i < 3; i++) assertNull(login(controller, "right"));
        assertEquals(ErrorCode.INVALID_CREDENTIALS, login(controller, "wrong"));
        assertEquals(ErrorCode.RATE_LIMITED, login(controller, "wrong"));
        assertEquals(ErrorCode.RATE_LIMITED, login(controller, "right"));
        from("203.0.113.8");
        assertNull(login(controller, "right"));
    }

    @Test void onlyRefusedLoginsAreCountedNotServerErrors() {
        AuthService service = mock(AuthService.class);
        AuthController controller = loginController(service);
        from("203.0.113.7");
        doThrow(new IllegalStateException("db")).when(service).login(any(), any());
        for (int i = 0; i < 60; i++) assertThrows(IllegalStateException.class, () -> login(controller, "right"));
        reset(service);
        doReturn(new AbstractMap.SimpleEntry<LoginResponse, String>(mock(LoginResponse.class), null)).when(service).login(any(), any());
        assertNull(login(controller, "right"));
    }

    @Test void failedLoginsSentTogetherAreCountedToo() throws Exception {
        AuthService service = mock(AuthService.class);
        AuthController controller = loginController(service);
        var pool = Executors.newFixedThreadPool(16);
        try {
            Callable<ErrorCode> wrong = () -> { from("203.0.113.7"); return login(controller, "wrong"); };
            for (var reply : pool.invokeAll(Collections.nCopies(80, wrong))) assertNotNull(reply.get());
        } finally { pool.shutdownNow(); }
        verify(service, times(50)).login(any(), any());
    }
}
