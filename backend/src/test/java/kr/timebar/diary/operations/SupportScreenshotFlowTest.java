// 버그 제보 스크린샷의 검사·다시 만들기·저장·한도와 장수 표시를 실제 HTTP와 SQL로 검증한다(DEC-264·265).
package kr.timebar.diary.operations;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.auth.UserRole;
import kr.timebar.diary.auth.UserStatus;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ApiExceptionHandler;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.contract.AdminController;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.records.DayPolicy;
import kr.timebar.diary.records.RecordService;
import kr.timebar.diary.security.AuthUserPrincipal;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import java.awt.color.ColorSpace;
import java.awt.color.ICC_Profile;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Random;
import java.util.zip.CRC32;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

@SpringJUnitConfig(FeatureTestConfig.class)
class SupportScreenshotFlowTest {
    private static final Map<String, Object> BUG = Map.of("title", "화면이 비어 보여요", "body", "할 일 화면이 비어 있어요", "category", "BUG", "screen", "/tasks/:id", "platform", "web");
    private static final int MIB = 1 << 20;

    @Autowired RecordService records;
    @Autowired DayPolicy days;
    @Autowired FeatureStore store;
    @Autowired AdminService admin;
    @Autowired UserRepository users;
    @Autowired SupportScreenshots screenshots;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper mapper;
    MockMvc mvc;
    String member;
    String operator;

