// 선배 신청·프로필·글이 함께 쓰는 선택지다.
package kr.timebar.diary.mentor;

import java.util.List;

public final class MentorValues {
    public static final List<String> JOB_GROUPS = List.of("개발", "기획", "디자인", "마케팅", "영업", "경영지원", "연구", "기타");
    public static final List<String> YEARS_BANDS = List.of("1~3년", "4~6년", "7~9년", "10년+");
    public static final List<String> TOPICS = List.of("면접", "포트폴리오", "이력서", "연봉 협상", "회사 생활", "직무 소개", "법률·세무", "기타");

    public static final List<String> EMPLOYMENTS = List.of("재직 중", "퇴사");
    public static final List<String> COMPANY_SIZES = List.of("1~9", "10~99", "100~999", "1000+");

    public static final List<String> REPORT_REASONS = List.of("광고·영업", "개인정보 요구", "부적절한 조언", "회사 기밀", "욕설");

    private MentorValues() { }
}
