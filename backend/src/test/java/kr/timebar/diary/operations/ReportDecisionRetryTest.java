// 신고 처리와 글 지우기가 잠금을 얻지 못해 되돌려지면 한 번만 다시 실행하고, 다른 오류는 그대로 내보내는지 확인한다.
package kr.timebar.diary.operations;

import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.mentor.MentorReportController;
import kr.timebar.diary.mentor.MentorReportService;
import kr.timebar.diary.social.SocialService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.springframework.dao.CannotAcquireLockException;
import org.springframework.dao.DeadlockLoserDataAccessException;
import org.springframework.dao.OptimisticLockingFailureException;
import org.mockito.Mockito;

import java.util.ArrayDeque;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class ReportDecisionRetryTest {
    private final ArrayDeque<RuntimeException> failures = new ArrayDeque<>();
    private int runs;
    /** 차례로 정한 오류를 던지고, 다 던지면 성공하는 서비스 대역이다. */
    private <T> T service(Class<T> type) {
        return Mockito.mock(type, call -> {
            runs++;
            if (!failures.isEmpty()) throw failures.pop();
            return call.getMethod().getReturnType() == Map.class ? Map.of("run", runs) : null;
        });
    }
    private final Map<String, Object> body = Map.of("action", "HIDE");
    private final MentorReportController mentor = new MentorReportController(service(MentorReportService.class));
    private final ModerationController community = new ModerationController(Mockito.mock(FeatureStore.class), Mockito.mock(SocialService.class), service(AdminService.class), Mockito.mock(ReportIntake.class));
    private final AdminPostController posts = new AdminPostController(service(AdminPostService.class));
    private final List<Executable> decisions = List.of(() -> mentor.handle("r1", body), () -> community.decide("r1", body),
            () -> posts.removeCommunity("c1", "p1", 1), () -> posts.removeMentor("p1", 1));

    @Test void aRolledBackDecisionRunsOnceMore() throws Throwable {
        for (var failure : List.of(new CannotAcquireLockException("잠금"), new DeadlockLoserDataAccessException("잠금", null)))
            for (var decision : decisions) { expect(failure); decision.execute(); assertEquals(2, runs); }
        expect(new CannotAcquireLockException("잠금"));
        assertEquals(Map.of("run", 2), mentor.handle("r1", body).data());
    }

    @Test void theSecondFailureIsReported() {
        for (var decision : decisions) {
            expect(new CannotAcquireLockException("처음"), new CannotAcquireLockException("다음"));
            assertEquals("다음", assertThrows(CannotAcquireLockException.class, decision).getMessage());
            assertEquals(2, runs);
        }
    }

    @Test void otherConflictsAreNotRepeated() {
        for (var failure : List.of(new OptimisticLockingFailureException("판"), new ApiException(ErrorCode.CONFLICT)))
            for (var decision : decisions) { expect(failure); assertSame(failure, assertThrows(RuntimeException.class, decision)); assertEquals(1, runs); }
    }

    private void expect(RuntimeException... next) { runs = 0; failures.clear(); failures.addAll(List.of(next)); }
}
