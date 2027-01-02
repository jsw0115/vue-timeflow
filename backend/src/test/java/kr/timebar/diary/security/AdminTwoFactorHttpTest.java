// 관리자 로그인의 확인표와 코드 확인, 토큰에 싣는 확인 시각(a2), 관리자 API의 428, 인증 앱 등록·바꾸기·초기화를 실제 보안 필터·SQL 트랜잭션으로 검증한다(DEC-154·155).
package kr.timebar.diary.security;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import jakarta.servlet.http.Cookie;
import kr.timebar.diary.TimebarDiaryApplication;
import kr.timebar.diary.auth.AdminTwoFactorStore;
import kr.timebar.diary.auth.AuthService;
import kr.timebar.diary.auth.Totp;
import kr.timebar.diary.auth.TwoFactorSecrets;
import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.auth.UserRole;
import kr.timebar.diary.auth.UserStatus;
import kr.timebar.diary.auth.dto.TokenPairResponse;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.TokenHashSupporter;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.operations.LiveLogin;
import kr.timebar.diary.operations.SettingsService;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.core.LogEvent;
import org.apache.logging.log4j.core.LoggerContext;
import org.apache.logging.log4j.core.appender.AbstractAppender;
import org.apache.logging.log4j.core.config.Property;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.MockMvcPrint;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.RequestBuilder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

@SpringBootTest(classes = TimebarDiaryApplication.class, properties = {
        "spring.config.location=optional:classpath:/admin-two-factor-isolation-test.yml",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.url=jdbc:h2:mem:admin_two_factor;MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        // MySQL의 기본 격리 수준. H2 기본값으로는 잠그기 전에 읽어 옛 시점에 묶이는 문제가 드러나지 않는다(RepeatableReadDataSource)
        "spring.datasource.hikari.transaction-isolation=TRANSACTION_REPEATABLE_READ",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.jpa.open-in-view=false",
        "spring.jpa.properties.hibernate.jdbc.time_zone=UTC",
        "spring.jpa.defer-datasource-initialization=true",
        "spring.sql.init.mode=always",
        "spring.sql.init.continue-on-error=true",
        "spring.sql.init.schema-locations=classpath:db/workspace/V6__frontend_feature_records.sql,classpath:db/workspace/V9__idempotency_key.sql,"
                + "classpath:db/workspace/V11__group_share_level.sql,classpath:db/workspace/V14__user_roles.sql,classpath:db/workspace/V17__admin_two_factor.sql,classpath:db/workspace/V18__mentor_verification.sql,classpath:db/workspace/V21__mentor_content.sql,classpath:db/workspace/V22__support_screenshot.sql,classpath:db/workspace/V23__login_session.sql,classpath:db/workspace/V24__mentor_temp_hide.sql,classpath:db/workspace/V25__community_sanction.sql,classpath:db/workspace/V26__account_recovery.sql",
        "spring.flyway.enabled=false",
        "app.chat.enabled=false",
        "app.holidays.refresh=false",
        "app.security.jwt.secret=" + AdminTwoFactorHttpTest.JWT_SECRET,
        "app.security.admin-2fa.enabled=true",
        "app.security.admin-2fa.key=" + AdminTwoFactorHttpTest.KEY,
        "management.health.redis.enabled=false"})
@AutoConfigureMockMvc(print = MockMvcPrint.NONE) // 실패할 때 요청 본문(코드·확인표)을 출력에 남기지 않는다
@Timeout(120)
class AdminTwoFactorHttpTest {
    static final String JWT_SECRET = "admin-two-factor-test-secret-at-least-32-bytes", KEY = "fake-test-only-two-factor-key-32-bytes";
    private static final String PASSWORD = "right-pass-1", NEXT = "new-pass-456", COOKIE = "tb_device";
    private static final Map<String, Object> CONFIRM = Map.of("currentPassword", PASSWORD), DELETE = Map.of("status", "DELETED", "currentPassword", PASSWORD);
    private static final Duration MINUTE = Duration.ofMinutes(1), RECENT = Duration.ofMinutes(10), CHECKED = Duration.ofHours(8);

    @Autowired MockMvc mvc;
    @Autowired kr.timebar.diary.auth.SignupLimiter signupLimiter;
    @Autowired kr.timebar.diary.auth.AuthController authController;
    @Autowired ObjectMapper mapper;
    @Autowired JdbcTemplate jdbc;
    @Autowired AuthService auth;
    @Autowired SettingsService settings;
    @Autowired LiveLogin liveLogin;
    @Autowired UserRepository users;
    @Autowired AdminTwoFactorStore twoFactor;
    @Autowired JwtTokenProvider jwt;
    @Autowired FeatureStore features;
    @Autowired PlatformTransactionManager transactions;
    @Autowired @Qualifier("requestMappingHandlerMapping") RequestMappingHandlerMapping mappings;

    record Reply(int status, JsonNode body, Cookie cookie) {
        JsonNode data() { return body.path("data"); }
        List<String> keys() { var keys = new ArrayList<String>(); data().propertyNames().forEach(keys::add); return keys; }
        String text(String key) { return data().path(key).asString(); }
    }
    record Route(HttpMethod method, String path) { }

    @BeforeEach void clean() {
        for (String table : List.of("mentor_report", "mentor_post", "mentor_evidence", "mentor_application", "admin_totp", "admin_recovery_code", "user_role", "refresh_token", "login_session", "account_recovery", "login_throttle", "support_screenshot", "feature_record", "users")) jdbc.update("DELETE FROM " + table);
    }

