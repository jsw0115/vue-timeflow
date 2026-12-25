// 관리자 로그인의 확인표, 토큰에 싣는 확인 시각(a2), 관리자 API의 428을 실제 보안 필터·SQL 트랜잭션으로 검증한다(DEC-154·155).
package kr.timebar.diary.security;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.jsonwebtoken.Claims;
import jakarta.servlet.http.Cookie;
import kr.timebar.diary.TimebarDiaryApplication;
import kr.timebar.diary.auth.AdminTwoFactorStore;
import kr.timebar.diary.auth.AuthService;
import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.auth.dto.TokenPairResponse;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.TokenHashSupporter;
import kr.timebar.diary.operations.SettingsService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

@SpringBootTest(classes = TimebarDiaryApplication.class, properties = {
        "spring.config.location=optional:classpath:/admin-two-factor-isolation-test.yml",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.url=jdbc:h2:mem:admin_two_factor;MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.jpa.open-in-view=false",
        "spring.jpa.properties.hibernate.jdbc.time_zone=UTC",
        "spring.jpa.defer-datasource-initialization=true",
        "spring.sql.init.mode=always",
        "spring.sql.init.continue-on-error=true",
        "spring.sql.init.schema-locations=classpath:db/workspace/V6__frontend_feature_records.sql,classpath:db/workspace/V9__idempotency_key.sql,"
                + "classpath:db/workspace/V11__group_share_level.sql,classpath:db/workspace/V14__user_roles.sql,classpath:db/workspace/V17__admin_two_factor.sql",
        "spring.flyway.enabled=false",
        "app.chat.enabled=false",
        "app.holidays.refresh=false",
        "app.security.jwt.secret=admin-two-factor-test-secret-at-least-32-bytes",
        "app.security.admin-2fa.enabled=true",
        "app.security.admin-2fa.key=fake-test-only-two-factor-key-32-bytes",
        "management.health.redis.enabled=false"})
@AutoConfigureMockMvc
@Timeout(120)
class AdminTwoFactorHttpTest {
    private static final String PASSWORD = "right-pass-1", NEXT = "new-pass-456", COOKIE = "tb_device";
    private static final Duration MINUTE = Duration.ofMinutes(1), RECENT = Duration.ofMinutes(10), CHECKED = Duration.ofHours(8);

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired JdbcTemplate jdbc;
    @Autowired AuthService auth;
    @Autowired SettingsService settings;
    @Autowired UserRepository users;
    @Autowired AdminTwoFactorStore twoFactor;
    @Autowired JwtTokenProvider jwt;
    @Autowired @Qualifier("requestMappingHandlerMapping") RequestMappingHandlerMapping mappings;

    record Reply(int status, JsonNode body, Cookie cookie) {
        JsonNode data() { return body.path("data"); }
        List<String> keys() { var keys = new ArrayList<String>(); data().fieldNames().forEachRemaining(keys::add); return keys; }
        String text(String key) { return data().path(key).asText(); }
    }
    record Route(HttpMethod method, String path) { }

    @BeforeEach void clean() {
        for (String table : List.of("admin_totp", "admin_recovery_code", "user_role", "refresh_token", "login_throttle", "feature_record", "users")) jdbc.update("DELETE FROM " + table);
    }

