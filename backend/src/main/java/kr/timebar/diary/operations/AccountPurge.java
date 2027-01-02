// 탈퇴 신청 30일 뒤 닫힌 계정과 관리자가 삭제한 지 30일이 지난 계정의 자료를 날마다 지운다(IMP-101·IMP-102, 개인정보 보호법 제21조).
package kr.timebar.diary.operations;

import kr.timebar.diary.auth.LoginSessionStore;
import kr.timebar.diary.auth.LoginThrottleRepository;
import kr.timebar.diary.auth.RefreshTokenRepository;
import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.mentor.MentorContentService;
import kr.timebar.diary.social.SocialService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Component
public class AccountPurge {
    private static final Logger LOGGER = LoggerFactory.getLogger(AccountPurge.class);
    /** 만료한 로그인 토큰과 로그인 제한 기록을 두는 기간 */
    private static final Duration LOGIN_TRACE = Duration.ofDays(30);
    /** 계정의 행을 통째로 지우는 표. 앞의 표가 뒤의 표를 가리키므로 순서를 지킨다. */
    private static final List<String> OWNED = List.of(
        "DELETE FROM routine_log WHERE routine_id IN (SELECT id FROM routine WHERE user_id = ?)",
        "DELETE FROM routine WHERE user_id = ?",
        "DELETE FROM task_checklist_item WHERE task_id IN (SELECT id FROM task WHERE user_id = ?)",
        "DELETE FROM task_assignee WHERE task_id IN (SELECT id FROM task WHERE user_id = ?)",
        "DELETE FROM task_assignee WHERE user_id = ?",
        "UPDATE task_checklist_item SET assignee_id = NULL WHERE assignee_id = ?",
        "DELETE FROM task WHERE user_id = ?",
        "DELETE FROM events WHERE user_id = ?",
        "DELETE FROM planner_item WHERE user_id = ?",
        "DELETE FROM planner_preference WHERE user_id = ?",
        "DELETE FROM record_link WHERE owner_id = ?",
        "DELETE FROM idempotency_key WHERE owner_id = ?",
        "DELETE FROM portfolio_attachment WHERE owner_id = ?",
        "DELETE FROM feature_file WHERE owner_id = ?",
        "DELETE FROM feature_record WHERE owner_id = ?",
        "DELETE FROM support_screenshot WHERE owner_id = ?",
        "DELETE FROM mentor_evidence WHERE application_id IN (SELECT id FROM mentor_application WHERE user_id = ?)",
        "DELETE FROM mentor_application WHERE user_id = ?",
        "DELETE FROM mentor_profile WHERE user_id = ?",
        "DELETE FROM user_role WHERE user_id = ?",
        "DELETE FROM community_sanction WHERE user_id = ?",
        "DELETE FROM admin_totp WHERE user_id = ?",
        "DELETE FROM admin_recovery_code WHERE user_id = ?",
        "DELETE FROM account_recovery WHERE user_id = ?",
        "DELETE FROM refresh_token WHERE user_id = ?",
        "DELETE FROM login_session WHERE user_id = ?",
        "DELETE FROM login_throttle WHERE key_val = ?");

    /** 이용자가 지운 할 일과 루틴. 지울 때는 표시만 하므로 하루 한 번 행까지 지운다. */
    private static final List<String> TRASH = List.of(
        "DELETE FROM routine_log WHERE routine_id IN (SELECT id FROM routine WHERE d_at IS NOT NULL)",
        "DELETE FROM routine WHERE d_at IS NOT NULL",
        "DELETE FROM task_checklist_item WHERE task_id IN (SELECT id FROM task WHERE d_at IS NOT NULL)",
        "DELETE FROM task_assignee WHERE task_id IN (SELECT id FROM task WHERE d_at IS NOT NULL)",
        "DELETE FROM task WHERE d_at IS NOT NULL");

    private final UserRepository users;
    private final RefreshTokenRepository tokens;
    private final LoginSessionStore sessions;
    private final LoginThrottleRepository throttles;
    private final SocialService social;
    private final MentorContentService mentorContent;
    private final FeatureStore store;
    private final JdbcTemplate jdbc;
    private final ApplicationEventPublisher events;
    private final TransactionTemplate transaction;

