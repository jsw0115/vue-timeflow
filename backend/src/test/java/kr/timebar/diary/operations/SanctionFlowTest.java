// 커뮤니티 제재를 만들고 바꾸고 해제하는 규칙과 권한, 알림·감사 기록, 본인의 제한 조회를 H2와 HTTP 경계에서 확인한다(§6-4).
package kr.timebar.diary.operations;

import kr.timebar.diary.auth.*;
import kr.timebar.diary.common.ApiExceptionHandler;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.security.AuthUserPrincipal;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.RequestBuilder;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringJUnitConfig(FeatureTestConfig.class)
class SanctionFlowTest {
    @Autowired FeatureStore store;
    @Autowired SanctionAdminService sanctions;
    @Autowired SanctionGate gate;
    @Autowired UserRepository users;
    @Autowired UserRoleStore roles;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper mapper;
    MockMvc mvc;
    String member, operator, boss;

    @BeforeEach void setup() {
        for (String table : List.of("feature_record", "community_sanction", "user_role")) jdbc.update("DELETE FROM " + table);
        member = account("민", UserRole.USER);
        operator = account("운영자", UserRole.ADMIN);
        roles.replace(operator, EnumSet.of(AccountRole.ADMIN_OPS), "seed");
        boss = account("최고 관리자", UserRole.ADMIN);
        roles.replace(boss, EnumSet.of(AccountRole.SUPER_ADMIN), "seed");
        mvc = MockMvcBuilders.standaloneSetup(new SanctionController(sanctions, gate)).setControllerAdvice(new ApiExceptionHandler()).build();
        as(operator);
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    @Test void aSuspensionIsListedToldAndRecorded() throws Exception {
        Instant before = Instant.now();
        JsonNode made = created(Map.of("userId", member, "kind", "SUSPEND", "days", 7, "reason", " 광고 글 반복 "));
        Instant ends = Instant.parse(made.path("endsAt").asString());
        assertEquals(Duration.ofDays(7), Duration.between(Instant.parse(made.path("startsAt").asString()), ends));
        assertFalse(ends.isBefore(before.plus(Duration.ofDays(7)).minusMillis(1)));

        JsonNode page = data(get("/api/admin/sanctions"));
        assertEquals(List.of(1, 0, 20), List.of(page.path("total").asInt(), page.path("page").asInt(), page.path("size").asInt()));
        JsonNode row = page.path("items").path(0);
        assertEquals(made, row);
        assertEquals(List.of(member, "민", "SUSPEND", "광고 글 반복"), List.of(text(row, "userId"), text(row, "nickname"), text(row, "kind"), text(row, "reason")));
        assertEquals(Set.of("id", "userId", "nickname", "kind", "reason", "startsAt", "endsAt", "liftedAt", "liftReason"), new HashSet<>(row.propertyNames()));
        assertTrue(row.path("liftedAt").isNull() && row.path("liftReason").isNull());

        String day = DateTimeFormatter.ofPattern("M월 d일").format(ends.atZone(ZoneId.of("Asia/Seoul")));
        var notes = store.all(member, FeatureType.NOTIFICATION);
        assertEquals(1, notes.size());
        assertEquals(List.of("커뮤니티 이용이 제한됐어요. " + day + "까지 글과 댓글을 쓸 수 없어요.", "커뮤니티", "/settings/support"),
                List.of(notes.get(0).get("title"), notes.get(0).get("kind"), notes.get(0).get("link")));
        var audits = store.all(FeatureStore.SYSTEM, FeatureType.AUDIT);
        assertEquals(1, audits.size());
        assertEquals(List.of("SANCTION_CREATE", member, operator, Map.of("kind", "SUSPEND")), List.of(audits.get(0).get("action"), audits.get(0).get("target"), audits.get(0).get("actor"), audits.get(0).get("detail")));
    }

    @Test void onlyWellFormedRequestsAreAccepted() throws Exception {
        var bodies = new ArrayList<Map<String, Object>>();
        bodies.add(Map.of("userId", member, "kind", "MUTE", "reason", "광고"));
        bodies.add(Map.of("userId", member, "kind", "SUSPEND", "reason", "광고"));
        for (Object days : List.of(0, 2, 31, "7", 7.5)) bodies.add(Map.of("userId", member, "kind", "SUSPEND", "days", days, "reason", "광고"));
        var noDays = new HashMap<String, Object>(Map.of("userId", member, "kind", "SUSPEND", "reason", "광고"));
        noDays.put("days", null);
        bodies.add(noDays);
        for (String kind : List.of("WARN", "BAN")) bodies.add(Map.of("userId", member, "kind", kind, "days", 7, "reason", "광고"));
        bodies.add(Map.of("userId", member, "kind", "WARN"));
        bodies.add(Map.of("userId", member, "kind", "WARN", "reason", " "));
        bodies.add(Map.of("userId", member, "kind", "WARN", "reason", "가".repeat(201)));
        bodies.add(Map.of("userId", member, "kind", "WARN", "reason", "광고", "postId", "p1"));
        bodies.add(Map.of("kind", "WARN", "reason", "광고"));
        bodies.add(Map.of("userId", operator, "kind", "WARN", "reason", "광고"));
        for (var body : bodies) mvc.perform(create(body)).andExpect(status().isBadRequest());
        mvc.perform(get("/api/admin/sanctions?state=ended")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/admin/sanctions?size=101")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/admin/sanctions?page=-1")).andExpect(status().isBadRequest());
        assertEquals(0, count());
        created(Map.of("userId", member, "kind", "WARN", "reason", "가".repeat(200)));
    }

