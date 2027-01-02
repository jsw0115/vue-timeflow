// 같은 이메일의 가입이 겹쳐도 늦은 쪽이 500이 아니라 409를 받는지 실제 SQL 트랜잭션으로 검증한다(IMP-072 (7)).
package kr.timebar.diary.auth;

import jakarta.persistence.EntityManagerFactory;
import kr.timebar.diary.auth.dto.SignupRequest;
import kr.timebar.diary.common.ApiExceptionHandler;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.security.AdminTwoFactorProperties;
import kr.timebar.diary.security.JwtProperties;
import kr.timebar.diary.security.JwtTokenProvider;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.http.MediaType;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.EnableTransactionManagement;

import javax.sql.DataSource;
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
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

@SpringJUnitConfig(SignupConcurrencyTest.Config.class)
@Timeout(60)
class SignupConcurrencyTest {
    /** 켜면 두 가입이 모두 이메일 확인을 지난 뒤에 저장한다. AuthService 생성자도 encode를 부르므로 시험 안에서만 켠다. */
    static volatile CyclicBarrier bothChecked;
    /** 저장할 비밀번호 해시. 열(255자)보다 길게 바꾸면 이메일이 아닌 제약에 걸린다. */
    static volatile String hash = "hash";

    @EnableTransactionManagement
    @EnableJpaRepositories(basePackageClasses = UserRepository.class)
    static class Config {
        @Bean DataSource dataSource() { return new DriverManagerDataSource("jdbc:h2:mem:signup_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000", "sa", ""); }
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource source) {
            var factory = new LocalContainerEntityManagerFactoryBean(); factory.setDataSource(source);
            factory.setPackagesToScan("kr.timebar.diary.auth"); factory.setJpaVendorAdapter(new HibernateJpaVendorAdapter());
            factory.setJpaPropertyMap(Map.of("hibernate.hbm2ddl.auto", "create-drop")); return factory;
        }
        @Bean JpaTransactionManager transactionManager(EntityManagerFactory factory) { return new JpaTransactionManager(factory); }
        @Bean AuthService auth(UserRepository users, RefreshTokenRepository tokens, LoginThrottleRepository throttles) {
            PasswordEncoder encoder = mock(PasswordEncoder.class);
            when(encoder.encode(any())).thenAnswer(call -> {
                if (bothChecked != null) bothChecked.await(10, TimeUnit.SECONDS);
                return hash;
            });
            var properties = new JwtProperties(); properties.setSecret("test-secret-at-least-32-bytes-long");
            return new AuthService(users, tokens, throttles, encoder, new PasswordPolicy(), new JwtTokenProvider(properties), mock(AdminTwoFactorProperties.class), mock(AdminTwoFactorStore.class), mock(LoginSessionStore.class), mock(AccountRecoveryStore.class));
        }
    }

    @Autowired AuthService auth;
    @Autowired UserRepository users;

    /** IMP-109 ③: users.email(255자)보다 긴 이메일은 500이 아니라 입력 오류다. */
    @Test void emailLongerThanTheColumnIsInputError() throws Exception {
        var mvc = MockMvcBuilders.standaloneSetup(new AuthController(auth, users, null, new SignupLimiter())).setControllerAdvice(new ApiExceptionHandler()).build();
        String email = "a".repeat(64) + "@" + ("b".repeat(63) + ".").repeat(3) + "com";
        String body = "{\"email\":\"" + email + "\",\"nickname\":\"홍길동\",\"password\":\"right-pass-1\",\"agreeTerms\":true,\"agreePrivacy\":true,\"over14\":true}";
        var response = mvc.perform(post("/api/auth/signup").contentType(MediaType.APPLICATION_JSON).content(body)).andReturn().getResponse();
        assertEquals(400, response.getStatus(), response.getContentAsString(StandardCharsets.UTF_8));
    }

    @Test void concurrentSignupsWithOneEmail() throws Exception {
        var mvc = MockMvcBuilders.standaloneSetup(new AuthController(auth, users, null, new SignupLimiter())).setControllerAdvice(new ApiExceptionHandler()).build();
        String body = "{\"email\":\"same@example.com\",\"nickname\":\"홍길동\",\"password\":\"right-pass-1\",\"agreeTerms\":true,\"agreePrivacy\":true,\"over14\":true}";
        Callable<String> signup = () -> {
            var response = mvc.perform(post("/api/auth/signup").contentType(MediaType.APPLICATION_JSON).content(body)).andReturn().getResponse();
            return response.getStatus() + " " + response.getContentAsString(StandardCharsets.UTF_8);
        };
        bothChecked = new CyclicBarrier(2);
        var pool = Executors.newFixedThreadPool(2);
        try {
            var replies = new ArrayList<String>();
            for (var reply : pool.invokeAll(List.of(signup, signup))) replies.add(reply.get());
            replies.sort(null);
            assertTrue(replies.get(0).startsWith("201 "), replies.toString());
            assertTrue(replies.get(1).startsWith("409 ") && replies.get(1).contains(ErrorCode.DUPLICATE_EMAIL.defaultMessage()), replies.toString());
            assertEquals(1, users.findAll().stream().filter(user -> user.getEmail().equals("same@example.com")).count());
        } finally {
            bothChecked = null;
            pool.shutdownNow();
        }
    }

    @Test void otherConstraintFailuresAreNotCalledDuplicateEmail() {
        // 해시 열은 255자라 더 긴 값은 이메일 유일 키가 아닌 제약에 걸린다
        String email = "long-hash@example.com";
        var request = new SignupRequest(email, "홍길동", "right-pass-1", true, true, true);
        hash = "h".repeat(256);
        try {
            assertThrows(DataIntegrityViolationException.class, () -> auth.signup(request));
        } finally {
            hash = "hash";
        }
        assertFalse(users.existsByEmail(email));
    }

    @Test void nicknameIsLimitedToEightyCharacters() throws Exception {
        var mvc = MockMvcBuilders.standaloneSetup(new AuthController(auth, users, null, new SignupLimiter())).setControllerAdvice(new ApiExceptionHandler()).build();
        String body = "{\"email\":\"%s\",\"nickname\":\"%s\",\"password\":\"right-pass-1\",\"agreeTerms\":true,\"agreePrivacy\":true,\"over14\":true}";
        var tooLong = mvc.perform(post("/api/auth/signup").contentType(MediaType.APPLICATION_JSON).content(body.formatted("nick81@example.com", "가".repeat(81)))).andReturn().getResponse();
        assertEquals(400, tooLong.getStatus());
        assertTrue(tooLong.getContentAsString(StandardCharsets.UTF_8).contains("닉네임은 최대 80자입니다."), tooLong.getContentAsString(StandardCharsets.UTF_8));
        assertFalse(users.existsByEmail("nick81@example.com"));
        // 앞뒤 공백은 저장 전에 지우므로 세지 않는다
        var padded = mvc.perform(post("/api/auth/signup").contentType(MediaType.APPLICATION_JSON).content(body.formatted("nick80@example.com", "  " + "가".repeat(80) + "  "))).andReturn().getResponse();
        assertEquals(201, padded.getStatus());
        assertEquals("가".repeat(80), users.findAll().stream().filter(user -> user.getEmail().equals("nick80@example.com")).findFirst().orElseThrow().getNickname());
    }
}
