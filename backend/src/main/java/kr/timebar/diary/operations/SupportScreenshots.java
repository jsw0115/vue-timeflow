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
import javax.imageio.ImageReader;
import javax.imageio.ImageWriteParam;
import javax.imageio.event.IIOReadProgressListener;
import javax.imageio.stream.MemoryCacheImageInputStream;
import javax.imageio.stream.MemoryCacheImageOutputStream;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;

@Component
public class SupportScreenshots {
    private static final int MAX_FILES = 3, DAILY_LIMIT = 10, DAILY_TICKETS = 20, MAX_SIDE = 10_000, MAX_PIXELS = 20_000_000;
    private static final int MAX_UPLOAD = 3 << 20, MAX_STORED = 5 << 20;
    /** 펼친 그림의 바이트. API 컨테이너의 메모리 1 GB(infra/deploy/compose.yml) 안에서 한 번에 한 요청씩 읽는 것을 전제로 한다. */
    private static final int MAX_DECODED = 80_000_000;
    private static final int MAX_TRIES = 20;
    private static final Duration TRY_WINDOW = Duration.ofMinutes(10);
    /** 그림은 서버에서 한 요청씩 읽는다. */
    static final Semaphore DECODING = new Semaphore(1, true);
    private static final int WAIT_SECONDS = 5;
    /** 그림 한 장을 읽는 시간의 상한. */
    private static final Duration READ_LIMIT = Duration.ofSeconds(5);
    private static final Set<String> PIXEL_CHUNKS = Set.of("IHDR", "PLTE", "tRNS", "IDAT", "IEND");
    private static final Duration DAY = Duration.ofDays(1), KEEP = Duration.ofDays(180), KEEP_ANSWERED = Duration.ofDays(90);
    /** 아직 볼 수 있는 그림. 지웠거나 만료된 그림은 정리 작업이 돌기 전에도 없는 것으로 본다. 값은 지금 시각이다. */
    private static final String VISIBLE = "content IS NOT NULL AND expires_at > ?";

    private final JdbcTemplate jdbc;
    private final RecordService records;
    private final LiveLogin liveLogin;
    // shortcut: 시도 수와 처리 중인 계정은 서버 한 대의 메모리에 둔다. 여러 대로 늘리면 공유 저장소로 옮긴다
    private final Map<String, Integer> tries = new HashMap<>();
    private Instant triesUntil = Instant.EPOCH;
    private final Set<String> inProgress = ConcurrentHashMap.newKeySet();

    public SupportScreenshots(JdbcTemplate jdbc, RecordService records, LiveLogin liveLogin) { this.jdbc = jdbc; this.records = records; this.liveLogin = liveLogin; }

    /** 저장할 그림. 받은 파일이 아니라 서버가 다시 만든 것이다. */
    record Prepared(String mediaType, int width, int height, byte[] content) {}

    /** 그림을 읽기 전에 로그인·시도 수·문의 내용·24시간 한도를 본다. 한도는 {@link #create}가 계정 행을 잠근 채 다시 본다. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void check(String user, Map<String, Object> ticket, int images, Instant now) {
        liveLogin.require();
        countTry(user, now);
        FeatureInput.validate(FeatureType.TICKET, ticket);
        checkDailyTickets(user, now);
        checkDailyLimit(user, images, now);
    }

    /** 거절된 것까지 세며 10분마다 모두 비운다. */
    private synchronized void countTry(String user, Instant now) {
        if (!now.isBefore(triesUntil)) { tries.clear(); triesUntil = now.plus(TRY_WINDOW); }
        if (tries.merge(user, 1, Integer::sum) > MAX_TRIES) throw new ApiException(ErrorCode.RATE_LIMITED, "스크린샷을 너무 자주 보냈어요. 10분 뒤에 다시 해 주세요.");
    }

    private synchronized void returnTry(String user) { tries.computeIfPresent(user, (key, count) -> count - 1); }

