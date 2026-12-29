# 선배 2차 설계: 면접 후기·선배의 하루·신뢰 지표·대시보드·감사와 등급·이직 알리기·숨김 풀기

## 1. 상태

- 상태: 설계. 구현하지 않았다. 작업자 판단은 사용자 검토 전이다.
- 작성일: 2026-12-29. 기준 커밋: `7c2e353f`
- 결정 번호: DEC-394~400. Flyway: V39(실제 번호는 구현할 때 다음 빈 번호)
- 근거: [설계 16](../../design/16-mentor-feature-details.md) ②③⑤⑥⑭㉑, [선배 1차 설계](2026-12-26-mentor-design.md)
- 위에 얹는 설계: [관리자 검토·제재](2026-12-29-admin-moderation-design.md)(V24 임시 가리기, V25 제재), [1:1 질문 등](2026-12-29-mentor-questions-design.md)(V37), [빈 곳 보강](2026-12-29-gap-followups-design.md)(프로필 사진), [설정 저장](2026-12-29-settings-persistence-design.md)(`mentorNotices`)

아래에서 `BE`는 `backend/src/main/java/kr/timebar/diary`, `FE`는 `frontend/src`다.

## 2. 의도·목표·제외 범위

**의도.** 준비하는 사람이 면접 경험과 선배의 실제 하루를 보고, 믿을 만한 선배를 알아본다. 선배는 할 일을 한곳에서 본다. 운영자는 잘못 숨긴 글을 되돌린다.

**목표:** 면접 후기, 선배의 하루, 신뢰 지표, 선배 대시보드와 7일 미답변 알림, 감사 표시와 활동 등급, 이직·퇴사 알리기와 '확인 중' 배지, 숨김 풀기.

**제외.** 1:1 질문·답변 템플릿·첨삭·스터디(다른 설계). 선배 순위표, 지표로 정렬, 회사별 후기 통계, 감사의 자유 문장, 유료·보상, AI, 메일·푸시, 관리자 인증 이력 화면(설계 16 ②의 '기록', 다음에).

## 3. 지금 상태

- 글은 `mentor_post`(`TIP`·`QUESTION`), 답글은 `mentor_reply`다(`backend/src/main/resources/db/workspace/V21__mentor_content.sql`). 신고·숨김·도움됐어요·계정 삭제(`BE/mentor/MentorContentService.java:515` `forget`)가 이 표를 읽는다.
- 서버와 화면의 여러 곳이 `TIP`과 그 밖(질문) 둘로 나눈다(같은 파일 `:52`, `:195`, `:376`, `:544`, `FE/views/mentor/MentorListView.vue:41`).
- 작성자 표시는 `BE/mentor/MentorView.java`의 `author` 한 곳에서 만든다. 화면 배지는 '인증 선배'·'인증 만료' 둘이다(`FE/components/mentor/MentorAuthor.vue`).
- 늦게 만드는 알림은 `BE/contract/NotificationRefreshController.java:26`에 모인다. 선배 만료 알림이 그 방식이다(`BE/mentor/MentorExpiryReminders.java`).
- 선배 신고 처리는 `HIDE`·`IGNORE`·`WARN`·`REVOKE`다. 1차 설계는 숨김 풀기를 만들지 않았다.
- `/mentors/:userId`는 선배 경로의 마지막이다(`FE/router/index.js:315-319`).
- 계정 파기는 선배 신청·프로필 행을 지운다(`BE/operations/AccountPurge.java:51-53`).

## 4. 검토한 방식

| 주제 | 방식 | 판단 |
|---|---|---|
| 후기·하루 저장 | A. `mentor_post`에 종류 `EXPERIENCE`·`DAY`와 칸 추가 | **선택.** 신고, 임시 가리기, 차단, 댓글, 도움됐어요, 파기를 다시 만들지 않는다. 종류로 나누는 곳을 고쳐야 한다 |
| | B. 종류별 새 표 | 위 기능을 표마다 또 만든다 |
| 선배의 하루 내용 | A. 가린 뒤의 사본만 서버에 보낸다 | **선택.** 원본을 고치지 않고, 가린 내용이 서버에 가지 않는다 |
| | B. 원본 일정 ID를 참조하고 읽을 때 가린다 | 원본을 고치면 공개 내용이 바뀌고 새는 길이 생긴다 |
| 신뢰 지표 | A. 읽을 때 계산 | **선택.** 숨김·삭제가 바로 반영된다. 프로필 한 화면에서만 쓴다 |
| | B. 집계 표와 주기 작업 | 지금 규모에 필요 없다 |

## 5. 결정

### 5-1. 사용자 결정

