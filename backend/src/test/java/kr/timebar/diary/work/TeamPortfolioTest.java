// 팀 결과물에서 가져온 항목이 승인 없이는 공개 링크(화면·첨부)에 실리지 않고, 고쳐도 그 확인을 벗어나지 못하는지 검증한다(PR-26 ③).
package kr.timebar.diary.work;

import kr.timebar.diary.auth.*;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ApiResponse;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.feature.*;
import kr.timebar.diary.records.RecordService;
import kr.timebar.diary.security.AuthUserPrincipal;
import kr.timebar.diary.social.SocialService;
import kr.timebar.diary.social.TeamResultService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import java.nio.charset.StandardCharsets;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

@SpringJUnitConfig({FeatureTestConfig.class, TeamPortfolioTest.Beans.class})
class TeamPortfolioTest {
    @Configuration
    static class Beans {
        @Bean PortfolioLinkController portfolioLinks(FeatureStore store, UserRepository users, PasswordEncoder encoder, PortfolioAttachmentService attachments) { return new PortfolioLinkController(store, users, encoder, attachments); }
        @Bean WorkController workController(RecordService records, WorkService work) { return new WorkController(records, work); }
    }

    private static final byte[] PDF = "%PDF-1.4\n팀 결과".getBytes(StandardCharsets.UTF_8);
    private static final List<String> TEAM_KEYS = List.of("teamResultId", "teamGroupId", "teamStatus");

    @Autowired PortfolioLinkController links;
    @Autowired WorkController works;
    @Autowired TeamResultService results;
    @Autowired SocialService social;
    @Autowired PortfolioAttachmentService attachments;
    @Autowired FeatureStore store;
    @Autowired UserRepository users;
    /** a 방장, b 멤버, g는 a의 그룹이다. */
    String a, b, g;

