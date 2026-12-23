// 그룹의 팀 결과물을 함께 쓰고, 방장이 공개를 승인하고, 멤버가 개인 포트폴리오로 가져간다(PR-26 ③).
package kr.timebar.diary.social;

import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import kr.timebar.diary.common.UlidGenerator;
import kr.timebar.diary.feature.FeatureInput;
import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureType;
import kr.timebar.diary.work.TeamResultApprovals;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

@Service
@Transactional
public class TeamResultService {
    private final FeatureStore store;
    private final SocialService social;
    public TeamResultService(FeatureStore store, SocialService social) { this.store = store; this.social = social; }

    public List<Map<String,Object>> list(String user, String groupId) {
        social.require(user, FeatureType.GROUP, groupId, false);
        var copied = copied(user);
        return store.all(groupId, FeatureType.TEAM_RESULT).stream().map(row -> view(row, copied)).toList();
    }

    public Map<String,Object> create(String user, String groupId, Map<String,Object> body) {
        lock(user, groupId, false);
        if (store.ids(groupId, FeatureType.TEAM_RESULT).size() >= FeatureInput.TEAM_RESULT_LIMIT)
            throw new ApiException(ErrorCode.CONFLICT, "팀 결과물은 " + FeatureInput.TEAM_RESULT_LIMIT + "개까지 만들 수 있어요. 쓰지 않는 결과물을 먼저 지워 주세요.");
        return view(store.create(groupId, FeatureType.TEAM_RESULT, FeatureInput.validate(FeatureType.TEAM_RESULT, body)), copied(user));
    }

    public Map<String,Object> update(String user, String groupId, String resultId, Map<String,Object> body) {
        lock(user, groupId, false);
        store.get(groupId, FeatureType.TEAM_RESULT, resultId);
        // 승인한 뒤에는 방장만 고친다. 방장이 못 본 내용이 새 복사본에 실리지 않게 한다
        if (TeamResultApprovals.approved(store, resultId)) social.require(user, FeatureType.GROUP, groupId, true);
        var data = FeatureInput.validate(FeatureType.TEAM_RESULT, body);
        return view(store.replace(groupId, FeatureType.TEAM_RESULT, resultId, FeatureInput.version(body), data), copied(user));
    }

    /** 승인 기록은 지우지 않는다. 가져간 항목의 공개 여부가 그대로 남아야 한다. */
    public void delete(String user, String groupId, String resultId, long version) {
        lock(user, groupId, true);
        store.delete(groupId, FeatureType.TEAM_RESULT, resultId, version);
    }

    public Map<String,Object> approve(String user, String groupId, String resultId, Map<String,Object> body) {
        var group = lock(user, groupId, true);
        var row = store.get(groupId, FeatureType.TEAM_RESULT, resultId);
        FeatureInput.keys(body, Set.of("version"));
        // 방장이 본 내용을 승인한다. 그 사이 바뀌었으면 거부한다
        if (((Number) row.get("version")).longValue() != FeatureInput.version(body)) throw new ApiException(ErrorCode.CONFLICT, "다른 요청에서 변경되었습니다. 다시 조회해주세요.");
        if (!TeamResultApprovals.approved(store, resultId)) {
            store.create(FeatureStore.SYSTEM, FeatureType.TEAM_RESULT_APPROVAL, resultId, Map.of("groupId", groupId, "approvedBy", user, "approvedAt", Instant.now().toString()));
            tell(user, group, row, "공개가 승인됐어요. 가져간 항목은 공개 링크에 실릴 수 있어요.");
        }
        return view(row, copied(user));
    }

    public void revoke(String user, String groupId, String resultId) {
        var group = lock(user, groupId, true);
        var row = store.get(groupId, FeatureType.TEAM_RESULT, resultId);
        var approval = store.optional(FeatureStore.SYSTEM, FeatureType.TEAM_RESULT_APPROVAL, resultId);
        if (approval.isEmpty()) return;
        store.delete(FeatureStore.SYSTEM, FeatureType.TEAM_RESULT_APPROVAL, resultId, ((Number) approval.get().get("version")).longValue());
        tell(user, group, row, "공개 승인이 취소됐어요.");
    }

    /** 개인 항목으로 복사한다. 그 뒤 원본을 고쳐도 복사본은 바뀌지 않는다. 역할·기여는 각자 적는다. */
    public Map<String,Object> copy(String user, String groupId, String resultId) {
        lock(user, groupId, false);
        var row = store.get(groupId, FeatureType.TEAM_RESULT, resultId);
        if (copied(user).contains(resultId)) throw new ApiException(ErrorCode.CONFLICT, "이미 내 포트폴리오에 있어요");
        var data = FeatureStore.payload(row);
        data.values().removeIf(Objects::isNull);
        data.put("teamResultId", resultId);
        data.put("teamGroupId", groupId);
        // 한도(128 KiB)에 가까운 결과물도 가져올 수 있게 위의 두 칸만큼 1 KiB를 더 준다(경력 이력과 같은 방식)
        return TeamResultApprovals.withStatus(store, store.create(user, FeatureType.PORTFOLIO, UlidGenerator.newUlid(), data, 131072 + 1024));
    }

    /** 그룹 행 잠금이 트랜잭션의 첫 DB 읽기다(MySQL REPEATABLE READ). 권한·승인·중복 확인은 잠근 뒤에 한다. */
    private Map<String,Object> lock(String user, String groupId, boolean owner) {
        var group = store.lock(FeatureStore.SYSTEM, FeatureType.GROUP, groupId);
        social.require(user, FeatureType.GROUP, groupId, owner);
        return group;
    }

    /** 이 사용자의 포트폴리오에 이미 있는 팀 결과물 ID. */
    private Set<Object> copied(String user) {
        return store.all(user, FeatureType.PORTFOLIO).stream().map(item -> item.get("teamResultId")).filter(Objects::nonNull).collect(Collectors.toSet());
    }

    private Map<String,Object> view(Map<String,Object> row, Set<Object> copied) {
        var result = new LinkedHashMap<>(row);
        String id = row.get("id").toString();
        result.put("approved", TeamResultApprovals.approved(store, id));
        result.put("copied", copied.contains(id));
        return result;
    }

    /** 승인 상태가 실제로 바뀌었을 때 누른 방장을 뺀 ACTIVE 멤버에게 알린다. */
    private void tell(String owner, Map<String,Object> group, Map<String,Object> row, String what) {
        String groupId = group.get("id").toString();
        String title = "'" + group.get("title") + "'의 팀 결과물 '" + row.get("title") + "' " + what;
        for (String member : social.activeMembers(FeatureType.GROUP, groupId))
            if (!member.equals(owner)) social.notify(member, "공유", title, "/share/groups/" + groupId);
    }
}
