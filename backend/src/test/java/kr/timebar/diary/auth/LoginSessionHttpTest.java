// 로그인 기기 표시의 별도 잠금, refresh 토큰 묶음(로그아웃·120초 재사용), 비밀번호 변경이 주는 새 토큰을 실제 보안 필터·SQL 트랜잭션으로 검증한다(IMP-065, DEC-174).
package kr.timebar.diary.auth;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import jakarta.servlet.http.Cookie;
import kr.timebar.diary.TimebarDiaryApplication;
import kr.timebar.diary.common.TokenHashSupporter;
import kr.timebar.diary.operations.SettingsService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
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
                + "classpath:db/workspace/V11__group_share_level.sql,classpath:db/workspace/V14__user_roles.sql,classpath:db/workspace/V17__admin_two_factor.sql,classpath:db/workspace/V18__mentor_verification.sql,classpath:db/workspace/V23__login_session.sql,classpath:db/workspace/V26__account_recovery.sql",
        "spring.flyway.enabled=false",
        "app.chat.enabled=false",
        "app.holidays.refresh=false",
        "app.security.jwt.secret=" + LoginSessionHttpTest.SECRET,
        "app.security.admin-2fa.enabled=false",
        "management.health.redis.enabled=false"})
@AutoConfigureMockMvc
@Timeout(120)
class LoginSessionHttpTest {
    static final String SECRET = "login-session-test-secret-at-least-32-bytes";
    private static final String PASSWORD = "right-pass-1", WRONG = "wrong-pass-1", COOKIE = "tb_device";
    private static final String LOCKED = "로그인 시도가 너무 많아 잠시 후 다시 시도해주세요.";

    @Autowired MockMvc mvc;
    @Autowired SignupLimiter signupLimiter;
    @Autowired AuthController authController;
    @Autowired ObjectMapper mapper;
    @Autowired JdbcTemplate jdbc;
    @Autowired AuthService auth;
    @Autowired SettingsService settings;
    @Autowired AdminTwoFactorStore twoFactor;
    @Autowired PlatformTransactionManager transactions;
    private String userAgent;

    record Reply(int status, JsonNode body, String setCookie, Cookie cookie, String cacheControl) {
        JsonNode data() { return body.path("data"); }
        String message() { return body.path("message").asString(); }
    }
    /** 로그인 한 번. device는 그때 받은 기기 표시다. */
    record Signed(String id, String email, String access, String refresh, Cookie device) { }

    @BeforeEach void clean() {
        ReflectionTestUtils.setField(signupLimiter, "tries", new java.util.HashMap<>());
        ReflectionTestUtils.setField(ReflectionTestUtils.getField(authController, "loginFailures"), "tries", new java.util.HashMap<>());
        clock(Clock.systemDefaultZone());
        userAgent = null;
        for (String table : List.of("mentor_evidence", "mentor_application", "user_role", "refresh_token", "login_session", "account_recovery", "login_throttle", "admin_totp", "admin_recovery_code", "feature_record", "users")) jdbc.update("DELETE FROM " + table);
    }

