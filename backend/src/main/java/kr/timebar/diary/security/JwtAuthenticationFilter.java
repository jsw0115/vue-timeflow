package kr.timebar.diary.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import kr.timebar.diary.auth.UserRole;
import kr.timebar.diary.common.ApiException;
import org.springframework.lang.NonNull;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/** Authorization: Bearer 헤더의 액세스 토큰을 검증해 SecurityContext에 인증 정보를 채우는 stateless 필터. */
public class JwtAuthenticationFilter extends OncePerRequestFilter {
    /** 2단계 코드를 8시간 안에 확인한 토큰의 권한(DEC-155). */
    static final String CHECKED = "ADMIN_2FA";
    /** 10분 안에 확인한 토큰의 권한. 계정·역할과 인증 앱을 바꿀 때 필요하다. */
    static final String CHECKED_RECENTLY = "ADMIN_2FA_RECENT";
    private static final Duration CHECK_TTL = Duration.ofHours(8), RECENT_TTL = Duration.ofMinutes(10);
    private final JwtTokenProvider jwtTokenProvider;
    private final kr.timebar.diary.auth.UserRepository users;
    private final kr.timebar.diary.auth.RefreshTokenRepository tokens;
    private final boolean twoFactor;

    public JwtAuthenticationFilter(JwtTokenProvider jwtTokenProvider, kr.timebar.diary.auth.UserRepository users, kr.timebar.diary.auth.RefreshTokenRepository tokens, boolean twoFactor) {
        this.jwtTokenProvider = jwtTokenProvider;
        this.users = users;
        this.tokens = tokens;
        this.twoFactor = twoFactor;
    }

    @Override
    protected void doFilterInternal(@NonNull HttpServletRequest request, @NonNull HttpServletResponse response, @NonNull FilterChain filterChain)
            throws ServletException, IOException {
        String header = request.getHeader("Authorization");
        if (header != null && header.startsWith("Bearer ")) {
            String token = header.substring(7);
            try {
                Claims claims = jwtTokenProvider.parse(token);
                if ("access".equals(claims.get("typ", String.class))) {
                    String userId = claims.getSubject();
                    String email = claims.get("email", String.class);
                    String role = claims.get("role", String.class);
                    var account = users.findById(userId).orElse(null);
                    Object rawVersion = claims.get("av");
                    long version = rawVersion instanceof Number value ? value.longValue() : 0;
                    if (account == null || !account.isActive() || account.getAuthVersion() != version || !account.getRole().name().equals(role)) {
                        throw new IllegalArgumentException("폐기되었거나 비활성 계정의 토큰입니다.");
                    }
                    String sid = claims.get("sid", String.class);
                    // 끊거나 로그아웃한 로그인은 다음 요청부터 막는다(DEC-274). 갱신은 옛 토큰의 폐기와 새 토큰을 한 번에 커밋해, 이어 쓰는 로그인은 언제나 살아 있다
                    if (sid != null && !tokens.existsLiveFamily(userId, sid)) {
                        throw new IllegalArgumentException("끝난 로그인의 토큰입니다.");
                    }
                    Long a2 = JwtTokenProvider.checkedAt(claims);
                    if (twoFactor && account.getRole() == UserRole.ADMIN && a2 == null) {
                        throw new IllegalArgumentException("2단계 인증을 켜기 전에 받은 관리자 토큰입니다.");
                    }
                    var authorities = new ArrayList<>(List.of(new SimpleGrantedAuthority("ROLE_" + role)));
                    if (a2 != null && account.getRole() == UserRole.ADMIN) {
                        Instant checked = Instant.ofEpochSecond(a2), now = Instant.now();
                        if (checked.isAfter(now.minus(CHECK_TTL))) authorities.add(new SimpleGrantedAuthority(CHECKED));
                        if (checked.isAfter(now.minus(RECENT_TTL))) authorities.add(new SimpleGrantedAuthority(CHECKED_RECENTLY));
                    }
                    AuthUserPrincipal principal = new AuthUserPrincipal(userId, email, role, a2, sid, version);
                    var authentication = new UsernamePasswordAuthenticationToken(principal, null, authorities);
                    SecurityContextHolder.getContext().setAuthentication(authentication);
                }
            } catch (ApiException | JwtException | IllegalArgumentException invalidToken) {
                // 유효하지 않은/만료된 토큰은 인증되지 않은 요청으로 취급한다 —
                // 보호된 엔드포인트라면 이후 AuthenticationEntryPoint가 401을 응답한다.
                // DB 장애 같은 다른 실패는 그대로 던져 500이 되게 한다. 401이면 화면이 로그아웃한다.
                SecurityContextHolder.clearContext();
            }
        }
        filterChain.doFilter(request, response);
    }
}
