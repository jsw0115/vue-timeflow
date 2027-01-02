// 커뮤니티 신고 접수와 관리자 신고 처리를 권한에 맞게 제공한다.
package kr.timebar.diary.operations;

import kr.timebar.diary.feature.*;
import kr.timebar.diary.social.SocialService;
import kr.timebar.diary.security.CurrentUser;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ApiResponse;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.LockRetry;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.HttpStatus;
import java.util.*;
import java.util.function.Supplier;

@RestController
@RequestMapping("/api")
public class ModerationController {
    private final FeatureStore store;
    private final SocialService social;
    private final AdminService admin;
    private final ReportIntake intake;
    public ModerationController(FeatureStore store, SocialService social, AdminService admin, ReportIntake intake) { this.store = store; this.social = social; this.admin = admin; this.intake = intake; }
    @PostMapping("/communities/{id}/posts/{postId}/report")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<?> report(@PathVariable String id, @PathVariable String postId, @RequestBody Map<String,Object> body) {
        FeatureInput.keys(body, Set.of("reason")); social.require(CurrentUser.id(), FeatureType.COMMUNITY, id, false);
        return ApiResponse.ok(file(postId, () -> store.get(id, FeatureType.POST, postId), Map.of("communityId", id, "postId", postId, "reason", reason(body))));
    }
    @PostMapping("/communities/{id}/posts/{postId}/comments/{commentId}/report")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<?> reportComment(@PathVariable String id, @PathVariable String postId, @PathVariable String commentId, @RequestBody Map<String,Object> body) {
        FeatureInput.keys(body, Set.of("reason")); social.require(CurrentUser.id(), FeatureType.COMMUNITY, id, false);
        if (!postId.equals(store.get(id, FeatureType.COMMENT, commentId).get("postId"))) throw new ApiException(ErrorCode.NOT_FOUND);
        return ApiResponse.ok(file(commentId, () -> store.get(id, FeatureType.COMMENT, commentId), Map.of("communityId", id, "postId", postId, "commentId", commentId, "reason", reason(body))));
    }
    /** 닉네임, 프로필, 반복되는 행동처럼 글 하나로 가리킬 수 없는 신고다. 처리한 뒤에는 같은 사람을 다시 신고할 수 있다. */
    @PostMapping("/users/{userId}/report")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<?> reportUser(@PathVariable String userId, @RequestBody Map<String,Object> body) {
        FeatureInput.keys(body, Set.of("reason")); String me = CurrentUser.id();
        if (me.equals(userId)) FeatureInput.fail("자신은 신고할 수 없습니다.");
        if (!social.exists(userId)) throw new ApiException(ErrorCode.NOT_FOUND);
        String reason = reason(body);
        return ApiResponse.ok(intake.file(me, "", "이미 신고했어요. 운영자가 확인하고 있어요.",
                () -> store.all(me, FeatureType.MODERATION).stream().anyMatch(row -> userId.equals(row.get("targetUserId")) && !row.containsKey("decision")),
                () -> store.create(me, FeatureType.MODERATION, Map.of("targetUserId", userId, "reason", reason))));
    }
    private static String reason(Map<String,Object> body) {
        String reason = FeatureInput.requiredText(body, "reason"); if (reason.length() > 200) FeatureInput.fail("신고 사유는 최대 200자입니다.");
        return reason;
    }
    /** 기록 번호를 신고한 글의 번호로 둬 한 사람이 같은 글을 한 번만 신고하게 한다. */
    private Map<String,Object> file(String id, Supplier<Map<String,Object>> target, Map<String,Object> data) {
        String me = CurrentUser.id(), author = Objects.toString(target.get().get("authorId"), "");
        return ReportedWording.remove(intake.file(me, author, "이미 신고한 글이에요.", () -> store.optional(me, FeatureType.MODERATION, id).isPresent(),
                () -> store.create(me, FeatureType.MODERATION, id, ReportedWording.add(data, target.get()))));
    }
    @GetMapping("/admin/moderation")
    public ApiResponse<?> list(@RequestParam(defaultValue = "pending") String state, @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.ok(admin.moderation(state, page, size));
    }
    @PutMapping("/admin/moderation/{id}")
    public ApiResponse<?> decide(@PathVariable String id, @RequestBody Map<String,Object> body) { return ApiResponse.ok(LockRetry.once(() -> admin.moderate(id, body))); }
}
