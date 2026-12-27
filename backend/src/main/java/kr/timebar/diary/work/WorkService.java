// 비공개 업무 기록과 위키·WBS 계층, 위키·경력의 수정 이력을 관리한다.
package kr.timebar.diary.work;

import kr.timebar.diary.feature.*;
import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.IdempotencyKeys;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.Instant;
import java.util.*;

@Service
@Transactional
public class WorkService {
    /** 경력 하나에 남기는 이력 수(DEC-65). */
    private static final int CAREER_HISTORY_LIMIT = 20;
    private final FeatureStore store;
    private final IdempotencyKeys idempotency;
    private final PortfolioAttachmentService attachments;
    public WorkService(FeatureStore store, IdempotencyKeys idempotency, PortfolioAttachmentService attachments) { this.store = store; this.idempotency = idempotency; this.attachments = attachments; }

    public Map<String, Object> create(String user, FeatureType type, Map<String, Object> body) {
        var data = FeatureInput.validate(type, body);
        // shortcut: 세고 나서 넣으므로 동시에 만들면 상한을 넘을 수 있다. 정확한 상한이 필요해지면 계정 단위 잠금을 둔다
        if (type == FeatureType.PORTFOLIO_BUNDLE && store.ids(user, type).size() >= FeatureInput.PORTFOLIO_BUNDLE_LIMIT)
            throw new ApiException(ErrorCode.CONFLICT, "묶음은 " + FeatureInput.PORTFOLIO_BUNDLE_LIMIT + "개까지 만들 수 있어요. 쓰지 않는 묶음을 먼저 지워 주세요.");
        parent(user, type, null, data);
        evidence(user, type, data);
        return store.create(user, type, data);
    }

    /** 멱등 키가 있으면 같은 키로 다시 온 요청에 처음 만든 기록을 돌려준다(로컬 자료 이전, Q-13). */
    public Map<String, Object> create(String user, FeatureType type, Map<String, Object> body, String idempotencyKey) {
        return idempotency.create(user, idempotencyKey, body, () -> create(user, type, body), row -> row.get("id").toString(), id -> store.get(user, type, id));
    }

    public Map<String, Object> update(String user, FeatureType type, String id, Map<String, Object> body) {
        if (type == FeatureType.WIKI && id.contains("@")) throw new ApiException(ErrorCode.NOT_FOUND);
        var old = store.lock(user, type, id);
        long version = FeatureInput.version(body);
        if (((Number) old.get("version")).longValue() != version) throw new ApiException(ErrorCode.CONFLICT);
        var data = FeatureInput.validate(type, body);
        parent(user, type, id, data);
        evidence(user, type, data);
        // 팀 결과물에서 가져온 표시는 서버만 쓴다. 본문 전체를 바꿔도 옮겨 담아 공개 승인 확인을 벗어나지 못하게 한다
        if (type == FeatureType.PORTFOLIO) for (String key : List.of("teamResultId", "teamGroupId")) if (old.get(key) != null) data.put(key, old.get(key));
        if (type == FeatureType.WIKI) {
            store.create(user, FeatureType.WIKI, id + "@" + version, FeatureStore.payload(old));
        }
        if (type == FeatureType.CAREER && !FeatureStore.payload(old).equals(data)) keepCareerHistory(user, id, version, "updated", old);
        // 가져온 항목은 위의 두 칸만큼 가져올 때와 같은 여유를 준다(TeamResultService.copy)
        return store.replace(user, type, id, version, data, data.containsKey("teamResultId") ? 131072 + 1024 : 131072);
    }

    public void delete(String user, FeatureType type, String id, long version) {
        // 부모를 먼저 삭제해 새 자식 추가 요청과 동일한 잠금 순서를 유지한다.
        if (type == FeatureType.WIKI && id.contains("@")) throw new ApiException(ErrorCode.NOT_FOUND);
        var old = store.lock(user, type, id);
        if (((Number) old.get("version")).longValue() != version) throw new ApiException(ErrorCode.CONFLICT);
        List<Map<String, Object>> rows = current(user, type);
        if (type == FeatureType.WBS) {
            Set<String> doomed = new HashSet<>(); doomed.add(id);
            boolean changed;
            do {
                changed = false;
                for (var row : rows) if (doomed.contains(row.get("parentId")) && doomed.add(row.get("id").toString())) changed = true;
            } while (changed);
            for (var row : rows) if (doomed.contains(row.get("id"))) store.delete(user, type, row.get("id").toString(), ((Number) row.get("version")).longValue());
        } else {
            if (type == FeatureType.WIKI) for (var row : rows) if (id.equals(row.get("parentId"))) {
                var data = FeatureStore.payload(row); data.put("parentId", old.get("parentId"));
                store.replace(user, type, row.get("id").toString(), ((Number) row.get("version")).longValue(), data);
            }
            if (type == FeatureType.CAREER) keepCareerHistory(user, id, version, "deleted", old);
            store.delete(user, type, id, version);
            // 항목을 지우면 붙인 파일도 같은 트랜잭션에서 지운다(PR-26 ②)
            if (type == FeatureType.PORTFOLIO) attachments.deleteForItem(user, id);
        }
    }

