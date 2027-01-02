// 커뮤니티 제재의 관리자 API와 본인의 이용 제한 조회를 제공한다. 권한은 서비스가 확인한다.
package kr.timebar.diary.operations;

import kr.timebar.diary.common.ApiResponse;
import kr.timebar.diary.common.LockRetry;
import kr.timebar.diary.security.CurrentUser;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api")
public class SanctionController {
    private final SanctionAdminService sanctions;
    private final SanctionGate gate;

    public SanctionController(SanctionAdminService sanctions, SanctionGate gate) { this.sanctions = sanctions; this.gate = gate; }

    @GetMapping("/admin/sanctions")
    public ApiResponse<?> list(@RequestParam(defaultValue = "active") String state, @RequestParam(required = false) String userId,
                               @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.ok(sanctions.list(state, userId, page, size));
    }

    @PostMapping("/admin/sanctions")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<?> create(@RequestBody Map<String, Object> body) { return ApiResponse.ok(LockRetry.once(() -> sanctions.create(body))); }

    @PutMapping("/admin/sanctions/{id}/lift")
    public ApiResponse<?> lift(@PathVariable String id, @RequestBody Map<String, Object> body) { return ApiResponse.ok(LockRetry.once(() -> sanctions.lift(id, body))); }

    @GetMapping("/user/community-restriction")
    public ApiResponse<?> mine() { return ApiResponse.ok(gate.current(CurrentUser.id()).orElse(null)); }
}
