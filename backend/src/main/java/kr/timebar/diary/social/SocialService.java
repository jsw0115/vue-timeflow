// 친구 초대·차단·그룹·커뮤니티 가입과 게시글 권한을 영속 데이터로 관리한다.
package kr.timebar.diary.social;

import kr.timebar.diary.feature.*;
import kr.timebar.diary.auth.*;
import kr.timebar.diary.common.*;
import kr.timebar.diary.operations.SanctionGate;
import kr.timebar.diary.records.DayPolicy;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.*;
import java.util.*;

@Service
@Transactional
public class SocialService {
    private final FeatureStore store;
    private final JdbcTemplate jdbc;
    private final UserRepository users;
    private final ApplicationEventPublisher events;
    private final DayPolicy days;
    private final SanctionGate gate;
    public SocialService(FeatureStore store, JdbcTemplate jdbc, UserRepository users, ApplicationEventPublisher events, DayPolicy days, SanctionGate gate) { this.store = store; this.jdbc = jdbc; this.users = users; this.events = events; this.days = days; this.gate = gate; }

    public List<Map<String,Object>> friends(String user) {
        // 화면이 이름을 보일 수 있게 상대방 ID와 이름을 더한다(PR-10 2단계)
        return jdbc.queryForList("SELECT id,sender_id AS senderId,recipient_id AS recipientId,status,created_at AS createdAt FROM feature_friend WHERE sender_id=? OR recipient_id=? ORDER BY created_at DESC", user, user).stream().map(row -> {
            var result = SqlResponses.fields(row, "id", "senderId", "recipientId", "status", "createdAt");
            String other = user.equals(result.get("senderId")) ? result.get("recipientId").toString() : result.get("senderId").toString();
            result.put("friendId", other); result.put("friendName", nickname(other));
            return result;
        }).toList();
    }
    public Map<String,Object> invite(String user, Map<String,Object> body) {
        FeatureInput.keys(body, Set.of("userId")); String target = FeatureInput.requiredText(body, "userId"); available(user, target);
        String pair = user.compareTo(target) < 0 ? user + ":" + target : target + ":" + user;
        String id = UlidGenerator.newUlid();
        try { jdbc.update("INSERT INTO feature_friend(id,pair_key,sender_id,recipient_id,status,created_at) VALUES (?,?,?,?,?,?)", id, pair, user, target, "PENDING", Instant.now().toString()); }
        catch (org.springframework.dao.DuplicateKeyException e) { throw new ApiException(ErrorCode.CONFLICT, "이미 친구이거나 초대 중입니다."); }
        notify(target, "공유", "친구 초대가 도착했습니다.", "/share");
        return Map.of("id", id, "senderId", user, "recipientId", target, "status", "PENDING");
    }
    public void friendAction(String user, String id, String action) {
        var row = jdbc.queryForList("SELECT * FROM feature_friend WHERE id=? FOR UPDATE", id).stream().findFirst().orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        String sender = row.get("sender_id").toString(), recipient = row.get("recipient_id").toString();
        if (!user.equals(sender) && !user.equals(recipient)) throw new ApiException(ErrorCode.NOT_FOUND);
        if (action.equals("delete")) { jdbc.update("DELETE FROM feature_friend WHERE id=?", id); return; }
        if (!user.equals(recipient)) throw new ApiException(ErrorCode.FORBIDDEN);
        if (!row.get("status").equals("PENDING")) throw new ApiException(ErrorCode.CONFLICT);
        available(user, sender);
        if (action.equals("accept")) jdbc.update("UPDATE feature_friend SET status='ACCEPTED' WHERE id=?", id);
        else jdbc.update("DELETE FROM feature_friend WHERE id=?", id);
    }
    public List<Map<String,Object>> blocks(String user) { return named(jdbc.queryForList("SELECT target_id AS userId FROM feature_block WHERE user_id=?", user).stream().map(row -> SqlResponses.fields(row, "userId")).toList()); }
    public void block(String user, String target) {
        account(target); if (user.equals(target)) FeatureInput.fail("자신은 차단할 수 없습니다.");
        if (Boolean.TRUE.equals(jdbc.queryForObject("SELECT COUNT(*)>0 FROM feature_block WHERE user_id=? AND target_id=?", Boolean.class, user, target))) return;
        jdbc.update("INSERT INTO feature_block(user_id,target_id) VALUES (?,?)", user, target);
        jdbc.update("DELETE FROM feature_friend WHERE (sender_id=? AND recipient_id=?) OR (sender_id=? AND recipient_id=?)", user, target, target, user);
        List<String> owned = jdbc.queryForList("SELECT space_id FROM feature_member WHERE space_type='GROUP' AND user_id=? AND role='owner' AND status='ACTIVE'", String.class, user);
        for (String id : owned) jdbc.update("DELETE FROM feature_member WHERE space_type='GROUP' AND space_id=? AND user_id=?", id, target);
    }
    public void unblock(String user, String target) { jdbc.update("DELETE FROM feature_block WHERE user_id=? AND target_id=?", user, target); }

