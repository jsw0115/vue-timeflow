// 업무일지·차주 계획·보고 양식·단가 API의 응답 모양, 계정 소유, 기간·월요일·버전 경계를 검증한다(업무일지 설계 8절).
package kr.timebar.diary.work;

import tools.jackson.databind.ObjectMapper;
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
    @Autowired org.springframework.jdbc.core.JdbcTemplate jdbc;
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

    /** IMP-061 (7): 기간의 일지만 읽는다. 읽지 못하는 옛 행이 기간 밖에 있어도 조회는 된다. */
    @Test void daysReadOnlyTheLogsOfTheRange() throws Exception {
        save("/api/work/logs/2026-12-17", log("안")).andExpect(status().isOk());
        for (String date : List.of("2026-11-30", "2027-01-01"))
            jdbc.update("INSERT INTO feature_record(owner_id,kind,record_id,payload,version,created_at,updated_at) VALUES (?,'WORK_LOG',?,'not json',1,'x','x')", owner, date);
        mvc.perform(get("/api/work/days?from=2026-12-01&to=2026-12-31")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.logs.length()").value(1)).andExpect(jsonPath("$.data.logs[0].id").value("2026-12-17"));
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

    private static final String CATEGORIES = "/api/work/classify/categories", DEFECTS = "/api/work/classify/defects";
    private static Map<String, Object> category(String id) { return Map.of("id", id, "name", "운영 지원", "projectIds", List.of("p1"), "keywords", List.of("장애"), "names", List.of("A사")); }
    private static Map<String, Object> rules(List<?> categories, List<?> moves) { return new LinkedHashMap<>(Map.of("categories", categories, "moves", moves)); }
    private static Map<String, Object> picks(Object... items) { return new LinkedHashMap<>(Map.of("items", List.of(items))); }

    @Test void classificationIsTwoRecordsPerAccount() throws Exception {
        for (String path : List.of(CATEGORIES, DEFECTS)) mvc.perform(get(path)).andExpect(status().isOk()).andExpect(jsonPath("$.data").value(org.hamcrest.Matchers.nullValue()));
        // 옮긴 작업의 key는 [projectId, sub, title]의 JSON 글자라 따옴표·역슬래시가 이스케이프된다
        String key = mapper.writeValueAsString(List.of("p".repeat(100), "\"".repeat(200), "\\".repeat(200)));
        var rules = rules(List.of(category("c1")), List.of(Map.of("key", key, "categoryId", "c1")));
        save(CATEGORIES, rules).andExpect(status().isOk()).andExpect(jsonPath("$.data.id").value("categories")).andExpect(jsonPath("$.data.version").value(1))
                .andExpect(jsonPath("$.data.categories[0].names[0]").value("A사")).andExpect(jsonPath("$.data.moves[0].key").value(key));
        save(CATEGORIES, rules).andExpect(status().isConflict());
        save(CATEGORIES, versioned(rules(List.of(), List.of()), 1)).andExpect(status().isOk()).andExpect(jsonPath("$.data.version").value(2));
        save(CATEGORIES, versioned(rules, 1)).andExpect(status().isConflict());

        save(DEFECTS, picks(Map.of("number", "0012", "type", "defect"), Map.of("number", "1234567890", "type", "spec"))).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value("defects")).andExpect(jsonPath("$.data.items[0].number").value("0012"));
        mvc.perform(get(DEFECTS)).andExpect(jsonPath("$.data.items.length()").value(2)).andExpect(jsonPath("$.data.version").value(1));
        authenticate(other);
        mvc.perform(get(DEFECTS)).andExpect(jsonPath("$.data").value(org.hamcrest.Matchers.nullValue()));
        mvc.perform(get("/api/work/classify/others")).andExpect(status().isNotFound());
        save("/api/work/classify/others", picks()).andExpect(status().isNotFound());
    }

    /** IMP-061 (5): 화면이 만들 수 있는 가장 긴 옮김(프로젝트 ID, 하위 구분·제목 200자 한글) 500개와 분류 50개가 저장된다. */
    @Test void theLongestMovesTheScreenCanMakeFit() throws Exception {
        String project = UUID.randomUUID().toString(), longText = "가".repeat(200);
        var moves = java.util.stream.IntStream.range(0, 500).mapToObj(i -> {
            try { return Map.of("key", new ObjectMapper().writeValueAsString(List.of(project, longText, longText.substring(0, 196) + (1000 + i))), "categoryId", project); }
            catch (tools.jackson.core.JacksonException e) { throw new IllegalStateException(e); }
        }).toList();
        var categories = java.util.stream.IntStream.range(0, 50).mapToObj(i -> Map.of("id", UUID.randomUUID().toString(), "name", longText, "projectIds", List.of(project), "keywords", List.of(longText), "names", List.of(longText))).toList();
        save(CATEGORIES, rules(categories, moves)).andExpect(status().isOk()).andExpect(jsonPath("$.data.moves.length()").value(500));
        save(CATEGORIES, new LinkedHashMap<>(Map.of("categories", categories, "moves", moves, "version", 1))).andExpect(status().isOk()).andExpect(jsonPath("$.data.version").value(2));
    }

    @Test void classificationKeepsItsLimits() throws Exception {
        var move = Map.of("key", "k".repeat(1200), "categoryId", "c1");
        save(CATEGORIES, rules(java.util.Collections.nCopies(50, category("c1")), java.util.Collections.nCopies(500, Map.of("key", "k", "categoryId", "c1")))).andExpect(status().isOk());
        save(DEFECTS, picks(java.util.Collections.nCopies(2000, Map.of("number", "1234567890", "type", "improve")).toArray())).andExpect(status().isOk());
        authenticate(other);
        save(CATEGORIES, rules(List.of(), List.of(move))).andExpect(status().isOk());
        authenticate(UUID.randomUUID().toString());
        save(DEFECTS, picks(java.util.Collections.nCopies(2001, Map.of("number", "1234", "type", "improve")).toArray())).andExpect(status().isBadRequest());
        // 기록 전체 크기(분류 1 MiB)는 개수 상한과 따로 지킨다. 서버가 받는 가장 긴 키의 한글 500개는 넘는다
        var longest = Map.of("key", "가".repeat(1200), "categoryId", "c1");
        save(CATEGORIES, rules(List.of(), java.util.Collections.nCopies(500, longest))).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("기록 크기는 최대 1 MiB입니다."));
        for (Map<String, Object> bad : List.of(
                rules(java.util.Collections.nCopies(51, category("c1")), List.of()), rules(List.of(), java.util.Collections.nCopies(501, Map.of("key", "k", "categoryId", "c1"))),
                rules(List.of(), List.of(Map.of("key", "k".repeat(1201), "categoryId", "c1"))), rules(List.of(), List.of(Map.of("key", "k"))),
                rules(List.of(Map.of("id", "c1", "name", " ")), List.of()), rules(List.of(Map.of("id", "c1", "name", "이름", "keywords", List.of(1))), List.of()),
                rules(List.of(Map.of("id", "c1", "name", "이름", "keywords", "글자")), List.of()), rules(List.of(Map.of("id", "c1", "name", "이름", "color", "x")), List.of()),
                Map.<String, Object>of("categories", List.of()), picks(), Map.<String, Object>of()))
            save(CATEGORIES, bad).andExpect(status().isBadRequest());
        for (Map<String, Object> bad : List.of(picks(Map.of("number", 1234, "type", "defect")), picks(Map.of("number", "123", "type", "defect")), picks(Map.of("number", "12345678901", "type", "defect")),
                picks(Map.of("number", "1234", "type", "unclassified")), picks(Map.of("number", "1234")), rules(List.of(), List.of())))
            save(DEFECTS, bad).andExpect(status().isBadRequest());
        for (String path : List.of(CATEGORIES, DEFECTS)) mvc.perform(get(path)).andExpect(jsonPath("$.data").value(org.hamcrest.Matchers.nullValue()));
    }
}
