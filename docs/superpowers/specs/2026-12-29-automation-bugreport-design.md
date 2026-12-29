# 자동화 앱 안 알림과 버그 제보 자동 첨부 설계

- 작성일: 2026-12-29
- 상태: 설계. 작업자 판단은 2026-12-29 사용자 확정. 구현 안 함
- 기준 커밋: 8ee9cd46
- 쓰는 결정 번호: DEC-262~265 (결정 문서 `docs/design/12-decisions-and-open-issues.md`에는 아직 옮기지 않았다)
- 근거 범위: DEC-247(자동화 앱 안 알림, 버그 제보 자동 첨부), backlog IMP-034 (1), 설계 17 3-2절

경로 줄임: `BE/` = `backend/src/main/java/kr/timebar/diary/`, `FE/` = `frontend/src/`.

## 1. 의도·목표·제외 범위·하지 말 것

**의도.** 켜도 아무 일도 없는 자동화 토글 가운데 넷을 실제 알림으로 만들고, 버그 제보에 재현에 필요한 정보를 사용자가 보면서 함께 보낼 수 있게 한다.

**목표**

1. 루틴 연속 놓침, 밀린 할 일, 일정 회고, 메모→할 일 제안 알림이 알림함에 생긴다. 설정은 계정에 저장한다.
2. 버그 제보에 화면 주소(라우트 패턴), 앱 버전, 기기, 브라우저, 스크린샷을 붙이고 관리자 CS 화면에서 본다.

**제외 범위.** 메일·푸시·카카오톡(DEC-249). 예약 작업으로 알림 만들기(Q-32). 알림에서 바로 일정 옮기기. 메모를 저절로 고치거나 할 일로 옮기기. 주간 메일. 버그 상태 흐름·심각도·묶기, 유형별 수치, 편집 FAQ(IMP-034 (2)~(4)). 화면 캡처 API·DOM 캡처. 새 의존성.

**하지 말 것**

- 앱이 사용자 몰래 정보를 붙이지 않는다. 보내는 값은 모두 화면에 보인다.
- 라우트의 실제 ID·토큰·쿼리·해시를 보내지 않는다.
- 스크린샷을 `feature_file`(`/api/attachments`)에 넣지 않는다.
- 관리자 API 코드를 `FE/features/support/`에 두지 않는다.
- 알림을 켠 적 없는 계정에 새 알림을 만들지 않는다.

## 2. 지금 상태

### 자동화

- 규칙 5개가 `FE/store/automations.js:12,19,26,34,41`에 있고 켜짐 값은 브라우저 저장소 `timeflow.automations.v1`(`:3`)에만 남는다. 이 값으로 알림을 만드는 코드는 없다(`FE/views/settings/SettingsAutomationView.vue:97` 안내).
- 소비처는 화면 배너다. `FE/views/memo/MemoInboxView.vue:241-243`, `FE/views/routines/RoutineListView.vue:336-337`("알림을 보내드려요"라고 적혀 있다), `FE/views/stats/StatsGodlifeView.vue:170`. `memo-to-task`만 코드 기본값이 켜짐이다(`automations.js:55`).
- 메모 `actionable`을 켜는 화면은 없다. 새 메모는 `false`로 저장하고(`FE/store/postComposer.js:79`), 수정은 제목·본문만 보낸다(`FE/views/memo/MemoInboxView.vue:99`). `true`는 시연 자료(`FE/store/writing.js:8`)와 API 직접 호출뿐이라, 실제 계정의 '할일 후보' 거르기(`MemoInboxView.vue:48-49`)는 비어 있다.
- 서버는 설정 구역 `automation`을 받는다(`BE/operations/SettingsService.java:20`). 화면은 아직 쓰지 않는다.

### 알림

- 알림은 `feature_record`의 `NOTIFICATION`(`BE/feature/FeatureType.java:58`, `title kind link read`)이다.
- `POST /api/notifications/due-refresh`(`BE/contract/NotificationRefreshController.java:23-26`)가 `DueReminders`와 선배 만료 알림을 부른다. 화면은 로그인·사용자 변경(`FE/store/people.js:101`)과 알림함 열기(`FE/views/home/NotificationsView.vue:47`) 때 부른다.
- `DueReminders`는 같은 사용자를 5분에 한 번 계산한다(`BE/records/DueReminders.java:35-42`). 만든 알림 ID가 같으면 다시 만들지 않는다(`:159-174`).
- 마감 알림 구간: 시각 있는 할 일은 `마감-미리 알림 시간` ~ `마감+24시간`, 날짜만 있으면 마감일 하루(`:75-87`). 루틴 알림은 오늘 회차만(`:116-135`).
- 지운 알림 표지 `DISMISSED_REMINDER`는 `due:`·`routine:` ID에만 남기고(`:48-53`), `max(expiresAt, 지운 때+7일)`이 지나면 지운다(`:57-61`).

### 문의

- 화면 `FE/views/settings/SettingsSupportView.vue`, 호출 `FE/features/support/tickets.mjs`. 본문 한 칸이며 버그 안내는 화면 주소·기기 정보가 자동으로 보내지지 않는다고 적는다(`tickets.mjs:19`).
- `GET·POST /api/support/tickets`(`BE/operations/SupportController.java:22-29`), 저장 `TICKET("title body category")`(`FeatureType.java:62`).
- 관리자: `FE/views/admin/AdminCsView.vue`, `FE/features/admin/ticketAdmin.mjs`, `BE/contract/AdminController.java:31-33`, `BE/operations/AdminService.java:221-232`. 상태값은 `OPEN IN_PROGRESS ANSWERED HOLD`(`:227`).
- 앱 버전은 `frontend/package.json:4`와 `backend/build.gradle:8`의 0.1.0이고, 화면에 노출하는 빌드 상수는 없다.