    @BeforeEach void setup() {
        member = account("member@example.test", UserRole.USER);
        operator = account("admin@example.test", UserRole.ADMIN);
        mvc = MockMvcBuilders.standaloneSetup(new SupportController(records, store, days, mock(LiveLogin.class), screenshots), new AdminController(admin))
                .setControllerAdvice(new ApiExceptionHandler()).build();
        authenticate(member, "USER");
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    @Test void bugReportStoresTicketAndImagesTogether() throws Exception {
        var response = send(BUG, png(40, 30), jpeg(20, 10, 0.8f));
        assertEquals(201, response.getStatus());
        var ticket = data(response);
        assertEquals(2, ticket.path("screenshotCount").asInt());
        assertEquals("/tasks/:id", ticket.path("screen").asString());
        var rows = jdbc.queryForList("SELECT * FROM support_screenshot WHERE owner_id = ? AND ticket_id = ? ORDER BY created_at", member, ticket.path("id").asString());
        assertEquals(List.of("image/png 40x30", "image/jpeg 20x10"), rows.stream().map(row -> row.get("content_type") + " " + row.get("width") + "x" + row.get("height")).toList());
        for (var row : rows) {
            byte[] content = content(row.get("id"));
            assertEquals(content.length, row.get("size_bytes"));
            var image = ImageIO.read(new ByteArrayInputStream(content));
            assertEquals(row.get("width") + "x" + row.get("height"), image.getWidth() + "x" + image.getHeight());
        }
        var listed = data(mvc.perform(get("/api/support/tickets")).andReturn().getResponse());
        assertEquals(1, listed.path("total").asInt());
        assertEquals(2, listed.path("items").path(0).path("screenshotCount").asInt());
        assertEquals("화면이 비어 보여요", listed.path("items").path(0).path("title").asString());
    }

    @Test void jsonTicketStillWorks() throws Exception {
        for (String body : List.of("{\"title\":\"t\",\"body\":\"b\"}", mapper.writeValueAsString(BUG))) for (String type : List.of("application/json", "application/json;charset=UTF-8")) {
            var response = mvc.perform(post("/api/support/tickets").contentType(MediaType.parseMediaType(type)).content(body)).andReturn().getResponse();
            assertEquals(201, response.getStatus());
            assertTrue(data(response).has("screenshotCount"));
            assertEquals(0, data(response).path("screenshotCount").asInt());
        }
        assertEquals(4, tickets());
        assertEquals(0, images());
    }

    @Test void onlyBugReportsTakeImages() throws Exception {
        for (String category : List.of("GENERAL", "IMPROVEMENT", "bug")) assertEquals(400, send(Map.of("title", "t", "body", "b", "category", category), png(4, 4)).getStatus());
        assertEquals(400, send(Map.of("title", "t", "body", "b"), png(4, 4)).getStatus());
        // 문의 내용이 틀려도 그림만 남지 않는다
        assertEquals(400, send(Map.of("title", " ", "body", "b", "category", "BUG"), png(4, 4)).getStatus());
        nothingSaved();
    }

    @Test void checksContentNotNameOrType() throws Exception {
        byte[] text = "이름만 그림인 글자 파일".getBytes(StandardCharsets.UTF_8), png = png(60, 60), jpeg = jpeg(60, 60, 0.8f);
        for (byte[] bytes : List.of(text, write("gif", 8, 8), write("bmp", 8, 8), Arrays.copyOf(png, png.length / 2), Arrays.copyOf(png, 20), Arrays.copyOf(jpeg, 20), "%PDF-1.7".getBytes(StandardCharsets.US_ASCII)))
            assertEquals(400, send(BUG, bytes).getStatus());
        // 읽을 수 없는 그림이 하나라도 있으면 모두 받지 않는다
        assertEquals(400, send(BUG, png, text).getStatus());
        nothingSaved();
        // 보낸 이름과 형식은 보지 않고 내용으로 정한다
        var request = multipart("/api/support/tickets").file(ticketPart(BUG));
        request.file(new MockMultipartFile("files", "memo.txt", "text/plain", png));
        assertEquals(201, mvc.perform(request).andReturn().getResponse().getStatus());
        assertEquals("image/png", jdbc.queryForObject("SELECT content_type FROM support_screenshot WHERE owner_id = ?", String.class, member));
    }

    @Test void rejectsFourFilesEmptyFilesAndOversize() throws Exception {
        byte[] small = png(4, 4);
        assertEquals(400, send(BUG).getStatus());
        assertEquals(400, send(BUG, small, small, small, small).getStatus());
        assertEquals(400, send(BUG, small, new byte[0]).getStatus());
        assertEquals(400, send(BUG, Arrays.copyOf(small, 3 * MIB + 1)).getStatus());
        // 3 MiB 안이어도 다시 만든 그림이 5 MiB를 넘으면 받지 않는다
        byte[] noise = noise();
        assertTrue(noise.length <= 3 * MIB, "올리는 크기는 한도 안이어야 한다");
        assertEquals("그림이 너무 커요. 더 작은 그림을 골라 주세요.", assertThrows(ApiException.class, () -> prepare(noise)).getMessage());
        nothingSaved();
        assertEquals(201, send(BUG, Arrays.copyOf(small, 3 * MIB), small, small).getStatus());
    }

    @Test void rejectsHugeDimensionsBeforeDecoding() throws Exception {
        // 머리말의 크기만 큰 그림이다. 화소를 읽기 전에 거절하므로 오류 문구가 크기 문구다
        for (int[] size : new int[][] {{10001, 1}, {1, 10001}, {5000, 4001}, {Integer.MAX_VALUE, Integer.MAX_VALUE}})
            assertEquals("그림이 너무 커요. 더 작은 그림을 골라 주세요.", assertThrows(ApiException.class, () -> prepare(headerOnly(size[0], size[1]))).getMessage(), Arrays.toString(size));
        var out = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(10000, 2000, BufferedImage.TYPE_BYTE_BINARY), "png", out);
        assertEquals(10000, prepare(out.toByteArray()).get(0).width());
    }

    @Test void storedImageHasNoMetadata() throws Exception {
        byte[] exif = segment(0xE1, bytes("Exif\0\0", "GPS 37.0 127.0".getBytes(StandardCharsets.US_ASCII)));
        byte[] profile = segment(0xE2, bytes("ICC_PROFILE\0\u0001\u0001", ICC_Profile.getInstance(ColorSpace.CS_LINEAR_RGB).getData()));
        byte[] comment = segment(0xFE, bytes("memo-1", new byte[0]));
        byte[] source = jpeg(32, 32, 0.9f);
        byte[] jpeg = ByteBuffer.allocate(source.length + exif.length + profile.length + comment.length).put(source, 0, 2).put(exif).put(profile).put(comment).put(source, 2, source.length - 2).array();
        byte[] plain = png(32, 32);
        byte[] text = chunk("tEXt", bytes("Comment\0memo-1", new byte[0])), eXIf = chunk("eXIf", bytes("GPS 37.0", new byte[0]));
        byte[] png = ByteBuffer.allocate(plain.length + text.length + eXIf.length + 6).put(plain, 0, 33).put(text).put(eXIf).put(plain, 33, plain.length - 33).put(bytes("memo-1", new byte[0])).array();
        assertTrue(contains(jpeg, "Exif") && contains(jpeg, "ICC_PROFILE") && contains(png, "GPS"));
        for (var stored : prepare(jpeg, png)) for (String mark : List.of("Exif", "eXIf", "GPS", "ICC_PROFILE", "memo-1", "tEXt")) assertFalse(contains(stored.content(), mark), stored.mediaType() + " " + mark);
    }

