// V17 표에 인증 앱의 비밀 값과 복구 코드를 저장하는 규칙을 H2에서 확인한다.
package kr.timebar.diary.auth;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;

import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

class AdminTwoFactorStoreTest {
    private JdbcTemplate jdbc;
    private AdminTwoFactorStore store;

    @BeforeEach
    void createTables() {
        var source = new DriverManagerDataSource("jdbc:h2:mem:two_factor_" + java.util.UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", "");
        new ResourceDatabasePopulator(new ClassPathResource("db/workspace/V17__admin_two_factor.sql")).execute(source);
        jdbc = new JdbcTemplate(source);
        store = new AdminTwoFactorStore(jdbc);
    }

    private static byte[] bytes(int value) {
        return new byte[]{(byte) value, (byte) value};
    }

    @Test
    void pendingSecretIsNotARegistration() {
        assertFalse(store.registered("admin"));
        assertTrue(store.secret("admin").isEmpty());
        assertTrue(store.pending("admin").isEmpty());

        store.savePending("admin", bytes(1));
        store.savePending("admin", bytes(2));

        assertFalse(store.registered("admin"));
        assertTrue(store.registeredIds(List.of("admin")).isEmpty());
        assertTrue(store.secret("admin").isEmpty());
        assertArrayEquals(bytes(2), store.pending("admin").orElseThrow());
    }

    @Test
    void registerMovesThePendingSecret() {
        store.savePending("admin", bytes(1));

        assertTrue(store.register("admin", 100));

        assertTrue(store.registered("admin"));
        assertEquals(Set.of("admin"), store.registeredIds(List.of("other", "admin")));
        assertEquals(Set.of(), store.registeredIds(List.of("other")));
        assertEquals(Set.of(), store.registeredIds(List.of()));
        assertArrayEquals(bytes(1), store.secret("admin").orElseThrow());
        assertTrue(store.pending("admin").isEmpty());
        assertNotNull(jdbc.queryForObject("SELECT registered_at FROM admin_totp WHERE user_id = 'admin'", java.sql.Timestamp.class));
    }

    @Test
    void registerWithoutPendingKeepsTheRegisteredSecret() {
        assertFalse(store.register("admin", 100));
        store.savePending("admin", bytes(1));
        store.register("admin", 100);

        assertFalse(store.register("admin", 200));

        assertArrayEquals(bytes(1), store.secret("admin").orElseThrow());
        assertTrue(store.useStep("admin", 101), "실패한 등록은 마지막 칸을 바꾸지 않는다");
    }

    @Test
    void oldSecretStaysUntilTheNewOneIsRegistered() {
        store.savePending("admin", bytes(1));
        store.register("admin", 100);

        store.savePending("admin", bytes(2));
        assertArrayEquals(bytes(1), store.secret("admin").orElseThrow());
        assertTrue(store.registered("admin"));

        // 새 비밀 값이므로 옛 last_step과 견주지 않는다(같은 30초 안에 바꿀 수 있다)
        assertTrue(store.register("admin", 100));
        assertArrayEquals(bytes(2), store.secret("admin").orElseThrow());
    }

    @Test
    void sameOrEarlierStepWorksOnlyOnce() {
        assertFalse(store.useStep("admin", 100), "등록 전");
        store.savePending("admin", bytes(1));
        assertFalse(store.useStep("admin", 100), "확인 전");
        store.register("admin", 100);

        assertFalse(store.useStep("admin", 100));
        assertFalse(store.useStep("admin", 99));
        assertTrue(store.useStep("admin", 101));
        assertFalse(store.useStep("admin", 101));
    }

    @Test
    void recoveryCodesAreStoredAsHashesAndWorkOnce() {
        store.replaceRecoveryCodes("admin", List.of("ABCDEFGHIJKLMNOP", "QRSTUVWXYZ234567"));
        store.replaceRecoveryCodes("other", List.of("ABCDEFGHIJKLMNOP"));

        assertEquals(2, store.recoveryLeft("admin"));
        jdbc.queryForList("SELECT code_hash FROM admin_recovery_code", String.class)
            .forEach(hash -> assertTrue(hash.matches("[0-9a-f]{64}"), "SHA-256 해시만 저장한다"));

        // 4자씩 끊은 표시, 소문자, 공백으로 입력해도 같은 코드다
        assertTrue(store.useRecoveryCode("admin", " abcd-efgh ijkl-mnop "));
        assertFalse(store.useRecoveryCode("admin", "ABCDEFGHIJKLMNOP"));
        assertFalse(store.useRecoveryCode("admin", "ZZZZZZZZZZZZZZZZ"));
        assertFalse(store.useRecoveryCode("admin", null));
        assertEquals(1, store.recoveryLeft("admin"));
        assertEquals(1, store.recoveryLeft("other"));
    }

    @Test
    void newRecoveryCodesReplaceTheOldOnes() {
        store.replaceRecoveryCodes("admin", List.of("ABCDEFGHIJKLMNOP"));

        store.replaceRecoveryCodes("admin", List.of("QRSTUVWXYZ234567"));

        assertFalse(store.useRecoveryCode("admin", "ABCDEFGHIJKLMNOP"));
        assertTrue(store.useRecoveryCode("admin", "QRSTUVWXYZ234567"));
        assertEquals(0, store.recoveryLeft("admin"));
    }

    @Test
    void deleteAllRemovesOnlyThatAccount() {
        for (var user : List.of("admin", "other")) {
            store.savePending(user, bytes(1));
            store.register(user, 100);
            store.replaceRecoveryCodes(user, List.of("ABCDEFGHIJKLMNOP"));
        }

        store.deleteAll("admin");

        assertFalse(store.registered("admin"));
        assertEquals(0, store.recoveryLeft("admin"));
        assertTrue(store.registered("other"));
        assertEquals(1, store.recoveryLeft("other"));
    }
}
