// 자동화 설정 검증(DEC-262): 규칙 넷의 켜기 값과 루틴 연속 놓침 횟수만 받고, 형식과 범위가 맞을 때만 저장한다.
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
class AutomationSettingsTest {
    @Autowired SettingsService settings;
    final String me = UUID.randomUUID().toString();

    private Map<String, Object> save(Object value) { return settings.save(me, "automation", new HashMap<>(Map.of("value", value))); }
    private void rejected(Object value) {
        assertEquals(ErrorCode.VALIDATION_FAILED, assertThrows(ApiException.class, () -> save(value), String.valueOf(value)).errorCode());
        assertEquals(0, settings.get(me, "automation").get("version"), "거절한 값은 저장하지 않는다");
    }

    @Test void savesOnlyKnownKeysAndKeepsPartialValues() {
        var first = save(Map.of("overdueTaskAlert", true));
        assertEquals(Map.of("overdueTaskAlert", true), first.get("value"));
        assertEquals(Map.of("overdueTaskAlert", true), settings.get(me, "automation").get("value"));
        var all = Map.of("routineStreakAlert", true, "routineStreakDays", 5, "overdueTaskAlert", false, "eventReviewAlert", true, "memoTodoAlert", false);
        settings.save(me, "automation", new HashMap<>(Map.of("value", all, "version", first.get("version"))));
        assertEquals(all, settings.get(me, "automation").get("value"));
    }

    @Test void rejectsUnknownKeyAndWrongTypes() {
        rejected(Map.of("weekly", true));
        rejected(List.of("routineStreakAlert"));
        for (String key : List.of("routineStreakAlert", "overdueTaskAlert", "eventReviewAlert", "memoTodoAlert")) {
            rejected(Map.of(key, "true"));
            rejected(Map.of(key, 1));
            rejected(Collections.singletonMap(key, null));
        }
    }

    @Test void streakDaysIsAnIntegerFromOneToFourteen() {
        for (Object days : List.of(0, 15, 2.5, "3")) rejected(Map.of("routineStreakDays", days));
        rejected(Collections.singletonMap("routineStreakDays", null));
        var one = save(Map.of("routineStreakDays", 1));
        settings.save(me, "automation", new HashMap<>(Map.of("value", Map.of("routineStreakDays", 14), "version", one.get("version"))));
        assertEquals(Map.of("routineStreakDays", 14), settings.get(me, "automation").get("value"));
    }

    @Test void secondSaveNeedsTheCurrentVersion() {
        var first = save(Map.of("memoTodoAlert", true));
        settings.save(me, "automation", new HashMap<>(Map.of("value", Map.of("memoTodoAlert", false), "version", first.get("version"))));
        var error = assertThrows(ApiException.class, () -> settings.save(me, "automation", new HashMap<>(Map.of("value", Map.of("memoTodoAlert", true), "version", first.get("version")))));
        assertEquals(ErrorCode.CONFLICT, error.errorCode());
        assertEquals(Map.of("memoTodoAlert", false), settings.get(me, "automation").get("value"));
    }
}