    @Test void onlyOperatorsManageSanctions() throws Exception {
        String content = account("콘텐츠", UserRole.ADMIN), id = text(created(Map.of("userId", member, "kind", "BAN", "reason", "광고")), "id");
        roles.replace(content, EnumSet.of(AccountRole.ADMIN_CONTENT), "seed");
        for (String user : List.of(member, content)) {
            as(user);
            mvc.perform(get("/api/admin/sanctions")).andExpect(status().isForbidden());
            mvc.perform(create(Map.of("userId", boss, "kind", "WARN", "reason", "광고"))).andExpect(status().isForbidden());
            mvc.perform(lift(id, "확인함")).andExpect(status().isForbidden());
        }
        assertEquals(1, count());
    }

    @Test void accountsWithAnAdminRoleAreOnlyHandledByTheSuperAdmin() throws Exception {
        String content = account("콘텐츠", UserRole.ADMIN);
        roles.replace(content, EnumSet.of(AccountRole.ADMIN_CONTENT), "seed");
        mvc.perform(create(Map.of("userId", content, "kind", "BAN", "reason", "광고"))).andExpect(status().isForbidden());
        as(boss);
        String id = text(created(Map.of("userId", content, "kind", "BAN", "reason", "광고")), "id");
        as(operator);
        mvc.perform(lift(id, "확인함")).andExpect(status().isForbidden());
        as(boss);
        mvc.perform(lift(id, "확인함")).andExpect(status().isOk());
    }

    @Test void unknownAndErasedAccountsAreNotFound() throws Exception {
        mvc.perform(create(Map.of("userId", "none", "kind", "WARN", "reason", "광고"))).andExpect(status().isNotFound());
        users.findById(member).orElseThrow().purge(Instant.now());
        mvc.perform(create(Map.of("userId", member, "kind", "WARN", "reason", "광고"))).andExpect(status().isNotFound());
        mvc.perform(lift("none", "확인함")).andExpect(status().isNotFound());
        assertEquals(0, count());
    }

