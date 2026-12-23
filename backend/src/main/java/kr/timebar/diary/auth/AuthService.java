package kr.timebar.diary.auth;

import io.jsonwebtoken.Claims;
import kr.timebar.diary.auth.dto.LoginRequest;
import kr.timebar.diary.auth.dto.LoginResponse;
import kr.timebar.diary.auth.dto.MeResponse;
import kr.timebar.diary.auth.dto.SignupRequest;
import kr.timebar.diary.auth.dto.SignupResponse;
import kr.timebar.diary.auth.dto.TokenPairResponse;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.TokenHashSupporter;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.security.JwtTokenProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;

@Service
public class AuthService {
    private final UserRepository userRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final LoginThrottleRepository loginThrottleRepository;
    private final PasswordEncoder passwordEncoder;
    private final PasswordPolicy passwordPolicy;
    private final JwtTokenProvider jwtTokenProvider;
    /** 없는 이메일도 해시 비교 시간을 쓰게 하는 값. 가입 여부가 응답 시간으로 드러나지 않게 한다(IMP-051). */
    private final String absentPasswordHash;
    /** login이 authenticate의 트랜잭션을 거치게 하는 자기 프록시. new로 만든 시험에서는 자기 자신이다. */
    @Autowired @Lazy
    private AuthService self = this;

    public AuthService(UserRepository userRepository, RefreshTokenRepository refreshTokenRepository,
            LoginThrottleRepository loginThrottleRepository, PasswordEncoder passwordEncoder,
            PasswordPolicy passwordPolicy, JwtTokenProvider jwtTokenProvider) {
        this.userRepository = userRepository;
        this.refreshTokenRepository = refreshTokenRepository;
        this.loginThrottleRepository = loginThrottleRepository;
        this.passwordEncoder = passwordEncoder;
        this.passwordPolicy = passwordPolicy;
        this.jwtTokenProvider = jwtTokenProvider;
        this.absentPasswordHash = passwordEncoder.encode(UlidGenerator.newUlid());
    }

    private static String normalizeEmail(String email) {
        return email == null ? null : email.trim().toLowerCase();
    }

    @Transactional
    public SignupResponse signup(SignupRequest request) {
        String email = normalizeEmail(request.email());
        if (userRepository.existsByEmail(email)) {
            throw new ApiException(ErrorCode.DUPLICATE_EMAIL);
        }
        passwordPolicy.validateOrThrow(request.password());
        UserEntity user = new UserEntity(email, request.nickname().trim(), passwordEncoder.encode(request.password()), UserRole.USER, UserStatus.ACTIVE);
        userRepository.save(user);
        return new SignupResponse(user.getEmail(), user.getNickname(), user.getRole().name());
    }

    public LoginResponse login(LoginRequest request) {
        String email = normalizeEmail(request.email());
        // 본 트랜잭션 전에 만들어 커밋한다. 안에서 만들면 동시에 넣은 요청이 중복 키 구간 잠금을 커밋까지 쥐고, 앞선 일반 조회가 읽기 시점을 고정한다(IMP-057)
        loginThrottleRepository.createIfAbsent(UlidGenerator.newUlid(), ThrottleKeyType.EMAIL.name(), email, LocalDateTime.now());
        return self.authenticate(email, request.password());
    }

    /** 첫 문장은 제한 행 잠금, 그다음 users다. */
    @Transactional(noRollbackFor = ApiException.class)
    protected LoginResponse authenticate(String email, String password) {
        LoginThrottleEntity emailThrottle = loginThrottleRepository.findForUpdate(ThrottleKeyType.EMAIL, email).orElseThrow();
        if (emailThrottle.isLocked()) {
            throw new ApiException(ErrorCode.ACCOUNT_LOCKED);
        }

        // 잠가서 읽는다. 비밀번호 변경·계정 정지가 진행 중이면 끝난 뒤의 값을 확인하고, recordLogin이 옛 값을 저장하지 않는다(IMP-050)
        UserEntity user = userRepository.findIdByEmail(email).flatMap(userRepository::findByIdForUpdate).orElse(null);
        boolean passwordMatches = passwordEncoder.matches(password, user != null ? user.getPasswordHash() : absentPasswordHash) && user != null;
        if (!passwordMatches) {
            emailThrottle.recordFailure();
            loginThrottleRepository.save(emailThrottle);
            throw new ApiException(ErrorCode.INVALID_CREDENTIALS);
        }
        if (user.isClosedByWithdrawal()) {
            throw new ApiException(ErrorCode.ACCOUNT_DISABLED, "탈퇴로 닫힌 계정이에요.");
        }
        if (!user.isActive()) {
            throw new ApiException(ErrorCode.ACCOUNT_DISABLED);
        }

        emailThrottle.recordSuccess();
        loginThrottleRepository.save(emailThrottle);
        user.recordLogin();

        String accessToken = jwtTokenProvider.createAccessToken(user.getId(), user.getEmail(), user.getRole().name(), user.getAuthVersion());
        String refreshToken = issueRefreshToken(user);
        return new LoginResponse(user.getId(), user.getEmail(), user.getNickname(), user.getRole().name(), accessToken, refreshToken);
    }

