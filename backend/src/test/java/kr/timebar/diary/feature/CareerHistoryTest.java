// 경력 수정·삭제 전 내용이 이력으로 남고 본인만 읽고 지우는지 검증한다(PR-24).
package kr.timebar.diary.feature;

import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.work.WorkService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

@SpringJUnitConfig(FeatureTestConfig.class)
class CareerHistoryTest {
    @Autowired WorkService work;
    @Autowired FeatureStore store;
    private final String owner = UlidGenerator.newUlid();
    private final String other = UlidGenerator.newUlid();

    @Test void keepsContentBeforeUpdateAndOnDelete() {
        String id = create("A");
        update(id, "B", 1);
        work.delete(owner, FeatureType.CAREER, id, 2);

        var groups = work.careerHistory(owner);
        assertEquals(1, groups.size());
        assertEquals(id, groups.get(0).get("careerId"));
        assertNull(groups.get(0).get("current"));
        var entries = entries(groups.get(0));
        assertEquals(2, entries.size());
        assertEquals("deleted", entries.get(0).get("action"));
        assertEquals("B", snapshot(entries.get(0)).get("title"));
        assertEquals("updated", entries.get(1).get("action"));
        assertEquals("A", snapshot(entries.get(1)).get("title"));
        assertEquals(1L, number(entries.get(1).get("version")));
        assertNotNull(entries.get(1).get("changedAt"));
    }

    @Test void skipsUnchangedAndRejectedWrites() {
        String id = create("A");
        update(id, "A", 1);
        assertEquals(2L, store.get(owner, FeatureType.CAREER, id).get("version"));
        assertError(ErrorCode.CONFLICT, () -> update(id, "B", 1));
        assertError(ErrorCode.VALIDATION_FAILED, () -> work.update(owner, FeatureType.CAREER, id, Map.of("title", "B", "version", 2)));
        assertError(ErrorCode.CONFLICT, () -> work.delete(owner, FeatureType.CAREER, id, 1));
        assertTrue(work.careerHistory(owner).isEmpty());
    }

    @Test void keepsLatestTwentyPerCareer() {
        String many = create("A");
        String one = create("A");
        for (int version = 1; version <= 25; version++) update(many, "T" + version, version);
        update(one, "B", 1);

        var groups = work.careerHistory(owner);
        assertEquals(2, groups.size());
        var kept = entries(group(groups, many));
        assertEquals(20, kept.size());
        for (int index = 0; index < 20; index++) assertEquals(25L - index, number(kept.get(index).get("version")));
        assertEquals("T25", ((Map<?, ?>) group(groups, many).get("current")).get("title"));
        assertEquals(1, entries(group(groups, one)).size());
    }

    @Test void historyIsOwnerScopedAndPurgeKeepsCareer() {
        String id = create("A");
        update(id, "B", 1);

        assertTrue(work.careerHistory(other).isEmpty());
        assertError(ErrorCode.NOT_FOUND, () -> work.purgeCareerHistory(other, id));
        assertError(ErrorCode.NOT_FOUND, () -> work.purgeCareerHistory(owner, "%"));
        assertEquals(1, work.careerHistory(owner).size());
        work.purgeCareerHistory(owner, id);
        assertTrue(work.careerHistory(owner).isEmpty());
        assertEquals("B", store.get(owner, FeatureType.CAREER, id).get("title"));
        assertError(ErrorCode.NOT_FOUND, () -> work.purgeCareerHistory(owner, id));
    }

    @Test void nearLimitCareerCanStillBeChanged() {
        String changed = UlidGenerator.newUlid(), removed = UlidGenerator.newUlid();
        var body = new LinkedHashMap<String, Object>(Map.of("title", "큰 경력", "role", "개발", "duties", ""));
        String duties = "a".repeat(131072 - store.encodedSize(body));
        body.put("duties", duties);
        assertEquals(131072, store.encodedSize(body));
        store.create(owner, FeatureType.CAREER, changed, body);
        store.create(owner, FeatureType.CAREER, removed, body);

        update(changed, "작게", 1);
        work.delete(owner, FeatureType.CAREER, removed, 1);

        var groups = work.careerHistory(owner);
        assertEquals(duties, snapshot(entries(group(groups, changed)).get(0)).get("duties"));
        assertEquals(duties, snapshot(entries(group(groups, removed)).get(0)).get("duties"));
    }

    private String create(String title) {
        return work.create(owner, FeatureType.CAREER, Map.of("title", title, "role", "개발")).get("id").toString();
    }

    private void update(String id, String title, long version) {
        work.update(owner, FeatureType.CAREER, id, Map.of("title", title, "role", "개발", "version", version));
    }

    private static void assertError(ErrorCode code, Executable call) {
        assertEquals(code, assertThrows(ApiException.class, call).errorCode());
    }

    private static Map<String, Object> group(List<Map<String, Object>> groups, String careerId) {
        return groups.stream().filter(row -> careerId.equals(row.get("careerId"))).findFirst().orElseThrow();
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> entries(Map<String, Object> group) {
        return (List<Map<String, Object>>) group.get("entries");
    }

    private static Map<?, ?> snapshot(Map<String, Object> entry) { return (Map<?, ?>) entry.get("snapshot"); }

    private static long number(Object value) { return ((Number) value).longValue(); }
}
