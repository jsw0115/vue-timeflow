// 최고 관리자가 본인 확인 자료를 보고 임시 비밀번호를 발급하는 흐름을 실제 보안 필터·SQL 트랜잭션으로 검증한다(DEC-344·345·347).
package kr.timebar.diary.operations;

import jakarta.servlet.http.Cookie;
import kr.timebar.diary.TimebarDiaryApplication;
import kr.timebar.diary.auth.*;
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
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

@SpringBootTest(classes = TimebarDiaryApplication.class, properties = {
        "spring.config.location=optional:classpath:/admin-recovery-isolation-test.yml",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.url=jdbc:h2:mem:admin_recovery;MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000",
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
        "app.security.jwt.secret=admin-recovery-test-secret-at-least-32-bytes",
        "app.security.admin-2fa.enabled=true",
        "app.security.admin-2fa.key=" + AdminRecoveryHttpTest.KEY,
        "management.health.redis.enabled=false"})
@AutoConfigureMockMvc(print = MockMvcPrint.NONE) // 실패할 때 요청 본문(코드·비밀번호)을 출력에 남기지 않는다
@Timeout(120)
class AdminRecoveryHttpTest {
    static final String KEY = "fake-test-only-two-factor-key-32-bytes";
    private static final TwoFactorSecrets SECRETS = new TwoFactorSecrets(KEY);
    private static final String PASSWORD = "right-pass-1", NEXT = "brand-new-2", WRONG_PASSWORD = "비밀번호가 맞지 않아요.";
    private static final AtomicInteger ADDRESS = new AtomicInteger();

