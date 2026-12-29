// 선배 본인 프로필 조회·저장의 공개 조건, 버전 충돌, 입력 검사를 HTTP 경계에서 H2로 확인한다.
package kr.timebar.diary.mentor;

import tools.jackson.databind.ObjectMapper;
import kr.timebar.diary.auth.*;
import kr.timebar.diary.common.ApiExceptionHandler;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.mentor.MentorApplicationService.Upload;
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
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.Duration;
import java.time.Instant;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringJUnitConfig(FeatureTestConfig.class)
class MentorProfileTest {
    @Autowired MentorProfileService profiles;
    @Autowired MentorApplicationService applications;
    @Autowired MentorReviewService reviews;
    @Autowired UserRoleStore roles;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;
    MockMvc mvc;
    UserEntity mentor, reviewer;

    @BeforeEach void setup() {
        for (String table : List.of("mentor_profile", "mentor_evidence", "mentor_application", "user_role", "feature_record")) jdbc.update("DELETE FROM " + table);
        mentor = account(UserRole.USER);
        reviewer = account(UserRole.ADMIN, AccountRole.ADMIN_MENTOR_REVIEW);
        mvc = MockMvcBuilders.standaloneSetup(new MentorController(applications, profiles)).setControllerAdvice(new ApiExceptionHandler()).build();
        as(mentor);
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    @Test void approvedMentorSavesImmediatelyWithSameLogin() throws Exception {
        var login = SecurityContextHolder.getContext().getAuthentication();
        read().andExpect(status().isForbidden());
        long authVersion = mentor.getAuthVersion();
        approve(mentor);
        SecurityContextHolder.getContext().setAuthentication(login);

        read().andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("DRAFT")).andExpect(jsonPath("$.data.version").value(0))
                .andExpect(jsonPath("$.data.topics.length()").value(0))
                .andExpect(jsonPath("$.data.showCompany").value(false)).andExpect(jsonPath("$.data.showEmployment").value(false))
                .andExpect(jsonPath("$.data.badge.company").value("회사")).andExpect(jsonPath("$.data.badge.jobGroup").value("개발"))
                .andExpect(jsonPath("$.data.badge.yearsBand").value("4~6년")).andExpect(jsonPath("$.data.badge.expiresAt").isString());

        var body = body("PUBLIC", 0);
        body.putAll(Map.of("employment", "재직 중", "jobSub", " 백엔드 ", "industry", "금융", "companySize", "100~999",
                "intro", "첫 줄\r\n둘째 줄", "topics", List.of("면접", "법률·세무"), "showCompany", true, "showEmployment", true));
        save(body).andExpect(status().isOk()).andExpect(jsonPath("$.data.version").value(1));

        read().andExpect(jsonPath("$.data.status").value("PUBLIC")).andExpect(jsonPath("$.data.version").value(1))
                .andExpect(jsonPath("$.data.employment").value("재직 중")).andExpect(jsonPath("$.data.jobSub").value("백엔드"))
                .andExpect(jsonPath("$.data.industry").value("금융")).andExpect(jsonPath("$.data.companySize").value("100~999"))
                .andExpect(jsonPath("$.data.intro").value("첫 줄\n둘째 줄"))
                .andExpect(jsonPath("$.data.topics[0]").value("면접")).andExpect(jsonPath("$.data.topics[1]").value("법률·세무"))
                .andExpect(jsonPath("$.data.showCompany").value(true)).andExpect(jsonPath("$.data.showEmployment").value(true));
        assertEquals(authVersion, mentor.getAuthVersion());

        // 저장은 전체를 바꾼다. 보내지 않은 칸은 비운다
        save(body("DRAFT", 1)).andExpect(status().isOk()).andExpect(jsonPath("$.data.version").value(2))
                .andExpect(jsonPath("$.data.intro").isEmpty()).andExpect(jsonPath("$.data.employment").isEmpty())
                .andExpect(jsonPath("$.data.topics.length()").value(0)).andExpect(jsonPath("$.data.showCompany").value(false));
    }

