// 선배 팁·질문·답글·프로필의 신고를 받고, 관리자가 30일 가리기·숨김·무시·경고·자격 해제로 처리한다.
package kr.timebar.diary.mentor;

import kr.timebar.diary.auth.AccountRole;
import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.feature.FeatureInput;
import kr.timebar.diary.feature.FeaturePage;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.operations.AdminService;
import kr.timebar.diary.operations.ReportIntake;
import kr.timebar.diary.security.CurrentUser;
import kr.timebar.diary.social.SocialService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * 관리자 응답·감사 기록·오류 문구에는 신고자를 넣지 않는다. 익명 작성자는 작성자 확인 응답에만 넣는다.
 * 잠금 순서는 계정(ID 순) → 신고 → 글 → 답글이다. 잠금 전에는 계정 entity를 읽지 않는다.
 */
@Service
public class MentorReportService {
    private static final AccountRole OPS = AccountRole.ADMIN_OPS;
    private static final Set<String> FIELDS = Set.of("targetKind", "targetId", "reason");

    private record Report(String id, String targetKind, String targetId, String reason, String reportedTitle, String reportedBody,
                          String checkedBy, Instant createdAt, boolean pending) { }

    /**
     * body가 null이면 대상 행이 없다. authorId가 비면 자료를 지운 계정의 글이거나 대상이 없다(purged).
     * hidden은 운영자가 이미 숨긴 것(답글은 숨긴 글 아래도), deleted는 작성자가 지운 것이다. hiddenAt은 30일 가리기를 한 때이고 기간이 지나도 남는다.
     */
    private record Target(String postId, String authorId, boolean anonymous, String title, String body, boolean hidden, boolean deleted, LocalDateTime hiddenAt) {
        boolean purged() { return authorId.isEmpty(); }
    }

    private static final Target MISSING = new Target(null, "", false, null, null, false, false, null);

    private final AdminService admin;
    private final UserRepository users;
    private final MentorContentService content;
    private final MentorProfileService profiles;
    private final MentorStore mentors;
    private final MentorReviewService reviews;
    private final ReportIntake intake;
    private final FeatureStore store;
    private final JdbcTemplate jdbc;

    public MentorReportService(AdminService admin, UserRepository users, MentorContentService content, MentorProfileService profiles,
                               MentorStore mentors, MentorReviewService reviews, ReportIntake intake, FeatureStore store, JdbcTemplate jdbc) {
        this.admin = admin;
        this.users = users;
        this.content = content;
        this.profiles = profiles;
        this.mentors = mentors;
        this.reviews = reviews;
        this.intake = intake;
        this.store = store;
        this.jdbc = jdbc;
    }

