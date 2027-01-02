// 개인 문의 접수와 게시된 공지·콘텐츠 조회 API를 제공한다.
package kr.timebar.diary.operations;

import kr.timebar.diary.feature.*;
import kr.timebar.diary.records.DayPolicy;
import kr.timebar.diary.records.RecordService;
import kr.timebar.diary.common.ApiResponse;
import kr.timebar.diary.security.CurrentUser;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import java.time.Instant;
import java.util.*;

@RestController
@RequestMapping("/api")
public class SupportController {
    private final RecordService records;
    private final FeatureStore store;
    private final DayPolicy days;
    private final LiveLogin liveLogin;
    private final SupportScreenshots screenshots;
    public SupportController(RecordService records, FeatureStore store, DayPolicy days, LiveLogin liveLogin, SupportScreenshots screenshots) { this.records = records; this.store = store; this.days = days; this.liveLogin = liveLogin; this.screenshots = screenshots; }
    @GetMapping("/support/tickets")
    public ApiResponse<?> tickets(@RequestParam(defaultValue="0") int page, @RequestParam(defaultValue="20") int size) {
        String user = CurrentUser.id();
        var found = records.list(user, FeatureType.TICKET, null, null, null, null, page, size);
        var counts = screenshots.counts(user, Instant.now());
        return ApiResponse.ok(new FeaturePage(found.items().stream().map(row -> SupportScreenshots.counted(row, counts.getOrDefault(row.get("id").toString(), 0))).toList(), found.page(), found.size(), found.total()));
    }
    @PostMapping(value = "/support/tickets", consumes = MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public ApiResponse<?> ticket(@RequestBody Map<String,Object> body) {
        liveLogin.require();
        String user = CurrentUser.id();
        screenshots.checkDailyTickets(user, Instant.now());
        return ApiResponse.ok(SupportScreenshots.counted(records.create(user, FeatureType.TICKET, body), 0));
    }
    /** 스크린샷을 붙인 버그 제보. 그림을 다시 만드는 동안 계정 행을 잠그지 않게 여기서는 트랜잭션을 열지 않는다. */
    @PostMapping(value = "/support/tickets", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<?> ticketWithScreenshots(@RequestPart("ticket") Map<String,Object> ticket, @RequestPart("files") List<MultipartFile> files) {
        String user = CurrentUser.id();
        if (!"BUG".equals(ticket.get("category"))) FeatureInput.fail("스크린샷은 버그 제보에만 붙일 수 있어요.");
        screenshots.check(user, ticket, files.size(), Instant.now());
        return ApiResponse.ok(screenshots.create(user, ticket, screenshots.prepare(user, files), Instant.now()));
    }
    /** 이 문의에 붙인 스크린샷을 모두 지운다. 이미 지웠어도 204다. */
    @DeleteMapping("/support/tickets/{id}/screenshots")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void removeScreenshots(@PathVariable String id) {
        liveLogin.require();
        String user = CurrentUser.id();
        store.get(user, FeatureType.TICKET, id);
        screenshots.remove(user, id);
    }
    @GetMapping("/notices")
    public ApiResponse<?> notices() {
        String today = days.today(CurrentUser.id()).toString();
        return ApiResponse.ok(store.all(FeatureStore.SYSTEM, FeatureType.NOTICE).stream().filter(row -> Boolean.TRUE.equals(row.get("published")))
                .filter(row -> FeatureInput.text(row, "from").isEmpty() || FeatureInput.text(row, "from").compareTo(today) <= 0)
                .filter(row -> FeatureInput.text(row, "to").isEmpty() || FeatureInput.text(row, "to").compareTo(today) >= 0).toList());
    }
    @GetMapping("/content")
    public ApiResponse<?> content() { CurrentUser.id(); return ApiResponse.ok(store.all(FeatureStore.SYSTEM, FeatureType.CONTENT).stream().filter(row -> Boolean.TRUE.equals(row.get("live"))).toList()); }
}
