// 임시 비밀번호로 로그인을 시작해 새 비밀번호를 정하는 흐름을 실제 보안 필터·SQL 트랜잭션으로 검증한다(DEC-344·347·349).
package kr.timebar.diary.auth;

import jakarta.servlet.http.Cookie;
import kr.timebar.diary.TimebarDiaryApplication;
import kr.timebar.diary.common.ErrorCode;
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
import java.time.ZoneOffset;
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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

@SpringBootTest(classes = TimebarDiaryApplication.class, properties = {
        "spring.config.location=optional:classpath:/temporary-password-isolation-test.yml",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.url=jdbc:h2:mem:temporary_password;MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000",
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
        "app.security.jwt.secret=temporary-password-test-secret-at-least-32-bytes",
        "app.security.admin-2fa.enabled=true",
        "app.security.admin-2fa.key=" + TemporaryPasswordHttpTest.KEY,
        "management.health.redis.enabled=false"})
@AutoConfigureMockMvc(print = MockMvcPrint.NONE) // 실패할 때 요청 본문(코드·비밀번호)을 출력에 남기지 않는다
@Timeout(120)
class TemporaryPasswordHttpTest {
    static final String KEY = "fake-test-only-two-factor-key-32-bytes";
    private static final TwoFactorSecrets SECRETS = new TwoFactorSecrets(KEY);
    private static final String PASSWORD = "right-pass-1", NEXT = "brand-new-2", SAVE = "/api/auth/password-reset/temporary",
            ENDED = "로그인을 이어갈 수 없어요. 비밀번호부터 다시 입력해 주세요.";
    private static final AtomicInteger ADDRESS = new AtomicInteger();

    @Autowired MockMvc mvc;
    @Autowired SignupLimiter signupLimiter;
    @Autowired ObjectMapper mapper;
    @Autowired JdbcTemplate jdbc;
    @Autowired UserRepository users;
    @Autowired AdminTwoFactorStore twoFactor;
    @Autowired AccountRecoveryStore recovery;
    @Autowired PlatformTransactionManager transactions;
    @Autowired PasswordEncoder encoder;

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
    /** 관리자의 발급처럼 모든 로그인을 끊고 새 임시 비밀번호를 준다. */
    private String temporary(Member me, Duration left) {
        return new TransactionTemplate(transactions).execute(status -> {
            var account = users.findByIdForUpdate(me.id()).orElseThrow();
            account.invalidateSessions();
            users.save(account);
            jdbc.update("UPDATE refresh_token SET rev_utc=CURRENT_TIMESTAMP WHERE user_id=?", me.id());
            return recovery.issueTemporary(me.id(), LocalDateTime.now(ZoneOffset.UTC).plus(left));
        });
    }
    private String temporary(Member me) { return temporary(me, Duration.ofHours(24)); }
    private String challenge(Member me, String temporary) throws Exception { return ok(200, login(me.email(), temporary)).data().path("challenge").asString(); }
    private Reply save(String challenge, String... more) throws Exception {
        var body = new LinkedHashMap<String, Object>(Map.of("challenge", challenge, "newPassword", NEXT));
        for (int i = 0; i < more.length; i += 2) body.put(more[i], more[i + 1]);
        return call(HttpMethod.POST, SAVE, null, body);
    }
    private boolean left(Member me) { return recovery.find(me.id()).temporaryLeft(); }
    private int failures(String email) { return jdbc.queryForObject("SELECT COALESCE(SUM(fail_cnt), 0) FROM login_throttle WHERE key_type='EMAIL' AND key_val=?", Integer.class, email); }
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

    // 1. 로그인