    /** 보이는 대상만(404), 남의 것만(400), 한 사람이 한 번만(409), 다른 신고와 합쳐 하루 20건까지(429) 신고한다. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String, Object> report(String userId, Map<String, Object> body) {
        FeatureInput.keys(body, FIELDS);
        FeatureInput.choice(body, "targetKind", "POST", "REPLY", "PROFILE");
        FeatureInput.choice(body, "reason", MentorValues.REPORT_REASONS.toArray(String[]::new));
        String kind = FeatureInput.text(body, "targetKind"), asked = FeatureInput.requiredText(body, "targetId"), authorId = target(kind, asked).authorId();
        intake.lock(userId, authorId);
        var account = users.findByIdForUpdate(userId).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        if (!account.isActive()) throw new ApiException(ErrorCode.ACCOUNT_DISABLED);
        // MySQL은 ID를 대소문자 없이 비교한다. 읽은 행의 ID를 저장한다
        var target = kind.equals("PROFILE") ? profiles.visible(userId, asked) : content.reportable(userId, kind, asked);
        if (userId.equals(target.authorId())) FeatureInput.fail("내 글은 신고할 수 없어요.");
        String id = UlidGenerator.newUlid();
        // 신고를 받은 때의 글을 함께 남긴다. 답글의 질문 제목은 남의 글이라 남기지 않고, 프로필은 글이 아니다
        var wording = kind.equals("PROFILE") ? MISSING : target(kind, target.id());
        intake.file(userId, authorId, "이미 신고했어요.",
            () -> jdbc.queryForObject("SELECT COUNT(*) FROM mentor_report WHERE target_kind = ? AND target_id = ? AND reporter_id = ?", Integer.class, kind, target.id(), userId) > 0,
            () -> jdbc.update("INSERT INTO mentor_report (id, target_kind, target_id, reporter_id, reason, reported_title, reported_body, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)",
                id, kind, target.id(), userId, body.get("reason"), kind.equals("POST") ? wording.title() : null, wording.body(), MentorStore.utc(Instant.now())));
        return Map.of("id", id);
    }

    /** 대기 신고 한 쪽(오래된 순). 익명이 아닐 때만 작성자를 넣는다. authorChecked는 지금 관리자가 확인했는지다. */
    @Transactional(readOnly = true)
    public FeaturePage list(int page, int size) {
        admin.require(OPS);
        FeaturePage.check(page, size);
        String me = CurrentUser.id();
        var reports = jdbc.query("SELECT * FROM mentor_report WHERE status = 'PENDING' ORDER BY created_at, id LIMIT ? OFFSET ?", (rs, row) -> report(rs), size, (long) page * size);
        long total = jdbc.queryForObject("SELECT COUNT(*) FROM mentor_report WHERE status = 'PENDING'", Long.class);
        var targets = reports.stream().map(this::target).toList();
        var names = users.findAllById(targets.stream().filter(target -> !target.anonymous() && !target.authorId().isEmpty())
            .map(Target::authorId).distinct().toList()).stream().collect(Collectors.toMap(UserEntity::getId, UserEntity::getNickname));
        return new FeaturePage(java.util.stream.IntStream.range(0, reports.size()).mapToObj(index -> {
            var report = reports.get(index);
            var target = targets.get(index);
            var view = new LinkedHashMap<String, Object>();
            view.put("id", report.id());
            view.put("targetKind", report.targetKind());
            view.put("targetId", report.targetId());
            view.put("reason", report.reason());
            if (target.title() != null) view.put("title", target.title());
            view.put("body", target.body());
            view.put("reportedTitle", report.reportedTitle());
            view.put("reportedBody", report.reportedBody());
            view.put("hiddenAt", MentorContentService.hiddenAt(target.hiddenAt()));
            view.put("anonymous", target.anonymous());
            view.put("authorChecked", me.equals(report.checkedBy()));
            view.put("purged", target.purged());
            if (!target.anonymous() && names.containsKey(target.authorId()))
                view.put("author", Map.of("userId", target.authorId(), "nickname", names.get(target.authorId())));
            view.put("createdAt", report.createdAt().toString());
            return (Map<String, Object>) view;
        }).toList(), page, size, total);
    }

