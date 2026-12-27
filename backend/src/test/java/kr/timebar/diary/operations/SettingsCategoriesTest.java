// 카테고리 설정(FD-72): categories 구역은 정해진 모양만 받고 계정별로 저장된다.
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
class SettingsCategoriesTest {
    @Autowired SettingsService settings;

    private static Map<String, Object> item(String id, String label, Object color, Object subs) {
        var item = new HashMap<String, Object>();
        item.put("id", id); item.put("label", label); item.put("color", color); item.put("subs", subs);
        return item;
    }

    private static Map<String, Object> value(Object... items) { return Map.of("items", List.of(items)); }

    private Map<String, Object> save(String user, Object value, Object version) {
        var body = new HashMap<String, Object>(Map.of("value", value));
        if (version != null) body.put("version", version);
        return settings.save(user, "categories", body);
    }

    private ErrorCode refusal(String user, Object value, Object version) {
        return assertThrows(ApiException.class, () -> save(user, value, version), String.valueOf(value)).errorCode();
    }

    @Test void savesPerAccount() {
        String me = UUID.randomUUID().toString(), other = UUID.randomUUID().toString();
        var first = value(item("a", "업무", "slate", List.of("회의")), item("b", "가".repeat(60), "teal", List.of()));
        var saved = save(me, first, null);
        assertEquals(first, saved.get("value"));
        assertEquals(value(), save(me, value(), saved.get("version")).get("value"));
        assertEquals(0, ((Number) settings.get(other, "categories").get("version")).intValue());
    }

    @Test void doesNotOverwriteWithoutTheCurrentVersion() {
        String me = UUID.randomUUID().toString();
        var version = save(me, value(item("a", "업무", "slate", List.of())), null).get("version");
        save(me, value(item("a", "일", "slate", List.of())), version);
        assertEquals(ErrorCode.CONFLICT, refusal(me, value(), version));
        assertEquals(ErrorCode.CONFLICT, refusal(me, value(), null));
    }

    @Test void rejectsBadShapes() {
        String me = UUID.randomUUID().toString();
        var many = new ArrayList<>(); for (int i = 0; i < 31; i++) many.add(item("i" + i, "이름" + i, "sage", List.of()));
        var manySubs = new ArrayList<String>(); for (int i = 0; i < 21; i++) manySubs.add("하위" + i);
        var extra = item("a", "업무", "slate", List.of()); extra.put("icon", "x");
        var good = item("a", "업무", "slate", List.of());
        for (Object bad : List.of(
                List.of(), Map.of(), Map.of("items", "x"), Map.of("items", List.of(), "more", 1),
                Map.of("items", many), value("업무"), value(extra),
                value(item(null, "업무", "slate", List.of())),
                value(item("a b", "업무", "slate", List.of())),
                value(item("a", null, "slate", List.of())),
                value(item("a", "  ", "slate", List.of())),
                value(item("a", " 업무", "slate", List.of())),
                value(item("a", "가".repeat(61), "slate", List.of())),
                value(item("a", "업무", null, List.of())),
                value(item("a", "업무", "#c25b82", List.of())),
                value(item("a", "업무", "slate", null)),
                value(item("a", "업무", "slate", "회의")),
                value(item("a", "업무", "slate", manySubs)),
                value(item("a", "업무", "slate", List.of(""))),
                value(item("a", "업무", "slate", List.of("가".repeat(61)))),
                value(item("a", "업무", "slate", List.of("회의", "회의"))),
                value(good, item("b", "업무", "sage", List.of())),
                value(good, item("a", "공부", "sage", List.of()))))
            assertEquals(ErrorCode.VALIDATION_FAILED, refusal(me, bad, null), bad.toString());
        assertEquals(0, ((Number) settings.get(me, "categories").get("version")).intValue());
    }
}
