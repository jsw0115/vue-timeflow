// 실제 DB에서 초대·차단·가입 승인·게시글·챌린지 권한을 검증한다.
package kr.timebar.diary.social;

import kr.timebar.diary.feature.*;
import kr.timebar.diary.auth.*;
import kr.timebar.diary.common.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import java.util.*;
import static org.mockito.Mockito.*;
import static org.junit.jupiter.api.Assertions.*;

@SpringJUnitConfig(FeatureTestConfig.class)
class SocialPersistenceTest {
    @Autowired SocialService social;
    @Autowired ChallengeService challenges;
    @Autowired UserRepository users;
    @Autowired FeatureStore store;
    String alice, bob, stranger;
    @BeforeEach void setup() {
        alice = account("alice"); bob = account("bob"); stranger = account("stranger");
    }
    private String account(String name) {
        var user = new UserEntity(name + "@example.test", name, "hash", UserRole.USER, UserStatus.ACTIVE);
        when(users.findById(user.getId())).thenReturn(Optional.of(user)); return user.getId();
    }
    @Test void onlyInviteRecipientCanAcceptAndBlockingRemovesFriendship() {
        String id = social.invite(alice, Map.of("userId", bob)).get("id").toString();
        assertEquals(ErrorCode.FORBIDDEN, assertThrows(ApiException.class, () -> social.friendAction(alice, id, "accept")).errorCode());
        social.friendAction(bob, id, "accept"); assertEquals("ACCEPTED", social.friends(alice).get(0).get("status"));
        social.block(bob, alice); assertTrue(social.friends(alice).isEmpty());
        assertEquals(ErrorCode.FORBIDDEN, assertThrows(ApiException.class, () -> social.invite(alice, Map.of("userId", bob))).errorCode());
        assertFalse(store.all(bob, FeatureType.NOTIFICATION).isEmpty());
    }
    @Test void duplicateInvitationIsConflictAndCannotSpoofSenderOrRole() {
        social.invite(alice, Map.of("userId", bob));
        assertEquals(ErrorCode.CONFLICT, assertThrows(ApiException.class, () -> social.invite(bob, Map.of("userId", alice))).errorCode());
        assertThrows(ApiException.class, () -> social.invite(alice, Map.of("userId", bob, "senderId", stranger)));
    }
    @Test void groupMembershipRequiresInvitationAcceptanceAndOnlyOwnerCanManage() {
        String id = social.createSpace(alice, FeatureType.GROUP, Map.of("title", "그룹")).get("id").toString();
        assertThrows(ApiException.class, () -> social.space(stranger, FeatureType.GROUP, id));
        assertThrows(ApiException.class, () -> social.join(bob, FeatureType.GROUP, id, Map.of()));
        social.addMember(alice, FeatureType.GROUP, id, Map.of("userId", bob, "role", "editor"));
        assertThrows(ApiException.class, () -> social.members(bob, FeatureType.GROUP, id, false));
        social.join(bob, FeatureType.GROUP, id, Map.of()); assertEquals(2, social.members(bob, FeatureType.GROUP, id, false).size());
        assertThrows(ApiException.class, () -> social.addMember(bob, FeatureType.GROUP, id, Map.of("userId", stranger)));
        assertThrows(ApiException.class, () -> social.removeMember(alice, FeatureType.GROUP, id, alice));
        social.block(alice, bob); assertEquals(1, social.members(alice, FeatureType.GROUP, id, false).size());
    }
    @Test void approvalProtectsPostsAndCapacityAndPrivateMetadata() {
        String id = community("approval", "public", 2);
        social.join(bob, FeatureType.COMMUNITY, id, Map.of("message", "가입 희망"));
        assertEquals(1, social.members(alice, FeatureType.COMMUNITY, id, true).size());
        assertThrows(ApiException.class, () -> social.createPost(bob, id, FeatureType.POST, Map.of("body", "가입 전 글")));
        assertThrows(ApiException.class, () -> social.decide(bob, id, bob, Map.of("approved", true)));
        social.decide(alice, id, bob, Map.of("approved", true));
        assertThrows(ApiException.class, () -> social.join(stranger, FeatureType.COMMUNITY, id, Map.of()));
        String privateId = community("open", "private", 10);
        assertThrows(ApiException.class, () -> social.space(bob, FeatureType.COMMUNITY, privateId));
        assertTrue(social.spaces(bob, FeatureType.COMMUNITY).stream().noneMatch(row -> privateId.equals(row.get("id"))));
    }
    /** 커뮤니티 목록은 DB에서 거른다. 소개 글에 공개 표시와 같은 글자를 적어도 비공개 모임은 보이지 않는다(IMP-108). */
    @Test void communityPageShowsPublicAndMyOwnOnly() {
        String open = community("open", "public", 10), closed = community("open", "private", 10);
        String tricky = social.createSpace(alice, FeatureType.COMMUNITY, Map.of("title", "숨은 모임", "desc", "\"visibility\":\"public\"", "joinPolicy", "open", "visibility", "private", "capacity", 5)).get("id").toString();
        for (String q : new String[] {null, "", "모임", "public"}) {
            var seen = ids(social.communityPage(bob, q, 0, 100));
            assertFalse(seen.contains(closed)); assertFalse(seen.contains(tricky));
        }
        assertTrue(ids(social.communityPage(bob, null, 0, 100)).contains(open));
        assertTrue(ids(social.communityPage(alice, null, 0, 100)).containsAll(List.of(open, closed, tricky)));
        assertEquals(List.of(tricky), ids(social.communityPage(alice, "숨은 모임", 0, 100)));
        assertEquals(ids(social.communityPage(alice, null, 0, 100)).size(), social.communityPage(alice, null, 0, 1).total());
        social.addMember(alice, FeatureType.COMMUNITY, closed, Map.of("userId", bob, "role", "viewer"));
        assertEquals("INVITED", social.communityPage(bob, null, 0, 100).items().stream().filter(row -> closed.equals(row.get("id"))).findFirst().orElseThrow().get("membership"));
    }
    private List<String> ids(FeaturePage page) { return page.items().stream().map(row -> row.get("id").toString()).toList(); }
    /** 한 사람이 차단하면 두 사람 모두 상대의 글을 보지 못한다. 좋아요와 댓글 수는 글마다 따로 센다. */
    @Test void postPageHidesBlockedAuthorsBothWaysAndCountsPerPost() {
        String id = community("open", "public", 10); social.join(bob, FeatureType.COMMUNITY, id, Map.of()); social.join(stranger, FeatureType.COMMUNITY, id, Map.of());
        String first = social.createPost(alice, id, FeatureType.POST, Map.of("body", "앨리스 글")).get("id").toString(), second = social.createPost(bob, id, FeatureType.POST, Map.of("body", "밥 글")).get("id").toString();
        social.like(alice, id, first, true); social.like(stranger, id, first, true); social.comment(bob, id, second, Map.of("body", "댓글"));
        var rows = new HashMap<Object, Map<String,Object>>(); social.postPage(alice, id, null, 0, 20).items().forEach(row -> rows.put(row.get("id"), row));
        assertEquals(2L, rows.get(first).get("likes")); assertEquals(true, rows.get(first).get("liked")); assertEquals(0L, rows.get(first).get("comments"));
        assertEquals(0L, rows.get(second).get("likes")); assertEquals(false, rows.get(second).get("liked")); assertEquals(1L, rows.get(second).get("comments"));
        social.block(bob, alice);
        assertEquals(List.of(first), ids(social.postPage(alice, id, null, 0, 20))); assertEquals(List.of(second), ids(social.postPage(bob, id, null, 0, 20)));
        assertEquals(2, social.postPage(stranger, id, null, 0, 20).total());
    }
    @Test void postsUseAuthenticatedAuthorAndOnlyAuthorOrOwnerCanDelete() {
        String id = community("open", "public", 10); social.join(bob, FeatureType.COMMUNITY, id, Map.of());
        var post = social.createPost(bob, id, FeatureType.POST, Map.of("body", "첫 글")); String postId = post.get("id").toString();
        assertEquals(bob, post.get("authorId"));
        assertThrows(ApiException.class, () -> social.createPost(bob, id, FeatureType.POST, Map.of("body", "위조", "authorId", alice)));
        assertThrows(ApiException.class, () -> social.updatePost(alice, id, postId, Map.of("body", "수정", "version", 1)));
        social.comment(alice, id, postId, Map.of("body", "댓글"));
        social.like(alice, id, postId, true); social.like(alice, id, postId, true);
        var details = social.posts(alice, id, FeatureType.POST).get(0);
        assertEquals(1L, details.get("likes")); assertEquals(1L, details.get("comments")); assertEquals(true, details.get("liked"));
        social.deletePost(alice, id, postId, 1); assertTrue(store.all(id, FeatureType.POST).isEmpty()); assertTrue(store.all(id, FeatureType.COMMENT).isEmpty());
    }
    @Test void challengeCheckinsAreIdempotentAndDoNotExposePrivateWorkData() {
        String id = community("open", "public", 10); social.join(bob, FeatureType.COMMUNITY, id, Map.of());
        String today = java.time.LocalDate.now(java.time.ZoneId.of("Asia/Seoul")).toString();
        String challenge = challenges.create(alice, id, Map.of("title", "챌린지", "startDate", today, "days", 7)).get("id").toString();
        assertThrows(ApiException.class, () -> challenges.checkin(bob, id, challenge, today, Map.of()));
        challenges.join(bob, id, challenge, Map.of()); challenges.checkin(bob, id, challenge, today, Map.of()); challenges.checkin(bob, id, challenge, today, Map.of());
        var row = challenges.ranking(alice, id, challenge).get(0); assertEquals(bob, row.get("userId")); assertEquals(1, ((Number)row.get("doneDays")).intValue());
        assertFalse(row.containsKey("work")); assertThrows(ApiException.class, () -> challenges.ranking(stranger, id, challenge));
    }
    private String community(String policy, String visibility, int capacity) { return social.createSpace(alice, FeatureType.COMMUNITY, Map.of("title", "커뮤니티", "joinPolicy", policy, "visibility", visibility, "capacity", capacity)).get("id").toString(); }
}
