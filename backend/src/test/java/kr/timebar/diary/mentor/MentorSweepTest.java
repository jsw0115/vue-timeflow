// 30일 지난 선배 신청 정리와 인증 만료 30·7일 전 알림을 H2로 확인한다.
package kr.timebar.diary.mentor;

import tools.jackson.databind.ObjectMapper;
import kr.timebar.diary.auth.*;
import kr.timebar.diary.contract.NotificationRefreshController;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.mentor.MentorApplicationService.Upload;
import kr.timebar.diary.records.DayPolicy;
import kr.timebar.diary.records.AutomationReminders;
import kr.timebar.diary.records.DueReminders;
import kr.timebar.diary.records.NotificationActions;
import kr.timebar.diary.records.RecordService;
import kr.timebar.diary.security.AuthUserPrincipal;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.AdditionalAnswers.delegatesTo;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.*;

@SpringJUnitConfig(FeatureTestConfig.class)
class MentorSweepTest {
    @Autowired MentorApplicationService applications;
    @Autowired MentorStore mentors;
    @Autowired FeatureStore store;
    @Autowired RecordService records;
    @Autowired DayPolicy days;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;
    @Autowired PlatformTransactionManager transactions;
    final Instant now = Instant.now().truncatedTo(ChronoUnit.MICROS);
    MentorEvidenceSweep sweep;
    MentorExpiryReminders reminders;

    @BeforeEach void setup() {
        for (String table : List.of("mentor_evidence", "mentor_application", "feature_record")) jdbc.update("DELETE FROM " + table);
        sweep = new MentorEvidenceSweep(users, mentors, store, jdbc, transactions);
        reminders = new MentorExpiryReminders(mentors, store, days);
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    @Test void thirtyDayOldPendingBecomesExpiredAndPurged() {
        String user = account(), fresh = account();
        String id = appliedAt(user, now), other = appliedAt(fresh, now.plus(Duration.ofDays(10)));

        assertEquals(0, sweep.sweep(now.plus(Duration.ofDays(29))));
        assertEquals("PENDING", status(id));
        assertEquals(1, evidence(id));

        assertEquals(1, sweep.sweep(now.plus(Duration.ofDays(30))));
        assertEquals("EXPIRED", status(id));
        assertEquals(0, evidence(id));
        assertNotNull(jdbc.queryForObject("SELECT purged_at FROM mentor_application WHERE id = ?", Object.class, id));
        assertNull(jdbc.queryForObject("SELECT decided_at FROM mentor_application WHERE id = ?", Object.class, id), "심사한 사람이 없다");
        assertEquals("timedOut", applications.mine(user).get("state"));
        assertEquals(1, notes(user).size());
        assertEquals("선배", notes(user).get(0).get("kind"));
        assertEquals("/mentors/me", notes(user).get(0).get("link"));
        assertEquals(false, notes(user).get(0).get("read"));
        assertEquals("PENDING", status(other));
        assertEquals(1, evidence(other));

        assertEquals(0, sweep.sweep(now.plus(Duration.ofDays(31))));
        assertEquals(1, notes(user).size());
    }

    @Test void sweepSkipsDecidedRows() {
        var rows = new LinkedHashMap<String, String>();
        for (String state : List.of("APPROVED", "REJECTED", "CANCELLED", "REVOKED")) {
            String user = account(), id = appliedAt(user, now.minus(Duration.ofDays(60)));
            jdbc.update("UPDATE mentor_application SET status = ? WHERE id = ?", state, id);
            rows.put(id, state);
        }
        assertEquals(0, sweep.sweep(now));
        rows.forEach((id, state) -> assertEquals(state, status(id)));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM feature_record WHERE kind = 'NOTIFICATION'", Integer.class));
    }

    /** 대상을 고른 뒤, 계정 잠금을 얻기 전에 신청이 취소된 경우. */
    @Test void rowCancelledBeforeTheLockIsLeftAlone() {
        String user = account(), id = appliedAt(user, now.minus(Duration.ofDays(31)));
        var account = users.findById(user);
        // when(...)은 공용 대역의 findById를 다시 불러 엉뚱한 메서드를 바꾸므로 doAnswer를 쓴다
        doAnswer(call -> {
            mentors.cancelPending(user, now);
            return account;
        }).when(users).findByIdForUpdate(user);

        assertEquals(0, sweep.sweep(now));
        assertEquals("CANCELLED", status(id));
        assertEquals(List.of(), notes(user));
    }

    @Test void oneFailureRollsBackThatApplicationOnly() {
        String broken = account(), fine = account();
        String first = appliedAt(broken, now.minus(Duration.ofDays(40))), second = appliedAt(fine, now.minus(Duration.ofDays(31)));
        var failing = new FeatureStore(jdbc, new ObjectMapper()) {
            @Override public Map<String, Object> create(String owner, FeatureType type, Map<String, Object> body) {
                if (owner.equals(broken)) throw new IllegalStateException("저장 실패");
                return super.create(owner, type, body);
            }
        };

        assertEquals(1, new MentorEvidenceSweep(users, mentors, failing, jdbc, transactions).sweep(now));
        assertEquals("PENDING", status(first));
        assertEquals(1, evidence(first), "실패한 신청의 증빙 삭제도 되돌린다");
        assertEquals("EXPIRED", status(second));
        assertEquals(0, evidence(second));
    }

    /** H2는 격리 수준이 빠져도 동작이 같아 트랜잭션 선언을 직접 본다. */
    @Test void eachApplicationRunsInItsOwnReadCommittedTransaction() {
        appliedAt(account(), now.minus(Duration.ofDays(31)));
        appliedAt(account(), now.minus(Duration.ofDays(31)));
        var watched = mock(PlatformTransactionManager.class, delegatesTo(transactions));

        assertEquals(2, new MentorEvidenceSweep(users, mentors, store, jdbc, watched).sweep(now));
        verify(watched, times(2)).getTransaction(argThat(tx -> tx.getIsolationLevel() == TransactionDefinition.ISOLATION_READ_COMMITTED));
    }

    @Test void expiryNoticeAt30And7DaysOnce() {
        String user = account();
        Instant expires = now.plus(Duration.ofDays(100));
        String id = approved(user, now, expires);

        assertEquals(0, reminders.refresh(user, expires.minus(Duration.ofDays(31))));
        assertEquals(1, reminders.refresh(user, expires.minus(Duration.ofDays(30))));
        assertEquals(0, reminders.refresh(user, expires.minus(Duration.ofDays(8))));
        assertEquals(1, reminders.refresh(user, expires.minus(Duration.ofDays(7))));
        assertEquals(0, reminders.refresh(user, expires.minus(Duration.ofDays(1))));
        assertEquals(0, reminders.refresh(user, expires));
        assertEquals(0, reminders.refresh(user, expires.plus(Duration.ofDays(1))));

        assertEquals(Set.of("due:mentor-expiry:" + id + ":30", "due:mentor-expiry:" + id + ":7"), new HashSet<>(store.ids(user, FeatureType.NOTIFICATION)));
        for (var note : notes(user)) {
            assertEquals("선배", note.get("kind"));
            assertEquals("/mentors/me", note.get("link"));
            assertEquals(expires.toString(), note.get("expiresAt"));
        }
    }

    @Test void firstOpenNearExpiryGivesOnlyTheSevenDayNotice() {
        String user = account();
        String id = approved(user, now, now.plus(Duration.ofDays(5)));
        assertEquals(1, reminders.refresh(user, now));
        assertEquals(List.of("due:mentor-expiry:" + id + ":7"), store.ids(user, FeatureType.NOTIFICATION));
    }

    @Test void noNoticeForSupersededOrRevokedApproval() {
        String user = account();
        String old = approved(user, now.minus(Duration.ofDays(360)), now.plus(Duration.ofDays(5)));
        approved(user, now, now.plus(Duration.ofDays(365)));
        assertEquals(0, reminders.refresh(user, now));

        jdbc.update("UPDATE mentor_application SET status = 'REVOKED' WHERE user_id = ?", user);
        assertEquals(0, reminders.refresh(user, now));
        assertEquals("REVOKED", status(old));
    }

    /** 알림이 하나도 없는 계정으로 본다. 이미 만든 알림이 있으면 중복 검사가 0을 내서 만료 조건이 빠져도 드러나지 않는다. */
    @Test void expiredApprovalGivesNoNotice() {
        String user = account();
        approved(user, now.minus(Duration.ofDays(365)), now.minusSeconds(1));
        assertEquals(0, reminders.refresh(user, now));
        assertEquals(List.of(), notes(user));
    }

    /** 지운 표지는 만료 시각까지 남아야 한다. 짧게 남으면 30일 구간 안에서 지운 알림이 다시 생긴다. */
    @Test void dismissedNoticeIsNotCreatedAgain() {
        String user = account();
        Instant expires = now.plus(Duration.ofDays(30));
        String id = approved(user, now, expires), note = "due:mentor-expiry:" + id + ":30";
        assertEquals(1, reminders.refresh(user, now));

        records.delete(user, FeatureType.NOTIFICATION, note, 1);

        assertEquals(0, reminders.refresh(user, now));
        assertEquals(expires.toString(), store.get(user, FeatureType.DISMISSED_REMINDER, note).get("removeAfter"));
    }

    @Test void dueRefreshAddsAllThreeCounts() {
        String user = account();
        approved(user, now, Instant.now().plus(Duration.ofDays(3)));
        var due = mock(DueReminders.class);
        when(due.refresh(user)).thenReturn(2);
        var automation = mock(AutomationReminders.class);
        when(automation.refresh(user)).thenReturn(4);
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(
                new AuthUserPrincipal(user, "test@example.test", "USER", null, null, 0), null, List.of()));

        var response = new NotificationRefreshController(due, mock(NotificationActions.class), reminders, automation).refresh();

        assertEquals(Map.of("created", 7), response.data());
    }

