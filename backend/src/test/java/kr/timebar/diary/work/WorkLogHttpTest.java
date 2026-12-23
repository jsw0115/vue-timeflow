// 업무일지·차주 계획·보고 양식·단가 API의 응답 모양, 계정 소유, 기간·월요일·버전 경계를 검증한다(업무일지 설계 8절).
package kr.timebar.diary.work;

import com.fasterxml.jackson.databind.ObjectMapper;
import kr.timebar.diary.common.ApiExceptionHandler;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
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
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringJUnitConfig(FeatureTestConfig.class)
class WorkLogHttpTest {
    @Autowired WorkLogService logs;
    @Autowired FeatureStore store;
    @Autowired ObjectMapper mapper;
    private MockMvc mvc;
    private String owner;
    private String other;

    @BeforeEach void setup() {
        owner = UUID.randomUUID().toString();
        other = UUID.randomUUID().toString();
        authenticate(owner);
        mvc = MockMvcBuilders.standaloneSetup(new WorkLogController(logs)).setControllerAdvice(new ApiExceptionHandler()).build();
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }
    private void authenticate(String user) { SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(new AuthUserPrincipal(user, "test@example.test", "USER"), null, List.of())); }

    private static Map<String, Object> log(String title) {
        return new LinkedHashMap<>(Map.of("items", List.of(Map.of("id", "i1", "projectId", "p1", "projectName", "A프로젝트", "sub", "", "title", title, "details", List.of(), "status", "done", "excluded", false)), "shares", List.of()));
    }
    private static Map<String, Object> versioned(Map<String, Object> body, long version) {
        var copy = new LinkedHashMap<>(body);
        copy.put("version", version);
        return copy;
    }
    private ResultActions save(String path, Object body) throws Exception {
        return mvc.perform(put(path).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body)));
    }
    private void work(String user, String title, String type, String person, String from, String to) {
        store.create(user, FeatureType.WORK_RECORD, Map.of("title", title, "type", type, "owner", person, "startDate", from, "endDate", to, "startTime", "09:00", "endTime", "18:00"));
    }

    @Test void daysReturnOwnLogsOverlappingLeavesAndHolidays() throws Exception {
        save("/api/work/logs/2026-12-18", log("뒤")).andExpect(status().isOk());
        save("/api/work/logs/2026-12-17", log("앞")).andExpect(status().isOk());
        save("/api/work/logs/2026-11-30", log("기간 밖")).andExpect(status().isOk());
        authenticate(other);
        save("/api/work/logs/2026-12-16", log("남의 일지")).andExpect(status().isOk());
        work(other, "남의 연차", "연차", "나", "2026-12-16", "2026-12-16");
        authenticate(owner);
        work(owner, "걸친 연차", "연차", "나", "2026-11-30", "2026-12-01");
        work(owner, "동료 반차", "반차", "동료", "2026-12-07", "2026-12-07");
        work(owner, "회사 휴무", "휴무", "나", "2026-12-31", "2027-01-02");
        work(owner, "지난 연차", "연차", "나", "2026-11-02", "2026-11-03");
        work(owner, "다음 연차", "연차", "나", "2027-01-05", "2027-01-05");
        work(owner, "외근", "외근", "나", "2026-12-09", "2026-12-09");

        mvc.perform(get("/api/work/days?from=2026-12-01&to=2026-12-31")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.logs.length()").value(2))
                .andExpect(jsonPath("$.data.logs[0].date").value("2026-12-17"))
                .andExpect(jsonPath("$.data.logs[0].id").value("2026-12-17"))
                .andExpect(jsonPath("$.data.logs[0].version").value(1))
                .andExpect(jsonPath("$.data.logs[0].items[0].title").value("앞"))
                .andExpect(jsonPath("$.data.logs[0].updatedAt").isString())
                .andExpect(jsonPath("$.data.leaves.length()").value(3))
                .andExpect(jsonPath("$.data.leaves[0].title").value("걸친 연차"))
                .andExpect(jsonPath("$.data.leaves[1].title").value("동료 반차"))
                .andExpect(jsonPath("$.data.leaves[2].title").value("회사 휴무"))
                .andExpect(jsonPath("$.data.holidays[0].date").value("2026-12-25"))
                .andExpect(jsonPath("$.data.holidays[0].name").value("기독탄신일"))
                .andExpect(jsonPath("$.data.holidays.length()").value(1))
                .andExpect(jsonPath("$.data.holidayYears[0]").value(2025))
                .andExpect(jsonPath("$.data.holidayYears.length()").value(3));
    }

    @Test void daysAcceptAtMostFourHundredDays() throws Exception {
        mvc.perform(get("/api/work/days?from=2026-01-01&to=2027-02-04")).andExpect(status().isOk());
        mvc.perform(get("/api/work/days?from=2026-01-01&to=2027-02-05")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/work/days?from=2026-01-02&to=2026-01-01")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/work/days?from=2026-1-1&to=2026-01-01")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/work/days?from=2026-01-01")).andExpect(status().isBadRequest());
    }

    @Test void oneLogPerDateWithVersionChecks() throws Exception {
        var body = log("처음");
        body.put("date", "2020-01-01"); // 날짜는 경로가 정한다
        save("/api/work/logs/2026-12-17", body).andExpect(status().isOk()).andExpect(jsonPath("$.data.date").value("2026-12-17")).andExpect(jsonPath("$.data.version").value(1));
        save("/api/work/logs/2026-12-17", log("두 번째 창")).andExpect(status().isConflict());
        save("/api/work/logs/2026-12-17", versioned(log("고침"), 1)).andExpect(status().isOk()).andExpect(jsonPath("$.data.version").value(2));
        save("/api/work/logs/2026-12-17", versioned(log("옛 창"), 1)).andExpect(status().isConflict());
        save("/api/work/logs/2026-13-01", log("없는 날")).andExpect(status().isBadRequest());

        authenticate(other);
        mvc.perform(delete("/api/work/logs/2026-12-17?version=2")).andExpect(status().isNotFound());
        authenticate(owner);
        mvc.perform(delete("/api/work/logs/2026-12-17?version=1")).andExpect(status().isConflict());
        mvc.perform(delete("/api/work/logs/2026-12-17")).andExpect(status().isBadRequest());
        mvc.perform(delete("/api/work/logs/2026-12-17?version=2")).andExpect(status().isNoContent());
        mvc.perform(delete("/api/work/logs/2026-12-17?version=2")).andExpect(status().isNotFound());
    }

    private static Map<String, Object> plan(String title) {
        return new LinkedHashMap<>(Map.of("items", List.of(Map.of("id", "w1", "projectId", "p1", "title", title, "state", "todo", "carried", 0))));
    }

    @Test void weekPlanComesWithTheLastPlanBeforeIt() throws Exception {
        mvc.perform(get("/api/work/weeks/2026-12-21")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.plan").value(org.hamcrest.Matchers.nullValue()))
                .andExpect(jsonPath("$.data.previous").value(org.hamcrest.Matchers.nullValue()));
        save("/api/work/weeks/2026-12-07", plan("둘째 주")).andExpect(status().isOk()).andExpect(jsonPath("$.data.date").value("2026-12-07")).andExpect(jsonPath("$.data.id").value("2026-12-07"));
        save("/api/work/weeks/2026-11-30", plan("첫 주")).andExpect(status().isOk());
        save("/api/work/weeks/2026-12-07", plan("겹쳐 만들기")).andExpect(status().isConflict());
        mvc.perform(get("/api/work/weeks/2026-12-21")).andExpect(jsonPath("$.data.previous.date").value("2026-12-07"));
        mvc.perform(get("/api/work/weeks/2026-12-07")).andExpect(jsonPath("$.data.plan.items[0].title").value("둘째 주")).andExpect(jsonPath("$.data.previous.date").value("2026-11-30"));
        mvc.perform(get("/api/work/weeks/2026-11-30")).andExpect(jsonPath("$.data.previous").value(org.hamcrest.Matchers.nullValue()));
        mvc.perform(get("/api/work/weeks/2026-12-22")).andExpect(status().isBadRequest());
        save("/api/work/weeks/2026-12-22", plan("화요일")).andExpect(status().isBadRequest());
        authenticate(other);
        mvc.perform(get("/api/work/weeks/2026-12-07")).andExpect(jsonPath("$.data.plan").value(org.hamcrest.Matchers.nullValue())).andExpect(jsonPath("$.data.previous").value(org.hamcrest.Matchers.nullValue()));
    }

    @Test void templateIsOnePerAccountAndCanBeReset() throws Exception {
        var template = new LinkedHashMap<String, Object>(Map.of("body", "{작업}", "project", "[{프로젝트}]", "sub", "", "item", " - {작업}", "detail", "   . {세부}"));
        mvc.perform(get("/api/work/report-template")).andExpect(status().isOk()).andExpect(jsonPath("$.data").value(org.hamcrest.Matchers.nullValue()));
        save("/api/work/report-template", template).andExpect(status().isOk()).andExpect(jsonPath("$.data.id").value("weekly")).andExpect(jsonPath("$.data.item").value(" - {작업}"));
        save("/api/work/report-template", template).andExpect(status().isConflict());
        save("/api/work/report-template", versioned(template, 1)).andExpect(status().isOk()).andExpect(jsonPath("$.data.version").value(2));
        authenticate(other);
        mvc.perform(get("/api/work/report-template")).andExpect(jsonPath("$.data").value(org.hamcrest.Matchers.nullValue()));
        mvc.perform(delete("/api/work/report-template")).andExpect(status().isNoContent());
        authenticate(owner);
        mvc.perform(delete("/api/work/report-template?version=1")).andExpect(status().isConflict());
        mvc.perform(delete("/api/work/report-template?version=2")).andExpect(status().isNoContent());
        mvc.perform(get("/api/work/report-template")).andExpect(jsonPath("$.data").value(org.hamcrest.Matchers.nullValue()));
        mvc.perform(delete("/api/work/report-template")).andExpect(status().isNoContent());
        save("/api/work/report-template", template).andExpect(status().isOk());
        mvc.perform(delete("/api/work/report-template")).andExpect(status().isNoContent());
        mvc.perform(get("/api/work/report-template")).andExpect(jsonPath("$.data").value(org.hamcrest.Matchers.nullValue()));
    }

    @Test void ratesAreOnePerAccount() throws Exception {
        mvc.perform(get("/api/work/rates")).andExpect(status().isOk()).andExpect(jsonPath("$.data").value(org.hamcrest.Matchers.nullValue()));
        var rates = new LinkedHashMap<String, Object>(Map.of("enabled", true, "rates", List.of(Map.of("projectId", "p1", "rate", 500000))));
        save("/api/work/rates", rates).andExpect(status().isOk()).andExpect(jsonPath("$.data.id").value("rates")).andExpect(jsonPath("$.data.rates[0].rate").value(500000));
        save("/api/work/rates", rates).andExpect(status().isConflict());
        save("/api/work/rates", versioned(rates, 1)).andExpect(status().isOk()).andExpect(jsonPath("$.data.version").value(2));
        authenticate(other);
        mvc.perform(get("/api/work/rates")).andExpect(jsonPath("$.data").value(org.hamcrest.Matchers.nullValue()));
    }
}
