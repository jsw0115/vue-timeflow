// 이력서 템플릿(PR-25): 템플릿·숨길 항목·넣을 기록 선택·자격증·어학·수상·연락처 검사와 예전 이력서 호환을 확인한다.
package kr.timebar.diary.feature;

import kr.timebar.diary.common.ApiException;
import kr.timebar.diary.common.ErrorCode;
import org.junit.jupiter.api.Test;

import java.util.*;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.*;

class ResumeTemplateInputTest {
    private static Map<String, Object> resume(Object... pairs) {
        var body = new LinkedHashMap<String, Object>(Map.of("name", "김지수"));
        for (int i = 0; i < pairs.length; i += 2) body.put((String) pairs[i], pairs[i + 1]);
        return body;
    }
    private static ErrorCode error(Map<String, Object> body) { return assertThrows(ApiException.class, () -> FeatureInput.validate(FeatureType.RESUME, body)).errorCode(); }
    private static List<String> ids(int count) { return IntStream.range(0, count).mapToObj(i -> "id-" + i).toList(); }

    @Test void acceptsTemplateSelectionsAndEntries() {
        var body = FeatureInput.validate(FeatureType.RESUME, resume(
            "template", "entry", "hiddenSections", List.of("contact"), "careerIds", List.of("a"), "activityIds", ids(21), "portfolioIds", List.of(),
            "certificates", List.of(Map.of("name", "정보처리기사", "issuer", "한국산업인력공단", "date", "2024-06")),
            "languages", List.of(Map.of("test", "TOEIC", "score", "900", "date", "2024-05-01")), "awards", List.of(),
            "email", "me@example.com", "phone", "+82 10-1234-5678", "links", List.of("https://github.com/me"), "education", "가".repeat(1500)));
        assertEquals("entry", body.get("template"));
        assertEquals(21, ((List<?>) body.get("activityIds")).size());
    }

    @Test void rejectsBadValues() {
        assertEquals(ErrorCode.VALIDATION_FAILED, error(resume("template", "modern")));
        assertEquals(ErrorCode.VALIDATION_FAILED, error(resume("hiddenSections", List.of("profile"))));
        assertEquals(ErrorCode.VALIDATION_FAILED, error(resume("hiddenSections", List.of("unknown"))));
        assertEquals(ErrorCode.VALIDATION_FAILED, error(resume("careerIds", ids(201))));
        assertEquals(ErrorCode.VALIDATION_FAILED, error(resume("careerIds", List.of(""))));
        assertEquals(ErrorCode.VALIDATION_FAILED, error(resume("certificates", Collections.nCopies(31, Map.of("name", "자격")))));
        assertEquals(ErrorCode.VALIDATION_FAILED, error(resume("certificates", List.of(Map.of("issuer", "x")))));
        assertEquals(ErrorCode.VALIDATION_FAILED, error(resume("certificates", List.of(Map.of("name", "x", "extra", "y")))));
        assertEquals(ErrorCode.VALIDATION_FAILED, error(resume("awards", List.of("수상"))));
        assertEquals(ErrorCode.VALIDATION_FAILED, error(resume("languages", List.of(Map.of("test", "x", "date", "2024/06")))));
        assertEquals(ErrorCode.VALIDATION_FAILED, error(resume("phone", "010-12a")));
        assertEquals(ErrorCode.VALIDATION_FAILED, error(resume("email", "bad")));
        assertEquals(ErrorCode.VALIDATION_FAILED, error(resume("links", List.of("ftp://x"))));
        assertEquals(ErrorCode.VALIDATION_FAILED, error(resume("education", "가".repeat(2001))));
    }

    @Test void legacyResumeStillValid() {
        var body = FeatureInput.validate(FeatureType.RESUME, resume("headline", "소개", "years", 3, "skills", "Vue", "education", "한국대학교"));
        assertEquals("Vue", body.get("skills"));
    }
}