    @Test void aStrongerSanctionReplacesTheCurrentOneWithOneNotice() throws Exception {
        String first = text(created(Map.of("userId", member, "kind", "SUSPEND", "days", 7, "reason", "광고")), "id");
        mvc.perform(create(Map.of("userId", member, "kind", "SUSPEND", "days", 30, "reason", "광고"))).andExpect(status().isConflict());
        mvc.perform(create(Map.of("userId", member, "kind", "BAN", "reason", "광고", "replaceId", "none"))).andExpect(status().isConflict());
        for (int days : List.of(1, 7)) {
            // 만든 때가 달라 같은 7일도 끝나는 때가 조금 늦다. 끝나는 때를 맞춰 같은 세기를 본다
            jdbc.update("UPDATE community_sanction SET ends_at = ? WHERE id = ?", utc(Instant.now().plus(Duration.ofDays(8))), first);
            mvc.perform(create(Map.of("userId", member, "kind", "SUSPEND", "days", days, "reason", "광고", "replaceId", first))).andExpect(status().isBadRequest());
        }
        assertEquals(1, count());
        assertNull(jdbc.queryForMap("SELECT lifted_at FROM community_sanction WHERE id = ?", first).get("lifted_at"));

        String ban = text(created(Map.of("userId", member, "kind", "BAN", "reason", "계속 광고", "replaceId", first)), "id");
        var closed = jdbc.queryForMap("SELECT lifted_by, lift_reason FROM community_sanction WHERE id = ?", first);
        assertEquals(List.of(operator, "더 센 제재로 바꿈"), List.of(closed.get("lifted_by"), closed.get("lift_reason")));
        var notes = store.all(member, FeatureType.NOTIFICATION);
        assertEquals(2, notes.size());
        assertEquals(1, notes.stream().filter(row -> row.get("title").equals("커뮤니티 이용이 제한됐어요. 글과 댓글을 쓸 수 없어요.")).count());
        assertTrue(store.all(FeatureStore.SYSTEM, FeatureType.AUDIT).stream().anyMatch(row -> row.get("detail").equals(Map.of("kind", "BAN", "replaceId", first))));
        // 영구 정지보다 센 것은 없고, 끝난 제재는 바꿀 수 없다
        for (var body : List.<Map<String, Object>>of(Map.of("userId", member, "kind", "BAN", "reason", "광고", "replaceId", ban), Map.of("userId", member, "kind", "SUSPEND", "days", 30, "reason", "광고", "replaceId", ban)))
            mvc.perform(create(body)).andExpect(status().isBadRequest());
        mvc.perform(create(Map.of("userId", member, "kind", "BAN", "reason", "광고", "replaceId", first))).andExpect(status().isConflict());
    }

    @Test void aReplacementThatFailsLeavesTheCurrentSanction() throws Exception {
        String first = text(created(Map.of("userId", member, "kind", "SUSPEND", "days", 7, "reason", "광고")), "id");
        jdbc.execute("ALTER TABLE community_sanction ADD CONSTRAINT no_ban CHECK (kind <> 'BAN')");
        try {
            assertThrows(Exception.class, () -> sanctions.create(new HashMap<>(Map.of("userId", member, "kind", "BAN", "reason", "광고", "replaceId", first))));
        } finally { jdbc.execute("ALTER TABLE community_sanction DROP CONSTRAINT no_ban"); }
        assertEquals(1, count());
        assertNull(jdbc.queryForMap("SELECT lifted_at FROM community_sanction WHERE id = ?", first).get("lifted_at"));
        assertEquals(1, store.all(member, FeatureType.NOTIFICATION).size());
    }

    @Test void aWarningCanBeGivenDuringABanAndRestrictsNothing() throws Exception {
        created(Map.of("userId", member, "kind", "WARN", "reason", "첫 경고"));
        assertEquals("운영 기준에 따라 경고를 받았어요. 이유: 첫 경고", store.all(member, FeatureType.NOTIFICATION).get(0).get("title"));
        assertFalse(gate.restricted(member));
        String ban = text(created(Map.of("userId", member, "kind", "BAN", "reason", "광고")), "id");
        mvc.perform(create(Map.of("userId", member, "kind", "WARN", "reason", "광고", "replaceId", ban))).andExpect(status().isBadRequest());
        String warning = text(created(Map.of("userId", member, "kind", "WARN", "reason", "둘째 경고")), "id");
        mvc.perform(lift(warning, "잘못 봄")).andExpect(status().isConflict());
        // 적용 중에는 정지와 영구 정지만, 전체에는 경고까지 새것부터 보인다
        assertEquals(List.of(ban), ids("?state=active"));
        assertEquals(3, ids("?state=all").size());
        assertEquals(warning, ids("?state=all").get(0));
        String other = account("다른 사람", UserRole.USER);
        created(Map.of("userId", other, "kind", "BAN", "reason", "광고"));
        assertEquals(List.of(ban), ids("?userId=" + member));
        assertEquals(1, ids("?size=1&page=1").size());
    }

