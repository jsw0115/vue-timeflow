// 시험에서 Redis 대신 쓰는 메모리 참여 저장소. 만료는 주입한 시계로 잰다.
package kr.timebar.diary.focus;

import java.time.Clock;
import java.time.Instant;
import java.util.*;

class MemoryFocusStore implements FocusStore {
    private record Stored(Entry entry, Instant expires) {}
    private final Map<String,Stored> users = new HashMap<>();
    private final Clock clock;
    MemoryFocusStore(Clock clock) { this.clock = clock; }

    @Override public Optional<Entry> find(String userId) {
        return Optional.ofNullable(users.get(userId)).filter(stored -> stored.expires().isAfter(clock.instant())).map(Stored::entry);
    }
    @Override public Map<String,Entry> room(String roomId) {
        var result = new HashMap<String,Entry>();
        for (String user : users.keySet()) find(user).filter(entry -> entry.roomId().equals(roomId)).ifPresent(entry -> result.put(user, entry));
        return result;
    }
    @Override public Optional<String> join(String userId, Entry entry) {
        var previous = find(userId).map(Entry::roomId).filter(room -> !room.equals(entry.roomId()));
        users.put(userId, new Stored(entry, clock.instant().plus(TTL)));
        return previous;
    }
    @Override public boolean update(String userId, Entry entry) {
        boolean same = find(userId).filter(old -> old.roomId().equals(entry.roomId()) && old.memberSince().equals(entry.memberSince())).isPresent();
        if (same) users.put(userId, new Stored(entry, users.get(userId).expires()));
        return same;
    }
    @Override public boolean leave(String userId, String roomId) {
        boolean here = find(userId).filter(entry -> entry.roomId().equals(roomId)).isPresent();
        if (here) users.remove(userId);
        return here;
    }
}
