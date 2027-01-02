// 채팅 실시간 연결을 실제 서블릿 컨테이너와 소켓으로 확인한다: 닫힌 창의 자리 되찾기, 창 한도, 끊김 로그(IMP-060 (5)), 탈퇴로 닫힌 계정의 차단(IMP-063 (5)).
package kr.timebar.diary.chat.infrastructure;

import tools.jackson.databind.ObjectMapper;
import kr.timebar.diary.auth.RefreshTokenRepository;
import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.auth.UserRole;
import kr.timebar.diary.auth.UserStatus;
import kr.timebar.diary.chat.api.ChatController;
import kr.timebar.diary.chat.application.ChatCommunities;
import kr.timebar.diary.chat.application.ChatService;
import kr.timebar.diary.chat.domain.ChatModels.Signal;
import kr.timebar.diary.chat.infrastructure.jdbc.ChatRepository;
import kr.timebar.diary.chat.infrastructure.jdbc.ChatSearchBackfill;
import kr.timebar.diary.chat.infrastructure.redis.ChatEphemeral;
import kr.timebar.diary.chat.infrastructure.redis.ChatEventHub;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ApiExceptionHandler;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.security.JwtProperties;
import kr.timebar.diary.security.JwtTokenProvider;
import kr.timebar.diary.security.SecurityConfig;
import kr.timebar.diary.social.SocialService;
import org.apache.logging.log4j.Level;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.core.LogEvent;
import org.apache.logging.log4j.core.LoggerContext;
import org.apache.logging.log4j.core.appender.AbstractAppender;
import org.apache.logging.log4j.core.config.LoggerConfig;
import org.apache.logging.log4j.core.config.Property;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.api.function.Executable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.data.jpa.autoconfigure.DataJpaRepositoriesAutoConfiguration;
import org.springframework.boot.data.redis.autoconfigure.DataRedisAutoConfiguration;
import org.springframework.boot.data.redis.autoconfigure.DataRedisRepositoriesAutoConfiguration;
import org.springframework.boot.flyway.autoconfigure.FlywayAutoConfiguration;
import org.springframework.boot.jdbc.autoconfigure.DataSourceAutoConfiguration;
import org.springframework.boot.hibernate.autoconfigure.HibernateJpaAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.connection.DefaultMessage;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.CannotCreateTransactionException;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.lang.management.ManagementFactory;
import java.lang.management.ThreadInfo;
import java.net.InetAddress;
import java.net.Socket;
import java.net.ServerSocket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** 브라우저가 끊은 연결은 실제 소켓이라야 드러나 실제 포트를 연다. DB와 Redis는 띄우지 않고, 15초 하트비트는 시험이 직접 부른다. */
@SpringBootTest(classes = ChatConnectionTest.App.class, webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        // 연결 제한 시간이 곧 전송이 막힌 창을 포기하는 시간이다(기본 60초)
        properties = {"app.chat.enabled=true", "server.tomcat.connection-timeout=8s"})
@Timeout(60)
class ChatConnectionTest {
    @Configuration(proxyBeanMethods = false)
    @EnableAutoConfiguration(exclude = {DataSourceAutoConfiguration.class, HibernateJpaAutoConfiguration.class, DataJpaRepositoriesAutoConfiguration.class,
            FlywayAutoConfiguration.class, DataRedisAutoConfiguration.class, DataRedisRepositoriesAutoConfiguration.class})
    @Import({SecurityConfig.class, ApiExceptionHandler.class, ChatController.class, ChatService.class, CoreChatIdentity.class, ChatEventHub.class})
    static class App {
        @Bean JwtTokenProvider jwtTokenProvider() {
            var properties = new JwtProperties(); properties.setSecret("test-secret-at-least-32-bytes-long");
            return new JwtTokenProvider(properties);
        }
        @Bean UserRepository users() { return mock(UserRepository.class); }
        @Bean RefreshTokenRepository refreshTokens() { return mock(RefreshTokenRepository.class); }
        @Bean SocialService social() { return mock(SocialService.class); }
        @Bean kr.timebar.diary.operations.SanctionGate gate() { return mock(kr.timebar.diary.operations.SanctionGate.class); }
        @Bean ChatRepository chatRepository() { return mock(ChatRepository.class); }
        @Bean ChatCommunities communities() { return mock(ChatCommunities.class); }
        @Bean ChatEphemeral ephemeral() { return mock(ChatEphemeral.class); }
        @Bean ChatSearchBackfill searchIndex() { return mock(ChatSearchBackfill.class); }
    }

