// 2단계 인증의 비밀 값과 복구 코드를 만들고, 비밀 값을 ADMIN_2FA_KEY로 암호화한다(설계 3·4절).
package kr.timebar.diary.auth;

import org.springframework.security.crypto.encrypt.BytesEncryptor;
import org.springframework.security.crypto.encrypt.Encryptors;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.List;
import java.util.stream.Stream;

public final class TwoFactorSecrets {
    // 키가 무작위라 salt를 숨길 필요가 없어 고정한다. 바꾸면 저장한 비밀 값이 모두 풀리지 않는다
    private static final String SALT = "7462642d61646d696e2d326661";
    private static final SecureRandom RANDOM = new SecureRandom();
    private final BytesEncryptor encryptor;

    /** 키가 없거나 UTF-8 32바이트보다 짧으면 만들지 않는다. 메시지에 키를 담지 않는다. */
    public TwoFactorSecrets(String key) {
        if (key == null || key.getBytes(StandardCharsets.UTF_8).length < 32) {
            throw new IllegalStateException("ADMIN_2FA_KEY는 32바이트 이상이어야 합니다.");
        }
        encryptor = Encryptors.stronger(key, SALT);
    }

    /** AES-256-GCM. 같은 값도 부를 때마다 다른 암호문이 된다. */
    public byte[] encrypt(byte[] secret) {
        return encryptor.encrypt(secret);
    }

    /** 키가 바뀌었거나 저장한 값이 달라졌으면 IllegalStateException. */
    public byte[] decrypt(byte[] stored) {
        // IV 16바이트와 태그 16바이트도 안 되면 라이브러리가 다른 종류의 예외를 낸다
        if (stored.length < 32) throw new IllegalStateException("저장한 비밀 값이 잘렸습니다.");
        return encryptor.decrypt(stored);
    }

    /** 인증 앱에 넣을 160비트 비밀 값. */
    public static byte[] newSecret() {
        return random(20);
    }

    /** 복구 코드 10개. 하나에 80비트(Base32 16자)다. 저장은 AdminTwoFactorStore가 해시로 한다. */
    public static List<String> newRecoveryCodes() {
        return Stream.generate(TwoFactorSecrets::newCode).limit(10).toList();
    }

    /** 무작위 80비트 코드 하나(Base32 16자). 재설정 코드와 임시 비밀번호도 쓴다. */
    static String newCode() {
        return Totp.base32(random(10));
    }

    private static byte[] random(int length) {
        var bytes = new byte[length];
        RANDOM.nextBytes(bytes);
        return bytes;
    }
}
