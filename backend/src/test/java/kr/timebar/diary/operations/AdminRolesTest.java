// S1 역할 구조: 관리자 역할마다 쓸 수 있는 기능이 다르고, 최고 관리자만 역할을 바꾸며, 예전 ADMIN은 최고 관리자로 옮겨지는지 검증한다.
package kr.timebar.diary.operations;

import tools.jackson.databind.ObjectMapper;
import kr.timebar.diary.auth.*;
import kr.timebar.diary.auth.dto.MeResponse;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ApiExceptionHandler;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.contract.AdminController;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.security.AuthUserPrincipal;
import org.springframework.data.domain.*;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringJUnitConfig(FeatureTestConfig.class)
class AdminRolesTest {
    private static final String PASSWORD = "right-pass-1", HASH = new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder(4).encode(PASSWORD);
    private static final Map<String,Object> DELETE = Map.of("status", "DELETED", "currentPassword", PASSWORD), RESTORE = Map.of("status", "ACTIVE", "currentPassword", PASSWORD);
    @Autowired AdminService admin;
    @Autowired UserRepository users;
    @Autowired RefreshTokenRepository tokens;
    @Autowired UserRoleStore roles;
    @Autowired FeatureStore store;
    @Autowired ObjectMapper mapper;
    @Autowired AdminHomeService home;
    @Autowired AdminPostService posts;
    @Autowired SanctionAdminService sanctions;
    @Autowired SanctionGate gate;
    @Autowired JdbcTemplate jdbc;
    @Autowired kr.timebar.diary.social.SocialService social;
    @Autowired ReportIntake intake;
    @Autowired kr.timebar.diary.mentor.MentorReportService mentorReports;
    MockMvc mvc;
    UserEntity superAdmin, ops, content, system, member;

    @BeforeEach void setup() {
        store.deleteAll(FeatureStore.SYSTEM, FeatureType.AUDIT);
        // 최고 관리자는 예전 방식(users.role=ADMIN, 역할 행 없음)으로 둔다
        superAdmin = account("super", UserRole.ADMIN);
        ops = account("ops", UserRole.ADMIN); roles.replace(ops.getId(), EnumSet.of(AccountRole.ADMIN_OPS), null);
        content = account("content", UserRole.ADMIN); roles.replace(content.getId(), EnumSet.of(AccountRole.ADMIN_CONTENT), null);
        system = account("system", UserRole.ADMIN); roles.replace(system.getId(), EnumSet.of(AccountRole.ADMIN_SYSTEM), null);
        member = account("member", UserRole.USER);
        when(users.findAll()).thenReturn(List.of(superAdmin, ops, content, system, member)); when(users.findAll(any(Pageable.class))).thenAnswer(call -> pageOf(users.findAll(), call.getArgument(0)));
        mvc = MockMvcBuilders.standaloneSetup(new AdminController(admin), new AdminHomeController(home), new AdminPostController(posts), new SanctionController(sanctions, gate),
            new ModerationController(store, social, admin, intake), new kr.timebar.diary.mentor.MentorReportController(mentorReports)).setControllerAdvice(new ApiExceptionHandler()).build();
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    @Test void eachAdminRoleOnlyReachesItsOwnMenus() throws Exception {
        as(content);
        mvc.perform(get("/api/admin/stats")).andExpect(status().isOk());
        mvc.perform(get("/api/admin/content")).andExpect(status().isOk());
        mvc.perform(get("/api/admin/notices")).andExpect(status().isOk());
        mvc.perform(get("/api/admin/tickets")).andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/users")).andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/audit")).andExpect(status().isForbidden());

        as(ops);
        mvc.perform(get("/api/admin/tickets")).andExpect(status().isOk());
        mvc.perform(get("/api/admin/notices")).andExpect(status().isOk());
        mvc.perform(get("/api/admin/users")).andExpect(status().isOk());
        mvc.perform(get("/api/admin/content")).andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/monitoring")).andExpect(status().isForbidden());

        as(system);
        mvc.perform(get("/api/admin/audit")).andExpect(status().isOk());
        mvc.perform(get("/api/admin/monitoring")).andExpect(status().isOk());
        mvc.perform(get("/api/admin/settings")).andExpect(status().isOk());
        mvc.perform(get("/api/admin/tickets")).andExpect(status().isForbidden());

