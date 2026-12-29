// 할 일·일정·실제 기록 사이의 연결을 계정별로 저장하고, 양쪽이 같은 계정의 기록인지 검사한다(PR-08, Q-12).
package kr.timebar.diary.records;

import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.IdempotencyKeys;
import kr.timebar.diary.feature.FeatureInput;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.feature.RecurrenceRule;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;

@Service
@Transactional
public class RecordLinks {
    public static final String TASK = "task", SCHEDULE = "schedule", ACTUAL = "actual";
    /** 커리어 활동과 그 근거 원본(PR-24, IM-15 4단계). 활동 → 일정·실제 기록·WBS 작업 방향으로 저장한다. */
    public static final String ACTIVITY = "activity", WBS = "wbs";
    /** 지원 건과 거기에 제출한 문서 버전(PR-25). 지원 → 문서 버전 방향으로 저장한다. */
    public static final String APPLICATION = "application", DOC_VERSION = "doc-version";
    private static final Set<String> KINDS = Set.of(TASK, SCHEDULE, ACTUAL);
    private final JdbcTemplate jdbc;
    private final FeatureStore store;
    private final IdempotencyKeys idempotency;

    public RecordLinks(JdbcTemplate jdbc, FeatureStore store, IdempotencyKeys idempotency) { this.jdbc = jdbc; this.store = store; this.idempotency = idempotency; }

    /** 이 계정의 기록이면 제목을 돌려준다. 없거나 다른 계정의 기록이면 같은 404라 다른 계정의 기록이 있는지 드러나지 않는다. */
    @Transactional(readOnly = true)
    public String requireTitle(String owner, String kind, String id) {
        return title(owner, kind, id).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
    }

    /** 두 기록이 모두 이 계정의 것일 때만 연결한다. 이미 있는 연결이면 그대로 둔다. */
    public void link(String owner, String sourceKind, String sourceId, String targetKind, String targetId) {
        requireTitle(owner, sourceKind, sourceId); requireTitle(owner, targetKind, targetId);
        try {
            jdbc.update("INSERT INTO record_link(owner_id,source_kind,source_id,target_kind,target_id,created_at) VALUES (?,?,?,?,?,?)",
                    owner, sourceKind, sourceId, targetKind, targetId, Timestamp.from(Instant.now()));
        } catch (DuplicateKeyException ignored) { /* 같은 연결이 이미 있다 */ }
    }

    /** 한 기록에 연결된 기록을 방향과 함께 돌려준다. 기록 자체가 이 계정의 것이 아니면 404다. */
    @Transactional(readOnly = true)
    public List<Map<String,Object>> of(String owner, String kind, String id) {
        requireTitle(owner, kind, id);
        var result = new ArrayList<Map<String,Object>>();
        for (var row : jdbc.queryForList("SELECT source_kind,source_id,target_kind,target_id FROM record_link WHERE owner_id=? AND (source_kind=? AND source_id=? OR target_kind=? AND target_id=?) ORDER BY created_at,source_id,target_id",
                owner, kind, id, kind, id)) {
            boolean outgoing = kind.equals(value(row, "source_kind")) && id.equals(value(row, "source_id"));
            String otherKind = value(row, outgoing ? "target_kind" : "source_kind"), otherId = value(row, outgoing ? "target_id" : "source_id");
            // 지우면서 연결도 함께 지우므로 보통은 없지만, 남은 연결이 있어도 사라진 기록은 보이지 않는다
            title(owner, otherKind, otherId).ifPresent(title -> result.add(Map.of("kind", otherKind, "id", otherId, "title", title, "direction", outgoing ? "target" : "source")));
        }
        return result;
    }

