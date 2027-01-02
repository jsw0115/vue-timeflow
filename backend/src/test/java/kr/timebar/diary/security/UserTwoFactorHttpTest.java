// 일반 사용자의 2단계 인증 켜기·바꾸기·끄기와, 등록한 뒤의 로그인·갱신·비밀번호 변경·탈퇴 신청의 코드 확인, 최고 관리자의 초기화를 실제 보안 필터·SQL 트랜잭션으로 검증한다(DEC-270).
package kr.timebar.diary.security;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import kr.timebar.diary.TimebarDiaryApplication;
import kr.timebar.diary.auth.AccountRecoveryStore;
import kr.timebar.diary.auth.AdminTwoFactorStore;
import kr.timebar.diary.auth.AuthService;
import kr.timebar.diary.auth.SignupLimiter;
import kr.timebar.diary.auth.Totp;
import kr.timebar.diary.auth.TwoFactorSecrets;
import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.auth.UserRole;
import kr.timebar.diary.auth.dto.TokenPairResponse;
import kr.timebar.diary.common.TokenHashSupporter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.MockMvcPrint;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

@SpringBootTest(classes = TimebarDiaryApplication.class, properties = {
        "spring.config.location=optional:classpath:/user-two-factor-isolation-test.yml",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.url=jdbc:h2:mem:user_two_factor;MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        // MySQL의 기본 수준(REPEATABLE READ)은 첫 일반 조회에서 모든 표의 읽기 시점을 고정한다. H2는 그 수준에서 표마다 처음 읽을 때 고정하고, SERIALIZABLE이라야 첫 문장에서 모두 고정한다
        "spring.datasource.hikari.transaction-isolation=TRANSACTION_SERIALIZABLE",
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
        "app.security.jwt.secret=user-two-factor-test-secret-at-least-32-bytes",
        "app.security.admin-2fa.enabled=true",
        "app.security.admin-2fa.key=" + UserTwoFactorHttpTest.KEY,
        "management.health.redis.enabled=false"})
@AutoConfigureMockMvc(print = MockMvcPrint.NONE) // 실패할 때 요청 본문(코드·확인표)을 출력에 남기지 않는다
@Timeout(120)
class UserTwoFactorHttpTest {
    static final String KEY = "fake-test-only-two-factor-key-32-bytes";
    private static final TwoFactorSecrets SECRETS = new TwoFactorSecrets(KEY);
    private static final String PASSWORD = "right-pass-1",
            CHALLENGE_ENDED = "로그인을 이어갈 수 없어요. 비밀번호부터 다시 입력해 주세요.",
            WRONG_RECOVERY = "복구 코드가 맞지 않아요. 이미 쓴 코드인지 확인해 주세요.";

    @Autowired MockMvc mvc;
    @Autowired SignupLimiter signupLimiter;
    @Autowired kr.timebar.diary.auth.AuthController authController;
    @Autowired ObjectMapper mapper;
    @Autowired JdbcTemplate jdbc;
    @Autowired AuthService auth;
    @Autowired UserRepository users;
    @Autowired AdminTwoFactorStore twoFactor;
    @Autowired AccountRecoveryStore recovery;
    @Autowired AdminTwoFactorProperties properties;
    @Autowired JwtTokenProvider jwt;
    @Autowired PlatformTransactionManager transactions;

    record Reply(int status, JsonNode body, Cookie cookie) {
        JsonNode data() { return body.path("data"); }
        List<String> keys() { var keys = new ArrayList<String>(); data().propertyNames().forEach(keys::add); return keys; }
        String text(String key) { return data().path(key).asString(); }
    }
    /** 인증 앱을 등록한 일반 사용자. codes는 복구 코드다. */
    record Enrolled(UserEntity user, List<String> codes) { String id() { return user.getId(); } }

    @BeforeEach void clean() {
        properties.setEnabled(true);
        ReflectionTestUtils.setField(signupLimiter, "tries", new java.util.HashMap<>());
        ReflectionTestUtils.setField(ReflectionTestUtils.getField(authController, "loginFailures"), "tries", new java.util.HashMap<>());
        for (String table : List.of("mentor_evidence", "mentor_application", "admin_totp", "admin_recovery_code", "user_role", "refresh_token", "login_session", "account_recovery", "login_throttle", "feature_record", "users")) jdbc.update("DELETE FROM " + table);
    }

