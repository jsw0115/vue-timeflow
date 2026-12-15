// 포트폴리오 항목 첨부 파일의 올리기·목록·공개 여부·삭제·내려받기 API를 제공한다(내 첨부만 다룬다).
package kr.timebar.diary.work;

import kr.timebar.diary.common.ApiResponse;
import kr.timebar.diary.feature.FeatureInput;
import kr.timebar.diary.security.CurrentUser;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.Set;

@RestController
@RequestMapping("/api/work/portfolio-attachments")
public class PortfolioAttachmentController {
    private final PortfolioAttachmentService attachments;
    public PortfolioAttachmentController(PortfolioAttachmentService attachments) { this.attachments = attachments; }

    @GetMapping
    public ApiResponse<?> list(@RequestParam(required=false) String itemId) { return ApiResponse.ok(attachments.list(CurrentUser.id(), itemId)); }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<?> upload(@RequestPart MultipartFile file, @RequestParam String itemId) throws IOException {
        return ApiResponse.ok(attachments.upload(CurrentUser.id(), itemId, file.getOriginalFilename(), file.getBytes()));
    }

    @PutMapping("/{id}")
    public ApiResponse<?> share(@PathVariable String id, @RequestBody Map<String, Object> body) {
        FeatureInput.keys(body, Set.of("shared"));
        if (!(body.get("shared") instanceof Boolean)) FeatureInput.fail("shared는 true 또는 false여야 합니다.");
        return ApiResponse.ok(attachments.setShared(CurrentUser.id(), id, (Boolean) body.get("shared")));
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable String id) { attachments.delete(CurrentUser.id(), id); }

    @GetMapping("/{id}/download")
    public ResponseEntity<byte[]> download(@PathVariable String id) { return fileResponse(attachments.download(CurrentUser.id(), id)); }

    /**
     * 내려받기 응답. 내용 형식을 알리지 않고(octet-stream) 첨부로만 내려 브라우저가 열어 실행하지 못하게 한다.
     * 공개 쪽 내려받기도 같은 헤더를 쓰도록 공개 메서드로 둔다.
     */
    public static ResponseEntity<byte[]> fileResponse(PortfolioAttachmentService.Download file) {
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_OCTET_STREAM)
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(file.name(), StandardCharsets.UTF_8).build().toString())
                .header("X-Content-Type-Options", "nosniff").header("Content-Security-Policy", "default-src 'none'; sandbox")
                .header(HttpHeaders.CACHE_CONTROL, "no-store").body(file.content());
    }
}
