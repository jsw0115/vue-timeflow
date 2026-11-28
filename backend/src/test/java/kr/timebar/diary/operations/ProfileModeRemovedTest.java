// 하루 모드(J·P·B)를 없앤 뒤(설계 12 DEC-01): 예전 앱이 프로필에 mode를 보내도 실패하지 않고, 저장하지도 않는다.
package kr.timebar.diary.operations;

import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.auth.UserRole;
import kr.timebar.diary.auth.UserStatus;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

@SpringJUnitConfig(FeatureTestConfig.class)
class ProfileModeRemovedTest {
    @Autowired SettingsService settings;
    @Autowired UserRepository users;
    @Autowired FeatureStore store;
    @Autowired JdbcTemplate jdbc;

    @Test void oldModeIsAcceptedButNotStoredAndOldValueDisappears() {
        String user = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users(id) VALUES (?)", user);
        var account = new UserEntity(user + "@example.test", "점검", "hash", UserRole.USER, UserStatus.ACTIVE);
        when(users.findById(user)).thenReturn(Optional.of(account));
        // 하루 모드를 쓰던 때 저장된 값
        store.create(user, FeatureType.SETTING, "profile", Map.of("value", Map.of("intro", "소개", "mode", "J")));
        assertEquals("J", ((Map<?, ?>) settings.profile(user).get("extra")).get("mode"));

        for (Object mode : List.of("P", "X")) {
            var saved = settings.profile(user, new LinkedHashMap<>(Map.of("nickname", "점검", "intro", "소개", "mode", mode)));
            var extra = (Map<?, ?>) saved.get("extra");
            assertEquals("소개", extra.get("intro"));
            assertFalse(extra.containsKey("mode"));
        }
    }
}
