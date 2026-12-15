// 비밀번호 링크의 첨부 내려받기(POST)가 실제 트랜잭션 프록시에서도 틀린 횟수를 커밋하고 10번째에 잠그는지 검증한다.
package kr.timebar.diary.work;

import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.auth.UserRole;
import kr.timebar.diary.auth.UserStatus;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.TokenHashSupporter;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
import org.junit.jupiter.api.Test;
import org.springframework.aop.support.AopUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import java.time.Duration;
import java.time.Instant;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

@SpringJUnitConfig({FeatureTestConfig.class, PortfolioAttachmentPasswordProxyTest.Beans.class})
class PortfolioAttachmentPasswordProxyTest {
    @Configuration
    static class Beans {
        // 트랜잭션 프록시를 거친 컨트롤러로 실제 요청과 같은 경계를 쓴다(PortfolioUnlockConcurrencyTest와 같은 방식)
        @Bean PortfolioLinkController portfolioLinks(FeatureStore store, UserRepository users, PasswordEncoder encoder, PortfolioAttachmentService attachments) { return new PortfolioLinkController(store, users, encoder, attachments); }
    }

    @Autowired PortfolioLinkController links;
    @Autowired FeatureStore store;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder encoder;

    @Test
    void wrongPasswordOnAttachmentPostIsCommittedDespiteTheThrownErrorAndLocksAtTen() {
        assertTrue(AopUtils.isAopProxy(links), "프록시가 아니면 이 시험은 롤백 경계를 확인하지 못한다");
        UserEntity owner = new UserEntity("proxy-owner@example.test", "작성자", "hash", UserRole.USER, UserStatus.ACTIVE);
        when(users.findById(owner.getId())).thenReturn(Optional.of(owner));
        String token = "B".repeat(43);
        String linkId = TokenHashSupporter.sha256Hex(token);
        var data = new LinkedHashMap<String, Object>();
        data.put("userId", owner.getId()); data.put("scope", "link"); data.put("itemIds", List.of());
        data.put("expiresAt", Instant.now().plus(Duration.ofDays(1)).toString());
        data.put("passwordHash", encoder.encode("secret-1")); data.put("failedAttempts", 0);
        store.create(FeatureStore.SYSTEM, FeatureType.PORTFOLIO_LINK, linkId, data);
        String fileId = "01ARZ3NDEKTSV4RRFFQ69G5FAV";

        for (int attempt = 1; attempt <= PortfolioLinkController.MAX_FAILED; attempt++) {
            assertEquals(ErrorCode.INVALID_CREDENTIALS, assertThrows(ApiException.class, () -> links.attachmentWithPassword(token, fileId, Map.of("password", "nope"))).errorCode());
            // 예외가 났는데도 횟수가 커밋되어 있어야 한다(noRollbackFor가 프록시에서 먹는다)
            assertEquals(attempt, ((Number) store.get(FeatureStore.SYSTEM, FeatureType.PORTFOLIO_LINK, linkId).get("failedAttempts")).intValue(), attempt + "번째 틀림");
        }
        assertEquals(ErrorCode.FORBIDDEN, assertThrows(ApiException.class, () -> links.attachmentWithPassword(token, fileId, Map.of("password", "secret-1"))).errorCode());
    }
}
