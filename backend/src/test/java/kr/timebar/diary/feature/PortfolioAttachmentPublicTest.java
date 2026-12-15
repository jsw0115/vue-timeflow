// 공개 링크가 공개로 켠 첨부만 목록·내려받기로 내보내고, 비밀번호 링크는 열기와 같은 횟수 규칙을 따르는지 검증한다(PR-26 ②).
package kr.timebar.diary.feature;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import kr.timebar.diary.auth.*;
import kr.timebar.diary.common.ApiExceptionHandler;
import kr.timebar.diary.common.TokenHashSupporter;
import kr.timebar.diary.security.AuthUserPrincipal;
import kr.timebar.diary.work.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringJUnitConfig(FeatureTestConfig.class)
class PortfolioAttachmentPublicTest {
    private static final String LINKS = "/api/work/portfolio-links", PUBLIC = "/api/public/portfolios/";
    @Autowired WorkService work;
    @Autowired PortfolioAttachmentService attachments;
    @Autowired FeatureStore store;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder encoder;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper mapper;
    MockMvc mvc;
    private String owner, other, a, b, c;

    @BeforeEach void setup() {
        var user = new UserEntity("pub-owner@example.test", "작성자", "hash", UserRole.USER, UserStatus.ACTIVE);
        owner = user.getId(); when(users.findById(owner)).thenReturn(Optional.of(user));
        var second = new UserEntity("pub-other@example.test", "다른 사람", "hash", UserRole.USER, UserStatus.ACTIVE);
        other = second.getId(); when(users.findById(other)).thenReturn(Optional.of(second));
        mvc = MockMvcBuilders.standaloneSetup(new PortfolioLinkController(store, users, encoder, attachments)).setControllerAdvice(new ApiExceptionHandler()).build();
        a = item(owner); b = item(owner); c = item(other);
    }

    @AfterEach void clear() {
        jdbc.update("DELETE FROM portfolio_attachment");
        SecurityContextHolder.clearContext();
    }

    @Test void publicResponseListsOnlySharedFiles() throws Exception {
        var shared = attachments.upload(owner, a, "보고서.pdf", pdf(300)).get("id").toString();
        attachments.upload(owner, a, "비공개.png", png(200));
        attachments.setShared(owner, shared, true);
        String token = link(List.of(a, b), null);
        var items = json(mvc.perform(get(PUBLIC + token)).andExpect(status().isOk())).path("data").path("items");
        var files = items.get(0).path("attachments");
        assertEquals(1, files.size());
        assertEquals(Set.of("id", "name", "mediaType", "sizeBytes"), fieldNames(files.get(0)));
        assertEquals(shared, files.get(0).path("id").asText());
        assertEquals("보고서.pdf", files.get(0).path("name").asText());
        assertEquals("application/pdf", files.get(0).path("mediaType").asText());
        assertEquals(300, files.get(0).path("sizeBytes").asInt());
        // 파일 없는 항목은 이 작업 전과 같은 키(공개 필드)뿐이다
        assertEquals(Set.of("title", "kind"), fieldNames(items.get(1)));
        assertFalse(items.get(1).has("attachments"));
        String raw = items.toString();
        for (String leaked : List.of("owner_id", "ownerId", "portfolio_id", "portfolioId", "sha256", "content", "shared")) assertFalse(raw.contains("\"" + leaked + "\""), leaked);
    }