    @Test void liftingEndsTheRestrictionOnce() throws Exception {
        String id = text(created(Map.of("userId", member, "kind", "BAN", "reason", "광고")), "id");
        for (String reason : List.of("", "가".repeat(201))) mvc.perform(lift(id, reason)).andExpect(status().isBadRequest());
        JsonNode row = mapper.readTree(mvc.perform(lift(id, "확인해 보니 아니었음")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8)).path("data");
        assertEquals("확인해 보니 아니었음", text(row, "liftReason"));
        assertFalse(row.path("liftedAt").isNull());
        assertEquals("커뮤니티 이용 제한이 해제됐어요.", store.all(member, FeatureType.NOTIFICATION).get(0).get("title"));
        assertTrue(store.all(FeatureStore.SYSTEM, FeatureType.AUDIT).stream().anyMatch(each -> each.get("action").equals("SANCTION_LIFT") && each.get("target").equals(member) && each.get("detail").equals(Map.of("kind", "BAN"))));
        mvc.perform(lift(id, "한 번 더")).andExpect(status().isConflict());
        assertEquals(2, store.all(member, FeatureType.NOTIFICATION).size());
        created(Map.of("userId", member, "kind", "SUSPEND", "days", 1, "reason", "광고"));
    }

    @Test void aSuspensionStopsAtItsEnd() throws Exception {
        String id = text(created(Map.of("userId", member, "kind", "SUSPEND", "days", 1, "reason", "광고")), "id");
        jdbc.update("UPDATE community_sanction SET ends_at = ? WHERE id = ?", utc(Instant.now().plusSeconds(60)), id);
        assertTrue(gate.restricted(member));
        jdbc.update("UPDATE community_sanction SET ends_at = ? WHERE id = ?", utc(Instant.now()), id);
        assertFalse(gate.restricted(member));
        assertEquals(List.of(), ids(""));
        assertEquals(List.of(id), ids("?state=all"));
        mvc.perform(lift(id, "확인함")).andExpect(status().isConflict());
        mvc.perform(create(Map.of("userId", member, "kind", "BAN", "reason", "광고", "replaceId", id))).andExpect(status().isConflict());
        created(Map.of("userId", member, "kind", "SUSPEND", "days", 1, "reason", "다시 광고"));
    }

    @Test void membersReadOnlyTheirOwnRestriction() throws Exception {
        created(Map.of("userId", member, "kind", "SUSPEND", "days", 30, "reason", "광고"));
        as(member);
        JsonNode mine = data(get("/api/user/community-restriction"));
        assertEquals(Set.of("kind", "endsAt", "reason"), new HashSet<>(mine.propertyNames()));
        assertEquals(List.of("SUSPEND", "광고"), List.of(text(mine, "kind"), text(mine, "reason")));
        assertTrue(Instant.parse(text(mine, "endsAt")).isAfter(Instant.now().plus(Duration.ofDays(29))));
        as(boss);
        assertTrue(data(get("/api/user/community-restriction")).isNull());
        SecurityContextHolder.clearContext();
        mvc.perform(get("/api/user/community-restriction")).andExpect(status().isUnauthorized());
    }

    private String account(String nickname, UserRole role) {
        var account = new UserEntity(UlidGenerator.newUlid() + "@example.test", nickname, "hash", role, UserStatus.ACTIVE);
        ReflectionTestUtils.setField(account, "id", UlidGenerator.newUlid());
        when(users.findById(account.getId())).thenReturn(Optional.of(account));
        return account.getId();
    }
    private MockHttpServletRequestBuilder create(Map<String, Object> body) { return post("/api/admin/sanctions").contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body)); }
    private MockHttpServletRequestBuilder lift(String id, String reason) { return put("/api/admin/sanctions/" + id + "/lift").contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(Map.of("reason", reason))); }
    private JsonNode created(Map<String, Object> body) throws Exception { return mapper.readTree(mvc.perform(create(body)).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8)).path("data"); }
    private JsonNode data(RequestBuilder request) throws Exception { return mapper.readTree(mvc.perform(request).andExpect(status().isOk()).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8)).path("data"); }
    private List<String> ids(String query) throws Exception {
        var found = new ArrayList<String>();
        for (JsonNode row : data(get("/api/admin/sanctions" + query)).path("items")) found.add(text(row, "id"));
        return found;
    }
    private int count() { return jdbc.queryForObject("SELECT COUNT(*) FROM community_sanction", Integer.class); }
    private static String text(JsonNode row, String field) { return row.path(field).asString(); }
    private static LocalDateTime utc(Instant at) { return LocalDateTime.ofInstant(at, ZoneOffset.UTC); }
    private void as(String user) {
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(new AuthUserPrincipal(user, "test@example.test", "USER", null, null, 0), null, List.of()));
    }
}