    /** 그림이 있든 없든 계정마다 24시간에 받는 문의 수. 계정 행을 잠근 뒤에 부른다. */
    void checkDailyTickets(String user, Instant now) {
        int recent = jdbc.queryForObject("SELECT COUNT(*) FROM feature_record WHERE owner_id = ? AND kind = 'TICKET' AND created_at >= ?", Integer.class, user, ReportIntake.TEXT.format(utc(now.minus(DAY))));
        if (recent >= DAILY_TICKETS) throw new ApiException(ErrorCode.RATE_LIMITED, "문의는 24시간에 " + DAILY_TICKETS + "건까지 보낼 수 있어요. 나중에 다시 보내 주세요.");
    }

    private void checkDailyLimit(String user, int images, Instant now) {
        int recent = jdbc.queryForObject("SELECT COUNT(*) FROM support_screenshot WHERE owner_id = ? AND created_at > ?", Integer.class, user, utc(now.minus(DAY)));
        if (recent + images > DAILY_LIMIT) throw new ApiException(ErrorCode.RATE_LIMITED, "스크린샷은 24시간에 " + DAILY_LIMIT + "장까지 보낼 수 있어요.");
    }

    /** 한 계정의 그림은 한 요청씩 처리한다. 앞 요청이 끝나지 않았으면 기다리지 않고 429다. 서버가 바빠 503이면 시도 수에서 뺀다. */
    public List<Prepared> prepare(String user, List<MultipartFile> files) {
        if (!inProgress.add(user)) throw new ApiException(ErrorCode.RATE_LIMITED, "앞서 보낸 스크린샷을 처리하고 있어요. 끝난 뒤에 다시 보내 주세요.");
        try {
            return prepare(files);
        } catch (ApiException e) {
            if (e.errorCode() == ErrorCode.SERVICE_UNAVAILABLE) returnTry(user);
            throw e;
        } finally { inProgress.remove(user); }
    }

    /** 받은 파일을 한 장씩 검사하고 다시 만든다. DB를 쓰지 않으므로 트랜잭션 밖에서 부른다. 앞 요청이 오래 걸리면 503이다. */
    static List<Prepared> prepare(List<MultipartFile> files) {
        if (files.isEmpty() || files.size() > MAX_FILES) FeatureInput.fail("스크린샷은 1~" + MAX_FILES + "장 붙일 수 있어요.");
        for (var file : files) {
            if (file.isEmpty()) FeatureInput.fail("빈 파일은 붙일 수 없어요.");
            if (file.getSize() > MAX_UPLOAD) tooLarge();
        }
        boolean entered = false;
        try {
            entered = DECODING.tryAcquire(WAIT_SECONDS, TimeUnit.SECONDS);
            if (!entered) throw new ApiException(ErrorCode.SERVICE_UNAVAILABLE, "지금 그림을 처리하는 요청이 많아요. 잠시 뒤에 다시 보내 주세요.");
            return files.stream().map(SupportScreenshots::prepare).toList();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ApiException(ErrorCode.SERVICE_UNAVAILABLE, "그림 처리가 멈췄어요. 잠시 뒤에 다시 보내 주세요.");
        } finally { if (entered) DECODING.release(); }
    }

    private static Prepared prepare(MultipartFile file) {
        try {
            byte[] source = file.getBytes();
            String mediaType = PortfolioAttachmentService.sniff(source);
            if (!"image/png".equals(mediaType) && !"image/jpeg".equals(mediaType)) throw new IIOException("PNG·JPEG가 아니다");
            return decode(mediaType.equals("image/jpeg") ? singleScan(source) : pixelChunks(source), mediaType, READ_LIMIT);
        } catch (ApiException e) {
            throw e;
        } catch (IOException | RuntimeException e) {
            // 깨진 그림은 읽는 쪽에서 여러 종류의 RuntimeException으로도 나온다
            throw new ApiException(ErrorCode.VALIDATION_FAILED, "그림을 읽을 수 없어요. PNG나 JPEG 파일을 골라 주세요.");
        }
    }