    @Autowired MockMvc mvc;
    @Autowired SignupLimiter signupLimiter;
    @Autowired ObjectMapper mapper;
    @Autowired JdbcTemplate jdbc;
    @Autowired UserRepository users;
    @Autowired AdminTwoFactorStore twoFactor;
    @Autowired AccountRecoveryStore recovery;
    @Autowired PlatformTransactionManager transactions;
    @Autowired AuthService auth;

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
    /** 인증 앱을 등록한 관리자. role이 null이면 최고 관리자다. */
    private Member administrator(String role) throws Exception {
        var me = member();
        enroll(me.id());
        jdbc.update("UPDATE users SET role='ADMIN' WHERE id=?", me.id());
        if (role != null) jdbc.update("INSERT INTO user_role (user_id, role, granted_at) VALUES (?, ?, CURRENT_TIMESTAMP)", me.id(), role);
        return new Member(me.id(), me.email(), session(me.id(), Duration.ZERO), "");
    }
    private Member boss() throws Exception { return administrator(null); }
    /** 코드를 checked 전에 확인한 로그인. */
    private String session(String id, Duration checked) { return auth.startSession(users.findById(id).orElseThrow(), UUID.randomUUID().toString(), Instant.now().minus(checked).getEpochSecond()).getKey().accessToken(); }
    private static String path(String id, String step) { return "/api/admin/users/" + id + "/" + step; }
    private Reply check(Member admin, String id) throws Exception { return call(HttpMethod.GET, path(id, "recovery-check"), admin.access(), null); }
    private Reply issue(Member admin, String id, Object... more) throws Exception {
        var body = new LinkedHashMap<String, Object>(Map.of("currentPassword", PASSWORD));
        for (int i = 0; i < more.length; i += 2) body.put((String) more[i], more[i + 1]);
        return call(HttpMethod.POST, path(id, "temporary-password"), admin.access(), body);
    }
    private Reply reset(Member me, String code) throws Exception { return call(HttpMethod.POST, "/api/auth/password-reset", null, Map.of("email", me.email(), "resetCode", code, "newPassword", NEXT)); }
    private String resetCode(Member me) { return new TransactionTemplate(transactions).execute(status -> recovery.issueCode(me.id())); }
    private boolean left(Member me) { return recovery.find(me.id()).temporaryLeft(); }
    private String status(Member me) { return jdbc.queryForObject("SELECT st FROM users WHERE id=?", String.class, me.id()); }
    private List<String> enroll(String id) {
        twoFactor.savePending(id, SECRETS.encrypt(TwoFactorSecrets.newSecret()));
        twoFactor.register(id, 0);
        var codes = TwoFactorSecrets.newRecoveryCodes();
        twoFactor.replaceRecoveryCodes(id, codes);
        return codes;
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

    // 1. 누가, 언제

    @Test void onlyASuperAdministratorChecksAndIssues() throws Exception {
        var target = member(); var ops = administrator("ADMIN_OPS"); var plain = member();
        for (var other : List.of(ops, plain)) {
            refused(403, null, check(other, target.id()));
            refused(403, null, issue(other, target.id()));
        }
        refused(401, null, call(HttpMethod.GET, path(target.id(), "recovery-check"), null, null));
        refused(401, null, call(HttpMethod.POST, path(target.id(), "temporary-password"), null, Map.of("currentPassword", PASSWORD)));
        assertFalse(left(target));
        assertEquals(200, call(HttpMethod.GET, "/api/user/profile", target.access(), null).status());
    }

    /** 확인 자료는 다른 계정 조회처럼 8시간, 발급은 다른 계정 작업처럼 10분 안의 확인이 필요하다. */
    @Test void issuingNeedsACodeCheckedWithinTenMinutes() throws Exception {
        var target = member(); var boss = boss();
        var earlier = new Member(boss.id(), boss.email(), session(boss.id(), Duration.ofMinutes(11)), "");
        ok(200, check(earlier, target.id()));
        refused(428, null, issue(earlier, target.id()));
        ok(200, issue(boss, target.id()));
    }

    @Test void issuingNeedsTheAdministratorsOwnPassword() throws Exception {
        var target = member(); var boss = boss();
        refused(400, null, call(HttpMethod.POST, path(target.id(), "temporary-password"), boss.access(), Map.of()));
        for (int i = 0; i < LoginThrottleEntity.MAX_ATTEMPTS; i++) refused(400, WRONG_PASSWORD, issue(boss, target.id(), "currentPassword", "wrong-pass-1"));
        refused(403, null, issue(boss, target.id()));
        assertFalse(left(target));
        assertEquals(200, call(HttpMethod.GET, "/api/user/profile", target.access(), null).status());
    }

    // 2. 확인 자료

    @Test void theCheckShowsLoginTimesAndDevicesIncludingEndedOnes() throws Exception {
        var target = member(); var boss = boss();
        ok(200, call(HttpMethod.POST, "/api/auth/logout", null, Map.of("refreshToken", target.refresh())));
        signedIn(target.email());

        var shown = ok(200, check(boss, target.id())).data();

        assertEquals(List.of("lastLoginAt", "sessions", "blockedUntil"), new ArrayList<>(shown.propertyNames()));
        assertTrue(shown.path("blockedUntil").isNull());
        assertEquals(2, shown.path("sessions").size());
        for (var row : shown.path("sessions")) assertEquals(List.of("client", "platform", "signedInAt", "lastSeenAt"), new ArrayList<>(row.propertyNames()));
        assertFalse(Instant.parse(shown.path("sessions").get(0).path("lastSeenAt").asString()).isBefore(Instant.parse(shown.path("sessions").get(1).path("lastSeenAt").asString())), "최근에 쓴 것부터");
        var audits = audits("RECOVERY_CHECK");
        assertEquals(1, audits.size());
        assertEquals(List.of(boss.id(), target.id(), "{}"), List.of(audits.get(0).path("actor").asString(), audits.get(0).path("target").asString(), audits.get(0).path("detail").toString()));
    }

    @Test void theTimesAreTheSameMomentInAnyServerTimeZone() throws Exception {
        var zone = TimeZone.getDefault();
        try {
            TimeZone.setDefault(TimeZone.getTimeZone("America/Los_Angeles"));
            var target = member(); var boss = boss();
            var shown = ok(200, check(boss, target.id())).data();
            var lastLogin = Instant.parse(shown.path("lastLoginAt").asString());
            assertTrue(Duration.between(lastLogin, Instant.now()).abs().toSeconds() < 60, lastLogin.toString());
            assertTrue(Duration.between(lastLogin, Instant.parse(shown.path("sessions").get(0).path("signedInAt").asString())).abs().toSeconds() < 10);
        } finally { TimeZone.setDefault(zone); }
    }

    @Test void anAccountThatNeverSignedInHasEmptyMaterial() throws Exception {
        var target = member(); var boss = boss();
        jdbc.update("UPDATE users SET last_login_utc=NULL WHERE id=?", target.id());
        jdbc.update("DELETE FROM login_session WHERE user_id=?", target.id());
        var shown = ok(200, check(boss, target.id())).data();
        assertTrue(shown.path("lastLoginAt").isNull());
        assertEquals(0, shown.path("sessions").size());
    }

    // 3. 발급

    @Test void issuingEndsEveryLoginAndKeepsTheOriginalPassword() throws Exception {
        var target = member(); var boss = boss();
        String code = resetCode(target);

        var issued = ok(200, issue(boss, target.id()));

        assertEquals(Set.of("temporaryPassword", "expiresAt"), Set.copyOf(issued.data().propertyNames()));
        assertEquals("no-store", issued.cacheControl());
        String temporary = issued.data().path("temporaryPassword").asString();
        assertTrue(temporary.matches("[A-Z2-7]{4}(-[A-Z2-7]{4}){3}"), "모양이 다르다");
        var left = Duration.between(Instant.now(), Instant.parse(issued.data().path("expiresAt").asString()));
        assertTrue(left.toMinutes() >= 23 * 60 + 59 && left.toHours() <= 24, left.toString());
        assertEquals(401, call(HttpMethod.GET, "/api/user/profile", target.access(), null).status());
        assertEquals(401, call(HttpMethod.POST, "/api/auth/refresh", null, Map.of("refreshToken", target.refresh())).status());
        assertTrue(recovery.codeMatches(target.id(), code));

        var step = ok(200, login(target.email(), temporary)).data();
        assertEquals("newPassword", step.path("twoFactor").asString());
        assertEquals(204, call(HttpMethod.POST, "/api/auth/password-reset/temporary", null, Map.of("challenge", step.path("challenge").asString(), "newPassword", NEXT)).status());
        ok(200, login(target.email(), NEXT));
    }

    @Test void theOriginalPasswordStillWorksAfterIssuing() throws Exception {
        var target = member();
        ok(200, issue(boss(), target.id()));
        ok(200, login(target.email(), PASSWORD));
        assertFalse(left(target));
    }

    @Test void issuingLeavesOneNoticeAndOneAuditRowWithoutTheValue() throws Exception {
        var target = member(); var boss = boss();
        String temporary = ok(200, issue(boss, target.id())).data().path("temporaryPassword").asString();

        var notices = payloads(target.id(), "NOTIFICATION");
        assertEquals(1, notices.size());
        var notice = mapper.readTree(notices.get(0));
        assertEquals(List.of("보안", "운영자가 임시 비밀번호를 발급했어요. 요청한 적이 없으면 운영자에게 알려 주세요."), List.of(notice.path("kind").asString(), notice.path("title").asString()));
        var audits = audits("TEMP_PASSWORD_ISSUE");
        assertEquals(1, audits.size());
        assertEquals(List.of(boss.id(), target.id()), List.of(audits.get(0).path("actor").asString(), audits.get(0).path("target").asString()));
        assertEquals(mapper.readTree("{\"discardPassword\":false,\"unsuspend\":false}"), audits.get(0).path("detail"));
        String hash = jdbc.queryForObject("SELECT temp_hash FROM account_recovery WHERE user_id=?", String.class, target.id());
        for (String row : jdbc.queryForList("SELECT payload FROM feature_record", String.class))
            for (String secret : List.of(temporary, temporary.replace("-", ""), hash)) assertFalse(row.contains(secret), "기록에 값이 남았다");
    }

    @Test void issuingAgainWorksAtOnceAndEndsTheEarlierOne() throws Exception {
        var target = member(); var boss = boss();
        String first = ok(200, issue(boss, target.id())).data().path("temporaryPassword").asString();
        String second = ok(200, issue(boss, target.id())).data().path("temporaryPassword").asString();
        refused(401, null, login(target.email(), first));
        assertEquals("newPassword", ok(200, login(target.email(), second)).data().path("twoFactor").asString());
    }

    @Test void discardingEndsTheOriginalPasswordAndTheResetCode() throws Exception {
        var target = member();
        String code = resetCode(target);
        String temporary = ok(200, issue(boss(), target.id(), "discardPassword", true)).data().path("temporaryPassword").asString();
        refused(401, null, login(target.email(), PASSWORD));
        assertFalse(recovery.codeMatches(target.id(), code));
        refused(400, null, call(HttpMethod.POST, "/api/auth/password-reset", null, Map.of("email", target.email(), "resetCode", code, "newPassword", NEXT)));
        assertEquals("newPassword", ok(200, login(target.email(), temporary)).data().path("twoFactor").asString());
    }

    @Test void aSuspendedAccountIsReopenedOnlyTogetherWithDiscarding() throws Exception {
        var target = member(); var boss = boss();
        jdbc.update("UPDATE users SET st='SUSPENDED' WHERE id=?", target.id());
        ok(200, check(boss, target.id()));
        refused(409, null, issue(boss, target.id()));
        refused(409, null, issue(boss, target.id(), "discardPassword", true));
        refused(400, null, issue(boss, target.id(), "unsuspend", true));
        refused(400, null, issue(boss, target.id(), "unsuspend", true, "discardPassword", false));
        assertEquals("SUSPENDED", status(target));

        String temporary = ok(200, issue(boss, target.id(), "unsuspend", true, "discardPassword", true)).data().path("temporaryPassword").asString();

        assertEquals("ACTIVE", status(target));
        refused(401, null, login(target.email(), PASSWORD));
        assertEquals("newPassword", ok(200, login(target.email(), temporary)).data().path("twoFactor").asString());
        assertEquals(mapper.readTree("{\"discardPassword\":true,\"unsuspend\":true}"), audits("TEMP_PASSWORD_ISSUE").get(0).path("detail"));
    }

    @Test void theOptionsAreTrueOrFalseAndFitTheAccount() throws Exception {
        var target = member(); var boss = boss();
        refused(400, null, issue(boss, target.id(), "unsuspend", true, "discardPassword", true)); // 정지한 계정이 아니다
        for (Object wrong : List.of("true", 1, List.of())) {
            refused(400, null, issue(boss, target.id(), "discardPassword", wrong));
            refused(400, null, issue(boss, target.id(), "unsuspend", wrong));
        }
        refused(400, null, issue(boss, target.id(), "reason", "x"));
        assertFalse(left(target));
    }

    @Test void accountsThatAreNotTargetsAreRefusedByBoth() throws Exception {
        var boss = boss(); var admin = administrator("ADMIN_OPS");
        var deleted = member(); jdbc.update("UPDATE users SET st='DELETED', d_at=CURRENT_TIMESTAMP WHERE id=?", deleted.id());
        var closed = member(); jdbc.update("UPDATE users SET wd_req_utc=? WHERE id=?", Timestamp.from(Instant.now().minus(Duration.ofDays(40))), closed.id());
        for (var target : List.of(boss, admin, deleted, closed)) {
            refused(409, null, check(boss, target.id()));
            refused(409, null, issue(boss, target.id()));
            assertFalse(left(target));
        }
        refused(404, null, check(boss, "none"));
        refused(404, null, issue(boss, "none"));
        var leaving = member(); jdbc.update("UPDATE users SET wd_req_utc=? WHERE id=?", Timestamp.from(Instant.now().minus(Duration.ofDays(3))), leaving.id());
        ok(200, check(boss, leaving.id()));
        ok(200, issue(boss, leaving.id()));
        assertNotNull(jdbc.queryForObject("SELECT wd_req_utc FROM users WHERE id=?", Timestamp.class, leaving.id()), "탈퇴 신청은 그대로다");
    }

    /** 막힌 시각은 요청한 관리자의 시간대로, 적힌 때에는 할 수 있게 분을 올려 적는다. */
    @Test void issuingWaitsSeventyTwoHoursAfterATwoFactorReset() throws Exception {
        var target = member(); var boss = boss();
        jdbc.update("UPDATE users SET tz='America/New_York' WHERE id=?", boss.id());
        resetCode(target);
        var reset = LocalDateTime.now(ZoneOffset.UTC).minusHours(71).withSecond(30).withNano(0);
        jdbc.update("UPDATE account_recovery SET two_factor_reset_utc=? WHERE user_id=?", reset, target.id());
        var until = reset.plusHours(72).toInstant(ZoneOffset.UTC);

        assertEquals(until, Instant.parse(ok(200, check(boss, target.id())).data().path("blockedUntil").asString()));
        String time = until.plusSeconds(30).atZone(ZoneId.of("America/New_York")).format(DateTimeFormatter.ofPattern("M월 d일 HH:mm"));
        refused(409, "2단계 인증 초기화나 임시 비밀번호 발급 뒤 72시간이 지나야 해요. " + time + "부터 할 수 있어요.", issue(boss, target.id()));
        assertFalse(left(target));

        jdbc.update("UPDATE account_recovery SET two_factor_reset_utc=? WHERE user_id=?", reset.minusHours(2), target.id());
        assertTrue(ok(200, check(boss, target.id())).data().path("blockedUntil").isNull());
        ok(200, issue(boss, target.id()));
    }

    private Reply update(Member admin, String id, String status) throws Exception { return call(HttpMethod.PUT, "/api/admin/users/" + id, admin.access(), Map.of("status", status, "currentPassword", PASSWORD)); }

    /** 처음부터 관리자였든 이번에 역할을 받았든 같다. */
    @Test void deletingAnAdministratorWithTwoFactorStartsTheSeventyTwoHours() throws Exception {
        var boss = boss(); var admin = administrator("ADMIN_OPS"); var promoted = member();
        enroll(promoted.id());
        ok(200, call(HttpMethod.PUT, "/api/admin/users/" + promoted.id() + "/roles", boss.access(), Map.of("roles", List.of("ADMIN_OPS"), "currentPassword", PASSWORD)));
        for (var target : List.of(admin, promoted)) {
            ok(200, update(boss, target.id(), "DELETED"));
            ok(200, update(boss, target.id(), "ACTIVE"));
            assertFalse(twoFactor.registered(target.id()));

            assertFalse(ok(200, check(boss, target.id())).data().path("blockedUntil").isNull());
            refused(409, null, issue(boss, target.id()));
            assertFalse(left(target));

            jdbc.update("UPDATE account_recovery SET two_factor_reset_utc=? WHERE user_id=?", LocalDateTime.now(ZoneOffset.UTC).minusHours(73), target.id());
            ok(200, issue(boss, target.id()));
        }
    }

    @Test void deletingAnAdministratorWithoutTwoFactorStartsNothing() throws Exception {
        var boss = boss(); var target = member();
        jdbc.update("UPDATE users SET role='ADMIN' WHERE id=?", target.id());
        jdbc.update("INSERT INTO user_role (user_id, role, granted_at) VALUES (?, 'ADMIN_OPS', CURRENT_TIMESTAMP)", target.id());
        ok(200, update(boss, target.id(), "DELETED"));
        ok(200, update(boss, target.id(), "ACTIVE"));
        ok(200, issue(boss, target.id()));
    }

    /** 역할을 DB에서 지정했어도 같다. 본인은 일반 계정이 된 뒤 새로 받는다. */
    @Test void leavingAnAdministratorRoleEndsTheResetCode() throws Exception {
        var boss = boss(); var target = member();
        String code = resetCode(target);
        jdbc.update("UPDATE users SET role='ADMIN' WHERE id=?", target.id());
        ok(200, call(HttpMethod.PUT, path(target.id(), "roles"), boss.access(), Map.of("roles", List.of(), "currentPassword", PASSWORD)));
        refused(400, null, reset(target, code));
        ok(200, login(target.email(), PASSWORD));
        assertEquals(204, reset(target, resetCode(target)).status());
    }

    @Test void aRestoredAdministratorAccountHasNoResetCode() throws Exception {
        var boss = boss(); var target = member();
        String code = resetCode(target);
        enroll(target.id());
        jdbc.update("UPDATE users SET role='ADMIN' WHERE id=?", target.id());
        ok(200, update(boss, target.id(), "DELETED"));
        assertNotNull(recovery.find(target.id()).twoFactorResetUtc(), "72시간을 세는 시각은 남는다");
        ok(200, update(boss, target.id(), "ACTIVE"));
        refused(400, null, reset(target, code));
        ok(200, login(target.email(), PASSWORD));
    }

    /** DB로 역할을 뺀 계정은 역할 표에 행이 남아 있다. */
    @Test void restoringAnAccountWithLeftoverAdministratorRolesEndsTheResetCode() throws Exception {
        var boss = boss(); var target = member();
        jdbc.update("INSERT INTO user_role(user_id,role,granted_at) VALUES (?,'ADMIN_OPS',CURRENT_TIMESTAMP)", target.id());
        jdbc.update("UPDATE users SET role='USER' WHERE id=?", target.id());
        String code = resetCode(target);
        ok(200, update(boss, target.id(), "DELETED"));
        ok(200, update(boss, target.id(), "ACTIVE"));
        refused(400, null, reset(target, code));
        ok(200, login(target.email(), PASSWORD));
    }

    @Test void suspendingOrDeletingEndsTheTemporaryPassword() throws Exception {
        var boss = boss();
        for (String closed : List.of("SUSPENDED", "DELETED")) {
            var target = member();
            String temporary = ok(200, issue(boss, target.id())).data().path("temporaryPassword").asString();
            ok(200, update(boss, target.id(), closed));
            assertFalse(left(target));
            ok(200, update(boss, target.id(), "ACTIVE"));
            refused(401, null, login(target.email(), temporary));
            ok(200, login(target.email(), PASSWORD));
        }
    }

    // 4. 겹친 요청

    @Test void aRequestWaitingForTheAccountSeesWhatChangedMeanwhile() throws Exception {
        var target = member(); var boss = boss();
        refused(409, null, overlapped(() -> { users.findByIdForUpdate(target.id()); jdbc.update("UPDATE users SET role='ADMIN' WHERE id=?", target.id()); }, () -> issue(boss, target.id())));
        assertFalse(left(target));
        // 확인 자료도 로그인이 끝난 관리자에게는 보이지 않는다
        var other = member();
        refused(401, null, overlapped(() -> { users.findByIdForUpdate(boss.id()); jdbc.update("UPDATE refresh_token SET rev_utc=CURRENT_TIMESTAMP WHERE user_id=?", boss.id()); }, () -> check(boss, other.id())));
        assertEquals(List.of(), audits("RECOVERY_CHECK"));
    }

    @Test void twoAdministratorsIssuingTogetherLeaveOnlyTheLastValue() throws Exception {
        var target = member(); var one = boss(); var two = boss();
        var pool = Executors.newFixedThreadPool(2);
        try {
            int usable = 0;
            for (var reply : pool.invokeAll(List.<Callable<Reply>>of(() -> issue(one, target.id()), () -> issue(two, target.id())), 30, TimeUnit.SECONDS))
                if (recovery.temporaryMatches(target.id(), ok(200, reply.get()).data().path("temporaryPassword").asString(), LocalDateTime.now(ZoneOffset.UTC))) usable++;
            assertEquals(1, usable);
        } finally { pool.shutdownNow(); }
    }
}
