package kr.timebar.diary.chat.application;

import kr.timebar.diary.chat.domain.ChatModels.Person;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/** Only this port crosses the core identity boundary. No chat SQL references core tables. */
public interface ChatIdentity {
    Person requireActive(String userId);
    Optional<Person> findByEmail(String email);
    /** 두 계정 사이에 어느 쪽이든 차단이 있으면 true다. 차단 관계면 찾기·새 대화·개인 대화 메시지를 막는다. */
    boolean blocked(String userId, String otherId);
    /** 어느 쪽이든 차단한 사이의 계정. 커뮤니티 채팅방에서 서로의 메시지를 보이지 않게 할 때 쓴다. */
    List<String> blockedWith(String userId);
    /** 커뮤니티 이용이 제한된 계정이면 403이다. 커뮤니티 채팅방에 쓸 때만 부른다. */
    void requireCommunityWritable(String userId);
    /** 커뮤니티 이용이 제한된 계정이면 403이다. 커뮤니티 방의 같이 하기에 참여할 때 부른다(DEC-371). */
    void requireCommunityJoinable(String userId);
    /** 이 가운데 커뮤니티 이용이 제한된 계정. */
    Set<String> communityRestricted(Collection<String> userIds);
}