- 2026-12-29: 선배 2차 이후 기능은 모두 설계한다.
- 2026-12-29: 프로필 사진은 닉네임이 보이는 곳 모두에 보이고 차단한 사이에는 안 보인다. 익명·작성자 가림에는 싣지 않는다.
- 2026-12-29: 커뮤니티 이용 정지 중인 계정의 제한과, 로그인 만료 때 쓰던 글의 탭 보관·복원을 새 화면에도 적용한다.
- DEC-27: 익명 작성자는 관리자가 신고 처리 때만 확인한다.

### 5-2. 작업자 판단(사용자 검토 전)

#### DEC-394 면접 후기

- 로그인한 누구나 쓴다. 선배 인증은 필요 없다. 규칙 동의, 금칙어, 연락처 확인 창, 차단, 제재 차단은 1차와 같다. 하루 3개.
- **익명이 기본**(끌 수 있음). 쓴 뒤에는 바꾸지 못한다. 익명 질문의 규칙(응답·알림·감사에 작성자 없음, 계정 상태·차단으로 숨기지 않음, 작성자 확인 뒤에만 자격 해제)을 그대로 적용한다. 작성자 댓글은 '글쓴이'로 보인다(답글의 `author.kind`에 `author` 추가, `replyView`와 `mentorContent.mjs`의 `authorLabel`). 후기·하루의 댓글 알림은 팁과 같이 보내지 않는다.
- 이름을 밝힌 후기는 팁처럼 닫힌 계정이면 숨긴다.
- 칸: 제목(100자), 직무 대분류, 전형 단계(서류·과제/코딩 테스트·1차 면접·2차 면접·임원 면접·기타), 질문 유형(직무 역량·경험/프로젝트·인성/컬처·상황 대처·기타, 1개 이상), 준비 방법(2,000자), 느낀 점(본문 5,000자). 주제는 서버가 '면접'으로 정한다.
- **회사 이름은 선택이고 기본은 비움**(80자). 채우면 로그인한 모두에게 보인다. 익명이면 "회사 이름과 직무를 함께 적으면 누구인지 짐작할 수 있어요"를 보인다. 인증한 회사와 대조하거나 '인증' 표시를 붙이지 않는다.
- **기밀 안내:** "실제 문제 원문이나 회사 내부 정보는 쓰지 마세요"를 양식 위에 두고 확인 칸을 체크해야 올린다. 서버도 확인한다. 상세에는 "한 사람의 경험이며 회사의 공식 정보가 아니에요"를 보인다.
- **신고:** 1차의 다섯 사유를 그대로 쓴다. **임시 가리기:** 관리자 설계 DEC-277의 30일 가리기가 글 대상이므로 그대로 적용된다.
- 검색은 제목·본문·회사 이름·준비 방법. 최신순·도움순, 직무 거르기.
- 프로필의 활동과 신뢰 지표에는 **이름을 밝힌 후기도 넣지 않는다**(숫자 변화로 익명 작성자가 드러나는 길을 없앤다).

#### DEC-395 선배의 하루

- 유효한 선배만 쓴다. 이름을 밝히며 익명은 없다. 하루 3개.
- 날짜를 고르면 그날의 내 일정, 계획 블록, 끝낸 기록을 **이 브라우저에서** 불러온다. 하루 경계는 계정 시간대와 하루 시작 시각을 따른다(`FE/features/planner/dayData.js`). 메모, 업무일지, 다이어리, 참석자, 장소, 첨부, 남이 공유한 일정은 불러오지 않는다. 시연 일정(`origin: 'demo'`)은 이 화면이 거른다.
- **모든 항목은 꺼진 채 시작한다.** 켜면 제목 칸에 '일정'(실제 기록은 '기록')이 채워지고 설명은 빈 칸이다. 분류 이름은 자동으로 넣지 않는다. 원래 제목은 편집 화면에만 옆에 보이고, 원하면 고쳐 쓴다.
- 서버에는 켠 항목의 `{계획|실제, 시작 분, 끝 분, 제목 60자, 설명 200자}`만 보낸다(최대 40개). 원본 ID, 원래 제목, 날짜는 보내지 않는다. 원본은 바꾸지 않는다.
- 로그인 만료 때의 탭 보관(입력 안전 설계 DEC-342)에는 켠 항목의 공개 제목·설명·시각(계획·실제 구분 포함)만 담고, 하루의 제목·소개·직무를 함께 담는다. 원래 제목, 원본 ID, 날짜, 끈 항목은 담지 않는다.
- 하루 전체에 제목(100자), 소개(본문, 필수), 직무 대분류를 둔다. 주제는 서버가 '직무 소개'로 정한다.
- 올리기 전에 '남이 보는 모습' 미리 보기를 거친다.
- 수정은 올린 사본을 고친다. 원본을 다시 불러와 덮어쓰지 않는다.
- 자격·탈퇴·숨김·임시 가리기는 팁과 같다. 목록은 '하루' 탭에서 직무로 거른다.
- 모양은 시작 시각 순 목록이다. 계획은 점선 테두리와 '계획', 실제는 채움과 '실제'를 함께 쓴다(DESIGN.md).

