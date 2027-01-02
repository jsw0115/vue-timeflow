// 같은 이메일의 관리자 계정 만들기가 겹쳐도 늦은 쪽이 500이 아니라 409를 받는지 실제 SQL 트랜잭션으로 검증한다(IMP-078 ⑧).
package kr.timebar.diary.operations;

import jakarta.persistence.EntityManagerFactory;
import kr.timebar.diary.auth.*;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureType;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import tools.jackson.databind.ObjectMapper;

import javax.sql.DataSource;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;

@SpringJUnitConfig(AdminCreateUserConcurrencyTest.Config.class)
@Timeout(60)
class AdminCreateUserConcurrencyTest {
    private static final String PASSWORD = "right-pass-1";
    /** 켜면 두 요청이 모두 이메일 확인을 지난 뒤에 저장한다. */
    static volatile CyclicBarrier bothChecked;

    @EnableTransactionManagement
    @EnableJpaRepositories(basePackageClasses = UserRepository.class)
    static class Config {
        @Bean DataSource dataSource() { return new DriverManagerDataSource("jdbc:h2:mem:create_" + UUID.randomUUID() + ";MODE=MySQL;IGNORECASE=TRUE;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000", "sa", ""); }
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource source) {
            var factory = new LocalContainerEntityManagerFactoryBean(); factory.setDataSource(source);
            factory.setPackagesToScan("kr.timebar.diary.auth"); factory.setJpaVendorAdapter(new HibernateJpaVendorAdapter());
            factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto", "create-drop")); return factory;
        }
        @Bean JpaTransactionManager transactionManager(EntityManagerFactory factory) { return new JpaTransactionManager(factory); }
        @Bean JdbcTemplate jdbc(DataSource source, EntityManagerFactory schemaFirst) throws IOException {
            var jdbc = new JdbcTemplate(source);
            jdbc.execute("ALTER TABLE login_throttle ADD CONSTRAINT uk_login_throttle_key UNIQUE (key_type, key_val)");
            jdbc.execute("CREATE TABLE user_role(user_id VARCHAR(36) NOT NULL, role VARCHAR(30) NOT NULL, granted_by VARCHAR(36), granted_at TIMESTAMP(6) NOT NULL, PRIMARY KEY (user_id, role))");
            // 감사 로그 표(V6의 첫 문장). V6의 나머지는 JPA가 이미 만든 users를 바꾼다
            jdbc.execute(new ClassPathResource("db/workspace/V6__frontend_feature_records.sql").getContentAsString(StandardCharsets.UTF_8).split(";")[0]);
            return jdbc;
        }
        @Bean FeatureStore store(JdbcTemplate jdbc) { return Mockito.spy(new FeatureStore(jdbc, new ObjectMapper())); }
        @Bean UserRoleStore roles(JdbcTemplate jdbc) { return new UserRoleStore(jdbc); }
        @Bean SettingsService settings(FeatureStore store, UserRepository users, RefreshTokenRepository tokens, LoginThrottleRepository throttles) {
            return new SettingsService(store, users, new BCryptPasswordEncoder(4), new PasswordPolicy(), tokens, throttles, mock(AuthService.class), mock(LoginSessionStore.class), mock(TwoFactorCodes.class), mock(kr.timebar.diary.mentor.MentorExport.class), mock(kr.timebar.diary.operations.SanctionGate.class));
        }
        @Bean AdminService admin(UserRepository users, FeatureStore store, RefreshTokenRepository tokens, UserRoleStore roles, SettingsService settings) {
            var bcrypt = new BCryptPasswordEncoder(4);
            PasswordEncoder encoder = new PasswordEncoder() {
                @Override public String encode(CharSequence raw) {
                    if (bothChecked != null) try { bothChecked.await(10, TimeUnit.SECONDS); } catch (Exception e) { throw new IllegalStateException(e); }
                    return bcrypt.encode(raw);
                }
                @Override public boolean matches(CharSequence raw, String encoded) { return bcrypt.matches(raw, encoded); }
            };
            return new AdminService(users, store, tokens, encoder, new PasswordPolicy(), roles, mock(AdminTwoFactorStore.class), new kr.timebar.diary.security.AdminTwoFactorProperties(), settings, mock(kr.timebar.diary.mentor.MentorStore.class), new io.micrometer.core.instrument.simple.SimpleMeterRegistry(), mock(kr.timebar.diary.social.SocialService.class), mock(SupportScreenshots.class), mock(AuthService.class), mock(LoginSessionStore.class), mock(AccountRecoveryStore.class));
        }
    }

    @Autowired AdminService admin;
    @Autowired UserRepository users;
    @Autowired UserRoleStore roles;
    @Autowired FeatureStore store;
    @Autowired JdbcTemplate jdbc;

    /** 요청한 관리자의 계정 행을 잠그므로, 겹치게 하려면 서로 다른 최고 관리자가 필요하다. */
    private UserEntity superAdmin() {
        var operator = users.save(new UserEntity(UUID.randomUUID() + "@example.test", "관리자", new BCryptPasswordEncoder(4).encode(PASSWORD), UserRole.ADMIN, UserStatus.ACTIVE));
        roles.replace(operator.getId(), java.util.Set.of(AccountRole.SUPER_ADMIN), operator.getId());
        return operator;
    }

    private Callable<String> create(UserEntity operator, String email) {
        var body = Map.<String, Object>of("email", email, "nickname", "새 계정", "password", PASSWORD, "currentPassword", PASSWORD);
        var run = AccountRowConcurrencyTest.as(operator, () -> admin.createUser(body));
        return () -> AccountRowConcurrencyTest.outcome(run);
    }

    private long accounts(String email) { return users.findAll().stream().filter(user -> user.getEmail().equals(email)).count(); }
    private int audits() { return jdbc.queryForObject("SELECT COUNT(*) FROM feature_record WHERE kind = ?", Integer.class, FeatureType.AUDIT.name()); }

    @Test void concurrentCreatesWithOneEmail() throws Exception {
        var first = create(superAdmin(), "same@example.com");
        var second = create(superAdmin(), "Same@example.com"); // 저장 전에 소문자로 맞춘다
        int before = audits();
        bothChecked = new CyclicBarrier(2);
        var pool = Executors.newFixedThreadPool(2);
        try {
            var replies = new ArrayList<String>();
            for (var reply : pool.invokeAll(List.of(first, second))) replies.add(reply.get());
            replies.sort(null);
            assertEquals(List.of(ErrorCode.DUPLICATE_EMAIL.name(), "OK"), replies);
            assertEquals(1, accounts("same@example.com"));
            assertEquals(before + 1, audits(), "진 쪽의 감사 로그는 남지 않는다");
        } finally {
            bothChecked = null;
            pool.shutdownNow();
        }
    }

    /** IMP-109 ③: users.email(255자)보다 긴 이메일은 500이 아니라 입력 오류다. */
    @Test void emailLongerThanTheColumnIsInputError() {
        String email = "a".repeat(64) + "@" + ("b".repeat(63) + ".").repeat(3) + "com";
        var reply = AccountRowConcurrencyTest.as(superAdmin(), () -> admin.createUser(Map.of("email", email, "nickname", "새 계정", "password", PASSWORD, "currentPassword", PASSWORD)));
        var error = assertThrows(kr.timebar.diary.common.ApiException.class, reply::call);
        assertEquals(ErrorCode.VALIDATION_FAILED, error.errorCode());
    }

    /** IMP-109 ③: 소문자로 바꾸면 길어지는 글자(İ)도 저장할 값의 길이로 본다. */
    @Test void emailThatGrowsWhenLowercasedIsInputError() {
        String email = "\u0130".repeat(190) + "@a.co";
        var reply = AccountRowConcurrencyTest.as(superAdmin(), () -> admin.createUser(Map.of("email", email, "nickname", "새 계정", "password", PASSWORD, "currentPassword", PASSWORD)));
        var error = assertThrows(kr.timebar.diary.common.ApiException.class, reply::call);
        assertEquals(ErrorCode.VALIDATION_FAILED, error.errorCode());
    }

    @Test void otherConstraintFailuresAreNotCalledDuplicateEmail() {
        var run = AccountRowConcurrencyTest.as(superAdmin(), () -> admin.createUser(Map.of("email", "audit@example.com", "nickname", "새 계정", "password", PASSWORD, "currentPassword", PASSWORD)));
        Mockito.doThrow(new DataIntegrityViolationException("감사 로그 제약")).when(store).create(any(), eq(FeatureType.AUDIT), anyMap());
        try {
            assertThrows(DataIntegrityViolationException.class, run::call);
            assertEquals(0, accounts("audit@example.com"), "계정만 남지 않는다");
        } finally {
            Mockito.reset(store);
        }
    }
}
