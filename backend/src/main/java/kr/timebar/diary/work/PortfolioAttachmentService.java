// 포트폴리오 항목 첨부 파일을 내용(앞 바이트)으로 검사해 저장하고, 내 첨부와 공개 쪽 조회를 소유자 조건으로 돌려준다.
package kr.timebar.diary.work;

import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.feature.FeatureInput;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.*;

@Service
@Transactional
public class PortfolioAttachmentService {
    public static final int MAX_BYTES = 5 * 1024 * 1024, MAX_PER_ITEM = 5, NAME_LIMIT = 200;
    public static final long MAX_TOTAL_BYTES = 50L * 1024 * 1024;
    /** 이름에 남기지 않는 문자: 제어·서식(폭 없는 문자, 글자 방향 문자)·줄/문단 구분. 정규식 문자 클래스 안에 넣어 쓴다. */
    public static final String HIDDEN_CHARS = "\\p{Cc}\\p{Cf}\\p{Zl}\\p{Zp}";
    private static final Map<String, String> TYPE_BY_EXTENSION = Map.of("pdf", "application/pdf", "png", "image/png", "jpg", "image/jpeg", "jpeg", "image/jpeg", "webp", "image/webp");
    private static final String META = "SELECT id,portfolio_id,name,media_type,size_bytes,shared,created_at FROM portfolio_attachment";
    private final JdbcTemplate jdbc;
    private final FeatureStore store;
    public PortfolioAttachmentService(JdbcTemplate jdbc, FeatureStore store) { this.jdbc = jdbc; this.store = store; }

    /** 내려받을 파일. 이름은 저장된(정리된) 이름이고 내용은 저장한 그대로다. */
    public record Download(String name, byte[] content) {}

    /** 이 계정의 첨부 메타(최근 올린 것이 뒤). itemId가 없으면 전부, 있으면 그 항목만이다. 남의 항목이면 빈 목록이다. */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> list(String owner, String itemId) {
        return itemId == null || itemId.isBlank()
                ? jdbc.query(META + " WHERE owner_id=? ORDER BY created_at,id", this::meta, owner)
                : jdbc.query(META + " WHERE owner_id=? AND portfolio_id=? ORDER BY created_at,id", this::meta, owner, itemId);
    }

    /** 검사를 모두 마친 뒤에만 저장한다. 400(형식·크기·이름)·404(내 항목이 아님)·409(개수·합계). */
    public Map<String, Object> upload(String owner, String itemId, String originalName, byte[] bytes) {
        if (itemId == null) throw new ApiException(ErrorCode.NOT_FOUND);
        // 항목 행을 잠가 항목 삭제(같은 잠금 후 파일 삭제)와 순서를 맞춘다. 없으면 NOT_FOUND라 지워진 항목에 파일이 남지 않는다
        store.lock(owner, FeatureType.PORTFOLIO, itemId);
        if (bytes.length < 1 || bytes.length > MAX_BYTES) FeatureInput.fail("파일은 1바이트~5 MiB까지 올릴 수 있어요.");
        String name = cleanName(originalName);
        String mediaType = mediaType(name, bytes);
        // shortcut: 합계는 세고 나서 넣으므로 다른 항목에 동시에 올리면 최대 5 MiB × (동시 요청 수 − 1)까지 넘을 수 있다(항목당 5개 상한은 항목 행 잠금으로 동시 업로드에도 지켜진다), 정확한 상한이 필요해지면 계정 단위 잠금을 둔다
        if (jdbc.queryForObject("SELECT COUNT(*) FROM portfolio_attachment WHERE owner_id=? AND portfolio_id=?", Integer.class, owner, itemId) >= MAX_PER_ITEM)
            throw new ApiException(ErrorCode.CONFLICT, "항목마다 파일을 5개까지 붙일 수 있어요. 쓰지 않는 파일을 먼저 지워 주세요.");
        long used = jdbc.queryForObject("SELECT COALESCE(SUM(size_bytes),0) FROM portfolio_attachment WHERE owner_id=?", Long.class, owner);
        if (used + bytes.length > MAX_TOTAL_BYTES) throw new ApiException(ErrorCode.CONFLICT, "첨부 파일은 합계 50 MiB까지예요. 쓰지 않는 파일을 먼저 지워 주세요.");
        String id = UlidGenerator.newUlid();
        jdbc.update("INSERT INTO portfolio_attachment(id,owner_id,portfolio_id,name,media_type,size_bytes,sha256,content,shared,created_at) VALUES (?,?,?,?,?,?,?,?,0,?)",
                id, owner, itemId, name, mediaType, bytes.length, sha256(bytes), bytes, Instant.now().toString());
        return own(owner, id);
    }

    public Map<String, Object> setShared(String owner, String id, boolean shared) {
        own(owner, id);
        jdbc.update("UPDATE portfolio_attachment SET shared=? WHERE owner_id=? AND id=?", shared ? 1 : 0, owner, id);
        return own(owner, id);
    }

    public void delete(String owner, String id) {
        if (jdbc.update("DELETE FROM portfolio_attachment WHERE owner_id=? AND id=?", owner, id) == 0) throw new ApiException(ErrorCode.NOT_FOUND);
    }

    @Transactional(readOnly = true)
    public Download download(String owner, String id) {
        return jdbc.query("SELECT name,content FROM portfolio_attachment WHERE owner_id=? AND id=?", (rs, row) -> new Download(rs.getString(1), rs.getBytes(2)), owner, id)
                .stream().findFirst().orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
    }

