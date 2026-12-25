// 2단계 인증의 비밀 값 암호화와 복구 코드 생성을 확인한다. 키는 이 시험에서만 쓰는 가짜 문자열이다.
package kr.timebar.diary.auth;

import org.junit.jupiter.api.Test;

import java.util.Arrays;
import java.util.HashSet;

import static org.junit.jupiter.api.Assertions.*;

class TwoFactorSecretsTest {
    private static final String KEY = "test-only-admin-2fa-key-0123456789";

    @Test
    void refusesMissingOrShortKey() {
        assertThrows(IllegalStateException.class, () -> new TwoFactorSecrets(null));
        assertThrows(IllegalStateException.class, () -> new TwoFactorSecrets(""));
        assertThrows(IllegalStateException.class, () -> new TwoFactorSecrets("x".repeat(31)));
        assertDoesNotThrow(() -> new TwoFactorSecrets("x".repeat(32)));
    }

    @Test
    void encryptsAndDecryptsTheSecret() {
        var secrets = new TwoFactorSecrets(KEY);
        byte[] secret = TwoFactorSecrets.newSecret();
        assertEquals(20, secret.length);
        assertFalse(Arrays.equals(secret, TwoFactorSecrets.newSecret()));

        byte[] first = secrets.encrypt(secret);
        byte[] second = secrets.encrypt(secret);

        assertEquals(52, first.length, "IV 16 + 비밀 값 20 + 인증 태그 16");
        assertFalse(Arrays.equals(first, second), "같은 값도 매번 다른 암호문");
        // 서버를 다시 켜도(새 객체) 같은 키면 풀린다
        assertArrayEquals(secret, new TwoFactorSecrets(KEY).decrypt(first));
    }

    @Test
    void refusesAnotherKeyAndTamperedBytes() {
        var secrets = new TwoFactorSecrets(KEY);
        byte[] stored = secrets.encrypt(TwoFactorSecrets.newSecret());

        assertThrows(IllegalStateException.class, () -> new TwoFactorSecrets("another-test-only-key-0123456789abcd").decrypt(stored));
        stored[stored.length - 1] ^= 1;
        assertThrows(IllegalStateException.class, () -> secrets.decrypt(stored));
        // IV(16)와 태그(16)도 안 되는 길이는 라이브러리가 다른 예외를 낸다
        for (int length : new int[]{0, 1, 15, 16, 31}) assertThrows(IllegalStateException.class, () -> secrets.decrypt(new byte[length]), length + "바이트");
    }

    @Test
    void makesTenDifferentRecoveryCodesOf80Bits() {
        var codes = TwoFactorSecrets.newRecoveryCodes();

        assertEquals(10, codes.size());
        assertEquals(10, new HashSet<>(codes).size());
        codes.forEach(code -> assertTrue(code.matches("[A-Z2-7]{16}"), "Base32 16자"));
        assertNotEquals(codes, TwoFactorSecrets.newRecoveryCodes());
    }
}
