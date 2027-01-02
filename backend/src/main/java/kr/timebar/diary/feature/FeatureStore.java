// 사용자와 기능별 JSON 기록을 DB에 저장하고 버전 충돌을 검사한다.
package kr.timebar.diary.feature;

import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.UlidGenerator;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;

@Repository
@Transactional
public class FeatureStore {
    public static final String SYSTEM = "__system__";
    private static final String ORDER = " ORDER BY created_at DESC,record_id";
    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;

    public FeatureStore(JdbcTemplate jdbc, ObjectMapper mapper) { this.jdbc = jdbc; this.mapper = mapper; }

    public Map<String, Object> create(String owner, FeatureType type, Map<String, Object> body) {
        return create(owner, type, UlidGenerator.newUlid(), body);
    }

    public Map<String, Object> create(String owner, FeatureType type, String id, Map<String, Object> body) {
        return create(owner, type, id, body, 131072);
    }

    /** 원본 기록을 감싸 저장하는 이력이나 서버가 칸을 붙이는 기록처럼 한도를 더 줘야 할 때만 maxBytes를 넘긴다. */
    public Map<String, Object> create(String owner, FeatureType type, String id, Map<String, Object> body, int maxBytes) {
        String json = encode(body, maxBytes);
        String now = Instant.now().toString();
        try {
            jdbc.update("INSERT INTO feature_record(owner_id,kind,record_id,payload,version,created_at,updated_at) VALUES (?,?,?,?,1,?,?)",
                    owner, type.name(), id, json, now, now);
        } catch (DuplicateKeyException e) { throw new ApiException(ErrorCode.CONFLICT, "이미 존재하는 기록입니다."); }
        return get(owner, type, id);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> get(String owner, FeatureType type, String id) {
        return optional(owner, type, id).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
    }

    @Transactional(readOnly = true)
    public Optional<Map<String, Object>> optional(String owner, FeatureType type, String id) {
        List<Map<String, Object>> rows = jdbc.query("SELECT * FROM feature_record WHERE owner_id=? AND kind=? AND record_id=?", this::row, owner, type.name(), id);
        return rows.stream().findFirst();
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> all(String owner, FeatureType type) { return rows(owner, type, "", List.of(), null, null); }

    /** all과 같은 순서로 한 쪽만 읽는다. */
    @Transactional(readOnly = true)
    public FeaturePage page(String owner, FeatureType type, int page, int size) { return page(owner, type, null, null, false, page, size); }

    /** 검색어나 분류가 없으면 DB에서 한 쪽만 읽고, 있으면 DB가 먼저 추린 기록만 읽어 FeaturePage.of로 정확히 거른다(IMP-108). current면 record_id에 @가 든 지난 판을 뺀다. */
    @Transactional(readOnly = true)
    public FeaturePage page(String owner, FeatureType type, String q, String category, boolean current, int page, int size) {
        return page(owner, type, current ? " AND record_id NOT LIKE '%@%'" : "", List.of(), q, category, page, size);
    }

    /** 내가 속한(초대·신청 포함) 모임과, 커뮤니티면 공개 모임까지. */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> spaces(String user, FeatureType type) { return rows(SYSTEM, type, joined(type), List.of(type.name(), user), null, null); }

    @Transactional(readOnly = true)
    public FeaturePage spacePage(String user, FeatureType type, String q, int page, int size) { return page(SYSTEM, type, joined(type), List.of(type.name(), user), q, null, page, size); }

    // payload의 글자 값에 든 따옴표는 \"로 저장되므로 LIKE는 visibility 칸에만 맞는다
    private String joined(FeatureType type) {
        return " AND (record_id IN (SELECT space_id FROM feature_member WHERE space_type=? AND user_id=?)" + (type == FeatureType.COMMUNITY ? " OR payload LIKE '%\"visibility\":\"public\"%'" : "") + ")";
    }

    /** all에서 검색어와 분류에 맞을 수 있는 기록만 남긴다. 대소문자와 칸 이름은 보지 않으므로 FeaturePage.of로 다시 거른다. */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> candidates(String owner, FeatureType type, String q, String category) { return rows(owner, type, "", List.of(), q, category); }

    private FeaturePage page(String owner, FeatureType type, String where, List<Object> values, String q, String category, int page, int size) {
        FeaturePage.check(page, size);
        if (category != null || q != null && !(q.isBlank() && q.length() <= 200)) return FeaturePage.of(rows(owner, type, where, values, q, category), null, null, q, category, page, size);
        List<Object> args = new ArrayList<>(List.of(owner, type.name())); args.addAll(values);
        Long total = jdbc.queryForObject("SELECT COUNT(*) FROM feature_record WHERE owner_id=? AND kind=?" + where, Long.class, args.toArray());
        args.addAll(List.of(size, (long) page * size));
        return new FeaturePage(jdbc.query("SELECT * FROM feature_record WHERE owner_id=? AND kind=?" + where + ORDER + " LIMIT ? OFFSET ?", this::row, args.toArray()), page, size, total);
    }

    /** payload의 field가 값 가운데 하나인 기록을 뺀 최근 기록. 안쪽 객체에 같은 이름과 값을 쓰는 종류에는 쓰지 않는다. */
    public List<Map<String, Object>> latestExcept(String owner, FeatureType type, String field, List<String> values, int size) {
        return page(owner, type, " AND payload NOT LIKE ?".repeat(values.size()), values.stream().map(value -> (Object) ("%\"" + field + "\":\"" + value + "\"%")).toList(), null, null, 0, size).items();
    }

    private List<Map<String, Object>> rows(String owner, FeatureType type, String where, List<Object> values, String q, String category) {
        List<Object> args = new ArrayList<>(List.of(owner, type.name())); args.addAll(values);
        String narrowed = where + narrow(q, category, args);
        return jdbc.query("SELECT * FROM feature_record WHERE owner_id=? AND kind=?" + narrowed + ORDER, this::row, args.toArray());
    }

    /** 검색은 제목·이름·본문을 공백으로 이은 글에서 찾는다. 검색어가 칸을 걸칠 수 있어 낱말마다 payload에 있는지만 본다. */
    private String narrow(String q, String category, List<Object> args) {
        var words = new ArrayList<String>();
        if (q != null && q.length() <= 200) for (String word : q.toLowerCase(Locale.ROOT).trim().split("\\s+")) if (!word.isEmpty()) words.add(word);
        if (category != null) words.add(category.toLowerCase(Locale.ROOT));
        StringBuilder where = new StringBuilder();
        for (String word : words) {
            // LOWER는 긴 본문을 모두 바꿔 느리다. 한글과 숫자처럼 대소문자가 없는 낱말에는 쓰지 않는다
            where.append(word.equals(word.toUpperCase(Locale.ROOT)) ? " AND payload" : " AND LOWER(payload)").append(" LIKE ? ESCAPE '!'");
            String json = mapper.writeValueAsString(word);
            args.add("%" + json.substring(1, json.length() - 1).replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%");
        }
        return where.toString();
    }

    /** 주인과 관계없이 한 종류를 새것부터 한 쪽만 읽는다. 항목마다 ownerId를 붙인다. */
    @Transactional(readOnly = true)
    public FeaturePage newest(FeatureType type, int page, int size) {
        FeaturePage.check(page, size);
        var items = jdbc.query("SELECT * FROM feature_record WHERE kind=?" + ORDER + " LIMIT ? OFFSET ?", (rs, index) -> {
            var data = row(rs, index); data.put("ownerId", rs.getString("owner_id")); return data;
        }, type.name(), size, (long) page * size);
        return new FeaturePage(items, page, size, count(type));
    }

    /**
     * payload에 field 칸이 있는(marked) 기록은 새것부터, 없는 기록은 오래된 것부터 주인과 관계없이 한 쪽만 읽는다.
     * 글자 값 속의 따옴표는 \"로 저장되므로 "field": 는 칸 이름에만 맞는다. 안쪽 객체에 같은 이름을 쓰는 종류에는 쓰지 않는다.
     */
    @Transactional(readOnly = true)
    public FeaturePage marked(FeatureType type, String field, boolean marked, int page, int size) {
        FeaturePage.check(page, size);
        String where = " FROM feature_record WHERE kind=? AND payload " + (marked ? "LIKE" : "NOT LIKE") + " ?", order = marked ? " DESC" : "", key = "%\"" + field + "\":%";
        var items = jdbc.query("SELECT *" + where + " ORDER BY created_at" + order + ",owner_id" + order + ",record_id" + order + " LIMIT ? OFFSET ?", (rs, index) -> {
            var data = row(rs, index); data.put("ownerId", rs.getString("owner_id")); return data;
        }, type.name(), key, size, (long) page * size);
        return new FeaturePage(items, page, size, jdbc.queryForObject("SELECT COUNT(*)" + where, Long.class, type.name(), key));
    }

    /** 만든 시각(Instant 글자)이 from 이상 to 미만인 한 종류의 개수. */
    @Transactional(readOnly = true)
    public long countCreated(FeatureType type, String from, String to) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM feature_record WHERE kind=? AND created_at>=? AND created_at<?", Long.class, type.name(), from, to);
    }

    @Transactional(readOnly = true)
    public long count(FeatureType type) { return jdbc.queryForObject("SELECT COUNT(*) FROM feature_record WHERE kind=?", Long.class, type.name()); }

    /** record_id가 from 이상 to 이하인 기록을 record_id 오름차순으로 읽는다. record_id가 날짜인 종류에서 기간 밖의 payload를 읽지 않는다. */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> between(String owner, FeatureType type, String from, String to) {
        return jdbc.query("SELECT * FROM feature_record WHERE owner_id=? AND kind=? AND record_id BETWEEN ? AND ? ORDER BY record_id", this::row, owner, type.name(), from, to);
    }

    /** payload를 읽지 않고 record_id만 오름차순으로 돌려준다. */
    @Transactional(readOnly = true)
    public List<String> ids(String owner, FeatureType type) {
        return jdbc.queryForList("SELECT record_id FROM feature_record WHERE owner_id=? AND kind=? ORDER BY record_id", String.class, owner, type.name());
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> allOwners(FeatureType type) {
        return jdbc.query("SELECT * FROM feature_record WHERE kind=? ORDER BY created_at DESC,record_id", (rs, index) -> {
            var data = row(rs, index); data.put("ownerId", rs.getString("owner_id")); return data;
        }, type.name());
    }

    /** 주인을 모르는 기록 하나. 주인을 ownerId로 붙인다. DB는 ID의 대소문자를 구분하지 않아 다시 견준다. */
    @Transactional(readOnly = true)
    public Optional<Map<String, Object>> anyOwner(FeatureType type, String id) {
        return jdbc.query("SELECT * FROM feature_record WHERE kind=? AND record_id=?", (rs, index) -> {
            var data = row(rs, index); data.put("ownerId", rs.getString("owner_id")); return data;
        }, type.name(), id).stream().filter(data -> id.equals(data.get("id"))).findFirst();
    }

    /** payload의 field가 계정이나 기록의 번호 value인 기록을 주인과 관계없이 찾는다. value는 ULID라 LIKE의 특수 글자가 없다. */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> mentioning(FeatureType type, String field, String value) {
        return jdbc.query("SELECT * FROM feature_record WHERE kind=? AND payload LIKE ?", (rs, index) -> {
            var data = row(rs, index); data.put("ownerId", rs.getString("owner_id")); return data;
        }, type.name(), "%" + value + "%").stream().filter(data -> value.equals(data.get(field))).toList();
    }

    public Map<String, Object> replace(String owner, FeatureType type, String id, long version, Map<String, Object> body) {
        return replace(owner, type, id, version, body, 131072);
    }

    public Map<String, Object> replace(String owner, FeatureType type, String id, long version, Map<String, Object> body, int maxBytes) {
        String json = encode(body, maxBytes);
        int changed = jdbc.update("UPDATE feature_record SET payload=?,version=version+1,updated_at=? WHERE owner_id=? AND kind=? AND record_id=? AND version=?",
                json, Instant.now().toString(), owner, type.name(), id, version);
        if (changed == 0) conflict(owner, type, id);
        return get(owner, type, id);
    }

    public void delete(String owner, FeatureType type, String id, long version) {
        if (version < 1) FeatureInput.fail("version은 1 이상입니다.");
        if (jdbc.update("DELETE FROM feature_record WHERE owner_id=? AND kind=? AND record_id=? AND version=?", owner, type.name(), id, version) == 0) conflict(owner, type, id);
    }

    public Map<String, Object> lock(String owner, FeatureType type, String id) {
        return lockIfPresent(owner, type, id).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
    }

    public Optional<Map<String, Object>> lockIfPresent(String owner, FeatureType type, String id) {
        return jdbc.query("SELECT * FROM feature_record WHERE owner_id=? AND kind=? AND record_id=? FOR UPDATE", this::row, owner, type.name(), id)
                .stream().findFirst();
    }

    public void deleteAll(String owner, FeatureType type) { jdbc.update("DELETE FROM feature_record WHERE owner_id=? AND kind=?", owner, type.name()); }

    public static Map<String, Object> payload(Map<String, Object> record) {
        Map<String, Object> body = new LinkedHashMap<>(record);
        for (String key : List.of("id", "version", "createdAt", "updatedAt")) body.remove(key);
        return body;
    }

    private Map<String, Object> row(java.sql.ResultSet rs, int index) throws java.sql.SQLException {
        try {
            Map<String, Object> body = mapper.readValue(rs.getString("payload"), new TypeReference<LinkedHashMap<String, Object>>() { });
            body.put("id", rs.getString("record_id")); body.put("version", rs.getLong("version"));
            body.put("createdAt", rs.getString("created_at")); body.put("updatedAt", rs.getString("updated_at"));
            return body;
        } catch (tools.jackson.core.JacksonException e) { throw new IllegalStateException("저장된 JSON을 읽을 수 없습니다.", e); }
    }

    /** 저장 전 크기 확인용(UTF-8 바이트). encode와 같은 직렬화를 쓴다. */
    public int encodedSize(Map<String, Object> body) {
        try { return mapper.writeValueAsString(body).getBytes(StandardCharsets.UTF_8).length; }
        catch (tools.jackson.core.JacksonException e) { throw new IllegalArgumentException("JSON 형식이 올바르지 않습니다."); }
    }

    private String encode(Map<String, Object> body, int maxBytes) {
        try {
            String json = mapper.writeValueAsString(body);
            if (json.getBytes(StandardCharsets.UTF_8).length > maxBytes) FeatureInput.fail("기록 크기는 최대 " + (maxBytes >= 1 << 20 ? "1 MiB" : "128 KiB") + "입니다.");
            return json;
        } catch (tools.jackson.core.JacksonException e) { throw new IllegalArgumentException("JSON 형식이 올바르지 않습니다."); }
    }
    private void conflict(String owner, FeatureType type, String id) {
        get(owner, type, id); throw new ApiException(ErrorCode.CONFLICT, "다른 요청에서 변경되었습니다. 다시 조회해주세요.");
    }
}
