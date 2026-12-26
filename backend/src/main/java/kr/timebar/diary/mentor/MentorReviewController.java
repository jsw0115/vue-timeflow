// 선배 심사·증빙 내려받기·자격 해제 관리자 API를 제공한다(권한은 서비스가 확인한다).
package kr.timebar.diary.mentor;

import kr.timebar.diary.common.ApiResponse;
import kr.timebar.diary.work.PortfolioAttachmentController;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/admin/mentor")
public class MentorReviewController {
    private final MentorReviewService reviews;

    public MentorReviewController(MentorReviewService reviews) { this.reviews = reviews; }

    @GetMapping("/applications")
    public ApiResponse<?> applications() { return ApiResponse.ok(reviews.applications()); }

    @PutMapping("/applications/{id}")
    public ApiResponse<?> decide(@PathVariable String id, @RequestBody Map<String, Object> body) { return ApiResponse.ok(reviews.decide(id, body)); }

    @GetMapping("/applications/{id}/evidence/{fileId}")
    public ResponseEntity<byte[]> evidence(@PathVariable String id, @PathVariable String fileId) {
        return PortfolioAttachmentController.fileResponse(reviews.evidence(id, fileId));
    }

    @GetMapping("/mentors")
    public ApiResponse<?> mentors() { return ApiResponse.ok(reviews.mentors()); }

    @DeleteMapping("/mentors/{userId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void revoke(@PathVariable String userId) { reviews.revokeMentor(userId); }
}