    /** 항목을 지울 때 그 항목의 파일을 함께 지운다(WorkService.delete가 같은 트랜잭션에서 부른다). */
    public void deleteForItem(String owner, String itemId) {
        jdbc.update("DELETE FROM portfolio_attachment WHERE owner_id=? AND portfolio_id=?", owner, itemId);
    }

    /**
     * 공개 쪽 목록: owner 계정이 공개(shared)로 켠 파일만, itemIds 안의 항목별로 묶어 돌려준다. 파일이 없는 항목은 키가 없다.
     * 값은 공개해도 되는 필드만 담는다 — id, name, mediaType, sizeBytes(항목 ID·소유자·해시·본문·공개 여부는 없다).
     */
    @Transactional(readOnly = true)
    public Map<String, List<Map<String, Object>>> publicMeta(String owner, Collection<String> itemIds) {
        Map<String, List<Map<String, Object>>> grouped = new LinkedHashMap<>();
        if (itemIds.isEmpty()) return grouped;
        List<Object> args = new ArrayList<>(List.of(owner)); args.addAll(itemIds);
        jdbc.query(META + " WHERE owner_id=? AND shared=1 AND portfolio_id IN (" + String.join(",", Collections.nCopies(itemIds.size(), "?")) + ") ORDER BY created_at,id", rs -> {
            var row = meta(rs, 0);
            grouped.computeIfAbsent(row.get("itemId").toString(), key -> new ArrayList<>())
                    .add(Map.of("id", row.get("id"), "name", row.get("name"), "mediaType", row.get("mediaType"), "sizeBytes", row.get("sizeBytes")));
        }, args.toArray());
        return grouped;
    }

    /**
     * 공개 쪽 본문: 파일이 owner 소유이고 shared이며 portfolio_id가 itemIds 안일 때만 돌려준다. 하나라도 어긋나면 비어 있다
     * (호출하는 쪽은 이유를 가리지 말고 같은 404로 답한다). 링크가 열려 있는지는 호출하는 쪽이 먼저 확인한다.
     */
    @Transactional(readOnly = true)
    public Optional<Download> publicDownload(String owner, Collection<String> itemIds, String id) {
        if (itemIds.isEmpty()) return Optional.empty();
        List<Object> args = new ArrayList<>(List.of(owner, id)); args.addAll(itemIds);
        return jdbc.query("SELECT name,content FROM portfolio_attachment WHERE owner_id=? AND id=? AND shared=1 AND portfolio_id IN (" + String.join(",", Collections.nCopies(itemIds.size(), "?")) + ")",
                (rs, row) -> new Download(rs.getString(1), rs.getBytes(2)), args.toArray()).stream().findFirst();
    }

    private Map<String, Object> own(String owner, String id) {
        return jdbc.query(META + " WHERE owner_id=? AND id=?", this::meta, owner, id).stream().findFirst().orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
    }

    private Map<String, Object> meta(java.sql.ResultSet rs, int row) throws java.sql.SQLException {
        Map<String, Object> meta = new LinkedHashMap<>();
        meta.put("id", rs.getString("id")); meta.put("itemId", rs.getString("portfolio_id")); meta.put("name", rs.getString("name"));
        meta.put("mediaType", rs.getString("media_type")); meta.put("sizeBytes", rs.getInt("size_bytes"));
        meta.put("shared", rs.getInt("shared") == 1); meta.put("createdAt", rs.getString("created_at"));
        return meta;
    }

    /** 경로 구분자·제어·서식 문자(오른쪽→왼쪽 덮어쓰기 등)·줄/문단 구분은 _로 바꾼다. 비었거나 점만 있거나 200자를 넘으면 거부한다(잘라서 받지 않는다). */
    public static String cleanName(String original) {
        String name = Objects.toString(original, "").replaceAll("[" + HIDDEN_CHARS + "\\\\/]", "_").trim();
        if (name.isEmpty() || name.matches("\\.+") || name.length() > NAME_LIMIT) FeatureInput.fail("파일 이름은 1~200자로 써 주세요. 점만으로 된 이름은 쓸 수 없어요.");
        return name;
    }

    /** 확장자가 허용 목록에 있고 앞 바이트가 같은 형식일 때만 그 형식을 돌려준다. 요청의 Content-Type은 보지 않는다. */
    public static String mediaType(String name, byte[] bytes) {
        int dot = name.lastIndexOf('.');
        String byName = dot < 0 ? null : TYPE_BY_EXTENSION.get(name.substring(dot + 1).toLowerCase(Locale.ROOT));
        String byContent = sniff(bytes);
        if (byName == null || byContent == null) FeatureInput.fail("PDF·PNG·JPEG·WebP 파일만 올릴 수 있어요.");
        if (!byName.equals(byContent)) FeatureInput.fail("파일 이름의 확장자와 내용의 형식이 달라요.");
        return byContent;
    }

    /** 앞 바이트로 본 형식. 아는 형식이 아니면 null이다. */
    public static String sniff(byte[] b) {
        if (startsWith(b, 0, "%PDF-".getBytes(StandardCharsets.US_ASCII))) return "application/pdf";
        if (startsWith(b, 0, new byte[] {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A})) return "image/png";
        if (startsWith(b, 0, new byte[] {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF})) return "image/jpeg";
        if (startsWith(b, 0, "RIFF".getBytes(StandardCharsets.US_ASCII)) && startsWith(b, 8, "WEBP".getBytes(StandardCharsets.US_ASCII))) return "image/webp";
        return null;
    }

    private static boolean startsWith(byte[] bytes, int offset, byte[] prefix) {
        return bytes.length >= offset + prefix.length && Arrays.equals(bytes, offset, offset + prefix.length, prefix, 0, prefix.length);
    }

    private static String sha256(byte[] bytes) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes)); }
        catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }
}
