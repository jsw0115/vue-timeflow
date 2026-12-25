// 서버가 뜰 때 관리자 2단계 인증의 스위치와 키를 확인한다(설계 3·11절).
package kr.timebar.diary.operations;

import kr.timebar.diary.auth.TwoFactorSecrets;
import kr.timebar.diary.security.AdminTwoFactorProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

@Service
public class AdminTwoFactorService {
    private static final Logger LOGGER = LoggerFactory.getLogger(AdminTwoFactorService.class);

    public AdminTwoFactorService(AdminTwoFactorProperties properties) {
        // 키가 없거나 짧으면 여기서 예외가 나 서버가 시작하지 않는다
        if (properties.isEnabled()) new TwoFactorSecrets(properties.getKey());
        else LOGGER.warn("관리자 2단계 인증이 꺼져 있습니다(ADMIN_2FA_ENABLED=false). 관리자가 비밀번호만으로 로그인됩니다.");
    }
}
