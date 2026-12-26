// 테스트 클래스가 포함된 classpath에서도 실제 서버 기동과 운영 빈 구성을 검증한다.
package kr.timebar.diary.config;

import com.zaxxer.hikari.HikariDataSource;
import io.micrometer.core.instrument.MeterRegistry;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import javax.sql.DataSource;
import kr.timebar.diary.TimebarDiaryApplication;
import kr.timebar.diary.operations.RequestMetrics;
import org.junit.jupiter.api.Test;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.actuate.autoconfigure.metrics.MetricsProperties;
import org.springframework.boot.actuate.endpoint.web.WebEndpointsSupplier;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.boot.test.context.FilteredClassLoader;
import org.springframework.boot.web.servlet.context.ServletWebServerApplicationContext;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.ClassPathScanningCandidateComponentProvider;
import org.springframework.core.env.EnumerablePropertySource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.DefaultResourceLoader;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ApplicationStartupTest {
    @Test
    void ordinaryRuntimeScanIgnoresTestConfigurationsWithoutBootTestDependencies() throws Exception {
        try (var classLoader = new FilteredClassLoader("org.springframework.boot.test")) {
            var scanner = new ClassPathScanningCandidateComponentProvider(true);
            scanner.setResourceLoader(new DefaultResourceLoader(classLoader));
            var candidates = scanner.findCandidateComponents(TimebarDiaryApplication.class.getPackageName())
                    .stream().map(candidate -> candidate.getBeanClassName()).toList();
            assertTrue(candidates.contains(JpaConfig.class.getName()));
            assertFalse(candidates.contains("kr.timebar.diary.feature.FeatureTestConfig"));
            assertFalse(candidates.contains("kr.timebar.diary.planner.PlannerPersistenceTest$Config"));
        }
    }

    @Test
    void applicationStartsWithoutDiscoveringTestConfigurations() throws Exception {
        try (var context = start("--app.security.admin-2fa.enabled=false")) {
            assertFalse(context.containsBean("featureTestConfig"));
            assertFalse(context.containsBean("plannerPersistenceTest.Config"));
            assertEquals(1, context.getBeansOfType(DataSource.class).size());
            assertInstanceOf(HikariDataSource.class, context.getBean(DataSource.class));
            int port = ((ServletWebServerApplicationContext) context).getWebServer().getPort();
            var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/actuator/health"))
                    .GET().build();
            var response = HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString());
            assertEquals(200, response.statusCode());
            assertTrue(response.body().contains("\"status\":\"UP\""));
        }
    }

    /** 설정을 빠뜨리면 켜진 것이다. 키가 없거나 짧으면 뜨지 않는다. */
    @Test
    void aMissingOrShortTwoFactorKeyStopsTheServerUnlessItIsTurnedOff() {
        for (String[] settings : new String[][]{{}, {"--app.security.admin-2fa.enabled=true", "--app.security.admin-2fa.key="}, {"--app.security.admin-2fa.key=fake-short-key"}}) {
            Throwable cause = assertThrows(Exception.class, () -> start(settings).close());
            while (cause.getCause() != null) cause = cause.getCause();
            assertInstanceOf(IllegalStateException.class, cause);
            assertTrue(cause.getMessage().contains("ADMIN_2FA_KEY"), cause.getMessage());
        }
    }

    @Test
    void realRequestsAreCounted() throws Exception {
        try (var context = startWithRealManagementSettings()) {
            var registry = context.getBean(MeterRegistry.class);
            var client = HttpClient.newHttpClient();
            String base = "http://127.0.0.1:" + ((ServletWebServerApplicationContext) context).getWebServer().getPort();
            long before = requestCount(registry);
            client.send(HttpRequest.newBuilder(URI.create(base + "/actuator/health")).build(), HttpResponse.BodyHandlers.discarding());
            for (int i = 0; i < 2; i++) {
                var response = client.send(HttpRequest.newBuilder(URI.create(base + "/api/admin/monitoring")).build(), HttpResponse.BodyHandlers.discarding());
                assertEquals(401, response.statusCode());
            }
            // 타이머는 응답을 보낸 뒤에 적힐 수 있다. 상태 확인까지 적힌 것을 보고 세야 '빼는지'를 확인할 수 있다
            long deadline = System.nanoTime() + Duration.ofSeconds(5).toNanos();
            while ((registry.find("http.server.requests").tag("uri", "/actuator/health").timer() == null || requestCount(registry) < before + 2)
                    && System.nanoTime() < deadline) Thread.sleep(20);
            assertNotNull(registry.find("http.server.requests").tag("uri", "/actuator/health").timer());
            assertEquals(before + 2, requestCount(registry));
        }
    }

    /** 점이 든 맵 키는 대괄호로 적어야 바인딩된다. 안 되면 요청 최댓값의 기간이 기본값으로 남는다. */
    @Test
    void theRequestMaxExpiryIsTwentyMinutes() throws Exception {
        try (var context = startWithRealManagementSettings()) {
            var expiry = context.getBean(MetricsProperties.class).getDistribution().getExpiry();
            assertEquals(Duration.ofMinutes(20), expiry.get("http.server.requests"), expiry.toString());
        }
    }

    @Test
    void onlyHealthAndInfoAreExposed() throws Exception {
        try (var context = startWithRealManagementSettings()) {
            var ids = context.getBean(WebEndpointsSupplier.class).getEndpoints().stream()
                    .map(endpoint -> endpoint.getEndpointId().toString()).collect(Collectors.toSet());
            assertEquals(Set.of("health", "info"), ids);
        }
    }

    /** 상한을 넘은 경로는 세지 않으므로 API 경로가 늘어도 상한 안에 있어야 한다. */
    @Test
    void everyRouteFitsTheUriTagLimit() throws Exception {
        try (var context = startWithRealManagementSettings()) {
            long routes = context.getBean("requestMappingHandlerMapping", RequestMappingHandlerMapping.class)
                    .getHandlerMethods().keySet().stream().flatMap(mapping -> mapping.getPatternValues().stream()).distinct().count();
            int limit = context.getBean(MetricsProperties.class).getWeb().getServer().getMaxUriTags();
            assertTrue(routes < limit, routes + " routes, limit " + limit);
        }
    }

    private static long requestCount(MeterRegistry registry) {
        return ((Number) RequestMetrics.read(registry).get("count")).longValue();
    }

    /** start()는 application.yml을 읽지 않으므로 실제 파일의 management 설정을 그대로 넘긴다. */
    private static ConfigurableApplicationContext startWithRealManagementSettings() throws IOException {
        var settings = new ArrayList<>(List.of("--app.security.admin-2fa.enabled=false"));
        for (var source : new YamlPropertySourceLoader().load("application", new ClassPathResource("application.yml"))) {
            var properties = (EnumerablePropertySource<?>) source;
            for (String name : properties.getPropertyNames()) {
                if (name.startsWith("management.metrics.") || name.startsWith("management.endpoints.") || name.startsWith("management.endpoint.")) {
                    settings.add("--" + name + "=" + properties.getProperty(name));
                }
            }
        }
        return start(settings.toArray(String[]::new));
    }

    private static ConfigurableApplicationContext start(String... settings) {
        var arguments = new ArrayList<>(List.of(
                "--spring.config.location=optional:classpath:/startup-isolation-test.yml",
                "--spring.datasource.driver-class-name=org.h2.Driver",
                "--spring.datasource.url=jdbc:h2:mem:startup_" + UUID.randomUUID() + ";MODE=MySQL",
                "--spring.datasource.username=sa",
                "--spring.datasource.password=",
                "--spring.jpa.hibernate.ddl-auto=create-drop",
                "--spring.flyway.enabled=false",
                "--spring.main.allow-bean-definition-overriding=false",
                "--app.chat.enabled=false",
                "--app.holidays.refresh=false",
                "--app.security.jwt.secret=startup-regression-test-secret-32-bytes",
                "--management.health.redis.enabled=false",
                "--server.address=127.0.0.1",
                "--server.port=0"));
        arguments.addAll(List.of(settings));
        return new SpringApplication(TimebarDiaryApplication.class).run(arguments.toArray(String[]::new));
    }
}
