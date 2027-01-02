// 문의의 단계·심각도·묶기·처리 번호와 일괄 적용, 알림, 사용자에게 보이는 칸을 확인한다(관리자 운영 설계 6-6).
package kr.timebar.diary.operations;

import kr.timebar.diary.auth.*;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.feature.*;
import kr.timebar.diary.records.DayPolicy;
import kr.timebar.diary.records.RecordService;
import kr.timebar.diary.security.AuthUserPrincipal;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@SpringJUnitConfig(FeatureTestConfig.class)
class TicketTriageTest {
    @Autowired RecordService records;
    @Autowired DayPolicy days;
    @Autowired FeatureStore store;
    @Autowired AdminService admin;
    @Autowired UserRepository users;
    @Autowired SupportScreenshots screenshots;
    @Autowired JdbcTemplate jdbc;
    String member, other;

    @BeforeEach void setup() {
        // 시험이 저장소를 함께 쓴다
        jdbc.update("DELETE FROM feature_record WHERE kind IN ('TICKET', 'TICKET_TRIAGE')");
        member = account(UserRole.USER); other = account(UserRole.USER);
        var operator = new AuthUserPrincipal(account(UserRole.ADMIN), "operator@example.test", "ADMIN", null, null, 0);
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(operator, null, List.of()));
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    @Test void eachTypeTakesItsOwnStagesAndOnlyBugsHaveASeverity() {
        var allowed = Map.of("BUG", List.of("REPRODUCED", "FIXING", "RELEASED"), "IMPROVEMENT", List.of("REVIEWING", "PLANNED", "APPLIED"), "GENERAL", List.<String>of());
        allowed.forEach((category, stages) -> {
            String id = ticket(member, category);
            for (String stage : List.of("REPRODUCED", "FIXING", "RELEASED", "REVIEWING", "PLANNED", "APPLIED", "DONE")) {
                if (stages.contains(stage)) assertEquals(stage, reply(member, id, Map.of("stage", stage)).get("stage"));
                else refused(ErrorCode.VALIDATION_FAILED, () -> reply(member, id, Map.of("stage", stage)));
            }
            for (String severity : List.of("BLOCKER", "ERROR", "ANNOYANCE", "TEXT")) {
                if (category.equals("BUG")) assertEquals(severity, reply(member, id, Map.of("severity", severity)).get("severity"));
                else refused(ErrorCode.VALIDATION_FAILED, () -> reply(member, id, Map.of("severity", severity)));
            }
        });
        refused(ErrorCode.VALIDATION_FAILED, () -> reply(member, ticket(member, "BUG"), Map.of("severity", "HIGH")));
        refused(ErrorCode.VALIDATION_FAILED, () -> reply(member, ticket(member, "BUG"), Map.of("stage", 1)));
    }

    @Test void oldTicketsWithoutAKnownTypeAreGeneral() {
        for (var old : List.of(Map.<String, Object>of("title", "t", "body", "b"), Map.<String, Object>of("title", "t", "body", "b", "category", "불편"))) {
            String id = store.create(member, FeatureType.TICKET, old).get("id").toString();
            refused(ErrorCode.VALIDATION_FAILED, () -> reply(member, id, Map.of("stage", "FIXING")));
            assertEquals("IN_PROGRESS", reply(member, id, Map.of()).get("status"));
        }
    }

    @Test void fieldsStayWhenAbsentAndClearWhenEmpty() {
        String main = ticket(other, "BUG"), id = ticket(member, "BUG");
        reply(member, id, Map.of("stage", "FIXING", "severity", "ERROR", "duplicateOf", main, "ref", "BUG-12"));
        var kept = reply(member, id, Map.of());
        assertEquals(List.of("FIXING", "ERROR", main, "BUG-12"), List.of(kept.get("stage"), kept.get("severity"), kept.get("duplicateOf"), kept.get("ref")));
        assertEquals(1, row(main).get("duplicateCount"));
        var cleared = reply(member, id, Map.of("stage", "", "severity", "", "duplicateOf", "", "ref", ""));
        for (String key : List.of("stage", "severity", "duplicateOf", "ref")) assertEquals("", cleared.get(key), key);
        assertEquals(0, row(main).get("duplicateCount"));
        assertEquals(0, store.count(FeatureType.TICKET_TRIAGE));
    }

