// 커뮤니티 이용이 제한된 회원이 남이 보는 글을 쓸 수 없고, 해제·만료 뒤와 허용하는 동작은 되는지 확인한다(§6-4).
package kr.timebar.diary.social;

import kr.timebar.diary.auth.*;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import java.time.*;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

@SpringJUnitConfig(FeatureTestConfig.class)
class CommunityRestrictionTest {
    @Autowired SocialService social;
    @Autowired ChallengeService challenges;
    @Autowired FeatureStore store;
    @Autowired JdbcTemplate jdbc;
    @Autowired UserRepository users;
    @Autowired kr.timebar.diary.operations.SanctionGate gate;
    String member, friend, community, post;
    LocalDate today;

    @BeforeEach void setup() {
        member = account("회원"); friend = account("친구");
        community = space(FeatureType.COMMUNITY, member, "open");
        social.join(friend, FeatureType.COMMUNITY, community, Map.of());
        post = social.createPost(member, community, FeatureType.POST, Map.of("body", "처음 쓴 글")).get("id").toString();
        today = LocalDate.now(ZoneId.of("Asia/Seoul"));
    }

    @Test void everyVisibleWritingIsRefusedUntilTheRestrictionEnds() {
        String approval = space(FeatureType.COMMUNITY, friend, "approval"), open = space(FeatureType.COMMUNITY, friend, "open");
        String shared = challenge(true);
        challenges.join(member, community, shared, Map.of("consent", true));
        var writes = new LinkedHashMap<String, Runnable>();
        writes.put("만들기", () -> space(FeatureType.COMMUNITY, member, "open"));
        writes.put("고치기", () -> social.updateSpace(member, FeatureType.COMMUNITY, community, changed(Map.of("title", "새 이름"))));
        writes.put("승인이 필요한 가입 신청", () -> social.join(member, FeatureType.COMMUNITY, approval, Map.of()));
        writes.put("메시지가 있는 가입", () -> social.join(member, FeatureType.COMMUNITY, open, Map.of("message", "안녕하세요")));
        writes.put("초대", () -> social.addMember(member, FeatureType.COMMUNITY, community, Map.of("userId", account("초대받은 사람"))));
        writes.put("글 쓰기", () -> social.createPost(member, community, FeatureType.POST, Map.of("body", "새 글")));
        writes.put("글 고치기", () -> social.updatePost(member, community, post, Map.of("body", "고친 글", "version", store.get(community, FeatureType.POST, post).get("version"))));
        writes.put("댓글", () -> social.comment(member, community, post, Map.of("body", "댓글")));
        writes.put("챌린지 만들기", () -> challenges.create(member, community, Map.of("title", "달리기", "startDate", today.toString(), "days", 3)));
        writes.put("기록 공개 챌린지 인증", () -> challenges.checkin(member, community, shared, today.toString(), Map.of("sessionId", session(member))));

        restrict(member);
        int rows = count();
        writes.forEach((name, write) -> {
            var refused = assertThrows(ApiException.class, write::run, name);
            assertEquals(ErrorCode.COMMUNITY_RESTRICTED, refused.errorCode(), name);
            assertTrue(refused.getMessage().startsWith("커뮤니티 이용이 제한됐어요. "), name);
        });
        // 인증에 쓸 기록 하나만 늘었다
        assertEquals(rows + 1, count());
        assertEquals("처음 쓴 글", store.get(community, FeatureType.POST, post).get("body"));

        jdbc.update("UPDATE community_sanction SET lifted_at = CURRENT_TIMESTAMP WHERE user_id = ?", member);
        writes.forEach((name, write) -> assertDoesNotThrow(write::run, name));
    }

