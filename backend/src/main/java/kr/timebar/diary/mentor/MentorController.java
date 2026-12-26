// 선배 인증 신청·내 상태·대기 신청 취소 API를 제공한다(로그인한 본인 것만 다룬다).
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

@RestController
@RequestMapping("/api/mentor")
public class MentorController {
    private final MentorApplicationService applications;

    public MentorController(MentorApplicationService applications) { this.applications = applications; }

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
}
