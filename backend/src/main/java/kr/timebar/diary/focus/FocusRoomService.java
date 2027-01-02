// 채팅방 단위의 같이 하기 참여·갱신·나가기와, 읽는 사람에게 보일 참여자 목록을 만든다(DEC-266~268).
package kr.timebar.diary.focus;

import kr.timebar.diary.chat.application.ChatIdentity;
import kr.timebar.diary.chat.infrastructure.jdbc.ChatRepository;
import kr.timebar.diary.chat.infrastructure.redis.ChatEphemeral;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.records.RecordingTime;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

// 트랜잭션을 걸지 않는다. 참여자 한 명의 계정 검사 실패를 잡고 넘어가야 한다.
@Service
@ConditionalOnProperty(name = "app.chat.enabled", havingValue = "true")
public class FocusRoomService {
    public record Participant(String userId, String nickname, String state, long elapsedSeconds) {}
    public record FocusRoom(boolean joined, int total, List<Participant> participants) {}

    private static final String ROOM_ID = "[0-9A-HJKMNP-TV-Z]{26}";
    private static final int LIST_LIMIT = 100;

    private final FocusStore store;
    private final ChatRepository chat;
    private final ChatIdentity identity;
    private final FeatureStore records;
    private final ChatEphemeral signals;
    private final Clock clock;

    @Autowired
    public FocusRoomService(FocusStore store, ChatRepository chat, ChatIdentity identity, FeatureStore records, ChatEphemeral signals) {
        this(store, chat, identity, records, signals, Clock.systemUTC());
    }

    FocusRoomService(FocusStore store, ChatRepository chat, ChatIdentity identity, FeatureStore records, ChatEphemeral signals, Clock clock) {
        this.store = store; this.chat = chat; this.identity = identity; this.records = records; this.signals = signals; this.clock = clock;
    }

    /** 지금도 유효한 내 참여 방. 없으면 null이다. 커뮤니티 이용이 제한됐으면 커뮤니티 방의 참여를 끝낸다(DEC-371). */
    public String current(String user) {
        identity.requireActive(user);
        var room = store.find(user).filter(entry -> entry.memberSince().equals(members(entry.roomId()).get(user)))
                .map(FocusStore.Entry::roomId).orElse(null);
        return room != null && !endRestricted(room, List.of(user)).isEmpty() ? null : room;
    }

    public FocusRoom room(String user, String room) {
        identity.requireActive(user);
        return view(user, room, requireMember(user, room));
    }

    /** join이면 참여(만료를 새로 센다), 아니면 참여 중인 방의 타이머 기록만 바꾼다. */
    public FocusRoom put(String user, String room, String recordingId, boolean join) {
        identity.requireActive(user);
        var members = requireMember(user, room);
        if (chat.isCommunityRoom(room)) {
            try { identity.requireCommunityJoinable(user); }
            catch (ApiException restricted) { leave(user, room); throw restricted; }
        }
        if (focus(user, recordingId, clock.instant()).isEmpty()) throw new ApiException(ErrorCode.CONFLICT, "진행 중인 타이머가 없어요.");
        var entry = new FocusStore.Entry(room, recordingId, members.get(user));
        if (join) store.join(user, entry).ifPresent(signals::focus);
        else if (!store.update(user, entry)) throw new ApiException(ErrorCode.CONFLICT, "참여 중이 아니에요.");
        signals.focus(room);
        return view(user, room, members);
    }

    /** 구성원에서 빠진 뒤에도 나갈 수 있다. 참여 중이 아니었으면 신호를 보내지 않는다. */
    public void leave(String user, String room) {
        if (store.leave(user, room)) signals.focus(room);
    }

    /** 커뮤니티 방에 참여한 계정 가운데 이용이 제한된 계정의 참여를 끝내고 그 계정을 돌려준다. */
    private Set<String> endRestricted(String room, Collection<String> users) {
        if (users.isEmpty() || !chat.isCommunityRoom(room)) return Set.of();
        var restricted = identity.communityRestricted(users);
        restricted.forEach(user -> leave(user, room));
        return restricted;
    }

    private Map<String,String> members(String room) {
        return chat.memberships(room).stream().collect(Collectors.toMap(ChatRepository.Membership::userId, member -> member.joinedAt().toString()));
    }

    private Map<String,String> requireMember(String user, String room) {
        var members = room.matches(ROOM_ID) ? members(room) : Map.<String,String>of();
        if (!members.containsKey(user)) throw new ApiException(ErrorCode.NOT_FOUND, "대화를 찾을 수 없거나 참여 권한이 없습니다.");
        return members;
    }

    private Optional<RecordingTime.FocusTime> focus(String user, String recordingId, Instant now) {
        return records.optional(user, FeatureType.ACTUAL_SESSION, recordingId).flatMap(row -> RecordingTime.focus(row, now));
    }

    /** 모든 응답의 명단은 여기서만 만든다. 거른 뒤에 세고, 정렬한 다음 자른다(설계 5.1-4, DEC-268-b). */
    private FocusRoom view(String viewer, String room, Map<String,String> members) {
        var entries = new HashMap<>(store.room(room));
        entries.keySet().removeAll(endRestricted(room, Set.copyOf(entries.keySet())));
        Instant now = clock.instant();
        // shortcut: 참여자마다 계정·차단·기록을 따로 읽는다. 참여자가 100명을 넘는 방이 생기면 묶음 조회로 바꾼다.
        var shown = new ArrayList<Participant>();
        entries.forEach((user, entry) -> visible(viewer, user, entry, members, now).ifPresent(shown::add));
        var mine = entries.get(viewer);
        shown.sort(Comparator.<Participant,Boolean>comparing(p -> !p.userId().equals(viewer))
                .thenComparing(p -> !"FOCUSING".equals(p.state()))
                .thenComparing(Participant::nickname).thenComparing(Participant::userId));
        return new FocusRoom(mine != null && mine.memberSince().equals(members.get(viewer)), shown.size(), shown.stream().limit(LIST_LIMIT).toList());
    }

    private Optional<Participant> visible(String viewer, String user, FocusStore.Entry entry, Map<String,String> members, Instant now) {
        if (!entry.memberSince().equals(members.get(user))) return Optional.empty();
        String nickname;
        try { nickname = identity.requireActive(user).nickname(); }
        catch (ApiException unusable) { return Optional.empty(); }
        if (!user.equals(viewer) && identity.blocked(viewer, user)) return Optional.empty();
        return focus(user, entry.recordingId(), now).map(time -> new Participant(user, nickname, time.state(), time.elapsedSeconds()));
    }
}
