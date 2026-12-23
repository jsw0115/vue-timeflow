// 업무일지·차주 계획·보고 양식·단가의 입력 상한과 허용 값, 회사 휴무 업무 기록을 검증한다(업무일지 설계 4절).
package kr.timebar.diary.work;

import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.feature.FeatureInput;
import kr.timebar.diary.feature.FeatureType;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class WorkLogRulesTest {
    private static Map<String, Object> with(Map<String, Object> base, String key, Object value) {
        var copy = new LinkedHashMap<>(base);
        copy.put(key, value);
        return copy;
    }
    private static Map<String, Object> without(Map<String, Object> base, String key) {
        var copy = new LinkedHashMap<>(base);
        copy.remove(key);
        return copy;
    }
    private static final Map<String, Object> ITEM = Map.of("id", "i1", "projectId", "p1", "projectName", "A프로젝트", "sub", "예약 모듈",
            "title", "목록 화면 구현", "details", List.of("검색 조건 반영"), "status", "done", "excluded", false);
    private static final Map<String, Object> LOG = Map.of("date", "2026-12-17", "startTime", "09:00", "endTime", "18:00", "items", List.of(ITEM), "shares", List.of());
    private static final Map<String, Object> PLAN = Map.of("id", "w1", "projectId", "p1", "projectName", "A프로젝트", "sub", "", "title", "응답 속도 확인", "state", "todo", "carried", 1);
    private static final Map<String, Object> TEMPLATE = Map.of("body", "{작업}", "project", "[{프로젝트}]", "sub", "", "item", " - {작업}", "detail", "   . {세부}");

    private static void accepted(FeatureType type, Map<String, Object> body) { assertDoesNotThrow(() -> FeatureInput.validate(type, body)); }
    private static void rejected(FeatureType type, Map<String, Object> body) {
        assertEquals(ErrorCode.VALIDATION_FAILED, assertThrows(ApiException.class, () -> FeatureInput.validate(type, body), body.toString()).errorCode());
    }
    private static void rejectedItem(Map<String, Object> item) { rejected(FeatureType.WORK_LOG, with(LOG, "items", List.of(item))); }
    private static void share(Object md, boolean ok) {
        var body = with(LOG, "shares", List.of(Map.of("projectId", "p1", "md", md)));
        if (ok) accepted(FeatureType.WORK_LOG, body); else rejected(FeatureType.WORK_LOG, body);
    }

    @Test void logItemsKeepTheirLimitsAndAllowedValues() {
        accepted(FeatureType.WORK_LOG, LOG);
        accepted(FeatureType.WORK_LOG, with(LOG, "items", Collections.nCopies(50, ITEM)));
        rejected(FeatureType.WORK_LOG, with(LOG, "items", Collections.nCopies(51, ITEM)));
        rejected(FeatureType.WORK_LOG, with(LOG, "items", List.of("글자")));
        rejected(FeatureType.WORK_LOG, with(LOG, "items", "글자"));
        rejected(FeatureType.WORK_LOG, without(LOG, "items"));
        accepted(FeatureType.WORK_LOG, with(LOG, "items", List.of()));

        rejectedItem(with(ITEM, "status", "hold"));
        rejectedItem(without(ITEM, "status"));
        rejectedItem(without(ITEM, "projectId"));
        rejectedItem(with(ITEM, "projectId", "p".repeat(101)));
        rejectedItem(without(ITEM, "id"));
        rejectedItem(with(ITEM, "title", " "));
        rejectedItem(with(ITEM, "title", "가".repeat(201)));
        rejectedItem(with(ITEM, "memo", "모르는 칸"));
        rejectedItem(with(ITEM, "excluded", "true"));
        rejectedItem(with(ITEM, "sub", 3));

        accepted(FeatureType.WORK_LOG, with(LOG, "items", List.of(with(ITEM, "details", Collections.nCopies(50, "가".repeat(500))))));
        rejectedItem(with(ITEM, "details", Collections.nCopies(51, "줄")));
        rejectedItem(with(ITEM, "details", List.of("가".repeat(501))));
        rejectedItem(with(ITEM, "details", List.of(1)));
        rejectedItem(with(ITEM, "details", "줄"));
    }

    @Test void sharesAreMoreThanZeroUpToOneWithTwoDecimals() {
        share(1, true);
        share(0.29, true);
        share(0.57, true);
        share(0.5, true);
        share(0, false);
        share(1.01, false);
        share(-0.5, false);
        share(0.001, false);
        share("0.5", false);
        rejected(FeatureType.WORK_LOG, with(LOG, "shares", List.of(Map.of("md", 1))));
        rejected(FeatureType.WORK_LOG, with(LOG, "shares", List.of(Map.of("projectId", "p1", "md", 1, "x", 1))));
    }

    /** 기능별 공수(설계 11-2)는 나눈 공수와 같은 범위이고, 없던 예전 일지도 그대로 받는다. */
    @Test void featureManDaysFollowTheShareRange() {
        var feature = Map.<String, Object>of("projectId", "p1", "sub", "예약 모듈", "md", 0.25);
        accepted(FeatureType.WORK_LOG, with(LOG, "features", List.of(feature, with(feature, "sub", ""), with(feature, "md", 1))));
        accepted(FeatureType.WORK_LOG, with(LOG, "features", Collections.nCopies(50, feature)));
        rejected(FeatureType.WORK_LOG, with(LOG, "features", Collections.nCopies(51, feature)));
        for (Object md : List.of(0, 1.01, -0.5, 0.001, "0.5")) rejected(FeatureType.WORK_LOG, with(LOG, "features", List.of(with(feature, "md", md))));
        for (Map<String, Object> bad : List.of(without(feature, "projectId"), without(feature, "md"), with(feature, "sub", "가".repeat(201)), with(feature, "title", "x")))
            rejected(FeatureType.WORK_LOG, with(LOG, "features", List.of(bad)));
    }

    @Test void weekPlanItemsKeepTheirStates() {
        var week = Map.<String, Object>of("date", "2026-12-21", "items", List.of(PLAN));
        accepted(FeatureType.WORK_WEEK, week);
        accepted(FeatureType.WORK_WEEK, with(week, "items", Collections.nCopies(200, PLAN)));
        rejected(FeatureType.WORK_WEEK, with(week, "items", Collections.nCopies(201, PLAN)));
        for (String state : List.of("doing", "done", "hold")) accepted(FeatureType.WORK_WEEK, with(week, "items", List.of(with(PLAN, "state", state))));
        for (Map<String, Object> bad : List.of(with(PLAN, "state", "planned"), with(PLAN, "carried", -1), with(PLAN, "carried", 1.5), without(PLAN, "carried"),
                without(PLAN, "projectId"), with(PLAN, "title", ""), with(PLAN, "status", "done"))) {
            rejected(FeatureType.WORK_WEEK, with(week, "items", List.of(bad)));
        }
    }

    @Test void templateKeepsBlankAndLeadingSpaces() {
        assertEquals(" - {작업}", FeatureInput.validate(FeatureType.WORK_TEMPLATE, TEMPLATE).get("item"));
        rejected(FeatureType.WORK_TEMPLATE, without(TEMPLATE, "item"));
        rejected(FeatureType.WORK_TEMPLATE, with(TEMPLATE, "detail", null));
        rejected(FeatureType.WORK_TEMPLATE, with(TEMPLATE, "body", ""));
        rejected(FeatureType.WORK_TEMPLATE, with(TEMPLATE, "project", "가".repeat(201)));
    }

    @Test void ratesAreWholeNumbersFromZero() {
        var rates = Map.<String, Object>of("enabled", true, "rates", List.of(Map.of("projectId", "p1", "rate", 0)));
        accepted(FeatureType.WORK_RATE, rates);
        accepted(FeatureType.WORK_RATE, Map.of("enabled", false, "rates", List.of()));
        rejected(FeatureType.WORK_RATE, with(rates, "enabled", "true"));
        rejected(FeatureType.WORK_RATE, without(rates, "enabled"));
        var row = Map.of("projectId", "p1", "rate", 1000);
        accepted(FeatureType.WORK_RATE, with(rates, "rates", Collections.nCopies(100, row)));
        rejected(FeatureType.WORK_RATE, with(rates, "rates", Collections.nCopies(101, row)));
        for (Object bad : new ArrayList<>(List.of(Map.of("projectId", "p1", "rate", -1), Map.of("projectId", "p1", "rate", 1.5), Map.of("projectId", "p1"),
                Map.of("rate", 1), Map.of("projectId", "p1", "rate", 1, "x", 1)))) {
            rejected(FeatureType.WORK_RATE, with(rates, "rates", List.of(bad)));
        }
    }

    @Test void companyHolidayIsAWorkRecordKind() {
        accepted(FeatureType.WORK_RECORD, Map.of("title", "창립기념일", "type", "휴무", "owner", "나", "startDate", "2026-12-24", "endDate", "2026-12-24", "startTime", "09:00", "endTime", "18:00"));
    }
}
