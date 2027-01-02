// 대화 참여자가 받은 메시지를 신고하면 그 메시지의 원문과 함께 관리자의 신고 목록에 올린다(IMP-101).
package kr.timebar.diary.chat.api;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import kr.timebar.diary.chat.application.ChatService;
import kr.timebar.diary.chat.domain.ChatModels.Message;
import kr.timebar.diary.chat.infrastructure.redis.ChatEphemeral;
import kr.timebar.diary.common.ApiResponse;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.operations.ReportIntake;
import kr.timebar.diary.security.CurrentUser;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/chat")
@ConditionalOnProperty(name = "app.chat.enabled", havingValue = "true")
public class ChatReportController {
    public record Report(@NotBlank @Size(max = 200) String reason) {}

    private final ChatService service;
    private final ChatEphemeral redis;
    private final FeatureStore store;
    private final ReportIntake intake;

    public ChatReportController(ChatService service, ChatEphemeral redis, FeatureStore store, ReportIntake intake) {
        this.service = service; this.redis = redis; this.store = store; this.intake = intake;
    }

    /** 관리자는 대화방을 볼 수 없다. 신고한 메시지 하나의 원문만 복사해 준다. */
    @PostMapping("/rooms/{id}/messages/{messageId}/report")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<Void> report(@PathVariable String id, @PathVariable String messageId, @Valid @RequestBody Report body) {
        String user = CurrentUser.id();
        redis.limit(user, "report", 10, 60);
        String sender = service.received(user, id, messageId).senderId();
        intake.file(user, sender, "이미 신고한 메시지예요.", () -> store.optional(user, FeatureType.MODERATION, messageId).isPresent(),
                () -> {
                    Message message = service.received(user, id, messageId);
                    return store.create(user, FeatureType.MODERATION, messageId, Map.of("roomId", id, "messageId", messageId, "senderId", sender,
                            "messageBody", message.body(), "sentAt", message.createdAt().toString(), "reason", body.reason().strip()));
                });
        return ApiResponse.ok(null, "신고했어요. 운영자가 확인해요.");
    }
}
