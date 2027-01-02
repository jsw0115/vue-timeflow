// 관리자 새 글 목록과 지우기 API를 제공한다. 권한은 서비스가 확인한다.
package kr.timebar.diary.operations;

import kr.timebar.diary.common.ApiResponse;
import kr.timebar.diary.common.LockRetry;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/admin/posts")
public class AdminPostController {
    private final AdminPostService posts;

    public AdminPostController(AdminPostService posts) { this.posts = posts; }

    @GetMapping("/community")
    public ApiResponse<?> community(@RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) { return ApiResponse.ok(posts.communityPosts(page, size)); }

    @DeleteMapping("/community/{communityId}/{postId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void removeCommunity(@PathVariable String communityId, @PathVariable String postId, @RequestParam long version) {
        LockRetry.once(() -> { posts.removeCommunityPost(communityId, postId, version); return null; });
    }

    @GetMapping("/mentor")
    public ApiResponse<?> mentor(@RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) { return ApiResponse.ok(posts.mentorPosts(page, size)); }

    @DeleteMapping("/mentor/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void removeMentor(@PathVariable String id, @RequestParam long version) {
        LockRetry.once(() -> { posts.removeMentorPost(id, version); return null; });
    }
}
