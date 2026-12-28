// 선배 인증 신청·내 상태·취소를 서비스와 HTTP 경계에서 H2로 확인한다.
package kr.timebar.diary.mentor;

import kr.timebar.diary.auth.*;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ApiExceptionHandler;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.mentor.MentorApplicationService.Upload;
import kr.timebar.diary.mentor.MentorStore.ApplicationStatus;
import kr.timebar.diary.security.AuthUserPrincipal;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockMultipartHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringJUnitConfig(FeatureTestConfig.class)
class MentorApplicationTest {
    private static final int MIB = 1024 * 1024;
    @Autowired MentorApplicationService applications;
    @Autowired MentorStore mentors;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;
    MockMvc mvc;
    UserEntity account;
    String user;

    @BeforeEach void setup() {
        account = new UserEntity(UUID.randomUUID() + "@test.local", "선배", "hash", UserRole.USER, UserStatus.ACTIVE);
        user = account.getId();
        when(users.findById(user)).thenReturn(Optional.of(account));
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(new AuthUserPrincipal(user, "test@example.test", "USER"), null, List.of()));
        mvc = MockMvcBuilders.standaloneSetup(new MentorController(applications, null)).setControllerAdvice(new ApiExceptionHandler()).build();
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    @Test void applyStoresPendingAndEvidence() throws Exception {
        mvc.perform(get("/api/mentor/me")).andExpect(status().isOk()).andExpect(jsonPath("$.data.state").value("none"));

        mvc.perform(form(file("재직.pdf", pdf(10)), file("명함.PNG", png())).param("company", "  회사  "))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.data.state").value("pending"))
                .andExpect(jsonPath("$.data.pending.createdAt").isString()).andExpect(jsonPath("$.data.approval").doesNotExist());

        var pending = mentors.pending(user).orElseThrow();
        assertEquals("회사", pending.company());
        assertEquals("개발", pending.jobGroup());
        assertEquals("4~6년", pending.yearsBand());
        assertEquals("DOCUMENT", jdbc.queryForObject("SELECT method FROM mentor_application WHERE id = ?", String.class, pending.id()));
        assertEquals(List.of("application/pdf:10", "image/png:8"), jdbc.query("SELECT media_type, size_bytes FROM mentor_evidence WHERE application_id = ? ORDER BY media_type",
                (rs, row) -> rs.getString(1) + ":" + rs.getInt(2), pending.id()));
    }

    @Test void oneBadFileStoresNothing() throws Exception {
        // 잘못된 파일을 맨 뒤에 둔다. 앞의 둘이 멀쩡해도 신청과 증빙이 하나도 남지 않아야 한다
        mvc.perform(form(file("a.pdf", pdf(10)), file("b.png", png()), file("c.pdf", png())).param("company", "회사"))
                .andExpect(status().isBadRequest());
        assertNothingStored();
    }

    @Test void limits() throws Exception {
        var one = List.of(new Upload("a.pdf", pdf(10)));
        invalid(() -> apply("회사", "개발", "4~6년", true, List.of()));
        invalid(() -> apply("회사", "개발", "4~6년", true, null));
        invalid(() -> apply("회사", "개발", "4~6년", true, Collections.nCopies(4, new Upload("a.pdf", pdf(10)))));
        invalid(() -> apply("회사", "개발", "4~6년", true, List.of(new Upload("a.pdf", pdf(5 * MIB + 1)))));
        invalid(() -> apply("회사", "개발", "4~6년", true, List.of(new Upload("a.pdf", pdf(5 * MIB)), new Upload("b.pdf", pdf(5 * MIB)), new Upload("c.pdf", pdf(5)))));
        invalid(() -> apply("회사", "개발", "4~6년", true, List.of(new Upload("a.pdf", new byte[0]))));
        invalid(() -> apply("회사", "개발", "4~6년", true, List.of(new Upload("a".repeat(197) + ".pdf", pdf(10)))));
        invalid(() -> apply("회사", "개발", "4~6년", false, one));
        invalid(() -> apply("회사", "요리", "4~6년", true, one));
        invalid(() -> apply("회사", null, "4~6년", true, one));
        invalid(() -> apply("회사", "개발", "20년", true, one));
        invalid(() -> apply("회사", "개발", null, true, one));
        invalid(() -> apply("가".repeat(81), "개발", "4~6년", true, one));
        invalid(() -> apply("   ", "개발", "4~6년", true, one));
        invalid(() -> apply(null, "개발", "4~6년", true, one));
        assertNothingStored();

        // 파일·필드를 빼거나 크기를 넘긴 요청도 같은 400으로 답한다
        mvc.perform(multipart("/api/mentor/applications").param("company", "회사").param("jobGroup", "개발").param("yearsBand", "4~6년").param("consent", "true"))
                .andExpect(status().isBadRequest());
        mvc.perform(multipart("/api/mentor/applications").file(file("a.pdf", pdf(10))).param("company", "회사").param("jobGroup", "개발").param("yearsBand", "4~6년"))
                .andExpect(status().isBadRequest());
        mvc.perform(form(file("a.pdf", pdf(5 * MIB + 1))).param("company", "회사")).andExpect(status().isBadRequest());
        mvc.perform(form(file("a.pdf", pdf(4 * MIB)), file("b.pdf", pdf(4 * MIB)), file("c.pdf", pdf(2 * MIB + 1))).param("company", "회사"))
                .andExpect(status().isBadRequest());
        assertNothingStored();

        // 서버의 multipart 상한을 넘으면 서비스까지 오지 않고 413이다(MockMvc는 상한을 걸지 않아 예외 처리만 본다)
        var tooLarge = new ApiExceptionHandler().handleUnexpected(new org.springframework.web.multipart.MaxUploadSizeExceededException(11 * MIB));
        assertEquals(413, tooLarge.getStatusCode().value());

        // 경계값은 받는다: 80자, 5 MiB 둘로 합계 10 MiB
        apply("가".repeat(80), "기타", "10년+", true, List.of(new Upload("a.pdf", pdf(5 * MIB)), new Upload("b.pdf", pdf(5 * MIB))));
        assertEquals(2, evidenceCount());
    }

