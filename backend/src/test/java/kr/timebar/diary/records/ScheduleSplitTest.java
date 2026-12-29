// "이 회차부터" 나누기가 한 트랜잭션에서 원본의 앞부분과 새 일정을 함께 바꾸고, 같은 키의 재전송에 처음 결과를 돌려주는지 검증한다(DEC-338·DEC-339).
package kr.timebar.diary.records;

import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ApiExceptionHandler;
import kr.timebar.diary.common.IdempotencyKeys;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureTestConfig;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.feature.RepeatableReadDataSource;
import kr.timebar.diary.security.AuthUserPrincipal;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringJUnitConfig({FeatureTestConfig.class, RepeatableReadDataSource.class})
@Timeout(60)
class ScheduleSplitTest {
    @Autowired RecordLinks links;
    @Autowired RecordService records;
    @Autowired ScheduleService schedules;
    @Autowired FeatureStore store;
    @Autowired ObjectMapper mapper;
    @Autowired PlatformTransactionManager transactionManager;
    private String owner;

    @BeforeEach void setup() { owner = UUID.randomUUID().toString(); }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    private static Map<String, Object> rule(String frequency, Map<String, Object> more) {
        var rule = new LinkedHashMap<String, Object>(Map.of("frequency", frequency, "interval", 1, "endMode", "never"));
        rule.putAll(more);
        return rule;
    }
    private static Map<String, Object> skip(String date) { return Map.of("date", date, "action", "skip"); }
    private static Map<String, Object> over(String date, String title) { return Map.of("date", date, "action", "override", "title", title); }
    private static Map<String, Object> event(String title, String start, Map<String, Object> recurrence) {
        var body = new LinkedHashMap<String, Object>(Map.of("title", title, "startDate", start, "endDate", start, "startTime", "10:00", "endTime", "11:00"));
        if (recurrence != null) body.put("recurrence", recurrence);
        return body;
    }
    private static Map<String, Object> daily() { return rule("daily", Map.of()); }
    private Map<String, Object> create(Map<String, Object> body) { return records.create(owner, FeatureType.SCHEDULE, body); }
    private static Map<String, Object> request(Object version, String date, Map<String, Object> tail) {
        return new LinkedHashMap<>(Map.of("version", version, "date", date, "tail", tail));
    }
    private Map<String, Object> split(String key, Object id, Map<String, Object> body) { return links.splitSchedule(owner, key, id.toString(), body); }
    private static String outcome(Callable<?> action) {
        try { action.call(); return "OK"; }
        catch (ApiException e) { return e.errorCode().name(); }
        catch (Exception e) { return e.getClass().getSimpleName(); }
    }
    private static Map<?, ?> part(Map<String, Object> result, String name) { return (Map<?, ?>) result.get(name); }
    private int count() { return store.all(owner, FeatureType.SCHEDULE).size(); }
    private List<List<?>> rows(String from, String to) {
        var rows = new ArrayList<List<?>>();
        for (var row : schedules.occurrences(owner, from, to)) rows.add(List.of(row.get("startDate"), row.get("title")));
        rows.sort((a, b) -> a.get(0).toString().compareTo(b.get(0).toString()));
        return rows;
    }

    @Test void splitsIntoTwoEventsAtOnce() {
        var event = create(event("회의", "2026-12-01", daily()));

        var result = split("split-1", event.get("id"), request(1, "2026-12-04", event("새 회의", "2026-12-04", daily())));

        var original = part(result, "original"); var tail = part(result, "tail");
        assertEquals(event.get("id"), original.get("id"));
        assertEquals(2L, original.get("version"));
        assertEquals("회의", original.get("title"));
        assertEquals("until", ((Map<?, ?>) original.get("recurrence")).get("endMode"));
        assertEquals("2026-12-03", ((Map<?, ?>) original.get("recurrence")).get("until"));
        assertEquals("새 회의", tail.get("title"));
        assertEquals(1L, tail.get("version"));
        assertEquals(2, count());
        assertEquals(List.of(List.of("2026-12-03", "회의"), List.of("2026-12-04", "새 회의")), rows("2026-12-03", "2026-12-04"));
    }

