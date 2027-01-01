// 프로필 PATCH가 바꾼 항목만 기준값과 비교해 저장하고, 어긋난 항목이 하나라도 있으면 아무것도 바꾸지 않는지 검증한다(DEC-340).
package kr.timebar.diary.operations;

import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.auth.UserRole;
import kr.timebar.diary.auth.UserStatus;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.when;

@SpringJUnitConfig(FeatureTestConfig.class)
class ProfileChangeTest {
    @Autowired SettingsService settings;
    @Autowired UserRepository users;
    @Autowired FeatureStore store;
    @Autowired JdbcTemplate jdbc;
    private String user;

    @BeforeEach void setup() {
        user = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users(id) VALUES (?)", user);
        when(users.findById(user)).thenReturn(Optional.of(new UserEntity(user + "@example.test", "옛 이름", "hash", UserRole.USER, UserStatus.ACTIVE)));
    }

    private Map<String, Object> change(Map<String, Object> changes, Map<String, Object> base) {
        var body = new LinkedHashMap<String, Object>(); body.put("changes", changes); body.put("base", base);
        return settings.changeProfile(user, body);
    }
    private String outcome(Map<String, Object> changes, Map<String, Object> base) {
        try { change(changes, base); return "OK"; } catch (ApiException e) { return e.errorCode().name(); }
    }
    private Optional<Map<String, Object>> stored() { return store.optional(user, FeatureType.SETTING, "profile"); }
    private static Object extra(Map<String, Object> profile, String key) { return ((Map<?, ?>) profile.get("extra")).get(key); }

    @Test void differentFieldsFromTwoDevicesBothRemain() {
        String zone = settings.profile(user).get("timeZone").toString();
        change(Map.of("nickname", " 새 이름 "), Map.of("nickname", "옛 이름"));
        var saved = change(Map.of("timeZone", "America/New_York"), Map.of("timeZone", zone));
        assertEquals("새 이름", saved.get("nickname"));
        assertEquals("America/New_York", saved.get("timeZone"));
        assertEquals(settings.profile(user), saved);
        // 하루 시작을 바꾸지 않으면 설정 기록을 만들지 않는다
        assertTrue(stored().isEmpty());
    }

    @Test void sameFieldChangedElsewhereIs409AndNothingChanges() {
        String zone = settings.profile(user).get("timeZone").toString();
        change(Map.of("nickname", "다른 기기"), Map.of("nickname", "옛 이름"));
        var before = settings.profile(user);
        assertEquals("CONFLICT", outcome(Map.of("nickname", "내 이름", "timeZone", "UTC", "dayStartHour", 4), Map.of("nickname", "옛 이름", "timeZone", zone, "dayStartHour", 0)));
        assertEquals(before, settings.profile(user));
        assertTrue(stored().isEmpty());
        // 비교가 검사보다 먼저다
        assertEquals("CONFLICT", outcome(Map.of("nickname", "내 이름", "dayStartHour", 7), Map.of("nickname", "옛 이름", "dayStartHour", 0)));
    }

    @Test void alreadyTheSameValuePasses() {
        change(Map.of("nickname", "새 이름", "dayStartHour", 4), Map.of("nickname", "옛 이름", "dayStartHour", 0));
        long version = (long) stored().orElseThrow().get("version");
        var saved = change(Map.of("nickname", "새 이름", "dayStartHour", 4), Map.of("nickname", "옛 이름", "dayStartHour", 0));
        assertEquals("새 이름", saved.get("nickname"));
        assertEquals(version, stored().orElseThrow().get("version"));
    }

    @Test void missingDayStartHourComparesAsZero() {
        assertEquals("CONFLICT", outcome(Map.of("dayStartHour", 3), Map.of("dayStartHour", 2)));
        assertEquals("OK", outcome(Map.of("dayStartHour", 0), Map.of("dayStartHour", 5)));
        assertTrue(stored().isEmpty());
        assertEquals(3, ((Number) extra(change(Map.of("dayStartHour", 3), Map.of("dayStartHour", 0)), "dayStartHour")).intValue());
    }