## 3. 검토한 방식

### 알림을 만드는 시점

| 방식 | 내용 | 판단 |
|---|---|---|
| A. 앱·알림함을 열 때 계산 | 기존 `due-refresh`에 이어 붙인다 | **선택.** Q-32·DEC-74와 같고 새 작업이 없다 |
| B. 예약 작업 | 모든 계정을 주기적으로 돈다 | 앱을 열지 않으면 보일 곳이 없어 이득이 없다(푸시 없음) |
| C. 브라우저에서 계산 | 화면이 알림 행을 만든다 | 기기마다 중복되고 서버가 검증할 수 없다 |

### 스크린샷 저장

| 방식 | 내용 | 판단 |
|---|---|---|
| A. 기존 `/api/attachments` | 설계 17 3-2절 원안 | 소유자·그룹 모델이고, 사용자의 파일 목록과 직접 백업에 함께 실리며, 보관 기간을 소유자가 정한다. 문의 증빙과 목적이 다르다 |
| B. 전용 표 | 문의에 종속, 관리자 전용 열람, 자체 보관 기간 | **선택.** 선배 증빙과 같은 형태 |
| C. 문의 본문에 문자열로 | JSON payload에 넣는다 | payload 상한(128 KiB)에 맞지 않는다 |

## 4. 결정

### 사용자 결정

- 앱 안 알림을 만드는 규칙은 **루틴 연속 놓침, 밀린 할 일, 일정 회고, 메모→할 일 제안** 넷이다.
- 밀린 할 일 알림은 누르면 그 할 일로 이동한다.

### 작업자 판단 (기본값, 2026-12-29 사용자 확정)

- 알림은 알림함을 열 때 계산한다. 새 스케줄러는 없다.
- 토글은 계정 설정에 저장하고 기본 꺼짐이다. 주간 메일은 '준비 중'을 유지한다.
- 버그 제보 주소는 `/tasks/:id` 같은 라우트 패턴만 보낸다.
- 스크린샷은 사용자가 파일로 고르고 미리 본 뒤 보낸다.
- 자동 정보는 화면에 보이고 스위치 하나로 뺄 수 있다(기본 켬).
- 진입은 문의 화면이며 직전에 본 화면을 쓴다.

### 작업자 판단 (이 문서에서 정한 것)

**DEC-262 알림 생성 규칙.** ID 머리말 `auto:`, 종류(`kind`) `자동화`, 바로 처리 버튼(`action`) 없음. 설정이 `true`일 때만 만든다(없으면 꺼짐). 메모 규칙의 예전 코드 기본값 ON은 사용자가 고른 값이 아니므로 이어받지 않는다. 네 규칙 모두 꺼짐에서 시작한다. `notifications` 구역의 마감·루틴 알림 설정과 서로 영향을 주지 않는다.

| 규칙 | 조건 | 알림 ID | 링크 | `expiresAt` |
|---|---|---|---|---|
| 루틴 연속 놓침 | 아래 (1) | `auto:streak:{루틴ID}:{기준일}` | `/routines` | `9999-12-31T00:00:00Z` |
| 밀린 할 일 | 아래 (2) | `auto:overdue:{할일ID}:{마감일}[T시각]` | `/tasks/{할일ID}` | `하루시작(마감일+8)` |
| 일정 회고 | 아래 (3) | `auto:review:{날짜D}` | `/planner/daily?date=D` | `하루끝(D+1)` |
| 메모→할 일 제안 | 아래 (4) | `auto:memo:{메모ID}` | `/memos` | `9999-12-31T00:00:00Z` |

(1) **루틴 연속 놓침**

- 세는 단위는 날짜가 아니라 **회차**다. 기준일 다음 날부터 어제까지 `ScheduleService.planned`가 참이고 쉬는 날(`RecurrenceRule.skipDates`)이 아닌 회차 수가 N 이상이면 만든다. N은 설정값 1~14, 기본 3.
- 기준일은 오늘 전 마지막 완료일이다. 완료가 없으면 ID의 기준일 자리에 `start`를 쓰고 루틴 시작일 회차부터 센다. 세는 범위는 최대 366일.
- 오늘 회차는 세지 않는다. 오늘 회차는 기존 `routine:` 알림만 맡으므로 두 알림은 같은 회차를 말하지 않는다. 매일 하는 루틴은 첫날에 '오늘 루틴'과 '연속 놓침'이 함께 보일 수 있다. 연속 놓침은 한 흐름에 한 번뿐이라 매일 겹치지는 않는다.
- 만들지 않는 루틴: `notify=false`, 오늘 중지 중(`RoutineRules.paused`), 마지막으로 놓친 회차가 35일보다 오래됨.
- 오늘 회차를 이미 완료한 루틴은 만들지 않는다. 다시 이어 가기 시작한 흐름이다.
- 한 번에 후보는 마지막으로 놓친 날이 최근인 순(같으면 루틴 ID) 상위 5개다. 이미 만들었거나 사용자가 지운 것도 자리를 차지한다.
- 제목: `‘{루틴}’ 루틴을 {n}번 연속 놓쳤어요`. 완료 기록은 `ROUTINE_COMPLETION`을 한 번만 읽어 루틴별로 나눈다(루틴마다 `history()`를 부르지 않는다).

(2) **밀린 할 일**