    private Reply call(HttpMethod method, String path, String token, Object body) throws Exception {
        var request = request(method, path);
        if (token != null) request.header("Authorization", "Bearer " + token);
        if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body));
        var response = mvc.perform(request).andReturn().getResponse();
        String text = response.getContentAsString(StandardCharsets.UTF_8);
        return new Reply(response.getStatus(), text.isEmpty() ? mapper.createObjectNode() : mapper.readTree(text), response.getCookie("tb_device"));
    }
    private Reply post(String path, String token, Object body) throws Exception { return call(HttpMethod.POST, path, token, body); }
    private Reply login(UserEntity user) throws Exception { return post("/api/auth/login", null, Map.of("email", user.getEmail(), "password", PASSWORD)); }
    private Reply verify(Object body) throws Exception { return post("/api/auth/2fa/verify", null, body); }
    private Reply refresh(String token) throws Exception { return post("/api/auth/refresh", null, Map.of("refreshToken", token)); }
    private static Reply ok(Reply reply) { assertEquals(200, reply.status(), reply.body().path("message").asString()); return reply; }
    private static void refused(int status, String message, Reply reply) {
        assertEquals(status, reply.status(), reply.body().path("message").asString()); // 본문 전체는 남기지 않는다(토큰·복구 코드)
        if (message != null) assertEquals(message, reply.body().path("message").asString());
        assertTrue(reply.data().isNull() || reply.data().isMissingNode(), "거절한 답에는 아무것도 없다");
        assertNull(reply.cookie());
    }
    private int profile(String access) throws Exception { return call(HttpMethod.GET, "/api/user/profile", access, null).status(); }

    private UserEntity member() throws Exception {
        String email = UUID.randomUUID() + "@example.test";
        assertEquals(201, post("/api/auth/signup", null, Map.of("email", email, "nickname", "홍길동", "password", PASSWORD, "agreeTerms", true, "agreePrivacy", true, "over14", true)).status());
        return users.findByEmail(email).orElseThrow();
    }
    private Enrolled enrolled() throws Exception {
        var user = member();
        var codes = TwoFactorSecrets.newRecoveryCodes();
        enroll(user.getId(), codes);
        return new Enrolled(user, codes);
    }
    private void enroll(String id, List<String> codes) {
        twoFactor.savePending(id, SECRETS.encrypt(TwoFactorSecrets.newSecret()));
        twoFactor.register(id, 0);
        twoFactor.replaceRecoveryCodes(id, codes);
    }
    private static long ago(Duration age) { return Instant.now().minus(age).getEpochSecond(); }
    /** 코드를 a2에 확인한 로그인. */
    private TokenPairResponse session(UserEntity user, Long a2) { return auth.startSession(users.findById(user.getId()).orElseThrow(), UUID.randomUUID().toString(), a2).getKey(); }
    private Long a2(String token) { var value = jwt.parse(token).get("a2", Number.class); return value == null ? null : value.longValue(); }
    private static long step() { return Instant.now().getEpochSecond() / 30; }
    /** 등록한 앱에 지금 보이는 코드. 이미 쓴 칸을 지워 30초를 기다리지 않는다. */
    private String appCode(String user) {
        jdbc.update("UPDATE admin_totp SET last_step=0 WHERE user_id=? AND last_step IS NOT NULL", user);
        return Totp.code(SECRETS.decrypt(twoFactor.secret(user).orElseThrow()), step());
    }
    private String wrongCode(String user) {
        var near = new HashSet<String>();
        for (var stored : List.of(twoFactor.secret(user), twoFactor.pending(user))) stored.map(SECRETS::decrypt).ifPresent(secret -> { for (long at = step() - 2; at <= step() + 2; at++) near.add(Totp.code(secret, at)); });
        for (int code = 0; ; code++) if (!near.contains("%06d".formatted(code))) return "%06d".formatted(code);
    }
    private String challenge(UserEntity user) throws Exception { return ok(login(user)).text("challenge"); }
    private int liveTokens(String user) { return jdbc.queryForObject("SELECT COUNT(*) FROM refresh_token WHERE user_id=? AND rev_utc IS NULL", Integer.class, user); }
    private int audits(String action) { return jdbc.queryForObject("SELECT COUNT(*) FROM feature_record WHERE payload LIKE ?", Integer.class, "%" + action + "%"); }

    /** change를 한 다른 요청이 커밋하기 전에 request를 시작하고 그 답을 돌려준다. */
    private Reply overlapped(Runnable change, Callable<Reply> request) throws Exception {
        var pool = Executors.newSingleThreadExecutor();
        try {
            Future<Reply> running = new TransactionTemplate(transactions).execute(status -> {
                change.run();
                var started = pool.submit(request);
                try { Thread.sleep(500); } catch (InterruptedException e) { throw new IllegalStateException(e); }
                assertFalse(started.isDone(), "앞 요청이 커밋하기 전에 끝나면 겹친 것이 아니다");
                return started;
            });
            return running.get(20, TimeUnit.SECONDS);
        } finally { pool.shutdownNow(); }
    }

    // --- 로그인과 갱신 ---

    @Test void withoutAnAppTheSignInIsUnchanged() throws Exception {
        var user = member();
        var done = ok(login(user));
        assertEquals(List.of("userId", "email", "nickname", "role", "accessToken", "refreshToken"), done.keys());
        assertNotNull(done.cookie());
        assertNull(a2(done.text("accessToken")));
        ok(refresh(done.text("refreshToken")));
    }

    @Test void aRegisteredUserSignsInWithACode() throws Exception {
        var me = enrolled();
        var first = ok(login(me.user()));
        assertEquals(List.of("twoFactor", "challenge"), first.keys());
        assertEquals("code", first.text("twoFactor"));
        assertNull(first.cookie());
        assertEquals(0, liveTokens(me.id()));

        long before = ago(Duration.ZERO);
        var done = ok(verify(Map.of("challenge", first.text("challenge"), "code", appCode(me.id()))));
        assertEquals(List.of("userId", "email", "nickname", "role", "accessToken", "refreshToken", "failedBefore", "recoveryLeft"), done.keys());
        assertEquals("USER", done.text("role"));
        assertNotNull(done.cookie());
        assertTrue(a2(done.text("accessToken")) >= before);
        assertEquals(200, profile(done.text("accessToken")));
        var next = ok(refresh(done.text("refreshToken")));
        assertEquals(a2(done.text("accessToken")), a2(next.text("accessToken")), "갱신은 확인 시각을 그대로 옮긴다");
    }

    @Test void aRecoveryCodeSignsInOnce() throws Exception {
        var me = enrolled();
        String challenge = challenge(me.user());
        var done = ok(verify(Map.of("challenge", challenge, "recoveryCode", me.codes().get(0))));
        assertEquals(9, done.data().path("recoveryLeft").asInt());
        assertEquals(200, profile(done.text("accessToken")));
        refused(400, WRONG_RECOVERY, verify(Map.of("challenge", challenge, "recoveryCode", me.codes().get(0))));
    }

    /** 로그인 단계의 등록은 관리자에게만 있다. */
    @Test void theSignInSetupIsForAdministratorsOnly() throws Exception {
        var me = enrolled();
        String challenge = challenge(me.user());
        refused(401, CHALLENGE_ENDED, post("/api/auth/2fa/setup", null, Map.of("challenge", challenge)));
        refused(401, CHALLENGE_ENDED, post("/api/auth/2fa/confirm", null, Map.of("challenge", challenge, "code", appCode(me.id()))));
    }

    @Test void aChallengeEndsWhenTheAppIsGone() throws Exception {
        var me = enrolled();
        String challenge = challenge(me.user());
        twoFactor.deleteAll(me.id());
        refused(401, CHALLENGE_ENDED, verify(Map.of("challenge", challenge, "recoveryCode", me.codes().get(0))));
    }

    @Test void aRegisteredAccountNeedsACheckedToken() throws Exception {
        var user = member();
        var plain = session(user, null);
        enroll(user.getId(), TwoFactorSecrets.newRecoveryCodes());
        assertEquals(401, refresh(plain.refreshToken()).status());
        assertEquals(1, liveTokens(user.getId()), "거절한 갱신은 토큰을 바꾸지 않는다");
        assertThrows(IllegalStateException.class, () -> session(user, null));
        ok(refresh(session(user, ago(Duration.ofDays(20))).refreshToken()));
    }

    /** 확인 시각이 있어도 일반 사용자에게 관리자 화면은 열리지 않고, 로그인마다 감사에 남기지 않는다. */
    @Test void aCodeGivesNoAdministratorAuthority() throws Exception {
        var me = enrolled();
        String access = ok(verify(Map.of("challenge", challenge(me.user()), "code", appCode(me.id())))).text("accessToken");
        for (String path : List.of("/api/admin/stats", "/api/admin/users", "/api/admin/2fa")) assertEquals(403, call(HttpMethod.GET, path, access, null).status(), path);
        assertEquals(403, post("/api/admin/2fa/verify", access, Map.of("code", appCode(me.id()))).status());
        assertEquals(0, audits("TWO_FACTOR_VERIFY"));
    }

    /** ADMIN_2FA_ENABLED는 관리자에게만 적용된다. */
    @Test void turningTheAdministratorSwitchOffKeepsTheCheck() throws Exception {
        var me = enrolled();
        properties.setEnabled(false);
        var first = ok(login(me.user()));
        assertEquals(List.of("twoFactor", "challenge"), first.keys());
        ok(verify(Map.of("challenge", first.text("challenge"), "code", appCode(me.id()))));
        ok(verify(Map.of("challenge", first.text("challenge"), "recoveryCode", me.codes().get(0))));
        assertEquals(401, refresh(unchecked(me)).status());
    }
    /** 등록하기 전에 받은 것과 같은, 확인 시각이 없는 refresh 토큰. */
    private String unchecked(Enrolled me) {
        byte[] secret = twoFactor.secret(me.id()).orElseThrow();
        jdbc.update("UPDATE admin_totp SET secret_enc=NULL WHERE user_id=?", me.id());
        String token = session(me.user(), null).refreshToken();
        jdbc.update("UPDATE admin_totp SET secret_enc=? WHERE user_id=?", secret, me.id());
        return token;
    }

    @ParameterizedTest(name = "{0}") @ValueSource(strings = {"login", "refresh"})
    void aRequestThatWaitedForTheRegistrationNeedsTheCode(String kind) throws Exception {
        var user = member();
        String refreshToken = session(user, null).refreshToken();
        var reply = overlapped(() -> { users.findByIdForUpdate(user.getId()); enroll(user.getId(), TwoFactorSecrets.newRecoveryCodes()); },
                () -> kind.equals("login") ? login(user) : refresh(refreshToken));
        if (kind.equals("login")) assertEquals(List.of("twoFactor", "challenge"), ok(reply).keys());
        else assertEquals(401, reply.status());
    }

    // --- 스스로 켜고 바꾸고 끄기 ---

    private static final String LOCKED = "코드를 여러 번 틀려 15분 동안 막았어요. 복구 코드는 쓸 수 있어요", WRONG_PASSWORD = "비밀번호가 맞지 않아요.",
            NOT_REGISTERED = "아직 인증 앱을 등록하지 않았어요. 인증 앱을 먼저 등록해 주세요.", ADMIN_ONLY = "관리자 계정은 관리자 화면에서 관리해요.";
    private Reply my(String step, String access, Object body) throws Exception { return post("/api/user/2fa/" + step, access, body); }
    private Reply status(String access) throws Exception { return ok(call(HttpMethod.GET, "/api/user/2fa", access, null)); }
    private String newAppCode(String user) { return Totp.code(SECRETS.decrypt(twoFactor.pending(user).orElseThrow()), step()); }
    private static Map<String, Object> with(String key, String value) { return Map.of("currentPassword", PASSWORD, key, value); }
    private int failures(String type, String user) {
        return jdbc.queryForList("SELECT fail_cnt FROM login_throttle WHERE key_type=? AND key_val=?", Integer.class, type, user).stream().findFirst().orElse(0);
    }
    private int rows(String user) {
        return jdbc.queryForObject("SELECT (SELECT COUNT(*) FROM admin_totp WHERE user_id=?) + (SELECT COUNT(*) FROM admin_recovery_code WHERE user_id=?)", Integer.class, user, user);
    }
    /** 등록하고 코드로 로그인한 상태. */
    private String signedIn(Enrolled me) { return session(me.user(), ago(Duration.ofMinutes(1))).accessToken(); }

    @Test void turningItOnKeepsOnlyThisLogin() throws Exception {
        var user = member();
        String here = session(user, null).accessToken(), elsewhere = session(user, null).accessToken();
        assertEquals(mapper.readTree("{\"enrolled\":false,\"required\":false,\"available\":true,\"managedByAdmin\":false,\"recoveryLeft\":0,\"locked\":false}"), status(here).data());

        var setup = ok(my("setup", here, Map.of("currentPassword", PASSWORD)));
        assertEquals(List.of("key", "otpauthUri"), setup.keys());
        assertTrue(setup.text("otpauthUri").contains(user.getEmail().replace("@", "%40")));
        assertFalse(status(here).data().path("enrolled").asBoolean(), "코드를 확인하기 전에는 등록이 아니다");
        assertEquals(List.of("userId", "email", "nickname", "role", "accessToken", "refreshToken"), ok(login(user)).keys());

        long before = ago(Duration.ZERO);
        var done = ok(my("confirm", here, Map.of("code", newAppCode(user.getId()))));
        assertEquals(List.of("accessToken", "refreshToken", "recoveryCodes"), done.keys());
        assertEquals(10, done.data().path("recoveryCodes").size());
        assertNotNull(done.cookie());
        assertTrue(a2(done.text("accessToken")) >= before);
        assertEquals(List.of(200, 401, 401), List.of(profile(done.text("accessToken")), profile(here), profile(elsewhere)));
        ok(refresh(done.text("refreshToken")));
        assertEquals(List.of("twoFactor", "challenge"), ok(login(user)).keys());
        assertEquals(mapper.readTree("{\"enrolled\":true,\"required\":true,\"available\":true,\"managedByAdmin\":false,\"recoveryLeft\":10,\"locked\":false}"), status(done.text("accessToken")).data());
        assertEquals(1, audits("TWO_FACTOR_REGISTER"));
    }

    @Test void onlyTheLastSetupCounts() throws Exception {
        var user = member();
        String access = session(user, null).accessToken();
        ok(my("setup", access, Map.of("currentPassword", PASSWORD)));
        String first = newAppCode(user.getId());
        ok(my("setup", access, Map.of("currentPassword", PASSWORD)));
        if (!first.equals(newAppCode(user.getId()))) refused(400, null, my("confirm", access, Map.of("code", first)));
        ok(my("confirm", access, Map.of("code", newAppCode(user.getId()))));
        refused(401, null, my("confirm", access, Map.of("code", appCode(user.getId()))));
    }

    @ParameterizedTest(name = "{0}") @ValueSource(strings = {"code", "recoveryCode"})
    void theOldAppWorksUntilTheNewOneIsConfirmed(String proof) throws Exception {
        var me = enrolled();
        String access = signedIn(me);
        refused(400, null, my("setup", access, Map.of("currentPassword", PASSWORD)));
        ok(my("setup", access, with(proof, proof.equals("code") ? appCode(me.id()) : me.codes().get(0))));
        ok(verify(Map.of("challenge", challenge(me.user()), "code", appCode(me.id()))));
        String old = appCode(me.id());

        var done = ok(my("confirm", access, Map.of("code", newAppCode(me.id()))));

        assertEquals(401, profile(access));
        assertEquals(200, profile(done.text("accessToken")));
        if (!old.equals(appCode(me.id()))) refused(400, null, verify(Map.of("challenge", challenge(me.user()), "code", old)));
        ok(verify(Map.of("challenge", challenge(me.user()), "code", appCode(me.id()))));
        refused(400, WRONG_RECOVERY, verify(Map.of("challenge", challenge(me.user()), "recoveryCode", me.codes().get(5))));
    }

    @ParameterizedTest(name = "{0}") @ValueSource(strings = {"code", "recoveryCode"})
    void turningItOffKeepsOnlyThisLogin(String proof) throws Exception {
        var me = enrolled();
        String here = signedIn(me), elsewhere = signedIn(me);

        var done = ok(my("disable", here, with(proof, proof.equals("code") ? appCode(me.id()) : me.codes().get(0))));

        assertEquals(List.of("accessToken", "refreshToken"), done.keys());
        assertNotNull(done.cookie());
        assertNull(a2(done.text("accessToken")));
        assertEquals(List.of(200, 401, 401), List.of(profile(done.text("accessToken")), profile(here), profile(elsewhere)));
        ok(refresh(done.text("refreshToken")));
        assertEquals(0, rows(me.id()));
        assertEquals(List.of("userId", "email", "nickname", "role", "accessToken", "refreshToken"), ok(login(me.user())).keys());
        assertEquals(1, audits("TWO_FACTOR_DISABLE"));
    }

    @Test void newRecoveryCodesNeedThePasswordAndTheApp() throws Exception {
        var me = enrolled();
        String access = signedIn(me);
        refused(400, null, my("recovery-codes", access, with("recoveryCode", me.codes().get(0))));
        refused(400, null, my("recovery-codes", access, Map.of("currentPassword", PASSWORD)));
        var done = ok(my("recovery-codes", access, with("code", appCode(me.id()))));
        assertEquals(List.of("recoveryCodes"), done.keys());
        assertNull(done.cookie());
        assertEquals(200, profile(access), "로그인은 그대로다");
        refused(400, WRONG_RECOVERY, verify(Map.of("challenge", challenge(me.user()), "recoveryCode", me.codes().get(0))));
        ok(verify(Map.of("challenge", challenge(me.user()), "recoveryCode", done.data().path("recoveryCodes").path(0).asString())));
    }

    /** 관리자 화면의 10분 재확인을 이 경로로 대신하지 못한다. */
    @Test void administratorsOnlyReadHere() throws Exception {
        var me = enrolled();
        jdbc.update("UPDATE users SET role='ADMIN' WHERE id=?", me.id());
        String access = signedIn(me);
        var state = status(access).data();
        assertEquals(List.of(true, true, true), List.of(state.path("managedByAdmin").asBoolean(), state.path("enrolled").asBoolean(), state.path("required").asBoolean()));
        String code = appCode(me.id());
        refused(409, ADMIN_ONLY, my("setup", access, with("code", code)));
        refused(409, ADMIN_ONLY, my("confirm", access, Map.of("code", code)));
        refused(409, ADMIN_ONLY, my("recovery-codes", access, with("code", code)));
        refused(409, ADMIN_ONLY, my("disable", access, with("code", code)));
        assertEquals(11, rows(me.id()));
        ok(verify(Map.of("challenge", challenge(me.user()), "code", code)));
    }

    /** 거절될 요청은 코드를 쓰지 않는다. */
    @Test void refusalsDoNotUseUpTheCode() throws Exception {
        var user = member();
        String plain = session(user, null).accessToken();
        refused(400, null, my("setup", plain, with("code", "000000")));
        refused(400, null, my("setup", plain, with("recoveryCode", "ABCD")));
        refused(409, null, my("confirm", plain, Map.of("code", "000000")));
        for (String step : List.of("recovery-codes", "disable")) refused(409, NOT_REGISTERED, my(step, plain, with("code", "000000")));

        var me = enrolled();
        String access = signedIn(me), code = appCode(me.id());
        for (String step : List.of("setup", "disable")) {
            refused(400, WRONG_PASSWORD, my(step, access, Map.of("currentPassword", "wrong-pass-1", "recoveryCode", me.codes().get(0))));
            refused(400, null, my(step, access, Map.of("currentPassword", PASSWORD, "code", code, "recoveryCode", me.codes().get(0))));
            refused(400, null, my(step, access, Map.of("currentPassword", PASSWORD, "code", code, "other", "x")));
            refused(400, WRONG_PASSWORD, my(step, access, Map.of("currentPassword", "x".repeat(73), "code", code)));
            refused(401, null, my(step, null, with("code", code)));
        }
        assertEquals(10, twoFactor.recoveryLeft(me.id()));
        ok(my("disable", access, with("code", code)));
    }

    @Test void wrongPasswordsAndWrongCodesAreCountedApart() throws Exception {
        var me = enrolled();
        String access = signedIn(me);
        for (int i = 0; i < 5; i++) refused(400, null, my("disable", access, with("code", wrongCode(me.id()))));
        assertEquals(List.of(5, 0, 0), List.of(failures("CODE_CHECK", me.id()), failures("PASSWORD", me.id()), failures("ADMIN_2FA", me.id())));
        assertTrue(status(access).data().path("locked").asBoolean());
        refused(403, LOCKED, my("recovery-codes", access, with("code", appCode(me.id()))));
        ok(verify(Map.of("challenge", challenge(me.user()), "code", appCode(me.id()))));
        for (int i = 0; i < 4; i++) refused(400, WRONG_PASSWORD, my("disable", access, Map.of("currentPassword", "wrong-pass-1", "recoveryCode", me.codes().get(0))));
        assertEquals(1, audits("TWO_FACTOR_LOCK"));
        ok(my("disable", access, with("recoveryCode", me.codes().get(0))));

        var other = enrolled();
        String window = signedIn(other);
        for (int i = 0; i < 5; i++) refused(400, WRONG_PASSWORD, my("disable", window, Map.of("currentPassword", "wrong-pass-1", "code", "000000")));
        refused(403, "현재 비밀번호를 여러 번 틀려 2단계 인증 끄는 일을 잠시 막았어요. 15분 뒤에 다시 시도해 주세요.", my("disable", window, with("recoveryCode", other.codes().get(0))));
        assertEquals(10, twoFactor.recoveryLeft(other.id()));
    }

    /** 잠금을 기다리는 사이 끝난 로그인은 아무것도 바꾸지 못한다. */
    @ParameterizedTest(name = "{0}") @ValueSource(strings = {"setup", "confirm", "recovery-codes", "disable"})
    void aLoginThatEndedWhileWaitingIsRefused(String step) throws Exception {
        var me = enrolled();
        String access = signedIn(me);
        twoFactor.savePending(me.id(), SECRETS.encrypt(TwoFactorSecrets.newSecret()));
        var body = step.equals("confirm") ? Map.<String, Object>of("code", newAppCode(me.id())) : with("code", appCode(me.id()));
        var reply = overlapped(() -> { users.findByIdForUpdate(me.id()); jdbc.update("UPDATE refresh_token SET rev_utc=CURRENT_TIMESTAMP WHERE user_id=?", me.id()); }, () -> my(step, access, body));
        refused(401, null, reply);
        assertEquals(0, liveTokens(me.id()));
        assertEquals(11, rows(me.id()));
        assertTrue(twoFactor.pending(me.id()).isPresent());
    }

    @Test void withTheAdministratorSwitchOffItStillWorks() throws Exception {
        properties.setEnabled(false);
        var user = member();
        String access = session(user, null).accessToken();
        ok(my("setup", access, Map.of("currentPassword", PASSWORD)));
        access = ok(my("confirm", access, Map.of("code", newAppCode(user.getId())))).text("accessToken");
        assertTrue(status(access).data().path("required").asBoolean());
        ok(my("disable", access, with("code", appCode(user.getId()))));
    }

    @Test void nothingSecretIsInTheAuditOrTheDownload() throws Exception {
        var user = member();
        String access = session(user, null).accessToken();
        var secret = new ArrayList<String>(List.of(PASSWORD, KEY));
        secret.add(ok(my("setup", access, Map.of("currentPassword", PASSWORD))).text("key"));
        secret.add(newAppCode(user.getId()));
        var done = ok(my("confirm", access, Map.of("code", secret.get(3))));
        done.data().path("recoveryCodes").forEach(code -> { secret.add(code.asString()); secret.add(TokenHashSupporter.sha256Hex(code.asString())); });
        String download = call(HttpMethod.GET, "/api/user/data/export", done.text("accessToken"), null).body().toString();
        ok(my("disable", done.text("accessToken"), with("recoveryCode", secret.get(4))));
        String recorded = download + jdbc.queryForList("SELECT payload FROM feature_record", String.class);
        for (String value : secret) assertFalse(recorded.contains(value), "비밀 값이 기록에 남았다(길이 " + value.length() + ")");
        assertFalse(recorded.contains("otpauth"));
    }

    // --- 비밀번호 변경과 탈퇴 신청 ---

    private static final String NEW_PASSWORD = "changed-pass-1", CODE_NEEDED = "인증 앱 코드를 입력해 주세요", WITHDRAWAL = "/api/user/withdrawal";
    private Reply change(String access, Map<String, Object> proof) throws Exception {
        var body = new java.util.HashMap<String, Object>(Map.of("currentPassword", PASSWORD, "newPassword", NEW_PASSWORD));
        body.putAll(proof);
        return call(HttpMethod.PUT, "/api/user/password", access, body);
    }
    private Reply withdraw(String access, Map<String, Object> proof) throws Exception {
        var body = new java.util.HashMap<String, Object>(Map.of("password", PASSWORD));
        body.putAll(proof);
        return post(WITHDRAWAL, access, body);
    }
    private String hash(String user) { return users.findById(user).orElseThrow().getPasswordHash(); }
    private boolean requested(String user) { return users.findById(user).orElseThrow().getWithdrawalRequestedUtc() != null; }

    @Test void withoutAnAppThePasswordAloneIsEnough() throws Exception {
        var user = member();
        var changed = ok(change(session(user, null).accessToken(), Map.of()));
        assertEquals(List.of("accessToken", "refreshToken"), changed.keys());
        var other = member();
        ok(withdraw(session(other, null).accessToken(), Map.of()));
        assertTrue(requested(other.getId()));
    }

    @Test void changingThePasswordNeedsTheCode() throws Exception {
        var me = enrolled();
        long checkedAt = ago(Duration.ofDays(3));
        String access = session(me.user(), checkedAt).accessToken(), before = hash(me.id()), code = appCode(me.id());
        refused(400, CODE_NEEDED, change(access, Map.of()));
        refused(400, null, change(access, Map.of("code", code, "recoveryCode", me.codes().get(0))));
        refused(400, null, change(access, Map.of("code", wrongCode(me.id()))));
        assertEquals(List.of(1, 0), List.of(failures("CODE_CHECK", me.id()), failures("PASSWORD", me.id())));
        refused(400, null, change(access, Map.of("code", code, "newPassword", "short"))); // 규칙에 맞지 않는 새 비밀번호는 코드를 쓰지 않는다
        assertEquals(before, hash(me.id()));

        var done = ok(change(access, Map.of("code", code)));

        assertNotEquals(before, hash(me.id()));
        assertEquals(checkedAt, a2(done.text("accessToken")), "확인 시각은 요청한 토큰의 것이다");
        assertEquals(List.of(200, 401), List.of(profile(done.text("accessToken")), profile(access)));
    }

    @Test void aRecoveryCodeAlsoConfirmsAPasswordChange() throws Exception {
        var me = enrolled();
        ok(change(signedIn(me), Map.of("recoveryCode", me.codes().get(0))));
        assertEquals(9, twoFactor.recoveryLeft(me.id()));
        refused(400, WRONG_RECOVERY, withdraw(signedIn(me), Map.of("password", NEW_PASSWORD, "recoveryCode", me.codes().get(0))));
    }

    @Test void withdrawingNeedsTheCodeOnce() throws Exception {
        var me = enrolled();
        String access = signedIn(me);
        refused(400, CODE_NEEDED, withdraw(access, Map.of()));
        refused(400, null, withdraw(access, Map.of("code", wrongCode(me.id()))));
        assertEquals(1, failures("CODE_CHECK", me.id()), "틀린 횟수는 오류 응답에도 남는다");
        assertFalse(requested(me.id()));

        var first = ok(withdraw(access, Map.of("code", appCode(me.id()))));
        assertTrue(requested(me.id()));
        assertEquals(first.data(), ok(withdraw(access, Map.of())).data(), "이미 신청했으면 코드 없이 처음 시각을 준다");
    }

    /** 남는 최고 관리자가 없어 거절된 신청은 코드를 쓰지 않는다. */
    @Test void anAdministratorNeedsTheCodeWhileTheSwitchIsOn() throws Exception {
        var me = enrolled();
        jdbc.update("UPDATE users SET role='ADMIN' WHERE id=?", me.id());
        String access = signedIn(me), code = appCode(me.id());
        refused(400, CODE_NEEDED, change(access, Map.of()));
        refused(409, null, withdraw(access, Map.of("code", code)));
        access = ok(change(access, Map.of("code", code))).text("accessToken");

        properties.setEnabled(false);
        ok(call(HttpMethod.PUT, "/api/user/password", access, Map.of("currentPassword", NEW_PASSWORD, "newPassword", PASSWORD)));
    }

    // --- 최고 관리자의 초기화와 역할·상태 ---

    private static final Map<String, Object> CONFIRM = Map.of("currentPassword", PASSWORD);
    /** 인증 앱을 등록한 최고 관리자. */
    private Enrolled superAdmin() throws Exception {
        var boss = enrolled();
        jdbc.update("UPDATE users SET role='ADMIN' WHERE id=?", boss.id());
        return boss;
    }
    private Reply reset(String user, String access, Object body) throws Exception { return post("/api/admin/users/" + user + "/2fa-reset", access, body); }
    private Reply roles(String user, String access, List<String> roles) throws Exception {
        return call(HttpMethod.PUT, "/api/admin/users/" + user + "/roles", access, Map.of("roles", roles, "currentPassword", PASSWORD));
    }
    private int storedRoles(String user) { return jdbc.queryForObject("SELECT COUNT(*) FROM user_role WHERE user_id=?", Integer.class, user); }

    @ParameterizedTest(name = "스위치 {0}") @ValueSource(booleans = {true, false})
    void aSuperAdminResetsAnOrdinaryAccount(boolean enabled) throws Exception {
        properties.setEnabled(enabled);
        var target = enrolled(); var boss = superAdmin(); var ops = superAdmin(); var plain = member();
        jdbc.update("INSERT INTO user_role (user_id, role, granted_at) VALUES (?, 'ADMIN_OPS', CURRENT_TIMESTAMP)", ops.id());
        String asBoss = signedIn(boss), window = signedIn(target), challenge = challenge(target.user());
        for (int i = 0; i < 5; i++) {
            refused(400, null, verify(Map.of("challenge", challenge, "code", wrongCode(target.id()))));
            refused(400, null, my("disable", window, with("code", wrongCode(target.id()))));
        }
        refused(403, null, reset(target.id(), signedIn(ops), CONFIRM));
        refused(409, null, reset(boss.id(), asBoss, CONFIRM));
        refused(409, "인증 앱을 등록하지 않은 계정이에요.", reset(plain.getId(), asBoss, CONFIRM));
        refused(400, WRONG_PASSWORD, reset(target.id(), asBoss, Map.of("currentPassword", "wrong-pass-1")));
        assertEquals(11, rows(target.id()));

        var row = ok(reset(target.id(), asBoss, CONFIRM));

        assertFalse(row.data().has("twoFactor"));
        assertEquals(List.of(0, 0, 0), List.of(rows(target.id()), failures("ADMIN_2FA", target.id()), failures("CODE_CHECK", target.id())));
        assertEquals(401, profile(window));
        refused(401, CHALLENGE_ENDED, verify(Map.of("challenge", challenge, "recoveryCode", target.codes().get(0))));
        assertEquals(List.of("userId", "email", "nickname", "role", "accessToken", "refreshToken"), ok(login(target.user())).keys());
        assertEquals(1, audits("TWO_FACTOR_RESET"));
    }

    /** 로그아웃한 관리자의 토큰으로는 스위치를 끈 서버에서도 초기화하지 못한다. */
    @Test void aResetNeedsALiveLoginWithTheSwitchOffToo() throws Exception {
        properties.setEnabled(false);
        var target = enrolled(); var boss = superAdmin();
        String access = signedIn(boss);
        var reply = overlapped(() -> { users.findByIdForUpdate(boss.id()); jdbc.update("UPDATE refresh_token SET rev_utc=CURRENT_TIMESTAMP WHERE user_id=?", boss.id()); }, () -> reset(target.id(), access, CONFIRM));
        refused(401, null, reply);
        assertEquals(11, rows(target.id()));
    }

    @ParameterizedTest(name = "스위치 {0}") @ValueSource(booleans = {true, false})
    void losingEveryAdministratorRoleKeepsTheApp(boolean enabled) throws Exception {
        properties.setEnabled(enabled);
        var target = superAdmin();
        var row = ok(roles(target.id(), signedIn(superAdmin()), List.of()));
        assertEquals("USER", row.text("role"));
        assertTrue(row.data().path("twoFactor").asBoolean());
        assertEquals(11, rows(target.id()));
        ok(verify(Map.of("challenge", challenge(target.user()), "code", appCode(target.id()))));
    }

    @Test void aNewAdministratorKeepsTheSameApp() throws Exception {
        var target = enrolled();
        assertTrue(ok(roles(target.id(), signedIn(superAdmin()), List.of("ADMIN_OPS"))).data().path("twoFactor").asBoolean());
        var done = ok(verify(Map.of("challenge", challenge(target.user()), "code", appCode(target.id()))));
        assertEquals("ADMIN", done.text("role"));
        assertEquals(200, call(HttpMethod.GET, "/api/admin/stats", done.text("accessToken"), null).status());
    }

    /** 스위치를 끈 서버의 관리자는 코드를 묻지 않으므로, 등록한 사용자를 그대로 올리지 않는다. */
    @Test void withTheSwitchOffARegisteredUserIsNotPromoted() throws Exception {
        properties.setEnabled(false);
        var target = enrolled(); var boss = superAdmin(); var ops = superAdmin();
        String access = signedIn(boss);
        refused(409, "2단계 인증을 켠 계정이에요. 서버의 2단계 인증을 켠 뒤에 관리자로 바꿔 주세요.", roles(target.id(), access, List.of("ADMIN_OPS")));
        assertEquals(0, storedRoles(target.id()));
        assertEquals(UserRole.USER, users.findById(target.id()).orElseThrow().getRole());
        ok(roles(target.id(), access, List.of()));
        ok(roles(ops.id(), access, List.of("ADMIN_OPS")));
        ok(roles(member().getId(), access, List.of("ADMIN_OPS")));
    }

    // --- 초기화와 임시 비밀번호 사이의 72시간, 관리자 역할(DEC-347) ---

    private Reply issue(String user, String access) throws Exception { return post("/api/admin/users/" + user + "/temporary-password", access, CONFIRM); }
    /** 막힌 시각은 요청한 관리자의 시간대로, 적힌 때에는 할 수 있게 분을 올려 적는다. */
    private static String gap(LocalDateTime lastUtc, String zone) {
        return "2단계 인증 초기화나 임시 비밀번호 발급 뒤 72시간이 지나야 해요. "
                + lastUtc.plusHours(72).plusSeconds(59).atOffset(ZoneOffset.UTC).atZoneSameInstant(ZoneId.of(zone)).format(DateTimeFormatter.ofPattern("M월 d일 HH:mm")) + "부터 할 수 있어요.";
    }
    private void passed(String column, String user, Duration age) { jdbc.update("UPDATE account_recovery SET " + column + "=? WHERE user_id=?", LocalDateTime.now(ZoneOffset.UTC).minus(age), user); }

    @Test void issuingWaitsSeventyTwoHoursAfterAReset() throws Exception {
        var target = enrolled();
        String access = signedIn(superAdmin());
        ok(reset(target.id(), access, CONFIRM));
        var at = recovery.find(target.id()).twoFactorResetUtc();
        assertTrue(Duration.between(at, LocalDateTime.now(ZoneOffset.UTC)).toSeconds() < 30);
        refused(409, gap(at, "Asia/Seoul"), issue(target.id(), access));

        enroll(target.id(), TwoFactorSecrets.newRecoveryCodes());
        ok(reset(target.id(), access, CONFIRM)); // 초기화끼리는 기다리지 않는다
        passed("two_factor_reset_utc", target.id(), Duration.ofHours(72).minusMinutes(1));
        refused(409, null, issue(target.id(), access));
        passed("two_factor_reset_utc", target.id(), Duration.ofHours(72));
        ok(issue(target.id(), access));
    }

    /** 임시 비밀번호를 이미 썼어도 발급한 때부터 센다. */
    @Test void aResetWaitsSeventyTwoHoursAfterIssuing() throws Exception {
        var target = enrolled(); var boss = superAdmin();
        jdbc.update("UPDATE users SET tz='America/New_York' WHERE id=?", boss.id());
        String access = signedIn(boss);
        ok(issue(target.id(), access));
        ok(issue(target.id(), access)); // 다시 발급은 바로 된다
        recovery.dropTemporary(target.id());
        refused(409, gap(recovery.find(target.id()).temporaryIssuedUtc(), "America/New_York"), reset(target.id(), access, CONFIRM));
        assertEquals(11, rows(target.id()));
        assertNull(recovery.find(target.id()).twoFactorResetUtc());

        passed("temp_issued_utc", target.id(), Duration.ofHours(72).minusMinutes(1));
        refused(409, null, reset(target.id(), access, CONFIRM));
        passed("temp_issued_utc", target.id(), Duration.ofHours(72));
        ok(reset(target.id(), access, CONFIRM));
    }

    @Test void anAccountWithATemporaryPasswordLeftIsNotPromoted() throws Exception {
        var target = member();
        String access = signedIn(superAdmin()), message = "임시 비밀번호가 남아 있는 계정이에요. 그 사람이 로그인하거나 새 비밀번호를 정한 뒤에 관리자 역할을 주세요.";
        ok(issue(target.getId(), access));
        refused(409, message, roles(target.getId(), access, List.of("ADMIN_OPS")));
        jdbc.update("UPDATE account_recovery SET temp_expires_utc=? WHERE user_id=?", LocalDateTime.now(ZoneOffset.UTC).minusDays(3), target.getId());
        refused(409, message, roles(target.getId(), access, List.of("ADMIN_OPS")));
        assertEquals(0, storedRoles(target.getId()));
        assertEquals(UserRole.USER, users.findById(target.getId()).orElseThrow().getRole());
        ok(roles(target.getId(), access, List.of()));
        assertTrue(recovery.find(target.getId()).temporaryLeft());

        ok(login(target)); // 원래 비밀번호로 로그인하면 지워진다
        ok(roles(target.getId(), access, List.of("ADMIN_OPS")));
    }

    @Test void aPromotionWaitingBehindAnIssueIsRefused() throws Exception {
        var target = member();
        String access = signedIn(superAdmin());
        refused(409, null, overlapped(() -> { users.findByIdForUpdate(target.getId()); recovery.issueTemporary(target.getId(), LocalDateTime.now(ZoneOffset.UTC).plusHours(24)); },
                () -> roles(target.getId(), access, List.of("ADMIN_OPS"))));
        assertEquals(0, storedRoles(target.getId()));
    }

    @Test void gettingAnAdministratorRoleEndsTheResetCode() throws Exception {
        var target = member();
        String access = signedIn(superAdmin());
        new TransactionTemplate(transactions).executeWithoutResult(status -> recovery.issueCode(target.getId()));
        ok(roles(target.getId(), access, List.of()));
        assertTrue(recovery.find(target.getId()).codeIssued(), "관리자 역할이 아니면 그대로다");

        ok(roles(target.getId(), access, List.of("ADMIN_OPS")));

        assertFalse(recovery.find(target.getId()).codeIssued());
    }

    /** 되살리면 같은 앱으로 로그인한다. 30일 뒤에 지우는 것은 WithdrawalHttpTest가 본다. */
    @Test void deletingAnOrdinaryAccountKeepsTheApp() throws Exception {
        var target = enrolled();
        String access = signedIn(superAdmin());
        ok(call(HttpMethod.PUT, "/api/admin/users/" + target.id(), access, Map.of("status", "DELETED", "currentPassword", PASSWORD)));
        assertEquals(11, rows(target.id()));
        ok(call(HttpMethod.PUT, "/api/admin/users/" + target.id(), access, Map.of("status", "ACTIVE")));
        ok(verify(Map.of("challenge", challenge(target.user()), "code", appCode(target.id()))));
    }

    /** 일반 사용자는 등록했을 때만 칸이 있다. 거르기를 쓴 목록도 같다. */
    @Test void theUserListTellsWhoRegistered() throws Exception {
        var target = enrolled(); var plain = member(); var boss = superAdmin(); var fresh = superAdmin();
        twoFactor.deleteAll(fresh.id());
        String access = signedIn(boss);
        for (String query : List.of("?size=100", "?size=100&status=ACTIVE", "?size=100&q=홍길동")) {
            var shown = new java.util.HashMap<String, JsonNode>();
            ok(call(HttpMethod.GET, "/api/admin/users" + query, access, null)).data().path("items").forEach(row -> shown.put(row.path("id").asString(), row));
            assertEquals(4, shown.size(), query);
            assertTrue(shown.get(target.id()).path("twoFactor").asBoolean(), query);
            assertTrue(shown.get(boss.id()).path("twoFactor").asBoolean(), query);
            assertFalse(shown.get(fresh.id()).path("twoFactor").asBoolean(true), query);
            assertFalse(shown.get(plain.getId()).has("twoFactor"), query);
        }
        assertEquals(0, ok(call(HttpMethod.GET, "/api/admin/users?size=100&page=9", access, null)).data().path("items").size());
    }
}
