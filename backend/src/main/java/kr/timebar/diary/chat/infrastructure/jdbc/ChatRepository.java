package kr.timebar.diary.chat.infrastructure.jdbc;

import kr.timebar.diary.chat.domain.ChatModels.*;
import kr.timebar.diary.chat.domain.ChatSearch;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.Collection;
import java.util.Map;
import java.util.Optional;

@Repository
@ConditionalOnProperty(name = "app.chat.enabled", havingValue = "true")
public class ChatRepository {
    private final JdbcTemplate jdbc;
    public ChatRepository(JdbcTemplate jdbc) { this.jdbc = jdbc; }
    public JdbcTemplate jdbc() { return jdbc; }
    /** 연결 시간대가 UTC(connectionTimeZone=UTC)라 드라이버가 준 Timestamp가 곧 그 시각이다. JVM 시간대 벽시계로 바꾸면 UTC가 아닌 JVM에서 어긋난다. */
    private static Instant instant(ResultSet rs, String column) throws SQLException {
        return rs.getTimestamp(column).toInstant();
    }
    private static final RowMapper<Message> MESSAGE = (rs, i) -> new Message(rs.getString("id"), rs.getString("room_id"),
            rs.getString("sequence_no"), rs.getString("sender_id"), rs.getString("nickname"),
            rs.getString("client_message_id"), rs.getString("body"), instant(rs, "created_at"),List.of(),List.of());
    private static final String MESSAGES = "SELECT m.*, u.nickname FROM chat_message m JOIN chat_user u ON u.user_id=m.sender_id ";
    /** 커뮤니티 채팅방에서만 hidden이 보낸 메시지를 뺀다. 메시지의 별칭은 m이고, 자리표 수는 hidden과 같다. */
    private static String visible(List<String> hidden) {
        return hidden.isEmpty() ? "" : "AND (m.sender_id NOT IN (" + String.join(",", java.util.Collections.nCopies(hidden.size(), "?"))
                + ") OR EXISTS(SELECT 1 FROM chat_room open_room WHERE open_room.id=m.room_id AND open_room.community_id IS NULL)) ";
    }
    private static Object[] args(List<?> first, List<String> hidden, Object... last) {
        var args = new java.util.ArrayList<Object>(first); args.addAll(hidden); args.addAll(java.util.Arrays.asList(last));
        return args.toArray();
    }
    public boolean isCommunityRoom(String room) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM chat_room WHERE id=? AND community_id IS NOT NULL)", Boolean.class, room));
    }
    public void syncPerson(Person person) {
        jdbc.update("INSERT INTO chat_user(user_id,nickname) VALUES (?,?) ON DUPLICATE KEY UPDATE nickname=?,updated_at=UTC_TIMESTAMP(6)",
                person.id(), person.nickname(), person.nickname());
    }
    /** 같이 하기: 지금 구성원과 들어온 시각. 나갔다 다시 들어오면 시각이 바뀐다. */
    public record Membership(String userId, Instant joinedAt) {}
    public List<Membership> memberships(String room) {
        return jdbc.query("SELECT user_id,joined_at FROM chat_member WHERE room_id=? AND left_at IS NULL",
                (rs, i) -> new Membership(rs.getString("user_id"), instant(rs, "joined_at")), room);
    }
    public boolean isMember(String room, String user) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM chat_member WHERE room_id=? AND user_id=? AND left_at IS NULL)", Boolean.class, room, user));
    }
    public void requireMember(String room, String user) {
        if (!isMember(room, user)) throw new ApiException(ErrorCode.NOT_FOUND, "대화를 찾을 수 없거나 참여 권한이 없습니다.");
    }
    public Map<String,Object> lockRoom(String room, String user) {
        requireMember(room, user);
        var rows = jdbc.queryForList("SELECT * FROM chat_room WHERE id=? FOR UPDATE", room);
        if (rows.isEmpty()) throw new ApiException(ErrorCode.NOT_FOUND);
        var membership = jdbc.queryForList("SELECT user_id FROM chat_member WHERE room_id=? AND user_id=? AND left_at IS NULL FOR UPDATE",room,user);
        if (membership.isEmpty()) throw new ApiException(ErrorCode.NOT_FOUND);
        return rows.get(0);
    }
    public List<Member> members(String room) {
        return jdbc.query("SELECT m.user_id,u.nickname,m.last_read_sequence FROM chat_member m JOIN chat_user u ON u.user_id=m.user_id WHERE m.room_id=? AND m.left_at IS NULL ORDER BY m.user_id",
                (rs,i) -> new Member(rs.getString(1),rs.getString(2),rs.getString(3)), room);
    }
    /** 마지막 메시지와 읽지 않음 수는 목록에 보이는 메시지로만 정한다. */
    public Room room(String id, String viewer, List<String> hidden) {
        requireMember(id, viewer);
        var members = members(id);
        var last = jdbc.query(MESSAGES + "WHERE m.room_id=? " + visible(hidden) + "ORDER BY m.sequence_no DESC LIMIT 1", MESSAGE, args(List.of(id), hidden));
        long unread = jdbc.queryForObject("SELECT COUNT(*) FROM chat_message m WHERE m.room_id=? AND m.sender_id<>? AND m.sequence_no>(SELECT last_read_sequence FROM chat_member WHERE room_id=? AND user_id=?) " + visible(hidden), Long.class, args(List.of(id,viewer,id,viewer), hidden));
        return jdbc.queryForObject("SELECT * FROM chat_room WHERE id=?", (rs,i) -> new Room(rs.getString("id"),rs.getString("kind"),
                "DM".equals(rs.getString("kind")) ? members.stream().filter(m -> !m.userId().equals(viewer)).map(Member::nickname).findFirst().orElse("개인 대화") : rs.getString("name"),
                rs.getString("owner_id"),rs.getString("last_sequence"),unread,last.isEmpty()?null:last.get(0),members,instant(rs,"updated_at"),rs.getString("community_id")), id);
    }
    /** 커뮤니티 채팅방 ID(PR-10 3b-3). */
    public Optional<String> communityRoom(String communityId) {
        return jdbc.queryForList("SELECT id FROM chat_room WHERE community_id=?", String.class, communityId).stream().findFirst();
    }
    public List<String> communityIds() { return jdbc.queryForList("SELECT community_id FROM chat_room WHERE community_id IS NOT NULL", String.class); }
    /** 커뮤니티 채팅방을 만든다. 같은 커뮤니티 방을 다른 요청이 먼저 만들었으면 false다. */
    public boolean createCommunityRoom(String id, String name, String owner, String communityId) {
        try { jdbc.update("INSERT INTO chat_room(id,kind,name,owner_id,community_id) VALUES (?,'GROUP',?,?,?)", id, name, owner, communityId); return true; }
        catch (org.springframework.dao.DuplicateKeyException e) { return false; }
    }
    /** 채팅방 멤버를 커뮤니티 활성 회원과 같게 맞추고, 이름이 있으면 함께 바꾼다. 바뀐 것이 있으면 true다. 다시 가입한 회원은 같은 멤버 행을 되살린다. */
    public boolean syncCommunityMembers(String room, String name, java.util.Set<String> members) {
        jdbc.queryForList("SELECT id FROM chat_room WHERE id=? FOR UPDATE", room);
        boolean changed = name != null && jdbc.update("UPDATE chat_room SET name=? WHERE id=? AND name<>?", name, room, name) > 0;
        var current = new java.util.HashSet<>(jdbc.queryForList("SELECT user_id FROM chat_member WHERE room_id=? AND left_at IS NULL", String.class, room));
        for (String user : members) {
            if (current.contains(user)) continue;
            if (jdbc.update("UPDATE chat_member SET left_at=NULL,joined_at=UTC_TIMESTAMP(6) WHERE room_id=? AND user_id=?", room, user) == 0)
                jdbc.update("INSERT INTO chat_member(room_id,user_id) VALUES (?,?)", room, user);
            changed = true;
        }
        for (String user : current) if (!members.contains(user)) {
            jdbc.update("UPDATE chat_member SET left_at=UTC_TIMESTAMP(6) WHERE room_id=? AND user_id=? AND left_at IS NULL", room, user);
            changed = true;
        }
        return changed;
    }
    public List<String> roomIds(String viewer, String before, int limit) {
        return jdbc.queryForList("SELECT room_id FROM chat_member WHERE user_id=? AND left_at IS NULL AND (? IS NULL OR room_id<?) ORDER BY room_id DESC LIMIT ?", String.class,viewer,before,before,limit);
    }
    public Optional<Message> retry(String room, String sender, String clientId) {
        return jdbc.query(MESSAGES + "WHERE m.room_id=? AND m.sender_id=? AND m.client_message_id=?", MESSAGE,room,sender,clientId).stream().findFirst().map(this::decorate);
    }
    public Optional<Message> message(String room, String id) {
        return jdbc.query(MESSAGES + "WHERE m.room_id=? AND m.id=?", MESSAGE,room,id).stream().findFirst();
    }
    public List<Message> messages(String room, Long before, Long after, int limit, String tag, List<String> hidden) {
        return jdbc.query(MESSAGES + "WHERE m.room_id=? AND (? IS NULL OR m.sequence_no<?) AND (? IS NULL OR m.sequence_no>?) AND (? IS NULL OR EXISTS(SELECT 1 FROM chat_message_tag mt JOIN chat_tag t ON t.id=mt.tag_id WHERE mt.message_id=m.id AND t.name=?)) " + visible(hidden) + "ORDER BY m.sequence_no "
                + (after == null ? "DESC" : "ASC") + " LIMIT ?", MESSAGE,args(java.util.Arrays.asList(room,before,before,after,after,tag,tag),hidden,limit)).stream().map(this::decorate).toList();
    }
    private Message decorate(Message message) {
        var tags=jdbc.queryForList("SELECT t.name FROM chat_message_tag mt JOIN chat_tag t ON t.id=mt.tag_id WHERE mt.message_id=? ORDER BY t.name",String.class,message.id());
        var mentions=jdbc.queryForList("SELECT user_id FROM chat_mention WHERE message_id=? ORDER BY user_id",String.class,message.id());
        return new Message(message.id(),message.roomId(),message.sequence(),message.senderId(),message.senderName(),message.clientMessageId(),message.body(),message.createdAt(),tags,mentions);
    }
    public void annotate(Message message,List<String> tags,Collection<String> mentions) {
        indexMessage(message.id(), message.body());
        for(String tag:tags) {
            jdbc.update("INSERT INTO chat_tag(name) VALUES (?) ON DUPLICATE KEY UPDATE name=?",tag,tag);
            jdbc.update("INSERT INTO chat_message_tag(message_id,tag_id) SELECT ?,id FROM chat_tag WHERE name=?",message.id(),tag);
        }
        for(String user:mentions) jdbc.update("INSERT INTO chat_mention(room_id,message_id,user_id) VALUES (?,?,?)",message.roomId(),message.id(),user);
    }
    public Page<InboxItem> inbox(String user,String before,boolean unread,String tag,int limit,boolean mentions,List<String> hidden) {
        String join=mentions?"JOIN chat_mention n ON n.message_id=m.id AND n.user_id=? ":"JOIN chat_message_tag mt ON mt.message_id=m.id JOIN chat_tag t ON t.id=mt.tag_id AND t.name=? ";
        var items=jdbc.query(MESSAGES+join+"JOIN chat_room r ON r.id=m.room_id JOIN chat_member cm ON cm.room_id=m.room_id AND cm.user_id=? AND cm.left_at IS NULL WHERE (? IS NULL OR m.id<?) "
                +(mentions&&unread?"AND n.read_at IS NULL ":"")+visible(hidden)+"ORDER BY m.id DESC LIMIT ?",
                (rs,i)->new InboxItem(MESSAGE.mapRow(rs,i),"",false),args(java.util.Arrays.asList(mentions?user:tag,user,before,before),hidden,limit+1));
        boolean more=items.size()>limit;
        var page=items.subList(0,Math.min(limit,items.size()));
        var results=page.stream().map(item->new InboxItem(decorate(item.message()),room(item.message().roomId(),user,hidden).name(),mentions && Boolean.TRUE.equals(jdbc.queryForObject("SELECT read_at IS NOT NULL FROM chat_mention WHERE message_id=? AND user_id=?",Boolean.class,item.message().id(),user)))).toList();
        return new Page<>(results,more?page.get(page.size()-1).message().id():null,more);
    }
    public Page<TagCount> tags(String user,String after,int limit,List<String> hidden) {
        var items=jdbc.query("SELECT t.name,COUNT(*) AS cnt FROM chat_tag t JOIN chat_message_tag mt ON mt.tag_id=t.id JOIN chat_message m ON m.id=mt.message_id JOIN chat_member cm ON cm.room_id=m.room_id AND cm.user_id=? AND cm.left_at IS NULL WHERE (? IS NULL OR t.name>?) "+visible(hidden)+"GROUP BY t.id,t.name ORDER BY t.name LIMIT ?",(rs,i)->new TagCount(rs.getString(1),rs.getLong(2)),args(java.util.Arrays.asList(user,after,after),hidden,limit+1));
        boolean more=items.size()>limit;
        var page=items.subList(0,Math.min(limit,items.size()));
        return new Page<>(page,more?page.get(page.size()-1).name():null,more);
    }
    public void signal(String room, String type) {
        jdbc.update("INSERT INTO chat_outbox(room_id,event_type) VALUES (?,?)",room,type);
    }
    public void indexMessage(String id, String body) {
        // Idempotent across application instances; all writes share the caller's transaction.
        jdbc.update("INSERT IGNORE INTO chat_search_document(message_id,normalized_body) VALUES (?,?)",id,ChatSearch.normalize(body));
        var grams = ChatSearch.grams(body);
        jdbc.batchUpdate("INSERT IGNORE INTO chat_search_gram(gram,message_id) VALUES (?,?)", grams, 500, (ps, gram) -> { ps.setString(1, gram); ps.setString(2, id); });
    }
    public Page<InboxItem> search(String user,String query,String roomId,String before,int limit,List<String> hidden) {
        var grams = ChatSearch.queryGrams(query);
        var args = new java.util.ArrayList<Object>(); args.add(grams.get(0)); args.add(user);
        var sql = new StringBuilder(MESSAGES + "JOIN chat_search_gram g ON g.message_id=m.id AND g.gram=? JOIN chat_search_document d ON d.message_id=m.id JOIN chat_member cm ON cm.room_id=m.room_id AND cm.user_id=? AND cm.left_at IS NULL ");
        sql.append("WHERE LOCATE(?,d.normalized_body)>0 "); args.add(query);
        if(roomId!=null) { sql.append("AND m.room_id=? "); args.add(roomId); }
        if(before!=null) { sql.append("AND m.id<? "); args.add(before); }
        for(int i=1;i<grams.size();i++) { sql.append("AND EXISTS(SELECT 1 FROM chat_search_gram probe WHERE probe.gram=? AND probe.message_id=m.id) "); args.add(grams.get(i)); }
        sql.append(visible(hidden)); args.addAll(hidden);
        sql.append("ORDER BY m.id DESC LIMIT ?"); args.add(limit+1);
        var rows=jdbc.query(sql.toString(),MESSAGE,args.toArray());
        boolean more=rows.size()>limit;
        var page=rows.subList(0,Math.min(limit,rows.size()));
        // Resolve each room once per result page, rather than computing unread counts per hit.
        var names = new java.util.HashMap<String,String>();
        var results = page.stream().map(message -> new InboxItem(decorate(message),names.computeIfAbsent(message.roomId(),id -> jdbc.queryForObject("SELECT COALESCE(name,'개인 대화') FROM chat_room WHERE id=?",String.class,id)),false)).toList();
        return new Page<>(results,more?page.get(page.size()-1).id():null,more);
    }
    public List<Person> visiblePeople(String viewer,List<String> ids) {
        if(ids.isEmpty()) return List.of();
        String placeholders=String.join(",",java.util.Collections.nCopies(ids.size(),"?"));
        var args=new java.util.ArrayList<Object>(); args.add(viewer); args.addAll(ids);
        return jdbc.query("SELECT DISTINCT p.user_id,u.nickname FROM chat_member self JOIN chat_member p ON p.room_id=self.room_id AND p.left_at IS NULL JOIN chat_user u ON u.user_id=p.user_id WHERE self.user_id=? AND self.left_at IS NULL AND p.user_id IN ("+placeholders+")",(rs,i)->new Person(rs.getString(1),rs.getString(2)),args.toArray());
    }
}
