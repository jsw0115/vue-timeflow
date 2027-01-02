// 같이 하기 API의 인증·입력 검사·요청 한도·응답 필드와 채팅을 끈 서버의 503을 검증한다(설계 7).
package kr.timebar.diary.focus;

import kr.timebar.diary.auth.RefreshTokenRepository;
import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.auth.UserRole;
import kr.timebar.diary.auth.UserStatus;
import kr.timebar.diary.chat.infrastructure.CoreChatIdentity;
import kr.timebar.diary.chat.infrastructure.jdbc.ChatRepository;
import kr.timebar.diary.chat.infrastructure.redis.ChatEphemeral;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ApiExceptionHandler;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.security.JwtProperties;
import kr.timebar.diary.security.JwtTokenProvider;
import kr.timebar.diary.security.SecurityConfig;
import kr.timebar.diary.operations.SanctionGate;
import kr.timebar.diary.social.SocialService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.data.jpa.autoconfigure.DataJpaRepositoriesAutoConfiguration;
import org.springframework.boot.data.redis.autoconfigure.DataRedisAutoConfiguration;
import org.springframework.boot.data.redis.autoconfigure.DataRedisRepositoriesAutoConfiguration;
import org.springframework.boot.flyway.autoconfigure.FlywayAutoConfiguration;
import org.springframework.boot.hibernate.autoconfigure.HibernateJpaAutoConfiguration;
import org.springframework.boot.jdbc.autoconfigure.DataSourceAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.RedisSystemException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import tools.jackson.databind.ObjectMapper;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

import static kr.timebar.diary.focus.FocusFixture.ROOM;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

@SpringBootTest(classes = FocusRoomControllerTest.App.class, webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = "app.chat.enabled=true")
class FocusRoomControllerTest {
    @Configuration(proxyBeanMethods = false)
    @EnableAutoConfiguration(exclude = {DataSourceAutoConfiguration.class, HibernateJpaAutoConfiguration.class, DataJpaRepositoriesAutoConfiguration.class,
            FlywayAutoConfiguration.class, DataRedisAutoConfiguration.class, DataRedisRepositoriesAutoConfiguration.class})
    @Import({SecurityConfig.class, ApiExceptionHandler.class, FocusRoomController.class})
    static class App {
        @Bean JwtTokenProvider jwtTokenProvider() {
            var properties = new JwtProperties(); properties.setSecret("test-secret-at-least-32-bytes-long");
            return new JwtTokenProvider(properties);
        }
        @Bean UserRepository users() { return mock(UserRepository.class); }
        @Bean RefreshTokenRepository refreshTokens() { return mock(RefreshTokenRepository.class); }
        @Bean FocusFixture fixture() { return new FocusFixture(); }
        @Bean FocusRoomService focusRoomService(FocusFixture fixture) { return fixture.service; }
        /** 계정·목적별로 세는 한도. */
        @Bean ChatEphemeral limits() {
            var limits = mock(ChatEphemeral.class);
            var counts = new ConcurrentHashMap<String,Integer>();
            doAnswer(call -> {
                if (counts.merge(call.getArgument(0) + ":" + call.getArgument(1), 1, Integer::sum) > call.<Integer>getArgument(2))
                    throw new ApiException(ErrorCode.RATE_LIMITED);
                return null;
            }).when(limits).limit(anyString(), anyString(), anyInt(), anyInt());
            return limits;
        }
    }

    private static final String PATH = "/api/focus/rooms/" + ROOM;

    @LocalServerPort int port;
    @Autowired UserRepository users;
    @Autowired JwtTokenProvider tokens;
    @Autowired FocusFixture f;
    @Autowired ChatEphemeral limits;
    private final ObjectMapper mapper = new ObjectMapper();
    private final HttpClient http = HttpClient.newHttpClient();