    @Test void rejectsFirstOccurrenceNonOccurrenceAndPlainEvents() {
        var weekly = create(event("주간", "2026-11-23", rule("weekly", Map.of("weekdays", List.of(1, 3)))));
        var plain = create(event("한 번", "2026-12-01", null));
        var none = create(event("반복 없음", "2026-12-01", Map.of("frequency", "none")));
        for (var attempt : List.of(List.of(weekly, "2026-11-23"), List.of(weekly, "2026-11-24"), List.of(weekly, "2026-11-18"), List.of(plain, "2026-12-01"), List.of(none, "2026-12-01"), List.of(weekly, "2026-13-01"))) {
            var event = (Map<?, ?>) attempt.get(0); String date = attempt.get(1).toString();
            assertEquals("VALIDATION_FAILED", outcome(() -> split(null, event.get("id"), request(1, date, event("뒤", "2026-12-04", daily())))), date);
        }
        assertEquals("VALIDATION_FAILED", outcome(() -> split(null, weekly.get("id"), null)));
        for (var broken : List.of(Map.<String, Object>of("version", 1, "date", "2026-11-25"), Map.<String, Object>of("version", 1, "date", "2026-11-25", "tail", "글"), Map.<String, Object>of("date", "2026-11-25", "tail", event("뒤", "2026-11-25", null)),
                Map.<String, Object>of("version", 1, "tail", event("뒤", "2026-11-25", null)), Map.<String, Object>of("version", 1, "date", "2026-11-25", "tail", event("뒤", "2026-11-25", null), "head", Map.of()))) {
            assertEquals("VALIDATION_FAILED", outcome(() -> split(null, weekly.get("id"), broken)), broken.keySet().toString());
        }
        assertEquals(3, count());
        assertEquals(weekly, store.get(owner, FeatureType.SCHEDULE, weekly.get("id").toString()));
    }

    @Test void acceptsTheSecondOccurrenceOfEveryFrequency() {
        var examples = List.of(
                List.of("2026-12-01", daily(), "2026-12-02"),
                // 시작일(화)이 요일 밖이라 첫 회차는 99주 뒤 월요일이다
                List.of("2026-12-01", rule("weekly", Map.of("weekdays", List.of(1), "interval", 99)), "2030-09-16"),
                List.of("2026-12-31", rule("monthly", Map.of()), "2027-01-31"),
                List.of("2024-02-29", rule("yearly", Map.of()), "2028-02-29"));
        for (var example : examples) {
            String start = example.get(0).toString(), date = example.get(2).toString();
            @SuppressWarnings("unchecked") var recurrence = (Map<String, Object>) example.get(1);
            var event = create(event("반복", start, recurrence));
            var result = split(null, event.get("id"), request(1, date, event("뒤", date, recurrence)));
            assertEquals(2L, part(result, "original").get("version"), date);
            assertEquals(date, part(result, "tail").get("startDate"));
        }
        // 99주 간격의 첫 회차는 나눌 앞부분이 없다
        var first = create(event("반복", "2026-12-01", rule("weekly", Map.of("weekdays", List.of(1), "interval", 99))));
        assertEquals("VALIDATION_FAILED", outcome(() -> split(null, first.get("id"), request(1, "2028-10-23", event("뒤", "2028-10-23", null)))));
    }

    @Test void rejectsSomeoneElsesEvent() {
        var event = create(event("회의", "2026-12-01", daily()));
        String mine = owner; owner = UUID.randomUUID().toString();
        assertEquals("NOT_FOUND", outcome(() -> split("key", event.get("id"), request(1, "2026-12-04", event("뒤", "2026-12-04", daily())))));
        assertEquals(0, count());
        owner = mine;
        assertEquals(List.of(event), store.all(owner, FeatureType.SCHEDULE));
    }

    @Test void rejectsAnOldVersion() {
        var event = create(event("회의", "2026-12-01", daily()));
        records.update(owner, FeatureType.SCHEDULE, event.get("id").toString(), with(event("고침", "2026-12-01", daily()), "version", 1));
        assertEquals("CONFLICT", outcome(() -> split("key", event.get("id"), request(1, "2026-12-04", event("뒤", "2026-12-04", daily())))));
        assertEquals(1, count());
        assertEquals("고침", store.get(owner, FeatureType.SCHEDULE, event.get("id").toString()).get("title"));
        assertEquals(2L, store.get(owner, FeatureType.SCHEDULE, event.get("id").toString()).get("version"));
    }
    private static Map<String, Object> with(Map<String, Object> body, String key, Object value) { var copy = new LinkedHashMap<>(body); copy.put(key, value); return copy; }

