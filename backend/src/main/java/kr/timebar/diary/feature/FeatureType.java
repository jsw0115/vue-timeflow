// 프런트엔드 기록별 허용 필드와 서버 입력 계약을 정의한다.
package kr.timebar.diary.feature;

import java.util.Arrays;
import java.util.Set;
import java.util.stream.Collectors;

public enum FeatureType {
    DIARY("title body date mood tags", "title date"),
    SCHEDULE("title body category startDate endDate startTime endTime color attendeeIds recurrence", "title startDate endDate startTime endTime"),
    ROUTINE_RECORD("title body category startDate time duration days goal notify reminderMinutes paused pausedFrom pausedRanges recurrence", "title startDate time duration days goal"),
    ROUTINE_COMPLETION("date completed routineId", "date completed routineId"),
    MEMO("title body date color actionable tags", "title"),
    DDAY("title body date category pinned notifyDays", "title date"),
    MONEY("title body date amount type category", "title date amount type"),
    REVIEW("body date", "body date"),
    FOCUS("title date category mode duration startedAt endedAt", "title date mode duration startedAt"),
    ACTUAL_SESSION("title startedAt endedAt timeZone state elapsedSeconds finishKey sourceKind sourceId mode targetMinutes pauses", "title startedAt timeZone state"),
    BACKUP_JOB("value", "value"),
    EVENT_TEMPLATE("title color category duration repeat alarm", "title duration"),
    PLANNER_TEMPLATE("title color blocks", "title blocks"),
    BOARD("columns cards", "columns cards"),
    WORK_RECORD("title body type owner projectId status startDate endDate startTime endTime half leaveDays location partner transport expense booking approval claim fromCompany toCompany role handover", "title type owner startDate endDate startTime endTime"),
    WBS("title body parentId md progress owner open startDate endDate", "title md progress"),
    WIKI("title body space parentId pinned", "title space"),
    // 업무일지(하루 1건, record_id=날짜), 차주 계획(record_id=그 주 월요일), 주간보고 양식(record_id=weekly), 단가(record_id=rates). 업무일지 설계 4절
    WORK_LOG("date startTime endTime items shares features", "date items"),
    // 업무일지 수정 이력: 덮어 저장하기 직전 내용. 서버만 만들고 record_id는 날짜@덮어쓴 버전(10자리)이다
    WORK_LOG_HISTORY("date savedAt log", "date savedAt log"),
    // 최근 가져오기 한 번의 되돌리기 자료. 서버만 만들고 record_id는 날짜다. before가 없으면 그 가져오기가 새로 만든 날이다
    WORK_IMPORT_UNDO("date importedVersion importedUpdatedAt before", "date importedVersion importedUpdatedAt"),
    WORK_WEEK("date items", "date items"),
    WORK_TEMPLATE("body project sub item detail", "body"),
    WORK_RATE("enabled rates", "enabled rates"),
    // 실적 분류와 옮긴 작업(record_id=categories), 결함·개선 유형(record_id=defects). ID마다 받는 칸은 WorkLogService가 확인한다(설계 11-4)
    WORK_CLASSIFY("categories moves items", ""),
    // 공수 계산표(한 달 1건, record_id=그 달 1일). confirmedAt은 서버만 넣고 뺀다(DEC-259)
    WORK_LABOR("date items confirmedAt", "date items"),
    // 인수인계 문서: 저장한 때의 이름·MD·작업 제목을 그대로 담고 고치지 않는다(DEC-260)
    WORK_HANDOVER("title receiver author from to items pending contacts cautions", "title receiver from to items"),
    CAREER("title period role company stack achievements employmentType department startDate endDate employmentStatus duties", "title role"),
    // 경력 수정·삭제 이력(PR-24): 바꾸기 직전 내용. 서버만 만들고 record_id는 경력ID@바꾸기 전 버전(10자리)이다
    CAREER_HISTORY("careerId action sourceVersion snapshot", "careerId action snapshot"),
    // 이력서 템플릿(PR-25): 템플릿·숨길 항목·넣을 경력·활동·포트폴리오 ID, 자격증·어학·수상, 연락처. 선택 ID가 없으면 예전 이력서(경력 전체)다
    RESUME("name headline years skills education template hiddenSections careerIds activityIds portfolioIds certificates languages awards email phone links", "name"),
    // 자기소개서(PR-25, 09 Q-41): 개편안 문서 유형 표의 지원 동기·직무 역량·문제 해결·협업·성장 경험. 계정에 하나이고 회사별 제출본은 문서 버전으로 남긴다
    COVER_LETTER("title motivation competency problemSolving collaboration growth", "title"),
    // 포트폴리오 항목(PR-26): 개편안 4.3·문서 유형 표의 소개(body)·문제·역할·기술·과정·성과·개인 기여·결과물 링크와 근거(커리어 활동·경력) 연결
    PORTFOLIO("title body kind role stack problem process outcome contribution links activityIds experienceId", "title kind"),
    PORTFOLIO_LINK("itemIds", "itemIds"),
    // 포트폴리오 묶음(PR-26): 목적별로 고른 내 항목의 순서 있는 목록. purpose는 본인만 보는 메모다
    PORTFOLIO_BUNDLE("title purpose itemIds", "title itemIds"),
    // 팀 결과물(PR-26 ③): owner_id가 그룹 ID이고 그룹의 ACTIVE 멤버가 함께 쓴다
    TEAM_RESULT("title kind body stack problem process outcome links", "title kind"),
    // 팀 결과물의 공개 승인: owner_id는 SYSTEM, record_id가 팀 결과물 ID. 있으면 승인이고 원본·그룹을 지워도 남긴다
    TEAM_RESULT_APPROVAL("groupId approvedBy approvedAt", "groupId approvedBy approvedAt"),
    // 커리어 활동 원장(docs/design 04 FD-85 후보). 기존 경력(CAREER)을 experienceId로 참조하고 원천 기록을 복제하지 않는다
    CAREER_ACTIVITY("title body activityType date endDate experienceId role skillTags achievements links visibility tags", "title activityType date"),
    // 취업·이직 지원 관리(docs/design 04 FD-88 후보). 공고 자동 수집·자동 지원은 하지 않는다
    JOB_APPLICATION("title company postingUrl employmentType workType salaryRange deadline appliedDate interviewDate status body", "title company status"),
    // 이력서·경력기술서·포트폴리오의 고정 버전(PR-25, docs/design 06 career_document_version). 서버가 지금 저장된 내용을 복사해 만들고 고치지 않는다
    DOC_VERSION("document number label note language content", "document number content"),
    CONTACT("name relation email favorite accountId accountNickname", "name"),
    NOTIFICATION("title kind link read", "title kind link"),
    // 사용자가 지운 마감·루틴 알림의 ID 표지(PR-09 후속). 서버만 만들며 record_id가 알림 ID다. removeAfter 이후 DueReminders가 정리한다. 내보내기에는 싣지 않는다
    DISMISSED_REMINDER("removeAfter", "removeAfter"),
    REPORT("title body date category parentId", "title date"),
    TICKET("title body category screen appVersion platform viewport userAgent", "title body"),
    // 운영자만 보는 문의의 심각도·묶기·처리 번호(관리자 운영 설계 6-6). 주인은 시스템이고 record_id가 문의 ID다
    TICKET_TRIAGE("severity duplicateOf ref", ""),
    CONTENT("title body kind where live", "title body kind"),
    NOTICE("title body from to published popup", "title body"),
    AUDIT("action target actor detail", "action target actor"),
    // 서버만 만드는 신고(IMP-101): 채팅은 roomId·messageId·senderId·messageBody·sentAt·reason, 댓글은 commentId를 더하고, 이용자는 targetUserId·reason만 갖는다
    MODERATION("communityId postId reason", "communityId postId reason"),
    GROUP("title description", "title"),
    COMMUNITY("title desc emoji category joinPolicy visibility capacity deadline", "title joinPolicy visibility capacity"),
    POST("title body", "body"),
    COMMENT("body", "body"),
    CHALLENGE("title desc startDate days verify minMinutes windowStart windowEnd openRecords", "title startDate days"),
    SETTING("value", "value");

    private final Set<String> fields;
    private final Set<String> required;

    FeatureType(String fields, String required) {
        this.fields = split(fields);
        this.required = split(required);
    }

    public Set<String> fields() { return fields; }
    public Set<String> required() { return required; }

    private static Set<String> split(String value) {
        return Arrays.stream(value.split(" ")).filter(name -> !name.isEmpty()).collect(Collectors.toUnmodifiableSet());
    }
}
