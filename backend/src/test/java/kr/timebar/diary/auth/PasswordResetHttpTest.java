// 재설정 코드 받기와, 로그인 없이 그 코드로 새 비밀번호를 정하는 흐름을 실제 보안 필터·SQL 트랜잭션으로 검증한다(DEC-346·347).
package kr.timebar.diary.auth;

import jakarta.servlet.http.Cookie;
import kr.timebar.diary.TimebarDiaryApplication;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.MockMvcPrint;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

@SpringBootTest(classes = TimebarDiaryApplication.class, properties = {
        "spring.config.location=optional:classpath:/password-reset-isolation-test.yml",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.url=jdbc:h2:mem:password_reset;MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.datasource.hikari.transaction-isolation=TRANSACTION_SERIALIZABLE", // UserTwoFactorHttpTest와 같은 이유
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
        "app.security.jwt.secret=password-reset-test-secret-at-least-32-bytes",
        "app.security.admin-2fa.enabled=true",
        "app.security.admin-2fa.key=" + PasswordResetHttpTest.KEY,
        "management.health.redis.enabled=false"})
@AutoConfigureMockMvc(print = MockMvcPrint.NONE) // 실패할 때 요청 본문(코드·비밀번호)을 출력에 남기지 않는다
@Timeout(120)
class PasswordResetHttpTest {
    static final String KEY = "fake-test-only-two-factor-key-32-bytes";
    private static final TwoFactorSecrets SECRETS = new TwoFactorSecrets(KEY);
    private static final String PASSWORD = "right-pass-1", NEXT = "brand-new-2", NO_CODE = "AAAA-AAAA-AAAA-AAAA",
            REFUSED = "이메일 또는 재설정 코드가 맞지 않아요.", ISSUE = "/api/user/password-reset-code", RESET = "/api/auth/password-reset";
    private static final AtomicInteger ADDRESS = new AtomicInteger();

    @Autowired MockMvc mvc;
    @Autowired SignupLimiter signupLimiter;
    @Autowired ObjectMapper mapper;
    @Autowired JdbcTemplate jdbc;
    @Autowired UserRepository users;
    @Autowired AdminTwoFactorStore twoFactor;
    @Autowired AccountRecoveryStore recovery;
    @Autowired PlatformTransactionManager transactions;
    @MockitoSpyBean PasswordEncoder encoder;

    record Reply(int status, String text, JsonNode body, Cookie cookie, String cacheControl) {
        String message() { return body.path("message").asString(); }
        JsonNode data() { return body.path("data"); }
    }
    record Member(String id, String email, String access, String refresh) { }

    @BeforeEach void clean() {
        ReflectionTestUtils.setField(signupLimiter, "tries", new HashMap<>());
        for (String table : List.of("admin_totp", "admin_recovery_code", "user_role", "refresh_token", "login_session", "account_recovery", "login_throttle", "feature_record", "users")) jdbc.update("DELETE FROM " + table);
    }

