package kr.timebar.diary.chat.infrastructure;

import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.chat.application.ChatIdentity;
import kr.timebar.diary.chat.domain.ChatModels.Person;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.operations.SanctionGate;
import kr.timebar.diary.social.SocialService;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;

@Component
@ConditionalOnProperty(name = "app.chat.enabled", havingValue = "true")
public class CoreChatIdentity implements ChatIdentity {
    private final UserRepository users;
    private final SocialService social;
    private final SanctionGate gate;
    public CoreChatIdentity(UserRepository users, SocialService social, SanctionGate gate) { this.users = users; this.social = social; this.gate = gate; }
    private boolean active(UserEntity user) { return user.isActive() && !Integer.valueOf(0).equals(user.getIsEnabled()); }
    @Override public Person requireActive(String id) {
        return users.findById(id).filter(this::active).map(u -> new Person(u.getId(), u.getNickname()))
                .orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN, "사용할 수 없는 계정입니다."));
    }
    @Override public Optional<Person> findByEmail(String email) {
        return users.findByEmail(email.trim().toLowerCase(Locale.ROOT)).filter(this::active)
                .map(u -> new Person(u.getId(), u.getNickname()));
    }
    /** 차단 목록(feature_block)은 소셜 도메인이 가진다. 채팅 SQL은 이 표를 직접 읽지 않는다. */
    @Override public boolean blocked(String userId, String otherId) { return social.blocked(userId, otherId); }
    @Override public List<String> blockedWith(String userId) { return social.blockedWith(userId); }
    @Override public void requireCommunityWritable(String userId) { gate.requireWritable(userId); }
    @Override public void requireCommunityJoinable(String userId) { gate.requireJoinable(userId); }
    @Override public Set<String> communityRestricted(Collection<String> userIds) { return gate.restricted(userIds); }
}
