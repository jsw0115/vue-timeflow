// 포트폴리오 묶음이 내 항목만 순서대로 담고 본인만 읽고 바꾸는지 검증한다(PR-26).
package kr.timebar.diary.feature;

import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.work.WorkService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

@SpringJUnitConfig(FeatureTestConfig.class)
class PortfolioBundleTest {
    @Autowired WorkService work;
    @Autowired FeatureStore store;
    private final String owner = UlidGenerator.newUlid();
    private final String other = UlidGenerator.newUlid();
    private String a, b, c;

    @BeforeEach void items() {
        a = item(owner);
        b = item(owner);
        c = item(other);
    }

    @Test void keepsOrderAndDropsForeignMissingDuplicateItems() {
        var bundle = work.create(owner, FeatureType.PORTFOLIO_BUNDLE,
                Map.of("title", " 이직용 ", "purpose", "A사 지원", "itemIds", List.of(b, c, "none", a, b)));

        var saved = store.get(owner, FeatureType.PORTFOLIO_BUNDLE, bundle.get("id").toString());
        assertEquals(List.of(b, a), saved.get("itemIds"));
        assertEquals("이직용", saved.get("title"));
        assertEquals("A사 지원", saved.get("purpose"));
    }

    @Test void rejectsInvalidBundles() {
        List<Map<String, Object>> invalid = List.of(
                Map.of("title", "묶음", "itemIds", List.of()),
                Map.of("title", "묶음", "itemIds", List.of(c)),
                Map.of("title", "묶음", "itemIds", Collections.nCopies(51, a)),
                Map.of("title", "묶음", "itemIds", List.of(a, 1)),
                Map.of("title", "묶음", "itemIds", List.of(a, " ")),
                Map.of("title", "묶음", "itemIds", List.of(a, "x".repeat(101))),
                Map.of("itemIds", List.of(a)),
                Map.of("title", "묶음", "purpose", "a".repeat(201), "itemIds", List.of(a)),
                Map.of("title", "묶음", "itemIds", List.of(a), "body", "x"));
        for (var body : invalid) assertError(ErrorCode.VALIDATION_FAILED, () -> work.create(owner, FeatureType.PORTFOLIO_BUNDLE, body));
        assertTrue(store.all(owner, FeatureType.PORTFOLIO_BUNDLE).isEmpty());
        work.create(owner, FeatureType.PORTFOLIO_BUNDLE, Map.of("title", "묶음", "itemIds", Collections.nCopies(50, a)));
    }

    @Test void limitsTwentyBundlesPerAccount() {
        for (int index = 0; index < 20; index++) bundle(owner, a);
        assertError(ErrorCode.CONFLICT, () -> bundle(owner, a));
        bundle(other, c);
        assertEquals(20, store.all(owner, FeatureType.PORTFOLIO_BUNDLE).size());
    }

    @Test void staleVersionConflictsAndDeletedItemDropsOnSave() {
        String id = bundle(owner, b, a);
        work.delete(owner, FeatureType.PORTFOLIO, a, 1);
        assertEquals(List.of(b, a), store.get(owner, FeatureType.PORTFOLIO_BUNDLE, id).get("itemIds"));

        var body = Map.<String, Object>of("title", "묶음", "itemIds", List.of(b, a), "version", 1);
        assertEquals(List.of(b), work.update(owner, FeatureType.PORTFOLIO_BUNDLE, id, body).get("itemIds"));
        assertError(ErrorCode.CONFLICT, () -> work.update(owner, FeatureType.PORTFOLIO_BUNDLE, id, body));

        var nothingLeft = Map.<String, Object>of("title", "바꾼 이름", "itemIds", List.of(a), "version", 2);
        assertError(ErrorCode.VALIDATION_FAILED, () -> work.update(owner, FeatureType.PORTFOLIO_BUNDLE, id, nothingLeft));
        var kept = store.get(owner, FeatureType.PORTFOLIO_BUNDLE, id);
        assertEquals(List.of(b), kept.get("itemIds"));
        assertEquals("묶음", kept.get("title"));
    }

    @Test void otherAccountCannotReadOrChange() {
        String id = bundle(owner, a);
        assertError(ErrorCode.NOT_FOUND, () -> store.get(other, FeatureType.PORTFOLIO_BUNDLE, id));
        assertError(ErrorCode.NOT_FOUND, () -> work.update(other, FeatureType.PORTFOLIO_BUNDLE, id, Map.of("title", "x", "itemIds", List.of(c), "version", 1)));
        assertError(ErrorCode.NOT_FOUND, () -> work.delete(other, FeatureType.PORTFOLIO_BUNDLE, id, 1));
        assertEquals(List.of(a), store.get(owner, FeatureType.PORTFOLIO_BUNDLE, id).get("itemIds"));
    }

    @Test void deletingBundleKeepsItems() {
        String id = bundle(owner, a, b);
        work.delete(owner, FeatureType.PORTFOLIO_BUNDLE, id, 1);
        assertTrue(store.optional(owner, FeatureType.PORTFOLIO_BUNDLE, id).isEmpty());
        assertEquals(2, store.all(owner, FeatureType.PORTFOLIO).size());
    }

    private String item(String user) {
        return work.create(user, FeatureType.PORTFOLIO, Map.of("title", "항목", "kind", "project")).get("id").toString();
    }

    private String bundle(String user, String... itemIds) {
        return work.create(user, FeatureType.PORTFOLIO_BUNDLE, Map.of("title", "묶음", "itemIds", List.of(itemIds))).get("id").toString();
    }

    private static void assertError(ErrorCode code, Executable call) {
        assertEquals(code, assertThrows(ApiException.class, call).errorCode());
    }
}