    @Test void aTemporaryPasswordOnlyOpensTheNewPasswordStep() throws Exception {
        var me = member();
        String temporary = temporary(me);
        jdbc.update("UPDATE users SET last_login_utc=NULL WHERE id=?", me.id());

        var reply = ok(200, login(me.email(), " " + temporary.toLowerCase().replace("-", " ")));

        assertEquals(List.of("twoFactor", "challenge"), new ArrayList<>(reply.data().propertyNames()));
        assertEquals("newPassword", reply.data().path("twoFactor").asString());
        assertNull(reply.cookie(), "기기 표시는 로그인한 뒤에 준다");
        assertTrue(String.valueOf(reply.cacheControl()).contains("no-store"));
        assertNull(users.findById(me.id()).orElseThrow().getLastLoginUtc());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM refresh_token WHERE user_id=? AND rev_utc IS NULL", Integer.class, me.id()));
        assertTrue(left(me), "새 비밀번호를 정할 때까지 남는다");
    }

    @Test void theNewPasswordEndsTheTemporaryOneAndTheChallenge() throws Exception {
        var me = member();
        String temporary = temporary(me), challenge = challenge(me, temporary);
        new TransactionTemplate(transactions).executeWithoutResult(status -> recovery.issueCode(me.id()));
        jdbc.update("DELETE FROM feature_record");

        var done = save(challenge);

        assertEquals(204, done.status(), done.message());
        assertEquals("", done.text());
        assertNull(done.cookie(), "로그인은 따로 한다");
        refused(401, ENDED, save(challenge, "newPassword", "another-new-3"));
        refused(401, null, login(me.email(), temporary));
        refused(401, null, login(me.email(), PASSWORD));
        ok(200, login(me.email(), NEXT));
        assertFalse(recovery.find(me.id()).codeIssued(), "재설정 코드도 새로 받는다");
        var notices = payloads(me.id(), "NOTIFICATION");
        assertEquals(1, notices.size());
        assertEquals("비밀번호가 바뀌었어요. 직접 한 일이 아니면 운영자에게 알려 주세요.", mapper.readTree(notices.get(0)).path("title").asString());
        var audits = audits("PASSWORD_RESET");
        assertEquals(1, audits.size());
        assertEquals(List.of(me.id(), me.id(), "{\"method\":\"TEMP\"}"), List.of(audits.get(0).path("actor").asString(), audits.get(0).path("target").asString(), audits.get(0).path("detail").toString()));
        for (String row : jdbc.queryForList("SELECT payload FROM feature_record", String.class))
            for (String secret : List.of(temporary, temporary.replace("-", ""), AdminTwoFactorStore.hash(temporary), challenge, NEXT)) assertFalse(row.contains(secret), "기록에 값이 남았다");
    }

    @Test void closingTheStepKeepsTheTemporaryPasswordUsable() throws Exception {
        var me = member();
        String temporary = temporary(me);
        challenge(me, temporary);
        assertEquals(204, save(challenge(me, temporary)).status());
    }

    @Test void anExpiredOneIsAnOrdinaryWrongPassword() throws Exception {
        var me = member();
        refused(401, "이메일 또는 비밀번호가 올바르지 않습니다.", login(me.email(), temporary(me, Duration.ofSeconds(-1))));
        assertEquals(1, failures(me.email()));

        String challenge = challenge(me, temporary(me));
        jdbc.update("UPDATE account_recovery SET temp_expires_utc=?", LocalDateTime.now(ZoneOffset.UTC).minusSeconds(1));
        refused(401, ENDED, save(challenge));
        assertTrue(encoder.matches(PASSWORD, users.findById(me.id()).orElseThrow().getPasswordHash()));
    }

    @Test void issuingAgainEndsTheEarlierOneAndItsChallenge() throws Exception {
        var me = member();
        String first = temporary(me), challenge = challenge(me, first), second = temporary(me);
        refused(401, null, login(me.email(), first));
        refused(401, ENDED, save(challenge));
        assertEquals(204, save(challenge(me, second)).status());
    }

    @Test void theOriginalPasswordStillSignsInAndThenEndsTheTemporaryOne() throws Exception {
        var me = member();
        String temporary = temporary(me), challenge = challenge(me, temporary);
        refused(401, null, login(me.email(), "wrong-pass-1"));
        assertTrue(left(me));

        ok(200, login(me.email(), PASSWORD));

        assertFalse(left(me));
        refused(401, null, login(me.email(), temporary));
        refused(401, ENDED, save(challenge));
    }