    @BeforeEach void setup() {
        a = account("방장"); b = account("멤버");
        g = social.createSpace(a, FeatureType.GROUP, Map.of("title", "사내 해커톤")).get("id").toString();
        social.addMember(a, FeatureType.GROUP, g, Map.of("userId", b));
        social.join(b, FeatureType.GROUP, g, Map.of());
        as(b);
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    @Test void unapprovedCopyCannotBeLinked() {
        String first = copy(add("예약 개편")), second = copy(add("해커톤 출품작")), own = own("개인 작업");
        var refused = assertThrows(ApiException.class, () -> links.create(Map.of("itemIds", List.of(own, first, second))));
        assertEquals(ErrorCode.CONFLICT, refused.errorCode());
        assertEquals("공개 승인이 안 된 팀 결과물 항목은 링크에 실을 수 없어요: 예약 개편, 해커톤 출품작", refused.getMessage());
        assertTrue(((List<?>) links.list().data()).isEmpty());
        assertNotNull(token(own));
    }

    @Test void revokeHidesOpenLinkAndAttachments() {
        String result = add("예약 개편");
        approve(result);
        String copy = copy(result);
        String file = attachments.upload(b, copy, "결과.pdf", PDF).get("id").toString();
        attachments.setShared(b, file, true);
        String open = token(copy);
        String locked = data(links.create(Map.of("itemIds", List.of(copy), "password", "secret-1"))).get("token").toString();
        Map<String, Object> password = Map.of("password", "secret-1");

        var shown = items(links.read(open)).get(0);
        assertEquals("예약 개편", shown.get("title"));
        assertTrue(shown.containsKey("attachments"));
        for (String key : TEAM_KEYS) assertFalse(shown.containsKey(key), key);
        assertArrayEquals(PDF, links.attachment(open, file).getBody());
        assertEquals(1, items(links.unlock(locked, password)).size());
        assertArrayEquals(PDF, links.attachmentWithPassword(locked, file, password).getBody());

        results.revoke(a, g, result);
        assertTrue(items(links.read(open)).isEmpty());
        assertEquals(ErrorCode.NOT_FOUND, error(() -> links.attachment(open, file)));
        assertTrue(items(links.unlock(locked, password)).isEmpty());
        assertEquals(ErrorCode.NOT_FOUND, error(() -> links.attachmentWithPassword(locked, file, password)));

        approve(result);
        assertEquals(1, items(links.read(open)).size());
        assertArrayEquals(PDF, links.attachment(open, file).getBody());
    }

    @Test void updateKeepsTeamIdsAndClientCannotSetThem() {
        String result = add("예약 개편"), copy = copy(result), own = own("개인 작업");
        var updated = data(works.portfolioUpdate(copy, Map.of("title", "내 버전", "kind", "문서", "role", "백엔드", "version", 1)));
        assertEquals(result, updated.get("teamResultId"));
        assertEquals(g, updated.get("teamGroupId"));
        assertEquals("pending", updated.get("teamStatus"));
        var stored = store.get(b, FeatureType.PORTFOLIO, copy);
        assertEquals(result, stored.get("teamResultId"));
        assertEquals(g, stored.get("teamGroupId"));
        assertEquals("백엔드", stored.get("role"));
        assertFalse(stored.containsKey("teamStatus"));

        assertEquals("pending", data(works.portfolioGet(copy)).get("teamStatus"));
        var second = (FeaturePage) works.portfolioList(null, null, null, null, 1, 1).data();
        assertEquals(2, second.total(), "쪽을 나눠도 전체 수는 그대로다");
        assertEquals(1, second.items().size());
        for (var row : ((FeaturePage) works.portfolioList(null, null, null, null, 0, 20).data()).items())
            assertEquals(copy.equals(row.get("id")) ? "pending" : null, row.get("teamStatus"));
        assertFalse(data(works.portfolioGet(own)).containsKey("teamStatus"));
        assertFalse(data(works.portfolioCreate(Map.of("title", "새 항목", "kind", "문서"))).containsKey("teamStatus"));

        for (String key : TEAM_KEYS) {
            assertEquals(ErrorCode.VALIDATION_FAILED, error(() -> works.portfolioCreate(Map.of("title", "x", "kind", "문서", key, "x"))), key);
            assertEquals(ErrorCode.VALIDATION_FAILED, error(() -> works.portfolioUpdate(copy, Map.of("title", "x", "kind", "문서", "version", 2, key, "x"))), key);
        }
    }

    @Test void approvalOutlivesSourceAndMembership() {
        String kept = add("승인 유지"), removed = add("승인 뒤 삭제"), dropped = add("승인 전 삭제"), waiting = add("승인 전 그룹 삭제");
        String keptCopy = copy(kept), removedCopy = copy(removed), droppedCopy = copy(dropped), waitingCopy = copy(waiting);
        approve(kept);
        approve(removed);
        results.delete(a, g, removed, 1);
        results.delete(a, g, dropped, 1);
        social.removeMember(b, FeatureType.GROUP, g, b);
        assertEquals(List.of("approved", "approved", "gone", "pending"), statuses(keptCopy, removedCopy, droppedCopy, waitingCopy));

        social.deleteSpace(a, FeatureType.GROUP, g, 1);
        assertEquals(List.of("approved", "approved", "gone", "gone"), statuses(keptCopy, removedCopy, droppedCopy, waitingCopy));
        assertTrue(store.all(g, FeatureType.TEAM_RESULT).isEmpty());
        assertEquals(2, items(links.read(token(keptCopy, removedCopy))).size());
        assertEquals(ErrorCode.CONFLICT, error(() -> token(droppedCopy)));
        assertEquals(ErrorCode.CONFLICT, error(() -> token(waitingCopy)));
    }

    private String account(String name) {
        var user = new UserEntity(UUID.randomUUID() + "@example.test", name, "hash", UserRole.USER, UserStatus.ACTIVE);
        when(users.findById(user.getId())).thenReturn(Optional.of(user));
        return user.getId();
    }
    private void as(String user) {
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(new AuthUserPrincipal(user, "test@example.test", "USER"), null, List.of()));
    }
    private String add(String title) { return results.create(a, g, Map.of("title", title, "kind", "케이스 스터디")).get("id").toString(); }
    private void approve(String result) { results.approve(a, g, result, Map.of("version", 1)); }
    private String copy(String result) { return results.copy(b, g, result).get("id").toString(); }
    private String own(String title) { return data(works.portfolioCreate(Map.of("title", title, "kind", "문서"))).get("id").toString(); }
    private String token(String... itemIds) { return data(links.create(Map.of("itemIds", List.of(itemIds)))).get("token").toString(); }
    private List<Object> statuses(String... itemIds) { return Arrays.stream(itemIds).map(id -> data(works.portfolioGet(id)).get("teamStatus")).toList(); }
    private ErrorCode error(Executable run) { return assertThrows(ApiException.class, run).errorCode(); }
    @SuppressWarnings("unchecked")
    private static Map<String, Object> data(ApiResponse<?> response) { return (Map<String, Object>) response.data(); }
    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> items(ApiResponse<?> response) { return (List<Map<String, Object>>) data(response).get("items"); }
}
