// 번들 앱(capacitor://localhost)은 백엔드와 출처가 달라 preflight를 거친다. 프런트가 보내는 헤더와 로컬 프로파일의 앱 출처가 허용되는지 검사한다.
package kr.timebar.diary.config;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean;
import org.springframework.core.io.ClassPathResource;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Properties;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class WebConfigTest {
    static class Registry extends CorsRegistry {
        Map<String, CorsConfiguration> configs() { return getCorsConfigurations(); }
    }

    @Test void allowsHeadersTheFrontendSends() {
        WebConfig config = new WebConfig();
        ReflectionTestUtils.setField(config, "allowedOrigins", List.of("capacitor://localhost"));
        Registry registry = new Registry();
        config.addCorsMappings(registry);
        List<String> sent = List.of("Authorization", "Content-Type", "Idempotency-Key");
        assertEquals(sent, registry.configs().get("/api/**").checkHeaders(sent));
    }

    @Test void chatLocalProfileAllowsTheIosApp() {
        assertTrue(chatLocalOrigins().contains("capacitor://localhost"));
    }

    @Test void chatLocalProfileAllowsTheAndroidApp() {
        assertTrue(chatLocalOrigins().contains("https://localhost"));
    }

    @Test void chatLocalProfileAllowsTheDesktopApp() {
        assertAllowsOnlyNamedOrigins(chatLocalOrigins());
    }

    @Test void defaultOriginsAllowTheDesktopApp() {
        assertAllowsOnlyNamedOrigins(origins("application.yml"));
    }

    // backend/.env로 복사하면 application.yml의 기본값 대신 이 줄이 쓰인다. Gradle은 이 파일의 변경을 몰라 --rerun으로 돌린다
    @Test void envExampleAllowsTheDesktopApp() throws IOException {
        Properties example = new Properties();
        try (var reader = Files.newBufferedReader(Path.of(".env.example"))) { example.load(reader); }
        assertAllowsOnlyNamedOrigins(List.of(example.getProperty("APP_CORS_ALLOWED_ORIGINS").split(",")));
    }

    /** 데스크톱 앱의 출처를 받고, file:// 화면의 null과 와일드카드는 받지 않는다. */
    private static void assertAllowsOnlyNamedOrigins(List<String> origins) {
        WebConfig config = new WebConfig();
        ReflectionTestUtils.setField(config, "allowedOrigins", origins);
        Registry registry = new Registry();
        config.addCorsMappings(registry);
        CorsConfiguration cors = registry.configs().get("/api/**");
        assertEquals("timebar://app", cors.checkOrigin("timebar://app"));
        assertNull(cors.checkOrigin("null"));
        assertFalse(origins.stream().anyMatch(origin -> origin.equals("null") || origin.contains("*")));
    }

    private static List<String> chatLocalOrigins() {
        return origins("application-chat-local.yml");
    }

    private static List<String> origins(String resource) {
        YamlPropertiesFactoryBean yaml = new YamlPropertiesFactoryBean();
        yaml.setResources(new ClassPathResource(resource));
        // application.yml은 ${APP_CORS_ALLOWED_ORIGINS:기본값}이다. 이 컴퓨터의 환경 변수에 기대지 않고 기본값을 본다
        String value = new MockEnvironment().resolvePlaceholders(yaml.getObject().getProperty("app.cors.allowed-origins"));
        return List.of(value.split(","));
    }
}