    @Test void theChatIdentityReadsTheSameRestriction() {
        var chat = new kr.timebar.diary.chat.infrastructure.CoreChatIdentity(users, social, gate);
        assertDoesNotThrow(() -> chat.requireCommunityWritable(member));
        restrict(member);
        assertEquals(ErrorCode.COMMUNITY_RESTRICTED, assertThrows(ApiException.class, () -> chat.requireCommunityWritable(member)).errorCode());
        assertDoesNotThrow(() -> chat.requireCommunityWritable(friend));
        assertDoesNotThrow(() -> chat.requireCommunityJoinable(friend));
        assertTrue(assertThrows(ApiException.class, () -> chat.requireCommunityJoinable(member)).getMessage().matches("커뮤니티 이용이 정지된 동안에는 커뮤니티 방에 참여할 수 없어요\\. \\(\\d+월 \\d+일까지\\)"));
        assertEquals(Set.of(member), chat.communityRestricted(List.of(member, friend)));
        assertEquals(Set.of(), chat.communityRestricted(List.of()));
        jdbc.update("UPDATE community_sanction SET kind = 'BAN', ends_at = NULL WHERE user_id = ?", member);
        assertEquals("커뮤니티 이용이 정지된 동안에는 커뮤니티 방에 참여할 수 없어요.", assertThrows(ApiException.class, () -> chat.requireCommunityJoinable(member)).getMessage());
        assertEquals(Set.of(member), chat.communityRestricted(List.of(member)));
        jdbc.update("UPDATE community_sanction SET kind = 'WARN' WHERE user_id = ?", member);
        assertEquals(Set.of(), chat.communityRestricted(List.of(member)));
    }

    @Test void anEndedSuspensionStopsNothing() {
        restrict(member);
        jdbc.update("UPDATE community_sanction SET ends_at = ? WHERE user_id = ?", utc(Instant.now().minusSeconds(1)), member);
        social.createPost(member, community, FeatureType.POST, Map.of("body", "새 글"));
        social.comment(member, community, post, Map.of("body", "댓글"));
    }

    @Test void readingReactingLeavingAndPrivateFeaturesStayOpen() {
        String open = space(FeatureType.COMMUNITY, friend, "open"), invited = space(FeatureType.COMMUNITY, friend, "approval");
        social.addMember(friend, FeatureType.COMMUNITY, invited, Map.of("userId", member));
        String quiet = challenge(false);
        challenges.join(member, community, quiet, Map.of());
        restrict(member);

        assertEquals("ACTIVE", social.join(member, FeatureType.COMMUNITY, open, Map.of()).get("membership"));
        assertEquals("ACTIVE", social.join(member, FeatureType.COMMUNITY, invited, Map.of()).get("membership"));
        // 이미 회원이면 메시지를 보내도 지금 상태만 돌려준다
        assertEquals("ACTIVE", social.join(member, FeatureType.COMMUNITY, open, Map.of("message", "안녕하세요")).get("membership"));
        assertEquals(1, social.posts(member, community, FeatureType.POST).size());
        social.like(member, community, post, true);
        assertEquals("self", challenges.checkin(member, community, quiet, today.toString(), Map.of()).get("method"));
        assertEquals("record", challenges.checkin(member, community, quiet, today.toString(), Map.of("sessionId", session(member))).get("method"));
        challenges.leave(member, community, quiet);
        social.removeMember(member, FeatureType.COMMUNITY, open, member);
        social.deletePost(member, community, post, version(FeatureType.POST, community, post));
        social.deleteSpace(member, FeatureType.COMMUNITY, community, version(FeatureType.COMMUNITY, FeatureStore.SYSTEM, community));

        String group = space(FeatureType.GROUP, member, "open");
        social.updateSpace(member, FeatureType.GROUP, group, Map.of("title", "새 그룹 이름", "version", 1));
        social.addMember(member, FeatureType.GROUP, group, Map.of("userId", friend));
    }

    @Test void anOwnerCanStillDecideRequestsWithoutWritingAReason() {
        community = space(FeatureType.COMMUNITY, member, "approval");
        String second = account("둘째");
        social.join(friend, FeatureType.COMMUNITY, community, Map.of("message", "가입할게요"));
        social.join(second, FeatureType.COMMUNITY, community, Map.of("message", "저도요"));
        restrict(member);
        social.decide(member, community, friend, Map.of("approved", true, "reason", "환영해요"));
        social.decide(member, community, second, Map.of("approved", false, "reason", "자리가 없어요"));
        assertEquals(List.of("ACTIVE", "", "REJECTED", ""), List.of(stored(friend, "status"), stored(friend, "message"), stored(second, "status"), stored(second, "message")));
    }

