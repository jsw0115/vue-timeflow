// 선배 팁·질문·답변·댓글을 쓰고 고치고 지우며 답변을 채택하고 도움됐어요와 비슷한 질문을 다룬다. 보이는 글만 목록·검색·상세로 읽고 글쓰기 규칙 동의도 받는다.
package kr.timebar.diary.mentor;

import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.BlockedWords;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.feature.FeatureInput;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.operations.SanctionGate;
import kr.timebar.diary.social.SocialService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Stream;

/** 쓰기는 작성자 계정 행을 먼저 잠근다. 잠금 순서는 계정 → 신고 → 글 → 답글이다. */
@Service
public class MentorContentService {
    static final int PAGE_SIZE = 20, TITLE_LIMIT = 100, BODY_LIMIT = 5000, COMMENT_LIMIT = 1000, DAILY_QUESTIONS = 10;
    private static final Set<String> CREATE_FIELDS = Set.of("kind", "title", "body", "topic", "jobGroup", "anonymous");
    private static final Set<String> EDIT_FIELDS = Set.of("title", "body", "topic", "jobGroup", "version");
    private static final Set<String> REPLY_FIELDS = Set.of("kind", "body");
    private static final Set<String> REPLY_EDIT_FIELDS = Set.of("body", "version");

    /** SQL 조각과 그 안의 물음표에 순서대로 넣을 값. */
    record Condition(String sql, List<Object> args) { }

    /** SQL에 나온 순서대로 값을 잇는다. 목록은 펼친다. */
    private static Object[] bind(Object... parts) {
        return Arrays.stream(parts).flatMap(part -> part instanceof List<?> list ? list.stream() : Stream.of(part)).toArray();
    }

    /** 신고로 가린 글(p)이나 답글(r)은 30일 동안 쓴 사람에게만 보인다. 만료는 읽는 때로 정하고 따로 풀지 않는다. */
    private static Condition unhidden(String alias, String viewer) {
        return new Condition("(" + alias + ".hidden_at IS NULL OR " + alias + ".hidden_at <= ? OR " + alias + ".author_id = ?)", List.of(hiddenSince(), viewer));
    }

    /** 이때보다 나중에 가린 것만 아직 가리고 있다. 기간은 커뮤니티와 같다. */
    private static LocalDateTime hiddenSince() { return MentorStore.utc(Instant.now().minus(SocialService.HIDDEN)); }

    /** 아직 가리고 있으면 가린 때, 아니면 null이다. */
    static String hiddenAt(LocalDateTime at) { return at != null && at.isAfter(hiddenSince()) ? at.toInstant(ZoneOffset.UTC).toString() : null; }

    /**
     * 답변·댓글(별칭 r, 그 글 p)이 보이는 조건.
     * 차단 관계인 사람의 답글은 뺀다. 익명 질문에 질문자가 단 답글은 빼지 않는다(빠지는 것을 보고 누구인지 알 수 있다).
     */
    private static Condition visibleReply(String viewer) {
        var unhidden = unhidden("r", viewer);
        return new Condition("r.status = 'VISIBLE' AND " + unhidden.sql() + " AND (p.anonymous = TRUE AND r.author_id = p.author_id OR " + notBlocked("r.author_id") + ")",
            List.of(bind(unhidden.args(), viewer, viewer)));
    }

    /** 뒤에 조건을 이어 글을 읽는다. 가린 채택 답변은 채택이 없는 것으로 읽는다. 저장된 채택은 그대로라 풀리면 돌아온다. */
    private static Condition select(String viewer) {
        var reply = visibleReply(viewer);
        var accepted = unhidden("r", viewer);
        return new Condition("SELECT p.id, p.kind, p.status, p.author_id, p.anonymous, p.title, p.body, p.topic, p.job_group, p.created_at, p.edited_at, p.hidden_at, p.version,"
            + " CASE WHEN EXISTS (SELECT 1 FROM mentor_reply r WHERE r.id = p.accepted_reply_id AND NOT " + accepted.sql() + ") THEN NULL ELSE p.accepted_reply_id END AS accepted_reply_id,"
            + " (SELECT COUNT(*) FROM mentor_reply r WHERE r.post_id = p.id AND r.kind = 'ANSWER' AND " + reply.sql() + ") AS answer_count,"
            // 팁은 글이 받은 수, 질문은 답변들이 받은 수의 합
            + " CASE WHEN p.kind = 'TIP' THEN (SELECT COUNT(*) FROM mentor_helpful h WHERE h.target_kind = 'TIP' AND h.target_id = p.id)"
            + " ELSE (SELECT COUNT(*) FROM mentor_helpful h JOIN mentor_reply r ON r.id = h.target_id WHERE h.target_kind = 'ANSWER' AND r.post_id = p.id AND " + reply.sql() + ")"
            + " END AS helpful_count FROM mentor_post p WHERE ", List.of(bind(accepted.args(), reply.args(), reply.args())));
    }

