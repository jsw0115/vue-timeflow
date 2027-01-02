// 관리자 계정·콘텐츠·문의·감사 기록을 실제 권한 검사와 함께 처리한다.
package kr.timebar.diary.operations;

import kr.timebar.diary.auth.*;
import kr.timebar.diary.feature.*;
import kr.timebar.diary.common.*;
import io.micrometer.core.instrument.MeterRegistry;
import kr.timebar.diary.mentor.MentorStore;
import kr.timebar.diary.security.AdminTwoFactorProperties;
import kr.timebar.diary.security.CurrentUser;
import kr.timebar.diary.social.SocialService;
import kr.timebar.diary.work.PortfolioAttachmentService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;

@Service
@Transactional
public class AdminService {
    private static final AccountRole OPS = AccountRole.ADMIN_OPS, REVIEW = AccountRole.ADMIN_MENTOR_REVIEW, CONTENT = AccountRole.ADMIN_CONTENT, SYSTEM = AccountRole.ADMIN_SYSTEM;
    /** 커뮤니티와 선배 글을 30일 동안 가릴 때 쓴 사람에게 알리는 문구. */
    public static final String HIDDEN_NOTICE = "신고가 들어와 운영자가 확인하는 동안 내 글이나 댓글을 다른 사람에게 보이지 않게 했어요. 길어도 30일이에요. 의견이 있으면 문의로 알려 주세요.";
    /** 임시 비밀번호의 유효 시간과, 2단계 인증 초기화와 임시 비밀번호 발급 사이의 간격(DEC-344·347). */
    private static final Duration TEMPORARY_TTL = Duration.ofHours(24), RECOVERY_GAP = Duration.ofHours(72);
    private final UserRepository users;
    private final FeatureStore store;
    private final RefreshTokenRepository tokens;
    private final PasswordEncoder encoder;
    private final PasswordPolicy passwords;
    private final UserRoleStore roles;
    private final AdminTwoFactorStore twoFactor;
    private final AdminTwoFactorProperties twoFactorSwitch;
    private final SettingsService settings;
    private final MentorStore mentors;
    private final MeterRegistry meters;
    private final SocialService social;
    private final SupportScreenshots screenshots;
    private final TicketTriage triage;
    private final AuthService auth;
    private final LoginSessionStore logins;
    private final AccountRecoveryStore recovery;
    /** 계정 만들기의 트랜잭션을 프록시로 부른다(AuthService.signup과 같다). */
    @Autowired @Lazy private AdminService self;
    public AdminService(UserRepository users, FeatureStore store, RefreshTokenRepository tokens, PasswordEncoder encoder, PasswordPolicy passwords, UserRoleStore roles, AdminTwoFactorStore twoFactor, AdminTwoFactorProperties twoFactorSwitch, SettingsService settings, MentorStore mentors, MeterRegistry meters, SocialService social, SupportScreenshots screenshots, AuthService auth, LoginSessionStore logins, AccountRecoveryStore recovery) {
        this.users = users; this.store = store; this.triage = new TicketTriage(store); this.tokens = tokens; this.encoder = encoder; this.passwords = passwords; this.roles = roles; this.twoFactor = twoFactor; this.twoFactorSwitch = twoFactorSwitch; this.settings = settings; this.mentors = mentors; this.meters = meters; this.social = social; this.screenshots = screenshots; this.auth = auth; this.logins = logins; this.recovery = recovery;
    }
    /** 관리자 역할이 하나라도 있는 활성 계정인지 확인한다(관리자 창 입장·통계). */
    public void requireAdmin() {
        var account = account(CurrentUser.id());
        if (!account.isActive() || !AccountRole.hasAdmin(roles.effective(account))) throw new ApiException(ErrorCode.FORBIDDEN);
    }
    /**
     * 허용한 관리자 역할 가운데 하나가 있는지 확인한다. 최고 관리자는 모든 관리자 기능을 쓸 수 있다(S1, 설계 17 3-1절).
     * 메뉴 숨김은 보안 통제가 아니어서 서버가 요청마다 다시 확인한다.
     */
    public Set<AccountRole> require(AccountRole... allowed) {
        var account = account(CurrentUser.id());
        var mine = roles.effective(account);
        if (!account.isActive() || !(mine.contains(AccountRole.SUPER_ADMIN) || Arrays.stream(allowed).anyMatch(mine::contains))) throw new ApiException(ErrorCode.FORBIDDEN);
        return mine;
    }
    public FeaturePage users(String q, String role, String status, int page, int size) {
        require(OPS, REVIEW, SYSTEM);
        AccountRole accountRole = null;
        if (role != null && !Set.of("USER", "ADMIN").contains(role)) {
            try { accountRole = AccountRole.valueOf(role); } catch (IllegalArgumentException unknown) { FeatureInput.fail("모르는 역할입니다."); }
        }
        if (status != null) { try { UserStatus.valueOf(status); } catch (IllegalArgumentException unknown) { FeatureInput.fail("모르는 상태입니다."); } }
        var stored = roles.storedByUser(); final AccountRole wanted = accountRole;
        // 관리자 화면은 거르지 않고 모든 쪽을 차례로 읽는다. 그때는 그 쪽의 계정만 읽는다(IMP-108)
        if (role == null && status == null && (q == null || q.isEmpty())) {
            FeaturePage.check(page, size);
            var found = users.findAll(PageRequest.of(page, size, Sort.by("id")));
            return withTwoFactor(new FeaturePage(found.stream().map(user -> userRow(user, UserRoleStore.effective(user, stored.getOrDefault(user.getId(), Set.of())))).toList(), page, size, found.getTotalElements()));
        }
        var records = users.findAll().stream()
            // 탈퇴로 닫힌 계정은 저장된 상태가 ACTIVE여도 ACTIVE로 거를 때는 뺀다
            .filter(user -> status == null || status.equals(user.getStatus().name()) && !(status.equals("ACTIVE") && user.isClosedByWithdrawal()))
            // 저장소 순서에는 약속이 없어 쪽이 흔들린다. ID(ULID) 순서면 새 계정은 뒤에 붙는다
            .sorted(Comparator.comparing(UserEntity::getId))
            .map(user -> Map.entry(user, UserRoleStore.effective(user, stored.getOrDefault(user.getId(), Set.of()))))
            .filter(entry -> role == null || (wanted != null ? entry.getValue().contains(wanted) : role.equals(entry.getKey().getRole().name())))
            .map(entry -> userRow(entry.getKey(), entry.getValue())).toList();
        return withTwoFactor(FeaturePage.of(records, null, null, q, null, page, size));
    }
    public Map<String,Object> getUser(String id) { require(OPS, REVIEW, SYSTEM); return userResponse(account(id)); }
    /** 계정 만들기는 최고 관리자만 한다(DEC-51). 역할은 만든 뒤 역할 바꾸기로 준다. 현재 비밀번호를 확인한다(confirmPassword). */
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public Map<String,Object> createUser(Map<String,Object> body) {
        try {
            return self.createAccount(body);
        } catch (DataIntegrityViolationException e) {
            // 겹친 생성은 늦은 쪽이 커밋에서 걸린다. 제약 이름은 DB마다 달라, 실패한 트랜잭션 밖에서 그 이메일이 생겼는지로 가린다
            if (users.existsByEmail(FeatureInput.requiredText(body, "email").toLowerCase(Locale.ROOT))) throw new ApiException(ErrorCode.DUPLICATE_EMAIL);
            throw e;
        }
    }
    // noRollbackFor라 ApiException에도 커밋한다. 첫 쓰기 뒤에는 이 클래스에서 ApiException을 던지지 않는다
    @Transactional(isolation = Isolation.READ_COMMITTED, noRollbackFor = ApiException.class)
    protected Map<String,Object> createAccount(Map<String,Object> body) {
        var actor = requireLiveActor();
        require(); FeatureInput.keys(body, Set.of("email", "nickname", "password", "currentPassword"));
        confirmPassword(actor, body, "계정 생성");
        String email = FeatureInput.requiredText(body, "email").toLowerCase(Locale.ROOT);
        // 소문자로 바꾸면 길어지는 글자가 있어 저장할 값의 길이를 본다(users.email 255자)
        if (email.length() > 255 || !email.matches("[^\\s@]+@[^\\s@]+\\.[^\\s@]+")) FeatureInput.fail("이메일을 확인해주세요.");
        String nickname = FeatureInput.requiredText(body, "nickname"); if (nickname.length() > 80) FeatureInput.fail("닉네임은 최대 80자입니다.");
        if (users.existsByEmail(email)) throw new ApiException(ErrorCode.DUPLICATE_EMAIL);
        // 앞뒤 공백을 자르지 않고 정책이 거절하게 한다(SettingsService.password와 같다)
        String password = FeatureInput.text(body, "password"); passwords.validateOrThrow(password);
        var account = users.save(new UserEntity(email, nickname, encoder.encode(password), UserRole.USER, UserStatus.ACTIVE));
        audit("USER_CREATE", account.getId(), Map.of()); return userResponse(account);
    }
    /**
     * 정지·복구는 운영·CS도, 삭제와 닉네임 변경은 최고 관리자만 한다(DEC-51).
     * 관리자 역할이 있는 계정은 최고 관리자만 정지·삭제할 수 있다. 자기 계정은 활성 상태를 유지한다.
     * 관리자 역할이 있는 계정을 다시 ACTIVE로 바꿀 때와 계정을 삭제할 때는 현재 비밀번호를 확인한다(DEC-194, DEC-420).
     * 삭제한 계정은 최고 관리자가 활성으로만 바꾸고, 되살린 계정은 일반 계정이다. 닉네임만 바꾸면 상태와 로그인은 그대로다(DEC-420).
     */
    // createAccount와 같다. 첫 쓰기(account.changeProfile) 뒤에는 ApiException을 던지지 않는다
    @Transactional(isolation = Isolation.READ_COMMITTED, noRollbackFor = ApiException.class)
    public Map<String,Object> updateUser(String id, Map<String,Object> body) {
        FeatureInput.keys(body, Set.of("nickname", "status", "currentPassword"));
        boolean closes = body.get("status") != null && !UserStatus.ACTIVE.name().equals(body.get("status").toString());
        var locked = lockedWithActor(id, closes);
        var account = locked.get(id);
        UserStatus status = account.getStatus();
        if (body.get("status") != null) { try { status = UserStatus.valueOf(body.get("status").toString()); } catch (IllegalArgumentException unknown) { FeatureInput.fail("모르는 상태입니다."); } }
        if (account.getPurgedUtc() != null) throw new ApiException(ErrorCode.CONFLICT, "자료를 지운 계정은 되돌리거나 고칠 수 없습니다.");
        boolean deleted = account.getStatus() == UserStatus.DELETED;
        boolean superOnly = body.get("nickname") != null || status == UserStatus.DELETED || deleted;
        var mine = superOnly ? require() : require(OPS);
        guardAdminTarget(mine, account);
        if (id.equals(CurrentUser.id()) && status != UserStatus.ACTIVE) throw new ApiException(ErrorCode.CONFLICT, "자신의 활성 상태는 유지해야 합니다.");
        if (deleted && (body.get("nickname") != null || status != UserStatus.ACTIVE)) throw new ApiException(ErrorCode.CONFLICT, "삭제한 계정은 활성으로 되살리기만 할 수 있습니다.");
        if (body.get("status") != null && status == UserStatus.ACTIVE && account.isClosedByWithdrawal()) throw new ApiException(ErrorCode.CONFLICT, "탈퇴로 닫힌 계정은 활성으로 바꿀 수 없습니다.");
        if (closes && roles.effective(account).contains(AccountRole.SUPER_ADMIN)) requireOtherSuperAdmin(account, locked.values());
        boolean revivesAdmin = account.getStatus() != UserStatus.ACTIVE && status == UserStatus.ACTIVE && AccountRole.hasAdmin(roles.effective(account));
        if (revivesAdmin || status == UserStatus.DELETED) confirmPassword(locked.get(CurrentUser.id()), body, "상태 변경");
        if (body.get("nickname") != null) { String nickname = FeatureInput.requiredText(body, "nickname"); if (nickname.length() > 80) FeatureInput.fail("닉네임은 최대 80자입니다."); account.changeProfile(nickname); }
        // 일반 계정의 등록은 되살릴 때를 위해 남긴다. 30일 뒤 AccountPurge가 지운다
        if (status == UserStatus.DELETED && account.getRole() == UserRole.ADMIN) {
            if (twoFactor.registered(id)) recovery.twoFactorReset(id); // 임시 비밀번호는 이때부터 72시간 뒤에 발급한다(DEC-347)
            twoFactor.deleteAll(id);
            recovery.clear(id);
        }
        if (closes) recovery.dropTemporary(id); // 다시 활성으로 바꿔도 통하지 않는다. 필요하면 새로 발급한다
        if (closes) mentors.revokeAll(id, CurrentUser.id(), Instant.now()); // 다시 ACTIVE로 바꿔도 선배 자격은 돌아오지 않는다
        if (deleted) {
            boolean hadAdmin = AccountRole.hasAdmin(roles.effective(account));
            var removed = roles.effective(account).stream().map(Enum::name).sorted().toList();
            roles.replace(id, Set.of(), CurrentUser.id());
            if (!removed.isEmpty()) audit("USER_ROLES", id, Map.of("added", List.of(), "removed", removed));
            if (hadAdmin) recovery.clear(id); // 역할 관리에서 뺄 때와 같다(DEC-469)
        }
        if (body.get("status") != null) { account.changeAdminState(deleted ? UserRole.USER : account.getRole(), status); revoke(account); }
        audit("USER_UPDATE", id, Map.of("status", status.name())); return userResponse(account);
    }
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void logout(String id) { var account = lockedWithActor(id, false).get(id); var mine = require(OPS); guardAdminTarget(mine, account); account.invalidateSessions(); revoke(account); audit("FORCE_LOGOUT", id, Map.of()); }
    /**
     * 역할 바꾸기(최고 관리자만, DEC-34). S1에서는 관리자 역할만 줄 수 있고 선배·채용 파트너는 줄 수 없다(DEC-52).
     * 자기 최고 관리자는 뺄 수 없고, 활성 최고 관리자가 한 명은 남아야 한다. 바꾸면 그 계정의 로그인을 모두 끊는다.
     * 더하든 빼든 현재 비밀번호를 확인한다(confirmPassword).
     */
    // createAccount와 같다. 첫 쓰기(roles.replace) 뒤에는 ApiException을 던지지 않는다
    @Transactional(isolation = Isolation.READ_COMMITTED, noRollbackFor = ApiException.class)
    public Map<String,Object> updateRoles(String id, Map<String,Object> body) {
        boolean keepsSuperAdmin = body.get("roles") instanceof Collection<?> asked && asked.stream().anyMatch(role -> AccountRole.SUPER_ADMIN.name().equals(String.valueOf(role)));
        var locked = lockedWithActor(id, !keepsSuperAdmin);
        var account = locked.get(id);
        require(); FeatureInput.keys(body, Set.of("roles", "currentPassword"));
        confirmPassword(locked.get(CurrentUser.id()), body, "역할 변경");
        if (!(body.get("roles") instanceof Collection<?> values)) { FeatureInput.fail("역할 목록이 필요합니다."); return Map.of(); }
        if (account.getStatus() == UserStatus.DELETED) throw new ApiException(ErrorCode.CONFLICT, "삭제된 계정에는 역할을 줄 수 없습니다.");
        var requested = EnumSet.noneOf(AccountRole.class);
        for (Object value : values) {
            AccountRole role = null;
            try { role = AccountRole.valueOf(String.valueOf(value)); } catch (IllegalArgumentException unknown) { FeatureInput.fail("모르는 역할입니다."); }
            if (!role.isGrantable()) FeatureInput.fail("선배·채용 파트너 역할은 아직 줄 수 없습니다.");
            requested.add(role);
        }
        var before = roles.effective(account);
        if (id.equals(CurrentUser.id()) && !requested.contains(AccountRole.SUPER_ADMIN)) throw new ApiException(ErrorCode.CONFLICT, "자신의 최고 관리자 역할은 뺄 수 없습니다.");
        if (before.contains(AccountRole.SUPER_ADMIN) && !requested.contains(AccountRole.SUPER_ADMIN)) requireOtherSuperAdmin(account, locked.values());
        // 줄 수 없는 역할(선배 등)이 이미 있으면 그대로 둔다
        var next = EnumSet.copyOf(requested);
        roles.stored(id).stream().filter(role -> !role.isGrantable()).forEach(next::add);
        // 스위치를 끈 서버의 관리자는 코드를 묻지 않으므로, 스스로 켠 사람의 확인이 역할을 받는 것만으로 없어지지 않게 한다
        if (!twoFactorSwitch.isEnabled() && account.getRole() == UserRole.USER && AccountRole.hasAdmin(next) && twoFactor.registered(id))
            throw new ApiException(ErrorCode.CONFLICT, "2단계 인증을 켠 계정이에요. 서버의 2단계 인증을 켠 뒤에 관리자로 바꿔 주세요.");
        // 관리자는 재설정 코드도 임시 비밀번호도 쓰지 않는다(DEC-347). 만료된 것도 남아 있으면 기다린다
        if (AccountRole.hasAdmin(next) && recovery.find(id).temporaryLeft())
            throw new ApiException(ErrorCode.CONFLICT, "임시 비밀번호가 남아 있는 계정이에요. 그 사람이 로그인하거나 새 비밀번호를 정한 뒤에 관리자 역할을 주세요.");
        roles.replace(id, next, CurrentUser.id()); // 관리자 역할이 빠져도 인증 앱 등록은 그대로다(DEC-270)
        account.changeAdminState(AccountRole.hasAdmin(next) ? UserRole.ADMIN : UserRole.USER, account.getStatus()); revoke(account);
        if (AccountRole.hasAdmin(before) || AccountRole.hasAdmin(next)) recovery.clear(id); // 관리자가 될 때와 그만둘 때 모두. 일반 계정이 되면 새로 받는다(DEC-469)
        var added = next.stream().filter(role -> !before.contains(role)).map(Enum::name).sorted().toList();
        var removed = before.stream().filter(role -> !next.contains(role)).map(Enum::name).sorted().toList();
        audit("USER_ROLES", id, Map.of("added", added, "removed", removed));
        return userResponse(account, next);
    }
    /**
     * 2단계 인증을 초기화할 다른 계정을 잠그고, 최고 관리자의 요청인지 잠근 뒤의 값으로 확인한다. 지우고 끊는 일은 AdminTwoFactorService가 한다.
     * 부르는 쪽이 READ_COMMITTED여야 한다(lockedWithActor). 거절해도 부르는 쪽이 틀린 횟수를 커밋할 수 있게 되돌림으로 표시하지 않는다.
     */
    @Transactional(isolation = Isolation.READ_COMMITTED, noRollbackFor = ApiException.class)
    public UserEntity lockForTwoFactorReset(String id) {
        var locked = lockedWithActor(id, false); var account = locked.get(id);
        require();
        if (id.equals(CurrentUser.id())) throw new ApiException(ErrorCode.CONFLICT, "자신의 2단계 인증은 초기화할 수 없어요. 인증 앱 바꾸기를 써 주세요.");
        if (account.getRole() != UserRole.ADMIN && !twoFactor.registered(id)) throw new ApiException(ErrorCode.CONFLICT, "인증 앱을 등록하지 않은 계정이에요.");
        requireRecoveryGap(locked.get(CurrentUser.id()), recovery.find(id).temporaryIssuedUtc());
        return account;
    }
    /** 비밀번호를 잃은 사람이 본인인지 견줄 자료(DEC-345). 끝난 로그인도 정리 전까지 들어 있고, 볼 때마다 감사 로그에 남긴다. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String,Object> recoveryCheck(String id) {
        var account = lockedWithActor(id, false).get(id);
        require(); requireRecoverable(account);
        audit("RECOVERY_CHECK", id, Map.of());
        var result = new LinkedHashMap<String,Object>();
        // recordLogin은 서버 시간대의 시각을, login_session은 UTC를 적는다
        result.put("lastLoginAt", account.getLastLoginUtc() == null ? null : account.getLastLoginUtc().atZone(ZoneId.systemDefault()).toInstant());
        result.put("sessions", logins.byFamily(id).values().stream()
            .sorted(Comparator.comparing(LoginSessionStore.Row::lastSeenUtc, Comparator.nullsLast(Comparator.reverseOrder())))
            .map(login -> {
                var row = new LinkedHashMap<String,Object>();
                row.put("client", login.client()); row.put("platform", login.platform());
                row.put("signedInAt", SettingsService.instant(login.createdUtc())); row.put("lastSeenAt", SettingsService.instant(login.lastSeenUtc()));
                return row;
            }).toList());
        result.put("blockedUntil", blockedUntil(recovery.find(id).twoFactorResetUtc()));
        return result;
    }
    /**
     * 한 번 쓰는 임시 비밀번호를 발급하고 모든 로그인을 끊는다(DEC-344). 원문은 이 응답에만 있다.
     * 원래 비밀번호와 재설정 코드는 그대로 두고, discardPassword면 둘 다 못 쓰게 한다. 정지한 계정은 unsuspend와 discardPassword를 함께 보내야 한다.
     */
    // createAccount와 같다. 첫 쓰기(changeAdminState) 뒤에는 ApiException을 던지지 않는다
    @Transactional(isolation = Isolation.READ_COMMITTED, noRollbackFor = ApiException.class)
    public Map<String,Object> issueTemporaryPassword(String id, Map<String,Object> body) {
        var locked = lockedWithActor(id, false); var account = locked.get(id); var actor = locked.get(CurrentUser.id());
        require(); FeatureInput.keys(body, Set.of("currentPassword", "discardPassword", "unsuspend"));
        boolean discard = flag(body, "discardPassword"), unsuspend = flag(body, "unsuspend"), suspended = account.getStatus() == UserStatus.SUSPENDED;
        if (unsuspend && !(suspended && discard)) FeatureInput.fail("정지 해제는 정지한 계정에, 기존 비밀번호 폐기와 함께만 할 수 있어요.");
        requireRecoverable(account);
        if (suspended && !unsuspend) throw new ApiException(ErrorCode.CONFLICT, "정지한 계정이에요. 정지를 풀면서 발급해 주세요.");
        requireRecoveryGap(actor, recovery.find(id).twoFactorResetUtc());
        confirmPassword(actor, body, "임시 비밀번호 발급");
        if (unsuspend) account.changeAdminState(account.getRole(), UserStatus.ACTIVE);
        if (discard) auth.changePassword(account, UUID.randomUUID().toString()); // 아무도 모르는 값. 임시 비밀번호도 비우므로 발급보다 먼저 한다
        else { account.invalidateSessions(); revoke(account); }
        var expires = LocalDateTime.now(ZoneOffset.UTC).plus(TEMPORARY_TTL);
        String temporary = recovery.issueTemporary(id, expires);
        social.notify(id, "보안", "운영자가 임시 비밀번호를 발급했어요. 요청한 적이 없으면 운영자에게 알려 주세요.", "/settings/security");
        audit("TEMP_PASSWORD_ISSUE", id, Map.of("discardPassword", discard, "unsuspend", unsuspend));
        return Map.of("temporaryPassword", temporary, "expiresAt", SettingsService.instant(expires));
    }
    /** 임시 비밀번호의 대상인지. 관리자는 역할을 먼저 빼고 발급한다(DEC-347). */
    private void requireRecoverable(UserEntity account) {
        if (account.getId().equals(CurrentUser.id())) throw new ApiException(ErrorCode.CONFLICT, "자신에게는 임시 비밀번호를 발급할 수 없어요.");
        if (AccountRole.hasAdmin(roles.effective(account))) throw new ApiException(ErrorCode.CONFLICT, "관리자 계정에는 임시 비밀번호를 발급할 수 없어요. 관리자 역할을 먼저 빼 주세요.");
        if (account.getStatus() == UserStatus.DELETED || account.isClosedByWithdrawal()) throw new ApiException(ErrorCode.CONFLICT, "삭제했거나 탈퇴로 닫힌 계정이에요.");
    }
    /** 2단계 인증 초기화와 임시 비밀번호 발급 가운데 앞의 것을 lastUtc에 했을 때 다른 것을 할 수 있는 시각. 지금 할 수 있으면 null이다. */
    private static Instant blockedUntil(LocalDateTime lastUtc) {
        if (lastUtc == null) return null;
        Instant until = SettingsService.instant(lastUtc).plus(RECOVERY_GAP);
        return until.isAfter(Instant.now()) ? until : null;
    }
    private static void requireRecoveryGap(UserEntity actor, LocalDateTime lastUtc) {
        Instant until = blockedUntil(lastUtc);
        if (until == null) return;
        // 분까지만 보이므로 올림한다. 적힌 시각에는 할 수 있어야 한다
        String time = until.plusSeconds(59).atZone(ZoneId.of(actor.getTimeZone())).format(DateTimeFormatter.ofPattern("M월 d일 HH:mm"));
        throw new ApiException(ErrorCode.CONFLICT, "2단계 인증 초기화나 임시 비밀번호 발급 뒤 72시간이 지나야 해요. " + time + "부터 할 수 있어요.");
    }
    private static boolean flag(Map<String,Object> body, String key) {
        if (body.get(key) != null && !(body.get(key) instanceof Boolean)) FeatureInput.fail(key + " 값은 true 또는 false입니다.");
        return Boolean.TRUE.equals(body.get(key));
    }
    /**
     * 계정을 만들거나 역할을 바꾸거나 계정을 삭제하거나 임시 비밀번호를 발급하거나 관리자 계정을 다시 살리기 전에 요청하는 관리자의 현재 비밀번호를 확인한다(DEC-191·194·420). 틀린 횟수는 비밀번호를 확인하는 다른 작업과 함께 센다.
     * 권한을 확인한 뒤, 아무것도 쓰기 전에 부른다. 부르는 쪽은 오류 응답에도 커밋해야(noRollbackFor) 횟수가 남는다.
     */
    private void confirmPassword(UserEntity actor, Map<String,Object> body, String action) {
        FeatureInput.requiredText(body, "currentPassword"); // 비었는지만 본다. 비교는 로그인처럼 받은 그대로 한다
        if (!settings.passwordMatches(actor, FeatureInput.text(body, "currentPassword"), action)) FeatureInput.fail("비밀번호가 맞지 않아요.");
    }
    /** 관리자 역할이 있는 계정의 상태와 커뮤니티 제재는 최고 관리자만 바꾼다. */
    void guardAdminTarget(Set<AccountRole> mine, UserEntity target) {
        if (!mine.contains(AccountRole.SUPER_ADMIN) && AccountRole.hasAdmin(roles.effective(target))) throw new ApiException(ErrorCode.FORBIDDEN);
    }
    /** 잠근 행 안에서만 센다. 잠그지 않은 최고 관리자는 겹친 요청이 지금 내리고 있을 수 있다. */
    private void requireOtherSuperAdmin(UserEntity target, Collection<UserEntity> locked) {
        if (!roles.hasOtherSuperAdmin(target, locked)) throw new ApiException(ErrorCode.CONFLICT, "활성 최고 관리자가 한 명은 남아야 합니다.");
    }

