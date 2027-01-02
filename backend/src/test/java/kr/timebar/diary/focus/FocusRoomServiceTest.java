// 같이 하기의 참여·갱신·나가기와 누가 어떤 상태로 보이는지를 메모리 저장소로 검증한다(설계 5, 7).
package kr.timebar.diary.focus;

import kr.timebar.diary.chat.infrastructure.jdbc.ChatRepository;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.time.Duration;
import java.util.*;

import static kr.timebar.diary.focus.FocusFixture.OTHER_ROOM;
import static kr.timebar.diary.focus.FocusFixture.ROOM;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;

class FocusRoomServiceTest {
    final FocusFixture f = new FocusFixture();
    final FocusRoomService service = f.service;

    @BeforeEach void setup() { f.member(ROOM, "a", "b"); }

    private static List<String> ids(FocusRoomService.FocusRoom room) { return room.participants().stream().map(FocusRoomService.Participant::userId).toList(); }
    private static void fails(ErrorCode code, Runnable action) { assertEquals(code, assertThrows(ApiException.class, action::run).errorCode()); }
    private void conflicts(String message, Runnable action) {
        var error = assertThrows(ApiException.class, action::run);
        assertEquals(ErrorCode.CONFLICT, error.errorCode());
        assertEquals(message, error.getMessage());
    }

    @Test void joiningShowsNicknameStateAndTime() {
        f.nicknames.put("a", "민준");
        f.join(ROOM, "a");
        f.now = f.now.plusSeconds(120);
        var seen = service.room("b", ROOM);
        assertFalse(seen.joined());
        assertEquals(1, seen.total());
        assertEquals(List.of(new FocusRoomService.Participant("a", "민준", "FOCUSING", 120)), seen.participants());
        assertTrue(service.room("a", ROOM).joined());
        assertEquals(ROOM, service.current("a"));
        assertNull(service.current("b"));
    }

    @Test void orderIsMeThenFocusingThenRestingThenNickname() {
        f.member(ROOM, "c", "d", "e");
        f.nicknames.putAll(Map.of("b", "하", "c", "나", "d", "가", "e", "다"));
        for (String user : List.of("a", "b", "c", "d", "e")) f.join(ROOM, user);
        for (String user : List.of("a", "d")) {
            var row = f.recordings.entrySet().stream().filter(entry -> entry.getKey().startsWith(user + "/")).findFirst().orElseThrow().getValue();
            row.put("state", "PAUSED");
            row.put("pauses", List.of(Map.of("from", f.now.plusSeconds(1).toString())));
        }
        assertEquals(List.of("a", "c", "e", "b", "d"), ids(service.room("a", ROOM)));
    }

    @Test void outsiderAndUnknownRoomAreNotFound() {
        String id = f.running("x");
        fails(ErrorCode.NOT_FOUND, () -> service.room("x", ROOM));
        fails(ErrorCode.NOT_FOUND, () -> service.put("x", ROOM, id, true));
        fails(ErrorCode.NOT_FOUND, () -> service.room("a", OTHER_ROOM));
        fails(ErrorCode.NOT_FOUND, () -> service.room("a", "../x"));
        assertEquals(0, service.room("a", ROOM).total());
    }

    @Test void onlyMyOwnVisibleRecordCanBeAttached() {
        String mine = f.running("a"), theirs = f.running("b");
        conflicts("진행 중인 타이머가 없어요.", () -> service.put("a", ROOM, theirs, true));
        conflicts("진행 중인 타이머가 없어요.", () -> service.put("a", ROOM, "no-such-recording", true));
        f.recording("a", mine).putAll(Map.of("state", "COMPLETED", "endedAt", f.now.toString()));
        f.now = f.now.plusSeconds(901);
        conflicts("진행 중인 타이머가 없어요.", () -> service.put("a", ROOM, mine, true));
        assertNull(service.current("a"));
        f.verifySignals(ROOM, 0);
    }

    /** 타이머가 끝나 숨겨져도 참여는 남고, 다음 타이머를 붙이거나 되돌리면 다시 보인다. */
    @Test void aHiddenParticipantStaysJoinedAndReturns() {
        String first = f.join(ROOM, "a");
        f.recording("a", first).putAll(Map.of("state", "COMPLETED", "endedAt", f.now.toString()));
        assertEquals("RESTING", service.room("b", ROOM).participants().get(0).state());
        f.now = f.now.plusSeconds(901);
        var mine = service.room("a", ROOM);
        assertTrue(mine.joined());
        assertEquals(0, mine.total());
        var row = f.recording("a", first);
        row.remove("endedAt");
        row.put("state", "RUNNING");
        assertEquals("FOCUSING", service.put("a", ROOM, first, false).participants().get(0).state());
        String second = f.running("a");
        assertEquals(1, service.put("a", ROOM, second, false).total());
    }

