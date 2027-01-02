// 커뮤니티 글·댓글, 이용자, 채팅, 선배 신고를 합쳐 계정마다 24시간에 20건까지 받고, 겹친 요청도 한도를 넘지 않는지 확인한다. 글쓴이의 계정 행을 기다렸다가 글을 다시 읽는지도 본다.
package kr.timebar.diary.mentor;

import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.auth.UserRoleStore;
import kr.timebar.diary.chat.api.ChatReportController;
import kr.timebar.diary.chat.application.ChatService;
import kr.timebar.diary.chat.domain.ChatModels;
import kr.timebar.diary.chat.infrastructure.redis.ChatEphemeral;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.feature.RepeatableReadDataSource;
import kr.timebar.diary.operations.AdminService;
import kr.timebar.diary.operations.ModerationController;
import kr.timebar.diary.operations.ReportIntake;
import kr.timebar.diary.security.AuthUserPrincipal;
import kr.timebar.diary.social.SocialService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;

@SpringJUnitConfig({FeatureTestConfig.class, RepeatableReadDataSource.class})
@Timeout(60)
class ReportLimitTest {
    private static final Map<String, Object> REASON = Map.of("reason", "광고");
    private static final String LIMITED = "신고는 하루 20건까지 할 수 있어요. 급하면 문의로 알려 주세요.";
    @Autowired FeatureStore store;
    @Autowired SocialService social;
    @Autowired AdminService admin;
    @Autowired ReportIntake intake;
    @Autowired MentorReportService mentorReports;
    @Autowired MentorContentService content;
    @Autowired UserRepository users;
    @Autowired UserRoleStore roles;
    @Autowired JdbcTemplate jdbc;
    @Autowired PlatformTransactionManager transactionManager;
    private ModerationController community;
    private ChatReportController chat;
    private MentorTestAccounts accounts;
    private UserEntity writer, reporter;
    private String space;
    private final java.util.Set<String> gone = java.util.concurrent.ConcurrentHashMap.newKeySet();

    /** 신고 경로 하나. 부를 때마다 새 대상을 신고하고, 같은 대상을 다시 신고하는 동작을 돌려준다. */
    private interface Path { Runnable file(); }