- 대상: 삭제되지 않고 `DONE`·`CANCELED`가 아니며(`BE/task/TaskStatus.java:4`) 마감일이 있는 할 일.
- 시작: 날짜만 있으면 `하루시작(마감일+1)`, 시각이 있으면 `마감시각+24시간`. 기존 마감 알림 구간이 끝나는 때라 두 구간은 겹치지 않는다. 먼저 생긴 `due:` 알림 행은 기록으로 남긴다(지우지 않는다).
- 끝: `하루시작(마감일+8)`. 더 오래된 것은 알리지 않는다. 처음 켰을 때 쌓인 할 일이 몰려오지 않게 한다.
- 후보는 마감이 최근인 순(같으면 ID) 상위 5개. 지운 것도 자리를 차지한다.
- 마감일·시각을 바꾸면 ID가 바뀌어 새 마감으로 본다.
- 제목: `‘{할 일}’ 마감이 지났어요 ({M}월 {D}일)`.

(3) **일정 회고**

- '업무 일정'은 `categories` 설정에서 `id`가 `work`인 항목의 이름(설정이 없으면 `업무`)과 `category`가 같은 일정이다. 그 항목을 지웠으면 알림이 생기지 않는다. 카테고리 이름을 바꾸면 바꾸기 전에 만든 일정은 옛 이름이라 대상에서 빠진다. 이 한계를 받아들이고 화면에 적는다(5-1).
- 회차(`ScheduleService.occurrences`, 오늘-2~오늘+1) 가운데 끝 시각(`endDate endTime`, 사용자 시간대)이 지났고, `DayPolicy.Day.dateOf(끝 시각-1초)`가 오늘 또는 어제인 것.
- **날짜당 알림 1개.** 회고가 날짜당 하나이기 때문이다. 그 날짜의 `REVIEW`가 이미 있으면 만들지 않는다.
- 제목: `‘{가장 먼저 끝난 일정}’ 회고를 남겨 보세요`, 둘 이상이면 `‘{일정}’ 외 {n}건의 회고를 남겨 보세요`. 뒤에 일정이 더 끝나도 제목을 고치지 않는다.

(4) **메모→할 일 제안**

- 대상: `actionable`이 `true`이거나 제목·본문에 `#할일` 또는 `#todo` 태그가 있는 메모. 태그 판정은 화면의 `parseTags`(`FE/store/tagging.js:16-23`)와 같다. NFKC 정규화, 앞은 문장 처음이나 공백, 뒤에 글자·숫자·`_`·`-`가 없음, 영문 대소문자 무시. 서버 정규식은 공백 판정이 유니코드가 되게 `UNICODE_CHARACTER_CLASS`를 쓴다.
- 문장 뜻을 짐작해 고르지 않는다. 켜는 화면이 없는 `actionable`에만 기대면 알림이 생기지 않으므로 태그를 더했다. 새 입력 칸은 없다.
- 시점: 켠 뒤의 `due-refresh` 때. 고친 시각(`updatedAt`)이 7일 안인 메모만 본다. 처음 켰을 때 옛 메모가 몰려오지 않게 한다. 오래된 메모에 태그를 더하면 고친 시각이 갱신되어 대상이 된다.
- 후보는 최근에 고친 순(같으면 ID) 상위 5개. 지운 것도 자리를 차지한다. 메모 하나에 알림은 평생 한 번이다.
- 서버는 메모를 바꾸지 않는다. 사용자가 `/memos`의 '할 일로 변환'으로 옮긴다. 옮기면 메모가 지워지고(`BE/records/RecordActionsController.java:55-65`) 알림은 남으며 링크는 목록이라 깨지지 않는다.
- 제목: `‘{메모 제목}’ 메모를 할 일로 옮겨 볼까요?`.
- 화면의 '할일 후보' 거르기(`MemoInboxView.vue:48-49`)도 같은 조건을 쓴다. 거르기는 알림 설정과 무관하다.

**DEC-263 지운 알림은 다시 만들지 않는다.** 불변식: **표지는 생성기가 그 ID를 만들 수 있는 마지막 때보다 오래 남아야 한다.**

- `markDismissed`의 머리말 조건에 `auto:`를 더한다. 남기는 기간 계산은 고치지 않는다.
- 밀린 할 일·회고는 `expiresAt`이 생성 구간의 끝이라 불변식이 성립한다.
- 연속 놓침은 조건이 끝없이 이어질 수 있어 `expiresAt`을 `9999-12-31T00:00:00Z`로 둔다. 표지는 루틴·흐름당 한 행이고 계정 삭제 때 지워진다. 완료해 기준일이 바뀌면 새 흐름이다.
- 메모 제안도 `9999-12-31T00:00:00Z`다. 메모를 고치면 `updatedAt`이 다시 7일 안이 되므로 표지가 만료되면 안 된다. 표지는 메모당 한 행이다.
- 새 생성기도 `DueReminders`의 만들기 함수(`:159-174`)를 함께 써서 표지 확인과 ID 중복 처리를 한 곳에 둔다(패키지 static으로 바꾼다).

**DEC-264 버그 제보 첨부 정보**

- `BUG` 유형에만 선택 필드 `screen appVersion platform viewport userAgent`를 받는다. 다른 유형에 오면 400.
- 스크린샷: 최대 3장, PNG·JPEG, 한 장 3 MiB 이하(전송 합계 9 MiB, 요청 한도 11 MB 안). 한 변 10000px·총 2000만 화소 이하. 계정당 24시간에 10장. 사용자가 지워도 이 셈은 줄지 않는다(행과 `created_at`은 남기고 내용만 null).
- 화면은 고른 파일을 캔버스에 다시 그려 보낸다(PNG·JPEG·WebP 선택 가능, 긴 변 2560px 이하로 줄임, 촬영 방향 반영). 미리보기는 실제로 보낼 그림이다.
- 서버는 화면을 믿지 않는다. 내용으로 형식을 판별하고, 디코드 전에 크기를 확인하고, 디코드해서 **다시 인코딩**한 결과만 저장한다(EXIF 등 메타데이터 제거). 다시 인코딩한 결과가 5 MiB를 넘으면 400.
- 보관: 올린 때부터 최대 180일. 답변 완료(`ANSWERED`)가 되면 `min(지금 만료, 지금+90일)`, 다시 다른 상태가 되면 `올린 때+180일`. 만료된 것은 지우기 전에도 404.
- 사용자는 자기 문의의 스크린샷을 모두 지울 수 있다. 사용자 다시 내려받기는 만들지 않는다.
- 관리자(`ADMIN_OPS`)만 보고, 볼 때마다 감사 기록을 남긴다. 문의 본문·자동 정보의 보관 기간은 이 문서에서 바꾸지 않는다.

