// 같이 하기 시험의 방 구성원·계정·타이머 기록·시계를 메모리에 만든다.
package kr.timebar.diary.focus;

import kr.timebar.diary.chat.application.ChatIdentity;
import kr.timebar.diary.chat.config.ChatConfiguration;
import kr.timebar.diary.chat.domain.ChatModels.Person;
import kr.timebar.diary.chat.infrastructure.jdbc.ChatRepository;
import kr.timebar.diary.chat.infrastructure.redis.ChatEphemeral;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureType;
import org.springframework.data.redis.core.StringRedisTemplate;
import tools.jackson.databind.ObjectMapper;

import java.time.*;
import java.util.*;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class FocusFixture {
    static final String ROOM = "00000000000000000000000001", OTHER_ROOM = "00000000000000000000000002";

    Instant now = Instant.parse("2027-01-02T00:00:00Z");
    final Clock clock = new Clock() {
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    };
    final Map<String,Map<String,Instant>> members = new HashMap<>();
    final Map<String,Map<String,Object>> recordings = new HashMap<>();
    final Map<String,String> nicknames = new HashMap<>();
    final Set<String> inactive = new HashSet<>();
    final Set<String> restricted = new HashSet<>(), communityRooms = new HashSet<>();
    final Set<List<String>> blocks = new HashSet<>();
    final ChatRepository chat = mock(ChatRepository.class);
    final ChatIdentity identity = mock(ChatIdentity.class);
    final FeatureStore records = mock(FeatureStore.class);
    final StringRedisTemplate redis = mock(StringRedisTemplate.class);
    final MemoryFocusStore store = new MemoryFocusStore(clock);
    final FocusRoomService service;

    FocusFixture() {
        when(chat.memberships(anyString())).thenAnswer(call -> members.getOrDefault(call.<String>getArgument(0), Map.of()).entrySet().stream()
                .map(member -> new ChatRepository.Membership(member.getKey(), member.getValue())).toList());
        when(identity.requireActive(anyString())).thenAnswer(call -> {
            String id = call.getArgument(0);
            if (inactive.contains(id)) throw new ApiException(ErrorCode.FORBIDDEN);
            return new Person(id, nicknames.getOrDefault(id, id));
        });
        when(identity.blocked(anyString(), anyString())).thenAnswer(call ->
                blocks.contains(List.of(call.<String>getArgument(0), call.getArgument(1))) || blocks.contains(List.of(call.<String>getArgument(1), call.getArgument(0))));
        when(chat.isCommunityRoom(anyString())).thenAnswer(call -> communityRooms.contains(call.<String>getArgument(0)));
        doAnswer(call -> { if (restricted.contains(call.<String>getArgument(0))) throw new ApiException(ErrorCode.COMMUNITY_RESTRICTED); return null; }).when(identity).requireCommunityJoinable(anyString());
        when(identity.communityRestricted(anyCollection())).thenAnswer(call -> {
            var found = new HashSet<String>(call.<Collection<String>>getArgument(0));
            found.retainAll(restricted);
            return found;
        });
        when(records.optional(anyString(), eq(FeatureType.ACTUAL_SESSION), anyString())).thenAnswer(call ->
                Optional.ofNullable(recordings.get(call.<String>getArgument(0) + "/" + call.getArgument(2))));
        service = new FocusRoomService(store, chat, identity, records, new ChatEphemeral(redis, new ObjectMapper()), clock);
    }

    /** 가입 시각에 마이크로초를 둔다. */
    void member(String room, String... users) {
        for (String user : users) members.computeIfAbsent(room, key -> new HashMap<>()).put(user, now.plusNanos(123_456_000));
    }
    /** 지금 시작한 타이머를 만들고 기록 번호를 돌려준다. */
    String running(String user) {
        String id = "recording-" + user + "-" + recordings.size() + "-0000000000";
        recordings.put(user + "/" + id, new HashMap<>(Map.of("title", "비밀 제목", "state", "RUNNING", "startedAt", now.toString())));
        return id;
    }
    Map<String,Object> recording(String user, String id) { return recordings.get(user + "/" + id); }
    /** 방 구성원으로 넣고 타이머를 시작해 참여한다. */
    String join(String room, String user) {
        member(room, user);
        String id = running(user);
        service.put(user, room, id, true);
        return id;
    }
    void verifySignals(String room, int times) {
        verify(redis, times(times)).convertAndSend(eq(ChatConfiguration.CHANNEL), contains("\"roomId\":\"" + room + "\",\"type\":\"FOCUS\""));
    }
}
