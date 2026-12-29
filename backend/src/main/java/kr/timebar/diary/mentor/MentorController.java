// 선배 인증 신청·내 상태·대기 신청 취소·본인 프로필(로그인한 본인 것)과 남이 보는 프로필 API를 제공한다.
package kr.timebar.diary.mentor;

import kr.timebar.diary.common.ApiResponse;
import kr.timebar.diary.security.CurrentUser;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/mentor")
public class MentorController {
    private final MentorApplicationService applications;

    private final MentorProfileService profiles;

    public MentorController(MentorApplicationService applications, MentorProfileService profiles) {
        this.applications = applications;
        this.profiles = profiles;
    }

    @GetMapping("/me")
    public ApiResponse<?> mine() { return ApiResponse.ok(applications.mine(CurrentUser.id())); }

    /** 빠진 값도 서비스가 같은 안내 문구의 400으로 답하도록 모두 선택으로 받는다. */
    @PostMapping(value = "/applications", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<?> apply(@RequestPart(required = false) List<MultipartFile> files, @RequestParam(required = false) String company,
                                @RequestParam(required = false) String jobGroup, @RequestParam(required = false) String yearsBand,
                                @RequestParam(defaultValue = "false") boolean consent) throws IOException {
        String userId = CurrentUser.id();
        var uploads = new ArrayList<MentorApplicationService.Upload>();
        if (files != null) for (var file : files) uploads.add(new MentorApplicationService.Upload(file.getOriginalFilename(), file.getBytes()));
        return ApiResponse.ok(applications.apply(userId, company, jobGroup, yearsBand, consent, uploads));
    }

    @DeleteMapping("/applications/pending")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void cancel() { applications.cancel(CurrentUser.id()); }

    @GetMapping("/profile")
    public ApiResponse<?> profile() { return ApiResponse.ok(profiles.get(CurrentUser.id())); }

    /** 모르는 칸을 거절하도록 Map으로 받는다. */
    @PutMapping("/profile")
    public ApiResponse<?> saveProfile(@RequestBody Map<String, Object> body) { return ApiResponse.ok(profiles.save(CurrentUser.id(), body)); }

    @GetMapping("/users/{userId}")
    public ApiResponse<?> publicProfile(@PathVariable String userId) { return ApiResponse.ok(profiles.publicProfile(CurrentUser.id(), userId)); }
}
