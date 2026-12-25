// 인증 앱 코드 계산을 RFC 6238 부록 B의 SHA-1 예시 값과 맞추고, 허용하는 시계 오차를 확인한다.
package kr.timebar.diary.auth;

import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.time.Instant;

import static org.junit.jupiter.api.Assertions.assertEquals;

class TotpTest {
    private static final byte[] SECRET = "12345678901234567890".getBytes(StandardCharsets.US_ASCII);

    private static long match(String code, long epochSecond) {
        return Totp.match(SECRET, code, Instant.ofEpochSecond(epochSecond));
    }

    /** 부록 B의 8자리 값 가운데 끝 6자리. 돌려주는 값은 맞은 30초 칸 번호다. */
    @Test
    void matchesRfc6238Vectors() {
        assertEquals(1L, match("287082", 59));
        assertEquals(37037036L, match("081804", 1111111109));
        assertEquals(37037037L, match("050471", 1111111111));
        assertEquals(41152263L, match("005924", 1234567890));
        assertEquals(66666666L, match("279037", 2000000000));
        assertEquals(666666666L, match("353130", 20000000000L));
    }

    @Test
    void acceptsOneStepEitherSideAndNotTwo() {
        // 287082는 1번 칸(30~59초)의 코드다
        assertEquals(1L, match("287082", 29));
        assertEquals(1L, match("287082", 89));
        assertEquals(-1L, match("287082", 90));
        // 081804는 37037036번 칸(1111111080~1111111109초)의 코드다
        assertEquals(37037036L, match("081804", 1111111139));
        assertEquals(-1L, match("081804", 1111111140));
        assertEquals(37037036L, match("081804", 1111111050));
        assertEquals(-1L, match("081804", 1111111049));
    }

    @Test
    void ignoresSpacesAndRejectsOtherInput() {
        assertEquals(1L, match(" 287 082 ", 59));
        assertEquals(-1L, match("287083", 59));
        assertEquals(-1L, match("28708", 59));
        assertEquals(-1L, match("0287082", 59));
        assertEquals(-1L, match("", 59));
        assertEquals(-1L, match(null, 59));
    }

    @Test
    void encodesBase32WithoutPadding() {
        assertEquals("", Totp.base32(new byte[0]));
        assertEquals("MY", Totp.base32("f".getBytes(StandardCharsets.US_ASCII)));
        assertEquals("MZXW6YTBOI", Totp.base32("foobar".getBytes(StandardCharsets.US_ASCII)));
        assertEquals("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", Totp.base32(SECRET));
    }
}
