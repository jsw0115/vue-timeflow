// 같이 하기에 보일 타이머 상태(집중·쉼·숨김)와 기록 시간을 고정한 시각으로 검증한다(설계 5.1, DEC-267-b).
package kr.timebar.diary.records;

import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.*;

import static kr.timebar.diary.records.RecordingTime.FocusTime;
import static org.junit.jupiter.api.Assertions.assertEquals;

class RecordingTimeFocusTest {
    private static final Instant START = Instant.parse("2027-01-02T00:00:00Z");

    private static String at(long seconds) { return START.plusSeconds(seconds).toString(); }
    private static Map<String,Object> pause(long from, Long to) {
        var pause = new HashMap<String,Object>();
        pause.put("from", at(from));
        if (to != null) pause.put("to", at(to));
        return pause;
    }
    private static Map<String,Object> row(String state, Integer targetMinutes, Long ended, List<Map<String,Object>> pauses) {
        var row = new HashMap<String,Object>(Map.of("state", state, "startedAt", at(0), "pauses", pauses));
        if (targetMinutes != null) row.put("targetMinutes", targetMinutes);
        if (ended != null) row.put("endedAt", at(ended));
        return row;
    }
    private static Optional<FocusTime> focus(Map<String,Object> row, Instant now) { return RecordingTime.focus(row, now); }
    private static Optional<FocusTime> focusing(long seconds) { return Optional.of(new FocusTime("FOCUSING", seconds)); }
    private static Optional<FocusTime> resting(long seconds) { return Optional.of(new FocusTime("RESTING", seconds)); }

    @Test void runningCountsUntilNowWithoutPauses() {
        assertEquals(focusing(600), focus(row("RUNNING", null, null, List.of()), START.plusSeconds(600)));
        assertEquals(focusing(1000), focus(row("RUNNING", 25, null, List.of()), START.plusSeconds(1000)));
        assertEquals(focusing(500), focus(row("RUNNING", null, null, List.of(pause(100, 200L))), START.plusSeconds(600)));
    }

    /** 재개 시각이 읽는 시각보다 조금 뒤여도 계산이 실패하지 않는다. */
    @Test void runningResumedJustAfterNowStaysReadable() {
        assertEquals(focusing(100), focus(row("RUNNING", null, null, List.of(pause(100, 200L))), START.plusSeconds(199)));
    }

    @Test void pausedCountsUntilTheOpenPause() {
        assertEquals(resting(300), focus(row("PAUSED", null, null, List.of(pause(300, null))), START.plusSeconds(9000)));
        assertEquals(resting(200), focus(row("PAUSED", 25, null, List.of(pause(100, 200L), pause(300, null))), START.plusSeconds(9000)));
    }

    @Test void completedShowsForFifteenMinutes() {
        var row = row("COMPLETED", null, 600L, List.of(pause(100, 200L)));
        assertEquals(resting(500), focus(row, START.plusSeconds(600 + 900)));
        assertEquals(Optional.empty(), focus(row, START.plusSeconds(600 + 900).plusMillis(1)));
        assertEquals(Optional.empty(), focus(row, START.plusSeconds(600 + 901)));
    }

    /** 목표를 지난 진행 중 기록은 목표 시각(시작 + 목표 + 닫힌 일시정지)에 끝난 것으로 본다. */
    @Test void runningPastTargetRestsAtTargetThenHides() {
        var row = row("RUNNING", 25, null, List.of(pause(100, 200L)));
        assertEquals(focusing(1499), focus(row, START.plusSeconds(1599)));
        assertEquals(resting(1500), focus(row, START.plusSeconds(1600)));
        assertEquals(resting(1500), focus(row, START.plusSeconds(1600 + 900)));
        assertEquals(Optional.empty(), focus(row, START.plusSeconds(1600 + 901)));
    }

    /** 목표 시각 뒤에 일시정지·재개한 기록도 목표 시각 계산은 같다. */
    @Test void pauseAfterTargetMovesTheTargetByThePausedLength() {
        var row = row("RUNNING", 25, null, List.of(pause(1600, 1700L)));
        assertEquals(resting(1500), focus(row, START.plusSeconds(1800)));
        assertEquals(Optional.empty(), focus(row, START.plusSeconds(1600 + 901)));
    }
}
