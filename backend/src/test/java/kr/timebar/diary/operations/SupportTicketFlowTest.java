// 1:1 문의를 사용자가 남기고 관리자가 답한 뒤 사용자가 답변을 보는 흐름과 권한·version 경계를 검증한다(PR-10 UF-117).
package kr.timebar.diary.operations;

import tools.jackson.databind.ObjectMapper;
import kr.timebar.diary.auth.UserEntity;
import kr.timebar.diary.auth.UserRepository;
import kr.timebar.diary.auth.UserRole;
import kr.timebar.diary.auth.UserStatus;
import kr.timebar.diary.common.ApiExceptionHandler;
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
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringJUnitConfig(FeatureTestConfig.class)
class SupportTicketFlowTest {
    @Autowired RecordService records;
    @Autowired DayPolicy days;
    @Autowired FeatureStore store;
    @Autowired AdminService admin;
    @Autowired UserRepository users;
    @Autowired SupportScreenshots screenshots;
    @Autowired ObjectMapper mapper;
    MockMvc mvc;
    String member;
    String operator;

    @BeforeEach void setup() {
        var user = new UserEntity("member@example.test", "회원", "hash", UserRole.USER, UserStatus.ACTIVE);
        var manager = new UserEntity("admin@example.test", "운영자", "hash", UserRole.ADMIN, UserStatus.ACTIVE);
        member = user.getId(); operator = manager.getId();
        when(users.findById(member)).thenReturn(Optional.of(user));
        when(users.findById(operator)).thenReturn(Optional.of(manager));
        mvc = MockMvcBuilders.standaloneSetup(new SupportController(records, store, days, mock(LiveLogin.class), screenshots), new AdminController(admin))
                .setControllerAdvice(new ApiExceptionHandler()).build();
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    @Test void memberAsksAdminAnswersAndMemberSeesTheAnswer() throws Exception {
        authenticate(member, "USER");
        String created = mvc.perform(post("/api/support/tickets").contentType(MediaType.APPLICATION_JSON).content("{\"title\":\"알림이 안 와요\",\"body\":\"루틴 알림이 오지 않아요\"}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String id = mapper.readTree(created).path("data").path("id").asString();
        // 일반 계정은 관리자 목록을 볼 수 없다
        mvc.perform(get("/api/admin/tickets")).andExpect(status().isForbidden());

        authenticate(operator, "ADMIN");
        mvc.perform(get("/api/admin/tickets")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data[?(@.id == '" + id + "')].ownerId").value(member));
        String path = "/api/admin/tickets/" + id;
        // 답변 완료는 답변이 있어야 한다
        mvc.perform(put(path).contentType(MediaType.APPLICATION_JSON).content(body(Map.of("userId", member, "version", 1, "reply", " ", "status", "ANSWERED")))).andExpect(status().isBadRequest());
        mvc.perform(put(path).contentType(MediaType.APPLICATION_JSON).content(body(Map.of("userId", member, "version", 1, "reply", "확인하고 있어요", "status", "IN_PROGRESS"))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.version").value(2)).andExpect(jsonPath("$.data.status").value("IN_PROGRESS"));
        // 받은 version이 오래되면 409다
        mvc.perform(put(path).contentType(MediaType.APPLICATION_JSON).content(body(Map.of("userId", member, "version", 1, "reply", "다른 답변", "status", "ANSWERED")))).andExpect(status().isConflict());
        mvc.perform(put(path).contentType(MediaType.APPLICATION_JSON).content(body(Map.of("userId", member, "version", 2, "reply", "고쳤어요", "status", "ANSWERED")))).andExpect(status().isOk());

        authenticate(member, "USER");
        mvc.perform(get("/api/support/tickets")).andExpect(jsonPath("$.data.total").value(1))
                .andExpect(jsonPath("$.data.items[0].reply").value("고쳤어요")).andExpect(jsonPath("$.data.items[0].status").value("ANSWERED"));
    }

    @Test void myTicketsHoldOnlyTheListedFields() throws Exception {
        var allowed = new java.util.HashSet<>(SettingsService.MY_TICKET);
        allowed.add("screenshotCount");
        authenticate(member, "USER");
        var created = mapper.readTree(mvc.perform(post("/api/support/tickets").contentType(MediaType.APPLICATION_JSON).content("{\"title\":\"질문\",\"body\":\"내용\"}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).path("data");
        org.junit.jupiter.api.Assertions.assertTrue(allowed.containsAll(created.propertyNames()), created.toString());
        authenticate(operator, "ADMIN");
        mvc.perform(put("/api/admin/tickets/" + created.path("id").asString()).contentType(MediaType.APPLICATION_JSON).content(body(Map.of("userId", member, "version", 1, "reply", "답변", "status", "ANSWERED")))).andExpect(status().isOk());
        authenticate(member, "USER");
        var mine = mapper.readTree(mvc.perform(get("/api/support/tickets")).andReturn().getResponse().getContentAsString()).path("data").path("items").get(0);
        org.junit.jupiter.api.Assertions.assertTrue(allowed.containsAll(mine.propertyNames()), mine.toString());
        for (String field : List.of("id", "version", "title", "body", "status", "reply", "answeredAt", "createdAt", "screenshotCount")) org.junit.jupiter.api.Assertions.assertTrue(mine.has(field), field);
    }

    @Test void memberCannotSetStatusOrReplyThemselves() throws Exception {
        authenticate(member, "USER");
        mvc.perform(post("/api/support/tickets").contentType(MediaType.APPLICATION_JSON).content("{\"title\":\"x\",\"body\":\"y\",\"status\":\"ANSWERED\"}")).andExpect(status().isBadRequest());
        mvc.perform(post("/api/support/tickets").contentType(MediaType.APPLICATION_JSON).content("{\"title\":\"x\",\"body\":\"y\",\"reply\":\"z\"}")).andExpect(status().isBadRequest());
    }

    @Test void categoryDefaultsToGeneralAndKeepsTheThreeTypes() throws Exception {
        authenticate(member, "USER");
        mvc.perform(post("/api/support/tickets").contentType(MediaType.APPLICATION_JSON).content("{\"title\":\"a\",\"body\":\"b\"}"))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.data.category").value("GENERAL"));
        mvc.perform(post("/api/support/tickets").contentType(MediaType.APPLICATION_JSON).content("{\"title\":\"a\",\"body\":\"b\",\"category\":null}"))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.data.category").value("GENERAL"));
        for (String category : List.of("GENERAL", "BUG", "IMPROVEMENT")) {
            mvc.perform(post("/api/support/tickets").contentType(MediaType.APPLICATION_JSON).content(body(Map.of("title", "t", "body", "b", "category", category))))
                    .andExpect(status().isCreated()).andExpect(jsonPath("$.data.category").value(category));
        }
        mvc.perform(get("/api/support/tickets")).andExpect(jsonPath("$.data.total").value(5))
                .andExpect(jsonPath("$.data.items[?(@.category == 'BUG')]").isNotEmpty()).andExpect(jsonPath("$.data.items[?(@.category == 'IMPROVEMENT')]").isNotEmpty());
    }

    @Test void categoryOutsideTheListIsRejectedAndNothingIsSaved() throws Exception {
        authenticate(member, "USER");
        for (String category : List.of("xyz", "bug", "Bug", " ", "", "GENERAL ", "일반 문의"))
            mvc.perform(post("/api/support/tickets").contentType(MediaType.APPLICATION_JSON).content(body(Map.of("title", "t", "body", "b", "category", category))))
                    .andExpect(status().isBadRequest());
        mvc.perform(post("/api/support/tickets").contentType(MediaType.APPLICATION_JSON).content("{\"title\":\"t\",\"body\":\"b\",\"category\":1}")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/support/tickets")).andExpect(jsonPath("$.data.total").value(0));
    }

    @Test void adminReplyKeepsCategoryAndOnlyTheOwnerSeesIt() throws Exception {
        authenticate(member, "USER");
        String created = mvc.perform(post("/api/support/tickets").contentType(MediaType.APPLICATION_JSON).content(body(Map.of("title", "t", "body", "b", "category", "BUG"))))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String id = mapper.readTree(created).path("data").path("id").asString();
        authenticate(operator, "ADMIN");
        mvc.perform(put("/api/admin/tickets/" + id).contentType(MediaType.APPLICATION_JSON).content(body(Map.of("userId", member, "version", 1, "reply", "확인했어요", "status", "ANSWERED"))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.category").value("BUG"));
        mvc.perform(get("/api/admin/tickets")).andExpect(jsonPath("$.data[?(@.id == '" + id + "')].category").value("BUG"));
        authenticate(member, "USER");
        mvc.perform(get("/api/support/tickets")).andExpect(jsonPath("$.data.items[0].category").value("BUG")).andExpect(jsonPath("$.data.items[0].reply").value("확인했어요"));
        authenticate("other-account", "USER");
        mvc.perform(get("/api/support/tickets")).andExpect(jsonPath("$.data.total").value(0));
    }

    @Test void bugReportInfoStaysAfterTheAdminAnswers() throws Exception {
        authenticate(member, "USER");
        var info = Map.of("screen", "/tasks/:id", "appVersion", "0.1.0", "platform", "web", "viewport", "390x844", "userAgent", "Mozilla/5.0 (Test)");
        var ticket = new java.util.HashMap<String, Object>(Map.of("title", "t", "body", "b", "category", "BUG"));
        ticket.putAll(info);
        String created = mvc.perform(post("/api/support/tickets").contentType(MediaType.APPLICATION_JSON).content(body(ticket)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String id = mapper.readTree(created).path("data").path("id").asString();
        authenticate(operator, "ADMIN");
        var answered = mvc.perform(put("/api/admin/tickets/" + id).contentType(MediaType.APPLICATION_JSON).content(body(Map.of("userId", member, "version", 1, "reply", "확인했어요", "status", "ANSWERED")))).andExpect(status().isOk());
        for (var field : info.entrySet()) {
            answered.andExpect(jsonPath("$.data." + field.getKey()).value(field.getValue()));
            mvc.perform(get("/api/admin/tickets")).andExpect(jsonPath("$.data[?(@.id == '" + id + "')]." + field.getKey()).value(field.getValue()));
        }
        authenticate(member, "USER");
        ticket.put("category", "IMPROVEMENT");
        mvc.perform(post("/api/support/tickets").contentType(MediaType.APPLICATION_JSON).content(body(ticket))).andExpect(status().isBadRequest());
        mvc.perform(get("/api/support/tickets")).andExpect(jsonPath("$.data.total").value(1));
    }

    private String body(Map<String, Object> value) throws Exception { return mapper.writeValueAsString(value); }
    private void authenticate(String user, String role) {
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(new AuthUserPrincipal(user, "test@example.test", role, null, null, 0), null, List.of()));
    }
}
