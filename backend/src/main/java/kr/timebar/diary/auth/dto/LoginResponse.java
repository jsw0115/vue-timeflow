package kr.timebar.diary.auth.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

/** 토큰을 받는 답은 앞의 여섯 칸만, 코드를 확인해야 하는 계정의 비밀번호만 맞은 답(twoFactor는 code, 등록 전 관리자는 setup)과 임시 비밀번호가 맞은 답(newPassword)은 twoFactor와 challenge(확인표)만 있다. null인 칸은 보내지 않는다. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record LoginResponse(
        String userId,
        String email,
        String nickname,
        String role,
        String accessToken,
        String refreshToken,
        String twoFactor,
        String challenge
) {
}
