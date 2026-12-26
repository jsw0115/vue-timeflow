package kr.timebar.diary.auth;

public enum ThrottleKeyType {
    EMAIL, IP,
    /** 로그인한 뒤의 현재 비밀번호 확인 실패(비밀번호 변경·탈퇴 신청·인증 앱 바꾸기·복구 코드 재발급). 키는 계정 ID이고 로그인 제한과 따로 센다. */
    PASSWORD,
    /** 기기 표시를 가진 브라우저의 로그인 실패. 키는 표시 ID이고 이메일 제한과 따로 센다(DEC-161). */
    DEVICE,
    /** 관리자의 2단계 코드·복구 코드 확인 실패. 키는 계정 ID이고 로그인 단계와 관리자 화면을 함께 센다. */
    ADMIN_2FA
}
