// 외부 DB 없이 실제 SQL 저장과 트랜잭션을 검증하는 테스트 환경을 구성한다.
package kr.timebar.diary.feature;

import tools.jackson.databind.ObjectMapper;
import kr.timebar.diary.auth.*;
import kr.timebar.diary.records.*;
import kr.timebar.diary.operations.*;
import kr.timebar.diary.social.*;
import kr.timebar.diary.work.*;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.core.io.ClassPathResource;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import javax.sql.DataSource;
import static org.mockito.Mockito.mock;

@TestConfiguration
@EnableTransactionManagement
public class FeatureTestConfig {
    @Bean DataSource dataSource() {
        var source = new DriverManagerDataSource("jdbc:h2:mem:features_" + java.util.UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000", "sa", "");
        var jdbc = new JdbcTemplate(source);
        // 계정 역할 표(V14)가 예전 관리자(users.role=ADMIN)를 옮길 때 읽는 role 열을 둔다
        // 선배 글의 가시성 조건은 계정 상태 열을, 응답의 닉네임 시험은 nick 열을 쓴다
        jdbc.execute("CREATE TABLE users(id VARCHAR(36) PRIMARY KEY, role VARCHAR(20) NOT NULL DEFAULT 'USER', nick VARCHAR(80) DEFAULT 'u', st VARCHAR(20) DEFAULT 'ACTIVE', wd_req_utc TIMESTAMP(6) NULL)");
        jdbc.execute("CREATE TABLE planner_item(id BIGINT PRIMARY KEY,date DATE)");
        // 기록 연결(PR-08)이 소유자·삭제 여부를 확인하는 할 일 열만 둔다
        jdbc.execute("CREATE TABLE task(id VARCHAR(26) PRIMARY KEY,user_id VARCHAR(36) NOT NULL,title VARCHAR(200) NOT NULL,cat_name VARCHAR(60) NULL,d_at TIMESTAMP(6) NULL)");
        new ResourceDatabasePopulator(new ClassPathResource("db/workspace/V6__frontend_feature_records.sql"), new ClassPathResource("db/workspace/V9__idempotency_key.sql"), new ClassPathResource("db/workspace/V10__record_link.sql"), new ClassPathResource("db/workspace/V11__group_share_level.sql"), new ClassPathResource("db/workspace/V12__challenge_checkin.sql"), new ClassPathResource("db/workspace/V14__user_roles.sql"), new ClassPathResource("db/workspace/V15__portfolio_attachment.sql"), new ClassPathResource("db/workspace/V17__admin_two_factor.sql"), new ClassPathResource("db/workspace/V18__mentor_verification.sql"), new ClassPathResource("db/workspace/V21__mentor_content.sql"), new ClassPathResource("db/workspace/V22__support_screenshot.sql"), new ClassPathResource("db/workspace/V23__login_session.sql"), new ClassPathResource("db/workspace/V24__mentor_temp_hide.sql"), new ClassPathResource("db/workspace/V25__community_sanction.sql"), new ClassPathResource("db/workspace/V26__account_recovery.sql")).execute(source);
        return source;
    }
    @Bean DataSourceTransactionManager transactionManager(DataSource source) { return new DataSourceTransactionManager(source); }
    @Bean JdbcTemplate jdbc(DataSource source) { return new JdbcTemplate(source); }
    @Bean ObjectMapper mapper() { return new ObjectMapper(); }
    @Bean FeatureStore store(JdbcTemplate jdbc, ObjectMapper mapper) { return new FeatureStore(jdbc, mapper); }
    @Bean kr.timebar.diary.common.IdempotencyKeys idempotency(JdbcTemplate jdbc, ObjectMapper mapper) { return new kr.timebar.diary.common.IdempotencyKeys(jdbc, mapper); }
    @Bean kr.timebar.diary.records.RoutineRules routineRules(DayPolicy days, FeatureStore store) { return new kr.timebar.diary.records.RoutineRules(days, store); }
    @Bean RecordService records(FeatureStore store, kr.timebar.diary.common.IdempotencyKeys idempotency, kr.timebar.diary.records.RoutineRules routines, DayPolicy days) { return new RecordService(store, idempotency, routines, days); }
    @Bean RecordLinks links(JdbcTemplate jdbc, FeatureStore store, kr.timebar.diary.common.IdempotencyKeys idempotency) { return new RecordLinks(jdbc, store, idempotency); }
    @Bean ActualRecordingService actualRecordings(FeatureStore store, JdbcTemplate jdbc, RecordLinks links) { return new ActualRecordingService(store, jdbc, links); }
    @Bean BackupService backups(FeatureStore store, JdbcTemplate jdbc, ObjectMapper mapper) { return new BackupService(store, jdbc, mapper); }
    @Bean SupportScreenshots supportScreenshots(JdbcTemplate jdbc, RecordService records) { return new SupportScreenshots(jdbc, records, mock(LiveLogin.class)); }
    @Bean ScheduleService schedules(FeatureStore store, DayPolicy days) { return new ScheduleService(store, days); }
    @Bean DayPolicy days(UserRepository users, FeatureStore store) { return new DayPolicy(users, store); }
    @Bean kr.timebar.diary.records.ProjectActuals projectActuals(FeatureStore store, RecordLinks links, JdbcTemplate jdbc, DayPolicy days) { return new kr.timebar.diary.records.ProjectActuals(store, links, jdbc, days); }
    @Bean HolidayCalendar holidayCalendar(ObjectMapper mapper) { return new HolidayCalendar(mapper, false); }
    @Bean WorkLogService workLogs(FeatureStore store, RecordService records, HolidayCalendar holidays, kr.timebar.diary.common.IdempotencyKeys idempotency, JdbcTemplate jdbc) { return new WorkLogService(store, records, holidays, idempotency, jdbc); }
    @Bean PortfolioAttachmentService portfolioAttachments(JdbcTemplate jdbc, FeatureStore store) { return new PortfolioAttachmentService(jdbc, store); }
    @Bean WorkService work(FeatureStore store, kr.timebar.diary.common.IdempotencyKeys idempotency, PortfolioAttachmentService attachments) { return new WorkService(store, idempotency, attachments); }
    @Bean kr.timebar.diary.career.CareerService career(FeatureStore store, kr.timebar.diary.common.IdempotencyKeys idempotency, RecordLinks links) { return new kr.timebar.diary.career.CareerService(store, idempotency, links); }
    @Bean kr.timebar.diary.career.ActivitySources activitySources(RecordLinks links, JdbcTemplate jdbc, FeatureStore store) { return new kr.timebar.diary.career.ActivitySources(links, jdbc, store); }
    @Bean kr.timebar.diary.career.DocumentVersions documentVersions(FeatureStore store, RecordLinks links, JdbcTemplate jdbc) { return new kr.timebar.diary.career.DocumentVersions(store, links, jdbc); }
    @Bean UserRepository users() {
        var users = mock(UserRepository.class);
        // 계정을 바꾸는 코드는 잠가서 읽는다. 시험이 findById에 정한 계정을 그대로 돌려준다
        org.mockito.Mockito.when(users.findByIdForUpdate(org.mockito.ArgumentMatchers.any())).thenAnswer(call -> users.findById(call.getArgument(0)));
        org.mockito.Mockito.when(users.findStoredId(org.mockito.ArgumentMatchers.any())).thenAnswer(call -> users.findById(call.<String>getArgument(0)).map(kr.timebar.diary.auth.UserEntity::getId));
        org.mockito.Mockito.when(users.findAllById(org.mockito.ArgumentMatchers.any())).thenAnswer(call -> java.util.stream.StreamSupport.stream(call.<Iterable<String>>getArgument(0).spliterator(), false).flatMap(id -> users.findById(id).stream()).toList());
        return users;
    }
    @Bean RefreshTokenRepository tokens() { return mock(RefreshTokenRepository.class); }
    @Bean PasswordEncoder encoder() { return new BCryptPasswordEncoder(); }
    @Bean PasswordPolicy passwords() { return new PasswordPolicy(); }
    @Bean SocialService social(FeatureStore store, JdbcTemplate jdbc, UserRepository users, org.springframework.context.ApplicationEventPublisher events, DayPolicy days, SanctionGate gate) { return new SocialService(store, jdbc, users, events, days, gate); }
    @Bean TeamResultService teamResults(FeatureStore store, SocialService social) { return new TeamResultService(store, social); }
    @Bean kr.timebar.diary.social.ShareCalendar shareCalendar(SocialService social, ScheduleService schedules, JdbcTemplate jdbc, UserRepository users) { return new kr.timebar.diary.social.ShareCalendar(social, schedules, jdbc, users); }
    @Bean kr.timebar.diary.social.ChallengeService challenges(FeatureStore store, JdbcTemplate jdbc, SocialService social, DayPolicy days, UserRepository users, SanctionGate gate) { return new kr.timebar.diary.social.ChallengeService(store, jdbc, social, days, users, gate); }
    @Bean kr.timebar.diary.social.PeopleFinder peopleFinder(UserRepository users, SocialService social) { return new kr.timebar.diary.social.PeopleFinder(users, social); }
    @Bean kr.timebar.diary.records.ContactAccounts contactAccounts(FeatureStore store, kr.timebar.diary.social.PeopleFinder people) { return new kr.timebar.diary.records.ContactAccounts(store, people); }
    @Bean UserRoleStore userRoles(JdbcTemplate jdbc) { return new UserRoleStore(jdbc); }
    @Bean kr.timebar.diary.mentor.MentorStore mentorStore(JdbcTemplate jdbc, UserRoleStore roles) { return new kr.timebar.diary.mentor.MentorStore(jdbc, roles); }
    @Bean kr.timebar.diary.mentor.MentorApplicationService mentorApplications(UserRepository users, kr.timebar.diary.mentor.MentorStore mentors, JdbcTemplate jdbc) { return new kr.timebar.diary.mentor.MentorApplicationService(users, mentors, jdbc); }
    @Bean kr.timebar.diary.mentor.MentorReviewService mentorReviews(AdminService admin, UserRepository users, UserRoleStore roles, kr.timebar.diary.mentor.MentorStore mentors, FeatureStore store, JdbcTemplate jdbc) { return new kr.timebar.diary.mentor.MentorReviewService(admin, users, roles, mentors, store, jdbc); }
    @Bean kr.timebar.diary.mentor.MentorProfileService mentorProfiles(UserRepository users, kr.timebar.diary.mentor.MentorStore mentors, kr.timebar.diary.mentor.MentorView view, JdbcTemplate jdbc, SanctionGate gate) { return new kr.timebar.diary.mentor.MentorProfileService(users, mentors, view, jdbc, gate); }
    @Bean kr.timebar.diary.mentor.MentorView mentorView(UserRepository users, kr.timebar.diary.mentor.MentorStore mentors, JdbcTemplate jdbc) { return new kr.timebar.diary.mentor.MentorView(users, mentors, jdbc); }
    @Bean kr.timebar.diary.mentor.MentorContentService mentorContent(UserRepository users, kr.timebar.diary.mentor.MentorStore mentors, kr.timebar.diary.mentor.MentorView view, FeatureStore store, JdbcTemplate jdbc, SanctionGate gate) { return new kr.timebar.diary.mentor.MentorContentService(users, mentors, view, store, jdbc, gate); }
    @Bean kr.timebar.diary.mentor.MentorReportService mentorReports(AdminService admin, UserRepository users, kr.timebar.diary.mentor.MentorContentService content, kr.timebar.diary.mentor.MentorProfileService profiles, kr.timebar.diary.mentor.MentorStore mentors, kr.timebar.diary.mentor.MentorReviewService reviews, ReportIntake intake, FeatureStore store, JdbcTemplate jdbc) { return new kr.timebar.diary.mentor.MentorReportService(admin, users, content, profiles, mentors, reviews, intake, store, jdbc); }
    @Bean ReportIntake reportIntake(JdbcTemplate jdbc) { return new ReportIntake(jdbc); }
    @Bean AccountRecoveryStore recoveryStore(JdbcTemplate jdbc) { return new AccountRecoveryStore(jdbc); }
    @Bean AdminTwoFactorStore twoFactorStore(JdbcTemplate jdbc) { return new AdminTwoFactorStore(jdbc); }
    @Bean AdminService admin(UserRepository users, FeatureStore store, RefreshTokenRepository tokens, PasswordEncoder encoder, PasswordPolicy passwords, UserRoleStore roles, AdminTwoFactorStore twoFactor, SettingsService settings, kr.timebar.diary.mentor.MentorStore mentors, SocialService social, SupportScreenshots screenshots, JdbcTemplate jdbc, AccountRecoveryStore recovery) { return new AdminService(users, store, tokens, encoder, passwords, roles, twoFactor, new kr.timebar.diary.security.AdminTwoFactorProperties(), settings, mentors, new io.micrometer.core.instrument.simple.SimpleMeterRegistry(), social, screenshots, mock(AuthService.class), new LoginSessionStore(jdbc), recovery); }
    @Bean AdminPostService adminPosts(AdminService admin, FeatureStore store, JdbcTemplate jdbc, SocialService social, UserRepository users, kr.timebar.diary.mentor.MentorReportService reports) { return new AdminPostService(admin, store, jdbc, social, users, reports); }
    @Bean SanctionGate sanctionGate(JdbcTemplate jdbc) { return new SanctionGate(jdbc); }
    @Bean AdminHomeService adminHome(AdminService admin, FeatureStore store, JdbcTemplate jdbc) { return new AdminHomeService(admin, store, jdbc); }
    @Bean SanctionAdminService sanctions(AdminService admin, UserRepository users, JdbcTemplate jdbc) { return new SanctionAdminService(admin, users, jdbc); }
    @Bean LoginThrottleRepository throttles() {
        var throttles = mock(LoginThrottleRepository.class);
        // 현재 비밀번호 확인이 읽는 제한 행. 늘 새 행을 줘 잠기지 않는다(횟수·잠금은 실제 저장소를 쓰는 시험이 본다)
        org.mockito.Mockito.when(throttles.findForUpdate(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any())).thenAnswer(call -> java.util.Optional.of(new LoginThrottleEntity(call.getArgument(0), call.getArgument(1))));
        return throttles;
    }
    @Bean SettingsService settings(FeatureStore store, UserRepository users, PasswordEncoder encoder, PasswordPolicy passwords, RefreshTokenRepository tokens, LoginThrottleRepository throttles, JdbcTemplate jdbc, SanctionGate gate) { return new SettingsService(store, users, encoder, passwords, tokens, throttles, mock(AuthService.class), new LoginSessionStore(jdbc), mock(TwoFactorCodes.class), new kr.timebar.diary.mentor.MentorExport(jdbc), gate); }
    @Bean WithdrawalService withdrawals(UserRepository users, UserRoleStore roles, SettingsService settings, kr.timebar.diary.mentor.MentorStore mentors) { return new WithdrawalService(users, roles, settings, mentors); }
}