    private String account() {
        var account = new UserEntity(UUID.randomUUID() + "@test.local", "선배", "hash", UserRole.USER, UserStatus.ACTIVE);
        when(users.findById(account.getId())).thenReturn(Optional.of(account));
        return account.getId();
    }

    private String appliedAt(String user, Instant created) {
        applications.apply(user, "회사", "개발", "4~6년", true, List.of(new Upload("재직.pdf", "%PDF-1.4".getBytes())));
        String id = mentors.pending(user).orElseThrow().id();
        jdbc.update("UPDATE mentor_application SET created_at = ? WHERE id = ?", MentorStore.utc(created), id);
        return id;
    }

    private String approved(String user, Instant decided, Instant expires) {
        String id = appliedAt(user, decided);
        jdbc.update("UPDATE mentor_application SET status = 'APPROVED', decided_at = ?, expires_at = ? WHERE id = ?", MentorStore.utc(decided), MentorStore.utc(expires), id);
        return id;
    }

    private String status(String application) { return jdbc.queryForObject("SELECT status FROM mentor_application WHERE id = ?", String.class, application); }
    private int evidence(String application) { return jdbc.queryForObject("SELECT COUNT(*) FROM mentor_evidence WHERE application_id = ?", Integer.class, application); }
    private List<Map<String, Object>> notes(String user) { return store.all(user, FeatureType.NOTIFICATION); }
}
