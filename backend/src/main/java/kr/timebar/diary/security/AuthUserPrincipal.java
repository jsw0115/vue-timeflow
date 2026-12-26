package kr.timebar.diary.security;

/**
 * JWT 클레임에서 복원한 인증 주체. SecurityContext의 Authentication#getPrincipal()로 전달된다.
 * a2는 관리자가 2단계 코드를 맞힌 시각(초)이고 일반 사용자는 null이다. sid는 그 로그인의 refresh 묶음 ID이고 토큰에 칸이 없으면 null이다.
 * authVersion은 토큰의 계정 버전이다. 새 로그인을 주는 요청은 계정을 잠근 뒤 이 값을 다시 견준다. 모르면 -1이라 어느 계정과도 맞지 않는다.
 */
public record AuthUserPrincipal(String userId, String email, String role, Long a2, String sid, long authVersion) {
    public AuthUserPrincipal(String userId, String email, String role) {
        this(userId, email, role, null, null, -1);
    }
}
