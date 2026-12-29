// 버그 제보에 함께 보내는 화면·앱·기기 정보의 허용 유형과 형식을 검증한다.
package kr.timebar.diary.feature;

import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import org.junit.jupiter.api.Test;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;

class TicketInputTest {
    private static final Map<String, Object> INFO = Map.of("screen", "/tasks/:id", "appVersion", "0.1.0", "platform", "web", "viewport", "390x844", "userAgent", "Mozilla/5.0 (Test)");

    @Test void bugReportKeepsTheFiveFields() {
        var saved = FeatureInput.validate(FeatureType.TICKET, ticket("BUG", INFO));
        INFO.forEach((key, value) -> assertEquals(value, saved.get(key), key));
    }

    @Test void theFieldsAreOptional() {
        var saved = FeatureInput.validate(FeatureType.TICKET, ticket("BUG", Map.of()));
        INFO.keySet().forEach(key -> assertFalse(saved.containsKey(key), key));
        assertEquals("ios", FeatureInput.validate(FeatureType.TICKET, ticket("BUG", Map.of("platform", "ios"))).get("platform"));
    }

    @Test void emptyValueIsTheSameAsNoField() {
        for (String category : List.of("BUG", "GENERAL")) for (String key : INFO.keySet()) {
            var body = ticket(category, Map.of());
            body.put(key, null);
            assertFalse(FeatureInput.validate(FeatureType.TICKET, body).containsKey(key), category + " " + key);
        }
    }

    @Test void onlyBugReportsTakeTheFields() {
        for (var field : INFO.entrySet()) {
            for (String category : List.of("GENERAL", "IMPROVEMENT")) rejected(ticket(category, Map.of(field.getKey(), field.getValue())));
            rejected(ticket(null, Map.of(field.getKey(), field.getValue())));
        }
    }

    @Test void screenIsAnAddressPatternWithoutRealIds() {
        accepted("screen", "/", "/tasks/:id", "/planner/daily", "/a/b/c/d/e/f", "/x" + "a".repeat(30), "/:" + "a".repeat(30));
        refused("screen", "", "tasks", "/tasks/", "//", "/a/b/c/d/e/f/g", "/tasks?tab=1", "/tasks#top", "/Tasks", "/tasks/01JABCDEFGHJKMNPQRSTVWXYZ0", "/tasks/01jabcdefghjkmnpqrstvwxyz0",
            "/tasks/3f2504e0-4f89-41d3-9a0c-0305e82c3301", "/tasks/af2504e0-4f89-41d3-9a0c-0305e82c3301", "/tasks/:id?", "/x" + "a".repeat(31), "/:" + "a".repeat(31), "/tasks\n", "/할일");
    }

    @Test void appVersionPlatformAndViewportFollowTheirFormats() {
        accepted("appVersion", "0.1.0", "1", "1.2.3-beta+45", "1".repeat(20));
        refused("appVersion", "", "1".repeat(21), "0.1.0 ", "v_1", "0.1.0\n");
        accepted("platform", "web", "ios", "android", "desktop");
        refused("platform", "", "WEB", "windows", "web ");
        accepted("viewport", "1x1", "390x844", "99999x99999");
        refused("viewport", "", "390", "390X844", "390x", "x844", "100000x1", "1x100000", "-1x5", "390x844\n");
    }

    @Test void userAgentIsUpToTwoHundredCharactersWithoutControls() {
        accepted("userAgent", "a", "a".repeat(200));
        refused("userAgent", "", "a".repeat(201), "a\nb", "a\tb", "a\u0000b", "a\u0085b");
    }

    @Test void theFieldsAreText() {
        for (String key : INFO.keySet()) for (Object value : List.of(1, true, List.of("web"), Map.of("a", "b"))) rejected(ticket("BUG", Map.of(key, value)));
    }

    private static Map<String, Object> ticket(String category, Map<String, Object> info) {
        var body = new LinkedHashMap<String, Object>(Map.of("title", "제목", "body", "내용"));
        if (category != null) body.put("category", category);
        body.putAll(info);
        return body;
    }
    private static void accepted(String key, String... values) {
        for (String value : values) assertEquals(value, FeatureInput.validate(FeatureType.TICKET, ticket("BUG", Map.of(key, value))).get(key), key);
    }
    private static void refused(String key, String... values) { for (String value : values) rejected(ticket("BUG", Map.of(key, value))); }
    private static void rejected(Map<String, Object> body) {
        assertEquals(ErrorCode.VALIDATION_FAILED, assertThrows(ApiException.class, () -> FeatureInput.validate(FeatureType.TICKET, body), body::toString).errorCode());
    }
}
