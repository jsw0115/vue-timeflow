// 사용자 유형별 첫 화면(설계 18): start·dashboard 설정 구역은 정해진 값만 받고 계정에 저장된다.
package kr.timebar.diary.operations;

import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.feature.FeatureTestConfig;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

@SpringJUnitConfig(FeatureTestConfig.class)
class SettingsStartTest {
    @Autowired SettingsService settings;

    @Test void savesPersonaMenuAndLayout() {
        String me = UUID.randomUUID().toString();
        var start = Map.of("persona", "job-seeker", "menu", List.of("/", "/planner", "/tasks", "/career"), "expandAll", false);
        var saved = settings.save(me, "start", new HashMap<>(Map.of("value", start)));
        assertEquals(start, saved.get("value"));
        var again = settings.save(me, "start", new HashMap<>(Map.of("value", Map.of("persona", "records", "menu", List.of("/diary")), "version", saved.get("version"))));
        assertEquals("records", ((Map<?, ?>) again.get("value")).get("persona"));
        var layout = Map.of("layout", List.of(Map.of("id", "career", "size", "md", "visible", true), Map.of("id", "dday", "size", "sm", "visible", false)));
        assertEquals(layout, settings.save(me, "dashboard", new HashMap<>(Map.of("value", layout))).get("value"));
    }

    /** IMP-109 ④: 값이 null이면 500이 아니라 입력 오류다. */
    @Test void rejectsNullSizeAndVisibility() {
        String me = UUID.randomUUID().toString();
        var widget = new HashMap<String, Object>(Map.of("id", "career", "visible", true)); widget.put("size", null);
        var privacy = new HashMap<String, Object>(); privacy.put("portfolioVisibility", null);
        for (var bad : List.of(Map.entry("dashboard", (Object) Map.of("layout", List.of(widget))), Map.entry("work-privacy", (Object) privacy))) {
            var error = assertThrows(ApiException.class, () -> settings.save(me, bad.getKey(), new HashMap<>(Map.of("value", bad.getValue()))), bad.getKey());
            assertEquals(ErrorCode.VALIDATION_FAILED, error.errorCode(), bad.getKey());
        }
    }

    @Test void rejectsUnknownValues() {
        String me = UUID.randomUUID().toString();
        var eleven = new ArrayList<String>(); for (int i = 0; i < 11; i++) eleven.add("/m" + i);
        for (Map<String, Object> bad : List.<Map<String, Object>>of(
                Map.of("persona", "recruiter"),
                Map.of("menu", eleven),
                Map.of("menu", List.of("https://example.com")),
                Map.of("expandAll", "yes"),
                Map.of("other", 1))) {
            var error = assertThrows(ApiException.class, () -> settings.save(me, "start", new HashMap<>(Map.of("value", bad))));
            assertEquals(ErrorCode.VALIDATION_FAILED, error.errorCode(), bad.toString());
        }
        for (Object bad : List.of(Map.of("layout", "x"), Map.of("layout", List.of(Map.of("id", "a b", "size", "md", "visible", true))), Map.of("layout", List.of(Map.of("id", "career", "size", "xl", "visible", true))))) {
            var error = assertThrows(ApiException.class, () -> settings.save(me, "dashboard", new HashMap<>(Map.of("value", bad))));
            assertEquals(ErrorCode.VALIDATION_FAILED, error.errorCode());
        }
    }
}
