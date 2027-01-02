// 업무일지 일괄 적용·되돌리기와 일일 보고 양식 API를 실제 SQL 트랜잭션으로 검증한다(업무일지 가져오기 설계 9·10절).
package kr.timebar.diary.work;

import com.jayway.jsonpath.JsonPath;
import kr.timebar.diary.common.AccountLock;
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
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringJUnitConfig(FeatureTestConfig.class)
class WorkImportHttpTest {
    @Autowired WorkLogService logs;
    @Autowired FeatureStore store;
    @Autowired ObjectMapper mapper;
    @Autowired JdbcTemplate jdbc;
    @Autowired PlatformTransactionManager transactions;
    private MockMvc mvc;
    private String owner;
    private String other;

    @BeforeEach void setup() {
        owner = UUID.randomUUID().toString();
        other = UUID.randomUUID().toString();
        for (String id : List.of(owner, other)) jdbc.update("INSERT INTO users(id) VALUES (?)", id);
        authenticate(owner);
        mvc = MockMvcBuilders.standaloneSetup(new WorkLogController(logs)).setControllerAdvice(new ApiExceptionHandler()).build();
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }
    private void authenticate(String user) { SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(new AuthUserPrincipal(user, "test@example.test", "USER"), null, List.of())); }

    private static Map<String, Object> item(String title) {
        return Map.of("id", "i1", "projectId", "p1", "projectName", "A프로젝트", "sub", "", "title", title, "details", List.of(), "status", "done", "excluded", false);
    }
    private static Map<String, Object> log(String title) { return new LinkedHashMap<>(Map.of("items", List.of(item(title)), "shares", List.of())); }
    private static Map<String, Object> day(String date, String title) { return new LinkedHashMap<>(Map.of("date", date, "log", log(title))); }
    private static Map<String, Object> day(String date, String title, long version) {
        var day = day(date, title);
        day.put("version", version);
        return day;
    }
    private static Map<String, Object> days(Object... days) { return Map.of("days", List.of(days)); }

    private String json(Object body) { return mapper.writeValueAsString(body); }
    private ResultActions send(Object body, String key) throws Exception {
        var request = post("/api/work/imports").contentType(MediaType.APPLICATION_JSON).content(json(body));
        return mvc.perform(key == null ? request : request.header("Idempotency-Key", key));
    }
    private ResultActions send(Object body) throws Exception { return send(body, null); }
    private ResultActions undo() throws Exception { return mvc.perform(post("/api/work/imports/last/undo")); }
    private ResultActions last() throws Exception { return mvc.perform(get("/api/work/imports/last")); }
    private void save(String date, String title, Long version) throws Exception {
        var body = log(title);
        if (version != null) body.put("version", version);
        mvc.perform(put("/api/work/logs/" + date).contentType(MediaType.APPLICATION_JSON).content(json(body))).andExpect(status().isOk());
    }

    private Map<String, Object> stored(String user, String date) { return store.optional(user, FeatureType.WORK_LOG, date).orElse(null); }
    private String title(String date) {
        var record = stored(owner, date);
        return record == null ? null : (String) ((Map<?, ?>) ((List<?>) record.get("items")).get(0)).get("title");
    }
    private List<String> undoDates(String user) { return store.ids(user, FeatureType.WORK_IMPORT_UNDO); }

    @Test void importWritesNewAndOverlappingDaysWithSummaryAndHistory() throws Exception {
        save("2027-03-02", "앞 내용", null);
        last().andExpect(status().isOk()).andExpect(jsonPath("$.data").doesNotExist());
        send(days(day("2027-03-02", "바꾼 내용", 1), day("2027-03-01", "새 날"))).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.count").value(2)).andExpect(jsonPath("$.data.createdAt").isNotEmpty());
        assertEquals("바꾼 내용", title("2027-03-02"));
        assertEquals("새 날", title("2027-03-01"));
        assertEquals(List.of("2027-03-01", "2027-03-02"), undoDates(owner));
        assertEquals(1, logs.history(owner, "2027-03-02").size());
        last().andExpect(jsonPath("$.data.count").value(2)).andExpect(jsonPath("$.data.createdAt").isNotEmpty());
    }

    @Test void aVersionMismatchOnOneDayChangesNothing() throws Exception {
        save("2027-03-02", "앞 내용", null);
        send(days(day("2027-02-01", "먼저 한 가져오기"))).andExpect(status().isOk());
        for (var second : List.of(day("2027-03-02", "x", 9), day("2027-03-02", "x"), day("2027-03-03", "x", 1))) {
            send(days(day("2027-03-01", "새 날"), second)).andExpect(status().isConflict());
            assertEquals(null, stored(owner, "2027-03-01"));
            assertEquals("앞 내용", title("2027-03-02"));
            assertEquals(List.of("2027-02-01"), undoDates(owner));
        }
    }

    @Test void badRequestsAreRejectedWithTheDateAndWriteNothing() throws Exception {
        var ok = day("2027-03-01", "좋은 날");
        var badLog = day("2027-03-02", "x");
        badLog.put("log", Map.of("items", "목록이 아님"));
        var dated = day("2027-03-02", "x");
        var inner = log("x");
        inner.put("date", "2027-03-02");
        dated.put("log", inner);
        var versioned = day("2027-03-02", "x");
        var withVersion = log("x");
        withVersion.put("version", 1);
        versioned.put("log", withVersion);
        var extra = day("2027-03-02", "x");
        extra.put("owner", other);
        var big = day("2027-03-02", "x");
        var huge = new ArrayList<Map<String, Object>>();
        for (int i = 0; i < 50; i++) {
            var row = new LinkedHashMap<>(item("큰 날"));
            row.put("id", "i" + i);
            row.put("details", java.util.Collections.nCopies(3, "가".repeat(500)));
            huge.add(row);
        }
        big.put("log", Map.of("items", huge));
        var nullVersion = day("2027-03-02", "x");
        nullVersion.put("version", null);
        var many = new ArrayList<>();
        for (int i = 0; i < 801; i++) many.add(day(LocalDate.of(2020, 1, 1).plusDays(i).toString(), "x"));

        for (Object body : List.of(
                days(), Map.of("days", "아님"), Map.of(), Map.of("days", List.of(ok), "extra", 1), Map.of("days", many), days("아님"),
                days(ok, day("2027-03-01", "중복")), days(ok, day("2027-3-2", "x")), days(ok, Map.of("log", log("x"))),
                days(ok, extra), days(ok, dated), days(ok, versioned), days(ok, nullVersion), days(ok, Map.of("date", "2027-03-02")))) {
            send(body).andExpect(status().isBadRequest());
        }
        send(days(ok, day("2027-02-30", "x"))).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("2027-02-30")));
        for (var bad : List.of(badLog, big, dated)) {
            send(days(ok, bad)).andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("2027-03-02")));
        }
        assertEquals(null, stored(owner, "2027-03-01"));
        assertEquals(List.of(), undoDates(owner));
    }

    @Test void theSameKeyAndBodyIsNotWrittenTwice() throws Exception {
        var body = days(day("2027-03-01", "새 날"));
        send(body, "import-1").andExpect(status().isOk());
        send(body, "import-1").andExpect(status().isOk()).andExpect(jsonPath("$.data.count").value(1));
        assertEquals(1L, stored(owner, "2027-03-01").get("version"));
        send(days(day("2027-03-01", "다른 내용", 1)), "import-1").andExpect(status().isConflict());
        assertEquals("새 날", title("2027-03-01"));
    }

    @Test void undoDeletesNewDaysRestoresOverlapsAndKeepsEditedDays() throws Exception {
        save("2027-03-02", "앞 내용", null);
        save("2027-03-04", "고칠 날의 앞 내용", null);
        var rich = new LinkedHashMap<String, Object>(Map.of("startTime", "09:00", "endTime", "18:00",
                "items", List.of(item("칸이 많은 날")), "shares", List.of(Map.of("projectId", "p1", "md", 0.5)), "features", List.of(Map.of("projectId", "p1", "sub", "", "md", 0.5))));
        logs.saveLog(owner, "2027-03-06", rich);
        var before = FeatureStore.payload(stored(owner, "2027-03-06"));
        send(days(day("2027-03-01", "새 날"), day("2027-03-02", "바꾼 내용", 1), day("2027-03-03", "새로 만든 뒤 고칠 날"),
                day("2027-03-04", "바꾼 뒤 고칠 날", 1), day("2027-03-05", "지우고 다시 쓸 날"), day("2027-03-06", "덮은 내용", 1))).andExpect(status().isOk());
        save("2027-03-03", "내가 고침", 1L);
        save("2027-03-04", "내가 고침", 2L);
        // API로 지우면 되돌리기 자료도 없어지므로, 자료가 남은 채 일지만 새로 만들어진 경우를 직접 만든다
        store.delete(owner, FeatureType.WORK_LOG, "2027-03-05", 1);
        save("2027-03-05", "다시 씀", null);

        undo().andExpect(status().isOk()).andExpect(jsonPath("$.data.restored").value(2)).andExpect(jsonPath("$.data.removed").value(1))
                .andExpect(jsonPath("$.data.kept").value(org.hamcrest.Matchers.contains("2027-03-03", "2027-03-04", "2027-03-05")));
        assertEquals(null, stored(owner, "2027-03-01"));
        assertEquals("앞 내용", title("2027-03-02"));
        assertEquals(before, FeatureStore.payload(stored(owner, "2027-03-06")));
        assertEquals("내가 고침", title("2027-03-03"));
        assertEquals("내가 고침", title("2027-03-04"));
        assertEquals("다시 씀", title("2027-03-05"));
        assertEquals(2, logs.history(owner, "2027-03-02").size());
        assertEquals(List.of(), undoDates(owner));
        undo().andExpect(status().isNotFound());
        last().andExpect(jsonPath("$.data").doesNotExist());
    }

    @Test void aNewImportReplacesTheUndoDataAndDeletingALogDropsItsRow() throws Exception {
        send(days(day("2027-03-01", "첫째"), day("2027-03-02", "첫째"))).andExpect(status().isOk());
        send(days(day("2027-03-03", "둘째"), day("2027-03-04", "둘째"))).andExpect(status().isOk());
        assertEquals(List.of("2027-03-03", "2027-03-04"), undoDates(owner));
        mvc.perform(delete("/api/work/logs/2027-03-03?version=1")).andExpect(status().isNoContent());
        assertEquals(List.of("2027-03-04"), undoDates(owner));
        mvc.perform(delete("/api/work/logs/2027-03-04/history")).andExpect(status().isNoContent());
        assertEquals(List.of("2027-03-04"), undoDates(owner));
        undo().andExpect(status().isOk()).andExpect(jsonPath("$.data.removed").value(1));
        assertEquals("첫째", title("2027-03-01"));
    }

    @Test void importAndUndoStayInsideTheAccount() throws Exception {
        authenticate(other);
        save("2027-03-01", "남의 일지", null);
        send(days(day("2027-03-02", "남의 가져오기"))).andExpect(status().isOk());
        authenticate(owner);
        last().andExpect(jsonPath("$.data").doesNotExist());
        undo().andExpect(status().isNotFound());
        send(days(day("2027-03-01", "내 날"))).andExpect(status().isOk());
        undo().andExpect(status().isOk());
        assertEquals(null, stored(owner, "2027-03-01"));
        assertEquals("남의 일지", ((Map<?, ?>) ((List<?>) stored(other, "2027-03-01").get("items")).get(0)).get("title"));
        assertEquals(List.of("2027-03-02"), undoDates(other));
    }

    /** 가져오기와 되돌리기는 계정 행을 잡아 같은 계정의 앞 작업이 끝난 뒤에 시작한다. */
    @Test void importAndUndoWaitForTheAccountLock() throws Exception {
        var pool = Executors.newSingleThreadExecutor();
        try {
            for (Runnable work : List.<Runnable>of(
                    () -> logs.importLogs(owner, Map.of("days", List.of(day("2027-03-01", "새 날"))), null),
                    () -> logs.undoImport(owner))) {
                Future<?> running = new TransactionTemplate(transactions).execute(tx -> {
                    AccountLock.hold(jdbc, owner);
                    var started = pool.submit(work);
                    assertThrows(TimeoutException.class, () -> started.get(300, TimeUnit.MILLISECONDS));
                    return started;
                });
                running.get(10, TimeUnit.SECONDS);
            }
        } finally {
            pool.shutdownNow();
        }
        assertEquals(null, stored(owner, "2027-03-01"));
    }

    @Test void dailyAndWeeklyTemplatesAreStoredApart() throws Exception {
        var weekly = Map.of("body", "주간", "project", "p", "sub", "s", "item", "i", "detail", "d");
        var daily = Map.of("body", "일일", "project", "p", "sub", "s", "item", "i", "detail", "d");
        mvc.perform(get("/api/work/daily-template")).andExpect(status().isOk()).andExpect(jsonPath("$.data").doesNotExist());
        mvc.perform(put("/api/work/report-template").contentType(MediaType.APPLICATION_JSON).content(json(weekly))).andExpect(status().isOk());
        mvc.perform(put("/api/work/daily-template").contentType(MediaType.APPLICATION_JSON).content(json(daily))).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value("daily"));
        mvc.perform(put("/api/work/daily-template").contentType(MediaType.APPLICATION_JSON).content(json(daily))).andExpect(status().isConflict());
        mvc.perform(get("/api/work/report-template")).andExpect(jsonPath("$.data.body").value("주간"));
        mvc.perform(delete("/api/work/daily-template?version=1")).andExpect(status().isNoContent());
        mvc.perform(get("/api/work/daily-template")).andExpect(jsonPath("$.data").doesNotExist());
        mvc.perform(get("/api/work/report-template")).andExpect(jsonPath("$.data.body").value("주간"));
        mvc.perform(delete("/api/work/daily-template")).andExpect(status().isNoContent());
    }

    /** 상한인 800일이 모두 겹쳐도 한 번에 적용된다. */
    @Test void eightHundredOverlappingDaysAreApplied() throws Exception {
        var first = new ArrayList<>();
        var second = new ArrayList<>();
        for (int i = 0; i < 800; i++) {
            String date = LocalDate.of(2024, 1, 1).plusDays(i).toString();
            first.add(day(date, "첫째"));
            second.add(day(date, "둘째", 1));
        }
        send(Map.of("days", first)).andExpect(status().isOk());
        var result = send(Map.of("days", second)).andExpect(status().isOk()).andReturn();
        assertEquals(800, (int) JsonPath.read(result.getResponse().getContentAsString(), "$.data.count"));
    }
}