    @Transactional
    public void logout(String refreshToken) {
        if (refreshToken == null || refreshToken.isBlank()) return;
        String tokenHash = TokenHashSupporter.sha256Hex(refreshToken);
        refreshTokenRepository.findByTokenHash(tokenHash).ifPresent(stored -> {
            userRepository.findByIdForUpdate(stored.getUserId()); // 갱신과 같은 순서(users → refresh_token)
            refreshTokenRepository.revokeByTokenHash(tokenHash, LocalDateTime.now());
        });
    }

    @Transactional
    public TokenPairResponse refresh(String refreshToken) {
        Claims claims = jwtTokenProvider.parse(refreshToken);
        if (!"refresh".equals(claims.get("typ", String.class))) {
            throw new ApiException(ErrorCode.TOKEN_INVALID);
        }
        String tokenHash = TokenHashSupporter.sha256Hex(refreshToken);
        RefreshTokenEntity stored = refreshTokenRepository.findByTokenHash(tokenHash)
                .orElseThrow(() -> new ApiException(ErrorCode.TOKEN_INVALID));
        String userId = claims.getSubject();
        if (!stored.getUserId().equals(userId)) {
            throw new ApiException(ErrorCode.TOKEN_INVALID);
        }
        if (!stored.isActive()) {
            throw new ApiException(ErrorCode.TOKEN_EXPIRED);
        }
        // 토큰 행을 바꾸기 전에 계정을 잠근다. 비밀번호 변경·관리자 조치(users → refresh_token)와 순서가 같아야 교착이 없다
        UserEntity user = userRepository.findByIdForUpdate(userId).orElseThrow(() -> new ApiException(ErrorCode.TOKEN_INVALID));
        if (!user.isActive()) {
            throw new ApiException(ErrorCode.ACCOUNT_DISABLED);
        }
        // 비밀번호 변경·강제 로그아웃은 계정 버전을 올린다. 그 전에 발급된 토큰과 버전이 없는 옛 토큰은 다시 로그인하게 한다.
        Number version = claims.get("av", Number.class);
        if (version == null || version.longValue() != user.getAuthVersion()) {
            throw new ApiException(ErrorCode.TOKEN_EXPIRED);
        }
        // 조건부 폐기로 한 번만 소비한다. 동시에 들어온 갱신이나 그사이 폐기된 토큰은 0건이 되어 거부된다.
        if (refreshTokenRepository.revokeByTokenHash(tokenHash, LocalDateTime.now()) != 1) {
            throw new ApiException(ErrorCode.TOKEN_EXPIRED);
        }

        String newAccessToken = jwtTokenProvider.createAccessToken(user.getId(), user.getEmail(), user.getRole().name(), user.getAuthVersion());
        String newRefreshToken = issueRefreshToken(user);
        return new TokenPairResponse(newAccessToken, newRefreshToken);
    }

    @Transactional(readOnly = true)
    public MeResponse me(String userId) {
        UserEntity user = userRepository.findById(userId).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        return new MeResponse(user.getId(), user.getEmail(), user.getNickname(), user.getRole().name(), java.util.List.of());
    }

    private String issueRefreshToken(UserEntity user) {
        String refreshToken = jwtTokenProvider.createRefreshToken(user.getId(), user.getAuthVersion());
        RefreshTokenEntity entity = new RefreshTokenEntity(
                user.getId(),
                TokenHashSupporter.sha256Hex(refreshToken),
                LocalDateTime.now().plusSeconds(jwtTokenProvider.refreshTtlSeconds()));
        refreshTokenRepository.save(entity);
        return refreshToken;
    }
}
