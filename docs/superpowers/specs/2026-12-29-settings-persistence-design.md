# 설정 저장 설계: 시작 화면·날짜 형식·한 주의 시작·알림 설정

- 작성일: 2026-12-29
- 상태: 설계. 작업자 판단은 2026-12-29 사용자 확정. 구현 안 함
- 기준 커밋: 8ee9cd46
- 쓰는 결정 번호: DEC-290~294 (결정 문서 `docs/design/12-decisions-and-open-issues.md`는 고치지 않았다)
- Flyway: 새 표가 없어 **V27은 비워 둔다**
- 앞 설계와의 의존: `2026-12-29-automation-bugreport-design.md`의 `automation` 설정 구역과 `auto:` 알림은 그대로 둔다. 알림 설정의 자동화 안내 줄은 그 설계가 먼저 구현돼 있을 때만 넣는다. `2026-12-29-admin-moderation-design.md`의 제재·문의 알림은 늘 받는다. 묶음 1·2에서 새 알림을 만들면 DEC-294의 분류를 따른다

경로 줄임: `BE/` = `backend/src/main/java/kr/timebar/diary/`, `FE/` = `frontend/src/`.

## 1. 의도·목표·제외 범위·하지 말 것

**의도.** 눌러도 저장되지 않는 설정을 실제 설정으로 바꾸고, 저장한 값을 화면과 알림이 따르게 한다.

**목표**

1. 시작 화면·날짜 형식·시간 형식·한 주의 시작이 계정(비로그인은 이 브라우저)에 저장되고 화면에 반영된다.
2. 알림 설정에는 실제로 알림이 생기는 항목만 남고, 켜고 끈 값이 알림 생성에 반영된다.
3. 방해 금지 시간에는 종 배지가 조용하다.

**제외 범위.** 메일·푸시·카카오톡 발송. 채팅 안 읽음 표시 설정. 일정 시작 전 알림 생성기. 서버가 저장하는 알림 제목의 날짜·시각 모양 바꾸기. 보고·통계의 주 기준 바꾸기. 관리자 앱. 새 의존성.

**하지 말 것**

- 설정하지 않은 계정의 날짜·시간 표시를 바꾸지 않는다. 기본값은 `auto`(지금 화면 그대로)다. 예외는 DEC-291의 월간 플래너 머리글 바로잡기 하나다.
- `SocialService.notify`나 알림 `kind`로 일괄 거르지 않는다. 운영 조치 알림이 같은 `kind`를 쓴다.
- 계정 설정값을 `localStorage`에 남기지 않는다(언어·테마의 DEC-104와 같은 방식: 탭 사본만).
- 설정 구역 전체를 덮어쓰지 않는다. 읽어서 내 키만 바꿔 `version`과 함께 보낸다.

## 2. 지금 상태

- 환경 설정의 시작 화면·날짜 형식·한 주의 시작은 화면 변수뿐이다(`FE/views/settings/SettingsEnvView.vue:20-22`). 저장 단추는 저장하지 않았다고 알린다(`:35-36,49,124-129`).
- 알림 설정의 채널·카카오 알림톡·카테고리·방해 금지는 화면 안 예시다(`FE/views/settings/SettingsNotificationsView.vue:10,58,67,98,110-172`). 마감·루틴 알림만 계정에 저장한다(`:109`, `FE/features/notifications/dueSettings.mjs`).
- 설정 저장은 `GET·POST /api/settings/{section}`이며 구역 목록에 `general`·`notifications`가 있다(`BE/operations/SettingsService.java:20,44,54,58`).
- 표시 언어는 `general` 구역에 합쳐 저장하고 탭 사본을 쓴다(`FE/store/locale.js:11-15`, `FE/features/i18n/localeAccount.mjs`).
- 마감·루틴 알림은 서버가 `notifications` 값을 읽어 만든다(`BE/records/DueReminders.java:67-68,115-117,176`).
- 플래너 기본 보기는 따로 저장하고 `/planner`가 그 보기로 넘긴다(`FE/store/plannerPreferences.js:32,49-64`, `FE/router/index.js:230`).
- 주의 첫 요일은 화면마다 다르다.

| 화면 | 첫 요일 | 근거 |
|---|---|---|
| 캘린더 | 일 | `FE/views/home/CalendarView.vue:85,109,135` |
| 다이어리 목록·작성 | 일 | `FE/views/diary/DiaryListView.vue:23,26`, `DiaryEntryView.vue:138,144`, `FE/features/diary/diarySummary.mjs:12` |
| 주간 플래너·주 이름 | 월 | `FE/store/plannerDate.js:71,89,120` |
| 월간 플래너 | 칸은 월, 머리글은 일 | `plannerDate.js:101`, `FE/views/planner/PlannerMonthlyView.vue:35`. 머리글과 칸이 하루 어긋난다 |
| 업무일지 달력 | 월 | `FE/components/worklog/WorkLogCalendar.vue:15`, `logEditor.mjs:94` |
| 지원 일정 달력 | 월 | `FE/views/career/JobApplicationsView.vue:42`, `FE/features/career/careerModel.mjs:191-196` |

- 알림을 만드는 곳은 DEC-294의 표가 전부다(채팅·랭킹·댓글 좋아요·일정 시작 알림을 만드는 곳은 찾지 못했다).

## 3. 검토한 방식

