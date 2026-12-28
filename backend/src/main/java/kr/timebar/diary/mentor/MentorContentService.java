// 선배 팁을 쓰고 고치고 지우며, 보이는 글만 목록·검색·상세로 읽는다. 글쓰기 규칙 동의도 받는다.
package kr.timebar.diary.mentor;

import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.BlockedWords;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.feature.FeatureInput;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/** 쓰기는 작성자 계정 행을 먼저 잠근다. 잠금 순서는 계정 → 신고 → 글 → 답글이다. */
@Service
public class MentorContentService {
    static final int PAGE_SIZE = 20, TITLE_LIMIT = 100, BODY_LIMIT = 5000;
    private static final Set<String> CREATE_FIELDS = Set.of("kind", "title", "body", "topic", "jobGroup", "anonymous");
    private static final Set<String> EDIT_FIELDS = Set.of("title", "body", "topic", "jobGroup", "version");

    /** 답변·댓글(별칭 r)이 보이는 조건. */
    static final String VISIBLE_REPLY = "r.status = 'VISIBLE'";
    private static final String SELECT = "SELECT p.id, p.kind, p.author_id, p.anonymous, p.title, p.body, p.topic, p.job_group, p.accepted_reply_id, p.created_at, p.edited_at, p.version,"
        + " (SELECT COUNT(*) FROM mentor_reply r WHERE r.post_id = p.id AND r.kind = 'ANSWER' AND " + VISIBLE_REPLY + ") AS answer_count,"
        // 팁은 글이 받은 수, 질문은 답변들이 받은 수의 합
        + " CASE WHEN p.kind = 'TIP' THEN (SELECT COUNT(*) FROM mentor_helpful h WHERE h.target_kind = 'TIP' AND h.target_id = p.id)"
        + " ELSE (SELECT COUNT(*) FROM mentor_helpful h JOIN mentor_reply r ON r.id = h.target_id WHERE h.target_kind = 'ANSWER' AND r.post_id = p.id AND " + VISIBLE_REPLY + ")"
        + " END AS helpful_count FROM mentor_post p WHERE ";

    record Condition(String sql, List<Object> args) { }

    private record Post(String id, String kind, String authorId, boolean anonymous, String title, String body, String topic, String jobGroup,
                        String acceptedReplyId, Instant createdAt, boolean edited, long version, long answerCount, long helpfulCount) { }

    private static final RowMapper<Post> POST = (rs, row) -> new Post(rs.getString("id"), rs.getString("kind"), rs.getString("author_id"),
        rs.getBoolean("anonymous"), rs.getString("title"), rs.getString("body"), rs.getString("topic"), rs.getString("job_group"),
        rs.getString("accepted_reply_id"), rs.getObject("created_at", LocalDateTime.class).toInstant(ZoneOffset.UTC),
        rs.getObject("edited_at") != null, rs.getLong("version"), rs.getLong("answer_count"), rs.getLong("helpful_count"));

    private final UserRepository users;
    private final MentorStore mentors;
    private final MentorView authors;
    private final JdbcTemplate jdbc;

