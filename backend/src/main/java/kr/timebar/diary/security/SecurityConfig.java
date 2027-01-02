package kr.timebar.diary.security;

import tools.jackson.databind.ObjectMapper;
import kr.timebar.diary.common.ApiResponse;
import kr.timebar.diary.common.ErrorCode;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authorization.AuthorityAuthorizationManager;
import org.springframework.security.authorization.AuthorizationManager;
import org.springframework.security.authorization.AuthorizationManagers;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.RequestAuthorizationContext;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

@Configuration
@EnableWebSecurity
@EnableConfigurationProperties(AdminTwoFactorProperties.class)
public class SecurityConfig {

    private static final String[] PUBLIC_PATHS = {
            // 로그아웃은 access 토큰 없이 받는다. 본문의 refresh 토큰이 증명이다(IMP-065)
            "/api/auth/signup", "/api/auth/login", "/api/auth/refresh", "/api/auth/logout",
            // 로그인의 둘째 단계. 토큰이 아직 없어 본문의 확인표가 증명이다. 새 경로가 저절로 열리지 않게 하나씩 적는다
            "/api/auth/2fa/setup", "/api/auth/2fa/confirm", "/api/auth/2fa/verify",
            // 비밀번호를 잊은 사람은 토큰이 없다. 재설정 코드나 임시 비밀번호의 확인표가 증명이다(DEC-344·346)
            "/api/auth/password-reset", "/api/auth/password-reset/temporary",
            "/v3/api-docs/**", "/demo-ui.html", "/swagger-ui/**",
            "/actuator/health",
            "/api/public/portfolios/*", "/api/public/portfolios/*/unlock", "/api/public/portfolios/*/attachments/*",
    };

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public AuthenticationManager authenticationManager(AuthenticationConfiguration configuration) throws Exception {
        return configuration.getAuthenticationManager();
    }

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http, JwtTokenProvider jwtTokenProvider, ObjectMapper objectMapper, kr.timebar.diary.auth.UserRepository users, kr.timebar.diary.auth.RefreshTokenRepository tokens, AdminTwoFactorProperties twoFactor) throws Exception {
        http
                .cors(org.springframework.security.config.Customizer.withDefaults())
                .csrf(csrf -> csrf.disable())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> {
                    auth
                        // ERROR는 컨테이너가 /error로 다시 보내는 것이다. 막으면 컨트롤러 전의 400·500이 401로 보인다. /error를 직접 부르면 여전히 인증이 필요하다
                        .dispatcherTypeMatchers(jakarta.servlet.DispatcherType.ASYNC, jakarta.servlet.DispatcherType.ERROR).permitAll()
                        .requestMatchers(PUBLIC_PATHS).permitAll();
                    if (twoFactor.isEnabled()) {
                        // 위에서부터 맞춘다. 확인을 받는 두 요청만 오래된 확인으로 부를 수 있고, 나머지는 경로만으로 저절로 막힌다
                        auth
                                .requestMatchers(HttpMethod.GET, "/api/admin/2fa").hasRole("ADMIN")
                                .requestMatchers(HttpMethod.POST, "/api/admin/2fa/verify").hasRole("ADMIN")
                                .requestMatchers("/api/admin/2fa/**").access(adminWith(JwtAuthenticationFilter.CHECKED_RECENTLY))
                                .requestMatchers(HttpMethod.GET, "/api/admin/users/**").access(adminWith(JwtAuthenticationFilter.CHECKED))
                                .requestMatchers("/api/admin/users/**").access(adminWith(JwtAuthenticationFilter.CHECKED_RECENTLY))
                                .requestMatchers("/api/admin/**").access(adminWith(JwtAuthenticationFilter.CHECKED));
                    } else {
                        auth.requestMatchers("/api/admin/**").hasRole("ADMIN");
                    }
                    auth.anyRequest().authenticated();
                })
                .exceptionHandling(handling -> handling
                        .authenticationEntryPoint((request, response, authException) -> writeError(response, objectMapper, ErrorCode.TOKEN_INVALID))
                        // 관리자 역할이 있는데 막혔으면 모자란 것은 2단계 확인뿐이다. 401이면 화면이 갱신해 다시 보내고, 403이면 권한 없음으로 읽는다
                        .accessDeniedHandler((request, response, accessDeniedException) -> writeError(response, objectMapper,
                                twoFactor.isEnabled() && request.isUserInRole("ADMIN") ? ErrorCode.TWO_FACTOR_REQUIRED : ErrorCode.FORBIDDEN)))
                .addFilterBefore(new JwtAuthenticationFilter(jwtTokenProvider, users, tokens, twoFactor.isEnabled()), UsernamePasswordAuthenticationFilter.class);
        return http.build();
    }

    private static AuthorizationManager<RequestAuthorizationContext> adminWith(String authority) {
        return AuthorizationManagers.allOf(AuthorityAuthorizationManager.hasRole("ADMIN"), AuthorityAuthorizationManager.hasAuthority(authority));
    }

    private void writeError(jakarta.servlet.http.HttpServletResponse response, ObjectMapper objectMapper, ErrorCode errorCode) throws java.io.IOException {
        response.setStatus(errorCode.status().value());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding("UTF-8");
        response.getWriter().write(objectMapper.writeValueAsString(new ApiResponse<>(false, null, errorCode.defaultMessage())));
    }
}
