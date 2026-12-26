// 인증 앱 코드(TOTP, RFC 6238: HMAC-SHA1·6자리·30초)를 맞춰 보고, 앱에 넣을 키를 Base32로 바꾼다.
package kr.timebar.diary.auth;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Locale;

public final class Totp {
    private static final int PERIOD_SECONDS = 30;
    private static final String BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

    private Totp() {
    }

    /**
     * code가 지금 칸과 앞뒤 한 칸 가운데 어느 칸의 것인지 돌려준다. 없으면 -1. 입력의 공백은 지운다.
     * 두 칸의 코드가 같으면 뒤 칸을 돌려준다. 그래야 그 코드를 다음 칸에서 한 번 더 쓰지 못한다.
     */
    public static long match(byte[] secret, String code, Instant now) {
        var given = (code == null ? "" : code.replaceAll("\\s", "")).getBytes(StandardCharsets.UTF_8);
        long current = Math.floorDiv(now.getEpochSecond(), PERIOD_SECONDS);
        long matched = -1;
        // 맞아도 멈추지 않고 세 칸을 모두 계산한다(응답 시간으로 드러나지 않게)
        for (long step = current - 1; step <= current + 1; step++) {
            if (MessageDigest.isEqual(code(secret, step).getBytes(StandardCharsets.UTF_8), given)) matched = step;
        }
        return matched;
    }

    /** step번째 30초 칸의 6자리 코드(RFC 4226의 동적 잘라내기). */
    public static String code(byte[] secret, long step) {
        try {
            var mac = Mac.getInstance("HmacSHA1");
            mac.init(new SecretKeySpec(secret, "HmacSHA1"));
            var hash = mac.doFinal(ByteBuffer.allocate(Long.BYTES).putLong(step).array());
            int binary = ByteBuffer.wrap(hash, hash[hash.length - 1] & 0x0f, Integer.BYTES).getInt() & 0x7fffffff;
            return String.format(Locale.ROOT, "%06d", binary % 1_000_000);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("HmacSHA1을 사용할 수 없습니다.", e);
        }
    }

    /** RFC 4648 Base32, 채움 문자(=) 없음. JDK에 없어 인코딩만 직접 한다. */
    public static String base32(byte[] bytes) {
        var out = new StringBuilder();
        int buffer = 0;
        int bits = 0;
        for (byte value : bytes) {
            buffer = (buffer << 8) | (value & 0xff);
            bits += 8;
            while (bits >= 5) {
                bits -= 5;
                out.append(BASE32.charAt((buffer >> bits) & 31));
            }
        }
        if (bits > 0) out.append(BASE32.charAt((buffer << (5 - bits)) & 31));
        return out.toString();
    }
}
