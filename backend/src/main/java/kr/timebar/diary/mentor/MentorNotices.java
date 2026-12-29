// 선배 기능의 알림을 기존 알림함에 만드는 한 곳이다.
package kr.timebar.diary.mentor;

import kr.timebar.diary.feature.FeatureStore;
import kr.timebar.diary.feature.FeatureType;

import java.util.Map;

/** 제목에 상대의 닉네임·ID를 넣지 않는다(익명 질문). */
final class MentorNotices {
    private MentorNotices() { }

    static void send(FeatureStore store, String userId, String title, String link) {
        store.create(userId, FeatureType.NOTIFICATION, Map.of("title", title, "kind", "선배", "link", link, "read", false));
    }
}
