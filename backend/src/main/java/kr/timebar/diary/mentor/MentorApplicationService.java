// 선배 인증 신청을 받고, 내 인증 상태를 돌려주고, 대기 신청을 취소한다.
package kr.timebar.diary.mentor;

import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.feature.FeatureInput;
import kr.timebar.diary.mentor.MentorStore.Application;
import kr.timebar.diary.mentor.MentorStore.ApplicationStatus;
import kr.timebar.diary.work.PortfolioAttachmentService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

@Service
public class MentorApplicationService {
    static final int MAX_FILES = 3, MAX_BYTES = 5 * 1024 * 1024, MAX_TOTAL_BYTES = 10 * 1024 * 1024, COMPANY_LIMIT = 80;

    private static final Pattern HIDDEN = Pattern.compile("[" + PortfolioAttachmentService.HIDDEN_CHARS + "]");

    /** 보이는 글자가 없는 이름: strip이 남기는 공백(U+00A0 등), 결합 표시, 배정되지 않은 문자, 비어 보이는 한글 채움 문자·점자 빈칸뿐인 것. */
    private static final Pattern BLANK = Pattern.compile("[\\p{Zs}\\p{M}\\p{Cn}\\u115F\\u1160\\u3164\\uFFA0\\u2800]*");

    /** 올린 증빙 파일 하나. 이름은 받은 그대로다. */
    record Upload(String name, byte[] bytes) { }

    private record Evidence(String name, String mediaType, byte[] bytes) { }

    private final UserRepository users;
    private final MentorStore mentors;
    private final JdbcTemplate jdbc;

    public MentorApplicationService(UserRepository users, MentorStore mentors, JdbcTemplate jdbc) {
        this.users = users;
        this.mentors = mentors;
        this.jdbc = jdbc;
    }

    /** 파일과 값을 모두 검사한 뒤 저장한다. 400(입력·파일)·403(정지·탈퇴 신청 계정)·409(대기 신청이 이미 있음). */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String, Object> apply(String userId, String company, String jobGroup, String yearsBand, boolean consent, List<Upload> files) {
        lockActive(userId);
        if (mentors.pending(userId).isPresent()) throw new ApiException(ErrorCode.CONFLICT, "심사 중인 신청이 있어요. 바꾸려면 먼저 취소해 주세요.");
        if (company != null && HIDDEN.matcher(company).find()) FeatureInput.fail("회사 이름에는 보이지 않는 문자를 쓸 수 없어요.");
        String name = company == null ? "" : company.strip();
        if (BLANK.matcher(name).matches() || name.length() > COMPANY_LIMIT) FeatureInput.fail("회사 이름은 1~80자로 써 주세요.");
        if (jobGroup == null || !MentorValues.JOB_GROUPS.contains(jobGroup)) FeatureInput.fail("직무를 골라 주세요.");
        if (yearsBand == null || !MentorValues.YEARS_BANDS.contains(yearsBand)) FeatureInput.fail("연차를 골라 주세요.");
        if (!consent) FeatureInput.fail("증빙 파일 수집·이용에 동의해 주세요.");
        var evidence = check(files);

        String id = UlidGenerator.newUlid();
        jdbc.update("INSERT INTO mentor_application (id, user_id, status, method, company, job_group, years_band, created_at) VALUES (?, ?, 'PENDING', 'DOCUMENT', ?, ?, ?, ?)",
            id, userId, name, jobGroup, yearsBand, MentorStore.utc(Instant.now()));
        for (var file : evidence)
            jdbc.update("INSERT INTO mentor_evidence (id, application_id, name, media_type, size_bytes, content) VALUES (?, ?, ?, ?, ?, ?)",
                UlidGenerator.newUlid(), id, file.name(), file.mediaType(), file.bytes().length, file.bytes());
        return mine(userId);
    }

    /**
     * 승인이 있으면 verified·expired(대기 신청은 pending에 함께). 없으면 취소를 뺀 마지막 신청을 따르되,
     * 그 신청의 결정(대기 중이면 신청)이 마지막 해제보다 뒤가 아니면 revoked다.
     */
    @Transactional(readOnly = true)
    public Map<String, Object> mine(String userId) {
        var approval = mentors.approval(userId);
        var latest = mentors.latest(userId);
        var view = new LinkedHashMap<String, Object>();
        Application rejected = latest.filter(found -> found.status() == ApplicationStatus.REJECTED).orElse(null);
        if (approval.isPresent()) {
            var current = approval.get();
            view.put("state", mentors.activeApproval(userId, Instant.now()) ? "verified" : "expired");
            view.put("approval", Map.of("company", current.company(), "jobGroup", current.jobGroup(), "yearsBand", current.yearsBand(), "expiresAt", current.expiresAt().toString()));
            if (rejected != null && !rejected.decidedAt().isAfter(current.decidedAt())) rejected = null;
        } else {
            var revokedAt = mentors.lastRevokedAt(userId);
            boolean revoked = revokedAt.isPresent() && latest.map(found -> !decidedOrCreated(found).isAfter(revokedAt.get())).orElse(true);
            if (revoked) rejected = null;
            view.put("state", revoked ? "revoked" : latest.map(found -> switch (found.status()) {
                case PENDING -> "pending";
                case REJECTED -> "rejected";
                case EXPIRED -> "timedOut";
                case REVOKED -> "revoked";
                case APPROVED, CANCELLED -> throw new IllegalStateException("승인·취소 신청은 여기에 오지 않는다");
            }).orElse("none"));
        }
        if (rejected != null && rejected.rejectReason() != null) view.put("rejectReason", rejected.rejectReason());
        mentors.pending(userId).ifPresent(found -> view.put("pending", Map.of("createdAt", found.createdAt().toString())));
        return view;
    }

    /** 대기 신청을 취소하고 증빙을 지운다. 대기 신청이 없으면 404. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void cancel(String userId) {
        lockActive(userId);
        if (mentors.pending(userId).isEmpty()) throw new ApiException(ErrorCode.NOT_FOUND);
        mentors.cancelPending(userId, Instant.now());
    }

    /** 신청 행을 읽기 전에 계정 행을 잠근다(정지·탈퇴 신청과 겹쳐도 증빙이 남지 않게). */
    private void lockActive(String userId) {
        var account = users.findByIdForUpdate(userId).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        if (!account.isActive()) throw new ApiException(ErrorCode.ACCOUNT_DISABLED);
        if (account.getWithdrawalRequestedUtc() != null) throw new ApiException(ErrorCode.FORBIDDEN, "탈퇴를 신청한 계정은 선배 인증을 바꿀 수 없어요.");
    }

    private static List<Evidence> check(List<Upload> files) {
        if (files == null || files.isEmpty() || files.size() > MAX_FILES) FeatureInput.fail("증빙 파일은 1~3개를 올려 주세요.");
        var checked = new ArrayList<Evidence>();
        long total = 0;
        for (var file : files) {
            int size = file.bytes().length;
            if (size < 1 || size > MAX_BYTES) FeatureInput.fail("증빙 파일 한 개는 1바이트~5 MiB까지 올릴 수 있어요.");
            total += size;
            String name = PortfolioAttachmentService.cleanName(file.name());
            checked.add(new Evidence(name, PortfolioAttachmentService.mediaType(name, file.bytes()), file.bytes()));
        }
        if (total > MAX_TOTAL_BYTES) FeatureInput.fail("증빙 파일은 합계 10 MiB까지 올릴 수 있어요.");
        return checked;
    }

    private static Instant decidedOrCreated(Application application) {
        return application.decidedAt() != null ? application.decidedAt() : application.createdAt();
    }
}
