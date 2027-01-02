package kr.timebar.diary.auth;

import io.jsonwebtoken.Claims;
import kr.timebar.diary.auth.dto.LoginRequest;
import kr.timebar.diary.auth.dto.LoginResponse;
import kr.timebar.diary.auth.dto.MeResponse;
import kr.timebar.diary.auth.dto.SignupRequest;
import kr.timebar.diary.auth.dto.SignupResponse;
import kr.timebar.diary.auth.dto.TokenPairResponse;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.BlockedWords;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.TokenHashSupporter;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.security.AdminTwoFactorProperties;
import kr.timebar.diary.security.JwtTokenProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.AbstractMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@Service
public class AuthService {
    /** 갱신으로 바뀐 옛 토큰을 한 번 더 받는 시간(IMP-065). 화면이 갱신 답을 60초까지 기다리므로 그보다 길어야 한다. */
    private static final int REUSE_SECONDS = 120;

    /** 갱신의 교체 시각. 시험이 바꾼다. */
    private Clock clock = Clock.systemDefaultZone();
    private final UserRepository userRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final LoginThrottleRepository loginThrottleRepository;
    private final PasswordEncoder passwordEncoder;
    private final PasswordPolicy passwordPolicy;
    private final JwtTokenProvider jwtTokenProvider;
    private final AdminTwoFactorProperties twoFactor;
    private final AdminTwoFactorStore twoFactorStore;
    private final LoginSessionStore sessions;
    private final AccountRecoveryStore recovery;
    /** 없는 이메일도 해시 비교 시간을 쓰게 하는 값. 가입 여부가 응답 시간으로 드러나지 않게 한다(IMP-051). */
    private final String absentPasswordHash;
    /** login·signup이 안쪽 메서드의 트랜잭션을 거치게 하는 자기 프록시. new로 만든 시험에서는 자기 자신이다. */
    @Autowired @Lazy
    private AuthService self = this;

    public AuthService(UserRepository userRepository, RefreshTokenRepository refreshTokenRepository,
            LoginThrottleRepository loginThrottleRepository, PasswordEncoder passwordEncoder,
            PasswordPolicy passwordPolicy, JwtTokenProvider jwtTokenProvider,
            AdminTwoFactorProperties twoFactor, AdminTwoFactorStore twoFactorStore, LoginSessionStore sessions, AccountRecoveryStore recovery) {
        this.userRepository = userRepository;
        this.refreshTokenRepository = refreshTokenRepository;
        this.loginThrottleRepository = loginThrottleRepository;
        this.passwordEncoder = passwordEncoder;
        this.passwordPolicy = passwordPolicy;
        this.jwtTokenProvider = jwtTokenProvider;
        this.twoFactor = twoFactor;
        this.twoFactorStore = twoFactorStore;
        this.sessions = sessions;
        this.recovery = recovery;
        this.absentPasswordHash = passwordEncoder.encode(UlidGenerator.newUlid());
    }

    public static String normalizeEmail(String email) {
        return email == null ? null : email.trim().toLowerCase();
    }

    public SignupResponse signup(SignupRequest request) {
        String email = normalizeEmail(request.email());
        try {
            return self.createAccount(email, request);
        } catch (DataIntegrityViolationException e) {
            // 겹친 가입은 늦은 쪽이 커밋에서 걸린다. 제약 이름은 DB마다 달라, 실패한 트랜잭션 밖에서 그 이메일이 생겼는지로 가린다
            if (userRepository.existsByEmail(email)) throw new ApiException(ErrorCode.DUPLICATE_EMAIL);
            throw e;
        }
    }

    @Transactional
    protected SignupResponse createAccount(String email, SignupRequest request) {
        if (userRepository.existsByEmail(email)) {
            throw new ApiException(ErrorCode.DUPLICATE_EMAIL);
        }
        // DTO의 @Size는 앞뒤 공백까지 세므로 저장할 값으로 확인한다(users.email 255자, users.nick 80자)
        if (email.length() > 255) {
            throw new ApiException(ErrorCode.VALIDATION_FAILED, "이메일은 최대 255자입니다.");
        }
        if (request.nickname().trim().length() > 80) {
            throw new ApiException(ErrorCode.VALIDATION_FAILED, "닉네임은 최대 80자입니다.");
        }
        BlockedWords.check(request.nickname());
        passwordPolicy.validateOrThrow(request.password());
        UserEntity user = new UserEntity(email, request.nickname().trim(), passwordEncoder.encode(request.password()), UserRole.USER, UserStatus.ACTIVE);
        user.agreeToLegal();
        userRepository.save(user);
        return new SignupResponse(user.getEmail(), user.getNickname(), user.getRole().name());
    }

