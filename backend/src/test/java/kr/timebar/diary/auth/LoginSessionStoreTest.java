// V23 표에 로그인마다 한 줄을 두고 마지막 이용만 바꾸며, 끝난 로그인만 정리하는지 H2에서 확인한다.
package kr.timebar.diary.auth;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

class LoginSessionStoreTest {
    private static final LocalDateTime OLD = LocalDateTime.of(2026, 1, 2, 3, 4, 5);
    private JdbcTemplate jdbc;
    private LoginSessionStore store;

    @BeforeEach
    void createTables() {
        var source = new DriverManagerDataSource("jdbc:h2:mem:login_session_store_" + java.util.UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", "");
        new ResourceDatabasePopulator(new ClassPathResource("db/workspace/V23__login_session.sql")).execute(source);
        jdbc = new JdbcTemplate(source);
        jdbc.execute("CREATE TABLE refresh_token(id INT AUTO_INCREMENT PRIMARY KEY, user_id VARCHAR(36), device_id VARCHAR(128))");
        store = new LoginSessionStore(jdbc);
    }

    /** 다른 시험은 스키마 스크립트의 오류를 넘기므로 여기서 표를 먼저 본다. 어느 칸에도 주소나 User-Agent를 두지 않는다. */
    @Test
    void theTableHoldsNamesAndTimesOnly() {
        assertEquals(List.of("USER_ID", "FAMILY_ID", "CLIENT", "PLATFORM", "CREATED_UTC", "LAST_SEEN_UTC"),
                jdbc.queryForList("SELECT column_name FROM information_schema.columns WHERE table_name='LOGIN_SESSION' ORDER BY ordinal_position", String.class));
    }

    @Test
    void aLaterUseKeepsTheSignInTime() {
        store.started("me", "family");
        jdbc.update("UPDATE login_session SET created_utc=?, last_seen_utc=?", OLD, OLD);

        store.seen("me", "family");

        var row = store.byFamily("me").get("family");
        assertEquals(OLD, row.createdUtc());
        assertTrue(row.lastSeenUtc().isAfter(LocalDateTime.now(ZoneOffset.UTC).minusMinutes(1)), "시각은 UTC다");
        assertFalse(row.lastSeenUtc().isAfter(LocalDateTime.now(ZoneOffset.UTC).plusMinutes(1)));
        assertEquals(List.of("OTHER", "OTHER"), List.of(row.client(), row.platform()));
    }

    @Test
    void aLoginFromBeforeTheTableHasNoSignInTime() {
        store.seen("me", "family");

        assertNull(store.byFamily("me").get("family").createdUtc());
        assertNotNull(store.byFamily("me").get("family").lastSeenUtc());
        assertTrue(store.byFamily("other").isEmpty());
    }

    @Test
    void onlyLoginsWithoutTokensAndWithoutRecentUseAreDeleted() {
        for (String family : List.of("ended", "hasToken", "recent")) store.started("me", family);
        store.started("other", "hasToken");
        jdbc.update("UPDATE login_session SET last_seen_utc=? WHERE family_id<>'recent'", OLD);
        jdbc.update("INSERT INTO refresh_token(user_id, device_id) VALUES ('me', 'hasToken')");

        assertEquals(2, store.deleteEnded(OLD.plusSeconds(1)));

        assertEquals(Set.of("hasToken", "recent"), store.byFamily("me").keySet());
        assertTrue(store.byFamily("other").isEmpty(), "남의 토큰은 그 묶음을 살려 두지 않는다");
        assertEquals(0, store.deleteEnded(OLD), "기준 시각과 같거나 뒤에 쓴 로그인은 남긴다");
    }
}