    @Test void referencesHaveOneShape() {
        String id = ticket(member, "GENERAL");
        assertEquals("IMP-000123", reply(member, id, Map.of("ref", "IMP-000123")).get("ref"));
        for (String ref : List.of("bug-1", "B-1", "TOOLONG-1", "BUG-", "BUG-1234567", "BUG12", "BUG-1 "))
            refused(ErrorCode.VALIDATION_FAILED, () -> reply(member, id, Map.of("ref", ref)));
    }

    @Test void groupingKeepsOneLevelOfTheSameType() {
        String main = ticket(other, "BUG"), id = ticket(member, "BUG"), third = ticket(member, "BUG");
        refused(ErrorCode.VALIDATION_FAILED, () -> reply(member, id, Map.of("duplicateOf", id)));
        refused(ErrorCode.VALIDATION_FAILED, () -> reply(member, id, Map.of("duplicateOf", "01ARZ3NDEKTSV4RRFFQ69G5FAV")));
        refused(ErrorCode.VALIDATION_FAILED, () -> reply(member, id, Map.of("duplicateOf", ticket(other, "IMPROVEMENT"))));
        refused(ErrorCode.VALIDATION_FAILED, () -> reply(member, ticket(member, "GENERAL"), Map.of("duplicateOf", ticket(other, "GENERAL"))));
        reply(member, id, Map.of("duplicateOf", main));
        // 묶인 문의는 대표가 될 수 없고, 대표는 묶일 수 없다
        refused(ErrorCode.VALIDATION_FAILED, () -> reply(member, third, Map.of("duplicateOf", id)));
        refused(ErrorCode.VALIDATION_FAILED, () -> reply(other, main, Map.of("duplicateOf", third)));
        reply(member, third, Map.of("duplicateOf", main));
        assertEquals(2, row(main).get("duplicateCount"));
    }

    @Test void aGroupWhoseMainTicketIsGoneCountsAsUngrouped() {
        String main = ticket(other, "BUG"), id = ticket(member, "BUG"), third = ticket(member, "BUG");
        reply(member, id, Map.of("duplicateOf", main));
        store.delete(other, FeatureType.TICKET, main, version(main));
        assertEquals("", row(id).get("duplicateOf"));
        assertEquals(id, reply(member, third, Map.of("duplicateOf", id)).get("duplicateOf"));
        assertEquals(1, row(id).get("duplicateCount"));
    }

    @Test void applyingToTheGroupAnswersEveryoneOnce() {
        String main = ticket(other, "BUG"), first = ticket(member, "BUG"), second = ticket(member, "BUG"), answered = ticket(other, "BUG"), alone = ticket(member, "BUG");
        reply(other, answered, Map.of("status", "ANSWERED", "reply", "먼저 드린 답변"));
        for (String id : List.of(first, second)) reply(member, id, Map.of("duplicateOf", main, "severity", "ERROR"));
        reply(other, answered, Map.of("status", "ANSWERED", "reply", "먼저 드린 답변", "duplicateOf", main));
        var since = row(answered).get("answeredAt");
        int mine = notices(member), theirs = notices(other);

        var body = request(other, main, Map.of("status", "ANSWERED", "reply", "고쳐서 배포했어요", "stage", "RELEASED", "applyToDuplicates", true));
        assertEquals(3, admin.reply(main, body).get("duplicateCount"));
        for (String id : List.of(main, first, second)) assertEquals(List.of("ANSWERED", "RELEASED", "고쳐서 배포했어요"), List.of(row(id).get("status"), row(id).get("stage"), row(id).get("reply")));
        assertEquals(List.of("ANSWERED", "RELEASED", "먼저 드린 답변", since), List.of(row(answered).get("status"), row(answered).get("stage"), row(answered).get("reply"), row(answered).get("answeredAt")));
        assertEquals("OPEN", row(alone).getOrDefault("status", "OPEN"));
        // 한 사람에게 묶인 문의가 여러 건이어도 알림은 한 번이다
        assertEquals(List.of(mine + 1, theirs + 1), List.of(notices(member), notices(other)));
        refused(ErrorCode.CONFLICT, () -> admin.reply(main, body));
        assertEquals(List.of(mine + 1, theirs + 1), List.of(notices(member), notices(other)));
    }

