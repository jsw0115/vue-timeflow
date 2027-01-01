// 플래너의 실제 기록과 집중 타이머를 서버 시각으로 시작·일시정지·재개하고 계정별 멱등 종료·되돌리기·취소와 복구를 제공한다.
package kr.timebar.diary.records;

import kr.timebar.diary.common.AccountLock;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.feature.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
@Transactional
public class ActualRecordingService {
    /** 끝낸 기록을 되돌릴 수 있는 시간(초). */
    private static final long REOPEN_SECONDS = 60;
    private final FeatureStore store;
    private final JdbcTemplate jdbc;
    private final RecordLinks links;
    private final Clock clock;

    @Autowired
    public ActualRecordingService(FeatureStore store, JdbcTemplate jdbc, RecordLinks links) { this(store, jdbc, links, Clock.systemUTC()); }
    /** 시각 경계를 시험하려고 시계를 주입한다(DayPolicy와 같은 방식). */
    ActualRecordingService(FeatureStore store, JdbcTemplate jdbc, RecordLinks links, Clock clock) { this.store = store; this.jdbc = jdbc; this.links = links; this.clock = clock; }

    public List<Map<String,Object>> list(String user) { return store.all(user, FeatureType.ACTUAL_SESSION); }
    public Map<String,Object> get(String user, String id) { return store.get(user, FeatureType.ACTUAL_SESSION, id); }
    public Map<String,Object> current(String user) {
        var result = new LinkedHashMap<String,Object>();
        result.put("active", list(user).stream().filter(ActualRecordingService::active).findFirst().orElse(null));
        result.put("serverTime", clock.instant().toString());
        return result;
    }
    public Map<String,Object> start(String user, Map<String,Object> body) {
        FeatureInput.keys(body, Set.of("requestId", "title", "timeZone", "sourceKind", "sourceId", "mode", "targetMinutes"));
        String id = requestId(body, "requestId");
        String title = FeatureInput.requiredText(body, "title");
        if (title.length() > 200) FeatureInput.fail("기록 제목은 200자 이하입니다.");
        String zone = FeatureInput.requiredText(body, "timeZone");
        try { ZoneId.of(zone); } catch (DateTimeException e) { FeatureInput.fail("유효한 IANA 시간대가 필요합니다."); }
        // 할 일·일정에서 시작한 기록은 원본 종류와 ID를 남긴다(UF-91). 둘 다 보내거나 둘 다 빼야 한다
        String sourceKind = FeatureInput.text(body, "sourceKind"), sourceId = FeatureInput.text(body, "sourceId");
        if (sourceKind.isEmpty() != sourceId.isEmpty()) FeatureInput.fail("sourceKind와 sourceId는 함께 보내야 합니다.");
        if (!sourceKind.isEmpty() && !Set.of(RecordLinks.TASK, RecordLinks.SCHEDULE).contains(sourceKind)) FeatureInput.fail("sourceKind는 task 또는 schedule입니다.");
        // 집중 타이머는 모드와 목표 시간을 남긴다. 스톱워치·플래너 기록에는 목표 시간을 채우지 않는다(UF-120)
        RecordingTime.validateTimer(body);
        String mode = FeatureInput.text(body, "mode");
        Integer target = body.get("targetMinutes") instanceof Number number ? number.intValue() : null;
        AccountLock.hold(jdbc, user);
        var previous = store.optional(user, FeatureType.ACTUAL_SESSION, id);
        if (previous.isPresent()) {
            if (!title.equals(previous.get().get("title")) || !zone.equals(previous.get().get("timeZone"))
                    || !sourceKind.equals(FeatureInput.text(previous.get(), "sourceKind")) || !sourceId.equals(FeatureInput.text(previous.get(), "sourceId"))
                    || !mode.equals(FeatureInput.text(previous.get(), "mode")) || !Objects.equals(target, previous.get().get("targetMinutes") instanceof Number number ? number.intValue() : null)) conflict();
            return previous.get();
        }
        // 다른 계정의 할 일·일정이면 404이고 기록을 만들지 않는다(UT-145)
        if (!sourceKind.isEmpty()) links.requireTitle(user, sourceKind, sourceId);
        if (list(user).stream().anyMatch(ActualRecordingService::active))
            throw new ApiException(ErrorCode.CONFLICT, "진행 중인 기록을 먼저 복구해 종료해주세요.");
        var data = new LinkedHashMap<String,Object>(Map.of("title", title, "timeZone", zone, "state", "RUNNING", "startedAt", stamp().toString()));
        if (!mode.isEmpty()) data.put("mode", mode);
        if (target != null) data.put("targetMinutes", target);
        if (sourceKind.isEmpty()) return store.create(user, FeatureType.ACTUAL_SESSION, id, data);
        data.put("sourceKind", sourceKind); data.put("sourceId", sourceId);
        var created = store.create(user, FeatureType.ACTUAL_SESSION, id, data);
        links.link(user, sourceKind, sourceId, RecordLinks.ACTUAL, id);
        return created;
    }
    public Map<String,Object> finish(String user, String id, Map<String,Object> body) {
        FeatureInput.keys(body, Set.of("requestId", "version", "endedAt"));
        String key = requestId(body, "requestId");
        long version = FeatureInput.version(body);
        Instant end = FeatureInput.instant(FeatureInput.requiredText(body, "endedAt"));
        AccountLock.hold(jdbc, user);
        var row = store.lock(user, FeatureType.ACTUAL_SESSION, id);
        if ("COMPLETED".equals(row.get("state"))) {
            if (!key.equals(row.get("finishKey")) || !end.toString().equals(row.get("endedAt"))) conflict();
            return row;
        }
        Instant start = Instant.parse(row.get("startedAt").toString());
        if (end.isBefore(start) || end.isAfter(clock.instant().plusSeconds(5))) FeatureInput.fail("종료 시각은 기록 시작 이후이며 현재 시각을 넘을 수 없습니다.");
        // 마지막 일시정지·재개보다 이른 종료는 음수 시간을 만들므로 받지 않는다(UF-122)
        if (end.isBefore(RecordingTime.lastBoundary(row))) FeatureInput.fail("종료 시각은 마지막 일시정지·재개 이후여야 합니다.");
        var data = FeatureStore.payload(row);
        // 일시정지한 채 끝내면 그 일시정지를 종료 시각에서 닫는다. 일시정지와 같은 시각이면 길이 0이라 기록 시간에 영향이 없으므로 구간을 버린다
        if ("PAUSED".equals(row.get("state"))) data.put("pauses", end.equals(RecordingTime.lastBoundary(row)) ? dropLast(row) : closeLast(row, end));
        data.put("state", "COMPLETED"); data.put("endedAt", end.toString()); data.put("finishKey", key);
        data.put("elapsedSeconds", RecordingTime.seconds(data));
        return store.replace(user, FeatureType.ACTUAL_SESSION, id, version, data);
    }
    /** 진행 중 기록을 서버 시각으로 일시정지한다. 일시정지 구간은 기록 시간에서 뺀다(UF-122). */
    public Map<String,Object> pause(String user, String id, Map<String,Object> body) {
        var row = command(user, id, body, "RUNNING", "진행 중인 기록만 일시정지할 수 있습니다.");
        var pauses = new ArrayList<Object>(row.get("pauses") instanceof List<?> list ? list : List.of());
        if (pauses.size() >= RecordingTime.MAX_PAUSES) FeatureInput.fail("일시정지는 한 기록에 " + RecordingTime.MAX_PAUSES + "번까지입니다.");
        Instant now = stamp();
        if (now.isBefore(RecordingTime.lastBoundary(row))) conflict();
        pauses.add(new LinkedHashMap<>(Map.of("from", now.toString())));
        var data = FeatureStore.payload(row);
        data.put("pauses", pauses); data.put("state", "PAUSED");
        return store.replace(user, FeatureType.ACTUAL_SESSION, id, FeatureInput.version(body), data);
    }
    /** 일시정지한 기록을 서버 시각으로 다시 시작한다. */
    public Map<String,Object> resume(String user, String id, Map<String,Object> body) {
        var row = command(user, id, body, "PAUSED", "일시정지한 기록만 다시 시작할 수 있습니다.");
        Instant boundary = RecordingTime.lastBoundary(row);
        Instant now = stamp();
        if (now.isBefore(boundary)) conflict();
        now = laterThan(boundary, now);
        var data = FeatureStore.payload(row);
        data.put("pauses", closeLast(row, now)); data.put("state", "RUNNING");
        return store.replace(user, FeatureType.ACTUAL_SESSION, id, FeatureInput.version(body), data);
    }
    /** 방금 끝낸 기록을 다시 잇는다(DEC-313). 끝낸 뒤 60초까지, 다른 항목에 넣지 않은 마지막 기록만 받는다. 원본 연결과 타이머 설정은 그대로다. */
    public Map<String,Object> reopen(String user, String id, Map<String,Object> body) {
        var row = command(user, id, body, "COMPLETED", "끝낸 기록만 되돌릴 수 있습니다.");
        if (FeatureInput.text(row, "finishKey").isEmpty()) throw new ApiException(ErrorCode.CONFLICT, "끝낸 기록만 되돌릴 수 있습니다.");
        Instant end = Instant.parse(row.get("endedAt").toString());
        if (clock.instant().isAfter(end.plusSeconds(REOPEN_SECONDS))) throw new ApiException(ErrorCode.CONFLICT, "되돌릴 수 있는 시간이 지났어요.");
        var all = list(user);
        if (all.stream().anyMatch(ActualRecordingService::active)) throw new ApiException(ErrorCode.CONFLICT, "다른 기록이 진행 중이라 되돌리지 않았어요.");
        if (all.stream().anyMatch(other -> "COMPLETED".equals(other.get("state")) && Instant.parse(other.get("endedAt").toString()).isAfter(end)))
            throw new ApiException(ErrorCode.CONFLICT, "이 뒤에 끝낸 기록이 있어 되돌리지 않았어요.");
        if (used(user, id)) throw new ApiException(ErrorCode.CONFLICT, "다른 항목에 넣은 기록이라 되돌리지 않았어요.");
        var data = FeatureStore.payload(row);
        data.keySet().removeAll(List.of("endedAt", "finishKey", "elapsedSeconds"));
        data.put("state", "RUNNING");
        // 마지막 일시정지가 종료 시각에서 닫혔으면 일시정지 중에 끝낸 기록이다. 다시 열고 PAUSED로 돌린다
        if (row.get("pauses") instanceof List<?> list && !list.isEmpty() && list.get(list.size() - 1) instanceof Map<?,?> last && row.get("endedAt").equals(last.get("to"))) {
            var pauses = new ArrayList<Object>(list);
            pauses.set(pauses.size() - 1, new LinkedHashMap<>(Map.of("from", last.get("from"))));
            data.put("pauses", pauses); data.put("state", "PAUSED");
        }
        return store.replace(user, FeatureType.ACTUAL_SESSION, id, FeatureInput.version(body), data);
    }
    /** 프로젝트에 넣었거나 경력 활동의 근거·챌린지 인증에 쓴 기록인지. 기록을 시작한 할 일·일정과의 연결은 세지 않는다. */
    private boolean used(String user, String id) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM record_link WHERE owner_id=? AND (source_kind=? AND source_id=? OR source_kind=? AND target_kind=? AND target_id=?)) OR EXISTS(SELECT 1 FROM challenge_checkin WHERE user_id=? AND session_id=?)",
                Boolean.class, user, RecordLinks.ACTUAL, id, RecordLinks.ACTIVITY, RecordLinks.ACTUAL, id, user, id));
    }
    /** 끝내지 않은 기록을 버린다. 기록과 원본 연결을 남기지 않는다(UT-215). 끝낸 기록은 취소할 수 없다. */
    public void cancel(String user, String id, Map<String,Object> body) {
        command(user, id, body, null, "끝낸 기록은 취소할 수 없습니다.");
        store.delete(user, FeatureType.ACTUAL_SESSION, id, FeatureInput.version(body));
        links.forget(user, RecordLinks.ACTUAL, id);
    }
    /** 일시정지·재개·되돌리기·취소 공통. 본인 기록을 잠그고 version과 상태를 확인한다. expected가 null이면 끝내지 않은 기록이면 된다. */
    private Map<String,Object> command(String user, String id, Map<String,Object> body, String expected, String message) {
        FeatureInput.keys(body, Set.of("version"));
        long version = FeatureInput.version(body);
        AccountLock.hold(jdbc, user);
        var row = store.lock(user, FeatureType.ACTUAL_SESSION, id);
        if (((Number)row.get("version")).longValue() != version) throw new ApiException(ErrorCode.CONFLICT, "기록이 다른 곳에서 바뀌었습니다. 기록 상태를 다시 확인해주세요.");
        if (expected == null ? !active(row) : !expected.equals(row.get("state"))) throw new ApiException(ErrorCode.CONFLICT, message);
        return row;
    }
    private static List<Object> dropLast(Map<String,Object> row) {
        var pauses = new ArrayList<Object>((List<?>)row.get("pauses"));
        pauses.remove(pauses.size() - 1);
        return pauses;
    }
    private static List<Object> closeLast(Map<String,Object> row, Instant at) {
        var pauses = new ArrayList<Object>((List<?>)row.get("pauses"));
        var last = new LinkedHashMap<String,Object>(FeatureInput.object(pauses.get(pauses.size() - 1)));
        last.put("to", at.toString());
        pauses.set(pauses.size() - 1, last);
        return pauses;
    }
    /**
     * 서버가 기록에 찍는 시각. 화면(JavaScript)은 밀리초까지만 계산하므로 밀리초로 자른다.
     * 그래야 화면이 계산한 목표 도달 시각·마지막 일시정지 시각으로 끝낼 때 1초 모자라거나 400이 되지 않는다(PR-09 2단계).
     */
    private Instant stamp() { return clock.instant().truncatedTo(ChronoUnit.MILLIS); }
    /**
     * 일시정지와 같은 밀리초에 재개하면 길이 0인 구간이 저장돼 검증(끝은 시작보다 늦다)에 걸리고 그 기록을 끝낼 수 없었다.
     * 같은 밀리초면 시계가 한 칸 지나가기를 기다려 찍는다. 올려 찍지 않으므로 서버 시각보다 앞선 값이 저장되지 않는다.
     * shortcut: 최대 5ms만 기다리고 그래도 못 넘으면 boundary + 1ms를 쓴다. 시계가 멈춘 환경에서도 잠금을 오래 잡지 않기 위해서다.
     */
    private Instant laterThan(Instant boundary, Instant now) {
        long deadline = System.nanoTime() + 5_000_000L;
        while (!now.isAfter(boundary)) {
            if (System.nanoTime() > deadline) return boundary.plusMillis(1);
            Thread.onSpinWait();
            now = stamp();
        }
        return now;
    }
    /** 진행 중이거나 일시정지한 기록. 한 계정에 하나만 있을 수 있다. */
    private static boolean active(Map<String,Object> row) { return "RUNNING".equals(row.get("state")) || "PAUSED".equals(row.get("state")); }
    private String requestId(Map<String,Object> body, String field) {
        String value = FeatureInput.requiredText(body, field);
        if (!value.matches("[a-zA-Z0-9_-]{16,80}")) FeatureInput.fail("요청 식별자는 16~80자의 영문·숫자·밑줄·하이픈입니다.");
        return value;
    }
    private void conflict() { throw new ApiException(ErrorCode.CONFLICT, "같은 요청 식별자에 다른 내용이 전달됐습니다."); }
}