    @Test void invalidTailLeavesTheOriginalUntouched() {
        var event = create(event("회의", "2026-12-01", daily()));
        assertEquals("VALIDATION_FAILED", outcome(() -> split("key", event.get("id"), request(1, "2026-12-04", with(event("뒤", "2026-12-04", daily()), "endTime", "09:00")))));
        assertEquals("VALIDATION_FAILED", outcome(() -> split("key", event.get("id"), request(1, "2026-12-04", with(event("뒤", "2026-12-04", daily()), "owner", "x")))));
        assertEquals(List.of(event), store.all(owner, FeatureType.SCHEDULE));
        // 거절된 키는 남지 않아 고친 내용을 같은 키로 보내도 된다
        split("key", event.get("id"), request(1, "2026-12-04", event("뒤", "2026-12-04", daily())));
        assertEquals(2, count());
    }

    @Test void sameKeyReturnsTheFirstResult() {
        var event = create(event("회의", "2026-12-01", daily()));
        var body = request(1, "2026-12-04", event("뒤", "2026-12-04", daily()));
        var first = split("key", event.get("id"), body);
        assertEquals(first, split("key", event.get("id"), body));
        records.update(owner, FeatureType.SCHEDULE, event.get("id").toString(), with(event("고침", "2026-12-01", daily()), "version", 2));
        var again = split("key", event.get("id"), body);
        assertEquals(3L, part(again, "original").get("version"));
        assertEquals(part(first, "tail"), part(again, "tail"));
        assertEquals(2, count());
    }

    @Test void sameKeyWithOtherContentIsRejected() {
        var event = create(event("회의", "2026-12-01", daily()));
        var other = create(event("다른 회의", "2026-12-01", daily()));
        split("key", event.get("id"), request(1, "2026-12-04", event("뒤", "2026-12-04", daily())));
        assertEquals("CONFLICT", outcome(() -> split("key", event.get("id"), request(1, "2026-12-04", event("다른 뒤", "2026-12-04", daily())))));
        assertEquals("CONFLICT", outcome(() -> split("key", event.get("id"), request(1, "2026-12-03", event("뒤", "2026-12-04", daily())))));
        assertEquals("CONFLICT", outcome(() -> split("key", other.get("id"), request(1, "2026-12-04", event("뒤", "2026-12-04", daily())))));
        assertEquals(3, count());
        assertEquals(1L, store.get(owner, FeatureType.SCHEDULE, other.get("id").toString()).get("version"));
    }

