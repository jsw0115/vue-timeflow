// 포트폴리오 항목 첨부가 내용으로 형식을 가리고 크기·개수·소유를 지키는지 검증한다(PR-26 ②).
package kr.timebar.diary.feature;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import kr.timebar.diary.common.ApiExceptionHandler;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.security.AuthUserPrincipal;
import kr.timebar.diary.work.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import java.nio.charset.StandardCharsets;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringJUnitConfig(FeatureTestConfig.class)
class PortfolioAttachmentTest {
    private static final int MIB5 = 5 * 1024 * 1024;
    private static final String BASE = "/api/work/portfolio-attachments";
    // 400 사유를 가르는 문구(서비스와 같은 글자). 사유가 바뀌면 시험이 알아챈다
    private static final String SIZE_MSG = "파일은 1바이트~5 MiB까지 올릴 수 있어요.", FORMAT_MSG = "PDF·PNG·JPEG·WebP 파일만 올릴 수 있어요.",
            MISMATCH_MSG = "파일 이름의 확장자와 내용의 형식이 달라요.", NAME_MSG = "파일 이름은 1~200자로 써 주세요. 점만으로 된 이름은 쓸 수 없어요.";
    @Autowired WorkService work;
    @Autowired PortfolioAttachmentService attachments;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper mapper;
    MockMvc mvc;
    private final String owner = UlidGenerator.newUlid();
    private final String other = UlidGenerator.newUlid();
    private String a, b, c;

    @BeforeEach void setup() {
        mvc = MockMvcBuilders.standaloneSetup(new PortfolioAttachmentController(attachments)).setControllerAdvice(new ApiExceptionHandler()).build();
        a = item(owner);
        b = item(owner);
        c = item(other);
        as(owner);
    }

    @AfterEach void clear() {
        // 큰 파일을 메모리 DB에 쌓아 두지 않는다
        jdbc.update("DELETE FROM portfolio_attachment");
        SecurityContextHolder.clearContext();
    }

    @Test void uploadsAndDownloadsTheSameBytes() throws Exception {
        record Sample(String name, byte[] bytes, String type) {}
        for (var sample : List.of(new Sample("보고서.pdf", pdf(300), "application/pdf"), new Sample("shot.PNG", png(300), "image/png"),
                new Sample("photo.jpg", jpeg(300), "image/jpeg"), new Sample("photo.jpeg", jpeg(40), "image/jpeg"), new Sample("pic.webp", webp(300), "image/webp"))) {
            // 요청의 Content-Type은 믿지 않으므로 어떤 값을 보내도 내용으로 정한 형식이 나온다
            var created = upload(a, sample.name, "text/plain", sample.bytes).andExpect(status().isCreated())
                    .andExpect(jsonPath("$.data.mediaType").value(sample.type)).andExpect(jsonPath("$.data.itemId").value(a))
                    .andExpect(jsonPath("$.data.name").value(sample.name)).andExpect(jsonPath("$.data.sizeBytes").value(sample.bytes.length))
                    .andExpect(jsonPath("$.data.shared").value(false)).andExpect(jsonPath("$.data.createdAt").isNotEmpty())
                    .andExpect(jsonPath("$.data.content").doesNotExist()).andExpect(jsonPath("$.data.ownerId").doesNotExist()).andExpect(jsonPath("$.data.sha256").doesNotExist());
            String id = body(created).path("data").path("id").asText();
            var response = mvc.perform(get(BASE + "/" + id + "/download")).andExpect(status().isOk())
                    .andExpect(content().bytes(sample.bytes))
                    .andExpect(header().string("Content-Type", "application/octet-stream"))
                    .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                    .andExpect(header().string("Content-Security-Policy", "default-src 'none'; sandbox"))
                    .andExpect(header().string("Cache-Control", "no-store")).andReturn().getResponse();
            String disposition = response.getHeader("Content-Disposition");
            assertTrue(disposition.startsWith("attachment"), disposition);
            assertTrue(disposition.contains("filename*=UTF-8''"), disposition);
        }
        mvc.perform(get(BASE).param("itemId", a)).andExpect(jsonPath("$.data.length()").value(5));
    }

