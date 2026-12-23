package kr.timebar.diary.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.SignatureAlgorithm;
import io.jsonwebtoken.security.Keys;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;

/**
 * jjwt 0.11.5 기반 Access/Refresh 토큰 발급·검증. 액세스 토큰은 subject=userId, 클레임에
 * email/role을 담고, 리프레시 토큰은 subject와 계정 버전(av)만 담아 회전(rotate)·폐기(revoke) 대상 식별과
 * 비밀번호 변경·강제 로그아웃 이전 세션 거부에 쓴다.
 */
@Component
@EnableConfigurationProperties(JwtProperties.class)
public class JwtTokenProvider {
    public static final Duration DEVICE_TTL = Duration.ofDays(90);
    private final JwtProperties properties;
    private final SecretKey key;

    public JwtTokenProvider(JwtProperties properties) {
        this.properties = properties;
        if (properties.getSecret() == null
                || properties.getSecret().getBytes(StandardCharsets.UTF_8).length < 32) {
            throw new IllegalStateException("JWT_SECRET를 UTF-8 32바이트 이상으로 설정해주세요.");
        }
        this.key = Keys.hmacShaKeyFor(properties.getSecret().getBytes(StandardCharsets.UTF_8));
    }

    public String createAccessToken(String userId, String email, String role) {
        return createAccessToken(userId, email, role, 0);
    }

    public String createAccessToken(String userId, String email, String role, long authVersion) {
        Instant now = Instant.now();
        return Jwts.builder()
                .setSubject(userId)
                .setIssuer(properties.getIssuer())
                .claim("email", email)
                .claim("role", role)
                .claim("av", authVersion)
                .claim("typ", "access")
                .setIssuedAt(Date.from(now))
                .setExpiration(Date.from(now.plusSeconds(properties.getAccessTtlSeconds())))
                .signWith(key, SignatureAlgorithm.HS256)
                .compact();
    }

    public String createRefreshToken(String userId, long authVersion) {
        return createRefreshToken(userId, authVersion, java.util.UUID.randomUUID().toString(), Instant.now());
    }

    /** 같은 값을 넣으면 같은 문자열이 나온다. 갱신의 후속 토큰을 다시 만들 때 쓴다. */
    public String createRefreshToken(String userId, long authVersion, String tokenId, Instant issuedAt) {
        return Jwts.builder()
                .setId(tokenId)
                .setSubject(userId)
                .setIssuer(properties.getIssuer())
                .claim("av", authVersion)
                .claim("typ", "refresh")
                .setIssuedAt(Date.from(issuedAt))
                .setExpiration(Date.from(issuedAt.plusSeconds(properties.getRefreshTtlSeconds())))
                .signWith(key, SignatureAlgorithm.HS256)
                .compact();
    }

    /** 로그인에 성공한 브라우저의 표시. typ이 device라 JWT 필터와 갱신은 받지 않고, 로그인 실패를 따로 세는 데만 쓴다(DEC-161). */
    public String createDeviceToken(String userId, long authVersion, String deviceId) {
        Instant now = Instant.now();
        return Jwts.builder()
                .setId(deviceId)
                .setSubject(userId)
                .setIssuer(properties.getIssuer())
                .claim("av", authVersion)
                .claim("typ", "device")
                .setIssuedAt(Date.from(now))
                .setExpiration(Date.from(now.plus(DEVICE_TTL)))
                .signWith(key, SignatureAlgorithm.HS256)
                .compact();
    }

    public long accessTtlSeconds() {
        return properties.getAccessTtlSeconds();
    }

    public long refreshTtlSeconds() {
        return properties.getRefreshTtlSeconds();
    }

    /** 서명·만료를 검증하고 클레임을 반환한다. 실패 시 ApiException(TOKEN_INVALID/TOKEN_EXPIRED). */
    public Claims parse(String token) {
        try {
            return Jwts.parserBuilder().setSigningKey(key).build().parseClaimsJws(token).getBody();
        } catch (ExpiredJwtException e) {
            throw new ApiException(ErrorCode.TOKEN_EXPIRED);
        } catch (JwtException | IllegalArgumentException e) {
            throw new ApiException(ErrorCode.TOKEN_INVALID);
        }
    }
}
