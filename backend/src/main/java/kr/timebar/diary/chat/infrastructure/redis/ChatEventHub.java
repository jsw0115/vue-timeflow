package kr.timebar.diary.chat.infrastructure.redis;

import com.fasterxml.jackson.databind.ObjectMapper;
import kr.timebar.diary.chat.application.ChatIdentity;
import kr.timebar.diary.chat.domain.ChatModels.Signal;
import kr.timebar.diary.chat.infrastructure.jdbc.ChatRepository;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.data.redis.connection.Message;
import org.springframework.data.redis.connection.MessageListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import java.time.Instant;
import java.util.HashMap;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

@Component
@ConditionalOnProperty(name="app.chat.enabled",havingValue="true")
public class ChatEventHub implements MessageListener {
    private record Connection(String userId, Instant expires, SseEmitter emitter) {}
    /** 한 계정이 함께 열 수 있는 창 수(DEC-109). */
    private static final int MAX_WINDOWS=5;
    private final Set<Connection> connections=ConcurrentHashMap.newKeySet();
    /** 닫힌 창을 정리하는 중인 계정. */
    private final Set<String> cleaning=ConcurrentHashMap.newKeySet();
    private final ChatRepository repo;
    private final ChatIdentity identity;
    private final ObjectMapper mapper;
    public ChatEventHub(ChatRepository repo,ChatIdentity identity,ObjectMapper mapper) { this.repo=repo;this.identity=identity;this.mapper=mapper; }
    public SseEmitter connect(String user,Instant expiry) {
        identity.requireActive(user);
        dropClosedWindows(user);
        SseEmitter emitter;
        Connection connection;
        synchronized(this) {
            if(windows(user)>=MAX_WINDOWS) throw new ApiException(ErrorCode.RATE_LIMITED,"열린 채팅 창이 너무 많습니다.");
            long lifetime=Math.min(60000,expiry.toEpochMilli()-System.currentTimeMillis());
            if(lifetime<=0) throw new ApiException(ErrorCode.TOKEN_EXPIRED);
            emitter=new SseEmitter(lifetime);
            connection=new Connection(user,expiry,emitter);
            connections.add(connection);
        }
        emitter.onCompletion(()->connections.remove(connection));
        emitter.onTimeout(()->close(connection));
        emitter.onError(error->connections.remove(connection));
        send(connection,"connected",java.util.Map.of("reconcile",true));
        return emitter;
    }
    private long windows(String user) { return connections.stream().filter(c->c.userId.equals(user)).count(); }
    /**
     * 브라우저가 닫은 창은 서버가 보내 봐야 드러난다. 한도에 닿았을 때만 그 계정의 창에 하트비트를 보내 닫힌 것을 지운다.
     * 닫힌 소켓도 첫 전송은 받아 주고 상대의 거절이 돌아온 뒤에야 실패하므로 잠깐 뒤 한 번 더 보낸다.
     * 전송이 막혀도 다른 사람의 연결을 붙잡지 않도록 잠금 밖에서 부른다.
     * 계정마다 하나만 정리하고 겹친 요청은 바로 429다. 모두 기다리면 한 사람이 요청 스레드를 다 묶을 수 있다.
     */
    private void dropClosedWindows(String user) {
        if(windows(user)<MAX_WINDOWS||!cleaning.add(user)) return;
        try {
            for(int attempt=0;attempt<2&&windows(user)>=MAX_WINDOWS;attempt++) {
                if(attempt>0) try { Thread.sleep(200); } catch(InterruptedException stopping) { Thread.currentThread().interrupt();return; }
                for(var connection:connections) if(connection.userId.equals(user)) send(connection,"heartbeat",Instant.now().toString());
            }
        } finally { cleaning.remove(user); }
    }
    @Override public void onMessage(Message message,byte[] pattern) {
        try {
            var signal=mapper.readValue(message.getBody(),Signal.class);
            // 한 사람이 창을 여럿 열어도 신호마다 한 번만 조회한다
            var members=new HashMap<String,Boolean>();
            for(var connection:connections) {
                try {
                    if(connection.expires.isBefore(Instant.now())) { close(connection); continue; }
                    // No message text is ever sent via Pub/Sub. Re-fetch is authorized independently.
                    // 정지·탈퇴로 닫힌 계정은 다음 하트비트까지 기다리지 않고 여기서 끊는다
                    if(!members.computeIfAbsent(connection.userId,id->{
                        if(!repo.isMember(signal.roomId(),id)) return false;
                        identity.requireActive(id);
                        return true;
                    })) continue;
                    send(connection,"changed",signal);
                } catch(RuntimeException error) { close(connection); }
            }
        } catch(java.io.IOException ignored) { /* Ignore invalid internal envelope. */ }
    }
    @Scheduled(fixedDelay=15000) public void heartbeat() {
        for(var connection:connections) {
            try { identity.requireActive(connection.userId); send(connection,"heartbeat",Instant.now().toString()); }
            catch(RuntimeException error) { close(connection); }
        }
    }
    private void send(Connection connection,String event,Object data) {
        try { connection.emitter.send(SseEmitter.event().name(event).data(data)); }
        // 상대가 끊은 연결은 컨테이너가 끝낸다. 여기서 complete를 부르면 그 정리와 겹쳐 오류가 난다(ResponseBodyEmitter.send 설명)
        catch(java.io.IOException disconnected) { connections.remove(connection); }
        catch(RuntimeException error) { close(connection); }
    }
    private void close(Connection connection) { connections.remove(connection);connection.emitter.complete(); }
}