    public LoginResponse login(LoginRequest request) {
        return login(request, null).getKey();
    }

    /** 돌려주는 값은 응답 본문과, 쿠키로만 보내는 새 기기 표시다. 본문이 확인표면 표시는 null이다. record로 두면 API 문서 스크립트가 응답 형식으로 싣는다. */
    public Map.Entry<LoginResponse, String> login(LoginRequest request, String device) {
        String email = normalizeEmail(request.email());
        // 이 계정의 표시가 맞으면 이메일 대신 표시의 횟수를 센다. 남이 이메일을 잠가도 쓰던 브라우저는 들어온다(DEC-161)
        String deviceId = knownDevice(device, email);
        ThrottleKeyType type = deviceId == null ? ThrottleKeyType.EMAIL : ThrottleKeyType.DEVICE;
        String key = deviceId == null ? email : deviceId;
        // 본 트랜잭션 전에 만들어 커밋한다. 안에서 만들면 동시에 넣은 요청이 중복 키 구간 잠금을 커밋까지 쥐고, 앞선 일반 조회가 읽기 시점을 고정한다(IMP-057)
        loginThrottleRepository.createIfAbsent(UlidGenerator.newUlid(), type.name(), key, LocalDateTime.now());
        return self.authenticate(email, request.password(), type, key);
    }

    /**
     * 표시가 이 이메일의 계정 것이고 비밀번호 변경·강제 로그아웃 전의 것이 아니면 표시 ID, 아니면 null이다.
     * 계정은 입력한 이메일이 아니라 표시의 주인으로 찾아, 조회 비용이 그 이메일의 가입 여부와 무관하다(IMP-051).
     */
    private String knownDevice(String device, String email) {
        if (device == null) return null;
        try {
            Claims claims = jwtTokenProvider.parse(device);
            if (!"device".equals(claims.get("typ", String.class))) return null;
            Number version = claims.get("av", Number.class);
            return userRepository.findById(claims.getSubject())
                    .filter(user -> user.getEmail().equalsIgnoreCase(email) && version != null && version.longValue() == user.getAuthVersion())
                    .map(user -> claims.getId()).orElse(null);
        } catch (ApiException invalid) {
            return null;
        }
    }

    /** 첫 문장은 제한 행 잠금, 그다음 users다. READ_COMMITTED라야 앞 문장이 읽기 시점을 고정하지 않아, 계정을 잠근 뒤에 등록 여부를 지금 값으로 본다. */
    @Transactional(isolation = Isolation.READ_COMMITTED, noRollbackFor = ApiException.class)
    protected Map.Entry<LoginResponse, String> authenticate(String email, String password, ThrottleKeyType type, String key) {
        LoginThrottleEntity throttle = loginThrottleRepository.findForUpdate(type, key).orElseThrow();
        // 잠긴 동안에는 맞는 임시 비밀번호만 받는다(DEC-349). 다른 값은 계정이 있든 없든 같은 조회로 끝나고 더 세지 않는다
        boolean locked = throttle.isLocked();
        if (locked && !temporaryMatches(userRepository.findIdByEmail(email).orElse(""), password)) {
            throw new ApiException(ErrorCode.ACCOUNT_LOCKED);
        }

        // 잠가서 읽는다. 비밀번호 변경·계정 정지가 진행 중이면 끝난 뒤의 값을 확인하고, recordLogin이 옛 값을 저장하지 않는다(IMP-050)
        UserEntity user = userRepository.findIdByEmail(email).flatMap(userRepository::findByIdForUpdate).orElse(null);
        boolean passwordMatches = !locked && passwordEncoder.matches(password, user != null ? user.getPasswordHash() : absentPasswordHash) && user != null;
        // 관리자는 임시 비밀번호의 대상이 아니다(DEC-347)
        boolean temporary = !passwordMatches && temporaryMatches(user != null ? user.getId() : "", password) && user.getRole() != UserRole.ADMIN;
        if (!passwordMatches && !temporary) {
            if (locked) throw new ApiException(ErrorCode.ACCOUNT_LOCKED);
            throttle.recordFailure();
            loginThrottleRepository.save(throttle);
            throw new ApiException(ErrorCode.INVALID_CREDENTIALS);
        }
        if (user.isClosedByWithdrawal()) {
            throw new ApiException(ErrorCode.ACCOUNT_DISABLED, "탈퇴로 닫힌 계정이에요.");
        }
        if (!user.isActive()) {
            throw new ApiException(ErrorCode.ACCOUNT_DISABLED);
        }

        throttle.recordSuccess();
        loginThrottleRepository.save(throttle);

        if (temporary) {
            // 로그인이 아니다. 새 비밀번호를 저장할 때까지 임시 비밀번호는 그대로 둔다(DEC-344)
            return new AbstractMap.SimpleImmutableEntry<>(new LoginResponse(null, null, null, null, null, null,
                    "newPassword", jwtTokenProvider.createNewPasswordToken(user.getId(), user.getAuthVersion())), null);
        }

        // 표시 ID를 이어 써야 다시 받은 표시가 새 횟수를 주지 않는다
        String deviceId = type == ThrottleKeyType.DEVICE ? key : UUID.randomUUID().toString();
        if (needsTwoFactor(user)) {
            // 비밀번호만 맞은 것은 로그인이 아니다. 토큰·기기 표시·recordLogin은 코드가 맞은 뒤다(DEC-154).
            // setup은 관리자에게만 있다. 일반 사용자는 등록했을 때만 여기에 온다
            return new AbstractMap.SimpleImmutableEntry<>(new LoginResponse(null, null, null, null, null, null,
                    twoFactorStore.registered(user.getId()) ? "code" : "setup",
                    jwtTokenProvider.createChallengeToken(user.getId(), user.getAuthVersion(), deviceId)), null);
        }
        user.recordLogin();
        var session = startSession(user, deviceId, null);
        TokenPairResponse tokens = session.getKey();
        return Map.entry(new LoginResponse(user.getId(), user.getEmail(), user.getNickname(), user.getRole().name(), tokens.accessToken(), tokens.refreshToken(), null, null), session.getValue());
    }

