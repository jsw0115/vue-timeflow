// 30일 동안 심사하지 않은 선배 인증 신청을 하루 한 번 만료시키고 증빙을 지운다.
package kr.timebar.diary.mentor;

import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureType;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;

@Component
public class MentorEvidenceSweep {
    private static final Logger LOGGER = LoggerFactory.getLogger(MentorEvidenceSweep.class);
    private static final Duration PENDING_LIMIT = Duration.ofDays(30);

    private final UserRepository users;
    private final MentorStore mentors;
    private final FeatureStore store;
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;

    public MentorEvidenceSweep(UserRepository users, MentorStore mentors, FeatureStore store, JdbcTemplate jdbc, PlatformTransactionManager transactions) {
        this.users = users;
        this.mentors = mentors;
        this.store = store;
        this.jdbc = jdbc;
        this.transaction = new TransactionTemplate(transactions);
        transaction.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    }

    @Scheduled(cron = "${app.mentor.sweep-cron:0 20 4 * * *}")
    public void scheduled() {
        sweep(Instant.now());
    }

    /** 만료시킨 신청 수. 신청마다 따로 커밋하며, 실패한 신청은 다음 차례에 다시 한다. */
    public int sweep(Instant now) {
        var due = jdbc.queryForList("SELECT id, user_id FROM mentor_application WHERE status = 'PENDING' AND created_at <= ? ORDER BY created_at, id",
            MentorStore.utc(now.minus(PENDING_LIMIT)));
        int expired = 0;
        for (var row : due) {
            String id = (String) row.get("id");
            try {
                if (Boolean.TRUE.equals(transaction.execute(status -> expire(id, (String) row.get("user_id"), now)))) expired++;
            } catch (RuntimeException e) {
                // 예외 메시지에는 저장 값이 섞일 수 있어 종류만 남긴다
                LOGGER.warn("선배 신청 정리 실패 applicationId={} error={}", id, e.getClass().getSimpleName());
            }
        }
        return expired;
    }

    /** 계정 행을 먼저 잠그고, 그 사이에 결정·취소되지 않은 신청만 만료시킨다. */
    private boolean expire(String applicationId, String userId, Instant now) {
        users.findByIdForUpdate(userId);
        if (jdbc.update("UPDATE mentor_application SET status = 'EXPIRED', version = version + 1 WHERE id = ? AND status = 'PENDING'", applicationId) == 0) return false;
        mentors.purge(applicationId, now);
        store.create(userId, FeatureType.NOTIFICATION, Map.of("title", "선배 인증 신청이 30일 동안 심사되지 않아 만료됐어요. 다시 신청해 주세요.", "kind", "선배", "link", "/mentors/me", "read", false));
        return true;
    }
}