**DEC-265 저장 위치 변경.** 설계 17 3-2절 '버그 제보 양식' 행(`docs/design/17-admin-console.md:73`)의 "다시 쓸 기존 기능: 첨부(`/api/attachments`)" 대신 전용 표 `support_screenshot`을 쓴다. 이유는 3절 표. 결정 문서에 옮길 때 17 문서의 그 칸과 IMP-034 (1)의 수용 기준 "`/api/attachments`의 한도·권한을 확인"도 함께 고친다.

## 5. 화면

### 5-1. 자동화 설정 (`/settings/automation`)

```
넓은 화면                                        390 / 320px
[자동화 규칙] [AI 연동]                           [자동화 규칙][AI 연동]
(i) 알림은 앱이나 알림함을 열 때 만들어져요.        (i) 안내(여러 줄)
+ 루틴 ------------------------------------+      + 루틴 ----------------+
| 루틴 연속 놓침 알림              [스위치] |      | 루틴 연속 놓침 [스위치]|
| 설명 …  놓친 횟수 [ 3 ] 번                |      | 설명                  |
+------------------------------------------+      | 놓친 횟수 [3] 번       |
+ 할 일 / 일정 / 메모 / 리포트 …            +      +----------------------+
```

- 기존 규칙 카드와 `role="switch"` 버튼(`SettingsAutomationView.vue:120`)을 그대로 쓴다. 320px에서 제목은 줄바꿈하고 스위치는 줄어들지 않는다. 가로 넘침 없음.
- 세 서버 규칙 상태:

| 상태 | 표시 |
|---|---|
| 비로그인 | 스위치 비활성, "로그인하면 켤 수 있어요" |
| 불러오는 중 | 스위치 비활성, "설정을 불러오는 중이에요" (`role="status"`) |
| 불러오기 실패 | 스위치 비활성, "설정을 불러오지 못했어요" + `TbButton` 다시 시도 |
| 저장 중 | 누른 스위치 비활성 |
| 저장 실패·409 | 이전 값으로 되돌리고 `DueReminderSettings.vue:46`과 같은 문구 |
| 업무 카테고리 없음 | 회고 카드에 "‘업무’ 카테고리가 없어 알림이 만들어지지 않아요" |
| 업무 카테고리 있음 | 회고 카드에 항상 "카테고리 이름을 바꾸면 전에 만든 일정은 알림에서 빠져요" |

- 빈 상태·잠김: 해당 없음(규칙 목록은 고정). 주간 메일 카드는 화면에 보이지 않는다(DEC-337로 바뀜). 규칙 탭 안내 문장도 '리포트' 항목이 없는 상태에 맞춘다.
- 네 규칙의 예전 브라우저 값은 읽지 않는다. 모두 꺼짐에서 시작한다.
- 키보드: 기존 탭·스위치 순서. 각 스위치는 `aria-label`에 제목, `aria-describedby`에 설명·상태 문구를 잇는다.
- `RoutineListView.vue:335-338`의 '자동화 켜짐' 배너는 지운다(브라우저 값 기준이라 실제 설정과 어긋난다).
- 알림함: 종류 거르기에 `자동화`가 자동으로 생긴다(`NotificationsView.vue:22`). 누르면 `router.push(n.link)`(`:74`, `FE/components/SidePanel.vue:26`).
- 회고 링크의 `?date=`는 기존 `followDateQuery`(`FE/store/plannerDate.js:56-61`)가 `/planner/daily`에서 이미 처리한다. 플래너 화면은 고치지 않는다.
- 메모 화면 배너(`MemoInboxView.vue:241-244`)는 계정 설정이 켜졌을 때만 보이고, 문구를 "자동화 켜짐 · #할일 을 적은 메모는 알림함에 알려드려요"로 바꾼다. 비로그인에는 없다.
- 메모 규칙 카드 제목·설명(`automations.js:12` 부근)은 5-4의 문구로 바꾼다.

### 5-2. 문의 화면 (`/settings/support`, 유형이 버그 제보일 때)

```
넓은 화면
[일반 문의] [버그 제보*] [개선 요청]
제목 [_______________________________]
내용 [_______________________________]
+ 함께 보내는 정보                               [스위치 켬] +
| 직전 화면   /tasks/:id                                    |
| 앱 버전     0.1.0                                         |
| 기기        web · 390x844                                 |
| 브라우저    Mozilla/5.0 (…)  (줄바꿈)                      |
+-----------------------------------------------------------+
스크린샷 (선택, 최대 3장)  [파일 고르기]
(!) 일기·돈·업무·대화나 다른 사람 정보가 보이면 가리거나 빼 주세요.
[미리보기 ×] [미리보기 ×]
[문의 보내기]

390 / 320px: 한 열. 정보는 '이름' 아래 '값', 미리보기는 320px에서 2열, 버튼은 전체 폭.
```