    /** 크기를 보고, 화소를 읽어 다시 만든다. 시간은 크기를 읽기 전부터 잰다. */
    static Prepared decode(byte[] source, String mediaType, Duration limit) throws IOException {
        long until = System.nanoTime() + limit.toNanos();
        var timed = new FilterInputStream(new ByteArrayInputStream(source)) {
            @Override public int read(byte[] b, int from, int length) throws IOException { checkTime(until); return super.read(b, from, length); }
        };
        var reader = ImageIO.getImageReadersByMIMEType(mediaType).next();
        try (var input = new MemoryCacheImageInputStream(timed)) {
            reader.setInput(input, true, true);
            int width = reader.getWidth(0), height = reader.getHeight(0);
            // 화소를 읽기 전에 크기부터 본다
            if (width > MAX_SIDE || height > MAX_SIDE || (long) width * height > MAX_PIXELS) tooLarge();
            // 색마다 16비트인 그림은 같은 크기라도 두 배가 든다
            if ((long) width * height * reader.getImageTypes(0).next().getColorModel().getPixelSize() / 8 > MAX_DECODED) tooLarge();
            var bytes = new ByteArrayOutputStream();
            encode(read(reader, until), mediaType, bytes);
            return new Prepared(mediaType, width, height, bytes.toByteArray());
        } finally { reader.dispose(); }
    }
    private static void checkTime(long until) throws IIOException { if (System.nanoTime() - until >= 0) throw new IIOException("읽는 시간이 상한을 넘었다"); }

    /** PNG에서 화소를 읽는 데 필요한 청크만 남긴다. 글·색 프로필처럼 따로 압축된 자료는 읽는 쪽에 넘기지 않는다. */
    static byte[] pixelChunks(byte[] b) throws IIOException {
        var kept = new ByteArrayOutputStream(b.length);
        kept.write(b, 0, 8);
        for (int at = 8; ; ) {
            int length = ByteBuffer.wrap(b).getInt(at);
            if (length < 0 || length > b.length - at - 12) throw new IIOException("청크 길이가 파일을 벗어난다");
            String type = new String(b, at + 4, 4, StandardCharsets.ISO_8859_1);
            if (PIXEL_CHUNKS.contains(type)) kept.write(b, at, length + 12);
            if (type.equals("IEND")) return kept.toByteArray();
            at += length + 12;
        }
    }

    /**
     * 모든 색을 한 스캔에 담은 JPEG만 받고, 그림이 끝나는 곳까지만 돌려준다. 읽는 쪽에는 여기서 본 바이트만 넘긴다.
     * 여러 스캔으로 나눈 JPEG(progressive 등)는 스캔마다 그림 전체를 다시 훑어 받지 않는다. 배열 밖을 읽으면 잘린 파일이다.
     */
    static byte[] singleScan(byte[] b) throws IIOException {
        int at = 2, components = 0;
        for (int marker = 0; marker != 0xDA; ) {
            marker = b[at + 1] & 0xFF;
            int length = (b[at + 2] & 0xFF) << 8 | b[at + 3] & 0xFF;
            boolean frame = marker == 0xC0 || marker == 0xC1;
            // 표(DHT·DQT·DRI), 부가 정보(APPn·COM), 프레임 하나, 스캔 하나만 있어야 한다
            boolean known = frame && components == 0 || marker == 0xDA && components > 0 && b[at + 4] == components
                || marker == 0xC4 || marker == 0xDB || marker == 0xDD || marker >= 0xE0 && marker <= 0xEF || marker == 0xFE;
            if ((b[at] & 0xFF) != 0xFF || length < 2 || !known) throw new IIOException("한 스캔으로 된 JPEG가 아니다");
            if (frame) components = b[at + 9];
            at += 2 + length;
        }
        for (; ; at++) {
            int next = b[at + 1] & 0xFF;
            // 압축 자료 안의 0xFF 뒤에는 0, 채움, RST만 온다. 그 밖의 표지는 그림 끝이어야 한다
            if ((b[at] & 0xFF) != 0xFF || next == 0 || next == 0xFF || next >= 0xD0 && next <= 0xD7) continue;
            if (next == 0xD9) return Arrays.copyOf(b, at + 2);
            throw new IIOException("한 스캔으로 된 JPEG가 아니다");
        }
    }