    @Test void onlyChangedFieldsAreChecked() {
        String zone = settings.profile(user).get("timeZone").toString();
        for (String nickname : List.of("가".repeat(81), "  ", "운영자 시발")) assertEquals("VALIDATION_FAILED", outcome(Map.of("nickname", nickname), Map.of("nickname", "옛 이름")), nickname);
        assertEquals("VALIDATION_FAILED", outcome(Map.of("timeZone", "Asia/Nowhere"), Map.of("timeZone", zone)));
        assertEquals("VALIDATION_FAILED", outcome(Map.of("dayStartHour", 7), Map.of("dayStartHour", 0)));
        assertEquals("VALIDATION_FAILED", outcome(Map.of("nickname", "새 이름", "dayStartHour", 7), Map.of("nickname", "옛 이름", "dayStartHour", 0)));
        assertEquals("옛 이름", settings.profile(user).get("nickname"));
        // 저장된 값과 같은 항목은 지금 규칙에 맞지 않아도 다른 항목의 저장을 막지 않는다
        String old = "나".repeat(90);
        users.findById(user).orElseThrow().changeProfile(old);
        assertEquals("UTC", change(Map.of("nickname", old, "timeZone", "UTC"), Map.of("nickname", old, "timeZone", zone)).get("timeZone"));
    }

    @Test void keepsIntroAndOtherStoredValues() {
        store.create(user, FeatureType.SETTING, "profile", Map.of("value", Map.of("intro", "소개", "dayStartHour", 2, "mode", "J")));
        var saved = change(Map.of("dayStartHour", 4), Map.of("dayStartHour", 2));
        assertEquals("소개", extra(saved, "intro"));
        assertEquals("J", extra(saved, "mode"));
        assertEquals(4, ((Number) extra(saved, "dayStartHour")).intValue());
        assertEquals("소개", extra(change(Map.of("nickname", "새 이름"), Map.of("nickname", "옛 이름")), "intro"));
        assertEquals(2L, stored().orElseThrow().get("version"));
    }

    @Test void rejectsUnknownMissingAndNullKeys() {
        var empty = new LinkedHashMap<String, Object>(); empty.put("nickname", null);
        assertEquals("VALIDATION_FAILED", outcome(Map.of("email", "a@b.c"), Map.of("email", "x@y.z")));
        assertEquals("VALIDATION_FAILED", outcome(Map.of("intro", "소개"), Map.of("intro", "")));
        assertEquals("VALIDATION_FAILED", outcome(Map.of("nickname", "새 이름"), Map.of()));
        assertEquals("VALIDATION_FAILED", outcome(Map.of("nickname", "새 이름"), Map.of("nickname", "옛 이름", "email", "a@b.c")));
        assertEquals("VALIDATION_FAILED", outcome(empty, Map.of("nickname", "옛 이름")));
        assertEquals("VALIDATION_FAILED", outcome(Map.of("nickname", "새 이름"), empty));
        assertEquals("VALIDATION_FAILED", outcome(Map.of(), Map.of()));
        assertEquals("VALIDATION_FAILED", outcome(null, Map.of()));
        assertEquals("VALIDATION_FAILED", outcome(Map.of("nickname", 1), Map.of("nickname", "옛 이름")));
        assertEquals("VALIDATION_FAILED", outcome(Map.of("dayStartHour", "4"), Map.of("dayStartHour", 0)));
        assertEquals("VALIDATION_FAILED", outcome(Map.of("dayStartHour", 1.5), Map.of("dayStartHour", 0)));
        assertEquals("옛 이름", settings.profile(user).get("nickname"));
    }

    @Test void putStillWorks() {
        var saved = settings.profile(user, new LinkedHashMap<>(Map.of("nickname", "새 이름", "timeZone", "UTC", "intro", "소개", "dayStartHour", 5)));
        assertEquals("새 이름", saved.get("nickname"));
        assertEquals("UTC", saved.get("timeZone"));
        assertEquals(Map.of("intro", "소개", "dayStartHour", 5), saved.get("extra"));
        // 보내지 않은 추가 정보는 저장값에서 빠진다
        assertEquals(Map.of("intro", "소개"), settings.profile(user, new LinkedHashMap<>(Map.of("nickname", "새 이름", "intro", "소개"))).get("extra"));
        assertEquals("UTC", settings.profile(user).get("timeZone"));
    }
}