    private Reply call(HttpMethod method, String path, String token, Object body, Cookie cookie) throws Exception {
        var request = request(method, path);
        if (token != null) request.header("Authorization", "Bearer " + token);
        if (cookie != null) request.cookie(cookie);
        if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body));
        var response = mvc.perform(request).andReturn().getResponse();
        String text = response.getContentAsString(StandardCharsets.UTF_8);
        return new Reply(response.getStatus(), text.isEmpty() ? mapper.createObjectNode() : mapper.readTree(text), response.getCookie(COOKIE));
    }
    private int status(HttpMethod method, String path, String token) throws Exception {
        return call(method, path, token, method == HttpMethod.GET ? null : Map.of(), null).status();
    }
    private Reply login(UserEntity user, String password, Cookie device) throws Exception {
        return call(HttpMethod.POST, "/api/auth/login", null, Map.of("email", user.getEmail(), "password", password), device);
    }
    private Reply refresh(String token) throws Exception { return call(HttpMethod.POST, "/api/auth/refresh", null, Map.of("refreshToken", token), null); }

    private UserEntity member() throws Exception {
        String email = UUID.randomUUID() + "@example.test";
        assertEquals(201, call(HttpMethod.POST, "/api/auth/signup", null, Map.of("email", email, "nickname", "홍길동", "password", PASSWORD, "agreeTerms", true, "agreePrivacy", true), null).status());
        return users.findByEmail(email).orElseThrow();
    }
    private UserEntity promoted(UserEntity user) {
        jdbc.update("UPDATE users SET role='ADMIN' WHERE id=?", user.getId());
        return users.findById(user.getId()).orElseThrow();
    }
    private UserEntity admin() throws Exception { return promoted(member()); }
    private static long ago(Duration age) { return Instant.now().minus(age).getEpochSecond(); }
    /** 코드를 a2에 확인한 로그인. */
    private TokenPairResponse session(UserEntity user, Long a2) { return auth.startSession(user, UUID.randomUUID().toString(), a2).getKey(); }
    private Long a2(String token) { var value = jwt.parse(token).get("a2", Number.class); return value == null ? null : value.longValue(); }
    private Map<String, Object> stored(String refreshToken) { return jdbc.queryForMap("SELECT device_id, rev_utc FROM refresh_token WHERE tok_hash=?", TokenHashSupporter.sha256Hex(refreshToken)); }

    // --- 로그인 ---

    @Test void adminPasswordAloneGetsNoToken() throws Exception {
        var admin = admin();
        assertEquals(401, login(admin, "wrong-pass-1", null).status());

        var first = login(admin, PASSWORD, null);
        twoFactor.savePending(admin.getId(), new byte[]{1});
        var pending = login(admin, PASSWORD, null);
        twoFactor.register(admin.getId(), 1);
        var registered = login(admin, PASSWORD, null);

        assertEquals("setup", first.text("twoFactor"));
        assertEquals("setup", pending.text("twoFactor"), "코드를 확인하기 전에는 등록이 아니다");
        assertEquals("code", registered.text("twoFactor"));
        for (var reply : List.of(first, pending, registered)) {
            assertEquals(200, reply.status());
            assertEquals(List.of("twoFactor", "challenge"), reply.keys());
            assertNull(reply.cookie(), "기기 표시도 코드가 맞은 뒤에 준다");
        }
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM refresh_token", Integer.class));
        assertNull(jdbc.queryForMap("SELECT last_login_utc FROM users WHERE id=?", admin.getId()).get("last_login_utc"), "비밀번호만 맞은 것은 로그인이 아니다");
    }

    @Test void theChallengeCarriesTheAccountAndDeviceForTenMinutes() throws Exception {
        var user = member();
        var device = login(user, PASSWORD, null).cookie();
        var admin = promoted(user);

        Claims claims = jwt.parse(login(admin, PASSWORD, device).text("challenge"));

        assertEquals("2fa", claims.get("typ"));
        assertEquals(admin.getId(), claims.getSubject());
        assertEquals(admin.getAuthVersion(), claims.get("av", Number.class).longValue());
        assertEquals(jwt.parse(device.getValue()).getId(), claims.getId(), "쓰던 기기의 표시를 이어 쓴다");
        assertEquals(600_000, claims.getExpiration().getTime() - claims.getIssuedAt().getTime());
    }

    /** 비밀번호가 맞으면 로그인 실패 횟수는 지금처럼 지워진다. */
    @Test void theRightPasswordStillResetsTheLoginCount() throws Exception {
        var admin = admin();
        for (int round = 0; round < 2; round++) {
            for (int i = 0; i < 4; i++) assertEquals(401, login(admin, "wrong-pass-1", null).status());
            assertEquals(200, login(admin, PASSWORD, null).status());
        }
    }

    @Test void aSuspendedAdminGetsNoChallenge() throws Exception {
        var admin = admin();
        jdbc.update("UPDATE users SET st='SUSPENDED' WHERE id=?", admin.getId());
        var reply = login(admin, PASSWORD, null);
        assertEquals(403, reply.status());
        assertTrue(reply.data().isNull());
    }

    @Test void challengeOpensNothing() throws Exception {
        var admin = admin();
        String challenge = login(admin, PASSWORD, null).text("challenge");
        for (String path : List.of("/api/user/profile", "/api/admin/stats", "/api/admin/2fa")) assertEquals(401, status(HttpMethod.GET, path, challenge), path);
        assertEquals(401, refresh(challenge).status());
        String next = login(admin, PASSWORD, new Cookie(COOKIE, challenge)).text("challenge");
        assertNotEquals(jwt.parse(challenge).getId(), jwt.parse(next).getId(), "확인표는 기기 표시로도 쓰지 못한다");
    }

    /** 로그인의 둘째 단계 세 곳만 토큰 없이 부를 수 있다. 확인표를 거절하는 401과 섞이지 않게 필터의 문구로 가른다. */
    @Test void onlyTheThreeLoginStepsArePublic() throws Exception {
        String closed = ErrorCode.TOKEN_INVALID.defaultMessage();
        for (String step : List.of("setup", "confirm", "verify")) {
            assertNotEquals(closed, call(HttpMethod.POST, "/api/auth/2fa/" + step, null, Map.of(), null).body().path("message").asText(), step);
        }
        for (String path : List.of("/api/auth/2fa", "/api/auth/2fa/other", "/api/auth/2fa/verify/more")) {
            var reply = call(HttpMethod.POST, path, null, Map.of(), null);
            assertEquals(401, reply.status(), path);
            assertEquals(closed, reply.body().path("message").asText(), path);
        }
    }

    @Test void ordinaryLoginIsUnchanged() throws Exception {
        var user = member();
        var reply = login(user, PASSWORD, null);

        assertEquals(200, reply.status());
        assertEquals("로그인되었습니다.", reply.body().path("message").asText());
        assertEquals(List.of("userId", "email", "nickname", "role", "accessToken", "refreshToken"), reply.keys());
        assertNotNull(reply.cookie());
        var renewed = refresh(reply.text("refreshToken"));
        assertEquals(200, renewed.status());
        for (var pair : List.of(reply, renewed)) {
            assertEquals(Set.of("sub", "iss", "email", "role", "av", "typ", "iat", "exp"), jwt.parse(pair.text("accessToken")).keySet());
            assertEquals(Set.of("jti", "sub", "iss", "av", "typ", "iat", "exp"), jwt.parse(pair.text("refreshToken")).keySet());
        }
        assertEquals(200, status(HttpMethod.GET, "/api/user/profile", renewed.text("accessToken")));
        var changed = call(HttpMethod.PUT, "/api/user/password", renewed.text("accessToken"), Map.of("currentPassword", PASSWORD, "newPassword", NEXT), null);
        assertEquals(200, changed.status());
        assertNull(a2(changed.text("accessToken")));
    }

    // --- 확인 시각 a2 ---

    @Test void refreshKeepsTheCheckTime() throws Exception {
        long checked = ago(CHECKED.plusHours(1));
        var pair = session(admin(), checked);

        var renewed = refresh(pair.refreshToken());

        assertEquals(200, renewed.status(), "8시간이 지나도 일반 화면은 이어진다");
        String access = renewed.text("accessToken"), next = renewed.text("refreshToken");
        assertEquals(checked, a2(access));
        assertEquals(checked, a2(next));
        assertEquals(stored(next).get("device_id"), jwt.parse(access).get("sid"));
        assertEquals(200, status(HttpMethod.GET, "/api/user/profile", access));
        assertEquals(428, status(HttpMethod.GET, "/api/admin/stats", access));
        assertEquals(next, refresh(pair.refreshToken()).text("refreshToken"), "답을 못 받은 창의 유예도 그대로다");
    }

    /** 기능을 켜기 전에 로그인한 관리자의 창. */
    @Test void adminRefreshWithoutA2IsRejectedAndNotConsumed() throws Exception {
        var user = member();
        String before = login(user, PASSWORD, null).text("refreshToken");
        promoted(user);

        var reply = refresh(before);

        assertEquals(401, reply.status());
        assertTrue(reply.data().isNull());
        assertNull(stored(before).get("rev_utc"));
    }

    @Test void adminTokenWithoutA2IsUnauthenticated() throws Exception {
        var admin = admin();
        String access = jwt.createAccessToken(admin.getId(), admin.getEmail(), "ADMIN", admin.getAuthVersion());
        for (String path : List.of("/api/user/profile", "/api/admin/stats", "/api/admin/2fa")) assertEquals(401, status(HttpMethod.GET, path, access), path);
        assertEquals(401, call(HttpMethod.PUT, "/api/user/password", access, Map.of("currentPassword", PASSWORD, "newPassword", NEXT), null).status());
    }

    @Test void passwordChangeKeepsA2() throws Exception {
        long checked = ago(CHECKED.plusHours(1));
        var pair = session(admin(), checked);

        var changed = call(HttpMethod.PUT, "/api/user/password", pair.accessToken(), Map.of("currentPassword", PASSWORD, "newPassword", NEXT), null);

        assertEquals(200, changed.status(), changed.body().toString());
        String access = changed.text("accessToken"), next = changed.text("refreshToken");
        assertEquals(checked, a2(access));
        assertEquals(checked, a2(next));
        assertEquals(stored(next).get("device_id"), jwt.parse(access).get("sid"));
        assertEquals(200, status(HttpMethod.GET, "/api/user/profile", access));
        assertEquals(428, status(HttpMethod.GET, "/api/admin/stats", access));
        assertEquals(401, status(HttpMethod.GET, "/api/user/profile", pair.accessToken()));
    }

    /** ApiException으로 거절하면 noRollbackFor가 비밀번호만 바뀐 채 커밋한다. */
    @Test void aSessionWithoutACheckIsNeverStartedForAnAdmin() throws Exception {
        var admin = admin();
        var pair = session(admin, ago(MINUTE));

        assertThrows(IllegalStateException.class, () -> settings.password(admin.getId(), Map.of("currentPassword", PASSWORD, "newPassword", NEXT), null));

        assertEquals(admin.getPasswordHash(), users.findById(admin.getId()).orElseThrow().getPasswordHash());
        assertNull(stored(pair.refreshToken()).get("rev_utc"));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM refresh_token", Integer.class));
    }

    // --- 관리자 API ---

    /** 컨트롤러에서 뽑아 새 관리자 API도 저절로 걸린다. */
    private List<Route> adminRoutes() {
        var routes = new ArrayList<Route>();
        mappings.getHandlerMethods().keySet().forEach(info -> info.getPatternValues().stream().filter(path -> path.startsWith("/api/admin"))
                .forEach(path -> info.getMethodsCondition().getMethods().forEach(method -> routes.add(new Route(method.asHttpMethod(), path.replaceAll("\\{[^}]+}", "x"))))));
        for (var known : List.of(new Route(HttpMethod.GET, "/api/admin/users"), new Route(HttpMethod.PUT, "/api/admin/users/x/roles"), new Route(HttpMethod.GET, "/api/admin/policy"),
                new Route(HttpMethod.PUT, "/api/admin/moderation/x"), new Route(HttpMethod.POST, "/api/admin/billing/x/refund"))) assertTrue(routes.contains(known), known.toString());
        return routes;
    }
    private static boolean asksForACode(Route route) {
        return route.equals(new Route(HttpMethod.GET, "/api/admin/2fa")) || route.equals(new Route(HttpMethod.POST, "/api/admin/2fa/verify"));
    }
    private static boolean dangerous(Route route) {
        return route.path().startsWith("/api/admin/2fa") || route.path().startsWith("/api/admin/users") && route.method() != HttpMethod.GET;
    }

    @Test void everyAdminRouteNeedsAFreshCheck() throws Exception {
        var admin = admin();
        String old = session(admin, ago(CHECKED.plusHours(1))).accessToken(), later = session(admin, ago(RECENT.plusMinutes(1))).accessToken(), fresh = session(admin, ago(Duration.ZERO)).accessToken();
        String ordinary = login(member(), PASSWORD, null).text("accessToken");
        for (var route : adminRoutes()) {
            assertEquals(403, status(route.method(), route.path(), ordinary), route.toString());
            assertEquals(401, status(route.method(), route.path(), null), route.toString());
            if (asksForACode(route)) continue;
            assertEquals(428, status(route.method(), route.path(), old), route.toString());
            assertEquals(dangerous(route), status(route.method(), route.path(), later) == 428, route.toString());
            assertFalse(Set.of(401, 403, 428).contains(status(route.method(), route.path(), fresh)), route.toString());
        }
        assertEquals(200, status(HttpMethod.GET, "/api/user/profile", old));
        assertEquals("코드를 한 번 더 확인해 주세요", call(HttpMethod.GET, "/api/admin/stats", old, null, null).body().path("message").asText());
    }

    /** 컨트롤러가 없는 경로와 메서드도 닫혀 있다. 확인을 받는 두 요청만 오래된 확인으로 부를 수 있다. */
    @Test void theRulesCoverRoutesThatDoNotExistYet() throws Exception {
        var admin = admin();
        String old = session(admin, ago(CHECKED.plusHours(1))).accessToken(), later = session(admin, ago(RECENT.plusMinutes(1))).accessToken();
        String ordinary = login(member(), PASSWORD, null).text("accessToken");
        for (var route : List.of(new Route(HttpMethod.GET, "/api/admin/2fa"), new Route(HttpMethod.POST, "/api/admin/2fa/verify"))) {
            assertFalse(Set.of(401, 403, 428).contains(status(route.method(), route.path(), old)), route.toString());
            assertEquals(403, status(route.method(), route.path(), ordinary), route.toString());
        }
        for (var route : List.of(new Route(HttpMethod.POST, "/api/admin/2fa/setup"), new Route(HttpMethod.POST, "/api/admin/2fa/confirm"), new Route(HttpMethod.POST, "/api/admin/2fa/recovery-codes"),
                new Route(HttpMethod.GET, "/api/admin/2fa/verify"), new Route(HttpMethod.POST, "/api/admin/2fa"),
                new Route(HttpMethod.PATCH, "/api/admin/users/x"), new Route(HttpMethod.POST, "/api/admin/users/x/2fa-reset"))) {
            assertEquals(428, status(route.method(), route.path(), later), route.toString());
        }
        assertEquals(428, status(HttpMethod.GET, "/api/admin/not-made-yet", old));
    }

    @Test void theCheckLastsEightHoursAndTenMinutes() throws Exception {
        var admin = admin();
        String nearlyOld = session(admin, ago(CHECKED.minus(MINUTE))).accessToken(), old = session(admin, ago(CHECKED)).accessToken();
        assertEquals(200, status(HttpMethod.GET, "/api/admin/stats", nearlyOld));
        assertEquals(428, status(HttpMethod.GET, "/api/admin/stats", old));
        String nearlyLater = session(admin, ago(RECENT.minus(MINUTE))).accessToken(), later = session(admin, ago(RECENT)).accessToken();
        assertEquals(404, status(HttpMethod.POST, "/api/admin/users/x/force-logout", nearlyLater));
        assertEquals(428, status(HttpMethod.POST, "/api/admin/users/x/force-logout", later));
    }
}