    private boolean temporaryMatches(String userId, String password) { return recovery.temporaryMatches(userId, password, LocalDateTime.now(ZoneOffset.UTC)); }

    /**
     * 코드를 확인해야 하는 계정인지(DEC-270). users.role이 ADMIN이면 스위치 값(SecurityConfig의 hasRole("ADMIN")과 같은 값), 아니면 인증 앱을 등록했는지다.
     * 등록한 일반 사용자의 확인은 스위치와 키를 보지 않는다. 계정을 잠근 READ_COMMITTED 트랜잭션에서 부른다.
     */
    public boolean needsTwoFactor(UserEntity user) {
        return user.getRole() == UserRole.ADMIN ? twoFactor.isEnabled() : twoFactorStore.registered(user.getId());
    }

    /**
     * 새 로그인 하나(새 refresh 묶음)를 시작한다. 로그인과 비밀번호 변경이 함께 쓴다. 돌려주는 값은 본문의 토큰과, 쿠키로만 보내는 기기 표시다.
     * 부르는 쪽은 자기 트랜잭션에서 계정 행을 잠그고 본인과 계정 상태를 확인한 뒤에 부른다. 토큰은 잠근 계정의 지금 버전으로 만든다.
     * 여기서 ApiException을 던지면 부르는 쪽의 noRollbackFor가 그대로 커밋해, 새 토큰 없이 비밀번호만 바뀐다.
     * a2는 2단계 코드가 맞은 시각(초)이다. 코드를 맞힌 곳만 지금 시각을 넣고 나머지는 받은 토큰의 값을 옮긴다. 코드를 확인하지 않는 계정은 null이다.
     */
    public Map.Entry<TokenPairResponse, String> startSession(UserEntity user, String deviceId, Long a2) {
        if (needsTwoFactor(user) && a2 == null) throw new IllegalStateException("2단계 확인이 필요한 계정의 로그인을 확인 없이 시작하지 않습니다.");
        String family = UlidGenerator.newUlid();
        TokenPairResponse tokens = newTokens(user, family, a2);
        sessions.started(user.getId(), family);
        recovery.dropTemporary(user.getId()); // 본인이 들어왔으므로 더 쓸 일이 없다(DEC-344)
        return Map.entry(tokens, deviceMarker(user, deviceId));
    }

    /** 지금 계정 버전의 기기 표시. 로그인은 아니고, 이메일 제한이 잠긴 동안에도 이 브라우저가 따로 세어지게 한다(DEC-161). */
    public String deviceMarker(UserEntity user, String deviceId) {
        return jwtTokenProvider.createDeviceToken(user.getId(), user.getAuthVersion(), deviceId);
    }

