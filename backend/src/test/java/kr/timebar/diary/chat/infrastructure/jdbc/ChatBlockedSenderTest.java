// 커뮤니티 채팅방에서 차단한 사이의 메시지가 목록·검색·호출·태그·방 미리보기·읽지 않음 수에서 함께 빠지고, 다른 대화는 그대로인지 확인한다.
package kr.timebar.diary.chat.infrastructure.jdbc;

import kr.timebar.diary.chat.application.ChatCommunities;
import kr.timebar.diary.chat.application.ChatIdentity;
import kr.timebar.diary.chat.application.ChatService;
import kr.timebar.diary.chat.domain.ChatModels.*;
import kr.timebar.diary.common.UlidGenerator;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.nio.charset.StandardCharsets;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class ChatBlockedSenderTest {
    private static final String COMMUNITY = "C".repeat(26), GROUP = "G".repeat(26);
    JdbcTemplate jdbc;
    ChatRepository repo;
    ChatIdentity identity = mock(ChatIdentity.class);
    ChatService service;

    @BeforeEach void setup() throws Exception {
        jdbc = new JdbcTemplate(new DriverManagerDataSource("jdbc:h2:mem:chat_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", ""));
        jdbc.execute("CREATE ALIAS UTC_TIMESTAMP FOR \"" + ChatBlockedSenderTest.class.getName() + ".now\"");
        for (String file : List.of("V1__chat_schema", "V2__mentions_and_tags", "V3__message_search", "V5__community_rooms"))
            for (String sql : new ClassPathResource("db/chat/" + file + ".sql").getContentAsString(StandardCharsets.UTF_8).replaceAll("(?m)^--.*$", "").split(";"))
                // H2가 모르는 글자 집합·정렬 표기만 뺀다. 시험은 짧은 계정 ID를 쓴다
                if (!sql.isBlank()) jdbc.execute(sql.replaceAll(" CHARACTER SET \\w+ COLLATE \\w+", "").replaceAll("ENGINE=InnoDB.*", "").replace("CHAR(26)", "VARCHAR(36)"));
        repo = new ChatRepository(jdbc);
        service = new ChatService(repo, identity, mock(ChatCommunities.class));
        when(identity.requireActive(anyString())).thenAnswer(call -> new Person(call.getArgument(0), call.getArgument(0)));
        for (String user : List.of("me", "blocked", "other")) repo.syncPerson(new Person(user, user));
        repo.createCommunityRoom(COMMUNITY, "모임", "me", "c1");
        jdbc.update("INSERT INTO chat_room(id,kind,name,owner_id) VALUES (?,'GROUP','그룹','me')", GROUP);
        for (String room : List.of(COMMUNITY, GROUP)) for (String user : List.of("me", "blocked", "other")) jdbc.update("INSERT INTO chat_member(room_id,user_id) VALUES (?,?)", room, user);
        when(identity.blockedWith("me")).thenReturn(List.of("blocked"));
        when(identity.blockedWith("blocked")).thenReturn(List.of("me"));
    }
    public static java.sql.Timestamp now(int digits) { return new java.sql.Timestamp(System.currentTimeMillis()); }

    private void say(String room, long sequence, String user, String body, String... mentions) {
        String id = UlidGenerator.newUlid();
        jdbc.update("INSERT INTO chat_message(id,room_id,sequence_no,sender_id,client_message_id,body) VALUES (?,?,?,?,?,?)", id, room, sequence, user, UUID.randomUUID().toString(), body);
        jdbc.update("UPDATE chat_room SET last_sequence=? WHERE id=?", sequence, room);
        jdbc.update("INSERT INTO chat_search_document(message_id,normalized_body) VALUES (?,?)", id, body);
        for (String gram : kr.timebar.diary.chat.domain.ChatSearch.grams(body)) jdbc.update("INSERT INTO chat_search_gram(gram,message_id) VALUES (?,?)", gram, id);
        if (body.contains("#")) {
            if (jdbc.queryForObject("SELECT COUNT(*) FROM chat_tag", Integer.class) == 0) jdbc.update("INSERT INTO chat_tag(name) VALUES ('러닝')");
            jdbc.update("INSERT INTO chat_message_tag(message_id,tag_id) SELECT ?,id FROM chat_tag", id);
        }
        for (String user2 : mentions) jdbc.update("INSERT INTO chat_mention(room_id,message_id,user_id) VALUES (?,?,?)", room, id, user2);
    }
    private static List<String> senders(List<Message> items) { return items.stream().map(Message::senderId).toList(); }
    private static List<String> found(Page<InboxItem> page) { return page.items().stream().map(item -> item.message().senderId()).toList(); }

    /** 숨긴 메시지를 건너뛰고도 한 쪽을 채우고, 앞뒤로 이어 읽어도 빠지거나 겹치지 않는다. */
    @Test void messagesSkipBlockedSendersAcrossPages() {
        for (int n = 1; n <= 9; n++) say(COMMUNITY, n, n % 3 == 0 ? "other" : "blocked", "글 " + n);
        var first = service.messages("me", COMMUNITY, null, null, 2, null);
        assertEquals(List.of("6", "9"), first.items().stream().map(Message::sequence).toList());
        assertTrue(first.hasNext());
        var older = service.messages("me", COMMUNITY, Long.valueOf(first.nextCursor()), null, 2, null);
        assertEquals(List.of("3"), older.items().stream().map(Message::sequence).toList());
        assertFalse(older.hasNext());
        assertEquals(List.of("3", "6"), service.messages("me", COMMUNITY, null, 0L, 2, null).items().stream().map(Message::sequence).toList());
        assertEquals(9, service.messages("other", COMMUNITY, null, null, 20, null).items().size());
    }

    /** 어느 쪽이 차단했든 서로 보이지 않고, 내 메시지와 그룹 대화는 그대로다. 구성원도 그대로다. */
    @Test void bothSidesAreHiddenAndOtherRoomsAreNot() {
        for (String room : List.of(COMMUNITY, GROUP)) { say(room, 1, "me", "내 글"); say(room, 2, "blocked", "상대 글"); say(room, 3, "other", "다른 글"); }
        assertEquals(List.of("me", "other"), senders(service.messages("me", COMMUNITY, null, null, 20, null).items()));
        assertEquals(List.of("blocked", "other"), senders(service.messages("blocked", COMMUNITY, null, null, 20, null).items()));
        assertEquals(3, service.messages("me", GROUP, null, null, 20, null).items().size());
        assertEquals(3, service.room("me", COMMUNITY).members().size());
    }

    /** 방 미리보기와 읽지 않음 수는 목록에 보이는 메시지만 센다. 보이는 마지막까지 읽으면 0이다. */
    @Test void previewAndUnreadCountMatchTheList() {
        say(COMMUNITY, 1, "other", "보이는 글"); say(COMMUNITY, 2, "blocked", "상대 글");
        say(GROUP, 1, "blocked", "그룹 글");
        var room = service.room("me", COMMUNITY);
        assertEquals("보이는 글", room.lastMessage().body());
        assertEquals(1, room.unreadCount());
        service.read("me", COMMUNITY, 1);
        assertEquals(0, service.room("me", COMMUNITY).unreadCount());
        var rooms = service.rooms("me", null, 20).items();
        assertEquals(List.of(1L, 0L), rooms.stream().map(Room::unreadCount).toList());
        assertEquals("그룹 글", rooms.get(0).lastMessage().body());
        assertEquals("상대 글", service.room("other", COMMUNITY).lastMessage().body());
    }

    /** 검색, 나를 부른 메시지, 태그 모음과 태그 수도 같다. */
    @Test void searchMentionsAndTagsFollowTheSameRule() {
        say(COMMUNITY, 1, "other", "아침 #러닝", "me"); say(COMMUNITY, 2, "blocked", "아침 #러닝", "me"); say(GROUP, 1, "blocked", "아침 #러닝", "me");
        assertEquals(List.of("blocked", "other"), found(service.search("me", "아침", null, null, 20)));
        assertEquals(List.of("other"), found(service.search("me", "아침", COMMUNITY, null, 20)));
        assertEquals(List.of("blocked", "other"), found(service.mentions("me", null, true, 20)));
        assertEquals(List.of("blocked", "other"), found(service.tagged("me", "러닝", null, 20)));
        assertEquals(2, service.tags("me", null, 20).items().get(0).messageCount());
        assertEquals(3, service.tags("other", null, 20).items().get(0).messageCount());
    }
}