    /** 경력마다 바꾸기 직전 내용을 묶어 돌려준다. 최근에 바뀐 경력이 먼저이고 지워진 경력의 current는 null이다. */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> careerHistory(String user) {
        var rows = new ArrayList<>(store.all(user, FeatureType.CAREER_HISTORY));
        // record_id의 버전은 0으로 채워 두었으므로 내림차순이 곧 경력 안의 최신순이다
        rows.sort(Comparator.comparing((Map<String, Object> row) -> row.get("id").toString()).reversed());
        Map<String, List<Map<String, Object>>> groups = new LinkedHashMap<>();
        for (var row : rows) groups.computeIfAbsent(row.get("careerId").toString(), key -> new ArrayList<>()).add(row);
        return groups.entrySet().stream()
                .sorted(Comparator.comparing((Map.Entry<String, List<Map<String, Object>>> group) -> Instant.parse(group.getValue().get(0).get("createdAt").toString())).reversed())
                .map(group -> {
                    Map<String, Object> result = new LinkedHashMap<>();
                    result.put("careerId", group.getKey());
                    result.put("current", store.optional(user, FeatureType.CAREER, group.getKey()).map(FeatureStore::payload).orElse(null));
                    result.put("entries", group.getValue().stream().map(row -> Map.of("version", row.get("sourceVersion"), "action", row.get("action"),
                            "changedAt", row.get("createdAt"), "snapshot", row.get("snapshot"))).toList());
                    return result;
                }).toList();
    }

    /** 그 경력의 이력만 지운다(경력은 그대로). 본인 이력이 없으면 404다. */
    public void purgeCareerHistory(String user, String careerId) {
        var ids = careerHistoryIds(user, careerId);
        if (ids.isEmpty()) throw new ApiException(ErrorCode.NOT_FOUND);
        for (String id : ids) store.delete(user, FeatureType.CAREER_HISTORY, id, 1);
    }

    private void keepCareerHistory(String user, String careerId, long version, String action, Map<String, Object> old) {
        // 경력 한도(128 KiB)에 가까운 기록도 저장·삭제가 되도록 감싸는 필드만큼 1 KiB를 더 준다
        store.create(user, FeatureType.CAREER_HISTORY, careerId + "@" + String.format("%010d", version),
                Map.of("careerId", careerId, "action", action, "sourceVersion", version, "snapshot", FeatureStore.payload(old)), 131072 + 1024);
        var ids = careerHistoryIds(user, careerId);
        for (String id : ids.subList(0, Math.max(0, ids.size() - CAREER_HISTORY_LIMIT))) store.delete(user, FeatureType.CAREER_HISTORY, id, 1);
    }

    private List<String> careerHistoryIds(String user, String careerId) {
        return store.ids(user, FeatureType.CAREER_HISTORY).stream().filter(id -> id.startsWith(careerId + "@")).toList();
    }

    /** 팀 결과물에서 가져온 포트폴리오 항목의 응답에 지금 공개 상태(teamStatus)를 더한다. */
    @Transactional(readOnly = true)
    public Map<String, Object> withTeamStatus(Map<String, Object> item) { return TeamResultApprovals.withStatus(store, item); }

    public List<Map<String, Object>> current(String user, FeatureType type) {
        return store.all(user, type).stream().filter(row -> !row.get("id").toString().contains("@")).toList();
    }

    /** 지금 판의 위키 문서 한 쪽. 기간을 주지 않으면 DB에서 거르고 나눈다(IMP-108). */
    @Transactional(readOnly = true)
    public FeaturePage wikiPage(String user, String from, String to, String q, String category, int page, int size) {
        if (from == null && to == null) return store.page(user, FeatureType.WIKI, q, category, true, page, size);
        return FeaturePage.of(current(user, FeatureType.WIKI), from, to, q, category, page, size);
    }