    private Reply from(String address, HttpMethod method, String path, String token, Object body) throws Exception {
        var request = request(method, path).with(http -> { http.setRemoteAddr(address); return http; });
        if (token != null) request.header("Authorization", "Bearer " + token);
        if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body));
        var response = mvc.perform(request).andReturn().getResponse();
        String text = response.getContentAsString(StandardCharsets.UTF_8);
        return new Reply(response.getStatus(), text, text.isEmpty() ? mapper.createObjectNode() : mapper.readTree(text), response.getCookie("tb_device"), response.getHeader("Cache-Control"));
    }
    /** 주소별 횟수는 그 시험에서만 보므로 나머지 요청은 모두 다른 주소에서 온다. */
    private Reply call(HttpMethod method, String path, String token, Object body) throws Exception {
        int number = ADDRESS.incrementAndGet();
        return from("10.0." + number / 250 + "." + (number % 250 + 1), method, path, token, body);
    }
    private static Reply ok(int status, Reply reply) { assertEquals(status, reply.status(), reply.message()); return reply; }
    private static void refused(int status, String message, Reply reply) {
        assertEquals(status, reply.status(), reply.message());
        if (message != null) assertEquals(message, reply.message());
        assertTrue(reply.data().isNull() || reply.data().isMissingNode());
        assertNull(reply.cookie());
    }
    private Reply login(String email, String password) throws Exception { return call(HttpMethod.POST, "/api/auth/login", null, Map.of("email", email, "password", password)); }
    private Member signedIn(String email) throws Exception {
        var data = ok(200, login(email, PASSWORD)).data();
        return new Member(data.path("userId").asString(), email, data.path("accessToken").asString(), data.path("refreshToken").asString());
    }
    private Member member() throws Exception {
        String email = UUID.randomUUID() + "@example.test";
        ok(201, call(HttpMethod.POST, "/api/auth/signup", null, Map.of("email", email, "nickname", "홍길동", "password", PASSWORD, "agreeTerms", true, "agreePrivacy", true, "over14", true)));
        return signedIn(email);
    }
    private Reply issue(String access, String... more) throws Exception {
        var body = new LinkedHashMap<String, Object>(Map.of("currentPassword", PASSWORD));
        for (int i = 0; i < more.length; i += 2) body.put(more[i], more[i + 1]);
        return call(HttpMethod.POST, ISSUE, access, body);
    }
    private String code(Member me) throws Exception { return ok(200, issue(me.access())).data().path("resetCode").asString(); }
    private static Map<String, Object> resetBody(String email, String code, String... more) {
        var body = new LinkedHashMap<String, Object>(Map.of("email", email, "resetCode", code, "newPassword", NEXT));
        for (int i = 0; i < more.length; i += 2) body.put(more[i], more[i + 1]);
        return body;
    }
    private Reply reset(String email, String code, String... more) throws Exception { return call(HttpMethod.POST, RESET, null, resetBody(email, code, more)); }
    private JsonNode state(Member me) throws Exception { return ok(200, call(HttpMethod.GET, ISSUE, me.access(), null)).data(); }
    private List<String> enroll(String id) {
        twoFactor.savePending(id, SECRETS.encrypt(TwoFactorSecrets.newSecret()));
        twoFactor.register(id, 0);
        var codes = TwoFactorSecrets.newRecoveryCodes();
        twoFactor.replaceRecoveryCodes(id, codes);
        return codes;
    }
    private String appCode(String id) {
        jdbc.update("UPDATE admin_totp SET last_step=0 WHERE user_id=?", id);
        return Totp.code(SECRETS.decrypt(twoFactor.secret(id).orElseThrow()), Instant.now().getEpochSecond() / 30);
    }
    private String wrongAppCode(String id) {
        byte[] secret = SECRETS.decrypt(twoFactor.secret(id).orElseThrow());
        long step = Instant.now().getEpochSecond() / 30;
        for (int code = 0; ; code++) {
            String text = "%06d".formatted(code);
            if (java.util.stream.LongStream.rangeClosed(step - 2, step + 2).noneMatch(at -> Totp.code(secret, at).equals(text))) return text;
        }
    }
    private String signedInWithApp(Member me) throws Exception {
        String challenge = ok(200, login(me.email(), PASSWORD)).data().path("challenge").asString();
        return ok(200, call(HttpMethod.POST, "/api/auth/2fa/verify", null, Map.of("challenge", challenge, "code", appCode(me.id())))).data().path("accessToken").asString();
    }
    private List<String> payloads(String owner, String kind) { return jdbc.queryForList("SELECT payload FROM feature_record WHERE owner_id=? AND kind=?", String.class, owner, kind); }
    private List<JsonNode> audits(String action) { return payloads("__system__", "AUDIT").stream().map(mapper::readTree).filter(row -> action.equals(row.path("action").asString())).toList(); }

    /** change를 한 다른 요청이 커밋하기 전에 request를 시작하고 그 답을 돌려준다. */
    private Reply overlapped(Runnable change, Callable<Reply> request) throws Exception {
        var pool = Executors.newSingleThreadExecutor();
        try {
            Future<Reply> running = new TransactionTemplate(transactions).execute(status -> {
                change.run();
                var started = pool.submit(request);
                try { Thread.sleep(500); } catch (InterruptedException e) { throw new IllegalStateException(e); }
                return started;
            });
            return running.get(20, TimeUnit.SECONDS);
        } finally { pool.shutdownNow(); }
    }

    // 1. 코드 받기

    @Test void aSignedInUserGetsACodeOnceAndSeesOnlyWhetherOneIsSet() throws Exception {
        var me = member();
        assertEquals("{\"issued\":false,\"changedAt\":null}", state(me).toString());

        var issued = ok(200, issue(me.access()));

        String code = issued.data().path("resetCode").asString();
        assertTrue(code.matches("[A-Z2-7]{4}(-[A-Z2-7]{4}){3}"), "모양이 다르다");
        assertEquals(List.of("resetCode"), new ArrayList<>(issued.data().propertyNames()));
        assertEquals("no-store", issued.cacheControl());
        var state = state(me);
        assertEquals(List.of("issued", "changedAt"), new ArrayList<>(state.propertyNames()));
        assertTrue(state.path("issued").asBoolean());
        assertTrue(Duration.between(Instant.parse(state.path("changedAt").asString()), Instant.now()).abs().toSeconds() < 30);
        ok(200, call(HttpMethod.GET, "/api/user/profile", me.access(), null)); // 로그인은 그대로다
    }

    @Test void issuingLeavesOneNoticeAndOneAuditRowWithoutTheCode() throws Exception {
        var me = member();
        String code = code(me);

        var notices = payloads(me.id(), "NOTIFICATION");
        assertEquals(1, notices.size());
        var notice = mapper.readTree(notices.get(0));
        assertEquals(List.of("보안", "새 재설정 코드를 받았어요. 직접 한 일이 아니면 비밀번호를 바꿔 주세요."), List.of(notice.path("kind").asString(), notice.path("title").asString()));
        var audits = audits("RESET_CODE_ISSUE");
        assertEquals(1, audits.size());
        assertEquals(List.of(me.id(), me.id(), "{}"), List.of(audits.get(0).path("actor").asString(), audits.get(0).path("target").asString(), audits.get(0).path("detail").toString()));
        assertNoSecrets(me.id(), code, AdminTwoFactorStore.hash(code));
    }
    private void assertNoSecrets(String id, String... secrets) {
        for (String row : jdbc.queryForList("SELECT payload FROM feature_record", String.class))
            for (String secret : secrets) assertFalse(row.contains(secret) || row.contains(secret.replace("-", "")), "기록에 값이 남았다: " + id);
    }

    @Test void issuingNeedsALiveLoginAndTheCurrentPassword() throws Exception {
        var me = member();
        refused(401, null, call(HttpMethod.POST, ISSUE, null, Map.of("currentPassword", PASSWORD)));
        refused(401, null, call(HttpMethod.GET, ISSUE, null, null));
        refused(400, "비밀번호가 맞지 않아요.", call(HttpMethod.POST, ISSUE, me.access(), Map.of("currentPassword", "wrong-pass-1")));
        refused(400, null, call(HttpMethod.POST, ISSUE, me.access(), Map.of()));
        refused(400, null, issue(me.access(), "resetCode", NO_CODE));
        assertFalse(state(me).path("issued").asBoolean());

        for (int i = 0; i < 4; i++) refused(400, null, call(HttpMethod.POST, ISSUE, me.access(), Map.of("currentPassword", "wrong-pass-1")));
        refused(403, null, issue(me.access()));
        assertEquals(List.of(), payloads(me.id(), "NOTIFICATION"));
    }

    @Test void aLoginThatEndsWhileWaitingGetsNoCode() throws Exception {
        var me = member();
        refused(401, null, overlapped(() -> jdbc.update("UPDATE users SET auth_version=auth_version+1 WHERE id=?", me.id()), () -> issue(me.access())));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM account_recovery", Integer.class));
    }

    @Test void anAdministratorHasNoCode() throws Exception {
        var me = member();
        jdbc.update("UPDATE users SET role='ADMIN' WHERE id=?", me.id());
        enroll(me.id());
        refused(409, null, issue(signedInWithApp(me)));
    }

    @Test void aTwoFactorAccountAlsoNeedsItsAppOrRecoveryCodeToGetOne() throws Exception {
        var me = member();
        var codes = enroll(me.id());
        String access = signedInWithApp(me);

        refused(400, "인증 앱 코드를 입력해 주세요", issue(access));
        refused(400, null, issue(access, "code", wrongAppCode(me.id())));
        assertFalse(recovery.find(me.id()).codeIssued());
        ok(200, issue(access, "code", appCode(me.id())));
        ok(200, issue(access, "recoveryCode", codes.get(0)));
        assertEquals(9, twoFactor.recoveryLeft(me.id()));
    }

    // 2. 재설정

    @Test void theCodeSetsANewPasswordAndEndsEveryLogin() throws Exception {
        var me = member();
        var elsewhere = signedIn(me.email());
        String code = code(me);

        var done = reset(me.email(), code);

        assertEquals(204, done.status(), done.message());
        assertEquals("", done.text());
        assertNull(done.cookie(), "로그인은 따로 한다");
        for (var ended : List.of(me, elsewhere)) {
            assertEquals(401, call(HttpMethod.GET, "/api/user/profile", ended.access(), null).status());
            assertEquals(401, call(HttpMethod.POST, "/api/auth/refresh", null, Map.of("refreshToken", ended.refresh())).status());
        }
        refused(401, null, login(me.email(), PASSWORD));
        ok(200, login(me.email(), NEXT));
        refused(400, REFUSED, reset(me.email(), code));
    }

    @Test void theEmailAndCodeAreReadLikeTheyAreTyped() throws Exception {
        var me = member();
        String code = code(me);
        assertEquals(204, reset(" " + me.email().toUpperCase() + " ", " " + code.toLowerCase().replace("-", " ")).status());
    }

    @Test void gettingANewCodeEndsTheOldOne() throws Exception {
        var me = member();
        String first = code(me), second = code(me);
        refused(400, REFUSED, reset(me.email(), first));
        assertEquals(204, reset(me.email(), second).status());
    }

    @Test void everyRefusalLooksTheSameAndChecksNoPassword() throws Exception {
        var none = member();
        var wrong = member(); code(wrong);
        var suspended = member(); String suspendedCode = code(suspended);
        jdbc.update("UPDATE users SET st='SUSPENDED' WHERE id=?", suspended.id());
        var closed = member(); String closedCode = code(closed);
        jdbc.update("UPDATE users SET wd_req_utc=? WHERE id=?", Timestamp.from(Instant.now().minus(Duration.ofDays(40))), closed.id());
        var deleted = member(); String deletedCode = code(deleted);
        jdbc.update("UPDATE users SET st='DELETED', d_at=CURRENT_TIMESTAMP WHERE id=?", deleted.id());
        var admin = member(); String adminCode = code(admin);
        jdbc.update("UPDATE users SET role='ADMIN' WHERE id=?", admin.id());
        var tried = new LinkedHashMap<String, String>();
        tried.put(UUID.randomUUID() + "@example.test", NO_CODE);
        tried.put(none.email(), NO_CODE);
        tried.put(wrong.email(), NO_CODE);
        tried.put(suspended.email(), suspendedCode);
        tried.put(closed.email(), closedCode);
        tried.put(deleted.email(), deletedCode);
        tried.put(admin.email(), adminCode);
        clearInvocations(encoder);

        for (var entry : tried.entrySet()) for (String code : List.of(entry.getValue(), NO_CODE, "")) {
            var reply = reset(entry.getKey(), code);
            refused(400, REFUSED, reply);
            assertEquals("{\"success\":false,\"data\":null,\"message\":\"" + REFUSED + "\"}", reply.text());
        }

        verify(encoder, never()).matches(any(), any());
        verify(encoder, never()).encode(any());
    }

    @Test void aWithdrawalRequestStaysAsItWas() throws Exception {
        var me = member();
        String code = code(me);
        jdbc.update("UPDATE users SET wd_req_utc=? WHERE id=?", Timestamp.from(Instant.now().minus(Duration.ofDays(3))), me.id());
        var requested = jdbc.queryForObject("SELECT wd_req_utc FROM users WHERE id=?", LocalDateTime.class, me.id());

        assertEquals(204, reset(me.email(), code).status());

        assertEquals(requested, jdbc.queryForObject("SELECT wd_req_utc FROM users WHERE id=?", LocalDateTime.class, me.id()));
        ok(200, login(me.email(), NEXT));
    }

    @Test void theBodyIsCheckedBeforeAnyAccount() throws Exception {
        var me = member();
        String code = code(me);
        var bodies = new ArrayList<Map<String, Object>>();
        for (String email : List.of("", "no-at-sign", "a".repeat(64) + "@" + ("b".repeat(63) + ".").repeat(3) + "com")) bodies.add(resetBody(email, code));
        for (String password : List.of("", "short-1", "onlyletters", "with space-1", "가".repeat(25) + "1")) bodies.add(resetBody(me.email(), code, "newPassword", password));
        bodies.add(resetBody(me.email(), code, "currentPassword", PASSWORD));
        bodies.add(Map.of());
        for (var body : bodies) {
            var reply = call(HttpMethod.POST, RESET, null, body);
            refused(400, null, reply);
            assertNotEquals(REFUSED, reply.message());
        }
        refused(400, null, call(HttpMethod.POST, RESET, null, null));
        assertEquals(204, reset(me.email(), code).status());
    }

    @Test void aResetLeavesOneNoticeAndOneAuditRowWithoutSecrets() throws Exception {
        var me = member();
        String code = code(me);
        jdbc.update("DELETE FROM feature_record");

        assertEquals(204, reset(me.email(), code).status());

        var notices = payloads(me.id(), "NOTIFICATION");
        assertEquals(1, notices.size());
        var notice = mapper.readTree(notices.get(0));
        assertEquals(List.of("보안", "비밀번호가 바뀌었어요. 직접 한 일이 아니면 운영자에게 알려 주세요."), List.of(notice.path("kind").asString(), notice.path("title").asString()));
        var audits = audits("PASSWORD_RESET");
        assertEquals(1, audits.size());
        assertEquals(List.of(me.id(), me.id(), "{\"method\":\"CODE\"}"), List.of(audits.get(0).path("actor").asString(), audits.get(0).path("target").asString(), audits.get(0).path("detail").toString()));
        assertNoSecrets(me.id(), code, AdminTwoFactorStore.hash(code), NEXT, users.findById(me.id()).orElseThrow().getPasswordHash());
    }

    @Test void changingThePasswordInSettingsEndsTheCode() throws Exception {
        var me = member();
        String code = code(me);
        jdbc.update("UPDATE account_recovery SET code_changed_utc=?", LocalDateTime.of(2026, 1, 2, 3, 4, 5));
        var changed = ok(200, call(HttpMethod.PUT, "/api/user/password", me.access(), Map.of("currentPassword", PASSWORD, "newPassword", NEXT))).data();

        var state = state(new Member(me.id(), me.email(), changed.path("accessToken").asString(), ""));
        assertFalse(state.path("issued").asBoolean());
        assertTrue(Instant.parse(state.path("changedAt").asString()).isAfter(Instant.parse("2026-12-01T00:00:00Z")), "지운 때로 바뀐다");
        refused(400, REFUSED, reset(me.email(), code));
    }

    @Test void aResetOpensALoginLockedByWrongPasswords() throws Exception {
        var me = member();
        String code = code(me);
        for (int i = 0; i < LoginThrottleEntity.MAX_ATTEMPTS; i++) refused(401, null, login(me.email(), "wrong-pass-1"));
        refused(403, null, login(me.email(), PASSWORD));

        refused(400, REFUSED, reset(me.email(), NO_CODE));
        refused(403, null, login(me.email(), PASSWORD)); // 거절한 재설정은 로그인 제한을 바꾸지 않는다
        assertEquals(204, reset(me.email(), code).status());

        ok(200, login(me.email(), NEXT));
    }

    // 3. 2단계 인증을 쓰는 계정

    @Test void aTwoFactorAccountAlsoNeedsItsAppCode() throws Exception {
        var me = member();
        String code = code(me);
        enroll(me.id());

        refused(428, null, reset(me.email(), code));
        var wrong = reset(me.email(), code, "code", wrongAppCode(me.id()));
        refused(400, null, wrong);
        assertTrue(wrong.message().startsWith("코드가 맞지 않아요."), wrong.message());
        assertTrue(recovery.codeMatches(me.id(), code), "거절하면 재설정 코드가 남는다");
        assertEquals(204, reset(me.email(), code, "code", appCode(me.id())).status());

        assertTrue(twoFactor.registered(me.id()), "2단계 인증은 꺼지지 않는다");
        assertEquals("code", ok(200, login(me.email(), NEXT)).data().path("twoFactor").asString());
    }

    @Test void fiveWrongAppCodesPauseTheAppButNotARecoveryCode() throws Exception {
        var me = member();
        String code = code(me);
        var codes = enroll(me.id());
        for (int i = 0; i < LoginThrottleEntity.MAX_ATTEMPTS; i++) refused(400, null, reset(me.email(), code, "code", wrongAppCode(me.id())));
        refused(403, null, reset(me.email(), code, "code", appCode(me.id())));
        refused(428, null, reset(me.email(), code));

        // 재설정 코드가 맞기 전에는 2단계 인증을 쓰는지, 막혔는지 알 수 없다
        refused(400, REFUSED, reset(me.email(), NO_CODE));
        refused(400, REFUSED, reset(me.email(), NO_CODE, "code", appCode(me.id())));
        refused(400, REFUSED, reset(me.email(), NO_CODE, "recoveryCode", codes.get(0)));
        assertEquals(10, twoFactor.recoveryLeft(me.id()));

        assertEquals(204, reset(me.email(), code, "recoveryCode", codes.get(0)).status());
        assertEquals(9, twoFactor.recoveryLeft(me.id()));
    }

    // 4. 횟수와 겹친 요청

    @Test void oneAddressGetsTwentyTriesCountedApartFromSignups() throws Exception {
        var me = member();
        String code = code(me), address = "203.0.113.7";
        for (int i = 0; i < 20; i++) refused(400, REFUSED, from(address, HttpMethod.POST, RESET, null, resetBody(me.email(), NO_CODE)));

        refused(429, "재설정 요청이 너무 많았어요. 10분 뒤에 다시 해 주세요.", from(address, HttpMethod.POST, RESET, null, resetBody(me.email(), code)));
        ok(201, from(address, HttpMethod.POST, "/api/auth/signup", null, Map.of("email", UUID.randomUUID() + "@example.test", "nickname", "홍길동", "password", PASSWORD, "agreeTerms", true, "agreePrivacy", true, "over14", true)));
        assertEquals(204, from("203.0.113.8", HttpMethod.POST, RESET, null, resetBody(me.email(), code)).status());
    }

    @Test void onlyOneOfTwoOverlappingRequestsUsesTheCode() throws Exception {
        for (int round = 0; round < 5; round++) {
            var me = member();
            String code = code(me);
            var pool = Executors.newFixedThreadPool(2);
            try {
                var replies = pool.invokeAll(List.<Callable<Reply>>of(() -> reset(me.email(), code), () -> reset(me.email(), code)), 30, TimeUnit.SECONDS);
                var statuses = new ArrayList<Integer>();
                for (var reply : replies) statuses.add(reply.get().status());
                statuses.sort(null);
                assertEquals(List.of(204, 400), statuses);
            } finally { pool.shutdownNow(); }
            assertEquals(1, audits("PASSWORD_RESET").stream().filter(row -> me.id().equals(row.path("target").asString())).count());
        }
    }

    @Test void aRequestWaitingForTheAccountSeesWhatChangedMeanwhile() throws Exception {
        for (String change : List.of("UPDATE users SET st='SUSPENDED' WHERE id=?", "UPDATE users SET role='ADMIN' WHERE id=?")) {
            var me = member();
            String code = code(me);
            refused(400, REFUSED, overlapped(() -> jdbc.update(change, me.id()), () -> reset(me.email(), code)));
            assertTrue(encoder.matches(PASSWORD, users.findById(me.id()).orElseThrow().getPasswordHash()));
        }
        var me = member();
        String code = code(me);
        refused(400, REFUSED, overlapped(() -> { users.findByIdForUpdate(me.id()); recovery.issueCode(me.id()); }, () -> reset(me.email(), code)));
    }
}