#### DEC-396 신뢰 지표

공개 프로필에만, 로그인한 사용자에게 보인다. 목록 정렬·추천에 쓰지 않는다. 읽을 때 계산하며 **보는 사람에 따라 값이 달라지지 않는다**(차단 조건을 넣지 않는다).

공통 제외: 삭제·숨김·임시 가림 중인 글과 답글, 숨긴 글에 달린 답변, 모든 면접 후기, 본인의 반응.

| 지표 | 계산 | 표시 |
|---|---|---|
| 채택 답변 | 이름을 밝힌 질문은 **질문자 한 사람당 1**(파기한 질문자는 모두 합쳐 1), 익명 질문은 질문마다 1 | 숫자 |
| 도움 받은 사람 | 팁·답변·하루의 도움됐어요를 누른 **서로 다른 사람 수**. 익명 질문의 작성자가 그 질문의 답변에 남긴 반응과 1:1 반응은 숫자와 등급에서 뺀다 | "도움됐어요를 남긴 사람 {n}명" |
| 첫 답변 시간 | 최근 90일, 올라온 지 7일 안에 답한 공개 질문의 (답변 시각 - 질문 시각) 가운데 값. 표본 5개 이상 | "보통 하루 / 사흘 / 일주일 안에 답해요". 모자라면 없음 |
| 최근 활동 | 최근 30일 안에 팁·답변·하루를 올렸다 | 참일 때만 "최근 활동" |

- 익명 질문은 질문자별로 묶지 않는다. 묶으면 두 익명 글의 작성자가 같다는 것이 드러난다. 그래서 익명 질문의 채택은 숫자에만 보이고 **등급에는 넣지 않는다.**
- 7일이 지난 질문에 답한 것은 시간 표본에서 뺀다. 밀린 질문에 답할수록 손해 보지 않게 한다.
- **새 선배:** 위 제외를 적용한 팁·답변·하루가 3개 미만이면 숫자를 모두 숨기고 "새 선배"만 보인다.
- "어떻게 계산하나요?"를 펼치면 위 규칙과 등급 계산법을 쉬운 문장으로 보인다.

#### DEC-397 선배 대시보드와 7일 미답변 알림

- `/mentors/dashboard`. 승인받은 적이 있는 계정만. 선배 메뉴 머리의 '선배 대시보드' 링크로 간다. 만료·해제 상태면 '답을 기다리는 질문'과 1:1 칸을 숨기고 다시 인증 안내를 보인다. 프로필이나 답변 주제가 없으면 질문 칸에 '답변 주제를 정하면 질문이 보여요 [프로필 쓰기]'.
- **답을 기다리는 질문:** 내 답변 주제에 속하고 직무가 내 인증 직무이거나 '기타'이며, 보이는 답변이 없고, 내가 쓰지 않은 질문. 최근 90일, 오래된 순 20개.
- **이번 주**(계정 시간대 월요일부터): 내 팁·답변·하루 수, 받은 도움됐어요, 채택, 받은 감사.
- **인증 상태:** 만료까지 남은 날, '확인 중', 다시 인증 링크.
- **1:1 신청:** 1:1 설계의 `GET /api/mentor/directs?box=received`를 읽는다. 그 기능이 없으면 칸도 없다. 첨삭·스터디 칸은 그 설계가 정한다(확인 안 함).
- **7일 미답변 알림:** 앱이나 알림함을 열 때 만든다(지금의 만료 알림 방식). 대상은 자격이 유효하고 프로필이 '공개'인 선배다(쉬는 중 제외). 위 조건의 질문 가운데 올라온 지 7~30일인 것을 **주에 한 번, 개수만** 알린다. ID는 `due:mentor-unanswered:{ISO 주}`라 다시 만들지 않고, 지우면 그 주에는 다시 오지 않는다. 0개면 만들지 않는다.
- 이름을 밝힌 질문에는 차단을 적용한다. 익명 질문은 차단으로 빼지 않는다(1차 규칙).
- 알림은 `mentorNotices`를 따른다.

#### DEC-398 감사 표시와 활동 등급

- **감사:** 질문자가 내 질문의 답변에 **답변당 한 번**, 문구 셋 중 하나를 고른다. 채택 여부와 상관없다. 바꾸거나 되돌리지 않는다.
  - `DIRECTION` 덕분에 방향을 잡았어요 / `PREPARE` 준비에 도움이 됐어요 / `TIME` 시간 내 주셔서 고마워요
