// 관리자가 커뮤니티와 선배의 새 글을 최신순으로 보고 지우며, 대기 신고가 함께 닫히고 알림과 감사 기록이 한 번 남는지 H2와 HTTP 경계에서 확인한다(§6-1).
package kr.timebar.diary.operations;

import kr.timebar.diary.auth.*;
import kr.timebar.diary.common.ApiExceptionHandler;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.security.AuthUserPrincipal;
import kr.timebar.diary.social.SocialService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringJUnitConfig(FeatureTestConfig.class)
class AdminPostFlowTest {
    @Autowired FeatureStore store;
    @Autowired SocialService social;
    @Autowired AdminService admin;
    @Autowired ReportIntake intake;
    @Autowired AdminPostService posts;
    @Autowired UserRepository users;
    @Autowired UserRoleStore roles;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper mapper;
    MockMvc mvc;
    String writer, reporter, second, operator;

    @BeforeEach void setup() {
        for (String table : List.of("feature_record", "feature_member", "mentor_post", "mentor_reply", "mentor_report")) jdbc.update("DELETE FROM " + table);
        writer = account("작성자", UserRole.USER);
        reporter = account("신고자", UserRole.USER);
        second = account("댓글쓴이", UserRole.USER);
        operator = account("운영자", UserRole.ADMIN);
        mvc = MockMvcBuilders.standaloneSetup(new AdminPostController(posts), new ModerationController(store, social, admin, intake))
                .setControllerAdvice(new ApiExceptionHandler()).build();
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    @Test void onlyOperatorsSeeAndDeletePosts() throws Exception {
        String content = account("콘텐츠", UserRole.ADMIN);
        roles.replace(content, EnumSet.of(AccountRole.ADMIN_CONTENT), "seed");
        for (String user : List.of(writer, content)) {
            as(user);
            mvc.perform(get("/api/admin/posts/community")).andExpect(status().isForbidden());
            mvc.perform(get("/api/admin/posts/mentor")).andExpect(status().isForbidden());
            mvc.perform(delete("/api/admin/posts/community/c/p?version=1")).andExpect(status().isForbidden());
            mvc.perform(delete("/api/admin/posts/mentor/p?version=1")).andExpect(status().isForbidden());
        }
    }

    @Test void communityPostsAreListedNewestFirstIncludingPrivateOnes() throws Exception {
        String open = community("열린 모임", "public"), closed = community("닫힌 모임", "private");
        String first = post(open, "첫 글"), middle = post(closed, "둘째 글");
        String last = post(open, "셋째 글");
        age(first, "2027-01-01T00:00:01Z");
        age(middle, "2027-01-01T00:00:02Z");
        age(last, "2027-01-01T00:00:03Z");
        social.join(reporter, FeatureType.COMMUNITY, open, Map.of());
        String comment = social.comment(writer, open, first, Map.of("body", "댓글")).get("id").toString();
        report("/api/communities/" + open + "/posts/" + first + "/report");
        report("/api/communities/" + open + "/posts/" + first + "/comments/" + comment + "/report");

        as(operator);
        JsonNode page = data(get("/api/admin/posts/community?size=2"));
        assertEquals(3, page.path("total").asInt());
        assertEquals(2, page.path("size").asInt());
        assertEquals(last, page.path("items").path(0).path("id").asString());
        JsonNode hidden = page.path("items").path(1);
        assertEquals(List.of(middle, closed, "닫힌 모임", "private", writer, "작성자", "둘째 글"), List.of(text(hidden, "id"), text(hidden, "communityId"),
                text(hidden, "communityTitle"), text(hidden, "visibility"), text(hidden, "authorId"), text(hidden, "authorName"), text(hidden, "body")));
        JsonNode oldest = data(get("/api/admin/posts/community?size=2&page=1")).path("items");
        assertEquals(1, oldest.size());
        assertEquals(1, oldest.path(0).path("commentCount").asInt());
        assertEquals(2, oldest.path(0).path("pendingReports").asInt());
        assertEquals(1, oldest.path(0).path("version").asInt());
        assertTrue(oldest.path(0).path("hiddenAt").isNull());
        mvc.perform(get("/api/admin/posts/community?size=101")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/admin/posts/community?page=-1")).andExpect(status().isBadRequest());
    }

    @Test void deletingACommunityPostRemovesCommentsClosesReportsAndNotifiesOnce() throws Exception {
        String community = community("모임", "public");
        social.join(reporter, FeatureType.COMMUNITY, community, Map.of());
        social.join(second, FeatureType.COMMUNITY, community, Map.of());
        String target = post(community, "지울 글의 본문"), kept = post(community, "남길 글");
        String comment = social.comment(second, community, target, Map.of("body", "신고된 댓글")).get("id").toString();
        report("/api/communities/" + community + "/posts/" + target + "/report");
        report("/api/communities/" + community + "/posts/" + target + "/comments/" + comment + "/report");
        report("/api/communities/" + community + "/posts/" + kept + "/report");

        as(operator);
        String url = "/api/admin/posts/community/" + community + "/" + target;
        mvc.perform(delete(url)).andExpect(status().isBadRequest());
        mvc.perform(delete(url + "?version=2")).andExpect(status().isConflict());
        mvc.perform(delete("/api/admin/posts/community/" + community + "/none?version=1")).andExpect(status().isNotFound());
        assertTrue(store.optional(community, FeatureType.POST, target).isPresent());
        assertEquals(0, store.all(reporter, FeatureType.NOTIFICATION).size());

        mvc.perform(delete(url + "?version=1")).andExpect(status().isNoContent());
        assertTrue(store.optional(community, FeatureType.POST, target).isEmpty());
        assertTrue(store.optional(community, FeatureType.COMMENT, comment).isEmpty());
        var reports = store.all(reporter, FeatureType.MODERATION);
        assertEquals(2, reports.stream().filter(row -> "REMOVE".equals(row.get("decision")) && operator.equals(row.get("decidedBy"))).count());
        assertEquals(1, reports.stream().filter(row -> row.get("decision") == null && kept.equals(row.get("postId"))).count());
        assertEquals(2, store.all(reporter, FeatureType.NOTIFICATION).size());
        assertEquals(1, store.all(writer, FeatureType.NOTIFICATION).size());
        assertEquals(1, store.all(second, FeatureType.NOTIFICATION).size());
        var audits = store.all(FeatureStore.SYSTEM, FeatureType.AUDIT);
        assertEquals(1, audits.size());
        assertEquals(List.of("POST_REMOVE", target, operator), List.of(audits.get(0).get("action"), audits.get(0).get("target"), audits.get(0).get("actor")));
        assertEquals(Map.of("kind", "COMMUNITY", "id", target), audits.get(0).get("detail"));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM feature_record WHERE payload LIKE '%지울 글의 본문%'", Integer.class));
        mvc.perform(delete(url + "?version=1")).andExpect(status().isNotFound());
    }

    @Test void anonymousMentorPostsCarryNoAuthorAndDeletedOnesAreLeftOut() throws Exception {
        String named = mentorPost("TIP", writer, false, "VISIBLE", "2027-01-01T00:00:01Z");
        String anonymous = mentorPost("QUESTION", second, true, "VISIBLE", "2027-01-01T00:00:02Z");
        String hidden = mentorPost("TIP", writer, false, "HIDDEN", "2027-01-01T00:00:03Z");
        mentorPost("TIP", writer, false, "DELETED", "2027-01-01T00:00:04Z");
        mentorReport("POST", anonymous, reporter);

        as(operator);
        JsonNode page = data(get("/api/admin/posts/mentor"));
        assertEquals(3, page.path("total").asInt());
        JsonNode items = page.path("items");
        assertEquals(List.of(hidden, anonymous, named), List.of(text(items.path(0), "id"), text(items.path(1), "id"), text(items.path(2), "id")));
        assertEquals("HIDDEN", text(items.path(0), "status"));
        assertFalse(items.path(1).has("authorId"));
        assertFalse(items.path(1).has("authorName"));
        assertTrue(items.path(1).path("anonymous").asBoolean());
        assertEquals(1, items.path(1).path("pendingReports").asInt());
        assertEquals(writer, text(items.path(2), "authorId"));
        assertEquals("작성자", text(items.path(2), "authorName"));
        assertEquals("2027-01-01T00:00:01Z", text(items.path(2), "createdAt"));
        assertEquals("QUESTION", text(items.path(1), "kind"));
        assertEquals(2, data(get("/api/admin/posts/mentor?size=2")).path("items").size());
    }

    /** 30일 가리기는 그동안만 보인다. 숨긴 글은 상태로만 보인다. */
    @Test void temporarilyHiddenMentorPostsShowWhenTheyWereHidden() throws Exception {
        var now = java.time.LocalDateTime.now(java.time.ZoneOffset.UTC).withNano(0);
        for (var each : List.of(Map.entry("VISIBLE", now), Map.entry("VISIBLE", now.minusDays(31)), Map.entry("HIDDEN", now)))
            jdbc.update("UPDATE mentor_post SET hidden_at = ? WHERE id = ?", each.getValue(), mentorPost("TIP", writer, false, each.getKey(), "2027-01-01T00:00:01Z"));
        as(operator);
        var shown = new java.util.ArrayList<String>();
        for (JsonNode item : data(get("/api/admin/posts/mentor")).path("items")) { assertTrue(item.has("hiddenAt")); if (!item.path("hiddenAt").isNull()) shown.add(text(item, "status") + text(item, "hiddenAt")); }
        assertEquals(List.of("VISIBLE" + now.toInstant(java.time.ZoneOffset.UTC)), shown);
    }

    @Test void deletingAMentorPostHidesItAndClosesItsReports() throws Exception {
        String question = mentorPost("QUESTION", second, true, "VISIBLE", "2027-01-01T00:00:01Z");
        String reply = UlidGenerator.newUlid();
        jdbc.update("INSERT INTO mentor_reply (id, post_id, author_id, kind, body, status, created_at, version) VALUES (?, ?, ?, 'ANSWER', '답', 'VISIBLE', ?, 1)",
                reply, question, writer, LocalDateTime.now(ZoneOffset.UTC));
        mentorReport("POST", question, reporter);
        mentorReport("REPLY", reply, reporter);

        as(operator);
        String url = "/api/admin/posts/mentor/" + question;
        mvc.perform(delete(url + "?version=9")).andExpect(status().isConflict());
        mvc.perform(delete("/api/admin/posts/mentor/none?version=1")).andExpect(status().isNotFound());
        mvc.perform(delete(url + "?version=1")).andExpect(status().isNoContent());

        assertEquals("HIDDEN", jdbc.queryForObject("SELECT status FROM mentor_post WHERE id = ?", String.class, question));
        assertEquals("DONE", jdbc.queryForObject("SELECT status FROM mentor_report WHERE target_id = ?", String.class, question));
        assertEquals("HIDE", jdbc.queryForObject("SELECT action FROM mentor_report WHERE target_id = ?", String.class, question));
        assertEquals("PENDING", jdbc.queryForObject("SELECT status FROM mentor_report WHERE target_id = ?", String.class, reply));
        assertEquals(1, store.all(reporter, FeatureType.NOTIFICATION).size());
        assertEquals(1, store.all(second, FeatureType.NOTIFICATION).size());
        var audits = store.all(FeatureStore.SYSTEM, FeatureType.AUDIT);
        assertEquals(1, audits.size());
        assertEquals("POST_REMOVE", audits.get(0).get("action"));
        assertEquals(Map.of("kind", "MENTOR", "id", question), audits.get(0).get("detail"));
        assertFalse(audits.toString().contains(second));
        mvc.perform(delete(url + "?version=2")).andExpect(status().isConflict());
    }

    private String account(String nickname, UserRole role) {
        var account = new UserEntity(UlidGenerator.newUlid() + "@example.test", nickname, "hash", role, UserStatus.ACTIVE);
        when(users.findById(account.getId())).thenReturn(Optional.of(account));
        return account.getId();
    }
    private String community(String title, String visibility) {
        return social.createSpace(writer, FeatureType.COMMUNITY, Map.of("title", title, "joinPolicy", "open", "visibility", visibility, "capacity", 10)).get("id").toString();
    }
    private String post(String community, String body) { return social.createPost(writer, community, FeatureType.POST, Map.of("body", body)).get("id").toString(); }
    private void age(String record, String at) { jdbc.update("UPDATE feature_record SET created_at = ? WHERE record_id = ?", at, record); }
    private String mentorPost(String kind, String author, boolean anonymous, String state, String at) {
        String id = UlidGenerator.newUlid();
        jdbc.update("INSERT INTO mentor_post (id, kind, author_id, anonymous, title, body, topic, job_group, status, created_at, version) VALUES (?, ?, ?, ?, '제목', '본문', '이직', '개발', ?, ?, 1)",
                id, kind, author, anonymous, state, LocalDateTime.ofInstant(java.time.Instant.parse(at), ZoneOffset.UTC));
        return id;
    }
    private void mentorReport(String kind, String target, String by) {
        jdbc.update("INSERT INTO mentor_report (id, target_kind, target_id, reporter_id, reason, status, created_at) VALUES (?, ?, ?, ?, '욕설', 'PENDING', ?)",
                UlidGenerator.newUlid(), kind, target, by, LocalDateTime.now(ZoneOffset.UTC));
    }
    private void report(String path) throws Exception {
        as(reporter);
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(path).contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"광고\"}")).andExpect(status().isCreated());
    }
    private JsonNode data(org.springframework.test.web.servlet.RequestBuilder request) throws Exception {
        return mapper.readTree(mvc.perform(request).andExpect(status().isOk()).andReturn().getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8)).path("data");
    }
    private static String text(JsonNode row, String field) { return row.path(field).asString(); }
    private void as(String user) {
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(new AuthUserPrincipal(user, "test@example.test", "USER", null, null, 0), null, List.of()));
    }
}
