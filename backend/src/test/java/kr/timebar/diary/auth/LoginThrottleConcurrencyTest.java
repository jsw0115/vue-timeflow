// 동시에 보낸 오답이 로그인 실패 횟수에서 빠지지 않고 정한 횟수에서 잠기는지 실제 SQL 저장으로 검증한다(IMP-047).
package kr.timebar.diary.auth;

import jakarta.persistence.EntityManagerFactory;
import kr.timebar.diary.auth.dto.LoginRequest;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.operations.SettingsService;
import kr.timebar.diary.operations.TwoFactorCodes;
import kr.timebar.diary.security.AdminTwoFactorProperties;
import kr.timebar.diary.security.JwtProperties;
import kr.timebar.diary.security.JwtTokenProvider;
import org.hibernate.resource.jdbc.spi.StatementInspector;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.annotation.EnableTransactionManagement;

import javax.sql.DataSource;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** H2에는 MySQL의 빈 구간 잠금이 없다. 서로 다른 계정의 동시 첫 로그인 교착은 개발 DB의 MySQL에서 따로 확인한다. */
@SpringJUnitConfig(LoginThrottleConcurrencyTest.Config.class)
@Timeout(60)
class LoginThrottleConcurrencyTest {
    /** 실행한 SQL. 있는 제한 행에 다시 쓰는지 본다. */
    static final List<String> SQL = new CopyOnWriteArrayList<>();