    @Test void readsGrayPaletteAndTransparentImages() throws Exception {
        for (int type : new int[] {BufferedImage.TYPE_BYTE_GRAY, BufferedImage.TYPE_USHORT_GRAY, BufferedImage.TYPE_BYTE_INDEXED, BufferedImage.TYPE_INT_ARGB}) {
            var image = new BufferedImage(6, 5, type);
            image.setRGB(1, 1, 0xFFFFFFFF);
            var out = new ByteArrayOutputStream();
            ImageIO.write(image, "png", out);
            var stored = ImageIO.read(new ByteArrayInputStream(prepare(out.toByteArray()).get(0).content()));
            for (int[] at : new int[][] {{0, 0}, {1, 1}}) assertEquals(image.getRGB(at[0], at[1]), stored.getRGB(at[0], at[1]), "type " + type);
        }
        var gray = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(6, 5, BufferedImage.TYPE_BYTE_GRAY), "jpeg", gray);
        assertEquals("image/jpeg", prepare(gray.toByteArray()).get(0).mediaType());
    }

    @Test void tenImagesPerDayIncludingRemovedOnes() throws Exception {
        var one = prepare(png(4, 4));
        var three = List.of(one.get(0), one.get(0), one.get(0));
        Instant start = Instant.now();
        for (int i = 0; i < 3; i++) screenshots.create(member, BUG, three, start);
        assertEquals(ErrorCode.RATE_LIMITED, assertThrows(ApiException.class, () -> screenshots.create(member, BUG, three, start)).errorCode());
        screenshots.create(member, BUG, one, start);
        assertEquals(429, send(BUG, png(4, 4)).getStatus());
        assertEquals(4, tickets());
        jdbc.update("UPDATE support_screenshot SET content = NULL WHERE owner_id = ?", member);
        assertThrows(ApiException.class, () -> screenshots.create(member, BUG, one, start.plus(Duration.ofDays(1)).minusSeconds(1)));
        assertEquals(10, images());
        // 다른 계정의 셈은 따로다
        screenshots.create(operator, BUG, one, start);
        screenshots.create(member, BUG, three, start.plus(Duration.ofDays(1)).plusSeconds(1));
        assertEquals(5, tickets());
    }

    @Test void failureKeepsNeitherTicketNorImages() throws Exception {
        var good = prepare(png(4, 4)).get(0);
        var unsaved = new SupportScreenshots.Prepared(null, 4, 4, good.content());
        assertThrows(RuntimeException.class, () -> screenshots.create(member, BUG, List.of(good, unsaved), Instant.now()));
        nothingSaved();
    }

    @Test void countsIgnoreExpiredAndRemoved() throws Exception {
        var one = prepare(png(4, 4)).get(0);
        Instant now = Instant.now();
        String id = screenshots.create(member, BUG, List.of(one, one, one), now).get("id").toString();
        assertEquals(Map.of(id, 3), screenshots.counts(member, now));
        assertEquals(Map.of(id, 3), screenshots.counts(member, now.plus(Duration.ofDays(180)).minusSeconds(1)));
        assertEquals(Map.of(), screenshots.counts(member, now.plus(Duration.ofDays(180)).plusSeconds(1)));
        jdbc.update("UPDATE support_screenshot SET content = NULL WHERE id = (SELECT MIN(id) FROM support_screenshot WHERE owner_id = ?)", member);
        assertEquals(Map.of(id, 2), screenshots.counts(member, now));
        assertEquals(Map.of(), screenshots.counts(operator, now));
    }

    // ---- 도우미 ----

    private String account(String email, UserRole role) {
        var user = new UserEntity(email, "회원", "hash", role, UserStatus.ACTIVE);
        when(users.findById(user.getId())).thenReturn(Optional.of(user));
        return user.getId();
    }
    private void authenticate(String user, String role) {
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(new AuthUserPrincipal(user, "test@example.test", role, null, null, 0), null, List.of()));
    }
    private MockMultipartFile ticketPart(Map<String, Object> ticket) throws Exception { return new MockMultipartFile("ticket", "", "application/json", mapper.writeValueAsBytes(ticket)); }
    private MockHttpServletResponse send(Map<String, Object> ticket, byte[]... files) throws Exception {
        var request = multipart("/api/support/tickets").file(ticketPart(ticket));
        for (byte[] file : files) request.file(new MockMultipartFile("files", "a.png", "image/png", file));
        return mvc.perform(request).andReturn().getResponse();
    }
    private JsonNode data(MockHttpServletResponse response) throws Exception { return mapper.readTree(response.getContentAsString(StandardCharsets.UTF_8)).path("data"); }
    private int tickets() { return jdbc.queryForObject("SELECT COUNT(*) FROM feature_record WHERE owner_id = ? AND kind = 'TICKET'", Integer.class, member); }
    private int images() { return jdbc.queryForObject("SELECT COUNT(*) FROM support_screenshot WHERE owner_id = ?", Integer.class, member); }
    private void nothingSaved() { assertEquals("0/0", tickets() + "/" + images()); }
    private byte[] content(Object id) { return jdbc.queryForObject("SELECT content FROM support_screenshot WHERE id = ?", byte[].class, id); }
    private static List<SupportScreenshots.Prepared> prepare(byte[]... files) {
        return SupportScreenshots.prepare(Arrays.stream(files).map(file -> (org.springframework.web.multipart.MultipartFile) new MockMultipartFile("files", file)).toList());
    }

    private static byte[] write(String format, int width, int height) throws Exception {
        var out = new ByteArrayOutputStream();
        assertTrue(ImageIO.write(new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB), format, out));
        return out.toByteArray();
    }
    private static byte[] png(int width, int height) throws Exception { return write("png", width, height); }
    private static byte[] jpeg(int width, int height, float quality) throws Exception { return jpeg(new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB), quality); }
    private static byte[] jpeg(BufferedImage image, float quality) throws Exception {
        var out = new ByteArrayOutputStream();
        var writer = ImageIO.getImageWritersByFormatName("jpeg").next();
        var param = writer.getDefaultWriteParam();
        param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
        param.setCompressionQuality(quality);
        try (var stream = ImageIO.createImageOutputStream(out)) {
            writer.setOutput(stream);
            writer.write(null, new IIOImage(image, null, null), param);
        } finally { writer.dispose(); }
        return out.toByteArray();
    }
    /** 낮은 품질로 올린 잡음 그림. 다시 만들면 커진다. */
    private static byte[] noise() throws Exception {
        var random = new Random(1);
        var image = new BufferedImage(3900, 3900, BufferedImage.TYPE_INT_RGB);
        int[] row = new int[3900];
        for (int y = 0; y < 3900; y++) {
            for (int x = 0; x < row.length; x++) row[x] = random.nextInt(1 << 24);
            image.setRGB(0, y, row.length, 1, row, 0, row.length);
        }
        return jpeg(image, 0.2f);
    }
    private static byte[] headerOnly(int width, int height) {
        byte[] signature = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A};
        byte[] header = chunk("IHDR", ByteBuffer.allocate(13).putInt(width).putInt(height).put((byte) 8).put((byte) 2).put(new byte[3]).array());
        byte[] data = chunk("IDAT", new byte[0]), end = chunk("IEND", new byte[0]);
        return ByteBuffer.allocate(signature.length + header.length + data.length + end.length).put(signature).put(header).put(data).put(end).array();
    }
    private static byte[] chunk(String type, byte[] body) {
        byte[] typed = bytes(type, body);
        var crc = new CRC32();
        crc.update(typed);
        return ByteBuffer.allocate(typed.length + 8).putInt(body.length).put(typed).putInt((int) crc.getValue()).array();
    }
    private static byte[] segment(int marker, byte[] body) { return ByteBuffer.allocate(body.length + 4).put((byte) 0xFF).put((byte) marker).putShort((short) (body.length + 2)).put(body).array(); }
    private static byte[] bytes(String head, byte[] tail) {
        byte[] first = head.getBytes(StandardCharsets.ISO_8859_1);
        return ByteBuffer.allocate(first.length + tail.length).put(first).put(tail).array();
    }
    private static boolean contains(byte[] bytes, String mark) { return new String(bytes, StandardCharsets.ISO_8859_1).contains(mark); }
}
