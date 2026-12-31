// 앱·알림함을 열 때 그 사용자의 다가오는 마감 알림(Q-32, 같은 사용자는 5분에 한 번), 선배 인증 만료 알림(부를 때마다 확인, DEC-25), 켜 둔 자동화 규칙의 알림(DEC-262)을 만들고, 알림에서 바로 처리한다(UF-126).
package kr.timebar.diary.contract;

import kr.timebar.diary.common.ApiResponse;
import kr.timebar.diary.mentor.MentorExpiryReminders;
import kr.timebar.diary.records.AutomationReminders;
import kr.timebar.diary.records.DueReminders;
import kr.timebar.diary.records.NotificationActions;
import kr.timebar.diary.security.CurrentUser;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import java.time.Instant;
import java.util.Map;

@RestController
@RequestMapping("/api/notifications")
public class NotificationRefreshController {
    private final DueReminders reminders;
    private final NotificationActions actions;
    private final MentorExpiryReminders mentorExpiry;
    private final AutomationReminders automation;
    public NotificationRefreshController(DueReminders reminders, NotificationActions actions, MentorExpiryReminders mentorExpiry, AutomationReminders automation) { this.reminders = reminders; this.actions = actions; this.mentorExpiry = mentorExpiry; this.automation = automation; }
    @PostMapping("/due-refresh")
    public ApiResponse<?> refresh() {
        String user = CurrentUser.id();
        return ApiResponse.ok(Map.of("created", reminders.refresh(user) + mentorExpiry.refresh(user, Instant.now()) + automation.refresh(user)));
    }
    /** action: complete(할 일·루틴 완료), snooze(10분 뒤 다시 보이기), skip(루틴 알림만, 오늘을 쉬는 날로 건너뛰기). */
    @PostMapping("/{id}/actions/{action}")
    public ApiResponse<?> act(@PathVariable String id, @PathVariable String action) { return ApiResponse.ok(actions.apply(CurrentUser.id(), id, action)); }
}