- **받은 선배와 보낸 질문자만 본다.** 고정 문구라 신고 대상이 늘지 않는다. 알림은 "답변에 감사가 도착했어요"(`mentorNotices`)이고 질문자 이름을 넣지 않는다. 익명 질문도 같다.
- 지운 질문, 숨긴 답변, 이름을 밝힌 질문의 차단 관계에는 보내지 못한다. 제재 중에는 막는다.
- **등급:** 점수 = **이름을 밝힌 질문의** 채택 × 3 + 도움 받은 사람 × 1(둘 다 DEC-396의 중복 제거 값). 글 수와 감사 수는 점수에 넣지 않는다.

| 등급 | 조건 |
|---|---|
| 새 선배 | DEC-396의 '새 선배' |
| (표시 없음) | 아래에 못 미침 |
| 활발한 선배 | 점수 10 이상, 최근 90일 활동 |
| 믿고 보는 선배 | 점수 40 이상, 이름을 밝힌 질문의 채택 5 이상, 최근 90일 활동 |

등급은 프로필에만 보인다. 저장하지 않고 읽을 때 정하므로 활동이 없으면 내려간다.

#### DEC-399 이직·퇴사 알리기와 '확인 중'

- 유효한 선배가 `/mentors/me`에서 '이직했어요' 또는 '퇴사했어요'를 알린다. 확인 창을 거친다. 퇴사 확인 창에는 "재직 상태를 공개 중이면 프로필에 '퇴사'가 바로 보여요."를 적는다.
- 배지는 **'인증 선배 · 확인 중'**이 되고 **회사 이름은 바로 숨긴다**. 답변·팁은 계속 쓸 수 있다(설계 16은 만료 때만 막는다).
- 퇴사는 프로필의 재직 상태도 '퇴사'로 바꾼다.
- 다시 인증은 지금의 신청 절차다(자격이 유효해도 언제든 신청할 수 있다). 퇴사한 사람은 퇴사한 회사 이름으로 그 회사의 경력증명서를 낸다. 승인되면 새 승인 값이 쓰이고 '확인 중'이 사라진다. 반려·취소면 그대로다.
- **알린 뒤 90일 안에 승인이 없으면 만료로 본다.** 실효 만료 = `min(원래 만료, 알린 시각 + 90일)`. 만료 예정 알림도 이 날짜를 따른다. '확인 중'에 만드는 만료 알림의 ID에는 실효 만료일을 붙여, 취소한 뒤 원래 날짜의 알림이 다시 만들어지게 한다.
- 잘못 알렸으면 대기 중인 신청이 없을 때 취소할 수 있다. 원래 만료와 회사 표시가 돌아온다. 퇴사로 바꾼 재직 상태는 프로필에서 직접 고친다.
- 응답의 `badge.state`는 `verified`를 유지하고 `checking: true`를 더한다. 옛 앱이 '인증 만료'로 보이지 않는다.

#### DEC-400 숨김 풀기

- `ADMIN_OPS`(최고 관리자 포함). 대상은 **종류와 ID**로 고른다(새 글 확인에서 신고 없이 숨긴 글도 있다). `POST`, `REPLY`, `PROFILE`, 1:1 설계의 `DIRECT`, `DIRECT_MSG`, `SESSION`, 첨삭·스터디 설계의 `REVIEW`(첨삭 요청)·`RCOMMENT`·`IVREQUEST`·`IVMENTOR`. 면접 후기는 `POST`다.
- 사유 1~200자 필수. 내 글은 처리하지 못한다. 작성자 자료가 지워진 것은 409.
- 되살리는 범위:

| 대상 | 결과 |
|---|---|
| 글·답글 | `VISIBLE`, 임시 가림 시각도 비운다. 원글이 숨겨져 있으면 답글은 계속 안 보이고 화면이 알려 준다 |
| 프로필 | `DRAFT`. 본인이 다시 공개로 저장한다 |
| 1:1 신청·메시지 | 가림 표시만 푼다. 그때 끝낸 대화는 다시 열지 않는다 |
| 질문 시간 | 가림 표시만 푼다. 취소한 것은 취소로 남고, 지난 시각이면 끝난 것으로 보인다(아래 '고칠 문장') |
| 첨삭·면접의 글 | 가림 표시만 푼다. 끝난 첨삭에서 이미 비운 사본은 돌아오지 않는다 |