    /**
     * 기록을 지울 때 그 기록이 들어간 연결만 지운다. 연결된 다른 기록은 남는다(UF-93).
     * 커리어 활동의 근거 연결은 남겨, 활동 화면이 "지워진 원본"(깨진 출처)으로 보이게 한다(docs/design 04 FD-85~87). 활동 자신을 지울 때는 모두 지운다.
     */
    public void forget(String owner, String kind, String id) {
        if (ACTIVITY.equals(kind)) {
            jdbc.update("DELETE FROM record_link WHERE owner_id=? AND (source_kind=? AND source_id=? OR target_kind=? AND target_id=?)", owner, kind, id, kind, id);
            return;
        }
        jdbc.update("DELETE FROM record_link WHERE owner_id=? AND (source_kind=? AND source_id=? AND target_kind<>? OR target_kind=? AND target_id=? AND source_kind<>?)", owner, kind, id, ACTIVITY, kind, id, ACTIVITY);
    }

    /** 일정을 지우고 그 일정의 연결도 같은 트랜잭션에서 지운다. 일정에서 시작한 실제 기록은 남는다. */
    public void deleteSchedule(String owner, String id, long version) {
        store.delete(owner, FeatureType.SCHEDULE, id, version);
        forget(owner, SCHEDULE, id);
    }

    /** 할 일을 일정에 배치한다. 제목을 비우면 할 일 제목을 복사하고, 그 뒤 할 일 제목을 바꿔도 일정 제목은 그대로다(UF-90). */
    public Map<String,Object> placeTask(String owner, String taskId, Map<String,Object> body, String idempotencyKey) {
        if (body == null) FeatureInput.fail("요청 본문이 필요합니다.");
        var request = new LinkedHashMap<String,Object>(); request.put("taskId", taskId); request.put("schedule", body);
        return idempotency.create(owner, idempotencyKey, request, () -> {
            // 할 일 행을 잠가 배치하는 동안 할 일이 지워지지 않게 한다
            String title = jdbc.queryForList("SELECT title FROM task WHERE id=? AND user_id=? AND d_at IS NULL FOR UPDATE", String.class, taskId, owner)
                    .stream().findFirst().orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
            var data = new LinkedHashMap<>(body);
            if (FeatureInput.text(data, "title").isBlank()) data.put("title", title);
            var schedule = store.create(owner, FeatureType.SCHEDULE, FeatureInput.validate(FeatureType.SCHEDULE, data));
            link(owner, TASK, taskId, SCHEDULE, schedule.get("id").toString());
            return schedule;
        }, row -> row.get("id").toString(), id -> store.get(owner, FeatureType.SCHEDULE, id));
    }