    @Test void aLockedLoginStillTakesTheTemporaryPassword() throws Exception {
        var me = member();
        String temporary = temporary(me);
        for (int i = 0; i < LoginThrottleEntity.MAX_ATTEMPTS; i++) refused(401, null, login(me.email(), "wrong-pass-1"));
        for (String other : List.of(PASSWORD, "wrong-pass-1", "AAAA-AAAA-AAAA-AAAA")) refused(403, ErrorCode.ACCOUNT_LOCKED.defaultMessage(), login(me.email(), other));
        assertEquals(LoginThrottleEntity.MAX_ATTEMPTS, failures(me.email()), "잠긴 동안에는 더 세지 않는다");

        String challenge = challenge(me, temporary);

        assertEquals(0, failures(me.email()));
        assertEquals(204, save(challenge).status());
        ok(200, login(me.email(), NEXT));
    }

    @Test void savingAlsoOpensALoginLockedMeanwhile() throws Exception {
        var me = member();
        String challenge = challenge(me, temporary(me));
        for (int i = 0; i < LoginThrottleEntity.MAX_ATTEMPTS; i++) refused(401, null, login(me.email(), "wrong-pass-1"));
        assertEquals(204, save(challenge).status());
        ok(200, login(me.email(), NEXT));
    }

    @Test void inactiveAccountsGetTheUsualAnswer() throws Exception {
        var suspended = member(); String first = temporary(suspended);
        jdbc.update("UPDATE users SET st='SUSPENDED' WHERE id=?", suspended.id());
        refused(403, ErrorCode.ACCOUNT_DISABLED.defaultMessage(), login(suspended.email(), first));
        var closed = member(); String second = temporary(closed);
        jdbc.update("UPDATE users SET wd_req_utc=? WHERE id=?", Timestamp.from(Instant.now().minus(Duration.ofDays(40))), closed.id());
        refused(403, "탈퇴로 닫힌 계정이에요.", login(closed.email(), second));
        var admin = member(); String third = temporary(admin);
        jdbc.update("UPDATE users SET role='ADMIN' WHERE id=?", admin.id());
        refused(401, ErrorCode.INVALID_CREDENTIALS.defaultMessage(), login(admin.email(), third));
    }

    // 2. 확인표

    @Test void eachChallengeWorksOnlyOnItsOwnRoute() throws Exception {
        var me = member();
        String challenge = challenge(me, temporary(me));
        for (String path : List.of("setup", "confirm", "verify")) refused(401, null, call(HttpMethod.POST, "/api/auth/2fa/" + path, null, Map.of("challenge", challenge, "code", "123456")));
        refused(401, null, call(HttpMethod.GET, "/api/user/profile", challenge, null));
        refused(401, null, call(HttpMethod.POST, "/api/auth/refresh", null, Map.of("refreshToken", challenge)));

        var other = member();
        enroll(other.id());
        temporary(other);
        String codeStep = ok(200, login(other.email(), PASSWORD)).data().path("challenge").asString();
        for (String wrong : List.of(codeStep, me.access(), me.refresh(), "not-a-token", "")) refused(401, ENDED, save(wrong));
        assertEquals(204, save(challenge).status());
    }

    @Test void theBodyIsCheckedAndTheTemporaryPasswordCannotBeKept() throws Exception {
        var me = member();
        String temporary = temporary(me), challenge = challenge(me, temporary);
        for (String password : List.of("", "short-1", "onlyletters", "with space-1")) refused(400, null, save(challenge, "newPassword", password));
        refused(400, null, save(challenge, "email", me.email()));
        refused(400, null, call(HttpMethod.POST, SAVE, null, Map.of()));
        refused(400, null, call(HttpMethod.POST, SAVE, null, null));
        // 글자와 숫자가 함께 있는 값이라야 비밀번호 규칙을 지나 이 확인까지 온다
        String known = "ABCD-EFGH-2345-6723";
        jdbc.update("UPDATE account_recovery SET temp_hash=?", AdminTwoFactorStore.hash(known));
        for (String same : List.of(known, known.toLowerCase(), known.replace("-", ""))) refused(400, "임시 비밀번호와 다른 비밀번호를 정해 주세요.", save(challenge, "newPassword", same));
        assertTrue(left(me));
        assertEquals(204, save(challenge).status());
    }