    /**
     * 관리자가 로그인한 채로 코드를 다시 맞혔을 때 그 로그인(refresh 묶음 sid)의 토큰을 끝내고 같은 묶음으로 새 한 쌍을 준다. 로그아웃하면 함께 끊긴다.
     * 갱신의 후속 토큰처럼 만들지 않고 무작위로 만든다. 그래야 옛 토큰을 120초 안에 내밀어도 새 확인 시각의 토큰을 다시 만들 수 없다.
     * 부르는 쪽의 조건은 startSession과 같다.
     */
    public TokenPairResponse renewSession(UserEntity user, String sid, long a2) {
        if (refreshTokenRepository.revokeFamily(user.getId(), sid, LocalDateTime.now()) == 0) throw new ApiException(ErrorCode.TOKEN_EXPIRED);
        TokenPairResponse tokens = newTokens(user, sid, a2);
        sessions.seen(user.getId(), sid);
        return tokens;
    }

    /**
     * 새 비밀번호를 저장하고 모든 로그인을 끊고 재설정 코드와 임시 비밀번호를 비운다(DEC-346). 비밀번호를 바꾸는 모든 길이 쓴다.
     * 부르는 쪽은 자기 트랜잭션에서 계정 행을 잠그고 새 비밀번호의 규칙까지 확인한 뒤에 부른다.
     */
    public void changePassword(UserEntity user, String password) {
        user.changePassword(passwordEncoder.encode(password));
        refreshTokenRepository.revokeAllActiveByUserId(user.getId(), LocalDateTime.now(ZoneOffset.UTC));
        recovery.clear(user.getId());
    }

    private TokenPairResponse newTokens(UserEntity user, String family, Long a2) {
        String accessToken = jwtTokenProvider.createAccessToken(user.getId(), user.getEmail(), user.getRole().name(), user.getAuthVersion(), a2, family);
        String refreshToken = saveRefreshToken(user.getId(), jwtTokenProvider.createRefreshToken(user.getId(), user.getAuthVersion(), UUID.randomUUID().toString(), Instant.now(), a2), family);
        return new TokenPairResponse(accessToken, refreshToken);
    }

    /** 이 로그인에서 나온 토큰을 모두 끝낸다. 갱신으로 이미 바뀐 옛 토큰을 받아도 같고, 모르는 토큰이면 아무것도 하지 않는다. */
    // 잠그기 전에 읽으므로, 기다리는 동안 갱신이 적은 묶음을 보려면 READ_COMMITTED여야 한다
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void logout(String refreshToken) {
        if (refreshToken == null || refreshToken.isBlank()) return;
        String tokenHash = TokenHashSupporter.sha256Hex(refreshToken);
        refreshTokenRepository.findUserIdByTokenHash(tokenHash).ifPresent(userId -> {
            userRepository.findByIdForUpdate(userId); // 갱신과 같은 순서(users → refresh_token)
            refreshTokenRepository.findByTokenHash(tokenHash).ifPresent(stored -> {
                if (stored.getDeviceId() == null) refreshTokenRepository.revokeByTokenHash(tokenHash, LocalDateTime.now());
                else refreshTokenRepository.revokeFamily(userId, stored.getDeviceId(), LocalDateTime.now());
            });
        });
    }

    public TokenPairResponse refresh(String refreshToken) {
        // 묶음 폐기가 커밋된 뒤에 던진다. 안에서 던지면 폐기도 되돌아간다
        return self.rotateOrRevoke(refreshToken).orElseThrow(() -> new ApiException(ErrorCode.TOKEN_EXPIRED));
    }

