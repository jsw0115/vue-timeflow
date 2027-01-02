// V26 표에 재설정 코드와 임시 비밀번호의 해시를 두고, 한 번 쓰기·만료·비우기와 시각을 지키는지 H2에서 확인한다.
package kr.timebar.diary.auth;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;

import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class AccountRecoveryStoreTest {
    private static final LocalDateTime OLD = LocalDateTime.of(2026, 1, 2, 3, 4, 5);
    private JdbcTemplate jdbc;
    private AccountRecoveryStore store;

    @BeforeEach
    void createTables() {
        var source = new DriverManagerDataSource("jdbc:h2:mem:account_recovery_store_" + java.util.UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", "");
        new ResourceDatabasePopulator(new ClassPathResource("db/workspace/V26__account_recovery.sql")).execute(source);
        jdbc = new JdbcTemplate(source);
        store = new AccountRecoveryStore(jdbc);
    }

    private static LocalDateTime utc() { return LocalDateTime.now(ZoneOffset.UTC); }
    private LocalDateTime time(String column) { return jdbc.queryForObject("SELECT " + column + " FROM account_recovery WHERE user_id='me'", LocalDateTime.class); }
    private String hash(String column) { return jdbc.queryForObject("SELECT " + column + " FROM account_recovery WHERE user_id='me'", String.class); }
    private int rows() { return jdbc.queryForObject("SELECT COUNT(*) FROM account_recovery", Integer.class); }
    private static void justNow(LocalDateTime time) { assertTrue(Duration.between(time, utc()).abs().toSeconds() < 30, String.valueOf(time)); }

    /** 다른 시험은 스키마 스크립트의 오류를 넘기므로 여기서 표를 먼저 본다. */
    @Test
    void theTableHoldsHashesAndTimesOnly() {
        assertEquals(List.of("USER_ID", "CODE_HASH", "CODE_CHANGED_UTC", "TEMP_HASH", "TEMP_EXPIRES_UTC", "TEMP_ISSUED_UTC", "TWO_FACTOR_RESET_UTC"),
                jdbc.queryForList("SELECT column_name FROM information_schema.columns WHERE table_name='ACCOUNT_RECOVERY' ORDER BY ordinal_position", String.class));
    }

    @Test
    void aNewCodeIsFourGroupsOfFourAndOnlyItsHashIsStored() {
        String code = store.issueCode("me");

        assertTrue(code.matches("[A-Z2-7]{4}(-[A-Z2-7]{4}){3}"), "모양이 다르다");
        assertNotEquals(code, store.issueCode("other"));
        assertEquals(AdminTwoFactorStore.hash(code), hash("code_hash"));
        justNow(time("code_changed_utc"));
    }

    @Test
    void spacesHyphensAndCaseDoNotMatter() {
        String code = store.issueCode("me");
        for (String typed : List.of(code, code.replace("-", ""), code.toLowerCase(), "  " + code.replace("-", " ") + "\n")) assertTrue(store.codeMatches("me", typed));
    }

    @Test
    void onlyTheAccountsOwnCodeMatches() {
        String mine = store.issueCode("me");
        store.issueCode("other");

        for (String id : List.of("other", "nobody", "")) assertFalse(store.codeMatches(id, mine));
        for (String typed : new String[]{"", null, "AAAA-AAAA-AAAA-AAAA"}) assertFalse(store.codeMatches("me", typed));
    }

    @Test
    void aCodeIsUsedOnceAndANewOneReplacesIt() {
        String first = store.issueCode("me"), second = store.issueCode("me");
        assertFalse(store.useCode("me", first), "다시 받으면 앞의 코드는 통하지 않는다");
        assertFalse(store.useCode("other", second));
        jdbc.update("UPDATE account_recovery SET code_changed_utc=?", OLD);

        assertTrue(store.useCode("me", second));

        assertFalse(store.useCode("me", second));
        assertFalse(store.codeMatches("me", second));
        assertNull(hash("code_hash"));
        justNow(time("code_changed_utc"));
        assertEquals(1, rows(), "행은 남는다");
    }

    @Test
    void aTemporaryPasswordWorksUntilItExpiresAndOnlyTheLastOne() {
        var expires = LocalDateTime.of(2026, 5, 6, 7, 8, 9);
        String first = store.issueTemporary("me", expires), second = store.issueTemporary("me", expires);

        assertTrue(store.temporaryMatches("me", second.toLowerCase().replace("-", " "), expires.minusNanos(1_000)));
        assertFalse(store.temporaryMatches("me", second, expires), "만료 시각부터 통하지 않는다");
        assertFalse(store.temporaryMatches("me", first, expires.minusDays(1)));
        assertFalse(store.temporaryMatches("other", second, expires.minusDays(1)));
        justNow(time("temp_issued_utc"));

        store.dropTemporary("me");
        assertFalse(store.temporaryMatches("me", second, expires.minusDays(1)));
        assertNotNull(time("temp_issued_utc"), "발급 시각은 쓴 뒤에도 남는다");
    }

    @Test
    void clearingEmptiesBothHashesAndKeepsTheTimes() {
        String code = store.issueCode("me"), temporary = store.issueTemporary("me", utc().plusDays(1));
        jdbc.update("UPDATE account_recovery SET code_changed_utc=?, temp_issued_utc=?", OLD, OLD);

        store.clear("me");

        assertFalse(store.codeMatches("me", code));
        assertFalse(store.temporaryMatches("me", temporary, utc()));
        assertNull(hash("code_hash"));
        assertNull(hash("temp_hash"));
        justNow(time("code_changed_utc"));
        assertEquals(OLD, time("temp_issued_utc"));
    }

    @Test
    void clearingWithoutACodeKeepsItsTime() {
        store.issueTemporary("me", utc().plusDays(1));
        jdbc.update("UPDATE account_recovery SET code_changed_utc=?", OLD);

        store.clear("me");

        assertEquals(OLD, time("code_changed_utc"));
    }

    @Test
    void anAccountWithoutARowReadsAsNothingAndStaysWithoutOne() {
        store.clear("me");
        store.dropTemporary("me");

        assertFalse(store.useCode("me", "AAAA-AAAA-AAAA-AAAA"));
        assertFalse(store.temporaryMatches("me", "AAAA-AAAA-AAAA-AAAA", utc()));
        assertEquals(new AccountRecoveryStore.Row(false, null, false, null, null), store.find("me"));
        assertEquals(0, rows());
    }

    @Test
    void theRowTellsWhatIsIssuedAndWhen() {
        store.twoFactorReset("me");
        var reset = store.find("me");
        assertFalse(reset.codeIssued());
        justNow(reset.twoFactorResetUtc());

        store.issueCode("me");
        store.issueTemporary("me", OLD); // 만료된 것도 남아 있으면 남아 있다고 알린다
        var issued = store.find("me");
        assertTrue(issued.codeIssued());
        assertTrue(issued.temporaryLeft());
        assertEquals(time("code_changed_utc"), issued.codeChangedUtc());
        assertEquals(time("temp_issued_utc"), issued.temporaryIssuedUtc());
        assertEquals(reset.twoFactorResetUtc(), issued.twoFactorResetUtc());
        assertEquals(1, rows());
    }
}