    /**
     * "이 회차부터" 나누기(DEC-338). 원본 반복을 date 전날에서 끝내고 tail을 새 일정으로 만든다. 하나라도 거절되면 아무것도 바뀌지 않는다.
     * 같은 키로 다시 오면 version을 보지 않고 처음 결과를 돌려주며, 그 뒤에 지워진 쪽은 null이다(DEC-339).
     * 격리 수준은 READ_COMMITTED다. 원본 잠금을 기다리는 사이 다른 요청이 커밋한 결과와 키를 뒤이은 읽기가 보도록 한다.
     */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String,Object> splitSchedule(String owner, String key, String id, Map<String,Object> body) {
        if (body == null) FeatureInput.fail("요청 본문이 필요합니다.");
        FeatureInput.keys(body, Set.of("version", "date", "tail"));
        long version = FeatureInput.version(body);
        LocalDate date = FeatureInput.date(FeatureInput.text(body, "date"));
        var tail = FeatureInput.object(body.get("tail"));
        // 키보다 원본을 먼저 잠근다. 그래야 겹친 요청이 앞 요청의 커밋을 기다렸다가 그 키를 읽는다
        var locked = store.lockIfPresent(owner, FeatureType.SCHEDULE, id);
        var request = new LinkedHashMap<>(body); request.put("id", id);
        return idempotency.create(owner, key, request, () -> {
            var original = locked.orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
            if ((long) original.get("version") != version) throw new ApiException(ErrorCode.CONFLICT, "다른 요청에서 변경되었습니다. 다시 조회해주세요.");
            var head = FeatureStore.payload(original); head.put("recurrence", endedBefore(original, date));
            var data = FeatureInput.validate(FeatureType.SCHEDULE, tail);
            return halves(store.replace(owner, FeatureType.SCHEDULE, id, version, head), store.create(owner, FeatureType.SCHEDULE, data));
        }, made -> ((Map<?,?>) made.get("tail")).get("id").toString(),
                tailId -> halves(store.optional(owner, FeatureType.SCHEDULE, id).orElse(null), store.optional(owner, FeatureType.SCHEDULE, tailId).orElse(null)));
    }
    private static Map<String,Object> halves(Map<String,Object> original, Map<String,Object> tail) {
        var result = new LinkedHashMap<String,Object>(); result.put("original", original); result.put("tail", tail); return result;
    }
    /** date 전날에서 끝나는 반복. 화면의 splitRecurrence처럼 앞선 예외만 남긴다. date가 첫 회차 뒤의 회차가 아니면 400이다. */
    private static Map<String,Object> endedBefore(Map<String,Object> schedule, LocalDate date) {
        String start = schedule.get("startDate").toString();
        if (!(schedule.get("recurrence") instanceof Map<?,?> stored) || "none".equals(stored.get("frequency"))) FeatureInput.fail("반복 일정만 나눌 수 있습니다.");
        var rule = new LinkedHashMap<>(FeatureInput.object(schedule.get("recurrence")));
        // 첫 회차는 시작일이거나, 매주 반복이면 최대 간격(99주) 안에 온다. 그래서 앞선 회차는 100주까지만 찾는다
        LocalDate before = date.minusDays(1), firstBy = LocalDate.parse(start).plusWeeks(100);
        if (RecurrenceRule.plannedDates(start, rule, date, date).isEmpty()
                || RecurrenceRule.plannedDates(start, rule, LocalDate.parse(start), before.isBefore(firstBy) ? before : firstBy).isEmpty()) FeatureInput.fail("첫 회차 뒤의 회차 날짜에서만 나눌 수 있습니다.");
        rule.put("endMode", "until"); rule.put("until", before.toString());
        if (rule.get("exceptions") instanceof List<?> all) rule.put("exceptions", all.stream().filter(item -> FeatureInput.date(((Map<?,?>) item).get("date").toString()).isBefore(date)).toList());
        return rule;
    }

    public static void requireKind(String kind) { if (!KINDS.contains(kind)) FeatureInput.fail("kind는 task, schedule, actual 중 하나입니다."); }

    /** 연결된 기록의 제목. 없거나 다른 계정의 기록이면 비어 있다. */
    public Optional<String> title(String owner, String kind, String id) {
        if (id == null || id.isBlank() || id.length() > 100) return Optional.empty();
        return switch (kind) {
            case TASK -> jdbc.queryForList("SELECT title FROM task WHERE id=? AND user_id=? AND d_at IS NULL", String.class, id, owner).stream().findFirst();
            case SCHEDULE -> store.optional(owner, FeatureType.SCHEDULE, id).map(row -> Objects.toString(row.get("title"), ""));
            case ACTUAL -> store.optional(owner, FeatureType.ACTUAL_SESSION, id).map(row -> Objects.toString(row.get("title"), ""));
            case ACTIVITY -> store.optional(owner, FeatureType.CAREER_ACTIVITY, id).map(row -> Objects.toString(row.get("title"), ""));
            case WBS -> store.optional(owner, FeatureType.WBS, id).map(row -> Objects.toString(row.get("title"), ""));
            case APPLICATION -> store.optional(owner, FeatureType.JOB_APPLICATION, id).map(row -> Objects.toString(row.get("title"), ""));
            case DOC_VERSION -> store.optional(owner, FeatureType.DOC_VERSION, id).map(kr.timebar.diary.career.DocumentVersions::title);
            default -> Optional.empty();
        };
    }

    /** queryForList의 행은 열 이름의 대소문자를 가리지 않는다. */
    private static String value(Map<String,Object> row, String column) { return Objects.toString(row.get(column), ""); }
}
