// 버그 제보 스크린샷의 검사·다시 만들기·저장·한도와 지우기·만료·관리자 열람을 실제 HTTP와 SQL로 검증한다(DEC-264·265).
package kr.timebar.diary.operations;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import kr.timebar.diary.auth.AccountRole;
import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.auth.UserRole;
import kr.timebar.diary.auth.UserRoleStore;
import kr.timebar.diary.auth.UserStatus;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ApiExceptionHandler;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.contract.AdminController;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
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
import javax.imageio.IIOException;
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
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Random;
import java.util.Set;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.zip.CRC32;
import java.util.zip.DeflaterOutputStream;
import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

@SpringJUnitConfig(FeatureTestConfig.class)
class SupportScreenshotFlowTest {
    private static final Map<String, Object> BUG = Map.of("title", "화면이 비어 보여요", "body", "할 일 화면이 비어 있어요", "category", "BUG", "screen", "/tasks/:id", "platform", "web");
    private static final int MIB = 1 << 20;
    private static final String TOO_LARGE = "그림이 너무 커요. 더 작은 그림을 골라 주세요.", UNREADABLE = "그림을 읽을 수 없어요. PNG나 JPEG 파일을 골라 주세요.";

    @Autowired RecordService records;
    @Autowired DayPolicy days;
    @Autowired FeatureStore store;
    @Autowired AdminService admin;
    @Autowired UserRepository users;
    @Autowired SupportScreenshots screenshots;
    @Autowired UserRoleStore roles;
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
        assertEquals(TOO_LARGE, refusal(noise));
        nothingSaved();
        assertEquals(201, send(BUG, Arrays.copyOf(small, 3 * MIB), small, small).getStatus());
    }

    @Test void rejectsHugeDimensionsBeforeDecoding() throws Exception {
        // 머리말의 크기만 큰 그림이다. 화소를 읽기 전에 거절하므로 오류 문구가 크기 문구다
        for (int[] size : new int[][] {{10001, 1}, {1, 10001}, {5000, 4001}, {Integer.MAX_VALUE, Integer.MAX_VALUE}})
            assertEquals(TOO_LARGE, refusal(headerOnly(size[0], size[1])), Arrays.toString(size));
        var out = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(10000, 2000, BufferedImage.TYPE_BYTE_BINARY), "png", out);
        assertEquals(10000, prepare(out.toByteArray()).get(0).width());
    }

    @Test void limitsTheMemoryADecodedImageNeeds() throws Exception {
        // 펼친 크기는 80 MB까지다. 색 하나에 16비트를 쓰는 그림은 같은 크기라도 두 배가 든다
        assertEquals(TOO_LARGE, refusal(headerOnly(4001, 2500, 16, 6)));
        assertEquals(UNREADABLE, refusal(headerOnly(4000, 2500, 16, 6)));
        assertEquals(UNREADABLE, refusal(headerOnly(5000, 4000, 8, 6)));
        assertEquals(5000, prepare(jpeg(5000, 4000, 0.5f)).get(0).width());
    }

    @Test void takesOnlyJpegsReadInOneScan() throws Exception {
        byte[] plain = jpeg(16, 16, 0.8f), split = jpeg(new BufferedImage(16, 16, BufferedImage.TYPE_INT_RGB), 0.5f, ImageWriteParam.MODE_DEFAULT), many = repeatLastScan(split, 40);
        byte[] table = new byte[65];
        Arrays.fill(table, 1, 65, (byte) 1);
        byte[] tables = join(new byte[] {(byte) 0xFF, (byte) 0xD8}, segment(0xDB, table), new byte[] {(byte) 0xFF, (byte) 0xD9});
        for (byte[] file : List.of(join(tables, many), join(tables, plain), many, split, repeatLastScan(plain, 1), Arrays.copyOf(plain, plain.length - 2))) assertEquals(UNREADABLE, refusal(file));
        assertThrows(IIOException.class, () -> SupportScreenshots.singleScan(repeatLastScan(plain, 1)));
        // 읽는 쪽에는 그림이 끝나는 곳까지만 넘긴다
        assertArrayEquals(plain, SupportScreenshots.singleScan(join(plain, many)));
        // 부가 정보 안의 작은 그림과 그림 끝 뒤의 자료는 상관없고, 저장본에도 남지 않는다
        byte[] thumbnail = segment(0xE1, bytes("Exif\0\0", split));
        for (byte[] file : List.of(plain, join(Arrays.copyOf(plain, 2), thumbnail, Arrays.copyOfRange(plain, 2, plain.length)), join(plain, many)))
            assertArrayEquals(prepare(plain).get(0).content(), prepare(file).get(0).content());
    }

    @Test void readsOnlyThePixelChunksOfAPng() throws Exception {
        var image = new BufferedImage(6, 5, BufferedImage.TYPE_BYTE_INDEXED);
        image.setRGB(1, 1, 0xFFFFFFFF);
        var out = new ByteArrayOutputStream();
        ImageIO.write(image, "png", out);
        byte[] plain = out.toByteArray(), head = Arrays.copyOf(plain, 33), rest = Arrays.copyOfRange(plain, 33, plain.length);
        byte[] extra = join(chunk("zTXt", bytes("a\0\0", new byte[] {1})), chunk("iTXt", new byte[9]), chunk("iCCP", new byte[9]), chunk("tEXt", new byte[9]), chunk("eXIf", new byte[9]), chunk("gAMA", new byte[4]), chunk("acTL", new byte[8]));
        assertArrayEquals(plain, SupportScreenshots.pixelChunks(join(head, extra, rest, extra)));
        assertArrayEquals(prepare(plain).get(0).content(), prepare(join(head, extra, rest, extra)).get(0).content());
        // 화소 청크 사이에 다른 자료가 있어도 화소만 이어 읽는다
        byte[] grid = png(60, 60);
        int size = ByteBuffer.wrap(grid).getInt(33), half = size / 2;
        byte[] split = join(Arrays.copyOf(grid, 33), chunk("IDAT", Arrays.copyOfRange(grid, 41, 41 + half)), extra, chunk("IDAT", Arrays.copyOfRange(grid, 41 + half, 41 + size)), Arrays.copyOfRange(grid, 45 + size, grid.length));
        assertArrayEquals(prepare(grid).get(0).content(), prepare(split).get(0).content());
        // 길이가 파일을 벗어나거나 끝(IEND)이 없으면 받지 않는다
        for (int length : new int[] {Integer.MAX_VALUE, -1, -12, rest.length + 1})
            assertEquals(UNREADABLE, refusal(join(head, ByteBuffer.allocate(8).putInt(length).put("tEXt".getBytes(StandardCharsets.US_ASCII)).array(), rest)));
        assertEquals(UNREADABLE, refusal(Arrays.copyOf(plain, plain.length - 12)));
        // 화소 뒤의 청크도 끝까지 확인한다
        assertEquals(UNREADABLE, refusal(join(Arrays.copyOf(plain, plain.length - 12), chunk("tEXt", new byte[9]))));
    }

    @Test void stopsReadingWhenTheTimeIsUp() throws Exception {
        for (byte[] file : List.of(png(200, 200), jpeg(200, 200, 0.8f))) {
            String type = file[1] == 'P' ? "image/png" : "image/jpeg";
            assertEquals(200, SupportScreenshots.decode(file, type, Duration.ofMinutes(1)).height());
            assertThrows(IIOException.class, () -> SupportScreenshots.decode(file, type, Duration.ZERO));
            // 화소를 읽는 동안에도 줄마다 시간을 본다
            var reader = ImageIO.getImageReadersByMIMEType(type).next();
            try (var input = ImageIO.createImageInputStream(new ByteArrayInputStream(file))) {
                reader.setInput(input, true, true);
                assertThrows(IIOException.class, () -> SupportScreenshots.read(reader, System.nanoTime()));
            } finally { reader.dispose(); }
        }
        // 크기를 읽기 전부터 시간을 본다
        assertThrows(IIOException.class, () -> SupportScreenshots.decode(headerOnly(10001, 1), "image/png", Duration.ZERO));
    }

    @Test void stopsWritingAtTheStoredSize() throws Exception {
        // 파일은 작지만 다시 만들면 5 MiB를 넘는 그림
        byte[] file = growing(1000, 2000);
        assertTrue(file.length < MIB, "올리는 크기는 작다 " + file.length);
        assertEquals(TOO_LARGE, refusal(file));
        var noise = ImageIO.read(new ByteArrayInputStream(noise()));
        for (var image : Map.of("image/png", ImageIO.read(new ByteArrayInputStream(file)), "image/jpeg", noise).entrySet()) {
            var out = new ByteArrayOutputStream();
            assertEquals(TOO_LARGE, assertThrows(ApiException.class, () -> SupportScreenshots.encode(image.getValue(), image.getKey(), out)).getMessage());
            assertTrue(out.size() <= 5 * MIB, image.getKey() + " " + out.size());
        }
    }

    @Test void decodesOneRequestAtATimeAndAsksTheRestToRetry() throws Exception {
        for (int i = 0; i < 19; i++) assertEquals(400, send(BUG, "글자".getBytes(StandardCharsets.UTF_8)).getStatus());
        assertEquals(1, SupportScreenshots.DECODING.availablePermits(), "거절한 뒤에도 자리를 돌려준다");
        SupportScreenshots.DECODING.acquire();
        try {
            assertEquals(503, send(BUG, png(4, 4)).getStatus());
            nothingSaved();
        } finally { SupportScreenshots.DECODING.release(); }
        // 503은 시도 수에 들지 않아 스무 번째로 보낼 수 있다
        assertEquals(201, send(BUG, png(4, 4)).getStatus());
        assertEquals(429, send(BUG, png(4, 4)).getStatus());
        assertEquals(1, SupportScreenshots.DECODING.availablePermits());
    }

    @Test void oneAccountHasOneRequestInProgress() throws Exception {
        byte[] image = png(4, 4);
        var pool = Executors.newFixedThreadPool(2);
        SupportScreenshots.DECODING.acquire();
        try {
            var waiting = new ArrayList<Future<Integer>>();
            for (String account : List.of(member, operator)) waiting.add(pool.submit(() -> { authenticate(account, "USER"); return send(BUG, image).getStatus(); }));
            while (SupportScreenshots.DECODING.getQueueLength() < 2) { assertFalse(waiting.stream().anyMatch(Future::isDone)); Thread.sleep(5); }
            // 자리를 기다리지 않고 바로 답한다
            assertEquals(429, assertTimeoutPreemptively(Duration.ofSeconds(3), () -> { authenticate(member, "USER"); return send(BUG, image).getStatus(); }));
            SupportScreenshots.DECODING.release();
            for (var sent : waiting) assertEquals(201, sent.get());
        } finally {
            pool.shutdownNow();
            if (SupportScreenshots.DECODING.availablePermits() == 0) SupportScreenshots.DECODING.release();
        }
        assertEquals(201, send(BUG, image).getStatus());
        assertEquals(400, send(BUG, "글자".getBytes(StandardCharsets.UTF_8)).getStatus());
        assertEquals(201, send(BUG, image).getStatus());
    }

    @Test void checksTheTicketAndTheLimitBeforeReadingImages() throws Exception {
        byte[] text = "글자".getBytes(StandardCharsets.UTF_8);
        for (int i = 0; i < 3; i++) ticket(3, Instant.now());
        SupportScreenshots.DECODING.acquire();
        try {
            assertEquals(400, send(Map.of("title", " ", "body", "b", "category", "BUG"), text).getStatus());
            assertEquals(400, send(Map.of("title", "t", "body", "b", "category", "BUG", "platform", "tv"), text).getStatus());
            assertEquals(429, send(BUG, text, text).getStatus());
        } finally { SupportScreenshots.DECODING.release(); }
    }

    @Test void countsEveryTryIncludingRefusedOnes() throws Exception {
        byte[] text = "글자".getBytes(StandardCharsets.UTF_8);
        for (int i = 0; i < 20; i++) assertEquals(400, send(BUG, text).getStatus());
        assertEquals(429, send(BUG, png(4, 4)).getStatus());
        // 그림 없는 문의와 다른 계정은 막지 않는다
        assertEquals(201, mvc.perform(post("/api/support/tickets").contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(BUG))).andReturn().getResponse().getStatus());
        screenshots.check(operator, BUG, 1, Instant.now());
        screenshots.check(member, BUG, 1, Instant.now().plus(Duration.ofMinutes(10)));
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

    @Test void twentyTicketsPerDayWithOrWithoutImages() throws Exception {
        var request = post("/api/support/tickets").contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(Map.of("title", "t", "body", "b")));
        var image = prepare(png(4, 4));
        screenshots.create(member, BUG, image, Instant.now());
        for (int i = 0; i < 19; i++) assertEquals(201, mvc.perform(request).andReturn().getResponse().getStatus());
        var refused = mvc.perform(request).andReturn().getResponse();
        assertEquals(429, refused.getStatus());
        assertTrue(refused.getContentAsString(StandardCharsets.UTF_8).contains("문의는 24시간에 20건까지 보낼 수 있어요."));
        // 그림이 있으면 그림을 읽기 전에 알린다
        SupportScreenshots.DECODING.acquire();
        try { assertEquals(429, send(BUG, png(4, 4)).getStatus()); } finally { SupportScreenshots.DECODING.release(); }
        assertEquals(ErrorCode.RATE_LIMITED, assertThrows(ApiException.class, () -> screenshots.create(member, BUG, image, Instant.now())).errorCode());
        assertEquals(20, tickets());
        // 다른 계정의 셈은 따로다
        screenshots.create(operator, BUG, image, Instant.now());
        // 하루가 지난 문의는 세지 않는다. 시각 글자에 소수 자리가 없을 수도 있다
        jdbc.update("UPDATE feature_record SET created_at = ? WHERE record_id = (SELECT MIN(record_id) FROM feature_record WHERE owner_id = ? AND kind = 'TICKET')", Instant.now().minus(Duration.ofDays(1)).minusSeconds(2).truncatedTo(java.time.temporal.ChronoUnit.SECONDS).toString(), member);
        assertEquals(201, mvc.perform(request).andReturn().getResponse().getStatus());
        assertEquals(429, mvc.perform(request).andReturn().getResponse().getStatus());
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

    @Test void ownerRemovesAllImagesOfOwnTicket() throws Exception {
        String id = ticket(3, Instant.now()), other = ticket(1, Instant.now());
        String file = jdbc.queryForObject("SELECT MIN(id) FROM support_screenshot WHERE ticket_id = ?", String.class, id);
        for (int i = 0; i < 2; i++) assertEquals(204, remove(id));
        assertEquals(Map.of(other, 1), screenshots.counts(member, Instant.now()));
        assertEquals(3, jdbc.queryForObject("SELECT COUNT(*) FROM support_screenshot WHERE ticket_id = ? AND content IS NULL", Integer.class, id));
        // 문의는 남고, 지운 그림도 24시간 한도에 든다(지운 3 + 남은 1 + 새 6)
        assertEquals(2, tickets());
        ticket(3, Instant.now());
        ticket(3, Instant.now());
        assertEquals(429, send(BUG, png(4, 4)).getStatus());
        authenticate(operator, "ADMIN");
        assertEquals(404, open(file).getStatus());
        assertEquals(0, adminTicket(id).path("screenshots").size());
        assertEquals(1, adminTicket(other).path("screenshots").size());
    }

    @Test void anotherUsersTicketIs404() throws Exception {
        String id = ticket(1, Instant.now());
        String stranger = account("other@example.test", UserRole.USER);
        authenticate(stranger, "USER");
        assertEquals(404, remove(id));
        assertEquals(404, remove("none"));
        assertEquals(Map.of(id, 1), screenshots.counts(member, Instant.now()));
    }

    @Test void adminListsAndOpensAndLeavesAnAuditRow() throws Exception {
        String id = data(send(BUG, png(40, 30), jpeg(20, 10, 0.8f))).path("id").asString();
        authenticate(operator, "ADMIN");
        var files = adminTicket(id).path("screenshots");
        assertEquals("40x30 20x10", files.path(0).path("width").asInt() + "x" + files.path(0).path("height").asInt() + " " + files.path(1).path("width").asInt() + "x" + files.path(1).path("height").asInt());
        assertEquals(Set.of("id", "width", "height", "sizeBytes", "expiresAt"), Set.copyOf(files.path(0).propertyNames()));
        assertEquals(0, audits());
        for (int i = 0; i < 2; i++) {
            String file = files.path(i).path("id").asString();
            var response = open(file);
            assertEquals(200, response.getStatus());
            assertArrayEquals(content(file), response.getContentAsByteArray());
            assertEquals(files.path(i).path("sizeBytes").asInt(), response.getContentAsByteArray().length);
            assertEquals("no-store", response.getHeader("Cache-Control"));
            assertEquals("nosniff", response.getHeader("X-Content-Type-Options"));
            assertTrue(response.getHeader("Content-Disposition").startsWith("attachment;") && response.getHeader("Content-Disposition").contains("screenshot-" + file + (i == 0 ? ".png" : ".jpg")));
        }
        assertEquals(2, audits());
        var audit = store.all(FeatureStore.SYSTEM, FeatureType.AUDIT).stream().filter(row -> row.get("detail").toString().contains(files.path(0).path("id").asString())).findFirst().orElseThrow();
        assertEquals(id, audit.get("target"));
        assertEquals(operator, audit.get("actor"));
        assertEquals(Map.of("userId", member, "fileId", files.path(0).path("id").asString()), audit.get("detail"));
        assertEquals(404, open("none").getStatus());
        assertEquals(2, audits());
    }

    @Test void membersAndOtherAdminRolesAreForbidden() throws Exception {
        String id = ticket(1, Instant.now());
        String file = jdbc.queryForObject("SELECT id FROM support_screenshot WHERE ticket_id = ?", String.class, id);
        String writer = account("content@example.test", UserRole.ADMIN);
        roles.replace(writer, EnumSet.of(AccountRole.ADMIN_CONTENT), null);
        for (String target : List.of(file, "none")) {
            authenticate(member, "USER");
            assertEquals(403, open(target).getStatus());
            authenticate(writer, "ADMIN");
            assertEquals(403, open(target).getStatus());
        }
        assertEquals(0, audits());
    }

    @Test void expiredImageIsGoneBeforeTheSweep() throws Exception {
        String id = ticket(2, Instant.now());
        String file = jdbc.queryForObject("SELECT MIN(id) FROM support_screenshot WHERE ticket_id = ?", String.class, id);
        expire(file, Instant.now().minusSeconds(1));
        assertEquals(1, data(mvc.perform(get("/api/support/tickets")).andReturn().getResponse()).path("items").path(0).path("screenshotCount").asInt());
        authenticate(operator, "ADMIN");
        assertEquals(1, adminTicket(id).path("screenshots").size());
        assertEquals(404, open(file).getStatus());
        assertEquals(0, audits());
    }

    @Test void answeringShortensAndReopeningRestores() throws Exception {
        Instant sent = Instant.parse("2027-01-01T00:00:00Z"), answered = sent.plus(Duration.ofDays(10));
        String id = ticket(3, sent);
        var ids = jdbc.queryForList("SELECT id FROM support_screenshot WHERE ticket_id = ? ORDER BY created_at", String.class, id);
        for (String status : List.of("OPEN", "IN_PROGRESS", "HOLD")) screenshots.statusChanged(member, id, status, answered);
        assertEquals(sent.plus(Duration.ofDays(180)), expiry(ids.get(0)));
        screenshots.statusChanged(member, id, "ANSWERED", answered);
        assertEquals(answered.plus(Duration.ofDays(90)), expiry(ids.get(0)));
        // 답변을 고쳐도 늦춰지지 않는다
        screenshots.statusChanged(member, id, "ANSWERED", answered.plus(Duration.ofDays(5)));
        assertEquals(answered.plus(Duration.ofDays(90)), expiry(ids.get(0)));
        // 다시 열면 올린 때부터 180일이다. 지웠거나 만료된 그림은 그대로 둔다
        jdbc.update("UPDATE support_screenshot SET content = NULL WHERE id = ?", ids.get(1));
        expire(ids.get(2), answered.plus(Duration.ofDays(6)));
        screenshots.statusChanged(member, id, "IN_PROGRESS", answered.plus(Duration.ofDays(6)));
        assertEquals(sent.plus(Duration.ofDays(180)), expiry(ids.get(0)));
        assertEquals(answered.plus(Duration.ofDays(90)), expiry(ids.get(1)));
        assertEquals(answered.plus(Duration.ofDays(6)), expiry(ids.get(2)));
        // 180일이 먼저 오면 답변해도 그대로다
        screenshots.statusChanged(member, id, "ANSWERED", sent.plus(Duration.ofDays(120)));
        assertEquals(sent.plus(Duration.ofDays(180)), expiry(ids.get(0)));
        assertEquals(List.of(), screenshots.list(operator, id, answered));
    }

    @Test void replyResponseCarriesScreenshots() throws Exception {
        String id = ticket(2, Instant.now());
        authenticate(operator, "ADMIN");
        var row = data(reply(id, 1, "ANSWERED"));
        assertEquals("ANSWERED", row.path("status").asString());
        assertEquals("/tasks/:id", row.path("screen").asString());
        assertEquals(2, row.path("screenshots").size());
        Instant expires = Instant.parse(row.path("screenshots").path(0).path("expiresAt").asString());
        assertTrue(Duration.between(expires, Instant.now().plus(Duration.ofDays(90))).abs().compareTo(Duration.ofMinutes(5)) < 0, "답변하면 90일 뒤에 지운다 " + expires);
        assertFalse(store.get(member, FeatureType.TICKET, id).containsKey("screenshots"), "그림 목록은 문의에 저장하지 않는다");
        // 오래된 version은 아무것도 바꾸지 않는다
        assertEquals(409, reply(id, 1, "OPEN").getStatus());
        assertEquals(expires.toString(), adminTicket(id).path("screenshots").path(0).path("expiresAt").asString());
        Instant reopened = Instant.parse(data(reply(id, 2, "IN_PROGRESS")).path("screenshots").path(0).path("expiresAt").asString());
        assertTrue(reopened.isAfter(Instant.now().plus(Duration.ofDays(179))));
    }

    @Test void sweepClearsExpiredAndDropsOldEmptyRows() throws Exception {
        Instant sent = Instant.parse("2027-01-01T00:00:00Z");
        String live = ticket(1, sent), removed = ticket(1, sent);
        screenshots.remove(member, removed);
        screenshots.sweep(sent.plus(Duration.ofDays(1)).minusSeconds(1));
        assertEquals(2, images());
        assertEquals(Map.of(live, 1), screenshots.counts(member, sent));
        screenshots.sweep(sent.plus(Duration.ofDays(1)));
        assertEquals(1, images());
        screenshots.sweep(sent.plus(Duration.ofDays(180)).minusSeconds(1));
        assertEquals(Map.of(live, 1), screenshots.counts(member, sent));
        // 만료된 지 얼마 안 된 새 그림은 내용만 비운다
        String fresh = ticket(1, sent.plus(Duration.ofDays(180)));
        expire(jdbc.queryForObject("SELECT id FROM support_screenshot WHERE ticket_id = ?", String.class, fresh), sent.plus(Duration.ofDays(180)));
        screenshots.sweep(sent.plus(Duration.ofDays(180)));
        assertEquals(List.of(fresh), jdbc.queryForList("SELECT ticket_id FROM support_screenshot WHERE owner_id = ? AND content IS NULL", String.class, member));
        assertEquals(1, images());
        assertEquals(3, tickets());
    }

    // ---- 도우미 ----

    private String ticket(int images, Instant now) throws Exception { return screenshots.create(member, BUG, Collections.nCopies(images, prepare(png(4, 4)).get(0)), now).get("id").toString(); }
    private int remove(String ticket) throws Exception { return mvc.perform(delete("/api/support/tickets/" + ticket + "/screenshots")).andReturn().getResponse().getStatus(); }
    private MockHttpServletResponse open(String file) throws Exception { return mvc.perform(get("/api/admin/tickets/screenshots/" + file)).andReturn().getResponse(); }
    private MockHttpServletResponse reply(String ticket, int version, String status) throws Exception {
        return mvc.perform(put("/api/admin/tickets/" + ticket).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(Map.of("userId", member, "version", version, "reply", "확인했어요", "status", status)))).andReturn().getResponse();
    }
    private JsonNode adminTicket(String id) throws Exception {
        for (var row : data(mvc.perform(get("/api/admin/tickets")).andReturn().getResponse())) if (row.path("id").asString().equals(id)) return row;
        throw new AssertionError("관리자 목록에 없다 " + id);
    }
    /** 이 회원의 그림을 연 기록. 시험들이 DB를 함께 쓴다. */
    private long audits() { return store.all(FeatureStore.SYSTEM, FeatureType.AUDIT).stream().filter(row -> "TICKET_SCREENSHOT_VIEW".equals(row.get("action")) && ((Map<?, ?>) row.get("detail")).get("userId").equals(member)).count(); }
    private Instant expiry(String file) { return jdbc.queryForObject("SELECT expires_at FROM support_screenshot WHERE id = ?", LocalDateTime.class, file).toInstant(ZoneOffset.UTC).truncatedTo(ChronoUnit.SECONDS); }
    private void expire(String file, Instant at) { jdbc.update("UPDATE support_screenshot SET expires_at = ? WHERE id = ?", LocalDateTime.ofInstant(at, ZoneOffset.UTC), file); }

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

    private static String refusal(byte[] file) { return assertThrows(ApiException.class, () -> prepare(file)).getMessage(); }

    private static byte[] join(byte[]... parts) {
        var all = new ByteArrayOutputStream();
        for (byte[] part : parts) all.writeBytes(part);
        return all.toByteArray();
    }
    /** 마지막 스캔을 times번 더 넣는다. 읽는 결과는 같다. */
    private static byte[] repeatLastScan(byte[] jpeg, int times) {
        int start = jpeg.length - 2;
        while ((jpeg[start] & 0xFF) != 0xFF || (jpeg[start + 1] & 0xFF) != 0xDA) start--;
        int length = jpeg.length - 2 - start;
        var all = ByteBuffer.allocate(jpeg.length + length * times).put(jpeg, 0, jpeg.length - 2);
        for (int i = 0; i < times; i++) all.put(jpeg, start, length);
        return all.put(jpeg, jpeg.length - 2, 2).array();
    }
    private static byte[] write(String format, int width, int height) throws Exception {
        var out = new ByteArrayOutputStream();
        assertTrue(ImageIO.write(new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB), format, out));
        return out.toByteArray();
    }
    private static byte[] png(int width, int height) throws Exception { return write("png", width, height); }
    private static byte[] jpeg(int width, int height, float quality) throws Exception { return jpeg(new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB), quality); }
    private static byte[] jpeg(BufferedImage image, float quality) throws Exception { return jpeg(image, quality, ImageWriteParam.MODE_DISABLED); }
    private static byte[] jpeg(BufferedImage image, float quality, int progressive) throws Exception {
        var out = new ByteArrayOutputStream();
        var writer = ImageIO.getImageWritersByFormatName("jpeg").next();
        var param = writer.getDefaultWriteParam();
        param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
        param.setCompressionQuality(quality);
        param.setProgressiveMode(progressive);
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
    /** 줄마다 윗줄과의 차이가 같아 작게 압축되지만, 펼친 줄은 서로 다른 PNG. */
    private static byte[] growing(int width, int height) throws Exception {
        byte[] line = new byte[width * 4 + 1];
        new Random(1).nextBytes(line);
        line[0] = 2;
        var packed = new ByteArrayOutputStream();
        try (var deflate = new DeflaterOutputStream(packed)) { for (int y = 0; y < height; y++) deflate.write(line); }
        byte[] empty = headerOnly(width, height, 8, 6);
        return join(Arrays.copyOf(empty, 33), chunk("IDAT", packed.toByteArray()), chunk("IEND", new byte[0]));
    }
    private static byte[] headerOnly(int width, int height) { return headerOnly(width, height, 8, 2); }
    private static byte[] headerOnly(int width, int height, int depth, int color) {
        byte[] signature = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A};
        byte[] header = chunk("IHDR", ByteBuffer.allocate(13).putInt(width).putInt(height).put((byte) depth).put((byte) color).put(new byte[3]).array());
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