    /** 뒤에 조건을 이어 보이는 답변·댓글을 읽는다. */
    private static Condition selectReply(String viewer) {
        var reply = visibleReply(viewer);
        return new Condition("SELECT r.id, r.kind, r.author_id, r.body, r.created_at, r.edited_at, r.hidden_at, r.version,"
            + " (SELECT COUNT(*) FROM mentor_helpful h WHERE h.target_kind = 'ANSWER' AND h.target_id = r.id) AS helpful_count,"
            + " (SELECT COUNT(*) FROM mentor_helpful h WHERE h.target_kind = 'ANSWER' AND h.target_id = r.id AND h.user_id = ?) AS helped"
            + " FROM mentor_reply r JOIN mentor_post p ON p.id = r.post_id WHERE " + reply.sql() + " AND ", List.of(bind(viewer, reply.args())));
    }

    /** 신고할 수 있는 대상. id는 읽은 행의 것이다. */
    record Reportable(String id, String authorId) { }

    private record Post(String id, String kind, String authorId, boolean anonymous, boolean deleted, String title, String body, String topic, String jobGroup,
                        String acceptedReplyId, Instant createdAt, boolean edited, String hiddenAt, long version, long answerCount, long helpfulCount) { }

    private static final RowMapper<Post> POST = (rs, row) -> new Post(rs.getString("id"), rs.getString("kind"), rs.getString("author_id"),
        rs.getBoolean("anonymous"), "DELETED".equals(rs.getString("status")), rs.getString("title"), rs.getString("body"), rs.getString("topic"), rs.getString("job_group"),
        rs.getString("accepted_reply_id"), rs.getObject("created_at", LocalDateTime.class).toInstant(ZoneOffset.UTC),
        rs.getObject("edited_at") != null, hiddenAt(rs.getObject("hidden_at", LocalDateTime.class)), rs.getLong("version"), rs.getLong("answer_count"), rs.getLong("helpful_count"));

    private record Reply(String id, String kind, String authorId, String body, Instant createdAt, boolean edited, String hiddenAt, long version,
                         long helpfulCount, boolean helped) { }

    private static final RowMapper<Reply> REPLY = (rs, row) -> new Reply(rs.getString("id"), rs.getString("kind"), rs.getString("author_id"),
        rs.getString("body"), rs.getObject("created_at", LocalDateTime.class).toInstant(ZoneOffset.UTC), rs.getObject("edited_at") != null,
        hiddenAt(rs.getObject("hidden_at", LocalDateTime.class)), rs.getLong("version"), rs.getLong("helpful_count"), rs.getLong("helped") > 0);

    private final UserRepository users;
    private final MentorStore mentors;
    private final MentorView authors;
    private final FeatureStore store;
    private final JdbcTemplate jdbc;
    private final SanctionGate gate;

    public MentorContentService(UserRepository users, MentorStore mentors, MentorView authors, FeatureStore store, JdbcTemplate jdbc, SanctionGate gate) {
        this.users = users;
        this.mentors = mentors;
        this.authors = authors;
        this.store = store;
        this.jdbc = jdbc;
        this.gate = gate;
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void agree(String userId) {
        lockActive(userId);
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

        var visible = visiblePost(jdbc, viewer);
        var select = select(viewer);
        var sql = new StringBuilder(select.sql()).append(visible.sql());
        var args = new ArrayList<>(select.args());
        args.addAll(visible.args());
        if (kind != null) { sql.append(" AND p.kind = ?"); args.add(kind); }
        if (topic != null) { sql.append(" AND p.topic = ?"); args.add(topic); }
        if (jobGroup != null) { sql.append(" AND p.job_group = ?"); args.add(jobGroup); }
        if (query != null && !query.isBlank()) {
            String like = contains(query.strip());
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
        return detail(viewer, find(viewer, id).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND)));
    }

    /** 질문 제목에 입력한 낱말(2자 이상, 서로 다른 앞의 다섯 개)이 많이 들어간 순으로 다섯 건. 지운 질문은 나오지 않는다. */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> similar(String viewer, String title) {
        var likes = Arrays.stream(title.split("(?U)\\s+")).filter(word -> word.codePointCount(0, word.length()) >= 2)
            .distinct().limit(5).map(MentorContentService::contains).toList();
        if (likes.isEmpty()) return List.of();
        String match = "p.title LIKE ? ESCAPE '!'";
        var visible = visiblePost(jdbc, viewer);
        var select = select(viewer);
        String sql = select.sql() + visible.sql() + " AND p.kind = 'QUESTION' AND (" + String.join(" OR ", Collections.nCopies(likes.size(), match)) + ")"
            + " ORDER BY " + String.join(" + ", Collections.nCopies(likes.size(), "CASE WHEN " + match + " THEN 1 ELSE 0 END"))
            + " DESC, p.created_at DESC, p.id DESC LIMIT 5";
        return jdbc.query(sql, POST, bind(select.args(), visible.args(), likes, likes)).stream()
            .map(post -> Map.<String, Object>of("id", post.id(), "title", post.title(), "answerCount", post.answerCount())).toList();
    }