| 상태 | 표시 |
|---|---|
| 직전 화면 없음(새로 고침·직접 진입) | "직전 화면: 알 수 없음", 값은 보내지 않음 |
| 스위치 끔 | 목록을 흐리게 하지 않고 "이 정보는 보내지 않아요"로 바꿈. 스크린샷은 따로다 |
| 파일 처리 중 | "이미지를 준비하는 중이에요", 보내기 비활성 |
| 파일 거부(형식·크기·장수) | 파일 칸 아래 오류 글자(`role="alert"`), 입력한 내용 유지 |
| 보내는 중 | 보내기 비활성(중복 누름 방지) |
| 보내기 실패 | 제목·내용·그림 유지, 오류 글자 |
| 비로그인 | 지금과 같음(문의 양식 대신 로그인 안내) |
| 다른 유형 선택 | 정보·스크린샷 영역을 숨기고 보내지 않음. 버그로 돌아오면 유지 |
| 내 문의 목록 | 그림이 있으면 "스크린샷 {n}장" + [스크린샷 지우기], `tbConfirm`으로 확인 |

- 파일 입력은 `label`이 붙은 `input type="file" accept="image/png,image/jpeg,image/webp" multiple`. 미리보기 `alt`는 "스크린샷 {n}", 지우기 버튼 이름은 "스크린샷 {n} 빼기". 뺀 뒤 초점은 다음 미리보기의 지우기 버튼, 없으면 파일 입력.
- 터치 대상 44px 이상. 색만으로 상태를 말하지 않는다.
- 직전 화면: 새 모듈 `FE/features/support/lastScreen.mjs`가 `router.afterEach`에서 기억한다(메모리만, 계정이 바뀌면 지움). `/settings`, `/settings/support`, `/more`(`FE/router/index.js:313`), `/auth/…`는 기억하지 않는다. 값은 `to.matched.at(-1).path`에서 `(...)` `?` `*` `+`를 뺀 것이다. 그래서 설정 구역은 `/settings/:section`으로만 남는다.
- 플랫폼: `Capacitor.getPlatform()`(ios/android), 데스크톱은 `onDesktop`(`FE/features/auth/appSession.js:5`), 그 밖 `web`. `userAgent`는 200자에서 자른다. 앱 버전은 `vite.config.js`의 `define`으로 `package.json` 값을 넣고, 상수가 없으면(시험) 빈 값.
- 버그 안내 문구(`tickets.mjs:19`)는 "화면 주소와 기기 정보는 아래에 보이는 값만 함께 보내요."로 바꾼다. 비밀번호·카드 번호 안내는 유지한다.

### 5-3. 관리자 CS 화면

- 문의 상세에 '함께 온 정보' 정의 목록(있는 값만, 모두 글자로 표시)과 '스크린샷' 목록(크기, 지워지는 날). [보기]를 누를 때만 파일을 받아 `TbModal`에 보인다. 닫으면 object URL을 해제한다.
- 상태: 받는 중, 실패("불러오지 못했어요"+다시 시도), 만료·삭제(404: "지워진 파일이에요"). 320px에서 그림은 폭 100%.

### 5-4. 문구 (한국어 / 영어, `dictionary.mjs`)

| 한국어 | 영어 |
|---|---|
| 루틴 연속 놓침 알림 | Missed routine alert |
| 정한 횟수만큼 연속으로 놓치면 알림함에 알려드려요 | Get an inbox alert after missing a routine several times in a row |
| 놓친 횟수 / 번 | Misses / times |
| 밀린 할 일 알림 | Overdue task alert |
| 마감이 지난 할 일을 알림함에 알려드려요. 지난 7일까지만 알려요 | Inbox alerts for tasks past due, up to 7 days back |
| 일정 회고 알림 | Event review alert |
| 메모 → 할 일 제안 알림 | Memo to task suggestion |
| #할일 을 적은 메모를 알림함에 알려드려요. 메모는 바뀌지 않아요 | Inbox alerts for memos tagged #todo. Your memo is not changed |
| 자동화 켜짐 · #할일 을 적은 메모는 알림함에 알려드려요 | Automation on · memos tagged #todo show up in your inbox |
| 카테고리 이름을 바꾸면 전에 만든 일정은 알림에서 빠져요 | If you rename the category, events created earlier are not included |
| ‘업무’ 일정이 끝나면 회고를 남기라고 알려드려요 | Reminds you to write a review after a work event ends |
| 알림은 앱이나 알림함을 열 때 만들어져요. 메일이나 푸시는 보내지 않아요 | Alerts are created when you open the app or inbox. No email or push |
| 로그인하면 켤 수 있어요 | Sign in to turn this on |
| 자동화 | Automation |
| 함께 보내는 정보 | Sent with your report |
| 직전 화면 / 앱 버전 / 기기 / 브라우저 | Previous screen / App version / Device / Browser |
| 알 수 없음 / 이 정보는 보내지 않아요 | Unknown / This info will not be sent |
| 스크린샷 (선택, 최대 3장) | Screenshots (optional, up to 3) |
| 일기·돈·업무·대화나 다른 사람 정보가 보이면 가리거나 빼 주세요 | Hide or remove diary, money, work, chat or other people's information |
| 스크린샷은 운영 관리자만 볼 수 있고, 답변 후 90일(최대 180일) 뒤 지워져요 | Only operators can view screenshots. Deleted 90 days after a reply (180 days at most) |
| 스크린샷 {n}장 / 스크린샷 지우기 | {n} screenshot(s) / Delete screenshots |

알림 제목은 지금 서버 알림처럼 한국어로만 저장한다(영어 표시 언어에서도 같다). 영어 화면의 태그 안내는 `#todo`, 한국어는 `#할일`이며 둘 다 언어와 무관하게 인식한다. `screens.js`·카탈로그의 '지연 할 일 재배치 제안' 문구는 '밀린 할 일 알림'으로 바꾼다.

