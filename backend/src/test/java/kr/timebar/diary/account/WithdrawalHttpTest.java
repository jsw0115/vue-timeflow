// 탈퇴 신청·취소·30일 유예와 닫힌 계정의 차단, 최고 관리자 보호를 실제 보안 필터·JPA·SQL 트랜잭션으로 검증한다(탈퇴 설계 6절).
package kr.timebar.diary.account;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import kr.timebar.diary.TimebarDiaryApplication;
import kr.timebar.diary.auth.UserEntity;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import javax.sql.DataSource;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.TimeZone;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

/** 표는 JPA와 workspace 마이그레이션이 함께 만든다. V6의 ALTER는 JPA가 이미 만든 열이라 건너뛴다(continue-on-error). */
@SpringBootTest(classes = TimebarDiaryApplication.class, properties = {
        "spring.config.location=optional:classpath:/withdrawal-isolation-test.yml",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.url=jdbc:h2:mem:withdrawal;MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.jpa.open-in-view=false",
        "spring.jpa.properties.hibernate.jdbc.time_zone=UTC",
        "spring.jpa.defer-datasource-initialization=true",
        "spring.sql.init.mode=always",
        "spring.sql.init.continue-on-error=true",
        "spring.sql.init.schema-locations=classpath:db/workspace/V6__frontend_feature_records.sql,classpath:db/workspace/V9__idempotency_key.sql,"
                + "classpath:db/workspace/V10__record_link.sql,classpath:db/workspace/V11__group_share_level.sql,classpath:db/workspace/V12__challenge_checkin.sql,classpath:db/workspace/V14__user_roles.sql,classpath:db/workspace/V15__portfolio_attachment.sql,classpath:db/workspace/V17__admin_two_factor.sql,classpath:db/workspace/V18__mentor_verification.sql,classpath:db/workspace/V21__mentor_content.sql,classpath:db/workspace/V22__support_screenshot.sql,classpath:db/workspace/V23__login_session.sql,classpath:db/workspace/V24__mentor_temp_hide.sql,classpath:db/workspace/V25__community_sanction.sql,classpath:db/workspace/V26__account_recovery.sql",
        "spring.flyway.enabled=false",
        "app.chat.enabled=false",
        "app.holidays.refresh=false",
        "app.security.jwt.secret=withdrawal-test-secret-at-least-32-bytes",
        "app.security.admin-2fa.enabled=false",
        "management.health.redis.enabled=false"})
@AutoConfigureMockMvc
@Timeout(120)
class WithdrawalHttpTest {
    private static final String WITHDRAWAL = "/api/user/withdrawal", PASSWORD = "right-pass-1";
    private static final Duration GRACE = Duration.ofDays(30), TICK = Duration.ofNanos(1000);

    @Autowired MockMvc mvc;
    @Autowired kr.timebar.diary.auth.SignupLimiter signupLimiter;
    @Autowired kr.timebar.diary.auth.AuthController authController;
    @Autowired ObjectMapper mapper;
    @Autowired JdbcTemplate jdbc;
    @Autowired PlatformTransactionManager transactionManager;
    @Autowired kr.timebar.diary.operations.AccountPurge purge;

    record Reply(int status, JsonNode body) {
        JsonNode data() { return body.path("data"); }
        String message() { return body.path("message").asString(); }
    }
    record Account(String id, String email, String access, String refresh) { }

    /** 탈퇴 열만은 JPA가 만든 것을 버리고 실제 V16으로 넣는다. */
    @BeforeAll static void useTheRealMigration(@Autowired DataSource source) {
        new JdbcTemplate(source).execute("ALTER TABLE users DROP COLUMN IF EXISTS wd_req_utc");
        new ResourceDatabasePopulator(new ClassPathResource("db/workspace/V16__account_withdrawal.sql")).execute(source);
    }
    @BeforeEach void clean() {
        ReflectionTestUtils.setField(signupLimiter, "tries", new java.util.HashMap<>());
        ReflectionTestUtils.setField(ReflectionTestUtils.getField(authController, "loginFailures"), "tries", new java.util.HashMap<>());
        for (String table : List.of("mentor_evidence", "mentor_application", "user_role", "refresh_token", "login_session", "account_recovery", "login_throttle", "admin_totp", "feature_record", "users")) jdbc.update("DELETE FROM " + table);
    }
    @AfterEach void restoreClock() { clock(Clock.systemUTC()); }

