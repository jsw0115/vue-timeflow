// 선배 본인의 프로필을 읽고 저장한다. 공개는 지금 선배 자격이 있을 때만 된다.
package kr.timebar.diary.mentor;

import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.feature.FeatureInput;
import kr.timebar.diary.operations.SanctionGate;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.Arrays;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

@Service
public class MentorProfileService {
    private static final Set<String> FIELDS = Set.of("employment", "jobSub", "industry", "companySize", "intro", "topics", "showCompany", "showEmployment", "status", "version");
    private static final Pattern MULTILINE_KEPT = Pattern.compile("[\\n\\t\\x{200D}]");

    private final UserRepository users;
    private final MentorStore mentors;
    private final MentorView authors;
    private final JdbcTemplate jdbc;
    private final SanctionGate gate;

    public MentorProfileService(UserRepository users, MentorStore mentors, MentorView authors, JdbcTemplate jdbc, SanctionGate gate) {
        this.users = users;
        this.mentors = mentors;
        this.authors = authors;
        this.jdbc = jdbc;
        this.gate = gate;
    }

    /** 저장 전에는 DRAFT·version 0이다. 승인받은 적이 없으면 403. */
    @Transactional(readOnly = true)
    public Map<String, Object> get(String userId) {
        requireApprovalHistory(userId);
        return view(userId);
    }

    /**
     * 프로필 전체를 바꾼다. 400(입력)·403(승인 이력 없음·관리자 숨김·자격 없는 공개)·409(다른 version).
     * 해제·정지와 겹쳐 공개되지 않게 계정 행을 먼저 잠근다.
     */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String, Object> save(String userId, Map<String, Object> body) {
        var account = users.findByIdForUpdate(userId).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        if (!account.isActive()) throw new ApiException(ErrorCode.ACCOUNT_DISABLED);
        requireApprovalHistory(userId);
        var stored = jdbc.queryForList("SELECT status FROM mentor_profile WHERE user_id = ?", String.class, userId);
        if (stored.contains("HIDDEN")) throw new ApiException(ErrorCode.FORBIDDEN, "관리자가 숨긴 프로필은 바꿀 수 없어요.");

        FeatureInput.keys(body, FIELDS);
        FeatureInput.choice(body, "status", "DRAFT", "PUBLIC", "RESTING");
        String status = FeatureInput.text(body, "status");
        long version = (long) FeatureInput.number(body, "version", 0, Long.MAX_VALUE, true);
        kr.timebar.diary.common.BlockedWords.check(body.get("intro"), body.get("jobSub"), body.get("industry"));
        Object[] values = {
            option(body, "employment", MentorValues.EMPLOYMENTS), text(body, "jobSub", "직무 소분류", 40, false),
            text(body, "industry", "업종", 40, false), option(body, "companySize", MentorValues.COMPANY_SIZES),
            text(body, "intro", "소개", 1000, true), topics(body.get("topics")),
            flag(body, "showCompany"), flag(body, "showEmployment"), status, MentorStore.utc(Instant.now())
        };
        if (status.equals("PUBLIC") || !sameContent(userId, values)) gate.requireWritable(userId);
        if (status.equals("PUBLIC") && !mentors.active(account, Instant.now()))
            throw new ApiException(ErrorCode.FORBIDDEN, "선배 인증이 유효할 때만 프로필을 공개할 수 있어요.");
        if (status.equals("PUBLIC")) requireContent((String) values[4], (String) values[5]);

        if (stored.isEmpty()) {
            if (version != 0) throw new ApiException(ErrorCode.CONFLICT);
            jdbc.update("INSERT INTO mentor_profile (employment, job_sub, industry, company_size, intro, topics, show_company, show_employment, status, updated_at, version, user_id)"
                + " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)", append(values, userId));
        } else if (jdbc.update("UPDATE mentor_profile SET employment = ?, job_sub = ?, industry = ?, company_size = ?, intro = ?, topics = ?, show_company = ?, show_employment = ?,"
                + " status = ?, updated_at = ?, version = version + 1 WHERE user_id = ? AND version = ?", append(values, userId, version)) == 0) {
            throw new ApiException(ErrorCode.CONFLICT);
        }
        return view(userId);
    }