    public FeaturePage list(FeatureType type, int page, int size, String q) {
        requireFor(type); return store.page(FeatureStore.SYSTEM, type, q, null, false, page, size);
    }
    // 아래 쓰기도 계정 작업처럼 관리자 자신의 행을 먼저 잠그고 로그인을 다시 본 뒤에 기록을 읽고 바꾼다(DEC-193)
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String,Object> create(FeatureType type, Map<String,Object> body) {
        requireLiveActor(); requireFor(type); var row = store.create(FeatureStore.SYSTEM, type, FeatureInput.validate(type, body)); audit(type + "_CREATE", row.get("id").toString(), Map.of()); return row;
    }
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String,Object> update(FeatureType type, String id, Map<String,Object> body) {
        requireLiveActor(); requireFor(type); var row = store.replace(FeatureStore.SYSTEM, type, id, FeatureInput.version(body), FeatureInput.validate(type, body)); audit(type + "_UPDATE", id, Map.of()); return row;
    }
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void delete(FeatureType type, String id, long version) { requireLiveActor(); requireFor(type); store.delete(FeatureStore.SYSTEM, type, id, version); audit(type + "_DELETE", id, Map.of()); }
    public List<Map<String,Object>> tickets() {
        require(OPS);
        var images = screenshots.listAll(Instant.now());
        return triage.withAll(store.allOwners(FeatureType.TICKET)).stream().map(row -> withScreenshots(row, images.getOrDefault(SupportScreenshots.key(row.get("ownerId"), row.get("id")), List.of()))).toList();
    }
    /** 제보의 스크린샷 파일. 열 때마다 감사 로그에 남긴다. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public PortfolioAttachmentService.Download ticketScreenshot(String fileId) {
        requireLiveActor(); require(OPS);
        var file = screenshots.open(fileId, Instant.now());
        audit("TICKET_SCREENSHOT_VIEW", file.ticketId(), Map.of("userId", file.ownerId(), "fileId", fileId));
        return new PortfolioAttachmentService.Download("screenshot-" + fileId + (file.mediaType().equals("image/png") ? ".png" : ".jpg"), file.content());
    }
    private static Map<String,Object> withScreenshots(Map<String,Object> ticket, List<Map<String,Object>> images) {
        var row = new LinkedHashMap<>(ticket); row.put("screenshots", images); return row;
    }
    /** 단계·심각도·묶기·처리 번호는 요청에 있을 때만 바꾼다. applyToDuplicates면 묶인 문의에도 상태·단계·답변을 함께 적용한다(관리자 운영 설계 6-6). 이미 답변 완료인 묶인 문의는 단계만 바꾸고, 빈 답변은 묶인 문의에 넘기지 않는다(DEC-457). */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String,Object> reply(String id, Map<String,Object> body) {
        requireLiveActor(); require(OPS); FeatureInput.keys(body, Set.of("userId", "version", "reply", "status", "stage", "severity", "duplicateOf", "ref", "applyToDuplicates"));
        String user = FeatureInput.requiredText(body, "userId"), reply = FeatureInput.text(body, "reply");
        if (reply.length() > 20000) FeatureInput.fail("답변은 최대 20000자입니다.");
        FeatureInput.choice(body, "status", "OPEN", "IN_PROGRESS", "ANSWERED", "HOLD");
        String status = body.get("status").toString();
        if (status.equals("ANSWERED") && reply.isBlank()) FeatureInput.fail("답변이 필요합니다.");
        if (body.get("applyToDuplicates") != null && !(body.get("applyToDuplicates") instanceof Boolean)) FeatureInput.fail("applyToDuplicates는 boolean이어야 합니다.");
        boolean all = Boolean.TRUE.equals(body.get("applyToDuplicates"));
        // 이 문의, 대표, 묶인 문의를 ID순으로 잠근 뒤에 묶기 규칙을 본다
        String main = TicketTriage.given(body, "duplicateOf");
        var owners = new TreeMap<String, String>(Map.of(id, user));
        if (main != null && !main.isEmpty()) store.anyOwner(FeatureType.TICKET, main).ifPresent(row -> owners.putIfAbsent(main, row.get("ownerId").toString()));
        if (all) for (String each : triage.grouped(id)) store.anyOwner(FeatureType.TICKET, each).ifPresent(row -> owners.putIfAbsent(each, row.get("ownerId").toString()));
        var tickets = new HashMap<String, Map<String, Object>>();
        owners.forEach((each, owner) -> store.lockIfPresent(owner, FeatureType.TICKET, each).ifPresent(row -> tickets.put(each, row)));
        var old = tickets.get(id);
        if (old == null) throw new ApiException(ErrorCode.NOT_FOUND);
        String given = TicketTriage.given(body, "stage"), stage = given == null ? FeatureInput.text(old, "stage") : given;
        TicketTriage.checkStage(TicketTriage.category(old), stage);
        Instant now = Instant.now();
        var told = new LinkedHashMap<String, String>();
        var row = answer(user, old, FeatureInput.version(body), status, stage, reply, now, told);
        triage.save(id, old, main == null ? null : tickets.get(main), body);
        audit("TICKET_REPLY", id, Map.of("status", status));
        if (all) for (String each : triage.grouped(id)) {
            var ticket = tickets.get(each);
            if (ticket == null) throw new ApiException(ErrorCode.CONFLICT, "묶인 문의가 바뀌었습니다. 다시 조회해주세요.");
            boolean sent = "ANSWERED".equals(ticket.get("status"));
            String next = sent ? "ANSWERED" : status;
            answer(owners.get(each), ticket, FeatureInput.version(ticket), next, stage, sent || reply.isBlank() ? null : reply, now, told);
            audit("TICKET_REPLY", each, Map.of("status", next));
        }
        told.forEach((owner, title) -> social.notify(owner, "문의", title, "/settings/support"));
        return withScreenshots(triage.with(row), screenshots.list(user, id, now));
    }
    /** 문의 하나의 상태·단계·답변을 저장한다. reply가 null이면 답변을 그대로 둔다. 새로 답했거나 끝난 단계가 되면 주인을 told에 넣는다. */
    private Map<String,Object> answer(String owner, Map<String,Object> old, long version, String status, String stage, String reply, Instant now, Map<String,String> told) {
        String id = old.get("id").toString();
        boolean answered = status.equals("ANSWERED"), before = "ANSWERED".equals(old.get("status"));
        var data = FeatureStore.payload(old);
        data.put("status", status);
        if (stage.isEmpty()) data.remove("stage"); else data.put("stage", stage);
        if (reply != null) { data.put("reply", reply); data.put("repliedBy", CurrentUser.id()); }
        // 시각을 남기기 전에 답한 문의는 마지막으로 바뀐 때를 답한 때로 본다
        if (!answered) data.remove("answeredAt"); else if (!before) data.put("answeredAt", now.toString()); else data.putIfAbsent("answeredAt", old.get("updatedAt"));
        var row = store.replace(owner, FeatureType.TICKET, id, version, data);
        screenshots.statusChanged(owner, id, status, now);
        if (answered && !before) told.put(owner, "문의에 답변이 왔어요");
        else if (TicketTriage.FINISHED.contains(stage) && !stage.equals(old.get("stage"))) told.putIfAbsent(owner, stage.equals("RELEASED") ? "제보한 버그를 고쳐 배포했어요" : "요청한 개선을 반영했어요");
        return row;
    }
    public Map<String,Object> metrics() {
        requireAdmin(); return Map.of("users", users.count(), "activeUsers", users.findAll().stream().filter(UserEntity::isActive).count(), "tickets", store.count(FeatureType.TICKET), "communities", store.count(FeatureType.COMMUNITY));
    }
    public Map<String,Object> monitoring() {
        require(SYSTEM); Runtime runtime = Runtime.getRuntime(); return Map.of("uptimeMs", java.lang.management.ManagementFactory.getRuntimeMXBean().getUptime(), "heapUsedBytes", runtime.totalMemory() - runtime.freeMemory(), "heapMaxBytes", runtime.maxMemory(), "processors", runtime.availableProcessors(), "requests", RequestMetrics.read(meters));
    }
    public Map<String,Object> settings() { require(SYSTEM); return store.optional(FeatureStore.SYSTEM, FeatureType.SETTING, "admin").orElse(Map.of("version", 0, "value", Map.of())); }
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String,Object> settings(Map<String,Object> body) {
        requireLiveActor(); require(SYSTEM); var data = FeatureInput.validate(FeatureType.SETTING, body);
        var current = store.optional(FeatureStore.SYSTEM, FeatureType.SETTING, "admin");
        var row = current.isEmpty() ? store.create(FeatureStore.SYSTEM, FeatureType.SETTING, "admin", data) : store.replace(FeatureStore.SYSTEM, FeatureType.SETTING, "admin", FeatureInput.version(body), data);
        audit("SETTINGS_SAVE", "admin", Map.of()); return row;
    }
    public void audit(String action, String target, Map<String,Object> detail) { store.create(FeatureStore.SYSTEM, FeatureType.AUDIT, Map.of("action", action, "target", target, "actor", CurrentUser.id(), "detail", detail)); }
    /**
     * 신고 목록. 대기(pending)는 오래된 것부터, 처리함(done)은 새것부터 한 쪽씩 준다. 관리자는 커뮤니티 회원이 아니라 글을 따로 볼 수 없으므로, 지금의 글(postTitle·postBody)과 커뮤니티 이름(communityTitle)을 붙인다.
     * 신고를 받은 때의 글(reportedTitle·reportedBody)은 신고 기록에 있고 처리를 마치면 비운다(ReportedWording). 글이 지워졌으면 postBody는 null이다(PR-10 7-7).
     */
    public FeaturePage moderation(String state, int page, int size) {
        require(OPS); FeatureInput.choice(Map.of("state", state), "state", "pending", "done");
        var found = store.marked(FeatureType.MODERATION, "decision", state.equals("done"), page, size);
        return new FeaturePage(found.items().stream().map(report -> {
            Map<String,Object> row = new LinkedHashMap<>(report);
            // 채팅 신고는 신고할 때 복사한 원문을 이미 갖고 있고(ChatReportController), 이용자 신고에는 글이 없다
            if (!report.containsKey("postId")) return row;
            String community = FeatureInput.text(report, "communityId"), post = FeatureInput.text(report, "postId"), comment = FeatureInput.text(report, "commentId");
            var target = comment.isEmpty() ? store.optional(community, FeatureType.POST, post) : store.optional(community, FeatureType.COMMENT, comment);
            row.remove(ReportedWording.AUTHOR);
            row.put("postTitle", target.map(item -> item.get("title")).orElse(null));
            row.put("postBody", target.map(item -> item.get("body")).orElse(null));
            row.put("hiddenAt", target.filter(SocialService::hidden).map(item -> item.get("hiddenAt")).orElse(null));
            row.put("authorId", target.map(item -> item.get("authorId")).orElse(null));
            row.put("communityTitle", store.optional(FeatureStore.SYSTEM, FeatureType.COMMUNITY, community).map(item -> item.get("title")).orElse(null));
            return row;
        }).toList(), page, size, found.total());
    }
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String,Object> moderate(String id, Map<String,Object> body) {
        requireLiveActor(); require(OPS); FeatureInput.keys(body, Set.of("userId", "version", "action")); FeatureInput.choice(body, "action", "REMOVE", "RESOLVE", "IGNORE", "HIDE");
        String user = FeatureInput.requiredText(body, "userId"); var report = store.lock(user, FeatureType.MODERATION, id);
        if (((Number)report.get("version")).longValue() != FeatureInput.version(body)) throw new ApiException(ErrorCode.CONFLICT);
        if (report.containsKey("decision")) throw new ApiException(ErrorCode.CONFLICT, "이미 처리한 신고입니다.");
        // 채팅 메시지와 이용자는 지울 글이 없다. 운영자가 계정 정지 같은 조치를 한 뒤 처리로 표시한다
        String fix = report.containsKey("postId") ? "REMOVE" : "RESOLVE";
        boolean post = fix.equals("REMOVE");
        if (body.get("action").equals("HIDE") ? !post : !Set.of(fix, "IGNORE").contains(body.get("action").toString())) FeatureInput.fail("이 신고에 쓸 수 없는 처리입니다.");
        String community = FeatureInput.text(report, "communityId"), postId = FeatureInput.text(report, "postId"), comment = FeatureInput.text(report, "commentId");
        if (body.get("action").equals("HIDE")) {
            // 판단하기 어려운 글은 최대 30일 동안 가려 두고 신고는 열어 둔다(정보통신망법 제44조의2 제4항, SocialService.HIDDEN)
            var hidden = social.hideReported(community, postId, comment, true).orElseThrow(() -> new ApiException(ErrorCode.CONFLICT, "글이 이미 지워졌습니다."));
            tell(hidden.author(), HIDDEN_NOTICE);
            audit("MODERATION", id, Map.of("action", "HIDE"));
            var waiting = ReportedWording.remove(report); waiting.put("hiddenAt", hidden.since()); return waiting;
        }
        // 지운 사실은 쓴 사람에게, 결과는 신고한 사람에게 바로 알린다(정보통신망법 제44조의2 제2항). 누가 신고했는지는 알리지 않는다
        if (body.get("action").equals("REMOVE")) social.removeReported(community, postId, comment).ifPresent(this::tellRemoved);
        else if (post) social.hideReported(community, postId, comment, false);
        var row = closeReport(user, report, body.get("action").toString());
        audit("MODERATION", id, Map.of("action", body.get("action"))); return row;
    }
    /** 신고를 결정으로 닫으며 신고할 때의 글을 비우고 신고자에게 결과를 알린다. 신고 행은 부르는 쪽이 먼저 잠근다. 신고 처리와 새 글 지우기가 함께 쓴다. */
    Map<String,Object> closeReport(String reporter, Map<String,Object> report, String decision) {
        var data = ReportedWording.remove(FeatureStore.payload(report)); data.put("decision", decision); data.put("decidedBy", CurrentUser.id());
        var row = store.replace(reporter, FeatureType.MODERATION, report.get("id").toString(), ((Number) report.get("version")).longValue(), data);
        social.notify(reporter, "커뮤니티", decision.equals("IGNORE") ? "신고한 내용을 확인했고, 운영 기준에 어긋나지 않아 그대로 두었어요." : "신고한 내용을 확인하고 조치했어요.", "/community");
        return row;
    }
    void tellRemoved(String author) { tell(author, "운영 기준에 맞지 않아 내 글이나 댓글을 지웠어요. 이의가 있으면 문의로 알려 주세요."); }
    void tell(String author, String title) { if (users.findById(author).isPresent()) social.notify(author, "커뮤니티", title, "/settings/support"); }
    private void revoke(UserEntity account) { tokens.revokeAllActiveByUserId(account.getId(), LocalDateTime.now(ZoneOffset.UTC)); }
    private UserEntity account(String id) { return users.findById(id).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND)); }
    /** 계정 행을 바꿀 때 읽는다(UserRowLock). 읽기만 할 때는 account를 쓴다. */
    private UserEntity locked(String id) { return users.findByIdForUpdate(id).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND)); }
    /**
     * 관리자 자신과 대상을 ID 순서로 잠근다(IMP-053). 대상이 최고 관리자이고 요청이 그 자리를 줄이면 다른 최고 관리자도 함께 잠근다(WithdrawalService와 같은 순서).
     * 잠근 뒤 관리자 자신의 로그인이 아직 살아 있는지 본다. 뒤의 권한 확인과 남는 사람 세기는 잠근 뒤의 값으로 한다. 누구를 잠글지 먼저 읽으므로 부르는 쪽이 READ_COMMITTED여야 한다.
     */
    public Map<String,UserEntity> lockedWithActor(String id, boolean dropsSuperAdmin) {
        // 대소문자나 끝 공백이 다른 ID는 자기 계정 확인을 지나치므로 없는 계정으로 본다
        users.findStoredId(id).filter(id::equals).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        var ids = new TreeSet<>(Arrays.asList(CurrentUser.id(), id));
        if (dropsSuperAdmin && roles.effective(account(id)).contains(AccountRole.SUPER_ADMIN)) ids.addAll(roles.superAdminIds(users.findAll()));
        var rows = new LinkedHashMap<String,UserEntity>();
        for (String each : ids) rows.put(each, locked(each));
        requireLiveActor(rows.get(CurrentUser.id()));
        return rows;
    }
    /** 관리자 자신의 행을 잠그고 로그인이 살아 있는지 본다. 기록을 바꾸는 쓰기의 첫 줄이다. */
    UserEntity requireLiveActor() {
        var actor = locked(CurrentUser.id());
        requireLiveActor(actor);
        return actor;
    }
    /** 무엇이든 바꾸기 전에 관리자 자신의 행을 잠그고 로그인을 다시 확인한다(DEC-193). */
    private void requireLiveActor(UserEntity actor) {
        var me = CurrentUser.principal();
        SettingsService.requireLiveLogin(actor, me.authVersion(), me.sid(), tokens);
    }
    /** 감사 로그는 시스템, 콘텐츠는 콘텐츠, 공지는 운영·CS와 콘텐츠가 다룬다. */
    private void requireFor(FeatureType type) {
        switch (type) {
            case AUDIT -> require(SYSTEM);
            case CONTENT -> require(CONTENT);
            case NOTICE -> require(OPS, CONTENT);
            default -> require();
        }
    }
    private Map<String,Object> userResponse(UserEntity user) { return userResponse(user, roles.effective(user)); }
    private Map<String,Object> userResponse(UserEntity user, Set<AccountRole> accountRoles) { return withTwoFactor(userRow(user, accountRoles), twoFactor.registered(user.getId())); }
    /** 인증 앱을 등록했는지. 관리자는 참·거짓, 일반 사용자는 등록했을 때만 칸이 있다. */
    private static Map<String,Object> withTwoFactor(Map<String,Object> row, boolean registered) {
        if (registered || UserRole.ADMIN.name().equals(row.get("role"))) row.put("twoFactor", registered);
        return row;
    }
    /** 보이는 쪽의 계정만 조회한다. */
    private FeaturePage withTwoFactor(FeaturePage found) {
        var registered = twoFactor.registeredIds(found.items().stream().map(row -> row.get("id").toString()).toList());
        found.items().forEach(row -> withTwoFactor(row, registered.contains(row.get("id").toString())));
        return found;
    }
    private static Map<String,Object> userRow(UserEntity user, Set<AccountRole> accountRoles) {
        var result = new LinkedHashMap<String,Object>();
        result.put("id", user.getId()); result.put("name", user.getNickname()); result.put("nickname", user.getNickname()); result.put("email", user.getEmail());
        result.put("role", user.getRole().name()); result.put("roles", accountRoles.stream().map(Enum::name).sorted().toList());
        result.put("status", user.getStatus().name()); result.put("closed", user.isClosedByWithdrawal()); result.put("createdAt", Objects.toString(user.getCreatedAt(), ""));
        return result;
    }
}
