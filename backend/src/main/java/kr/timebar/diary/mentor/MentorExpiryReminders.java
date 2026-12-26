// 선배 인증이 끝나기 30일·7일 전에, 사용자가 앱이나 알림함을 열 때 알림을 만든다(DEC-25).
package kr.timebar.diary.mentor;

import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.records.DayPolicy;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Map;

/** 트랜잭션을 걸지 않는다. 겹친 생성의 CONFLICT를 여기서 삼키는데, 바깥 트랜잭션이 있으면 롤백 전용이 된다. */
@Component
public class MentorExpiryReminders {
    private final MentorStore mentors;
    private final FeatureStore store;
    private final DayPolicy days;

    public MentorExpiryReminders(MentorStore mentors, FeatureStore store, DayPolicy days) {
        this.mentors = mentors;
        this.store = store;
        this.days = days;
    }

    /** 만든 알림 수(0 또는 1). 현재 승인만 보며, 두 구간이 겹치면 7일 알림만 만든다. */
    public int refresh(String userId, Instant now) {
        var approval = mentors.approval(userId).filter(found -> found.expiresAt().isAfter(now)).orElse(null);
        if (approval == null) return 0;
        var left = Duration.between(now, approval.expiresAt());
        if (left.compareTo(Duration.ofDays(30)) > 0) return 0;
        int stage = left.compareTo(Duration.ofDays(7)) > 0 ? 30 : 7;
        String id = "due:mentor-expiry:" + approval.id() + ":" + stage;
        // 사용자가 지운 알림은 다시 만들지 않는다
        if (store.optional(userId, FeatureType.DISMISSED_REMINDER, id).isPresent() || store.optional(userId, FeatureType.NOTIFICATION, id).isPresent()) return 0;
        try {
            // expiresAt: 지운 표지가 이 시각까지 남는다. 없으면 7일 뒤에 지워져 같은 알림이 다시 생긴다
            store.create(userId, FeatureType.NOTIFICATION, id, Map.of("title", "선배 인증이 " + LocalDate.ofInstant(approval.expiresAt(), days.zone(userId)) + "에 만료돼요.",
                "kind", "선배", "link", "/mentors/me", "read", false, "expiresAt", approval.expiresAt().toString()));
            return 1;
        } catch (ApiException e) {
            if (e.errorCode() == ErrorCode.CONFLICT) return 0;
            throw e;
        }
    }
}
