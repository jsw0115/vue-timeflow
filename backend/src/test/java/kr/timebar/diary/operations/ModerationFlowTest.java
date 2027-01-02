// 회원이 커뮤니티 글을 신고하면 관리자가 글 내용과 함께 보고 처리하며, 처리 뒤에는 다시 처리할 수 없는지 검증한다(PR-10 UF-117 7-7).
package kr.timebar.diary.operations;

import tools.jackson.databind.ObjectMapper;
import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.auth.UserRole;
import kr.timebar.diary.auth.UserStatus;
import kr.timebar.diary.common.ApiExceptionHandler;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.social.SocialService;
import kr.timebar.diary.security.AuthUserPrincipal;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringJUnitConfig(FeatureTestConfig.class)
class ModerationFlowTest {
    @Autowired FeatureStore store;
    @Autowired SocialService social;
    @Autowired AdminService admin;
    @Autowired ReportIntake intake;
    @Autowired org.springframework.jdbc.core.JdbcTemplate jdbc;
    @Autowired SettingsService settings;
    @Autowired UserRepository users;
    @Autowired ObjectMapper mapper;
    MockMvc mvc;
    String writer;
    String reporter;
    String operator;

    @BeforeEach void setup() {
        store.deleteAll(FeatureStore.SYSTEM, FeatureType.AUDIT);
        jdbc.update("DELETE FROM feature_record WHERE kind = 'MODERATION'");
        var author = new UserEntity("writer@example.test", "작성자", "hash", UserRole.USER, UserStatus.ACTIVE);
        var viewer = new UserEntity("reporter@example.test", "신고자", "hash", UserRole.USER, UserStatus.ACTIVE);
        var manager = new UserEntity("admin@example.test", "운영자", "hash", UserRole.ADMIN, UserStatus.ACTIVE);
        writer = author.getId(); reporter = viewer.getId(); operator = manager.getId();
        when(users.findById(writer)).thenReturn(Optional.of(author));
        when(users.findById(reporter)).thenReturn(Optional.of(viewer));
        when(users.findById(operator)).thenReturn(Optional.of(manager));
        mvc = MockMvcBuilders.standaloneSetup(new ModerationController(store, social, admin, intake)).setControllerAdvice(new ApiExceptionHandler()).build();
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    @Test void memberReportsAdminSeesThePostAndRemovesItOnce() throws Exception {
        var community = social.createSpace(writer, FeatureType.COMMUNITY, Map.of("title", "운동 인증방", "joinPolicy", "open", "visibility", "public", "capacity", 10));
        String id = community.get("id").toString();
        social.join(reporter, FeatureType.COMMUNITY, id, Map.of());
        var post = social.createPost(writer, id, FeatureType.POST, Map.of("body", "광고 링크입니다"));
        String postId = post.get("id").toString();

        authenticate(reporter, "USER");
        String created = mvc.perform(post("/api/communities/" + id + "/posts/" + postId + "/report").contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"광고성 게시물\"}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String reportId = mapper.readTree(created).path("data").path("id").asString();
        mvc.perform(get("/api/admin/moderation")).andExpect(status().isForbidden());

        authenticate(operator, "ADMIN");
        mvc.perform(get("/api/admin/moderation")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[?(@.id == '" + reportId + "')].postBody").value("광고 링크입니다"))
                .andExpect(jsonPath("$.data.items[?(@.id == '" + reportId + "')].communityTitle").value("운동 인증방"))
                .andExpect(jsonPath("$.data.items[?(@.id == '" + reportId + "')].ownerId").value(reporter));
        String decide = mapper.writeValueAsString(Map.of("userId", reporter, "version", 1, "action", "REMOVE"));
        mvc.perform(put("/api/admin/moderation/" + reportId).contentType(MediaType.APPLICATION_JSON).content(decide)).andExpect(status().isOk()).andExpect(jsonPath("$.data.decision").value("REMOVE"));
        // 글은 지워지고, 같은 신고를 다시 처리하면 409다
        org.junit.jupiter.api.Assertions.assertTrue(store.optional(id, FeatureType.POST, postId).isEmpty());
        mvc.perform(get("/api/admin/moderation?state=done")).andExpect(jsonPath("$.data.items[?(@.id == '" + reportId + "')].postBody").value(org.hamcrest.Matchers.contains((Object) null)));
        String again = mapper.writeValueAsString(Map.of("userId", reporter, "version", 2, "action", "IGNORE"));
        mvc.perform(put("/api/admin/moderation/" + reportId).contentType(MediaType.APPLICATION_JSON).content(again)).andExpect(status().isConflict());
    }

    /** 신고를 받은 때의 글은 관리자만 보고, 처리를 마치면 비운다. 신고한 사람의 응답과 내려받기에는 없다. */
    @Test void aReportKeepsTheWordingOfReportTimeUntilItIsClosed() throws Exception {
        String id = social.createSpace(writer, FeatureType.COMMUNITY, Map.of("title", "글방", "joinPolicy", "open", "visibility", "public", "capacity", 10)).get("id").toString();
        social.join(reporter, FeatureType.COMMUNITY, id, Map.of());
        String edited = social.createPost(writer, id, FeatureType.POST, Map.of("title", "처음 제목", "body", "처음 본문")).get("id").toString();
        String comment = social.comment(writer, id, edited, Map.of("body", "처음 댓글")).get("id").toString();
        String erased = social.createPost(writer, id, FeatureType.POST, Map.of("body", "지울 본문")).get("id").toString();
        String posts = "/api/communities/" + id + "/posts/";
        authenticate(reporter, "USER");
        for (String path : List.of(posts + edited, posts + edited + "/comments/" + comment, posts + erased))
            mvc.perform(post(path + "/report").contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"비방\"}")).andExpect(status().isCreated())
                    .andExpect(jsonPath("$.data.reason").value("비방")).andExpect(jsonPath("$.data.reportedBody").doesNotExist()).andExpect(jsonPath("$.data.reportedAuthorId").doesNotExist());
        social.updatePost(writer, id, edited, Map.of("title", "고친 제목", "body", "고친 본문", "version", 1));
        social.deletePost(writer, id, erased, 1);
        String download = settings.export(reporter).toString();
        org.junit.jupiter.api.Assertions.assertTrue(download.contains("비방") && !download.contains("처음") && !download.contains("지울 본문") && !download.contains("reported"), download);

        authenticate(operator, "ADMIN");
        mvc.perform(get("/api/admin/moderation")).andExpect(jsonPath("$.data.items[?(@.id == '" + edited + "')].postBody").value("고친 본문")).andExpect(jsonPath("$.data.items[?(@.id == '" + edited + "')].reportedBody").value("처음 본문"))
                .andExpect(jsonPath("$.data.items[?(@.id == '" + edited + "')].postTitle").value("고친 제목")).andExpect(jsonPath("$.data.items[?(@.id == '" + edited + "')].reportedTitle").value("처음 제목"))
                .andExpect(jsonPath("$.data.items[?(@.id == '" + comment + "')].reportedBody").value("처음 댓글")).andExpect(jsonPath("$.data.items[?(@.id == '" + erased + "')].reportedBody").value("지울 본문"))
                .andExpect(jsonPath("$.data.items[*].reportedAuthorId").doesNotExist());
        // 가리기는 신고를 닫지 않으므로 남는다
        for (var step : List.of(Map.entry("HIDE", true), Map.entry("IGNORE", false))) {
            mvc.perform(put("/api/admin/moderation/" + edited).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(Map.of("userId", reporter, "version", 1, "action", step.getKey()))))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.data.reportedAuthorId").doesNotExist());
            org.junit.jupiter.api.Assertions.assertEquals(step.getValue(), store.get(reporter, FeatureType.MODERATION, edited).containsKey("reportedBody"));
        }
        org.junit.jupiter.api.Assertions.assertTrue(store.get(reporter, FeatureType.MODERATION, edited).keySet().stream().noneMatch(key -> key.startsWith("reported")));
    }

    /** 대기는 오래된 것부터, 처리함은 새것부터 20건씩 준다. 사유나 글에 칸 이름과 같은 글자가 있어도 대기로 센다. */
    @Test void pendingAndDoneReportsComeInPages() throws Exception {
        String lookalike = "\"decision\":\"IGNORE\"";
        for (int i = 0; i < 41; i++) {
            String id = "r%02d".formatted(i);
            store.create(reporter, FeatureType.MODERATION, id, i % 2 == 0 ? Map.of("targetUserId", writer, "reason", lookalike, "reportedBody", lookalike) : Map.of("targetUserId", writer, "reason", "광고", "decision", "IGNORE"));
            jdbc.update("UPDATE feature_record SET created_at = ? WHERE kind = 'MODERATION' AND record_id = ?", "2027-01-01T00:00:%02dZ".formatted(i), id);
        }
        authenticate(operator, "ADMIN");
        var pending = java.util.stream.IntStream.range(0, 21).mapToObj(i -> "r%02d".formatted(i * 2)).toList();
        var done = java.util.stream.IntStream.range(0, 20).mapToObj(i -> "r%02d".formatted(39 - i * 2)).toList();
        for (var each : List.of(Map.entry("", pending.subList(0, 20)), Map.entry("?state=pending", pending.subList(0, 20)), Map.entry("?page=1", pending.subList(20, 21)), Map.entry("?page=2", List.<String>of()),
                Map.entry("?state=done", done), Map.entry("?state=done&page=1", List.<String>of()), Map.entry("?state=done&page=1&size=15", done.subList(15, 20)))) {
            var data = mapper.readTree(mvc.perform(get("/api/admin/moderation" + each.getKey())).andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).path("data");
            var ids = new java.util.ArrayList<String>();
            for (var item : data.path("items")) ids.add(item.path("id").asString());
            org.junit.jupiter.api.Assertions.assertEquals(each.getValue(), ids, each.getKey());
            org.junit.jupiter.api.Assertions.assertEquals(each.getKey().contains("done") ? 20 : 21, data.path("total").asInt(), each.getKey());
        }
        for (String wrong : List.of("?state=all", "?page=-1", "?size=0", "?size=101")) mvc.perform(get("/api/admin/moderation" + wrong)).andExpect(status().isBadRequest());
    }

    /** 가장 긴 글도 신고할 수 있다. */
    @Test void theLongestPostCanBeReported() throws Exception {
        String id = social.createSpace(writer, FeatureType.COMMUNITY, Map.of("title", "긴 글방", "joinPolicy", "open", "visibility", "public", "capacity", 10)).get("id").toString();
        social.join(reporter, FeatureType.COMMUNITY, id, Map.of());
        String post = social.createPost(writer, id, FeatureType.POST, Map.of("title", "가".repeat(200), "body", "\u0001".repeat(20000))).get("id").toString();
        authenticate(reporter, "USER");
        mvc.perform(post("/api/communities/" + id + "/posts/" + post + "/report").contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"" + "가".repeat(200) + "\"}")).andExpect(status().isCreated());
        authenticate(operator, "ADMIN");
        mvc.perform(put("/api/admin/moderation/" + post).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(Map.of("userId", reporter, "version", 1, "action", "IGNORE")))).andExpect(status().isOk());
    }

    /** 채팅 신고는 서버가 복사한 원문을 보이고, 지울 수 없어 조치함·문제없음으로만 처리한다(IMP-101). */
    @Test void aChatReportShowsTheCopiedMessageAndIsResolvedWithoutDeleting() throws Exception {
        var service = org.mockito.Mockito.mock(kr.timebar.diary.chat.application.ChatService.class);
        var limits = org.mockito.Mockito.mock(kr.timebar.diary.chat.infrastructure.redis.ChatEphemeral.class);
        var message = new kr.timebar.diary.chat.domain.ChatModels.Message("m1", "r1", "3", writer, "작성자", "c", "불쾌한 말", java.time.Instant.parse("2026-12-27T00:00:00Z"), List.of(), List.of());
        when(service.received(reporter, "r1", "m1")).thenReturn(message);
        var chat = MockMvcBuilders.standaloneSetup(new kr.timebar.diary.chat.api.ChatReportController(service, limits, store, intake)).setControllerAdvice(new ApiExceptionHandler()).build();
        authenticate(reporter, "USER");
        for (String wrong : List.of("{\"reason\":\" \"}", "{\"reason\":\"" + "가".repeat(201) + "\"}"))
            chat.perform(post("/api/chat/rooms/r1/messages/m1/report").contentType(MediaType.APPLICATION_JSON).content(wrong)).andExpect(status().isBadRequest());
        chat.perform(post("/api/chat/rooms/r1/messages/m1/report").contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\" 욕설 \"}")).andExpect(status().isCreated());
        chat.perform(post("/api/chat/rooms/r1/messages/m1/report").contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"또\"}")).andExpect(status().isConflict());

        authenticate(operator, "ADMIN");
        String row = "$.data.items[?(@.messageId == 'm1' && @.ownerId == '" + reporter + "')]";
        mvc.perform(get("/api/admin/moderation")).andExpect(jsonPath(row + ".messageBody").value("불쾌한 말")).andExpect(jsonPath(row + ".senderId").value(writer)).andExpect(jsonPath(row + ".reason").value("욕설"));
        for (var step : List.of(Map.entry("REMOVE", 400), Map.entry("RESOLVE", 200)))
            mvc.perform(put("/api/admin/moderation/m1").contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(Map.of("userId", reporter, "version", 1, "action", step.getKey())))).andExpect(status().is(step.getValue()));
    }

    /** 댓글과 이용자도 신고하고, 신고한 사람과 지워진 사람이 결과를 알림으로 받는다(IMP-101). */
    @Test void commentsAndUsersCanBeReportedAndBothSidesHearTheResult() throws Exception {
        String id = social.createSpace(writer, FeatureType.COMMUNITY, Map.of("title", "독서방", "joinPolicy", "open", "visibility", "public", "capacity", 10)).get("id").toString();
        social.join(reporter, FeatureType.COMMUNITY, id, Map.of());
        String postId = social.createPost(reporter, id, FeatureType.POST, Map.of("body", "오늘 읽은 책")).get("id").toString();
        String commentId = social.comment(writer, id, postId, Map.of("body", "광고 댓글")).get("id").toString();
        String comment = "/api/communities/" + id + "/posts/" + postId + "/comments/" + commentId + "/report", user = "/api/users/" + writer + "/report", reason = "{\"reason\":\"광고\"}";
        authenticate(reporter, "USER");
        mvc.perform(post(comment.replace(postId, "other")).contentType(MediaType.APPLICATION_JSON).content(reason)).andExpect(status().isNotFound());
        mvc.perform(post("/api/users/" + reporter + "/report").contentType(MediaType.APPLICATION_JSON).content(reason)).andExpect(status().isBadRequest());
        mvc.perform(post("/api/users/nobody/report").contentType(MediaType.APPLICATION_JSON).content(reason)).andExpect(status().isNotFound());
        mvc.perform(post(user).contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"" + "가".repeat(201) + "\"}")).andExpect(status().isBadRequest());
        String userReport = null;
        for (String path : List.of(comment, user)) {
            userReport = mapper.readTree(mvc.perform(post(path).contentType(MediaType.APPLICATION_JSON).content(reason)).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).path("data").path("id").asString();
            mvc.perform(post(path).contentType(MediaType.APPLICATION_JSON).content(reason)).andExpect(status().isConflict());
        }
        // 신고한 댓글은 신고한 사람에게만 보이지 않는다
        org.junit.jupiter.api.Assertions.assertEquals(0, social.comments(reporter, id, postId).size());
        org.junit.jupiter.api.Assertions.assertEquals(1, social.comments(writer, id, postId).size());

        authenticate(operator, "ADMIN");
        mvc.perform(get("/api/admin/moderation")).andExpect(jsonPath("$.data.items[?(@.id == '" + commentId + "')].postBody").value("광고 댓글")).andExpect(jsonPath("$.data.items[?(@.id == '" + commentId + "')].authorId").value(writer))
                .andExpect(jsonPath("$.data.items[?(@.id == '" + userReport + "')].targetUserId").value(writer));
        for (var step : List.of(List.of(commentId, "RESOLVE", 400), List.of(commentId, "REMOVE", 200), List.of(userReport, "REMOVE", 400), List.of(userReport, "RESOLVE", 200)))
            mvc.perform(put("/api/admin/moderation/" + step.get(0)).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(Map.of("userId", reporter, "version", 1, "action", step.get(1))))).andExpect(status().is((Integer) step.get(2)));
        org.junit.jupiter.api.Assertions.assertTrue(store.optional(id, FeatureType.COMMENT, commentId).isEmpty() && store.optional(id, FeatureType.POST, postId).isPresent());
        org.junit.jupiter.api.Assertions.assertEquals(1, store.all(writer, FeatureType.NOTIFICATION).size());
        org.junit.jupiter.api.Assertions.assertEquals(2, store.all(reporter, FeatureType.NOTIFICATION).size());
        authenticate(reporter, "USER");
        mvc.perform(post(user).contentType(MediaType.APPLICATION_JSON).content(reason)).andExpect(status().isCreated());
    }

    /** 판단하기 어려운 글은 30일까지 가려 두고, 문제없음이면 다시 보인다. 쓴 사람은 계속 본다(IMP-101). */
    @Test void aHiddenPostStaysWithItsAuthorAndComesBack() throws Exception {
        String id = social.createSpace(writer, FeatureType.COMMUNITY, Map.of("title", "모임", "joinPolicy", "open", "visibility", "public", "capacity", 10)).get("id").toString();
        social.join(operator, FeatureType.COMMUNITY, id, Map.of()); social.join(reporter, FeatureType.COMMUNITY, id, Map.of());
        String postId = social.createPost(writer, id, FeatureType.POST, Map.of("body", "다툼이 있는 글")).get("id").toString();
        authenticate(reporter, "USER");
        mvc.perform(post("/api/communities/" + id + "/posts/" + postId + "/report").contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"명예훼손\"}")).andExpect(status().isCreated());
        authenticate(operator, "ADMIN");
        for (String step : List.of("HIDE", "IGNORE")) {
            mvc.perform(put("/api/admin/moderation/" + postId).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(Map.of("userId", reporter, "version", 1, "action", step)))).andExpect(status().isOk());
            org.junit.jupiter.api.Assertions.assertEquals(step.equals("HIDE") ? 0 : 1, social.posts(operator, id, FeatureType.POST).size());
            org.junit.jupiter.api.Assertions.assertEquals(1, social.posts(writer, id, FeatureType.POST).size());
        }
        org.junit.jupiter.api.Assertions.assertTrue(SocialService.hidden(Map.of("hiddenAt", java.time.Instant.now().minus(java.time.Duration.ofDays(29)).toString())));
        org.junit.jupiter.api.Assertions.assertFalse(SocialService.hidden(Map.of("hiddenAt", java.time.Instant.now().minus(java.time.Duration.ofDays(31)).toString())));
    }

    /** 한 번 가린 글은 30일이 지나도 문제없음으로 풀기 전에는 다시 가리지 않는다. */
    @Test void aPostIsHiddenOnceUntilItIsReleased() throws Exception {
        String id = social.createSpace(writer, FeatureType.COMMUNITY, Map.of("title", "모임", "joinPolicy", "open", "visibility", "public", "capacity", 10)).get("id").toString();
        social.join(reporter, FeatureType.COMMUNITY, id, Map.of());
        String postId = social.createPost(writer, id, FeatureType.POST, Map.of("body", "다툼이 있는 글")).get("id").toString();
        authenticate(reporter, "USER");
        mvc.perform(post("/api/communities/" + id + "/posts/" + postId + "/report").contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"명예훼손\"}")).andExpect(status().isCreated());
        authenticate(operator, "ADMIN");
        String hide = mapper.writeValueAsString(Map.of("userId", reporter, "version", 1, "action", "HIDE"));
        mvc.perform(put("/api/admin/moderation/" + postId).contentType(MediaType.APPLICATION_JSON).content(hide)).andExpect(status().isOk()).andExpect(jsonPath("$.data.hiddenAt").isNotEmpty());
        for (int days : List.of(0, 31)) {
            var row = store.get(id, FeatureType.POST, postId); var data = FeatureStore.payload(row);
            data.put("hiddenAt", java.time.Instant.now().minus(java.time.Duration.ofDays(days)).toString());
            store.replace(id, FeatureType.POST, postId, ((Number) row.get("version")).longValue(), data);
            mvc.perform(put("/api/admin/moderation/" + postId).contentType(MediaType.APPLICATION_JSON).content(hide)).andExpect(status().isConflict())
                    .andExpect(jsonPath("$.message").value("이미 30일 동안 가렸어요. 삭제하거나 문제없음으로 마쳐 주세요."));
        }
        org.junit.jupiter.api.Assertions.assertEquals(1, store.all(writer, FeatureType.NOTIFICATION).size());
    }

    @Test void blockedWordsAreRefusedBeforeTheyAreStored() {
        String id = social.createSpace(writer, FeatureType.COMMUNITY, Map.of("title", "글방", "joinPolicy", "open", "visibility", "public", "capacity", 10)).get("id").toString();
        for (String bad : List.of("이 병신아", "씨1발", "FUCK off"))
            org.junit.jupiter.api.Assertions.assertEquals(kr.timebar.diary.common.BlockedWords.MESSAGE, org.junit.jupiter.api.Assertions.assertThrows(kr.timebar.diary.common.ApiException.class, () -> social.createPost(writer, id, FeatureType.POST, Map.of("body", bad))).getMessage());
        org.junit.jupiter.api.Assertions.assertEquals(0, store.all(id, FeatureType.POST).size());
        social.createPost(writer, id, FeatureType.POST, Map.of("body", "이 일의 시발점은 다시 발표한 자료예요"));
    }

    private void authenticate(String user, String role) {
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(new AuthUserPrincipal(user, "test@example.test", role, null, null, 0), null, List.of()));
    }
}
