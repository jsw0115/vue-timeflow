# 입력 보호 설계: 반복 일정 나누기, 프로필 저장, 로그인 만료 때 글 보관

## 1. 상태

- 상태: 구현함(2027-01-01, 브랜치 `feat/input-safety`, 07 RUN-425~RUN-427, 병합 전). 브라우저·앱 확인은 NOT_RUN(backlog IMP-135)
- 계획에서 정하거나 코드에 맞춘 것: [구현 계획의 "계획에서 정한 것"](../plans/2026-12-29-input-safety.md#계획에서-정한-것설계에-없거나-코드에-맞춘-값), [작업 기록](../../agent/records/2026-12-29-입력-보호/context-notes.md)
- 작성일: 2026-12-29
- 기준 커밋: `7c2e353f`
- 대상: IMP-072 (4)(5), IMP-076 (3), IMP-080 ②⑱, IMP-125의 '세션이 끝나면 쓰던 글이 사라짐'
- 번호: DEC-338~343
- Flyway: 새 마이그레이션 없음(지정 번호 V32는 쓰지 않는다)
- 관련 설계: `2026-12-29-people-connect-design.md`(288-d), `2026-12-29-photo-trash-design.md`(`trash=false`), `2026-12-29-user-2fa-sessions-design.md`

`FE`는 `frontend/src`, `BE`는 `backend/src/main/java/kr/timebar/diary`다.

## 2. 의도·목표·제외 범위

의도: 저장이 실패하거나 겹치거나 로그인이 끝나도, 적은 내용과 다른 기기의 값을 잃지 않는다.

목표

1. "이 회차부터" 저장은 전부 반영되거나 아무것도 반영되지 않는다. 다시 눌러도 일정이 하나 더 생기지 않는다.
2. 닉네임·시간대·하루 시작을 저장할 때 바꾸지 않은 값은 건드리지 않고, 같은 값을 다른 기기가 먼저 바꿨으면 알려 준다.
3. 글을 쓰던 중 로그인이 만료되면 보관했다가 같은 계정으로 로그인하면 다시 채운다.

제외

- 로그인하지 않은 상태의 시연 저장 방식(지금 그대로)
- 일정의 오프라인 저장, 일반 일괄 처리 API
- 탭을 닫거나 앱을 끈 뒤의 복원, 다른 기기로 옮기는 임시 저장, 자동 저장
- 프로젝트 캔버스(DEC-103 유지), 관리자 화면, 비밀번호·토큰·인증 코드·파일

## 3. 지금 상태(코드 확인)

### 3.1 나누기

- 화면이 새 일정 생성(`POST /api/schedules`)과 원본의 반복 끝내기(`PUT`)를 차례로 보낸다. 뒤 요청이 실패하면 새 일정을 지운다(`FE/features/records/scheduleStore.mjs:125-158`).
- 결과를 모르는 생성의 키, 남은 새 일정의 저장 막힘은 저장소 메모리에 있다(`scheduleStore.mjs:50,57,77`).
- 앞·뒤 반복은 화면이 계산한다(`FE/utils/recurrence.mjs`의 `splitRecurrence`). 서버에도 같은 회차 계산이 있다(`BE/feature/RecurrenceRule.java`의 `plannedDates`).
- 여러 기록을 한 트랜잭션과 멱등 키로 처리하는 앞선 예가 있다(`BE/records/RecordLinks.java`의 `placeTask`, `BE/common/IdempotencyKeys.java`). 같은 키의 조회는 생성·변경보다 먼저 한다.

### 3.2 프로필

- 화면이 최신 프로필을 읽고 바꾼 값을 합쳐 전체를 `PUT` 한다(`FE/features/records/dayBoundary.mjs:20,75-95`).
- `nickname`·`timeZone`은 `users`, `intro`·`dayStartHour`는 설정 기록 `profile`에 있다. 닉네임을 고치는 곳은 둘이다. 사용자의 프로필 저장(`BE/operations/SettingsService.java:128`)과 관리자의 계정 수정(`BE/operations/AdminService.java:132`)이며 둘 다 같은 계정 행을 잠근다(`SettingsService.java:207`, `AdminService.java:303`의 `lockedWithActor`). `timeZone`·추가 정보는 앞의 것만 쓴다. `PUT`은 `nickname`이 필수이고 추가 정보는 보낸 키로 통째로 바꾼다.
- 부르는 화면은 `FE/components/account/AccountProfile.vue`(닉네임)와 `FE/components/DayBoundarySettings.vue`(시간대·하루 시작) 둘이다.

### 3.3 로그인 만료

- 서버가 갱신을 거절하면 `clearSession()` 뒤 `sessionNotice.ended`를 켠다(`FE/features/auth/session.js:242`). `clearSession`은 `userId`를 바로 지우고, 여러 곳이 이를 보고 입력을 비운다(`features/records/failedSaves.mjs:45`, `features/chat/model/chatStore.js:242`).
- 안내 줄은 `FE/App.vue:205`, 로그인 화면은 `redirect` 질의를 따른다(`FE/views/auth/LoginView.vue:47`). 안내 줄의 로그인 링크에는 `redirect`가 없다.
- 로그아웃 직전에 화면이 할 일을 등록하는 방식이 이미 있다(`session.js:173-175`의 `onSignOut`).
- 앱은 로그인 값을 `sessionStorage`에 두지 않는다. Android 웹뷰가 파일로 남기기 때문이다(`session.js:6`).
- 업무일지·업무 보고는 사라졌다고 알리고(`sessionNotice.lostDraft`), 캔버스는 DEC-103(사용자 선택)에 따라 지우고 알린다.

## 4. 검토한 방식

### 4.1 나누기

| 방식 | 장단점 | 판단 |
|---|---|---|
| A. 두 요청 유지, 화면의 막힘을 저장하고 '남기기' 단추 추가 | 서버를 안 고친다. 되돌리기 경로가 계속 늘어난다 | 버림 |
| B. 서버의 나누기 요청 하나, 한 트랜잭션 | 중간 상태가 없다. 화면의 되돌리기 코드가 없어진다. API 하나 추가 | **선택** |
| C. 여러 작업을 묶는 일반 일괄 API | 다른 곳에도 쓸 수 있다. 지금 필요한 곳은 하나다 | 버림 |

### 4.2 프로필

| 방식 | 장단점 | 판단 |
|---|---|---|
| A. 프로필에 version | 값이 두 곳에 나뉘어 있어 version 자리가 새로 필요하고, 다른 칸을 바꾼 것도 충돌이 된다 | 버림 |
| B. 바꾼 값과 그 기준값만 보내 계정 잠금 안에서 비교 | 다른 칸끼리는 충돌이 없다. 마이그레이션이 없다 | **선택** |

### 4.3 글 보관 장소

| 방식 | 장단점 | 판단 |
|---|---|---|
| A. 메모리만 | 디스크에 남지 않는다. 새로 고치면 사라진다 | 앱·데스크톱에 선택 |
| B. `sessionStorage` | 이 탭에만 있고 새로 고쳐도 남는다. 기한·폐기를 직접 관리해야 한다 | 웹에 선택 |
| C. `localStorage`·IndexedDB | 탭을 닫아도 남아 공용 기기에 맞지 않다 | 버림 |

## 5. 결정

### 사용자 결정

- **DEC-341** (2026-12-29) 글을 쓰던 중 로그인이 만료되면 **이 탭에 보관했다가 같은 계정으로 다시 로그인하면 복원**한다. 다른 계정이면 버린다.
  - DEC-103의 '계정 본문을 브라우저에 쓰지 않는다'는 6.3의 대상 글에 한해 이 결정이 대신한다. 캔버스는 DEC-103 그대로다(작업자 판단).

### 작업자 판단(사용자 검토 전)

- **DEC-338 나누기는 서버 요청 하나다.** `POST /api/schedules/{id}/split`. 원본의 앞부분은 서버가 저장된 반복과 나누는 날짜로 계산하고, 뒷부분은 화면이 보낸 일정을 검증해 만든다. 둘 중 하나라도 실패하면 아무것도 바뀌지 않는다. DEC-168(사용자 선택)의 '반영되지 않은 것을 확인한 뒤에만 지운다'는 지우는 동작이 없어져 적용 대상이 사라진다. 결과를 모를 때 목록을 다시 읽는 것은 유지한다.
- **DEC-339 다시 보내기와 충돌**
  - 원본 `version`이 다르면 409이고 아무것도 만들지 않는다. 그래서 앞 요청이 늦게 도착해도 일정이 둘 생기지 않는다.
  - 결과를 모르면 **성공은 서버가 돌려준 결과로만 판정한다.** 같은 입력의 재시도는 같은 `Idempotency-Key`와 본문을 보내 처음 결과를 받는다. 목록을 다시 읽는 것은 화면 갱신용이다(다른 기기가 반복을 끝낸 것과 구별할 수 없다).
  - 결과를 모른 뒤 입력을 고쳤으면 **처음 키와 본문을 먼저 다시 보낸다**(지금 `createTail`의 방식, `scheduleStore.mjs:82-117`). 성공하면 받은 뒷부분을 `PUT /api/schedules/{id}`로 지금 입력에 맞춰 고친다. 409면 처음 요청은 반영되지 않은 것이므로 보통의 비교 화면을 보인다. 400이면 처음 것은 만들어지지 않았으므로 새 키로 지금 입력을 보낸다. 뒷부분 `PUT`의 충돌은 원본의 비교 화면으로 다루지 않는다.
  - **DEC-435(추천안 적용, 사용자 확인 전) 처음 키를 다시 보내지 않는 경우.** 결과를 모른 뒤 (a) 나누는 날짜가 달라졌거나 (b) 편집 창을 닫았다 다시 열었으면, 처음 키와 본문을 다시 보내지 않고 지금 입력을 새 키로 보낸다. 처음 요청이 반영돼 있었으면 원본 `version`이 달라 409가 되고 비교 화면을 보인다. 늦게 도착한 처음 요청도 같은 검사로 409가 되므로 뒷부분은 하나다. 같은 날짜로 창을 연 채 `다시 시도`하면 위의 순서를 그대로 따른다.
  - 처음 키로 받은 뒷부분의 `version`이 생성값(1)에서 바뀌어 있으면 `PUT`하지 않는다. 지금 입력과 이미 같으면 저장된 것으로 끝내고, 이 창이 앞서 보낸 `PUT`으로 바뀐 것이면 이어서 고친다. 그 밖에는 다른 곳에서 고친 것이므로 입력을 남기고 비교 화면을 보인다.
- **DEC-340 프로필은 바꾼 값만 저장한다.** 새 `PATCH /api/user/profile`. 항목마다 지금 값이 새 값과 같으면 통과, 기준값과 같으면 적용, 그 밖이면 요청 전체를 409로 돌려주고 아무것도 바꾸지 않는다.
- **DEC-342 보관 범위**: 6.3의 표. 긴 글과 여러 칸 입력을 서버에 저장하는 화면을 보관한다. 대상 화면은 **편집할 수 있는 칸 전부**(글, 선택, 날짜, 참석자·담당자의 계정 ID)를 정해 둔 목록으로 담는다. 비밀번호·인증 코드·파일·전화번호·이메일은 담지 않고, 담지 않은 칸은 채울 때 불러온 값 그대로다.
- **DEC-343 보관 규칙**
  - 장소: 웹은 `sessionStorage`, 앱·데스크톱은 메모리. 웹에서 쓰지 못하면 메모리에 둔다.
  - 시간: 보관한 때부터 1시간. 지난 것은 앱을 열 때, 읽을 때, 열려 있는 동안의 타이머에서 지운다.
  - 크기: 계정의 보관분 합계 200,000자. 넘으면 그 항목은 통째로 보관하지 않는다. 잘라 담지 않는다.
  - 폐기: 다른 계정 로그인·가입, 로그아웃(이 탭, 같은 계정의 다른 창), 탈퇴 신청, `버리기`·`보관한 내용 지우기`, 기한 경과.
    - 다른 창의 로그아웃 알림은 `session.js`의 `onmessage`가 하는 `userId` 검사(`:71`)보다 **먼저** 처리한다. 알림의 `userId`가 보관분의 `userId`와 같으면 지운다. 이 창의 로그인이 이미 끝나 있어도 지워야 하기 때문이다.
    - 다른 계정의 보관분은 새 로그인의 `userId`를 세션에 넣기 **전에** 지운다(`session.js:37-44`의 `show`). `userId`를 감시하는 화면이 앞 계정의 글을 보지 않게 한다.
  - 비밀번호 변경이나 다른 기기의 `모든 기기에서 로그아웃`으로 끊긴 경우는 화면에서 만료와 구별하지 않고 보관한다. 같은 계정으로 로그인해야만 화면에 나온다.

## 6. 화면

### 6.1 반복 일정 나누기

- 저장 중: 지금처럼 창을 잠근다. 성공하면 창을 닫고 새 일정을 고른다.
- 충돌(409): 지금의 비교 화면. 다시 저장했을 때 그 회차로 나눌 수 없으면 지금의 "원래 반복이 바뀌어…" 안내를 쓴다.
- 결과를 모름(시간 초과·끊김·5xx): 지금의 실패 문구와 `다시 시도`를 보인다. 입력은 남는다. 다시 보낼 때는 입력을 고쳤어도 처음 키·본문이 먼저다(DEC-339). 현장 메모 생성에도 적용한다(현장 입력 설계).
- 없어짐(404)·검증 실패(400): 지금의 저장 오류 표시. 입력은 남는다. 404는 원본을 다시 읽어 없을 때만 '삭제됨'으로 알린다(9절 배포).
- 없어지는 것: "새 일정이 남아 있을 수 있어 저장을 막았으니…" 막힘, 다시 확인 단추, 새 일정을 지웠는지 알리는 문구.
- 새 문구는 없다.

### 6.2 프로필·하루의 기준

- 저장 전에 다시 읽지 않는다. **편집을 시작한 때**(칸에 처음 손댄 때)의 값을 그 칸의 기준값으로 따로 잡아 두고, **손댄 칸만** 보낸다.
- 화면이 열린 채 프로필을 다시 읽으면 손대지 않은 칸의 값과 기준값만 새 값으로 바꾼다. 손댄 칸은 입력과 기준값을 그대로 둔다.
- 충돌이면 다시 읽어 '지금 값'을 안내에 보이고 **적던 값은 그대로 둔다.** 안내에 '지금 값'을 보인 칸만 그 값을 새 기준값으로 삼으므로, 한 번 더 저장하면 내 값이 반영된다. `DayBoundarySettings`는 상태가 바뀌어도 이때는 입력을 덮지 않는다.
- 다시 읽은 값이 기준값과 같으면(계정 잠금 409) 지금의 서버 오류 문구다.

| 한국어 | English |
|---|---|
| 다른 기기에서 닉네임이 바뀌었어요(지금: {value}). 내 값으로 바꾸려면 다시 저장해 주세요. | Your nickname was changed on another device (now: {value}). Save again to use yours. |
| 다른 기기에서 하루의 기준이 바뀌었어요(지금: {value}). 내 값으로 바꾸려면 다시 저장해 주세요. | Your day settings were changed on another device (now: {value}). Save again to use yours. |

### 6.3 보관 대상

'담는 것'은 주된 글 칸이다. 같은 편집 창의 선택·날짜 칸도 DEC-342대로 함께 담는다.

| 화면(파일) | 담는 것 |
|---|---|
| 다이어리 `views/diary/DiaryEntryView` | 날짜, 제목, 본문, 태그 |
| 할 일 `views/tasks/TaskDetailView` | 제목, 본문, 체크리스트 |
| D-Day `views/home/DdayDetailView` | 제목, 본문 |
| 일정 `views/events/EventListView`(새 일정·상세) | 범위, 날짜·시간, 제목, 설명, 반복 |
| 메모 `views/memo/MemoInboxView`, 루틴 `views/routines/RoutineListView` | 편집 창의 글 칸 |
| 글쓰기 `components/PostComposer`, 빠른 입력 `components/QuickCapture` | 종류와 글 칸(사람 연락처 칸 제외) |
| 업무일지 `views/work/WorkLogView`, 업무 보고 `components/workreport/*`, `components/ProjectReportPanel` | 저장 전 항목과 보고 글 |
| 업무 `components/WorkRecords`, `views/work/WbsView`, `views/work/WorkWikiView` | 제목, 본문 |
| 경력 `views/work/CareerDocsView`(`ResumeTemplateEditor`, `DocumentVersionPanel`의 버전 이름·바뀐 점 포함), `views/career/CareerActivitiesView`, `views/career/JobApplicationsView`, `components/PortfolioBundlePanel` | 글 칸(전화번호·이메일 제외) |
| 플래너 템플릿 `views/planner/PlannerTemplatesView` | 제목, 블록 글 |
| 업무 히스토리 `views/work/WorkHistoryView`, 공수 `views/work/LaborReportView` | 인계 창(연락처 칸 제외)과 공수 항목. 인계 문서·업무일지·업무 보고에서는 비밀번호로 보이는 줄(`features/work/secrets.mjs`)도 담지 않는다 |
| 커뮤니티 `views/community/CommunityBoardView`, `ChallengeView`, `JoinRequestView`, `components/CommunityCreateModal` | 글, 댓글, 소개, 신청 글 |
| 선배 `views/mentor/MentorWriteView`, `MentorPostView`, `MentorMeView` | 글, 댓글, 소개(회사·재직 확인 제외) |
| 선배의 하루 작성 화면(선배 인사이트 설계, DEC-394~400으로 더함) | 켠 항목의 공개 제목·설명·시각만. '편집할 수 있는 칸 전부'의 예외다 |
| 현장 입력 `views/field/FieldView`(현장 입력 설계, DEC-424~429로 더함) | 종류, 제목, 관찰 일시, 장소, 대상, 내용, 측정값 |
| 공유 `views/share/ShareGroupsView`, `components/share/TeamResults` | 제목, 설명, 결과 글 |
| 채팅 `features/chat` | 대화방별 쓰던 글(`drafts`)과 보내는 중·실패 메시지(`pending`) |
| 문의 `views/settings/SettingsSupportView` | 제목, 내용 |
| 프로필 `components/account/AccountProfile` | 닉네임과 그 **기준값**(비밀번호 칸 제외) |
| 저장 실패 알림 `features/records/failedSaves` | 남겨 둔 입력과 그 기준(`FailedSaves`에 적던 글 포함). 아래 규칙 적용 |

| 제외 | 이유 |
|---|---|
| 로그인·가입·비밀번호 찾기·2단계 인증·`PortfolioLinkPanel`·탈퇴·공개 포트폴리오의 칸 | 비밀번호·코드 |
| 파일 선택 전부 | 파일은 보관하지 않는다 |
| 주소록(`AccountAddressBook`), 친구 찾기, 대화 상대 입력, 신고(`ReportModal`), 가입 반려 사유, 선배 글 신고(`MentorReport`) | 남의 개인정보이거나 남에 관한 글 |
| 관리자 화면(`views/admin/*`, `features/admin/*`) | 남의 자료를 다룬다 |
| 캔버스 `views/planner/ProjectCanvasView` | DEC-103 |
| `CoFocusView`, `SharePreviewView` | 방 이름은 시연이고 `focus-together` 설계에서 방 만들기가 없어진다. 미리보기는 저장하지 않는다 |
| 알림 설정의 전화번호·인증 번호 | 연락처·코드 |
| 검색·필터(통합 수신함의 태그 검색 포함), 설정의 스위치·선택, 분류 이름, 기록 제목·일정 템플릿 같은 한 줄 입력 | 다시 넣기 쉽다 |

`failedSaves` 보관분에도 그 화면과 **같은 제외 칸 규칙(허용 목록)**을 적용한다. 입력 객체를 통째로 담지 않고, 제외한 화면의 실패 입력은 담지 않는다.

구현 때 입력이 새로 생긴 화면은 이 표에 대상이나 제외로 올린다.

### 6.4 보관·복원 동작

1. 로그인이 만료됐다고 판정하면 **`clearSession()` 전에** 열려 있는 화면에서 대상 칸을 동기로 모은다. 모으기 하나가 실패해도 로그인 종료는 끝까지 진행한다.
2. **손댄 화면만** 모은다. 새로 모은 것이 없으면 이미 있는 보관분을 지우지 않는다. 같은 계정의 항목은 기록별로 합치고, 아직 ID가 없는 새 입력은 임시 ID로 하나씩 구분한다(새 글 둘이 서로 덮지 않는다).
3. 로그인 전 화면에는 보관한 글이 보이지 않는다. 보관한 화면은 떠날 때 `버릴까요?`를 묻지 않는다.
4. 로그인 뒤 갈 곳은 `redirect`가 있으면 그곳, 없으면 보관할 때의 화면이다.
5. 화면은 자기 불러오기가 끝난 뒤 채운다. 저장은 자동으로 하지 않는다. **기록의 옛 `version`(프로필은 옛 기준값)을 그대로 둬**, 그사이 바뀌었으면 지금의 비교 화면(프로필은 6.2의 충돌 안내)으로 간다. **`version`이 없는 수정**은 편집 전에 불러온 원본도 함께 보관한다. 지금 서버 값이 그 원본과 다르면 자동으로 덮어 채우지 않고, 지금 값과 보관한 글을 함께 보여 사용자가 고르게 한다.
6. 채운 내용은 저장 전 상태다. 이동·새로 고침 때 나가기 확인을 한다(확인이 없는 대상 화면에는 더한다). 채웠다고 보관분을 지우지 않는다. DEC-343의 폐기 조건을 빼면 **저장 성공, `버리기`(나가기 확인의 버리기 포함), 기한 경과** 때만 지운다.
7. 아직 열지 않은 항목은 `FailedSaves`와 같은 자리에 줄로 보이고 `열기`·`버리기`를 준다. 기록이 지워졌으면 `열기` 대신 글을 읽기 전용으로 보이고 복사하게 한다.
8. 보관하지 못한 화면(크기 초과, 모으기 실패)은 지금처럼 동작하고 아래의 '보관하지 못함'을 알린다. 보관한 업무 글에는 `lostDraft`를 켜지 않는다.
9. **보내는 중이거나 결과를 모르는 생성**은 글과 함께 보낸 `Idempotency-Key`와 본문을 보관한다. 늦게 성공한 답이 오면 그 계정의 보관분을 지운다. 복원 뒤 저장은 처음 키·본문을 먼저 보낸다(DEC-339와 같은 순서). 대상 화면의 생성 중 서버가 키를 받는 것은 키를 만들어 보낸다. 키를 쓸 수 없는 생성은 채울 때 '이미 저장됐을 수 있어요'를 함께 알린다.
10. **채팅**은 `chat.drafts`(쓰던 글)와 `chat.pending`(보내는 중·실패, `chatStore.js:128-143`)을 모두 보관한다. `pending`은 대화방 ID, `clientMessageId`, 본문, 멘션 ID를 담고 '전송 실패'로 되살린다. 다시 보낼 때 같은 `clientMessageId`를 써 두 번 올라가지 않는다(`db/chat/V1__chat_schema.sql:49`의 유일 키). 늦게 성공하면 그 항목을 지운다.

상태: 빈(보관분 없음)이면 아무것도 보이지 않는다. 채우는 중에는 화면의 기존 로딩을 쓴다. 불러오기에 실패하면 보관분을 지우지 않고 다시 시도 뒤 채운다. 권한이 없어진 대상(탈퇴한 커뮤니티 등)은 '기록이 지워짐'과 같게 다룬다.

### 6.5 문구와 접근성

| 때 | 한국어 | English |
|---|---|---|
| 만료 안내(웹) | 로그인이 끝났어요. 적던 내용은 이 탭에 1시간 동안 보관해요. 같은 계정으로 로그인하면 다시 채워요. | Your session ended. We'll keep what you were writing in this tab for 1 hour. Sign in with the same account to get it back. |
| 만료 안내(앱·데스크톱) | 로그인이 끝났어요. 적던 내용은 앱을 켜 둔 동안 1시간까지 보관해요. 같은 계정으로 로그인하면 다시 채워요. | Your session ended. We'll keep what you were writing for up to 1 hour while the app stays open. Sign in with the same account to get it back. |
| 로그인 화면 단추 | 보관한 내용 지우기 | Delete kept writing |
| 보관하지 못함 | 로그인이 끝나서, 적던 내용 중 보관하지 못한 것이 있어요. | Your session ended and some of what you were writing couldn't be kept. |
| 채운 뒤 | 로그인 전에 적던 내용을 다시 채웠어요. 아직 저장되지 않았어요. | We restored what you were writing. It isn't saved yet. |
| 다른 계정 | 이 탭에 보관하던 내용은 다른 계정의 것이라 지웠어요. | The kept writing belonged to another account, so we deleted it. |
| 기한 지남 | 보관 시간이 지나 적던 내용을 지웠어요. | The kept writing expired and was deleted. |
| 키 없는 생성 | 이미 저장됐을 수 있어요. 목록을 확인한 뒤 저장해 주세요. | This may already be saved. Check the list before saving. |
| 단추 | 열기 · 버리기 · 복사 | Open · Discard · Copy |

- `DESIGN.md`에 따라 토스트를 쓰지 않는다. 지금의 `callout` 안내 줄과 화면 안 안내를 쓰고, 처리할 때까지 남긴다.
- 안내에는 글 내용과 계정 이름을 적지 않는다(열기 줄의 제목은 같은 계정으로 로그인한 뒤에만 보인다).
- 안내 줄의 `닫기`는 안내만 닫고 보관분을 지우지 않는다.
- 만료 안내는 `role="alert"`, 채움 안내는 `role="status"`다. 채움 안내로 초점을 옮긴다. `버리기`는 지금의 파괴 확인 창을 거친다.
- 390·320px: 안내 문장은 줄바꿈하고 단추는 아래로 쌓는다. 가로 스크롤이 없어야 한다.

## 7. API

### `POST /api/schedules/{id}/split`

- 머리글: `Idempotency-Key`
- 본문: `{ "version": 3, "date": "2026-01-14", "tail": { 일정 필드 } }`
- 검사: 원본이 내 일정(키가 없는 요청에서 아니면 404), `version` 일치(409), 원본이 반복이고 `date`가 첫 회차 **뒤의 실제 회차**(400), `tail`은 일정 생성과 같은 검사
- 처리 순서: `lockIfPresent`로 원본 행 잠금(`BE/feature/FeatureStore.java:167`, 없어도 계속) → 키 조회 → **키도 원본도 없을 때만 404** → `version`·날짜 검사 → 원본 반복을 `date` 전날에서 끝내고 앞선 예외만 남김(`splitRecurrence`의 `head`와 같은 규칙) → 뒷부분 생성. 잠금 전에는 일반 읽기를 하지 않는다. 그래야 앞 요청이 도는 중에 온 재시도도 잠금이 풀린 뒤 그 결과를 읽는다.
- 참석자 초대는 `people-connect` 288-d의 이어받기·알림 규칙이 보통의 생성·수정 후속 처리를 **대신한다**(이어받은 사람에게 초대 알림 없음, 원본 자르기로 다시 알리지 않음). 같은 트랜잭션이다.
- 288-d의 거절도 그대로다. 이미 이어받은 날짜는 400, 24시간 이어받기 한도는 429 `RATE_LIMITED`이고 어느 쪽이든 아무것도 바꾸지 않는다.
- 응답 201: `{ "original": 일정, "tail": 일정 }`
- 같은 키·같은 내용: `version` 검사보다 먼저 처음 결과를 돌려준다. 원본과 뒷부분은 선택 조회(`FeatureStore.optional`)로 읽어 지워진 쪽은 `null`이고, 둘 다 지워졌어도 404로 답하지 않는다. 같은 키·다른 내용은 409다. 요청 해시에는 경로의 원본 ID를 넣고, `resource_id`에는 뒷부분 ID를 둔다(원본은 경로에서 안다).
- 기존 일정 API는 그대로 둔다(옛 앱이 두 요청을 쓴다).

### `PATCH /api/user/profile`

- 본문: `{ "changes": { "nickname": "새 이름" }, "base": { "nickname": "옛 이름" } }`
- 받는 키: `nickname`, `timeZone`, `dayStartHour`. `changes`의 키는 `base`에도 있어야 한다. 저장값이 없는 `dayStartHour`는 0으로 비교한다.
- 검사: 바뀌는 항목만 지금과 같은 규칙으로 검사한다. 계정 행을 잠근 뒤 비교한다.
- 응답: `GET`과 같은 프로필. 충돌 409는 아무것도 바꾸지 않는다.
- `PUT`은 그대로 둔다(옛 앱).

`frontend/scripts/frontend-api-contract.mjs`와 `docs/api/`를 함께 고친다.

## 8. 저장

- 새 표·열·마이그레이션 없음. 나누기는 있는 일정 기록과 `idempotency_key`를 쓴다.
- 계정 삭제·내려받기·백업: 서버에 새로 쌓는 자료가 없어 지금 처리 그대로다. 브라우저 보관분은 내려받기·백업에 들지 않는다.
- 휴지통: 새 화면은 나누기에서 아무것도 지우지 않는다.
- 브라우저: 웹의 `sessionStorage` 키 `timeflow.kept.v1` 하나에 `{ userId, entries: [{ key, path, label, at, data, base, sent }] }`(`base`는 옛 `version`·기준값·원본, `sent`는 9항의 키·본문). 앱·데스크톱은 같은 모양을 메모리에 둔다. 로그에 남기지 않는다.

## 9. 고칠 파일·시험·수용 기준·배포

### 고칠 파일

| 영역 | 파일 |
|---|---|
| 서버 나누기 | `BE/records/ScheduleController.java`, `BE/records/RecordLinks.java` |
| 서버 프로필 | `BE/contract/UserProfileController.java`, `BE/operations/SettingsService.java` |
| 화면 나누기 | `scheduleStore.mjs`(요청 하나, `createTail`의 재전송 방식은 split 요청에 옮기고 `leftover`·`recheckSplit`·`splitting` 삭제, 로그아웃 시연 경로 유지), `views/events/EventListView.vue`, `features/records/failedSaves.mjs`(`orphan` 분기 삭제) |
| 화면 프로필 | `dayBoundary.mjs`(`save`를 `PATCH`로, 저장 전 읽기 삭제), `AccountProfile.vue`, `DayBoundarySettings.vue` |
| 보관 | 새 `features/auth/keptDrafts.mjs`(등록·모으기·꺼내기·폐기와 화면용 도우미 하나), `session.js`, `App.vue`, `LoginView.vue`, `FailedSaves.vue`, 6.3의 화면들, 번역 사전 |

화면마다 따로 만들지 않고 `keptDrafts`의 도우미 하나(담을 칸 읽기, 채우기)를 등록한다.

### 시험

- 서버(`ScheduleSplitTest`): 성공, 첫 회차·회차 아닌 날짜·남의 일정·옛 version 거절, 뒷부분 검증 실패 때 원본이 그대로, 같은 키 재전송, 뒷부분·원본을 지운 뒤의 재전송, 고친 뒤의 재시도(처음 것 먼저), 동시 두 요청에 일정 하나, 횟수 종료·예외 옮기기가 화면 계산과 같음
- 서버(프로필): 다른 칸 두 변경이 모두 남음, 같은 칸 409와 무변경, 이미 같은 값 통과, 금지어, `intro` 보존, 옛 `PUT`
- 화면: `tests/schedule-store.test.mjs`의 나누기 시험을 새 동작으로 바꿈, `tests/conflict-save-delete.test.mjs`·`failed-saves.test.mjs`·`account-profile.test.mjs`
- 화면(새 `tests/kept-drafts.test.mjs`): 만료에서만 보관, 로그아웃·다른 창 로그아웃·다른 계정에서 폐기, 1시간·크기 한도, 비밀번호 칸 미포함, 옛 version 보존, 로그인이 끝난 창에서 받은 로그아웃 알림, 새 입력 둘의 구분, 채운 뒤 저장 전까지 유지, 보내는 중 생성·채팅의 중복 없음, `failedSaves`의 제외 칸, 앱에서는 `sessionStorage`에 쓰지 않음
- 브라우저 확인: 다이어리·일정·글쓰기·채팅에서 만료 → 로그인 → 복원, 390·320px, 키보드. 앱·데스크톱은 따로 적는다.

### 수용 기준

1. 나누기가 어느 단계에서 실패해도 원본과 일정 수가 요청 전과 같다.
2. 응답을 잃은 뒤 몇 번 다시 눌러도 뒷부분 일정은 하나다.
3. 한 기기의 닉네임 저장과 다른 기기의 시간대 저장이 둘 다 남는다. 같은 항목의 충돌은 덮지 않고 알린다.
4. 대상 화면의 글은 만료 뒤 같은 계정 로그인에서 다시 채워지고 저장 전 상태다.
5. 다른 계정, 로그아웃, 1시간 경과 뒤에는 보관분이 남지 않는다.
6. 보관분에 비밀번호·토큰·파일이 없다.

### 배포와 되돌리기

- 순서: 서버(새 API 둘) 먼저, 그다음 웹·앱. 새 화면은 옛 서버에서 새 API를 쓸 수 없다.
- 새 화면이 옛 서버를 만나면(서버를 먼저 되돌린 경우 포함) 새 경로의 404·405를 **기록 삭제로 알리지 않는다.** split의 404는 원본을 다시 읽어 있으면 일반 저장 실패로, `PATCH`의 404·405도 저장 실패로 보이고 입력을 남긴다(`recordClient.mjs:8`은 지금 404를 `notFound`로 읽는다).
- 사람 연결(V26)·휴지통(V28)보다 **반드시 먼저** 구현한다. 두 설계는 split API를 전제로 하며 `splitFrom`·`trash=false`를 만들지 않는다. 초대 이어받기와 `split_from` 채우기는 V26을 구현할 때 split API에 더한다.
- 옛 앱의 `PUT` 프로필 저장은 지금처럼 동작하므로, 목표 2는 새 화면끼리만 성립한다.
- 옛 앱은 계속 두 요청으로 나눈다. 그 나누기는 초대를 이어받지 않고(새 참석자로 처리), 되돌려 지운 일정은 휴지통에 보일 수 있다.
- 되돌리기: 화면을 먼저, 서버를 나중에 되돌린다. 옮길 자료는 없다.

### 앞 설계에서 고칠 문장

| 문서·위치 | 지금 | 고침 |
|---|---|---|
| `people-connect` 288-d(139~141행) | 화면이 `splitFrom`·`splitDate`를 일정 생성에 붙임, 곧이어 원본 자르기 | `POST /api/schedules/{id}/split` 안에서 서버가 원본 ID·날짜를 알고 초대를 이어받는다. 앞뒤가 한 트랜잭션이다. 24시간 꼬리 10개 한도는 유지 |
| `people-connect` 288-d(144행), 320~321·416·448행 | 되돌려 지울 때 `trash=false`, 질의 2종 | 되돌려 지우지 않으므로 `splitFrom` 질의와 `trash=false`를 없앤다. `split_from` 열은 split API가 채운다 |
| `people-connect` 384·394·408·447행 | 삭제의 `trash=false`, `scheduleStore`의 `splitFrom`, 오프라인 분할 | split API와 그 시험으로 바꾼다. 일정은 오프라인 보관함을 쓰지 않는다(`store/appState.js`에서 할 일 저장소만 연결) |
| `photo-trash` 41·78·283·388행 | 나누기 되돌리기는 `trash=false` | 되돌리는 삭제가 없어 인자를 만들지 않는다 |
| `photo-trash` 421행 | 옛 화면의 되돌린 일정이 보일 수 있음 | 그대로 두고, 새 화면은 해당 없다고 덧붙인다 |

## 10. 남은 확인

- **다른 기기의 `모든 기기에서 로그아웃`(또는 로그인 하나 끊기)으로 끊긴 탭에도 적던 글이 1시간까지 남는다.** 지금의 갱신 거절과 `user-2fa-sessions` 6.5의 401에는 만료와 구별할 값이 없다. 남기지 않으려면 서버가 '끊음' 사유를 따로 돌려줘야 한다(사용자 검토).
- 보관 시간 1시간, 크기 200,000자, 6.3의 제외(신고 글, 주소록, 캔버스)는 사용자 검토 전이다.
- 대상 화면마다 모을 칸과 불러오기 뒤 채우는 자리는 구현 때 파일별로 확인한다(이 설계는 입력 칸 목록까지 확인했다).
- 모바일 웹이 뒤에 둔 탭을 다시 열 때 `sessionStorage`가 남는지는 확인 안 함.
- 데스크톱 앱의 창 닫기 확인에 보관 중인 글을 넣을지는 확인 안 함(지금은 캔버스만 묻는다).
