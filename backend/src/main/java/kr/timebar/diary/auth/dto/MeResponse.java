package kr.timebar.diary.auth.dto;

import java.util.List;

/** role은 예전 값(USER·ADMIN), roles는 계정이 가진 역할 목록이다(S1). 모든 계정의 기본인 사용자는 roles에 넣지 않는다. */
public record MeResponse(String userId, String email, String nickname, String role, List<String> roles) {
    public MeResponse withRoles(List<String> value) { return new MeResponse(userId, email, nickname, role, value); }
}