| 주제 | 방식 | 판단 |
|---|---|---|
| 저장 위치 | A. 기존 `general`·`notifications` 구역 | **선택.** API·삭제·내려받기가 이미 있다 |
| | B. 전용 표(V27) | 값 몇 개에 표와 API를 새로 만들 이유가 없다 |
| | C. 브라우저만 | 기기마다 달라지고 서버 알림이 따를 수 없다 |
| 방해 금지 | A. 종 배지만 숨김 | **선택.** 푸시가 없어 '울리는 것'은 배지뿐이다. 알림이 늦거나 사라지지 않는다 |
| | B. 그 시간에 만들지 않음 | 루틴·마감 알림은 구간이 지나면 다시 생기지 않는다 |
| | C. `showAfter`로 미룸 | 숨은 사이 `expiresAt`이 지나면 처리할 수 없다 |
| 시작 화면 | A. `/`를 언제나 넘김 | 오늘 탭·로고·뒤로 가기가 오늘로 갈 수 없게 된다 |
| | B. 앱을 열 때와 로그인 직후만 | **선택** |

## 4. 결정

### 사용자 결정

- 직접 백업의 범위는 지금대로 둔다. 이 설계는 직접 백업을 바꾸지 않는다.

### 작업자 판단(2026-12-29 사용자 확정)

**DEC-290 저장.** 새 표 없이 계정 설정 구역에 넣는다. 값은 화면 글자가 아닌 식별자다.

| 구역 | 키 | 값 | 없을 때 |
|---|---|---|---|
| `general` | `startScreen` | `home` `planner` `tasks` `stats` | `home` |
| `general` | `dateFormat` | `auto` `dot` `iso` `long` | `auto` |
| `general` | `timeFormat` | `auto` `24` `12` (문자열) | `auto` |
| `general` | `weekStart` | `auto` `mon` `sun` | `auto` |
| `notifications` | `shareNotices` | boolean | `true` |
| `notifications` | `mentorNotices` | boolean | `true` |
| `notifications` | `quiet` | `{ on, from: "HH:mm", to: "HH:mm" }` | `{ on: false, from: "22:00", to: "07:00" }` |

- 바꾸는 즉시 저장한다. 표시 언어·마감 알림과 같은 방식이며 '저장하기' 단추와 떠날 때 묻기는 두 화면에서 없앤다.
- 로그인: 서버 값이 원본이고 새로 고침용 사본만 탭에 둔다(`FE/store/tabCopy.js`). 비로그인: `general` 네 값을 `localStorage` `timeflow.prefs.v1`에 둔다. 로그인해도 브라우저 값을 계정으로 옮기지 않는다.
- 저장 순서 줄은 **구역마다 하나**이고 그 구역을 쓰는 모든 곳이 함께 쓴다. `general`은 언어 저장(`FE/features/i18n/localeAccount.mjs`)과, `notifications`는 마감 알림 저장(`dueSettings.mjs`)과 같은 줄에 선다. 잇따라 바꿔도 자기 요청끼리 409가 나지 않는다. `appearance` 구역의 테마·점수 숨기기에도 같은 줄 규칙을 적용한다(DEC-332~337).
- `FE/store/displayPrefs.js`가 로그인 직후 두 구역을 읽는다. 환경 설정 네 값과 `shareNotices`·`mentorNotices`·`quiet`를 여기서 들고 저장한다. 헤더 배지는 설정 화면을 열지 않아도 `quiet`를 따른다.

**DEC-291 한 주의 시작.** 선택지는 `화면 기본값`·`월요일`·`일요일`이다. `화면 기본값`은 2절 표의 첫 요일을 그대로 쓰되 월간 플래너 머리글은 월요일로 바로잡는다. `월요일`·`일요일`을 고르면 2절 표의 모든 달력이 따른다. 머리글과 칸은 같은 함수에서 첫 요일을 받는다.

주간 플래너는 보이는 일곱 날이 바뀌므로 머리글·칸뿐 아니라 그 주의 계획·실제 합계(`FE/views/planner/PlannerWeeklyView.vue:50-52`)와 'N주차' 이름(`FE/store/plannerDate.js:89-96`)도 **보이는 주**를 따른다. 통계 조회는 임의의 시작·끝 날짜를 받는다(`FE/features/stats/statsClient.mjs:126`).

| 지금 그대로 두는 것 | 근거 |
|---|---|
| 다이어리 '이번 주 요약'(월요일부터) | `FE/views/diary/DiaryEntryView.vue:148-150`, `FE/features/diary/diarySummary.mjs:22` |
| 그룹 '이번 주 일정'(월요일부터) | `FE/features/share/shareClient.mjs:25-32`, `FE/views/share/GroupDetailView.vue:22` |
| 루틴 목록의 7점 줄(일요일부터) | `FE/views/routines/RoutineListView.vue:377-381`, `FE/features/records/routineStore.mjs:25` |
| 주간 보고·차주 계획(월요일 날짜가 저장 키) | `FE/features/work/workSummary.mjs:6` |
| 통계·리포트의 주 집계, 빠른 입력의 '다음 주', 요일 선택 칩 순서 | `FE/features/stats/periods.mjs:7` 등 |
| 반복 규칙(바꾸면 반복 날짜가 달라진다) | `FE/utils/recurrence.mjs:133` |

설정 아래 도움말은 "달력과 주간 플래너에 적용돼요. 보고·통계·주간 요약의 기준은 그대로예요"다.