    @LocalServerPort int port;
    @Autowired UserRepository users;
    @Autowired RefreshTokenRepository refreshTokens;
    @Autowired ChatRepository repo;
    @Autowired SocialService social;
    @Autowired ChatEventHub hub;
    @Autowired ChatService service;
    @Autowired JwtTokenProvider tokens;
    @Autowired ObjectMapper mapper;
    @Autowired @Qualifier("requestMappingHandlerMapping") RequestMappingHandlerMapping mappings;
    private final List<Stream> opened = new CopyOnWriteArrayList<>();
    private final List<String> errors = new CopyOnWriteArrayList<>();
    private AbstractAppender appender;

    @BeforeEach void setUp() {
        when(repo.isMember(anyString(), anyString())).thenReturn(true);
        appender = new AbstractAppender("errors", null, null, false, Property.EMPTY_ARRAY) {
            @Override public void append(LogEvent event) { errors.add(event.getMessage().getFormattedMessage()); }
        };
        appender.start();
        // log4j2.xml의 로거는 위로 넘기지 않아(additivity=false) 로거마다 붙인다
        for (var logger : loggers()) logger.addAppender(appender, Level.ERROR, null);
    }
    @AfterEach void tearDown() throws IOException {
        for (var logger : loggers()) logger.removeAppender(appender.getName());
        ReflectionTestUtils.setField(UserEntity.class, "clock", Clock.systemUTC());
        for (var stream : opened) stream.close();
    }

    private static Collection<LoggerConfig> loggers() { return ((LoggerContext) LogManager.getContext(false)).getConfiguration().getLoggers().values(); }

    private static byte[] request(String token) {
        return ("GET /api/chat/events HTTP/1.1\r\nHost: 127.0.0.1\r\nAccept: text/event-stream\r\nAuthorization: Bearer " + token + "\r\n\r\n").getBytes(StandardCharsets.US_ASCII);
    }