    @Test void companyNameRejectsInvisibleCharacters() {
        var one = List.of(new Upload("a.pdf", pdf(10)));
        // 제어 문자, 폭 없는 문자, 글자 방향 문자, 줄 구분 문자, 보이는 글자가 없는 이름
        assertAll(java.util.stream.Stream.of("회\u0000사", "회사\n", "\u200B", "회\u200B사", "\uFEFF회사", "\u202E사회", "회\u2066사", "회\u2028사", "\u00A0\u202F",
                        // 글자·기호로 분류되지만 화면에는 비어 보이는 것: 한글 채움 문자, 점자 빈칸, 결합 표시, 배정되지 않은 문자
                        "\u3164", "\u115F", "\u1160", "\uFFA0", "\u2800", "\u034F", "\uFE0F", "\u2065", "\u3164 \u2800\u3164")
                .map(company -> () -> invalid(() -> apply(company, "개발", "4~6년", true, one))));
        assertNothingStored();
    }

    @Test void companyNameKeepsVisibleNames() {
        for (String name : List.of("삼성전자", "(주) 우아한 형제들", "A/S Co., Ltd.", "cafe\u0301", "株式会社", "3M", "&", "회사\u3164")) {
            apply(name, "개발", "4~6년", true, List.of(new Upload("a.pdf", pdf(10))));
            assertEquals(name, mentors.pending(user).orElseThrow().company());
            applications.cancel(user);
        }
    }

    @Test void secondPendingIsConflict() throws Exception {
        apply();
        mvc.perform(form(file("a.pdf", pdf(10))).param("company", "회사")).andExpect(status().isConflict());
        assertEquals(1, applicationCount());
        assertEquals(1, evidenceCount());
    }

    @Test void suspendedOrWithdrawingAccountCannotApply() throws Exception {
        account.requestWithdrawal();
        mvc.perform(form(file("a.pdf", pdf(10))).param("company", "회사")).andExpect(status().isForbidden());
        mvc.perform(delete("/api/mentor/applications/pending")).andExpect(status().isForbidden());
        account.cancelWithdrawal();
        account.changeAdminState(UserRole.USER, UserStatus.SUSPENDED);
        mvc.perform(form(file("a.pdf", pdf(10))).param("company", "회사")).andExpect(status().isForbidden());
        mvc.perform(delete("/api/mentor/applications/pending")).andExpect(status().isForbidden());
        assertNothingStored();
    }

    @Test void reapplyKeepsOldApproval() {
        var expires = days(300);
        insert(ApplicationStatus.REJECTED, days(-90), days(-89), null, "승인 전 반려");
        insert(ApplicationStatus.APPROVED, days(-60), days(-59), expires, null);

        var view = apply();

        assertEquals("verified", view.get("state"));
        assertEquals(Map.of("company", "회사", "jobGroup", "개발", "yearsBand", "4~6년", "expiresAt", expires.toString()), view.get("approval"));
        assertNotNull(view.get("pending"));
        assertNull(view.get("rejectReason"), "승인 전의 반려 사유는 보이지 않는다");

        // 그 새 신청이 반려되면 승인은 그대로이고 사유를 함께 준다
        jdbc.update("UPDATE mentor_application SET status = 'REJECTED', decided_at = ?, reject_reason = '흐림' WHERE user_id = ? AND status = 'PENDING'", MentorStore.utc(Instant.now()), user);
        var rejected = applications.mine(user);
        assertEquals("verified", rejected.get("state"));
        assertEquals("흐림", rejected.get("rejectReason"));
        assertNull(rejected.get("pending"));
    }

