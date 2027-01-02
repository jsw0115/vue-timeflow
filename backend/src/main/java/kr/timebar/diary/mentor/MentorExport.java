// 내려받기에 넣을 내 선배 기록을 읽는다. 다른 사람의 번호와 글, 심사자·처리자는 넣지 않는다.
package kr.timebar.diary.mentor;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** SettingsService가 부른다. AdminService가 SettingsService를 받으므로 여기서는 JdbcTemplate만 쓴다. */
@Component
public class MentorExport {
    private final JdbcTemplate jdbc;

    public MentorExport(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    /** 기록이 있는 항목만 담는다. 여기 적은 칸만 나간다. */
    public Map<String, Object> of(String userId) {
        var result = new LinkedHashMap<String, Object>();
        rows("employment job_sub industry company_size intro topics show_company show_employment status updated_at", "mentor_profile WHERE user_id = ?", userId)
            .forEach(row -> result.put("profile", row));
        put(result, "applications", rows("status method company job_group years_band reject_reason created_at decided_at expires_at revoked_at purged_at", "mentor_application WHERE user_id = ? ORDER BY created_at, id", userId));
        put(result, "posts", rows("id kind title body topic job_group anonymous status created_at edited_at", "mentor_post WHERE author_id = ? AND status <> 'DELETED' ORDER BY created_at, id", userId));
        put(result, "replies", rows("id post_id kind body status created_at edited_at", "mentor_reply WHERE author_id = ? AND status <> 'DELETED' ORDER BY created_at, id", userId));
        put(result, "helpful", rows("target_kind target_id", "mentor_helpful WHERE user_id = ? ORDER BY target_kind, target_id", userId));
        put(result, "reports", rows("target_kind reason status action created_at handled_at", "mentor_report WHERE reporter_id = ? ORDER BY created_at, id", userId));
        rows("agreed_at", "mentor_rules_agreement WHERE user_id = ?", userId).forEach(row -> result.put("rulesAgreedAt", row.get("agreedAt")));
        return result;
    }

    private static void put(Map<String, Object> result, String key, List<?> rows) { if (!rows.isEmpty()) result.put(key, rows); }

    private List<Map<String, Object>> rows(String columns, String from, String userId) {
        var names = columns.split(" ");
        return jdbc.query("SELECT " + String.join(", ", names) + " FROM " + from, (rs, index) -> {
            Map<String, Object> row = new LinkedHashMap<>();
            for (String name : names) row.put(key(name), value(rs, name));
            return row;
        }, userId);
    }

    private static Object value(ResultSet rs, String column) throws SQLException {
        if (column.endsWith("_at")) { var at = rs.getObject(column, LocalDateTime.class); return at == null ? null : at.toInstant(ZoneOffset.UTC); }
        return column.startsWith("show_") || column.equals("anonymous") ? (Object) rs.getBoolean(column) : rs.getString(column);
    }

    /** created_at을 createdAt으로 */
    private static String key(String column) {
        var words = column.split("_");
        var key = new StringBuilder(words[0]);
        for (int i = 1; i < words.length; i++) key.append(Character.toUpperCase(words[i].charAt(0))).append(words[i].substring(1));
        return key.toString();
    }
}