    @BeforeEach void setup() {
        for (String table : List.of("feature_record", "feature_member", "mentor_report", "mentor_post", "mentor_rules_agreement", "mentor_application", "user_role", "users")) jdbc.update("DELETE FROM " + table);
        accounts = new MentorTestAccounts(users, jdbc, roles);
        writer = accounts.user(UlidGenerator.newUlid(), "글쓴이");
        reporter = accounts.user(UlidGenerator.newUlid(), "신고자");
        for (var account : List.of(writer, reporter)) content.agree(account.getId());
        space = social.createSpace(writer.getId(), FeatureType.COMMUNITY, Map.of("title", "모임", "joinPolicy", "open", "visibility", "public", "capacity", 10)).get("id").toString();
        social.join(reporter.getId(), FeatureType.COMMUNITY, space, Map.of());
        var messages = Mockito.mock(ChatService.class);
        Mockito.when(messages.received(eq(reporter.getId()), eq("r1"), any())).thenAnswer(call -> {
            if (gone.contains(call.<String>getArgument(2))) throw new ApiException(ErrorCode.NOT_FOUND);
            return new ChatModels.Message(call.getArgument(2), "r1", "3", writer.getId(), "글쓴이", "c", "말", Instant.now(), List.of(), List.of());
        });
        community = new ModerationController(store, social, admin, intake);
        chat = new ChatReportController(messages, Mockito.mock(ChatEphemeral.class), store, intake);
        signIn();
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    private final Path post = () -> { String id = post(); return again(() -> community.report(space, id, REASON)); };
    private final Path comment = () -> {
        String id = post(), comment = social.comment(writer.getId(), space, id, Map.of("body", "댓글")).get("id").toString();
        return again(() -> community.reportComment(space, id, comment, REASON));
    };
    private final Path user = () -> { String id = accounts.user(UlidGenerator.newUlid(), "이용자").getId(); return again(() -> community.reportUser(id, REASON)); };
    private final Path message = () -> { String id = UlidGenerator.newUlid(); return again(() -> chat.report("r1", id, new ChatReportController.Report("광고"))); };
    private final Path mentor = () -> {
        String id = question();
        // 질문은 하루 10개까지라 쓴 때를 옮긴다
        jdbc.update("UPDATE mentor_post SET created_at = ?", MentorStore.utc(Instant.now().minus(Duration.ofDays(2))));
        return again(() -> mentorReports.report(reporter.getId(), Map.of("targetKind", "POST", "targetId", id, "reason", "욕설")));
    };
    private final List<Path> paths = List.of(post, comment, user, message, mentor);

    @Test void everyPathSharesTwentyReportsADay() {
        var filed = new ArrayList<Runnable>();
        for (int i = 0; i < 20; i++) filed.add(paths.get(i % paths.size()).file());
        for (var path : paths) assertEquals(LIMITED, fails(ErrorCode.RATE_LIMITED, path::file));
        // 이미 신고한 것은 한도가 찼어도 이미 신고했다고 알린다
        assertEquals(List.of("이미 신고한 글이에요.", "이미 신고한 글이에요.", "이미 신고했어요. 운영자가 확인하고 있어요.", "이미 신고한 메시지예요.", "이미 신고했어요."),
                filed.subList(0, paths.size()).stream().map(again -> fails(ErrorCode.CONFLICT, again::run)).toList());
        assertEquals(20, filed());
    }

    @Test void reportsOlderThanADayAreNotCounted() {
        for (int i = 0; i < 20; i++) paths.get(i % paths.size()).file();
        var almost = Instant.now().minus(Duration.ofHours(24)).plusSeconds(30);
        age(almost);
        fails(ErrorCode.RATE_LIMITED, post::file);
        age(almost.minusSeconds(60));
        for (int i = 0; i < 20; i++) paths.get(i % paths.size()).file();
        fails(ErrorCode.RATE_LIMITED, mentor::file);
    }

    @Test void overlappingReportsDoNotPassTheLimit() throws Exception {
        for (var pair : List.of(List.of(post, mentor), List.of(mentor, message), List.of(user, post))) {
            jdbc.update("DELETE FROM mentor_report");
            store.deleteAll(reporter.getId(), FeatureType.MODERATION);
            for (int i = 0; i < 19; i++) message.file();
            var pool = Executors.newSingleThreadExecutor();
            try {
                Future<String> second = new TransactionTemplate(transactionManager).execute(status -> {
                    pair.get(0).file();
                    Future<String> started = pool.submit(() -> { signIn(); return fails(ErrorCode.RATE_LIMITED, pair.get(1)::file); });
                    try { Thread.sleep(500); } catch (InterruptedException e) { throw new IllegalStateException(e); }
                    assertFalse(started.isDone(), "앞 신고가 끝나기 전에는 기다린다");
                    return started;
                });
                assertEquals(LIMITED, second.get(20, TimeUnit.SECONDS));
            } finally { pool.shutdownNow(); }
            assertEquals(20, filed());
        }
    }

    /** 글쓴이의 자료를 바꾸는 일이 먼저면 그 일이 끝난 뒤의 글로 접수한다. 사라진 글은 404이고 기록을 남기지 않는다. */
    @Test void reportsWaitForTheWriterAndReadTheTargetAgain() throws Exception {
        String post = post(), parent = post(), comment = social.comment(writer.getId(), space, parent, Map.of("body", "댓글")).get("id").toString();
        String message = UlidGenerator.newUlid(), question = question();
        var cases = new java.util.LinkedHashMap<Runnable, Runnable>();
        cases.put(() -> store.delete(space, FeatureType.POST, post, 1), () -> community.report(space, post, REASON));
        cases.put(() -> store.delete(space, FeatureType.COMMENT, comment, 1), () -> community.reportComment(space, parent, comment, REASON));
        cases.put(() -> gone.add(message), () -> chat.report("r1", message, new ChatReportController.Report("광고")));
        cases.put(() -> jdbc.update("DELETE FROM mentor_post WHERE id = ?", question),
                () -> mentorReports.report(reporter.getId(), Map.of("targetKind", "POST", "targetId", question, "reason", "욕설")));
        for (var each : cases.entrySet()) {
            var pool = Executors.newSingleThreadExecutor();
            try {
                Future<String> report = new TransactionTemplate(transactionManager).execute(status -> {
                    jdbc.queryForList("SELECT id FROM users WHERE id = ? FOR UPDATE", writer.getId());
                    Future<String> started = pool.submit(() -> { signIn(); return fails(ErrorCode.NOT_FOUND, each.getValue()::run); });
                    try { Thread.sleep(500); } catch (InterruptedException e) { throw new IllegalStateException(e); }
                    assertFalse(started.isDone(), "글쓴이의 계정 행을 기다린다");
                    each.getKey().run();
                    return started;
                });
                report.get(20, TimeUnit.SECONDS);
            } finally { pool.shutdownNow(); }
            assertEquals(0, filed());
        }
    }

    private String question() { return content.create(writer.getId(), Map.of("kind", "QUESTION", "title", "질문", "body", "본문", "topic", "면접", "jobGroup", "개발")).get("id").toString(); }
    private String post() { return social.createPost(writer.getId(), space, FeatureType.POST, Map.of("body", "글")).get("id").toString(); }
    private static Runnable again(Runnable report) { report.run(); return report; }
    private long filed() { return store.all(reporter.getId(), FeatureType.MODERATION).size() + jdbc.queryForObject("SELECT COUNT(*) FROM mentor_report", Long.class); }
    private void age(Instant at) {
        jdbc.update("UPDATE feature_record SET created_at = ? WHERE kind = 'MODERATION'", at.toString());
        jdbc.update("UPDATE mentor_report SET created_at = ?", MentorStore.utc(at));
    }
    private void signIn() {
        var principal = new AuthUserPrincipal(reporter.getId(), "test@example.test", "USER", null, null, reporter.getAuthVersion());
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(principal, null, List.of()));
    }
    private static String fails(ErrorCode code, org.junit.jupiter.api.function.Executable run) {
        var error = assertThrows(ApiException.class, run);
        assertEquals(code, error.errorCode());
        return error.getMessage();
    }
}