    /** 그림을 읽는다. 줄마다 시간을 보고 상한을 넘으면 멈춘다. */
    static BufferedImage read(ImageReader reader, long until) throws IOException {
        reader.addIIOReadProgressListener(new IIOReadProgressListener() {
            @Override public void imageProgress(ImageReader source, float done) { if (System.nanoTime() - until >= 0) source.abort(); }
            @Override public void sequenceStarted(ImageReader source, int index) {}
            @Override public void sequenceComplete(ImageReader source) {}
            @Override public void imageStarted(ImageReader source, int index) {}
            @Override public void imageComplete(ImageReader source) {}
            @Override public void thumbnailStarted(ImageReader source, int index, int thumbnail) {}
            @Override public void thumbnailProgress(ImageReader source, float done) {}
            @Override public void thumbnailComplete(ImageReader source) {}
            @Override public void readAborted(ImageReader source) {}
        });
        var image = reader.read(0);
        // 멈춘 그림은 반만 읽힌 채로 돌아온다
        checkTime(until);
        return image;
    }

    /** 화소만 옮겨 적는다. 촬영 정보·글·색 프로필 같은 부가 정보는 넘기지 않는다(JPEG의 색은 읽을 때 sRGB로 바뀌고, PNG의 색 프로필은 버린다). */
    static void encode(BufferedImage image, String mediaType, ByteArrayOutputStream bytes) throws IOException {
        var writer = ImageIO.getImageWritersByMIMEType(mediaType).next();
        try (var output = new StoredSizeOutput(bytes)) {
            writer.setOutput(output);
            var param = writer.getDefaultWriteParam();
            if (mediaType.equals("image/jpeg")) { param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT); param.setCompressionQuality(0.9f); }
            try {
                writer.write(null, new IIOImage(image, null, null), param);
            } catch (IOException | RuntimeException e) {
                // 멈춘 뒤에는 쓰는 쪽에서 다른 예외가 나올 수 있어 표시로 구분한다
                if (!output.full) throw e;
            }
            if (output.full) tooLarge();
        } finally { writer.dispose(); }
    }

    /** 저장할 수 있는 크기를 넘는 순간 멈춘다. 넘는 만큼은 메모리에도 담지 않는다. */
    private static final class StoredSizeOutput extends MemoryCacheImageOutputStream {
        private boolean full;
        StoredSizeOutput(OutputStream out) { super(out); }
        @Override public void write(int b) throws IOException { reserve(1); super.write(b); }
        @Override public void write(byte[] b, int from, int length) throws IOException { reserve(length); super.write(b, from, length); }
        private void reserve(int length) throws IOException {
            if (getStreamPosition() + length <= MAX_STORED) return;
            full = true;
            throw new IIOException("저장할 수 있는 크기를 넘었다");
        }
    }

    private static void tooLarge() { FeatureInput.fail("그림이 너무 커요. 더 작은 그림을 골라 주세요."); }

    /** 문의와 그림을 함께 저장한다. 하나라도 실패하면 둘 다 남지 않는다. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Map<String, Object> create(String user, Map<String, Object> ticket, List<Prepared> images, Instant now) {
        liveLogin.require();
        checkDailyTickets(user, now);
        checkDailyLimit(user, images.size(), now);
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

    /** 주인에게 보일 문의. 정해 둔 칸에 볼 수 있는 스크린샷 장수를 더한다. */
    static Map<String, Object> counted(Map<String, Object> ticket, int count) {
        var row = new LinkedHashMap<>(ticket);
        row.keySet().retainAll(SettingsService.MY_TICKET);
        row.put("screenshotCount", count);
        return row;
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException { return rs.getObject(column, LocalDateTime.class).toInstant(ZoneOffset.UTC); }
    /** 이 표의 시각은 UTC DATETIME(6)이다. 서버 시간대를 타지 않게 LocalDateTime으로 바꿔 쓴다. */
    private static LocalDateTime utc(Instant instant) { return LocalDateTime.ofInstant(instant.truncatedTo(ChronoUnit.MICROS), ZoneOffset.UTC); }
}
