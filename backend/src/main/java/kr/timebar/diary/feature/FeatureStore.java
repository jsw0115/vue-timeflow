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
    public List<Map<String, Object>> all(String owner, FeatureType type) {
        return jdbc.query("SELECT * FROM feature_record WHERE owner_id=? AND kind=? ORDER BY created_at DESC,record_id", this::row, owner, type.name());
    }

    /** all과 같은 순서로 한 쪽만 읽는다. 거르는 조건이 payload 안에 있으면 쓸 수 없다(FeaturePage.of). */
    @Transactional(readOnly = true)
    public FeaturePage page(String owner, FeatureType type, int page, int size) {
        FeaturePage.check(page, size);
        Long total = jdbc.queryForObject("SELECT COUNT(*) FROM feature_record WHERE owner_id=? AND kind=?", Long.class, owner, type.name());
        List<Map<String, Object>> items = jdbc.query("SELECT * FROM feature_record WHERE owner_id=? AND kind=? ORDER BY created_at DESC,record_id LIMIT ? OFFSET ?",
                this::row, owner, type.name(), size, (long) page * size);
        return new FeaturePage(items, page, size, total);
    }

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

    /** payload의 field가 계정 번호 value인 기록을 주인과 관계없이 찾는다. value는 ULID라 LIKE의 특수 글자가 없다. */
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
