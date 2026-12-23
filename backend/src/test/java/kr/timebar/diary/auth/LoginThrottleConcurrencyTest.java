// 동시에 보낸 오답이 로그인 실패 횟수에서 빠지지 않고 정한 횟수에서 잠기는지 실제 SQL 저장으로 검증한다(IMP-047).
package kr.timebar.diary.auth;

import jakarta.persistence.EntityManagerFactory;
import kr.timebar.diary.auth.dto.LoginRequest;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.operations.SettingsService;
import kr.timebar.diary.security.JwtProperties;
import kr.timebar.diary.security.JwtTokenProvider;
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
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** H2에는 MySQL의 빈 구간 잠금이 없다. 서로 다른 계정의 동시 첫 로그인 교착은 개발 DB의 MySQL에서 따로 확인한다. */
@SpringJUnitConfig(LoginThrottleConcurrencyTest.Config.class)
@Timeout(60)
class LoginThrottleConcurrencyTest {
    @EnableTransactionManagement
    @EnableJpaRepositories(basePackageClasses = LoginThrottleRepository.class)
    static class Config {
        @Bean DataSource dataSource() { return new DriverManagerDataSource("jdbc:h2:mem:login_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000", "sa", ""); }
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource source) {
            var factory = new LocalContainerEntityManagerFactoryBean(); factory.setDataSource(source);
            factory.setPackagesToScan("kr.timebar.diary.auth"); factory.setJpaVendorAdapter(new HibernateJpaVendorAdapter());
            factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto", "create-drop")); return factory;
        }
        @Bean JpaTransactionManager transactionManager(EntityManagerFactory factory) { return new JpaTransactionManager(factory); }
        @Bean JdbcTemplate jdbc(DataSource source, EntityManagerFactory schemaFirst) {
            var jdbc = new JdbcTemplate(source);
            jdbc.execute("ALTER TABLE login_throttle ADD CONSTRAINT uk_login_throttle_key UNIQUE (key_type, key_val)"); // 실제 스키마(db/core)의 유일 키
            return jdbc;
        }
        @Bean AuthService auth(UserRepository users, RefreshTokenRepository tokens, LoginThrottleRepository throttles) {
            var properties = new JwtProperties(); properties.setSecret("test-secret-at-least-32-bytes-long");
            return new AuthService(users, tokens, throttles, new BCryptPasswordEncoder(4), new PasswordPolicy(), new JwtTokenProvider(properties));
        }
        @Bean SettingsService settings(UserRepository users, RefreshTokenRepository tokens, LoginThrottleRepository throttles) {
            return new SettingsService(mock(FeatureStore.class), users, new BCryptPasswordEncoder(4), new PasswordPolicy(), tokens, throttles);
        }
    }

    @Autowired AuthService auth;
    @Autowired UserRepository users;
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
        settings.password(users.findIdByEmail(email).orElseThrow(), Map.of("currentPassword", "right-pass-1", "newPassword", "new-pass-456"));

        assertEquals(List.of(true, true, true), found, "로그인 2번과 비밀번호 확인 1번의 잠금 조회");
    }
}
