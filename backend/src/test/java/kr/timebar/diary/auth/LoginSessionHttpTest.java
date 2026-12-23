// 로그인 기기 표시의 별도 잠금과 refresh 토큰 묶음(로그아웃·120초 재사용)을 실제 보안 필터·SQL 트랜잭션으로 검증한다(IMP-065).
package kr.timebar.diary.auth;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import jakarta.servlet.http.Cookie;
import kr.timebar.diary.TimebarDiaryApplication;
import kr.timebar.diary.common.TokenHashSupporter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

@SpringBootTest(classes = TimebarDiaryApplication.class, properties = {
        "spring.config.location=optional:classpath:/login-session-isolation-test.yml",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.url=jdbc:h2:mem:login_session;MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.jpa.open-in-view=false",
        "spring.jpa.properties.hibernate.jdbc.time_zone=UTC",
        "spring.jpa.defer-datasource-initialization=true",
        "spring.sql.init.mode=always",
        "spring.sql.init.continue-on-error=true",
        "spring.sql.init.schema-locations=classpath:db/workspace/V6__frontend_feature_records.sql,classpath:db/workspace/V9__idempotency_key.sql,"
                + "classpath:db/workspace/V11__group_share_level.sql,classpath:db/workspace/V14__user_roles.sql",
        "spring.flyway.enabled=false",
        "app.chat.enabled=false",
        "app.holidays.refresh=false",
        "app.security.jwt.secret=" + LoginSessionHttpTest.SECRET,
        "management.health.redis.enabled=false"})
@AutoConfigureMockMvc
@Timeout(120)
class LoginSessionHttpTest {
    static final String SECRET = "login-session-test-secret-at-least-32-bytes";
    private static final String PASSWORD = "right-pass-1", WRONG = "wrong-pass-1", COOKIE = "tb_device";
    private static final String LOCKED = "로그인 시도가 너무 많아 잠시 후 다시 시도해주세요.";

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired JdbcTemplate jdbc;
    @Autowired AuthService auth;

    record Reply(int status, JsonNode body, String setCookie, Cookie cookie) {
        JsonNode data() { return body.path("data"); }
        String message() { return body.path("message").asText(); }
    }
    /** 로그인 한 번. device는 그때 받은 기기 표시다. */
    record Signed(String id, String email, String access, String refresh, Cookie device) { }

    @BeforeEach void clean() {
        clock(Clock.systemDefaultZone());
        for (String table : List.of("user_role", "refresh_token", "login_throttle", "feature_record", "users")) jdbc.update("DELETE FROM " + table);
    }

