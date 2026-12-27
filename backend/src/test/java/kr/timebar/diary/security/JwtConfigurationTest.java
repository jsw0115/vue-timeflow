package kr.timebar.diary.security;

import io.jsonwebtoken.CompressionCodecs;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class JwtConfigurationTest {

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"short", "1234567890123456789012345678901"})
    void missingOrWeakSecretHasClearConfigurationError(String secret) {
        JwtProperties properties = new JwtProperties();
        properties.setSecret(secret);
        IllegalStateException error = assertThrows(IllegalStateException.class,
                () -> new JwtTokenProvider(properties));
        assertEquals("JWT_SECRET를 UTF-8 32바이트 이상으로 설정해주세요.", error.getMessage());
    }

    @Test
    void legacyUuidRemainsTheAuthenticatedSubject() {
        JwtProperties properties = new JwtProperties();
        properties.setSecret("unit-test-signing-secret-32-bytes-minimum");
        JwtTokenProvider provider = new JwtTokenProvider(properties);
        String userId = "6e41b3ca-ec09-4a7b-a42a-cfb41525e3c7";
        String token = provider.createAccessToken(userId, "fixture@example.test", "USER");
        assertEquals(userId, provider.parse(token).getSubject());
    }

    /** 서명이 맞아도 압축한 토큰은 풀지 않는다. 풀면 작은 요청 하나로 메모리를 크게 쓴다(CVE-2026-142242). */
    @Test
    void aCompressedTokenIsRefusedWithoutBeingInflated() {
        JwtProperties properties = new JwtProperties();
        properties.setSecret("unit-test-signing-secret-32-bytes-minimum");
        String token = Jwts.builder().setSubject("user").compressWith(CompressionCodecs.DEFLATE)
                .signWith(Keys.hmacShaKeyFor(properties.getSecret().getBytes(StandardCharsets.UTF_8))).compact();
        ApiException error = assertThrows(ApiException.class, () -> new JwtTokenProvider(properties).parse(token));
        assertEquals(ErrorCode.TOKEN_INVALID, error.errorCode());
    }
}