    public AccountPurge(UserRepository users, RefreshTokenRepository tokens, LoginSessionStore sessions, LoginThrottleRepository throttles, SocialService social, MentorContentService mentorContent, FeatureStore store, JdbcTemplate jdbc, ApplicationEventPublisher events, PlatformTransactionManager transactions) {
        this.users = users; this.tokens = tokens; this.sessions = sessions; this.throttles = throttles; this.social = social; this.mentorContent = mentorContent; this.store = store; this.jdbc = jdbc; this.events = events;
        this.transaction = new TransactionTemplate(transactions);
        transaction.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    }

    @Scheduled(cron = "${app.withdrawal.purge-cron:0 40 4 * * *}")
    public void scheduled() {
        sweep(Instant.now());
        LocalDateTime before = LocalDateTime.now().minus(LOGIN_TRACE);
        transaction.executeWithoutResult(status -> TRASH.forEach(jdbc::update));
        // 토큰의 만료는 서버 시각, 로그인의 마지막 이용은 UTC로 적는다
        transaction.executeWithoutResult(status -> { tokens.deleteByExpiresAtBefore(before); sessions.deleteEnded(LocalDateTime.now(ZoneOffset.UTC).minus(LOGIN_TRACE)); throttles.deleteByUpdatedAtBefore(before); });
    }

    /** 자료를 지운 계정 수. 계정마다 따로 커밋하며, 실패한 계정은 다음 날 다시 한다. */
    public int sweep(Instant now) {
        int purged = 0;
        for (String id : users.findUnpurgedClosedIds()) {
            try {
                if (Boolean.TRUE.equals(transaction.execute(status -> purge(id, now)))) purged++;
            } catch (RuntimeException e) {
                // 예외 메시지에는 저장 값이 섞일 수 있어 종류만 남긴다
                LOGGER.error("탈퇴 계정 자료 삭제 실패 userId={} error={}", id, e.getClass().getSimpleName());
            }
        }
        return purged;
    }

    /** 잠근 뒤 다시 확인한다. 그 사이 관리자가 되돌린 계정은 지우지 않는다. */
    private boolean purge(String id, Instant now) {
        UserEntity account = users.findByIdForUpdate(id).orElse(null);
        if (account == null || !account.isPurgeDue(now)) return false;
        String email = account.getEmail();
        // 신고를 먼저 잠근다. 신고 처리도 신고, 글 순으로 잠근다
        clearReported(id);
        social.forget(id);
        mentorContent.forget(id);
        // 문의의 심각도·묶기는 시스템이 주인이라 문의와 함께 지운다. 문의를 잠가 답변과 차례로 끝낸다
        for (String ticket : jdbc.queryForList("SELECT record_id FROM feature_record WHERE owner_id = ? AND kind = 'TICKET' ORDER BY record_id FOR UPDATE", String.class, id))
            jdbc.update("DELETE FROM feature_record WHERE owner_id = ? AND kind = 'TICKET_TRIAGE' AND record_id = ?", FeatureStore.SYSTEM, ticket);
        for (String sql : OWNED) jdbc.update(sql, id);
        jdbc.update("DELETE FROM login_throttle WHERE key_val = ?", email);
        events.publishEvent(new AccountPurged(id));
        account.purge(now);
        // 파기 기록에는 계정 번호와 시각만 남긴다
        store.create(FeatureStore.SYSTEM, FeatureType.AUDIT, UlidGenerator.newUlid(), Map.of("action", "ACCOUNT_PURGE", "target", id, "actor", FeatureStore.SYSTEM, "detail", Map.of()));
        return true;
    }

    /** 다른 사람이 이 계정의 채팅과 글을 신고할 때 남긴 원문을 지운다. 신고 사유와 처리 결과는 남는다. */
    private void clearReported(String id) {
        var reports = new ArrayList<>(store.mentioning(FeatureType.MODERATION, "senderId", id));
        reports.addAll(store.mentioning(FeatureType.MODERATION, ReportedWording.AUTHOR, id));
        for (var report : reports) {
            var data = ReportedWording.remove(FeatureStore.payload(report));
            String reporter = data.remove("ownerId").toString();
            if (data.containsKey("messageBody")) data.put("messageBody", "");
            store.replace(reporter, FeatureType.MODERATION, report.get("id").toString(), ((Number) report.get("version")).longValue(), data);
        }
    }
}