    @Test void anOwnerCanOnlyMakeTheCommunityPrivate() {
        restrict(member);
        for (var extra : List.<Map<String, Object>>of(Map.of("title", "새 이름"), Map.of("desc", "새 소개"), Map.of("capacity", 20), Map.of("joinPolicy", "approval"))) {
            var body = new HashMap<>(extra);
            body.put("visibility", "private");
            assertEquals(ErrorCode.COMMUNITY_RESTRICTED, error(() -> social.updateSpace(member, FeatureType.COMMUNITY, community, changed(body))));
        }
        assertEquals(ErrorCode.COMMUNITY_RESTRICTED, error(() -> social.updateSpace(member, FeatureType.COMMUNITY, community, changed(Map.of()))));
        // 화면이 저장된 값을 그대로 다시 보낸다. 빈 칸은 없는 것과 같다
        var saved = social.updateSpace(member, FeatureType.COMMUNITY, community, changed(Map.of("visibility", "private", "deadline", "", "emoji", "")));
        assertEquals(List.of("private", "아침 러닝"), List.of(saved.get("visibility"), saved.get("title")));
        assertEquals(ErrorCode.COMMUNITY_RESTRICTED, error(() -> social.updateSpace(member, FeatureType.COMMUNITY, community, changed(Map.of("visibility", "public")))));
    }

    private String account(String name) {
        var user = new UserEntity(UUID.randomUUID() + "@example.test", name, "hash", UserRole.USER, UserStatus.ACTIVE);
        when(users.findById(user.getId())).thenReturn(Optional.of(user));
        jdbc.update("INSERT INTO users(id) VALUES (?)", user.getId());
        return user.getId();
    }
    private String space(FeatureType type, String owner, String joinPolicy) {
        return social.createSpace(owner, type, type == FeatureType.GROUP ? Map.of("title", "우리 그룹")
                : Map.of("title", "아침 러닝", "desc", "함께 달려요", "joinPolicy", joinPolicy, "visibility", "public", "capacity", 10)).get("id").toString();
    }
    private String challenge(boolean open) {
        var body = new HashMap<String, Object>(Map.of("title", "아침 달리기", "startDate", today.toString(), "days", 10, "openRecords", open));
        if (open) body.putAll(Map.of("verify", "record", "minMinutes", 20));
        return challenges.create(friend, community, body).get("id").toString();
    }
    private String session(String user) {
        Instant end = today.atTime(0, 30).atZone(ZoneId.of("Asia/Seoul")).toInstant();
        return store.create(user, FeatureType.ACTUAL_SESSION, Map.of("title", "한강 러닝", "timeZone", "Asia/Seoul", "state", "COMPLETED", "startedAt", end.minusSeconds(1500).toString(),
                "endedAt", end.toString(), "elapsedSeconds", 1500, "finishKey", UUID.randomUUID().toString())).get("id").toString();
    }
    /** 저장된 커뮤니티 값에 바꿀 것만 더한 고치기 본문. */
    private Map<String, Object> changed(Map<String, Object> changes) {
        var row = store.get(FeatureStore.SYSTEM, FeatureType.COMMUNITY, community);
        var body = FeatureStore.payload(row);
        body.putAll(changes);
        body.put("version", row.get("version"));
        return body;
    }
    private void restrict(String user) {
        jdbc.update("INSERT INTO community_sanction (id, user_id, kind, reason, starts_at, ends_at, created_by) VALUES (?, ?, 'SUSPEND', '광고', ?, ?, 'admin')",
                UlidGenerator.newUlid(), user, utc(Instant.now()), utc(Instant.now().plus(Duration.ofDays(7))));
    }
    private int count() { return jdbc.queryForObject("SELECT (SELECT COUNT(*) FROM feature_record) + (SELECT COUNT(*) FROM feature_member) + (SELECT COUNT(*) FROM challenge_checkin)", Integer.class); }
    private long version(FeatureType type, String owner, String id) { return ((Number) store.get(owner, type, id).get("version")).longValue(); }
    private String stored(String user, String column) { return jdbc.queryForObject("SELECT " + column + " FROM feature_member WHERE space_id = ? AND user_id = ?", String.class, community, user); }
    private static ErrorCode error(Runnable action) { return assertThrows(ApiException.class, action::run).errorCode(); }
    private static LocalDateTime utc(Instant at) { return LocalDateTime.ofInstant(at, ZoneOffset.UTC); }
}