    @Test void cannotPublishWithoutActiveApproval() throws Exception {
        // 승인받은 적이 없으면(신청 전·대기·다른 역할만) 조회도 저장도 못 한다
        var waiting = account(UserRole.USER, AccountRole.ADMIN_OPS);
        apply(waiting);
        as(waiting);
        read().andExpect(status().isForbidden());
        save(body("DRAFT", 0)).andExpect(status().isForbidden());
        save(body("PUBLIC", 0)).andExpect(status().isForbidden());

        var expired = approved();
        expire(expired);
        var revoked = approved();
        as(reviewer);
        reviews.revokeMentor(revoked.getId());
        var leaving = approved();
        leaving.requestWithdrawal();
        var roleless = approved();
        roles.replace(roleless.getId(), EnumSet.of(AccountRole.ADMIN_OPS), "seed");
        var suspended = approved();
        suspended.changeAdminState(UserRole.USER, UserStatus.SUSPENDED);

        for (var account : List.of(expired, revoked, leaving, roleless, suspended)) {
            as(account);
            save(body("PUBLIC", 0)).andExpect(status().isForbidden());
        }
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM mentor_profile", Integer.class));

        // 해제된 사람도 이력이 있어 조회·작성 중 저장은 된다. 배지는 없다
        as(revoked);
        read().andExpect(status().isOk()).andExpect(jsonPath("$.data.badge").doesNotExist());
        save(body("DRAFT", 0)).andExpect(status().isOk());
        as(leaving);
        save(body("RESTING", 0)).andExpect(status().isOk());
    }

