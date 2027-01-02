// 업무일지(가져오기·되돌리기 포함)·차주 계획·일일·주간 보고 양식·단가·실적 분류·공수 계산표·인계 문서를 로그인 계정 소유로 조회·저장하고 일지의 수정 이력을 남긴다. 계산과 보고 글은 화면이 만든다(업무일지 설계 8절·11-1).
package kr.timebar.diary.work;

import kr.timebar.diary.common.AccountLock;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.IdempotencyKeys;
import kr.timebar.diary.feature.FeatureInput;
import kr.timebar.diary.feature.FeaturePage;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.records.RecordService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.SortedMap;
import java.util.TreeMap;

@Service
@Transactional
public class WorkLogService {
    private static final int MAX_DAYS = FeatureInput.WORK_RANGE_DAYS;
    /** 날짜 하나에 남기는 이력 수(DEC-146). */
    private static final int HISTORY_LIMIT = 20;
    private static final int IMPORT_DAYS = 800;
    private static final String WEEKLY_TEMPLATE = "weekly", DAILY_TEMPLATE = "daily", RATES_ID = "rates";
    /** 분류 기록의 크기 한도. 화면이 만들 수 있는 옮김 500개(한글 약 650 KiB)가 들어가야 한다(IMP-061 (5)). */
    private static final int CATEGORY_BYTES = 1 << 20;
    /** 분류 기록 두 건의 ID와 칸. 저장할 때 모두 보내야 한다. */
    private static final Map<String, Set<String>> CLASSIFY = Map.of("categories", Set.of("categories", "moves"), "defects", Set.of("items"));
    /** 근무일 계산에 쓰는 업무 기록 종류. 취소·담당자는 화면이 거른다(점검에 세어 보여야 해서 여기서 빼지 않는다). */
    private static final Set<String> LEAVE_TYPES = Set.of("연차", "반차", "휴무");
    private final FeatureStore store;
    private final RecordService records;
    private final HolidayCalendar holidays;
    private final IdempotencyKeys idempotency;
    private final JdbcTemplate jdbc;