    /**
     * 남에게 보이는 프로필이 아니면 404다: 공개(PUBLIC)이고 소개·답변 주제가 있으며(DEC-248), 승인(만료 포함)이 있고,
     * 계정이 활성이며 탈퇴 신청 중이 아니고, 차단 관계가 아니다.
     */
    MentorContentService.Reportable visible(String viewer, String asked) {
        // MySQL은 대소문자가 다른 ID도 같은 행으로 읽고 엔티티는 요청한 ID를 갖는다. 저장된 ID만 쓴다
        String userId = users.findStoredId(asked).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        var account = users.findById(userId).filter(found -> found.isActive() && found.getWithdrawalRequestedUtc() == null);
        if (account.isEmpty() || mentors.approval(userId).isEmpty() || jdbc.queryForObject("SELECT COUNT(*) FROM mentor_profile m WHERE m.user_id = ? AND m.status = 'PUBLIC'"
                + " AND m.intro IS NOT NULL AND m.topics IS NOT NULL AND " + MentorContentService.notBlocked("m.user_id"), Integer.class, userId, viewer, viewer) == 0)
            throw new ApiException(ErrorCode.NOT_FOUND);
        return new MentorContentService.Reportable(userId, userId);
    }

    /** 빈 프로필은 공개하지 않는다(DEC-248). */
    private static void requireContent(String intro, String topics) {
        var missing = new java.util.ArrayList<String>();
        if (intro == null) missing.add("소개");
        if (topics == null) missing.add("답변 주제");
        if (!missing.isEmpty()) FeatureInput.fail("프로필을 공개하려면 " + String.join("·", missing) + "가 필요해요.");
    }

    /** 남이 보는 프로필. {@link #visible}이 아니면 404다. 본인 화면의 값(상태·version·공개 설정)은 주지 않는다. */
    @Transactional(readOnly = true)
    public Map<String, Object> publicProfile(String viewer, String asked) {
        String userId = visible(viewer, asked).id();
        var author = authors.author(userId, false, "closed", Instant.now());
        var stored = jdbc.queryForObject("SELECT * FROM mentor_profile WHERE user_id = ?", (rs, row) -> profile(rs), userId);
        var view = new LinkedHashMap<String, Object>();
        for (String key : List.of("userId", "nickname", "badge")) view.put(key, author.get(key));
        for (String key : List.of("intro", "jobSub", "industry", "companySize", "topics")) view.put(key, stored.get(key));
        if (Boolean.TRUE.equals(stored.get("showEmployment")) && stored.get("employment") != null) view.put("employment", stored.get("employment"));
        view.putAll(MentorContentService.activity(jdbc, viewer, userId));
        return view;
    }

    private void requireApprovalHistory(String userId) {
        if (!mentors.everApproved(userId)) throw new ApiException(ErrorCode.FORBIDDEN, "선배 인증을 받은 뒤에 프로필을 쓸 수 있어요.");
    }

