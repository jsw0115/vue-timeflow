// 같이 하기 API. 채팅을 끈 서버에서도 주소는 있고 503으로 답한다(DEC-266).
package kr.timebar.diary.focus;

import kr.timebar.diary.chat.infrastructure.redis.ChatEphemeral;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ApiResponse;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.feature.FeatureInput;
import kr.timebar.diary.security.CurrentUser;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.dao.DataAccessException;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Collections;
import java.util.Map;
import java.util.Set;

@RestController
@RequestMapping("/api/focus")
public class FocusRoomController {
    private static final String RECORDING_ID = "[a-zA-Z0-9_-]{16,80}";

    private final ObjectProvider<FocusRoomService> service;
    private final ObjectProvider<ChatEphemeral> limits;

    public FocusRoomController(ObjectProvider<FocusRoomService> service, ObjectProvider<ChatEphemeral> limits) {
        this.service = service; this.limits = limits;
    }

    @GetMapping("/room")
    public ApiResponse<Map<String,String>> current() {
        var focus = open("focus-read", 60);
        return ApiResponse.ok(Collections.singletonMap("roomId", focus.current(CurrentUser.id())));
    }

    @GetMapping("/rooms/{roomId}")
    public ApiResponse<FocusRoomService.FocusRoom> room(@PathVariable String roomId) {
        var focus = open("focus-read", 60);
        return ApiResponse.ok(focus.room(CurrentUser.id(), roomId));
    }

    @PutMapping("/rooms/{roomId}")
    public ApiResponse<FocusRoomService.FocusRoom> put(@PathVariable String roomId, @RequestBody Map<String,Object> body) {
        var focus = open("focus-put", 30);
        FeatureInput.keys(body, Set.of("recordingId", "join"));
        if (!(body.get("recordingId") instanceof String recordingId && recordingId.matches(RECORDING_ID) && body.get("join") instanceof Boolean join))
            throw new ApiException(ErrorCode.VALIDATION_FAILED, "recordingId와 join을 확인해 주세요.");
        return ApiResponse.ok(focus.put(CurrentUser.id(), roomId, recordingId, join));
    }

    @DeleteMapping("/rooms/{roomId}")
    public ResponseEntity<Void> leave(@PathVariable String roomId) {
        open("focus-delete", 30).leave(CurrentUser.id(), roomId);
        return ResponseEntity.noContent().build();
    }

    /** 서비스가 있는지 보고 계정의 분당 한도를 센다. */
    private FocusRoomService open(String purpose, int perMinute) {
        var focus = service.getIfAvailable();
        if (focus == null) throw new ApiException(ErrorCode.SERVICE_UNAVAILABLE, "이 서버에서는 같이 하기를 쓸 수 없어요.");
        try { limits.getObject().limit(CurrentUser.id(), purpose, perMinute, 60); }
        catch (DataAccessException unavailable) { throw new ApiException(ErrorCode.SERVICE_UNAVAILABLE, "같이 하기를 잠시 쓸 수 없어요."); }
        return focus;
    }
}
