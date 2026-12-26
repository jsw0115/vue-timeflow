// 선배 인증 심사·증빙 내려받기·자격 해제를 서비스와 HTTP 경계에서 H2로 확인한다.
package kr.timebar.diary.mentor;

import kr.timebar.diary.auth.*;
import kr.timebar.diary.common.ApiExceptionHandler;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.mentor.MentorApplicationService.Upload;
import kr.timebar.diary.security.AuthUserPrincipal;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.Instant;
import java.time.ZoneOffset;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringJUnitConfig(FeatureTestConfig.class)
class MentorReviewTest {
    @Autowired MentorReviewService reviews;
    @Autowired MentorApplicationService applications;
    @Autowired MentorStore mentors;
    @Autowired UserRoleStore roles;
    @Autowired FeatureStore store;
    @Autowired UserRepository users;
    @Autowired RefreshTokenRepository tokens;
    @Autowired JdbcTemplate jdbc;
    MockMvc mvc;
    UserEntity applicant, reviewer;

    @BeforeEach void setup() {
        for (String table : List.of("mentor_evidence", "mentor_application", "user_role", "feature_record")) jdbc.update("DELETE FROM " + table);
        applicant = account(UserRole.USER);
        reviewer = account(UserRole.ADMIN, AccountRole.ADMIN_MENTOR_REVIEW);
        as(reviewer);
        mvc = MockMvcBuilders.standaloneSetup(new MentorReviewController(reviews)).setControllerAdvice(new ApiExceptionHandler()).build();
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    @Test void listShowsPendingOldestFirstWithoutContent() throws Exception {
        var later = account(UserRole.USER);
        String first = apply(applicant), second = apply(later);
        jdbc.update("UPDATE mentor_application SET created_at = ? WHERE id = ?", MentorStore.utc(Instant.now().minusSeconds(60)), first);

        mvc.perform(get("/api/admin/mentor/applications")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(2))
                .andExpect(jsonPath("$.data[0].id").value(first)).andExpect(jsonPath("$.data[1].id").value(second))
                .andExpect(jsonPath("$.data[0].userId").value(applicant.getId())).andExpect(jsonPath("$.data[0].nickname").value("선배"))
                .andExpect(jsonPath("$.data[0].company").value("회사")).andExpect(jsonPath("$.data[0].jobGroup").value("개발"))
                .andExpect(jsonPath("$.data[0].yearsBand").value("4~6년")).andExpect(jsonPath("$.data[0].createdAt").isString())
                .andExpect(jsonPath("$.data[0].version").value(0)).andExpect(jsonPath("$.data[0].revokedBefore").value(0))
                .andExpect(jsonPath("$.data[0].files.length()").value(1)).andExpect(jsonPath("$.data[0].files[0].id").isString())
                .andExpect(jsonPath("$.data[0].files[0].name").value("재직.pdf")).andExpect(jsonPath("$.data[0].files[0].sizeBytes").value(8))
                .andExpect(jsonPath("$.data[0].files[0].content").doesNotExist());
    }

    /** 해제 한 번은 승인 행이 몇 개였든 한 번으로 센다. */
    @Test void revokedBeforeCountsRevocations() throws Exception {
        approveNew();
        approveNew();
        reviews.revokeMentor(applicant.getId());
        approveNew();
        reviews.revokeMentor(applicant.getId());
        apply(applicant);

        mvc.perform(get("/api/admin/mentor/applications")).andExpect(jsonPath("$.data[0].revokedBefore").value(2));
    }

    @Test void approveAddsRoleSetsOneYearAndPurges() throws Exception {
        roles.replace(applicant.getId(), EnumSet.of(AccountRole.ADMIN_OPS), "boss");
        long version = applicant.getAuthVersion();
        String id = apply(applicant);

        decide(id, "APPROVE", null, 0).andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("APPROVED"));

        assertEquals(EnumSet.of(AccountRole.ADMIN_OPS, AccountRole.MENTOR), roles.stored(applicant.getId()));
        assertEquals("boss", jdbc.queryForObject("SELECT granted_by FROM user_role WHERE user_id = ? AND role = 'ADMIN_OPS'", String.class, applicant.getId()), "다른 역할은 건드리지 않는다");
        var approval = mentors.approval(applicant.getId()).orElseThrow();
        assertEquals(approval.decidedAt().atOffset(ZoneOffset.UTC).plusYears(1).toInstant(), approval.expiresAt());
        assertEquals(1, approval.version());
        assertEquals(reviewer.getId(), jdbc.queryForObject("SELECT reviewer_id FROM mentor_application WHERE id = ?", String.class, id));
        assertEquals(0, evidence(id));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM mentor_application WHERE id = ? AND purged_at IS NOT NULL", Integer.class, id));
        assertEquals(version, applicant.getAuthVersion(), "승인은 로그인을 끊지 않는다");
        assertEquals(UserRole.USER, applicant.getRole());
        assertTrue(mentors.active(applicant, Instant.now()));
        var notes = notifications(applicant);
        assertEquals(1, notes.size());
        assertEquals("선배", notes.get(0).get("kind"));
        assertEquals("/mentors/me", notes.get(0).get("link"));
        assertEquals(false, notes.get(0).get("read"));
        assertEquals(List.of(audit("MENTOR_APPROVE", id, Map.of("userId", applicant.getId()))), audits("MENTOR_APPROVE"));
    }

