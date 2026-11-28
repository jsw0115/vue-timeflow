// 계정이 여러 개 가질 수 있는 역할(S1, 설계 12 DEC-16·30·34). '사용자'는 모든 계정의 기본이라 여기에 두지 않는다.
package kr.timebar.diary.auth;

import java.util.Arrays;
import java.util.Set;
import java.util.stream.Collectors;

public enum AccountRole {
    /** 최고 관리자: 모든 관리자 기능과 역할 주고 빼기 */
    SUPER_ADMIN(true, true),
    /** 운영·CS: 사용자 조회·정지·복구·강제 로그아웃, 1:1 문의, 신고, 공지 */
    ADMIN_OPS(true, true),
    /** 선배 심사: 선배 인증 심사(화면은 S2) */
    ADMIN_MENTOR_REVIEW(true, true),
    /** 콘텐츠: 콘텐츠·공지 */
    ADMIN_CONTENT(true, true),
    /** 시스템: 모니터링, 관리자 설정·정책, 감사 로그 */
    ADMIN_SYSTEM(true, true),
    /** 선배: S2 인증 심사를 통과하면 받는다. S1에서는 이름만 있다(DEC-52) */
    MENTOR(false, false),
    /** 채용 파트너: S5(보류)에서 연다. S1에서는 이름만 있다(DEC-52) */
    RECRUITER(false, false);

    private final boolean admin;
    private final boolean grantable;

    AccountRole(boolean admin, boolean grantable) {
        this.admin = admin;
        this.grantable = grantable;
    }

    public boolean isAdmin() { return admin; }

    /** S1 관리자 화면에서 최고 관리자가 줄 수 있는 역할인지 */
    public boolean isGrantable() { return grantable; }

    public static Set<AccountRole> grantable() {
        return Arrays.stream(values()).filter(AccountRole::isGrantable).collect(Collectors.toUnmodifiableSet());
    }

    public static boolean hasAdmin(Set<AccountRole> roles) {
        return roles.stream().anyMatch(AccountRole::isAdmin);
    }
}