    @Test void cancelPurgesEvidence() throws Exception {
        mvc.perform(delete("/api/mentor/applications/pending")).andExpect(status().isNotFound());
        apply();
        var id = mentors.pending(user).orElseThrow().id();

        mvc.perform(delete("/api/mentor/applications/pending")).andExpect(status().isNoContent());

        assertEquals(0, evidenceCount());
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM mentor_application WHERE id = ? AND status = 'CANCELLED' AND purged_at IS NOT NULL", Integer.class, id));
        assertEquals("none", applications.mine(user).get("state"));
        mvc.perform(delete("/api/mentor/applications/pending")).andExpect(status().isNotFound());
    }

    @Test void stateFollowsLatestApplication() {
        insert(ApplicationStatus.REJECTED, days(-50), days(-49), null, "서류가 흐려요");
        var rejected = applications.mine(user);
        assertEquals("rejected", rejected.get("state"));
        assertEquals("서류가 흐려요", rejected.get("rejectReason"));

        insert(ApplicationStatus.EXPIRED, days(-40), days(-10), null, null);
        assertEquals(Map.of("state", "timedOut", "rulesAgreed", false), applications.mine(user));

        insert(ApplicationStatus.APPROVED, days(-9), days(-8), days(-1), null);
        assertEquals("expired", applications.mine(user).get("state"));
    }

    @Test void revokedMentorStaysRevokedAfterCancelledReapply() {
        insert(ApplicationStatus.APPROVED, days(-40), days(-39), days(326), null);
        mentors.revokeAll(user, "reviewer", Instant.now());
        assertEquals(Map.of("state", "revoked", "rulesAgreed", false), applications.mine(user));

        assertEquals("pending", apply().get("state"));
        applications.cancel(user);

        assertEquals(Map.of("state", "revoked", "rulesAgreed", false), applications.mine(user));
    }

    @Test void rejectedReapplicationBeforeRevocationStaysRevoked() {
        insert(ApplicationStatus.APPROVED, days(-40), days(-39), days(326), null);
        insert(ApplicationStatus.REJECTED, days(-3), days(-2), null, "옛 반려");

        mentors.revokeAll(user, "reviewer", Instant.now());

        assertEquals(Map.of("state", "revoked", "rulesAgreed", false), applications.mine(user));
    }

    @Test void rejectionAfterRevocationIsRejected() {
        insert(ApplicationStatus.APPROVED, days(-40), days(-39), days(326), null);
        mentors.revokeAll(user, "reviewer", days(-10));
        insert(ApplicationStatus.REJECTED, days(-3), days(-2), null, "새 반려");

        var view = applications.mine(user);

        assertEquals("rejected", view.get("state"));
        assertEquals("새 반려", view.get("rejectReason"));
    }

    private Map<String, Object> apply() { return apply("회사", "개발", "4~6년", true, List.of(new Upload("a.pdf", pdf(10)))); }

    private Map<String, Object> apply(String company, String jobGroup, String yearsBand, boolean consent, List<Upload> files) {
        return applications.apply(user, company, jobGroup, yearsBand, consent, files);
    }

    private static void invalid(org.junit.jupiter.api.function.Executable call) {
        assertEquals(ErrorCode.VALIDATION_FAILED, assertThrows(ApiException.class, call).errorCode());
    }

    private static MockMultipartHttpServletRequestBuilder form(MockMultipartFile... files) {
        var request = multipart("/api/mentor/applications");
        for (var file : files) request.file(file);
        request.param("jobGroup", "개발").param("yearsBand", "4~6년").param("consent", "true");
        return request;
    }

    private static MockMultipartFile file(String name, byte[] bytes) { return new MockMultipartFile("files", name, "application/octet-stream", bytes); }

    private static byte[] pdf(int size) {
        var bytes = new byte[size];
        System.arraycopy("%PDF-".getBytes(), 0, bytes, 0, 5);
        return bytes;
    }

    private static byte[] png() { return new byte[] {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A}; }

    private static Instant days(long days) { return Instant.now().truncatedTo(ChronoUnit.MICROS).plus(days, ChronoUnit.DAYS); }

    private void insert(ApplicationStatus status, Instant createdAt, Instant decidedAt, Instant expiresAt, String rejectReason) {
        jdbc.update("INSERT INTO mentor_application (id, user_id, status, method, company, job_group, years_band, reject_reason, created_at, decided_at, expires_at) VALUES (?, ?, ?, 'DOCUMENT', '회사', '개발', '4~6년', ?, ?, ?, ?)",
                UlidGenerator.newUlid(), user, status.name(), rejectReason, MentorStore.utc(createdAt), MentorStore.utc(decidedAt), MentorStore.utc(expiresAt));
    }

    private int applicationCount() { return jdbc.queryForObject("SELECT COUNT(*) FROM mentor_application WHERE user_id = ?", Integer.class, user); }

    private int evidenceCount() {
        return jdbc.queryForObject("SELECT COUNT(*) FROM mentor_evidence WHERE application_id IN (SELECT id FROM mentor_application WHERE user_id = ?)", Integer.class, user);
    }

    private void assertNothingStored() {
        assertEquals(0, applicationCount());
        assertEquals(0, evidenceCount());
    }
}