**DEC-292 시작 화면.** 다음 두 경우에만 `/`를 설정한 화면으로 넘긴다. 쿼리(`?date=`, `?record=1`)가 있으면 넘기지 않는다.

1. 앱·주소를 새로 열어 첫 이동이 `/`일 때. 새로 고침과 브라우저 뒤로·앞으로 온 것(`PerformanceNavigationTiming.type`이 `reload`·`back_forward`)은 뺀다.
2. 로그인한 상태(`session.userId`)로 `/auth/…`에서 `/`로 올 때(로그인·온보딩 직후). `?redirect=`가 `/`가 아닌 주소면 그곳으로 간다. `?redirect=/`는 없는 것으로 본다. 비로그인으로 로그인 화면에서 로고·뒤로 가기를 누르면 오늘이다.

- 구현은 `FE/router/index.js:350`의 사용자 라우터에 `beforeEach` 하나를 둔다. `LoginView`·`backButton.js`·관리자 앱(`FE/admin/router.js`, 별도 라우터)은 고치지 않는다.
- 웹의 로그인은 탭의 `sessionStorage`에 있어(`FE/features/auth/session.js:12-13,54`) 새 탭·새 브라우저는 보통 로그인부터 하므로 2번이 적용된다. 앱·데스크톱은 저장해 둔 로그인을 되살린 뒤 화면을 그려(`:110-112`) 1번이 적용된다.
- 로그인 상태면 설정 읽기를 최대 2초 기다린다. 실패·시간 초과면 `/`에 남는다.
  - 로그인 직후: **로그인 화면이 그대로 남고** 단추가 '로그인하는 중…'으로 비활성이다. `arrive()`를 기다리는 동안 `busy`가 유지돼 추가 코드가 없다(`FE/views/auth/LoginView.vue:34-43,153`). 온보딩 뒤에도 온보딩 화면이 남는다.
  - 새로 연 때: 앞 화면이 없으므로 본문 자리에 `TbStateView`의 불러오는 중을 보인다(`FE/App.vue:219`).
- 새로 여는 로그인 사용자는 시작 화면이 '오늘'이어도 설정 응답만큼 늦게 보인다. 기다리는 동안 사용자가 다른 곳을 누르면 라우터가 앞 이동을 버리므로 화면을 뺏지 않는다.
- `planner`면 플래너 기본 보기 읽기도 같은 2초 안에서 기다린다(기다리지 않으면 `plannerLanding()`이 계정 값 대신 브라우저 값을 준다). `plannerPreferences.js`가 그 약속(promise)을 내보낸다.
- 이동할 주소: `planner` → `/planner`, `tasks` → `/tasks`, `stats` → `/stats`.
- `home`은 지금처럼 오늘이다. 오늘 탭·로고·'오늘로'는 언제나 오늘로 간다.

**DEC-293 날짜·시간 형식.** 합쳐져 있던 선택 하나를 날짜와 시간 둘로 나눈다.

| `dateFormat` | 한국어 | 영어 |
|---|---|---|
| `auto` | 지금 화면 그대로 | 지금 화면 그대로 |
| `dot` | 2026.08.24 (월) | 2026.08.24 (Mon) |
| `iso` | 2026-08-24 | 2026-08-24 |
| `long` | 8월 24일 월요일(올해가 아니면 연도를 붙임) | Monday, August 24 |

| `timeFormat` | 한국어 | 영어 |
|---|---|---|
| `auto` | 지금 화면 그대로 | 지금 화면 그대로 |
| `24` | 14:30 | 14:30 |
| `12` | 오후 2:30 | 2:30 PM |

- 적용: 화면에 보이는 **특정한 하루를 가리키는 날짜**(연도를 생략한 하루 제목 포함)와 **시:분 시각**.
- 일시: 둘 다 `auto`면 지금 글자 그대로다. 하나라도 고르면 원래 값(ISO·`Date`)에서 다시 만들고, `auto`인 쪽은 그 언어의 기본 모양(날짜 `dateStyle: 'medium'`, 시각 `timeStyle: 'short'`)을 쓴다. 이미 '오후 2:30'처럼 만든 글자를 고쳐 쓰지 않는다.
- 제외: 월·연 제목, 달력 칸 숫자, `MM.DD` 기간 이름과 `MM-DD` 좁은 목록, 요일 이름, 상대 시간('3분 전'), 시간축의 시 눈금, 타이머·소요 시간, 입력칸(브라우저·OS 형식), 저장값·API 값, 내보내기·보고서·인쇄 문서, 약관, 관리자 앱, 서버가 저장한 알림 제목, 탈퇴 예정일 안내.
- 선택지의 예시 글자는 고정 날짜 2026-08-24 14:30을 같은 함수로 만든다(지금 셋째 선택지의 '토요일'은 그 날짜의 요일과 다르다).

**DEC-294 알림 설정.**

