// 업무일지 저장이 이력 지우기나 다른 저장과 겹칠 때 진짜 version 충돌만 409가 되고 이력이 어긋나지 않는지 실제 SQL 트랜잭션으로 검증한다(IMP-061 (6)·(9)).
package kr.timebar.diary.work;

import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.feature.RepeatableReadDataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.mockito.stubbing.Answer;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;

@SpringJUnitConfig({FeatureTestConfig.class, RepeatableReadDataSource.class})
@Timeout(60)
class WorkLogConcurrencyTest {
    private static final String DATE = "2026-12-17";
    @Autowired WorkLogService logs;
    @MockitoSpyBean FeatureStore store;
    @Autowired PlatformTransactionManager transactionManager;
    private String owner;

    @BeforeEach void setup() { owner = UUID.randomUUID().toString(); }

    private Map<String, Object> save(String title, Long version) {
        var item = Map.of("id", "i1", "projectId", "p1", "title", title, "details", List.of(), "status", "done");
        var body = new LinkedHashMap<String, Object>(Map.of("items", List.of(item), "shares", List.of()));
        if (version != null) body.put("version", version);
        return logs.saveLog(owner, DATE, body);
    }
    /** 이력이 한도(20건)까지 찬 일지. 다음 저장이 가장 오래된 이력을 지운다. */
    private long fullHistory() {
        save("T1", null);
        for (long version = 1; version <= 20; version++) save("T" + (version + 1), version);
        assertEquals(20, logs.history(owner, DATE).size());
        return 21;
    }
    private List<?> titles() {
        return logs.history(owner, DATE).stream().map(row -> ((Map<?, ?>) ((List<?>) ((Map<?, ?>) row.get("log")).get("items")).get(0)).get("title")).toList();
    }
    private static String outcome(Callable<?> action) {
        try { action.call(); return "OK"; }
        catch (ApiException e) { return e.errorCode().name(); }
        catch (Exception e) { return e.getClass().getSimpleName(); }
    }
    /** first를 한 요청이 커밋하기 전에 second를 시작하고, second의 결과를 돌려준다. second는 first가 커밋할 때까지 기다려야 한다. */
    private String overlapped(Runnable first, Callable<?> second) throws Exception {
        var pool = Executors.newSingleThreadExecutor();
        try {
            Future<String> running = new TransactionTemplate(transactionManager).execute(status -> {
                first.run();
                var begun = new CountDownLatch(1);
                Future<String> started = pool.submit(() -> { begun.countDown(); return outcome(second); });
                try { assertTrue(begun.await(10, TimeUnit.SECONDS)); Thread.sleep(500); } catch (InterruptedException e) { throw new IllegalStateException(e); }
                assertFalse(started.isDone(), "앞 요청이 커밋하기 전에 끝나면 겹친 것이 아니다");
                return started;
            });
            return running.get(20, TimeUnit.SECONDS);
        } finally { pool.shutdownNow(); }
    }

    @Test void savingWhileTheHistoryIsBeingClearedKeepsOnlyTheReplacedLog() throws Exception {
        long version = fullHistory();
        assertEquals("OK", overlapped(() -> logs.clearHistory(owner, DATE), () -> save("새 내용", version)));
        assertEquals(List.of("T21"), titles());
    }

    @Test void clearingTheHistoryWhileASaveIsFinishingAlsoClearsWhatThatSaveLeft() throws Exception {
        long version = fullHistory();
        assertEquals("OK", overlapped(() -> save("새 내용", version), () -> { logs.clearHistory(owner, DATE); return null; }));
        assertTrue(logs.history(owner, DATE).isEmpty());
        assertEquals(version + 1, store.get(owner, FeatureType.WORK_LOG, DATE).get("version"));
    }

    @Test void clearingTheHistoryTwiceAtOnceIsFine() throws Exception {
        fullHistory();
        assertEquals("OK", overlapped(() -> logs.clearHistory(owner, DATE), () -> { logs.clearHistory(owner, DATE); return null; }));
        assertTrue(logs.history(owner, DATE).isEmpty());
    }

    @Test void deletingTheLogWhileItsHistoryIsBeingClearedLeavesNothing() throws Exception {
        long version = fullHistory();
        assertEquals("OK", overlapped(() -> logs.clearHistory(owner, DATE), () -> { logs.deleteLog(owner, DATE, version); return null; }));
        assertTrue(store.optional(owner, FeatureType.WORK_LOG, DATE).isEmpty());
        assertTrue(logs.history(owner, DATE).isEmpty());
    }

    @Test void clearingTheHistoryOfADateWithoutALogIsFine() {
        logs.clearHistory(owner, DATE);
        assertTrue(logs.history(owner, DATE).isEmpty());
    }

    /** 같은 version으로 겹친 저장은 하나만 되고, 진 쪽의 내용은 일지에도 이력에도 남지 않는다. */
    @Test void onlyOneOfTwoSavesFromTheSameVersionWins() throws Exception {
        save("처음", null);
        var pool = Executors.newFixedThreadPool(2);
        try {
            for (long version = 1; version <= 15; version++) {
                long from = version; var together = new CyclicBarrier(2);
                var a = pool.submit(() -> outcome(() -> { together.await(); return save("A" + from, from); }));
                var b = pool.submit(() -> outcome(() -> { together.await(); return save("B" + from, from); }));
                assertEquals(List.of("CONFLICT", "OK"), List.of(a.get(20, TimeUnit.SECONDS), b.get(20, TimeUnit.SECONDS)).stream().sorted().toList());
                assertEquals(from + 1, store.get(owner, FeatureType.WORK_LOG, DATE).get("version"));
                assertEquals((int) from, titles().size());
            }
        } finally { pool.shutdownNow(); }
    }

    /** 지운 일지를 옛 version으로 저장하는 사이 다른 창이 새로 만든 일지를, 이력도 없이 덮지 않는다. */
    @Test void aSaveThatFoundNoLogDoesNotOverwriteOneCreatedMeanwhile() throws Exception {
        var pool = Executors.newSingleThreadExecutor();
        var first = new AtomicBoolean(true);
        try {
            // 저장이 일지가 없는 것을 처음 확인한 직후에 다른 창이 만든다
            Answer<?> created = call -> {
                boolean now = first.getAndSet(false);
                var found = call.callRealMethod();
                if (now) pool.submit(() -> save("다른 창", null)).get(10, TimeUnit.SECONDS);
                return found;
            };
            doAnswer(created).when(store).optional(eq(owner), eq(FeatureType.WORK_LOG), any());
            doAnswer(created).when(store).lockIfPresent(eq(owner), eq(FeatureType.WORK_LOG), any());
            assertEquals("CONFLICT", outcome(() -> save("옛 창", 1L)));
        } finally { pool.shutdownNow(); }
        assertEquals("다른 창", ((Map<?, ?>) ((List<?>) store.get(owner, FeatureType.WORK_LOG, DATE).get("items")).get(0)).get("title"));
    }

    @Test void aSaveWaitingForAnotherSaveConflictsAndLeavesNoHistory() throws Exception {
        save("처음", null);
        assertEquals("CONFLICT", overlapped(() -> save("먼저", 1L), () -> save("나중", 1L)));
        assertEquals(List.of("처음"), titles());
        assertEquals("먼저", ((Map<?, ?>) ((List<?>) store.get(owner, FeatureType.WORK_LOG, DATE).get("items")).get(0)).get("title"));
    }
}