    @EnableTransactionManagement
    @EnableJpaRepositories(basePackageClasses = LoginThrottleRepository.class)
    static class Config {
        @Bean DataSource dataSource() { return new DriverManagerDataSource("jdbc:h2:mem:login_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000", "sa", ""); }
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource source) {
            var factory = new LocalContainerEntityManagerFactoryBean(); factory.setDataSource(source);
            factory.setPackagesToScan("kr.timebar.diary.auth"); factory.setJpaVendorAdapter(new HibernateJpaVendorAdapter());
            factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto", "create-drop",
                    "hibernate.session_factory.statement_inspector", (StatementInspector) sql -> { SQL.add(sql.toLowerCase(Locale.ROOT)); return sql; })); return factory;
        }
        @Bean JpaTransactionManager transactionManager(EntityManagerFactory factory) { return new JpaTransactionManager(factory); }
        @Bean JdbcTemplate jdbc(DataSource source, EntityManagerFactory schemaFirst) {
            var jdbc = new JdbcTemplate(source);
            jdbc.execute("ALTER TABLE login_throttle ADD CONSTRAINT uk_login_throttle_key UNIQUE (key_type, key_val)"); // 실제 스키마(db/core)의 유일 키
            return jdbc;
        }
        @Bean AuthService auth(UserRepository users, RefreshTokenRepository tokens, LoginThrottleRepository throttles) {
            var properties = new JwtProperties(); properties.setSecret("test-secret-at-least-32-bytes-long");
            return new AuthService(users, tokens, throttles, new BCryptPasswordEncoder(4), new PasswordPolicy(), new JwtTokenProvider(properties), mock(AdminTwoFactorProperties.class), mock(AdminTwoFactorStore.class), mock(LoginSessionStore.class), mock(AccountRecoveryStore.class));
        }
        @Bean SettingsService settings(UserRepository users, RefreshTokenRepository tokens, LoginThrottleRepository throttles, AuthService auth) {
            return new SettingsService(mock(FeatureStore.class), users, new BCryptPasswordEncoder(4), new PasswordPolicy(), tokens, throttles, auth, mock(LoginSessionStore.class), mock(TwoFactorCodes.class), mock(kr.timebar.diary.mentor.MentorExport.class), mock(kr.timebar.diary.operations.SanctionGate.class));
        }
    }

    @Autowired AuthService auth;
    @MockitoSpyBean UserRepository users;
    @Autowired JdbcTemplate jdbc;
    @Autowired SettingsService settings;
    @MockitoSpyBean LoginThrottleRepository throttles;

    private String account() {
        String email = UUID.randomUUID() + "@example.test";
        users.save(new UserEntity(email, "사용자", new BCryptPasswordEncoder(4).encode("right-pass-1"), UserRole.USER, UserStatus.ACTIVE));
        return email;
    }

    private String attempt(String email, String password) {
        try { auth.login(new LoginRequest(email, password)); return "OK"; }
        catch (ApiException e) { return e.errorCode().name(); }
        catch (RuntimeException e) { return e.getClass().getSimpleName(); }
    }

    private List<String> together(int count, String email, String password) throws Exception {
        var gate = new CyclicBarrier(count);
        var pool = Executors.newFixedThreadPool(count);
        try {
            List<Future<String>> running = new ArrayList<>();
            for (int i = 0; i < count; i++) running.add(pool.submit(() -> { gate.await(); return attempt(email, password); }));
            List<String> results = new ArrayList<>();
            for (var result : running) results.add(result.get());
            Collections.sort(results);
            return results;
        } finally { pool.shutdownNow(); }
    }

    private void countsEveryConcurrentFailure(String email) throws Exception {
        assertEquals(Collections.nCopies(4, ErrorCode.INVALID_CREDENTIALS.name()), together(4, email, "wrong-pass-1"));
        assertEquals(4, jdbc.queryForObject("SELECT fail_cnt FROM login_throttle WHERE key_val=?", Integer.class, email));
        assertEquals(ErrorCode.INVALID_CREDENTIALS.name(), attempt(email, "wrong-pass-1"));
        assertEquals(ErrorCode.ACCOUNT_LOCKED.name(), attempt(email, "right-pass-1"));
    }

    @Test void concurrentFirstFailuresOfAnAccountAreAllCounted() throws Exception { countsEveryConcurrentFailure(account()); }

    @Test void unknownEmailFollowsTheSameRule() throws Exception { countsEveryConcurrentFailure(UUID.randomUUID() + "@example.test"); }

    @Test void concurrentFirstLoginsOfOneAccountAllSucceed() throws Exception {
        assertEquals(Collections.nCopies(6, "OK"), together(6, account(), "right-pass-1"));
    }

    /**
     * 없는 행을 FOR UPDATE로 잠그면 MySQL은 빈 구간을 잠가, 서로 다른 계정의 첫 요청끼리 INSERT에서 교착한다(IMP-051 (4)).
     * H2에는 그 잠금이 없어 교착 대신 그 조건을 본다. 로그인과 현재 비밀번호 확인의 잠금 조회는 언제나 이미 있는 행을 찾아야 한다.
     * MySQL의 다른 잠금(INSERT ... ON DUPLICATE KEY UPDATE가 남기는 잠금)과 새로 생기는 다른 잠금 조회는 이 시험이 잡지 못한다.
     */
    @Test void theLockingReadNeverRunsAgainstAMissingRow() {
        var real = mockingDetails(throttles).getMockCreationSettings().getDefaultAnswer();
        var found = new ArrayList<Boolean>();
        doAnswer(call -> {
            Object row = real.answer(call);
            found.add(((Optional<?>) row).isPresent());
            return row;
        }).when(throttles).findForUpdate(any(), any());

        String email = account();
        assertEquals("OK", attempt(email, "right-pass-1"));
        assertEquals("INVALID_CREDENTIALS", attempt(UUID.randomUUID() + "@example.test", "wrong-pass-1"));
        settings.password(users.findIdByEmail(email).orElseThrow(), Map.of("currentPassword", "right-pass-1", "newPassword", "new-pass-456"), null, 0, null);

        assertEquals(List.of(true, true, true), found, "로그인 2번과 비밀번호 확인 1번의 잠금 조회");
    }

    /**
     * 있는 행에 INSERT ... ON DUPLICATE KEY UPDATE를 하면 MySQL은 커밋까지 인덱스 끝 구간을 잠가,
     * 다른 계정의 INSERT가 기다리고 겹치면 교착한다(IMP-057). H2에는 그 잠금이 없어 있는 행에 다시 쓰지 않는 것을 본다.
     */
    @Test void anExistingThrottleRowIsNotInsertedAgain() {
        String email = account();
        String user = users.findIdByEmail(email).orElseThrow();
        var wrongCurrent = Map.<String, Object>of("currentPassword", "wrong-pass-1", "newPassword", "new-pass-456");
        assertEquals("OK", attempt(email, "right-pass-1"));
        assertThrows(ApiException.class, () -> settings.password(user, wrongCurrent, null, 0, null));
        SQL.clear();

        assertEquals("OK", attempt(email, "right-pass-1"));
        assertEquals("INVALID_CREDENTIALS", attempt(email, "wrong-pass-1"));
        assertThrows(ApiException.class, () -> settings.password(user, wrongCurrent, null, 0, null));

        assertEquals(List.of(), SQL.stream().filter(sql -> sql.startsWith("insert into login_throttle")).toList());
        assertEquals(2, jdbc.queryForObject("SELECT fail_cnt FROM login_throttle WHERE key_type='PASSWORD' AND key_val=?", Integer.class, user));
    }

    /** 기기 표시의 제한 행도 같은 규칙이다: 잠금 조회는 있는 행을 찾고, 있는 행에는 다시 넣지 않으며, 동시 로그인이 모두 끝난다. */
    @Test void concurrentLoginsWithOneDeviceMarkerAllSucceed() throws Exception {
        String email = account();
        String marker = auth.login(new LoginRequest(email, "right-pass-1"), null).getValue();

        var pool = Executors.newFixedThreadPool(6);
        var start = new CyclicBarrier(6);
        try {
            var replies = new ArrayList<Future<String>>();
            for (int i = 0; i < 6; i++) replies.add(pool.submit(() -> { start.await(); auth.login(new LoginRequest(email, "right-pass-1"), marker); return "OK"; }));
            for (var reply : replies) assertEquals("OK", reply.get(30, TimeUnit.SECONDS));
        } finally { pool.shutdownNow(); }
        SQL.clear();
        auth.login(new LoginRequest(email, "right-pass-1"), marker);
        assertEquals(List.of(), SQL.stream().filter(sql -> sql.startsWith("insert into login_throttle")).toList());
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM login_throttle WHERE key_type='DEVICE'", Integer.class));
    }

    /** 로그인의 제한 행은 본 트랜잭션 전에 커밋한다. 본 트랜잭션에서 넣으면 동시에 넣은 요청이 중복 키 구간 잠금을 커밋까지 쥔다. */
    @Test void theLoginThrottleRowIsCommittedBeforeTheLoginTransaction() {
        String email = account();
        doThrow(new IllegalStateException("본 트랜잭션 실패")).when(users).findIdByEmail(email);
        assertEquals("IllegalStateException", attempt(email, "right-pass-1"));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM login_throttle WHERE key_val=?", Integer.class, email));
    }
}
