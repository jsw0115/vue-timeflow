// 선배 글·프로필 신고 API와 관리자의 신고 목록·작성자 확인·처리 API를 제공한다(권한은 서비스가 확인한다).
package kr.timebar.diary.mentor;

import kr.timebar.diary.common.ApiResponse;
import kr.timebar.diary.common.LockRetry;
import kr.timebar.diary.security.CurrentUser;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api")
public class MentorReportController {
    private final MentorReportService reports;

    public MentorReportController(MentorReportService reports) { this.reports = reports; }

    @PostMapping("/mentor/reports")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<?> report(@RequestBody Map<String, Object> body) { return ApiResponse.ok(reports.report(CurrentUser.id(), body)); }

    @GetMapping("/admin/mentor/reports")
    public ApiResponse<?> list(@RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) { return ApiResponse.ok(reports.list(page, size)); }

    @PostMapping("/admin/mentor/reports/{id}/author")
    public ApiResponse<?> author(@PathVariable String id) { return ApiResponse.ok(reports.author(id)); }

    @PutMapping("/admin/mentor/reports/{id}")
    public ApiResponse<?> handle(@PathVariable String id, @RequestBody Map<String, Object> body) { return ApiResponse.ok(LockRetry.once(() -> reports.handle(id, body))); }
}
