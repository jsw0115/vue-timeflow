package kr.timebar.diary.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.SignatureAlgorithm;
import io.jsonwebtoken.UnsupportedJwtException;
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
 * 로그인이 주는 액세스 토큰은 그 로그인의 refresh 묶음 ID(sid)를 담는다.
 * 관리자의 두 토큰에는 2단계 코드가 맞은 시각(a2, 초)을 더 담는다. a2가 null이면 칸을 넣지 않는다.
 */
@Component
@EnableConfigurationProperties(JwtProperties.class)
public class JwtTokenProvider {
    public static final Duration DEVICE_TTL = Duration.ofDays(90);
    private static final Duration CHALLENGE_TTL = Duration.ofMinutes(10);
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
        return createAccessToken(userId, email, role, authVersion, null, null);
    }

    /** sid는 이 로그인의 refresh 묶음 ID다. 로그아웃했는지 확인하고, 관리자가 다시 확인할 때 그 묶음을 바꾸는 데 쓴다. */
    public String createAccessToken(String userId, String email, String role, long authVersion, Long a2, String sid) {
        Instant now = Instant.now();
        return Jwts.builder()
                .setSubject(userId)
                .setIssuer(properties.getIssuer())
                .claim("email", email)
                .claim("role", role)
                .claim("av", authVersion)
                .claim("typ", "access")
                .claim("a2", a2) // jjwt는 null인 칸을 빼고 만든다
                .claim("sid", sid)
                .setIssuedAt(Date.from(now))
                .setExpiration(Date.from(now.plusSeconds(properties.getAccessTtlSeconds())))
                .signWith(key, SignatureAlgorithm.HS256)
                .compact();
    }

    public String createRefreshToken(String userId, long authVersion) {
        return createRefreshToken(userId, authVersion, java.util.UUID.randomUUID().toString(), Instant.now());
    }

    public String createRefreshToken(String userId, long authVersion, String tokenId, Instant issuedAt) {
        return createRefreshToken(userId, authVersion, tokenId, issuedAt, null);
    }

    /** 같은 값을 넣으면 같은 문자열이 나온다. 갱신의 후속 토큰을 다시 만들 때 쓴다. */
    public String createRefreshToken(String userId, long authVersion, String tokenId, Instant issuedAt, Long a2) {
        return Jwts.builder()
                .setId(tokenId)
                .setSubject(userId)
                .setIssuer(properties.getIssuer())
                .claim("av", authVersion)
                .claim("typ", "refresh")
                .claim("a2", a2)
                .setIssuedAt(Date.from(issuedAt))
                .setExpiration(Date.from(issuedAt.plusSeconds(properties.getRefreshTtlSeconds())))
                .signWith(key, SignatureAlgorithm.HS256)
                .compact();
    }

    /** 로그인에 성공한 브라우저의 표시. typ이 device라 JWT 필터와 갱신은 받지 않고, 로그인 실패를 따로 세는 데만 쓴다(DEC-161). */
    public String createDeviceToken(String userId, long authVersion, String deviceId) {
        return createDeviceBound("device", DEVICE_TTL, userId, authVersion, deviceId);
    }

    /** 관리자의 비밀번호가 맞았다는 확인표. 코드가 맞은 뒤에 줄 기기 표시의 ID를 함께 담는다. 받는 곳은 typ이 2fa인지 반드시 본다. */
    public String createChallengeToken(String userId, long authVersion, String deviceId) {
        return createDeviceBound("2fa", CHALLENGE_TTL, userId, authVersion, deviceId);
    }

    /** 임시 비밀번호가 맞았다는 확인표. 새 비밀번호를 정하는 데만 쓴다. 받는 곳은 typ이 new-password인지 반드시 본다(DEC-344). */
    public String createNewPasswordToken(String userId, long authVersion) {
        return createDeviceBound("new-password", CHALLENGE_TTL, userId, authVersion, java.util.UUID.randomUUID().toString());
    }

    private String createDeviceBound(String type, Duration ttl, String userId, long authVersion, String deviceId) {
        Instant now = Instant.now();
        return Jwts.builder()
                .setId(deviceId)
                .setSubject(userId)
                .setIssuer(properties.getIssuer())
                .claim("av", authVersion)
                .claim("typ", type)
                .setIssuedAt(Date.from(now))
                .setExpiration(Date.from(now.plus(ttl)))
                .signWith(key, SignatureAlgorithm.HS256)
                .compact();
    }

    public long accessTtlSeconds() {
        return properties.getAccessTtlSeconds();
    }

    public long refreshTtlSeconds() {
        return properties.getRefreshTtlSeconds();
    }

    /** 관리자가 2단계 코드를 맞힌 시각(초). 칸이 없으면 null이다. */
    public static Long checkedAt(Claims claims) {
        Number a2 = claims.get("a2", Number.class);
        return a2 == null ? null : a2.longValue();
    }

    /** 서명·만료를 검증하고 클레임을 반환한다. 실패 시 ApiException(TOKEN_INVALID/TOKEN_EXPIRED). */
    public Claims parse(String token) {
        try {
            // JJWT는 서명을 확인하기 전에 압축을 푼다(CVE-2026-142242). 우리 토큰은 압축하지 않으므로 풀지 않고 거절한다
            return Jwts.parserBuilder().setCompressionCodecResolver(header -> {
                if (header.getCompressionAlgorithm() != null) throw new UnsupportedJwtException("compressed token");
                return null;
            }).setSigningKey(key).build().parseClaimsJws(token).getBody();
        } catch (ExpiredJwtException e) {
            throw new ApiException(ErrorCode.TOKEN_EXPIRED);
        } catch (JwtException | IllegalArgumentException e) {
            throw new ApiException(ErrorCode.TOKEN_INVALID);
        }
    }
}