| 분류 | 만드는 곳 | 끌 수 있나 |
|---|---|---|
| 할 일·지원 일정·D-Day | `DueReminders.java:67` | `dueReminders`(기존). 끄면 D-Day 알림도 만들지 않는다 |
| 루틴 | `DueReminders.java:117` | `routineReminders`(기존) |
| 자동화 `auto:` | 자동화 설계(구현돼 있을 때) | `automation` 구역(그 설계). 여기 값과 무관 |
| 친구·그룹 초대, 팀 작업 배정(팀 프로젝트 설계) | `BE/social/SocialService.java:40,129` | `shareNotices` |
| 일정 시작(2026-12-29 빈칸 후속 설계에서 더함) | `DueReminders` | `scheduleReminders` |
| 일정 초대: 새 초대, 수락·거절·나가기, 시간 변경, 취소, 휴지통 복원 | 새 `BE/social/EventInvites.java`(`2026-12-29-people-connect-design.md` 288-g, V26) | `shareNotices` |
| 늘 받음: 팀 결과물 공개 승인·취소 | `BE/social/TeamResultService.java:107-112` | 못 끔 |
| 선배 활동(답변·댓글·채택, 1:1 질문·대화, 질문 시간 취소, 감사·답변 대기 — 선배 2차 설계들에서 넓힘). 예약 발행 실패는 늘 받음 | `BE/mentor/MentorContentService.java:258,310` | `mentorNotices` |
| 늘 받음: 운영 조치·신고 결과 | `BE/operations/AdminService.java:291,294`, `BE/mentor/MentorReportService.java:175,178,189` | 못 끔. 이용약관 제8조가 알리겠다고 적는다(`FE/components/LegalDocument.vue:104`) |
| 늘 받음: 제재 안내(분류 `커뮤니티`), 문의 답변·처리 단계(분류 `문의`) | 검토·제재 설계 6절 | 못 끔 |
| 늘 받음: 인증 심사·만료, 가입 처리, 방장 변경 | `MentorReviewService.java:136`, `MentorExpiryReminders.java:41`, `MentorEvidenceSweep.java:67`, `SocialService.java:172,278` | 못 끔 |

- 거르기는 만들 때 한다. 새 `BE/records/NoticePrefs.wants(store, 받는 사람, 키)`를 끌 수 있는 네 호출 지점과 일정 초대 알림(`EventInvites`)에서 부른다. 받는 사람의 값을 본다. 키가 없거나 boolean이 아니면 `true`다. 끈 동안의 알림은 나중에 되살리지 않는다. 초대·공유 자체는 그대로 처리된다. **꺼도 받은 초대 목록, 달력의 '초대' 표시, 주최자가 보는 응답 상태는 그대로 보인다.** 시간 변경·취소도 알림 없이 목록과 달력에 반영된다.
- 새 알림(묶음 1·2 포함)은 추가하는 쪽이 '늘 받음'인지 끌 수 있는 분류인지 정한다. 멘션 알림을 만들면 `mentionNotices`를 같은 규칙으로 더한다. 운영 조치는 늘 받음이다.
- 화면에서 빼는 항목: 일정 리마인더, 회고 작성 알림(자동화가 있으면 '일정 회고'가 대신한다), 커뮤니티 활동(댓글·좋아요), 채팅 메시지, 랭킹·챌린지 소식. 만드는 곳이 없다. 가입 처리 하나뿐인 '커뮤니티' 스위치도 두지 않는다.
- 푸시·이메일·카카오 채널과 알림톡 상자는 **화면에서 숨기고 코드·서버 경로는 남긴다**(상수 `SHOW_EXTERNAL_CHANNELS = false`). 소셜 로그인 단추 등을 숨긴다는 사용자 결정과 같은 방식을 작업자가 적용한 것이다.
- 방해 금지는 **헤더 종 배지만** 숨긴다(`FE/shell/AppHeader.vue:67-68`). 알림함·옆 패널의 목록과 개수는 그대로다. 그 시간에는 종 단추의 접근 이름에서도 개수를 빼고 '알림, 방해 금지 중'으로 읽는다.
  - 구간은 `[from, to)`. `from > to`면 자정을 넘는다. `from == to`는 저장을 거절한다.
  - 시각 기준은 계정 시간대(`dayBoundary.state.timeZone`, `wallClock`). 60초마다 다시 판단한다.
  - 기본 꺼짐. 설정을 읽지 못하면 꺼짐으로 본다.

## 5. 화면

선택칸은 `TbField`로 감싼 `<select>`, 켜고 끄기는 지금의 `<button role="switch" class="toggle">`, 단추·상태는 `TbButton`·`TbStateView`를 쓴다. `DESIGN.md` 4장의 `TbSelect`·`TbSwitch`는 아직 없는 컴포넌트라 만들지 않는다. 새 색·radius·간격 없음.

### 5-1. 환경 설정 '기본값' 구역

```
넓은 화면                                        390 / 320px
기본값                                           기본값
[안내 상태 줄]                                    시작 화면
시작 화면        [오늘            v]              [오늘                  v]
  앱을 열 때와 로그인한 뒤 처음 보이는 화면         설명(줄바꿈)
날짜 형식        [화면 기본값      v]              날짜 형식
시간 형식        [화면 기본값      v]              [2026.08.24 (월)       v]
한 주의 시작     [화면 기본값      v]              시간 형식 [...]
  달력과 주간 플래너에 적용돼요. …                한 주의 시작 [...]
```

- `TbField`의 `label`·`help`를 쓰고 slot의 `id`·`describedby`를 `select`에 잇는다. 320px에서 선택칸은 폭 100%, 가로 넘침 없음.
- 지금의 '아직 저장되지 않는 예시' 문구, 배지, '저장하기' 단추를 지운다.

### 5-2. 알림 설정