    @Test void approveKeepsFirstAdminSuperAdmin() throws Exception {
        var first = account(UserRole.ADMIN);
        String id = apply(first);

        decide(id, "APPROVE", null, 0).andExpect(status().isOk());

        assertEquals(EnumSet.of(AccountRole.MENTOR), roles.stored(first.getId()));
        assertTrue(roles.effective(first).contains(AccountRole.SUPER_ADMIN));
    }

    @Test void rejectNeedsReasonAndPurges() throws Exception {
        String id = apply(applicant);
        for (String reason : Arrays.asList(null, "", "   ", "\u3164", "첫 줄\n둘째 줄", "사유\u0000", "\u202E유사", "회\u200B사", "가".repeat(501))) {
            decide(id, "REJECT", reason, 0).andExpect(status().isBadRequest());
        }
        assertEquals(1, evidence(id));
        assertEquals("PENDING", statusOf(id));

        decide(id, "REJECT", "  " + "가".repeat(500) + "  ", 0).andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("REJECTED"));

        assertEquals("가".repeat(500), jdbc.queryForObject("SELECT reject_reason FROM mentor_application WHERE id = ?", String.class, id));
        assertEquals(0, evidence(id));
        assertEquals(Set.of(), roles.stored(applicant.getId()));
        assertEquals(1, notifications(applicant).size());
        assertEquals(List.of(audit("MENTOR_REJECT", id, Map.of("userId", applicant.getId()))), audits("MENTOR_REJECT"));
    }

    @Test void rejectingReapplicationKeepsOldApproval() throws Exception {
        approveNew();
        var before = mentors.approval(applicant.getId()).orElseThrow();

        decide(apply(applicant), "REJECT", "흐려요", 0).andExpect(status().isOk());

        assertEquals(before, mentors.approval(applicant.getId()).orElseThrow());
        assertTrue(mentors.active(applicant, Instant.now()));
        assertEquals("흐려요", applications.mine(applicant.getId()).get("rejectReason"));
    }

    @Test void malformedDecisionIsRejected() throws Exception {
        String id = apply(applicant);
        for (String body : List.of("{}", "{\"action\":\"HOLD\",\"version\":0}", "{\"action\":\"APPROVE\"}", "{\"action\":\"APPROVE\",\"version\":-1}",
                "{\"action\":\"APPROVE\",\"version\":\"0\"}", "{\"action\":\"APPROVE\",\"version\":0,\"userId\":\"x\"}")) {
            mvc.perform(put("/api/admin/mentor/applications/" + id).contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isBadRequest());
        }
        decide("없는신청", "APPROVE", null, 0).andExpect(status().isNotFound());
        assertEquals("PENDING", statusOf(id));
    }

    @Test void onlyMentorReviewOrSuper() throws Exception {
        String id = apply(applicant), file = fileId(id);
        for (var other : List.of(account(UserRole.USER), account(UserRole.ADMIN, AccountRole.ADMIN_OPS))) {
            as(other);
            for (var request : everyRequest(id, file)) mvc.perform(request).andExpect(status().isForbidden());
        }
        assertEquals("PENDING", statusOf(id));
        assertEquals(1, evidence(id));
        assertEquals(List.of(), audits());

        as(account(UserRole.ADMIN));
        mvc.perform(get("/api/admin/mentor/applications")).andExpect(status().isOk());
        decide(id, "APPROVE", null, 0).andExpect(status().isOk());
    }

    @Test void cannotReviewOwnApplication() throws Exception {
        String id = apply(reviewer);
        decide(id, "APPROVE", null, 0).andExpect(status().isConflict());
        decide(id, "REJECT", "사유", 0).andExpect(status().isConflict());
        assertEquals("PENDING", statusOf(id));
    }

    @Test void staleVersionOrDecidedTwiceIsConflict() throws Exception {
        String id = apply(applicant);
        decide(id, "APPROVE", null, 1).andExpect(status().isConflict());
        assertEquals("PENDING", statusOf(id));
        assertEquals(Set.of(), roles.stored(applicant.getId()));

        decide(id, "APPROVE", null, 0).andExpect(status().isOk());
        decide(id, "APPROVE", null, 1).andExpect(status().isConflict());
        decide(id, "REJECT", "사유", 0).andExpect(status().isConflict());

        assertEquals("APPROVED", statusOf(id));
        assertEquals(1, notifications(applicant).size());

        // 신청자가 취소한 신청도 결정하지 못한다
        String cancelled = apply(applicant);
        applications.cancel(applicant.getId());
        decide(cancelled, "APPROVE", null, 0).andExpect(status().isConflict());
        decide(cancelled, "APPROVE", null, 1).andExpect(status().isConflict());
    }

    @Test void closedOrWithdrawingApplicantCannotBeApproved() throws Exception {
        String id = apply(applicant);
        applicant.requestWithdrawal();
        decide(id, "APPROVE", null, 0).andExpect(status().isConflict());
        applicant.cancelWithdrawal();
        for (var closed : List.of(UserStatus.SUSPENDED, UserStatus.DELETED)) {
            applicant.changeAdminState(UserRole.USER, closed);
            decide(id, "APPROVE", null, 0).andExpect(status().isConflict());
        }
        assertEquals("PENDING", statusOf(id));
        assertEquals(Set.of(), roles.stored(applicant.getId()));
        // 반려는 증빙을 지우는 일이라 막지 않는다
        decide(id, "REJECT", "이용이 중지된 계정", 0).andExpect(status().isOk());
        assertEquals(0, evidence(id));
    }

    @Test void evidenceDownloadIsAttachmentAndAudited() throws Exception {
        String id = apply(applicant), file = fileId(id);

        mvc.perform(get("/api/admin/mentor/applications/" + id + "/evidence/" + file)).andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_OCTET_STREAM_VALUE))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, org.hamcrest.Matchers.startsWith("attachment;")))
                .andExpect(header().string("X-Content-Type-Options", "nosniff")).andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(content().bytes("%PDF-1.4".getBytes()));

        assertEquals(List.of(audit("MENTOR_EVIDENCE_VIEW", id, Map.of("userId", applicant.getId(), "fileId", file))), audits("MENTOR_EVIDENCE_VIEW"));

        // 다른 신청의 파일 ID를 섞으면 주지 않고 기록도 남기지 않는다
        String other = apply(account(UserRole.USER));
        mvc.perform(get("/api/admin/mentor/applications/" + other + "/evidence/" + file)).andExpect(status().isNotFound());
        mvc.perform(get("/api/admin/mentor/applications/" + id + "/evidence/none")).andExpect(status().isNotFound());
        mvc.perform(get("/api/admin/mentor/applications/none/evidence/" + file)).andExpect(status().isNotFound());
        assertEquals(1, audits("MENTOR_EVIDENCE_VIEW").size());
    }

    @Test void revokeRemovesEveryApproval() throws Exception {
        roles.replace(applicant.getId(), EnumSet.of(AccountRole.ADMIN_OPS), "boss");
        long version = applicant.getAuthVersion();
        approveNew();
        approveNew();
        String waiting = apply(applicant);

        mvc.perform(delete("/api/admin/mentor/mentors/" + applicant.getId())).andExpect(status().isNoContent());

        assertFalse(mentors.activeApproval(applicant.getId(), Instant.now()));
        assertTrue(mentors.approval(applicant.getId()).isEmpty());
        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM mentor_application WHERE user_id = ? AND status = 'REVOKED'", Integer.class, applicant.getId()));
        assertEquals(EnumSet.of(AccountRole.ADMIN_OPS), roles.stored(applicant.getId()));
        assertEquals("CANCELLED", statusOf(waiting));
        assertEquals(0, evidence(waiting));
        assertEquals(version, applicant.getAuthVersion(), "해제는 로그인을 끊지 않는다");
        assertEquals(List.of(audit("MENTOR_REVOKE", applicant.getId(), Map.of())), audits("MENTOR_REVOKE"));
    }

    /** 승인이 없으면 404이고 대기 신청은 그대로다. 없는 계정도 404다. */
    @Test void revokeWithoutApprovalChangesNothing() throws Exception {
        String waiting = apply(applicant);

        mvc.perform(delete("/api/admin/mentor/mentors/" + applicant.getId())).andExpect(status().isNotFound());
        mvc.perform(delete("/api/admin/mentor/mentors/none")).andExpect(status().isNotFound());

        assertEquals("PENDING", statusOf(waiting));
        assertEquals(1, evidence(waiting));
        assertEquals(List.of(), audits());
    }

    /** 신고 처리가 부르는 해제. 감사 로그에는 받은 대상만 남고 계정 ID는 남지 않는다(익명 글의 작성자를 드러내지 않게). */
    @Test void revokeForAReportAuditsOnlyTheGivenTarget() throws Exception {
        approveNew();
        jdbc.update("DELETE FROM feature_record WHERE kind = ?", FeatureType.AUDIT.name());

        reviews.revoke(applicant.getId(), "report-1");

        assertTrue(mentors.approval(applicant.getId()).isEmpty());
        assertEquals(List.of(audit("MENTOR_REVOKE", "report-1", Map.of())), audits());
    }

    @Test void mentorListShowsOneRowPerMentorWithTheCurrentApproval() throws Exception {
        approveNew();
        jdbc.update("UPDATE mentor_application SET company = '옛 회사' WHERE user_id = ?", applicant.getId());
        approveNew();
        var current = mentors.approval(applicant.getId()).orElseThrow();

        mvc.perform(get("/api/admin/mentor/mentors")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0].userId").value(applicant.getId())).andExpect(jsonPath("$.data[0].nickname").value("선배"))
                .andExpect(jsonPath("$.data[0].company").value("회사")).andExpect(jsonPath("$.data[0].expiresAt").value(current.expiresAt().toString()))
                .andExpect(jsonPath("$.data[0].reportCount").value(0));

        reviews.revokeMentor(applicant.getId());
        mvc.perform(get("/api/admin/mentor/mentors")).andExpect(jsonPath("$.data.length()").value(0));
    }

    /** 계정 버전이 올랐거나(강제 로그아웃·역할 변경) 로그아웃한 토큰은 아무것도 읽어 가거나 바꾸지 못한다(DEC-193). */
    @Test void staleAdminTokenIsRejected() throws Exception {
        approveNew();
        String approved = applicant.getId(), id = apply(applicant), file = fileId(id);
        var before = audits();
        when(tokens.existsLiveFamily(reviewer.getId(), "logged-out")).thenReturn(false);
        for (var principal : List.of(principal(reviewer, null, reviewer.getAuthVersion() - 1), principal(reviewer, "logged-out", reviewer.getAuthVersion()))) {
            as(principal);
            decide(id, "APPROVE", null, 0).andExpect(status().isUnauthorized());
            decide(id, "REJECT", "사유", 0).andExpect(status().isUnauthorized());
            mvc.perform(delete("/api/admin/mentor/mentors/" + approved)).andExpect(status().isUnauthorized());
            mvc.perform(get("/api/admin/mentor/applications/" + id + "/evidence/" + file)).andExpect(status().isUnauthorized());
        }
        assertEquals("PENDING", statusOf(id));
        assertEquals(1, evidence(id));
        assertTrue(mentors.activeApproval(approved, Instant.now()));
        assertEquals(before, audits());

        when(tokens.existsLiveFamily(reviewer.getId(), "live")).thenReturn(true);
        as(principal(reviewer, "live", reviewer.getAuthVersion()));
        decide(id, "APPROVE", null, 0).andExpect(status().isOk());
    }

    private List<MockHttpServletRequestBuilder> everyRequest(String application, String file) {
        return List.of(get("/api/admin/mentor/applications"), get("/api/admin/mentor/mentors"),
                get("/api/admin/mentor/applications/" + application + "/evidence/" + file),
                put("/api/admin/mentor/applications/" + application).contentType(MediaType.APPLICATION_JSON).content("{\"action\":\"APPROVE\",\"version\":0}"),
                delete("/api/admin/mentor/mentors/" + applicant.getId()));
    }

    private UserEntity account(UserRole role, AccountRole... held) {
        var account = new UserEntity(UUID.randomUUID() + "@test.local", "선배", "hash", role, UserStatus.ACTIVE);
        when(users.findById(account.getId())).thenReturn(Optional.of(account));
        if (held.length > 0) roles.replace(account.getId(), EnumSet.copyOf(List.of(held)), "seed");
        return account;
    }

    private void as(UserEntity account) { as(principal(account, null, account.getAuthVersion())); }
    private static void as(AuthUserPrincipal principal) {
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(principal, null, List.of()));
    }
    private static AuthUserPrincipal principal(UserEntity account, String sid, long authVersion) {
        return new AuthUserPrincipal(account.getId(), "test@example.test", "ADMIN", null, sid, authVersion);
    }

    private String apply(UserEntity account) {
        applications.apply(account.getId(), "회사", "개발", "4~6년", true, List.of(new Upload("재직.pdf", "%PDF-1.4".getBytes())));
        return mentors.pending(account.getId()).orElseThrow().id();
    }

    private void approveNew() throws Exception { decide(apply(applicant), "APPROVE", null, 0).andExpect(status().isOk()); }

    private ResultActions decide(String id, String action, String reason, long version) throws Exception {
        var body = new LinkedHashMap<String, Object>(Map.of("action", action, "version", version));
        if (reason != null) body.put("reason", reason);
        return mvc.perform(put("/api/admin/mentor/applications/" + id).contentType(MediaType.APPLICATION_JSON)
                .content(new com.fasterxml.jackson.databind.ObjectMapper().writeValueAsString(body)));
    }

    private String statusOf(String application) { return jdbc.queryForObject("SELECT status FROM mentor_application WHERE id = ?", String.class, application); }
    private int evidence(String application) { return jdbc.queryForObject("SELECT COUNT(*) FROM mentor_evidence WHERE application_id = ?", Integer.class, application); }
    private String fileId(String application) { return jdbc.queryForObject("SELECT id FROM mentor_evidence WHERE application_id = ?", String.class, application); }

    private List<Map<String, Object>> notifications(UserEntity account) {
        return store.all(account.getId(), FeatureType.NOTIFICATION).stream().map(FeatureStore::payload).toList();
    }

    private Map<String, Object> audit(String action, String target, Map<String, Object> detail) {
        return Map.of("action", action, "target", target, "actor", SecurityContextHolder.getContext().getAuthentication().getPrincipal() instanceof AuthUserPrincipal me ? me.userId() : "", "detail", detail);
    }
    private List<Map<String, Object>> audits() { return store.all(FeatureStore.SYSTEM, FeatureType.AUDIT).stream().map(FeatureStore::payload).toList(); }
    private List<Map<String, Object>> audits(String action) { return audits().stream().filter(row -> action.equals(row.get("action"))).toList(); }
}
