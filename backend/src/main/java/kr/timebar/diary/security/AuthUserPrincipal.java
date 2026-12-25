package kr.timebar.diary.security;

/**
 * JWT 클레임에서 복원한 인증 주체. SecurityContext의 Authentication#getPrincipal()로 전달된다.
 * a2는 관리자가 2단계 코드를 맞힌 시각(초), sid는 그 로그인의 refresh 묶음 ID다. 일반 사용자는 둘 다 null이다.
 */
public record AuthUserPrincipal(String userId, String email, String role, Long a2, String sid) {
    public AuthUserPrincipal(String userId, String email, String role) {
        this(userId, email, role, null, null);
    }
}