    public List<Map<String,Object>> spaces(String user, FeatureType type) {
        return store.spaces(user, type).stream().map(space -> describe(user, type, space)).toList();
    }
    /** 커뮤니티 목록 한 쪽. 회원 수와 내 상태는 돌려줄 것만 센다(IMP-108). */
    public FeaturePage communityPage(String user, String q, int page, int size) {
        var found = store.spacePage(user, FeatureType.COMMUNITY, q, page, size);
        return new FeaturePage(found.items().stream().map(space -> describe(user, FeatureType.COMMUNITY, space)).toList(), page, size, found.total());
    }
    public Map<String,Object> createSpace(String user, FeatureType type, Map<String,Object> body) {
        if (type == FeatureType.COMMUNITY) gate.requireWritable(user);
        var data = FeatureInput.validate(type, body); BlockedWords.check(data.get("title"), data.get("desc"), data.get("description"));
        var row = store.create(FeatureStore.SYSTEM, type, data);
        String id = row.get("id").toString(); setMember(type, id, user, "owner", "ACTIVE", "");
        changed(type, id);
        return describe(user, type, row);
    }
    public Map<String,Object> space(String user, FeatureType type, String id) {
        var row = store.get(FeatureStore.SYSTEM, type, id);
        if (type == FeatureType.GROUP) require(user, type, id, false);
        else if (!"public".equals(row.get("visibility")) && member(type, id, user).isEmpty()) throw new ApiException(ErrorCode.NOT_FOUND);
        return describe(user, type, row);
    }
    public Map<String,Object> updateSpace(String user, FeatureType type, String id, Map<String,Object> body) {
        var stored = store.lock(FeatureStore.SYSTEM, type, id); require(user, type, id, true);
        var data = FeatureInput.validate(type, body); BlockedWords.check(data.get("title"), data.get("desc"), data.get("description"));
        if (type == FeatureType.COMMUNITY && !onlyMadePrivate(stored, data)) gate.requireWritable(user);
        if (type == FeatureType.COMMUNITY && ((Number)data.get("capacity")).longValue() < activeCount(type, id)) throw new ApiException(ErrorCode.CONFLICT, "정원은 현재 회원 수 이상이어야 합니다.");
        var saved = store.replace(FeatureStore.SYSTEM, type, id, FeatureInput.version(body), data);
        changed(type, id);
        return describe(user, type, saved);
    }
    /** 공개를 비공개로만 바꾸고 다른 값은 그대로인 고치기. 이용이 제한된 방장에게도 허용한다. 빈 칸은 없는 것과 같다. */
    private static boolean onlyMadePrivate(Map<String,Object> stored, Map<String,Object> data) {
        var before = FeatureStore.payload(stored); var after = new LinkedHashMap<>(data);
        boolean narrowed = "public".equals(before.remove("visibility")) && "private".equals(after.remove("visibility"));
        for (var values : List.of(before, after)) values.values().removeIf(value -> value == null || "".equals(value));
        return narrowed && before.equals(after);
    }
    public void deleteSpace(String user, FeatureType type, String id, long version) {
        store.lock(FeatureStore.SYSTEM, type, id); require(user, type, id, true);
        removeSpace(type, id, version);
    }
    private void removeSpace(FeatureType type, String id, long version) {
        store.delete(FeatureStore.SYSTEM, type, id, version);
        jdbc.update("DELETE FROM feature_member WHERE space_type=? AND space_id=?", type.name(), id);
        for (var post : store.all(id, FeatureType.POST)) jdbc.update("DELETE FROM feature_member WHERE space_type='LIKE' AND space_id=?", post.get("id"));
        for (var challenge : store.all(id, FeatureType.CHALLENGE)) {
            jdbc.update("DELETE FROM feature_member WHERE space_type='CHALLENGE' AND space_id=?", challenge.get("id"));
            jdbc.update("DELETE FROM challenge_checkin WHERE challenge_id=?", challenge.get("id"));
        }
        // 팀 결과물의 공개 승인 기록(TEAM_RESULT_APPROVAL)은 남긴다. 가져간 항목의 공개가 유지돼야 한다
        for (FeatureType child : List.of(FeatureType.POST, FeatureType.COMMENT, FeatureType.CHALLENGE, FeatureType.TEAM_RESULT)) store.deleteAll(id, child);
        changed(type, id);
    }
    public List<Map<String,Object>> members(String user, FeatureType type, String id, boolean pending) {
        require(user, type, id, pending);
        return memberRows(type, id, pending ? "PENDING" : "ACTIVE");
    }
    /** 아직 수락하지 않은 초대. 방장만 본다(PR-10 2단계). */
    public List<Map<String,Object>> invited(String user, FeatureType type, String id) {
        require(user, type, id, true);
        return memberRows(type, id, "INVITED");
    }
    /** 남긴 말은 가입을 정하는 대기 목록에서만 준다. */
    private List<Map<String,Object>> memberRows(FeatureType type, String id, String status) {
        String[] fields = status.equals("PENDING") ? new String[]{"userId", "role", "status", "message"} : new String[]{"userId", "role", "status"};
        return named(jdbc.queryForList("SELECT user_id AS userId,role,status,message FROM feature_member WHERE space_type=? AND space_id=? AND status=? ORDER BY user_id", type.name(), id, status).stream().map(row -> SqlResponses.fields(row, fields)).toList());
    }
    public void addMember(String user, FeatureType type, String id, Map<String,Object> body) {
        FeatureInput.keys(body, Set.of("userId", "role"));
        store.lock(FeatureStore.SYSTEM, type, id); require(user, type, id, true);
        if (type == FeatureType.COMMUNITY) gate.requireWritable(user);
        String target = FeatureInput.requiredText(body, "userId"); available(user, target);
        String role = FeatureInput.text(body, "role"); if (role.isEmpty()) role = "viewer";
        if (!Set.of("viewer", "editor").contains(role)) FeatureInput.fail("초대 역할은 viewer/editor입니다.");
        if (member(type, id, target).isPresent()) throw new ApiException(ErrorCode.CONFLICT);
        setMember(type, id, target, role, "INVITED", ""); notify(target, "공유", "그룹 초대가 도착했습니다.", "/share/groups");
    }
    public void removeMember(String user, FeatureType type, String id, String target) {
        store.lock(FeatureStore.SYSTEM, type, id);
        // 초대받은 사람은 수락하지 않고 거절하고(PR-10 2단계), 가입 신청자는 승인 전에 신청을 취소할 수 있다(PR-10 3단계)
        boolean declining = target.equals(user) && member(type, id, user).map(m -> Set.of("INVITED", "PENDING").contains(m.get("status"))).orElse(false);
        if (!target.equals(user)) require(user, type, id, true); else if (!declining) require(user, type, id, false);
        var member = member(type, id, target).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        if ("owner".equals(member.get("role"))) throw new ApiException(ErrorCode.CONFLICT, "소유자는 그룹 삭제로만 탈퇴할 수 있습니다.");
        jdbc.update("DELETE FROM feature_member WHERE space_type=? AND space_id=? AND user_id=?", type.name(), id, target);
        changed(type, id);
    }
    public Map<String,Object> join(String user, FeatureType type, String id, Map<String,Object> body) {
        FeatureInput.keys(body, Set.of("message"));
        var space = store.lock(FeatureStore.SYSTEM, type, id);
        var previous = member(type, id, user);
        if (previous.isPresent() && Set.of("ACTIVE", "PENDING").contains(previous.get().get("status"))) return describe(user, type, space);
        boolean invited = previous.isPresent() && previous.get().get("status").equals("INVITED");
        if ((type == FeatureType.GROUP || "private".equals(space.get("visibility"))) && !invited) throw new ApiException(ErrorCode.FORBIDDEN);
        if (type == FeatureType.COMMUNITY) {
            if (activeCount(type, id) >= ((Number)space.get("capacity")).intValue()) throw new ApiException(ErrorCode.CONFLICT, "정원이 찼습니다.");
            String deadline = FeatureInput.text(space, "deadline");
            if (!deadline.isEmpty() && FeatureInput.date(deadline).isBefore(recruiterToday(type, id))) throw new ApiException(ErrorCode.CONFLICT, "모집이 마감되었습니다.");
        }
        String message = FeatureInput.text(body, "message"); if (message.length() > 2000) FeatureInput.fail("가입 메시지는 최대 2000자입니다.");
        BlockedWords.check(message);
        String status = type == FeatureType.COMMUNITY && !invited && "approval".equals(space.get("joinPolicy")) ? "PENDING" : "ACTIVE";
        // 메시지와 신청은 방장이 읽는다. 바로 들어가는 가입만 이용이 제한된 사람에게도 열어 둔다
        if (type == FeatureType.COMMUNITY && (!message.isEmpty() || status.equals("PENDING"))) gate.requireWritable(user);
        setMember(type, id, user, invited ? previous.get().get("role").toString() : "viewer", status, message);
        changed(type, id);
        return describe(user, type, space);
    }
    public void decide(String user, String id, String target, Map<String,Object> body) {
        FeatureInput.keys(body, Set.of("approved", "reason"));
        if (!(body.get("approved") instanceof Boolean)) FeatureInput.fail("approved는 boolean입니다.");
        var space = store.lock(FeatureStore.SYSTEM, FeatureType.COMMUNITY, id); require(user, FeatureType.COMMUNITY, id, true);
        var previous = member(FeatureType.COMMUNITY, id, target).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        if (!"PENDING".equals(previous.get("status"))) throw new ApiException(ErrorCode.CONFLICT);
        String reason = FeatureInput.text(body, "reason"); if (reason.length() > 2000) FeatureInput.fail("사유는 최대 2000자입니다.");
        if (gate.restricted(user)) reason = ""; // 이용이 제한된 방장도 처리는 하되 글은 남기지 않는다
        if (Boolean.TRUE.equals(body.get("approved"))) {
            if (activeCount(FeatureType.COMMUNITY, id) >= ((Number)space.get("capacity")).intValue()) throw new ApiException(ErrorCode.CONFLICT);
            setMember(FeatureType.COMMUNITY, id, target, "viewer", "ACTIVE", reason);
        } else setMember(FeatureType.COMMUNITY, id, target, "viewer", "REJECTED", reason);
        changed(FeatureType.COMMUNITY, id);
        notify(target, "커뮤니티", "가입 요청이 처리되었습니다.", "/community");
    }

