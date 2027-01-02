// 관리자 첫 화면에 보일 수를 역할에 맞는 것만 모은다. 수는 연결한 목록의 조건과 같다(관리자 운영 설계 6-7).
package kr.timebar.diary.operations;

import kr.timebar.diary.auth.AccountRole;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class AdminHomeService {
    /** 본인이 자기 계정에 한 일. 최근 관리자 조치에는 넣지 않고 감사 로그에서 본다. */
    private static final List<String> SELF_RECOVERY = List.of("RESET_CODE_ISSUE", "PASSWORD_RESET");
    private final AdminService admin;
    private final FeatureStore store;
    private final JdbcTemplate jdbc;

    public AdminHomeService(AdminService admin, FeatureStore store, JdbcTemplate jdbc) { this.admin = admin; this.store = store; this.jdbc = jdbc; }

    /** 역할에 없는 수는 응답에 넣지 않는다. 최고 관리자는 모두 받는다. */
    @Transactional(readOnly = true)
    public Map<String, Object> home() {
        var mine = admin.require(AccountRole.ADMIN_OPS, AccountRole.ADMIN_MENTOR_REVIEW, AccountRole.ADMIN_CONTENT, AccountRole.ADMIN_SYSTEM);
        boolean all = mine.contains(AccountRole.SUPER_ADMIN);
        Instant now = Instant.now();
        var todo = new LinkedHashMap<String, Object>();
        var result = new LinkedHashMap<String, Object>(Map.of("todo", todo));
        if (all || mine.contains(AccountRole.ADMIN_MENTOR_REVIEW)) todo.put("mentorApplications", count("mentor_application WHERE status = 'PENDING'"));
        if (all || mine.contains(AccountRole.ADMIN_OPS)) {
            todo.put("reports", store.marked(FeatureType.MODERATION, "decision", false, 0, 1).total() + count("mentor_report WHERE status = 'PENDING'"));
            var open = store.allOwners(FeatureType.TICKET).stream().filter(ticket -> !"ANSWERED".equals(ticket.get("status"))).toList();
            todo.put("overdueTickets", open.stream().filter(ticket -> Instant.parse(ticket.get("createdAt").toString()).isBefore(now.minus(Duration.ofHours(48)))).count());
            todo.put("openBugs", open.stream().filter(ticket -> TicketTriage.category(ticket).equals("BUG")).count());
            todo.put("newPosts", communityPosts(now, 1) + mentorPosts(now, 1));
            result.put("weekly", Map.of("communityPosts", communityPosts(now, 7), "mentorPosts", mentorPosts(now, 7),
                "mentorAnswers", count("mentor_reply WHERE kind = 'ANSWER' AND status <> 'DELETED' AND created_at >= ?", since(now, 7))));
        }
        var metrics = admin.metrics();
        result.put("members", Map.of("total", metrics.get("users"), "active", metrics.get("activeUsers")));
        if (all || mine.contains(AccountRole.ADMIN_SYSTEM)) result.put("recentAudit", store.latestExcept(FeatureStore.SYSTEM, FeatureType.AUDIT, "action", SELF_RECOVERY, 5).stream()
            .map(row -> Map.of("action", row.get("action"), "actor", row.get("actor"), "createdAt", row.get("createdAt"))).toList());
        return result;
    }

    private long communityPosts(Instant now, int days) { return store.countCreated(FeatureType.POST, now.minus(Duration.ofDays(days)).toString(), now.plusSeconds(1).toString()); }
    private long mentorPosts(Instant now, int days) { return count("mentor_post WHERE kind IN ('TIP', 'QUESTION') AND status <> 'DELETED' AND created_at >= ?", since(now, days)); }
    private long count(String rows, Object... values) { return jdbc.queryForObject("SELECT COUNT(*) FROM " + rows, Long.class, values); }
    private static LocalDateTime since(Instant now, int days) { return LocalDateTime.ofInstant(now.minus(Duration.ofDays(days)), ZoneOffset.UTC); }
}