- **작성자가 지운 글·답글**(제목·본문이 빈 숨긴 것)은 `VISIBLE`로 되살리지 않는다(409). 숨긴 목록에 '작성자가 지움'을 보이고 [숨김 풀기] 단추를 두지 않는다.
- **되살리지 않는 것:** 풀린 채택, 해제한 선배 자격, 닫은 신고. 같은 신고자는 다시 신고하지 못한다(지금의 한 사람 한 번).
- 작성자에게 알린다(늘). 글·답글은 그 글 링크와 '원하면 지울 수 있어요'를 함께 보낸다: `운영자가 숨겼던 내 글을 다시 보이게 했어요. 원하면 지울 수 있어요.` 신고자에게는 다시 알리지 않는다. 감사 `MENTOR_RESTORE {kind, reason}`, 익명 글에 작성자 ID를 적지 않는다.

### 5-3. 새 자료에 공통

| 항목 | 후기 | 하루 | 감사 |
|---|---|---|---|
| 규칙 동의·금칙어·연락처 확인 | 적용 | 적용(항목 제목·설명 포함) | 고정 문구 |
| 제재 중 쓰기·고치기(`SanctionGate`) | 막음 | 막음 | 막음 |
| 본인 삭제 | 가능, 새 칸도 비움 | 가능, 항목도 비움 | 없음 |
| 계정 삭제 | 행 삭제(댓글 포함) | 행 삭제 | 답변과 함께 삭제. 내가 보낸 것은 비움 |
| 신고·30일 가리기 | 1차 `POST` 대상 | 1차 `POST` 대상 | 대상 아님 |
| 도움됐어요 | `EXPERIENCE` | `DAY` | - |

## 6. 화면

공통: `Tb*` 컴포넌트, 새 색·반경 없음, 신호색을 쓰지 않는다. 상태는 `TbStateView`(로딩·빈·오류와 다시 시도·로그인·권한). 390·320px 한 열, 조작 대상 44px 이상, 가로 스크롤 없음. 확인 창은 `tbConfirm`, 닫으면 누른 단추로 포커스가 돌아온다.

| 경로 | 내용 | 권한·빈 상태 |
|---|---|---|
| `/mentors` | 탭에 '면접 후기', '선배의 하루' 추가(직무 거르기) | 빈: '아직 후기가 없어요 [후기 쓰기]' |
| `/mentors/write?kind=experience` | DEC-394 양식 | 로그인 |
| `/mentors/write?kind=day` | 날짜 고르기 → 항목 고르기·고치기 → 미리 보기 → 올리기 | 선배 아님: 인증 안내. 빈 날: '이 날은 올릴 일정·기록이 없어요' |
| `/mentors/experiences/:id`, `/mentors/days/:id` | 상세. 지금의 글 상세 화면 | 없음·가림: 지금의 '없는 글' |
| `/mentors/dashboard` | 인증 상태, 답을 기다리는 질문, 1:1 신청, 이번 주 | 승인 이력 없음: '선배 인증 뒤에 쓸 수 있어요'. `:userId`보다 앞에 등록 |
| `/mentors/:userId` | 등급, 지표, 계산법 펼침, '하루' 목록 | 지금과 같음 |
| `/mentors/me` | 이직·퇴사 알리기, '확인 중' 설명과 만료일 | 유효한 선배만 |
| 관리자 선배 신고 탭 | [처리 대기 \| 숨긴 글]. 행: 종류, 내용(후기·하루의 새 칸 포함), 작성자(익명은 '익명'), 숨긴 때, [숨김 풀기]. 작성자가 지운 것은 '작성자가 지움'이고 단추 없음 | 빈: '숨긴 글이 없어요'. 처리 뒤 포커스는 다음 행 |

```
/mentors/days/:id (320px)
+ 개발자의 평일            +
| 닉네임 [인증 선배]        |
| 소개 …                   |
| 09:00-10:00 [계획] 회의    |  <- 점선
| 09:10-10:20 [실제] 회의    |  <- 채움
|   설명 …                  |
```

- 선택 목록의 항목은 체크박스와 제목 `label`을 묶고, 제목 칸의 이름은 '{시각} {원래 제목} 공개 제목'이다. 항목 40개를 넘기면 나머지 체크를 막고 이유를 보인다.
- 감사는 답변 아래 '감사 남기기' 단추를 눌러 세 문구(라디오)를 고른다. 보낸 뒤 '감사를 남겼어요: {문구}'.
- 관리자 API 호출은 관리자 앱 모듈에만 둔다.

