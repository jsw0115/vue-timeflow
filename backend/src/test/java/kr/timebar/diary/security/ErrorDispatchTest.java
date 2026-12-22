// 컨트롤러에 닿기 전의 오류가 401로 가려지지 않고 원래 상태 코드로 나가는지 실제 서블릿 컨테이너로 검증한다(IMP-051).
package kr.timebar.diary.security;

import kr.timebar.diary.auth.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.autoconfigure.data.jpa.JpaRepositoriesAutoConfiguration;
import org.springframework.boot.autoconfigure.data.redis.RedisAutoConfiguration;
import org.springframework.boot.autoconfigure.data.redis.RedisRepositoriesAutoConfiguration;
import org.springframework.boot.autoconfigure.flyway.FlywayAutoConfiguration;
import org.springframework.boot.autoconfigure.jdbc.DataSourceAutoConfiguration;
import org.springframework.boot.autoconfigure.orm.jpa.HibernateJpaAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.core.env.Environment;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;

/** MockMvc는 서블릿 ERROR 디스패치를 다시 돌리지 않아, 실제 포트를 열고 요청한다. DB와 Redis는 띄우지 않는다. */
@SpringBootTest(classes = ErrorDispatchTest.App.class, webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ErrorDispatchTest {
    @Configuration(proxyBeanMethods = false)
    @EnableAutoConfiguration(exclude = {DataSourceAutoConfiguration.class, HibernateJpaAutoConfiguration.class, JpaRepositoriesAutoConfiguration.class,
            FlywayAutoConfiguration.class, RedisAutoConfiguration.class, RedisRepositoriesAutoConfiguration.class})
    @Import(SecurityConfig.class)
    static class App {
        @Bean JwtTokenProvider jwtTokenProvider() {
            var properties = new JwtProperties(); properties.setSecret("test-secret-at-least-32-bytes-long");
            return new JwtTokenProvider(properties);
        }
        @Bean UserRepository users() { return mock(UserRepository.class); }
    }

    @LocalServerPort int port;
    @Autowired Environment environment;

    private HttpResponse<String> get(String path) throws Exception {
        return HttpClient.newHttpClient().send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path)).build(), HttpResponse.BodyHandlers.ofString());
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
        for (String name : new String[]{"server.error.include-message", "server.error.include-stacktrace", "server.error.include-binding-errors"}) {
            assertEquals("never", environment.getProperty(name), name);
        }
    }
}
