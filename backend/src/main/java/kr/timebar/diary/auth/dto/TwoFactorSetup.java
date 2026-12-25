// 인증 앱에 넣을 키(Base32)와 같은 값을 담은 등록 링크.
package kr.timebar.diary.auth.dto;

public record TwoFactorSetup(String key, String otpauthUri) {
}