    public MentorContentService(UserRepository users, MentorStore mentors, MentorView authors, JdbcTemplate jdbc) {
        this.users = users;
        this.mentors = mentors;
        this.authors = authors;
        this.jdbc = jdbc;
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void agree(String userId) {
        lockWriter(userId);
        if (!mentors.rulesAgreed(userId))
            jdbc.update("INSERT INTO mentor_rules_agreement (user_id, agreed_at) VALUES (?, ?)", userId, MentorStore.utc(Instant.now()));
    }

    @Transactional(readOnly = true)
    public Map<String, Object> list(String viewer, String kind, String topic, String jobGroup, String query, String sort, int page) {
        if (kind != null && !kind.equals("TIP") && !kind.equals("QUESTION")) FeatureInput.fail("kind 값을 확인해주세요.");
        if (topic != null && !MentorValues.TOPICS.contains(topic)) FeatureInput.fail("주제를 확인해주세요.");
        if (jobGroup != null && !MentorValues.JOB_GROUPS.contains(jobGroup)) FeatureInput.fail("직무를 확인해주세요.");
        if (!sort.equals("latest") && !sort.equals("helpful")) FeatureInput.fail("sort 값을 확인해주세요.");
        if (page < 0) FeatureInput.fail("page 값을 확인해주세요.");

        var visible = visiblePost(jdbc);
        var sql = new StringBuilder(SELECT).append(visible.sql());
        var args = new ArrayList<>(visible.args());
        if (kind != null) { sql.append(" AND p.kind = ?"); args.add(kind); }
        if (topic != null) { sql.append(" AND p.topic = ?"); args.add(topic); }
        if (jobGroup != null) { sql.append(" AND p.job_group = ?"); args.add(jobGroup); }
        if (query != null && !query.isBlank()) {
            // 검색어의 %와 _는 글자 그대로 찾는다
            String like = "%" + query.strip().replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%";
            sql.append(" AND (p.title LIKE ? ESCAPE '!' OR p.body LIKE ? ESCAPE '!')");
            args.add(like);
            args.add(like);
        }
        sql.append(" ORDER BY ").append(sort.equals("helpful") ? "helpful_count DESC, " : "").append("p.created_at DESC, p.id DESC LIMIT ? OFFSET ?");
        args.add(PAGE_SIZE + 1);
        args.add((long) page * PAGE_SIZE);

        var found = jdbc.query(sql.toString(), POST, args.toArray());
        var now = Instant.now();
        var view = new LinkedHashMap<String, Object>();
        view.put("items", found.stream().limit(PAGE_SIZE).map(post -> item(post, viewer, now)).toList());
        view.put("page", page);
        view.put("hasNext", found.size() > PAGE_SIZE);
        return view;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> get(String viewer, String id) {
        return detail(viewer, find(id).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND)));
    }

    /** shortcut: 지금은 팁만 받는다. 질문은 하루 한도·익명 규칙과 함께 연다. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String, Object> create(String userId, Map<String, Object> body) {
        var account = lockWriter(userId);
        FeatureInput.keys(body, CREATE_FIELDS);
        FeatureInput.choice(body, "kind", "TIP");
        requireMentor(account);
        requireAgreement(userId);
        Object anonymous = body.get("anonymous");
        if (anonymous != null && !Boolean.FALSE.equals(anonymous)) FeatureInput.fail("팁은 익명으로 쓸 수 없어요.");
        var values = content(body);

        String id = UlidGenerator.newUlid();
        jdbc.update("INSERT INTO mentor_post (id, kind, author_id, anonymous, title, body, topic, job_group, status, created_at, version)"
                + " VALUES (?, 'TIP', ?, FALSE, ?, ?, ?, ?, 'VISIBLE', ?, 1)",
            id, userId, values.get(0), values.get(1), values.get(2), values.get(3), MentorStore.utc(Instant.now()));
        return get(userId, id);
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String, Object> update(String userId, String id, Map<String, Object> body) {
        var account = lockWriter(userId);
        var visible = visiblePost(jdbc);
        var args = new ArrayList<Object>(List.of(id));
        args.addAll(visible.args());
        var post = jdbc.queryForList("SELECT p.author_id, p.kind FROM mentor_post p WHERE p.id = ? AND " + visible.sql() + " FOR UPDATE", args.toArray())
            .stream().findFirst().orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        if (!userId.equals(post.get("author_id"))) throw new ApiException(ErrorCode.FORBIDDEN);
        if ("TIP".equals(post.get("kind"))) requireMentor(account);
        requireAgreement(userId);
        FeatureInput.keys(body, EDIT_FIELDS);
        long version = FeatureInput.version(body);
        var values = content(body);

        if (jdbc.update("UPDATE mentor_post SET title = ?, body = ?, topic = ?, job_group = ?, edited_at = ?, version = version + 1 WHERE id = ? AND version = ?",
                values.get(0), values.get(1), values.get(2), values.get(3), MentorStore.utc(Instant.now()), id, version) == 0)
            throw new ApiException(ErrorCode.CONFLICT);
        return get(userId, id);
    }

    /** 자격이 끝났거나 탈퇴를 신청했어도 지울 수 있다. 행은 남기고 제목·본문을 비운다. 숨긴 글은 작성자에게도 없는 글이다. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void delete(String userId, String id) {
        lockActive(userId);
        var author = jdbc.queryForList("SELECT author_id FROM mentor_post WHERE id = ? AND status = 'VISIBLE' FOR UPDATE", String.class, id);
        if (author.isEmpty()) throw new ApiException(ErrorCode.NOT_FOUND);
        if (!author.contains(userId)) throw new ApiException(find(id).isPresent() ? ErrorCode.FORBIDDEN : ErrorCode.NOT_FOUND);
        jdbc.update("UPDATE mentor_post SET status = 'DELETED', title = '', body = '', version = version + 1 WHERE id = ?", id);
    }

    /**
     * 글(별칭 p)이 보이는 조건. 목록·검색·개수·상세·고칠 대상이 모두 이것을 쓴다.
     * 닫힌 계정의 팁은 숨기고 질문은 남긴다. users는 collation이 달라 조인하지 않고 ID를 먼저 읽어 바인딩한다.
     * shortcut: 닫힌 계정 전부를 읽는다. 수천 개가 되면 팁 작성자만 먼저 추린다.
     * 다른 서비스도 베끼지 말고 이것을 부른다. 프록시를 타지 않도록 static이다.
     */
    static Condition visiblePost(JdbcTemplate jdbc) {
        var closed = jdbc.queryForList("SELECT id FROM users WHERE st <> 'ACTIVE' OR wd_req_utc IS NOT NULL", String.class);
        String sql = "p.status = 'VISIBLE'";
        if (!closed.isEmpty()) sql += " AND (p.kind <> 'TIP' OR p.author_id NOT IN (" + String.join(",", Collections.nCopies(closed.size(), "?")) + "))";
        return new Condition(sql, List.copyOf(closed));
    }

