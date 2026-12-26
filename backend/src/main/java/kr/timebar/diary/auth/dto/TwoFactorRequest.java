// 관리자 로그인의 둘째 단계 요청. 확인표와, 코드나 복구 코드 가운데 하나를 담는다.
package kr.timebar.diary.auth.dto;

/** 칸 검사 애너테이션을 붙이지 않는다. 검사 오류에는 거절한 값이 담겨 코드가 로그로 갈 수 있다. */
public record TwoFactorRequest(String challenge, String code, String recoveryCode) {
}
