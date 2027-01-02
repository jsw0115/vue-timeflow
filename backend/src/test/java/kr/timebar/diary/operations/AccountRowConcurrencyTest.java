// 다른 요청이 계정 행을 바꾸는 중에 겹친 요청이 그 값을 옛 값으로 되돌리지 않는지 실제 SQL 트랜잭션으로 검증한다(IMP-050).
package kr.timebar.diary.operations;

import jakarta.persistence.EntityManagerFactory;
import kr.timebar.diary.auth.*;
import kr.timebar.diary.auth.dto.LoginRequest;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.security.AdminTwoFactorProperties;
import kr.timebar.diary.security.AuthUserPrincipal;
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
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import org.springframework.transaction.support.TransactionTemplate;

import javax.sql.DataSource;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * 한 트랜잭션이 계정 행을 바꾸고 커밋을 미루는 사이에 다른 요청을 시작한다.
 * 그 요청이 잠금 없이 읽으면 옛 값을 보고, 커밋 뒤에 행 전체를 옛 값으로 저장한다.
 */
@SpringJUnitConfig(AccountRowConcurrencyTest.Config.class)
@Timeout(60)
class AccountRowConcurrencyTest {
    private static final PasswordEncoder ENCODER = new BCryptPasswordEncoder(4);
    private static final String OLD = "old-pass-123";
    private static final String NEXT = "new-pass-456";

