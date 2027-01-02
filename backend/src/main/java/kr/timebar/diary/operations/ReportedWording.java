// 커뮤니티 신고를 받은 때의 제목과 본문을 신고 기록에 담고 비운다.
package kr.timebar.diary.operations;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/** 관리자가 신고를 처리할 때만 본다. 처리를 마치거나 쓴 사람의 자료를 지울 때 비우고, 신고한 사람의 응답과 내려받기에는 넣지 않는다. */
final class ReportedWording {
    static final String TITLE = "reportedTitle", BODY = "reportedBody", AUTHOR = "reportedAuthorId";
    private ReportedWording() { }

    /** 글이 먼저 지워져도 쓴 사람의 자료를 지울 때 찾을 수 있게 작성자 번호를 함께 둔다. */
    static Map<String,Object> add(Map<String,Object> report, Map<String,Object> target) {
        var data = new LinkedHashMap<>(report);
        if (target.get("title") != null) data.put(TITLE, target.get("title"));
        data.put(BODY, Objects.toString(target.get("body"), ""));
        data.put(AUTHOR, Objects.toString(target.get("authorId"), ""));
        return data;
    }

    static Map<String,Object> remove(Map<String,Object> report) {
        var data = new LinkedHashMap<>(report);
        data.keySet().removeAll(List.of(TITLE, BODY, AUTHOR));
        return data;
    }
}
