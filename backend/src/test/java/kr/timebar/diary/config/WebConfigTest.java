// 번들 앱(capacitor://localhost)은 백엔드와 출처가 달라 preflight를 거친다. 프런트가 보내는 헤더와 로컬 프로파일의 앱 출처가 허용되는지 검사한다.
package kr.timebar.diary.config;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean;
import org.springframework.core.io.ClassPathResource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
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

    private static List<String> chatLocalOrigins() {
        YamlPropertiesFactoryBean yaml = new YamlPropertiesFactoryBean();
        yaml.setResources(new ClassPathResource("application-chat-local.yml"));
        return List.of(yaml.getObject().getProperty("app.cors.allowed-origins").split(","));
    }
}
