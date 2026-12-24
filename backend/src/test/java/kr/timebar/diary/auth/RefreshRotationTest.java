// refresh 토큰이 한 번만 소비되고 비밀번호 변경·강제 로그아웃 이전 세션과 옛 토큰을 거부하는지 검증한다.
package kr.timebar.diary.auth;

import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.SignatureAlgorithm;
import io.jsonwebtoken.security.Keys;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.TokenHashSupporter;
import kr.timebar.diary.security.JwtProperties;
import kr.timebar.diary.security.JwtTokenProvider;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.Date;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class RefreshRotationTest {
    private static final String SECRET = "test-secret-at-least-32-bytes-long";
    private final UserRepository users = mock(UserRepository.class);
    private final RefreshTokenRepository tokens = mock(RefreshTokenRepository.class);
    private JwtTokenProvider provider;
    private AuthService auth;
    private UserEntity user;

    @BeforeEach
    void setup() {
        JwtProperties properties = new JwtProperties();
        properties.setSecret(SECRET);
        provider = new JwtTokenProvider(properties);
        auth = new AuthService(users, tokens, mock(LoginThrottleRepository.class), new BCryptPasswordEncoder(), new PasswordPolicy(), provider);
        user = new UserEntity("user@example.test", "사용자", "hash", UserRole.USER, UserStatus.ACTIVE);
        when(users.findByIdForUpdate(user.getId())).thenReturn(Optional.of(user));
    }

    private String storeFor(String ownerId, String token) {
        String hash = TokenHashSupporter.sha256Hex(token);
        when(tokens.findByTokenHash(hash)).thenReturn(Optional.of(new RefreshTokenEntity(ownerId, hash, LocalDateTime.now().plusDays(1), null)));
        return hash;
    }

    private ErrorCode refreshError(String token) {
        return assertThrows(ApiException.class, () -> auth.refresh(token)).errorCode();
    }

    @Test
    void rotatesOnceAndCarriesCurrentAccountVersion() {
        String token = provider.createRefreshToken(user.getId(), user.getAuthVersion());
        String hash = storeFor(user.getId(), token);
        when(tokens.rotate(eq(hash), any(), any())).thenReturn(1);

        var pair = auth.refresh(token);

        assertEquals(user.getAuthVersion(), provider.parse(pair.refreshToken()).get("av", Number.class).longValue());
        verify(tokens).save(any(RefreshTokenEntity.class));
    }

    /** 토큰 행을 바꾸면 InnoDB가 users 행에도 잠금을 건다. 갱신과 같은 순서(users → refresh_token)여야 교착이 없다. */
    @Test
    void logoutLocksTheAccountBeforeRevoking() {
        String token = provider.createRefreshToken(user.getId(), user.getAuthVersion());
        String hash = storeFor(user.getId(), token);
        when(tokens.findUserIdByTokenHash(hash)).thenReturn(Optional.of(user.getId()));

        auth.logout(token);

        var order = inOrder(users, tokens);
        order.verify(users).findByIdForUpdate(user.getId());
        order.verify(tokens).revokeByTokenHash(eq(hash), any());
    }

    /** 잠그기 전에 토큰 행을 읽으면 기다리는 동안 끝난 로그아웃·비밀번호 변경을 못 볼 수 있다. */
    @Test
    void refreshLocksTheAccountBeforeReadingTheToken() {
        String token = provider.createRefreshToken(user.getId(), user.getAuthVersion());
        String hash = storeFor(user.getId(), token);
        when(tokens.rotate(eq(hash), any(), any())).thenReturn(1);

        auth.refresh(token);

        var order = inOrder(users, tokens);
        order.verify(users).findByIdForUpdate(user.getId());
        order.verify(tokens).findByTokenHash(hash);
        order.verify(tokens).rotate(eq(hash), any(), any());
    }

    /** 이미 교체된 토큰은 그때 낸 후속이 살아 있고 아직 다시 주지 않았을 때만(조건부 UPDATE가 1건) 한 번 더 받는다. 새 행은 없다. */
    @Test
    void aConsumedTokenIsAcceptedOnlyByTheSingleReuseUpdate() {
        String token = provider.createRefreshToken(user.getId(), user.getAuthVersion());
        String hash = TokenHashSupporter.sha256Hex(token);
        var consumed = new RefreshTokenEntity(user.getId(), hash, LocalDateTime.now().plusDays(1), "family");
        consumed.revoke();
        when(tokens.findByTokenHash(hash)).thenReturn(Optional.of(consumed));

        assertEquals(ErrorCode.TOKEN_EXPIRED, refreshError(token));
        verify(tokens, never()).reuseOnce(any(), any(), any());

        var successor = new RefreshTokenEntity(user.getId(), "successor", LocalDateTime.now().plusDays(1), "family");
        when(tokens.findByTokenHash(argThat(found -> found != null && !found.equals(hash)))).thenReturn(Optional.of(successor));
        assertEquals(ErrorCode.TOKEN_EXPIRED, refreshError(token));

        when(tokens.reuseOnce(eq(hash), any(), any())).thenReturn(1);
        auth.refresh(token);
        verify(tokens, never()).save(any());
    }

    @Test
    void tokenIssuedBeforePasswordChangeIsRejected() {
        String token = provider.createRefreshToken(user.getId(), user.getAuthVersion());
        String hash = storeFor(user.getId(), token);
        when(tokens.rotate(eq(hash), any(), any())).thenReturn(1);
        user.changePassword("new-hash");

        assertEquals(ErrorCode.TOKEN_EXPIRED, refreshError(token));
        verify(tokens, never()).save(any());
    }

    @Test
    void legacyTokenWithoutAccountVersionIsRejected() {
        String legacy = Jwts.builder()
                .setSubject(user.getId())
                .claim("typ", "refresh")
                .setExpiration(new Date(System.currentTimeMillis() + 60_000))
                .signWith(Keys.hmacShaKeyFor(SECRET.getBytes(StandardCharsets.UTF_8)), SignatureAlgorithm.HS256)
                .compact();
        String hash = storeFor(user.getId(), legacy);
        when(tokens.rotate(eq(hash), any(), any())).thenReturn(1);

        assertEquals(ErrorCode.TOKEN_EXPIRED, refreshError(legacy));
        verify(tokens, never()).save(any());
    }

    @Test
    void storedRowOfAnotherUserIsRejected() {
        String token = provider.createRefreshToken(user.getId(), user.getAuthVersion());
        storeFor("other-user", token);

        assertEquals(ErrorCode.TOKEN_INVALID, refreshError(token));
        verify(tokens, never()).save(any());
    }
}