    @Test void publicDownloadSendsSharedFileWithSafeHeaders() throws Exception {
        byte[] bytes = pdf(400);
        String id = attachments.upload(owner, a, "보고서.pdf", bytes).get("id").toString();
        attachments.setShared(owner, id, true);
        String token = link(List.of(a), null);
        var response = mvc.perform(get(PUBLIC + token + "/attachments/" + id)).andExpect(status().isOk()).andExpect(content().bytes(bytes))
                .andExpect(header().string("Content-Type", "application/octet-stream")).andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string("Content-Security-Policy", "default-src 'none'; sandbox")).andExpect(header().string("Cache-Control", "no-store")).andReturn().getResponse();
        String disposition = response.getHeader("Content-Disposition");
        assertTrue(disposition.startsWith("attachment") && disposition.contains("filename*=UTF-8''"), disposition);
    }

    @Test void publicDownloadRefusesEverythingElse() throws Exception {
        String off = attachments.upload(owner, a, "off.pdf", pdf(100)).get("id").toString();
        String outside = share(attachments.upload(owner, b, "outside.pdf", pdf(100)).get("id").toString());
        String foreign = attachments.upload(other, c, "foreign.pdf", pdf(100)).get("id").toString();
        attachments.setShared(other, foreign, true);
        String ok = share(attachments.upload(owner, a, "ok.pdf", pdf(100)).get("id").toString());
        String token = link(List.of(a), null);
        mvc.perform(get(PUBLIC + token + "/attachments/" + ok)).andExpect(status().isOk());
        for (String id : List.of(off, outside, foreign, "01ARZ3NDEKTSV4RRFFQ69G5FAV")) sameNotFound(PUBLIC + token + "/attachments/" + id);
        // 다른 사람 파일 ID를 내 링크의 항목에 끼워도 소유자 조건으로 막힌다
        String sneaky = link(List.of(a), null);
        jdbc.update("UPDATE portfolio_attachment SET portfolio_id=? WHERE id=?", a, foreign);
        sameNotFound(PUBLIC + sneaky + "/attachments/" + foreign);
        jdbc.update("UPDATE portfolio_attachment SET portfolio_id=? WHERE id=?", c, foreign);
        // 형식 틀린 토큰
        sameNotFound(PUBLIC + "short/attachments/" + ok);
        sameNotFound(PUBLIC + "A".repeat(43) + "/attachments/" + ok);
        // 만료 링크
        String expired = expiredLink(List.of(a));
        sameNotFound(PUBLIC + expired + "/attachments/" + ok);
        // 비활성 계정
        var suspended = new UserEntity("pub-off@example.test", "정지", "hash", UserRole.USER, UserStatus.SUSPENDED);
        when(users.findById(suspended.getId())).thenReturn(Optional.of(suspended));
        String off2 = item(suspended.getId());
        String offFile = attachments.upload(suspended.getId(), off2, "x.pdf", pdf(100)).get("id").toString();
        attachments.setShared(suspended.getId(), offFile, true);
        String suspendedToken = rawLink(suspended.getId(), List.of(off2), Instant.now().plus(Duration.ofDays(1)));
        sameNotFound(PUBLIC + suspendedToken + "/attachments/" + offFile);
        // 닫은(삭제한) 링크
        String closedId = TokenHashSupporter.sha256Hex(token);
        store.delete(FeatureStore.SYSTEM, FeatureType.PORTFOLIO_LINK, closedId, 1);
        sameNotFound(PUBLIC + token + "/attachments/" + ok);
    }

    @Test void togglingOffTakesEffectImmediately() throws Exception {
        String id = attachments.upload(owner, a, "토글.pdf", pdf(100)).get("id").toString();
        String token = link(List.of(a), null);
        assertFalse(json(mvc.perform(get(PUBLIC + token))).path("data").path("items").get(0).has("attachments"));
        attachments.setShared(owner, id, true);
        assertEquals(1, json(mvc.perform(get(PUBLIC + token))).path("data").path("items").get(0).path("attachments").size());
        mvc.perform(get(PUBLIC + token + "/attachments/" + id)).andExpect(status().isOk());
        attachments.setShared(owner, id, false);
        assertFalse(json(mvc.perform(get(PUBLIC + token))).path("data").path("items").get(0).has("attachments"));
        mvc.perform(get(PUBLIC + token + "/attachments/" + id)).andExpect(status().isNotFound());
        // 항목을 지우면 파일도 사라지고, 링크의 낡은 itemId는 아무것도 내보내지 않는다
        attachments.setShared(owner, id, true);
        work.delete(owner, FeatureType.PORTFOLIO, a, 1);
        assertEquals(0, json(mvc.perform(get(PUBLIC + token))).path("data").path("items").size());
        mvc.perform(get(PUBLIC + token + "/attachments/" + id)).andExpect(status().isNotFound());
    }

    @Test void staleItemIdInLinkLeaksNothing() throws Exception {
        String token = link(List.of(a, b), null);
        // 항목 b가 지워졌는데 파일 행이 남은 경우(예: 지우기 도중 실패)를 만든다
        work.delete(owner, FeatureType.PORTFOLIO, b, 1);
        String orphan = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
        jdbc.update("INSERT INTO portfolio_attachment(id,owner_id,portfolio_id,name,media_type,size_bytes,sha256,content,shared,created_at) VALUES (?,?,?,?,?,?,?,?,1,?)",
                orphan, owner, b, "orphan.pdf", "application/pdf", 10, "0".repeat(64), pdf(10), Instant.now().toString());
        var items = json(mvc.perform(get(PUBLIC + token))).path("data").path("items");
        assertEquals(1, items.size());
        assertFalse(items.toString().contains("orphan"));
        mvc.perform(get(PUBLIC + token + "/attachments/" + orphan)).andExpect(status().isNotFound());
    }

    @Test void passwordLinkRequiresPostWithPassword() throws Exception {
        byte[] bytes = pdf(150);
        String id = share(attachments.upload(owner, a, "비밀.pdf", bytes).get("id").toString());
        String token = link(List.of(a), "secret-1");
        String url = PUBLIC + token + "/attachments/" + id;
        // 열기 전 목록은 항목도 첨부도 없다
        var closed = json(mvc.perform(get(PUBLIC + token)).andExpect(status().isOk())).path("data");
        assertEquals(0, closed.path("items").size());
        assertFalse(closed.toString().contains("attachments"));
        mvc.perform(get(url)).andExpect(status().isNotFound());
        mvc.perform(post(url).contentType(MediaType.APPLICATION_JSON).content("{\"password\":\"wrong\"}")).andExpect(status().isUnauthorized());
        mvc.perform(post(url).contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isUnauthorized());
        assertEquals(2, failed(token));
        mvc.perform(post(url).contentType(MediaType.APPLICATION_JSON).content("{\"password\":\"secret-1\"}")).andExpect(status().isOk()).andExpect(content().bytes(bytes))
                .andExpect(header().string("X-Content-Type-Options", "nosniff")).andExpect(header().string("Content-Security-Policy", "default-src 'none'; sandbox"));
        // unlock 응답에는 켠 첨부가 함께 나온다
        var unlocked = json(mvc.perform(post(PUBLIC + token + "/unlock").contentType(MediaType.APPLICATION_JSON).content("{\"password\":\"secret-1\"}")).andExpect(status().isOk())).path("data");
        assertEquals(id, unlocked.path("items").get(0).path("attachments").get(0).path("id").asText());
        // unlock과 내려받기가 같은 횟수에 쌓여 열 번째 틀림에서 잠긴다
        mvc.perform(post(PUBLIC + token + "/unlock").contentType(MediaType.APPLICATION_JSON).content("{\"password\":\"nope\"}")).andExpect(status().isUnauthorized());
        assertEquals(3, failed(token));
        for (int i = 3; i < 9; i++) mvc.perform(post(url).contentType(MediaType.APPLICATION_JSON).content("{\"password\":\"nope\"}")).andExpect(status().isUnauthorized());
        assertEquals(9, failed(token));
        mvc.perform(post(url).contentType(MediaType.APPLICATION_JSON).content("{\"password\":\"nope\"}")).andExpect(status().isUnauthorized());
        assertEquals(PortfolioLinkController.MAX_FAILED, failed(token));
        mvc.perform(post(url).contentType(MediaType.APPLICATION_JSON).content("{\"password\":\"secret-1\"}")).andExpect(status().isForbidden());
        mvc.perform(post(PUBLIC + token + "/unlock").contentType(MediaType.APPLICATION_JSON).content("{\"password\":\"secret-1\"}")).andExpect(status().isForbidden());
    }

    @Test void passwordLinkPostWithoutBodyIsUnauthorizedAndCounted() throws Exception {
        String id = share(attachments.upload(owner, a, "비밀.pdf", pdf(150)).get("id").toString());
        String token = link(List.of(a), "secret-1");
        mvc.perform(post(PUBLIC + token + "/attachments/" + id)).andExpect(status().isUnauthorized());
        assertEquals(1, failed(token));
    }

    @Test void postOnLinkWithoutPasswordNeedsNoPassword() throws Exception {
        byte[] bytes = png(120);
        String id = share(attachments.upload(owner, a, "그림.png", bytes).get("id").toString());
        String token = link(List.of(a), null);
        mvc.perform(post(PUBLIC + token + "/attachments/" + id).contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isOk()).andExpect(content().bytes(bytes));
        mvc.perform(post(PUBLIC + token + "/attachments/" + id)).andExpect(status().isOk());
    }

    @Test void publicFieldsUnchanged() {
        assertEquals(List.of("title", "kind", "body", "role", "stack", "problem", "process", "outcome", "contribution", "links"), PortfolioLinkController.PUBLIC_FIELDS);
    }

    private String reference404;

    /** 거절은 이유와 상관없이 같은 404여야 하므로 상태뿐 아니라 본문도 처음 본 404와 같아야 한다(이유가 새면 안 된다). */
    private void sameNotFound(String url) throws Exception {
        String body = mvc.perform(get(url)).andExpect(status().isNotFound()).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        if (reference404 == null) { reference404 = body; assertFalse(body.isBlank(), "404 본문이 비어 있으면 비교가 의미 없다"); }
        assertEquals(reference404, body, url);
    }

    private String share(String id) { attachments.setShared(owner, id, true); return id; }

    private int failed(String token) {
        return ((Number) store.get(FeatureStore.SYSTEM, FeatureType.PORTFOLIO_LINK, TokenHashSupporter.sha256Hex(token)).get("failedAttempts")).intValue();
    }

    private String item(String user) { return work.create(user, FeatureType.PORTFOLIO, Map.of("title", "항목", "kind", "project")).get("id").toString(); }

    /** 로그인한 소유자로 링크를 만든 뒤 로그아웃해 공개 요청처럼 보낸다. */
    private String link(List<String> itemIds, String password) throws Exception {
        as(owner);
        var request = new LinkedHashMap<String, Object>(); request.put("itemIds", itemIds); if (password != null) request.put("password", password);
        String token = json(mvc.perform(post(LINKS).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request))).andExpect(status().isCreated())).path("data").path("token").asText();
        SecurityContextHolder.clearContext();
        return token;
    }

    private String expiredLink(List<String> itemIds) { return rawLink(owner, itemIds, Instant.now().minus(Duration.ofMinutes(1))); }

    private String rawLink(String user, List<String> itemIds, Instant expiresAt) {
        String token = UUID.randomUUID().toString().replace("-", "") + "B".repeat(11);
        var data = new LinkedHashMap<String, Object>();
        data.put("userId", user); data.put("scope", "link"); data.put("itemIds", itemIds); data.put("expiresAt", expiresAt.toString());
        store.create(FeatureStore.SYSTEM, FeatureType.PORTFOLIO_LINK, TokenHashSupporter.sha256Hex(token), data);
        return token;
    }

    private JsonNode json(ResultActions actions) throws Exception { return mapper.readTree(actions.andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8)); }

    private static Set<String> fieldNames(JsonNode node) { Set<String> names = new TreeSet<>(); node.fieldNames().forEachRemaining(names::add); return names; }

    private void as(String user) {
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(new AuthUserPrincipal(user, "test@example.test", "USER"), null, List.of()));
    }

    private static byte[] pdf(int size) { return pad("%PDF-1.4\n".getBytes(StandardCharsets.US_ASCII), size); }
    private static byte[] png(int size) { return pad(new byte[] {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A}, size); }
    private static byte[] pad(byte[] head, int size) {
        byte[] bytes = new byte[Math.max(size, head.length)];
        System.arraycopy(head, 0, bytes, 0, head.length);
        for (int index = head.length; index < bytes.length; index++) bytes[index] = (byte) (index % 251);
        return bytes;
    }
}