## 6. API

### 6-1. 자동화 설정

- `GET /api/settings/automation`, `POST` 같은 경로, 본문 `{ "value": {...}, "version": n }`(기존 `SettingsService.save`, `:44-66`). 첫 저장은 행을 만들고, 그 뒤 version이 다르면 409.
- `value`의 허용 키: `routineStreakAlert` boolean, `routineStreakDays` 정수 1~14, `overdueTaskAlert` boolean, `eventReviewAlert` boolean, `memoTodoAlert` boolean. 모두 선택. 그 밖의 키나 형식은 400.
- 화면은 `dueSettings.mjs`처럼 저장된 값에 바꾼 키만 합쳐 보낸다.

### 6-2. 알림 생성

`POST /api/notifications/due-refresh`는 경로·응답(`{created}`)이 같고, `created`에 새 규칙 수를 더한다. 새 클래스 `BE/records/AutomationReminders.refresh(user)`를 컨트롤러가 부른다. 세 설정이 모두 꺼져 있으면 아무것도 읽지 않고 0. 자체 5분 간격을 두므로 방금 켠 규칙은 최대 5분 뒤에 반영될 수 있다. `DueReminders` 생성자는 바꾸지 않는다.

### 6-3. 문의

| 요청 | 내용 |
|---|---|
| `POST /api/support/tickets` (JSON) | 지금 형식 그대로 + BUG일 때 선택 필드 5개. 설치된 옛 앱은 그대로 동작 |
| `POST /api/support/tickets` (`multipart/form-data`) | `ticket`(application/json, 위와 같음), `files` 1~3개. BUG만. 문의와 그림을 한 트랜잭션에 저장(하나라도 실패하면 둘 다 없음) |
| `GET /api/support/tickets` | 각 항목에 `screenshotCount`(만료 제외, 조회 때 계산) 추가 |
| `DELETE /api/support/tickets/{id}/screenshots` | 내 문의의 그림 모두 삭제(내용만 null). 204. 남의 것·없는 문의 404. 다시 불러도 204 |
| `GET /api/admin/tickets` | 각 항목에 `screenshots: [{id,width,height,sizeBytes,expiresAt}]`. 파일 내용은 읽지 않음 |
| `GET /api/admin/tickets/screenshots/{fileId}` | 파일. 선배 증빙처럼 `PortfolioAttachmentController.fileResponse` 사용(`BE/mentor/MentorReviewController.java:25-27`), `no-store` |

필드 검증: `screen` `^/$|^(/(:[A-Za-z]{1,30}|[a-z][a-z0-9-]{0,30})){1,6}$`(실제 UUID는 길이에서 걸린다), `appVersion` `^[0-9A-Za-z.+-]{1,20}$`, `platform` `web|ios|android|desktop`, `viewport` `^\d{1,5}x\d{1,5}$`, `userAgent` 1~200자, 제어 문자 없음.

- 오류: 400 `VALIDATION_FAILED`(필드, 형식, 장수, 크기, 화소), 403, 404, 429 `RATE_LIMITED`(24시간 10장, 지운 것 포함). 요청 전체 한도 초과도 화면에는 "파일이 너무 커요"로 보인다(서버 응답 코드는 10절).
- 권한: 사용자 API는 로그인 + `liveLogin.require()`(`SupportController.java:28`). 관리자 API는 `ADMIN_OPS`, 열람은 선배 증빙(`BE/mentor/MentorReviewService.java:141-152`)처럼 다시 확인하고 `TICKET_SCREENSHOT_VIEW`를 감사에 남긴다.
- 이미지 디코드·인코딩은 계정 행을 잠그기 전에 끝낸다.
- 동시 수정: 관리자가 답하는 중 사용자가 그림을 지우면 열람이 404. 답변 저장은 문의 version 규칙 그대로이며 만료 갱신은 같은 트랜잭션.
- 중복 요청: 지금처럼 멱등 키 없음. 화면이 보내는 중 버튼을 막는다.

## 7. 저장

### 알림

새 표·새 `FeatureType` 없음. `NOTIFICATION`, `DISMISSED_REMINDER`, `SETTING(automation)`을 쓴다. 계정 삭제는 `feature_record` 삭제에 포함된다.

### 문의

- `TICKET` 허용 필드에 5개를 더한다(`FeatureType.java:62`), 검증은 `BE/feature/FeatureInput.java`의 `case TICKET`. 관리자 답변은 기존 payload를 복사하므로 값이 남는다.
- 새 표: `db/workspace/V22__support_screenshot.sql`

```sql
CREATE TABLE IF NOT EXISTS support_screenshot (
    id           VARCHAR(36)  NOT NULL PRIMARY KEY,
    owner_id     VARCHAR(36)  NOT NULL,
    ticket_id    VARCHAR(100) NOT NULL,
    content_type VARCHAR(20)  NOT NULL,
    width        INT          NOT NULL,
    height       INT          NOT NULL,
    size_bytes   INT          NOT NULL,
    content      MEDIUMBLOB   NULL,
    created_at   DATETIME(6)  NOT NULL,
    expires_at   DATETIME(6)  NOT NULL,
    INDEX ix_support_screenshot_ticket (owner_id, ticket_id),
    INDEX ix_support_screenshot_expiry (expires_at),
    INDEX ix_support_screenshot_quota (owner_id, created_at)
);
```

  기존 관례대로 FK 없음. 열 타입(특히 `ticket_id` 길이, H2 호환)은 구현 때 `feature_record` 정의와 맞춘다. 시각은 UTC.