    /** 보는 사람의 상세에 보이는 글(POST)·답글(REPLY)만 준다. 지운 질문 자체는 내용이 없어 대상이 아니다. */
    Reportable reportable(String viewer, String kind, String id) {
        if (kind.equals("POST")) return find(viewer, id).filter(post -> !post.deleted()).map(post -> new Reportable(post.id(), post.authorId()))
            .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        find(viewer, postOf(id)).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        var reply = findReply(viewer, id);
        return new Reportable(reply.id(), reply.authorId());
    }

    /** 남이 쓴 보이는 팁·답변에만 남긴다. 한 사람이 한 번이고 {@code on}이 거짓이면 되돌린다. 지운 질문의 답변은 상세에서 보이므로 된다. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String, Object> helpful(String userId, String kind, String id, boolean on) {
        lockActive(userId);
        boolean tip = kind.equals("TIP");
        if (!tip && !kind.equals("ANSWER")) FeatureInput.fail("kind 값을 확인해주세요.");
        String postId = tip ? id : postOf(id);
        jdbc.queryForList("SELECT id FROM mentor_post WHERE id = ? FOR UPDATE", String.class, postId);
        var post = find(userId, postId).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        var reply = tip ? null : findReply(userId, id);
        if (!(tip ? post.kind().equals("TIP") : reply.kind().equals("ANSWER"))) throw new ApiException(ErrorCode.NOT_FOUND);
        if (userId.equals(tip ? post.authorId() : reply.authorId())) FeatureInput.fail("내 글에는 남길 수 없어요.");
        // MySQL은 ID를 대소문자 없이 비교한다. 읽은 행의 ID를 저장한다
        String target = tip ? post.id() : reply.id();
        jdbc.update("DELETE FROM mentor_helpful WHERE target_kind = ? AND target_id = ? AND user_id = ?", kind, target, userId);
        if (on) jdbc.update("INSERT INTO mentor_helpful (target_kind, target_id, user_id) VALUES (?, ?, ?)", kind, target, userId);
        long count = jdbc.queryForObject("SELECT COUNT(*) FROM mentor_helpful WHERE target_kind = ? AND target_id = ?", Long.class, kind, target);
        return Map.of("helpfulCount", count, "helped", on);
    }

    /** 팁은 선배만, 질문은 로그인한 누구나 쓴다. 탈퇴 유예 중에도 질문은 된다(팁은 {@link #requireMentor}가 막는다). */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String, Object> create(String userId, Map<String, Object> body) {
        var account = lockActive(userId);
        gate.requireWritable(userId);
        FeatureInput.keys(body, CREATE_FIELDS);
        FeatureInput.choice(body, "kind", "TIP", "QUESTION");
        boolean tip = "TIP".equals(body.get("kind"));
        if (tip) requireMentor(account);
        requireAgreement(userId);
        // "true" 같은 값을 거짓으로 읽으면 익명으로 쓰려던 사람의 이름이 드러난다
        Object anonymous = body.get("anonymous");
        if (anonymous != null && !(anonymous instanceof Boolean)) FeatureInput.fail("anonymous 값을 확인해주세요.");
        if (tip && Boolean.TRUE.equals(anonymous)) FeatureInput.fail("팁은 익명으로 쓸 수 없어요.");
        var values = content(body);
        var now = Instant.now();
        // 계정 행을 잠근 뒤 센다. 지웠거나 숨긴 질문도 센다
        if (!tip && jdbc.queryForObject("SELECT COUNT(*) FROM mentor_post WHERE author_id = ? AND kind = 'QUESTION' AND created_at > ?",
                Integer.class, userId, MentorStore.utc(now.minus(Duration.ofDays(1)))) >= DAILY_QUESTIONS)
            throw new ApiException(ErrorCode.RATE_LIMITED, "질문은 하루에 " + DAILY_QUESTIONS + "개까지 쓸 수 있어요.");

        String id = UlidGenerator.newUlid();
        jdbc.update("INSERT INTO mentor_post (id, kind, author_id, anonymous, title, body, topic, job_group, status, created_at, version)"
                + " VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'VISIBLE', ?, 1)",
            id, body.get("kind"), userId, Boolean.TRUE.equals(anonymous), values.get(0), values.get(1), values.get(2), values.get(3), MentorStore.utc(now));
        return get(userId, id);
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String, Object> update(String userId, String id, Map<String, Object> body) {
        var account = lockActive(userId);
        gate.requireWritable(userId);
        // 탈퇴 신청 중인 작성자의 팁은 본인에게도 안 보인다. 404가 아니라 자격 거절(403)이 되게 먼저 본다
        if (account.getWithdrawalRequestedUtc() != null
                && jdbc.queryForObject("SELECT COUNT(*) FROM mentor_post WHERE id = ? AND kind = 'TIP'", Integer.class, id) > 0) requireMentor(account);
        var post = lockPost(userId, id);
        if (!userId.equals(post.authorId())) throw new ApiException(ErrorCode.FORBIDDEN);
        if ("TIP".equals(post.kind())) requireMentor(account);
        requireAgreement(userId);
        FeatureInput.keys(body, EDIT_FIELDS);
        long version = FeatureInput.version(body);
        var values = content(body);

        if (jdbc.update("UPDATE mentor_post SET title = ?, body = ?, topic = ?, job_group = ?, edited_at = ?, version = version + 1 WHERE id = ? AND version = ?",
                values.get(0), values.get(1), values.get(2), values.get(3), MentorStore.utc(Instant.now()), id, version) == 0)
            throw new ApiException(ErrorCode.CONFLICT);
        return get(userId, id);
    }

    /** 답변은 질문에 선배가, 댓글은 팁·질문에 누구나 단다. 자기 질문에는 댓글만 된다. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String, Object> reply(String userId, String postId, Map<String, Object> body) {
        var account = lockActive(userId);
        gate.requireWritable(userId);
        var post = lockPost(userId, postId);
        FeatureInput.keys(body, REPLY_FIELDS);
        FeatureInput.choice(body, "kind", "ANSWER", "COMMENT");
        String kind = (String) body.get("kind");
        if (kind.equals("ANSWER")) {
            if (!post.kind().equals("QUESTION")) FeatureInput.fail("답변은 질문에만 달 수 있어요.");
            if (userId.equals(post.authorId())) throw new ApiException(ErrorCode.FORBIDDEN, "내 질문에는 댓글만 달 수 있어요.");
            requireMentor(account);
        }
        requireAgreement(userId);
        String text = replyText(body, kind);

        String id = UlidGenerator.newUlid();
        jdbc.update("INSERT INTO mentor_reply (id, post_id, author_id, kind, body, status, created_at, version) VALUES (?, ?, ?, ?, ?, 'VISIBLE', ?, 1)",
            id, post.id(), userId, kind, text, MentorStore.utc(Instant.now()));
        // 질문자에게 보이는 답글만 알린다. 익명 질문은 차단한 사람도 답글을 달 수 있다
        String asker = post.authorId();
        if (post.kind().equals("QUESTION") && !userId.equals(asker) && readReply(asker, id).isPresent())
            MentorNotices.send(store, asker, kind.equals("ANSWER") ? "내 질문에 새 답변이 달렸어요." : "내 질문에 새 댓글이 달렸어요.", "/mentors/questions/" + post.id());
        return replyView(userId, post, findReply(userId, id), Instant.now());
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String, Object> updateReply(String userId, String id, Map<String, Object> body) {
        var account = lockActive(userId);
        gate.requireWritable(userId);
        var post = lockPost(userId, postOf(id));
        // 글 행을 잠근 뒤에는 답글을 바꾸는 쪽이 없다
        var reply = findReply(userId, id);
        if (!userId.equals(reply.authorId())) throw new ApiException(ErrorCode.FORBIDDEN);
        if (reply.kind().equals("ANSWER")) requireMentor(account);
        requireAgreement(userId);
        FeatureInput.keys(body, REPLY_EDIT_FIELDS);
        long version = FeatureInput.version(body);
        String text = replyText(body, reply.kind());

        if (jdbc.update("UPDATE mentor_reply SET body = ?, edited_at = ?, version = version + 1 WHERE id = ? AND version = ?",
                text, MentorStore.utc(Instant.now()), id, version) == 0)
            throw new ApiException(ErrorCode.CONFLICT);
        return replyView(userId, post, findReply(userId, id), Instant.now());
    }

    /** 자격·탈퇴 신청·글의 상태와 상관없이 자기 답글은 지운다. 채택한 답변이면 채택을 푼다. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void deleteReply(String userId, String id) {
        lockActive(userId);
        String postId = postOf(id);
        jdbc.queryForList("SELECT id FROM mentor_post WHERE id = ? FOR UPDATE", String.class, postId);
        var reply = findReply(userId, id);
        if (!userId.equals(reply.authorId())) throw new ApiException(find(userId, postId).isPresent() ? ErrorCode.FORBIDDEN : ErrorCode.NOT_FOUND);
        jdbc.update("UPDATE mentor_reply SET status = 'DELETED', body = '', version = version + 1 WHERE id = ?", id);
        jdbc.update("UPDATE mentor_post SET accepted_reply_id = NULL WHERE id = ? AND accepted_reply_id = ?", postId, id);
    }

    /** {@code replyId}가 null이면 채택을 푼다. 글의 version은 본문을 고칠 때만 올린다. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String, Object> accept(String userId, String postId, Map<String, Object> body) {
        lockActive(userId);
        var post = lockPost(userId, postId);
        if (!post.kind().equals("QUESTION")) FeatureInput.fail("질문의 답변만 채택할 수 있어요.");
        if (!userId.equals(post.authorId())) throw new ApiException(ErrorCode.FORBIDDEN);
        FeatureInput.keys(body, Set.of("replyId"));
        Object replyId = body.get("replyId");
        if (!body.containsKey("replyId") || replyId != null && !(replyId instanceof String)) FeatureInput.fail("replyId 값을 확인해주세요.");
        // MySQL은 ID를 대소문자 없이 비교한다. 받은 글자가 아니라 읽은 행의 ID를 저장한다
        var visible = visibleReply(userId);
        if (replyId != null) replyId = jdbc.queryForList("SELECT r.id FROM mentor_reply r JOIN mentor_post p ON p.id = r.post_id WHERE r.id = ? AND r.post_id = ? AND r.kind = 'ANSWER' AND " + visible.sql(),
                String.class, bind(replyId, postId, visible.args())).stream().findFirst().orElse(null);
        if (replyId == null && body.get("replyId") != null) FeatureInput.fail("이 질문의 답변만 채택할 수 있어요.");
        jdbc.update("UPDATE mentor_post SET accepted_reply_id = ? WHERE id = ?", replyId, postId);
        // 같은 답변을 다시 고르면 알리지 않는다. 앞 채택은 글을 잠근 뒤 읽은 값이다
        if (replyId != null && !replyId.equals(post.acceptedReplyId()))
            MentorNotices.send(store, findReply(userId, (String) replyId).authorId(), "내 답변이 채택됐어요.", "/mentors/questions/" + post.id());
        return get(userId, postId);
    }

    /** 자격이 끝났거나 탈퇴를 신청했어도 지울 수 있다. 행은 남기고 제목·본문을 비운다. 숨긴 글은 작성자에게도 없는 글이다. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void delete(String userId, String id) {
        lockActive(userId);
        var author = jdbc.queryForList("SELECT author_id FROM mentor_post WHERE id = ? AND status = 'VISIBLE' FOR UPDATE", String.class, id);
        if (author.isEmpty()) throw new ApiException(ErrorCode.NOT_FOUND);
        if (!author.contains(userId)) throw new ApiException(find(userId, id).isPresent() ? ErrorCode.FORBIDDEN : ErrorCode.NOT_FOUND);
        jdbc.update("UPDATE mentor_post SET status = 'DELETED', title = '', body = '', version = version + 1 WHERE id = ?", id);
    }

    /**
     * 글(별칭 p)이 보이는 조건. 목록·검색·개수·상세·고칠 대상이 모두 이것을 쓴다. 신고로 가린 글은 쓴 사람에게만 보인다.
     * 닫힌 계정의 팁은 숨기고 질문은 남긴다. users는 collation이 달라 조인하지 않고 ID를 먼저 읽어 바인딩한다.
     * shortcut: 닫힌 계정 전부를 읽는다. 수천 개가 되면 팁 작성자만 먼저 추린다.
     * 다른 서비스도 베끼지 말고 이것을 부른다. 프록시를 타지 않도록 static이다.
     */
    static Condition visiblePost(JdbcTemplate jdbc, String viewer) {
        var open = openPost(jdbc, viewer);
        return new Condition(open.sql() + " AND " + unblockedPost(), List.of(bind(open.args(), viewer, viewer)));
    }

    /**
     * 공개 프로필의 활동. 팁은 익명이 없고 자기 질문에는 답변하지 못하며 댓글은 넣지 않으므로 익명 질문의 작성자는 드러나지 않는다.
     * shortcut: 최신 것부터 {@value #PAGE_SIZE}건씩만 준다. 더 보기가 필요하면 쪽을 나눈다.
     */
    static Map<String, Object> activity(JdbcTemplate jdbc, String viewer, String authorId) {
        var visible = visiblePost(jdbc, viewer);
        var reply = visibleReply(viewer);
        var tips = jdbc.query("SELECT p.id, p.title, p.topic, p.job_group, p.created_at,"
            + " (SELECT COUNT(*) FROM mentor_helpful h WHERE h.target_kind = 'TIP' AND h.target_id = p.id) AS helpful_count"
            + " FROM mentor_post p WHERE p.kind = 'TIP' AND p.author_id = ? AND " + visible.sql()
            + " ORDER BY p.created_at DESC, p.id DESC LIMIT ?", (rs, row) -> activityItem(rs), bind(authorId, visible.args(), PAGE_SIZE));
        var answers = jdbc.query("SELECT r.id, r.post_id, p.title, p.topic, p.job_group, r.created_at, p.accepted_reply_id,"
            + " (SELECT COUNT(*) FROM mentor_helpful h WHERE h.target_kind = 'ANSWER' AND h.target_id = r.id) AS helpful_count"
            + " FROM mentor_reply r JOIN mentor_post p ON p.id = r.post_id WHERE r.kind = 'ANSWER' AND r.author_id = ? AND " + reply.sql() + " AND " + visible.sql()
            + " ORDER BY r.created_at DESC, r.id DESC LIMIT ?", (rs, row) -> {
                var item = activityItem(rs);
                item.put("postId", rs.getString("post_id"));
                item.put("accepted", rs.getString("id").equals(rs.getString("accepted_reply_id")));
                return item;
            }, bind(authorId, reply.args(), visible.args(), PAGE_SIZE));
        return Map.of("tips", tips, "answers", answers);
    }

    private static Map<String, Object> activityItem(ResultSet rs) throws SQLException {
        var item = new LinkedHashMap<String, Object>();
        item.put("id", rs.getString("id"));
        item.put("title", rs.getString("title"));
        item.put("topic", rs.getString("topic"));
        item.put("jobGroup", rs.getString("job_group"));
        item.put("createdAt", rs.getObject("created_at", LocalDateTime.class).toInstant(ZoneOffset.UTC).toString());
        item.put("helpfulCount", rs.getLong("helpful_count"));
        return item;
    }

    /** 차단을 뺀 {@link #visiblePost}. 차단한 상대의 글에 답글을 달 때 404가 아니라 403을 주는 데만 따로 쓴다. */
    private static Condition openPost(JdbcTemplate jdbc, String viewer) {
        var closed = jdbc.queryForList("SELECT id FROM users WHERE st <> 'ACTIVE' OR wd_req_utc IS NOT NULL", String.class);
        var unhidden = unhidden("p", viewer);
        String sql = "p.status = 'VISIBLE' AND " + unhidden.sql();
        if (!closed.isEmpty()) sql += " AND (p.kind <> 'TIP' OR p.author_id NOT IN (" + String.join(",", Collections.nCopies(closed.size(), "?")) + "))";
        return new Condition(sql, List.of(bind(unhidden.args(), closed)));
    }

    /** {@code LIKE ? ESCAPE '!'}의 부분 일치 값. %와 _도 글자 그대로 찾는다. */
    private static String contains(String text) {
        return "%" + text.replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%";
    }

    /** 이름이 보이는 글은 차단 관계면 안 보인다. 익명 질문은 차단으로 숨기지 않는다. 바인딩은 보는 사람 ID 두 번이다. */
    private static String unblockedPost() {
        return "(p.anonymous = TRUE OR " + notBlocked("p.author_id") + ")";
    }

    /** 어느 쪽이 차단했든 걸린다. */
    static String notBlocked(String author) {
        // OR 하나로 묶으면 MySQL이 feature_block 전체를 훑을 수 있어 방향마다 나눈다
        return "(NOT EXISTS (SELECT 1 FROM feature_block b WHERE b.user_id = ? AND b.target_id = " + author
            + ") AND NOT EXISTS (SELECT 1 FROM feature_block b WHERE b.user_id = " + author + " AND b.target_id = ?))";
    }

    /** 상세와 잠금이 읽는 글. 지운 질문은 보이는 답변이 남아 있는 동안만 연다. 목록·검색에는 없다. */
    private Optional<Post> find(String viewer, String id) {
        var select = select(viewer);
        var visible = visiblePost(jdbc, viewer);
        var unhidden = unhidden("p", viewer);
        var reply = visibleReply(viewer);
        return jdbc.query(select.sql() + "p.id = ? AND (" + visible.sql() + " OR p.kind = 'QUESTION' AND p.status = 'DELETED' AND " + unhidden.sql() + " AND " + unblockedPost() + " AND EXISTS"
            + " (SELECT 1 FROM mentor_reply r WHERE r.post_id = p.id AND r.kind = 'ANSWER' AND " + reply.sql() + "))", POST,
            bind(select.args(), id, visible.args(), unhidden.args(), viewer, viewer, reply.args())).stream().findFirst();
    }

    /** 글 행을 잠근 뒤 보이는지 확인한다. 답글 쓰기·고치기와 채택이 모두 이 잠금을 먼저 잡는다. 지운 질문에는 아무것도 쓰지 못한다. */
    private Post lockPost(String viewer, String id) {
        jdbc.queryForList("SELECT id FROM mentor_post WHERE id = ? FOR UPDATE", String.class, id);
        var post = find(viewer, id).orElseThrow(() -> new ApiException(blocked(viewer, id) ? ErrorCode.FORBIDDEN : ErrorCode.NOT_FOUND));
        if (post.deleted()) throw new ApiException(ErrorCode.CONFLICT, "작성자가 지운 질문이에요.");
        return post;
    }

    /** {@link #find}가 놓친 글이 차단만 아니면 보였을 글인가. 익명 질문은 차단으로 놓치지 않으므로 여기서 참이 될 수 없다. */
    private boolean blocked(String viewer, String id) {
        var open = openPost(jdbc, viewer);
        return jdbc.queryForObject("SELECT COUNT(*) FROM mentor_post p WHERE p.id = ? AND " + open.sql(), Integer.class, bind(id, open.args())) > 0;
    }

    /** 글을 먼저 잠그려고 잠금 없이 읽는다. post_id는 바뀌지 않는다. */
    private String postOf(String replyId) {
        return jdbc.queryForList("SELECT post_id FROM mentor_reply WHERE id = ?", String.class, replyId)
            .stream().findFirst().orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
    }

    private Reply findReply(String viewer, String id) {
        return readReply(viewer, id).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
    }

    private Optional<Reply> readReply(String viewer, String id) {
        var select = selectReply(viewer);
        return jdbc.query(select.sql() + "r.id = ?", REPLY, bind(select.args(), id)).stream().findFirst();
    }

    /** 작성자를 감추는 대상인지. 익명 질문 자체와 거기에 질문자가 단 답글("질문자")이다. 화면과 신고 처리가 함께 쓴다. */
    static boolean anonymous(boolean anonymousPost, String postAuthorId, String authorId) {
        return anonymousPost && authorId.equals(postAuthorId);
    }

    private Map<String, Object> replyView(String viewer, Post post, Reply reply, Instant now) {
        var view = new LinkedHashMap<String, Object>();
        view.put("id", reply.id());
        view.put("kind", reply.kind());
        view.put("body", reply.body());
        view.put("author", authors.author(reply.authorId(), anonymous(post.anonymous(), post.authorId(), reply.authorId()), "asker", now));
        view.put("createdAt", reply.createdAt().toString());
        view.put("edited", reply.edited());
        view.put("mine", viewer.equals(reply.authorId()));
        if (reply.hiddenAt() != null && viewer.equals(reply.authorId())) view.put("hiddenAt", reply.hiddenAt());
        view.put("accepted", reply.id().equals(post.acceptedReplyId()));
        view.put("helpfulCount", reply.helpfulCount());
        view.put("helped", reply.helped());
        view.put("version", reply.version());
        return view;
    }

    private Map<String, Object> item(Post post, String viewer, Instant now) {
        var view = new LinkedHashMap<String, Object>();
        view.put("id", post.id());
        view.put("kind", post.kind());
        view.put("deleted", post.deleted());
        if (!post.deleted()) view.put("title", post.title());
        view.put("topic", post.topic());
        view.put("jobGroup", post.jobGroup());
        view.put("author", authors.author(post.authorId(), post.anonymous(), "anonymous", now));
        view.put("createdAt", post.createdAt().toString());
        view.put("edited", post.edited());
        view.put("mine", viewer.equals(post.authorId()));
        if (post.hiddenAt() != null && viewer.equals(post.authorId())) view.put("hiddenAt", post.hiddenAt());
        view.put("answerCount", post.answerCount());
        view.put("helpfulCount", post.helpfulCount());
        view.put("solved", post.acceptedReplyId() != null);
        return view;
    }

    private Map<String, Object> detail(String viewer, Post post) {
        var view = item(post, viewer, Instant.now());
        if (!post.deleted()) view.put("body", post.body());
        view.put("version", post.version());
        view.put("helped", jdbc.queryForObject("SELECT COUNT(*) FROM mentor_helpful WHERE target_kind = ? AND target_id = ? AND user_id = ?",
            Integer.class, post.kind(), post.id(), viewer) > 0);
        // shortcut: 답글을 나누지 않고 모두 준다. 한 글에 수백 개가 쌓이면 쪽을 나눈다
        var now = Instant.now();
        var select = selectReply(viewer);
        view.put("replies", jdbc.query(select.sql() + "r.post_id = ? ORDER BY r.created_at, r.id", REPLY, bind(select.args(), post.id())).stream()
            .sorted(Comparator.comparing((Reply reply) -> !reply.id().equals(post.acceptedReplyId())))
            .map(reply -> replyView(viewer, post, reply, now)).toList());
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

    private static String replyText(Map<String, Object> body, String kind) {
        String text = MentorProfileService.text(body, "body", "본문", kind.equals("ANSWER") ? BODY_LIMIT : COMMENT_LIMIT, true);
        if (text == null) FeatureInput.fail("본문을 써 주세요.");
        BlockedWords.check(text);
        return text;
    }

    /**
     * 계정 자료를 지울 때 선배 글에서 계정을 없앤다(DEC-234). 계정 행을 잠근 채 부르며 신고 → 글 → 답글 순으로 잠근다.
     * 남의 답변이 있는 자기 질문만 내용과 작성자를 비워 남기고, 나머지 자기 글과 자기 답글은 행까지 지운다.
     * 신고의 처리자·작성자 확인자는 관리자 감사 기록이라 남긴다. MySQL은 지우는 표를 하위 질의로 읽지 못해 ID를 먼저 읽는다.
     */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void forget(String userId) {
        jdbc.update("DELETE FROM mentor_report WHERE reporter_id = ?", userId);
        jdbc.update("DELETE FROM mentor_report WHERE target_kind = 'PROFILE' AND target_id = ?", userId);
        // target_kind까지 걸어야 uq_mentor_report를 탄다. 아니면 훑으며 신고 처리의 잠금과 교착할 수 있다
        for (String target : traces(userId)) jdbc.update("DELETE FROM mentor_report WHERE target_kind IN ('POST', 'REPLY') AND target_id = ?", target);
        // 남기는 질문의 신고도 남지만 신고할 때의 글은 비운다
        for (String post : jdbc.queryForList("SELECT id FROM mentor_post WHERE author_id = ?", String.class, userId))
            jdbc.update("UPDATE mentor_report SET reported_title = NULL, reported_body = NULL WHERE target_kind = 'POST' AND target_id = ?", post);
        // 자기 글과 답글을 단 글을 잠근다. 잠근 동안에는 새 답변·채택이 들어오지 않는다
        for (String post : jdbc.queryForList("SELECT id FROM mentor_post WHERE author_id = ? UNION SELECT post_id FROM mentor_reply WHERE author_id = ? ORDER BY 1",
                String.class, userId, userId))
            jdbc.queryForList("SELECT id FROM mentor_post WHERE id = ? FOR UPDATE", String.class, post);
        // 잠근 뒤에 다시 읽어, 그 사이 답변이 달린 질문은 남긴다
        var removed = unanswered(userId);
        jdbc.update("DELETE FROM mentor_helpful WHERE user_id = ?", userId);
        for (String target : traces(userId)) jdbc.update("DELETE FROM mentor_helpful WHERE target_kind IN ('TIP', 'ANSWER') AND target_id = ?", target);
        for (var reply : jdbc.queryForList("SELECT id, post_id FROM mentor_reply WHERE author_id = ?", userId)) {
            jdbc.update("UPDATE mentor_post SET accepted_reply_id = NULL WHERE id = ? AND accepted_reply_id = ?", reply.get("post_id"), reply.get("id"));
            jdbc.update("DELETE FROM mentor_reply WHERE id = ?", reply.get("id"));
        }
        for (String post : removed) {
            jdbc.update("DELETE FROM mentor_reply WHERE post_id = ?", post);
            jdbc.update("DELETE FROM mentor_post WHERE id = ?", post);
        }
        // 숨긴 질문은 숨긴 채 둔다. DELETED로 바꾸면 남은 답변이 다시 열린다
        jdbc.update("UPDATE mentor_post SET status = CASE WHEN status = 'HIDDEN' THEN 'HIDDEN' ELSE 'DELETED' END, title = '', body = '', author_id = '', version = version + 1"
            + " WHERE author_id = ?", userId);
        jdbc.update("DELETE FROM mentor_rules_agreement WHERE user_id = ?", userId);
    }

    /** 남이 답변해 둔 질문이 아닌 자기 글. 숨긴 답변도 남의 글이라 센다. */
    private List<String> unanswered(String userId) {
        return jdbc.queryForList("SELECT p.id FROM mentor_post p WHERE p.author_id = ? AND NOT (p.kind = 'QUESTION' AND EXISTS"
            + " (SELECT 1 FROM mentor_reply r WHERE r.post_id = p.id AND r.kind = 'ANSWER' AND r.status <> 'DELETED'))", String.class, userId);
    }

    /** 계정과 함께 없어지는 글·답글의 ID. 이 대상의 신고와 도움됐어요를 지운다. */
    private List<String> traces(String userId) {
        var ids = new ArrayList<>(jdbc.queryForList("SELECT id FROM mentor_reply WHERE author_id = ?", String.class, userId));
        for (String post : unanswered(userId)) {
            ids.add(post);
            ids.addAll(jdbc.queryForList("SELECT id FROM mentor_reply WHERE post_id = ?", String.class, post));
        }
        return ids;
    }

    private UserEntity lockActive(String userId) {
        var account = users.findByIdForUpdate(userId).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        if (!account.isActive()) throw new ApiException(ErrorCode.ACCOUNT_DISABLED);
        return account;
    }

    private void requireMentor(UserEntity account) {
        if (!mentors.active(account, Instant.now())) throw new ApiException(ErrorCode.FORBIDDEN, "선배 인증이 유효할 때만 팁과 답변을 쓸 수 있어요.");
    }

    private void requireAgreement(String userId) {
        if (!mentors.rulesAgreed(userId)) throw new ApiException(ErrorCode.CONFLICT, "글쓰기 규칙에 먼저 동의해 주세요.");
    }
}