| 한국어 | 영어 |
|---|---|
| 면접 후기 / 선배의 하루 / 선배 대시보드 | Interview reviews / A mentor's day / Mentor dashboard |
| 실제 문제 원문이나 회사 내부 정보는 쓰지 마세요 | Don't post actual test questions or internal company information |
| 위 내용을 확인했어요 | I've read this |
| 한 사람의 경험이며 회사의 공식 정보가 아니에요 | One person's experience, not official company information |
| 회사 이름과 직무를 함께 적으면 누구인지 짐작할 수 있어요 | Company and role together may identify you |
| 글쓴이 | Author |
| 켠 항목만 올라가요. 원래 일정과 기록은 바뀌지 않아요 | Only checked items are posted. Your schedule and records don't change |
| 새 선배 / 활발한 선배 / 믿고 보는 선배 / 최근 활동 | New mentor / Active mentor / Trusted mentor / Recently active |
| 어떻게 계산하나요? | How is this calculated? |
| 7일 넘게 답을 기다리는 질문이 {n}개 있어요 | {n} questions have waited over 7 days for an answer |
| 덕분에 방향을 잡았어요 / 준비에 도움이 됐어요 / 시간 내 주셔서 고마워요 | You gave me direction / This helped me prepare / Thank you for your time |
| 확인 중 | Rechecking |
| {date}까지 다시 인증하지 않으면 인증이 만료돼요 | Verification expires unless you re-verify by {date} |
| 숨김 풀기 / 숨긴 글 | Restore / Hidden items |
| 작성자가 지움 | Deleted by author |
| 운영자가 숨겼던 내 글을 다시 보이게 했어요. 원하면 지울 수 있어요. | A moderator restored your hidden post. You can delete it if you like. |
| 재직 상태를 공개 중이면 프로필에 '퇴사'가 바로 보여요. | If your employment status is public, your profile shows 'Left' right away. |

## 7. API

모든 `/api/mentor/**`는 로그인한 사용자. 쓰기는 지금처럼 계정 행을 잠근다.

| 요청 | 내용 | 오류 |
|---|---|---|
| `GET /api/mentor/posts?kind=EXPERIENCE\|DAY` | 지금 목록에 종류 추가. **`kind`가 없으면 `TIP`·`QUESTION`만** 준다 | 400 |
| `POST /api/mentor/posts` `kind=EXPERIENCE` | `title, jobGroup, stage, questionTypes[], company?, prep, body, anonymous, confidentialAck: true` | 400(`anonymous` 없음 포함), 409(동의), 429, 403(제재) |
| `POST /api/mentor/posts` `kind=DAY` | `title, jobGroup, body, blocks[{lane, start, end, title, note}]`. 분 0~2880, `end > start`, 40개 | 400, 403, 429 |
| `PUT·DELETE /api/mentor/posts/{id}` | 지금 규칙. 종류별 허용 칸만 받는다. `anonymous`는 못 바꾼다 | 403, 404, 409 |
| `PUT·DELETE /api/mentor/helpful/{EXPERIENCE\|DAY}/{id}` | 지금 규칙 | 400, 404 |
| `PUT /api/mentor/replies/{id}/thanks` `{code}` | 질문자만 | 400, 403, 404, 409(이미) |
| `GET /api/mentor/users/{userId}` | `trust {newcomer, level?, accepted?, helpers?, firstAnswer?: DAY\|THREE_DAYS\|WEEK, recent}`, `days[]` 추가 | 404 |
| `GET /api/mentor/dashboard` | `{certification, waiting[], week}` | 403 |
| `POST /api/mentor/change` `{kind: MOVE\|LEFT}` | 알리기 | 403, 409(이미) |
| `DELETE /api/mentor/change` | 취소 | 404, 409(대기 신청) |
| `GET /api/admin/mentor/hidden?page` | `{items:[{kind,id,deletedByAuthor,title?,body,company?,stage?,questionTypes?,prep?,blocks?,anonymous,author?,hiddenParent,version?}], page, size, total}`. 숨긴 때는 알 수 있는 것만 | 403 |
| `POST /api/admin/mentor/hidden/{kind}/{id}/restore` `{reason}` | 204 | 400, 403, 404, 409(숨김 아님·내 글·지운 자료·작성자가 지움) |

답변 응답의 `thanks`는 그 답변의 선배와 질문자에게만 넣는다. 글 응답의 새 칸은 그 종류에만 넣는다.

## 8. 저장

`db/workspace/V39__mentor_insight.sql`(FK 없음, 더하기만)

```sql
ALTER TABLE mentor_post ADD COLUMN company VARCHAR(80) NULL;
ALTER TABLE mentor_post ADD COLUMN stage VARCHAR(20) NULL;
ALTER TABLE mentor_post ADD COLUMN question_types VARCHAR(100) NULL;
ALTER TABLE mentor_post ADD COLUMN prep VARCHAR(2000) NULL;
ALTER TABLE mentor_post ADD COLUMN day_blocks TEXT NULL;
ALTER TABLE mentor_reply ADD COLUMN thanks_code VARCHAR(10) NULL;
ALTER TABLE mentor_reply ADD COLUMN thanked_at DATETIME(6) NULL;
ALTER TABLE mentor_application ADD COLUMN changed_at DATETIME(6) NULL;
ALTER TABLE mentor_application ADD COLUMN change_kind VARCHAR(10) NULL;
```