    public List<Map<String, Object>> history(String user, String id) {
        store.get(user, FeatureType.WIKI, id);
        return store.all(user, FeatureType.WIKI).stream().filter(row -> row.get("id").toString().startsWith(id + "@")).toList();
    }

    public Map<String, Object> wbs(String user) {
        List<Map<String, Object>> rows = current(user, FeatureType.WBS);
        Map<String, List<Map<String, Object>>> children = new HashMap<>();
        for (var row : rows) children.computeIfAbsent(Objects.toString(row.get("parentId"), ""), key -> new ArrayList<>()).add(row);
        double totalMd = 0, weighted = 0;
        List<Map<String, Object>> result = new ArrayList<>();
        for (var root : children.getOrDefault("", List.of())) {
            double[] value = rollup(root, children, result, 0);
            totalMd += value[0]; weighted += value[0] * value[1];
        }
        return Map.of("items", result, "totalMd", totalMd, "totalProgress", totalMd == 0 ? 0 : Math.round(weighted / totalMd));
    }

    private double[] rollup(Map<String, Object> row, Map<String, List<Map<String, Object>>> children, List<Map<String, Object>> result, int depth) {
        if (depth > 100) throw new ApiException(ErrorCode.CONFLICT, "WBS 계층 깊이를 확인해주세요.");
        List<Map<String, Object>> kids = children.getOrDefault(row.get("id").toString(), List.of());
        double md = 0, weighted = 0, progress;
        if (kids.isEmpty()) { md = ((Number) row.get("md")).doubleValue(); progress = ((Number) row.get("progress")).doubleValue(); }
        else {
            for (var child : kids) { double[] value = rollup(child, children, result, depth + 1); md += value[0]; weighted += value[0] * value[1]; }
            progress = md == 0 ? 0 : weighted / md;
        }
        var data = new LinkedHashMap<>(row); data.put("rollupMd", md); data.put("rollupProgress", Math.round(progress)); result.add(data);
        return new double[] {md, progress};
    }

    /**
     * 포트폴리오 근거(PR-26): 이 계정의 커리어 활동·경력만 남긴다. 지워졌거나 다른 계정의 ID는 저장할 때 빼서
     * 지워진 근거가 있어도 수정이 막히지 않고, 다른 계정 기록이 있는지도 드러나지 않는다. 중복 ID는 하나만 남긴다.
     * 묶음의 항목도 같은 규칙이고 남는 항목이 없으면 거부한다.
     */
    private void evidence(String user, FeatureType type, Map<String, Object> data) {
        if (type == FeatureType.PORTFOLIO_BUNDLE) {
            var kept = owned(user, FeatureType.PORTFOLIO, (List<?>) data.get("itemIds"));
            if (kept.isEmpty()) FeatureInput.fail("담을 포트폴리오 항목을 골라 주세요.");
            data.put("itemIds", kept);
        }
        if (type != FeatureType.PORTFOLIO) return;
        if (data.get("activityIds") instanceof List<?> ids) data.put("activityIds", owned(user, FeatureType.CAREER_ACTIVITY, ids));
        String experience = FeatureInput.text(data, "experienceId").trim();
        if (experience.isEmpty() || store.optional(user, FeatureType.CAREER, experience).isEmpty()) data.remove("experienceId");
        else data.put("experienceId", experience);
    }

    private List<String> owned(String user, FeatureType type, List<?> ids) {
        return ids.stream().map(Object::toString).distinct().filter(id -> store.optional(user, type, id).isPresent()).toList();
    }

    private void parent(String user, FeatureType type, String id, Map<String, Object> data) {
        if (type != FeatureType.WIKI && type != FeatureType.WBS) return;
        String parent = FeatureInput.text(data, "parentId");
        if (parent.isBlank()) { data.put("parentId", null); return; }
        // 계층은 최대 100단계다(08 UF-51). 조상이 100개가 되면 101단계라 거부한다
        Set<String> visited = new HashSet<>();
        while (!parent.isEmpty()) {
            if (parent.contains("@") || parent.equals(id) || !visited.add(parent) || visited.size() >= 100) FeatureInput.fail("부모 계층이 순환하거나 100단계를 넘습니다.");
            var row = store.lock(user, type, parent);
            parent = FeatureInput.text(row, "parentId");
        }
    }
}
