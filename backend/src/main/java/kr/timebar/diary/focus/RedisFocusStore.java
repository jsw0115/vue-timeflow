// 같이 하기 참여 값을 Redis에 두고, 비교와 저장·삭제를 Lua 스크립트 한 번으로 처리한다.
package kr.timebar.diary.focus;

import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

import java.util.*;

// shortcut: 스크립트가 값에서 읽은 키도 다룬다. Redis 클러스터를 쓰게 되면 키에 해시 태그가 필요하다.
@Component
@ConditionalOnProperty(name = "app.chat.enabled", havingValue = "true")
public class RedisFocusStore implements FocusStore {
    private static final String USER = "timeflow:focus:user:", ROOM = "timeflow:focus:room:";
    private static final RedisScript<String> JOIN = new DefaultRedisScript<>("""
            local old = redis.call('GET', KEYS[1])
            local previous = false
            if old then
              local room = cjson.decode(old).roomId
              if room ~= ARGV[4] then previous = room; redis.call('SREM', ARGV[5] .. room, ARGV[1]) end
            end
            redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
            redis.call('SADD', KEYS[2], ARGV[1])
            redis.call('EXPIRE', KEYS[2], ARGV[3])
            return previous
            """, String.class);
    private static final RedisScript<Long> UPDATE = new DefaultRedisScript<>("""
            local old = redis.call('GET', KEYS[1])
            if not old then return 0 end
            local value = cjson.decode(old)
            if value.roomId ~= ARGV[2] or value.memberSince ~= ARGV[3] then return 0 end
            redis.call('SET', KEYS[1], ARGV[1], 'KEEPTTL')
            return 1
            """, Long.class);
    private static final RedisScript<Long> LEAVE = new DefaultRedisScript<>("""
            local old = redis.call('GET', KEYS[1])
            if not old or cjson.decode(old).roomId ~= ARGV[1] then return 0 end
            redis.call('DEL', KEYS[1])
            redis.call('SREM', KEYS[2], ARGV[2])
            return 1
            """, Long.class);
    @SuppressWarnings("rawtypes")
    private static final RedisScript<List> MEMBERS = new DefaultRedisScript<>("""
            local result = {}
            for _, id in ipairs(redis.call('SMEMBERS', KEYS[1])) do
              local value = redis.call('GET', ARGV[1] .. id)
              if value and cjson.decode(value).roomId == ARGV[2] then
                result[#result + 1] = id
                result[#result + 1] = value
              else
                redis.call('SREM', KEYS[1], id)
              end
            end
            return result
            """, List.class);

    private final StringRedisTemplate redis;
    private final ObjectMapper mapper;

    public RedisFocusStore(StringRedisTemplate redis, ObjectMapper mapper) { this.redis = redis; this.mapper = mapper; }

    @Override public Optional<Entry> find(String userId) {
        return Optional.ofNullable(call(() -> redis.opsForValue().get(USER + userId))).map(this::read);
    }

    @Override public Map<String,Entry> room(String roomId) {
        List<?> found = call(() -> redis.execute(MEMBERS, List.of(ROOM + roomId), USER, roomId));
        var result = new HashMap<String,Entry>();
        for (int i = 0; i + 1 < found.size(); i += 2) result.put(found.get(i).toString(), read(found.get(i + 1).toString()));
        return result;
    }

    @Override public Optional<String> join(String userId, Entry entry) {
        String json = mapper.writeValueAsString(entry);
        return Optional.ofNullable(call(() -> redis.execute(JOIN, List.of(USER + userId, ROOM + entry.roomId()),
                userId, json, Long.toString(TTL.toSeconds()), entry.roomId(), ROOM)));
    }

    @Override public boolean update(String userId, Entry entry) {
        String json = mapper.writeValueAsString(entry);
        return Long.valueOf(1).equals(call(() -> redis.execute(UPDATE, List.of(USER + userId), json, entry.roomId(), entry.memberSince())));
    }

    @Override public boolean leave(String userId, String roomId) {
        return Long.valueOf(1).equals(call(() -> redis.execute(LEAVE, List.of(USER + userId, ROOM + roomId), roomId, userId)));
    }

    private Entry read(String json) { return mapper.readValue(json, Entry.class); }

    /** Redis를 쓸 수 없으면 빈 결과로 바꾸지 않고 503으로 답한다. */
    private static <T> T call(java.util.function.Supplier<T> command) {
        try { return command.get(); }
        catch (DataAccessException unavailable) { throw new ApiException(ErrorCode.SERVICE_UNAVAILABLE, "같이 하기를 잠시 쓸 수 없어요."); }
    }
}