    @Test void rejectsSpoofedFiles() throws Exception {
        byte[] exe = pad(new byte[] {'M', 'Z', (byte) 0x90, 0}, 200);
        // [이름, 요청 Content-Type, 내용, 기대하는 400 문구]
        List<Object[]> spoofed = List.of(
                new Object[] {"x.pdf", "application/pdf", png(100), MISMATCH_MSG},
                new Object[] {"x.png", "image/png", pdf(100), MISMATCH_MSG},
                new Object[] {"x.webp", "image/webp", jpeg(100), MISMATCH_MSG},
                new Object[] {"x.png", "image/png", "<html><script>alert(1)</script></html>".getBytes(StandardCharsets.UTF_8), FORMAT_MSG},
                new Object[] {"x.png", "image/png", "<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>".getBytes(StandardCharsets.UTF_8), FORMAT_MSG},
                new Object[] {"x.pdf", "application/pdf", exe, FORMAT_MSG},
                new Object[] {"noextension", "application/pdf", pdf(100), FORMAT_MSG},
                new Object[] {"x.svg", "image/svg+xml", "<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>".getBytes(StandardCharsets.UTF_8), FORMAT_MSG},
                new Object[] {"x.html", "text/html", "<html></html>".getBytes(StandardCharsets.UTF_8), FORMAT_MSG},
                new Object[] {"x.webp", "image/webp", pad("RIFF".getBytes(StandardCharsets.US_ASCII), 100), FORMAT_MSG},
                new Object[] {"x.pdf", "application/pdf", new byte[] {'%', 'P', 'D'}, FORMAT_MSG});
        for (var sample : spoofed) {
            upload(a, (String) sample[0], (String) sample[1], (byte[]) sample[2]).andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value((String) sample[3]));
            mvc.perform(get(BASE).param("itemId", a)).andExpect(jsonPath("$.data.length()").value(0));
        }
        mvc.perform(get(BASE)).andExpect(jsonPath("$.data.length()").value(0));
        // 내용과 확장자가 맞으면 요청 Content-Type이 틀려도 내용으로 정한다
        upload(a, "real.png", "application/pdf", png(100)).andExpect(status().isCreated()).andExpect(jsonPath("$.data.mediaType").value("image/png"));
    }

    @Test void enforcesSizeLimits() throws Exception {
        upload(a, "empty.pdf", "application/pdf", new byte[0]).andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value(SIZE_MSG));
        upload(a, "limit.pdf", "application/pdf", pdf(MIB5)).andExpect(status().isCreated()).andExpect(jsonPath("$.data.sizeBytes").value(MIB5));
        upload(a, "over.pdf", "application/pdf", pdf(MIB5 + 1)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value(SIZE_MSG));
        mvc.perform(get(BASE).param("itemId", a)).andExpect(jsonPath("$.data.length()").value(1));
    }

    @Test void cleansFileNames() throws Exception {
        upload(a, "../../a.pdf", "application/pdf", pdf(50)).andExpect(status().isCreated()).andExpect(jsonPath("$.data.name").value(".._.._a.pdf"));
        upload(a, "a\\b.pdf", "application/pdf", pdf(50)).andExpect(status().isCreated()).andExpect(jsonPath("$.data.name").value("a_b.pdf"));
        upload(a, "a\u0001b\r\nc\u007f.pdf", "application/pdf", pdf(50)).andExpect(status().isCreated()).andExpect(jsonPath("$.data.name").value("a_b__c_.pdf"));
        upload(a, "n".repeat(196) + ".pdf", "application/pdf", pdf(50)).andExpect(status().isCreated());
        // 제어 문자·서식 문자(오른쪽→왼쪽 덮어쓰기 U+202E, 줄 구분 U+2028·2029)는 _로 바뀐다
        upload(b, "photo\u202Egnp.pdf", "application/pdf", pdf(50)).andExpect(status().isCreated()).andExpect(jsonPath("$.data.name").value("photo_gnp.pdf"));
        upload(b, "a\u2028b\u2029c.pdf", "application/pdf", pdf(50)).andExpect(status().isCreated()).andExpect(jsonPath("$.data.name").value("a_b_c.pdf"));
        for (String bad : List.of("n".repeat(197) + ".pdf", "...", ".", "", "   "))
            upload(b, bad, "application/pdf", pdf(50)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value(NAME_MSG));
        // 줄바꿈만 있는 이름은 "__"로 바뀌어 이름 검사를 지나고, 확장자가 없어 형식 검사에서 막힌다
        upload(b, "\r\n", "application/pdf", pdf(50)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value(FORMAT_MSG));
        // 거부된 이름은 저장되지 않아 b에는 위에서 올린 두 개만 있다
        mvc.perform(get(BASE).param("itemId", b)).andExpect(jsonPath("$.data.length()").value(2));
    }

    @Test void limitsFivePerItemAndFiftyMiBPerAccount() throws Exception {
        for (int index = 0; index < 5; index++) upload(a, "f" + index + ".pdf", "application/pdf", pdf(100)).andExpect(status().isCreated());
        upload(a, "f5.pdf", "application/pdf", pdf(100)).andExpect(status().isConflict()).andExpect(jsonPath("$.message").value("항목마다 파일을 5개까지 붙일 수 있어요. 쓰지 않는 파일을 먼저 지워 주세요."));
        upload(b, "other-item.pdf", "application/pdf", pdf(100)).andExpect(status().isCreated());
        // 다른 계정의 개수·용량은 세지 않는다
        upload(c, "x.pdf", "application/pdf", pdf(100), other).andExpect(status().isCreated());
        as(owner);
        mvc.perform(get(BASE).param("itemId", a)).andExpect(jsonPath("$.data.length()").value(5));

        // 합계: 5 MiB 파일 10개는 들어가고 11번째는 막힌다(항목 두 개에 나누어 담는다)
        jdbc.update("DELETE FROM portfolio_attachment");
        String d = item(owner);
        for (int index = 0; index < 5; index++) upload(a, "big-a" + index + ".pdf", "application/pdf", pdf(MIB5)).andExpect(status().isCreated());
        for (int index = 0; index < 5; index++) upload(b, "big-b" + index + ".pdf", "application/pdf", pdf(MIB5)).andExpect(status().isCreated());
        upload(d, "eleventh.pdf", "application/pdf", pdf(MIB5)).andExpect(status().isConflict()).andExpect(jsonPath("$.message").value("첨부 파일은 합계 50 MiB까지예요. 쓰지 않는 파일을 먼저 지워 주세요."));
        upload(d, "tiny.pdf", "application/pdf", pdf(10)).andExpect(status().isConflict());
        mvc.perform(get(BASE).param("itemId", d)).andExpect(jsonPath("$.data.length()").value(0));
    }

    @Test void otherAccountCannotUseFiles() throws Exception {
        String id = body(upload(a, "mine.pdf", "application/pdf", pdf(100)).andExpect(status().isCreated())).path("data").path("id").asText();
        as(other);
        upload(a, "intruder.pdf", "application/pdf", pdf(100), other).andExpect(status().isNotFound());
        upload("no-such-item", "x.pdf", "application/pdf", pdf(100), other).andExpect(status().isNotFound());
        mvc.perform(get(BASE)).andExpect(jsonPath("$.data.length()").value(0));
        mvc.perform(get(BASE).param("itemId", a)).andExpect(jsonPath("$.data.length()").value(0));
        mvc.perform(get(BASE + "/" + id + "/download")).andExpect(status().isNotFound());
        mvc.perform(put(BASE + "/" + id).contentType(MediaType.APPLICATION_JSON).content("{\"shared\":true}")).andExpect(status().isNotFound());
        mvc.perform(delete(BASE + "/" + id)).andExpect(status().isNotFound());
        as(owner);
        upload("no-such-item", "x.pdf", "application/pdf", pdf(100)).andExpect(status().isNotFound());
        mvc.perform(get(BASE)).andExpect(jsonPath("$.data.length()").value(1)).andExpect(jsonPath("$.data[0].shared").value(false));
        mvc.perform(get(BASE + "/" + id + "/download")).andExpect(status().isOk());
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM portfolio_attachment", Integer.class));
    }

    @Test void togglesShared() throws Exception {
        String id = body(upload(a, "doc.pdf", "application/pdf", pdf(100)).andExpect(status().isCreated())).path("data").path("id").asText();
        putJson(id, "{\"shared\":true}").andExpect(status().isOk()).andExpect(jsonPath("$.data.shared").value(true)).andExpect(jsonPath("$.data.id").value(id));
        mvc.perform(get(BASE).param("itemId", a)).andExpect(jsonPath("$.data[0].shared").value(true));
        for (String bad : List.of("{\"shared\":true,\"name\":\"x\"}", "{\"name\":\"x\"}", "{}", "{\"shared\":\"true\"}", "{\"shared\":1}", "{\"shared\":null}"))
            putJson(id, bad).andExpect(status().isBadRequest());
        mvc.perform(get(BASE).param("itemId", a)).andExpect(jsonPath("$.data[0].shared").value(true));
        putJson(id, "{\"shared\":false}").andExpect(status().isOk()).andExpect(jsonPath("$.data.shared").value(false));
    }

    @Test void deletingItemDeletesItsFiles() throws Exception {
        upload(a, "a1.pdf", "application/pdf", pdf(100)).andExpect(status().isCreated());
        upload(a, "a2.pdf", "application/pdf", pdf(100)).andExpect(status().isCreated());
        upload(b, "b1.pdf", "application/pdf", pdf(100)).andExpect(status().isCreated());
        upload(c, "c1.pdf", "application/pdf", pdf(100), other).andExpect(status().isCreated());
        work.delete(owner, FeatureType.PORTFOLIO, a, 1);
        assertEquals(0, count(a));
        assertEquals(1, count(b));
        assertEquals(1, count(c));
        as(owner);
        mvc.perform(get(BASE)).andExpect(jsonPath("$.data.length()").value(1)).andExpect(jsonPath("$.data[0].itemId").value(b));
    }

    @Test void deleteRemovesFile() throws Exception {
        String id = body(upload(a, "doc.pdf", "application/pdf", pdf(100)).andExpect(status().isCreated())).path("data").path("id").asText();
        mvc.perform(delete(BASE + "/" + id)).andExpect(status().isNoContent());
        mvc.perform(get(BASE + "/" + id + "/download")).andExpect(status().isNotFound());
        mvc.perform(delete(BASE + "/" + id)).andExpect(status().isNotFound());
        assertEquals(0, count(a));
    }

    /** 공개 링크 쪽(Task 2)이 쓰는 조회: 켠 파일만, 링크의 항목·소유자 안에서만 나온다. */
    @Test void publicLookupsServeOnlySharedFilesOfAllowedItemsAndOwner() throws Exception {
        String shared = id(upload(a, "open.pdf", "application/pdf", pdf(100)));
        String hidden = id(upload(a, "closed.pdf", "application/pdf", pdf(100)));
        String elsewhere = id(upload(b, "other-item.pdf", "application/pdf", pdf(100)));
        putJson(shared, "{\"shared\":true}").andExpect(status().isOk());
        putJson(elsewhere, "{\"shared\":true}").andExpect(status().isOk());

        var listed = attachments.publicMeta(owner, List.of(a, c));
        assertEquals(Set.of(a), listed.keySet());
        assertEquals(1, listed.get(a).size());
        assertEquals(shared, listed.get(a).get(0).get("id"));
        assertEquals(Set.of("id", "name", "mediaType", "sizeBytes"), listed.get(a).get(0).keySet());
        assertTrue(attachments.publicMeta(owner, List.of()).isEmpty());
        assertTrue(attachments.publicMeta(other, List.of(a)).isEmpty());

        assertEquals("open.pdf", attachments.publicDownload(owner, List.of(a), shared).orElseThrow().name());
        assertArrayEquals(pdf(100), attachments.publicDownload(owner, List.of(a), shared).orElseThrow().content());
        assertTrue(attachments.publicDownload(owner, List.of(a), hidden).isEmpty());
        assertTrue(attachments.publicDownload(owner, List.of(a), elsewhere).isEmpty());
        assertTrue(attachments.publicDownload(other, List.of(a), shared).isEmpty());
        assertTrue(attachments.publicDownload(owner, List.of(), shared).isEmpty());
    }

    private String item(String user) {
        return work.create(user, FeatureType.PORTFOLIO, Map.of("title", "항목", "kind", "project")).get("id").toString();
    }

    private int count(String itemId) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM portfolio_attachment WHERE portfolio_id=?", Integer.class, itemId);
    }

    private String id(ResultActions created) throws Exception { return body(created.andExpect(status().isCreated())).path("data").path("id").asText(); }

    private ResultActions upload(String itemId, String name, String contentType, byte[] bytes) throws Exception { return upload(itemId, name, contentType, bytes, owner); }

    private ResultActions upload(String itemId, String name, String contentType, byte[] bytes, String user) throws Exception {
        as(user);
        return mvc.perform(multipart(BASE).file(new MockMultipartFile("file", name, contentType, bytes)).param("itemId", itemId));
    }

    private ResultActions putJson(String id, String json) throws Exception { return mvc.perform(put(BASE + "/" + id).contentType(MediaType.APPLICATION_JSON).content(json)); }

    private JsonNode body(ResultActions actions) throws Exception { return mapper.readTree(actions.andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8)); }

    private void as(String user) {
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(new AuthUserPrincipal(user, "test@example.test", "USER"), null, List.of()));
    }

    private static byte[] pdf(int size) { return pad("%PDF-1.4\n".getBytes(StandardCharsets.US_ASCII), size); }
    private static byte[] png(int size) { return pad(new byte[] {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A}, size); }
    private static byte[] jpeg(int size) { return pad(new byte[] {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0}, size); }
    private static byte[] webp(int size) {
        byte[] head = new byte[12];
        System.arraycopy("RIFF".getBytes(StandardCharsets.US_ASCII), 0, head, 0, 4);
        System.arraycopy("WEBP".getBytes(StandardCharsets.US_ASCII), 0, head, 8, 4);
        return pad(head, size);
    }
    private static byte[] pad(byte[] head, int size) {
        byte[] bytes = new byte[Math.max(size, head.length)];
        System.arraycopy(head, 0, bytes, 0, head.length);
        for (int index = head.length; index < bytes.length; index++) bytes[index] = (byte) (index % 251);
        return bytes;
    }
}