    @Test void sameKeyAfterDeletesReturnsNulls() throws Exception {
        for (var removed : List.of(List.of("tail"), List.of("original"), List.of("original", "tail"))) {
            var event = create(event("회의", "2026-12-01", daily()));
            String key = String.join("-", removed);
            var body = request(1, "2026-12-04", event("뒤", "2026-12-04", daily()));
            var first = split(key, event.get("id"), body);
            for (String name : removed) links.deleteSchedule(owner, part(first, name).get("id").toString(), (long) part(first, name).get("version"));

            var json = http(key, event.get("id"), body);

            for (String name : List.of("original", "tail")) {
                assertTrue(json.has(name), name);
                if (removed.contains(name)) assertTrue(json.get(name).isNull(), name);
                else assertEquals(part(first, name).get("id"), json.get(name).path("id").asString());
            }
        }
    }
    private tools.jackson.databind.JsonNode http(String key, Object id, Map<String, Object> body) throws Exception {
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(new AuthUserPrincipal(owner, "split@example.test", "USER"), null, List.of()));
        var mvc = MockMvcBuilders.standaloneSetup(new ScheduleController(records, schedules, links)).setControllerAdvice(new ApiExceptionHandler()).build();
        var answer = mvc.perform(post("/api/schedules/{id}/split", id).header(IdempotencyKeys.HEADER, key).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body)))
                .andExpect(status().isCreated()).andReturn();
        return mapper.readTree(answer.getResponse().getContentAsString()).get("data");
    }

    @Test void withoutKeyAMissingEventIs404() {
        var event = create(event("회의", "2026-12-01", daily()));
        links.deleteSchedule(owner, event.get("id").toString(), 1);
        var body = request(1, "2026-12-04", event("뒤", "2026-12-04", daily()));
        assertEquals("NOT_FOUND", outcome(() -> split(null, event.get("id"), body)));
        assertEquals("NOT_FOUND", outcome(() -> split("new-key", event.get("id"), body)));
        assertEquals(0, count());
    }

    /** frontend/tests/occurrence-edit.test.mjs의 UT-255와 같은 예다. */
    @Test void splitCopiesCountEndAndExceptionsLikeTheScreen() {
        var weekly = Map.<String, Object>of("weekdays", List.of(1, 3));
        var series = create(event("주간 회의", "2026-11-23", rule("weekly", with(weekly, "exceptions", List.of(skip("2026-11-25"), over("2026-12-02", "특별 회의"), skip("2026-12-09"))))));
        var before = rows("2026-11-01", "2027-01-31");
        var tail = event("주간 회의", "2026-12-02", rule("weekly", with(weekly, "exceptions", List.of(over("2026-12-02", "특별 회의"), skip("2026-12-09")))));
        var head = (Map<?, ?>) part(split(null, series.get("id"), request(1, "2026-12-02", tail)), "original").get("recurrence");
        assertEquals("until", head.get("endMode"));
        assertEquals("2026-12-01", head.get("until"));
        assertEquals(List.of(skip("2026-11-25")), head.get("exceptions"));
        assertEquals(List.of(1, 3), head.get("weekdays"));
        assertEquals(before, rows("2026-11-01", "2027-01-31"));

        owner = UUID.randomUUID().toString();
        var counted = create(event("다섯 번", "2026-11-23", rule("daily", Map.of("endMode", "count", "count", 5, "exceptions", List.of(skip("2026-11-24"))))));
        before = rows("2026-11-01", "2026-12-31");
        assertEquals("VALIDATION_FAILED", outcome(() -> split(null, counted.get("id"), request(1, "2026-11-28", event("다섯 번", "2026-11-28", null)))));
        split(null, counted.get("id"), request(1, "2026-11-26", event("다섯 번", "2026-11-26", rule("daily", Map.of("endMode", "count", "count", 2, "exceptions", List.of())))));
        assertEquals(before, rows("2026-11-01", "2026-12-31"));
        assertEquals(List.of("2026-11-23", "2026-11-25", "2026-11-26", "2026-11-27"), before.stream().map(row -> row.get(0)).toList());
    }

    /** first를 한 요청이 커밋하기 전에 second를 시작하고, second의 결과를 돌려준다. */
    private <T> T overlapped(Runnable first, Callable<T> second) throws Exception {
        var pool = Executors.newSingleThreadExecutor();
        try {
            Future<T> running = new TransactionTemplate(transactionManager).execute(status -> {
                first.run();
                var begun = new CountDownLatch(1);
                Future<T> started = pool.submit(() -> { begun.countDown(); return second.call(); });
                try { assertTrue(begun.await(10, TimeUnit.SECONDS)); Thread.sleep(500); } catch (InterruptedException e) { throw new IllegalStateException(e); }
                assertFalse(started.isDone(), "앞 요청이 커밋하기 전에 끝나면 겹친 것이 아니다");
                return started;
            });
            return running.get(20, TimeUnit.SECONDS);
        } finally { pool.shutdownNow(); }
    }

    @Test void concurrentSplitsMakeOneTail() throws Exception {
        var event = create(event("회의", "2026-12-01", daily()));
        var body = request(1, "2026-12-04", event("뒤", "2026-12-04", daily()));
        var first = new ArrayList<Map<String, Object>>();
        var second = overlapped(() -> first.add(split("same", event.get("id"), body)), () -> split("same", event.get("id"), body));
        assertEquals(first.get(0), second);
        assertEquals(2, count());

        var other = create(event("다른 회의", "2026-12-01", daily()));
        assertEquals("CONFLICT", overlapped(() -> split("a", other.get("id"), body), () -> outcome(() -> split("b", other.get("id"), body))));
        assertEquals(4, count());
    }
}