    @Test void refreshKeepsExpiryAndJoiningAgainRestartsIt() {
        String id = f.join(ROOM, "a");
        f.now = f.now.plus(Duration.ofHours(11));
        assertTrue(service.put("a", ROOM, id, false).joined());
        f.now = f.now.plus(Duration.ofHours(1));
        assertFalse(service.room("a", ROOM).joined());
        assertNull(service.current("a"));
        conflicts("참여 중이 아니에요.", () -> service.put("a", ROOM, id, false));
        service.put("a", ROOM, id, true);
        f.now = f.now.plus(Duration.ofHours(11));
        service.put("a", ROOM, id, true);
        f.now = f.now.plus(Duration.ofHours(11));
        assertTrue(service.room("a", ROOM).joined());
    }

    @Test void leavingTheRoomOrRejoiningItEndsVisibility() {
        String id = f.join(ROOM, "a");
        f.members.get(ROOM).remove("a");
        assertEquals(0, service.room("b", ROOM).total());
        assertNull(service.current("a"));
        fails(ErrorCode.NOT_FOUND, () -> service.put("a", ROOM, id, false));
        f.members.get(ROOM).put("a", f.now.plusSeconds(5));
        assertEquals(0, service.room("b", ROOM).total());
        assertFalse(service.room("a", ROOM).joined());
        assertNull(service.current("a"));
        conflicts("참여 중이 아니에요.", () -> service.put("a", ROOM, id, false));
        assertFalse(service.room("a", ROOM).joined());
    }

    @Test void joiningAnotherRoomMovesMeAndTellsBothRooms() {
        String id = f.join(ROOM, "a");
        f.member(OTHER_ROOM, "a");
        service.put("a", OTHER_ROOM, id, true);
        assertEquals(OTHER_ROOM, service.current("a"));
        assertEquals(0, service.room("b", ROOM).total());
        f.verifySignals(ROOM, 2);
        f.verifySignals(OTHER_ROOM, 1);
        conflicts("참여 중이 아니에요.", () -> service.put("a", ROOM, id, false));
        assertEquals(OTHER_ROOM, service.current("a"));
        service.leave("a", ROOM);
        assertEquals(OTHER_ROOM, service.current("a"));
    }

    @Test void leavingTwiceWorksAndStaysLeftForOtherDevices() {
        String id = f.join(ROOM, "a");
        service.leave("a", ROOM);
        service.leave("a", ROOM);
        f.verifySignals(ROOM, 2);
        assertNull(service.current("a"));
        assertEquals(0, service.room("b", ROOM).total());
        conflicts("참여 중이 아니에요.", () -> service.put("a", ROOM, id, false));
        assertNull(service.current("a"));
    }

    @Test void leavingStillWorksAfterIAmNoLongerAMember() {
        f.join(ROOM, "a");
        f.members.get(ROOM).remove("a");
        service.leave("a", ROOM);
        f.member(ROOM, "a");
        assertNull(service.current("a"));
    }

    @Test void anUnusableAccountHidesOnlyThatPersonAndCannotRead() {
        f.join(ROOM, "a");
        f.join(ROOM, "b");
        f.inactive.add("a");
        assertEquals(List.of("b"), ids(service.room("b", ROOM)));
        fails(ErrorCode.FORBIDDEN, () -> service.room("a", ROOM));
        fails(ErrorCode.FORBIDDEN, () -> service.current("a"));
    }

    /** a와 b는 차단 관계, c는 무관하다. 누가 차단했든 두 사람은 서로의 줄과 인원 수에서 빠진다. */
    @Test void blockedPeopleDoNotSeeOrCountEachOther() {
        f.member(ROOM, "c");
        var joined = new HashMap<String,String>();
        for (String user : List.of("a", "b", "c")) joined.put(user, f.join(ROOM, user));
        for (var block : List.of(List.of("a", "b"), List.of("b", "a"))) {
            f.blocks.clear();
            f.blocks.add(block);
            for (var pair : List.of(List.of("a", "b"), List.of("b", "a"))) {
                String me = pair.get(0), other = pair.get(1);
                for (var seen : List.of(service.room(me, ROOM), service.put(me, ROOM, joined.get(me), true), service.put(me, ROOM, joined.get(me), false))) {
                    assertEquals(2, seen.total());
                    assertEquals(List.of(me, "c"), ids(seen));
                    assertFalse(ids(seen).contains(other));
                }
            }
            assertEquals(3, service.room("c", ROOM).total());
        }
    }

