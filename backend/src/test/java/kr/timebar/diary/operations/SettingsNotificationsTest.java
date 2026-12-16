// 알림 설정 검증(PR-09): notifications.routineReminders는 true·false만 받는다.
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
class SettingsNotificationsTest {
    @Autowired SettingsService settings;

    @Test void routineRemindersAcceptsOnlyBooleans() {
        String me = UUID.randomUUID().toString();
        var error = assertThrows(ApiException.class, () -> settings.save(me, "notifications", new HashMap<>(Map.of("value", Map.of("routineReminders", "yes")))));
        assertEquals(ErrorCode.VALIDATION_FAILED, error.errorCode());
        assertEquals("루틴 알림 켜기 값은 true 또는 false입니다.", error.getMessage());
        var saved = settings.save(me, "notifications", new HashMap<>(Map.of("value", Map.of("routineReminders", false))));
        assertEquals(false, ((Map<?, ?>) saved.get("value")).get("routineReminders"));
        var again = settings.save(me, "notifications", new HashMap<>(Map.of("value", Map.of("routineReminders", true), "version", saved.get("version"))));
        assertEquals(true, ((Map<?, ?>) again.get("value")).get("routineReminders"));
    }
}