    /** 익명 글의 작성자를 확인한다. 누가 어느 글을 봤는지만 감사 기록에 남긴다. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String, Object> author(String reportId) {
        var found = find(reportId);
        reportId = found.id(); // 경로의 글자는 대소문자가 다를 수 있다
        String authorId = lockAccounts(target(found));
        admin.require(OPS);
        jdbc.queryForList("SELECT id FROM mentor_report WHERE id = ? FOR UPDATE", String.class, reportId);
        var report = find(reportId);
        var target = target(report);
        if (!report.pending()) throw new ApiException(ErrorCode.CONFLICT, "이미 처리한 신고예요.");
        if (!target.anonymous()) throw new ApiException(ErrorCode.CONFLICT, "익명 글의 신고에서만 작성자를 확인해요.");
        if (authorId.isEmpty() || !authorId.equals(target.authorId())) throw new ApiException(ErrorCode.CONFLICT, "작성자 자료가 없어요.");
        jdbc.update("UPDATE mentor_report SET author_checked_by = ?, author_checked_at = ? WHERE id = ?", CurrentUser.id(), MentorStore.utc(Instant.now()), reportId);
        admin.audit("MENTOR_ANON_AUTHOR_VIEW", report.targetId(), Map.of());
        return Map.of("userId", authorId, "nickname", users.findById(authorId).map(UserEntity::getNickname).orElse(""));
    }

    /** 처리하면 같은 대상의 대기 신고를 함께 닫고 신고자마다 결과를 알린다. 거절은 모두 쓰기 전에 한다. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String, Object> handle(String reportId, Map<String, Object> body) {
        var found = find(reportId);
        reportId = found.id(); // 경로의 글자는 대소문자가 다를 수 있다
        String authorId = lockAccounts(target(found));
        admin.require(OPS);
        FeatureInput.keys(body, Set.of("action"));
        FeatureInput.choice(body, "action", "TEMP_HIDE", "HIDE", "IGNORE", "WARN", "REVOKE");
        String action = FeatureInput.text(body, "action"), me = CurrentUser.id();
        if (action.equals("TEMP_HIDE") && found.targetKind().equals("PROFILE")) FeatureInput.fail("30일 가리기는 글과 답변·댓글에만 쓸 수 있어요.");

        var waiting = jdbc.queryForList("SELECT id, reporter_id FROM mentor_report WHERE target_kind = ? AND target_id = ? AND status = 'PENDING' ORDER BY id FOR UPDATE",
            found.targetKind(), found.targetId());
        if (waiting.stream().noneMatch(row -> row.get("id").equals(found.id()))) throw new ApiException(ErrorCode.CONFLICT, "이미 처리한 신고예요.");
        var report = find(reportId);
        String postId = target(report).postId();
        if (postId != null) jdbc.queryForList("SELECT id FROM mentor_post WHERE id = ? FOR UPDATE", String.class, postId);
        var target = target(report);
        // 잠그는 사이에 자료가 지워졌으면 다시 누른다
        if (!authorId.isEmpty() && !authorId.equals(target.authorId())) throw new ApiException(ErrorCode.CONFLICT);

        // 순서를 바꾸지 않는다. 확인 전의 익명 글은 작성자가 선배인지에 따라 다른 답을 주면 안 된다
        if (me.equals(authorId)) throw new ApiException(ErrorCode.CONFLICT, "내 글의 신고는 직접 처리할 수 없어요.");
        if (action.equals("REVOKE") && target.anonymous() && !me.equals(report.checkedBy()))
            throw new ApiException(ErrorCode.CONFLICT, "익명 글은 작성자를 확인한 뒤에 자격을 해제할 수 있어요.");
        if ((action.equals("REVOKE") || action.equals("WARN")) && authorId.isEmpty())
            throw new ApiException(ErrorCode.CONFLICT, "작성자 자료가 없어 이 처리를 할 수 없어요.");
        if (action.equals("REVOKE") && mentors.approval(authorId).isEmpty()) throw new ApiException(ErrorCode.CONFLICT, "선배가 아닌 작성자예요.");
        if (action.equals("TEMP_HIDE")) return hideForNow(report, target, authorId);

        boolean hides = action.equals("HIDE") || action.equals("REVOKE");
        boolean hidden = hides && hide(report, target) > 0;
        if (!hides && !report.targetKind().equals("PROFILE")) jdbc.update("UPDATE " + table(report) + " SET hidden_at = NULL WHERE id = ?", report.targetId());
        if (action.equals("REVOKE")) reviews.revoke(authorId, reportId);
        if (action.equals("WARN")) MentorNotices.send(store, authorId, "신고가 들어온 내 글이나 프로필을 확인한 운영자가 경고했어요. 글쓰기 규칙을 지켜 주세요.", "/mentors");
        // 가리거나 해제한 사실은 쓴 사람에게도 알린다(정보통신망법 제44조의2 제2항). 누가 신고했는지는 알리지 않는다
        if (!authorId.isEmpty() && action.equals("REVOKE"))
            MentorNotices.send(store, authorId, "운영 기준에 맞지 않아 " + (hidden ? "내 선배 글이나 프로필을 숨기고 선배 자격을 해제했어요." : "선배 자격을 해제했어요.")
                + " 이의가 있으면 문의로 알려 주세요.", "/settings/support");
        else if (!authorId.isEmpty() && hidden) tellHidden(authorId);

        // 신고자에게는 바뀐 행 수가 아니라 대상의 상태를 말한다. 지운 질문을 가리면 남은 답변이 가려지므로 조치한 것이다
        boolean gone = !target.hidden() && (target.purged() || target.deleted() && !(hides && report.targetKind().equals("POST")));
        String result = gone ? "신고한 내용은 이미 지워졌어요."
            : action.equals("IGNORE") && !target.hidden() ? "신고한 내용을 확인했고, 운영 기준에 어긋나지 않아 그대로 두었어요." : "신고한 내용을 확인하고 조치했어요.";
        close(waiting, action, result);
        admin.audit("MENTOR_REPORT", reportId, Map.of("action", action));
        return Map.of("id", reportId, "action", action);
    }

    /** 판단하기 어려운 글을 30일 동안 쓴 사람에게만 보인다(정보통신망법 제44조의2 제4항). 신고는 대기로 두고 신고자에게는 처리를 마칠 때 알린다. 채택은 지우지 않는다. */
    private Map<String, Object> hideForNow(Report report, Target target, String authorId) {
        if (target.purged() || target.deleted() || target.hidden()) throw new ApiException(ErrorCode.CONFLICT, "이미 숨기거나 지운 글이에요.");
        if (target.hiddenAt() != null) throw new ApiException(ErrorCode.CONFLICT, SocialService.ALREADY_HIDDEN);
        var at = MentorStore.utc(Instant.now());
        jdbc.update("UPDATE " + table(report) + " SET hidden_at = ? WHERE id = ?", at, report.targetId());
        if (!authorId.isEmpty()) MentorNotices.send(store, authorId, AdminService.HIDDEN_NOTICE, "/settings/support");
        admin.audit("MENTOR_REPORT", report.id(), Map.of("action", "TEMP_HIDE"));
        var view = new LinkedHashMap<String, Object>();
        view.put("id", report.id());
        view.put("action", "TEMP_HIDE");
        view.put("hiddenAt", at.toInstant(ZoneOffset.UTC).toString());
        return view;
    }