    @EnableTransactionManagement
    @EnableJpaRepositories(basePackageClasses = UserRepository.class)
    static class Config {
        @Bean DataSource dataSource() { return new DriverManagerDataSource("jdbc:h2:mem:account_" + UUID.randomUUID() + ";MODE=MySQL;IGNORECASE=TRUE;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000", "sa", ""); }
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource source) {
            var factory = new LocalContainerEntityManagerFactoryBean(); factory.setDataSource(source);
            factory.setPackagesToScan("kr.timebar.diary.auth"); factory.setJpaVendorAdapter(new HibernateJpaVendorAdapter());
            factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto", "create-drop")); return factory;
        }
        @Bean JpaTransactionManager transactionManager(EntityManagerFactory factory) { return new JpaTransactionManager(factory); }
        @Bean JdbcTemplate jdbc(DataSource source, EntityManagerFactory schemaFirst) {
            var jdbc = new JdbcTemplate(source);
            jdbc.execute("ALTER TABLE login_throttle ADD CONSTRAINT uk_login_throttle_key UNIQUE (key_type, key_val)");
            jdbc.execute("CREATE TABLE user_role(user_id VARCHAR(36) NOT NULL, role VARCHAR(30) NOT NULL, granted_by VARCHAR(36), granted_at TIMESTAMP(6) NOT NULL, PRIMARY KEY (user_id, role))");
            new org.springframework.jdbc.datasource.init.ResourceDatabasePopulator(new org.springframework.core.io.ClassPathResource("db/workspace/V25__community_sanction.sql")).execute(source);
            return jdbc;
        }
        @Bean FeatureStore store() { return mock(FeatureStore.class); }
        @Bean UserRoleStore roles(JdbcTemplate jdbc) { return new UserRoleStore(jdbc); }
        @Bean AuthService auth(UserRepository users, RefreshTokenRepository tokens, LoginThrottleRepository throttles) {
            var properties = new JwtProperties(); properties.setSecret("test-secret-at-least-32-bytes-long");
            return new AuthService(users, tokens, throttles, ENCODER, new PasswordPolicy(), new JwtTokenProvider(properties), mock(AdminTwoFactorProperties.class), mock(AdminTwoFactorStore.class), mock(LoginSessionStore.class), mock(AccountRecoveryStore.class));
        }
        @Bean SettingsService settings(FeatureStore store, UserRepository users, RefreshTokenRepository tokens, LoginThrottleRepository throttles, AuthService auth) {
            return new SettingsService(store, users, ENCODER, new PasswordPolicy(), tokens, throttles, auth, mock(LoginSessionStore.class), mock(TwoFactorCodes.class), mock(kr.timebar.diary.mentor.MentorExport.class), mock(kr.timebar.diary.operations.SanctionGate.class));
        }
        @Bean AdminService admin(UserRepository users, FeatureStore store, RefreshTokenRepository tokens, UserRoleStore roles, SettingsService settings) {
            var recovery = mock(AccountRecoveryStore.class); // 역할 바꾸기가 남은 임시 비밀번호를 본다
            when(recovery.find(any())).thenReturn(new AccountRecoveryStore.Row(false, null, false, null, null));
            return new AdminService(users, store, tokens, ENCODER, new PasswordPolicy(), roles, mock(AdminTwoFactorStore.class), new kr.timebar.diary.security.AdminTwoFactorProperties(), settings, mock(kr.timebar.diary.mentor.MentorStore.class), new io.micrometer.core.instrument.simple.SimpleMeterRegistry(), mock(kr.timebar.diary.social.SocialService.class), mock(SupportScreenshots.class), mock(AuthService.class), mock(LoginSessionStore.class), recovery);
        }
        @Bean SanctionAdminService sanctions(AdminService admin, UserRepository users, JdbcTemplate jdbc) { return new SanctionAdminService(admin, users, jdbc); }
    }

    @Autowired AuthService auth;
    @Autowired SettingsService settings;
    @Autowired AdminService admin;
    @Autowired SanctionAdminService sanctions;
    @Autowired JdbcTemplate jdbc;
    @Autowired UserRepository users;
    @Autowired RefreshTokenRepository tokens;
    @Autowired PlatformTransactionManager transactionManager;

    private UserEntity account(UserRole role) {
        return users.save(new UserEntity(UUID.randomUUID() + "@example.test", "사용자", ENCODER.encode(OLD), role, UserStatus.ACTIVE));
    }

    private static final Consumer<UserEntity> PASSWORD_CHANGE = row -> row.changePassword(ENCODER.encode(NEXT));

    /** change를 한 다른 요청이 커밋하기 전에 action을 시작하고, action의 결과(OK 또는 오류 코드)를 돌려준다. */
    private String overlapped(UserEntity target, Consumer<UserEntity> change, Callable<?> action) throws Exception {
        var pool = Executors.newSingleThreadExecutor();
        try {
            Future<String> running = new TransactionTemplate(transactionManager).execute(status -> {
                UserEntity row = users.findById(target.getId()).orElseThrow();
                change.accept(row);
                users.flush(); // 행 잠금을 잡은 채 커밋을 미룬다
                Future<String> started = pool.submit(() -> outcome(action));
                try { Thread.sleep(500); } catch (InterruptedException e) { throw new IllegalStateException(e); }
                return started;
            });
            return running.get(20, TimeUnit.SECONDS);
        } finally { pool.shutdownNow(); }
    }

    static String outcome(Callable<?> action) {
        try { action.call(); return "OK"; }
        catch (ApiException e) { return e.errorCode().name(); }
        catch (Exception e) { return e.getClass().getSimpleName(); }
    }

    static Callable<Object> as(UserEntity operator, Runnable action) {
        return () -> {
            SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(new AuthUserPrincipal(operator.getId(), operator.getEmail(), "ADMIN", null, null, operator.getAuthVersion()), null, List.of()));
            try { action.run(); } finally { SecurityContextHolder.clearContext(); }
            return null;
        };
    }

    private void assertRow(UserEntity target, String password, long authVersion, UserRole role, UserStatus status) {
        UserEntity row = users.findById(target.getId()).orElseThrow();
        assertAll(
                () -> assertTrue(ENCODER.matches(password, row.getPasswordHash()), "비밀번호가 " + password + "여야 한다"),
                () -> assertEquals(authVersion, row.getAuthVersion(), "authVersion"),
                () -> assertEquals(role, row.getRole()),
                () -> assertEquals(status, row.getStatus()));
    }

    @Test void loginWithTheOldPasswordFailsWhenAChangeFinishesFirst() throws Exception {
        var user = account(UserRole.USER);
        assertEquals("INVALID_CREDENTIALS", overlapped(user, PASSWORD_CHANGE, () -> auth.login(new LoginRequest(user.getEmail(), OLD))));
        assertRow(user, NEXT, 1, UserRole.USER, UserStatus.ACTIVE);
    }

    @Test void loginFailsWhenASuspensionFinishesFirst() throws Exception {
        var user = account(UserRole.USER);
        assertEquals("ACCOUNT_DISABLED", overlapped(user, row -> row.changeAdminState(UserRole.USER, UserStatus.SUSPENDED), () -> auth.login(new LoginRequest(user.getEmail(), OLD))));
        assertRow(user, OLD, 1, UserRole.USER, UserStatus.SUSPENDED);
    }

    @Test void loginKeepsARoleChange() throws Exception {
        var user = account(UserRole.USER);
        assertEquals("OK", overlapped(user, row -> row.changeAdminState(UserRole.ADMIN, UserStatus.ACTIVE), () -> auth.login(new LoginRequest(user.getEmail(), OLD))));
        assertRow(user, OLD, 1, UserRole.ADMIN, UserStatus.ACTIVE);
    }

    @Test void refreshFailsWhenAPasswordChangeFinishesFirst() throws Exception {
        var user = account(UserRole.USER);
        var session = auth.login(new LoginRequest(user.getEmail(), OLD));
        assertEquals("TOKEN_EXPIRED", overlapped(user, PASSWORD_CHANGE, () -> auth.refresh(session.refreshToken())));
    }

    /** 비밀번호 변경은 새 토큰을 주므로 로그인·갱신처럼 잠근 뒤의 계정 상태를 본다(DEC-174). */
    @Test void passwordChangeFailsWhenASuspensionFinishesFirst() throws Exception {
        var user = account(UserRole.USER);
        assertEquals("ACCOUNT_DISABLED", overlapped(user, row -> row.changeAdminState(UserRole.USER, UserStatus.SUSPENDED), () -> settings.password(user.getId(), Map.of("currentPassword", OLD, "newPassword", NEXT), null, 0, null)));
        assertRow(user, OLD, 1, UserRole.USER, UserStatus.SUSPENDED);
    }

    /** 강제 로그아웃과 2단계 인증 초기화는 계정 버전만 올린다. 그 전에 받은 토큰의 요청이 뒤늦게 새 로그인을 얻으면 안 된다. */
    @Test void passwordChangeFailsWhenAForcedLogoutFinishesFirst() throws Exception {
        var user = account(UserRole.USER);
        assertEquals("TOKEN_EXPIRED", overlapped(user, UserEntity::invalidateSessions, () -> settings.password(user.getId(), Map.of("currentPassword", OLD, "newPassword", NEXT), null, 0, null)));
        assertRow(user, OLD, 1, UserRole.USER, UserStatus.ACTIVE);
        assertEquals(List.of(), tokens.findByUserIdAndRevokedAtIsNull(user.getId()));
    }

    @Test void profileSaveKeepsAPasswordChange() throws Exception {
        var user = account(UserRole.USER);
        assertEquals("OK", overlapped(user, PASSWORD_CHANGE, () -> settings.profile(user.getId(), Map.of("nickname", "바뀜"))));
        assertRow(user, NEXT, 1, UserRole.USER, UserStatus.ACTIVE);
        assertEquals("바뀜", users.findById(user.getId()).orElseThrow().getNickname());
    }

    @Test void revokingAllSessionsKeepsAPasswordChange() throws Exception {
        var user = account(UserRole.USER);
        assertEquals("OK", overlapped(user, PASSWORD_CHANGE, () -> { settings.revokeSessions(user.getId()); return null; }));
        assertRow(user, NEXT, 2, UserRole.USER, UserStatus.ACTIVE);
    }

    @Test void adminNicknameChangeKeepsAPasswordChange() throws Exception {
        var boss = account(UserRole.ADMIN); var user = account(UserRole.USER);
        assertEquals("OK", overlapped(user, PASSWORD_CHANGE, as(boss, () -> admin.updateUser(user.getId(), Map.of("nickname", "바뀜")))));
        assertRow(user, NEXT, 1, UserRole.USER, UserStatus.ACTIVE);
    }

    @Test void adminForceLogoutKeepsAPasswordChange() throws Exception {
        var boss = account(UserRole.ADMIN); var user = account(UserRole.USER);
        assertEquals("OK", overlapped(user, PASSWORD_CHANGE, as(boss, () -> admin.logout(user.getId()))));
        assertRow(user, NEXT, 2, UserRole.USER, UserStatus.ACTIVE);
    }

    @Test void adminRoleChangeKeepsAPasswordChange() throws Exception {
        var boss = account(UserRole.ADMIN); var user = account(UserRole.USER);
        assertEquals("OK", overlapped(user, PASSWORD_CHANGE, as(boss, () -> admin.updateRoles(user.getId(), Map.of("roles", List.of("ADMIN_CONTENT"), "currentPassword", OLD)))));
        assertRow(user, NEXT, 2, UserRole.ADMIN, UserStatus.ACTIVE);
    }

    /**
     * 최고 관리자 둘이 서로를 정지하거나 역할을 빼면, 뒤 요청은 앞 요청이 끝난 뒤의 자기 계정으로 권한을 확인받아야 한다(IMP-053).
     * 대상만 잠그면 둘 다 통과해 활성 최고 관리자가 남지 않는다.
     */
    @Test void adminBeingSuspendedCannotSuspendAnotherAdmin() throws Exception {
        var boss = account(UserRole.ADMIN); var other = account(UserRole.ADMIN);
        assertEquals("TOKEN_EXPIRED", overlapped(boss, row -> row.changeAdminState(UserRole.ADMIN, UserStatus.SUSPENDED), as(boss, () -> admin.updateUser(other.getId(), Map.of("status", "SUSPENDED")))));
        assertRow(other, OLD, 0, UserRole.ADMIN, UserStatus.ACTIVE);
    }

    @Test void adminLosingTheirRoleCannotRemoveAnotherAdminsRole() throws Exception {
        var boss = account(UserRole.ADMIN); var other = account(UserRole.ADMIN);
        assertEquals("TOKEN_EXPIRED", overlapped(boss, row -> row.changeAdminState(UserRole.USER, UserStatus.ACTIVE), as(boss, () -> admin.updateRoles(other.getId(), Map.of("roles", List.of(), "currentPassword", OLD)))));
        assertRow(other, OLD, 0, UserRole.ADMIN, UserStatus.ACTIVE);
    }

    /** MySQL은 대소문자가 다른 ID에도 같은 행을 주고, Hibernate는 요청한 ID를 그대로 담는다. 그 ID로 자기 계정 확인을 지나치면 안 된다(IMP-053). */
    @Test void aSuperAdminCannotSuspendOrDemoteThemselvesByWritingTheirIdInAnotherCase() {
        var boss = account(UserRole.ADMIN);
        String lower = boss.getId().toLowerCase(Locale.ROOT);
        assertEquals("NOT_FOUND", outcome(as(boss, () -> admin.updateUser(lower, Map.of("status", "SUSPENDED")))));
        assertEquals("NOT_FOUND", outcome(as(boss, () -> admin.updateRoles(lower, Map.of("roles", List.of("ADMIN_SYSTEM"), "currentPassword", OLD)))));
        assertRow(boss, OLD, 0, UserRole.ADMIN, UserStatus.ACTIVE);
    }

    /** 두 운영자가 같은 계정을 함께 제재하면 먼저 끝난 하나만 남고, 경고는 둘 다 남는다. */
    @Test void onlyOneOfTwoOverlappingSanctionsIsMade() throws Exception {
        var boss = account(UserRole.ADMIN); var other = account(UserRole.ADMIN); var user = account(UserRole.USER);
        for (var each : Map.of("BAN", "CONFLICT", "WARN", "OK").entrySet()) {
            jdbc.update("DELETE FROM community_sanction");
            var body = Map.<String, Object>of("userId", user.getId(), "kind", each.getKey(), "reason", "광고");
            assertEquals(each.getValue(), overlapped(user, row -> assertEquals("OK", outcome(as(boss, () -> sanctions.create(body)))), as(other, () -> sanctions.create(body))));
            assertEquals(each.getKey().equals("BAN") ? 1 : 2, jdbc.queryForObject("SELECT COUNT(*) FROM community_sanction", Integer.class));
        }
    }

    /** 권한 확인이 자기 계정을 먼저 읽어 두므로, 잠근 뒤에 다시 읽지 않으면 옛 값이 남는다. 그 사이 비밀번호가 바뀐 토큰은 거절한다. */
    @Test void adminActingOnTheirOwnAccountKeepsAPasswordChange() throws Exception {
        var boss = account(UserRole.ADMIN);
        assertEquals("TOKEN_EXPIRED", overlapped(boss, PASSWORD_CHANGE, as(boss, () -> admin.logout(boss.getId()))));
        assertRow(boss, NEXT, 1, UserRole.ADMIN, UserStatus.ACTIVE);
        var other = account(UserRole.ADMIN);
        assertEquals("TOKEN_EXPIRED", overlapped(other, PASSWORD_CHANGE, as(other, () -> admin.updateRoles(other.getId(), Map.of("roles", List.of("SUPER_ADMIN"), "currentPassword", OLD)))));
        assertRow(other, NEXT, 1, UserRole.ADMIN, UserStatus.ACTIVE);
    }
}
