// 팀 결과물의 공개 승인 여부와 가져온 개인 항목에 보일 상태를 한곳에서 판정한다(PR-26 ③).
package kr.timebar.diary.work;

import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureType;
import java.util.*;

public final class TeamResultApprovals {
    private TeamResultApprovals() { }

    /** 승인 기록이 있으면 승인이다. 원본 결과물·그룹·멤버십은 보지 않는다. */
    public static boolean approved(FeatureStore store, String teamResultId) {
        return store.optional(FeatureStore.SYSTEM, FeatureType.TEAM_RESULT_APPROVAL, teamResultId).isPresent();
    }

    /** 가져온 항목이면 teamStatus(approved·pending·gone)를 더한 사본을, 아니면 그대로 돌려준다. 저장하지 않는 값이다. */
    public static Map<String, Object> withStatus(FeatureStore store, Map<String, Object> item) {
        if (!(item.get("teamResultId") instanceof String resultId)) return item;
        var result = new LinkedHashMap<>(item);
        result.put("teamStatus", approved(store, resultId) ? "approved"
                : store.optional(Objects.toString(item.get("teamGroupId")), FeatureType.TEAM_RESULT, resultId).isPresent() ? "pending" : "gone");
        return result;
    }
}