    private Reply call(HttpMethod method, String path, String token, Object body, Cookie cookie, boolean https) throws Exception {
        var request = request(method, path).secure(https);
        if (token != null) request.header("Authorization", "Bearer " + token);
        if (cookie != null) request.cookie(cookie);
        if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body));
        var response = mvc.perform(request).andReturn().getResponse();
        String text = response.getContentAsString(StandardCharsets.UTF_8);
        return new Reply(response.getStatus(), text.isEmpty() ? mapper.createObjectNode() : mapper.readTree(text), response.getHeader("Set-Cookie"), response.getCookie(COOKIE));
    }
    private Reply call(HttpMethod method, String path, String token, Object body) throws Exception { return call(method, path, token, body, null, false); }
    private Reply login(String email, String password, Cookie device) throws Exception {
        return call(HttpMethod.POST, "/api/auth/login", null, Map.of("email", email, "password", password), device, false);
    }
    private Reply refresh(String token) throws Exception { return call(HttpMethod.POST, "/api/auth/refresh", null, Map.of("refreshToken", token)); }
    private Reply logout(String token, String authorization) throws Exception {
        return call(HttpMethod.POST, "/api/auth/logout", authorization, token == null ? null : Map.of("refreshToken", token));
    }
    private Signed signedIn(String email) throws Exception {
        var reply = login(email, PASSWORD, null);
        assertEquals(200, reply.status(), reply.body().toString());
        var data = reply.data();
        return new Signed(data.path("userId").asText(), email, data.path("accessToken").asText(), data.path("refreshToken").asText(), reply.cookie());
    }
    private Signed member() throws Exception {
        String email = UUID.randomUUID() + "@example.test";
        assertEquals(201, call(HttpMethod.POST, "/api/auth/signup", null, Map.of("email", email, "nickname", "홍길동", "password", PASSWORD, "agreeTerms", true, "agreePrivacy", true)).status());
        return signedIn(email);
    }
    /** 역할 행 없이 users.role만 ADMIN인 계정도 최고 관리자다. */
    private Signed superAdmin() throws Exception {
        var account = member();
        jdbc.update("UPDATE users SET role='ADMIN' WHERE id=?", account.id());
        return signedIn(account.email());
    }
    private String next(String refreshToken) throws Exception {
        var reply = refresh(refreshToken);
        assertEquals(200, reply.status(), reply.body().toString());
        return reply.data().path("refreshToken").asText();
    }
    private void dead(String... tokens) throws Exception {
        for (String token : tokens) assertEquals(401, refresh(token).status());
    }
    private void clock(Clock clock) { ReflectionTestUtils.setField(auth, "clock", clock); }
    private int rows() { return jdbc.queryForObject("SELECT COUNT(*) FROM refresh_token", Integer.class); }
    private String family(String refreshToken) {
        return jdbc.queryForObject("SELECT device_id FROM refresh_token WHERE tok_hash=?", String.class, TokenHashSupporter.sha256Hex(refreshToken));
    }
    private void fail5(String email, Cookie device) throws Exception {
        for (int i = 0; i < 5; i++) assertEquals(401, login(email, WRONG, device).status());
    }
    private void succeeds(Reply reply) { assertEquals(2, reply.status() / 100, reply.body().toString()); }

    // --- refresh 토큰 묶음 ---

    @Test void aRotatedTokenGetsTheSameSuccessorOnceMoreAndNoNewRow() throws Exception {
        var me = member();
        var first = refresh(me.refresh());
        int rows = rows();
        var again = refresh(me.refresh());

        assertEquals(200, again.status(), again.body().toString());
        assertEquals(first.data().path("refreshToken").asText(), again.data().path("refreshToken").asText());
        assertEquals(rows, rows(), "재사용은 토큰 줄을 늘리지 않는다");
        dead(me.refresh());
        String second = again.data().path("refreshToken").asText();
        assertEquals(family(me.refresh()), family(second));
        next(second);
    }

    @Test void nothingIsReusedOnceTheSuccessorIsRotatedOrRevoked() throws Exception {
        var me = member();
        String second = next(me.refresh());
        String third = next(second);
        dead(me.refresh());
        next(third);

        var other = member();
        String successor = next(other.refresh());
        assertEquals(1, jdbc.update("UPDATE refresh_token SET rev_utc=CURRENT_TIMESTAMP WHERE tok_hash=?", TokenHashSupporter.sha256Hex(successor)));
        dead(other.refresh());
    }

    /** 화면의 갱신 대기(60초)보다 길어야 답이 멈춘 창이 다시 받을 수 있다. */
    @Test void reuseEndsTwoMinutesAfterTheRotation() throws Exception {
        var me = member();
        var late = member();
        var rotated = Instant.now();
        clock(Clock.fixed(rotated, ZoneId.systemDefault()));
        String second = next(me.refresh());
        String other = next(late.refresh());

        clock(Clock.fixed(rotated.plusSeconds(119), ZoneId.systemDefault()));
        assertEquals(second, next(me.refresh()));
        clock(Clock.fixed(rotated.plusSeconds(121), ZoneId.systemDefault()));
        dead(late.refresh());
        next(other);
    }

    /** 저장 칸은 마이크로초까지라, 자르지 않고 넣으면 반올림돼 다음 초가 되고 후속 토큰을 다시 만들 수 없다. */
    @Test void reuseSurvivesARotationAtTheEndOfASecond() throws Exception {
        var me = member();
        clock(Clock.fixed(Instant.now().truncatedTo(ChronoUnit.SECONDS).plusNanos(999_999_700), ZoneId.systemDefault()));
        String second = next(me.refresh());
        assertEquals(second, next(me.refresh()));
    }

    @Test void logoutWithAnAlreadyRotatedTokenEndsThatLoginOnly() throws Exception {
        var me = member();
        var elsewhere = signedIn(me.email());
        String second = next(me.refresh());
        String third = next(me.refresh());

        succeeds(logout(me.refresh(), null));

        dead(me.refresh(), second, third);
        next(elsewhere.refresh());
    }

    @Test void logoutNeedsNoAccessTokenAndAlwaysAnswers200() throws Exception {
        var me = member();
        var admin = superAdmin();
        succeeds(call(HttpMethod.POST, "/api/admin/users/" + me.id() + "/force-logout", admin.access(), null));
        var again = signedIn(me.email());

        assertEquals(200, logout(again.refresh(), me.access()).status(), "폐기된 access 토큰");
        dead(again.refresh());
        assertEquals(200, logout("unknown-token", "not-a-token").status());
        assertEquals(200, logout(again.refresh(), null).status(), "이미 끝난 로그인");
        assertEquals(200, logout(null, null).status());
    }

    @Test void aTokenFromBeforeFamiliesGetsOneOnItsFirstRefresh() throws Exception {
        var me = member();
        jdbc.update("UPDATE refresh_token SET device_id=NULL");
        String second = next(me.refresh());
        assertNotNull(family(me.refresh()));
        assertEquals(family(me.refresh()), family(second));

        succeeds(logout(me.refresh(), null));
        dead(second);
    }

    @Test void nothingIsReusedAfterThePasswordChangesOrAllSessionsAreRevoked() throws Exception {
        var me = member();
        String second = next(me.refresh());
        succeeds(call(HttpMethod.PUT, "/api/user/password", me.access(), Map.of("currentPassword", PASSWORD, "newPassword", "new-pass-456")));
        dead(me.refresh(), second);

        var other = member();
        String rotated = next(other.refresh());
        succeeds(call(HttpMethod.DELETE, "/api/user/sessions", other.access(), null));
        dead(other.refresh(), rotated);
    }

    @Test void nothingIsReusedAfterAnAdministratorActs() throws Exception {
        var admin = superAdmin();
        for (String action : List.of("status", "roles", "force-logout")) {
            var me = member();
            String second = next(me.refresh());
            String path = "/api/admin/users/" + me.id();
            succeeds(switch (action) {
                case "status" -> call(HttpMethod.PUT, path, admin.access(), Map.of("status", "SUSPENDED"));
                case "roles" -> call(HttpMethod.PUT, path + "/roles", admin.access(), Map.of("roles", List.of("ADMIN_CONTENT")));
                default -> call(HttpMethod.POST, path + "/force-logout", admin.access(), null);
            });
            for (String token : List.of(me.refresh(), second)) assertTrue(refresh(token).status() / 100 == 4, action);
        }
    }

    @Test void revokingOneSessionEndsTheWholeLogin() throws Exception {
        var me = member();
        var elsewhere = signedIn(me.email());
        String second = next(me.refresh());
        String third = next(me.refresh());
        String session = jdbc.queryForObject("SELECT id FROM refresh_token WHERE tok_hash=?", String.class, TokenHashSupporter.sha256Hex(second));

        succeeds(call(HttpMethod.DELETE, "/api/user/sessions/" + session, me.access(), null));

        dead(me.refresh(), second, third);
        next(elsewhere.refresh());
    }

    @Test void aRefusedReuseDoesNotSpendTheSingleChance() throws Exception {
        var me = member();
        next(me.refresh());
        // 버전을 올리면 후속을 다시 만들 수 없어 소비 전에 거절된다. 소비 뒤의 거절은 계정 상태 확인(탈퇴로 닫힘)에서 낸다
        jdbc.update("UPDATE users SET wd_req_utc=? WHERE id=?", java.sql.Timestamp.valueOf(java.time.LocalDateTime.now().minusDays(31)), me.id());
        assertEquals(403, refresh(me.refresh()).status());
        assertNull(jdbc.queryForMap("SELECT last_used_utc FROM refresh_token WHERE tok_hash=?", TokenHashSupporter.sha256Hex(me.refresh())).get("last_used_utc"));
    }

    /** 거절한 갱신은 토큰을 소비하지 않는다(트랜잭션이 되돌린다). */
    @Test void aRefusedRefreshDoesNotConsumeTheToken() throws Exception {
        var me = member();
        jdbc.update("UPDATE users SET auth_version=auth_version+1 WHERE id=?", me.id());
        dead(me.refresh());
        assertNull(jdbc.queryForMap("SELECT rev_utc FROM refresh_token WHERE tok_hash=?", TokenHashSupporter.sha256Hex(me.refresh())).get("rev_utc"));
    }

    @Test void concurrentRefreshesOfOneTokenGiveExactlyTwoPairs() throws Exception {
        var me = member();
        var pool = Executors.newFixedThreadPool(3);
        var start = new CyclicBarrier(3);
        try {
            var replies = new ArrayList<Future<Reply>>();
            for (int i = 0; i < 3; i++) replies.add(pool.submit(() -> { start.await(); return refresh(me.refresh()); }));
            var statuses = new ArrayList<Integer>();
            var tokens = new HashSet<String>();
            for (var future : replies) {
                var reply = future.get(30, TimeUnit.SECONDS);
                statuses.add(reply.status());
                if (reply.status() == 200) tokens.add(reply.data().path("refreshToken").asText());
            }
            Collections.sort(statuses);
            assertEquals(List.of(200, 200, 401), statuses);
            assertEquals(1, tokens.size(), "두 창이 같은 후속 토큰을 받는다");
            assertEquals(2, rows());
        } finally { pool.shutdownNow(); }
    }

    // --- 기기 표시 ---

    @Test void theMarkerCookieIsNarrowAndStaysOutOfTheBody() throws Exception {
        var me = member();
        var reply = login(me.email(), PASSWORD, null);
        String header = String.valueOf(reply.setCookie());
        for (String part : List.of(COOKIE + "=", "HttpOnly", "SameSite=Strict", "Path=/api/auth/login;", "Max-Age="))
            assertTrue(header.contains(part), header);
        assertFalse(header.contains("Secure"), header);
        assertFalse(reply.body().toString().contains(reply.cookie().getValue()), "본문에는 싣지 않는다");

        var https = call(HttpMethod.POST, "/api/auth/login", null, Map.of("email", me.email(), "password", PASSWORD), null, true);
        assertTrue(https.setCookie().contains("Secure"), https.setCookie());
        assertNull(login(me.email(), WRONG, null).setCookie(), "실패에는 주지 않는다");
    }

    @Test void aKnownBrowserIsNotLockedOutByFailuresElsewhere() throws Exception {
        var me = member();
        fail5(me.email(), null);
        assertEquals(LOCKED, login(me.email(), PASSWORD, null).message());

        succeeds(login(me.email(), PASSWORD, me.device()));
        assertEquals(LOCKED, login(me.email(), PASSWORD, null).message(), "표시 로그인은 이메일 잠금을 풀지 않는다");
    }

    @Test void theMarkerHasItsOwnLimit() throws Exception {
        var me = member();
        fail5(me.email(), me.device());

        assertEquals(LOCKED, login(me.email(), PASSWORD, me.device()).message());
        succeeds(login(me.email(), PASSWORD, null)); // 이메일 횟수는 따로다
        assertEquals(LOCKED, login(me.email(), PASSWORD, me.device()).message());
    }

    @Test void signingInAgainKeepsTheSameDeviceCount() throws Exception {
        var me = member();
        var again = login(me.email(), PASSWORD, me.device()).cookie();
        fail5(me.email(), again);
        assertEquals(LOCKED, login(me.email(), PASSWORD, me.device()).message(), "다시 받은 표시가 새 횟수를 주지 않는다");
    }

    @Test void aMarkerThatDoesNotFitTheAccountCountsAsNoMarker() throws Exception {
        var me = member();
        var other = member();
        String value = me.device().getValue();
        String forged = value.substring(0, value.length() - 4) + (value.endsWith("AAAA") ? "BBBB" : "AAAA");
        String expired = Jwts.builder().setId(UUID.randomUUID().toString()).setSubject(me.id()).claim("av", 0).claim("typ", "device")
                .setExpiration(new Date(System.currentTimeMillis() - 1000)).signWith(Keys.hmacShaKeyFor(SECRET.getBytes(StandardCharsets.UTF_8))).compact();
        fail5(me.email(), null);

        for (String marker : List.of(other.device().getValue(), forged, expired, me.access(), me.refresh(), "junk", "", "%zz", "a.b.c"))
            assertEquals(LOCKED, login(me.email(), PASSWORD, new Cookie(COOKIE, marker)).message(), marker);
        // 없는 이메일에 내 표시를 붙여도 표시가 없을 때와 같은 답이다
        String nobody = UUID.randomUUID() + "@example.test";
        var plain = login(nobody, WRONG, null);
        var marked = login(nobody, WRONG, me.device());
        assertEquals(plain.status(), marked.status());
        assertEquals(plain.body(), marked.body());
        assertNull(marked.setCookie());
    }

    @Test void thePasswordChangeOrForcedLogoutEndsTheMarker() throws Exception {
        var me = member();
        succeeds(call(HttpMethod.PUT, "/api/user/password", me.access(), Map.of("currentPassword", PASSWORD, "newPassword", "new-pass-456")));
        fail5(me.email(), null);
        assertEquals(LOCKED, login(me.email(), "new-pass-456", me.device()).message());

        var admin = superAdmin();
        var other = member();
        succeeds(call(HttpMethod.POST, "/api/admin/users/" + other.id() + "/force-logout", admin.access(), null));
        fail5(other.email(), null);
        assertEquals(LOCKED, login(other.email(), PASSWORD, other.device()).message());
    }

    /** 누가 이메일을 잠가 둔 동안에도 비밀번호를 바꾼 브라우저는 바로 다시 들어온다. */
    @Test void thePasswordChangeGivesThisBrowserANewMarker() throws Exception {
        var me = member();
        fail5(me.email(), null);
        var wrong = call(HttpMethod.PUT, "/api/user/password", me.access(), Map.of("currentPassword", WRONG, "newPassword", "new-pass-456"));
        assertEquals(400, wrong.status());
        assertNull(wrong.setCookie(), "실패에는 주지 않는다");

        var changed = call(HttpMethod.PUT, "/api/user/password", me.access(), Map.of("currentPassword", PASSWORD, "newPassword", "new-pass-456"));
        succeeds(changed);
        String header = String.valueOf(changed.setCookie());
        for (String part : List.of(COOKIE + "=", "HttpOnly", "SameSite=Strict", "Path=/api/auth/login;", "Max-Age="))
            assertTrue(header.contains(part), header);
        assertFalse(changed.body().toString().contains(changed.cookie().getValue()), "본문에는 싣지 않는다");

        succeeds(login(me.email(), "new-pass-456", changed.cookie()));
    }

    @Test void theMarkerOpensNoApi() throws Exception {
        var me = member();
        String value = me.device().getValue();
        assertEquals(401, call(HttpMethod.GET, "/api/auth/me", value, null).status());
        assertEquals(401, call(HttpMethod.GET, "/api/user/profile", value, null).status());
        assertEquals(401, call(HttpMethod.GET, "/api/auth/me", null, null, me.device(), false).status());
        assertEquals(401, refresh(value).status());
    }
}
