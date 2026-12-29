// 선배 팁·질문의 목록·상세·쓰기·고치기·지우기, 답변·댓글·채택, 도움됐어요·비슷한 질문과 글쓰기 규칙 동의 API를 제공한다.
package kr.timebar.diary.mentor;

import kr.timebar.diary.common.ApiResponse;
import kr.timebar.diary.security.CurrentUser;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/mentor")
public class MentorContentController {
    private final MentorContentService content;

    public MentorContentController(MentorContentService content) {
        this.content = content;
    }

    @PostMapping("/rules/agreement")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void agree() { content.agree(CurrentUser.id()); }

    @GetMapping("/posts")
    public ApiResponse<?> list(@RequestParam(required = false) String kind, @RequestParam(required = false) String topic,
                               @RequestParam(required = false) String jobGroup, @RequestParam(required = false) String q,
                               @RequestParam(defaultValue = "latest") String sort, @RequestParam(defaultValue = "0") int page) {
        return ApiResponse.ok(content.list(CurrentUser.id(), kind, topic, jobGroup, q, sort, page));
    }

    @GetMapping("/posts/{id}")
    public ApiResponse<?> get(@PathVariable String id) { return ApiResponse.ok(content.get(CurrentUser.id(), id)); }

    /** 모르는 칸을 거절하도록 Map으로 받는다. */
    @PostMapping("/posts")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<?> create(@RequestBody Map<String, Object> body) { return ApiResponse.ok(content.create(CurrentUser.id(), body)); }

    @PutMapping("/posts/{id}")
    public ApiResponse<?> update(@PathVariable String id, @RequestBody Map<String, Object> body) { return ApiResponse.ok(content.update(CurrentUser.id(), id, body)); }

    @DeleteMapping("/posts/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable String id) { content.delete(CurrentUser.id(), id); }

    @PostMapping("/posts/{id}/replies")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<?> reply(@PathVariable String id, @RequestBody Map<String, Object> body) { return ApiResponse.ok(content.reply(CurrentUser.id(), id, body)); }

    @PutMapping("/replies/{id}")
    public ApiResponse<?> updateReply(@PathVariable String id, @RequestBody Map<String, Object> body) { return ApiResponse.ok(content.updateReply(CurrentUser.id(), id, body)); }

    @DeleteMapping("/replies/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteReply(@PathVariable String id) { content.deleteReply(CurrentUser.id(), id); }

    @PutMapping("/posts/{id}/accepted")
    public ApiResponse<?> accept(@PathVariable String id, @RequestBody Map<String, Object> body) { return ApiResponse.ok(content.accept(CurrentUser.id(), id, body)); }

    @PutMapping("/helpful/{kind}/{id}")
    public ApiResponse<?> helpful(@PathVariable String kind, @PathVariable String id) { return ApiResponse.ok(content.helpful(CurrentUser.id(), kind, id, true)); }

    @DeleteMapping("/helpful/{kind}/{id}")
    public ApiResponse<?> unhelpful(@PathVariable String kind, @PathVariable String id) { return ApiResponse.ok(content.helpful(CurrentUser.id(), kind, id, false)); }

    @GetMapping("/questions/similar")
    public ApiResponse<?> similar(@RequestParam String title) { return ApiResponse.ok(content.similar(CurrentUser.id(), title)); }
}
