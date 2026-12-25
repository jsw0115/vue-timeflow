package kr.timebar.diary.auth.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

/** 토큰을 받는 답은 앞의 여섯 칸만, 관리자의 비밀번호만 맞은 답은 twoFactor(code·setup)와 challenge(확인표)만 있다. null인 칸은 보내지 않는다. */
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