    /** 새 토큰 한 쌍을 준다. 재사용 시간이 지난 옛 토큰이면 그 로그인의 토큰을 모두 폐기하고 빈 값을 준다. 나머지 거절은 던져서 되돌린다. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    protected Optional<TokenPairResponse> rotateOrRevoke(String refreshToken) {
        Claims claims = jwtTokenProvider.parse(refreshToken);
        if (!"refresh".equals(claims.get("typ", String.class))) {
            throw new ApiException(ErrorCode.TOKEN_INVALID);
        }
        String tokenHash = TokenHashSupporter.sha256Hex(refreshToken);
        String userId = claims.getSubject();
        // 토큰 행을 읽기 전에 계정을 잠근다. 겹친 로그아웃·비밀번호 변경·관리자 조치가 끝난 뒤의 값을 보고, 그들과 순서(users → refresh_token)가 같아 교착이 없다
        UserEntity user = userRepository.findByIdForUpdate(userId).orElseThrow(() -> new ApiException(ErrorCode.TOKEN_INVALID));
        RefreshTokenEntity stored = refreshTokenRepository.findByTokenHash(tokenHash)
                .orElseThrow(() -> new ApiException(ErrorCode.TOKEN_INVALID));
        if (!stored.getUserId().equals(userId)) {
            throw new ApiException(ErrorCode.TOKEN_INVALID);
        }
        // 저장 칸은 마이크로초까지다. 저장한 값을 그대로 다시 읽어야 후속 토큰을 똑같이 만든다
        LocalDateTime now = LocalDateTime.now(clock).truncatedTo(ChronoUnit.MICROS);
        if (!stored.getExpiresAt().isAfter(now)) {
            throw new ApiException(ErrorCode.TOKEN_EXPIRED);
        }
        // 경계는 reuseOnce의 조건(revokedAt > since)과 맞물린다
        LocalDateTime reusableSince = now.minusSeconds(REUSE_SECONDS);
        if (stored.getRevokedAt() != null && !stored.getRevokedAt().isAfter(reusableSince)) {
            refreshTokenRepository.revokeFamily(userId, stored.getDeviceId(), now);
            return Optional.empty();
        }
        // 확인 시각은 내민 토큰에서만 읽어 그대로 옮긴다. 나이는 보지 않는다(8시간이 지나도 일반 화면은 이어진다).
        // 확인해야 하는 계정인데 없으면 2단계 인증을 켜기 전의 로그인이라 다시 로그인하게 한다. 교체하기 전에 거절해 토큰을 소비하지 않는다
        Long a2 = JwtTokenProvider.checkedAt(claims);
        if (needsTwoFactor(user) && a2 == null) {
            throw new ApiException(ErrorCode.TOKEN_EXPIRED);
        }
        String family = stored.getDeviceId() != null ? stored.getDeviceId() : UlidGenerator.newUlid();
        // 조건부 UPDATE로 한 번만 교체한다. 후속 토큰은 옛 토큰과 교체 시각으로 정해져, 이미 교체된 토큰에는 새로 만들지 않고 그때 낸 것을 다시 준다
        boolean rotated = refreshTokenRepository.rotate(tokenHash, family, now) == 1;
        String successor = jwtTokenProvider.createRefreshToken(userId, user.getAuthVersion(), tokenHash,
                (rotated ? now : stored.getRevokedAt()).atZone(clock.getZone()).toInstant(), a2);
        // 다시 주는 것은 그 후속이 아직 살아 있을 때 딱 한 번이다. 아래 계정 확인에서 거절되면 트랜잭션이 되돌린다
        if (!rotated && !(refreshTokenRepository.findByTokenHash(TokenHashSupporter.sha256Hex(successor))
                .filter(next -> next.getUserId().equals(userId) && family.equals(next.getDeviceId()) && next.isActive()).isPresent()
                && refreshTokenRepository.reuseOnce(tokenHash, now, reusableSince) == 1)) {
            throw new ApiException(ErrorCode.TOKEN_EXPIRED);
        }
        if (!user.isActive()) {
            throw new ApiException(ErrorCode.ACCOUNT_DISABLED);
        }
        // 비밀번호 변경·강제 로그아웃은 계정 버전을 올린다. 그 전에 발급된 토큰과 버전이 없는 옛 토큰은 다시 로그인하게 한다.
        Number version = claims.get("av", Number.class);
        if (version == null || version.longValue() != user.getAuthVersion()) {
            throw new ApiException(ErrorCode.TOKEN_EXPIRED);
        }

        String newAccessToken = jwtTokenProvider.createAccessToken(user.getId(), user.getEmail(), user.getRole().name(), user.getAuthVersion(), a2, family);
        if (rotated) saveRefreshToken(userId, successor, family);
        sessions.seen(userId, family); // 거절한 갱신은 마지막 이용으로 남기지 않는다
        return Optional.of(new TokenPairResponse(newAccessToken, successor));
    }

    @Transactional(readOnly = true)
    public MeResponse me(String userId) {
        UserEntity user = userRepository.findById(userId).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        return new MeResponse(user.getId(), user.getEmail(), user.getNickname(), user.getRole().name(), java.util.List.of());
    }

    private String saveRefreshToken(String userId, String refreshToken, String family) {
        RefreshTokenEntity entity = new RefreshTokenEntity(
                userId,
                TokenHashSupporter.sha256Hex(refreshToken),
                LocalDateTime.now().plusSeconds(jwtTokenProvider.refreshTtlSeconds()), family);
        refreshTokenRepository.save(entity);
        return refreshToken;
    }
}