    /** 이벤트 스트림 하나. 창을 닫는 것은 받은 것을 다 읽은 소켓을 닫는 것과 같다. */
    private final class Stream implements AutoCloseable {
        final Socket socket;
        final BufferedReader in;
        final int status;
        Stream(UserEntity user) throws IOException { this(token(user)); }
        Stream(String token) throws IOException { this(token, port); }
        Stream(String token, int to) throws IOException {
            socket = new Socket("127.0.0.1", to);
            socket.setSoTimeout(5000);
            socket.getOutputStream().write(request(token));
            in = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8));
            status = Integer.parseInt(in.readLine().split(" ")[1]);
            opened.add(this);
        }
        /** name 이벤트가 오면 true, 그 전에 서버가 스트림을 끝내면 false. */
        boolean receives(String name) throws IOException {
            for (String line = in.readLine(); line != null && !line.equals("0"); line = in.readLine()) if (line.equals("event:" + name)) return true;
            return false;
        }
        @Override public void close() throws IOException { socket.close(); }
    }
    private UserEntity user() {
        var user = new UserEntity(System.nanoTime() + "@example.test", "사용자", "hash", UserRole.USER, UserStatus.ACTIVE);
        when(users.findById(user.getId())).thenReturn(Optional.of(user));
        return user;
    }
    private String token(UserEntity user) { return tokens.createAccessToken(user.getId(), user.getEmail(), "USER", 0); }
    private List<Stream> open(UserEntity user, int count) throws IOException {
        var streams = new ArrayList<Stream>();
        for (int i = 0; i < count; i++) {
            var stream = new Stream(user);
            assertEquals(200, stream.status);
            assertTrue(stream.receives("connected"));
            streams.add(stream);
        }
        return streams;
    }

    /** 끊은 로그인은 새로 열 수 없고, 이미 열린 연결도 60초 안에 닫혀 다시 열 때 거절된다(DEC-274). */
    @Test void anEndedLoginCannotOpenTheStreamAgain() throws Exception {
        var me = user();
        String login = tokens.createAccessToken(me.getId(), me.getEmail(), "USER", 0, null, "family");
        when(refreshTokens.existsLiveFamily(me.getId(), "family")).thenReturn(true);
        assertEquals(200, new Stream(login).status);
        when(refreshTokens.existsLiveFamily(me.getId(), "family")).thenReturn(false);
        assertEquals(401, new Stream(login).status);

        var emitter = hub.connect(me.getId(), Instant.now().plus(Duration.ofHours(1))).get(5, TimeUnit.SECONDS);
        assertTrue(emitter.getTimeout() <= 60_000, "연결의 수명: " + emitter.getTimeout());
    }

    @Test void windowsTheBrowserClosedDoNotCountTowardTheLimit() throws Exception {
        var me = user(); var other = user();
        var theirs = open(other, 1).get(0);
        for (int round = 0; round < 3; round++) for (var stream : open(me, 5)) stream.close();

        assertTrue(open(me, 1).get(0).socket.isConnected());

        hub.heartbeat();
        assertTrue(theirs.receives("heartbeat"), "다른 사람의 연결은 그대로다");
    }

    @Test void fiveOpenWindowsStillRefuseTheSixthAndStayConnected() throws Exception {
        var me = user();
        var mine = open(me, 5);
        assertEquals(429, new Stream(me).status);
        hub.heartbeat();
        for (var stream : mine) assertTrue(stream.receives("heartbeat"));
        mine.get(0).close();
        open(me, 1);
        assertEquals(429, new Stream(me).status);
    }

    /** 프록시 뒤에서는 서버가 세 번째 전송에서야 닫힌 창을 안다(IMP-067 (2)). */
    @Test void windowsClosedBehindALateProxyDoNotCountTowardTheLimit() throws Exception {
        var me = user();
        var pumps = Executors.newCachedThreadPool();
        var closed = new CountDownLatch(5);
        try (var proxy = lateProxy(pumps, closed)) {
            for (int i = 0; i < 5; i++) {
                var stream = new Stream(token(me), proxy.getLocalPort());
                assertTrue(stream.receives("connected"));
                // 이벤트의 끝까지 읽고 닫는다. 남은 조각이 닫힌 창에 닿으면 프록시가 heartbeat 전에 끊는다
                while (!stream.in.readLine().isEmpty()) { }
                stream.close();
            }
            assertTrue(closed.await(5, TimeUnit.SECONDS), "프록시가 창의 끊김을 읽어야 한다");
            assertEquals(200, new Stream(me).status);
        } finally { pumps.shutdownNow(); }
    }

    /**
     * 창이 닫혀도 서버 쪽은 바로 닫지 않고, 그 뒤의 전송 두 번을 끝까지 받고서야 끊는 중간 서버. 서버의 세 번째 전송이 실패한다(Nginx·Caddy에서 본 모양).
     * 정상으로 닫으면(FIN) 세 번째 전송도 받아 주고 네 번째에야 실패하므로 RST로 끊는다(IMP-070).
     */
    private ServerSocket lateProxy(ExecutorService pumps, CountDownLatch closed) throws IOException {
        var listener = new ServerSocket(0, 50, InetAddress.getLoopbackAddress());
        pumps.submit(() -> {
            while (true) {
                var window = listener.accept();
                var server = new Socket("127.0.0.1", port);
                server.setSoLinger(true, 0); // close가 RST를 보낸다
                var gone = new AtomicBoolean();
                pumps.submit(() -> {
                    try { window.getInputStream().transferTo(server.getOutputStream()); } finally { gone.set(true); closed.countDown(); }
                    return null;
                });
                pumps.submit(() -> {
                    try (server; window) {
                        var buffer = new byte[4096];
                        var after = new StringBuilder();
                        for (int read; (read = server.getInputStream().read(buffer)) >= 0; ) {
                            if (!gone.get()) window.getOutputStream().write(buffer, 0, read);
                            // 시간이 아니라 heartbeat 두 개의 끝(빈 줄)까지 받고 닫아, 전송이 몇 조각으로 와도 같은 때 닫는다
                            else {
                                var seen = after.append(new String(buffer, 0, read, StandardCharsets.ISO_8859_1)).toString();
                                // connected 이벤트의 끝 빈 줄이 늦게 올 수 있어 첫 heartbeat부터 센다
                                int beat = seen.indexOf("event:heartbeat");
                                if (beat >= 0 && seen.substring(beat).split("\n\n", -1).length > 2) break;
                            }
                        }
                    }
                    return null;
                });
            }
        });
        return listener;
    }

    /** 닫은 창 5개가 남은 채 탭 여러 개가 함께 붙어도 모두 열린다(IMP-067 (6)). */
    @Test void tabsOpenedTogetherAfterFiveClosedWindowsAllConnect() throws Exception {
        var pool = Executors.newFixedThreadPool(5);
        try {
            for (int round = 0; round < 3; round++) {
                var me = user();
                for (var stream : open(me, 5)) stream.close();
                var start = new CyclicBarrier(5);
                var tabs = new ArrayList<Future<Integer>>();
                for (int i = 0; i < 5; i++) tabs.add(pool.submit(() -> { start.await(); return new Stream(me).status; }));
                var statuses = new ArrayList<Integer>();
                for (var tab : tabs) statuses.add(tab.get(10, TimeUnit.SECONDS));
                assertEquals(List.of(200, 200, 200, 200, 200), statuses, "round " + round);
            }
        } finally { pool.shutdownNow(); }
    }

    /** 닫은 창 4개가 남아 한 자리뿐일 때 탭 두 개가 그 자리를 함께 보아도, 놓친 쪽은 바로 429를 받지 않고 정리한 뒤 열린다(IMP-070). */
    @Test void tabsThatSawTheSameLastSlotBothConnect() throws Exception {
        var me = user();
        for (var stream : open(me, 4)) stream.close();
        var pool = Executors.newFixedThreadPool(2);
        try {
            var tabs = new ArrayList<Future<Integer>>();
            // 등록하는 잠금(hub)을 쥐고 있다가 둘 다 그 앞에 온 뒤 놓아, 우연에 기대지 않고 겹치게 한다
            synchronized (hub) {
                for (int i = 0; i < 2; i++) tabs.add(pool.submit(() -> new Stream(me).status));
                while (blockedOnHub() < 2) Thread.sleep(10);
            }
            for (var tab : tabs) assertEquals(200, tab.get(10, TimeUnit.SECONDS));
        } finally { pool.shutdownNow(); }
    }
    private long blockedOnHub() {
        return Arrays.stream(ManagementFactory.getThreadMXBean().dumpAllThreads(false, false)).map(ThreadInfo::getLockInfo)
                .filter(lock -> lock != null && lock.getIdentityHashCode() == System.identityHashCode(hub)).count();
    }

    /** 정리를 기다리다 열린 요청이 응답을 받기 전에 끊겨도 자리를 붙잡지 않는다. */
    @Test void requestsAbandonedWhileWaitingDoNotKeepASlot() throws Exception {
        var me = user();
        var pool = Executors.newFixedThreadPool(5);
        try {
            for (int round = 0; round < 3; round++) {
                for (var stream : open(me, 5)) stream.close();
                var start = new CyclicBarrier(5);
                var sent = new ArrayList<Future<?>>();
                for (int i = 0; i < 5; i++) sent.add(pool.submit(() -> {
                    try (var socket = new Socket("127.0.0.1", port)) { start.await(); socket.getOutputStream().write(request(token(me))); }
                    return null;
                }));
                for (var request : sent) request.get(10, TimeUnit.SECONDS);
                Thread.sleep(1000);
            }
            open(me, 5);
        } finally { pool.shutdownNow(); }
    }

    private HttpResponse<String> events(UserEntity user) throws Exception {
        return HttpClient.newHttpClient().send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/chat/events"))
                .header("Authorization", "Bearer " + token(user)).header("Accept", "text/event-stream").build(), HttpResponse.BodyHandlers.ofString());
    }

    /** 앞 사람의 창 하나가 받지 않아 전송이 막혀 있어도, 그 사람의 여섯 번째 창이 정리를 기다리는 동안 다른 사람은 바로 연결된다. */
    @Test void aStalledWindowDoesNotHoldUpOtherPeople() throws Exception {
        var me = user(); var other = user();
        var stalled = open(me, 5);
        var pool = Executors.newFixedThreadPool(2);
        try {
            // 읽지 않는 창에 큰 신호를 보내면 소켓이 가득 차 보내는 쪽이 멈춘다
            var signal = new DefaultMessage(new byte[0], mapper.writeValueAsBytes(new Signal("r".repeat(20_000_000), "MESSAGE", me.getId())));
            var sending = pool.submit(() -> hub.onMessage(signal, null));
            Thread.sleep(500);
            var sixth = pool.submit(() -> new Stream(me).status);
            Thread.sleep(500);
            assertFalse(sixth.isDone(), "앞 사람의 전송이 막혀 있어야 하는 시험이다");
            long before = System.nanoTime();
            open(other, 1);
            assertTrue(Duration.ofNanos(System.nanoTime() - before).toSeconds() < 3, "막힌 전송(8초)을 함께 기다리면 안 된다");
            // 같은 사람이 더 보낸 요청은 정리를 함께 기다리지 않는다. 기다리면 한 사람이 요청 스레드를 모두 묶을 수 있다
            before = System.nanoTime();
            for (int i = 0; i < 5; i++) assertEquals(429, new Stream(me).status);
            assertTrue(Duration.ofNanos(System.nanoTime() - before).toSeconds() < 3);
            var refused = events(me);
            assertEquals(429, refused.statusCode());
            assertTrue(refused.body().contains("열린 채팅 창이 너무 많습니다."), refused.body());
            for (var stream : stalled) stream.close();
            sending.get(30, TimeUnit.SECONDS);
            assertEquals(200, sixth.get(30, TimeUnit.SECONDS));
        } finally { pool.shutdownNow(); }
    }

    private DefaultMessage signal(String room, UserEntity actor) throws IOException {
        return new DefaultMessage(new byte[0], mapper.writeValueAsBytes(new Signal(room, "MESSAGE", actor.getId())));
    }
    /** 읽지 않는 창의 소켓을 가득 채우는 신호를 다른 스레드에서 보낸다. */
    private void fill(ExecutorService pool, UserEntity actor) throws Exception {
        var huge = signal("r".repeat(20_000_000), actor);
        pool.submit(() -> hub.onMessage(huge, null));
        Thread.sleep(500);
    }

    /** 받지 않는 창 하나가 있어도 신호와 하트비트를 보내는 쪽은 바로 돌아오고 다른 사람은 받는다. */
    @Test void aStalledWindowDelaysNeitherSignalsNorHeartbeats() throws Exception {
        var me = user(); var other = user();
        var stalled = open(me, 1).get(0);
        var pool = Executors.newFixedThreadPool(2);
        try {
            fill(pool, me);
            var theirs = open(other, 1).get(0);
            var small = signal("room", other);
            pool.submit(() -> { hub.heartbeat(); for (int i = 0; i < 20; i++) hub.onMessage(small, null); }).get(3, TimeUnit.SECONDS);
            assertTrue(theirs.receives("heartbeat"));
            assertTrue(theirs.receives("changed"));
            stalled.close();
        } finally { pool.shutdownNow(); }
    }

    /** 느린 창에 줄 서 있던 신호는 계정이 닫히면 나가지 않는다. */
    @Test void aSlowWindowGetsNothingQueuedBeforeItsAccountClosed() throws Exception {
        var me = user();
        var slow = open(me, 1).get(0);
        var pool = Executors.newSingleThreadExecutor();
        try {
            fill(pool, me);
            hub.onMessage(signal("room", me), null);
            closeAccount(me);
            hub.heartbeat();
            assertTrue(slow.receives("changed"), "보내던 것은 끝까지 간다");
            assertFalse(slow.receives("changed"), "줄 서 있던 것은 버리고 끊는다");
        } finally { pool.shutdownNow(); }
    }

    /** 밀린 것이 끝없이 쌓이지 않는다. 끊긴 창은 다시 붙어 새로 읽는다. */
    @Test void aWindowThatFallsTooFarBehindIsDisconnected() throws Exception {
        var me = user();
        var slow = open(me, 1).get(0);
        var pool = Executors.newSingleThreadExecutor();
        try {
            fill(pool, me);
            var small = signal("room", me);
            for (int i = 0; i < 101; i++) hub.onMessage(small, null);
            assertTrue(slow.receives("changed"));
            assertFalse(slow.receives("changed"));
        } finally { pool.shutdownNow(); }
    }

    /** 토큰이 만료되면 오류 없이 스트림이 끝난다. */
    @Test void aStreamEndsCleanlyWhenItsTokenExpires() throws Exception {
        var me = user();
        var properties = new JwtProperties(); properties.setSecret("test-secret-at-least-32-bytes-long"); properties.setAccessTtlSeconds(2);
        var stream = new Stream(new JwtTokenProvider(properties).createAccessToken(me.getId(), me.getEmail(), "USER", 0));
        assertEquals(200, stream.status);
        assertFalse(stream.receives("never"));
        assertEquals(List.of(), errors);
    }

    /** 신호마다 창 수만큼 같은 계정을 조회하지 않는다. */
    @Test void aSignalChecksEachPersonOnce() throws Exception {
        var me = user();
        var mine = open(me, 3);
        clearInvocations(repo, users);
        hub.onMessage(new DefaultMessage(new byte[0], mapper.writeValueAsBytes(new Signal("room", "MESSAGE", me.getId()))), null);
        for (var stream : mine) assertTrue(stream.receives("changed"));
        verify(repo, times(1)).isMember("room", me.getId());
        verify(users, times(1)).findById(me.getId());
    }

    /** 커뮤니티 채팅방의 입력 중 표시는 차단한 사이에 가지 않는다. 그룹 대화와 다른 사람에게는 간다. */
    @Test void typingInACommunityRoomFollowsBlocks() throws Exception {
        var writer = user(); var apart = user(); var other = user();
        var theirs = open(apart, 1).get(0); var others = open(other, 1).get(0);
        when(social.blocked(apart.getId(), writer.getId())).thenReturn(true);
        when(repo.isCommunityRoom("room")).thenReturn(true);
        var typing = new DefaultMessage(new byte[0], mapper.writeValueAsBytes(new Signal("room", "TYPING", writer.getId())));
        hub.onMessage(typing, null);
        assertTrue(others.receives("changed"));
        // 차단한 사이에는 다음 메시지 신호가 먼저 닿는다
        hub.onMessage(new DefaultMessage(new byte[0], mapper.writeValueAsBytes(new Signal("room", "MESSAGE", writer.getId()))), null);
        assertTrue(theirs.receives("changed"));
        assertTrue(theirs.in.readLine().contains("MESSAGE"));
        when(repo.isCommunityRoom("room")).thenReturn(false);
        hub.onMessage(typing, null);
        assertTrue(theirs.receives("changed"));
        assertTrue(theirs.in.readLine().contains("TYPING"));
    }

    /** 창을 닫는 것은 늘 있는 일이라 ERROR가 아니다. DB 연결이 끊긴 것처럼 서버가 고쳐야 하는 끊김은 그대로 남긴다. */
    @Test void aClosedWindowIsNotAnErrorButALostDatabaseIs() throws Exception {
        for (var stream : open(user(), 5)) stream.close();
        for (int i = 0; i < 3; i++) { hub.heartbeat(); Thread.sleep(200); }
        assertEquals(List.of(), errors);

        var lost = new CannotCreateTransactionException("db", new IOException("Broken pipe"));
        assertEquals(500, new ApiExceptionHandler().handleUnexpected(lost).getStatusCode().value());
        assertEquals(1, errors.size());
    }

    /** 탈퇴를 신청하고 30일이 지난 뒤로 시계를 옮긴다. */
    private void closeAccount(UserEntity user) {
        user.requestWithdrawal();
        ReflectionTestUtils.setField(UserEntity.class, "clock", Clock.fixed(user.withdrawalClosesUtc(), ZoneOffset.UTC));
    }
    private int call(UserEntity user, String method, String path, String body) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/chat" + path)).header("Authorization", "Bearer " + token(user))
                .header("Content-Type", "application/json").method(method, HttpRequest.BodyPublishers.ofString(body)).build();
        return HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString()).statusCode();
    }

    /** 접근 토큰이 아직 살아 있어도 닫힌 계정은 채팅의 어느 주소도 쓰지 못한다. 주소가 늘면 이 시험이 함께 확인한다. */
    @Test void aClosedAccountIsRefusedOnEveryChatEndpoint() throws Exception {
        var me = user();
        assertEquals(200, call(me, "GET", "/rooms", ""));
        closeAccount(me);
        int checked = 0;
        for (var entry : mappings.getHandlerMethods().entrySet()) {
            if (entry.getValue().getBeanType() != ChatController.class) continue;
            for (var path : entry.getKey().getPatternValues()) for (var method : entry.getKey().getMethodsCondition().getMethods()) {
                assertEquals(401, call(me, method.name(), path.substring("/api/chat".length()).replaceAll("\\{[^}]+}", "x"), "{}"), method + " " + path);
                checked++;
            }
        }
        assertTrue(checked >= 18, "확인한 주소 " + checked);
    }

    @Test void anOpenStreamEndsAtTheNextHeartbeatAfterTheAccountCloses() throws Exception {
        var me = user(); var other = user();
        var mine = open(me, 1).get(0); var theirs = open(other, 1).get(0);
        me.requestWithdrawal();
        hub.heartbeat();
        assertTrue(mine.receives("heartbeat"), "취소할 수 있는 30일 동안은 그대로 쓴다");
        closeAccount(me);
        hub.heartbeat();
        assertFalse(mine.receives("heartbeat"));
        assertTrue(theirs.receives("heartbeat"));
    }

    /** 하트비트를 기다리는 최대 15초 동안에도 새 신호를 받지 않는다. */
    @Test void aClosedAccountGetsNoSignalBeforeTheNextHeartbeat() throws Exception {
        var me = user(); var other = user();
        var mine = open(me, 2); var theirs = open(other, 1).get(0);
        closeAccount(me);
        hub.onMessage(new DefaultMessage(new byte[0], mapper.writeValueAsBytes(new Signal("room", "MESSAGE", other.getId()))), null);
        assertTrue(theirs.receives("changed"));
        for (var stream : mine) assertFalse(stream.receives("changed"));
    }

    /** 인증 필터를 지나지 않고 불려도 채팅 자체가 막는다. */
    @Test void aClosedAccountIsRefusedInsideChatToo() {
        var me = user(); closeAccount(me);
        for (Executable use : List.<Executable>of(
                () -> hub.connect(me.getId(), Instant.now().plusSeconds(60)), () -> service.active(me.getId()), () -> service.rooms(me.getId(), null, 50)))
            assertEquals(ErrorCode.FORBIDDEN, assertThrows(ApiException.class, use).errorCode());
    }
}