```
알림 설정                                (390/320px도 같은 한 열. 설명은 줄바꿈, 스위치는 줄지 않음)
[마감 알림·루틴 알림: 기존 DueReminderSettings. 마감 알림 설명에 '끄면 D-Day 알림도 오지 않아요']
받을 알림
  초대             친구·그룹 초대, 일정 초대와 응답·변경    [스위치]
  선배 활동        내 질문의 답변·댓글, 답변 채택        [스위치]
  꺼도 받은 초대는 목록에 보여요
  운영 조치·제재·신고 결과·문의 답변·인증 심사·
  가입 처리·팀 결과 공개는 늘 알려드려요
  자동화 알림은 자동화 설정에서 켜요 ->           (자동화가 구현돼 있을 때만)
방해 금지
  방해 금지 시간 사용                                   [스위치]
  종 모양의 숫자를 숨겨요. 알림은 알림함에 그대로 쌓여요
  시작 [22:00]   종료 [07:00]     (켰을 때만)
```

### 5-3. 상태 (두 화면 공통)

| 상태 | 표시 |
|---|---|
| 불러오는 중 | 선택·스위치 비활성, "설정을 불러오는 중이에요." (`role="status"`) |
| 불러오기 실패 | 비활성, "설정을 불러오지 못했어요." + `TbButton` 다시 시도 |
| 저장 중 | 해당 칸 비활성, "저장하는 중이에요." |
| 저장 성공 | "저장했어요." |
| 저장 실패 | 이전 값으로 되돌림, "저장하지 못했어요. 이전 값을 유지했어요." |
| 409 | 최신 값을 다시 읽고 "다른 기기에서 설정이 바뀌었어요. 다시 골라 주세요." |
| 비로그인(환경) | 네 선택 활성, "로그인하지 않아 이 브라우저에만 저장돼요." |
| 비로그인(알림) | 스위치 비활성, "로그인하면 알림을 설정할 수 있어요." |
| 시작=종료 | 저장하지 않고 "시작과 종료 시각을 다르게 골라 주세요."(입력칸 `aria-describedby`, `aria-invalid`) |
| 방해 금지 중 알림함 | 머리에 "방해 금지 시간이라 종 모양의 숫자를 숨기고 있어요." |
| 빈 상태·잠김 | 해당 없음(항목이 고정) |

- 키보드: 위에서 아래 순서의 기본 컨트롤만 쓴다. 저장 뒤에도 초점을 옮기지 않는다(저장 중 비활성 때문에 초점을 잃으면 같은 칸으로 되돌린다). 스위치는 `aria-label`에 항목 이름, `aria-describedby`에 설명을 잇는다. 상태는 색이 아니라 글로 알린다.

### 5-4. 문구

| 한국어 | 영어 |
|---|---|
| 기본값 / 시작 화면 | Defaults / Start screen |
| 앱을 열 때와 로그인한 뒤 처음 보이는 화면이에요 | Shown when you open the app or sign in |
| 오늘 / 플래너 / 할 일 / 통계 보드 | Today / Planner / Tasks / Stats board |
| 날짜 형식 / 시간 형식 / 한 주의 시작 | Date format / Time format / Week starts on |
| 화면 기본값 / 월요일 / 일요일 | Screen default / Monday / Sunday |
| 달력과 주간 플래너에 적용돼요. 보고·통계·주간 요약의 기준은 그대로예요 | Applies to calendars and the weekly planner. Reports, stats and weekly summaries are unchanged |
| 로그인하지 않아 이 브라우저에만 저장돼요. | Not signed in, so this is saved in this browser only. |
| 설정을 불러오는 중이에요. / 설정을 불러오지 못했어요. | Loading settings. / Could not load settings. |
| 저장하는 중이에요. / 저장했어요. | Saving. / Saved. |
| 저장하지 못했어요. 이전 값을 유지했어요. | Could not save. The previous value is kept. |
| 다른 기기에서 설정이 바뀌었어요. 다시 골라 주세요. | Settings changed on another device. Choose again. |
| 받을 알림 / 초대 / 선배 활동 | Alerts you receive / Invites / Mentor activity |
| 친구·그룹 초대, 일정 초대와 응답·변경 | Friend and group invites, event invites, replies and changes |
| 꺼도 받은 초대는 목록에 보여요 | Invites still appear in your list when this is off |
| 끄면 D-Day 알림도 오지 않아요. | Turning this off also stops D-Day alerts. |
| 내 질문의 답변·댓글, 답변 채택 | Answers and comments on your questions, accepted answers |
| 운영 조치·제재·신고 결과·문의 답변·인증 심사·가입 처리·팀 결과 공개는 늘 알려드려요 | Moderation, sanctions, report results, support replies, verification, join requests and team result publishing are always sent |
| 자동화 알림은 자동화 설정에서 켜요 (자동화 구현 뒤) | Turn on automation alerts in Automation settings |
| 로그인하면 알림을 설정할 수 있어요. | Sign in to set up alerts. |
| 방해 금지 / 방해 금지 시간 사용 / 시작 / 종료 | Do not disturb / Use quiet hours / Start / End |
| 종 모양의 숫자를 숨겨요. 알림은 알림함에 그대로 쌓여요 | Hides the number on the bell. Alerts still collect in your inbox |
| 시작과 종료 시각을 다르게 골라 주세요. | Start and end must be different. |
| 방해 금지 시간이라 종 모양의 숫자를 숨기고 있어요. | Quiet hours are on, so the bell number is hidden. |
| 알림, 방해 금지 중 | Notifications, quiet hours |

