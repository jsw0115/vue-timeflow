// 겹친 선배 인증 신청과 탈퇴 신청을 실제 JPA 행 잠금(H2)으로 검증한다.
package kr.timebar.diary.mentor;

import jakarta.persistence.EntityManagerFactory;
import kr.timebar.diary.auth.*;
import kr.timebar.diary.common.ApiException;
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
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import org.springframework.transaction.support.TransactionTemplate;

import javax.sql.DataSource;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;

/**
 * 한 트랜잭션이 계정 행을 잡고 커밋을 미루는 사이에 신청을 시작한다.
 * 신청이 잠금 없이 읽으면 커밋 전의 값을 보고 저장한다. 표에 유일 제약이 없어 계정 행 잠금이 유일한 보호다.
 */
@SpringJUnitConfig(MentorApplicationConcurrencyTest.Config.class)
@Timeout(60)
class MentorApplicationConcurrencyTest {
    @EnableTransactionManagement
    @EnableJpaRepositories(basePackageClasses = UserRepository.class)
    static class Config {
        @Bean DataSource dataSource() { return new DriverManagerDataSource("jdbc:h2:mem:mentor_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000", "sa", ""); }
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource source) {
            var factory = new LocalContainerEntityManagerFactoryBean(); factory.setDataSource(source);
            factory.setPackagesToScan("kr.timebar.diary.auth"); factory.setJpaVendorAdapter(new HibernateJpaVendorAdapter());
            factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto", "create-drop")); return factory;
        }
        @Bean JpaTransactionManager transactionManager(EntityManagerFactory factory) { return new JpaTransactionManager(factory); }
        @Bean JdbcTemplate jdbc(DataSource source, EntityManagerFactory schemaFirst) {
            new ResourceDatabasePopulator(new ClassPathResource("db/workspace/V18__mentor_verification.sql"), new ClassPathResource("db/workspace/V21__mentor_content.sql"), new ClassPathResource("db/workspace/V24__mentor_temp_hide.sql")).execute(source);
            return new JdbcTemplate(source);
        }
        @Bean UserRoleStore roles(JdbcTemplate jdbc) { return new UserRoleStore(jdbc); }
        @Bean MentorStore mentors(JdbcTemplate jdbc, UserRoleStore roles) { return new MentorStore(jdbc, roles); }
        @Bean MentorApplicationService applications(UserRepository users, MentorStore mentors, JdbcTemplate jdbc) { return new MentorApplicationService(users, mentors, jdbc); }
    }

    @Autowired MentorApplicationService applications;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;
    @Autowired PlatformTransactionManager transactionManager;

    @Test void overlappingApplicationsLeaveOnePending() throws Exception {
        String user = account();
        var pool = Executors.newFixedThreadPool(3);
        try {
            var waiting = new TransactionTemplate(transactionManager).execute(status -> {
                assertEquals("OK", apply(user)); // 계정 행을 잠근 채 커밋을 미룬다
                var started = new ArrayList<Future<String>>();
                for (int i = 0; i < 3; i++) started.add(pool.submit(() -> apply(user)));
                awaitBlocked(3);
                return started;
            });
            for (var other : waiting) assertEquals("CONFLICT", other.get(20, TimeUnit.SECONDS));
        } finally { pool.shutdownNow(); }
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM mentor_application WHERE user_id = ? AND status = 'PENDING'", Integer.class, user));
        assertEquals(1, evidence(user));
    }

    @Test void withdrawalCommittedWhileApplyingIsForbidden() throws Exception {
        String user = account();
        var pool = Executors.newSingleThreadExecutor();
        try {
            Future<String> waiting = new TransactionTemplate(transactionManager).execute(status -> {
                users.findByIdForUpdate(user).orElseThrow().requestWithdrawal();
                users.flush();
                var started = pool.submit(() -> apply(user));
                awaitBlocked(1);
                return started;
            });
            assertEquals("FORBIDDEN", waiting.get(20, TimeUnit.SECONDS));
        } finally { pool.shutdownNow(); }
        assertEquals(0, evidence(user));
    }

    private String account() {
        return users.save(new UserEntity(UUID.randomUUID() + "@example.test", "선배", "hash", UserRole.USER, UserStatus.ACTIVE)).getId();
    }

    private String apply(String user) {
        try {
            applications.apply(user, "회사", "개발", "4~6년", true, List.of(new MentorApplicationService.Upload("a.pdf", "%PDF-1.4".getBytes())));
            return "OK";
        } catch (ApiException e) { return e.errorCode().name(); }
    }

    private int evidence(String user) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM mentor_evidence WHERE application_id IN (SELECT id FROM mentor_application WHERE user_id = ?)", Integer.class, user);
    }

    /** 겹친 요청이 모두 행 잠금을 기다릴 때까지 본다. 기다리지 않으면 겹침이 만들어지지 않은 것이라 실패한다. */
    private void awaitBlocked(int sessions) {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
        int blocked;
        while ((blocked = jdbc.queryForObject("SELECT COUNT(*) FROM information_schema.sessions WHERE blocker_id IS NOT NULL", Integer.class)) != sessions) {
            if (System.nanoTime() > deadline) fail("행 잠금을 기다리는 세션이 " + sessions + "개여야 하는데 " + blocked + "개다");
            try { Thread.sleep(10); } catch (InterruptedException e) { throw new IllegalStateException(e); }
        }
    }
}