    public List<Map<String,Object>> posts(String user, String id, FeatureType type) {
        var rows = visible(user, id, type);
        return type == FeatureType.POST ? counted(user, id, rows) : rows;
    }
    /** 글 목록 한 쪽. 좋아요·댓글 수는 돌려줄 글만 센다(IMP-058). */
    public FeaturePage postPage(String user, String id, String q, int page, int size) {
        var found = FeaturePage.of(visible(user, id, FeatureType.POST), null, null, q, null, page, size);
        return new FeaturePage(counted(user, id, found.items()), found.page(), found.size(), found.total());
    }
    /** 운영자가 가린 글을 다른 사람에게 보이지 않는 기간. 지나면 저절로 다시 보인다. */
    public static final Duration HIDDEN = Duration.ofDays(30);
    public static final String ALREADY_HIDDEN = "이미 30일 동안 가렸어요. 삭제하거나 문제없음으로 마쳐 주세요.";
    public static boolean hidden(Map<String,Object> row) { return row.get("hiddenAt") != null && Instant.parse(row.get("hiddenAt").toString()).plus(HIDDEN).isAfter(Instant.now()); }
    /** 차단한 사람의 글과 내가 신고한 글은 나에게 보이지 않는다(IMP-101). */
    private List<Map<String,Object>> visible(String user, String id, FeatureType type) {
        require(user, FeatureType.COMMUNITY, id, false);
        // 차단은 한 번에 읽는다. 글마다 물으면 글과 댓글 수만큼 DB를 부른다(IMP-108)
        var reported = new HashSet<>(store.ids(user, FeatureType.MODERATION)); var blocked = new HashSet<>(blockedWith(user));
        return store.all(id, type).stream().filter(row -> !reported.contains(row.get("id").toString()) && (!hidden(row) || user.equals(row.get("authorId"))) && !blocked.contains(Objects.toString(row.get("authorId"), ""))).toList();
    }
    private List<Map<String,Object>> counted(String user, String id, List<Map<String,Object>> posts) {
        if (posts.isEmpty()) return posts;
        var comments = new HashMap<Object, Long>(); for (var comment : visible(user, id, FeatureType.COMMENT)) comments.merge(comment.get("postId"), 1L, Long::sum);
        var likes = new HashMap<Object, Long>(); var liked = new HashSet<Object>();
        jdbc.query("SELECT space_id, user_id FROM feature_member WHERE space_type='LIKE' AND space_id IN (" + String.join(",", Collections.nCopies(posts.size(), "?")) + ")", rs -> {
            likes.merge(rs.getString(1), 1L, Long::sum); if (user.equals(rs.getString(2))) liked.add(rs.getString(1));
        }, posts.stream().map(row -> row.get("id")).toArray());
        return posts.stream().map(row -> {
            var result = new LinkedHashMap<>(row); String post = row.get("id").toString();
            result.put("likes", likes.getOrDefault(post, 0L));
            result.put("liked", liked.contains(post));
            result.put("comments", comments.getOrDefault(post, 0L));
            return (Map<String,Object>) result;
        }).toList();
    }
    public Map<String,Object> createPost(String user, String id, FeatureType type, Map<String,Object> body) {
        store.lock(FeatureStore.SYSTEM, FeatureType.COMMUNITY, id); require(user, FeatureType.COMMUNITY, id, false);
        if (type == FeatureType.POST) gate.requireWritable(user);
        var data = FeatureInput.validate(type, body); BlockedWords.check(data.get("body"));
        data.put("authorId", user); data.put("name", account(user).getNickname());
        return store.create(id, type, data);
    }
    public Map<String,Object> updatePost(String user, String id, String post, Map<String,Object> body) {
        require(user, FeatureType.COMMUNITY, id, false); var old = store.get(id, FeatureType.POST, post);
        if (!user.equals(old.get("authorId"))) throw new ApiException(ErrorCode.FORBIDDEN);
        gate.requireWritable(user);
        var data = FeatureInput.validate(FeatureType.POST, body); BlockedWords.check(data.get("body")); data.put("authorId", user); data.put("name", account(user).getNickname());
        if (old.get("hiddenAt") != null) data.put("hiddenAt", old.get("hiddenAt")); // 고쳐도 가린 상태는 그대로다
        return store.replace(id, FeatureType.POST, post, FeatureInput.version(body), data);
    }
    public void deletePost(String user, String id, String post, long version) {
        require(user, FeatureType.COMMUNITY, id, false); var old = store.lock(id, FeatureType.POST, post);
        if (!user.equals(old.get("authorId"))) require(user, FeatureType.COMMUNITY, id, true);
        removePost(id, post, version);
    }
    /** 글과 그 글의 좋아요·댓글을 함께 지운다. */
    private void removePost(String id, String post, long version) {
        store.delete(id, FeatureType.POST, post, version);
        jdbc.update("DELETE FROM feature_member WHERE space_type='LIKE' AND space_id=?", post);
        for (var comment : store.all(id, FeatureType.COMMENT)) if (post.equals(comment.get("postId"))) store.delete(id, FeatureType.COMMENT, comment.get("id").toString(), ((Number)comment.get("version")).longValue());
    }
    /** 신고된 글이나 댓글을 관리자가 지운다. 이미 없으면 비어 있고, 지웠으면 쓴 사람의 계정 번호를 준다. */
    public Optional<String> removeReported(String community, String post, String comment) {
        FeatureType type = comment.isEmpty() ? FeatureType.POST : FeatureType.COMMENT;
        return store.lockIfPresent(community, type, comment.isEmpty() ? post : comment).map(row -> {
            long version = ((Number) row.get("version")).longValue();
            if (type == FeatureType.POST) removePost(community, post, version); else store.delete(community, type, comment, version);
            return Objects.toString(row.get("authorId"), "");
        });
    }
    public record Hidden(String author, String since) { }
    /** 신고된 글이나 댓글을 가리거나 다시 보인다. 이미 없으면 비어 있다. 한 번 가린 글은 30일이 지나도 문제없음으로 풀기 전에는 다시 가리지 않는다(409, DEC-277). */
    public Optional<Hidden> hideReported(String community, String post, String comment, boolean hide) {
        FeatureType type = comment.isEmpty() ? FeatureType.POST : FeatureType.COMMENT;
        String id = comment.isEmpty() ? post : comment;
        return store.lockIfPresent(community, type, id).map(row -> {
            var data = FeatureStore.payload(row);
            if (hide && data.putIfAbsent("hiddenAt", Instant.now().toString()) != null) throw new ApiException(ErrorCode.CONFLICT, ALREADY_HIDDEN);
            if (!hide) data.remove("hiddenAt");
            if (!data.equals(FeatureStore.payload(row))) store.replace(community, type, id, ((Number) row.get("version")).longValue(), data);
            return new Hidden(Objects.toString(row.get("authorId"), ""), Objects.toString(data.get("hiddenAt"), ""));
        });
    }
    /**
     * 탈퇴한 계정이 남긴 관계와 공유한 글을 지운다(AccountPurge). 소유하던 그룹·커뮤니티는 다른 사람의 자료이기도 해, 남은 회원에게 넘기고 아무도 없을 때만 지운다.
     */
    public void forget(String user) {
        for (var post : store.mentioning(FeatureType.POST, "authorId", user)) removePost(post.get("ownerId").toString(), post.get("id").toString(), ((Number) post.get("version")).longValue());
        for (var comment : store.mentioning(FeatureType.COMMENT, "authorId", user)) store.delete(comment.get("ownerId").toString(), FeatureType.COMMENT, comment.get("id").toString(), ((Number) comment.get("version")).longValue());
        jdbc.update("DELETE FROM feature_friend WHERE sender_id=? OR recipient_id=?", user, user);
        jdbc.update("DELETE FROM feature_block WHERE user_id=? OR target_id=?", user, user);
        jdbc.update("DELETE FROM challenge_checkin WHERE user_id=?", user);
        for (FeatureType type : List.of(FeatureType.GROUP, FeatureType.COMMUNITY))
            for (String id : jdbc.queryForList("SELECT space_id FROM feature_member WHERE space_type=? AND user_id=? ORDER BY space_id", String.class, type.name(), user)) leaveForGood(user, type, id);
        jdbc.update("DELETE FROM feature_member WHERE user_id=?", user);
    }
    private void leaveForGood(String user, FeatureType type, String id) {
        var space = store.lockIfPresent(FeatureStore.SYSTEM, type, id);
        boolean owner = member(type, id, user).filter(row -> "owner".equals(row.get("role"))).isPresent();
        jdbc.update("DELETE FROM feature_member WHERE space_type=? AND space_id=? AND user_id=?", type.name(), id, user);
        if (space.isEmpty()) return;
        if (owner) {
            // 편집할 수 있던 사람을 먼저, 그다음 오래된 회원 순서로 고른다
            var next = jdbc.queryForList("SELECT user_id FROM feature_member WHERE space_type=? AND space_id=? AND status='ACTIVE' ORDER BY CASE role WHEN 'editor' THEN 0 ELSE 1 END, updated_at, user_id", String.class, type.name(), id)
                    .stream().filter(candidate -> users.findById(candidate).filter(UserEntity::isActive).isPresent()).findFirst();
            if (next.isEmpty()) { removeSpace(type, id, ((Number) space.get().get("version")).longValue()); return; }
            jdbc.update("UPDATE feature_member SET role='owner' WHERE space_type=? AND space_id=? AND user_id=?", type.name(), id, next.get());
            notify(next.get(), type == FeatureType.GROUP ? "공유" : "커뮤니티", type == FeatureType.GROUP ? "방장이 탈퇴해 그룹의 새 방장이 됐어요." : "방장이 탈퇴해 커뮤니티의 새 방장이 됐어요.", type == FeatureType.GROUP ? "/share/groups" : "/community");
        }
        changed(type, id);
    }
    public List<Map<String,Object>> comments(String user, String id, String post) {
        require(user, FeatureType.COMMUNITY, id, false); var parent = store.get(id, FeatureType.POST, post);
        if (blocked(user, parent.get("authorId").toString()) || hidden(parent) && !user.equals(parent.get("authorId"))) throw new ApiException(ErrorCode.NOT_FOUND);
        return posts(user, id, FeatureType.COMMENT).stream().filter(row -> post.equals(row.get("postId"))).toList();
    }
    public Map<String,Object> comment(String user, String id, String post, Map<String,Object> body) {
        store.lock(id, FeatureType.POST, post); require(user, FeatureType.COMMUNITY, id, false);
        gate.requireWritable(user);
        var data = FeatureInput.validate(FeatureType.COMMENT, body); BlockedWords.check(data.get("body")); data.put("postId", post); data.put("authorId", user); data.put("name", account(user).getNickname());
        return store.create(id, FeatureType.COMMENT, data);
    }
    public void like(String user, String id, String post, boolean liked) {
        store.lock(id, FeatureType.POST, post); require(user, FeatureType.COMMUNITY, id, false);
        if (liked) setMember("LIKE", post, user, "viewer", "ACTIVE", "");
        else jdbc.update("DELETE FROM feature_member WHERE space_type='LIKE' AND space_id=? AND user_id=?", post, user);
    }
    public void require(String user, FeatureType type, String id, boolean owner) {
        store.get(FeatureStore.SYSTEM, type, id);
        var member = member(type, id, user).orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
        if (!"ACTIVE".equals(member.get("status")) || owner && !"owner".equals(member.get("role"))) throw new ApiException(ErrorCode.FORBIDDEN);
    }
    /** 어느 쪽이든 차단한 사이의 계정 ID. */
    public List<String> blockedWith(String user) { return jdbc.queryForList("SELECT target_id FROM feature_block WHERE user_id=? UNION SELECT user_id FROM feature_block WHERE target_id=?", String.class, user, user); }
    public boolean blocked(String user, String target) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT COUNT(*)>0 FROM feature_block WHERE (user_id=? AND target_id=?) OR (user_id=? AND target_id=?)", Boolean.class, user, target, target, user));
    }
    private void available(String user, String target) { if (user.equals(target)) FeatureInput.fail("자신을 초대할 수 없습니다."); account(target); if (blocked(user, target)) throw new ApiException(ErrorCode.FORBIDDEN); }
    public boolean exists(String user) { return users.findById(user).filter(UserEntity::isActive).isPresent(); }
    public String nickname(String user) { return users.findById(user).map(UserEntity::getNickname).orElse(""); }
    private List<Map<String,Object>> named(List<Map<String,Object>> rows) {
        return rows.stream().map(row -> { var result = new LinkedHashMap<>(row); result.put("nickname", nickname(row.get("userId").toString())); return (Map<String,Object>) result; }).toList();
    }
    /** 지금 활성 회원인 계정 ID. 커뮤니티 채팅방 동기화(PR-10 3b-3)가 쓴다. 없는 공간이면 빈 목록이다. */
    public List<String> activeMembers(FeatureType type, String id) {
        return jdbc.queryForList("SELECT user_id FROM feature_member WHERE space_type=? AND space_id=? AND status='ACTIVE' ORDER BY user_id", String.class, type.name(), id);
    }
    /** 공간 이름. 지워졌으면 비어 있다. */
    public Optional<String> title(FeatureType type, String id) { return store.optional(FeatureStore.SYSTEM, type, id).map(row -> Objects.toString(row.get("title"), "")); }
    /** 커뮤니티 회원·이름이 바뀌면 알린다. 채팅이 켜져 있으면 리스너가 같은 트랜잭션에서 채팅방 멤버를 맞춘다(Q-25). */
    private void changed(FeatureType type, String id) { if (type == FeatureType.COMMUNITY) events.publishEvent(new CommunityMembersChanged(id)); }
    private UserEntity account(String user) { return users.findById(user).filter(UserEntity::isActive).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND)); }
    /** 모집 마감은 지원자가 바꿀 수 있는 시간대가 아니라 모집장의 오늘로 비교한다. 모집장 행이 없으면 서울 기준 시스템 시계다. */
    private LocalDate recruiterToday(FeatureType type, String id) {
        return jdbc.queryForList("SELECT user_id FROM feature_member WHERE space_type=? AND space_id=? AND role='owner' AND status='ACTIVE' ORDER BY user_id", String.class, type.name(), id).stream().findFirst()
                .map(days::today).orElseGet(() -> LocalDate.now(DayPolicy.DEFAULT_ZONE));
    }
    private Optional<Map<String,Object>> member(FeatureType type, String id, String user) { return member(type.name(), id, user); }
    private Optional<Map<String,Object>> member(String type, String id, String user) { return jdbc.queryForList("SELECT * FROM feature_member WHERE space_type=? AND space_id=? AND user_id=?", type, id, user).stream().findFirst(); }
    private void setMember(FeatureType type, String id, String user, String role, String status, String message) { setMember(type.name(), id, user, role, status, message); }
    private void setMember(String type, String id, String user, String role, String status, String message) {
        if (member(type, id, user).isEmpty()) jdbc.update("INSERT INTO feature_member(space_type,space_id,user_id,role,status,message,updated_at) VALUES (?,?,?,?,?,?,?)", type, id, user, role, status, message, Instant.now().toString());
        else jdbc.update("UPDATE feature_member SET role=?,status=?,message=?,updated_at=? WHERE space_type=? AND space_id=? AND user_id=?", role, status, message, Instant.now().toString(), type, id, user);
    }
    private int activeCount(FeatureType type, String id) { return jdbc.queryForObject("SELECT COUNT(*) FROM feature_member WHERE space_type=? AND space_id=? AND status='ACTIVE'", Integer.class, type.name(), id); }
    private Map<String,Object> describe(String user, FeatureType type, Map<String,Object> row) {
        var result = new LinkedHashMap<>(row); String id = row.get("id").toString(); var membership = member(type, id, user);
        result.put("members", activeCount(type, id)); result.put("membership", membership.map(m -> m.get("status")).orElse("NONE")); result.put("role", membership.map(m -> m.get("role")).orElse("none"));
        // 공유 그룹이면 내가 이 그룹에 내 일정을 보이는 범위(PR-10)
        if (type == FeatureType.GROUP) result.put("shareLevel", membership.map(m -> m.get("share_level")).orElse("none"));
        return result;
    }
    public void notify(String user, String kind, String title, String link) { store.create(user, FeatureType.NOTIFICATION, Map.of("title", title, "kind", kind, "link", link, "read", false)); }
}