## 6. API

새 경로 없음. `GET·POST /api/settings/general`, `GET·POST /api/settings/notifications`를 쓴다. 본인 계정만(지금 권한 그대로).

- 요청: `{ "value": { ...구역 전체 }, "version": n }`. 처음이면 `version` 생략.
- 응답: 지금 설정 행 모양(`value`, `version`). 저장한 적이 없으면 `GET`은 `version: 0`, 빈 `value`를 준다(`BE/operations/SettingsService.java:40-43`).
- 요구 검사(키가 있을 때만, 어긋나면 400):
  - `general`: `startScreen`·`dateFormat`·`timeFormat`·`weekStart`는 DEC-290 표의 문자열만.
  - `notifications`: `shareNotices`·`mentorNotices`는 boolean. `quiet`는 객체이며 `on`은 boolean, `from`·`to`는 `00:00`~`23:59`의 `HH:mm`, 서로 달라야 한다. 다른 하위 키는 거절한다.
- 한도: 기존 설정 저장 한도를 그대로 쓴다. 값이 몇 개라 새 한도 없음.
- 오류: 400 검증, 401 로그인 만료, 409 `version` 불일치. 화면 처리는 5-3.
- 동시 수정: 같은 구역을 언어·마감 알림 저장도 쓴다. 매번 읽어서 합친 뒤 보낸다(`readForSave`로 계정 전환도 막는다). 겹치면 409.
- 중복 요청: 같은 값을 다시 보내면 결과가 같다. 응답을 잃어 409가 나면 다시 읽은 값이 화면에 보인다.

## 7. 저장

- 표: 새 표·새 `FeatureType` 없음. `feature_record`의 `SETTING` 행 `general`·`notifications`. Flyway 없음(V27 빈 번호).
- 보관: 계정이 있는 동안.
- 계정 삭제: `AccountPurge`가 소유자의 `feature_record`를 지운다(`BE/operations/AccountPurge.java:50`). 수정 없음.
- 내려받기: 계정 내려받기는 모든 `FeatureType`을 싣는다(`SettingsService.java:182`). 수정 없음. 직접 백업 범위는 지금대로(사용자 결정).
- 개인정보 문구: 브라우저 저장소의 '화면 설정'이 이미 적혀 있다(`LegalDocument.vue:165`). 수정·새 판 없음.

## 8. 구현 범위와 확인

### 8-1. 고칠 파일

| 파일 | 내용 |
|---|---|
| 새 `FE/features/prefs/displayPrefs.mjs` | 값 정리, 계정 읽기·합쳐 저장, `showDate`·`showTime`·`firstDay`·`inQuiet` (순수 함수) |
| 새 `FE/store/displayPrefs.js` | 반응 상태, 계정 전환, 탭 사본·브라우저 값, 저장 순서, 60초 시계. `locale.js` 모양을 따른다 |
| `FE/router/index.js`, `FE/store/plannerPreferences.js` | DEC-292 |
| `SettingsEnvView.vue` | 5-1 |
| `SettingsNotificationsView.vue` | 5-2. `categories`·`dnd` 예시와 떠날 때 묻기 제거, 채널·알림톡 숨김 |
| `FE/features/i18n/localeAccount.mjs`, `FE/features/notifications/dueSettings.mjs`, `FE/store/locale.js`, `FE/components/DueReminderSettings.vue` | 구역별 저장 순서 줄을 함께 쓰기 |
| `FE/features/notifications/dueSettings.mjs`, `FE/components/DueReminderSettings.vue` | `save`가 `readForSave`(`FE/features/start/startAccount.mjs:47-52`)로 읽어 계정이 바뀌면 저장하지 않는다. `createDueSettings`에 `owner: () => session.userId`를 넘긴다. 마감 알림 설명에 D-Day 문장 추가(`DueReminderSettings.vue:56`) |
| `FE/App.vue` | 첫 이동 대기 표시(DEC-292) |
| `FE/store/formProfile.js:127` | 쓰는 곳이 없어지는 `NOTIFICATION_DEFAULTS` 삭제 |
| `FE/shell/AppHeader.vue`, `FE/views/home/NotificationsView.vue` | 방해 금지 배지·안내 |
| 2절 표의 달력 파일 | `firstDay(지금 기본)`으로 머리글·칸·읽는 범위를 함께 계산. 업무일지는 `logEditor.mjs:94`의 범위만 바꾸고 `workSummary.weekStart`는 두기 |
| 아래 8-2 | `showDate`·`showTime` 적용 |
| `BE/operations/SettingsService.java` | 6절 검사 |
| 새 `BE/records/NoticePrefs.java`, `SocialService`, `MentorContentService`, `EventInvites`(사람 연결 구현 때. 그전에는 일정 초대 행과 문구를 빼고 '친구·그룹 초대'만 적는다) | DEC-294 |
| `FE/features/i18n/dictionary.mjs` | 5-4 영어 |
| `docs/api/frontend-backend-2026-10-10/specification.md` | 두 구역의 키와 값. 계약 스크립트(`SETTINGUpsert` 일반 객체)는 수정 없음 |
| `personas.mjs`, `AccountPurge`, `LegalDocument.vue` | 수정 없음 |

### 8-2. 형식 적용 지점

