// 없는 이메일의 로그인도 있는 계정과 같은 비용의 비밀번호 해시 비교를 거치는지 검증한다(IMP-051).
package kr.timebar.diary.auth;

import kr.timebar.diary.auth.dto.LoginRequest;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.security.AdminTwoFactorProperties;
import kr.timebar.diary.security.JwtTokenProvider;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class LoginUnknownEmailTest {
    @Test
    void unknownEmailCostsOnePasswordCheckAndCountsTheFailure() {
        var users = mock(UserRepository.class);
        var throttles = mock(LoginThrottleRepository.class);
        PasswordEncoder encoder = spy(new BCryptPasswordEncoder(4));
        var throttle = new LoginThrottleEntity(ThrottleKeyType.EMAIL, "none@example.test");
        when(throttles.findForUpdate(eq(ThrottleKeyType.EMAIL), any())).thenReturn(Optional.of(throttle));
        var auth = new AuthService(users, mock(RefreshTokenRepository.class), throttles, encoder, new PasswordPolicy(), mock(JwtTokenProvider.class), mock(AdminTwoFactorProperties.class), mock(AdminTwoFactorStore.class), mock(LoginSessionStore.class), mock(AccountRecoveryStore.class));

        var failure = assertThrows(ApiException.class, () -> auth.login(new LoginRequest("none@example.test", "whatever-1")));

        assertEquals(ErrorCode.INVALID_CREDENTIALS, failure.errorCode());
        assertEquals(1, throttle.getFailCount());
        var hash = ArgumentCaptor.forClass(String.class);
        verify(encoder).matches(eq("whatever-1"), hash.capture());
        assertTrue(hash.getValue().startsWith("$2a$04$"), "비교할 해시는 설정된 encoder의 비용으로 만든다");
    }
}
