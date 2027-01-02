// 문의의 단계·심각도·묶기·처리 번호의 값과 규칙을 맡는다. 심각도·묶기·처리 번호는 문의와 따로 저장해 문의한 사람에게 나가지 않는다(관리자 운영 설계 6-6).
package kr.timebar.diary.operations;

import kr.timebar.diary.feature.FeatureInput;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureType;

import java.util.*;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

final class TicketTriage {
    private static final Map<String, List<String>> STAGES = Map.of("BUG", List.of("REPRODUCED", "FIXING", "RELEASED"), "IMPROVEMENT", List.of("REVIEWING", "PLANNED", "APPLIED"));
    /** 문의한 사람에게 알리는 단계. */
    static final Set<String> FINISHED = Set.of("RELEASED", "APPLIED");
    private static final List<String> SEVERITIES = List.of("BLOCKER", "ERROR", "ANNOYANCE", "TEXT");
    private static final Pattern REF = Pattern.compile("[A-Z]{2,5}-\\d{1,6}");
    private final FeatureStore store;

    TicketTriage(FeatureStore store) { this.store = store; }

    /** 유형이 없거나 모르는 옛 문의는 일반 문의다(화면의 categoryOf와 같다). */
    static String category(Map<String, Object> ticket) {
        String value = FeatureInput.text(ticket, "category");
        return FeatureInput.TICKET_CATEGORIES.contains(value) ? value : "GENERAL";
    }

    /** 요청에 있는 글자. 없으면 null(그대로 둔다), 빈 글자면 지운다. */
    static String given(Map<String, Object> body, String key) {
        Object value = body.get(key);
        if (value != null && !(value instanceof String)) FeatureInput.fail(key + "는 문자열이어야 합니다.");
        return (String) value;
    }

    static void checkStage(String category, String stage) {
        if (!stage.isEmpty() && !STAGES.getOrDefault(category, List.of()).contains(stage)) FeatureInput.fail("이 유형의 문의에 쓸 수 없는 단계입니다.");
    }
    private static void checkSeverity(String category, String severity) {
        if (!severity.isEmpty() && !(category.equals("BUG") && SEVERITIES.contains(severity))) FeatureInput.fail("심각도는 버그 제보에만 정해진 값으로 적습니다.");
    }

    /** 이 문의에 묶인 문의의 ID. */
    List<String> grouped(String id) { return store.mentioning(FeatureType.TICKET_TRIAGE, "duplicateOf", id).stream().map(row -> row.get("id").toString()).toList(); }

    private Map<String, Object> of(String id) { return store.optional(FeatureStore.SYSTEM, FeatureType.TICKET_TRIAGE, id).orElse(Map.of()); }

    /** 있는 대표만 돌려준다. 대표가 없어졌으면 묶이지 않은 것이다. */
    private String main(Map<String, Object> triage) {
        String main = FeatureInput.text(triage, "duplicateOf");
        return main.isEmpty() || store.anyOwner(FeatureType.TICKET, main).isEmpty() ? "" : main;
    }

    /** 요청의 심각도·묶기·처리 번호를 검사하고 저장한다. 이 문의와 대표를 잠근 뒤에 부른다. main은 잠근 대표이고 없으면 null이다. */
    void save(String id, Map<String, Object> ticket, Map<String, Object> main, Map<String, Object> body) {
        var old = of(id);
        var next = new LinkedHashMap<String, Object>();
        for (String key : List.of("severity", "duplicateOf", "ref")) {
            String given = given(body, key), value = given == null ? FeatureInput.text(old, key) : given;
            if (!value.isEmpty()) next.put(key, value);
        }
        checkSeverity(category(ticket), FeatureInput.text(next, "severity"));
        String ref = FeatureInput.text(next, "ref"), wanted = given(body, "duplicateOf");
        if (!ref.isEmpty() && !REF.matcher(ref).matches()) FeatureInput.fail("처리 번호는 BUG-12처럼 적습니다.");
        if (wanted != null && !wanted.isEmpty()) {
            if (wanted.equals(id) || main == null) FeatureInput.fail("같은 건의 대표로 쓸 문의를 찾을 수 없습니다.");
            if (category(ticket).equals("GENERAL") || !category(ticket).equals(category(main))) FeatureInput.fail("같은 유형의 버그 제보나 개선 요청끼리만 묶습니다.");
            if (!main(of(wanted)).isEmpty()) FeatureInput.fail("이미 묶인 문의는 대표로 쓸 수 없습니다.");
            if (!grouped(id).isEmpty()) FeatureInput.fail("묶인 문의가 있는 대표는 다른 문의에 묶을 수 없습니다.");
        }
        if (next.equals(old.isEmpty() ? Map.of() : FeatureStore.payload(old))) return;
        if (old.isEmpty()) store.create(FeatureStore.SYSTEM, FeatureType.TICKET_TRIAGE, id, next);
        else if (next.isEmpty()) store.delete(FeatureStore.SYSTEM, FeatureType.TICKET_TRIAGE, id, FeatureInput.version(old));
        else store.replace(FeatureStore.SYSTEM, FeatureType.TICKET_TRIAGE, id, FeatureInput.version(old), next);
    }

    /** 관리자에게 보일 칸을 모든 문의에 붙인다. */
    List<Map<String, Object>> withAll(List<Map<String, Object>> tickets) {
        var ids = tickets.stream().map(row -> row.get("id").toString()).collect(Collectors.toSet());
        var all = new HashMap<String, Map<String, Object>>();
        var counts = new HashMap<String, Integer>();
        for (var row : store.all(FeatureStore.SYSTEM, FeatureType.TICKET_TRIAGE)) {
            all.put(row.get("id").toString(), row);
            String main = FeatureInput.text(row, "duplicateOf");
            if (ids.contains(main) && ids.contains(row.get("id").toString())) counts.merge(main, 1, Integer::sum);
        }
        return tickets.stream().map(row -> {
            String id = row.get("id").toString();
            var triage = all.getOrDefault(id, Map.of());
            String main = FeatureInput.text(triage, "duplicateOf");
            return view(row, triage, ids.contains(main) ? main : "", counts.getOrDefault(id, 0));
        }).toList();
    }
    Map<String, Object> with(Map<String, Object> ticket) {
        String id = ticket.get("id").toString();
        var triage = of(id);
        return view(ticket, triage, main(triage), grouped(id).size());
    }
    private static Map<String, Object> view(Map<String, Object> ticket, Map<String, Object> triage, String main, int count) {
        var row = new LinkedHashMap<>(ticket);
        row.put("stage", FeatureInput.text(ticket, "stage"));
        row.put("severity", FeatureInput.text(triage, "severity"));
        row.put("duplicateOf", main);
        row.put("ref", FeatureInput.text(triage, "ref"));
        row.put("duplicateCount", count);
        return row;
    }
}