    private UserEntity user() {
        var user = new UserEntity(UUID.randomUUID() + "@example.test", "사용자", "hash", UserRole.USER, UserStatus.ACTIVE);
        when(users.findById(user.getId())).thenReturn(Optional.of(user));
        return user;
    }
    private HttpResponse<String> call(UserEntity user, String method, String path, String body) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path)).header("Content-Type", "application/json")
                .method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body));
        if (user != null) request.header("Authorization", "Bearer " + tokens.createAccessToken(user.getId(), user.getEmail(), "USER", 0));
        return http.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }
    private static String body(String recordingId, boolean join) { return "{\"recordingId\":\"" + recordingId + "\",\"join\":" + join + "}"; }
    @SuppressWarnings("unchecked") private Map<String,Object> data(HttpResponse<String> response) {
        assertEquals(200, response.statusCode(), response.body());
        return (Map<String,Object>) mapper.readValue(response.body(), Map.class).get("data");
    }

    @Test void requestsWithoutALoginAreRejected() throws Exception {
        assertEquals(401, call(null, "GET", "/api/focus/room", null).statusCode());
        assertEquals(401, call(null, "GET", PATH, null).statusCode());
        assertEquals(401, call(null, "PUT", PATH, body("recording-0000000000", true)).statusCode());
        assertEquals(401, call(null, "DELETE", PATH, null).statusCode());
    }

    @Test void joinReadAndLeaveReturnOnlyTheListedFields() throws Exception {
        var me = user();
        f.member(ROOM, me.getId());
        var none = data(call(me, "GET", "/api/focus/room", null));
        assertEquals(Collections.singletonMap("roomId", null), none);
        String recording = f.running(me.getId());
        var joined = call(me, "PUT", PATH, body(recording, true));
        var room = data(joined);
        assertEquals(Set.of("joined", "total", "participants"), room.keySet());
        var mine = (Map<?,?>) ((List<?>) room.get("participants")).get(0);
        assertEquals(Set.of("userId", "nickname", "state", "elapsedSeconds"), mine.keySet());
        assertEquals("FOCUSING", mine.get("state"));
        var read = call(me, "GET", PATH, null);
        assertEquals(true, data(read).get("joined"));
        for (var response : List.of(joined, read)) {
            assertFalse(response.body().contains("비밀 제목"));
            assertFalse(response.body().contains(recording));
        }
        assertEquals(ROOM, data(call(me, "GET", "/api/focus/room", null)).get("roomId"));
        assertEquals(204, call(me, "DELETE", PATH, null).statusCode());
        assertEquals(204, call(me, "DELETE", PATH, null).statusCode());
        var refresh = call(me, "PUT", PATH, body(recording, false));
        assertEquals(409, refresh.statusCode());
        assertTrue(refresh.body().contains("참여 중이 아니에요."));
    }

    @Test void theBodyNeedsExactlyARecordingIdAndABoolean() throws Exception {
        var me = user();
        f.member(ROOM, me.getId());
        String id = f.running(me.getId());
        for (String body : List.of("{}", "[]", "{\"recordingId\":\"" + id + "\"}", "{\"join\":true}",
                "{\"recordingId\":\"" + id + "\",\"join\":null}", "{\"recordingId\":\"" + id + "\",\"join\":\"true\"}",
                "{\"recordingId\":null,\"join\":true}", body("short", true), body("a".repeat(81), true), body("recording/../00000000", true),
                "{\"recordingId\":\"" + id + "\",\"join\":true,\"userId\":\"other\"}")) {
            assertEquals(400, call(me, "PUT", PATH, body).statusCode(), body);
        }
        assertEquals(400, call(me, "PUT", PATH, null).statusCode());
    }

    @Test void membershipAccountAndTimerAreChecked() throws Exception {
        var me = user();
        assertEquals(404, call(me, "GET", PATH, null).statusCode());
        f.member(ROOM, me.getId());
        var none = call(me, "PUT", PATH, body("recording-that-is-not-mine", true));
        assertEquals(409, none.statusCode());
        assertTrue(none.body().contains("진행 중인 타이머가 없어요."));
        f.inactive.add(me.getId());
        assertEquals(403, call(me, "GET", PATH, null).statusCode());
    }

    /** 읽기·참여·나가기는 따로 세어, 잦은 갱신이 나가기를 막지 않는다. */
    @Test void eachKindOfRequestHasItsOwnLimit() throws Exception {
        var me = user();
        f.member(ROOM, me.getId());
        String body = body(f.running(me.getId()), true);
        for (int i = 0; i < 30; i++) assertEquals(200, call(me, "PUT", PATH, body).statusCode());
        assertEquals(429, call(me, "PUT", PATH, body).statusCode());
        assertEquals(204, call(me, "DELETE", PATH, null).statusCode());
        for (int i = 0; i < 29; i++) assertEquals(204, call(me, "DELETE", PATH, null).statusCode());
        assertEquals(429, call(me, "DELETE", PATH, null).statusCode());
        for (int i = 0; i < 30; i++) {
            assertEquals(200, call(me, "GET", "/api/focus/room", null).statusCode());
            assertEquals(200, call(me, "GET", PATH, null).statusCode());
        }
        assertEquals(429, call(me, "GET", PATH, null).statusCode());
        verify(limits, atLeastOnce()).limit(me.getId(), "focus-read", 60, 60);
        verify(limits, atLeastOnce()).limit(me.getId(), "focus-put", 30, 60);
        verify(limits, atLeastOnce()).limit(me.getId(), "focus-delete", 30, 60);
    }

    /** 한도를 세는 단계에서 Redis가 오류를 내도 503이다. */
    @Test void aRedisErrorWhileCountingTheLimitIs503() throws Exception {
        var me = user();
        f.member(ROOM, me.getId());
        doThrow(new RedisSystemException("LOADING", null)).when(limits).limit(eq(me.getId()), anyString(), anyInt(), anyInt());
        var response = call(me, "GET", PATH, null);
        assertEquals(503, response.statusCode(), response.body());
        assertTrue(response.body().contains("같이 하기를 잠시 쓸 수 없어요."));
    }

    private static final Class<?>[] SERVER = {FocusRoomController.class, FocusRoomService.class, RedisFocusStore.class,
            ChatRepository.class, ChatEphemeral.class, CoreChatIdentity.class};

    @Test void aServerWithChatTurnedOffStartsAndAnswers503() {
        new ApplicationContextRunner().withPropertyValues("app.chat.enabled=false").withUserConfiguration(SERVER).run(context -> {
            assertNull(context.getStartupFailure());
            assertTrue(context.getBeansOfType(FocusRoomService.class).isEmpty());
            var mvc = MockMvcBuilders.standaloneSetup(context.getBean(FocusRoomController.class)).setControllerAdvice(new ApiExceptionHandler()).build();
            for (var call : List.of(Map.entry("GET", "/api/focus/room"), Map.entry("GET", PATH), Map.entry("PUT", PATH), Map.entry("DELETE", PATH))) {
                var response = mvc.perform(request(org.springframework.http.HttpMethod.valueOf(call.getKey()), call.getValue())
                        .contentType("application/json").content("{}")).andReturn().getResponse();
                assertEquals(503, response.getStatus());
                assertTrue(response.getContentAsString(java.nio.charset.StandardCharsets.UTF_8).contains("이 서버에서는 같이 하기를 쓸 수 없어요."));
            }
        });
    }

    @Test void aServerWithChatTurnedOnBuildsTheService() {
        new ApplicationContextRunner().withPropertyValues("app.chat.enabled=true").withUserConfiguration(SERVER)
                .withBean(JdbcTemplate.class, () -> mock(JdbcTemplate.class))
                .withBean(StringRedisTemplate.class, () -> mock(StringRedisTemplate.class))
                .withBean(ObjectMapper.class, ObjectMapper::new)
                .withBean(UserRepository.class, () -> mock(UserRepository.class))
                .withBean(SocialService.class, () -> mock(SocialService.class))
                .withBean(FeatureStore.class, () -> mock(FeatureStore.class))
                .withBean(SanctionGate.class, () -> mock(SanctionGate.class))
                .run(context -> {
                    assertNull(context.getStartupFailure());
                    assertNotNull(context.getBean(FocusRoomService.class));
                });
    }
}
