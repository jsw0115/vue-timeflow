// 자료를 지운 계정이 보낸 채팅 메시지의 내용·검색 색인·멘션을 지우고 그룹 대화에서 내보낸다(IMP-101).
package kr.timebar.diary.chat.infrastructure;

import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.chat.infrastructure.jdbc.ChatRepository;
import kr.timebar.diary.operations.AccountPurged;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "app.chat.enabled", havingValue = "true")
public class ChatAccountPurge {
    /** 메시지 순번과 읽음 수가 어긋나지 않게 행은 두고 내용만 바꾼다. */
    static final String REMOVED = "탈퇴한 사용자가 보낸 메시지예요.";
    private final ChatRepository repo;
    public ChatAccountPurge(ChatRepository repo) { this.repo = repo; }

    /** 동기 리스너라 AccountPurge와 같은 트랜잭션이다. */
    @EventListener public void on(AccountPurged event) {
        var jdbc = repo.jdbc();
        String user = event.userId();
        var rooms = jdbc.queryForList("SELECT room_id FROM chat_member WHERE user_id=? ORDER BY room_id", String.class, user);
        for (String room : rooms) jdbc.queryForList("SELECT id FROM chat_room WHERE id=? FOR UPDATE", room);
        String sent = " WHERE message_id IN (SELECT id FROM chat_message WHERE sender_id=?)";
        for (String table : new String[]{"chat_search_gram", "chat_search_document", "chat_message_tag", "chat_mention"}) jdbc.update("DELETE FROM " + table + sent, user);
        jdbc.update("DELETE FROM chat_mention WHERE user_id=?", user);
        jdbc.update("UPDATE chat_message SET body=? WHERE sender_id=?", REMOVED, user);
        jdbc.update("UPDATE chat_user SET nickname=? WHERE user_id=?", UserEntity.PURGED_NICKNAME, user);
        for (String room : rooms) {
            // 방장이었으면 먼저 들어온 사람에게 넘긴다. 개인 대화는 상대가 자기 메시지를 계속 볼 수 있게 그대로 둔다
            jdbc.queryForList("SELECT m.user_id FROM chat_member m JOIN chat_room r ON r.id=m.room_id WHERE r.id=? AND r.kind='GROUP' AND r.owner_id=? AND m.left_at IS NULL AND m.user_id<>? ORDER BY m.joined_at,m.user_id LIMIT 1", String.class, room, user, user)
                .forEach(next -> jdbc.update("UPDATE chat_room SET owner_id=? WHERE id=?", next, room));
            jdbc.update("UPDATE chat_member SET left_at=UTC_TIMESTAMP(6) WHERE room_id=? AND user_id=? AND left_at IS NULL AND EXISTS (SELECT 1 FROM chat_room r WHERE r.id=? AND r.kind='GROUP')", room, user, room);
            repo.signal(room, "ROOM");
        }
    }
}