        as(member);
        mvc.perform(get("/api/admin/stats")).andExpect(status().isForbidden());

        as(superAdmin);
        for (String path : List.of("/api/admin/tickets", "/api/admin/content", "/api/admin/audit", "/api/admin/users", "/api/admin/monitoring")) mvc.perform(get(path)).andExpect(status().isOk());
    }

    @Test void onlyOpsAndSuperAdminsReachPostsReportsAndSanctions() throws Exception {
        var reads = List.of("/api/admin/posts/community", "/api/admin/posts/mentor", "/api/admin/sanctions", "/api/admin/sanctions?state=all", "/api/admin/moderation", "/api/admin/moderation?state=done", "/api/admin/mentor/reports");
        for (var allowed : List.of(ops, superAdmin)) { as(allowed); for (String path : reads) mvc.perform(get(path)).andExpect(status().isOk()); }
        jdbc.update("INSERT INTO community_sanction (id, user_id, kind, reason, starts_at, created_by) VALUES ('roles-s1', ?, 'BAN', '광고', CURRENT_TIMESTAMP, ?)", superAdmin.getId(), ops.getId());
        jdbc.update("INSERT INTO mentor_report (id, target_kind, target_id, reporter_id, reason, status, created_at) VALUES ('roles-r1', 'PROFILE', ?, ?, 'SPAM', 'PENDING', CURRENT_TIMESTAMP)", superAdmin.getId(), ops.getId());
        var mentorReview = account("mentor-review", UserRole.ADMIN); roles.replace(mentorReview.getId(), EnumSet.of(AccountRole.ADMIN_MENTOR_REVIEW), null);
        for (var refused : List.of(content, system, mentorReview, member)) {
            as(refused);
            for (String path : reads) mvc.perform(get(path)).andExpect(status().isForbidden());
            mvc.perform(delete("/api/admin/posts/community/c1/p1?version=1")).andExpect(status().isForbidden());
            mvc.perform(delete("/api/admin/posts/mentor/p1?version=1")).andExpect(status().isForbidden());
            for (var write : Map.of("/api/admin/sanctions/roles-s1/lift", "{\"reason\":\"확인함\"}", "/api/admin/moderation/r1", "{\"userId\":\"u1\",\"version\":1,\"action\":\"IGNORE\"}", "/api/admin/mentor/reports/roles-r1", "{\"version\":1,\"action\":\"IGNORE\"}",
                "/api/admin/tickets/t1", "{\"userId\":\"u1\",\"version\":1,\"reply\":\"\",\"status\":\"HOLD\"}").entrySet())
                mvc.perform(put(write.getKey()).contentType(MediaType.APPLICATION_JSON).content(write.getValue())).andExpect(status().isForbidden());
            for (var write : Map.of("/api/admin/sanctions", "{\"userId\":\"" + superAdmin.getId() + "\",\"kind\":\"WARN\",\"reason\":\"광고\"}", "/api/admin/mentor/reports/roles-r1/author", "{}").entrySet())
                mvc.perform(post(write.getKey()).contentType(MediaType.APPLICATION_JSON).content(write.getValue())).andExpect(status().isForbidden());
        }
        for (var anyAdmin : List.of(ops, content, system, mentorReview, superAdmin)) { as(anyAdmin); mvc.perform(get("/api/admin/home")).andExpect(status().isOk()); }
        as(member);
        mvc.perform(get("/api/admin/home")).andExpect(status().isForbidden());
        jdbc.update("DELETE FROM community_sanction WHERE id = 'roles-s1'");
        jdbc.update("DELETE FROM mentor_report WHERE id = 'roles-r1'");
    }

    @Test void opsSuspendsMembersButOnlySuperAdminDeletesOrTouchesAdmins() throws Exception {
        as(ops);
        mvc.perform(put("/api/admin/users/" + member.getId()).contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"SUSPENDED\"}")).andExpect(status().isOk());
        assertEquals(UserStatus.SUSPENDED, member.getStatus());
        mvc.perform(put("/api/admin/users/" + member.getId()).contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"ACTIVE\"}")).andExpect(status().isOk());
        mvc.perform(put("/api/admin/users/" + member.getId()).contentType(MediaType.APPLICATION_JSON).content(withPassword("{\"status\":\"DELETED\"}"))).andExpect(status().isForbidden());
        mvc.perform(put("/api/admin/users/" + content.getId()).contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"SUSPENDED\"}")).andExpect(status().isForbidden());
        mvc.perform(post("/api/admin/users/" + content.getId() + "/force-logout")).andExpect(status().isForbidden());
        mvc.perform(post("/api/admin/users").contentType(MediaType.APPLICATION_JSON).content(withPassword("{\"email\":\"new@example.test\",\"nickname\":\"새\",\"password\":\"Strong-pass-1\"}"))).andExpect(status().isForbidden());
        // 예전 화면이 보내던 role 키는 더 받지 않는다(역할은 역할 바꾸기로만)
        as(superAdmin);
        mvc.perform(put("/api/admin/users/" + member.getId()).contentType(MediaType.APPLICATION_JSON).content("{\"role\":\"ADMIN\"}")).andExpect(status().isBadRequest());
        mvc.perform(put("/api/admin/users/" + superAdmin.getId()).contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"SUSPENDED\"}")).andExpect(status().isConflict());
    }

    @Test void superAdminGrantsAdminRolesAndTheAccountIsSignedOut() throws Exception {
        as(superAdmin);
        long versionBefore = member.getAuthVersion();
        mvc.perform(put("/api/admin/users/" + member.getId() + "/roles").contentType(MediaType.APPLICATION_JSON).content(withPassword("{\"roles\":[\"ADMIN_CONTENT\",\"ADMIN_OPS\"]}")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.role").value("ADMIN"))
            .andExpect(jsonPath("$.data.roles[0]").value("ADMIN_CONTENT"))
            .andExpect(jsonPath("$.data.roles[1]").value("ADMIN_OPS"));
        assertEquals(UserRole.ADMIN, member.getRole());
        assertTrue(member.getAuthVersion() > versionBefore);
        verify(tokens, atLeastOnce()).revokeAllActiveByUserId(eq(member.getId()), any());
        var audit = store.all(FeatureStore.SYSTEM, FeatureType.AUDIT).stream().filter(row -> "USER_ROLES".equals(FeatureStore.payload(row).get("action"))).findFirst().orElseThrow();
        assertEquals(Map.of("added", List.of("ADMIN_CONTENT", "ADMIN_OPS"), "removed", List.of()), FeatureStore.payload(audit).get("detail"));

        mvc.perform(put("/api/admin/users/" + member.getId() + "/roles").contentType(MediaType.APPLICATION_JSON).content(withPassword("{\"roles\":[]}")))
            .andExpect(status().isOk()).andExpect(jsonPath("$.data.role").value("USER")).andExpect(jsonPath("$.data.roles.length()").value(0));
        assertEquals(Set.of(), roles.stored(member.getId()));
    }

    @Test void roleChangesFollowTheRules() throws Exception {
        as(ops);
        mvc.perform(put("/api/admin/users/" + member.getId() + "/roles").contentType(MediaType.APPLICATION_JSON).content(withPassword("{\"roles\":[\"ADMIN_OPS\"]}"))).andExpect(status().isForbidden());
        as(superAdmin);
        // 선배·채용 파트너는 S1에서 줄 수 없다(DEC-52)
        mvc.perform(put("/api/admin/users/" + member.getId() + "/roles").contentType(MediaType.APPLICATION_JSON).content(withPassword("{\"roles\":[\"MENTOR\"]}"))).andExpect(status().isBadRequest());
        mvc.perform(put("/api/admin/users/" + member.getId() + "/roles").contentType(MediaType.APPLICATION_JSON).content(withPassword("{\"roles\":[\"OWNER\"]}"))).andExpect(status().isBadRequest());
        // 자기 최고 관리자 역할은 뺄 수 없다
        mvc.perform(put("/api/admin/users/" + superAdmin.getId() + "/roles").contentType(MediaType.APPLICATION_JSON).content(withPassword("{\"roles\":[\"ADMIN_SYSTEM\"]}"))).andExpect(status().isConflict());
        // 다른 최고 관리자를 두고 빼는 것은 된다
        mvc.perform(put("/api/admin/users/" + ops.getId() + "/roles").contentType(MediaType.APPLICATION_JSON).content(withPassword("{\"roles\":[\"SUPER_ADMIN\"]}"))).andExpect(status().isOk());
        mvc.perform(put("/api/admin/users/" + ops.getId() + "/roles").contentType(MediaType.APPLICATION_JSON).content(withPassword("{\"roles\":[\"ADMIN_OPS\"]}"))).andExpect(status().isOk());
    }

    /** 서로를 바꾸는 두 요청이 같은 순서로 잠가야 교착하지 않는다(IMP-053). 교착 자체는 H2가 아니라 MySQL에서 확인한다. */
    @Test void actorAndTargetAreLockedInIdOrderWhicheverWayTheRequestGoes() {
        var other = account("other", UserRole.ADMIN);
        String low = superAdmin.getId().compareTo(other.getId()) < 0 ? superAdmin.getId() : other.getId();
        String high = low.equals(other.getId()) ? superAdmin.getId() : other.getId();
        for (var pair : List.of(List.of(superAdmin, other), List.of(other, superAdmin))) {
            clearInvocations(users);
            as(pair.get(0)); admin.updateUser(pair.get(1).getId(), Map.of("nickname", "바뀜"));
            var order = inOrder(users);
            order.verify(users).findByIdForUpdate(low);
            order.verify(users).findByIdForUpdate(high);
        }
    }

    /** 최고 관리자가 줄지 않는 요청은 자신과 대상만 잠근다. 줄 때만 모두 잠근다(IMP-063 (3)). */
    @Test void onlyRequestsThatDropASuperAdminLockThemAll() {
        var second = account("second", UserRole.ADMIN); var third = account("third", UserRole.ADMIN);
        when(users.findAll()).thenReturn(List.of(superAdmin, ops, content, system, member, second, third));
        as(superAdmin);
        var all = Set.of("SUPER_ADMIN", "ADMIN_OPS");
        for (Runnable keeps : List.<Runnable>of(
                () -> admin.updateUser(member.getId(), Map.of("status", "SUSPENDED")), () -> admin.updateUser(second.getId(), Map.of("nickname", "바뀜")),
                () -> admin.updateUser(second.getId(), Map.of("status", "ACTIVE")), () -> admin.updateRoles(second.getId(), Map.of("roles", all, "currentPassword", PASSWORD)),
                () -> admin.updateRoles(content.getId(), Map.of("roles", List.of(), "currentPassword", PASSWORD)), () -> admin.updateUser(member.getId(), DELETE))) {
            clearInvocations(users);
            keeps.run();
            verify(users, times(2)).findByIdForUpdate(any());
        }
        clearInvocations(users);
        admin.updateUser(second.getId(), Map.of("status", "SUSPENDED"));
        var order = inOrder(users);
        for (String id : new TreeSet<>(List.of(superAdmin.getId(), second.getId(), third.getId()))) order.verify(users).findByIdForUpdate(id);
        verify(users, times(3)).findByIdForUpdate(any());
        // 이미 정지된 최고 관리자의 닉네임만 바꾸는 것은 줄이는 요청이 아니다
        admin.updateUser(second.getId(), Map.of("nickname", "또 바뀜"));
        // 최고 관리자 수가 줄지 않으므로 그대로 받는다(IMP-067 (5))
        assertEquals("또 바뀜", second.getNickname());
        assertEquals(UserStatus.SUSPENDED, second.getStatus());
    }

    /** 닉네임만 바꾸면 상태와 로그인은 그대로다(DEC-420). */
    @Test void nicknameOnlyKeepsTheStatusAndTheLogin() {
        as(superAdmin);
        for (var status : List.of(UserStatus.ACTIVE, UserStatus.SUSPENDED)) {
            member.changeAdminState(UserRole.USER, status);
            long version = member.getAuthVersion();
            admin.updateUser(member.getId(), Map.of("nickname", "새 이름 " + status));
            assertEquals("새 이름 " + status, member.getNickname());
            assertEquals(status, member.getStatus());
            assertEquals(version, member.getAuthVersion());
        }
        verify(tokens, never()).revokeAllActiveByUserId(eq(member.getId()), any());
    }

    /** 삭제한 계정은 최고 관리자가 활성으로만 바꾼다(DEC-420). */
    @Test void aDeletedAccountOnlyGoesBackToActiveBySuperAdmin() {
        as(superAdmin);
        admin.updateUser(member.getId(), DELETE);
        var deletedAt = java.time.LocalDateTime.of(2026, 11, 2, 9, 0);
        org.springframework.test.util.ReflectionTestUtils.setField(member, "deletedAt", deletedAt);
        long version = member.getAuthVersion();
        for (var body : List.<Map<String,Object>>of(DELETE, Map.of("status", "SUSPENDED"), Map.of("nickname", "바뀜"), Map.of("nickname", "바뀜", "status", "ACTIVE")))
            assertEquals(ErrorCode.CONFLICT, assertThrows(ApiException.class, () -> admin.updateUser(member.getId(), body)).errorCode(), body.toString());
        as(ops);
        for (String status : List.of("ACTIVE", "SUSPENDED"))
            assertEquals(ErrorCode.FORBIDDEN, assertThrows(ApiException.class, () -> admin.updateUser(member.getId(), Map.of("status", status))).errorCode(), status);
        assertEquals(List.of(UserStatus.DELETED, deletedAt, version, "member"), List.of(member.getStatus(), member.getDeletedAt(), member.getAuthVersion(), member.getNickname()));

        as(superAdmin);
        admin.updateUser(member.getId(), Map.of("status", "ACTIVE"));
        assertTrue(member.isActive());
        assertNull(member.getDeletedAt());
    }

    /** 되살린 계정은 일반 계정이다. 관리자 역할은 다시 준다(DEC-420). */
    @Test void aRestoredAccountIsAnOrdinaryAccount() {
        var oldAdmin = account("old-admin", UserRole.ADMIN); // 역할 행이 없는 예전 관리자
        roles.replace(content.getId(), EnumSet.of(AccountRole.ADMIN_CONTENT, AccountRole.MENTOR), null);
        as(superAdmin);
        for (var target : List.of(oldAdmin, content)) {
            admin.updateUser(target.getId(), DELETE);
            var row = admin.updateUser(target.getId(), RESTORE);
            assertEquals(List.of("ACTIVE", "USER", List.of()), List.of(row.get("status"), row.get("role"), row.get("roles")));
            assertEquals(UserRole.USER, target.getRole());
            assertEquals(Set.of(), roles.effective(target));
            // 되살리며 뺀 역할은 역할 변경 기록으로 남는다
            var removed = store.all(FeatureStore.SYSTEM, FeatureType.AUDIT).stream().map(FeatureStore::payload)
                    .filter(audit -> "USER_ROLES".equals(audit.get("action")) && target.getId().equals(audit.get("target"))).map(audit -> audit.get("detail")).toList();
            assertEquals(List.of(Map.of("added", List.of(), "removed", List.of(target == oldAdmin ? "SUPER_ADMIN" : "ADMIN_CONTENT"))), removed);
        }
        admin.updateRoles(content.getId(), Map.of("roles", List.of("ADMIN_CONTENT"), "currentPassword", PASSWORD));
        assertEquals(EnumSet.of(AccountRole.ADMIN_CONTENT), roles.effective(content));
    }

    /** 정지는 역할을 지우지 않는다. */
    @Test void liftingASuspensionKeepsTheRoles() {
        as(superAdmin);
        admin.updateUser(content.getId(), Map.of("status", "SUSPENDED"));
        admin.updateUser(content.getId(), RESTORE);
        assertEquals(UserRole.ADMIN, content.getRole());
        assertEquals(EnumSet.of(AccountRole.ADMIN_CONTENT), roles.effective(content));
    }

    /** 탈퇴로 닫힌 계정은 되살리지 않는다. 탈퇴 신청 중인 계정은 신청을 둔 채 되살린다(DEC-420). */
    @Test void anAccountClosedByWithdrawalIsNotRestored() {
        as(superAdmin);
        member.requestWithdrawal();
        admin.updateUser(member.getId(), DELETE);
        admin.updateUser(member.getId(), RESTORE);
        assertEquals(UserStatus.ACTIVE, member.getStatus());
        assertNotNull(member.getWithdrawalRequestedUtc());

        admin.updateUser(member.getId(), DELETE);
        org.springframework.test.util.ReflectionTestUtils.setField(member, "withdrawalRequestedUtc", java.time.Instant.now().minus(java.time.Duration.ofDays(31)));
        assertEquals(ErrorCode.CONFLICT, assertThrows(ApiException.class, () -> admin.updateUser(member.getId(), RESTORE)).errorCode());
        assertEquals(UserStatus.DELETED, member.getStatus());
    }

    /** 탈퇴로 닫힌 계정은 저장된 상태가 무엇이든 활성으로 바꾸지 않는다(DEC-420). */
    @Test void anAccountClosedByWithdrawalIsNotActivatedFromAnyStatus() {
        as(superAdmin);
        for (var status : UserStatus.values()) {
            member.changeAdminState(UserRole.USER, status);
            org.springframework.test.util.ReflectionTestUtils.setField(member, "withdrawalRequestedUtc", java.time.Instant.now().minus(java.time.Duration.ofDays(31)));
            long version = member.getAuthVersion(); int audits = store.all(FeatureStore.SYSTEM, FeatureType.AUDIT).size();
            assertEquals(ErrorCode.CONFLICT, assertThrows(ApiException.class, () -> admin.updateUser(member.getId(), RESTORE), status.name()).errorCode());
            assertEquals(List.of(status, version, audits), List.of(member.getStatus(), member.getAuthVersion(), store.all(FeatureStore.SYSTEM, FeatureType.AUDIT).size()));
        }
    }

    /** 탈퇴로 닫혀도 저장된 상태는 ACTIVE로 남으므로 화면이 구분할 칸을 따로 준다(IMP-063 (2)). */
    @Test void accountsClosedByWithdrawalAreMarkedWithoutChangingTheirStatus() throws Exception {
        as(superAdmin);
        mvc.perform(get("/api/admin/users/" + member.getId())).andExpect(status().isOk()).andExpect(jsonPath("$.data.closed").value(false));
        member.requestWithdrawal();
        mvc.perform(get("/api/admin/users/" + member.getId())).andExpect(jsonPath("$.data.closed").value(false));
        org.springframework.test.util.ReflectionTestUtils.setField(member, "withdrawalRequestedUtc", java.time.Instant.now().minus(java.time.Duration.ofDays(31)));
        mvc.perform(get("/api/admin/users/" + member.getId())).andExpect(jsonPath("$.data.closed").value(true)).andExpect(jsonPath("$.data.status").value("ACTIVE"));
        mvc.perform(get("/api/admin/users").param("q", "member")).andExpect(jsonPath("$.data.items[0].closed").value(true));
        // 상태로 거를 때 ACTIVE는 쓸 수 있는 계정만이다(IMP-067 (4))
        mvc.perform(get("/api/admin/users").param("status", "ACTIVE").param("q", "member")).andExpect(jsonPath("$.data.total").value(0));
    }

    /** 저장소의 쪽 나누기를 흉내 낸다. 거르지 않은 계정 목록은 ID 순서로 한 쪽만 읽는다(IMP-108). */
    private static Page<UserEntity> pageOf(List<UserEntity> all, Pageable request) {
        assertEquals(Sort.by("id"), request.getSort());
        var sorted = all.stream().sorted(Comparator.comparing(UserEntity::getId)).toList();
        return new PageImpl<>(sorted.stream().skip(request.getOffset()).limit(request.getPageSize()).toList(), request, sorted.size());
    }

    /** 저장소가 돌려주는 순서에는 약속이 없다. 쪽을 나눠 읽어도 ID 순서라, 새 계정은 뒤에 붙고 앞 쪽이 밀리지 않는다(IMP-049). */
    @Test void userPagesAreInIdOrder() {
        var reversed = new ArrayList<>(List.of(superAdmin, ops, content, system, member));
        reversed.sort(Comparator.comparing(UserEntity::getId).reversed());
        when(users.findAll()).thenReturn(reversed);
        as(superAdmin);
        var paged = new ArrayList<Object>();
        for (int page = 0; page < 3; page++) admin.users(null, null, null, page, 2).items().forEach(row -> paged.add(row.get("id")));
        assertEquals(reversed.stream().map(UserEntity::getId).sorted().toList(), paged);
    }

    @Test void meListsEffectiveRolesAndOldAdminCountsAsSuperAdmin() {
        var auth = mock(AuthService.class);
        var controller = new AuthController(auth, users, roles, null);
        when(auth.me(superAdmin.getId())).thenReturn(new MeResponse(superAdmin.getId(), superAdmin.getEmail(), superAdmin.getNickname(), "ADMIN", List.of()));
        when(auth.me(content.getId())).thenReturn(new MeResponse(content.getId(), content.getEmail(), content.getNickname(), "ADMIN", List.of()));
        when(auth.me(member.getId())).thenReturn(new MeResponse(member.getId(), member.getEmail(), member.getNickname(), "USER", List.of()));
        as(superAdmin); assertEquals(List.of("SUPER_ADMIN"), controller.me().data().roles());
        as(content); assertEquals(List.of("ADMIN_CONTENT"), controller.me().data().roles());
        as(member); assertEquals(List.of(), controller.me().data().roles());
    }

    /** 처음 관리자(역할 행 없는 ADMIN)는 선배 역할 행이 생겨도 최고 관리자다. */
    @Test void firstAdminKeepsSuperAdminWhenOnlyMentorRowExists() {
        assertEquals(EnumSet.of(AccountRole.MENTOR, AccountRole.SUPER_ADMIN), UserRoleStore.effective(superAdmin, EnumSet.of(AccountRole.MENTOR)));
    }

    @Test void storedAdminRoleIsNotWidened() {
        assertEquals(EnumSet.of(AccountRole.ADMIN_OPS, AccountRole.MENTOR), UserRoleStore.effective(superAdmin, EnumSet.of(AccountRole.ADMIN_OPS, AccountRole.MENTOR)));
    }

    @Test void firstAdminWithMentorRowStillCountsAsTheOtherSuperAdmin() {
        roles.replace(superAdmin.getId(), EnumSet.of(AccountRole.MENTOR), null);
        assertTrue(roles.hasOtherSuperAdmin(content, List.of(content, superAdmin)));
    }

    @Test void demotedMentorAdminHasOnlyMentor() {
        var mentorAdmin = account("mentor-admin", UserRole.ADMIN);
        roles.replace(mentorAdmin.getId(), EnumSet.of(AccountRole.MENTOR), null);
        as(superAdmin);
        admin.updateRoles(mentorAdmin.getId(), Map.of("roles", List.of(), "currentPassword", PASSWORD));
        assertEquals(UserRole.USER, mentorAdmin.getRole());
        assertEquals(EnumSet.of(AccountRole.MENTOR), roles.effective(mentorAdmin));
    }

    @Test void migrationMovesOldAdminsToSuperAdmin() {
        var source = new DriverManagerDataSource("jdbc:h2:mem:roles_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", "");
        var jdbc = new JdbcTemplate(source);
        jdbc.execute("CREATE TABLE users(id VARCHAR(36) PRIMARY KEY, role VARCHAR(20) NOT NULL)");
        jdbc.update("INSERT INTO users(id, role) VALUES ('a1', 'ADMIN'), ('u1', 'USER')");
        new ResourceDatabasePopulator(new ClassPathResource("db/workspace/V14__user_roles.sql")).execute(source);
        assertEquals(List.of(Map.of("USER_ID", "a1", "ROLE", "SUPER_ADMIN")), jdbc.queryForList("SELECT user_id, role FROM user_role"));
    }

    /** 계정 만들기·역할 바꾸기 본문에 요청하는 관리자의 현재 비밀번호를 더한다(DEC-191). */
    private static String withPassword(String json) { return json.substring(0, json.length() - 1) + ",\"currentPassword\":\"" + PASSWORD + "\"}"; }
    private UserEntity account(String name, UserRole role) {
        var account = new UserEntity(name + "-" + UUID.randomUUID() + "@example.test", name, HASH, role, UserStatus.ACTIVE);
        // 저장소가 mock이라 저장 때 채우는 가입 시각을 직접 넣는다(사용자 목록이 가입 날짜로 정렬한다)
        org.springframework.test.util.ReflectionTestUtils.setField(account, "createdAt", java.time.LocalDateTime.of(2026, 11, 1, 9, 0));
        when(users.findById(account.getId())).thenReturn(Optional.of(account));
        return account;
    }
    private void as(UserEntity account) {
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(new AuthUserPrincipal(account.getId(), account.getEmail(), account.getRole().name(), null, null, account.getAuthVersion()), null, List.of()));
    }
}