    public WorkLogService(FeatureStore store, RecordService records, HolidayCalendar holidays, IdempotencyKeys idempotency, JdbcTemplate jdbc) {
        this.store = store;
        this.records = records;
        this.holidays = holidays;
        this.idempotency = idempotency;
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> days(String user, String from, String to) {
        LocalDate start = FeatureInput.date(from), end = FeatureInput.date(to);
        if (end.isBefore(start) || ChronoUnit.DAYS.between(start, end) >= MAX_DAYS) FeatureInput.fail("조회 기간은 최대 " + MAX_DAYS + "일입니다.");
        var logs = store.between(user, FeatureType.WORK_LOG, from, to);
        // shortcut: 휴가의 기간은 payload 안에 있어 업무 기록은 모두 읽고 거른다. 느려지면 기간 칸을 둔 표나 색인이 필요하다(스키마 변경)
        var leaves = store.all(user, FeatureType.WORK_RECORD).stream()
                .filter(row -> LEAVE_TYPES.contains(FeatureInput.text(row, "type")) && FeatureInput.text(row, "startDate").compareTo(to) <= 0 && FeatureInput.text(row, "endDate").compareTo(from) >= 0)
                .sorted(Comparator.comparing(row -> FeatureInput.text(row, "startDate"))).toList();
        var result = new LinkedHashMap<String, Object>();
        result.put("logs", logs);
        result.put("leaves", leaves);
        result.put("holidays", holidays.between(start, end));
        result.put("holidayYears", holidays.years());
        return result;
    }

    // MySQL 기본 격리 수준에서는 잠그기 전에 읽은 시점에 묶여, 기다리는 동안 다른 요청이 지운 이력이 계속 보인다. 이력을 바꾸는 세 요청이 모두 READ_COMMITTED다
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String, Object> saveLog(String user, String date, Map<String, Object> body) {
        // 잠근 뒤 읽은 내용이 덮어쓸 내용이다. version이 다르면 saveDate가 409를 내고 이력은 남지 않는다
        var old = store.lockIfPresent(user, FeatureType.WORK_LOG, date);
        var saved = records.saveDate(user, FeatureType.WORK_LOG, date, body);
        // 없던 일지의 version이 1이 아니면 그 사이 다른 창이 만든 일지를 덮은 것이다. 되돌린다
        if (old.isEmpty() && ((Number) saved.get("version")).longValue() != 1) throw changed();
        if (old.isPresent() && !FeatureStore.payload(old.get()).equals(FeatureStore.payload(saved))) keepHistory(user, date, old.get());
        return saved;
    }

    /** 일지를 지우면 그 날의 이력도 지운다. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void deleteLog(String user, String date, long version) {
        store.delete(user, FeatureType.WORK_LOG, date, version);
        clearHistory(user, date);
        store.lockIfPresent(user, FeatureType.WORK_IMPORT_UNDO, date).ifPresent(row -> store.delete(user, FeatureType.WORK_IMPORT_UNDO, date, 1));
    }

    /**
     * 가져온 날들을 한 번에 저장한다. 모두 저장되거나 아무것도 바뀌지 않는다.
     * 되돌릴 수 있는 것은 마지막 한 번이라, 앞 되돌리기 자료를 지우고 이번 자료를 남긴다.
     */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String, Object> importLogs(String user, Map<String, Object> body, String idempotencyKey) {
        // 같은 계정의 가져오기·되돌리기는 차례로 한다. 되돌리기 자료에는 한 번의 가져오기만 남는다
        AccountLock.hold(jdbc, user);
        var days = importDays(body);
        return idempotency.apply(user, idempotencyKey, body, 200, () -> applyImport(user, days), result -> "work-import", id -> {
            var summary = lastImport(user);
            if (summary == null) throw new ApiException(ErrorCode.NOT_FOUND, "이미 처리한 가져오기이고 되돌리기 자료는 남아 있지 않습니다.");
            return summary;
        });
    }

    /** 되돌릴 수 있는 가져오기의 시각과 날 수. 없으면 null이다. */
    @Transactional(readOnly = true)
    public Map<String, Object> lastImport(String user) {
        var page = store.page(user, FeatureType.WORK_IMPORT_UNDO, 0, 1);
        return page.total() == 0 ? null : Map.of("createdAt", page.items().get(0).get("createdAt"), "count", page.total());
    }

    /** 가져온 뒤 고치지 않은 날만 앞 내용으로 돌리거나 지운다. 고친 날은 kept로 알려 준다. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String, Object> undoImport(String user) {
        AccountLock.hold(jdbc, user);
        var dates = store.ids(user, FeatureType.WORK_IMPORT_UNDO);
        // 일지를 먼저 잠근다. deleteLog와 잠그는 순서가 같다
        var current = new LinkedHashMap<String, Optional<Map<String, Object>>>();
        for (String date : dates) current.put(date, store.lockIfPresent(user, FeatureType.WORK_LOG, date));
        int restored = 0, removed = 0, found = 0;
        var kept = new ArrayList<String>();
        for (String date : dates) {
            // 잠그는 동안 다른 요청이 되돌렸거나 일지를 지웠으면 자료가 없다
            var row = store.lockIfPresent(user, FeatureType.WORK_IMPORT_UNDO, date).orElse(null);
            if (row == null) continue;
            found++;
            store.delete(user, FeatureType.WORK_IMPORT_UNDO, date, 1);
            var log = current.get(date).orElse(null);
            // 지우고 다시 쓴 일지는 version이 같을 수 있어 updatedAt도 본다
            if (log == null || number(log.get("version")) != number(row.get("importedVersion")) || !log.get("updatedAt").equals(row.get("importedUpdatedAt"))) kept.add(date);
            else if (row.get("before") instanceof Map<?, ?> before) {
                var body = new LinkedHashMap<String, Object>();
                before.forEach((key, value) -> body.put((String) key, value));
                body.put("version", log.get("version"));
                saveLog(user, date, body);
                restored++;
            } else {
                deleteLog(user, date, number(log.get("version")));
                removed++;
            }
        }
        if (found == 0) throw new ApiException(ErrorCode.NOT_FOUND);
        return Map.of("restored", restored, "removed", removed, "kept", kept);
    }

    private record ImportDay(Long version, Map<String, Object> log) { }

    /** 저장하기 전에 본문 전체를 확인한다. 날짜순으로 돌려줘 잠그는 순서가 늘 같다. */
    private SortedMap<String, ImportDay> importDays(Map<String, Object> body) {
        if (!body.keySet().equals(Set.of("days")) || !(body.get("days") instanceof List<?> list) || list.isEmpty() || list.size() > IMPORT_DAYS)
            FeatureInput.fail("days는 1~" + IMPORT_DAYS + "일 배열입니다.");
        var days = new TreeMap<String, ImportDay>();
        for (Object element : (List<?>) body.get("days")) {
            if (!(element instanceof Map<?, ?> day) || !Set.of("date", "version", "log").containsAll(day.keySet()) || !(day.get("date") instanceof String date))
                throw new ApiException(ErrorCode.VALIDATION_FAILED, "날짜마다 date·version·log만 보냅니다.");
            try {
                FeatureInput.date(date);
                if (days.containsKey(date)) FeatureInput.fail("같은 날짜가 두 번 있습니다.");
                if (!(day.get("log") instanceof Map<?, ?> raw) || raw.containsKey("date") || raw.containsKey("version")) FeatureInput.fail("log에는 일지 내용만 담습니다.");
                var log = new LinkedHashMap<String, Object>();
                ((Map<?, ?>) day.get("log")).forEach((key, value) -> log.put((String) key, value));
                var sized = new LinkedHashMap<>(log);
                sized.put("date", date);
                if (store.encodedSize(FeatureInput.validate(FeatureType.WORK_LOG, sized)) > 131072) FeatureInput.fail("기록 크기는 최대 128 KiB입니다.");
                Long version = null;
                if (day.containsKey("version")) {
                    var given = new LinkedHashMap<String, Object>();
                    given.put("version", day.get("version"));
                    version = FeatureInput.existingVersion(given);
                }
                days.put(date, new ImportDay(version, log));
            } catch (ApiException e) {
                // 형식이 틀린 날짜는 길이를 알 수 없어 앞 10자만 적는다
                throw new ApiException(e.errorCode(), date.substring(0, Math.min(10, date.length())) + ": " + e.getMessage());
            }
        }
        return days;
    }

    private Map<String, Object> applyImport(String user, SortedMap<String, ImportDay> days) {
        var before = new HashMap<String, Map<String, Object>>();
        days.forEach((date, day) -> {
            var log = store.lockIfPresent(user, FeatureType.WORK_LOG, date).orElse(null);
            // saveDate는 일지가 없으면 version을 보지 않고 만들므로 여기서 모두 확인한 뒤에 쓴다
            Long now = log == null ? null : number(log.get("version"));
            if (!Objects.equals(now, day.version())) throw new ApiException(ErrorCode.CONFLICT, date + ": 다른 곳에서 바뀌었습니다. 다시 비교해주세요.");
            if (log != null) before.put(date, log);
        });
        store.deleteAll(user, FeatureType.WORK_IMPORT_UNDO);
        days.forEach((date, day) -> {
            var body = new LinkedHashMap<>(day.log());
            if (day.version() != null) body.put("version", day.version());
            var saved = saveLog(user, date, body);
            var undo = new LinkedHashMap<String, Object>(Map.of("date", date, "importedVersion", saved.get("version"), "importedUpdatedAt", saved.get("updatedAt")));
            if (before.containsKey(date)) undo.put("before", FeatureStore.payload(before.get(date)));
            store.create(user, FeatureType.WORK_IMPORT_UNDO, date, undo, 131072 + 1024);
        });
        return lastImport(user);
    }

    private static long number(Object value) { return ((Number) value).longValue(); }

    /** 최신 먼저. savedAt은 그 내용을 저장했던 시각이다. */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> history(String user, String date) {
        FeatureInput.date(date);
        return historyIds(user, date).stream().sorted(Comparator.reverseOrder()).map(id -> {
            var row = store.get(user, FeatureType.WORK_LOG_HISTORY, id);
            return Map.of("savedAt", row.get("savedAt"), "log", row.get("log"));
        }).toList();
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void clearHistory(String user, String date) {
        FeatureInput.date(date);
        // 저장(saveLog)과 같은 일지 행을 먼저 잠가, 저장이 지우려는 이력을 여기서 먼저 지우지 않게 한다. 일지가 없으면 겹칠 저장도 없다
        store.lockIfPresent(user, FeatureType.WORK_LOG, date);
        for (String id : historyIds(user, date)) store.delete(user, FeatureType.WORK_LOG_HISTORY, id, 1);
    }

    private void keepHistory(String user, String date, Map<String, Object> old) {
        // 일지 한도(128 KiB)에 가까워도 덮어쓸 수 있게 감싸는 칸만큼 1 KiB를 더 준다(경력 이력과 같은 방식)
        store.create(user, FeatureType.WORK_LOG_HISTORY, date + "@" + String.format("%010d", ((Number) old.get("version")).longValue()),
                Map.of("date", date, "savedAt", old.get("updatedAt"), "log", FeatureStore.payload(old)), 131072 + 1024);
        var ids = historyIds(user, date);
        for (String id : ids.subList(0, Math.max(0, ids.size() - HISTORY_LIMIT))) store.delete(user, FeatureType.WORK_LOG_HISTORY, id, 1);
    }

    /** 버전을 0으로 채워 두었으므로 오름차순이 오래된 것부터다. */
    private List<String> historyIds(String user, String date) {
        return store.ids(user, FeatureType.WORK_LOG_HISTORY).stream().filter(id -> id.startsWith(date + "@")).toList();
    }

    /** plan은 그 주에 저장한 계획, previous는 그 앞 주들 가운데 마지막으로 저장한 계획이다. 없으면 null이다. */
    @Transactional(readOnly = true)
    public Map<String, Object> week(String user, String monday) {
        monday(monday);
        var result = new LinkedHashMap<String, Object>();
        result.put("plan", store.optional(user, FeatureType.WORK_WEEK, monday).orElse(null));
        // ids는 오름차순이라 앞선 것 가운데 마지막이 직전 계획이다
        result.put("previous", store.ids(user, FeatureType.WORK_WEEK).stream().filter(id -> id.compareTo(monday) < 0)
                .reduce((first, second) -> second).map(id -> store.get(user, FeatureType.WORK_WEEK, id)).orElse(null));
        return result;
    }

    public Map<String, Object> saveWeek(String user, String monday, Map<String, Object> body) {
        monday(monday);
        return records.saveDate(user, FeatureType.WORK_WEEK, monday, body);
    }

    private static void monday(String date) {
        if (FeatureInput.date(date).getDayOfWeek() != DayOfWeek.MONDAY) FeatureInput.fail("주는 월요일 날짜로 고릅니다.");
    }

    @Transactional(readOnly = true)
    public Map<String, Object> template(String user, boolean daily) { return store.optional(user, FeatureType.WORK_TEMPLATE, templateId(daily)).orElse(null); }

    public Map<String, Object> saveTemplate(String user, boolean daily, Map<String, Object> body) { return saveSingle(user, FeatureType.WORK_TEMPLATE, templateId(daily), body); }

    /** 저장한 양식을 지워 기본 양식으로 돌린다. version을 보내지 않았으면 지금 있는 것을 지우고, 없어도 된다. */
    public void resetTemplate(String user, boolean daily, Long version) {
        if (version != null) store.delete(user, FeatureType.WORK_TEMPLATE, templateId(daily), version);
        else store.optional(user, FeatureType.WORK_TEMPLATE, templateId(daily))
                .ifPresent(row -> store.delete(user, FeatureType.WORK_TEMPLATE, templateId(daily), ((Number) row.get("version")).longValue()));
    }

    private static String templateId(boolean daily) { return daily ? DAILY_TEMPLATE : WEEKLY_TEMPLATE; }

    @Transactional(readOnly = true)
    public Map<String, Object> rates(String user) { return store.optional(user, FeatureType.WORK_RATE, RATES_ID).orElse(null); }

    public Map<String, Object> saveRates(String user, Map<String, Object> body) { return saveSingle(user, FeatureType.WORK_RATE, RATES_ID, body); }

    /** kind는 categories(실적 분류와 옮긴 작업) 또는 defects(결함·개선 유형)다. */
    @Transactional(readOnly = true)
    public Map<String, Object> classify(String user, String kind) {
        classifyFields(kind);
        return store.optional(user, FeatureType.WORK_CLASSIFY, kind).orElse(null);
    }

    public Map<String, Object> saveClassify(String user, String kind, Map<String, Object> body) {
        var fields = classifyFields(kind);
        for (String key : FeatureType.WORK_CLASSIFY.fields())
            if (fields.contains(key) ? body.get(key) == null : body.containsKey(key)) FeatureInput.fail(String.join("·", fields) + " 칸이 필요합니다.");
        return saveSingle(user, FeatureType.WORK_CLASSIFY, kind, body, kind.equals("categories") ? CATEGORY_BYTES : 131072);
    }

    private static Set<String> classifyFields(String kind) {
        if (!CLASSIFY.containsKey(kind)) throw new ApiException(ErrorCode.NOT_FOUND);
        return CLASSIFY.get(kind);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> labor(String user, String month) { return store.optional(user, FeatureType.WORK_LABOR, laborDate(month)).orElse(null); }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String, Object> saveLabor(String user, String month, Map<String, Object> body) {
        String date = laborDate(month);
        // date·confirmedAt은 종류의 칸이라 validate가 막지 않는다. 둘 다 서버가 정한다
        FeatureInput.keys(body, Set.of("items", "version"));
        var old = store.lockIfPresent(user, FeatureType.WORK_LABOR, date);
        if (old.isPresent() && old.get().get("confirmedAt") != null) throw new ApiException(ErrorCode.CONFLICT, "확정한 달입니다. 확정을 해제한 뒤 저장해주세요.");
        var saved = records.saveDate(user, FeatureType.WORK_LABOR, date, body);
        if (old.isEmpty() && ((Number) saved.get("version")).longValue() != 1) throw changed();
        return saved;
    }

    /** 확정하거나 해제한다. 이미 그 상태면 응답을 잃고 다시 보낸 요청으로 보고 version과 관계없이 지금 문서를 돌려준다. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String, Object> confirmLabor(String user, String month, Map<String, Object> body, boolean confirmed) {
        String date = laborDate(month);
        FeatureInput.keys(body, Set.of("version"));
        var old = store.lock(user, FeatureType.WORK_LABOR, date);
        if ((old.get("confirmedAt") != null) == confirmed) return old;
        long version = FeatureInput.version(body);
        if (version != ((Number) old.get("version")).longValue()) throw changed();
        var payload = FeatureStore.payload(old);
        if (confirmed) {
            if (((List<?>) payload.get("items")).isEmpty()) FeatureInput.fail("공수 항목을 저장한 뒤 확정해주세요.");
            payload.put("confirmedAt", Instant.now().toString());
        } else payload.remove("confirmedAt");
        // 저장 한도(128 KiB)에 가까운 문서도 확정할 수 있게 확정 시각만큼 1 KiB를 더 준다(일지 이력과 같은 방식)
        return store.replace(user, FeatureType.WORK_LABOR, date, version, payload, 131072 + 1024);
    }

    private static String laborDate(String month) {
        if (!month.matches("\\d{4}-\\d{2}")) FeatureInput.fail("달은 YYYY-MM 형식이어야 합니다.");
        return FeatureInput.date(month + "-01").toString();
    }

    /** 최신 먼저. 목록이 문서 전체를 준다(웹의 PDF 내보내기는 누른 순간에 본문이 있어야 한다). */
    @Transactional(readOnly = true)
    public FeaturePage handovers(String user, int page, int size) { return records.list(user, FeatureType.WORK_HANDOVER, null, null, null, null, page, size); }

    public Map<String, Object> createHandover(String user, Map<String, Object> body, String idempotencyKey) { return records.create(user, FeatureType.WORK_HANDOVER, body, idempotencyKey); }

    public void deleteHandover(String user, String id, long version) { records.delete(user, FeatureType.WORK_HANDOVER, id, version); }

    private static ApiException changed() { return new ApiException(ErrorCode.CONFLICT, "다른 요청에서 변경되었습니다. 다시 조회해주세요."); }

    /** 계정에 하나뿐인 기록. 날짜 저장과 같이 처음이면 만들고, 있으면 version을 확인해 바꾼다. */
    private Map<String, Object> saveSingle(String user, FeatureType type, String id, Map<String, Object> body) {
        return saveSingle(user, type, id, body, 131072);
    }

    private Map<String, Object> saveSingle(String user, FeatureType type, String id, Map<String, Object> body, int maxBytes) {
        Map<String, Object> data = FeatureInput.validate(type, body);
        if (store.optional(user, type, id).isEmpty()) return store.create(user, type, id, data, maxBytes);
        return store.replace(user, type, id, FeatureInput.existingVersion(body), data, maxBytes);
    }
}
