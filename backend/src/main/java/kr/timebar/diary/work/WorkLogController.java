// 업무일지(와 수정 이력)·차주 계획·주간보고 양식·단가·실적 분류·공수 계산표·인계 문서 API를 제공한다. 없는 기록의 조회는 data가 null이다.
package kr.timebar.diary.work;

import kr.timebar.diary.common.ApiResponse;
import kr.timebar.diary.security.CurrentUser;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/work")
public class WorkLogController {
    private final WorkLogService logs;
    public WorkLogController(WorkLogService logs) { this.logs = logs; }

    @GetMapping("/days")
    public ApiResponse<?> days(@RequestParam String from, @RequestParam String to) { return ApiResponse.ok(logs.days(CurrentUser.id(), from, to)); }
    @PutMapping("/logs/{date}")
    public ApiResponse<?> saveLog(@PathVariable String date, @RequestBody Map<String, Object> body) { return ApiResponse.ok(logs.saveLog(CurrentUser.id(), date, body)); }
    @DeleteMapping("/logs/{date}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteLog(@PathVariable String date, @RequestParam long version) { logs.deleteLog(CurrentUser.id(), date, version); }
    @GetMapping("/logs/{date}/history")
    public ApiResponse<?> history(@PathVariable String date) { return ApiResponse.ok(logs.history(CurrentUser.id(), date)); }
    @DeleteMapping("/logs/{date}/history")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void clearHistory(@PathVariable String date) { logs.clearHistory(CurrentUser.id(), date); }
    @GetMapping("/weeks/{monday}")
    public ApiResponse<?> week(@PathVariable String monday) { return ApiResponse.ok(logs.week(CurrentUser.id(), monday)); }
    @PutMapping("/weeks/{monday}")
    public ApiResponse<?> saveWeek(@PathVariable String monday, @RequestBody Map<String, Object> body) { return ApiResponse.ok(logs.saveWeek(CurrentUser.id(), monday, body)); }
    @GetMapping("/report-template")
    public ApiResponse<?> template() { return ApiResponse.ok(logs.template(CurrentUser.id())); }
    @PutMapping("/report-template")
    public ApiResponse<?> saveTemplate(@RequestBody Map<String, Object> body) { return ApiResponse.ok(logs.saveTemplate(CurrentUser.id(), body)); }
    @DeleteMapping("/report-template")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void resetTemplate(@RequestParam(required = false) Long version) { logs.resetTemplate(CurrentUser.id(), version); }
    @GetMapping("/rates")
    public ApiResponse<?> rates() { return ApiResponse.ok(logs.rates(CurrentUser.id())); }
    @PutMapping("/rates")
    public ApiResponse<?> saveRates(@RequestBody Map<String, Object> body) { return ApiResponse.ok(logs.saveRates(CurrentUser.id(), body)); }
    @GetMapping("/classify/{kind}")
    public ApiResponse<?> classify(@PathVariable String kind) { return ApiResponse.ok(logs.classify(CurrentUser.id(), kind)); }
    @PutMapping("/classify/{kind}")
    public ApiResponse<?> saveClassify(@PathVariable String kind, @RequestBody Map<String, Object> body) { return ApiResponse.ok(logs.saveClassify(CurrentUser.id(), kind, body)); }
    @GetMapping("/labor/{month}")
    public ApiResponse<?> labor(@PathVariable String month) { return ApiResponse.ok(logs.labor(CurrentUser.id(), month)); }
    @PutMapping("/labor/{month}")
    public ApiResponse<?> saveLabor(@PathVariable String month, @RequestBody Map<String, Object> body) { return ApiResponse.ok(logs.saveLabor(CurrentUser.id(), month, body)); }
    @PostMapping("/labor/{month}/confirm")
    public ApiResponse<?> confirmLabor(@PathVariable String month, @RequestBody Map<String, Object> body) { return ApiResponse.ok(logs.confirmLabor(CurrentUser.id(), month, body, true)); }
    @PostMapping("/labor/{month}/unlock")
    public ApiResponse<?> unlockLabor(@PathVariable String month, @RequestBody Map<String, Object> body) { return ApiResponse.ok(logs.confirmLabor(CurrentUser.id(), month, body, false)); }
    @GetMapping("/handovers")
    public ApiResponse<?> handovers(@RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) { return ApiResponse.ok(logs.handovers(CurrentUser.id(), page, size)); }
    @PostMapping("/handovers")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<?> createHandover(@RequestHeader(value = "Idempotency-Key", required = false) String key, @RequestBody Map<String, Object> body) { return ApiResponse.ok(logs.createHandover(CurrentUser.id(), body, key)); }
    @DeleteMapping("/handovers/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteHandover(@PathVariable String id, @RequestParam long version) { logs.deleteHandover(CurrentUser.id(), id, version); }
}