    private Reply call(HttpMethod method, String path, String token, Object body, Cookie cookie, boolean https) throws Exception {
        var request = request(method, path).secure(https);
        if (token != null) request.header("Authorization", "Bearer " + token);
        if (cookie != null) request.cookie(cookie);
        if (userAgent != null) request.header("User-Agent", userAgent);
        if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body));
        var response = mvc.perform(request).andReturn().getResponse();
        String text = response.getContentAsString(StandardCharsets.UTF_8);
        return new Reply(response.getStatus(), text.isEmpty() ? mapper.createObjectNode() : mapper.readTree(text), response.getHeader("Set-Cookie"), response.getCookie(COOKIE), response.getHeader("Cache-Control"));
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
        return new Signed(data.path("userId").asString(), email, data.path("accessToken").asString(), data.path("refreshToken").asString(), reply.cookie());
    }
    private Signed member() throws Exception {
        String email = UUID.randomUUID() + "@example.test";
        assertEquals(201, call(HttpMethod.POST, "/api/auth/signup", null, Map.of("email", email, "nickname", "홍길동", "password", PASSWORD, "agreeTerms", true, "agreePrivacy", true, "over14", true)).status());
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
        return reply.data().path("refreshToken").asString();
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

    @Test void aBurstOfSignupsFromOneAddressIsA429AndTheAccountIsNotMade() throws Exception {
        for (int i = 0; i < SignupLimiter.MAX_PER_WINDOW; i++) assertEquals(201, signupFrom("203.0.113.7", i));
        assertEquals(429, signupFrom("203.0.113.7", 99));
        assertEquals(SignupLimiter.MAX_PER_WINDOW, jdbc.queryForObject("SELECT COUNT(*) FROM users", Integer.class));
        assertEquals(201, signupFrom("203.0.113.8", 99));
    }

    private int signupFrom(String address, int number) throws Exception {
        return mvc.perform(request(HttpMethod.POST, "/api/auth/signup").with(http -> { http.setRemoteAddr(address); return http; }).contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of("email", address + "-" + number + "@example.test", "nickname", "홍길동", "password", PASSWORD, "agreeTerms", true, "agreePrivacy", true, "over14", true))))
                .andReturn().getResponse().getStatus();
    }

    @Test void aRotatedTokenGetsTheSameSuccessorOnceMoreAndNoNewRow() throws Exception {
        var me = member();
        var first = refresh(me.refresh());
        int rows = rows();
        var again = refresh(me.refresh());

        assertEquals(200, again.status(), again.body().toString());
        assertEquals(first.data().path("refreshToken").asString(), again.data().path("refreshToken").asString());
        assertEquals(rows, rows(), "재사용은 토큰 줄을 늘리지 않는다");
        dead(me.refresh());
        String second = again.data().path("refreshToken").asString();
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
        dead(late.refresh(), other);
    }

    /** 폐기는 401과 함께 커밋된다. 경계(120초)부터이고, 한 번 더 받은 적이 있어도 같다. */
    @ParameterizedTest(name = "{index}") @ValueSource(booleans = {false, true})
    void aRotatedTokenAfterTheWindowEndsThatLoginOnly(boolean reused) throws Exception {
        var me = member();
        var elsewhere = signedIn(me.email());
        var other = member();
        var rotated = Instant.now().truncatedTo(ChronoUnit.MICROS);
        clock(Clock.fixed(rotated, ZoneId.systemDefault()));
        var rotatedPair = refresh(me.refresh()).data();
        String second = rotatedPair.path("refreshToken").asString(), access = rotatedPair.path("accessToken").asString();
        if (reused) assertEquals(second, next(me.refresh()));
        String third = next(second);
        assertEquals(List.of(200, 200, 200), List.of(profile(me.access()), profile(access), profile(elsewhere.access())));
        assertEquals(2, list(elsewhere.access()).size());
        jdbc.update("UPDATE login_session SET last_seen_utc=? WHERE user_id=?", LONG_AGO, me.id());

        clock(Clock.fixed(rotated.plusSeconds(120), ZoneId.systemDefault()));
        assertEquals(401, refresh(me.refresh()).status());

        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM refresh_token WHERE device_id=? AND rev_utc IS NULL", Integer.class, family(me.refresh())));
        // 그 로그인은 여기서 끝난다: access 토큰이 바로 막히고 목록에서 빠지며 마지막 이용도 바뀌지 않는다
        assertEquals(List.of(401, 401, 200, 200), List.of(profile(me.access()), profile(access), profile(elsewhere.access()), profile(other.access())));
        var left = list(elsewhere.access());
        assertEquals(List.of(tokenId(elsewhere.refresh())), left.stream().map(row -> row.path("id").asString()).toList());
        assertEquals(LONG_AGO, seenAt(me.refresh()));
        dead(third);
        next(elsewhere.refresh());
        next(other.refresh());
    }

    /** 저장 칸은 마이크로초까지라, 자르지 않고 넣으면 반올림돼 다음 초가 되고 후속 토큰을 다시 만들 수 없다. */
    @Test void reuseSurvivesARotationAtTheEndOfASecond() throws Exception {
        var me = member();
        clock(Clock.fixed(Instant.now().truncatedTo(ChronoUnit.SECONDS).plusNanos(999_999_700), ZoneId.systemDefault()));
        String second = next(me.refresh());
        assertEquals(second, next(me.refresh()));
    }

    // --- 로그인마다 한 줄 ---

    private static final String CHROME_MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
            SAFARI_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
    private static final java.time.LocalDateTime LONG_AGO = java.time.LocalDateTime.of(2026, 1, 2, 3, 4, 5);

    private Map<String, Object> loginRow(String refreshToken) { return jdbc.queryForMap("SELECT * FROM login_session WHERE family_id=?", family(refreshToken)); }
    private void longAgo() { jdbc.update("UPDATE login_session SET created_utc=?, last_seen_utc=?", LONG_AGO, LONG_AGO); }
    private java.time.LocalDateTime seenAt(String refreshToken) { return jdbc.queryForObject("SELECT last_seen_utc FROM login_session WHERE family_id=?", java.time.LocalDateTime.class, family(refreshToken)); }
    private java.time.LocalDateTime signedInAt(String refreshToken) { return jdbc.queryForObject("SELECT created_utc FROM login_session WHERE family_id=?", java.time.LocalDateTime.class, family(refreshToken)); }

    private List<JsonNode> list(String access) throws Exception {
        var reply = call(HttpMethod.GET, "/api/user/sessions", access, null);
        assertEquals(200, reply.status(), reply.body().toString());
        var rows = new ArrayList<JsonNode>(); reply.data().forEach(rows::add);
        return rows;
    }
    private String tokenId(String refreshToken) { return jdbc.queryForObject("SELECT id FROM refresh_token WHERE tok_hash=?", String.class, TokenHashSupporter.sha256Hex(refreshToken)); }

    @Test void theListHasOneRowPerLogin() throws Exception {
        userAgent = CHROME_MAC;
        var me = member();
        userAgent = SAFARI_IPHONE;
        var phone = signedIn(me.email());
        member();
        String second = next(me.refresh());
        next(second);

        var rows = list(phone.access());

        assertEquals(List.of(true, false), rows.stream().map(row -> row.path("current").asBoolean()).toList());
        assertEquals(List.of("SAFARI IOS", "CHROME MACOS"), rows.stream().map(row -> row.path("client").asString() + " " + row.path("platform").asString()).toList());
        for (var row : rows) {
            assertEquals(java.util.Set.of("id", "client", "platform", "signedInAt", "lastSeenAt", "current"), new HashSet<>(row.propertyNames()));
            for (String time : List.of("signedInAt", "lastSeenAt")) {
                String text = row.path(time).asString();
                assertTrue(text.endsWith("Z") && Duration.between(Instant.parse(text), Instant.now()).abs().toMinutes() < 2, text);
            }
        }
        for (String raw : List.of("Mozilla", "127.0.0.1")) assertFalse(rows.toString().contains(raw), raw);
        assertEquals(tokenId(phone.refresh()), rows.get(0).path("id").asString());
    }

    @Test void theListShowsThisLoginThenTheMostRecentlyUsed() throws Exception {
        var me = member(); var first = signedIn(me.email()); var second = signedIn(me.email()); var unknown = signedIn(me.email());
        for (var login : List.of(Map.entry(me, 1), Map.entry(first, 3), Map.entry(second, 2)))
            jdbc.update("UPDATE login_session SET last_seen_utc=? WHERE family_id=?", LONG_AGO.plusDays(login.getValue()), family(login.getKey().refresh()));
        jdbc.update("DELETE FROM login_session WHERE family_id=?", family(unknown.refresh()));

        assertEquals(java.util.stream.Stream.of(me, first, second, unknown).map(login -> tokenId(login.refresh())).toList(),
                list(me.access()).stream().map(row -> row.path("id").asString()).toList());
    }

    /** 표가 생기기 전부터 있던 로그인은 이름과 시각을 모른다. 갱신하면 로그인 시각만 빈 채 채워진다. */
    @Test void aLoginFromBeforeTheTableIsListedAsUnknown() throws Exception {
        userAgent = CHROME_MAC;
        var me = member();
        jdbc.update("DELETE FROM login_session");
        jdbc.update("INSERT INTO refresh_token(id,user_id,tok_hash,exp_utc,c_at) VALUES ('no-family',?,'no-family-hash',?,CURRENT_TIMESTAMP)", me.id(), java.time.LocalDateTime.now().plusDays(1));

        for (var row : list(me.access())) {
            assertEquals(List.of("OTHER", "OTHER"), List.of(row.path("client").asString(), row.path("platform").asString()));
            assertTrue(row.path("signedInAt").isNull() && row.path("lastSeenAt").isNull(), row.toString());
        }
        assertEquals(List.of(true, false), list(me.access()).stream().map(row -> row.path("current").asBoolean()).toList());

        next(me.refresh());
        var row = list(me.access()).get(0);
        assertEquals("CHROME", row.path("client").asString());
        assertTrue(row.path("signedInAt").isNull() && !row.path("lastSeenAt").isNull(), row.toString());
        assertEquals(204, call(HttpMethod.DELETE, "/api/user/sessions/no-family", me.access(), null).status());
        assertEquals(1, list(me.access()).size());
    }

    @Test void anExpiredLoginIsNotListed() throws Exception {
        var me = member(); var expired = signedIn(me.email());
        jdbc.update("UPDATE refresh_token SET exp_utc=? WHERE device_id=?", java.time.LocalDateTime.now().minusDays(1), family(expired.refresh()));
        assertEquals(List.of(tokenId(me.refresh())), list(me.access()).stream().map(row -> row.path("id").asString()).toList());
    }

    /** 끊은 로그인은 다음 요청부터 401이다. 갱신으로 바뀐 옛 ID로 끊어도 같다. */
    @ParameterizedTest(name = "{index}") @ValueSource(booleans = {false, true})
    void aLoginThatWasSignedOutIsRefusedFromItsNextRequest(boolean byTheOldId) throws Exception {
        var me = member(); var phone = signedIn(me.email()); var stranger = member();
        String id = tokenId(phone.refresh()), second = next(phone.refresh());
        assertEquals(200, profile(phone.access()), "갱신한 뒤에도 앞서 받은 access 토큰은 만료까지 통한다");

        assertEquals(404, call(HttpMethod.DELETE, "/api/user/sessions/" + id, stranger.access(), null).status());
        assertEquals(404, call(HttpMethod.DELETE, "/api/user/sessions/none", me.access(), null).status());
        assertEquals(200, profile(phone.access()));
        assertEquals(204, call(HttpMethod.DELETE, "/api/user/sessions/" + (byTheOldId ? id : tokenId(second)), me.access(), null).status());

        assertEquals(List.of(401, 200, 200), List.of(profile(phone.access()), profile(me.access()), profile(stranger.access())));
        assertEquals(1, list(me.access()).size());
        dead(second);
    }

    @Test void aSignedOutAccessTokenIsRefused() throws Exception {
        var me = member(); var elsewhere = signedIn(me.email());
        succeeds(logout(me.refresh(), null));
        assertEquals(List.of(401, 200), List.of(profile(me.access()), profile(elsewhere.access())));
    }

    @Test void aSignInLeavesOneRowWithNamesOnly() throws Exception {
        userAgent = CHROME_MAC;
        var me = member();

        var row = loginRow(me.refresh());
        assertEquals(List.of(me.id(), "CHROME", "MACOS"), List.of(row.get("user_id"), row.get("client"), row.get("platform")));
        assertEquals(row.get("created_utc"), row.get("last_seen_utc"));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM login_session", Integer.class));
        // 버전 같은 원문은 담을 칸 자체가 없어야 한다. 숫자로 찾으면 ID·시각에 우연히 걸린다.
        assertEquals(java.util.Set.of("user_id", "family_id", "client", "platform", "created_utc", "last_seen_utc"),
                row.keySet().stream().map(name -> name.toLowerCase(java.util.Locale.ROOT)).collect(java.util.stream.Collectors.toSet()));
        for (Object value : row.values()) for (String raw : List.of("Mozilla", "127.0.0.1")) assertFalse(String.valueOf(value).contains(raw), raw);
    }

    @Test void aRefreshChangesTheLastUseOnly() throws Exception {
        userAgent = CHROME_MAC;
        var me = member();
        longAgo();
        userAgent = SAFARI_IPHONE;

        String second = next(me.refresh());

        assertEquals(LONG_AGO, signedInAt(second));
        assertTrue(seenAt(second).isAfter(LONG_AGO));
        assertEquals("CHROME", loginRow(second).get("client"));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM login_session", Integer.class));
    }

    @Test void aRefusedRefreshKeepsTheLastUse() throws Exception {
        var me = member();
        var rotated = Instant.now().truncatedTo(ChronoUnit.MICROS);
        clock(Clock.fixed(rotated, ZoneId.systemDefault()));
        String second = next(me.refresh());
        next(second);
        longAgo();

        dead(me.refresh());
        assertEquals(LONG_AGO, seenAt(me.refresh()));
        clock(Clock.fixed(rotated.plusSeconds(120), ZoneId.systemDefault()));
        dead(me.refresh());
        assertEquals(LONG_AGO, seenAt(me.refresh()));

        var closed = member();
        longAgo();
        jdbc.update("UPDATE users SET wd_req_utc=? WHERE id=?", java.sql.Timestamp.valueOf(java.time.LocalDateTime.now().minusDays(31)), closed.id());
        clock(Clock.systemDefaultZone());
        assertEquals(403, refresh(closed.refresh()).status());
        assertEquals(LONG_AGO, seenAt(closed.refresh()));
    }

    @Test void aLoginFromBeforeTheTableGetsARowOnItsNextRefresh() throws Exception {
        var me = member();
        jdbc.update("DELETE FROM login_session");
        userAgent = SAFARI_IPHONE;

        String second = next(me.refresh());

        assertNull(signedInAt(second));
        assertEquals(List.of("SAFARI", "IOS"), List.of(loginRow(second).get("client"), loginRow(second).get("platform")));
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
                case "roles" -> call(HttpMethod.PUT, path + "/roles", admin.access(), Map.of("roles", List.of("ADMIN_CONTENT"), "currentPassword", PASSWORD));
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
        assertEquals(401, call(HttpMethod.GET, "/api/user/data/export", me.access(), null).status());
        next(elsewhere.refresh());
    }

    @Test void aLoggedOutAdminCannotWriteWithTwoFactorOff() throws Exception {
        var admin = superAdmin();
        var target = member();
        succeeds(logout(admin.refresh(), null));

        assertEquals(401, call(HttpMethod.POST, "/api/admin/users/" + target.id() + "/force-logout", admin.access(), null).status());

        next(target.refresh());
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
                if (reply.status() == 200) tokens.add(reply.data().path("refreshToken").asString());
            }
            Collections.sort(statuses);
            assertEquals(List.of(200, 200, 401), statuses);
            assertEquals(1, tokens.size(), "두 창이 같은 후속 토큰을 받는다");
            assertEquals(2, rows());
        } finally { pool.shutdownNow(); }
    }

    // --- 비밀번호 변경이 주는 새 토큰(DEC-174) ---

    private static final String NEXT = "new-pass-456", TOO_LONG = "비밀번호는 72바이트까지 쓸 수 있습니다. 한글은 한 글자가 3바이트, 이모지는 보통 4바이트입니다.",
            SPACES = "비밀번호에 공백을 포함할 수 없습니다.";
    /** 한글 자판에서 나오는 전각 공백(U+3000)과 줄바꿈 없는 공백(U+00A0). 화면의 passwordProblem도 거절한다. */
    private static final String IDEOGRAPHIC_SPACE = "new-pass" + (char) 0x3000 + "456", NO_BREAK_SPACE = "new-pass" + (char) 0xA0 + "456";

    private Reply change(String access, String current, String next) throws Exception {
        return call(HttpMethod.PUT, "/api/user/password", access, Map.of("currentPassword", current, "newPassword", next));
    }
    private int profile(String access) throws Exception { return call(HttpMethod.GET, "/api/user/profile", access, null).status(); }
    /** 폐기되지 않은 토큰의 해시. 원문은 저장하지 않는다. */
    private List<String> live(String userId) {
        return jdbc.queryForList("SELECT tok_hash FROM refresh_token WHERE user_id=? AND rev_utc IS NULL", String.class, userId);
    }

    @Test void theChangingDeviceKeepsWorking() throws Exception {
        var me = member();
        var changed = change(me.access(), PASSWORD, NEXT);

        assertEquals(200, changed.status());
        assertEquals(2, changed.data().size(), "accessToken과 refreshToken만 준다");
        String access = changed.data().path("accessToken").asString(), refresh = changed.data().path("refreshToken").asString();
        assertEquals(200, profile(access));
        assertEquals(List.of(TokenHashSupporter.sha256Hex(refresh)), live(me.id()));
        assertNotEquals(family(me.refresh()), family(refresh), "앞 로그인의 묶음을 잇지 않는다");
        var renewed = refresh(refresh);
        assertEquals(200, renewed.status());
        assertEquals(200, profile(renewed.data().path("accessToken").asString()));
    }

    @Test void otherDevicesAndTheOldTokensAreSignedOut() throws Exception {
        var me = member();
        var elsewhere = signedIn(me.email());
        String rotated = next(elsewhere.refresh());

        assertEquals(200, change(me.access(), PASSWORD, NEXT).status());

        assertEquals(401, profile(me.access()));
        assertEquals(401, profile(elsewhere.access()));
        dead(me.refresh(), elsewhere.refresh(), rotated);
    }

    @Test void onlyTheNewPasswordSignsInAfterTheChange() throws Exception {
        var me = member();
        assertEquals(200, change(me.access(), PASSWORD, NEXT).status());
        assertEquals(401, login(me.email(), PASSWORD, null).status());
        assertEquals(200, login(me.email(), NEXT, null).status());
    }

    @Test void aRefusedChangeGivesNoTokensAndKeepsTheLogin() throws Exception {
        var me = member();
        int rows = rows();
        for (var refused : List.of(change(me.access(), WRONG, NEXT), change(me.access(), PASSWORD, "short"))) {
            assertEquals(400, refused.status());
            assertTrue(refused.body().path("data").isNull());
            assertNull(refused.setCookie());
        }
        assertEquals(rows, rows());
        assertEquals(200, profile(me.access()));
        next(me.refresh());
        assertEquals(200, login(me.email(), PASSWORD, null).status());
        assertEquals(401, login(me.email(), NEXT, null).status());
    }

    /** 변경·폐기·발급은 한 트랜잭션이다. 커밋되지 않으면 셋 다 없던 일이 된다. */
    @Test void aRolledBackChangeIssuesNothing() throws Exception {
        var me = member();
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            settings.password(me.id(), Map.of("currentPassword", PASSWORD, "newPassword", NEXT), null, 0, null);
            status.setRollbackOnly();
        });
        assertEquals(List.of(TokenHashSupporter.sha256Hex(me.refresh())), live(me.id()));
        assertEquals(1, rows());
        assertEquals(200, profile(me.access()));
        assertEquals(200, login(me.email(), PASSWORD, null).status());
    }

    @Test void theNewTokensAreNotCachedLikeOtherTokenReplies() throws Exception {
        var me = member();
        String expected = login(me.email(), PASSWORD, null).cacheControl();
        assertTrue(String.valueOf(expected).contains("no-store"), expected);
        assertEquals(expected, refresh(me.refresh()).cacheControl());
        assertEquals(expected, change(me.access(), PASSWORD, NEXT).cacheControl());
    }

    /** BCrypt는 72바이트까지만 받는다. 글자 수만 세면 한글이 섞인 긴 비밀번호가 라이브러리 오류가 된다. */
    @Test void aPasswordLongerThan72BytesIsA400() throws Exception {
        String longest = "가".repeat(23) + "ab1", over = "가".repeat(23) + "ab12"; // 72바이트, 73바이트
        var me = member();
        var refused = change(me.access(), PASSWORD, over);
        assertEquals(400, refused.status());
        assertEquals(TOO_LONG, refused.message());
        next(me.refresh());

        var signup = new java.util.HashMap<String, Object>(Map.of("email", UUID.randomUUID() + "@example.test", "nickname", "홍길동", "password", over, "agreeTerms", true, "agreePrivacy", true, "over14", true));
        var refusedSignup = call(HttpMethod.POST, "/api/auth/signup", null, signup);
        assertEquals(400, refusedSignup.status());
        assertEquals(TOO_LONG, refusedSignup.message());
        signup.put("password", longest);
        assertEquals(201, call(HttpMethod.POST, "/api/auth/signup", null, signup).status());
        assertEquals(200, login(signup.get("email").toString(), longest, null).status());

        assertEquals(200, change(me.access(), PASSWORD, longest).status());
        assertEquals(200, login(me.email(), longest, null).status());
    }

    /** 앞뒤 공백을 잘라 저장하면 입력한 그대로는 로그인되지 않는다. 자르지 않고 거절한다. */
    @ParameterizedTest(name = "{index}") @ValueSource(strings = {" " + NEXT, NEXT + " ", IDEOGRAPHIC_SPACE, NO_BREAK_SPACE})
    void aNewPasswordWithASpaceIsRefused(String typed) throws Exception {
        var me = member();
        var refused = change(me.access(), PASSWORD, typed);
        assertEquals(400, refused.status());
        assertEquals(SPACES, refused.message());
        assertTrue(refused.body().path("data").isNull());
        assertNull(refused.setCookie());

        assertEquals(List.of(TokenHashSupporter.sha256Hex(me.refresh())), live(me.id()));
        assertEquals(200, profile(me.access()));
        assertEquals(200, login(me.email(), PASSWORD, null).status());
        assertEquals(401, login(me.email(), NEXT, null).status());
    }

    /** 가입과 관리자의 계정 만들기도 같은 규칙이다. */
    @ParameterizedTest(name = "{index}") @ValueSource(strings = {" " + NEXT, NEXT + " ", IDEOGRAPHIC_SPACE, NO_BREAK_SPACE})
    void aNewAccountsPasswordWithASpaceIsRefused(String typed) throws Exception {
        var admin = superAdmin();
        String email = UUID.randomUUID() + "@example.test";
        var signup = call(HttpMethod.POST, "/api/auth/signup", null, Map.of("email", email, "nickname", "홍길동", "password", typed, "agreeTerms", true, "agreePrivacy", true, "over14", true));
        assertEquals(400, signup.status(), "가입");
        assertEquals(SPACES, signup.message());
        var created = call(HttpMethod.POST, "/api/admin/users", admin.access(), Map.of("email", email, "nickname", "홍길동", "password", typed, "currentPassword", PASSWORD));
        assertEquals(400, created.status(), "관리자의 계정 만들기");
        assertEquals(SPACES, created.message());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM users WHERE email=?", Integer.class, email));
    }

    /** 로그인과 현재 비밀번호 확인은 길이를 이유로 다르게 답하지 않는다. */
    @Test void anOverLongWrongPasswordIsJustAWrongPassword() throws Exception {
        var me = member();
        String over = "가".repeat(100) + "ab12";
        var plain = login(me.email(), WRONG, null);
        var tooLong = login(me.email(), over, null);
        assertEquals(401, tooLong.status());
        assertEquals(plain.body(), tooLong.body());
        assertEquals(plain.body(), login(UUID.randomUUID() + "@example.test", over, null).body());
        assertEquals(change(me.access(), WRONG, NEXT).body(), change(me.access(), over, NEXT).body());
    }

    /** 갱신이 먼저면 그 후속까지 폐기되고, 변경이 먼저면 갱신이 거절된다. 409는 교착이 났다는 뜻이라 허용하지 않는다. */
    @Test void aRefreshRacingTheChangeLeavesOnlyTheChangesToken() throws Exception {
        var pool = Executors.newFixedThreadPool(3);
        try {
            for (int round = 0; round < 10; round++) {
                var me = member();
                var elsewhere = signedIn(me.email());
                var start = new CyclicBarrier(3);
                var changing = pool.submit(() -> { start.await(); return change(me.access(), PASSWORD, NEXT); });
                var refreshing = new ArrayList<Future<Reply>>();
                for (String token : List.of(me.refresh(), elsewhere.refresh())) refreshing.add(pool.submit(() -> { start.await(); return refresh(token); }));

                var changed = changing.get(30, TimeUnit.SECONDS);
                assertEquals(200, changed.status());
                for (var future : refreshing) {
                    var renewed = future.get(30, TimeUnit.SECONDS);
                    assertTrue(renewed.status() == 200 || renewed.status() == 401, "갱신 " + renewed.status());
                    if (renewed.status() == 200) {
                        dead(renewed.data().path("refreshToken").asString());
                        assertEquals(401, profile(renewed.data().path("accessToken").asString()));
                    }
                }
                assertEquals(List.of(TokenHashSupporter.sha256Hex(changed.data().path("refreshToken").asString())), live(me.id()));
                next(changed.data().path("refreshToken").asString());
            }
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

    /** 이메일이 잠긴 동안 모두 로그아웃해도, 로그아웃한 그 브라우저는 바로 다시 들어온다(DEC-349). */
    @Test void signingOutEverywhereGivesThisBrowserANewMarker() throws Exception {
        var me = member();
        fail5(me.email(), null);
        var limit = jdbc.queryForMap("SELECT * FROM login_throttle WHERE key_type='EMAIL' AND key_val=?", me.email());

        var done = call(HttpMethod.DELETE, "/api/user/sessions", me.access(), null);

        assertEquals(204, done.status());
        String header = String.valueOf(done.setCookie());
        for (String part : List.of(COOKIE + "=", "HttpOnly", "SameSite=Strict", "Path=/api/auth/login;", "Max-Age="))
            assertTrue(header.contains(part), header);
        assertEquals(limit, jdbc.queryForMap("SELECT * FROM login_throttle WHERE key_type='EMAIL' AND key_val=?", me.email()), "잠김 횟수와 시간은 그대로다");
        assertEquals(LOCKED, login(me.email(), PASSWORD, null).message());
        assertEquals(LOCKED, login(me.email(), PASSWORD, me.device()).message(), "앞의 표시는 끝났다");
        succeeds(login(me.email(), PASSWORD, done.cookie()));

        var again = call(HttpMethod.DELETE, "/api/user/sessions", me.access(), null);
        assertEquals(401, again.status());
        assertNull(again.setCookie(), "끝난 로그인에는 주지 않는다");
    }

    /** 다른 요청이 그 로그인을 끝내는 동안 기다린 요청에는 표시를 주지 않는다. */
    @Test void signingOutEverywhereNeedsALiveLoginOnceTheAccountIsFree() throws Exception {
        for (String ending : List.of("UPDATE users SET auth_version=auth_version+1 WHERE id=?", "UPDATE refresh_token SET rev_utc=CURRENT_TIMESTAMP WHERE user_id=?")) {
            var me = member();
            var pool = java.util.concurrent.Executors.newSingleThreadExecutor();
            try {
                var waiting = new TransactionTemplate(transactions).execute(status -> {
                    jdbc.queryForList("SELECT id FROM users WHERE id=? FOR UPDATE", me.id());
                    jdbc.update(ending, me.id());
                    var started = pool.submit(() -> call(HttpMethod.DELETE, "/api/user/sessions", me.access(), null));
                    try { Thread.sleep(500); } catch (InterruptedException e) { throw new IllegalStateException(e); }
                    return started;
                });
                var reply = waiting.get(20, java.util.concurrent.TimeUnit.SECONDS);
                assertEquals(401, reply.status(), ending);
                assertNull(reply.setCookie(), ending);
            } finally { pool.shutdownNow(); }
        }
    }

    @Test void oneAddressIsAskedToWaitAfterFiftyFailedLogins() throws Exception {
        var me = member();
        for (int i = 0; i < 50; i++) assertEquals(401, login("nobody" + i + "@example.test", PASSWORD, null).status());

        var waiting = login(me.email(), PASSWORD, me.device());

        assertEquals(429, waiting.status());
        assertEquals("로그인 시도가 너무 많았어요. 10분 뒤에 다시 해 주세요.", waiting.message());
        succeeds(call(HttpMethod.GET, "/api/user/profile", me.access(), null));
    }

    @Test void theMarkerOpensNoApi() throws Exception {
        var me = member();
        String value = me.device().getValue();
        assertEquals(401, call(HttpMethod.GET, "/api/auth/me", value, null).status());
        assertEquals(401, call(HttpMethod.GET, "/api/user/profile", value, null).status());
        assertEquals(401, call(HttpMethod.GET, "/api/auth/me", null, null, me.device(), false).status());
        assertEquals(401, refresh(value).status());
    }

    // --- 관리자 2단계 인증을 끄고 키도 없는 서버 ---

    /** 등록한 일반 사용자는 복구 코드로만 들어온다. */
    @Test void withoutAKeyARegisteredUserSignsInWithARecoveryCodeOnly() throws Exception {
        var me = member();
        twoFactor.savePending(me.id(), new TwoFactorSecrets("fake-test-only-two-factor-key-32-bytes").encrypt(TwoFactorSecrets.newSecret()));
        twoFactor.register(me.id(), 0);
        var codes = TwoFactorSecrets.newRecoveryCodes();
        twoFactor.replaceRecoveryCodes(me.id(), codes);

        var first = login(me.email(), PASSWORD, null);
        assertEquals("code", first.data().path("twoFactor").asString());
        assertTrue(first.data().path("accessToken").isMissingNode());
        assertNull(first.cookie());
        String challenge = first.data().path("challenge").asString();
        assertEquals(503, call(HttpMethod.POST, "/api/auth/2fa/verify", null, Map.of("challenge", challenge, "code", "000000")).status());
        var done = call(HttpMethod.POST, "/api/auth/2fa/verify", null, Map.of("challenge", challenge, "recoveryCode", codes.get(0)));
        assertEquals(200, done.status(), done.message());
        String access = done.data().path("accessToken").asString();
        assertEquals(200, profile(access));

        var state = call(HttpMethod.GET, "/api/user/2fa", access, null).data();
        assertEquals(List.of(true, true, false), List.of(state.path("enrolled").asBoolean(), state.path("required").asBoolean(), state.path("available").asBoolean()));
        assertEquals(503, call(HttpMethod.POST, "/api/user/2fa/setup", access, Map.of("currentPassword", PASSWORD, "recoveryCode", codes.get(1))).status());
        assertEquals(503, call(HttpMethod.POST, "/api/user/2fa/confirm", access, Map.of("code", "000000")).status());
        var off = call(HttpMethod.POST, "/api/user/2fa/disable", access, Map.of("currentPassword", PASSWORD, "recoveryCode", codes.get(1)));
        assertEquals(200, off.status(), off.message());
        assertEquals("", login(me.email(), PASSWORD, null).data().path("twoFactor").asString(""));
    }

    @Test void disabledServerBehavesAsBefore() throws Exception {
        var boss = superAdmin(); // 비밀번호만으로 토큰과 기기 표시를 바로 받는다
        assertFalse(boss.access().isEmpty());
        assertNotNull(boss.device());
        assertEquals(200, call(HttpMethod.GET, "/api/admin/stats", boss.access(), null).status());
        var state = call(HttpMethod.GET, "/api/admin/2fa", boss.access(), null);
        assertEquals("{\"enabled\":false,\"locked\":false,\"recoveryLeft\":0}", mapper.writeValueAsString(new java.util.TreeMap<>(mapper.convertValue(state.data(), Map.class))));
        for (String path : List.of("/api/auth/2fa/setup", "/api/auth/2fa/confirm", "/api/admin/2fa/setup", "/api/admin/2fa/confirm", "/api/admin/2fa/verify")) {
            var reply = call(HttpMethod.POST, path, path.startsWith("/api/admin") ? boss.access() : null, path.startsWith("/api/admin") ? Map.of() : Map.of("challenge", "x", "code", "000000"));
            assertEquals(503, reply.status(), path);
            assertEquals("이 서버에서는 2단계 인증을 쓰지 않아요.", reply.message());
        }
        // 등록한 일반 사용자도 쓰는 경로라 확인표를 본다
        assertEquals(401, call(HttpMethod.POST, "/api/auth/2fa/verify", null, Map.of("challenge", "x", "code", "000000")).status());
        assertEquals(503, call(HttpMethod.POST, "/api/admin/2fa/recovery-codes", boss.access(), Map.of("password", PASSWORD)).status());
        // 초기화는 스위치와 키를 보지 않는다
        var other = superAdmin();
        assertEquals(200, call(HttpMethod.POST, "/api/admin/users/" + other.id() + "/2fa-reset", boss.access(), Map.of("currentPassword", PASSWORD)).status());
        assertEquals(401, profile(other.access()));
        assertFalse(call(HttpMethod.GET, "/api/admin/policy", boss.access(), null).data().path("adminTwoFactor").asBoolean(true));
    }
}
