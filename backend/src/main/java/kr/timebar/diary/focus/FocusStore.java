// 같이 하기 참여 값(방·타이머 기록 번호·가입 시각)의 저장 경계. 운영은 Redis, 시험은 메모리를 쓴다.
package kr.timebar.diary.focus;

import java.time.Duration;
import java.util.Map;
import java.util.Optional;

public interface FocusStore {
    /** 참여한 때부터 남는 시간. 갱신으로 늘지 않는다(DEC-266). */
    Duration TTL = Duration.ofHours(12);

    record Entry(String roomId, String recordingId, String memberSince) {}

    Optional<Entry> find(String userId);
    /** 방에 참여한 계정과 값. 값이 없거나 다른 방인 계정은 방 목록에서 지운다. */
    Map<String,Entry> room(String roomId);
    /** 참여한다. 다른 방에서 옮겼으면 그 방을 돌려준다. */
    Optional<String> join(String userId, Entry entry);
    /** 같은 방·가입 시각일 때만 바꾸고 만료는 그대로 둔다. */
    boolean update(String userId, Entry entry);
    /** 그 방에 참여 중일 때만 지운다. */
    boolean leave(String userId, String roomId);
}