    /** 상태만 바꾸는 저장인지 본다. 저장한 적이 없으면 거짓이다. 이용이 제한된 사람은 이런 저장으로 프로필을 내리기만 한다. */
    private boolean sameContent(String userId, Object[] values) {
        return jdbc.query("SELECT employment, job_sub, industry, company_size, intro, topics, show_company, show_employment FROM mentor_profile WHERE user_id = ?",
            (rs, row) -> Arrays.asList(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5), rs.getString(6), rs.getBoolean(7), rs.getBoolean(8)), userId)
            .contains(Arrays.asList(values).subList(0, 8));
    }

    private Map<String, Object> view(String userId) {
        var view = jdbc.query("SELECT * FROM mentor_profile WHERE user_id = ?", (rs, row) -> profile(rs), userId)
            .stream().findFirst().orElseGet(MentorProfileService::unsaved);
        mentors.approval(userId).ifPresent(found -> view.put("badge", found.badge()));
        return view;
    }

    private static Map<String, Object> profile(ResultSet rs) throws SQLException {
        var view = unsaved();
        view.put("employment", rs.getString("employment"));
        view.put("jobSub", rs.getString("job_sub"));
        view.put("industry", rs.getString("industry"));
        view.put("companySize", rs.getString("company_size"));
        view.put("intro", rs.getString("intro"));
        String topics = rs.getString("topics");
        if (topics != null) view.put("topics", List.of(topics.split(",")));
        view.put("showCompany", rs.getBoolean("show_company"));
        view.put("showEmployment", rs.getBoolean("show_employment"));
        view.put("status", rs.getString("status"));
        view.put("version", rs.getLong("version"));
        return view;
    }

    private static Map<String, Object> unsaved() {
        var view = new LinkedHashMap<String, Object>();
        for (String key : List.of("employment", "jobSub", "industry", "companySize", "intro")) view.put(key, null);
        view.put("topics", List.of());
        view.put("showCompany", false);
        view.put("showEmployment", false);
        view.put("status", "DRAFT");
        view.put("version", 0L);
        return view;
    }

    /** 고르는 칸. 비우면 null이다. */
    private static String option(Map<String, Object> body, String key, List<String> allowed) {
        Object value = body.get(key);
        if (value == null || "".equals(value)) return null;
        if (!(value instanceof String chosen) || !allowed.contains(chosen)) { FeatureInput.fail(key + " 값을 확인해주세요."); return null; }
        return chosen;
    }

    /** 직접 쓰는 칸. 회사 이름과 같은 문자를 거절하되 여러 줄 칸은 줄바꿈·탭·U+200D(이모지 잇기)를 남긴다. 비우면 null이다. */
    static String text(Map<String, Object> body, String key, String label, int limit, boolean multiline) {
        Object value = body.get(key);
        if (value == null) return null;
        if (!(value instanceof String raw)) { FeatureInput.fail(key + "는 문자열이어야 합니다."); return null; }
        String text = multiline ? raw.replace("\r\n", "\n") : raw;
        // 남기는 문자는 보이는 글자로 치지 않으므로 빼고 검사한다
        String checked = multiline ? MULTILINE_KEPT.matcher(text).replaceAll("") : text;
        if (MentorApplicationService.HIDDEN.matcher(checked).find()) FeatureInput.fail(label + "에는 보이지 않는 문자를 쓸 수 없어요.");
        text = text.strip();
        if (text.isEmpty()) return null;
        if (MentorApplicationService.BLANK.matcher(checked).matches() || text.codePointCount(0, text.length()) > limit) FeatureInput.fail(label + "에는 보이는 글자를 " + limit + "자까지 써 주세요.");
        return text;
    }

    /** 쉼표로 이어 저장한다(선택지에는 쉼표가 없다). */
    private static String topics(Object value) {
        if (value == null) return null;
        if (!(value instanceof List<?> list) || !list.stream().allMatch(item -> item instanceof String topic && MentorValues.TOPICS.contains(topic))
                || new HashSet<>(list).size() != list.size()) {
            FeatureInput.fail("답변 주제를 확인해주세요.");
            return null;
        }
        return list.isEmpty() ? null : String.join(",", list.stream().map(String.class::cast).toList());
    }

    private static boolean flag(Map<String, Object> body, String key) {
        Object value = body.get(key);
        if (value != null && !(value instanceof Boolean)) FeatureInput.fail(key + "는 boolean이어야 합니다.");
        return Boolean.TRUE.equals(value);
    }

    private static Object[] append(Object[] values, Object... more) {
        var all = java.util.Arrays.copyOf(values, values.length + more.length);
        System.arraycopy(more, 0, all, values.length, more.length);
        return all;
    }
}
