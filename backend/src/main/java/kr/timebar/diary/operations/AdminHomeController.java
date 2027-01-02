// 관리자 첫 화면의 수를 제공한다. 권한은 서비스가 확인한다.
package kr.timebar.diary.operations;

import kr.timebar.diary.common.ApiResponse;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin")
public class AdminHomeController {
    private final AdminHomeService home;

    public AdminHomeController(AdminHomeService home) { this.home = home; }

    @GetMapping("/home")
    public ApiResponse<?> home() { return ApiResponse.ok(home.home()); }
}