`showDate(원래 값, 지금 글자를 만드는 함수)`와 `showDateTime(원래 값, 같은 함수)`은 `auto`면 지금 코드가 그대로 돈다. `showTime(글자)`는 저장값 모양의 `HH:mm`만 받은 글자에 쓰며 그 안의 `HH:mm`을 모두 바꾼다(`09:00–10:00`도 처리).

| 종류 | 지점 |
|---|---|
| 하루 제목 | `FE/App.vue:79`, `views/home/HomeView.vue:52`, `views/home/CalendarView.vue:107`, `views/work/WorkLogView.vue:26`, `components/worklog/WorkLogDay.vue:22`, `store/plannerDate.js:84` |
| 날짜 값 | `views/events/EventListView.vue:629,639,683`, `components/WorkRecords.vue:158`, `components/SearchPanel.vue:93`, `views/diary/DiaryListView.vue:45`, `views/career/JobApplicationsView.vue:189,190`, `CareerActivitiesView.vue:144`, `views/work/CareerDocsView.vue:715`, `views/work/WbsView.vue:264`, `views/stats/StatsSourcesView.vue:73`, `components/QuickCapture.vue:86`, `components/workreport/CheckPanel.vue:12`, `views/home/DdayView.vue:6`, `DdayDetailView.vue:183`, `views/events/DdayManageView.vue:7`, `features/inbox/views/UnifiedInbox.vue:64` |
| 일시 | `features/community/communityClient.mjs:38`, `features/career/documentVersions.mjs:42`, `views/settings/SettingsDataView.vue:58`, `components/worklog/WorkLogHistory.vue:13`, `UnifiedInbox.vue:66`, `components/SearchPanel.vue:99`, `features/chat/views/ChatWorkspace.vue:84-85` |
| 시각 | 위 `EventListView`·`WorkRecords`, `components/DayRecords.vue:41`, `components/RescheduleDialog.vue:81`, `views/diary/DiaryEntryView.vue:251`, `views/home/HomeView.vue:305,319`, `views/routines/RoutineListView.vue:371`, `views/memo/MemoInboxView.vue:253`, `components/QuickCapture.vue:88` |

### 8-3. 깨질 기존 시험

- 고쳐야 함: `frontend/tests/unsaved-leave.test.mjs:57`의 알림 설정 행. 즉시 저장이라 뺀다.
- 지켜야 통과: `due-reminders.test.mjs:52`·`routine-notifications.test.mjs:128`(`<DueReminderSettings v-if="session.userId" />` 그대로), `browser-check-fixes.test.mjs:166`(`LMS` 글자 없음), `touch-targets-imp026.test.mjs:156`(스위치는 `<button role="switch" class="toggle">`), `i18n-dictionary.test.mjs:154`(알림 설정의 새 한국어는 사전에 넣음).
- 원문·렌더를 읽는 것: `hide-scores.test.mjs:37`, `persona-start.test.mjs:125`, `i18n-shell.test.mjs:81`, `sidebar-copy.test.mjs:29`, `selection-aria-pressed-filters.test.mjs:196`, `selection-state-q33.test.mjs:123`, `account-switch-start.test.mjs:320,340,802`. 유형 고르기·밀도·글자 크기·확인한 문구는 건드리지 않는다. 새 저장소를 import해도 그 시험의 렌더 환경에서 돌아야 한다.
- `admin-two-factor.test.mjs`의 로그인 도착 단언은 관리자 라우터라 영향 없다.

### 8-4. 새 시험

- `frontend/tests/display-prefs.test.mjs`: 네 날짜 형식·12시간 변환(00:05, 12:00, 범위 글자)·`auto`는 원문, 날짜만·시각만 고른 일시, `firstDay`, 자정 넘는 방해 금지 경계(시작 포함, 끝 제외).
- 시작 화면: 첫 이동 `/` → 설정 화면, 새로 고침·`?date=`·앱 안 이동은 `/`, 읽기 실패·2초 초과는 `/`, `?redirect=` 우선.
- 달력: 월·일 시작에서 월간 플래너·캘린더·다이어리의 첫 칸 요일이 머리글 첫 요일과 같다.
- 백엔드: 6절 값 검사(허용·400), 다른 키 보존. `shareNotices=false`면 초대 알림이 없고 초대는 남는다. 두 값이 꺼져 있어도 운영 조치·팀 결과물 공개 알림은 생긴다. 일정 초대 알림 네 가지는 `shareNotices=false`면 없고 `event_invite` 행은 남는다.
- `due-reminders.test.mjs`에 더함: 마감 알림 저장 중 계정이 바뀌면 `POST`하지 않는다.

### 8-5. 수용 기준

1. 시작 화면을 '할 일'로 저장한 계정에서:
   - 웹: 로그인하면 `/tasks`가 보인다. 로그인한 탭에서 `/` 주소를 다시 열어도 `/tasks`다. 다른 화면에서 새로 고치면 그 화면이 남고, `/`에서 새로 고치면 오늘이 남는다.
   - 앱·데스크톱: 저장된 로그인이 있는 상태에서 껐다 켜면 로그인 없이 `/tasks`가 보인다.
   - 공통: 오늘 탭을 누르면 오늘이 보인다.
