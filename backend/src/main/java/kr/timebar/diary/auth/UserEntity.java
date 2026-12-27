package kr.timebar.diary.auth;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import kr.timebar.diary.common.UlidGenerator;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;

/** 기존 auth_db.users 테이블 그대로 매핑한다 — 이미 실사용자 6명이 들어있는 실 스키마. */
@Getter
@NoArgsConstructor
@Entity
@Table(name = "users")
public class UserEntity {
    /** 탈퇴를 신청한 뒤 취소할 수 있는 기간(DEC-60). */
    private static final Duration WITHDRAWAL_GRACE = Duration.ofDays(30);
    /** 자료를 지운 계정의 이름. 남은 채팅과 감사 기록에서 이 이름으로 보인다. */
    public static final String PURGED_NICKNAME = "탈퇴한 사용자";
    /** 탈퇴 신청 시각과 닫힘을 판단하는 시계(UTC). isActive를 부르는 곳이 많아 여기 하나만 두고 시험만 바꾼다. */
    private static Clock clock = Clock.systemUTC();

    @Id
    @Column(length = 36)
    private String id;

    @Column(nullable = false, unique = true)
    private String email;

    @Column(name = "pw_hash", nullable = false)
    private String passwordHash;

    @Column(name = "nick", nullable = false, length = 80)
    private String nickname;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private UserRole role;

    @Enumerated(EnumType.STRING)
    @Column(name = "st", nullable = false, length = 20)
    private UserStatus status;

    @Column(name = "tz", nullable = false, length = 64)
    private String timeZone;

    @Column(name = "email_vfy", nullable = false)
    private boolean emailVerified;

    @Column(name = "last_login_utc")
    private LocalDateTime lastLoginUtc;

    @Column(name = "pw_chg_utc")
    private LocalDateTime passwordChangedUtc;

    @Column(name = "c_at", nullable = false)
    private LocalDateTime createdAt;

    @Column(name = "u_at", nullable = false)
    private LocalDateTime updatedAt;

    @Column(name = "d_at")
    private LocalDateTime deletedAt;

    @Column(name = "is_enabled")
    private Integer isEnabled;

    @Column(name = "auth_version", nullable = false)
    private long authVersion;

    /** 탈퇴를 신청한 시각(V16). 신청하지 않았으면 null이다. Instant라야 서버 시간대와 관계없이 DB에 UTC로 남는다. */
    @JdbcTypeCode(SqlTypes.TIMESTAMP)
    @Column(name = "wd_req_utc")
    private Instant withdrawalRequestedUtc;

    /** 가입할 때 동의한 판과 시각(V20). 그 전에 가입했거나 관리자가 만든 계정은 null이다. */
    @Column(name = "terms_ver", length = 20)
    private String termsEdition;

    @Column(name = "privacy_ver", length = 20)
    private String privacyEdition;

    @JdbcTypeCode(SqlTypes.TIMESTAMP)
    @Column(name = "agreed_utc")
    private Instant agreedUtc;

    /** 닫힌 계정의 자료를 지운 시각(V20, AccountPurge). */
    @JdbcTypeCode(SqlTypes.TIMESTAMP)
    @Column(name = "purged_utc")
    private Instant purgedUtc;

    public UserEntity(String email, String nickname, String passwordHash, UserRole role, UserStatus status) {
        this.id = UlidGenerator.newUlid();
        this.email = email;
        this.nickname = nickname;
        this.passwordHash = passwordHash;
        this.role = role;
        this.status = status;
        this.timeZone = "Asia/Seoul";
        this.emailVerified = false;
    }

    public void changePassword(String newPasswordHash) {
        this.passwordHash = newPasswordHash;
        this.passwordChangedUtc = LocalDateTime.now();
        this.authVersion++;
    }

    public void changeProfile(String nickname) {
        this.nickname = nickname;
    }

    public void changeTimeZone(String timeZone) { this.timeZone = timeZone; }

    public void changeAdminState(UserRole role, UserStatus status) {
        this.role = role; this.status = status;
        this.deletedAt = status == UserStatus.DELETED ? LocalDateTime.now(java.time.ZoneOffset.UTC) : null;
        this.authVersion++;
    }

    public void invalidateSessions() { this.authVersion++; }

    public void recordLogin() {
        this.lastLoginUtc = LocalDateTime.now();
    }

    /** DB 열(DATETIME(6))과 같은 정밀도로 남겨 저장 전후의 응답이 같게 한다. */
    public void requestWithdrawal() { this.withdrawalRequestedUtc = clock.instant().truncatedTo(ChronoUnit.MICROS); }

    public void cancelWithdrawal() { this.withdrawalRequestedUtc = null; }

    /** 계정이 닫히는 시각. 바로 그 순간부터 닫힌다. */
    public Instant withdrawalClosesUtc() {
        return withdrawalRequestedUtc == null ? null : withdrawalRequestedUtc.plus(WITHDRAWAL_GRACE);
    }

    public boolean isClosedByWithdrawal() {
        return withdrawalRequestedUtc != null && !withdrawalClosesUtc().isAfter(clock.instant());
    }

    public void agreeToLegal() {
        this.termsEdition = LegalEdition.TERMS;
        this.privacyEdition = LegalEdition.PRIVACY;
        this.agreedUtc = clock.instant().truncatedTo(ChronoUnit.MICROS);
    }

    /** 탈퇴로 닫혔거나 관리자가 삭제한 지 같은 기간이 지났으면 자료를 지울 때다. deletedAt은 UTC로 적는다(changeAdminState). */
    public boolean isPurgeDue(Instant now) {
        if (purgedUtc != null) return false;
        return withdrawalRequestedUtc != null && !withdrawalClosesUtc().isAfter(now)
            || status == UserStatus.DELETED && deletedAt != null && !deletedAt.toInstant(java.time.ZoneOffset.UTC).plus(WITHDRAWAL_GRACE).isAfter(now);
    }

    /** 개인정보를 지우고 번호만 남긴다. 이메일이 비므로 같은 주소로 다시 가입할 수 있다. */
    public void purge(Instant now) {
        this.email = "deleted-" + id + "@invalid";
        this.nickname = PURGED_NICKNAME;
        this.passwordHash = "!";
        this.role = UserRole.USER;
        this.status = UserStatus.DELETED;
        this.timeZone = "Asia/Seoul";
        this.emailVerified = false;
        this.lastLoginUtc = null;
        this.passwordChangedUtc = null;
        if (deletedAt == null) this.deletedAt = LocalDateTime.ofInstant(now, java.time.ZoneOffset.UTC);
        this.termsEdition = null;
        this.privacyEdition = null;
        this.agreedUtc = null;
        this.purgedUtc = now.truncatedTo(ChronoUnit.MICROS);
        this.authVersion++;
    }

    public boolean isActive() {
        return status == UserStatus.ACTIVE && deletedAt == null && !isClosedByWithdrawal();
    }

    @PrePersist
    protected void onCreate() {
        LocalDateTime now = LocalDateTime.now();
        this.createdAt = now;
        this.updatedAt = now;
    }

    @PreUpdate
    protected void onUpdate() {
        this.updatedAt = LocalDateTime.now();
    }
}
