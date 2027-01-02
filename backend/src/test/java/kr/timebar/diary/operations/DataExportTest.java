// 내려받기에 내 선배·커뮤니티·제재·신고·문의 기록이 모두 들고, 다른 사람의 번호와 글은 들지 않는지 확인한다(관리자 운영 설계 6-7).
package kr.timebar.diary.operations;

import kr.timebar.diary.auth.*;
import kr.timebar.diary.feature.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.LocalDateTime;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

@SpringJUnitConfig(FeatureTestConfig.class)
class DataExportTest {
    private static final LocalDateTime AT = LocalDateTime.of(2027, 1, 2, 3, 4, 5);
    /** 다른 사람의 번호·글·운영자 번호는 모두 이 글자로 시작한다. 내려받기 전체에 한 번도 없어야 한다. */
    private static final String OTHERS = "OTHERS";
    @Autowired SettingsService settings;
    @Autowired FeatureStore store;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper mapper;
    private String me;
    private int next;

    @BeforeEach void account() {
        var user = new UserEntity(UUID.randomUUID() + "@example.test", "나", "hash", UserRole.USER, UserStatus.ACTIVE);
        when(users.findById(user.getId())).thenReturn(Optional.of(user));
        me = user.getId();
    }

    @Test void mentorRecordsAreMineOnly() {
        jdbc.update("INSERT INTO mentor_profile (user_id, job_sub, intro, topics, show_company, status, updated_at) VALUES (?, '백엔드', '내 소개', '이직,연봉', TRUE, 'PUBLIC', ?)", me, AT);
        jdbc.update("INSERT INTO mentor_application (id, user_id, status, method, company, job_group, years_band, reject_reason, reviewer_id, created_at, decided_at) VALUES (?, ?, 'REJECTED', 'DOC', '내 회사', '개발', '1~3', '서류를 읽을 수 없어요', 'OTHERS-reviewer', ?, ?)", id(), me, AT, AT);
        String anonymous = post(me, true, "VISIBLE", "내 익명 질문"), hidden = post(me, false, "HIDDEN", "숨긴 내 글");
        post(me, false, "DELETED", "지운 내 글");
        String theirs = post("OTHERS-author", true, "VISIBLE", "OTHERS 질문 본문");
        reply(theirs, me, "VISIBLE", "내 답변"); reply(theirs, me, "DELETED", "지운 내 답변"); reply(anonymous, "OTHERS-replier", "VISIBLE", "OTHERS 답변 본문");
        jdbc.update("INSERT INTO mentor_helpful (target_kind, target_id, user_id) VALUES ('TIP', ?, ?)", theirs, me);
        jdbc.update("INSERT INTO mentor_rules_agreement (user_id, agreed_at) VALUES (?, ?)", me, AT);
        jdbc.update("INSERT INTO mentor_report (id, target_kind, target_id, reporter_id, reason, status, handler_id, action, author_checked_by, created_at, handled_at, reported_title, reported_body) VALUES (?, 'PROFILE', 'OTHERS-target', ?, 'SPAM', 'RESOLVED', 'OTHERS-handler', 'IGNORE', 'OTHERS-checker', ?, ?, 'OTHERS 제목', 'OTHERS 본문')", id(), me, AT, AT);

        var mentor = export().get("mentor");
        assertEquals("내 소개", mentor.at("/profile/intro").asString());
        assertEquals("내 회사", mentor.at("/applications/0/company").asString());
        assertEquals(Set.of(anonymous, hidden), texts(mentor.get("posts"), "id"));
        assertEquals(List.of("내 답변", theirs), List.of(mentor.at("/replies/0/body").asString(), mentor.at("/replies/0/postId").asString()));
        assertEquals(1, mentor.get("replies").size());
        assertEquals(theirs, mentor.at("/helpful/0/targetId").asString());
        assertEquals("{\"targetKind\":\"PROFILE\",\"reason\":\"SPAM\",\"status\":\"RESOLVED\",\"action\":\"IGNORE\",\"createdAt\":\"2027-01-02T03:04:05Z\",\"handledAt\":\"2027-01-02T03:04:05Z\"}", mentor.at("/reports/0").toString());
        assertEquals("2027-01-02T03:04:05Z", mentor.get("rulesAgreedAt").asString());
    }