    @Test void anEmptyReplyKeepsWhatTheGroupWasAlreadyTold() {
        String main = ticket(other, "BUG"), id = ticket(member, "BUG");
        reply(member, id, Map.of("reply", "중간 답변", "duplicateOf", main));
        var before = row(id);
        as(account(UserRole.ADMIN), "ADMIN");
        reply(other, main, Map.of("status", "HOLD", "stage", "FIXING", "applyToDuplicates", true));
        var after = row(id);
        assertEquals(List.of("HOLD", "FIXING", "중간 답변", before.get("repliedBy")), List.of(after.get("status"), after.get("stage"), after.get("reply"), after.get("repliedBy")));
        // 대표에 답변을 적으면 아직 답변 완료가 아닌 문의에는 그 답변이 간다
        reply(other, main, Map.of("reply", "고치는 중이에요", "applyToDuplicates", true));
        assertEquals("고치는 중이에요", row(id).get("reply"));
    }

    @Test void anAnsweredTicketInTheGroupOnlyFollowsTheStage() {
        Instant now = Instant.now();
        String main = ticket(other, "BUG"), id = ticket(member, "BUG");
        screenshot(member, id, now);
        reply(member, id, Map.of("status", "ANSWERED", "reply", "먼저 보낸 답변", "duplicateOf", main));
        var before = row(id);
        var expires = expires(id);
        int told = notices(member);

        reply(other, main, Map.of("stage", "FIXING", "applyToDuplicates", true));
        assertKept(before, "FIXING", row(id));
        assertEquals(told, notices(member));
        reply(other, main, Map.of("status", "ANSWERED", "reply", "대표 답변", "stage", "RELEASED", "applyToDuplicates", true));
        assertKept(before, "RELEASED", row(id));
        assertEquals(expires, expires(id));
        // 배포 완료가 된 소식만 한 번 더 간다
        assertEquals(told + 1, notices(member));
        assertEquals(1, store.all(member, FeatureType.NOTIFICATION).stream().filter(row -> "제보한 버그를 고쳐 배포했어요".equals(row.get("title"))).count());
        var logged = store.all(FeatureStore.SYSTEM, FeatureType.AUDIT).stream().filter(row -> id.equals(row.get("target"))).map(row -> ((Map<?, ?>) row.get("detail")).get("status")).toList();
        assertEquals(List.of("ANSWERED", "ANSWERED", "ANSWERED"), logged);
    }

    @Test void aStaleVersionChangesNothingInTheGroup() {
        String main = ticket(other, "BUG"), id = ticket(member, "BUG");
        reply(member, id, Map.of("duplicateOf", main));
        var before = row(id);
        var body = request(other, main, Map.of("status", "ANSWERED", "reply", "답변", "severity", "TEXT", "applyToDuplicates", true));
        reply(other, main, Map.of());
        refused(ErrorCode.CONFLICT, () -> admin.reply(main, body));
        assertEquals(before, row(id));
        assertEquals("", row(main).get("severity"));
    }

    @Test void theOwnerHearsOnlyWhenAnAnswerOrAReleaseIsNew() {
        String id = ticket(member, "IMPROVEMENT");
        reply(member, id, Map.of("stage", "REVIEWING"));
        assertEquals(0, notices(member));
        reply(member, id, Map.of("stage", "APPLIED"));
        assertEquals(1, notices(member));
        var notice = store.all(member, FeatureType.NOTIFICATION).get(0);
        assertEquals(List.of("문의", "/settings/support"), List.of(notice.get("kind"), notice.get("link")));
        reply(member, id, Map.of("status", "ANSWERED", "reply", "반영했어요"));
        reply(member, id, Map.of("status", "ANSWERED", "reply", "문구만 고쳤어요"));
        assertEquals(2, notices(member));
    }

    @Test void answeredAtFollowsTheStatus() {
        String id = ticket(member, "GENERAL");
        assertNull(reply(member, id, Map.of()).get("answeredAt"));
        var at = reply(member, id, Map.of("status", "ANSWERED", "reply", "답변")).get("answeredAt");
        assertTrue(Duration.between(Instant.parse(at.toString()), Instant.now()).toMinutes() < 1);
        assertEquals(at, reply(member, id, Map.of("status", "ANSWERED", "reply", "고친 답변")).get("answeredAt"));
        assertNull(reply(member, id, Map.of()).get("answeredAt"));
        // 시각을 남기기 전에 답한 문의는 그때 마지막으로 바뀐 시각이다
        String old = store.create(member, FeatureType.TICKET, Map.of("title", "t", "body", "b", "status", "ANSWERED", "reply", "답변")).get("id").toString();
        jdbc.update("UPDATE feature_record SET updated_at = '2026-12-01T00:00:00Z' WHERE record_id = ?", old);
        assertEquals("2026-12-01T00:00:00Z", reply(member, old, Map.of("status", "ANSWERED", "reply", "고친 답변")).get("answeredAt"));
    }