- 삭제와 정리: 사용자가 지우면 `content`를 바로 null로 바꾼다. 하루 한 번 `@Scheduled`(`MentorEvidenceSweep`과 같은 방식)가 만료된 내용을 null로 바꾸고, `content`가 null이며 `created_at`이 24시간보다 지난 행을 지운다. 목록·장수·파일 받기는 null 행을 없는 것으로 본다. 24시간 한도는 null 행까지 센다. '새 스케줄러 없음'은 알림 생성에 대한 것이고, 이 작업은 파일 삭제다.
- 계정 삭제: `BE/operations/AccountPurge.java`의 통째 삭제 목록(`:34` 아래)에 `DELETE FROM support_screenshot WHERE owner_id = ?`.
- 내려받기·백업: 싣지 않는다. 지금 직접 백업 종류에 문의가 없으므로(`BE/operations/BackupService.java:24-25`) `EXCLUDED` 목록은 고치지 않는다. 서버 DB 백업에는 포함되며 처리방침의 백업 문장을 따른다.
- 개인정보 문구(`FE/components/LegalDocument.vue`): 1항 '이용자가 직접 적거나 올릴 때'에 "버그 제보 스크린샷", "버그 제보에 함께 보내기로 둔 직전 화면 주소 형태, 앱 버전, 기기 종류·화면 크기, 브라우저 정보"를 더하고, 보관·파기 항에 "스크린샷은 올린 뒤 180일 안, 답변 완료 뒤 90일 안에 지웁니다. 직접 지울 수 있습니다"를 더한다. 판은 네 설계 공통 규칙을 따른다: 배포일이 v2.6 시행일(2027-01-01) 전이고 v2.6 동의를 받은 운영 계정이 없으면 v2.6 본문에 넣는다. 그 밖에는 새 판 번호와 시행일을 사용자가 정하고 `LegalDocument.vue:17`, `BE/auth/LegalEdition.java:6`, 사전, 판 문자열을 고정한 시험을 함께 고친다. 판은 한 번만 올린다.

## 8. 구현 범위

### 8-1. 고칠 파일

| 영역 | 파일 |
|---|---|
| 알림(서버) | `records/AutomationReminders.java`(새), `records/DueReminders.java`(`auto:`, 만들기 함수 static), `contract/NotificationRefreshController.java`, `operations/SettingsService.java` |
| 알림(화면) | `store/automations.js`(네 규칙을 서버 설정으로), `features/notifications/automationSettings.mjs`(새), `views/settings/SettingsAutomationView.vue`, `views/routines/RoutineListView.vue`, `views/memo/MemoInboxView.vue`, `data/screens.js` |
| 문의(서버) | `feature/FeatureType.java`, `feature/FeatureInput.java`, `operations/SupportController.java`, `operations/SupportScreenshots.java`(새: 검증·저장·만료), `operations/AdminService.java`, `contract/AdminController.java`, `operations/AccountPurge.java`, `auth/LegalEdition.java`, `db/workspace/V22__support_screenshot.sql`(새) |
| 문의(화면) | `features/support/tickets.mjs`, `features/support/lastScreen.mjs`(새), `features/support/faq.mjs`(`:37` 근거 메모. 운영 콘텐츠 설계가 먼저 구현되면 `faq-private-info` 행을 이 묶음의 마이그레이션이나 관리자 편집으로 고치고, 뒤에 구현되면 V34가 고친 문구를 옮긴다), `views/settings/SettingsSupportView.vue`, `router/index.js`, `vite.config.js` |
| 관리자 | `features/admin/ticketAdmin.mjs`(파일 받기), `features/admin/auditLog.mjs`(이름표), `views/admin/AdminCsView.vue` |
| 함께 고치는 파일 | `features/i18n/dictionary.mjs`(5-4 문구), `AccountPurge`(위), `frontend/scripts/frontend-api-contract.mjs`(새 경로·필드, 알림 삭제 설명에 `auto:`), `docs/api/` 명세, `LegalDocument.vue`(7절). `personas.mjs`는 새 화면이 없어 고치지 않음 |
| 문서 | `docs/database/current-database.md`, `db/workspace/README.md`, 설계 12·17, backlog IMP-034 |

`FE/features/attachments`와 `AttachmentController`는 고치지 않는다.

### 8-2. 깨질 수 있는 기존 시험

- 새 표를 시험 스키마에 더한다. `SupportTicketFlowTest` 등은 `FeatureTestConfig`(`backend/src/test/java/kr/timebar/diary/feature/FeatureTestConfig.java:35`)의 스크립트 목록, `WithdrawalHttpTest`는 자기 `schema-locations`(`:60`)다. `AccountPurge`를 실제로 실행하는 시험이 더 있는지는 전체 시험으로 확인한다.
- `NotificationRefreshController` 생성자를 직접 쓰는 `MentorSweepTest`.
- `frontend/tests/settings-automation-tabs.test.mjs`(서버 설정 호출 추가), `imp109-screens.test.mjs` ⑧(주간 메일 기본 꺼짐은 유지돼야 한다).
- `support-faq.test.mjs`, 문의 유형 시험(버그 안내 문구를 고정한 경우), `i18n-dictionary.test.mjs`, API 계약 검사.
- 처리방침 글·판을 확인하는 시험(`browser-check-fixes`, `withdrawal-view` 등과 서버의 판 시험).

### 8-3. 새 시험

