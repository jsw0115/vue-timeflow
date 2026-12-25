// 2단계 코드가 맞은 답. 로그인·다시 확인·앱 바꾸기·복구 코드 다시 받기가 함께 쓴다.
package kr.timebar.diary.auth.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.List;

/** 앞의 네 칸은 로그인할 때만, recoveryCodes는 새로 만들었을 때만, 뒤의 두 칸은 코드를 확인했을 때만 있다. null인 칸은 보내지 않는다. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record TwoFactorResponse(
        String userId,
        String email,
        String nickname,
        String role,
        String accessToken,
        String refreshToken,
        List<String> recoveryCodes,
        Integer failedBefore,
        Integer recoveryLeft
) {
}