    @Test void everyAnsweredTicketShortensItsOwnScreenshots() {
        Instant now = Instant.now();
        String main = ticket(other, "BUG"), id = ticket(member, "BUG");
        for (var each : Map.of(main, other, id, member).entrySet())
            screenshot(each.getValue(), each.getKey(), now);
        reply(member, id, Map.of("duplicateOf", main));
        reply(other, main, Map.of("status", "ANSWERED", "reply", "답변", "applyToDuplicates", true));
        for (String each : List.of(main, id)) {
            assertTrue(Duration.between(now, expires(each)).toDays() <= 90, each);
        }
    }

    @Test void membersSeeTheStageButNotTheTriage() {
        String main = ticket(other, "BUG"), id = ticket(member, "BUG");
        reply(member, id, Map.of("stage", "FIXING", "severity", "BLOCKER", "duplicateOf", main, "ref", "BUG-1", "status", "ANSWERED", "reply", "답변"));
        as(member, "USER");
        var support = new SupportController(records, store, days, mock(LiveLogin.class), screenshots);
        var mine = ((FeaturePage) support.tickets(0, 20).data()).items().get(0);
        assertEquals("FIXING", mine.get("stage"));
        assertNotNull(mine.get("answeredAt"));
        for (String key : List.of("severity", "duplicateOf", "ref", "duplicateCount")) assertFalse(mine.containsKey(key), key);
        for (String key : List.of("stage", "answeredAt", "severity", "duplicateOf", "ref", "applyToDuplicates"))
            refused(ErrorCode.VALIDATION_FAILED, () -> support.ticket(new HashMap<>(Map.of("title", "t", "body", "b", "category", "BUG", key, "FIXING"))));
    }

    private String account(UserRole role) {
        var user = new UserEntity(UUID.randomUUID() + "@example.test", "이름", "hash", role, UserStatus.ACTIVE);
        when(users.findById(user.getId())).thenReturn(Optional.of(user));
        return user.getId();
    }
    private void as(String user, String role) { SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(new AuthUserPrincipal(user, "someone@example.test", role, null, null, 0), null, List.of())); }
    private void screenshot(String owner, String ticket, Instant now) {
        jdbc.update("INSERT INTO support_screenshot (id, owner_id, ticket_id, content_type, width, height, size_bytes, content, created_at, expires_at) VALUES (?, ?, ?, 'image/png', 1, 1, 1, ?, ?, ?)",
            "S" + ticket.substring(1), owner, ticket, new byte[] { 1 }, utc(now), utc(now.plus(Duration.ofDays(180))));
    }
    private Instant expires(String ticket) { return jdbc.queryForObject("SELECT expires_at FROM support_screenshot WHERE ticket_id = ?", LocalDateTime.class, ticket).toInstant(ZoneOffset.UTC); }
    private static void assertKept(Map<String, Object> before, String stage, Map<String, Object> after) {
        assertEquals(stage, after.get("stage"));
        for (String key : List.of("status", "reply", "repliedBy", "answeredAt")) assertEquals(before.get(key), after.get(key), key);
    }
    private String ticket(String owner, String category) { return store.create(owner, FeatureType.TICKET, Map.of("title", "제목", "body", "본문", "category", category)).get("id").toString(); }
    private Map<String, Object> row(String id) { return admin.tickets().stream().filter(ticket -> id.equals(ticket.get("id"))).findFirst().orElseThrow(); }
    private long version(String id) { return ((Number) row(id).get("version")).longValue(); }
    private Map<String, Object> request(String owner, String id, Map<String, Object> more) {
        var body = new HashMap<String, Object>(Map.of("userId", owner, "version", version(id), "reply", "", "status", "IN_PROGRESS"));
        body.putAll(more);
        return body;
    }
    private Map<String, Object> reply(String owner, String id, Map<String, Object> more) {
        var saved = admin.reply(id, request(owner, id, more));
        // 저장한 답은 목록의 같은 줄과 같다
        var listed = new HashMap<>(row(id)); listed.remove("ownerId");
        assertEquals(listed, saved);
        return saved;
    }
    private int notices(String user) { return store.all(user, FeatureType.NOTIFICATION).size(); }
    private static LocalDateTime utc(Instant at) { return LocalDateTime.ofInstant(at, ZoneOffset.UTC); }
    private static void refused(ErrorCode code, org.junit.jupiter.api.function.Executable call) { assertEquals(code, assertThrows(ApiException.class, call).errorCode()); }
}
