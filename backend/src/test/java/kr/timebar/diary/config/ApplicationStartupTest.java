// 테스트 클래스가 포함된 classpath에서도 실제 서버 기동과 운영 빈 구성을 검증한다.
package kr.timebar.diary.config;

import com.zaxxer.hikari.HikariDataSource;
import io.micrometer.core.instrument.MeterRegistry;
import java.util.HashSet;
import java.util.Collections;
import java.time.LocalDate;
import java.time.Instant;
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
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.ObjectMapper;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.micrometer.metrics.autoconfigure.MetricsProperties;
import org.springframework.boot.actuate.endpoint.web.WebEndpointsSupplier;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.boot.test.context.FilteredClassLoader;
import org.springframework.boot.web.server.servlet.context.ServletWebServerApplicationContext;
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

    /** 스위치를 끈 서버는 키가 있든 없든 뜬다. */
    @Test
    void aTurnedOffServerStartsWithOrWithoutAKey() {
        for (String key : List.of("", "fake-short-key", "fake-test-only-two-factor-key-32-bytes")) {
            try (var context = start("--app.security.admin-2fa.enabled=false", "--app.security.admin-2fa.key=" + key)) { assertTrue(context.isActive()); }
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
            // 구간 설정이 바인딩되지 않으면 오류 없이 구간이 0개가 된다
            assertEquals(11, registry.find("http.server.requests").tag("uri", "/actuator/health").timer().takeSnapshot().histogramCounts().length);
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

    /** Spring Boot를 올리면 이름이 바뀐 설정을 조용히 무시한다. 우리가 쓰는 이름이 모두 살아 있는지 라이브러리의 설정 목록과 맞춰 본다. */
    @Test
    void everySettingNameIsStillKnown() throws Exception {
        var known = new HashSet<String>(); var maps = new HashSet<String>(); var deprecated = new HashSet<String>();
        for (var file : Collections.list(getClass().getClassLoader().getResources("META-INF/spring-configuration-metadata.json"))) {
            try (var in = file.openStream()) {
                for (var property : new ObjectMapper().readTree(in).path("properties")) {
                    String name = property.path("name").asString();
                    known.add(name);
                    if (property.path("type").asString("").startsWith("java.util.Map")) maps.add(name + ".");
                    if (property.has("deprecated") || property.has("deprecation")) deprecated.add(name);
                }
            }
        }
        for (String file : List.of("application.yml", "application-chat-local.yml")) {
            for (var source : new YamlPropertySourceLoader().load(file, new ClassPathResource(file))) {
                for (String name : ((EnumerablePropertySource<?>) source).getPropertyNames()) {
                    String plain = name.replaceAll("\\[.*", "");
                    if (plain.startsWith("app.")) continue;
                    assertFalse(deprecated.contains(plain), "이름이 바뀐 설정: " + plain);
                    assertTrue(known.contains(plain) || maps.stream().anyMatch(plain::startsWith), "모르는 설정: " + plain);
                }
            }
        }
    }

    /** 화면은 false인 값을 빼고 보내고 날짜를 글자로 읽는다. */
    @Test
    void jsonKeepsTheShapeTheScreensUse() throws Exception {
        try (var context = startWithRealManagementSettings()) {
            var mapper = context.getBean(ObjectMapper.class);
            assertFalse(mapper.isEnabled(DeserializationFeature.FAIL_ON_NULL_FOR_PRIMITIVES));
            assertEquals("\"2027-01-01T00:00:00Z\"", mapper.writeValueAsString(Instant.parse("2027-01-01T00:00:00Z")));
            assertEquals("\"2027-01-01\"", mapper.writeValueAsString(LocalDate.of(2027, 1, 1)));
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
                if (name.startsWith("spring.jackson.") || name.startsWith("management.metrics.") || name.startsWith("management.endpoints.") || name.startsWith("management.endpoint.")) {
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