    // 3. 2단계 인증을 쓰는 계정

    @Test void aTwoFactorAccountAlsoNeedsItsCode() throws Exception {
        var me = member();
        var codes = enroll(me.id());
        String temporary = temporary(me), challenge = challenge(me, temporary);

        refused(428, null, save(challenge));
        refused(400, null, save(challenge, "code", wrongAppCode(me.id())));
        assertTrue(left(me), "거절하면 임시 비밀번호가 남는다");
        assertEquals(204, save(challenge, "code", appCode(me.id())).status());
        assertEquals("code", ok(200, login(me.email(), NEXT)).data().path("twoFactor").asString(), "2단계 인증은 꺼지지 않는다");
        assertEquals(10, twoFactor.recoveryLeft(me.id()));
        assertEquals(10, codes.size());
    }

    @Test void fiveWrongCodesPauseTheAppButNotARecoveryCode() throws Exception {
        var me = member();
        var codes = enroll(me.id());
        String challenge = challenge(me, temporary(me));
        for (int i = 0; i < LoginThrottleEntity.MAX_ATTEMPTS; i++) refused(400, null, save(challenge, "code", wrongAppCode(me.id())));
        refused(403, null, save(challenge, "code", appCode(me.id())));
        refused(401, ENDED, save("not-a-token", "code", appCode(me.id()))); // 확인표가 맞기 전에는 막혔는지 알 수 없다
        assertEquals(204, save(challenge, "recoveryCode", codes.get(0)).status());
        assertEquals(9, twoFactor.recoveryLeft(me.id()));
    }

    @Test void theTemporaryPasswordStaysUntilTheCodeStepEnds() throws Exception {
        var me = member();
        enroll(me.id());
        temporary(me);

        String challenge = ok(200, login(me.email(), PASSWORD)).data().path("challenge").asString();
        assertTrue(left(me), "비밀번호만 맞은 것은 로그인이 아니다");
        ok(200, call(HttpMethod.POST, "/api/auth/2fa/verify", null, Map.of("challenge", challenge, "code", appCode(me.id()))));

        assertFalse(left(me));
    }

    // 4. 겹친 요청

    @Test void aRequestWaitingForTheAccountSeesWhatChangedMeanwhile() throws Exception {
        for (String change : List.of("UPDATE users SET st='SUSPENDED' WHERE id=?", "UPDATE users SET role='ADMIN' WHERE id=?", "UPDATE users SET auth_version=auth_version+1 WHERE id=?",
                "UPDATE account_recovery SET temp_hash=NULL, temp_expires_utc=NULL WHERE user_id=?")) {
            var me = member();
            String challenge = challenge(me, temporary(me));
            refused(401, ENDED, overlapped(() -> { users.findByIdForUpdate(me.id()); jdbc.update(change, me.id()); }, () -> save(challenge)));
            assertTrue(encoder.matches(PASSWORD, users.findById(me.id()).orElseThrow().getPasswordHash()), change);
        }
    }

    @Test void onlyOneOfTwoOverlappingRequestsSavesAPassword() throws Exception {
        for (int round = 0; round < 5; round++) {
            var me = member();
            String challenge = challenge(me, temporary(me));
            var pool = Executors.newFixedThreadPool(2);
            try {
                var statuses = new ArrayList<Integer>();
                for (var reply : pool.invokeAll(List.<Callable<Reply>>of(() -> save(challenge), () -> save(challenge)), 30, TimeUnit.SECONDS)) statuses.add(reply.get().status());
                statuses.sort(null);
                assertEquals(List.of(204, 401), statuses);
            } finally { pool.shutdownNow(); }
        }
    }
}