    /** 이미 공개 중이어도 인증이 끝난 뒤에는 공개 상태로 다시 저장할 수 없다. */
    @Test void expiredMentorMayRestOrDraft() throws Exception {
        approve(mentor);
        as(mentor);
        save(body("PUBLIC", 0)).andExpect(status().isOk());
        expire(mentor);

        save(body("PUBLIC", 1)).andExpect(status().isForbidden());
        save(body("RESTING", 1)).andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("RESTING"));
        save(body("DRAFT", 2)).andExpect(status().isOk()).andExpect(jsonPath("$.data.badge.company").value("회사"));
    }

    @Test void cannotSetHiddenOrBadgeFields() throws Exception {
        approve(mentor);
        as(mentor);
        save(body("HIDDEN", 0)).andExpect(status().isBadRequest());
        for (String field : List.of("company", "jobGroup", "yearsBand", "expiresAt", "badge", "userId")) {
            var body = body("DRAFT", 0);
            body.put(field, "값");
            save(body).andExpect(status().isBadRequest());
        }
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM mentor_profile", Integer.class));
    }

    @Test void hiddenProfileCannotBeChangedByOwner() throws Exception {
        approve(mentor);
        as(mentor);
        save(body("PUBLIC", 0)).andExpect(status().isOk());
        jdbc.update("UPDATE mentor_profile SET status = 'HIDDEN' WHERE user_id = ?", mentor.getId());

        for (String next : List.of("DRAFT", "PUBLIC", "RESTING")) save(body(next, 1)).andExpect(status().isForbidden());

        read().andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("HIDDEN")).andExpect(jsonPath("$.data.version").value(1));
    }

    @Test void staleVersionIsConflict() throws Exception {
        approve(mentor);
        as(mentor);
        save(body("DRAFT", 1)).andExpect(status().isConflict());
        save(body("DRAFT", 0)).andExpect(status().isOk()).andExpect(jsonPath("$.data.version").value(1));
        save(body("RESTING", 0)).andExpect(status().isConflict());
        save(body("RESTING", 2)).andExpect(status().isConflict());
        save(body("RESTING", 1)).andExpect(status().isOk()).andExpect(jsonPath("$.data.version").value(2));
    }

    @Test void rejectsBadValues() throws Exception {
        approve(mentor);
        as(mentor);
        List<Map.Entry<String, Object>> bad = List.of(
                Map.entry("status", "OPEN"), Map.entry("version", -1), Map.entry("version", "0"),
                Map.entry("employment", "휴직"), Map.entry("employment", 1), Map.entry("companySize", "10"),
                Map.entry("jobSub", "가".repeat(41)), Map.entry("industry", "가".repeat(41)), Map.entry("intro", "가".repeat(1001)),
                Map.entry("jobSub", "첫\n둘"), Map.entry("industry", "금\u200B융"), Map.entry("intro", "소개\u200B"),
                Map.entry("intro", "소개\u2028둘째"), Map.entry("intro", "소개\r둘째"), Map.entry("intro", "\u3164\n\u3164"), Map.entry("jobSub", "\u3164"),
                Map.entry("intro", List.of("소개")),
                Map.entry("intro", "\u3164\t\u3164"), Map.entry("intro", "\u3164\u200D\u3164"), Map.entry("intro", "\u200D"),
                Map.entry("intro", "소개\u200C"), Map.entry("intro", "\u202E소개"), Map.entry("intro", "소개\u0000"),
                Map.entry("jobSub", "백\t엔드"), Map.entry("industry", "금\u200D융"),
                Map.entry("topics", "면접"), Map.entry("topics", List.of("연애")), Map.entry("topics", Collections.singletonList(null)),
                Map.entry("topics", List.of("면접", "면접")), Map.entry("showCompany", "true"), Map.entry("showEmployment", 1));
        for (var entry : bad) {
            var body = body("DRAFT", 0);
            body.put(entry.getKey(), entry.getValue());
            save(body).andExpect(status().isBadRequest());
        }
        for (String missing : List.of("status", "version")) {
            var body = body("DRAFT", 0);
            body.remove(missing);
            save(body).andExpect(status().isBadRequest());
        }
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM mentor_profile", Integer.class));

        var limits = body("DRAFT", 0);
        limits.putAll(Map.of("jobSub", "가".repeat(40), "industry", "  ", "intro", "가".repeat(1000), "employment", "", "companySize", "1000+", "topics", MentorValues.TOPICS));
        save(limits).andExpect(status().isOk()).andExpect(jsonPath("$.data.industry").isEmpty())
                .andExpect(jsonPath("$.data.employment").isEmpty()).andExpect(jsonPath("$.data.topics.length()").value(8));
    }

    @Test void introKeepsTabsAndJoinedEmoji() throws Exception {
        approve(mentor);
        as(mentor);
        String intro = "\uD83D\uDC69\u200D\uD83D\uDCBB 백엔드\t5년\n\uD83D\uDC68\u200D\uD83D\uDC69\u200D\uD83D\uDC67";
        var body = body("DRAFT", 0);
        body.put("intro", intro);
        save(body).andExpect(status().isOk()).andExpect(jsonPath("$.data.intro").value(intro));
    }

    /** 정지 계정은 공개가 아닌 저장도 못 한다. */
    @Test void suspendedAccountCannotSaveDraft() throws Exception {
        approve(mentor);
        mentor.changeAdminState(UserRole.USER, UserStatus.SUSPENDED);
        as(mentor);
        save(body("DRAFT", 0)).andExpect(status().isForbidden());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM mentor_profile", Integer.class));
    }

    private static Map<String, Object> body(String status, long version) {
        var body = new LinkedHashMap<String, Object>(Map.of("status", status, "version", version));
        // 공개 저장에는 소개와 답변 주제가 있어야 한다(DEC-248)
        if (status.equals("PUBLIC")) body.putAll(Map.of("intro", "소개", "topics", List.of("면접")));
        return body;
    }
    private ResultActions read() throws Exception { return mvc.perform(get("/api/mentor/profile")); }
    private ResultActions save(Map<String, Object> body) throws Exception {
        return mvc.perform(put("/api/mentor/profile").contentType(MediaType.APPLICATION_JSON).content(new ObjectMapper().writeValueAsString(body)));
    }

    private UserEntity account(UserRole role, AccountRole... held) {
        var account = new UserEntity(UUID.randomUUID() + "@test.local", "선배", "hash", role, UserStatus.ACTIVE);
        when(users.findById(account.getId())).thenReturn(Optional.of(account));
        if (held.length > 0) roles.replace(account.getId(), EnumSet.copyOf(List.of(held)), "seed");
        return account;
    }

    private void as(UserEntity account) {
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(
                new AuthUserPrincipal(account.getId(), account.getEmail(), account.getRole().name(), null, null, account.getAuthVersion()), null, List.of()));
    }

    private String apply(UserEntity account) {
        applications.apply(account.getId(), "회사", "개발", "4~6년", true, List.of(new Upload("재직.pdf", "%PDF-1.4".getBytes())));
        return jdbc.queryForObject("SELECT id FROM mentor_application WHERE user_id = ? AND status = 'PENDING'", String.class, account.getId());
    }

    /** 실제 심사로 승인한다. 로그인은 심사자의 것으로 남는다. */
    private void approve(UserEntity account) {
        String id = apply(account);
        as(reviewer);
        reviews.decide(id, Map.of("action", "APPROVE", "version", 0));
    }

    private UserEntity approved() {
        var account = account(UserRole.USER);
        approve(account);
        return account;
    }

    private void expire(UserEntity account) {
        jdbc.update("UPDATE mentor_application SET expires_at = ? WHERE user_id = ?", MentorStore.utc(Instant.now().minus(Duration.ofSeconds(1))), account.getId());
    }
}