2. 다른 기기에서 같은 계정으로 로그인하면 고른 값이 그대로다.
3. 설정한 적 없는 계정은 날짜·시간 표시가 지금과 같고, 월간 플래너 머리글의 요일이 칸의 요일과 맞는다.
4. '12시간'이면 일정 목록의 14:30이 '오후 2:30'으로 보이고, 보고 문서 내보내기는 바뀌지 않는다.
5. '일요일'이면 2절 표의 모든 달력이 일요일부터이고, 주간 플래너의 합계·'N주차'가 그 일곱 날을 가리킨다. 주간 보고·다이어리 주간 요약·그룹 이번 주 일정·루틴 7점 줄은 지금 그대로다.
6. 초대를 끄고 친구·그룹 초대를 받으면 알림은 없고 공유 화면에는 초대가 있다. 일정 초대도 알림 없이 받은 초대 목록과 달력에 보인다. 팀 결과물 공개 승인·취소 알림은 그대로 온다.
7. 방해 금지 시간에는 종에 숫자가 없고 알림함에는 새 알림이 보인다.
8. 알림 설정에 푸시·이메일·카카오와 만드는 곳 없는 항목이 보이지 않는다.

### 8-6. 배포·되돌리기

서버(검사·거르기) 먼저, 화면 다음. 마이그레이션이 없어 어느 쪽이든 그대로 되돌릴 수 있다. 화면을 되돌리면 새 키는 남지만 언어·마감 알림 저장이 합쳐 쓰므로 지워지지 않는다. 화면은 읽을 때 허용 밖 값을 기본값으로 본다.

## 8-7. 범위에서 뺀 기능의 흔적 숨기기 (DEC-322)

사용자 결정(2026-12-29): 녹화에서 숨긴다. 효과 없는 경력 보안 스위치 두 개는 제거한다. 직접 백업 범위는 지금대로 둔다. 관리자 '구독/결제 관리' 숨김은 `2026-12-29-admin-moderation-design.md`가 맡는다.

| 대상 | 요구 동작 | 고칠 곳 |
|---|---|---|
| 로그인의 '또는' 구분선과 Google·Kakao 단추 | 화면에 보이지 않는다. 회원가입 문장은 남긴다 | `FE/views/auth/LoginView.vue` (상수 `SHOW_EXTERNAL_LOGIN = false`, 작업자 판단) |
| '비밀번호를 잊으셨나요?' 링크 | `2026-12-29-account-recovery-design.md`가 구현되기 전에는 보이지 않고, 구현되면 그 설계대로 보인다(2026-12-29 사용자 결정: 복구 코드와 관리자 임시 비밀번호). `/auth/reset-password`·`/auth/social` 경로와 화면 파일은 남긴다 | 같은 파일 |
| '랭킹·비교에서 제외', 'AI 입력에서 제외' 스위치 | 두 스위치와 저장 값 `excludeFromRanking`·`excludeFromAi`를 없앤다. 옛 저장 값이 있어도 무시한다. 나머지 두 스위치(회사명 가리기·워터마크)는 계정에 저장한다(DEC-333으로 바뀜). 저장 키는 `workPrivacy.v2`(로그아웃)와 `work-privacy` 구역이다 | `FE/views/work/CareerDocsView.vue`, `FE/store/workPrivacy.js`, `FE/features/i18n/dictionary.mjs`의 안 쓰게 된 항목 |

- 어느 두 개인지는 작업자 판단(2026-12-29 사용자 확정)이다. 뺀 두 개는 값을 읽어 동작을 바꾸는 곳이 없거나 AI 안내 문장 하나뿐이다. 그 문장은 `careerAiOn`만 보고 고른다.
- 깨질 시험: `frontend/tests/user-build-no-admin.test.mjs`의 비밀번호 찾기 링크 단언을 '없음'으로 바꾼다(계정 복구가 구현되면 다시 '있음'. 회원가입 단언은 유지). `frontend/tests/admin-app.test.mjs:86`은 그대로 통과한다.
- 수용 기준: 사용자 로그인 화면에 소셜 단추·구분선이 없고(비밀번호 찾기 링크는 계정 복구 구현 전까지 없음), 경력 '보호 규칙'에는 스위치가 두 개만 있다.

## 9. 남은 확인 (구현 때)

- 8-2의 값이 모두 서버 모양(`YYYY-MM-DD`·`HH:mm`·ISO)인지. `WorkWikiView.vue:244`의 `updatedAt`과 메모의 `m.time` 모양은 확인 안 함. 다른 모양이면 그 지점은 그대로 둔다. 일정의 `time`은 `startTime`이다(`FE/features/records/scheduleStore.mjs:17`).
- 일간·주간 플래너 블록의 시각 라벨 위치는 확인 안 함. 있으면 `showTime`을 더한다(시 눈금은 제외).
- 첫 이동 시점에 로그인 복원이 끝나 있는지(`FE/main.js`의 `drawSignedIn` 뒤에 앱을 올린다).
- Capacitor·데스크톱 첫 이동의 `PerformanceNavigationTiming.type`이 `navigate`인지 확인 안 함.
- 달력 주말 색을 열 위치로 칠하는 스타일이 있는지(대상 파일에서 `nth-child`는 찾지 못했다).

확인해 닫은 것: `savedAt`·`localTime`은 화면 컴포넌트만 가져다 쓴다. 업무일지 조회는 임의 요일 시작을 받고 길이만 400일로 제한한다(`BE/work/WorkLogService.java:26,49`). 월요일 제한은 주간 계획에만 있다(`:131`). `OnboardingView`는 `NOTIFICATION_DEFAULTS`를 쓰지 않는다.
