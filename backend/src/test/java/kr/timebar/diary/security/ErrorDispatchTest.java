// 컨트롤러에 닿기 전의 오류가 401로 가려지지 않고 원래 상태 코드로 나가는지 실제 서블릿 컨테이너로 검증한다(IMP-051).
package kr.timebar.diary.security;

import kr.timebar.diary.auth.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.data.jpa.autoconfigure.DataJpaRepositoriesAutoConfiguration;
import org.springframework.boot.data.redis.autoconfigure.DataRedisAutoConfiguration;
import org.springframework.boot.data.redis.autoconfigure.DataRedisRepositoriesAutoConfiguration;
import org.springframework.boot.flyway.autoconfigure.FlywayAutoConfiguration;
import org.springframework.boot.jdbc.autoconfigure.DataSourceAutoConfiguration;
import org.springframework.boot.hibernate.autoconfigure.HibernateJpaAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.core.env.Environment;
import org.springframework.dao.DataAccessResourceFailureException;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** MockMvc는 서블릿 ERROR 디스패치를 다시 돌리지 않아, 실제 포트를 열고 요청한다. DB와 Redis는 띄우지 않는다. */
@SpringBootTest(classes = ErrorDispatchTest.App.class, webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ErrorDispatchTest {
    @Configuration(proxyBeanMethods = false)
    @EnableAutoConfiguration(exclude = {DataSourceAutoConfiguration.class, HibernateJpaAutoConfiguration.class, DataJpaRepositoriesAutoConfiguration.class,
            FlywayAutoConfiguration.class, DataRedisAutoConfiguration.class, DataRedisRepositoriesAutoConfiguration.class})
    @Import(SecurityConfig.class)
    static class App {
        @Bean JwtTokenProvider jwtTokenProvider() {
            var properties = new JwtProperties(); properties.setSecret("test-secret-at-least-32-bytes-long");
            return new JwtTokenProvider(properties);
        }
        @Bean UserRepository users() { return mock(UserRepository.class); }
        @Bean kr.timebar.diary.auth.RefreshTokenRepository refreshTokens() { return mock(kr.timebar.diary.auth.RefreshTokenRepository.class); }
    }

    @LocalServerPort int port;
    @Autowired Environment environment;
    @Autowired UserRepository users;
    @Autowired JwtTokenProvider tokens;

    private HttpResponse<String> get(String path) throws Exception { return get(path, null); }

    private HttpResponse<String> get(String path, String token) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path));
        if (token != null) request.header("Authorization", "Bearer " + token);
        return HttpClient.newHttpClient().send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    /** 401로 답하면 화면이 토큰을 갱신하려다 로그아웃한다. 토큰 문제가 아닌 실패는 500이어야 한다. */
    @Test void aDatabaseFailureWhileCheckingATokenIsNotAnAuthenticationError() throws Exception {
        when(users.findById("broken-db")).thenThrow(new DataAccessResourceFailureException("db-secret-host unreachable"));
        var response = get("/api/tasks", tokens.createAccessToken("broken-db", "a@example.test", "USER", 0));
        assertEquals(500, response.statusCode());
        assertFalse(response.body().contains("db-secret-host"), response.body());
        assertEquals(401, get("/api/tasks", "not-a-token").statusCode(), "깨진 토큰은 그대로 401");
    }

    @Test void requestRejectedBeforeTheControllerKeepsItsStatusAndHidesDetails() throws Exception {
        var response = get("/api/tasks;x=1"); // 방화벽이 세미콜론이 든 경로를 400으로 거절한다
        assertEquals(400, response.statusCode());
        for (String hidden : new String[]{"trace", "exception", "\"message\"", "kr.timebar", "RequestRejected"}) {
            assertFalse(response.body().contains(hidden), () -> hidden + " in " + response.body());
        }
    }

    @Test void theErrorPathAndProtectedApisStayClosed() throws Exception {
        assertEquals(401, get("/error").statusCode());
        assertEquals(401, get("/api/tasks").statusCode());
    }

    /** bootRun의 devtools는 오류 본문에 stack trace를 싣는 것이 기본값이라 설정에 직접 적어 둔다. */
    @Test void errorDetailsAreTurnedOffExplicitly() {
        for (String name : new String[]{"spring.web.error.include-message", "spring.web.error.include-stacktrace", "spring.web.error.include-binding-errors"}) {
            assertEquals("never", environment.getProperty(name), name);
        }
    }

    /** 이 앱은 관리자 서비스가 없어 키 없이 뜬다. 값은 개발자의 환경에 따라 달라, 설정에 두 칸이 이어져 있는지만 본다. */
    @Test void theTwoFactorSwitchAndKeyAreWired() {
        for (String name : new String[]{"app.security.admin-2fa.enabled", "app.security.admin-2fa.key"}) assertTrue(environment.containsProperty(name), name);
    }
}
