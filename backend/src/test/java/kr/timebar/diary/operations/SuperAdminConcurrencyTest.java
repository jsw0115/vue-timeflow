// 최고 관리자를 줄이는 요청이 겹쳐도 탈퇴를 신청하지 않은 활성 최고 관리자가 한 명은 남는지 실제 SQL 트랜잭션으로 검증한다(IMP-063 (3)).
package kr.timebar.diary.operations;

import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.auth.UserRole;
import kr.timebar.diary.auth.UserStatus;
import kr.timebar.diary.feature.RepeatableReadDataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static kr.timebar.diary.operations.AccountRowConcurrencyTest.as;
import static kr.timebar.diary.operations.AccountRowConcurrencyTest.outcome;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 탈퇴를 신청한 leavingA·leavingB도 30일 동안은 최고 관리자로 일한다. 둘이 동시에 stayingX·stayingY를 하나씩 내리면 곧 아무도 남지 않는다. */
@SpringJUnitConfig({AccountRowConcurrencyTest.Config.class, RepeatableReadDataSource.class})
@Timeout(60)
class SuperAdminConcurrencyTest {
    private static final Map<String, Object> SUSPEND = Map.of("status", "SUSPENDED"), NO_ROLES = Map.of("roles", List.of(), "currentPassword", "right-pass-1");
    private static final String HASH = new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder(4).encode("right-pass-1");
    @Autowired AdminService admin;
    @Autowired UserRepository users;
    @Autowired PlatformTransactionManager transactionManager;
    private UserEntity leavingA, leavingB, stayingX, stayingY;

    @BeforeEach void setup() {
        users.deleteAll();
        leavingA = superAdmin(true); stayingX = superAdmin(false); leavingB = superAdmin(true); stayingY = superAdmin(false);
    }
    private UserEntity superAdmin(boolean leaving) {
        var account = new UserEntity(UUID.randomUUID() + "@example.test", "최고 관리자", HASH, UserRole.ADMIN, UserStatus.ACTIVE);
        if (leaving) account.requestWithdrawal();
        return users.save(account);
    }
    private long staying() {
        return users.findAll().stream().filter(row -> row.isActive() && row.getRole() == UserRole.ADMIN && row.getWithdrawalRequestedUtc() == null).count();
    }
    /** first를 한 요청이 커밋하기 전에 second를 시작하고, second의 결과를 돌려준다. second는 first가 커밋할 때까지 기다려야 한다. */
    private String overlapped(Callable<?> first, Callable<?> second) throws Exception {
        var pool = Executors.newSingleThreadExecutor();
        try {
            Future<String> running = new TransactionTemplate(transactionManager).execute(status -> {
                assertEquals("OK", outcome(first));
                users.flush();
                var begun = new CountDownLatch(1);
                Future<String> started = pool.submit(() -> { begun.countDown(); return outcome(second); });
                try { assertTrue(begun.await(10, TimeUnit.SECONDS)); Thread.sleep(500); } catch (InterruptedException e) { throw new IllegalStateException(e); }
                assertFalse(started.isDone(), "앞 요청이 커밋하기 전에 끝나면 겹친 것이 아니다");
                return started;
            });
            return running.get(20, TimeUnit.SECONDS);
        } finally { pool.shutdownNow(); }
    }

    @Test void twoSuspensionsAtOnceLeaveOneSuperAdmin() throws Exception {
        assertEquals("CONFLICT", overlapped(as(leavingA, () -> admin.updateUser(stayingX.getId(), SUSPEND)), as(leavingB, () -> admin.updateUser(stayingY.getId(), SUSPEND))));
        assertEquals(1, staying());
    }

    @Test void deletingWhileAnotherIsDemotedLeavesOneSuperAdmin() throws Exception {
        assertEquals("CONFLICT", overlapped(as(leavingA, () -> admin.updateRoles(stayingX.getId(), NO_ROLES)), as(leavingB, () -> admin.updateUser(stayingY.getId(), Map.of("status", "DELETED", "currentPassword", "right-pass-1")))));
        assertEquals(1, staying());
    }

    @Test void demotingWhileAnotherIsSuspendedLeavesOneSuperAdmin() throws Exception {
        assertEquals("CONFLICT", overlapped(as(leavingA, () -> admin.updateUser(stayingX.getId(), SUSPEND)), as(leavingB, () -> admin.updateRoles(stayingY.getId(), NO_ROLES))));
        assertEquals(1, staying());
    }

    @Test void demotingWhileAnotherAsksToLeaveLeavesOneSuperAdmin() throws Exception {
        assertEquals("CONFLICT", overlapped(() -> { users.findByIdForUpdate(stayingX.getId()).orElseThrow().requestWithdrawal(); return null; }, as(leavingB, () -> admin.updateRoles(stayingY.getId(), NO_ROLES))));
        assertEquals(1, staying());
    }

    /** 앞 요청이 최고 관리자를 줄이지 않았으면 뒤 요청은 기다렸다가 된다. */
    @Test void aSuspensionWaitsForAnUnrelatedChangeAndSucceeds() throws Exception {
        assertEquals("OK", overlapped(as(leavingA, () -> admin.updateUser(stayingX.getId(), Map.of("nickname", "바뀜"))), as(leavingB, () -> admin.updateUser(stayingY.getId(), SUSPEND))));
        assertEquals(1, staying());
    }
}
