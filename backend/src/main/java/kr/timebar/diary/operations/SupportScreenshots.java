// 버그 제보 스크린샷의 검사·다시 만들기·저장·한도·만료를 맡는다(DEC-264·265).
package kr.timebar.diary.operations;

import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.feature.FeatureInput;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.records.RecordService;
import kr.timebar.diary.work.PortfolioAttachmentService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import javax.imageio.IIOException;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.stream.MemoryCacheImageInputStream;
import javax.imageio.stream.MemoryCacheImageOutputStream;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Component
public class SupportScreenshots {
    private static final int MAX_FILES = 3, DAILY_LIMIT = 10, MAX_SIDE = 10_000, MAX_PIXELS = 20_000_000;
    private static final int MAX_UPLOAD = 3 << 20, MAX_STORED = 5 << 20;
    private static final Duration DAY = Duration.ofDays(1), KEEP = Duration.ofDays(180), KEEP_ANSWERED = Duration.ofDays(90);
    /** 아직 볼 수 있는 그림. 지웠거나 만료된 그림은 정리 작업이 돌기 전에도 없는 것으로 본다. 값은 지금 시각이다. */
    private static final String VISIBLE = "content IS NOT NULL AND expires_at > ?";

    private final JdbcTemplate jdbc;
    private final RecordService records;
    private final LiveLogin liveLogin;

    public SupportScreenshots(JdbcTemplate jdbc, RecordService records, LiveLogin liveLogin) { this.jdbc = jdbc; this.records = records; this.liveLogin = liveLogin; }

    /** 저장할 그림. 받은 파일이 아니라 서버가 다시 만든 것이다. */
    record Prepared(String mediaType, int width, int height, byte[] content) {}

    /** 받은 파일을 한 장씩 검사하고 다시 만든다. DB를 쓰지 않으므로 트랜잭션 밖에서 부른다. */
    static List<Prepared> prepare(List<MultipartFile> files) {
        if (files.isEmpty() || files.size() > MAX_FILES) FeatureInput.fail("스크린샷은 1~" + MAX_FILES + "장 붙일 수 있어요.");
        for (var file : files) {
            if (file.isEmpty()) FeatureInput.fail("빈 파일은 붙일 수 없어요.");
            if (file.getSize() > MAX_UPLOAD) tooLarge();
        }
        return files.stream().map(SupportScreenshots::prepare).toList();
    }

    private static Prepared prepare(MultipartFile file) {
        try {
            byte[] source = file.getBytes();
            String mediaType = PortfolioAttachmentService.sniff(source);
            if (!"image/png".equals(mediaType) && !"image/jpeg".equals(mediaType)) throw new IIOException("PNG·JPEG가 아니다");
            var reader = ImageIO.getImageReadersByMIMEType(mediaType).next();
            try (var input = new MemoryCacheImageInputStream(new ByteArrayInputStream(source))) {
                reader.setInput(input, true, true);
                int width = reader.getWidth(0), height = reader.getHeight(0);
                // 화소를 읽기 전에 크기부터 본다
                if (width > MAX_SIDE || height > MAX_SIDE || (long) width * height > MAX_PIXELS) tooLarge();
                byte[] content = encode(reader.read(0), mediaType);
                if (content.length > MAX_STORED) tooLarge();
                return new Prepared(mediaType, width, height, content);
            } finally { reader.dispose(); }
        } catch (ApiException e) {
            throw e;
        } catch (IOException | RuntimeException e) {
            // 깨진 그림은 읽는 쪽에서 여러 종류의 RuntimeException으로도 나온다
            throw new ApiException(ErrorCode.VALIDATION_FAILED, "그림을 읽을 수 없어요. PNG나 JPEG 파일을 골라 주세요.");
        }
    }

