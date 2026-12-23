// 그룹의 팀 결과물 추가·수정·삭제, 공개 승인, 내 포트폴리오로 가져오기 API를 제공한다(PR-26 ③).
package kr.timebar.diary.contract;

import kr.timebar.diary.social.TeamResultService;
import kr.timebar.diary.common.ApiResponse;
import kr.timebar.diary.security.CurrentUser;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.HttpStatus;
import java.util.Map;

@RestController
@RequestMapping("/api/share/groups/{id}/team-results")
public class TeamResultController {
    private final TeamResultService service;
    public TeamResultController(TeamResultService service) { this.service = service; }

    @GetMapping
    public ApiResponse<?> list(@PathVariable String id) { return ApiResponse.ok(service.list(CurrentUser.id(), id)); }
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<?> create(@PathVariable String id, @RequestBody Map<String,Object> body) { return ApiResponse.ok(service.create(CurrentUser.id(), id, body)); }
    @PutMapping("/{resultId}")
    public ApiResponse<?> update(@PathVariable String id, @PathVariable String resultId, @RequestBody Map<String,Object> body) { return ApiResponse.ok(service.update(CurrentUser.id(), id, resultId, body)); }
    @DeleteMapping("/{resultId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable String id, @PathVariable String resultId, @RequestParam long version) { service.delete(CurrentUser.id(), id, resultId, version); }
    @PutMapping("/{resultId}/approval")
    public ApiResponse<?> approve(@PathVariable String id, @PathVariable String resultId, @RequestBody Map<String,Object> body) { return ApiResponse.ok(service.approve(CurrentUser.id(), id, resultId, body)); }
    @DeleteMapping("/{resultId}/approval")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void revoke(@PathVariable String id, @PathVariable String resultId) { service.revoke(CurrentUser.id(), id, resultId); }
    @PostMapping("/{resultId}/copy")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<?> copy(@PathVariable String id, @PathVariable String resultId) { return ApiResponse.ok(service.copy(CurrentUser.id(), id, resultId)); }
}