    @Test void reportsAndTicketsCarryNoOtherPerson() {
        store.create(me, FeatureType.MODERATION, Map.of("communityId", "c1", "postId", "p1", "reason", "광고", "reportedTitle", "OTHERS 제목", "reportedBody", "OTHERS 본문", "reportedAuthorId", "OTHERS-author", "decision", "REMOVE", "decidedBy", "OTHERS-operator"));
        store.create(me, FeatureType.MODERATION, Map.of("roomId", "r1", "messageId", "m1", "senderId", "OTHERS-sender", "messageBody", "OTHERS 메시지", "sentAt", "2027-01-02T00:00:00Z", "reason", "욕설"));
        store.create(me, FeatureType.MODERATION, Map.of("targetUserId", "OTHERS-user", "reason", "사칭"));
        var mine = new HashMap<String, Object>(Map.of("title", "문의", "body", "내 문의", "category", "BUG", "screen", "/planner", "appVersion", "0.1.0", "platform", "web", "viewport", "390x844", "userAgent", "Mozilla/5.0"));
        mine.putAll(Map.of("status", "ANSWERED", "stage", "RELEASED", "reply", "고쳤어요", "answeredAt", "2027-01-02T03:04:05Z"));
        var ticketKeys = new HashSet<>(mine.keySet()); ticketKeys.addAll(List.of("id", "version", "createdAt", "updatedAt"));
        mine.putAll(Map.of("repliedBy", "OTHERS-operator", "operatorNote", "OTHERS-note"));
        String ticket = store.create(me, FeatureType.TICKET, mine).get("id").toString();
        store.create(FeatureStore.SYSTEM, FeatureType.TICKET_TRIAGE, ticket, Map.of("severity", "HIGH", "ref", "OTHERS-ref"));

        var export = export();
        assertEquals(Set.of("광고", "욕설", "사칭"), texts(export.get("moderation"), "reason"));
        var allowed = Set.of("id", "reason", "createdAt", "communityId", "postId", "commentId", "roomId", "messageId", "decision");
        for (var report : export.get("moderation")) assertTrue(allowed.containsAll(report.propertyNames()), report.toString());
        assertEquals("고쳤어요", export.at("/ticket/0/reply").asString());
        assertEquals(ticketKeys, new HashSet<>(export.at("/ticket/0").propertyNames()));
        assertFalse(export.has("ticket_triage"));
    }

    @Test void communityPostsCommentsAndSanctionsAreMineOnly() {
        store.create("c1", FeatureType.POST, Map.of("title", "내 제목", "body", "내 글", "authorId", me, "name", "나"));
        store.create("c1", FeatureType.POST, Map.of("body", "OTHERS 글 " + me, "authorId", "OTHERS-author"));
        store.create("c1", FeatureType.COMMENT, Map.of("body", "내 댓글", "postId", "p9", "authorId", me));
        sanction(me, "WARN", "광고", null); sanction(me, "BAN", "반복", "이의를 받아들임"); sanction("OTHERS-user", "BAN", "OTHERS 사유", null);

        var export = export();
        assertEquals(Set.of("내 글"), texts(export.get("communityPosts"), "body"));
        assertEquals(List.of("내 댓글", "c1", "p9"), List.of(export.at("/communityComments/0/body").asString(), export.at("/communityComments/0/communityId").asString(), export.at("/communityComments/0/postId").asString()));
        assertEquals(Set.of("광고", "반복"), texts(export.get("communitySanctions"), "reason"));
        for (var row : export.get("communitySanctions")) assertEquals(Set.of("kind", "reason", "startsAt", "endsAt", "liftedAt", "liftReason"), new HashSet<>(row.propertyNames()));
        assertTrue(texts(export.get("communitySanctions"), "liftReason").contains("이의를 받아들임"));
    }

    @Test void nothingIsAddedWhenThereIsNoRecord() {
        for (String key : List.of("mentor", "communityPosts", "communityComments", "communitySanctions", "moderation", "ticket")) assertFalse(export().has(key), key);
    }

    private JsonNode export() {
        String json = mapper.writeValueAsString(settings.export(me));
        for (String text : List.of(OTHERS, "reportedTitle", "reportedBody", "reportedAuthorId", "지운 내")) assertFalse(json.contains(text), json);
        return mapper.readTree(json);
    }
    private static Set<String> texts(JsonNode rows, String key) { var found = new HashSet<String>(); rows.forEach(row -> found.add(row.get(key).asString())); return found; }
    private String id() { return "E" + me.substring(6) + next++; }
    private String post(String author, boolean anonymous, String status, String body) {
        String id = id();
        jdbc.update("INSERT INTO mentor_post (id, kind, author_id, anonymous, title, body, topic, job_group, status, created_at) VALUES (?, 'QUESTION', ?, ?, '제목', ?, '이직', '개발', ?, ?)", id, author, anonymous, body, status, AT);
        return id;
    }
    private void reply(String post, String author, String status, String body) { jdbc.update("INSERT INTO mentor_reply (id, post_id, author_id, kind, body, status, created_at) VALUES (?, ?, ?, 'ANSWER', ?, ?, ?)", id(), post, author, body, status, AT); }
    private void sanction(String user, String kind, String reason, String liftReason) { jdbc.update("INSERT INTO community_sanction (id, user_id, kind, reason, starts_at, created_by, lifted_at, lifted_by, lift_reason) VALUES (?, ?, ?, ?, ?, 'OTHERS-operator', ?, ?, ?)", id(), user, kind, reason, AT, liftReason == null ? null : AT, liftReason == null ? null : "OTHERS-operator", liftReason); }
}