    /** 화소만 옮겨 적는다. 촬영 정보·글·색 프로필 같은 부가 정보는 넘기지 않는다(색은 읽을 때 sRGB로 바뀐다). */
    private static byte[] encode(BufferedImage image, String mediaType) throws IOException {
        var writer = ImageIO.getImageWritersByMIMEType(mediaType).next();
        var bytes = new ByteArrayOutputStream();
        try (var output = new MemoryCacheImageOutputStream(bytes)) {
            writer.setOutput(output);
            var param = writer.getDefaultWriteParam();
            if (mediaType.equals("image/jpeg")) { param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT); param.setCompressionQuality(0.9f); }
            writer.write(null, new IIOImage(image, null, null), param);
        } finally { writer.dispose(); }
        return bytes.toByteArray();
    }

    private static void tooLarge() { FeatureInput.fail("그림이 너무 커요. 더 작은 그림을 골라 주세요."); }

    /** 문의와 그림을 함께 저장한다. 하나라도 실패하면 둘 다 남지 않는다. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String, Object> create(String user, Map<String, Object> ticket, List<Prepared> images, Instant now) {
        liveLogin.require();
        int recent = jdbc.queryForObject("SELECT COUNT(*) FROM support_screenshot WHERE owner_id = ? AND created_at > ?", Integer.class, user, utc(now.minus(DAY)));
        if (recent + images.size() > DAILY_LIMIT) throw new ApiException(ErrorCode.RATE_LIMITED, "스크린샷은 24시간에 " + DAILY_LIMIT + "장까지 보낼 수 있어요.");
        var row = records.create(user, FeatureType.TICKET, ticket);
        for (int i = 0; i < images.size(); i++) {
            var image = images.get(i);
            // 붙인 순서대로 보이게 올린 시각을 1마이크로초씩 띄운다
            Instant uploaded = now.plus(i, ChronoUnit.MICROS);
            jdbc.update("INSERT INTO support_screenshot (id, owner_id, ticket_id, content_type, width, height, size_bytes, content, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                UlidGenerator.newUlid(), user, row.get("id"), image.mediaType(), image.width(), image.height(), image.content().length, image.content(), utc(uploaded), utc(uploaded.plus(KEEP)));
        }
        return counted(row, images.size());
    }

    /** 문의 ID마다 아직 볼 수 있는 장수. 그림이 없는 문의는 들어 있지 않다. */
    public Map<String, Integer> counts(String owner, Instant now) {
        var counts = new HashMap<String, Integer>();
        jdbc.query("SELECT ticket_id, COUNT(*) FROM support_screenshot WHERE owner_id = ? AND " + VISIBLE + " GROUP BY ticket_id",
            rs -> { counts.put(rs.getString(1), rs.getInt(2)); }, owner, utc(now));
        return counts;
    }

    /** 이 문의의 그림 정보. 내용은 읽지 않는다. */
    public List<Map<String, Object>> list(String owner, String ticketId, Instant now) {
        return jdbc.query("SELECT id, width, height, size_bytes, expires_at FROM support_screenshot WHERE owner_id = ? AND ticket_id = ? AND " + VISIBLE + " ORDER BY created_at, id",
            (rs, index) -> info(rs), owner, ticketId, utc(now));
    }

    /** 모든 문의의 그림 정보. 문의 ID는 계정 안에서만 하나뿐이라 {@link #key}로 찾는다. */
    public Map<String, List<Map<String, Object>>> listAll(Instant now) {
        var all = new HashMap<String, List<Map<String, Object>>>();
        jdbc.query("SELECT owner_id, ticket_id, id, width, height, size_bytes, expires_at FROM support_screenshot WHERE " + VISIBLE + " ORDER BY created_at, id",
            rs -> { all.computeIfAbsent(key(rs.getString("owner_id"), rs.getString("ticket_id")), any -> new ArrayList<>()).add(info(rs)); }, utc(now));
        return all;
    }
    static String key(Object owner, Object ticketId) { return owner + "/" + ticketId; }

    private static Map<String, Object> info(ResultSet rs) throws SQLException {
        return Map.of("id", rs.getString("id"), "width", rs.getInt("width"), "height", rs.getInt("height"), "sizeBytes", rs.getInt("size_bytes"), "expiresAt", instant(rs, "expires_at").toString());
    }

    /** 그림 내용만 지운다. 행은 24시간 한도를 세려고 남긴다. */
    public void remove(String owner, String ticketId) {
        jdbc.update("UPDATE support_screenshot SET content = NULL WHERE owner_id = ? AND ticket_id = ? AND content IS NOT NULL", owner, ticketId);
    }

    /** 답변하면 90일 뒤로 앞당기고, 다시 열면 올린 때부터 180일로 되돌린다. 답변과 같은 트랜잭션에서 부른다. */
    public void statusChanged(String owner, String ticketId, String status, Instant now) {
        record Live(String id, Instant created, Instant expires) {}
        var images = jdbc.query("SELECT id, created_at, expires_at FROM support_screenshot WHERE owner_id = ? AND ticket_id = ? AND " + VISIBLE,
            (rs, index) -> new Live(rs.getString("id"), instant(rs, "created_at"), instant(rs, "expires_at")), owner, ticketId, utc(now));
        Instant answered = now.plus(KEEP_ANSWERED);
        for (var image : images) {
            Instant expires = !status.equals("ANSWERED") ? image.created().plus(KEEP) : answered.isBefore(image.expires()) ? answered : image.expires();
            jdbc.update("UPDATE support_screenshot SET expires_at = ? WHERE id = ? AND " + VISIBLE, utc(expires), image.id(), utc(now));
        }
    }

    record Opened(String ownerId, String ticketId, String mediaType, byte[] content) {}
    /** 없거나 지웠거나 만료된 그림은 404다. */
    public Opened open(String fileId, Instant now) {
        return jdbc.query("SELECT owner_id, ticket_id, content_type, content FROM support_screenshot WHERE id = ? AND " + VISIBLE,
            (rs, index) -> new Opened(rs.getString("owner_id"), rs.getString("ticket_id"), rs.getString("content_type"), rs.getBytes("content")), fileId, utc(now))
            .stream().findFirst().orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, "스크린샷을 찾을 수 없어요."));
    }

    @Scheduled(cron = "${app.support.sweep-cron:0 40 4 * * *}")
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void sweep() { sweep(Instant.now()); }

    /** 만료된 내용을 비우고, 24시간 한도에 더 쓰지 않는 빈 행을 지운다. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void sweep(Instant now) {
        jdbc.update("UPDATE support_screenshot SET content = NULL WHERE content IS NOT NULL AND expires_at <= ?", utc(now));
        jdbc.update("DELETE FROM support_screenshot WHERE content IS NULL AND created_at <= ?", utc(now.minus(DAY)));
    }

    static Map<String, Object> counted(Map<String, Object> ticket, int count) {
        var row = new LinkedHashMap<>(ticket);
        row.put("screenshotCount", count);
        return row;
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException { return rs.getObject(column, LocalDateTime.class).toInstant(ZoneOffset.UTC); }
    /** 이 표의 시각은 UTC DATETIME(6)이다. 서버 시간대를 타지 않게 LocalDateTime으로 바꿔 쓴다. */
    private static LocalDateTime utc(Instant instant) { return LocalDateTime.ofInstant(instant.truncatedTo(ChronoUnit.MICROS), ZoneOffset.UTC); }
}
