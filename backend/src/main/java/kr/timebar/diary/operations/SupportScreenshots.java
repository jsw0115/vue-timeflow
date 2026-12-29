// 버그 제보 스크린샷의 검사·다시 만들기·저장·한도를 맡는다(DEC-264·265).
package kr.timebar.diary.operations;

import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.feature.FeatureInput;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.records.RecordService;
import kr.timebar.diary.work.PortfolioAttachmentService;
import org.springframework.jdbc.core.JdbcTemplate;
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
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Component
public class SupportScreenshots {
    private static final int MAX_FILES = 3, DAILY_LIMIT = 10, MAX_SIDE = 10_000, MAX_PIXELS = 20_000_000;
    private static final int MAX_UPLOAD = 3 << 20, MAX_STORED = 5 << 20;
    private static final Duration DAY = Duration.ofDays(1), KEEP = Duration.ofDays(180);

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
        jdbc.query("SELECT ticket_id, COUNT(*) FROM support_screenshot WHERE owner_id = ? AND content IS NOT NULL AND expires_at > ? GROUP BY ticket_id",
            rs -> { counts.put(rs.getString(1), rs.getInt(2)); }, owner, utc(now));
        return counts;
    }

    static Map<String, Object> counted(Map<String, Object> ticket, int count) {
        var row = new LinkedHashMap<>(ticket);
        row.put("screenshotCount", count);
        return row;
    }

    /** 이 표의 시각은 UTC DATETIME(6)이다. 서버 시간대를 타지 않게 LocalDateTime으로 바꿔 쓴다. */
    private static LocalDateTime utc(Instant instant) { return LocalDateTime.ofInstant(instant.truncatedTo(ChronoUnit.MICROS), ZoneOffset.UTC); }
}