- 새 표 없음. 지표·등급·대시보드는 저장하지 않는다. 색인은 지금 것으로 시작하고 MySQL 8.4의 실행 계획을 본다.
- **계정 삭제:** `forget`에서 후기·하루는 행까지 지운다. 도움됐어요 정리에 `EXPERIENCE`·`DAY`를 넣는다. 지우는 계정의 질문에 남는 남의 답변의 `thanks_code`·`thanked_at`은 비운다. 신청 행은 지금처럼 지워진다.
- **내려받기**(관리자 설계 6-7 `mentor`): `posts`에 새 칸, `replies`에 내가 받은 감사(질문자 식별자 없이), `thanksSent`(`postId`, 문구, 시각), `applications`에 `changedAt`·`changeKind`.
- **백업·휴지통:** 직접 백업 범위는 바꾸지 않는다. 휴지통에 넣지 않는다.

## 9. 고칠 파일·시험·수용 기준·배포

### 고칠 파일

| 묶음 | 파일 |
|---|---|
| 후기·하루 | V39, `BE/mentor/MentorContentService.java`·`MentorContentController.java`·`MentorValues.java`, `FE/views/mentor/MentorListView.vue`·`MentorWriteView.vue`·`MentorPostView.vue`, `FE/features/mentor/mentorClient.mjs`·`mentorContent.mjs`, `FE/router/index.js` |
| 지표·등급·감사 | 새 `BE/mentor/MentorTrust.java`, `MentorProfileService.java`, `MentorContentService.java`, `FE/views/mentor/MentorProfileView.vue` |
| 대시보드·알림 | 새 `BE/mentor/MentorDashboard.java`·`MentorUnansweredReminders.java`, `NotificationRefreshController.java`, 새 `FE/views/mentor/MentorDashboardView.vue` |
| 이직 알리기 | `BE/mentor/MentorStore.java`(읽을 때 실효 만료를 만드는 한 곳. 관리자 선배 목록은 `MentorReviewService.java:94`가 따로 읽으므로 '확인 중'과 실효 만료를 같이 보인다), `MentorView.java`, `MentorApplicationService.java`, `MentorReviewService.java`, `MentorAuthor.vue`, `MentorListView.vue`, `MentorProfileView.vue`, `MentorMeView.vue` |
| 숨김 풀기 | `MentorReportService.java`(또는 새 서비스), `FE/views/admin/AdminMentorReports.vue`, `FE/features/mentor/mentorReportAdmin.mjs` |
| 공통 | `MentorExport`(관리자 설계), 처리방침·약관 문구, `FE/store/locale` 사전, `docs/api/`, `frontend/scripts/frontend-api-contract.mjs`, `docs/database/current-database.md` |

**종류를 둘로 나누던 곳을 모두 고친다:** 도움됐어요 개수와 대상, 닫힌 계정 숨김, 하루 작성 한도(질문만 10개), 선배 자격 요구(팁·하루), 비익명 강제(팁·하루), 삭제 때 비우는 칸, `forget`의 도움됐어요 정리, 화면의 상세 링크·제목.

### 시험과 수용 기준

- 관리자: 회사 이름·준비 방법·하루 항목이 신고 상세, 새 글 확인, 숨긴 글 세 곳에 보인다.
- 등급: 익명 질문의 채택만으로는 오르지 않는다. 파기한 질문자의 채택은 합쳐 1.
- 익명 후기: 목록·검색·상세·알림·프로필·지표·신고·감사·새 글 목록 어디에도 작성자 ID·닉네임·`photoId`가 없다. 계정 정지·차단 뒤에도 그대로 보인다.
- 후기에 `anonymous`가 없으면 400이고 저장되지 않는다.
- `confidentialAck` 없음 400, 4번째 429, 제재 중 403, 금칙어(회사·준비 방법·항목 설명) 400.
- 하루: 켠 항목의 제목 기본값은 '일정'·'기록', 설명은 빈 칸. 시연 일정은 목록에 없다. 탭 보관에 원래 제목·원본 ID·날짜·끈 항목이 없다.
- 하루: 요청 본문에 끈 항목, 원래 제목, 원본 ID, 날짜가 없다(프런트 시험). 원본이 바뀌지 않는다. 범위·40개 초과 400, 선배 아님 403.
- 도움 받은 사람: 익명 질문 작성자가 그 질문의 답변에 남긴 반응, 1:1 '도움됐어요'는 숫자와 등급에 들어가지 않는다.
- 지표: 같은 질문자의 채택·반응 중복, 익명 질문, 숨김·임시 가림·삭제, 후기 제외, 표본 4개, 새 선배, 차단한 사람과 아닌 사람에게 같은 값, 등급 경계 9·10·39·40.
- 알림: 7일·30일 경계, 주 1회, 지운 뒤 재생성 없음, 쉬는 중·`mentorNotices` 끔·0개면 없음.
- 감사: 질문자 아님 403, 두 번 409, 제3자 응답에 `thanks` 없음, 파기 뒤 비움.
- 이직: 회사 이름 즉시 숨김, 90일 뒤 답변 403, 원래 만료가 더 이르면 그 날짜, 취소, 재승인 뒤 `checking` 없음.
- 숨김 풀기: 작성자가 지운 글·답글은 409이고 단추가 없다. 복원 알림에 글 링크와 지울 수 있다는 안내가 있고 그 링크에서 지울 수 있다.
- 숨김 풀기: DEC-400의 대상 전부, 프로필은 `DRAFT`, 채택·자격 안 돌아옴, 내 글·지운 자료 409, `ADMIN_OPS` 아님 403, 익명 작성자 미노출, 사용자 빌드에 관리자 호출 없음.
- MySQL 8.4에 V39 적용, 화면 320·390·1280, 키보드. 실행하지 못한 것은 `NOT_RUN`.