- `AutomationRemindersTest`(고정 시계): 설정 없음=0건 / 연속 N-1과 N / 쉬는 날·중지·`notify=false` / 완료하면 새 흐름 / 마감 알림 구간과 밀린 구간의 경계(날짜만, 시각 있음) / 8일째 제외 / 상위 5개 / 회고 있으면 없음·날짜당 1개 / 지운 뒤 `DISMISSED_KEEP`보다 뒤에 다시 계산해도 없음(네 규칙 각각) / `CANCELED` 제외 / 오늘 회차 완료 루틴 제외 / 메모: `actionable`, `#할일`, `#TODO` 포함, `#할일목록`·`a#할일` 제외, 7일 경계, 상위 5개, 고쳐도 한 번, 지운 뒤 고쳐도 없음.
- 설정 검증: 허용 키·범위·409.
- `SupportScreenshotFlowTest`: BUG만, 형식 위장·화소 초과·4장·한도 429(지운 뒤에도 유지), 정리 뒤 24시간 지난 null 행만 삭제, 저장본에 EXIF 없음, 실패 시 문의도 없음, 남의 문의 삭제 404, 일반 사용자 관리자 경로 403, 열람 감사, 만료 404, 답변 완료·재개 때 만료일, 계정 삭제 뒤 0행.
- 화면: `lastScreen`(건너뛰는 경로, `:id` 패턴, 계정 변경), 스위치 끄면 필드 없음, 비로그인 스위치 비활성, '할일 후보' 거르기와 배너가 서버 조건·계정 설정을 따름.
- `user-build-no-admin.test.mjs`가 그대로 통과해야 한다.

### 8-4. 수용 기준

1. 새 계정과 기존 계정 모두 네 스위치가 꺼져 있고, 켜기 전에는 `자동화` 알림이 생기지 않는다.
2. 켠 뒤 알림함을 열면(5분 간격) 조건에 맞는 알림이 한 번 생기고, 다시 열어도 늘지 않는다.
3. 지운 `자동화` 알림은 같은 흐름·마감·날짜로 다시 생기지 않는다.
4. 밀린 할 일 알림을 누르면 그 할 일이 열린다. 같은 마감의 '마감' 알림 구간 안에서는 밀린 알림이 없다.
5. 회고 알림을 누르면 `/planner/daily`가 그 날짜로 열린다.
6. 버그 제보 화면에 보이는 값과 관리자 화면의 값이 같고, 스위치를 끄면 관리자 화면에 자동 정보가 없다.
7. `/tasks/{실제ID}`에서 문의로 가면 `/tasks/:id`만 저장된다.
8. 스크린샷은 관리자만 열 수 있고 열 때마다 감사 로그에 남는다. 사용자의 파일 목록과 백업에는 없다.
9. 1440·390·320px에서 두 화면에 페이지 가로 넘침이 없고 키보드만으로 첨부·제거·전송이 된다.
10. 켠 뒤 `#할일`을 적은 메모를 저장하면 알림이 한 번 생기고, 누르면 메모 목록이 열리며, '할일 후보' 거르기에 그 메모가 보인다. 메모 내용은 바뀌지 않는다.
11. 취소한 할 일과 오늘 회차를 완료한 루틴에는 알림이 생기지 않는다.
12. 스크린샷을 지우고 다시 올려도 24시간 10장을 넘지 못한다.

### 8-5. 배포·되돌리기

- Flyway 병합 순서는 **V22(이 문서) → V23(2단계 인증)**. 낮은 번호가 나중에 병합되면 적용된 DB에서 Flyway 검증이 실패한다.
- 개발 순서: 히스토리·공수 → 이 문서 → 2단계 인증 → 같이 집중. 이 문서 안에서는 알림(표 없음) → 문의 순으로 나눠 병합할 수 있다.
- 배포는 서버 먼저, 화면 다음. 옛 화면은 새 서버에서 그대로 동작한다. 새 화면이 옛 서버에 BUG 자동 필드를 보내면 400이므로 순서를 지킨다.
- 되돌리기: 화면을 먼저 되돌린다. 서버를 되돌려도 `support_screenshot` 표와 `auto:` 알림 행은 남겨 둔다(표를 지우거나 Flyway 이력을 고치지 않는다). 옛 서버는 만료 삭제를 하지 않으므로 오래 되돌릴 때는 수동 삭제가 필요하다. 이미 V22가 적용된 DB에 옛 서버를 띄울 수 있는지는 Flyway 설정을 확인한다.

## 9. 해당 없음

- 알림 쪽 새 API 경로·새 표: 해당 없음(기존 것 사용).
- 외부 전송: 해당 없음. 알림과 제보는 이 서버 안에만 남는다.

## 10. 남은 확인 (확인 안 함)

- `eclipse-temurin:17-jre-alpine`(`infra/deploy/Dockerfile.api:1`)에서 `ImageIO` PNG·JPEG 읽기·쓰기와 2000만 화소 메모리 사용량.
- Android·iOS 웹뷰와 Electron에서 파일 선택, `createImageBitmap`의 방향 반영. iOS의 HEIC는 선택 때 JPEG로 바뀌는지.
- `multipart` 두 `POST` 매핑의 `consumes` 분리, 요청 한도 초과 때의 응답 코드, Nginx 경로의 `client_max_body_size`.
- 화면의 `apiRequest`는 `FormData`를 그대로 보낸다(`FE/features/auth/session.js:250`). 이때 시간 제한이 없으므로(`apiRequest.js:6`) 취소 신호를 줄지.
- 화면이 카테고리 이름을 바꿀 때 기존 일정의 `category`를 함께 고치는지. 고친다면 5-1의 안내 문구를 뺀다.
- 메모 `updatedAt` 글자의 형식(7일 판정에 쓴다).
- `expiresAt` 9999년 값이 알림 화면·내보내기의 날짜 처리에 문제 없는지.
- `AutomationReminders`가 여러 서버에서 돌 때의 간격(기존 `DueReminders`처럼 서버별).
- MySQL 8.4 실제 적용, 실제 브라우저 화면, 시험 실행은 하지 않았다.