    private static String table(Report report) { return report.targetKind().equals("POST") ? "mentor_post" : "mentor_reply"; }

    /** 새 글 목록에서 선배 글을 숨긴다. 그 글의 대기 신고를 함께 닫고 작성자와 신고자에게 알린다. 거절은 모두 쓰기 전에 한다. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void removePost(String postId, long version) {
        String authorId = lockAccounts(target("POST", postId));
        admin.require(OPS);
        var waiting = jdbc.queryForList("SELECT id, reporter_id FROM mentor_report WHERE target_kind = 'POST' AND target_id = ? AND status = 'PENDING' ORDER BY id FOR UPDATE", postId);
        var post = jdbc.queryForList("SELECT id, status, version FROM mentor_post WHERE id = ? FOR UPDATE", postId)
            .stream().findFirst().orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        if (List.of("HIDDEN", "DELETED").contains((String) post.get("status"))) throw new ApiException(ErrorCode.CONFLICT, "이미 숨기거나 지운 글이에요.");
        if (((Number) post.get("version")).longValue() != version) throw new ApiException(ErrorCode.CONFLICT);
        if (!waiting.isEmpty() && CurrentUser.id().equals(authorId)) throw new ApiException(ErrorCode.CONFLICT, "내 글의 신고는 직접 처리할 수 없어요.");
        String id = (String) post.get("id"); // 경로의 글자는 대소문자가 다를 수 있다
        jdbc.update("UPDATE mentor_post SET status = 'HIDDEN', version = version + 1 WHERE id = ?", id);
        if (!authorId.isEmpty()) tellHidden(authorId);
        close(waiting, "HIDE", "신고한 내용을 확인하고 조치했어요.");
        admin.audit("POST_REMOVE", id, Map.of("kind", "MENTOR", "id", id));
    }

    private void tellHidden(String authorId) {
        MentorNotices.send(store, authorId, "운영 기준에 맞지 않아 내 선배 글이나 프로필을 숨겼어요. 이의가 있으면 문의로 알려 주세요.", "/settings/support");
    }

    /** 잠근 대기 신고를 닫으며 신고할 때의 글을 비우고 신고자마다 결과를 알린다. 잠근 뒤에 들어온 신고는 대기로 남긴다(조건으로 닫으면 그 신고자는 결과를 못 받는다). */
    private void close(List<Map<String, Object>> waiting, String action, String result) {
        var now = MentorStore.utc(Instant.now());
        for (var row : waiting) {
            jdbc.update("UPDATE mentor_report SET status = 'DONE', handler_id = ?, action = ?, handled_at = ?, reported_title = NULL, reported_body = NULL WHERE id = ?", CurrentUser.id(), action, now, row.get("id"));
            MentorNotices.send(store, (String) row.get("reporter_id"), result, "/mentors");
        }
    }

    /** 이름이 보이는 글·답글·프로필이 받은 신고 수(상태와 상관없이). 익명의 판단은 {@link MentorContentService#anonymous}와 같다. */
    static Map<String, Long> namedCounts(JdbcTemplate jdbc) {
        var counts = new HashMap<String, Long>();
        Stream.of(
            "SELECT p.author_id, COUNT(*) FROM mentor_report x JOIN mentor_post p ON p.id = x.target_id WHERE x.target_kind = 'POST' AND p.anonymous = FALSE GROUP BY p.author_id",
            "SELECT r.author_id, COUNT(*) FROM mentor_report x JOIN mentor_reply r ON r.id = x.target_id JOIN mentor_post p ON p.id = r.post_id"
                + " WHERE x.target_kind = 'REPLY' AND NOT (p.anonymous = TRUE AND r.author_id = p.author_id) GROUP BY r.author_id",
            "SELECT x.target_id, COUNT(*) FROM mentor_report x WHERE x.target_kind = 'PROFILE' GROUP BY x.target_id"
        ).forEach(sql -> jdbc.query(sql, rs -> { counts.merge(rs.getString(1), rs.getLong(2), Long::sum); }));
        return counts;
    }