    private Reply call(HttpMethod method, String path, String token, Object body, Cookie cookie) throws Exception {
        var request = request(method, path);
        if (token != null) request.header("Authorization", "Bearer " + token);
        if (cookie != null) request.cookie(cookie);
        if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body));
        return perform(request);
    }
    private Reply perform(RequestBuilder request) throws Exception {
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
        // 한 시험에서 20번 넘게 가입한다
        ReflectionTestUtils.setField(signupLimiter, "tries", new java.util.HashMap<>());
        ReflectionTestUtils.setField(ReflectionTestUtils.getField(authController, "loginFailures"), "tries", new java.util.HashMap<>());
        assertEquals(201, call(HttpMethod.POST, "/api/auth/signup", null, Map.of("email", email, "nickname", "홍길동", "password", PASSWORD, "agreeTerms", true, "agreePrivacy", true, "over14", true), null).status());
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

    private static final String CHALLENGE_ENDED = "로그인을 이어갈 수 없어요. 비밀번호부터 다시 입력해 주세요.",
            WRONG_CODE = "코드가 맞지 않아요. 앱에 보이는 코드를 다시 입력해 주세요. 계속 맞지 않으면 휴대폰의 시각이 자동으로 맞춰져 있는지 확인해 주세요.",
            WRONG_RECOVERY = "복구 코드가 맞지 않아요. 이미 쓴 코드인지 확인해 주세요.",
            USED_CODE = "이미 쓴 코드예요. 앱의 숫자가 바뀌면 새 코드를 입력해 주세요.",
            LOCKED = "코드를 여러 번 틀려 15분 동안 막았어요. 복구 코드는 쓸 수 있어요", CONFIRM_LOCKED = "코드를 여러 번 틀려 잠시 막았어요. 15분 뒤에 다시 시도해 주세요.",
            UNREADABLE = "인증 앱 코드를 확인할 수 없는 상태예요. 복구 코드로 들어와 인증 앱을 다시 등록해 주세요.",
            ALREADY = "이미 인증 앱을 등록했어요. 앱에 보이는 코드로 로그인해 주세요.", RESTART = "등록을 처음부터 다시 시작해 주세요.";
    private static final TwoFactorSecrets SECRETS = new TwoFactorSecrets(KEY);

    private Reply post(String path, String token, Object body) throws Exception { return call(HttpMethod.POST, path, token, body, null); }
    private static void refused(int status, String message, Reply reply) {
        assertEquals(status, reply.status(), reply.body().path("message").asString()); // 본문 전체는 남기지 않는다(토큰·복구 코드)
        assertEquals(message, reply.body().path("message").asString());
        assertTrue(reply.data().isNull(), "거절한 답에는 아무것도 없다");
        assertNull(reply.cookie());
    }
    private static Reply ok(Reply reply) { assertEquals(200, reply.status(), reply.body().toString()); return reply; }

    /** 인증 앱을 등록한 관리자. codes는 복구 코드다. */
    record Enrolled(UserEntity user, List<String> codes) { String id() { return user.getId(); } }
    private Enrolled enrolled() throws Exception {
        var user = admin();
        var codes = TwoFactorSecrets.newRecoveryCodes();
        twoFactor.savePending(user.getId(), SECRETS.encrypt(TwoFactorSecrets.newSecret()));
        twoFactor.register(user.getId(), 0);
        twoFactor.replaceRecoveryCodes(user.getId(), codes);
        return new Enrolled(user, codes);
    }
    private String challenge(UserEntity user) throws Exception { return ok(login(user, PASSWORD, null)).text("challenge"); }
    private static long step() { return Instant.now().getEpochSecond() / 30; }
    /** 등록한 앱에 지금 보이는 코드. */
    private String appCode(String user) { return Totp.code(SECRETS.decrypt(twoFactor.secret(user).orElseThrow()), step()); }
    /** 이미 쓴 칸을 지워, 30초를 기다리지 않고 다시 통하는 코드. */
    private String freshCode(String user) {
        jdbc.update("UPDATE admin_totp SET last_step=0 WHERE user_id=?", user);
        return appCode(user);
    }
    /** 등록을 시작하고 아직 확인하지 않은 앱에 보이는 코드. */
    private String newAppCode(String user) { return Totp.code(SECRETS.decrypt(twoFactor.pending(user).orElseThrow()), step()); }
    private String wrongCode(String user) {
        var near = new HashSet<String>();
        for (var stored : List.of(twoFactor.secret(user), twoFactor.pending(user))) stored.map(SECRETS::decrypt).ifPresent(secret -> { for (long at = step() - 2; at <= step() + 2; at++) near.add(Totp.code(secret, at)); });
        for (int code = 0; ; code++) if (!near.contains("%06d".formatted(code))) return "%06d".formatted(code);
    }
    /** 로그인 단계에서 틀린 횟수. */
    private int failures(String user) { return failures("ADMIN_2FA", user); }
    private int failures(String type, String user) {
        return jdbc.queryForList("SELECT fail_cnt FROM login_throttle WHERE key_type=? AND key_val=?", Integer.class, type, user).stream().findFirst().orElse(0);
    }
    private boolean shownLocked(String access) throws Exception { return ok(call(HttpMethod.GET, "/api/admin/2fa", access, null, null)).data().path("locked").asBoolean(); }
    private List<Map<String, Object>> audits(String action) {
        return features.all(FeatureStore.SYSTEM, FeatureType.AUDIT).stream().map(FeatureStore::payload).filter(row -> action.equals(row.get("action"))).toList();
    }
    private int liveTokens(String user) { return jdbc.queryForObject("SELECT COUNT(*) FROM refresh_token WHERE user_id=? AND rev_utc IS NULL", Integer.class, user); }
    private void assertCheckedNow(long before, String access, String refresh) {
        long checked = a2(access);
        assertTrue(checked >= before && checked <= Instant.now().getEpochSecond(), "확인 시각은 코드가 맞은 때다");
        assertEquals(checked, a2(refresh));
        assertEquals(stored(refresh).get("device_id"), jwt.parse(access).get("sid"));
    }
    /** change를 한 다른 요청이 커밋하기 전에 request를 시작하고 그 답을 돌려준다. */
    private Reply overlapped(Runnable change, Callable<Reply> request) throws Exception {
        return overlapped(change, List.of(request)).get(0);
    }
    /** change의 잠금을 쥔 채 요청들을 보내 모두 기다리게 한 뒤 커밋한다. */
    private List<Reply> overlapped(Runnable change, List<Callable<Reply>> requests) throws Exception {
        var pool = Executors.newFixedThreadPool(requests.size());
        try {
            List<Future<Reply>> running = new TransactionTemplate(transactions).execute(status -> {
                change.run();
                var started = requests.stream().map(request -> pool.submit(request)).toList();
                try { Thread.sleep(500); } catch (InterruptedException e) { throw new IllegalStateException(e); }
                assertTrue(started.stream().noneMatch(Future::isDone), "앞 요청이 커밋하기 전에 끝나면 겹친 것이 아니다");
                return started;
            });
            var replies = new ArrayList<Reply>();
            for (var reply : running) replies.add(reply.get(20, TimeUnit.SECONDS));
            return replies;
        } finally { pool.shutdownNow(); }
    }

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
            assertNotEquals(closed, call(HttpMethod.POST, "/api/auth/2fa/" + step, null, Map.of(), null).body().path("message").asString(), step);
        }
        for (String path : List.of("/api/auth/2fa", "/api/auth/2fa/other", "/api/auth/2fa/verify/more")) {
            var reply = call(HttpMethod.POST, path, null, Map.of(), null);
            assertEquals(401, reply.status(), path);
            assertEquals(closed, reply.body().path("message").asString(), path);
        }
    }

    @Test void ordinaryLoginIsUnchanged() throws Exception {
        var user = member();
        var reply = login(user, PASSWORD, null);

        assertEquals(200, reply.status());
        assertEquals("로그인되었습니다.", reply.body().path("message").asString());
        assertEquals(List.of("userId", "email", "nickname", "role", "accessToken", "refreshToken"), reply.keys());
        assertNotNull(reply.cookie());
        var renewed = refresh(reply.text("refreshToken"));
        assertEquals(200, renewed.status());
        for (var pair : List.of(reply, renewed)) {
            assertEquals(Set.of("sub", "iss", "email", "role", "av", "typ", "sid", "iat", "exp"), jwt.parse(pair.text("accessToken")).keySet());
            assertEquals(stored(pair.text("refreshToken")).get("device_id"), jwt.parse(pair.text("accessToken")).get("sid"));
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
        var admin = enrolled();
        var pair = session(admin.user(), checked);

        var changed = call(HttpMethod.PUT, "/api/user/password", pair.accessToken(), Map.of("currentPassword", PASSWORD, "newPassword", NEXT, "code", appCode(admin.id())), null);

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
        var admin = enrolled();
        var pair = session(admin.user(), ago(MINUTE));
        var body = Map.<String, Object>of("currentPassword", PASSWORD, "newPassword", NEXT, "code", appCode(admin.id()));

        assertThrows(IllegalStateException.class, () -> settings.password(admin.id(), body, null, 0, null));

        assertEquals(admin.user().getPasswordHash(), users.findById(admin.id()).orElseThrow().getPasswordHash());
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
        assertEquals("코드를 한 번 더 확인해 주세요", call(HttpMethod.GET, "/api/admin/stats", old, null, null).body().path("message").asString());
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

    // --- 등록과 코드 확인(로그인) ---

    @Test void registrationIssuesTokens() throws Exception {
        var admin = admin();
        String challenge = challenge(admin);

        var setup = ok(post("/api/auth/2fa/setup", null, Map.of("challenge", challenge)));

        String key = Totp.base32(SECRETS.decrypt(twoFactor.pending(admin.getId()).orElseThrow()));
        assertEquals(List.of("key", "otpauthUri"), setup.keys());
        assertEquals(key, setup.text("key"));
        assertEquals("otpauth://totp/Timebar%20Diary:" + admin.getEmail().replace("@", "%40") + "?secret=" + key + "&issuer=Timebar%20Diary&algorithm=SHA1&digits=6&period=30", setup.text("otpauthUri"));
        refused(400, WRONG_CODE, post("/api/auth/2fa/confirm", null, Map.of("challenge", challenge, "code", wrongCode(admin.getId()))));
        assertFalse(twoFactor.registered(admin.getId()), "코드를 확인하기 전에는 등록이 아니다");
        assertEquals(0, liveTokens(admin.getId()));

        long before = ago(Duration.ZERO);
        var done = ok(post("/api/auth/2fa/confirm", null, Map.of("challenge", challenge, "code", newAppCode(admin.getId()))));

        assertEquals(List.of("userId", "email", "nickname", "role", "accessToken", "refreshToken", "recoveryCodes"), done.keys());
        assertEquals(admin.getId(), done.text("userId"));
        assertEquals("ADMIN", done.text("role"));
        assertEquals(10, done.data().path("recoveryCodes").size());
        assertCheckedNow(before, done.text("accessToken"), done.text("refreshToken"));
        assertEquals(jwt.parse(challenge).getId(), jwt.parse(done.cookie().getValue()).getId(), "기기 표시는 확인표의 기기 것이다");
        assertNotNull(jdbc.queryForMap("SELECT last_login_utc FROM users WHERE id=?", admin.getId()).get("last_login_utc"));
        assertEquals(200, status(HttpMethod.GET, "/api/admin/stats", done.text("accessToken")));
        assertEquals(404, status(HttpMethod.POST, "/api/admin/users/x/force-logout", done.text("accessToken")));
        assertEquals("code", login(admin, PASSWORD, null).text("twoFactor"));
        assertEquals(0, failures(admin.getId()));
        assertEquals(List.of(Map.of("action", "TWO_FACTOR_REGISTER", "actor", admin.getId(), "target", admin.getId(), "detail", Map.of())), audits("TWO_FACTOR_REGISTER"));
        ok(post("/api/auth/2fa/verify", null, Map.of("challenge", challenge(admin), "recoveryCode", done.data().path("recoveryCodes").path(3).asString())));
    }

    @Test void loginCodeIssuesTokens() throws Exception {
        var admin = enrolled();
        String challenge = challenge(admin.user());
        for (int i = 0; i < 2; i++) refused(400, WRONG_CODE, post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "code", wrongCode(admin.id()))));

        long before = ago(Duration.ZERO);
        String code = appCode(admin.id());
        var done = ok(post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "code", code.substring(0, 3) + " " + code.substring(3))));

        assertEquals(List.of("userId", "email", "nickname", "role", "accessToken", "refreshToken", "failedBefore", "recoveryLeft"), done.keys());
        assertEquals(2, done.data().path("failedBefore").asInt());
        assertEquals(10, done.data().path("recoveryLeft").asInt());
        assertCheckedNow(before, done.text("accessToken"), done.text("refreshToken"));
        assertEquals(jwt.parse(challenge).getId(), jwt.parse(done.cookie().getValue()).getId());
        assertNotNull(jdbc.queryForMap("SELECT last_login_utc FROM users WHERE id=?", admin.id()).get("last_login_utc"));
        assertEquals(0, ok(post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "code", freshCode(admin.id())))).data().path("failedBefore").asInt());
        assertEquals(Map.of("method", "APP"), audits("TWO_FACTOR_VERIFY").get(0).get("detail"));
    }

    /** 기기 표시도 같은 키로 서명돼 90일을 산다. 종류를 보지 않으면 비밀번호 없이 코드 단계로 들어온다. */
    @Test void otherTokensAreNotAChallenge() throws Exception {
        var admin = enrolled();
        String challenge = challenge(admin.user());
        var signed = ok(post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "code", appCode(admin.id()))));
        String expired = Jwts.builder().setId("device").setSubject(admin.id()).claim("typ", "2fa").claim("av", admin.user().getAuthVersion())
                .setExpiration(Date.from(Instant.now().minusSeconds(1))).signWith(Keys.hmacShaKeyFor(JWT_SECRET.getBytes(StandardCharsets.UTF_8))).compact();
        for (String token : List.of(signed.text("accessToken"), signed.text("refreshToken"), signed.cookie().getValue(), expired, challenge + "x", "", "no")) {
            for (String step : List.of("setup", "confirm", "verify")) refused(401, CHALLENGE_ENDED, post("/api/auth/2fa/" + step, null, Map.of("challenge", token, "code", freshCode(admin.id()))));
        }
        refused(401, CHALLENGE_ENDED, post("/api/auth/2fa/verify", null, Map.of("code", appCode(admin.id()))));

        assertEquals(200, call(HttpMethod.PUT, "/api/user/password", signed.text("accessToken"), Map.of("currentPassword", PASSWORD, "newPassword", NEXT, "code", freshCode(admin.id())), null).status());
        refused(401, CHALLENGE_ENDED, post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "code", freshCode(admin.id()))));
        String next = ok(login(admin.user(), NEXT, null)).text("challenge");
        String boss = session(admin(), ago(MINUTE)).accessToken();
        assertEquals(200, call(HttpMethod.PUT, "/api/admin/users/" + admin.id() + "/roles", boss, Map.of("roles", List.of("ADMIN_OPS"), "currentPassword", PASSWORD), null).status());
        refused(401, CHALLENGE_ENDED, post("/api/auth/2fa/verify", null, Map.of("challenge", next, "code", freshCode(admin.id()))));
        assertEquals(0, failures(admin.id()));
    }

    /** 탈퇴 기간이 지나 닫히는 것은 계정 버전을 올리지 않는다. */
    @Test void anAccountClosedAfterThePasswordStepGetsNoTokens() throws Exception {
        var admin = enrolled();
        String challenge = challenge(admin.user());
        jdbc.update("UPDATE users SET wd_req_utc=? WHERE id=?", java.sql.Timestamp.from(Instant.now().minus(Duration.ofDays(40))), admin.id());
        assertEquals(403, post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "code", appCode(admin.id()))).status());
        assertEquals(0, liveTokens(admin.id()));
    }

    @Test void setupOnRegisteredAccountIs409() throws Exception {
        var admin = enrolled();
        String challenge = challenge(admin.user());
        byte[] before = twoFactor.secret(admin.id()).orElseThrow();
        // 관리자 화면에서 앱을 바꾸는 중이어도 로그인 단계의 등록으로는 끝낼 수 없다
        twoFactor.savePending(admin.id(), SECRETS.encrypt(TwoFactorSecrets.newSecret()));
        refused(409, ALREADY, post("/api/auth/2fa/setup", null, Map.of("challenge", challenge)));
        refused(409, ALREADY, post("/api/auth/2fa/confirm", null, Map.of("challenge", challenge, "code", newAppCode(admin.id()))));
        assertArrayEquals(before, twoFactor.secret(admin.id()).orElseThrow());
        assertEquals(0, liveTokens(admin.id()));
    }

    @Test void stepsOutOfOrderAre409() throws Exception {
        var admin = admin();
        String challenge = challenge(admin), access = session(admin, ago(MINUTE)).accessToken();
        refused(409, RESTART, post("/api/auth/2fa/confirm", null, Map.of("challenge", challenge, "code", "000000")));
        refused(409, RESTART, post("/api/admin/2fa/confirm", access, Map.of("code", "000000")));
        for (var body : List.of(Map.of("challenge", challenge, "code", "000000"), Map.of("challenge", challenge, "recoveryCode", "A"))) assertEquals(409, post("/api/auth/2fa/verify", null, body).status());
        assertEquals(409, post("/api/admin/2fa/recovery-codes", access, Map.of("password", PASSWORD)).status(), "등록하지 않은 계정에 복구 코드를 만들지 않는다");
        assertEquals(0, twoFactor.recoveryLeft(admin.getId()));
        assertEquals(0, failures(admin.getId()));
        // 등록하는 도중에 키가 바뀌면 처음부터 다시 한다. 아직 복구 코드가 없어 503 안내는 맞지 않는다
        twoFactor.savePending(admin.getId(), new byte[]{1, 2, 3});
        var warned = warnings(() -> refused(409, RESTART, post("/api/auth/2fa/confirm", null, Map.of("challenge", challenge, "code", "000000"))));
        assertEquals(List.of(UNREADABLE_LOG + admin.getId()), warned);
    }

    // --- 틀린 코드와 한 번만 쓰기 ---

    @Test void sameCodeWorksOnceAndIsNotCounted() throws Exception {
        var admin = enrolled();
        String challenge = challenge(admin.user()), code = appCode(admin.id());
        String access = ok(post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "code", code))).text("accessToken");
        refused(400, USED_CODE, post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "code", code)));
        refused(400, USED_CODE, post("/api/admin/2fa/verify", access, Map.of("code", code)));
        assertEquals(0, failures(admin.id()));
        assertEquals(1, liveTokens(admin.id()));
    }

    @Test void exactlyOneKindOfCodeIsNeeded() throws Exception {
        var admin = enrolled();
        String challenge = challenge(admin.user()), access = session(admin.user(), ago(MINUTE)).accessToken(), code = appCode(admin.id()), recovery = admin.codes().get(0);
        for (var codes : List.of(Map.<String, String>of(), Map.of("code", " "), Map.of("code", code, "recoveryCode", recovery))) {
            var body = new java.util.HashMap<String, String>(codes);
            assertEquals(400, post("/api/admin/2fa/verify", access, body).status());
            body.put("challenge", challenge);
            assertEquals(400, post("/api/auth/2fa/verify", null, body).status());
        }
        assertEquals(0, failures(admin.id()));
        assertEquals(10, twoFactor.recoveryLeft(admin.id()));
        ok(post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "code", code)));
    }

    @Test void wrongCodeFiveTimesLocks() throws Exception {
        var admin = enrolled(); var other = enrolled();
        String challenge = challenge(admin.user());
        var window = session(admin.user(), ago(MINUTE));
        assertEquals(200, post("/api/admin/2fa/setup", window.accessToken(), Map.of("password", PASSWORD)).status());
        String wrong = wrongCode(admin.id());
        for (int i = 0; i < 2; i++) refused(400, WRONG_CODE, post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "code", wrong)));
        for (int i = 0; i < 2; i++) refused(400, WRONG_RECOVERY, post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "recoveryCode", other.codes().get(0))));
        assertEquals(List.of(), audits("TWO_FACTOR_LOCK"));
        refused(400, WRONG_CODE, post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "code", wrong)));

        refused(403, LOCKED, post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "code", appCode(admin.id()))));
        refused(403, LOCKED, post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "code", wrong)));
        refused(403, LOCKED, post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "recoveryCode", other.codes().get(0))));
        assertEquals(5, failures(admin.id()), "잠긴 동안은 횟수를 더하지 않는다");
        assertEquals(List.of(Map.of("action", "TWO_FACTOR_LOCK", "actor", admin.id(), "target", admin.id(), "detail", Map.of())), audits("TWO_FACTOR_LOCK"));
        assertEquals(10, twoFactor.recoveryLeft(admin.id()));

        assertEquals(200, status(HttpMethod.GET, "/api/admin/stats", window.accessToken()), "이미 로그인한 창은 그대로다");
        assertEquals(200, refresh(window.refreshToken()).status());
        ok(post("/api/auth/2fa/verify", null, Map.of("challenge", challenge(other.user()), "code", appCode(other.id()))));

        jdbc.update("UPDATE login_throttle SET lock_utc='2000-01-01 00:00:00' WHERE key_type='ADMIN_2FA'");
        refused(400, WRONG_CODE, post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "code", wrong)));
        assertEquals(1, audits("TWO_FACTOR_LOCK").size(), "다시 잠겨도 감사는 5번째에만 남긴다");
        jdbc.update("UPDATE login_throttle SET lock_utc='2000-01-01 00:00:00' WHERE key_type='ADMIN_2FA'");
        assertEquals(6, ok(post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "code", appCode(admin.id())))).data().path("failedBefore").asInt());
        assertEquals(0, failures(admin.id()));
    }

    /** 로그인의 코드 단계와 로그인한 뒤의 확인은 따로 센다. */
    @Test void theLoginStepAndTheAdminScreenAreCountedApart() throws Exception {
        var admin = enrolled();
        String challenge = challenge(admin.user()), wrong = wrongCode(admin.id());
        String access = session(admin.user(), ago(MINUTE)).accessToken();
        ok(post("/api/admin/2fa/setup", access, Map.of("password", PASSWORD)));

        for (int i = 0; i < 5; i++) refused(400, WRONG_CODE, post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "code", wrong)));
        assertFalse(shownLocked(access), "관리자 화면은 자기 제한만 보인다");
        access = ok(post("/api/admin/2fa/verify", access, Map.of("code", appCode(admin.id())))).text("accessToken");
        assertEquals(List.of(5, 0), List.of(failures(admin.id()), failures("CODE_CHECK", admin.id())));

        wrong = wrongCode(admin.id());
        for (int i = 0; i < 3; i++) refused(400, WRONG_CODE, post("/api/admin/2fa/verify", access, Map.of("code", wrong)));
        for (int i = 0; i < 2; i++) refused(400, WRONG_CODE, post("/api/admin/2fa/confirm", access, Map.of("code", wrong)));
        assertTrue(shownLocked(access));
        refused(403, LOCKED, post("/api/admin/2fa/verify", access, Map.of("code", freshCode(admin.id()))));
        refused(403, CONFIRM_LOCKED, post("/api/admin/2fa/confirm", access, Map.of("code", newAppCode(admin.id()))));
        assertEquals(2, audits("TWO_FACTOR_LOCK").size());
        jdbc.update("UPDATE login_throttle SET lock_utc=NULL, fail_cnt=0 WHERE key_type='ADMIN_2FA'");
        ok(post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "code", freshCode(admin.id()))));
        assertEquals(List.of(0, 5), List.of(failures(admin.id()), failures("CODE_CHECK", admin.id())));
    }

    /** 잠긴 동안에도 맞는 복구 코드는 통하고 그 제한만 푼다. */
    @Test void aRecoveryCodeWorksWhileLockedAndUnlocksOnlyThatLimit() throws Exception {
        var admin = enrolled();
        String challenge = challenge(admin.user());
        String access = session(admin.user(), ago(MINUTE)).accessToken();
        for (int i = 0; i < 5; i++) {
            refused(400, WRONG_CODE, post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "code", wrongCode(admin.id()))));
            refused(400, WRONG_CODE, post("/api/admin/2fa/verify", access, Map.of("code", wrongCode(admin.id()))));
        }

        assertEquals(5, ok(post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "recoveryCode", admin.codes().get(0)))).data().path("failedBefore").asInt());
        assertEquals(List.of(0, 5), List.of(failures(admin.id()), failures("CODE_CHECK", admin.id())));
        refused(403, LOCKED, post("/api/admin/2fa/verify", access, Map.of("recoveryCode", admin.codes().get(0))));
        access = ok(post("/api/admin/2fa/verify", access, Map.of("recoveryCode", admin.codes().get(1)))).text("accessToken");
        assertFalse(shownLocked(access));
        ok(post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "code", appCode(admin.id()))));
    }

    @Test void recoveryCodeWorksOnce() throws Exception {
        var admin = enrolled();
        String challenge = challenge(admin.user()), code = admin.codes().get(0);
        String typed = " " + code.toLowerCase().replaceAll("(.{4})(?=.)", "$1-") + " ";

        var done = ok(post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "recoveryCode", typed)));

        assertEquals(9, done.data().path("recoveryLeft").asInt());
        assertEquals(Map.of("method", "RECOVERY", "recoveryLeft", 9), audits("TWO_FACTOR_VERIFY").get(0).get("detail"));
        refused(400, WRONG_RECOVERY, post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "recoveryCode", code)));
        assertEquals(1, failures(admin.id()));
        assertEquals(8, ok(post("/api/admin/2fa/verify", done.text("accessToken"), Map.of("recoveryCode", admin.codes().get(1)))).data().path("recoveryLeft").asInt());
    }

    /** 키가 바뀌었거나 저장한 값이 상했다. 짧은 값은 암호 라이브러리가 다른 예외를 낸다. */
    @Test void undecryptableSecretIs503AndRecoveryStillWorks() throws Exception {
        var admin = enrolled();
        String challenge = challenge(admin.user());
        var broken = new ArrayList<>(List.of(new TwoFactorSecrets("another-test-only-key-0123456789abcd").encrypt(TwoFactorSecrets.newSecret())));
        for (int length : new int[]{0, 1, 16, 31, 32}) broken.add(new byte[length]);
        for (byte[] value : broken) {
            jdbc.update("UPDATE admin_totp SET secret_enc=? WHERE user_id=?", value, admin.id());
            var warned = warnings(() -> refused(503, UNREADABLE, post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "code", "000000"))));
            assertEquals(List.of(UNREADABLE_LOG + admin.id()), warned);
            refused(409, ALREADY, post("/api/auth/2fa/setup", null, Map.of("challenge", challenge)));
        }
        assertEquals(0, failures(admin.id()));
        ok(post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "recoveryCode", admin.codes().get(0))));
    }

    // --- 다시 확인(관리자 화면) ---

    @Test void reverifyStaysInTheSameLogin() throws Exception {
        var admin = enrolled();
        var old = session(admin.user(), ago(CHECKED.plusHours(1)));
        assertEquals(428, status(HttpMethod.GET, "/api/admin/stats", old.accessToken()));

        long before = ago(Duration.ZERO);
        var done = ok(post("/api/admin/2fa/verify", old.accessToken(), Map.of("code", appCode(admin.id()))));

        assertEquals(List.of("accessToken", "refreshToken", "failedBefore", "recoveryLeft"), done.keys());
        assertNull(done.cookie());
        assertCheckedNow(before, done.text("accessToken"), done.text("refreshToken"));
        assertEquals(jwt.parse(old.accessToken()).get("sid"), jwt.parse(done.text("accessToken")).get("sid"));
        assertEquals(200, status(HttpMethod.GET, "/api/admin/stats", done.text("accessToken")));
        assertEquals(1, liveTokens(admin.id()));

        assertEquals(200, post("/api/auth/logout", null, Map.of("refreshToken", old.refreshToken())).status());
        assertEquals(401, refresh(done.text("refreshToken")).status());
        assertEquals(401, refresh(old.refreshToken()).status());
    }

    /** 옛 토큰만 가진 사람이 남의 2단계 확인을 얻지 못한다. 옛 토큰으로 관리자를 로그아웃시키지도 못한다. */
    /** 다시 확인은 같은 로그인을 이어 간다. 로그인 시각은 그대로이고 줄도 늘지 않는다. */
    @Test void reverifyKeepsTheSignInTime() throws Exception {
        var admin = enrolled();
        var window = session(admin.user(), ago(MINUTE));
        var old = java.time.LocalDateTime.of(2026, 1, 2, 3, 4, 5);
        jdbc.update("UPDATE login_session SET created_utc=?, last_seen_utc=?", old, old);

        ok(post("/api/admin/2fa/verify", window.accessToken(), Map.of("code", appCode(admin.id()))));

        var row = jdbc.queryForMap("SELECT created_utc, last_seen_utc FROM login_session WHERE user_id=?", admin.id());
        assertEquals(java.sql.Timestamp.valueOf(old), row.get("created_utc"));
        assertNotEquals(row.get("created_utc"), row.get("last_seen_utc"));
    }

    @Test void reverifiedTokenHasNoGrace() throws Exception {
        var admin = enrolled();
        String r0 = session(admin.user(), ago(CHECKED.plusHours(1))).refreshToken();
        var renewed = ok(refresh(r0));
        String r1 = renewed.text("refreshToken");
        var checked = ok(post("/api/admin/2fa/verify", renewed.text("accessToken"), Map.of("code", appCode(admin.id()))));

        for (String old : List.of(r1, r0, r1)) refused(401, ErrorCode.TOKEN_EXPIRED.defaultMessage(), refresh(old));

        var next = ok(refresh(checked.text("refreshToken")));
        assertEquals(a2(checked.text("accessToken")), a2(next.text("accessToken")));
        assertEquals(a2(checked.text("accessToken")), a2(next.text("refreshToken")));
    }

    /** 로그아웃해도 access 토큰은 15분까지 산다. 그 토큰으로 새 로그인을 얻거나 복구 코드를 쓰지 못한다. */
    @Test void aLoggedOutWindowCannotUseTwoFactor() throws Exception {
        var admin = enrolled();
        var window = session(admin.user(), ago(MINUTE));
        ok(post("/api/admin/2fa/setup", window.accessToken(), Map.of("password", PASSWORD)));
        assertEquals(200, post("/api/auth/logout", null, Map.of("refreshToken", window.refreshToken())).status());

        assertEquals(401, post("/api/admin/2fa/verify", window.accessToken(), Map.of("recoveryCode", admin.codes().get(0))).status());
        assertEquals(401, post("/api/admin/2fa/confirm", window.accessToken(), Map.of("code", newAppCode(admin.id()))).status());
        assertEquals(401, post("/api/admin/2fa/recovery-codes", window.accessToken(), Map.of("password", PASSWORD)).status());
        assertEquals(401, post("/api/admin/2fa/setup", window.accessToken(), Map.of("password", PASSWORD)).status());
        assertEquals(10, twoFactor.recoveryLeft(admin.id()));
        assertEquals(0, liveTokens(admin.id()));
        ok(post("/api/auth/2fa/verify", null, Map.of("challenge", challenge(admin.user()), "recoveryCode", admin.codes().get(0))));
    }

    /** 잠금을 기다리는 사이 강제 로그아웃·초기화가 끝나면 그 요청의 토큰은 이미 무효다. 새 로그인도 복구 코드도 남기지 않는다. */
    @Test void aRequestWaitingBehindAForcedLogoutIsRefused() throws Exception {
        for (String path : List.of("verify", "setup", "confirm", "recovery-codes")) {
            var admin = enrolled();
            String access = session(admin.user(), ago(MINUTE)).accessToken();
            ok(post("/api/admin/2fa/setup", access, Map.of("password", PASSWORD)));
            byte[] pending = twoFactor.pending(admin.id()).orElseThrow();
            Map<String, String> body = switch (path) {
                case "verify" -> Map.of("recoveryCode", admin.codes().get(0));
                case "confirm" -> Map.of("code", newAppCode(admin.id()));
                default -> Map.of("password", PASSWORD);
            };
            // 계정 버전만 올린다. refresh 토큰의 폐기에 기대지 않는지 본다
            var reply = overlapped(() -> jdbc.update("UPDATE users SET auth_version=auth_version+1 WHERE id=?", admin.id()), () -> post("/api/admin/2fa/" + path, access, body));
            assertEquals(401, reply.status(), path + reply.body().path("message").asString());
            assertEquals(1, liveTokens(admin.id()), path);
            assertArrayEquals(pending, twoFactor.pending(admin.id()).orElseThrow(), path);
            assertTrue(twoFactor.useRecoveryCode(admin.id(), admin.codes().get(0)), path);
        }
    }

    // --- 앱 바꾸기와 복구 코드 다시 받기 ---

    @Test void replacingTheAppEndsOtherLogins() throws Exception {
        var admin = enrolled();
        var window = session(admin.user(), ago(MINUTE)); var elsewhere = session(admin.user(), ago(MINUTE));
        String challenge = challenge(admin.user());
        refused(400, "비밀번호가 맞지 않아요.", post("/api/admin/2fa/setup", window.accessToken(), Map.of("password", "wrong-pass-1")));
        assertEquals(400, post("/api/admin/2fa/setup", window.accessToken(), Map.of()).status());
        assertTrue(twoFactor.pending(admin.id()).isEmpty());
        assertEquals(List.of("key", "otpauthUri"), ok(post("/api/admin/2fa/setup", window.accessToken(), Map.of("password", PASSWORD))).keys());

        long before = ago(Duration.ZERO);
        var done = ok(post("/api/admin/2fa/confirm", window.accessToken(), Map.of("code", newAppCode(admin.id()))));

        assertEquals(List.of("accessToken", "refreshToken", "recoveryCodes"), done.keys());
        assertCheckedNow(before, done.text("accessToken"), done.text("refreshToken"));
        assertNotNull(done.cookie(), "앞의 기기 표시가 무효라 새로 준다");
        for (var ended : List.of(window, elsewhere)) {
            assertEquals(401, status(HttpMethod.GET, "/api/user/profile", ended.accessToken()));
            assertEquals(401, refresh(ended.refreshToken()).status());
        }
        refused(401, CHALLENGE_ENDED, post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "code", freshCode(admin.id()))));
        assertEquals(200, status(HttpMethod.GET, "/api/admin/stats", done.text("accessToken")));
        assertEquals(1, liveTokens(admin.id()));
        assertEquals(10, twoFactor.recoveryLeft(admin.id()));
        String next = login(admin.user(), PASSWORD, done.cookie()).text("challenge");
        assertEquals(jwt.parse(done.cookie().getValue()).getId(), jwt.parse(next).getId());
        refused(400, WRONG_RECOVERY, post("/api/auth/2fa/verify", null, Map.of("challenge", next, "recoveryCode", admin.codes().get(0))));
        ok(post("/api/auth/2fa/verify", null, Map.of("challenge", next, "recoveryCode", done.data().path("recoveryCodes").path(0).asString())));
        refused(409, RESTART, post("/api/admin/2fa/confirm", done.text("accessToken"), Map.of("code", "000000")));
    }

    @Test void wrongPasswordsForTheAppChangeLockOnlyThat() throws Exception {
        var admin = enrolled();
        String access = session(admin.user(), ago(MINUTE)).accessToken();
        for (int i = 0; i < 5; i++) assertEquals(400, post("/api/admin/2fa/setup", access, Map.of("password", "wrong-pass-1")).status());
        refused(403, "현재 비밀번호를 여러 번 틀려 인증 앱 등록을 잠시 막았어요. 15분 뒤에 다시 시도해 주세요.", post("/api/admin/2fa/setup", access, Map.of("password", PASSWORD)));
        ok(post("/api/admin/2fa/verify", access, Map.of("code", appCode(admin.id()))));
    }

    @Test void oldAppWorksUntilTheNewOneIsConfirmed() throws Exception {
        var admin = enrolled();
        String access = session(admin.user(), ago(MINUTE)).accessToken();
        ok(post("/api/admin/2fa/setup", access, Map.of("password", PASSWORD)));
        String challenge = challenge(admin.user());
        assertEquals(400, post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "code", newAppCode(admin.id()))).status(), "새 앱은 아직 통하지 않는다");
        ok(post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "code", appCode(admin.id()))));
    }

    /** 새 비밀 값이라 옛 앱이 쓴 칸과 견주지 않는다. */
    @Test void newAppCodeWorksInTheSameStep() throws Exception {
        var admin = enrolled();
        String challenge = challenge(admin.user());
        // 옛 앱의 코드를 지금 칸보다 하나 뒤까지 썼다
        String access = ok(post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "code", Totp.code(SECRETS.decrypt(twoFactor.secret(admin.id()).orElseThrow()), step() + 1)))).text("accessToken");
        ok(post("/api/admin/2fa/setup", access, Map.of("password", PASSWORD)));
        String code = newAppCode(admin.id());
        ok(post("/api/admin/2fa/confirm", access, Map.of("code", code)));
        refused(400, USED_CODE, post("/api/auth/2fa/verify", null, Map.of("challenge", challenge(admin.user()), "code", code)));
    }

    @Test void recoveryCodesAreReplacedAsAWhole() throws Exception {
        var admin = enrolled();
        String access = session(admin.user(), ago(MINUTE)).accessToken();
        var overlapping = TwoFactorSecrets.newRecoveryCodes();

        // 겹친 재발급이 만든 코드도 남지 않는다. 잠근 뒤의 값을 봐야 지울 코드가 보인다
        var reply = ok(overlapped(() -> { users.findByIdForUpdate(admin.id()); twoFactor.replaceRecoveryCodes(admin.id(), overlapping); }, () -> post("/api/admin/2fa/recovery-codes", access, Map.of("password", PASSWORD))));

        assertEquals(List.of("recoveryCodes"), reply.keys());
        assertEquals(10, reply.data().path("recoveryCodes").size());
        assertEquals(10, twoFactor.recoveryLeft(admin.id()));
        for (String old : List.of(admin.codes().get(0), overlapping.get(0))) assertFalse(twoFactor.useRecoveryCode(admin.id(), old));
        assertTrue(twoFactor.useRecoveryCode(admin.id(), reply.data().path("recoveryCodes").path(9).asString()));
        assertEquals(1, audits("TWO_FACTOR_RECOVERY_CODES").size());
        assertEquals(Map.of("enabled", true, "locked", false, "recoveryLeft", 9), mapper.convertValue(ok(call(HttpMethod.GET, "/api/admin/2fa", access, null, null)).data(), Map.class));
    }

    // --- 초기화와 역할 ---

    @Test void resetNeedsAnotherSuperAdmin() throws Exception {
        var target = enrolled(); var boss = enrolled(); var ops = admin(); var member = member();
        jdbc.update("INSERT INTO user_role (user_id, role, granted_at) VALUES (?, 'ADMIN_OPS', CURRENT_TIMESTAMP)", ops.getId());
        String asBoss = session(boss.user(), ago(MINUTE)).accessToken(), asOps = session(ops, ago(MINUTE)).accessToken();
        var window = session(target.user(), ago(MINUTE));
        String challenge = challenge(target.user());
        assertEquals(403, post("/api/admin/users/" + target.id() + "/2fa-reset", asOps, CONFIRM).status());
        assertEquals(404, post("/api/admin/users/none/2fa-reset", asBoss, CONFIRM).status());
        assertEquals(409, post("/api/admin/users/" + boss.id() + "/2fa-reset", asBoss, CONFIRM).status());
        assertEquals(409, post("/api/admin/users/" + member.getId() + "/2fa-reset", asBoss, CONFIRM).status());
        assertTrue(twoFactor.registered(target.id()));
        assertTrue(twoFactor.registered(boss.id()));
        assertEquals(List.of(), audits("TWO_FACTOR_RESET"));
        assertEquals(List.of(), passwordFailures(boss.id()));
        assertEquals(List.of(), passwordFailures(ops.getId()));

        var row = ok(post("/api/admin/users/" + target.id() + "/2fa-reset", asBoss, CONFIRM));

        assertEquals(target.id(), row.text("id"));
        assertFalse(row.data().path("twoFactor").asBoolean(true));
        assertFalse(twoFactor.registered(target.id()));
        assertEquals(0, twoFactor.recoveryLeft(target.id()));
        assertEquals(401, status(HttpMethod.GET, "/api/user/profile", window.accessToken()));
        assertEquals(401, refresh(window.refreshToken()).status());
        refused(401, CHALLENGE_ENDED, post("/api/auth/2fa/setup", null, Map.of("challenge", challenge)));
        assertEquals(List.of(Map.of("action", "TWO_FACTOR_RESET", "actor", boss.id(), "target", target.id(), "detail", Map.of())), audits("TWO_FACTOR_RESET"));
        assertEquals("setup", login(target.user(), PASSWORD, null).text("twoFactor"));
    }

    @Test void resetAlsoUnlocks() throws Exception {
        var target = enrolled();
        String challenge = challenge(target.user());
        String window = session(target.user(), ago(MINUTE)).accessToken();
        for (int i = 0; i < 5; i++) {
            refused(400, WRONG_CODE, post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "code", wrongCode(target.id()))));
            refused(400, WRONG_CODE, post("/api/admin/2fa/verify", window, Map.of("code", wrongCode(target.id()))));
        }
        ok(post("/api/admin/users/" + target.id() + "/2fa-reset", session(admin(), ago(MINUTE)).accessToken(), CONFIRM));
        assertEquals(List.of(0, 0), List.of(failures(target.id()), failures("CODE_CHECK", target.id())));
        String next = challenge(target.user());
        ok(post("/api/auth/2fa/setup", null, Map.of("challenge", next)));
        ok(post("/api/auth/2fa/confirm", null, Map.of("challenge", next, "code", newAppCode(target.id()))));
    }

    /** 관리자 역할이 빠져도 등록은 남고, 관리자 계정을 삭제하면 지운다. */
    @Test void onlyDeletingAnAdminDeletesTheRows() throws Exception {
        var demoted = enrolled(); var deleted = enrolled(); var moved = enrolled(); var member = member();
        String boss = session(admin(), ago(MINUTE)).accessToken();
        assertTrue(call(HttpMethod.PUT, "/api/admin/users/" + moved.id() + "/roles", boss, Map.of("roles", List.of("ADMIN_OPS"), "currentPassword", PASSWORD), null).data().path("twoFactor").asBoolean());
        var row = call(HttpMethod.PUT, "/api/admin/users/" + demoted.id() + "/roles", boss, Map.of("roles", List.of(), "currentPassword", PASSWORD), null);
        assertEquals(200, row.status());
        assertTrue(row.data().path("twoFactor").asBoolean());
        ok(put(deleted.id(), boss, DELETE));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM admin_totp WHERE user_id=?", Integer.class, deleted.id()));
        assertEquals(0, twoFactor.recoveryLeft(deleted.id()));
        for (var kept : List.of(demoted, moved)) {
            assertTrue(twoFactor.registered(kept.id()));
            assertEquals(10, twoFactor.recoveryLeft(kept.id()));
        }

        var unregistered = admin();
        var listed = ok(call(HttpMethod.GET, "/api/admin/users?size=100", boss, null, null)).data().path("items");
        for (var item : listed) {
            String id = item.path("id").asString();
            if (id.equals(moved.id())) assertTrue(item.path("twoFactor").asBoolean());
            if (id.equals(unregistered.getId())) assertFalse(item.path("twoFactor").asBoolean(true));
            if (id.equals(member.getId())) assertFalse(item.has("twoFactor"));
        }
    }

    @Test void policyTellsWhetherTwoFactorIsOn() throws Exception {
        var policy = ok(call(HttpMethod.GET, "/api/admin/policy", session(admin(), ago(MINUTE)).accessToken(), null, null)).data();
        assertTrue(policy.path("adminTwoFactor").asBoolean());
        assertFalse(policy.path("unsupported").toString().contains("adminTwoFactor"));
    }

    // --- 로그아웃한 관리자 토큰 ---

    private Reply changePassword(String access, String current) throws Exception {
        return call(HttpMethod.PUT, "/api/user/password", access, Map.of("currentPassword", current, "newPassword", NEXT), null);
    }
    private void logout(String refreshToken) throws Exception { assertEquals(200, post("/api/auth/logout", null, Map.of("refreshToken", refreshToken)).status()); }
    private String passwordHash(String user) { return users.findById(user).orElseThrow().getPasswordHash(); }
    private List<Integer> passwordFailures(String user) {
        return jdbc.queryForList("SELECT fail_cnt FROM login_throttle WHERE key_type='PASSWORD' AND key_val=?", Integer.class, user);
    }
    private static String resetPath(String user) { return "/api/admin/users/" + user + "/2fa-reset"; }
    private void assertNotReset(Enrolled target) {
        assertTrue(twoFactor.registered(target.id()));
        assertEquals(10, twoFactor.recoveryLeft(target.id()));
        assertEquals(List.of(), audits("TWO_FACTOR_RESET"));
    }

    /** 로그아웃해도 access 토큰은 15분까지 산다. 그 토큰과 비밀번호로 코드 없이 새 로그인을 얻지 못한다. */
    @Test void aLoggedOutAdminCannotChangeThePassword() throws Exception {
        var admin = admin();
        var window = session(admin, ago(MINUTE));
        logout(window.refreshToken());

        // 틀린 비밀번호도 401이다. 비밀번호를 보기 전에 끝나 횟수를 세지 않는다
        for (String current : List.of(PASSWORD, "wrong-pass-1")) assertEquals(401, changePassword(window.accessToken(), current).status());

        assertEquals(admin.getPasswordHash(), passwordHash(admin.getId()));
        assertEquals(List.of(), passwordFailures(admin.getId()));
        assertEquals(0, liveTokens(admin.getId()));
    }

    @Test void aPasswordChangeWaitingBehindALogoutIsRefused() throws Exception {
        var admin = admin();
        String access = session(admin, ago(MINUTE)).accessToken();
        // 로그아웃은 계정 버전을 올리지 않는다
        var reply = overlapped(() -> { users.findByIdForUpdate(admin.getId()); jdbc.update("UPDATE refresh_token SET rev_utc=CURRENT_TIMESTAMP WHERE user_id=?", admin.getId()); },
                () -> changePassword(access, PASSWORD));

        assertEquals(401, reply.status());
        assertEquals(admin.getPasswordHash(), passwordHash(admin.getId()));
        assertEquals(0, liveTokens(admin.getId()));
    }

    @Test void aLoggedOutMemberCannotChangeThePassword() throws Exception {
        var member = member();
        var window = login(member, PASSWORD, null);
        logout(window.text("refreshToken"));

        assertEquals(401, changePassword(window.text("accessToken"), PASSWORD).status());

        assertEquals(member.getPasswordHash(), passwordHash(member.getId()));
        assertEquals(List.of(), passwordFailures(member.getId()));
        assertEquals(0, liveTokens(member.getId()));
    }

    @Test void aLoggedOutSuperAdminCannotReset() throws Exception {
        var target = enrolled();
        var boss = session(admin(), ago(MINUTE));
        logout(boss.refreshToken());

        assertEquals(401, post(resetPath(target.id()), boss.accessToken(), CONFIRM).status());

        assertNotReset(target);
    }

    @Test void aResetWaitingBehindAForcedLogoutIsRefused() throws Exception {
        var target = enrolled(); var boss = admin();
        String access = session(boss, ago(MINUTE)).accessToken();

        var reply = overlapped(() -> jdbc.update("UPDATE users SET auth_version=auth_version+1 WHERE id=?", boss.getId()), () -> post(resetPath(target.id()), access, CONFIRM));

        assertEquals(401, reply.status());
        assertNotReset(target);
    }

    /** 서로를 동시에 초기화해도 하나만 통한다. 둘 다 통하면 두 계정이 비밀번호만으로 등록할 수 있게 된다. */
    @Test void twoSuperAdminsCannotResetEachOther() throws Exception {
        var first = enrolled(); var second = enrolled();
        String asFirst = session(first.user(), ago(MINUTE)).accessToken(), asSecond = session(second.user(), ago(MINUTE)).accessToken();

        // 두 요청이 모두 JWT 필터를 지나 잠금에서 기다리게 한다. 차례로 보내면 필터가 막아 고치지 않아도 401이 난다
        var replies = overlapped(() -> List.of(first.id(), second.id()).stream().sorted().forEach(users::findByIdForUpdate),
                List.of(() -> post(resetPath(second.id()), asFirst, CONFIRM), () -> post(resetPath(first.id()), asSecond, CONFIRM)));

        assertEquals(List.of(200, 401), replies.stream().map(Reply::status).sorted().toList());
        boolean firstWon = replies.get(0).status() == 200;
        assertEquals(firstWon, twoFactor.registered(first.id()));
        assertEquals(!firstWon, twoFactor.registered(second.id()));
        assertEquals(1, audits("TWO_FACTOR_RESET").size());
    }

    // --- 계정을 바꾸는 관리자 API(2FA 초기화는 위에서 본다) ---

    record Change(Route route, Object body, int done) { }
    private static List<Change> accountChanges(String target) {
        String user = "/api/admin/users/" + target;
        return List.of(
                new Change(new Route(HttpMethod.POST, "/api/admin/users"), Map.of("email", UUID.randomUUID() + "@example.test", "nickname", "새", "password", PASSWORD, "currentPassword", PASSWORD), 201),
                new Change(new Route(HttpMethod.PUT, user), Map.of("status", "SUSPENDED"), 200),
                new Change(new Route(HttpMethod.PUT, user), DELETE, 200),
                new Change(new Route(HttpMethod.PUT, user + "/roles"), Map.of("roles", List.of("ADMIN_OPS"), "currentPassword", PASSWORD), 200),
                new Change(new Route(HttpMethod.POST, user + "/force-logout"), null, 200),
                new Change(new Route(HttpMethod.POST, user + "/temporary-password"), Map.of("currentPassword", PASSWORD), 200));
    }
    private Reply send(Change change, String access) throws Exception { return call(change.route().method(), change.route().path(), access, change.body(), null); }
    /** 계정 변경이 남기는 것: 대상 계정 행과 살아 있는 로그인, 계정 수, 역할 행, 감사 기록. */
    private List<Object> accountState(String target) {
        return List.of(jdbc.queryForMap("SELECT * FROM users WHERE id=?", target), liveTokens(target),
                jdbc.queryForObject("SELECT COUNT(*) FROM users", Integer.class), jdbc.queryForList("SELECT user_id, role FROM user_role ORDER BY user_id, role"),
                jdbc.queryForObject("SELECT COUNT(*) FROM feature_record", Integer.class));
    }

    @Test void aLoggedOutAdminCannotChangeAccounts() throws Exception {
        var target = member();
        session(target, null);
        var window = session(admin(), ago(MINUTE));
        logout(window.refreshToken());
        var before = accountState(target.getId());

        for (var change : accountChanges(target.getId())) {
            assertEquals(401, send(change, window.accessToken()).status(), change.route().toString());
            assertEquals(before, accountState(target.getId()), change.route().toString());
        }
    }

    // --- 계정 만들기·역할 바꾸기의 현재 비밀번호 확인(DEC-191) ---

    private static final String WRONG_PASSWORD = "비밀번호가 맞지 않아요.",
            CREATE_LOCKED = "현재 비밀번호를 여러 번 틀려 계정 생성을 잠시 막았어요. 15분 뒤에 다시 시도해 주세요.",
            ROLES_LOCKED = "현재 비밀번호를 여러 번 틀려 역할 변경을 잠시 막았어요. 15분 뒤에 다시 시도해 주세요.";

    /** 계정 만들기, 역할 더하기, 역할 빼기. current가 null이면 currentPassword 칸을 보내지 않는다. */
    private static List<Change> passwordChecked(String target, String current) {
        var create = new java.util.HashMap<String, Object>(Map.of("email", UUID.randomUUID() + "@example.test", "nickname", "새", "password", NEXT));
        var grant = new java.util.HashMap<String, Object>(Map.of("roles", List.of("SUPER_ADMIN")));
        var remove = new java.util.HashMap<String, Object>(Map.of("roles", List.of()));
        if (current != null) for (var body : List.of(create, grant, remove)) body.put("currentPassword", current);
        String roles = "/api/admin/users/" + target + "/roles";
        return List.of(new Change(new Route(HttpMethod.POST, "/api/admin/users"), create, 201),
                new Change(new Route(HttpMethod.PUT, roles), grant, 200), new Change(new Route(HttpMethod.PUT, roles), remove, 200));
    }

    @Test void aMissingOrWrongPasswordChangesNothing() throws Exception {
        var target = member(); var boss = admin();
        String access = session(boss, ago(MINUTE)).accessToken();
        var before = accountState(target.getId());

        // 칸이 없거나 비었으면 추측이 아니라 세지 않는다
        for (String blank : new String[] {null, "", "   "}) for (var change : passwordChecked(target.getId(), blank)) assertEquals(400, send(change, access).status());
        assertEquals(List.of(), passwordFailures(boss.getId()));
        assertEquals(before, accountState(target.getId()));

        // 앞뒤 공백을 자르지 않는다. 틀린 횟수는 오류 응답에도 남는다
        int failed = 0;
        for (var change : passwordChecked(target.getId(), PASSWORD + " ")) {
            refused(400, WRONG_PASSWORD, send(change, access));
            assertEquals(List.of(++failed), passwordFailures(boss.getId()), change.route().toString());
            assertEquals(before, accountState(target.getId()));
        }
        // 이미 있는 이메일인지도 비밀번호를 맞힌 뒤에만 알려준다
        refused(400, WRONG_PASSWORD, post("/api/admin/users", access, Map.of("email", target.getEmail(), "nickname", "새", "password", NEXT, "currentPassword", "wrong-pass-1")));

        // 맞으면 셋 다 되고 틀린 횟수는 0으로 돌아간다. 감사 기록에는 비밀번호가 없다
        for (var change : passwordChecked(target.getId(), PASSWORD)) assertEquals(change.done(), send(change, access).status(), change.route().toString());
        assertEquals(List.of(0), passwordFailures(boss.getId()));
        String records = jdbc.queryForList("SELECT * FROM feature_record").toString();
        assertTrue(records.contains("USER_CREATE") && records.contains("USER_ROLES"), "감사 기록의 내용을 읽지 못했다");
        assertFalse(records.contains(PASSWORD) || records.contains(NEXT) || records.contains("currentPassword"));
    }

    /** 비밀번호 변경과 함께 센다. 5번 틀리면 맞는 비밀번호로도 15분 동안 하지 못한다. */
    @Test void fiveWrongPasswordsLockAccountCreationAndRoleChanges() throws Exception {
        var target = member(); var boss = admin();
        String access = session(boss, ago(MINUTE)).accessToken();
        var before = accountState(target.getId());
        var wrong = passwordChecked(target.getId(), "wrong-pass-1");

        for (var change : wrong) refused(400, WRONG_PASSWORD, send(change, access));
        refused(400, WRONG_PASSWORD, send(wrong.get(0), access));
        assertEquals(400, changePassword(access, "wrong-pass-1").status());

        var right = passwordChecked(target.getId(), PASSWORD);
        refused(403, CREATE_LOCKED, send(right.get(0), access));
        refused(403, ROLES_LOCKED, send(right.get(1), access));
        assertEquals(403, changePassword(access, PASSWORD).status());
        assertEquals(before, accountState(target.getId()));
    }

    /** 권한과 로그인을 먼저 본다. 거절될 요청으로는 비밀번호를 추측하지 못하고 횟수도 늘지 않는다. */
    @Test void aRefusedActorIsNotAskedForThePassword() throws Exception {
        var target = member(); var ops = admin(); var gone = admin();
        jdbc.update("INSERT INTO user_role (user_id, role, granted_at) VALUES (?, 'ADMIN_OPS', CURRENT_TIMESTAMP)", ops.getId());
        String asOps = session(ops, ago(MINUTE)).accessToken();
        var window = session(gone, ago(MINUTE));
        logout(window.refreshToken());

        for (var change : passwordChecked(target.getId(), "wrong-pass-1")) {
            assertEquals(403, send(change, asOps).status(), change.route().toString());
            assertEquals(401, send(change, window.accessToken()).status(), change.route().toString());
        }
        assertEquals(List.of(), passwordFailures(ops.getId()));
        assertEquals(List.of(), passwordFailures(gone.getId()));
    }

    // --- 관리자 계정 복구·2단계 인증 초기화의 현재 비밀번호 확인(DEC-194·195) ---

    private static final String STATUS_LOCKED = "현재 비밀번호를 여러 번 틀려 상태 변경을 잠시 막았어요. 15분 뒤에 다시 시도해 주세요.",
            RESET_LOCKED = "현재 비밀번호를 여러 번 틀려 2단계 인증 초기화 작업을 잠시 막았어요. 15분 뒤에 다시 시도해 주세요.";

    /** 인증 앱을 등록하고 로그인이 하나 살아 있는 관리자를 status 상태로 둔다. */
    private Enrolled closedAdmin(String status) throws Exception {
        var target = enrolled();
        session(target.user(), ago(MINUTE));
        jdbc.update("UPDATE users SET st=? WHERE id=?", status, target.id());
        return target;
    }
    private Reply put(String target, String access, Map<String, Object> body) throws Exception { return call(HttpMethod.PUT, "/api/admin/users/" + target, access, body, null); }
    /** 되살리기 요청 본문. current가 null이면 currentPassword 칸을 보내지 않는다. */
    private static Map<String, Object> revive(String current) {
        var body = new java.util.HashMap<String, Object>(Map.of("status", "ACTIVE"));
        if (current != null) body.put("currentPassword", current);
        return body;
    }

    @Test void revivingAnAdminNeedsTheCurrentPassword() throws Exception {
        for (String closed : List.of("SUSPENDED", "DELETED")) {
            var target = closedAdmin(closed); var boss = admin();
            String access = session(boss, ago(MINUTE)).accessToken();
            var before = accountState(target.id());

            for (String blank : new String[] {null, "", "   "}) assertEquals(400, put(target.id(), access, revive(blank)).status(), closed);
            assertEquals(List.of(), passwordFailures(boss.getId()));
            // 앞뒤 공백을 자르지 않는다. 틀린 횟수는 오류 응답에도 남는다
            refused(400, WRONG_PASSWORD, put(target.id(), access, revive(PASSWORD + " ")));
            assertEquals(List.of(1), passwordFailures(boss.getId()));
            var renamed = revive("wrong-pass-1");
            renamed.put("nickname", "바뀜");
            // 삭제한 계정의 닉네임은 비밀번호를 보기 전에 거절한다
            boolean deleted = closed.equals("DELETED");
            assertEquals(deleted ? 409 : 400, put(target.id(), access, renamed).status());
            assertEquals(List.of(deleted ? 1 : 2), passwordFailures(boss.getId()));
            // 비밀번호가 맞아도 다른 칸이 틀리면 아무것도 바뀌지 않는다
            var tooLong = revive(PASSWORD);
            tooLong.put("nickname", "가".repeat(81));
            assertEquals(deleted ? 409 : 400, put(target.id(), access, tooLong).status());

            assertEquals(before, accountState(target.id()), closed);
            assertTrue(twoFactor.registered(target.id()));
            assertEquals(10, twoFactor.recoveryLeft(target.id()));
            assertTrue(audits("USER_UPDATE").stream().noneMatch(row -> target.id().equals(row.get("target"))));

            assertEquals("ACTIVE", ok(put(target.id(), access, revive(PASSWORD))).text("status"));
            assertEquals("ACTIVE", jdbc.queryForObject("SELECT st FROM users WHERE id=?", String.class, target.id()));
            assertEquals(List.of(0), passwordFailures(boss.getId()));
            assertFalse(audits("USER_UPDATE").toString().contains(PASSWORD));
        }
    }

    /** 삭제는 요청하는 최고 관리자의 현재 비밀번호를 확인한다(DEC-420). */
    @Test void deletingAnAccountNeedsTheCurrentPassword() throws Exception {
        var target = member(); var boss = admin();
        String access = session(boss, ago(MINUTE)).accessToken();
        var before = accountState(target.getId());

        assertEquals(400, put(target.getId(), access, Map.of("status", "DELETED")).status());
        assertEquals(List.of(), passwordFailures(boss.getId()));
        refused(400, WRONG_PASSWORD, put(target.getId(), access, Map.of("status", "DELETED", "currentPassword", "wrong-pass-1")));
        assertEquals(List.of(1), passwordFailures(boss.getId()));
        assertEquals(before, accountState(target.getId()));

        assertEquals("DELETED", ok(put(target.getId(), access, DELETE)).text("status"));
        assertEquals(List.of(0), passwordFailures(boss.getId()));
        assertFalse(audits("USER_UPDATE").toString().contains(PASSWORD));
    }

    @Test void otherStatusChangesAskNoPassword() throws Exception {
        var target = member(); var other = admin(); var boss = admin();
        String access = session(boss, ago(MINUTE)).accessToken();

        ok(put(target.getId(), access, Map.of("status", "SUSPENDED")));
        ok(put(target.getId(), access, revive(null)));
        ok(put(other.getId(), access, revive(null)));
        ok(put(other.getId(), access, Map.of("nickname", "바뀜")));
        ok(put(other.getId(), access, Map.of("status", "SUSPENDED")));
        ok(put(other.getId(), access, Map.of("nickname", "또 바뀜")));

        assertEquals(List.of(), passwordFailures(boss.getId()));
    }

    @Test void resetNeedsTheCurrentPassword() throws Exception {
        var target = enrolled(); var boss = admin();
        String access = session(boss, ago(MINUTE)).accessToken();
        String challenge = challenge(target.user());
        for (int i = 0; i < 5; i++) refused(400, WRONG_CODE, post("/api/auth/2fa/verify", null, Map.of("challenge", challenge, "code", wrongCode(target.id()))));
        session(target.user(), ago(MINUTE));
        var before = accountState(target.id());

        for (var blank : List.of(Map.of(), Map.of("currentPassword", ""), Map.of("currentPassword", "   "), Map.of("currentPassword", PASSWORD, "extra", 1)))
            assertEquals(400, post(resetPath(target.id()), access, blank).status());
        assertEquals(400, post(resetPath(target.id()), access, null).status());
        assertEquals(List.of(), passwordFailures(boss.getId()));
        refused(400, WRONG_PASSWORD, post(resetPath(target.id()), access, Map.of("currentPassword", PASSWORD + " ")));
        assertEquals(List.of(1), passwordFailures(boss.getId()));

        assertEquals(before, accountState(target.id()));
        assertNotReset(target);
        assertEquals(5, failures(target.id()), "대상의 코드 잠금도 그대로다");

        ok(post(resetPath(target.id()), access, CONFIRM));
        assertEquals(List.of(0), passwordFailures(boss.getId()));
        assertFalse(audits("TWO_FACTOR_RESET").toString().contains(PASSWORD));
    }

    /** 다른 비밀번호 확인과 함께 센다. 5번 틀리면 맞는 비밀번호로도 15분 동안 하지 못한다. */
    @Test void fiveWrongPasswordsLockRevivalAndReset() throws Exception {
        var closed = closedAdmin("SUSPENDED"); var target = enrolled(); var boss = admin();
        String access = session(boss, ago(MINUTE)).accessToken();
        var before = accountState(closed.id());

        for (int i = 0; i < 3; i++) refused(400, WRONG_PASSWORD, put(closed.id(), access, revive("wrong-pass-1")));
        for (int i = 0; i < 2; i++) refused(400, WRONG_PASSWORD, post(resetPath(target.id()), access, Map.of("currentPassword", "wrong-pass-1")));

        refused(403, STATUS_LOCKED, put(closed.id(), access, revive(PASSWORD)));
        refused(403, RESET_LOCKED, post(resetPath(target.id()), access, CONFIRM));
        assertEquals(List.of(5), passwordFailures(boss.getId()));
        assertEquals(before, accountState(closed.id()));
        assertNotReset(target);
    }

    /** 권한을 먼저 본다. 거절될 요청으로는 횟수가 늘지 않는다. */
    @Test void aRefusedActorIsNotAskedForThePasswordToRevive() throws Exception {
        var target = closedAdmin("SUSPENDED"); var ops = admin();
        jdbc.update("INSERT INTO user_role (user_id, role, granted_at) VALUES (?, 'ADMIN_OPS', CURRENT_TIMESTAMP)", ops.getId());

        assertEquals(403, put(target.id(), session(ops, ago(MINUTE)).accessToken(), revive("wrong-pass-1")).status());

        assertEquals(List.of(), passwordFailures(ops.getId()));
    }

    @Test void aLiveAdminLoginStillChangesAccounts() throws Exception {
        String access = session(admin(), ago(MINUTE)).accessToken();
        for (int i = 0; i < accountChanges("x").size(); i++) {
            var change = accountChanges(member().getId()).get(i);
            assertEquals(change.done(), send(change, access).status(), change.route().toString());
        }
    }

    /** 강제 로그아웃은 계정 버전을 올리고, 로그아웃은 로그인 묶음만 끝낸다. 어느 쪽이든 잠금을 기다린 요청은 거절한다. */
    @Test void anAccountChangeWaitingBehindTheActorsLogoutIsRefused() throws Exception {
        for (String ended : List.of("UPDATE users SET auth_version=auth_version+1 WHERE id=?", "UPDATE refresh_token SET rev_utc=CURRENT_TIMESTAMP WHERE user_id=?")) {
            for (int i = 0; i < accountChanges("x").size(); i++) {
                var target = member();
                session(target, null);
                var boss = admin();
                String access = session(boss, ago(MINUTE)).accessToken();
                var change = accountChanges(target.getId()).get(i);
                var before = accountState(target.getId());

                var reply = overlapped(() -> { users.findByIdForUpdate(boss.getId()); jdbc.update(ended, boss.getId()); }, () -> send(change, access));

                assertEquals(401, reply.status(), change.route().toString());
                assertEquals(before, accountState(target.getId()), change.route().toString());
            }
        }
    }

    // --- 그 밖의 관리자 쓰기의 로그인 확인(DEC-193) ---

    /** 공지·콘텐츠·설정·문의 답변·신고 처리·선배 심사와 해제·새 글 지우기·커뮤니티 제재. 고치거나 지울 기록은 부를 때마다 새로 만든다. */
    private List<Change> recordChanges() {
        Map<String, Object> notice = Map.of("title", "공지", "body", "본문"), content = Map.of("title", "글", "body", "본문", "kind", "guide");
        String ticket = features.create("writer", FeatureType.TICKET, Map.of("title", "문의", "body", "본문", "category", "GENERAL")).get("id").toString();
        String community = "community", post = features.create(community, FeatureType.POST, Map.of("body", "신고된 글")).get("id").toString();
        String report = features.create("reporter", FeatureType.MODERATION, Map.of("communityId", community, "postId", post, "reason", "광고")).get("id").toString();
        var changes = new ArrayList<Change>();
        for (var kind : List.of(Map.entry(FeatureType.NOTICE, notice), Map.entry(FeatureType.CONTENT, content))) {
            String path = "/api/admin/" + (kind.getKey() == FeatureType.NOTICE ? "notices" : "content");
            var edited = new java.util.HashMap<>(kind.getValue());
            edited.put("version", 1);
            changes.add(new Change(new Route(HttpMethod.POST, path), kind.getValue(), 201));
            changes.add(new Change(new Route(HttpMethod.PUT, path + "/" + features.create(FeatureStore.SYSTEM, kind.getKey(), kind.getValue()).get("id")), edited, 200));
            changes.add(new Change(new Route(HttpMethod.DELETE, path + "/" + features.create(FeatureStore.SYSTEM, kind.getKey(), kind.getValue()).get("id") + "?version=1"), null, 204));
        }
        changes.add(new Change(new Route(HttpMethod.PUT, "/api/admin/settings"), Map.of("value", Map.of("banner", "on")), 200));
        changes.add(new Change(new Route(HttpMethod.PUT, "/api/admin/tickets/" + ticket), Map.of("userId", "writer", "version", 1, "reply", "답변", "status", "ANSWERED"), 200));
        changes.add(new Change(new Route(HttpMethod.PUT, "/api/admin/moderation/" + report), Map.of("userId", "reporter", "version", 1, "action", "REMOVE"), 200));
        changes.add(new Change(new Route(HttpMethod.PUT, "/api/admin/mentor/applications/" + mentorApplication(applicant(), "PENDING")), Map.of("action", "APPROVE", "version", 0), 200));
        String mentor = applicant();
        mentorApplication(mentor, "APPROVED");
        changes.add(new Change(new Route(HttpMethod.DELETE, "/api/admin/mentor/mentors/" + mentor), null, 204));
        changes.add(new Change(new Route(HttpMethod.POST, "/api/admin/mentor/reports/" + mentorReport() + "/author"), null, 200));
        changes.add(new Change(new Route(HttpMethod.PUT, "/api/admin/mentor/reports/" + mentorReport()), Map.of("action", "IGNORE"), 200));
        String gathering = UlidGenerator.newUlid();
        String written = features.create(gathering, FeatureType.POST, Map.of("authorId", "writer", "body", "새 글")).get("id").toString();
        changes.add(new Change(new Route(HttpMethod.DELETE, "/api/admin/posts/community/" + gathering + "/" + written + "?version=1"), null, 204));
        String question = UlidGenerator.newUlid();
        jdbc.update("INSERT INTO mentor_post (id, kind, author_id, anonymous, title, body, topic, job_group, status, created_at) VALUES (?, 'QUESTION', ?, TRUE, '질문', '본문', '면접', '개발', 'VISIBLE', CURRENT_TIMESTAMP)", question, applicant());
        changes.add(new Change(new Route(HttpMethod.DELETE, "/api/admin/posts/mentor/" + question + "?version=1"), null, 204));
        String restricted = applicant(), sanction = UlidGenerator.newUlid();
        jdbc.update("INSERT INTO community_sanction (id, user_id, kind, reason, starts_at, created_by) VALUES (?, ?, 'BAN', '광고', CURRENT_TIMESTAMP, 'admin')", sanction, restricted);
        changes.add(new Change(new Route(HttpMethod.POST, "/api/admin/sanctions"), Map.of("userId", restricted, "kind", "WARN", "reason", "광고"), 201));
        changes.add(new Change(new Route(HttpMethod.PUT, "/api/admin/sanctions/" + sanction + "/lift"), Map.of("reason", "확인함"), 200));
        return changes;
    }
    /** 익명 질문 하나의 대기 신고. */
    private String mentorReport() {
        String post = UlidGenerator.newUlid(), report = UlidGenerator.newUlid();
        jdbc.update("INSERT INTO mentor_post (id, kind, author_id, anonymous, title, body, topic, job_group, status, created_at) VALUES (?, 'QUESTION', ?, TRUE, '질문', '본문', '면접', '개발', 'VISIBLE', CURRENT_TIMESTAMP)", post, applicant());
        jdbc.update("INSERT INTO mentor_report (id, target_kind, target_id, reporter_id, reason, status, created_at) VALUES (?, 'POST', ?, ?, '욕설', 'PENDING', CURRENT_TIMESTAMP)", report, post, applicant());
        return report;
    }
    private String applicant() {
        return users.save(new UserEntity(UUID.randomUUID() + "@example.test", "선배", "hash", UserRole.USER, UserStatus.ACTIVE)).getId();
    }
    private String mentorApplication(String user, String status) {
        String id = UlidGenerator.newUlid();
        jdbc.update("INSERT INTO mentor_application (id, user_id, status, method, company, job_group, years_band, created_at, decided_at, expires_at) VALUES (?, ?, ?, 'DOCUMENT', '회사', '개발', '4~6년', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)", id, user, status);
        return id;
    }
    private static List<Change> twoFactorChanges(String target, String recoveryCode) {
        return List.of(
                new Change(new Route(HttpMethod.POST, "/api/admin/2fa/verify"), Map.of("recoveryCode", recoveryCode), 200),
                new Change(new Route(HttpMethod.POST, "/api/admin/2fa/setup"), Map.of("password", PASSWORD), 200),
                new Change(new Route(HttpMethod.POST, "/api/admin/2fa/confirm"), Map.of("code", "000000"), 200),
                new Change(new Route(HttpMethod.POST, "/api/admin/2fa/recovery-codes"), Map.of("password", PASSWORD), 200),
                new Change(new Route(HttpMethod.POST, "/api/admin/users/" + target + "/2fa-reset"), CONFIRM, 200));
    }
    /** 결제 제공자가 없어 늘 503이고 아무것도 쓰지 않는다. 로그인 확인을 더하지 않은 둘이다. */
    private static List<Change> billingChanges(String payment) {
        return List.of(new Change(new Route(HttpMethod.POST, "/api/admin/billing/" + payment + "/refund"), null, 503),
                new Change(new Route(HttpMethod.POST, "/api/admin/billing/" + payment + "/retry"), null, 503));
    }
    private List<Map<String, Object>> records() {
        var rows = new ArrayList<>(jdbc.queryForList("SELECT * FROM feature_record ORDER BY owner_id, kind, record_id"));
        rows.addAll(jdbc.queryForList("SELECT * FROM mentor_application ORDER BY id"));
        rows.addAll(jdbc.queryForList("SELECT * FROM mentor_report ORDER BY id"));
        rows.addAll(jdbc.queryForList("SELECT id, status, version FROM mentor_post ORDER BY id"));
        rows.addAll(jdbc.queryForList("SELECT id, owner_id, ticket_id, size_bytes, content IS NULL AS removed, expires_at FROM support_screenshot ORDER BY id"));
        rows.addAll(jdbc.queryForList("SELECT user_id, role FROM user_role ORDER BY user_id, role"));
        rows.addAll(jdbc.queryForList("SELECT * FROM community_sanction ORDER BY id"));
        return rows;
    }
    private static String answered(Change change, int status) { return change.route().method() + " " + change.route().path() + " " + status; }

    /** 위의 목록에 없는 쓰기 매핑이 생기면 실패한다. 더한 것은 로그아웃한 토큰의 시험이 도는 목록에 넣는다. */
    @Test void everyAdminWriteIsInTheseLists() throws Exception {
        var listed = new HashSet<Route>();
        for (var list : List.of(accountChanges("{id}"), recordChanges(), twoFactorChanges("{id}", "code"), billingChanges("{id}"))) {
            for (var change : list) listed.add(new Route(change.route().method(), change.route().path().replaceAll("\\?.*", "").replaceAll("/[0-9A-Z]{26}(?=/|$)", "/{id}")));
        }
        var mapped = new HashSet<Route>();
        mappings.getHandlerMethods().keySet().forEach(info -> info.getPatternValues().stream().filter(path -> path.startsWith("/api/admin")).forEach(path -> {
            var methods = info.getMethodsCondition().getMethods();
            assertFalse(methods.isEmpty(), "메서드를 정하지 않은 매핑은 쓰기도 받는다: " + path);
            methods.stream().filter(method -> method != RequestMethod.GET).forEach(method -> mapped.add(new Route(method.asHttpMethod(), path.replaceAll("\\{[^}]+}", "{id}"))));
        }));
        assertEquals(mapped, listed);
    }

    @Test void aLoggedOutAdminCannotWriteRecords() throws Exception {
        var window = session(admin(), ago(MINUTE));
        logout(window.refreshToken());
        var changes = recordChanges();
        var before = records();

        var answers = new ArrayList<String>();
        for (var change : changes) answers.add(answered(change, send(change, window.accessToken()).status()));

        assertEquals(changes.stream().map(change -> answered(change, 401)).toList(), answers);
        assertEquals(before, records());
    }

    @Test void aLiveAdminLoginStillWritesRecords() throws Exception {
        String access = session(admin(), ago(MINUTE)).accessToken();
        for (int i = 0, count = recordChanges().size(); i < count; i++) {
            var change = recordChanges().get(i);
            var before = records();
            assertEquals(change.done(), send(change, access).status(), change.route().toString());
            assertNotEquals(before, records(), change.route().toString());
        }
    }

    @Test void aRecordWriteWaitingBehindTheActorsLogoutIsRefused() throws Exception {
        for (String ended : List.of("UPDATE users SET auth_version=auth_version+1 WHERE id=?", "UPDATE refresh_token SET rev_utc=CURRENT_TIMESTAMP WHERE user_id=?")) {
            for (int i = 0, count = recordChanges().size(); i < count; i++) {
                var boss = admin();
                String access = session(boss, ago(MINUTE)).accessToken();
                var change = recordChanges().get(i);
                var before = records();

                var reply = overlapped(() -> { users.findByIdForUpdate(boss.getId()); jdbc.update(ended, boss.getId()); }, () -> send(change, access));

                assertEquals(401, reply.status(), change.route().toString());
                assertEquals(before, records(), change.route().toString());
            }
        }
    }

    @Test void aLoggedOutAdminCannotUseAnyTwoFactorWrite() throws Exception {
        var admin = enrolled(); var target = enrolled();
        var window = session(admin.user(), ago(MINUTE));
        logout(window.refreshToken());
        var before = records();

        for (var change : twoFactorChanges(target.id(), admin.codes().get(0))) assertEquals(401, send(change, window.accessToken()).status(), change.route().toString());

        assertEquals(before, records());
        assertEquals(10, twoFactor.recoveryLeft(admin.id()));
        assertTrue(twoFactor.pending(admin.id()).isEmpty());
        assertNotReset(target);
    }

    @Test void paymentActionsStayUnavailable() throws Exception {
        String access = session(admin(), ago(MINUTE)).accessToken();
        var before = records();
        for (var change : billingChanges("x")) assertEquals(change.done(), send(change, access).status(), change.route().toString());
        assertEquals(before, records());
    }

    // --- 문의 접수와 백업 요청의 로그인 재확인(DEC-196) ---

    /** 로그인 하나가 보내는 문의 접수·백업 내보내기·미리보기·복원·스크린샷을 붙인 제보·스크린샷 지우기. 요청 자체는 모두 성공할 수 있는 것이다. */
    private record OwnWrite(String name, int done, Callable<Reply> send) { }
    private Reply upload(String path, String token, byte[] file) throws Exception {
        return perform(multipart(path).file(new MockMultipartFile("file", "backup.json", "application/json", file)).header("Authorization", "Bearer " + token));
    }
    private byte[] exported(String access) throws Exception { return mapper.writeValueAsBytes(ok(call(HttpMethod.GET, "/api/user/data/backup", access, null, null)).data()); }
    /** 같은 계정의 살아 있는 다른 로그인(helper)으로 미리보기할 파일과 미리보기를 마친 복원 작업을 준비하고, access로 보낼 여섯 요청을 돌려준다. */
    private List<OwnWrite> ownWrites(String helper, String access) throws Exception {
        assertEquals(201, post("/api/memos", helper, Map.of("title", "준비", "body", "준비")).status()); // 백업에 담기는 종류라 파일이 비지 않는다
        byte[] fresh = exported(helper), previewed = exported(helper);
        assertEquals(1, mapper.readTree(previewed).path("records").size());
        String job = ok(upload("/api/user/data/backup/preview", helper, previewed)).text("id");
        String reported = bugReport(helper).text("id");
        return List.of(
                new OwnWrite("ticket", 201, () -> post("/api/support/tickets", access, Map.of("title", "문의", "body", "내용"))),
                new OwnWrite("export", 200, () -> call(HttpMethod.GET, "/api/user/data/backup", access, null, null)),
                new OwnWrite("preview", 200, () -> upload("/api/user/data/backup/preview", access, fresh)),
                new OwnWrite("restore", 200, () -> upload("/api/user/data/backup/" + job + "/restore", access, previewed)),
                new OwnWrite("bug report", 201, () -> bugReport(access)),
                new OwnWrite("remove screenshots", 204, () -> call(HttpMethod.DELETE, "/api/support/tickets/" + reported + "/screenshots", access, null, null)));
    }
    private Reply bugReport(String access) throws Exception {
        var image = new java.io.ByteArrayOutputStream();
        javax.imageio.ImageIO.write(new java.awt.image.BufferedImage(4, 4, java.awt.image.BufferedImage.TYPE_INT_RGB), "png", image);
        return perform(multipart("/api/support/tickets").file(new MockMultipartFile("ticket", "", "application/json", mapper.writeValueAsBytes(Map.of("title", "제보", "body", "내용", "category", "BUG"))))
                .file(new MockMultipartFile("files", "a.png", "image/png", image.toByteArray())).header("Authorization", "Bearer " + access));
    }
    private static List<String> answers(List<OwnWrite> writes) throws Exception {
        var answers = new ArrayList<String>();
        for (var write : writes) answers.add(write.name() + " " + write.send().call().status());
        return answers;
    }
    private static List<String> done(List<OwnWrite> writes) { return writes.stream().map(write -> write.name() + " " + write.done()).toList(); }

    @Test void aLoggedOutAdminCannotFileTicketsOrUseBackups() throws Exception {
        var admin = admin();
        var window = session(admin, ago(MINUTE));
        var writes = ownWrites(session(admin, ago(MINUTE)).accessToken(), window.accessToken());
        logout(window.refreshToken());
        var before = records();

        assertEquals(writes.stream().map(write -> write.name() + " 401").toList(), answers(writes));
        assertEquals(before, records());
    }

    @Test void aLiveLoginFilesTicketsAndUsesBackups() throws Exception {
        for (var user : List.of(admin(), member())) {
            Long a2 = user.getRole() == kr.timebar.diary.auth.UserRole.ADMIN ? ago(MINUTE) : null;
            var writes = ownWrites(session(user, a2).accessToken(), session(user, a2).accessToken());

            assertEquals(done(writes), answers(writes));
        }
    }

    @Test void aLoggedOutMemberCannotFileTicketsOrUseBackups() throws Exception {
        var member = member();
        var window = session(member, null);
        var writes = ownWrites(session(member, null).accessToken(), window.accessToken());
        logout(window.refreshToken());
        var before = records();

        assertEquals(writes.stream().map(write -> write.name() + " 401").toList(), answers(writes));
        assertEquals(before, records());
    }

    @Test void anOldAccountVersionIsRefused() throws Exception {
        var member = member();
        jdbc.update("UPDATE users SET auth_version=auth_version+1 WHERE id=?", member.getId());
        var old = new AuthUserPrincipal(member.getId(), member.getEmail(), "USER", null, null, member.getAuthVersion());
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(old, null, List.of()));
        try {
            var refused = assertThrows(ApiException.class, () -> new TransactionTemplate(transactions).executeWithoutResult(status -> liveLogin.require()));
            assertEquals(ErrorCode.TOKEN_EXPIRED, refused.errorCode());
        } finally {
            SecurityContextHolder.clearContext();
        }
    }

    /** 기다리는 사이 계정 행이 바뀌면 H2의 REPEATABLE_READ는 잠금 읽기를 409로 끊는다. MySQL 8.4는 바뀐 값을 읽어 401이다. */
    @Test void aTicketOrBackupRequestWaitingBehindALogoutIsRefused() throws Exception {
        for (var ended : List.of(Map.entry("UPDATE users SET auth_version=auth_version+1 WHERE id=?", 409), Map.entry("UPDATE refresh_token SET rev_utc=CURRENT_TIMESTAMP WHERE user_id=?", 401))) {
            for (int i = 0; i < 6; i++) {
                var admin = admin();
                var write = ownWrites(session(admin, ago(MINUTE)).accessToken(), session(admin, ago(MINUTE)).accessToken()).get(i);
                var before = records();

                var reply = overlapped(() -> { users.findByIdForUpdate(admin.getId()); jdbc.update(ended.getKey(), admin.getId()); }, write.send());

                // 문의 접수(첫째)와 뒤의 둘은 READ_COMMITTED라 H2에서도 바뀐 값을 읽는다
                assertEquals(i == 0 || i >= 4 ? 401 : ended.getValue(), reply.status(), write.name());
                assertEquals(before, records(), write.name());
            }
        }
    }

    /** 스크린샷 열람도 로그인이 살아 있어야 하고, 거절되면 감사 로그가 없다. */
    @Test void anEndedAdminLoginCannotOpenAScreenshot() throws Exception {
        bugReport(session(member(), null).accessToken());
        String path = "/api/admin/tickets/screenshots/" + jdbc.queryForObject("SELECT id FROM support_screenshot", String.class);
        var window = session(admin(), ago(MINUTE));
        logout(window.refreshToken());
        var before = records();

        assertEquals(401, status(HttpMethod.GET, path, window.accessToken()));
        assertEquals(before, records());

        assertEquals(200, mvc.perform(request(HttpMethod.GET, path).header("Authorization", "Bearer " + session(admin(), ago(MINUTE)).accessToken())).andReturn().getResponse().getStatus());
        assertEquals(before.size() + 1, records().size());
    }

    /** 끝난 로그인은 그림을 읽기 전에 거절한다. */
    @Test void anEndedLoginIsRefusedBeforeReadingImages() throws Exception {
        var window = session(member(), null);
        logout(window.refreshToken());
        var ticket = new MockMultipartFile("ticket", "", "application/json", mapper.writeValueAsBytes(Map.of("title", "제보", "body", "내용", "category", "BUG")));
        var reply = perform(multipart("/api/support/tickets").file(ticket).file(new MockMultipartFile("files", "a.png", "image/png", new byte[] {1})).header("Authorization", "Bearer " + window.accessToken()));
        assertEquals(401, reply.status());
    }

    /** 정리 작업은 서버가 날마다 스스로 부른다. */
    @Test void theScreenshotSweepIsScheduled(@Autowired List<org.springframework.scheduling.config.ScheduledTaskHolder> holders) {
        assertTrue(holders.stream().flatMap(holder -> holder.getScheduledTasks().stream()).anyMatch(task -> task.toString().contains("SupportScreenshots.sweep")));
    }

    /** 한 계정이 동시에 보내도 24시간 10장을 넘지 않는다. */
    @Test void bugReportsSentTogetherShareTheDailyLimit() throws Exception {
        var member = member();
        String access = session(member, null).accessToken();
        for (int i = 0; i < 9; i++) assertEquals(201, bugReport(access).status());

        var replies = overlapped(() -> users.findByIdForUpdate(member.getId()), List.of(() -> bugReport(access), () -> bugReport(access)));

        assertEquals(List.of(201, 429), replies.stream().map(Reply::status).sorted().toList());
        assertEquals(10, jdbc.queryForObject("SELECT COUNT(*) FROM support_screenshot", Integer.class));
        assertEquals(10, jdbc.queryForObject("SELECT COUNT(*) FROM feature_record WHERE kind='TICKET'", Integer.class));
    }

    // --- 개인 데이터 내보내기와 세션 해지 ---

    /** 로그인 하나가 보내는 내보내기·세션 하나 해지·모두 해지. other는 하나 해지의 대상인 다른 로그인의 refresh 토큰이다. 모두 해지는 계정 버전을 올려 맨 뒤에 둔다. */
    private List<OwnWrite> accountRequests(String access, String other) {
        String session = jdbc.queryForObject("SELECT id FROM refresh_token WHERE tok_hash=?", String.class, TokenHashSupporter.sha256Hex(other));
        return List.of(
                new OwnWrite("data export", 200, () -> call(HttpMethod.GET, "/api/user/data/export", access, null, null)),
                new OwnWrite("revoke one", 204, () -> call(HttpMethod.DELETE, "/api/user/sessions/" + session, access, null, null)),
                new OwnWrite("revoke all", 204, () -> call(HttpMethod.DELETE, "/api/user/sessions", access, null, null)));
    }
    private List<Map<String, Object>> logins(String user) { return jdbc.queryForList("SELECT id, rev_utc FROM refresh_token WHERE user_id=? ORDER BY id", user); }
    private long version(String user) { return users.findById(user).orElseThrow().getAuthVersion(); }

    @Test void aLoggedOutMemberCannotExportOrRevokeSessions() throws Exception {
        var member = member();
        var window = session(member, null);
        var elsewhere = session(member, null);
        var requests = accountRequests(window.accessToken(), elsewhere.refreshToken());
        logout(window.refreshToken());
        var before = logins(member.getId());
        long version = version(member.getId());

        assertEquals(requests.stream().map(request -> request.name() + " 401").toList(), answers(requests));
        assertEquals(before, logins(member.getId()));
        assertEquals(version, version(member.getId()));

        // 다른 기기의 로그인은 그대로 쓴다
        var live = accountRequests(elsewhere.accessToken(), session(member, null).refreshToken());
        assertEquals(done(live), answers(live));
    }

    @Test void bothAccessTokensWorkAfterARefresh() throws Exception {
        var first = login(member(), PASSWORD, null);
        var renewed = ok(refresh(first.text("refreshToken")));

        for (String access : List.of(first.text("accessToken"), renewed.text("accessToken"))) {
            assertEquals(200, status(HttpMethod.GET, "/api/user/data/export", access));
            assertEquals(201, post("/api/support/tickets", access, Map.of("title", "문의", "body", "내용")).status());
        }
    }

    /** sid 칸이 없는 토큰은 계정 버전만 본다. */
    @Test void aTokenWithoutSidIsCheckedByAccountVersionOnly() throws Exception {
        var member = member();
        logout(session(member, null).refreshToken());
        String access = jwt.createAccessToken(member.getId(), member.getEmail(), "USER", member.getAuthVersion());

        assertEquals(200, status(HttpMethod.GET, "/api/user/data/export", access));
        assertEquals(204, status(HttpMethod.DELETE, "/api/user/sessions", access));
        assertEquals(401, status(HttpMethod.GET, "/api/user/data/export", access));
    }

    /** 세션 하나 해지는 READ_COMMITTED라 바뀐 계정 버전을 읽어 401이다. 나머지 둘은 aTicketOrBackupRequestWaitingBehindALogoutIsRefused처럼 H2에서 409다. */
    @Test void anExportOrRevocationWaitingBehindALogoutIsRefused() throws Exception {
        for (boolean loggedOut : new boolean[] { true, false }) {
            for (int i = 0; i < 3; i++) {
                var member = member();
                var window = session(member, null);
                var request = accountRequests(window.accessToken(), session(member, null).refreshToken()).get(i);
                var before = logins(member.getId());
                long version = version(member.getId());
                Object sid = stored(window.refreshToken()).get("device_id");
                Runnable logout = () -> jdbc.update("UPDATE refresh_token SET rev_utc=CURRENT_TIMESTAMP WHERE user_id=? AND device_id=?", member.getId(), sid);
                Runnable bump = () -> jdbc.update("UPDATE users SET auth_version=auth_version+1 WHERE id=?", member.getId());

                var reply = overlapped(() -> { users.findByIdForUpdate(member.getId()); (loggedOut ? logout : bump).run(); }, request.send());

                assertEquals(loggedOut || i == 1 ? 401 : 409, reply.status(), request.name());
                if (loggedOut) assertEquals(1, logins(member.getId()).stream().filter(row -> row.get("rev_utc") == null).count(), request.name());
                else assertEquals(before, logins(member.getId()), request.name());
                assertEquals(loggedOut ? version : version + 1, version(member.getId()), request.name());
            }
        }
    }

    // --- 복구 코드 다시 받기의 비밀번호 ---

    /** 훔친 토큰만으로 복구 코드를 새로 받아 다시 확인하기를 되풀이하지 못한다(DEC-187). */
    @Test void newRecoveryCodesNeedTheCurrentPassword() throws Exception {
        var admin = enrolled();
        String access = session(admin.user(), ago(MINUTE)).accessToken();

        refused(400, "비밀번호가 맞지 않아요.", post("/api/admin/2fa/recovery-codes", access, Map.of("password", "wrong-pass-1")));
        for (Object body : new Object[]{Map.of(), Map.of("password", " "), null}) assertEquals(400, post("/api/admin/2fa/recovery-codes", access, body).status());

        assertEquals(List.of(1), passwordFailures(admin.id()), "빈 값은 세지 않는다");
        assertEquals(List.of(), audits("TWO_FACTOR_RECOVERY_CODES"));
        assertTrue(twoFactor.useRecoveryCode(admin.id(), admin.codes().get(0)), "예전 복구 코드가 그대로다");
    }

    @Test void wrongPasswordsForRecoveryCodesAlsoLockTheAppChange() throws Exception {
        var admin = enrolled();
        String access = session(admin.user(), ago(MINUTE)).accessToken();
        for (int i = 0; i < 5; i++) assertEquals(400, post("/api/admin/2fa/recovery-codes", access, Map.of("password", "wrong-pass-1")).status());

        refused(403, "현재 비밀번호를 여러 번 틀려 복구 코드 재발급을 잠시 막았어요. 15분 뒤에 다시 시도해 주세요.", post("/api/admin/2fa/recovery-codes", access, Map.of("password", PASSWORD)));
        refused(403, "현재 비밀번호를 여러 번 틀려 인증 앱 등록을 잠시 막았어요. 15분 뒤에 다시 시도해 주세요.", post("/api/admin/2fa/setup", access, Map.of("password", PASSWORD)));

        assertTrue(twoFactor.pending(admin.id()).isEmpty());
        assertTrue(twoFactor.useRecoveryCode(admin.id(), admin.codes().get(0)));
    }

    // --- 비밀 값 ---

    private static final String UNREADABLE_LOG = "2단계 인증의 저장한 비밀 값을 풀 수 없음, ADMIN_2FA_KEY 확인 필요: userId=";

    /** 서비스가 남긴 WARN 줄. 예외를 함께 남기면 그 문구에 값이 실릴 수 있어 없어야 한다. */
    private List<String> warnings(org.junit.jupiter.api.function.Executable action) {
        var lines = new ArrayList<String>();
        var appender = new AbstractAppender("warnings", null, null, false, Property.EMPTY_ARRAY) {
            @Override public void append(LogEvent event) {
                if (!event.getLoggerName().equals(kr.timebar.diary.operations.TwoFactorCodes.class.getName()) || event.getLevel() != org.apache.logging.log4j.Level.WARN) return;
                lines.add(event.getMessage().getFormattedMessage() + (event.getThrown() == null ? "" : event.getThrown()));
            }
        };
        appender.start();
        var loggers = ((LoggerContext) LogManager.getContext(false)).getConfiguration().getLoggers().values();
        for (var logger : loggers) logger.addAppender(appender, null, null);
        try { assertDoesNotThrow(action); } finally { for (var logger : loggers) logger.removeAppender(appender.getName()); }
        return lines;
    }

    /** 화면 출력을 보지 않는다. log4j2는 처음 잡은 System.out에 써서 OutputCaptureExtension에 로그가 들어오지 않는다. */
    @Test void nothingSecretIsRecorded() throws Exception {
        var logged = new StringBuffer();
        var appender = new AbstractAppender("secrets", null, null, false, Property.EMPTY_ARRAY) {
            @Override public void append(LogEvent event) { logged.append(event.getMessage().getFormattedMessage()).append(event.getThrown()).append('\n'); }
        };
        appender.start();
        var loggers = ((LoggerContext) LogManager.getContext(false)).getConfiguration().getLoggers().values();
        for (var logger : loggers) logger.addAppender(appender, null, null);
        try { recordsNoSecret(logged); } finally { for (var logger : loggers) logger.removeAppender(appender.getName()); }
    }
    private void recordsNoSecret(StringBuffer logged) throws Exception {
        var admin = admin(); String id = admin.getId();
        var secret = new HashSet<String>(Set.of(KEY, PASSWORD));
        String challenge = challenge(admin); secret.add(challenge);
        secret.add(ok(post("/api/auth/2fa/setup", null, Map.of("challenge", challenge))).text("key"));
        String wrong = wrongCode(id), first = newAppCode(id); secret.addAll(List.of(wrong, first));
        post("/api/auth/2fa/confirm", null, Map.of("challenge", challenge, "code", wrong));
        var done = ok(post("/api/auth/2fa/confirm", null, Map.of("challenge", challenge, "code", first)));
        done.data().path("recoveryCodes").forEach(code -> secret.add(code.asString()));
        for (int i = 0; i < 5; i++) post("/api/admin/2fa/verify", done.text("accessToken"), Map.of("recoveryCode", "WRONG" + i));
        jdbc.update("DELETE FROM login_throttle");
        var again = ok(post("/api/admin/2fa/verify", done.text("accessToken"), Map.of("recoveryCode", done.data().path("recoveryCodes").path(0).asString())));
        secret.add(ok(post("/api/admin/2fa/setup", again.text("accessToken"), Map.of("password", PASSWORD))).text("key"));
        String second = newAppCode(id); secret.add(second);
        var changed = ok(post("/api/admin/2fa/confirm", again.text("accessToken"), Map.of("code", second)));
        changed.data().path("recoveryCodes").forEach(code -> secret.add(code.asString()));
        ok(post("/api/admin/2fa/recovery-codes", changed.text("accessToken"), Map.of("password", PASSWORD))).data().path("recoveryCodes").forEach(code -> secret.add(code.asString()));
        for (var reply : List.of(done, again, changed)) secret.addAll(List.of(reply.text("accessToken"), reply.text("refreshToken")));
        for (String code : List.copyOf(secret)) secret.add(TokenHashSupporter.sha256Hex(code));

        for (String action : List.of("TWO_FACTOR_REGISTER", "TWO_FACTOR_VERIFY", "TWO_FACTOR_LOCK", "TWO_FACTOR_RECOVERY_CODES")) assertFalse(audits(action).isEmpty(), action);
        String recorded = jdbc.queryForList("SELECT payload FROM feature_record", String.class) + mapper.writeValueAsString(settings.export(id)) + logged;
        for (String value : secret) assertFalse(recorded.contains(value), "비밀 값이 기록에 남았다(길이 " + value.length() + ")");
        assertFalse(recorded.contains("otpauth"));
        org.slf4j.LoggerFactory.getLogger(kr.timebar.diary.operations.TwoFactorCodes.class).info("갈무리 확인");
        assertTrue(logged.toString().contains("갈무리 확인"), "로그가 이 시험에 들어와야 한다");
    }
}