### 배포와 되돌리기

- 순서: 관리자·제재(V24·V25), 1:1(V37) 뒤. 1:1이 늦으면 대시보드의 1:1 칸, 1:1 숨김 풀기를 빼고 먼저 낼 수 있다. 첨삭·스터디(V38)가 늦으면 그 숨김 풀기 대상만 뺀다. V39 → 서버 → 사용자·관리자 화면. 처리방침 문구를 함께 낸다.
- 되돌리기: V39 칸은 남긴다. 옛 화면은 종류를 지정해 목록을 읽어 후기·하루가 목록에 나오지 않는다. 옛 서버는 '확인 중'을 몰라 회사 이름이 다시 보이므로, 되돌리기 전에 `changed_at`이 있는 승인을 확인한다.

### 앞 설계에서 고칠 문장

| 문서 | 지금 | 고칠 문장 |
|---|---|---|
| 2026-12-26 선배 | '숨김 풀기는 1차에서 만들지 않는다' | 끝에 '2차에서 만든다(DEC-400)' |
| 관리자 검토 DEC-275 | 선배 '숨김'(되돌리지 않음) | '숨김'(관리자가 풀 수 있음) |
| 관리자 검토 5-7 | '…답변도 안 보이고 되돌릴 수 없어요.' | '…답변도 안 보여요. 숨긴 글에서 다시 보이게 할 수 있어요.' / 'Answers are hidden too. You can restore it from Hidden items.' |
| 관리자 검토 DEC-275·5-6·6-1·6-2 | 선배 팁·질문 | 팁·질문·면접 후기·선배의 하루 |
| 설정 저장 `mentorNotices` | 답변·댓글·채택(1:1 설계가 넓힘) | 감사·답변 대기 알림도 추가 |
| 1:1 질문 '신뢰 지표·대시보드 설계' 안내 | `mentor_direct.helped_at`과 받은 신청을 읽어 쓴다 | 대시보드는 받은 신청만 읽는다. 지표·등급은 1:1 반응을 쓰지 않는다 |
| 입력 안전 DEC-342·6.3 보관 표 | 편집할 수 있는 칸 전부 | 선배의 하루 화면을 더하고 예외를 적는다: 켠 항목의 공개 제목·설명·시각만 |
| 설계 16 ③ | 평균 첫 응답 시간 | 첫 답변까지의 가운데 값(구간) |
| 1:1 질문 `mentor_session` | `status`(`SCHEDULED`·`CANCELLED`·`HIDDEN`) | `status`(`SCHEDULED`·`CANCELLED`)와 `hidden`. 숨김이 취소 여부를 덮지 않는다 |
| content-ops 서버 알림 번역 틀 | 값이 끼는 제목 목록 | `7일 넘게 답을 기다리는 질문이 {n}개 있어요` 추가 |
| 관리자 검토 신고 상세·새 글 목록 | 제목·본문 | `EXPERIENCE`는 `company, stage, questionTypes, prep`, `DAY`는 `blocks`도 보인다 |

## 10. 남은 확인

- **사용자만 정할 수 있는 것:** 계정이 없는 사람(후기에 적힌 회사 등)의 삭제·가림 요청을 받을 창구. 회사 이름이 담긴 후기의 약관·법률 검토. 둘 다 배포 전에 필요하다.
- 확인 안 함: 탭이 여섯 개가 될 때 320px의 `TbTabs`, 1:1·커뮤니티 정지·로그인 만료 보관의 구현 상태, 첨삭·스터디 설계의 대시보드 칸.
