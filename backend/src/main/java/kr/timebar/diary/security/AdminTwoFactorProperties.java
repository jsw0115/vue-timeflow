// 관리자 2단계 인증의 스위치와 암호화 키(ADMIN_2FA_ENABLED, ADMIN_2FA_KEY). 키는 로그와 오류에 남기지 않는다.
package kr.timebar.diary.security;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.security.admin-2fa")
public class AdminTwoFactorProperties {
    /** 기본이 켬이라 설정을 빠뜨리면 닫힌 쪽으로 실패한다. */
    private boolean enabled = true;
    private String key;

    public boolean isEnabled() {
        return enabled;
    }

    public void setEnabled(boolean enabled) {
        this.enabled = enabled;
    }

    public String getKey() {
        return key;
    }

    public void setKey(String key) {
        this.key = key;
    }
}
