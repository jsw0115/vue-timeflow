// refresh 토큰이 한 번만 소비되고 비밀번호 변경·강제 로그아웃 이전 세션과 옛 토큰을 거부하는지 검증한다.
package kr.timebar.diary.auth;

import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.SignatureAlgorithm;
import io.jsonwebtoken.security.Keys;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.TokenHashSupporter;
import kr.timebar.diary.security.AdminTwoFactorProperties;
import kr.timebar.diary.security.JwtProperties;
import kr.timebar.diary.security.JwtTokenProvider;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.Base64;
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
    private final AdminTwoFactorProperties twoFactor = new AdminTwoFactorProperties();
    private JwtTokenProvider provider;
    private AuthService auth;
    private UserEntity user;

    @BeforeEach
    void setup() {
        JwtProperties properties = new JwtProperties();
        properties.setSecret(SECRET);
        provider = new JwtTokenProvider(properties);
        auth = new AuthService(users, tokens, mock(LoginThrottleRepository.class), new BCryptPasswordEncoder(), new PasswordPolicy(), provider, twoFactor, mock(AdminTwoFactorStore.class), mock(LoginSessionStore.class), mock(AccountRecoveryStore.class));
        twoFactor.setEnabled(false);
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

    // --- 관리자의 확인 시각 a2(2단계 인증) ---

    private UserEntity admin() {
        var admin = new UserEntity("admin@example.test", "관리자", "hash", UserRole.ADMIN, UserStatus.ACTIVE);
        when(users.findByIdForUpdate(admin.getId())).thenReturn(Optional.of(admin));
        return admin;
    }

    private long a2(String token) {
        return provider.parse(token).get("a2", Number.class).longValue();
    }

    /** 갱신은 확인 시각을 늘리지 않는다. 꺼져 있어도 있는 값은 옮긴다. */
    @Test
    void refreshKeepsA2() {
        var admin = admin();
        long checked = Instant.now().minusSeconds(9 * 3600).getEpochSecond();
        for (boolean enabled : new boolean[]{true, false}) {
            twoFactor.setEnabled(enabled);
            String token = provider.createRefreshToken(admin.getId(), 0, "jti-" + enabled, Instant.now(), checked);
            String hash = storeFor(admin.getId(), token);
            when(tokens.rotate(eq(hash), any(), any())).thenReturn(1);

            var pair = auth.refresh(token);

            assertEquals(checked, a2(pair.accessToken()));
            assertEquals(checked, a2(pair.refreshToken()));
            var family = ArgumentCaptor.forClass(String.class);
            verify(tokens).rotate(eq(hash), family.capture(), any());
            assertEquals(family.getValue(), provider.parse(pair.accessToken()).get("sid"));
        }
    }

    @Test
    void adminRefreshWithoutA2IsRejectedAndNotConsumed() {
        var admin = admin();
        String token = provider.createRefreshToken(admin.getId(), 0);
        String hash = storeFor(admin.getId(), token);
        when(tokens.rotate(eq(hash), any(), any())).thenReturn(1);
        twoFactor.setEnabled(true);

        assertEquals(ErrorCode.TOKEN_EXPIRED, refreshError(token));
        verify(tokens, never()).rotate(any(), any(), any());

        twoFactor.setEnabled(false);
        assertNull(provider.parse(auth.refresh(token).accessToken()).get("a2"), "꺼져 있으면 지금과 같다");
    }

    /** 유예 때 다시 주는 후속은 해시로 찾는다. 내민 토큰의 a2로 똑같이 다시 만들지 못하면 유예가 깨진다. */
    @Test
    void graceSuccessorIsIdenticalWithA2() {
        twoFactor.setEnabled(true);
        var admin = admin();
        String token = provider.createRefreshToken(admin.getId(), 0, "jti", Instant.now(), Instant.now().getEpochSecond());
        String hash = storeFor(admin.getId(), token);
        when(tokens.rotate(eq(hash), any(), any())).thenReturn(1);
        var first = auth.refresh(token);
        var family = ArgumentCaptor.forClass(String.class);
        var at = ArgumentCaptor.forClass(LocalDateTime.class);
        var saved = ArgumentCaptor.forClass(RefreshTokenEntity.class);
        verify(tokens).rotate(eq(hash), family.capture(), at.capture());
        verify(tokens).save(saved.capture());

        var consumed = new RefreshTokenEntity(admin.getId(), hash, LocalDateTime.now().plusDays(1), family.getValue());
        ReflectionTestUtils.setField(consumed, "revokedAt", at.getValue());
        when(tokens.findByTokenHash(hash)).thenReturn(Optional.of(consumed));
        when(tokens.findByTokenHash(TokenHashSupporter.sha256Hex(first.refreshToken()))).thenReturn(Optional.of(saved.getValue()));
        when(tokens.rotate(eq(hash), any(), any())).thenReturn(0);
        when(tokens.reuseOnce(eq(hash), any(), any())).thenReturn(1);
        var again = auth.refresh(token);

        assertEquals(first.refreshToken(), again.refreshToken());
        assertEquals(a2(token), a2(again.accessToken()));
        assertEquals(family.getValue(), provider.parse(again.accessToken()).get("sid"));
    }

    /** 일반 사용자의 토큰은 이 기능 전과 바이트까지 같다. 다르면 배포 직전에 바뀐 토큰의 유예가 깨진다. */
    @Test
    void ordinaryRefreshTokenKeepsItsExactPayload() {
        String token = provider.createRefreshToken("user", 3, "jti", Instant.ofEpochSecond(1_800_000_000));
        assertEquals("{\"jti\":\"jti\",\"sub\":\"user\",\"iss\":\"timeflow\",\"av\":3,\"typ\":\"refresh\",\"iat\":1800000000,\"exp\":1801209600}",
                new String(Base64.getUrlDecoder().decode(token.split("\\.")[1]), StandardCharsets.UTF_8));
    }
}