    private static void clock(Clock clock) { ReflectionTestUtils.setField(UserEntity.class, "clock", clock); }
    private static void now(Instant instant) { clock(Clock.fixed(instant, ZoneOffset.UTC)); }

    private Reply call(HttpMethod method, String path, String token, Object body) throws Exception {
        var request = request(method, path);
        if (token != null) request.header("Authorization", "Bearer " + token);
        if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body));
        var response = mvc.perform(request).andReturn().getResponse();
        String text = response.getContentAsString(StandardCharsets.UTF_8);
        return new Reply(response.getStatus(), text.isEmpty() ? mapper.createObjectNode() : mapper.readTree(text));
    }
    /** 스크린샷 한 장을 붙인 버그 제보. */
    private JsonNode bugReport(Account account) throws Exception {
        var image = new java.io.ByteArrayOutputStream();
        javax.imageio.ImageIO.write(new java.awt.image.BufferedImage(4, 4, java.awt.image.BufferedImage.TYPE_INT_RGB), "png", image);
        var response = mvc.perform(multipart("/api/support/tickets").file(new MockMultipartFile("ticket", "", "application/json", mapper.writeValueAsBytes(Map.of("title", "제보", "body", "내용", "category", "BUG"))))
                .file(new MockMultipartFile("files", "a.png", "image/png", image.toByteArray())).header("Authorization", "Bearer " + account.access())).andReturn().getResponse();
        assertEquals(201, response.getStatus());
        return mapper.readTree(response.getContentAsString(StandardCharsets.UTF_8)).path("data");
    }
    private Reply login(String email, String password) throws Exception { return call(HttpMethod.POST, "/api/auth/login", null, Map.of("email", email, "password", password)); }
    private Reply withdraw(Account account, String password) throws Exception { return call(HttpMethod.POST, WITHDRAWAL, account.access(), Map.of("password", password)); }
    private Reply refresh(Account account) throws Exception { return call(HttpMethod.POST, "/api/auth/refresh", null, Map.of("refreshToken", account.refresh())); }
    private Account signedIn(String email) throws Exception {
        var data = login(email, PASSWORD).data();
        return new Account(data.path("userId").asString(), email, data.path("accessToken").asString(), data.path("refreshToken").asString());
    }
    private Account member() throws Exception {
        String email = UUID.randomUUID() + "@example.test";
        assertEquals(201, call(HttpMethod.POST, "/api/auth/signup", null, Map.of("email", email, "nickname", "홍길동", "password", PASSWORD, "agreeTerms", true, "agreePrivacy", true, "over14", true)).status());
        return signedIn(email);
    }
    /** 역할 행 없이 users.role만 ADMIN인 계정도 최고 관리자다. */
    private Account superAdmin() throws Exception {
        var account = member();
        jdbc.update("UPDATE users SET role='ADMIN' WHERE id=?", account.id());
        return signedIn(account.email());
    }
    private Object storedRequest(Account account) { return jdbc.queryForMap("SELECT wd_req_utc FROM users WHERE id=?", account.id()).get("wd_req_utc"); }
    private static void assertNotRequested(Reply reply) {
        assertEquals(200, reply.status());
        assertTrue(reply.data().path("requestedAt").isNull() && reply.data().path("closesAt").isNull(), reply.body().toString());
    }

    @Test void graceKeepsEverythingWorkingUntilTheLastMomentAndCanBeCancelled() throws Exception {
        var me = member();
        assertNotRequested(call(HttpMethod.GET, WITHDRAWAL, me.access(), null));

        var first = withdraw(me, PASSWORD);
        assertEquals(200, first.status(), first.body().toString());
        Instant requested = Instant.parse(first.data().path("requestedAt").asString());
        assertEquals(requested.plus(GRACE), Instant.parse(first.data().path("closesAt").asString()));
        assertEquals(first.data(), call(HttpMethod.GET, WITHDRAWAL, me.access(), null).data(), "저장한 뒤 읽어도 같은 시각이다");

        now(requested.plus(Duration.ofDays(5)));
        assertEquals(first.data(), withdraw(me, PASSWORD).data(), "다시 신청해도 처음 시각이 남는다");

        now(requested.plus(GRACE).minus(TICK));
        assertEquals(200, call(HttpMethod.GET, "/api/user/profile", me.access(), null).status());
        assertEquals(200, login(me.email(), PASSWORD).status());
        assertEquals(200, refresh(me).status());

        assertNotRequested(call(HttpMethod.DELETE, WITHDRAWAL, me.access(), null));
        assertNull(storedRequest(me));
        now(requested.plus(Duration.ofDays(31)));
        assertEquals(200, call(HttpMethod.GET, "/api/user/profile", me.access(), null).status());
        assertEquals(200, login(me.email(), PASSWORD).status());
    }

    /** 서버가 UTC가 아닌 시간대로 돌아도 DB에는 UTC로 남는다. 아니면 다른 시간대의 서버로 옮겼을 때 닫히는 시각이 달라진다. */
    @Test void theStoredTimeIsUtcWhateverTheServerTimeZone() throws Exception {
        var zone = TimeZone.getDefault();
        TimeZone.setDefault(TimeZone.getTimeZone("Asia/Seoul"));
        try {
            var me = member();
            String requested = withdraw(me, PASSWORD).data().path("requestedAt").asString();
            String stored = jdbc.queryForObject("SELECT CAST(wd_req_utc AS VARCHAR(40)) FROM users WHERE id=?", String.class, me.id());
            assertEquals(Instant.parse(requested), Instant.parse(stored.replace(' ', 'T') + "Z"));
        } finally { TimeZone.setDefault(zone); }
    }

    @Test void thirtyDaysAfterTheRequestTheAccountIsShutOut() throws Exception {
        var me = member();
        var item = call(HttpMethod.POST, "/api/work/portfolio", me.access(), Map.of("title", "공개 항목", "kind", "사례"));
        var link = call(HttpMethod.POST, "/api/work/portfolio-links", me.access(), Map.of("itemIds", List.of(item.data().path("id").asString())));
        String publicUrl = link.data().path("url").asString();
        Instant requested = Instant.parse(withdraw(me, PASSWORD).data().path("requestedAt").asString());

        now(requested.plus(GRACE).minus(TICK));
        assertEquals(200, call(HttpMethod.GET, publicUrl, null, null).status());

        now(requested.plus(GRACE));
        assertEquals(404, call(HttpMethod.GET, publicUrl, null, null).status());
        assertEquals(401, call(HttpMethod.GET, "/api/user/profile", me.access(), null).status());
        assertEquals(401, call(HttpMethod.PUT, "/api/user/password", me.access(), Map.of("currentPassword", PASSWORD, "newPassword", "other-pass-2")).status());
        assertEquals(401, call(HttpMethod.DELETE, WITHDRAWAL, me.access(), null).status());
        assertEquals(403, refresh(me).status());

        var closed = login(me.email(), PASSWORD);
        assertEquals(403, closed.status());
        assertEquals("탈퇴로 닫힌 계정이에요.", closed.message());
        var wrong = login(me.email(), "wrong-pass-1");
        assertEquals(401, wrong.status());
        assertEquals("이메일 또는 비밀번호가 올바르지 않습니다.", wrong.message(), "비밀번호를 모르면 닫힌 계정인지 드러나지 않는다");
        assertEquals(409, call(HttpMethod.POST, "/api/auth/signup", null, Map.of("email", me.email(), "nickname", "홍길동", "password", PASSWORD, "agreeTerms", true, "agreePrivacy", true, "over14", true)).status());
        assertTrue(jdbc.queryForObject("SELECT COUNT(*) FROM feature_record WHERE owner_id=?", Integer.class, me.id()) > 0, "자료는 날마다 도는 정리가 지운다");
    }

    /** 신청 30일 뒤 자료가 지워지고 번호만 남는다. 그 전과 취소한 계정은 그대로다(IMP-101). */
    @Test void aClosedAccountLosesItsRecordsAndOnlyItsNumberStays() throws Exception {
        var me = member(); var friend = member(); var stays = member();
        assertEquals("1.0/2.6", jdbc.queryForObject("SELECT CONCAT(terms_ver,'/',privacy_ver) FROM users WHERE id=? AND agreed_utc IS NOT NULL", String.class, me.id()));
        var join = Map.of("title", "운동 인증방", "joinPolicy", "open", "visibility", "public", "capacity", 10);
        String mine = call(HttpMethod.POST, "/api/communities", me.access(), join).data().path("id").asString();
        String alone = call(HttpMethod.POST, "/api/communities", me.access(), join).data().path("id").asString();
        assertEquals(200, call(HttpMethod.POST, "/api/communities/" + mine + "/join", friend.access(), Map.of()).status());
        String posts = "/api/communities/" + mine + "/posts";
        String myPost = call(HttpMethod.POST, posts, me.access(), Map.of("body", "내 글")).data().path("id").asString();
        String friendPost = call(HttpMethod.POST, posts, friend.access(), Map.of("body", "친구 글")).data().path("id").asString();
        assertEquals(201, call(HttpMethod.POST, posts + "/" + friendPost + "/comments", me.access(), Map.of("body", "내 댓글")).status());
        assertEquals(201, call(HttpMethod.POST, posts + "/" + myPost + "/comments", friend.access(), Map.of("body", "친구 댓글")).status());
        assertEquals(201, call(HttpMethod.POST, posts + "/" + myPost + "/report", friend.access(), Map.of("reason", "비방")).status());
        assertEquals(201, call(HttpMethod.POST, "/api/work/portfolio", me.access(), Map.of("title", "내 자료", "kind", "사례")).status());
        assertEquals(201, call(HttpMethod.POST, "/api/work/portfolio", stays.access(), Map.of("title", "남는 자료", "kind", "사례")).status());
        assertEquals(1, bugReport(me).path("screenshotCount").asInt());
        assertEquals(1, bugReport(stays).path("screenshotCount").asInt());
        // 운영자가 문의마다 남긴 심각도와 묶기
        jdbc.update("INSERT INTO feature_record(owner_id,kind,record_id,payload,version,created_at,updated_at) SELECT '__system__','TICKET_TRIAGE',record_id,'{\"severity\":\"ERROR\"}',1,'2026','2026' FROM feature_record WHERE kind='TICKET'");
        jdbc.update("INSERT INTO feature_record(owner_id,kind,record_id,payload,version,created_at,updated_at) VALUES (?,'MODERATION','m1',?,1,'2026','2026')", friend.id(), "{\"messageId\":\"m1\",\"senderId\":\"" + me.id() + "\",\"messageBody\":\"내 채팅\",\"reason\":\"욕설\"}");
        // 선배 글: 내 팁, 친구가 답한 내 질문, 친구 질문의 채택된 내 답변, 내 프로필 신고
        String post = "INSERT INTO mentor_post(id,kind,author_id,title,body,topic,job_group,status,accepted_reply_id,created_at) VALUES (?,?,?,'제목','본문','기타','개발','VISIBLE',?,CURRENT_TIMESTAMP)";
        String reply = "INSERT INTO mentor_reply(id,post_id,author_id,kind,body,status,created_at) VALUES (?,?,?,'ANSWER','답','VISIBLE',CURRENT_TIMESTAMP)";
        jdbc.update(post, "tip1", "TIP", me.id(), null);
        jdbc.update(post, "q1", "QUESTION", me.id(), null);
        jdbc.update(post, "q2", "QUESTION", friend.id(), "a2");
        jdbc.update(reply, "a1", "q1", friend.id());
        jdbc.update(reply, "a2", "q2", me.id());
        jdbc.update("INSERT INTO mentor_report(id,target_kind,target_id,reporter_id,reason,status,created_at) VALUES ('r1','PROFILE',?,?,'SPAM','PENDING',CURRENT_TIMESTAMP)", me.id(), friend.id());
        for (var account : List.of(me, stays)) jdbc.update("INSERT INTO account_recovery(user_id,code_hash) VALUES (?,?)", account.id(), "0".repeat(64));
        for (var account : List.of(me, stays)) jdbc.update("INSERT INTO community_sanction(id,user_id,kind,reason,starts_at,created_by) VALUES (?,?,'WARN','광고',CURRENT_TIMESTAMP,'admin')", "s-" + account.id().substring(0, 20), account.id());
        Instant requested = Instant.parse(withdraw(me, PASSWORD).data().path("requestedAt").asString());
        assertEquals(200, withdraw(stays, PASSWORD).status());
        assertEquals(200, call(HttpMethod.DELETE, WITHDRAWAL, stays.access(), null).status());

        assertEquals(0, purge.sweep(requested.plus(GRACE).minus(TICK)));
        assertEquals(1, purge.sweep(requested.plus(GRACE)));
        assertEquals(0, purge.sweep(requested.plus(GRACE)), "한 번만 지운다");

        for (String sql : List.of("feature_record WHERE owner_id", "feature_member WHERE user_id", "refresh_token WHERE user_id", "login_session WHERE user_id", "account_recovery WHERE user_id")) assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM " + sql + "=?", Integer.class, me.id()), sql);
        for (String text : List.of("내 글", "내 댓글", "내 채팅", "친구 댓글", me.email())) assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM feature_record WHERE payload LIKE ?", Integer.class, "%" + text + "%"), text);
        for (String text : List.of("친구 글", "남는 자료", "욕설", "비방")) assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM feature_record WHERE payload LIKE ?", Integer.class, "%" + text + "%"), text);
        for (String sql : List.of("mentor_post WHERE author_id", "mentor_reply WHERE author_id", "mentor_report WHERE target_id", "support_screenshot WHERE owner_id", "community_sanction WHERE user_id"))
            assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM " + sql + "=?", Integer.class, me.id()), sql);
        for (String sql : List.of("login_session", "community_sanction", "account_recovery")) assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM " + sql + " WHERE user_id=?", Integer.class, stays.id()), sql);
        assertEquals("q1,q2", jdbc.queryForList("SELECT id FROM mentor_post WHERE accepted_reply_id IS NULL ORDER BY id", String.class).stream().collect(java.util.stream.Collectors.joining(",")));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM support_screenshot WHERE owner_id=?", Integer.class, stays.id()));
        assertEquals(jdbc.queryForList("SELECT record_id FROM feature_record WHERE kind='TICKET' ORDER BY record_id", String.class), jdbc.queryForList("SELECT record_id FROM feature_record WHERE kind='TICKET_TRIAGE' ORDER BY record_id", String.class), "문의의 심각도와 묶기는 문의와 함께 지운다");
        var row = jdbc.queryForMap("SELECT * FROM users WHERE id=?", me.id());
        assertEquals("deleted-" + me.id() + "@invalid", row.get("email"));
        assertEquals("탈퇴한 사용자", row.get("nick"));
        assertEquals("!", row.get("pw_hash"));
        // 다른 회원이 있던 커뮤니티는 그 회원에게 넘어가고 혼자 쓰던 것은 사라진다
        assertEquals("owner", jdbc.queryForObject("SELECT role FROM feature_member WHERE space_id=? AND user_id=?", String.class, mine, friend.id()));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM feature_record WHERE record_id=?", Integer.class, alone));
        // 지운 계정은 되돌릴 수 없고 같은 이메일로 새로 가입할 수 있다
        assertEquals(409, call(HttpMethod.PUT, "/api/admin/users/" + me.id(), superAdmin().access(), Map.of("status", "ACTIVE")).status());
        assertEquals(201, call(HttpMethod.POST, "/api/auth/signup", null, Map.of("email", me.email(), "nickname", "홍길동", "password", PASSWORD, "agreeTerms", true, "agreePrivacy", true, "over14", true)).status());
    }

    /** 관리자가 삭제한 계정도 30일 동안 되돌릴 수 있고 그 뒤에 지운다. 정지한 계정은 지우지 않는다. */
    @Test void anAccountDeletedByAnAdminIsPurgedAfterTheSameGrace() throws Exception {
        var boss = superAdmin(); var deleted = member(); var suspended = member();
        for (var account : List.of(deleted, suspended)) jdbc.update("INSERT INTO admin_totp (user_id, secret_enc, last_step) VALUES (?, ?, 0)", account.id(), new byte[]{1});
        assertEquals(200, call(HttpMethod.PUT, "/api/admin/users/" + deleted.id(), boss.access(), Map.of("status", "DELETED", "currentPassword", PASSWORD)).status());
        assertEquals(200, call(HttpMethod.PUT, "/api/admin/users/" + suspended.id(), boss.access(), Map.of("status", "SUSPENDED")).status());
        assertEquals(0, purge.sweep(Instant.now().plus(GRACE).minus(Duration.ofHours(1))));
        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM admin_totp", Integer.class), "인증 앱 등록도 그때까지 남는다");
        assertEquals(1, purge.sweep(Instant.now().plus(GRACE).plus(Duration.ofHours(1))));
        assertEquals(List.of(suspended.id()), jdbc.queryForList("SELECT user_id FROM admin_totp", String.class));
    }

    /** 할 일과 루틴은 지울 때 표시만 하므로 하루 한 번 하는 정리가 딸린 행까지 지운다. 지우지 않은 것은 남는다. */
    @Test void deletedTasksAndRoutinesLeaveTheDatabaseWithinADay() throws Exception {
        var me = member();
        for (String title : List.of("지울 할 일", "남길 할 일")) assertEquals(201, call(HttpMethod.POST, "/api/tasks", me.access(), Map.of("title", title)).status());
        jdbc.update("UPDATE task SET d_at = CURRENT_TIMESTAMP WHERE title = '지울 할 일'");
        purge.scheduled();
        assertEquals(List.of("남길 할 일"), jdbc.queryForList("SELECT title FROM task WHERE user_id = ?", String.class, me.id()));
    }

    /** 날마다 도는 정리는 만료한 지 30일이 지난 토큰과 함께 그 로그인의 줄을 지운다. 토큰이 남은 로그인은 그대로다. */
    @Test void endedLoginsAreClearedWithTheirTokens() throws Exception {
        var gone = member(); var stays = member();
        for (var account : List.of(gone, stays)) jdbc.update("UPDATE login_session SET last_seen_utc=? WHERE user_id=?", java.time.LocalDateTime.now(ZoneOffset.UTC).minusDays(31), account.id());
        jdbc.update("UPDATE refresh_token SET exp_utc=? WHERE user_id=?", java.time.LocalDateTime.now().minusDays(31), gone.id());

        purge.scheduled();

        assertEquals(List.of(stays.id()), jdbc.queryForList("SELECT user_id FROM login_session", String.class));
    }

    @Test void signupNeedsTheAgeCheckAndACleanName() throws Exception {
        var body = new java.util.HashMap<String, Object>(Map.of("email", UUID.randomUUID() + "@example.test", "nickname", "홍길동", "password", PASSWORD, "agreeTerms", true, "agreePrivacy", true));
        assertEquals(400, call(HttpMethod.POST, "/api/auth/signup", null, body).status());
        body.put("over14", true); body.put("nickname", "병.신");
        assertEquals(400, call(HttpMethod.POST, "/api/auth/signup", null, body).status());
        body.put("nickname", "시발점");
        assertEquals(201, call(HttpMethod.POST, "/api/auth/signup", null, body).status());
    }

    @Test void theRequestNeedsThePasswordAndSharesTheChangeLimit() throws Exception {
        var me = member();
        assertEquals(400, call(HttpMethod.POST, WITHDRAWAL, me.access(), Map.of()).status());
        assertEquals(400, call(HttpMethod.POST, WITHDRAWAL, me.access(), Map.of("password", PASSWORD, "userId", "other")).status());
        assertEquals(401, call(HttpMethod.POST, WITHDRAWAL, null, Map.of("password", PASSWORD)).status());
        // 401이면 화면의 요청 모듈이 토큰을 갱신해 같은 요청을 다시 보내 실패가 두 번 세어진다
        for (int i = 1; i <= 5; i++) assertEquals(400, withdraw(me, "wrong-pass-" + i).status(), i + "번째");
        assertEquals(403, withdraw(me, PASSWORD).status(), "다섯 번 틀리면 맞는 비밀번호도 잠시 막는다");
        assertNull(storedRequest(me));
        assertEquals(403, call(HttpMethod.PUT, "/api/user/password", me.access(), Map.of("currentPassword", PASSWORD, "newPassword", "other-pass-2")).status());
        assertEquals(200, login(me.email(), PASSWORD).status(), "로그인은 막지 않는다");
        assertNotRequested(call(HttpMethod.GET, WITHDRAWAL, me.access(), null));
    }

    /** 비밀번호 변경도 탈퇴와 같은 확인을 쓰므로 틀리면 같은 400이다(IMP-063 (4)). 401은 로그인이 풀렸을 때만 준다. */
    @Test void aWrongCurrentPasswordOnPasswordChangeIsTheSame400() throws Exception {
        var me = member();
        for (int i = 1; i <= 5; i++) {
            var wrong = call(HttpMethod.PUT, "/api/user/password", me.access(), Map.of("currentPassword", "wrong-pass-" + i, "newPassword", "other-pass-2"));
            assertEquals(400, wrong.status(), i + "번째");
            assertEquals("비밀번호가 맞지 않아요.", wrong.message());
        }
        assertEquals(403, call(HttpMethod.PUT, "/api/user/password", me.access(), Map.of("currentPassword", PASSWORD, "newPassword", "other-pass-2")).status(), "실패 횟수는 그대로 남는다");
        assertEquals(401, call(HttpMethod.PUT, "/api/user/password", null, Map.of("currentPassword", PASSWORD, "newPassword", "other-pass-2")).status());
        assertEquals(401, login(me.email(), "wrong-pass-1").status(), "로그인 실패는 그대로 401이다");
    }

    /** 로그인처럼 받은 그대로 비교한다. 앞뒤 공백을 잘라 맞다고 하지 않는다. 빈 값은 실패로 세지 않는다. */
    @Test void theCurrentPasswordIsComparedAsTyped() throws Exception {
        var me = member();
        var typed = List.of(" " + PASSWORD, PASSWORD + " ");
        assertEquals(400, withdraw(me, "  ").status());
        assertEquals("password를 입력해주세요.", withdraw(me, "  ").message());
        assertEquals("currentPassword를 입력해주세요.", change(me, "  ").message());
        for (String value : typed) for (var refused : List.of(withdraw(me, value), change(me, value))) {
            assertEquals(400, refused.status());
            assertEquals("비밀번호가 맞지 않아요.", refused.message());
        }
        assertEquals(4, jdbc.queryForObject("SELECT fail_cnt FROM login_throttle WHERE key_type='PASSWORD' AND key_val=?", Integer.class, me.id()));
        assertNull(storedRequest(me));
        assertEquals(401, login(me.email(), typed.get(0)).status());
        assertEquals(200, change(me, PASSWORD).status(), "입력한 그대로 맞으면 바꾼다");
    }
    private Reply change(Account account, String current) throws Exception {
        return call(HttpMethod.PUT, "/api/user/password", account.access(), Map.of("currentPassword", current, "newPassword", "other-pass-2"));
    }

    @Test void oneSuperAdminAlwaysStaysWhenTheyLeaveInTurn() throws Exception {
        var first = superAdmin();
        assertEquals(409, withdraw(first, PASSWORD).status(), "혼자면 신청할 수 없다");
        assertNull(storedRequest(first));

        var second = superAdmin();
        assertEquals(200, withdraw(first, PASSWORD).status());
        assertEquals(409, withdraw(second, PASSWORD).status(), "신청 중인 사람은 남는 사람으로 세지 않는다");
        assertNull(storedRequest(second));
        assertEquals(200, withdraw(first, PASSWORD).status(), "이미 신청한 사람의 재신청은 그대로다");

        assertEquals(200, call(HttpMethod.DELETE, WITHDRAWAL, first.access(), null).status());
        assertEquals(200, withdraw(second, PASSWORD).status());
    }

    @Test void adminScreensDoNotCountSomeoneWhoIsLeaving() throws Exception {
        var leaving = superAdmin();
        var staying = superAdmin();
        assertEquals(200, withdraw(leaving, PASSWORD).status());
        String path = "/api/admin/users/" + staying.id();
        assertEquals(409, call(HttpMethod.PUT, path + "/roles", leaving.access(), Map.of("roles", List.of(), "currentPassword", PASSWORD)).status());
        assertEquals(409, call(HttpMethod.PUT, path, leaving.access(), Map.of("status", "SUSPENDED")).status());
        assertEquals("ACTIVE", jdbc.queryForObject("SELECT st FROM users WHERE id=?", String.class, staying.id()));
        assertEquals("ADMIN", jdbc.queryForObject("SELECT role FROM users WHERE id=?", String.class, staying.id()));
    }

    @Test void adminStatusChangesKeepTheRequest() throws Exception {
        var boss = superAdmin();
        var user = member();
        assertEquals(200, withdraw(user, PASSWORD).status());
        Object requested = storedRequest(user);
        for (String status : List.of("SUSPENDED", "ACTIVE")) assertEquals(200, call(HttpMethod.PUT, "/api/admin/users/" + user.id(), boss.access(), Map.of("status", status)).status());
        assertEquals(requested, storedRequest(user));
    }

    /** 앞 신청이 커밋하기 전에 뒤 신청이 시작한다. 자기 행만 잠그면 뒤 신청은 앞 사람이 남는다고 보고 통과한다. */
    @Test void aRequestWaitsForAnotherSuperAdminsUncommittedRequest() throws Exception {
        var first = superAdmin();
        var second = superAdmin();
        var pool = Executors.newSingleThreadExecutor();
        try {
            Future<Reply> late = new TransactionTemplate(transactionManager).execute(status -> {
                jdbc.update("UPDATE users SET wd_req_utc=CURRENT_TIMESTAMP(6) WHERE id=?", first.id());
                Future<Reply> started = pool.submit(() -> withdraw(second, PASSWORD));
                try { Thread.sleep(1000); } catch (InterruptedException e) { throw new IllegalStateException(e); }
                assertFalse(started.isDone(), "앞 신청을 기다려야 한다");
                return started;
            });
            assertEquals(409, late.get(20, TimeUnit.SECONDS).status());
        } finally { pool.shutdownNow(); }
        assertNull(storedRequest(second));
    }

    @Test void onlyOneOfTwoSimultaneousSuperAdminRequestsPasses() throws Exception {
        var admins = List.of(superAdmin(), superAdmin());
        var pool = Executors.newFixedThreadPool(2);
        try {
            for (int round = 0; round < 5; round++) {
                jdbc.update("UPDATE users SET wd_req_utc=NULL");
                var barrier = new CyclicBarrier(2);
                var replies = admins.stream().map(admin -> pool.submit(() -> { barrier.await(); return withdraw(admin, PASSWORD).status(); })).toList();
                var statuses = new java.util.ArrayList<Integer>();
                for (var reply : replies) statuses.add(reply.get(20, TimeUnit.SECONDS));
                statuses.sort(null);
                assertEquals(List.of(200, 409), statuses);
                assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM users WHERE wd_req_utc IS NULL", Integer.class));
            }
        } finally { pool.shutdownNow(); }
    }
}
