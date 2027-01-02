// 겹친 선배 심사와 신청·탈퇴 신청을 실제 JPA 행 잠금(H2)으로 검증한다.
package kr.timebar.diary.mentor;

import tools.jackson.databind.ObjectMapper;
import jakarta.persistence.EntityManagerFactory;
import kr.timebar.diary.auth.*;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.operations.AdminService;
import kr.timebar.diary.operations.SettingsService;
import kr.timebar.diary.operations.WithdrawalService;
import kr.timebar.diary.security.AuthUserPrincipal;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.core.io.ClassPathResource;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import org.springframework.transaction.support.TransactionTemplate;

import javax.sql.DataSource;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** 한 트랜잭션이 결정이나 탈퇴 신청을 하고 커밋을 미루는 사이에 다른 요청을 시작한다. */
@SpringJUnitConfig(MentorReviewConcurrencyTest.Config.class)
@Timeout(60)
class MentorReviewConcurrencyTest {
    @EnableTransactionManagement
    @EnableJpaRepositories(basePackageClasses = UserRepository.class)
    static class Config {
        @Bean DataSource dataSource() { return new DriverManagerDataSource("jdbc:h2:mem:mentor_review_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000", "sa", ""); }
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource source) {
            var factory = new LocalContainerEntityManagerFactoryBean(); factory.setDataSource(source);
            factory.setPackagesToScan("kr.timebar.diary.auth"); factory.setJpaVendorAdapter(new HibernateJpaVendorAdapter());
            factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto", "create-drop")); return factory;
        }
        @Bean JpaTransactionManager transactionManager(EntityManagerFactory factory) { return new JpaTransactionManager(factory); }
        @Bean JdbcTemplate jdbc(DataSource source, EntityManagerFactory schemaFirst) {
            // V6 전체는 JPA가 만든 users와 겹쳐 알림·감사가 쓰는 표만 만든다. V14는 JPA가 만든 users.role을 읽는다
            new JdbcTemplate(source).execute("CREATE TABLE feature_record(owner_id VARCHAR(36) NOT NULL, kind VARCHAR(40) NOT NULL, record_id VARCHAR(100) NOT NULL, payload LONGTEXT NOT NULL, "
                    + "version BIGINT NOT NULL DEFAULT 1, created_at VARCHAR(40) NOT NULL, updated_at VARCHAR(40) NOT NULL, PRIMARY KEY (owner_id, kind, record_id))");
            new ResourceDatabasePopulator(new ClassPathResource("db/workspace/V14__user_roles.sql"),
                    new ClassPathResource("db/workspace/V18__mentor_verification.sql"),
                    new ClassPathResource("db/workspace/V21__mentor_content.sql"), new ClassPathResource("db/workspace/V24__mentor_temp_hide.sql"), new ClassPathResource("db/workspace/V25__community_sanction.sql")).execute(source);
            return new JdbcTemplate(source);
        }
        @Bean UserRoleStore roles(JdbcTemplate jdbc) { return new UserRoleStore(jdbc); }
        @Bean MentorStore mentors(JdbcTemplate jdbc, UserRoleStore roles) { return new MentorStore(jdbc, roles); }
        @Bean MentorApplicationService applications(UserRepository users, MentorStore mentors, JdbcTemplate jdbc) { return new MentorApplicationService(users, mentors, jdbc); }
        @Bean FeatureStore store(JdbcTemplate jdbc) { return new FeatureStore(jdbc, new ObjectMapper()); }
        @Bean SettingsService settings() {
            var settings = mock(SettingsService.class);
            when(settings.passwordMatches(any(), any(), any())).thenReturn(true); // 비밀번호 확인은 여기서 보지 않는다
            return settings;
        }
        @Bean AdminService admin(UserRepository users, FeatureStore store, RefreshTokenRepository tokens, UserRoleStore roles, SettingsService settings, MentorStore mentors) {
            return new AdminService(users, store, tokens, null, new PasswordPolicy(), roles, mock(AdminTwoFactorStore.class), new kr.timebar.diary.security.AdminTwoFactorProperties(), settings, mentors, new io.micrometer.core.instrument.simple.SimpleMeterRegistry(), mock(kr.timebar.diary.social.SocialService.class), mock(kr.timebar.diary.operations.SupportScreenshots.class), mock(AuthService.class), mock(LoginSessionStore.class), mock(AccountRecoveryStore.class));
        }
        @Bean WithdrawalService withdrawals(UserRepository users, UserRoleStore roles, SettingsService settings, MentorStore mentors) {
            return new WithdrawalService(users, roles, settings, mentors);
        }
        @Bean MentorReviewService reviews(AdminService admin, UserRepository users, UserRoleStore roles, MentorStore mentors, FeatureStore store, JdbcTemplate jdbc) {
            return new MentorReviewService(admin, users, roles, mentors, store, jdbc);
        }
        @Bean MentorProfileService profiles(UserRepository users, MentorStore mentors, JdbcTemplate jdbc) { return new MentorProfileService(users, mentors, new MentorView(users, mentors, jdbc), jdbc, new kr.timebar.diary.operations.SanctionGate(jdbc)); }
    }

    @Autowired MentorApplicationService applications;
    @Autowired MentorReviewService reviews;
    @Autowired MentorProfileService profiles;
    @Autowired AdminService admin;
    @Autowired WithdrawalService withdrawals;
    @Autowired MentorStore mentors;
    @Autowired UserRoleStore roles;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;
    @Autowired FeatureStore store;
    @Autowired PlatformTransactionManager transactionManager;

    @Test void twoAdminsDecidingAtOnceApplyOnce() throws Exception {
        var first = account(UserRole.ADMIN); var second = account(UserRole.ADMIN); var applicant = account(UserRole.USER);
        String id = apply(applicant);

        assertEquals("CONFLICT", behind(() -> assertEquals("OK", decide(first, id, "APPROVE")), () -> decide(second, id, "REJECT")));

        assertEquals("APPROVED", status(id));
        assertTrue(roles.stored(applicant.getId()).contains(AccountRole.MENTOR));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM feature_record WHERE owner_id = ? AND kind = 'NOTIFICATION'", Integer.class, applicant.getId()));
    }

    @Test void publishingWaitingBehindARevocationIsRefused() throws Exception {
        var reviewer = account(UserRole.ADMIN); var applicant = account(UserRole.USER);
        assertEquals("OK", decide(reviewer, apply(applicant), "APPROVE"));

        assertEquals("FORBIDDEN", behind(() -> {
            SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(
                    new AuthUserPrincipal(reviewer.getId(), reviewer.getEmail(), "ADMIN", null, null, reviewer.getAuthVersion()), null, List.of()));
            try { reviews.revokeMentor(applicant.getId()); }
            finally { SecurityContextHolder.clearContext(); }
        }, () -> outcome(() -> profiles.save(applicant.getId(), Map.of("status", "PUBLIC", "version", 0, "intro", "소개", "topics", List.of("면접"))))));

        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM mentor_profile WHERE user_id = ?", Integer.class, applicant.getId()));
    }

    @Test void approvalWaitingBehindAWithdrawalIsRefused() throws Exception {
        var reviewer = account(UserRole.ADMIN); var applicant = account(UserRole.USER);
        String id = apply(applicant);

        assertEquals("CONFLICT", behind(() -> { users.findByIdForUpdate(applicant.getId()).orElseThrow().requestWithdrawal(); users.flush(); },
                () -> decide(reviewer, id, "APPROVE")));

        assertEquals("PENDING", status(id));
        assertFalse(roles.stored(applicant.getId()).contains(AccountRole.MENTOR));
    }

    @Test void applicationWaitingBehindAnApprovalIsANewOne() throws Exception {
        var reviewer = account(UserRole.ADMIN); var applicant = account(UserRole.USER);
        String id = apply(applicant);

        assertEquals("OK", behind(() -> assertEquals("OK", decide(reviewer, id, "APPROVE")), () -> outcome(() -> apply(applicant))));

        assertEquals("APPROVED", status(id));
        assertNotEquals(id, mentors.pending(applicant.getId()).orElseThrow().id());
        assertEquals(id, mentors.approval(applicant.getId()).orElseThrow().id());
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM mentor_evidence WHERE application_id IN (SELECT id FROM mentor_application WHERE user_id = ?)", Integer.class, applicant.getId()), "새 신청의 증빙만 남는다");
    }

    @Test void withdrawalWaitingBehindAnApplicationLeavesNoEvidence() throws Exception {
        var applicant = account(UserRole.USER);

        assertEquals("OK", behind(() -> apply(applicant), () -> outcome(() -> withdrawals.request(applicant.getId(), Map.of("password", "any")))));

        assertNoPendingEvidence(applicant);
    }

    @Test void suspensionWaitingBehindAnApplicationLeavesNoEvidence() throws Exception {
        var operator = account(UserRole.ADMIN); var applicant = account(UserRole.USER);

        assertEquals("OK", behind(() -> apply(applicant), () -> {
            SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(
                    new AuthUserPrincipal(operator.getId(), operator.getEmail(), "ADMIN", null, null, operator.getAuthVersion()), null, List.of()));
            try { return outcome(() -> admin.updateUser(applicant.getId(), Map.of("status", "SUSPENDED"))); }
            finally { SecurityContextHolder.clearContext(); }
        }));

        assertNoPendingEvidence(applicant);
    }

    /** 정리는 신청 행보다 계정 행을 먼저 잠근다. 잠금을 기다리는 사이에 취소된 신청은 건드리지 않는다. */
    @Test void sweepWaitingBehindACancelSkipsIt() throws Exception {
        var applicant = account(UserRole.USER);
        String id = apply(applicant);
        jdbc.update("UPDATE mentor_application SET created_at = ? WHERE id = ?", MentorStore.utc(Instant.now().minus(Duration.ofDays(31))), id);
        var sweep = new MentorEvidenceSweep(users, mentors, store, jdbc, transactionManager);

        assertEquals("0", behind(() -> users.findByIdForUpdate(applicant.getId()).orElseThrow(),
                () -> String.valueOf(sweep.sweep(Instant.now())),
                () -> mentors.cancelPending(applicant.getId(), Instant.now())));

        assertEquals("CANCELLED", status(id));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM feature_record WHERE owner_id = ? AND kind = 'NOTIFICATION'", Integer.class, applicant.getId()));
    }

    private void assertNoPendingEvidence(UserEntity applicant) {
        assertTrue(mentors.pending(applicant.getId()).isEmpty());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM mentor_evidence WHERE application_id IN (SELECT id FROM mentor_application WHERE user_id = ?)", Integer.class, applicant.getId()));
    }

    /** first를 하고 커밋을 미루는 사이에 second를 시작한다. second가 행 잠금을 기다리는 것을 본 뒤 커밋하고 second의 결과를 돌려준다. */
    private String behind(Runnable first, Callable<String> second) throws Exception {
        return behind(first, second, () -> { });
    }

    /** whileBlocked는 second가 기다리는 것을 본 뒤, 커밋 전에 같은 트랜잭션에서 한다. */
    private String behind(Runnable first, Callable<String> second, Runnable whileBlocked) throws Exception {
        var pool = Executors.newSingleThreadExecutor();
        try {
            Future<String> waiting = new TransactionTemplate(transactionManager).execute(status -> {
                first.run();
                var started = pool.submit(second);
                awaitBlocked(1);
                whileBlocked.run();
                return started;
            });
            return waiting.get(20, TimeUnit.SECONDS);
        } finally { pool.shutdownNow(); }
    }

    private void awaitBlocked(int sessions) {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
        int blocked;
        while ((blocked = jdbc.queryForObject("SELECT COUNT(*) FROM information_schema.sessions WHERE blocker_id IS NOT NULL", Integer.class)) != sessions) {
            if (System.nanoTime() > deadline) fail("행 잠금을 기다리는 세션이 " + sessions + "개여야 하는데 " + blocked + "개다");
            try { Thread.sleep(10); } catch (InterruptedException e) { throw new IllegalStateException(e); }
        }
    }

    private UserEntity account(UserRole role) {
        return users.save(new UserEntity(UUID.randomUUID() + "@example.test", "선배", "hash", role, UserStatus.ACTIVE));
    }

    private String apply(UserEntity account) {
        applications.apply(account.getId(), "회사", "개발", "4~6년", true, List.of(new MentorApplicationService.Upload("a.pdf", "%PDF-1.4".getBytes())));
        return mentors.pending(account.getId()).orElseThrow().id();
    }

    /** 관리자 admin의 로그인으로 결정하고 결과(OK 또는 오류 코드)를 돌려준다. */
    private String decide(UserEntity admin, String application, String action) {
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(
                new AuthUserPrincipal(admin.getId(), admin.getEmail(), "ADMIN", null, null, admin.getAuthVersion()), null, List.of()));
        try {
            return outcome(() -> reviews.decide(application, action.equals("REJECT") ? Map.of("action", action, "reason", "사유", "version", 0) : Map.of("action", action, "version", 0)));
        } finally { SecurityContextHolder.clearContext(); }
    }

    private static String outcome(Runnable action) {
        try { action.run(); return "OK"; }
        catch (ApiException e) { return e.errorCode().name(); }
    }

    private String status(String application) { return jdbc.queryForObject("SELECT status FROM mentor_application WHERE id = ?", String.class, application); }
}