    /** 관리자와 작성자를 ID 순으로 잠근다. 작성자 계정이 없으면 관리자만 잠그고 빈 문자열을 준다. */
    private String lockAccounts(Target target) {
        String authorId = users.findStoredId(target.authorId()).orElse("");
        admin.lockedWithActor(authorId.isEmpty() ? CurrentUser.id() : authorId, false);
        return authorId;
    }

    /**
     * 가린 행 수를 돌려준다. 작성자가 지운 글(POST)도 HIDDEN으로 바꿔 남은 답변·댓글까지 안 보이게 한다.
     * 지운 답글은 DELETED 그대로 둔다(HIDDEN은 지우지 않은 남의 답변처럼 세어진다).
     */
    private int hide(Report report, Target target) {
        return switch (report.targetKind()) {
            case "POST" -> jdbc.update("UPDATE mentor_post SET status = 'HIDDEN', version = version + 1 WHERE id = ? AND status <> 'HIDDEN'", report.targetId());
            case "REPLY" -> {
                jdbc.update("UPDATE mentor_post SET accepted_reply_id = NULL WHERE id = ? AND accepted_reply_id = ?", target.postId(), report.targetId());
                yield jdbc.update("UPDATE mentor_reply SET status = 'HIDDEN', version = version + 1 WHERE id = ? AND status = 'VISIBLE'", report.targetId());
            }
            default -> jdbc.update("UPDATE mentor_profile SET status = 'HIDDEN', version = version + 1 WHERE user_id = ? AND status <> 'HIDDEN'", report.targetId());
        };
    }

    private Report find(String id) {
        return jdbc.query("SELECT * FROM mentor_report WHERE id = ?", (rs, row) -> report(rs), id)
            .stream().findFirst().orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
    }

    private static Report report(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new Report(rs.getString("id"), rs.getString("target_kind"), rs.getString("target_id"), rs.getString("reason"),
            rs.getString("reported_title"), rs.getString("reported_body"), rs.getString("author_checked_by"), rs.getObject("created_at", LocalDateTime.class).toInstant(ZoneOffset.UTC), "PENDING".equals(rs.getString("status")));
    }

    /** 가시성과 상관없이 읽는다(관리자). */
    private Target target(Report report) { return target(report.targetKind(), report.targetId()); }

    private Target target(String kind, String id) {
        return switch (kind) {
            case "POST" -> jdbc.query("SELECT id, author_id, anonymous, title, body, status, hidden_at FROM mentor_post WHERE id = ?", (rs, row) -> new Target(rs.getString("id"), rs.getString("author_id"),
                    MentorContentService.anonymous(rs.getBoolean("anonymous"), rs.getString("author_id"), rs.getString("author_id")), rs.getString("title"), rs.getString("body"),
                    "HIDDEN".equals(rs.getString("status")), "DELETED".equals(rs.getString("status")), rs.getObject("hidden_at", LocalDateTime.class)), id)
                .stream().findFirst().orElse(MISSING);
            case "REPLY" -> jdbc.query("SELECT p.id, p.author_id AS asker, p.anonymous, p.title, p.status AS post_status, r.author_id, r.body, r.status, r.hidden_at FROM mentor_reply r JOIN mentor_post p ON p.id = r.post_id WHERE r.id = ?",
                    (rs, row) -> new Target(rs.getString("id"), rs.getString("author_id"),
                        MentorContentService.anonymous(rs.getBoolean("anonymous"), rs.getString("asker"), rs.getString("author_id")), rs.getString("title"), rs.getString("body"),
                        "HIDDEN".equals(rs.getString("status")) || "VISIBLE".equals(rs.getString("status")) && "HIDDEN".equals(rs.getString("post_status")),
                        "DELETED".equals(rs.getString("status")), rs.getObject("hidden_at", LocalDateTime.class)), id)
                .stream().findFirst().orElse(MISSING);
            default -> jdbc.query("SELECT user_id, intro, job_sub, industry, status FROM mentor_profile WHERE user_id = ?", (rs, row) -> new Target(null, rs.getString("user_id"), false, null,
                    Stream.of(rs.getString("intro"), rs.getString("job_sub"), rs.getString("industry")).filter(java.util.Objects::nonNull).collect(Collectors.joining("\n")),
                    "HIDDEN".equals(rs.getString("status")), false, null), id)
                .stream().findFirst().orElse(MISSING);
        };
    }
}
