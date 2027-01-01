// 되돌리기가 기록을 다른 항목에 잇는 요청·새 기록 시작과 겹쳐도 하나만 되는지 실제 SQL 트랜잭션으로 검증한다(DEC-313).
package kr.timebar.diary.records;

import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.auth.UserRole;
import kr.timebar.diary.auth.UserStatus;
import kr.timebar.diary.career.ActivitySources;
import kr.timebar.diary.career.CareerService;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.feature.RepeatableReadDataSource;
import kr.timebar.diary.social.ChallengeService;
import kr.timebar.diary.social.SocialService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

@SpringJUnitConfig({FeatureTestConfig.class, RepeatableReadDataSource.class})
@Timeout(60)
class RecordingReopenConcurrencyTest {
    @Autowired ActualRecordingService service;
    @Autowired FeatureStore store;
    @Autowired JdbcTemplate jdbc;
    @Autowired ProjectActuals actuals;
    @Autowired ActivitySources sources;
    @Autowired CareerService career;
    @Autowired SocialService social;
    @Autowired ChallengeService challenges;
    @Autowired UserRepository users;
    @Autowired PlatformTransactionManager transactionManager;
    String user;

    @BeforeEach void setup() {
        var account = new UserEntity(UUID.randomUUID() + "@example.test", "기록", "hash", UserRole.USER, UserStatus.ACTIVE);
        when(users.findById(account.getId())).thenReturn(Optional.of(account));
        user = account.getId();
        jdbc.update("INSERT INTO users(id) VALUES (?)", user);
    }
    /** 방금 끝낸 30분짜리 기록. */
    private String finished() {
        Instant end = Instant.now().truncatedTo(ChronoUnit.MILLIS);
        return store.create(user, FeatureType.ACTUAL_SESSION, Map.of("title", "기획안 초안", "timeZone", "Asia/Seoul", "state", "COMPLETED", "finishKey", UUID.randomUUID().toString(),
                "startedAt", end.minusSeconds(1800).toString(), "endedAt", end.toString(), "elapsedSeconds", 1800)).get("id").toString();
    }
    private Map<String,Object> reopen(String id) { return service.reopen(user, id, Map.of("version", 1)); }
    private static String outcome(Callable<?> action) {
        try { action.call(); return "OK"; }
        catch (ApiException e) { return e.errorCode().name(); }
        catch (Exception e) { return e.getClass().getSimpleName(); }
    }
    /** first를 한 요청이 커밋하기 전에 second를 시작하고, second의 결과를 돌려준다. second는 first가 커밋할 때까지 기다려야 한다. */
    private String overlapped(Callable<?> first, Callable<?> second) throws Exception {
        var pool = Executors.newSingleThreadExecutor();
        try {
            Future<String> running = new TransactionTemplate(transactionManager).execute(status -> {
                assertEquals("OK", outcome(first), "앞 요청은 된다");
                var begun = new CountDownLatch(1);
                Future<String> started = pool.submit(() -> { begun.countDown(); return outcome(second); });
                try { assertTrue(begun.await(10, TimeUnit.SECONDS)); Thread.sleep(500); } catch (InterruptedException e) { throw new IllegalStateException(e); }
                assertFalse(started.isDone(), "앞 요청이 커밋하기 전에 끝나면 겹친 것이 아니다");
                return started;
            });
            return running.get(20, TimeUnit.SECONDS);
        } finally { pool.shutdownNow(); }
    }
    private int uses(String id) {
        return jdbc.queryForObject("SELECT (SELECT COUNT(*) FROM record_link WHERE owner_id=? AND (source_id=? OR target_id=?)) + (SELECT COUNT(*) FROM challenge_checkin WHERE session_id=?)", Integer.class, user, id, id, id);
    }
    private interface Use { Object apply(String recordId) throws Exception; }
    /** 앞뒤 순서 두 가지 모두에서 뒤 요청은 되지 않고, 진행 중 기록은 다른 항목에 연결되어 있지 않다. */
    private void neverBoth(Use use) throws Exception {
        String reopened = finished();
        assertNotEquals("OK", overlapped(() -> reopen(reopened), () -> use.apply(reopened)));
        assertEquals("RUNNING", service.get(user, reopened).get("state"));
        assertEquals(0, uses(reopened));
        service.cancel(user, reopened, Map.of("version", 2));

        String used = finished();
        assertNotEquals("OK", overlapped(() -> use.apply(used), () -> reopen(used)));
        assertEquals("COMPLETED", service.get(user, used).get("state"));
        assertEquals(1, uses(used));
    }

    @Test void reopenAndProjectLinkNeverBothSucceed() throws Exception {
        String project = store.create(user, FeatureType.WBS, Map.of("title", "결제 리뉴얼", "md", 1, "progress", 0)).get("id").toString();
        neverBoth(id -> actuals.link(user, project, new HashMap<>(Map.of("actualId", id))));
    }

    @Test void reopenAndActivitySourceNeverBothSucceed() throws Exception {
        String activity = career.create(user, FeatureType.CAREER_ACTIVITY, new HashMap<>(Map.of("title", "결제 개선", "activityType", "work", "date", "2026-11-02"))).get("id").toString();
        neverBoth(id -> sources.add(user, activity, Map.of("kind", "actual", "id", id)));
    }

    @Test void reopenAndCheckinNeverBothSucceed() throws Exception {
        String community = social.createSpace(user, FeatureType.COMMUNITY, Map.of("title", "아침 러닝", "joinPolicy", "open", "visibility", "public", "capacity", 10)).get("id").toString();
        String challenge = challenges.create(user, community, new HashMap<>(Map.of("title", "아침 달리기", "startDate", LocalDate.now(ZoneId.of("Asia/Seoul")).minusDays(1).toString(), "days", 10))).get("id").toString();
        challenges.join(user, community, challenge, Map.of());
        neverBoth(id -> {
            LocalDate day = Instant.parse(service.get(user, id).get("startedAt").toString()).atZone(ZoneId.of("Asia/Seoul")).toLocalDate();
            return challenges.checkin(user, community, challenge, day.toString(), Map.of("sessionId", id));
        });
    }

    @Test void reopenAndStartNeverLeaveTwoActiveRecords() throws Exception {
        Callable<?> start = () -> service.start(user, Map.of("requestId", UUID.randomUUID().toString(), "title", "다음 기록", "timeZone", "Asia/Seoul"));
        String first = finished();
        assertNotEquals("OK", overlapped(() -> reopen(first), start));
        assertEquals(1, active());
        service.cancel(user, first, Map.of("version", 2));

        String second = finished();
        assertNotEquals("OK", overlapped(start, () -> reopen(second)));
        assertEquals(1, active());
        assertEquals("COMPLETED", service.get(user, second).get("state"));
    }
    private long active() { return service.list(user).stream().filter(row -> !"COMPLETED".equals(row.get("state"))).count(); }
}