    private Optional<Post> find(String id) {
        var visible = visiblePost(jdbc);
        var args = new ArrayList<Object>(List.of(id));
        args.addAll(visible.args());
        return jdbc.query(SELECT + "p.id = ? AND " + visible.sql(), POST, args.toArray()).stream().findFirst();
    }

    private Map<String, Object> item(Post post, String viewer, Instant now) {
        var view = new LinkedHashMap<String, Object>();
        view.put("id", post.id());
        view.put("kind", post.kind());
        view.put("title", post.title());
        view.put("topic", post.topic());
        view.put("jobGroup", post.jobGroup());
        view.put("author", authors.author(post.authorId(), post.anonymous(), "anonymous", now));
        view.put("createdAt", post.createdAt().toString());
        view.put("edited", post.edited());
        view.put("mine", viewer.equals(post.authorId()));
        view.put("answerCount", post.answerCount());
        view.put("helpfulCount", post.helpfulCount());
        view.put("solved", post.acceptedReplyId() != null);
        return view;
    }

    private Map<String, Object> detail(String viewer, Post post) {
        var view = item(post, viewer, Instant.now());
        view.put("body", post.body());
        view.put("version", post.version());
        view.put("helped", jdbc.queryForObject("SELECT COUNT(*) FROM mentor_helpful WHERE target_kind = ? AND target_id = ? AND user_id = ?",
            Integer.class, post.kind(), post.id(), viewer) > 0);
        view.put("replies", List.of());
        return view;
    }

    /** 제목·본문·주제·직무를 검사해 저장할 순서로 준다. */
    private static List<String> content(Map<String, Object> body) {
        String title = MentorProfileService.text(body, "title", "제목", TITLE_LIMIT, false);
        String text = MentorProfileService.text(body, "body", "본문", BODY_LIMIT, true);
        if (title == null) FeatureInput.fail("제목을 써 주세요.");
        if (text == null) FeatureInput.fail("본문을 써 주세요.");
        FeatureInput.choice(body, "topic", MentorValues.TOPICS.toArray(String[]::new));
        FeatureInput.choice(body, "jobGroup", MentorValues.JOB_GROUPS.toArray(String[]::new));
        BlockedWords.check(title, text);
        return List.of(title, text, FeatureInput.text(body, "topic"), FeatureInput.text(body, "jobGroup"));
    }

    private UserEntity lockActive(String userId) {
        var account = users.findByIdForUpdate(userId).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        if (!account.isActive()) throw new ApiException(ErrorCode.ACCOUNT_DISABLED);
        return account;
    }

    private UserEntity lockWriter(String userId) {
        var account = lockActive(userId);
        if (account.getWithdrawalRequestedUtc() != null) throw new ApiException(ErrorCode.FORBIDDEN, "탈퇴를 신청한 계정은 글을 쓸 수 없어요.");
        return account;
    }

    private void requireMentor(UserEntity account) {
        if (!mentors.active(account, Instant.now())) throw new ApiException(ErrorCode.FORBIDDEN, "선배 인증이 유효할 때만 팁을 쓸 수 있어요.");
    }

    private void requireAgreement(String userId) {
        if (!mentors.rulesAgreed(userId)) throw new ApiException(ErrorCode.CONFLICT, "글쓰기 규칙에 먼저 동의해 주세요.");
    }
}
