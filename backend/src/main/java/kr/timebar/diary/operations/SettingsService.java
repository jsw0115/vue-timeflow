// 개인 설정과 프로필·비밀번호·데이터 내보내기를 서버 계정에 연결한다.
package kr.timebar.diary.operations;

import kr.timebar.diary.auth.*;
import kr.timebar.diary.auth.dto.TokenPairResponse;
import kr.timebar.diary.common.*;
import kr.timebar.diary.feature.*;
import kr.timebar.diary.mentor.MentorExport;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import java.time.*;
import java.util.*;

@Service
@Transactional
public class SettingsService {
    /** 표시 언어(PR-32). 기본은 한국어(DESIGN.md Voice and microcopy). */
    public static final List<String> LOCALES = List.of("ko", "en");
    public static final Set<String> SECTIONS = Set.of("general", "categories", "notifications", "share-visibility", "theme-sticker", "appearance", "mode-profiles", "form-style", "dashboard", "stats-portlets", "automation", "ai", "work-privacy", "security", "widgets", "integrations", "career", "start");
    /** 커리어 목표(docs/design 03 §5). 첫 화면 위젯 순서만 바꾸고 권한·공개 범위는 바꾸지 않는다. */
    public static final Set<String> CAREER_GOALS = Set.of("job-seeker", "job-changer", "employee", "project-member");
    /** 사용자 유형(설계 18, DEC-53). 커리어 목표 4개와 기록·시간관리(records). */
    public static final Set<String> PERSONAS = Set.of("job-seeker", "job-changer", "employee", "project-member", "records");
    /** 내 메뉴는 화면 경로 목록이다. 한도는 화면(features/nav/favorites.mjs MAX_FAVORITES)과 같다. */
    public static final int MAX_MENU = 10;
    /** 카테고리(FD-72). 색은 화면의 분류색 6종 이름이다. 이름 길이는 가장 좁은 분류 칸(할 일·루틴의 cat_name 60)에 맞춘다. */
    public static final List<String> CATEGORY_COLORS = List.of("slate", "sage", "ochre", "rose", "violet", "teal");
    public static final int MAX_CATEGORIES = 30, MAX_CATEGORY_NAME = 60, MAX_SUBCATEGORIES = 20;
    /** PATCH로 하나씩 바꿀 수 있는 프로필 항목(DEC-340). */
    private static final Set<String> PROFILE_FIELDS = Set.of("nickname", "timeZone", "dayStartHour");
    /** 내려받기에 넣는 칸(관리자 운영 설계 6-7). 신고한 상대, 신고한 글과 메시지, 처리한 사람은 넣지 않는다. */
    private static final Set<String> MY_REPORT = Set.of("id", "reason", "createdAt", "communityId", "postId", "commentId", "roomId", "messageId", "decision");
    /** 내 문의에 담는 칸. 내려받기와 내 문의 API가 함께 쓴다. */
    static final Set<String> MY_TICKET = Set.of("id", "version", "title", "body", "category", "screen", "appVersion", "platform", "viewport", "userAgent", "status", "stage", "reply", "answeredAt", "createdAt", "updatedAt");
    private static final Set<String> MY_POST = Set.of("id", "communityId", "postId", "title", "body", "createdAt");
    private final FeatureStore store;
    private final UserRepository users;
    private final PasswordEncoder encoder;
    private final PasswordPolicy passwords;
    private final RefreshTokenRepository tokens;
    private final LoginThrottleRepository throttles;
    private final AuthService auth;
    private final LoginSessionStore logins;
    private final TwoFactorCodes codes;
    private final MentorExport mentor;
    private final SanctionGate sanctions;
    public SettingsService(FeatureStore store, UserRepository users, PasswordEncoder encoder, PasswordPolicy passwords, RefreshTokenRepository tokens, LoginThrottleRepository throttles, AuthService auth, LoginSessionStore logins, TwoFactorCodes codes, MentorExport mentor, SanctionGate sanctions) {
        this.store = store; this.users = users; this.encoder = encoder; this.passwords = passwords; this.tokens = tokens; this.throttles = throttles; this.auth = auth; this.logins = logins; this.codes = codes; this.mentor = mentor; this.sanctions = sanctions;
    }
    public Map<String,Object> get(String user, String section) {
        section(section);
        return store.optional(user, FeatureType.SETTING, section).orElse(Map.of("id", section, "version", 0, "value", Map.of()));
    }
    public Map<String,Object> save(String user, String section, Map<String,Object> body) {
        section(section); var data = FeatureInput.validate(FeatureType.SETTING, body);
        if (!(data.get("value") instanceof Map<?,?>) && !(data.get("value") instanceof List<?>)) FeatureInput.fail("value는 설정 객체 또는 배열이어야 합니다.");
        if (section.equals("security") && data.get("value") instanceof Map<?,?> value && Boolean.TRUE.equals(value.get("twoFactor"))) throw new ApiException(ErrorCode.SERVICE_UNAVAILABLE, "2단계 인증 제공자를 설정해야 합니다.");
        if (section.equals("work-privacy") && data.get("value") instanceof Map<?,?> value && value.containsKey("portfolioVisibility") && !("private".equals(value.get("portfolioVisibility")) || "link".equals(value.get("portfolioVisibility")))) FeatureInput.fail("포트폴리오 공개 설정은 private/link입니다. 링크는 별도 발급이 필요합니다.");
        if (section.equals("career") && data.get("value") instanceof Map<?,?> value && value.get("goal") != null && !CAREER_GOALS.contains(value.get("goal"))) FeatureInput.fail("커리어 목표 값을 확인해주세요.");
        if (section.equals("start")) validateStart(data.get("value"));
        if (section.equals("dashboard")) validateDashboard(data.get("value"));
        if (section.equals("categories")) validateCategories(data.get("value"));
        if (section.equals("automation")) validateAutomation(data.get("value"));
        // 표시 언어(PR-32 1단계). 화면 문구만 바꾸고 저장된 기록은 바꾸지 않는다
        if (section.equals("general") && data.get("value") instanceof Map<?,?> value && value.get("locale") != null && !LOCALES.contains(value.get("locale"))) FeatureInput.fail("표시 언어는 ko 또는 en입니다.");
        // 랭킹 참여(PR-19 UF-136). false면 다른 회원의 챌린지 랭킹 응답에서 빠진다(ChallengeService.ranking)
        if (section.equals("share-visibility") && data.get("value") instanceof Map<?,?> value && value.containsKey("rankingVisible") && !(value.get("rankingVisible") instanceof Boolean)) FeatureInput.fail("랭킹 참여 값은 true 또는 false입니다.");
        // 마감 알림 시점(Q-32). 서버 DueReminders가 같은 허용값으로 읽는다
        if (section.equals("notifications") && data.get("value") instanceof Map<?,?> value) {
            if (value.containsKey("dueReminders") && !(value.get("dueReminders") instanceof Boolean)) FeatureInput.fail("마감 알림 켜기 값은 true 또는 false입니다.");
            if (value.containsKey("routineReminders") && !(value.get("routineReminders") instanceof Boolean)) FeatureInput.fail("루틴 알림 켜기 값은 true 또는 false입니다.");
            if (value.containsKey("dueLeadMinutes") && !(value.get("dueLeadMinutes") instanceof Number n && n.doubleValue() == n.intValue() && kr.timebar.diary.records.DueReminders.LEAD_MINUTES.contains(n.intValue()))) FeatureInput.fail("할 일 마감 알림 시점은 0·10·30·60·180·1440분 전 중 하나입니다.");
            if (value.containsKey("applicationLeadDays") && !(value.get("applicationLeadDays") instanceof Number n && n.doubleValue() == n.intValue() && kr.timebar.diary.records.DueReminders.LEAD_DAYS.contains(n.intValue()))) FeatureInput.fail("지원 일정 알림 시점은 0·1·3·7일 전 중 하나입니다.");
        }
        if (store.optional(user, FeatureType.SETTING, section).isEmpty()) return store.create(user, FeatureType.SETTING, section, data);
        // 카테고리는 목록 전체를 바꾸므로, 다른 곳에서 먼저 처음 저장했으면 version 없는 저장은 400이 아니라 충돌이다
        return store.replace(user, FeatureType.SETTING, section, section.equals("categories") ? FeatureInput.existingVersion(body) : FeatureInput.version(body), data);
    }
    /**
     * 사용자 유형과 내 메뉴(설계 18, DEC-53~57). persona는 다섯 유형 중 하나 또는 null, menu는 화면 경로 목록(최대 10개), expandAll은 '모든 메뉴 항상 펼치기'다.
     * 메뉴 경로는 화면이 정하는 값이라 형식과 길이만 확인한다. 서버는 이 값으로 권한을 정하지 않는다.
     */
    private static void validateStart(Object raw) {
        if (!(raw instanceof Map<?,?> value)) { FeatureInput.fail("사용자 유형 설정은 객체여야 합니다."); return; }
        for (Object key : value.keySet()) if (!Set.of("persona", "menu", "expandAll").contains(key)) FeatureInput.fail("알 수 없는 시작 구성 항목입니다.");
        if (value.get("persona") != null && !PERSONAS.contains(value.get("persona"))) FeatureInput.fail("사용자 유형 값을 확인해주세요.");
        if (value.containsKey("expandAll") && !(value.get("expandAll") instanceof Boolean)) FeatureInput.fail("모든 메뉴 펼치기 값은 true 또는 false입니다.");
        if (value.containsKey("menu")) {
            if (!(value.get("menu") instanceof List<?> menu) || menu.size() > MAX_MENU) { FeatureInput.fail("내 메뉴는 " + MAX_MENU + "개까지입니다."); return; }
            for (Object path : menu) if (!(path instanceof String text) || !text.matches("/[a-z0-9/-]{0,60}")) FeatureInput.fail("내 메뉴 경로를 확인해주세요.");
        }
    }
    /** 홈 위젯 배치(설계 18). layout은 {id, size, visible} 목록이다. */
    private static void validateDashboard(Object raw) {
        if (!(raw instanceof Map<?,?> value)) { FeatureInput.fail("홈 위젯 설정은 객체여야 합니다."); return; }
        if (!(value.get("layout") instanceof List<?> layout) || layout.size() > 30) { FeatureInput.fail("홈 위젯 배치는 30개까지의 목록이어야 합니다."); return; }
        for (Object entry : layout) {
            if (!(entry instanceof Map<?,?> widget) || !(widget.get("id") instanceof String id) || !id.matches("[A-Za-z0-9]{1,40}")
                || !(widget.get("size") instanceof String size && Set.of("sm", "md", "lg").contains(size)) || !(widget.get("visible") instanceof Boolean)) FeatureInput.fail("홈 위젯 값을 확인해주세요.");
        }
    }
    /** 카테고리 목록(FD-72). value는 {items:[{id,label,color,subs}]}다. 기록은 분류를 이름으로 저장하므로 이름은 겹칠 수 없다. */
    private static void validateCategories(Object raw) {
        if (!(raw instanceof Map<?,?> value) || !value.keySet().equals(Set.of("items")) || !(value.get("items") instanceof List<?> items) || items.size() > MAX_CATEGORIES) {
            FeatureInput.fail("카테고리는 " + MAX_CATEGORIES + "개까지의 items 목록이어야 합니다."); return;
        }
        Set<String> ids = new HashSet<>(), labels = new HashSet<>();
        for (Object entry : items) {
            if (!(entry instanceof Map<?,?> item) || !Set.of("id", "label", "color", "subs").containsAll(item.keySet())) { FeatureInput.fail("알 수 없는 카테고리 항목입니다."); return; }
            if (!(item.get("id") instanceof String id) || !id.matches("[A-Za-z0-9-]{1,40}") || !ids.add(id)) FeatureInput.fail("카테고리 id를 확인해주세요.");
            if (!(item.get("label") instanceof String label) || !categoryName(label) || !labels.add(label)) FeatureInput.fail("카테고리 이름은 겹치지 않는 " + MAX_CATEGORY_NAME + "자 이하여야 합니다.");
            if (!(item.get("color") instanceof String color) || !CATEGORY_COLORS.contains(color)) FeatureInput.fail("카테고리 색을 확인해주세요.");
            if (!(item.get("subs") instanceof List<?> subs) || subs.size() > MAX_SUBCATEGORIES || !subs.stream().allMatch(SettingsService::categoryName) || new HashSet<>(subs).size() != subs.size()) {
                FeatureInput.fail("하위 카테고리는 겹치지 않는 " + MAX_CATEGORY_NAME + "자 이하 이름 " + MAX_SUBCATEGORIES + "개까지입니다.");
            }
        }
    }
    /** 자동화 규칙 넷의 켜기 값과 루틴 연속 놓침 횟수(DEC-262). 없는 키는 꺼짐과 기본 횟수를 뜻한다. */
    private static void validateAutomation(Object raw) {
        var value = FeatureInput.object(raw);
        FeatureInput.keys(value, Set.of("routineStreakAlert", "routineStreakDays", "overdueTaskAlert", "eventReviewAlert", "memoTodoAlert"));
        value.forEach((key, entry) -> { if (!key.equals("routineStreakDays") && !(entry instanceof Boolean)) FeatureInput.fail("자동화 규칙 켜기 값은 true 또는 false입니다."); });
        if (value.containsKey("routineStreakDays")) FeatureInput.number(value, "routineStreakDays", 1, 14, true);
    }
    private static boolean categoryName(Object raw) {
        return raw instanceof String text && !text.isEmpty() && text.length() <= MAX_CATEGORY_NAME && text.equals(text.strip());
    }
    public Map<String,Object> profile(String user) {
        UserEntity account = account(user);
        var extra = store.optional(user, FeatureType.SETTING, "profile").map(row -> row.get("value")).orElse(Map.of());
        return Map.of("id", account.getId(), "nickname", account.getNickname(), "email", account.getEmail(), "timeZone", account.getTimeZone(), "extra", extra);
    }
    public Map<String,Object> profile(String user, Map<String,Object> body) {
        // mode(하루 모드 J·P·B)는 없앴다(설계 12 DEC-01). 이미 배포된 예전 앱이 보내도 실패하지 않게 키는 받되 검사·저장하지 않는다
        FeatureInput.keys(body, Set.of("nickname", "timeZone", "intro", "mode", "dayStartHour"));
        String nickname = checkedNickname(body);
        UserEntity account = locked(user);
        String zone = FeatureInput.text(body, "timeZone");
        if (zone.isEmpty()) zone = account.getTimeZone();
        checkZone(zone);
        if (body.get("intro") != null) FeatureInput.requiredText(body, "intro");
        if (body.get("dayStartHour") != null) checkStartHour(body);
        account.changeProfile(nickname); account.changeTimeZone(zone);
        Map<String,Object> extra = new LinkedHashMap<>();
        for (String key : List.of("intro", "dayStartHour")) if (body.containsKey(key)) extra.put(key, body.get(key));
        saveExtra(user, store.optional(user, FeatureType.SETTING, "profile"), extra);
        return profile(user);
    }
    /**
     * 바꾼 항목만 저장한다(DEC-340). 지금 값이 새 값과 같으면 통과, 기준값(base)과 같으면 적용, 그 밖이면 요청 전체가 409이고 아무것도 바뀌지 않는다.
     * 격리 수준은 READ_COMMITTED다. 계정 잠금을 기다리는 사이 다른 요청이 커밋한 값을 뒤이은 읽기가 보도록 한다.
     */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String,Object> changeProfile(String user, Map<String,Object> body) {
        FeatureInput.keys(body, Set.of("changes", "base"));
        var changes = FeatureInput.object(body.get("changes")); var base = FeatureInput.object(body.get("base"));
        FeatureInput.keys(changes, PROFILE_FIELDS); FeatureInput.keys(base, PROFILE_FIELDS);
        if (changes.isEmpty()) FeatureInput.fail("바꿀 값이 필요합니다.");
        Map<String,Object> next = new LinkedHashMap<>(), from = new LinkedHashMap<>();
        for (String key : changes.keySet()) { next.put(key, profileValue(changes, key)); from.put(key, profileValue(base, key)); }
        UserEntity account = locked(user);
        var previous = store.optional(user, FeatureType.SETTING, "profile");
        Map<String,Object> extra = previous.isEmpty() ? new LinkedHashMap<>() : new LinkedHashMap<>(FeatureInput.object(previous.get().get("value")));
        Map<String,Object> now = Map.of("nickname", account.getNickname().trim(), "timeZone", account.getTimeZone(), "dayStartHour", extra.get("dayStartHour") instanceof Number hour ? hour.longValue() : 0L);
        next.entrySet().removeIf(change -> change.getValue().equals(now.get(change.getKey())));
        for (String key : next.keySet()) if (!from.get(key).equals(now.get(key))) throw new ApiException(ErrorCode.CONFLICT);
        String nickname = next.containsKey("nickname") ? checkedNickname(next) : null;
        if (next.containsKey("timeZone")) checkZone(next.get("timeZone").toString());
        if (next.containsKey("dayStartHour")) checkStartHour(next);
        if (nickname != null) account.changeProfile(nickname);
        if (next.containsKey("timeZone")) account.changeTimeZone(next.get("timeZone").toString());
        if (next.containsKey("dayStartHour")) { extra.put("dayStartHour", next.get("dayStartHour")); saveExtra(user, previous, extra); }
        return profile(user);
    }
    /** 비교할 값. 형식만 보고 규칙은 바뀌는 항목에서만 본다. */
    private static Object profileValue(Map<String,Object> values, String key) {
        if (key.equals("dayStartHour")) return (long) FeatureInput.number(values, key, Long.MIN_VALUE, Long.MAX_VALUE, true);
        if (!(values.get(key) instanceof String text)) { FeatureInput.fail(key + " 값을 확인해주세요."); return null; }
        return text.trim();
    }
    private static String checkedNickname(Map<String,Object> body) {
        String nickname = FeatureInput.requiredText(body, "nickname");
        if (nickname.length() > 80) FeatureInput.fail("닉네임은 최대 80자입니다.");
        BlockedWords.check(nickname);
        return nickname;
    }
    private static void checkZone(String zone) {
        try { ZoneId.of(zone); } catch (DateTimeException e) { FeatureInput.fail("유효한 IANA 시간대가 필요합니다."); }
    }
    /** 하루 경계는 0~6시 정시 하나다. 날짜 배정에만 쓰고 저장된 시각은 바꾸지 않는다(Q-12). */
    private static void checkStartHour(Map<String,Object> body) { FeatureInput.number(body, "dayStartHour", 0, kr.timebar.diary.records.DayPolicy.MAX_START_HOUR, true); }
    private void saveExtra(String user, Optional<Map<String,Object>> previous, Map<String,Object> extra) {
        if (previous.isEmpty()) store.create(user, FeatureType.SETTING, "profile", Map.of("value", extra));
        else store.replace(user, FeatureType.SETTING, "profile", ((Number) previous.get().get("version")).longValue(), Map.of("value", extra));
    }
    /** 잠근 계정의 버전이 토큰과 같고, sid가 있는 토큰이면 그 로그인이 로그아웃되지 않았어야 한다. 잠근 뒤에 부른다(AdminService도 쓴다). */
    static void requireLiveLogin(UserEntity account, long authVersion, String sid, RefreshTokenRepository tokens) {
        if (account.getAuthVersion() != authVersion) throw new ApiException(ErrorCode.TOKEN_EXPIRED);
        if (sid != null && !tokens.existsLiveFamily(account.getId(), sid)) throw new ApiException(ErrorCode.TOKEN_EXPIRED);
    }
    /**
     * 현재 비밀번호를 확인하고 바꾼다. 계정 행을 잠가 같은 계정의 시도를 한 줄로 세운다. 실패 횟수가 남도록 오류 응답에도 커밋한다.
     * 모든 기기의 토큰을 폐기한 뒤 이 기기의 새 토큰과 기기 표시를 돌려준다(DEC-174). 변경·폐기·발급은 한 트랜잭션이다.
     * a2는 요청한 토큰의 2단계 확인 시각이다. 비밀번호만으로 확인이 새로 시작되지 않게 그대로 옮긴다.
     * authVersion은 요청한 토큰의 계정 버전이다. 잠금을 기다리는 사이 강제 로그아웃이나 2단계 인증 초기화가 끝났으면 그 토큰은 이미 무효라 새 토큰을 주지 않는다.
     * sid는 요청한 토큰의 로그인 묶음이다. 로그아웃은 계정 버전을 올리지 않으므로, 로그아웃한 토큰으로 새 로그인을 얻지 못하게 묶음이 살아 있는지도 본다.
     */
    @Transactional(isolation = Isolation.READ_COMMITTED, noRollbackFor = ApiException.class)
    public Map.Entry<TokenPairResponse, String> password(String user, Map<String,Object> body, Long a2, long authVersion, String sid) {
        FeatureInput.keys(body, Set.of("currentPassword", "newPassword", "code", "recoveryCode"));
        UserEntity account = locked(user);
        // 잠금을 기다리는 사이 정지되거나 닫힌 계정에는 토큰을 주지 않는다
        if (!account.isActive()) throw new ApiException(ErrorCode.ACCOUNT_DISABLED);
        requireLiveLogin(account, authVersion, sid, tokens);
        FeatureInput.requiredText(body, "currentPassword"); // 비었는지만 본다. 비교는 로그인처럼 받은 그대로 한다
        // 401이 아닌 이유는 탈퇴 신청과 같다(WithdrawalService.request)
        if (!passwordMatches(account, FeatureInput.text(body, "currentPassword"), "비밀번호 변경")) FeatureInput.fail("비밀번호가 맞지 않아요.");
        // requiredText는 앞뒤 공백을 잘라, 입력한 그대로는 로그인되지 않는 비밀번호를 저장하게 된다
        String password = FeatureInput.text(body, "newPassword"); passwords.validateOrThrow(password);
        confirmCode(account, body); // 거절될 요청이 코드를 쓰지 않게 마지막에 본다
        auth.changePassword(account, password);
        return auth.startSession(account, UUID.randomUUID().toString(), a2); // 폐기한 뒤에 만들어야 새 토큰이 남는다
    }
    /**
     * 로그인한 사람의 현재 비밀번호 확인. 비밀번호 변경·탈퇴 신청·재설정 코드 받기·인증 앱 등록과 바꾸기·복구 코드 재발급·2단계 인증 끄기·관리자의 계정 만들기·역할 바꾸기·계정 삭제·관리자 계정 복구·2단계 인증 초기화·임시 비밀번호 발급이 실패를 함께 센다.
     * 로그인과 따로 계정별로 세어 5번 틀리면 15분 동안 모두 막는다(로그인은 막지 않는다).
     * 부르는 쪽은 계정 행을 먼저 잠그고, 오류 응답에도 커밋해야 한다(noRollbackFor). action은 막혔을 때 보일 하려던 일이다.
     * 제한 행은 로그인처럼 잠그기 전에 만든다. 없는 행을 잠그면 MySQL은 빈 구간을 잠가, 여러 계정의 첫 시도끼리 교착한다(IMP-051).
     * PASSWORD 제한 행은 이 메서드만 쓰고 계정이 먼저 잠겨 있으므로, 행이 없는지 보고 만드는 동안 같은 계정의 다른 시도는 끼어들지 못한다(IMP-057).
     */
    @Transactional(noRollbackFor = ApiException.class)
    public boolean passwordMatches(UserEntity account, String password, String action) {
        throttles.createIfAbsent(UlidGenerator.newUlid(), ThrottleKeyType.PASSWORD.name(), account.getId(), LocalDateTime.now());
        LoginThrottleEntity throttle = throttles.findForUpdate(ThrottleKeyType.PASSWORD, account.getId()).orElseThrow();
        if (throttle.isLocked()) throw new ApiException(ErrorCode.ACCOUNT_LOCKED, "현재 비밀번호를 여러 번 틀려 " + action + "을 잠시 막았어요. 15분 뒤에 다시 시도해 주세요.");
        if (!encoder.matches(password, account.getPasswordHash())) {
            throttle.recordFailure(); throttles.save(throttle);
            return false;
        }
        if (throttle.getFailCount() > 0) { throttle.recordSuccess(); throttles.save(throttle); }
        return true;
    }
    /**
     * 2단계 인증을 쓰는 계정이면 앱 코드나 복구 코드도 확인한다(DEC-270). 쓰지 않는 계정이면 아무것도 하지 않는다.
     * 부르는 쪽은 계정 행을 잠근 READ_COMMITTED 트랜잭션이고, 틀린 횟수가 남도록 오류 응답에도 커밋해야 한다(noRollbackFor). 코드를 쓰므로 다른 거절을 모두 끝낸 뒤에 부른다.
     */
    @Transactional(noRollbackFor = ApiException.class)
    public void confirmCode(UserEntity account, Map<String,Object> body) {
        if (!auth.needsTwoFactor(account)) return;
        String code = FeatureInput.text(body, "code"), recoveryCode = FeatureInput.text(body, "recoveryCode");
        if (code.isBlank() && recoveryCode.isBlank()) FeatureInput.fail("인증 앱 코드를 입력해 주세요");
        codes.check(account, ThrottleKeyType.CODE_CHECK, code, recoveryCode);
    }
    public Map<String,Object> export(String user) {
        Map<String,Object> result = new LinkedHashMap<>();
        result.put("profile", profile(user)); result.put("exportedAt", Instant.now().toString());
        for (FeatureType type : FeatureType.values()) {
            if (type == FeatureType.DISMISSED_REMINDER) continue; // 서버 내부 표지라 내려받기에서 뺀다
            var rows = store.all(user, type);
            if (type == FeatureType.MODERATION) rows.forEach(row -> row.keySet().retainAll(MY_REPORT));
            if (type == FeatureType.TICKET) rows.forEach(row -> row.keySet().retainAll(MY_TICKET));
            put(result, type.name().toLowerCase(Locale.ROOT), rows);
        }
        put(result, "communityPosts", written(user, FeatureType.POST));
        put(result, "communityComments", written(user, FeatureType.COMMENT));
        put(result, "communitySanctions", sanctions.history(user));
        var mentoring = mentor.of(user); if (!mentoring.isEmpty()) result.put("mentor", mentoring);
        return result;
    }
    private static void put(Map<String,Object> result, String key, List<?> rows) { if (!rows.isEmpty()) result.put(key, rows); }
    /** 내가 쓴 커뮤니티 글이나 댓글. 기록의 주인은 커뮤니티다. */
    private List<Map<String,Object>> written(String user, FeatureType type) {
        var rows = store.mentioning(type, "authorId", user);
        rows.forEach(row -> { row.put("communityId", row.get("ownerId")); row.keySet().retainAll(MY_POST); });
        return rows;
    }
    /**
     * 살아 있는 로그인마다 한 줄. sid는 요청한 토큰의 로그인 묶음이다. 지금 로그인, 최근에 쓴 순서, 시각을 모르는 것 순이다(DEC-273).
     * V23 전부터 있던 로그인은 갱신하기 전까지, 묶음이 없는 옛 토큰은 언제나 이름과 시각을 모른다.
     */
    public List<Map<String,Object>> sessions(String user, String sid) {
        var known = logins.byFamily(user);
        var unknown = new LoginSessionStore.Row("OTHER", "OTHER", null, null);
        var families = new HashSet<String>();
        return tokens.findByUserIdAndRevokedAtIsNull(user).stream()
            .filter(token -> token.isActive() && (token.getDeviceId() == null || families.add(token.getDeviceId())))
            .map(token -> {
                String family = token.getDeviceId();
                var login = family == null ? unknown : known.getOrDefault(family, unknown);
                Map<String,Object> row = new LinkedHashMap<>(); row.put("id", token.getId());
                row.put("client", login.client()); row.put("platform", login.platform());
                row.put("signedInAt", instant(login.createdUtc())); row.put("lastSeenAt", instant(login.lastSeenUtc()));
                row.put("current", family != null && family.equals(sid)); return row;
            })
            .sorted(Comparator.comparing((Map<String,Object> row) -> !(Boolean) row.get("current"))
                .thenComparing(row -> (Instant) row.get("lastSeenAt"), Comparator.nullsLast(Comparator.reverseOrder())))
            .toList();
    }
    static Instant instant(LocalDateTime utc) { return utc == null ? null : utc.toInstant(ZoneOffset.UTC); }
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void revokeSession(String user, String id) {
        locked(user); // 갱신과 같은 순서(users → refresh_token)
        var token = tokens.findById(id).filter(item -> user.equals(item.getUserId())).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND)); token.revoke();
        // 세션 하나는 로그인 하나다. 그 로그인의 갱신·재사용으로 나온 토큰까지 함께 끊는다
        if (token.getDeviceId() != null) tokens.revokeFamily(user, token.getDeviceId(), LocalDateTime.now(ZoneOffset.UTC));
    }
    /** 모든 로그인을 끊고, 앞의 것이 모두 끝난 기기 표시 대신 이 브라우저에 줄 새 표시를 돌려준다(DEC-349). */
    public String revokeSessions(String user) {
        var account = locked(user);
        account.invalidateSessions(); tokens.revokeAllActiveByUserId(user, LocalDateTime.now(ZoneOffset.UTC));
        return auth.deviceMarker(account, UUID.randomUUID().toString());
    }
    private UserEntity account(String user) { return users.findById(user).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND)); }
    /** 계정 행을 바꿀 때 읽는다(UserRowLock). */
    private UserEntity locked(String user) { return users.findByIdForUpdate(user).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND)); }
    private void section(String section) { if (!SECTIONS.contains(section)) throw new ApiException(ErrorCode.NOT_FOUND, "지원하지 않는 설정입니다."); }
}
