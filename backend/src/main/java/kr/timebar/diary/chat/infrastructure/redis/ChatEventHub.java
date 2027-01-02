package kr.timebar.diary.chat.infrastructure.redis;

import tools.jackson.databind.ObjectMapper;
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
import jakarta.annotation.PreDestroy;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

@Component
@ConditionalOnProperty(name="app.chat.enabled",havingValue="true")
public class ChatEventHub implements MessageListener {
    private record Event(String name, Object data) {}
    private static final class Connection {
        private final String userId;
        private final Instant expires;
        private final SseEmitter emitter;
        // 아래 셋은 이 객체의 잠금으로만 읽고 바꾼다. 잠근 채로 보내지 않는다
        private final ArrayDeque<Event> pending=new ArrayDeque<>();
        private boolean draining,closing;
        private Connection(String userId, Instant expires, SseEmitter emitter) { this.userId=userId;this.expires=expires;this.emitter=emitter; }
    }
    /** 한 계정이 함께 열 수 있는 창 수(DEC-109). */
    private static final int MAX_WINDOWS=5;
    /** 한 창에 밀려 있을 수 있는 이벤트 수. 넘으면 받지 않는 창으로 보고 끊는다. */
    private static final int MAX_PENDING=100;
    /** 창마다 일꾼은 하나다. 만료로 목록에서 빠진 창의 일꾼은 컨테이너가 전송을 포기할 때까지 남을 수 있다. */
    private final ExecutorService senders=Executors.newCachedThreadPool(task->{ var thread=new Thread(task,"chat-send");thread.setDaemon(true);return thread; });
    private final Set<Connection> connections=ConcurrentHashMap.newKeySet();
    /** 닫힌 창을 정리하는 중인 계정. 겹친 요청은 이것의 끝을 잠깐 기다린다. */
    private final Map<String,CompletableFuture<Void>> cleaning=new ConcurrentHashMap<>();
    private final ChatRepository repo;
    private final ChatIdentity identity;
    private final ObjectMapper mapper;
    public ChatEventHub(ChatRepository repo,ChatIdentity identity,ObjectMapper mapper) { this.repo=repo;this.identity=identity;this.mapper=mapper; }
    public CompletableFuture<SseEmitter> connect(String user,Instant expiry) {
        identity.requireActive(user);
        // 등록해 보고 가득 찼을 때만 정리한다. 창 수를 먼저 세어 정리를 건너뛰면, 같은 빈자리를 본 다른 요청이 채운 뒤 정리도 없이 429가 난다(IMP-070)
        var opened=register(user,expiry,false);
        if(opened!=null) return CompletableFuture.completedFuture(opened);
        var running=dropClosedWindows(user);
        if(running==null) return CompletableFuture.completedFuture(register(user,expiry,true));
        // 요청 스레드를 돌려주고 정리가 끝나면 연다. 정리가 막혀 있으면 잠깐 뒤 지금 창 수로 정한다(IMP-067 (6))
        return running.completeOnTimeout(null,400,TimeUnit.MILLISECONDS).thenApplyAsync(done->register(user,expiry,true),senders);
    }
    /** 자리가 없으면 정리하기 전에는 null을 돌려주고, 정리한 뒤에는 거절한다. */
    private SseEmitter register(String user,Instant expiry,boolean cleaned) {
        SseEmitter emitter;
        Connection connection;
        synchronized(this) {
            if(windows(user)>=MAX_WINDOWS) {
                if(!cleaned) return null;
                throw new ApiException(ErrorCode.RATE_LIMITED,"열린 채팅 창이 너무 많습니다.");
            }
            long lifetime=Math.min(60000,expiry.toEpochMilli()-System.currentTimeMillis());
            if(lifetime<=0) throw new ApiException(ErrorCode.TOKEN_EXPIRED);
            emitter=new SseEmitter(lifetime);
            connection=new Connection(user,expiry,emitter);
            // 응답에 붙기 전이라 쌓아 두기만 한다. 목록에 넣기 전에 보내야 신호보다 먼저 나간다
            send(connection,"connected",java.util.Map.of("reconcile",true));
            connections.add(connection);
        }
        emitter.onCompletion(()->connections.remove(connection));
        emitter.onTimeout(()->close(connection));
        emitter.onError(error->connections.remove(connection));
        return emitter;
    }
    private long windows(String user) { return connections.stream().filter(c->c.userId.equals(user)).count(); }
    /**
     * 브라우저가 닫은 창은 서버가 보내 봐야 드러난다. 한도에 닿았을 때만 그 계정의 창에 하트비트를 보내 닫힌 것을 지운다.
     * 닫힌 소켓도 첫 전송은 받아 주고 상대의 거절이 돌아온 뒤에야 실패하며, 프록시 뒤에서는 한 번 더 늦어 잠깐씩 띄워 세 번 보낸다.
     * 닫힌 뒤의 전송 두 번을 받고 정상으로 닫는(FIN) 프록시라면 네 번째에야 드러나 이번에는 남는다.
     * 전송이 막혀도 다른 사람의 연결을 붙잡지 않도록 잠금 밖에서 부른다. 계정마다 하나만 정리한다.
     * 남이 정리하는 중이면 그 끝을 알리는 것을 돌려주고, 아니면 null이다.
     */
    private CompletableFuture<Void> dropClosedWindows(String user) {
        var mine=new CompletableFuture<Void>();
        var running=cleaning.putIfAbsent(user,mine);
        // 복사본이라 기다리던 쪽의 시간 초과가 정리하는 쪽의 것을 끝내지 않는다
        if(running!=null) return running.copy();
        try {
            // 한 자리가 비었다고 그치면 함께 기다린 창들이 다시 막히므로, 남은 창이 있으면 세 번 모두 보낸다
            for(int attempt=0;attempt<3&&windows(user)>0;attempt++) {
                if(attempt>0) try { Thread.sleep(100); } catch(InterruptedException stopping) { Thread.currentThread().interrupt();break; }
                for(var connection:connections) if(connection.userId.equals(user)) send(connection,"heartbeat",Instant.now().toString());
            }
        } finally { cleaning.remove(user);mine.complete(null); }
        return null;
    }
    @Override public void onMessage(Message message,byte[] pattern) {
        try {
            var signal=mapper.readValue(message.getBody(),Signal.class);
            // 한 사람이 창을 여럿 열어도 신호마다 한 번만 조회한다
            var members=new HashMap<String,Boolean>();
            for(var connection:connections) {
                try {
                    if(connection.expires.isBefore(Instant.now())) { closeLater(connection); continue; }
                    // No message text is ever sent via Pub/Sub. Re-fetch is authorized independently.
                    // 정지·탈퇴로 닫힌 계정은 다음 하트비트까지 기다리지 않고 여기서 끊는다
                    if(!members.computeIfAbsent(connection.userId,id->{
                        if(!repo.isMember(signal.roomId(),id)) return false;
                        identity.requireActive(id);
                        // 입력 중 표시는 누구인지 드러나므로 커뮤니티 채팅방에서는 메시지와 같은 규칙을 따른다
                        return !"TYPING".equals(signal.type())||!identity.blocked(id,signal.userId())||!repo.isCommunityRoom(signal.roomId());
                    })) continue;
                    enqueue(connection,"changed",signal);
                } catch(RuntimeException error) { closeLater(connection); }
            }
        } catch(tools.jackson.core.JacksonException ignored) { /* Ignore invalid internal envelope. */ }
    }
    @Scheduled(fixedDelay=15000) public void heartbeat() {
        for(var connection:connections) {
            try { identity.requireActive(connection.userId); enqueue(connection,"heartbeat",Instant.now().toString()); }
            catch(RuntimeException error) { closeLater(connection); }
        }
    }
    /** 신호·하트비트는 창마다 따로 보낸다. 받지 않는 창이 부른 스레드와 다른 사람을 붙잡지 않게 한다(IMP-067 (1)). */
    private void enqueue(Connection connection, String event, Object data) {
        synchronized(connection) {
            if(connection.closing) return;
            if(connection.pending.size()>=MAX_PENDING) { closeLater(connection); return; }
            connection.pending.add(new Event(event,data));
            drain(connection);
        }
    }
    /** 밀린 것은 버리고 끊는다. complete도 보내는 중인 전송을 기다리므로 일꾼이 한다. */
    private void closeLater(Connection connection) {
        synchronized(connection) { connection.closing=true;connection.pending.clear();drain(connection); }
    }
    /** connection의 잠금 안에서 부른다. */
    private void drain(Connection connection) {
        if(connection.draining) return;
        connection.draining=true;
        senders.execute(()->deliver(connection));
    }
    private void deliver(Connection connection) {
        while(true) {
            Event next;
            synchronized(connection) {
                if(connection.closing) break;
                next=connection.pending.poll();
                if(next==null) { connection.draining=false;return; }
            }
            if(connections.contains(connection)) send(connection,next.name(),next.data());
        }
        if(connections.contains(connection)) close(connection);
    }
    @PreDestroy void stop() { senders.shutdownNow(); }
    private void send(Connection connection,String event,Object data) {
        try { connection.emitter.send(SseEmitter.event().name(event).data(data)); }
        // 상대가 끊은 연결은 컨테이너가 끝낸다. 여기서 complete를 부르면 그 정리와 겹쳐 오류가 난다(ResponseBodyEmitter.send 설명)
        catch(java.io.IOException disconnected) { connections.remove(connection); }
        catch(RuntimeException error) { close(connection); }
    }
    private void close(Connection connection) { connections.remove(connection);connection.emitter.complete(); }
}