    /** 커뮤니티 이용이 제한되면 읽기와 나가기만 된다. 다른 회원에게도 보이지 않는다(DEC-371). */
    @Test void aRestrictedAccountCannotTakePartInACommunityRoom() {
        f.communityRooms.add(ROOM);
        String id = f.join(ROOM, "a");
        f.join(ROOM, "b");
        f.restricted.add("a");
        var others = service.room("b", ROOM);
        assertEquals(1, others.total());
        assertEquals(List.of("b"), ids(others));
        f.verifySignals(ROOM, 3);
        service.room("b", ROOM);
        f.verifySignals(ROOM, 3);
        var mine = service.room("a", ROOM);
        assertFalse(mine.joined());
        assertEquals(List.of("b"), ids(mine));
        for (boolean join : List.of(true, false)) fails(ErrorCode.COMMUNITY_RESTRICTED, () -> service.put("a", ROOM, id, join));
        fails(ErrorCode.COMMUNITY_RESTRICTED, () -> service.put("a", ROOM, "no-such-recording", true));
        assertDoesNotThrow(() -> service.leave("a", ROOM));
        // 풀린 뒤에는 저절로 돌아오지 않고 다시 참여한다
        f.restricted.clear();
        assertNull(service.current("a"));
        assertEquals(2, service.put("a", ROOM, id, true).total());
    }

    @Test void aRestrictionEndsMyEntryOnRefreshAndOnCurrent() {
        f.communityRooms.add(ROOM);
        String id = f.join(ROOM, "a");
        f.restricted.add("a");
        fails(ErrorCode.COMMUNITY_RESTRICTED, () -> service.put("a", ROOM, id, false));
        assertTrue(f.store.find("a").isEmpty());
        f.restricted.clear();
        service.put("a", ROOM, id, true);
        f.restricted.add("a");
        assertNull(service.current("a"));
        assertTrue(f.store.find("a").isEmpty());
    }

    @Test void aRestrictionDoesNotReachOtherRooms() {
        f.communityRooms.add(OTHER_ROOM);
        f.restricted.add("a");
        String id = f.join(ROOM, "a");
        assertEquals(ROOM, service.current("a"));
        assertTrue(service.put("a", ROOM, id, false).joined());
        assertEquals(1, service.room("b", ROOM).total());
    }

    @Test void theListStopsAtOneHundredAfterFiltering() {
        f.join(ROOM, "a");
        for (int i = 0; i < 101; i++) f.join(ROOM, "p%03d".formatted(i));
        f.blocks.add(List.of("a", "p000"));
        var seen = service.room("a", ROOM);
        assertEquals(101, seen.total());
        assertEquals(100, seen.participants().size());
        assertEquals("a", seen.participants().get(0).userId());
        assertFalse(ids(seen).contains("p000"));
    }

    @Test void aFailedSignalDoesNotFailTheRequest() {
        doThrow(new IllegalStateException("down")).when(f.redis).convertAndSend(anyString(), anyString());
        f.join(ROOM, "a");
        assertEquals(ROOM, service.current("a"));
        service.leave("a", ROOM);
        assertNull(service.current("a"));
    }

    /** 지금 구성원의 ID와 가입 시각(마이크로초)만 읽는다. */
    @Test void membershipQueryReadsCurrentMembersWithMicroseconds() {
        var jdbc = new JdbcTemplate(new DriverManagerDataSource("jdbc:h2:mem:focus_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", ""));
        jdbc.execute("CREATE TABLE chat_member(room_id CHAR(26), user_id CHAR(26), joined_at TIMESTAMP(6), left_at TIMESTAMP(6))");
        jdbc.update("INSERT INTO chat_member VALUES ('r','stays',TIMESTAMP '2027-01-02 03:04:05.123456',NULL)");
        jdbc.update("INSERT INTO chat_member VALUES ('r','left',TIMESTAMP '2027-01-02 03:04:05',TIMESTAMP '2027-01-02 04:00:00')");
        var found = new ChatRepository(jdbc).memberships("r");
        assertEquals(1, found.size());
        assertEquals("stays", found.get(0).userId().strip());
        assertEquals(123_456_000, found.get(0).joinedAt().getNano());
    }
}
