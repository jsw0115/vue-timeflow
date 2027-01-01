// 본인 탈퇴 신청·취소와 닫히는 시각을 처리한다. 신청 뒤 30일이 지나면 UserEntity.isActive가 계정을 닫고 자료는 AccountPurge가 지운다(탈퇴 설계).
package kr.timebar.diary.operations;

import kr.timebar.diary.auth.AccountRole;
import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.auth.UserRoleStore;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.feature.FeatureInput;
import kr.timebar.diary.mentor.MentorStore;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

@Service
@Transactional
public class WithdrawalService {
    private final UserRepository users;
    private final UserRoleStore roles;
    private final SettingsService settings;
    private final MentorStore mentors;
    public WithdrawalService(UserRepository users, UserRoleStore roles, SettingsService settings, MentorStore mentors) { this.users = users; this.roles = roles; this.settings = settings; this.mentors = mentors; }

    @Transactional(readOnly = true)
    public Map<String, Object> status(String user) { return view(users.findById(user).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND))); }

    /**
     * 이미 신청했으면 처음 시각을 그대로 둔다. 비밀번호 실패 횟수가 남도록 오류 응답에도 커밋하므로 신청 시각은 모든 확인 뒤에 쓴다.
     * 최고 관리자는 최고 관리자 행을 모두 ID 순서로 잠근 뒤 남는 사람을 센다. 동시에 신청해도 뒤 요청은 앞 요청이 끝난 값을 본다.
     * 격리 수준은 READ_COMMITTED다. 누구를 잠글지 먼저 읽어야 해서, REPEATABLE READ면 잠근 뒤에도 그 읽기 시점의 역할을 본다.
     */
    @Transactional(isolation = Isolation.READ_COMMITTED, noRollbackFor = ApiException.class)
    public Map<String, Object> request(String user, Map<String, Object> body) {
        FeatureInput.keys(body, Set.of("password", "code", "recoveryCode"));
        FeatureInput.requiredText(body, "password"); // 비었는지만 본다. 비교는 로그인처럼 받은 그대로 한다
        var locked = new ArrayList<UserEntity>();
        for (String id : rowsToLock(user)) users.findByIdForUpdate(id).ifPresent(locked::add);
        var account = active(locked.stream().filter(row -> row.getId().equals(user)).findFirst().orElse(null));
        // 틀렸을 때 401을 주면 화면의 요청 모듈이 토큰을 갱신해 같은 요청을 다시 보내, 실패가 두 번 세어진다
        if (!settings.passwordMatches(account, FeatureInput.text(body, "password"), "탈퇴 신청")) FeatureInput.fail("비밀번호가 맞지 않아요.");
        if (account.getWithdrawalRequestedUtc() == null) {
            if (superAdmin(account) && !roles.hasOtherSuperAdmin(account, locked))
                throw new ApiException(ErrorCode.CONFLICT, "다른 최고 관리자가 있어야 탈퇴를 신청할 수 있어요. 탈퇴를 신청한 사람은 세지 않아요.");
            settings.confirmCode(account, body); // 거절될 신청이 코드를 쓰지 않게 마지막에 본다
            account.requestWithdrawal();
            mentors.cancelPending(user, Instant.now()); // 승인은 남는다. 탈퇴를 취소하면 다시 선배다
        }
        return view(account);
    }

    public Map<String, Object> cancel(String user) {
        var account = active(users.findByIdForUpdate(user).orElse(null));
        account.cancelWithdrawal();
        return view(account);
    }

    /** 잠그기 전에 최고 관리자가 아니었으면 자기 행뿐이다. 그 사이 최고 관리자가 됐으면 남는 사람이 없는 것으로 보아 409가 된다. */
    private Set<String> rowsToLock(String user) {
        var ids = new TreeSet<>(Set.of(user));
        if (users.findById(user).filter(this::superAdmin).isPresent()) ids.addAll(roles.superAdminIds(users.findAll()));
        return ids;
    }
    private boolean superAdmin(UserEntity account) { return roles.effective(account).contains(AccountRole.SUPER_ADMIN); }
    /** 요청을 받은 뒤 잠금을 기다리는 사이 닫히거나 정지된 계정은 바꾸지 않는다. */
    private static UserEntity active(UserEntity account) {
        if (account == null) throw new ApiException(ErrorCode.NOT_FOUND);
        if (!account.isActive()) throw new ApiException(ErrorCode.ACCOUNT_DISABLED);
        return account;
    }
    private static Map<String, Object> view(UserEntity account) {
        var result = new LinkedHashMap<String, Object>();
        result.put("requestedAt", text(account.getWithdrawalRequestedUtc()));
        result.put("closesAt", text(account.withdrawalClosesUtc()));
        return result;
    }
    private static String text(Instant time) { return time == null ? null : time.toString(); }
}
