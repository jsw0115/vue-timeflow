// 선배 글의 작성자 표시를 만드는 한 곳이다. 응답에 작성자 ID·닉네임을 넣는 코드는 이것뿐이다.
package kr.timebar.diary.mentor;

import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.auth.UserStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

@Component
public class MentorView {
    private final UserRepository users;
    private final MentorStore mentors;
    private final JdbcTemplate jdbc;

    public MentorView(UserRepository users, MentorStore mentors, JdbcTemplate jdbc) {
        this.users = users;
        this.mentors = mentors;
        this.jdbc = jdbc;
    }

    /**
     * {@code masked}면 계정을 읽지 않고 {@code maskedKind}(anonymous·asker)만 준다. 계정 상태가 바뀌어도 그대로다.
     * 정지·삭제·탈퇴 신청·없는 계정은 closed다.
     * shortcut: 항목마다 계정·승인·프로필을 따로 읽는다(한 쪽 20개). 느려지면 한 번에 읽는다.
     */
    public Map<String, Object> author(String authorId, boolean masked, String maskedKind, Instant now) {
        if (masked) return Map.of("kind", maskedKind);
        var account = users.findById(authorId).orElse(null);
        if (account == null || account.getStatus() != UserStatus.ACTIVE || account.getWithdrawalRequestedUtc() != null) return Map.of("kind", "closed");
        var view = new LinkedHashMap<String, Object>();
        view.put("kind", "member");
        view.put("userId", authorId);
        view.put("nickname", account.getNickname());
        // 해제하면 승인 행이 없어 배지도 없다. 회사 이름은 공개(PUBLIC) 프로필에서 공개를 고른 때만 넣는다
        mentors.approval(authorId).ifPresent(approval -> {
            var badge = new LinkedHashMap<String, Object>();
            badge.put("state", approval.expiresAt() != null && approval.expiresAt().isAfter(now) ? "verified" : "expired");
            badge.put("jobGroup", approval.jobGroup());
            badge.put("yearsBand", approval.yearsBand());
            if (jdbc.queryForObject("SELECT COUNT(*) FROM mentor_profile WHERE user_id = ? AND show_company = TRUE AND status = 'PUBLIC'", Integer.class, authorId) > 0)
                badge.put("company", approval.company());
            view.put("badge", badge);
        });
        return view;
    }
}
