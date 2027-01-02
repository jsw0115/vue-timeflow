// 관리자의 새 글 목록(커뮤니티·선배)을 읽고 지운다. 본문은 응답에만 담고 따로 저장하지 않는다.
package kr.timebar.diary.operations;

import kr.timebar.diary.auth.AccountRole;
import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.feature.FeatureInput;
import kr.timebar.diary.feature.FeaturePage;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.mentor.MentorReportService;
import kr.timebar.diary.social.SocialService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class AdminPostService {
    private static final AccountRole OPS = AccountRole.ADMIN_OPS;

    private final AdminService admin;
    private final FeatureStore store;
    private final JdbcTemplate jdbc;
    private final SocialService social;
    private final UserRepository users;
    private final MentorReportService mentorReports;

    public AdminPostService(AdminService admin, FeatureStore store, JdbcTemplate jdbc, SocialService social, UserRepository users, MentorReportService mentorReports) {
        this.admin = admin;
        this.store = store;
        this.jdbc = jdbc;
        this.social = social;
        this.users = users;
        this.mentorReports = mentorReports;
    }

    /** 커뮤니티(비공개 포함)의 글을 새것부터 준다. */
    @Transactional(readOnly = true)
    public FeaturePage communityPosts(int page, int size) {
        admin.require(OPS);
        var found = store.newest(FeatureType.POST, page, size);
        // shortcut: 대기 신고와 댓글은 쪽을 열 때마다 통째로 읽는다. 수천 건이 되면 DB에서 글별로 센다
        var pending = store.allOwners(FeatureType.MODERATION).stream().filter(row -> !row.containsKey("decision") && row.containsKey("postId"))
            .collect(Collectors.groupingBy(row -> row.get("postId").toString(), Collectors.counting()));
        var communities = new HashMap<String, Map<String, Object>>();
        var comments = new HashMap<Object, Long>();
        for (var post : found.items()) communities.computeIfAbsent(post.get("ownerId").toString(), id -> {
            for (var comment : store.all(id, FeatureType.COMMENT)) comments.merge(comment.get("postId"), 1L, Long::sum);
            return store.optional(FeatureStore.SYSTEM, FeatureType.COMMUNITY, id).orElse(Map.of());
        });
        return new FeaturePage(found.items().stream().map(post -> {
            String community = post.get("ownerId").toString(), author = Objects.toString(post.get("authorId"), "");
            var row = new LinkedHashMap<String, Object>();
            row.put("id", post.get("id"));
            row.put("communityId", community);
            row.put("communityTitle", communities.get(community).get("title"));
            row.put("visibility", communities.get(community).get("visibility"));
            row.put("authorId", author);
            row.put("authorName", social.nickname(author));
            row.put("title", post.get("title"));
            row.put("body", post.get("body"));
            row.put("createdAt", post.get("createdAt"));
            row.put("hiddenAt", SocialService.hidden(post) ? post.get("hiddenAt") : null);
            row.put("commentCount", comments.getOrDefault(post.get("id"), 0L));
            row.put("pendingReports", pending.getOrDefault(post.get("id").toString(), 0L));
            row.put("version", post.get("version"));
            return (Map<String, Object>) row;
        }).toList(), page, size, found.total());
    }

    /** 글과 댓글·좋아요를 지우고 댓글 신고까지 닫는다. 잠금은 관리자 계정, 신고(ID 순), 글 순서다. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void removeCommunityPost(String community, String post, long version) {
        admin.requireLiveActor();
        admin.require(OPS);
        String id = store.get(community, FeatureType.POST, post).get("id").toString(); // 경로의 글자는 대소문자가 다를 수 있다
        var reports = store.mentioning(FeatureType.MODERATION, "postId", id).stream()
            .sorted(Comparator.comparing((Map<String, Object> row) -> row.get("id").toString()).thenComparing(row -> row.get("ownerId").toString()))
            .map(row -> Map.entry(row.get("ownerId").toString(), store.lockIfPresent(row.get("ownerId").toString(), FeatureType.MODERATION, row.get("id").toString())))
            .toList();
        var found = store.lock(community, FeatureType.POST, id);
        if (((Number) found.get("version")).longValue() != version) throw new ApiException(ErrorCode.CONFLICT);
        var waiting = reports.stream().filter(report -> report.getValue().filter(row -> !row.containsKey("decision")).isPresent()).toList();
        // 글쓴이와, 함께 지워지는 댓글 가운데 신고된 것의 글쓴이에게 한 번씩 알린다
        var authors = new LinkedHashSet<String>();
        for (var report : waiting) {
            String comment = FeatureInput.text(report.getValue().orElseThrow(), "commentId");
            if (!comment.isEmpty()) store.optional(community, FeatureType.COMMENT, comment).ifPresent(row -> authors.add(Objects.toString(row.get("authorId"), "")));
        }
        social.removeReported(community, id, "").ifPresent(authors::add);
        authors.forEach(admin::tellRemoved);
        for (var report : waiting) admin.closeReport(report.getKey(), report.getValue().orElseThrow(), "REMOVE");
        admin.audit("POST_REMOVE", id, Map.of("kind", "COMMUNITY", "id", id));
    }

    private record MentorPost(String id, String kind, String authorId, boolean anonymous, String title, String body, String createdAt, String status, LocalDateTime hiddenAt, long pendingReports, long version) { }

    /** 선배 팁·질문을 새것부터 준다. 작성자가 지운 글은 빼고, 익명 글에는 작성자 칸을 넣지 않는다. */
    @Transactional(readOnly = true)
    public FeaturePage mentorPosts(int page, int size) {
        admin.require(OPS);
        FeaturePage.check(page, size);
        long total = jdbc.queryForObject("SELECT COUNT(*) FROM mentor_post WHERE status <> 'DELETED'", Long.class);
        var posts = jdbc.query("SELECT p.id, p.kind, p.author_id, p.anonymous, p.title, p.body, p.created_at, p.status, p.version,"
                // 숨긴 글은 상태로 보이므로 30일 가리기는 따로 알리지 않는다
                + " CASE WHEN p.status = 'VISIBLE' AND p.hidden_at > ? THEN p.hidden_at END AS hidden_at,"
                + " (SELECT COUNT(*) FROM mentor_report x WHERE x.target_kind = 'POST' AND x.target_id = p.id AND x.status = 'PENDING') AS pending"
                + " FROM mentor_post p WHERE p.status <> 'DELETED' ORDER BY p.created_at DESC, p.id LIMIT ? OFFSET ?",
            (rs, index) -> new MentorPost(rs.getString("id"), rs.getString("kind"), rs.getString("author_id"), rs.getBoolean("anonymous"), rs.getString("title"), rs.getString("body"),
                rs.getObject("created_at", LocalDateTime.class).toInstant(ZoneOffset.UTC).toString(), rs.getString("status"), rs.getObject("hidden_at", LocalDateTime.class), rs.getLong("pending"), rs.getLong("version")),
            LocalDateTime.ofInstant(Instant.now().minus(SocialService.HIDDEN), ZoneOffset.UTC), size, (long) page * size);
        var names = users.findAllById(posts.stream().filter(post -> !post.anonymous() && !post.authorId().isEmpty()).map(MentorPost::authorId).distinct().toList())
            .stream().collect(Collectors.toMap(UserEntity::getId, UserEntity::getNickname));
        return new FeaturePage(posts.stream().map(post -> {
            var row = new LinkedHashMap<String, Object>();
            row.put("id", post.id());
            row.put("kind", post.kind());
            row.put("title", post.title());
            row.put("body", post.body());
            row.put("anonymous", post.anonymous());
            if (!post.anonymous() && !post.authorId().isEmpty()) {
                row.put("authorId", post.authorId());
                row.put("authorName", names.getOrDefault(post.authorId(), ""));
            }
            row.put("createdAt", post.createdAt());
            row.put("status", post.status());
            row.put("hiddenAt", post.hiddenAt() == null ? null : post.hiddenAt().toInstant(ZoneOffset.UTC).toString());
            row.put("pendingReports", post.pendingReports());
            row.put("version", post.version());
            return (Map<String, Object>) row;
        }).toList(), page, size, total);
    }

    public void removeMentorPost(String post, long version) {
        if (version < 1) FeatureInput.fail("version은 1 이상입니다.");
        mentorReports.removePost(post, version);
    }
}
