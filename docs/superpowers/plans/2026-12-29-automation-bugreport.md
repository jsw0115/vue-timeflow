# 자동화 앱 안 알림과 버그 제보 자동 첨부 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 자동화 규칙 넷(루틴 연속 놓침, 밀린 할 일, 일정 회고, 메모→할 일)이 계정 설정에 따라 알림함 알림을 만들고, 버그 제보가 화면에 보인 자동 정보와 스크린샷을 함께 보내며 운영 관리자가 그것을 본다.

**Architecture:** 알림은 기존 `POST /api/notifications/due-refresh`에 새 생성기 `AutomationReminders`를 이어 붙인다. 만들기·지운 표지는 `DueReminders`의 함수를 함께 쓴다. 제보의 자동 정보는 `TICKET` payload에, 그림은 전용 표 `support_screenshot`에 둔다. 그림의 검사·저장·만료는 `SupportScreenshots` 한 곳이 맡고 `AdminService`가 이를 불러 목록·열람·감사를 처리한다.

**Tech Stack:** Java 17, Spring Boot 4.2.1, JdbcTemplate, Flyway, H2 시험, ImageIO / Vue 3, Vite 6, node:test. 새 의존성은 없다.

**Spec:** `docs/superpowers/specs/2026-12-29-automation-bugreport-design.md` (DEC-262~265). 규칙의 세부 조건은 4절, 화면 문구는 5-4절, 필드 검증은 6-3절이 원문이다. 이 계획과 다르면 아래 "계획에서 맞춘 것"에 적힌 항목만 계획을 따른다.

경로 줄임: `BE/` = `backend/src/main/java/kr/timebar/diary/`, `BT/` = `backend/src/test/java/kr/timebar/diary/`, `FE/` = `frontend/src/`, `FT/` = `frontend/tests/`.

## Global Constraints

- 저장소는 공개다. 코드 주석·커밋·문서에는 목표 동작만 적는다. 시험 자료에 실제 이름·주소·토큰을 넣지 않는다.
- 관리자 API 주소와 관리자 코드는 사용자 앱 묶음에 들어가지 않는다. `FE/features/admin`·`FE/views/admin`에만 두고, 사용자 쪽 파일에서 불러오지 않는다. `FT/user-build-no-admin.test.mjs`가 그대로 통과해야 한다.
- Flyway 번호는 **병합할 때의 다음 빈 번호**다. main의 마지막은 V21이라 이 문서는 임시로 V22를 쓴다. 병합 직전에 Task 10의 번호 확인을 한다. 이미 적용된 마이그레이션 파일은 고치지 않는다.
- 새 표는 FK 없이, 시각은 UTC `DATETIME(6)`, 끝은 `ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`. `users`와 SQL로 조인하지 않는다.
- 사용자 쓰기 API는 `LiveLogin.require()`, 관리자 쓰기·열람은 `AdminService.requireLiveActor()`와 `require(OPS)`를 거친다. 잠금 뒤에 세거나 읽는 트랜잭션은 `READ_COMMITTED`다.
- 서버를 먼저, 화면을 다음에 배포한다. 작업 순서도 서버 작업이 화면 작업보다 앞이다.
- 화면 글자는 `tr()`와 `FE/features/i18n/dictionary.mjs`를 쓴다. 문구는 설계 5-4절 그대로다. 색·간격은 기존 토큰과 클래스만 쓴다. 이모지는 쓰지 않는다.
- iOS 14에서 돌아야 한다(`FT/ios14-compat.test.mjs`).
- 새 소스 파일 첫 줄에 한국어 설명 한 줄을 둔다.
- API를 바꾸는 작업은 같은 작업 안에서 `node frontend/scripts/frontend-api-contract.mjs`와 `node frontend/scripts/api-inventory.mjs`로 문서를 다시 만들고 `--check`까지 통과시킨다. 생성 파일은 손으로 고치지 않는다.
- 각 작업은 시험이 모두 통과한 상태로 끝내고 의미 단위로 커밋한다. 푸시·배포는 따로 허락받는다.
- 실행하지 않은 확인은 `NOT_RUN`으로 적는다.

## 계획에서 맞춘 것 (설계와 코드를 대조한 결과)

1. 설계 5-1·6-2절의 "세 규칙·세 설정"은 **넷**으로 읽는다.
2. `due-refresh`는 자동화 설정을 먼저 읽고, 켜진 규칙이 없으면 5분 간격 표시도 남기지 않고 0을 돌려준다. 그래서 꺼진 상태에서 처음 켠 규칙은 다음 호출에 바로 반영된다. 켜진 규칙이 이미 있으면 설계대로 최대 5분이 걸린다.
3. 중지 기간 제외는 `ScheduleService.planned`가 `RoutineRules.paused`로 이미 처리한다. 따로 검사하지 않고 시험으로만 고정한다.
4. 주간 메일 카드는 DEC-337에 따라 보이지 않게 한다. `AUTOMATION_CATALOG`의 `weekly-report`에 `hidden: true`를 두고 `automationsByDomain()`이 거른다. 카탈로그 항목은 남긴다(`FT/imp109-screens.test.mjs` ⑧). `StatsGodlifeView.vue`의 카드도 같은 값으로 숨긴다. 이 부분은 계정 저장·표시 설계(`2026-12-29-account-saved-display-design.md`)와 겹치므로 먼저 병합된 쪽의 `hidden`을 쓴다.
5. DEC-262~265는 결정 문서에 이미 있다. 남은 문서는 설계 17의 첨부 칸과 IMP-034 (1)의 수용 기준이다.
6. 요청 전체 한도(파일 10 MB, 요청 11 MB)와 Nginx의 `client_max_body_size 11m`은 합계 9 MiB에 맞으므로 바꾸지 않는다. 넘으면 서버 응답은 413이다. Nginx의 413은 본문이 JSON이 아닐 수 있어 화면은 **상태 코드**로 판단한다.
7. 같은 주소의 `POST`가 둘(JSON, multipart)이 되므로 문서 생성기 두 곳을 고친다(Task 5).
8. 관리자 답변 응답에도 `screenshots`를 싣는다. 관리자 화면은 저장한 뒤 그 행을 응답으로 바꾼다.
9. 관리자 파일 응답은 기존 `fileResponse`(첨부, `nosniff`, `no-store`)를 그대로 쓴다. 화면이 앞 바이트로 형식을 정해 그림 Blob을 만든다.
10. 카테고리 이름 바꾸기는 `categories` 설정만 저장하고 일정의 `category`는 두므로, 설계 5-1절의 "카테고리 이름을 바꾸면 …" 안내를 그대로 둔다.
11. 메모의 `updatedAt`은 `Instant` 글자라 `Instant.parse`로 읽는다. 화면이 `expiresAt`을 쓰는 곳은 `action`이 있는 알림뿐이라 9999년 값이 영향을 주지 않는다.
12. 생성자를 직접 부르는 시험은 설계 8-2절보다 많다. 각 작업의 Files에 모두 적었다.

## 계획에서 정한 것 (설계에 없던 값)

- 그림 준비는 모든 브라우저에서 `Image` + object URL + 캔버스로 한다. `createImageBitmap`은 쓰지 않는다. 방향은 브라우저가 그릴 때 반영한다.
- PNG를 고르면 PNG로 만들고 3 MiB를 넘으면 JPEG(흰 바탕, 품질 0.9, 그다음 0.8)로 바꾼다. 그래도 넘으면 "파일이 너무 커요". JPEG·WebP는 처음부터 JPEG다.
- 서버의 JPEG 다시 인코딩 품질은 0.9다. CMYK처럼 ImageIO가 읽지 못하는 그림은 400이다.
- 직전 화면은 값과 함께 그때의 계정 ID를 메모리에 두고, 읽을 때 계정이 다르면 없는 것으로 본다. 계정 변경을 따로 감시하지 않는다.
- 앱 버전은 `vite.config.js`의 `define`에 `import.meta.env.VITE_APP_VERSION`으로 넣는다. 시험 환경에는 값이 없어 빈 값이 된다. 빈 값인 필드는 보내지 않는다.
- 만료 정리 시각은 `${app.support.sweep-cron:0 40 4 * * *}`.
- 다시 여는 문의의 만료 연장은 **내용이 남아 있고 아직 만료되지 않은** 그림에만 적용한다.
- 관리자 문의 목록의 스크린샷은 한 번의 조회로 읽어 문의별로 나눈다.

## Review Focus

- 지운 `auto:` 알림이 네 규칙 모두에서 다시 생기지 않는가(표지가 생성 구간보다 오래 남는가).
- 그림의 검사·디코드가 계정 행 잠금 전에 끝나고, 한도 확인·문의·그림 저장이 한 트랜잭션인가.
- 24시간 10장 한도가 지운 그림을 포함하고 동시 요청에서도 지켜지는가.
- 만료되거나 지운 그림이 목록·장수·열람 어디에도 나오지 않는가.
- 화면에 보인 자동 정보와 저장된 값이 같은가. 실제 ID가 `screen`에 들어가지 않는가.
- 관리자 주소가 사용자 묶음에 없는가.

---

### Task 1: 자동화 설정 서버 검증

**Files:**
- Modify: `BE/operations/SettingsService.java` (`save`의 구역별 검증)
- Modify: `frontend/scripts/frontend-api-contract.mjs` (설정 저장 설명에 `automation` 허용 키)
- Test: `BT/operations/AutomationSettingsTest.java` (새)

**Interfaces:**
- Produces: `POST /api/settings/automation` 본문 `{value:{routineStreakAlert?:boolean, routineStreakDays?:1~14 정수, overdueTaskAlert?:boolean, eventReviewAlert?:boolean, memoTodoAlert?:boolean}, version?}`. 그 밖의 키·형식은 400.

- [ ] **Step 1: 실패하는 시험을 쓴다.** `FeatureTestConfig`의 `SettingsService`로 다음을 검사한다.

```java
@Test void savesOnlyKnownKeysAndKeepsPartialValues()       // 키 하나만 있어도 저장, 다시 읽으면 같은 값
@Test void rejectsUnknownKeyAndWrongTypes()                // {"weekly":true}, "true" 문자열, 값이 목록인 경우 → VALIDATION_FAILED
@Test void streakDaysIsAnIntegerFromOneToFourteen()        // 1·14 통과, 0·15·2.5·"3" 거절
@Test void secondSaveNeedsTheCurrentVersion()              // 첫 저장 뒤 옛 version → CONFLICT
```

- [ ] **Step 2: 실패를 확인한다.** `cd backend && ./gradlew test --tests '*AutomationSettingsTest' --console=plain` → 거절 시험이 FAIL.
- [ ] **Step 3: 구현한다.** `save`에서 `section.equals("automation")`일 때 부르는 `private static void validateAutomation(Map<String,Object> data)`를 더한다. `value`가 객체인지, `FeatureInput.keys`로 다섯 키뿐인지, 네 값이 `Boolean`인지, `routineStreakDays`가 있으면 `FeatureInput.number(value, "routineStreakDays", 1, 14, true)`인지 본다.
- [ ] **Step 4:** 계약 설명을 고치고 다시 만든 뒤 `node frontend/scripts/frontend-api-contract.mjs --check`, `node --test frontend/tests/frontend-api-contract.test.mjs`를 통과시킨다.
- [ ] **Step 5:** 같은 시험과 `--tests '*Settings*'`를 통과시키고 커밋한다. `feat(backend): 자동화 설정 값의 허용 키와 범위를 검증`

---

### Task 2: 자동화 알림 생성기

**Files:**
- Create: `BE/records/AutomationReminders.java`
- Modify: `BE/records/DueReminders.java` (`create`를 `static int create(FeatureStore store, String user, String id, String title, String link, String kind, Map<String,Object> extra)`로, `markDismissed` 머리말에 `auto:`)
- Modify: `BE/contract/NotificationRefreshController.java` (생성자에 `AutomationReminders` 추가, `created`에 더함)
- Modify: `frontend/scripts/frontend-api-contract.mjs` (알림 삭제 설명에 `auto:`, `due-refresh` 설명)
- Modify(시험): `BT/mentor/MentorSweepTest.java` (생성자 호출)
- Test: `BT/records/AutomationRemindersTest.java` (새)

**Interfaces:**
- Consumes: Task 1의 설정 키, `ScheduleService.planned(Map, LocalDate)`(패키지 static), `ScheduleService.occurrences(user, from, to)`, `RecurrenceRule.skipDates(Object)`, `RoutineRules.paused(Map, LocalDate)`, `DayPolicy.Day`, `TaskRepository.findByUserIdAndDeletedAtIsNullOrderByDueAscCreatedAtAsc`
- Produces: `AutomationReminders(FeatureStore, TaskRepository, ScheduleService, DayPolicy)`, `int refresh(String user)`, 시험용 `int generate(String user, DayPolicy.Day day, Instant now)`. 알림 `kind`는 `자동화`, `action` 없음.

| 규칙 | ID | 링크 | `expiresAt` |
|---|---|---|---|
| 루틴 | `auto:streak:{루틴ID}:{기준일 또는 start}` | `/routines` | `9999-12-31T00:00:00Z` |
| 할 일 | `auto:overdue:{할일ID}:{마감일}[T시각]` | `/tasks/{할일ID}` | `day.start(due+8)` |
| 회고 | `auto:review:{D}` | `/planner/daily?date=D` | `day.end(D+1)` |
| 메모 | `auto:memo:{메모ID}` | `/memos` | `9999-12-31T00:00:00Z` |

- [ ] **Step 1: 실패하는 시험을 쓴다.** `DueRemindersTest`의 고정 시계 방식(`new DayPolicy(users, store, Clock.fixed(...))`, `mock(TaskRepository.class)`)을 따른다.

```java
@Test void nothingIsCreatedUntilARuleIsOn()                     // 설정 없음, 모두 false → 0, 다음 호출에서 켜면 바로 생성
@Test void streakNeedsExactlyNPlannedMisses()                   // N-1 → 0, N → 1, 제목의 횟수
@Test void streakSkipsRestDaysAndPausedDays()                   // skipDates, 세는 구간 안의 지난 pausedRanges는 세지 않음
@Test void streakIgnoresMutedPausedDoneTodayAndOldRoutines()    // notify=false, 오늘 중지, 오늘 완료, 마지막 놓침 35일/36일 경계
@Test void completingStartsANewStreak()                         // 기준일이 바뀌면 새 ID로 한 번 더
@Test void overdueStartsWhereTheDueReminderEnds()               // 날짜만: start(due+1) 1초 전 0·정각 1 / 시각: +24시간 경계
@Test void overdueStopsOnTheEighthDay()                         // start(due+8) 직전 1, 정각 0
@Test void overdueIgnoresDoneCanceledAndUndated()               // DONE, CANCELED, 마감 없음
@Test void reviewIsOnePerDateAndNoneWhenReviewed()              // 같은 날 둘 → 1건 '외 1건', REVIEW 있으면 0
@Test void reviewFollowsTheWorkCategoryLabel()                  // 기본 '업무', 이름 바뀐 work, work 항목 삭제 → 0
@Test void reviewUsesTheAccountDayForLateEvents()               // 하루 시작 시각 전 끝, 자정에 끝난 일정, 그저께는 0
@Test void memoMatchesFlagOrTag()                               // actionable, '#할일', '#TODO', 전각 '#' 포함 / '#할일목록', 'a#할일', '#todo-x' 제외 / 제목·본문 따로
@Test void memoLooksBackSevenDays()                             // updatedAt 7일 경계
@Test void everyRuleKeepsTheTopFive()                           // 네 규칙 각각 6개 → 5개, 이미 만든 것과 지운 것도 자리를 차지
@Test void dismissedOnesStayAwayForGood()                       // 네 규칙 각각: 지우고 DISMISSED_KEEP보다 뒤에 DueReminders.generate + 다시 계산 → 0, 메모는 고친 뒤에도 0
@Test void refreshWaitsFiveMinutesOnlyWhenARuleIsOn()
@Test void missingOrOddlyTypedSettingsMeanDefaults()           // value가 객체가 아님, "true" 글자, 횟수 0·99·글자 → 꺼짐·3, 기존 마감 알림은 그대로 생성
```

`updatedAt`은 저장소가 정하므로 메모 시험은 `UPDATE feature_record SET updated_at = ?` 등 JDBC로 시각을 맞춘다. 열 이름은 `V6__frontend_feature_records.sql`에서 확인한다.

- [ ] **Step 2:** `./gradlew test --tests '*AutomationRemindersTest' --console=plain` → 컴파일 실패를 확인한다.
- [ ] **Step 3: `DueReminders`를 고친다.** `create`를 패키지 static으로 바꾸고 기존 호출은 `store`를 넘긴다. ID 100자·제목 200자 자르기, 표지 확인, 중복 처리는 그대로 둔다. `markDismissed`의 조건에 `auto:`를 더하고 설명 주석을 맞춘다. 남기는 기간 계산은 고치지 않는다.
- [ ] **Step 4: 생성기를 쓴다.** 순서는 설정 읽기 → 모두 꺼짐이면 0 → 5분 간격 확인 → 켜진 규칙만 계산이다. 값이 없거나 형식이 다르면 기본값을 쓴다. `Boolean.TRUE`만 켜짐이고, 횟수는 1~14 정수가 아니면 3이다. 규칙마다 후보를 모두 모아 정렬하고 앞 5개에만 `create`를 부른다. 지운 것·이미 만든 것을 먼저 거르지 않는다.
  - 루틴: `ROUTINE_COMPLETION`을 한 번 읽어 `completed=true`인 날짜를 루틴별 `TreeSet`으로 나눈다. 기준일은 오늘 전 마지막 완료일, 없으면 시작일 하루 전부터 세고 ID에는 `start`를 쓴다. `max(기준일+1, 어제-365)`부터 어제까지 센다.
  - 할 일: 기존 `due:` 알림의 날짜·시각 계산과 같은 `DayPolicy` 함수를 쓴다.
  - 회고: 끝 시각은 `endDate endTime`을 `day.zone()`으로 바꾼 값이다. 후보 날짜는 오늘과 어제뿐이다.
  - 메모 태그: `Pattern.compile("(?:^|\\s)#(?:할일|todo)(?![\\p{L}\\p{N}_-])", CASE_INSENSITIVE | UNICODE_CHARACTER_CLASS)`를 NFKC로 바꾼 제목과 본문에 따로 적용한다.
- [ ] **Step 5:** 컨트롤러가 세 생성기의 수를 더하게 하고 `MentorSweepTest`의 생성자 호출을 고친다.
- [ ] **Step 6:** `./gradlew test --tests '*AutomationRemindersTest' --tests '*DueReminders*' --tests '*MentorSweepTest' --console=plain`을 먼저, 이어서 `./gradlew test --console=plain` 전체를 통과시키고, 계약을 다시 만들어 `--check`한 뒤 커밋한다. `feat(backend): 자동화 규칙 넷이 알림함 알림을 만듦`

---

### Task 3: 자동화 설정·메모·루틴 화면

**Files:**
- Create: `FE/features/notifications/automationSettings.mjs`
- Modify: `FE/store/automations.js`, `FE/store/tagging.js`, `FE/views/settings/SettingsAutomationView.vue`, `FE/views/routines/RoutineListView.vue`, `FE/views/memo/MemoInboxView.vue`, `FE/views/stats/StatsGodlifeView.vue`, `FE/data/screens.js`, `FE/features/i18n/dictionary.mjs`
- Test: `FT/automation-settings.test.mjs` (새), `FT/settings-automation-tabs.test.mjs`, `FT/imp109-screens.test.mjs`, `FT/i18n-dictionary.test.mjs`

**Interfaces:**
- Consumes: Task 1 API, `parseTags`(`FE/store/tagging.js`), `categories`(`FE/store/categories.js`), `session`
- Produces:
  - `automationSettings.mjs`: `AUTOMATION_PATH`, `readAutomation(value)` → `{routineStreakAlert, routineStreakDays, overdueTaskAlert, eventReviewAlert, memoTodoAlert}`(없으면 `false`, 3), `createAutomationSettings({request})` → `{load(), save(patch)}`
  - `automations.js`: 카탈로그 항목의 `setting`(서버 키)과 `hidden`, `automationAccount = reactive({status: 'signedOut'|'loading'|'ready'|'failed', values, saving, message})`, `loadAutomations()`, `saveAutomation(patch)`. `isAutomationOn(id)`은 `setting`이 있으면 `status==='ready' && values[setting]`을 본다.
  - `tagging.js`: `isTaskCandidate(memo)` — `actionable`이 `true`이거나 `parseTags(title)`·`parseTags(body)`에 `할일` 또는 `todo`가 있음

- [ ] **Step 1: 실패하는 시험을 쓴다.**
  - `save({overdueTaskAlert:true})`는 먼저 읽고, 읽은 값 가운데 **알려진 다섯 키만** 합쳐 version과 함께 보낸다. 첫 저장에는 version이 없다.
  - 비로그인·불러오는 중·실패에서 네 스위치가 `disabled`이고 각 상태 문구가 보인다. 실패에는 [다시 시도]가 있다.
  - 저장 실패와 409에서 이전 값으로 돌아오고 문구가 보인다. 저장 중에는 누른 스위치만 막힌다.
  - 요청하는 동안 계정이 바뀌면 이전 계정의 응답을 버린다.
  - 예전 `timeflow.automations.v1` 값이 켜져 있어도 네 규칙은 꺼짐이다.
  - 업무 카테고리 유무에 따른 회고 카드 안내, 규칙 탭 안내 문장, `weekly-report`가 목록에 없음.
  - 메모 거르기: `#할일` 메모가 '할일 후보'에 보이고 '아이디어'에는 없다. 배너는 `memoTodoAlert`가 켜진 로그인 계정에만 보인다.
  - 루틴 화면에 '자동화 켜짐' 배너가 없다.
- [ ] **Step 2:** `cd frontend && node --test tests/automation-settings.test.mjs` → FAIL.
- [ ] **Step 3: 구현한다.** `dueSettings.mjs`의 읽기-합치기-저장과 `DueReminderSettings.vue`의 되돌리기·409·시간 초과 문구를 따른다. 스위치는 기존 `role="switch"` 버튼을 쓰고 `aria-describedby`로 설명과 상태 문구를 잇는다. 놓친 횟수는 1~14 `number` 입력이며 `change`에서 저장하고 범위 밖이면 이전 값으로 되돌린다. 로그인·로그아웃 때 `loadAutomations()`를 다시 부른다.
- [ ] **Step 4:** 카탈로그 제목·설명을 설계 5-4절 문구로 바꾸고 영어를 더한다. `screens.js`의 SET-012에서 '지연 할일 재배치 제안'을 '밀린 할 일 알림'으로 바꾼다. 쓰지 않게 된 사전 항목은 지운다.
- [ ] **Step 5:** 갓생 화면의 주간 메일 카드를 `weekly-report`의 `hidden` 값으로 숨긴다.
- [ ] **Step 6:** `node --test --test-concurrency=1 tests/*.test.mjs` 전체와 `npm run build:web`을 통과시키고 커밋한다. `feat(web): 자동화 규칙을 계정 설정으로 켜고 끔`

여기까지는 새 표가 없어 따로 병합할 수 있다.

---

### Task 4: 버그 제보 자동 정보 필드(서버)

**Files:**
- Modify: `BE/feature/FeatureType.java` (`TICKET` 허용 필드에 `screen appVersion platform viewport userAgent`)
- Modify: `BE/feature/FeatureInput.java` (`case TICKET`)
- Modify: `frontend/scripts/frontend-api-contract.mjs` (`TICKET` 필드·설명·예시)
- Test: `BT/feature/TicketInputTest.java` (새), `BT/operations/SupportTicketFlowTest.java`

**Interfaces:**
- Produces: BUG에만 선택 필드 5개.

  - `screen`: `^/$|^(/(:[A-Za-z]{1,30}|[a-z][a-z0-9-]{0,30})){1,6}$`
  - `appVersion`: `^[0-9A-Za-z.+-]{1,20}$`
  - `platform`: `web`, `ios`, `android`, `desktop` 가운데 하나
  - `viewport`: `^\d{1,5}x\d{1,5}$`
  - `userAgent`: 1~200자, 제어 문자 없음

- [ ] **Step 1: 실패하는 시험을 쓴다.** 다섯 값이 있는 BUG 저장 / 값 없이 저장(옛 앱) / `GENERAL`·`IMPROVEMENT`·유형 없음에 필드가 있으면 400 / 필드마다 경계값과 거절값(`/tasks/<ULID>`, `/tasks/<UUID>`, `?` 포함, 7단계, 빈 문자열, 201자, 줄바꿈, 숫자 형식) / 관리자가 답한 뒤에도 값이 남음.
- [ ] **Step 2:** `./gradlew test --tests '*TicketInputTest' --tests '*SupportTicketFlowTest' --console=plain` → FAIL.
- [ ] **Step 3:** `case TICKET`에서 유형을 정한 뒤 필드를 검사한다. 정규식은 `private static final Pattern`으로 한 번만 만든다.
- [ ] **Step 4:** `./gradlew test --console=plain` 전체와 계약 `--check`를 통과시키고 커밋한다. `feat(backend): 버그 제보에 화면·앱·기기 정보 필드를 받음`

---

### Task 5: 스크린샷 저장과 제보 접수

**Files:**
- Create: `backend/src/main/resources/db/workspace/V22__support_screenshot.sql` (임시 번호), `BE/operations/SupportScreenshots.java`
- Modify: `BE/operations/SupportController.java` (multipart 매핑, 목록의 `screenshotCount`), `BE/operations/AccountPurge.java` (`OWNED`)
- Modify: `frontend/scripts/api-inventory.mjs`, `frontend/scripts/design-docs/current.mjs`, `frontend/scripts/frontend-api-contract.mjs`
- Modify(시험): `BT/feature/FeatureTestConfig.java` (스크립트 목록, `SupportScreenshots` 빈), `BT/account/WithdrawalHttpTest.java` (`schema-locations`), `SupportController` 생성자를 쓰는 `BT/records/UserTodayTest.java`, `BT/operations/{SupportTicketFlowTest,NoticeFlowTest,ContentFlowTest,AuditLogTest}.java`, `BT/feature/FeatureHttpTest.java`
- Test: `BT/operations/SupportScreenshotFlowTest.java` (새), `FT/frontend-api-contract.test.mjs`

**Interfaces:**
- Consumes: Task 4, `RecordService.create`, `LiveLogin.require`
- Produces:

```java
@Component public class SupportScreenshots {
    public SupportScreenshots(JdbcTemplate jdbc, RecordService records, LiveLogin liveLogin)
    record Prepared(String mediaType, int width, int height, byte[] content) {}
    static List<Prepared> prepare(List<MultipartFile> files)                                  // DB를 쓰지 않는다
    @Transactional(isolation = READ_COMMITTED) public Map<String,Object> create(String user, Map<String,Object> ticket, List<Prepared> images, Instant now)
    public Map<String,Integer> counts(String owner, Instant now)                              // 문의 ID → 남은 장수
}
// 생성자: SupportController(RecordService, FeatureStore, DayPolicy, LiveLogin, SupportScreenshots)
```

두 `POST`의 응답에는 모두 `screenshotCount`가 있다(JSON은 0). 화면이 목록을 다시 읽지 않아도 장수가 맞는다.

표는 설계 7절의 SQL에 `ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`를 붙인다. `ticket_id`는 `feature_record.record_id`와 같은 `VARCHAR(100)`이다. 시각을 쓰고 읽는 방법은 선배 표와 같다(UTC `LocalDateTime` ↔ `Instant`, `MentorReviewService`).

- [ ] **Step 1: 실패하는 시험을 쓴다.** 그림은 시험 안에서 `BufferedImage`로 만든다.

```java
@Test void bugReportStoresTicketAndImagesTogether()          // 201, screenshotCount 2, 폭·높이·크기
@Test void jsonTicketStillWorks()                            // 옛 앱 형식 그대로
@Test void onlyBugReportsTakeImages()                        // 다른 유형 400, 문의도 없음
@Test void checksContentNotNameOrType()                      // 이름만 png인 글자 파일, GIF, 잘린 PNG → 400
@Test void rejectsFourFilesEmptyFilesAndOversize()           // 0장, 4장, 3 MiB 초과, 결과 5 MiB 초과
@Test void rejectsHugeDimensionsBeforeDecoding()             // 한 변 10001, 2000만 화소 초과(머리말만 큰 PNG)
@Test void storedImageHasNoMetadata()                        // EXIF가 든 JPEG → 저장본에 'Exif' 바이트 없음
@Test void tenImagesPerDayIncludingRemovedOnes()             // 10장 뒤 429와 문의 없음, content가 null인 행도 셈, 24시간 뒤 다시 가능
@Test void failureKeepsNeitherTicketNorImages()
@Test void countsIgnoreExpiredAndRemoved()
```

  `WithdrawalHttpTest`에는 계정 정리 뒤 `support_screenshot`이 0행인지 더한다.

- [ ] **Step 2:** `./gradlew test --tests '*SupportScreenshotFlowTest' --console=plain` → FAIL.
- [ ] **Step 3: `prepare`를 쓴다.** 장수·크기 → 앞 바이트로 PNG·JPEG 판별 → `ImageReader`로 폭·높이만 읽어 한도 확인 → 디코드 → 다시 인코딩 → 5 MiB 확인. 디스크 캐시를 쓰지 않게 `MemoryCacheImageInputStream`을 쓰고 `ImageReader`는 `dispose`한다. 읽기 실패는 모두 `VALIDATION_FAILED`다. 한 장씩 처리해 큰 그림을 동시에 들고 있지 않는다.
- [ ] **Step 4: 접수를 쓴다.** 컨트롤러의 두 매핑은 `consumes = MediaType.APPLICATION_JSON_VALUE`와 `consumes = MediaType.MULTIPART_FORM_DATA_VALUE`로 나눈다. multipart 메서드는 `@RequestPart("ticket") Map<String,Object>`와 `@RequestPart("files") List<MultipartFile>`을 받고 **트랜잭션을 열지 않는다**. 순서는 `CurrentUser.id()` → 유형이 BUG인지 → `prepare` → `screenshots.create(...)`다. `create` 안에서는 `liveLogin.require()` → 지난 24시간 행 수 + 새 장수가 10을 넘으면 `RATE_LIMITED` → `records.create` → 그림 저장(`expires_at = now + 180일`) 순이다. `create`는 다른 빈의 메서드라 트랜잭션이 적용된다. 같은 클래스 안에서 부르도록 옮기지 않는다.
- [ ] **Step 5:** 목록에서 각 항목을 새 `LinkedHashMap`으로 복사해 `screenshotCount`를 더한다. 장수는 쪽마다 한 번의 `GROUP BY`로 읽는다. 관리자·사용자 어느 목록도 `content`를 읽지 않는다.
- [ ] **Step 6:** `AccountPurge.OWNED`에 `DELETE FROM support_screenshot WHERE owner_id = ?`를 더한다. Files에 적은 생성자 호출과 시험 스키마를 고친다. `FeatureTestConfig`의 빈에는 `mock(LiveLogin.class)`를 넘긴다.
- [ ] **Step 7: 문서 생성기를 고친다.**
  - `api-inventory.mjs`와 `current.mjs`: 한 컨트롤러 안에서 method+route가 같고 `consumes`만 다른 짝은 JSON 쪽 한 항목으로 합친다. 다른 중복은 지금처럼 오류로 멈춘다.
  - `frontend-api-contract.mjs`: `POST /api/support/tickets`의 `requestBody.content`에 `application/json`과 `multipart/form-data`(`ticket`, `files` 1~3개)를 함께 싣는다. 이 경로의 429 설명은 "24시간 10장 한도 초과", 413도 적는다. 응답 항목에 `screenshotCount`를 더한다.
  - `frontend-api-contract.test.mjs`: 두 형식이 모두 있고 `operationId`가 겹치지 않는지 검사한다.
- [ ] **Step 8:** `./gradlew test --console=plain` 전체와 두 생성기의 `--check`, `node --test frontend/tests/frontend-api-contract.test.mjs`를 통과시키고 커밋한다. `feat(backend): 버그 제보 스크린샷을 전용 표에 저장`

---

### Task 6: 스크린샷 지우기·만료·관리자 열람

**Files:**
- Modify: `BE/operations/SupportScreenshots.java`, `BE/operations/SupportController.java`, `BE/operations/AdminService.java`, `BE/contract/AdminController.java`, `frontend/scripts/frontend-api-contract.mjs`
- Modify(시험): `AdminService` 생성자를 쓰는 `BT/feature/FeatureTestConfig.java`, `BT/operations/{AccountRowConcurrencyTest,AdminCreateUserConcurrencyTest}.java`, `BT/mentor/MentorReviewConcurrencyTest.java`
- Test: `BT/operations/SupportScreenshotFlowTest.java`

**Interfaces:**
- Consumes: Task 5의 `SupportScreenshots`
- Produces:

```java
// SupportScreenshots
public void remove(String owner, String ticketId)                                     // content = null, 여러 번 불러도 같음
public Map<String,List<Map<String,Object>>> listAll(Instant now)                      // 소유자+문의 → [{id,width,height,sizeBytes,expiresAt}]
public List<Map<String,Object>> list(String owner, String ticketId, Instant now)
public void statusChanged(String owner, String ticketId, String status, Instant now)  // 답변 트랜잭션 안에서 부름
record Opened(String ownerId, String ticketId, String mediaType, byte[] content) {}
public Opened open(String fileId, Instant now)                                        // 없음·지움·만료 → NOT_FOUND
@Scheduled(cron = "${app.support.sweep-cron:0 40 4 * * *}") public void sweep()
// AdminService: 생성자 마지막에 SupportScreenshots
public Download ticketScreenshot(String fileId)
```

  - `DELETE /api/support/tickets/{id}/screenshots` → 204, 남의 것·없는 문의 404
  - `GET /api/admin/tickets`와 `PUT /api/admin/tickets/{id}` 응답에 `screenshots`
  - `GET /api/admin/tickets/screenshots/{fileId}` → `PortfolioAttachmentController.fileResponse`

- [ ] **Step 1: 실패하는 시험을 쓴다.**

```java
@Test void ownerRemovesAllImagesOfOwnTicket()                // 204 두 번, 장수 0, 관리자 열람 404, 한도 셈은 그대로
@Test void anotherUsersTicketIs404()
@Test void adminListsAndOpensAndLeavesAnAuditRow()           // TICKET_SCREENSHOT_VIEW, 대상 문의, no-store·nosniff
@Test void membersAndOtherAdminRolesAreForbidden()           // 일반 계정·OPS 없는 관리자 403, 감사 행 없음
@Test void expiredImageIsGoneBeforeTheSweep()                // 목록·장수·열람
@Test void answeringShortensAndReopeningRestores()           // min(지금 만료, 지금+90일), 재개하면 올린 때+180일, 만료·지운 그림은 되살아나지 않음
@Test void replyResponseCarriesScreenshots()
@Test void sweepClearsExpiredAndDropsOldEmptyRows()          // 만료 → content null, 24시간 안의 빈 행은 남고 지난 빈 행만 삭제
```

- [ ] **Step 2:** `./gradlew test --tests '*SupportScreenshotFlowTest' --console=plain` → FAIL.
- [ ] **Step 3: 구현한다.** 사용자 삭제는 `liveLogin.require()` → 자기 문의 확인 → `remove`다. 만료 갱신은 `AdminService.reply`의 트랜잭션 안에서 `store.replace`가 성공한 뒤 한다. 갱신 조건은 `content IS NOT NULL AND expires_at > 지금`이다. 열람은 `READ_COMMITTED` 트랜잭션에서 `requireLiveActor()` → `require(OPS)` → `open` → `audit("TICKET_SCREENSHOT_VIEW", 문의ID, Map.of("userId", 소유자, "fileId", 파일ID))` 순이다. 정리는 `MentorEvidenceSweep`과 같은 방식으로 `SchedulingConfig`에 맡긴다. 파일 이름은 `screenshot-{fileId}.png|jpg`로 서버가 정한다.
- [ ] **Step 4:** 생성자 호출 네 곳을 고친다. 실제 저장이 필요 없는 동시성 시험은 `mock(SupportScreenshots.class)`를 넘긴다.
- [ ] **Step 5:** 계약에 새 경로 둘과 응답 필드를 더한다. 파일 경로는 바이너리 목록에 넣는다. 다시 만들고 `--check`한다.
- [ ] **Step 6:** `./gradlew test --console=plain` 전체를 통과시키고 커밋한다. `feat(backend): 제보 스크린샷의 삭제·만료·관리자 열람과 감사`

---

### Task 7: 문의 화면

**Files:**
- Create: `FE/features/support/lastScreen.mjs`, `FE/features/support/screenshots.mjs`
- Modify: `FE/router/index.js`, `frontend/vite.config.js`, `FE/features/support/tickets.mjs`, `FE/features/support/faq.mjs`, `FE/views/settings/SettingsSupportView.vue`, `FE/features/i18n/dictionary.mjs`
- Test: `FT/support-last-screen.test.mjs`(새), `FT/support-bug-report.test.mjs`(새), `FT/{support-tickets,support-ticket-types,support-ticket-types-view,support-faq,i18n-dictionary}.test.mjs`

**Interfaces:**
- Consumes: Task 4~6 API, `onDesktop`(`FE/features/auth/appSession.js`), `Capacitor.getPlatform()`(동적 import), `tbConfirm`, `listFocus`
- Produces:
  - `lastScreen.mjs`: `screenPattern(path)`(`(...)`, `?`, `*`, `+` 제거), `rememberScreen(to, owner)`, `lastScreen(owner)` → 글자 또는 `''`
  - `tickets.mjs`: `bugInfo({screen, appVersion, platform, viewport, userAgent})` → 값이 있는 필드만, `userAgent`는 200자. `createSupportClient`의 `create(draft, {info, files})`와 `removeScreenshots(id)`. 파일이 있으면 `FormData`(`ticket`은 `application/json` Blob), 없으면 지금처럼 JSON
  - `screenshots.mjs`: `prepareScreenshot(file)` → `{blob, url, width, height}` 또는 오류 문구를 가진 예외, `fitSize(w, h, 2560)`, `MAX_SCREENSHOTS = 3`, `MAX_BYTES = 3 * 1024 * 1024`

- [ ] **Step 1: 실패하는 시험을 쓴다.**
  - `lastScreen`: `/tasks/:id` 패턴으로 남음, `/settings/:section?` → `/settings/:section`, 건너뛰는 주소(`/settings`, `/settings/support`, `/more`, `/auth/…`)는 이전 값을 유지, 다른 계정·로그아웃이면 `''`, 실패한 이동은 기억하지 않음.
  - `router/index.js`의 모든 경로를 `screenPattern`에 통과시키면 Task 4의 `screen` 정규식에 맞는다.
  - `bugInfo`: 빈 값은 키가 없음, 200자 자르기. 스위치를 끄면 필드가 하나도 없음. 유형을 바꾸면 자동 정보와 그림을 보내지 않고 버그로 돌아오면 그대로 있음.
  - `create`: 파일이 있으면 `FormData`, 없으면 JSON. 413이면 "파일이 너무 커요", 429는 한도 문구.
  - 화면: 함께 보내는 정보 스위치는 켜진 상태로 시작한다. 직전 화면이 없으면 '알 수 없음', 파일 준비 중과 보내는 중에 [문의 보내기] 비활성, 실패해도 제목·내용·그림 유지, 비로그인은 지금과 같음, 목록의 "스크린샷 {n}장"과 [스크린샷 지우기] 확인 창.
  - 빼기 뒤 초점은 다음 미리보기의 빼기 버튼, 없으면 파일 입력이다.
- [ ] **Step 2:** `node --test tests/support-last-screen.test.mjs tests/support-bug-report.test.mjs` → FAIL.
- [ ] **Step 3: 구현한다.** `router.afterEach((to, from, failure) => { if (!failure) rememberScreen(to, session.userId) })`를 기존 훅 옆에 둔다. 건너뛰는지는 `to.path`로, 값은 `to.matched.at(-1)?.path`로 정한다. `.mjs`에는 `import.meta.env`를 두지 않고 화면이 `import.meta.env.VITE_APP_VERSION ?? ''`를 넘긴다. `vite.config.js`는 `package.json`의 `version`을 `define`에 넣고 데스크톱 플러그인의 `define`은 그대로 둔다.
- [ ] **Step 4:** 화면은 설계 5-2절의 배치와 상태 표를 따른다. 파일 입력은 `label`이 붙은 `input type="file" accept="image/png,image/jpeg,image/webp" multiple`이다. 그림을 뺄 때, 보낸 뒤, 화면을 떠날 때 object URL을 해제한다. 확인 창이 떠 있는 동안 계정이 바뀌면 요청하지 않는다.
- [ ] **Step 5:** 버그 안내 문구와 FAQ `private-info`의 답·근거 메모를 새 동작에 맞추고 영어를 고친다. 비밀번호·카드 번호 안내는 유지한다.
- [ ] **Step 6:** `node --test --test-concurrency=1 tests/*.test.mjs` 전체와 `npm run build:web`을 통과시키고 커밋한다. `feat(web): 버그 제보에 화면 정보와 스크린샷을 함께 보냄`

이 작업은 Task 9(처리방침)와 **같은 배포**에 들어가야 한다.

---

### Task 8: 관리자 CS 화면

**Files:**
- Modify: `FE/features/admin/ticketAdmin.mjs`, `FE/features/admin/auditLog.mjs`, `FE/views/admin/AdminCsView.vue`, `FE/features/i18n/dictionary.mjs`
- Test: `FT/admin-ticket-screenshots.test.mjs`(새), `FT/{support-tickets,audit-log}.test.mjs`

**Interfaces:**
- Consumes: Task 6 API, `authorizedFetch`를 받는 방식(`FE/features/mentor/mentorReviewClient.mjs`)
- Produces: `createSupportAdminClient({request, fetcher})`의 `screenshot(fileId)` → 그림 `Blob`. 앞 바이트로 `image/png`·`image/jpeg`를 정하고 둘 다 아니면 오류다. `AUDIT_ACTIONS.TICKET_SCREENSHOT_VIEW = { category: 'CS', label: '스크린샷 열람' }`

- [ ] **Step 1: 실패하는 시험을 쓴다.** 있는 값만 정의 목록에 나오고 글자로만 표시된다 / 자동 정보가 없는 문의에는 목록이 없다 / 처음에는 파일 요청이 없고 [보기]를 눌러야 받는다 / 받는 중·실패(다시 시도)·404("지워진 파일이에요") / 428이면 2단계 코드 확인 창이 열리고 확인한 뒤 다시 볼 수 있다(`AdminMentorReviewView.vue`의 내려받기와 같은 `adminVerify` 방식) / 닫거나 다른 그림을 열거나 화면을 떠나면 URL을 해제한다 / 늦게 온 응답은 버린다 / 답변을 저장한 뒤에도 그림 목록이 남는다 / 감사 이름표.
- [ ] **Step 2:** `node --test tests/admin-ticket-screenshots.test.mjs` → FAIL.
- [ ] **Step 3:** 처리 창 안에 '함께 온 정보'와 '스크린샷'(크기, 지워지는 날, [보기])을 넣고 그림은 별도 `TbModal`에 폭 100%로 보인다. 답변 입력 중 그림을 열어도 입력한 내용이 남아야 한다. 창 위에 창을 띄우는 것이 `useOverlayFocus`에서 맞지 않으면 같은 창 안에 펼친다.
- [ ] **Step 4:** `node --test --test-concurrency=1 tests/*.test.mjs` 전체와 `npm run build:admin`, `npm run build:web`을 통과시키고 커밋한다. `feat(admin): 문의에 함께 온 정보와 스크린샷 보기`

---

### Task 9: 개인정보 처리방침

**시작 조건:** 어느 판에 넣을지 정해져 있어야 한다. 기본은 설계 7절의 규칙이다.

- 배포일이 2027-01-01 전이고 v2.6에 동의한 운영 계정이 없으면 v2.6 본문에 넣는다.
- 그 밖에는 여러 묶음이 함께 쓰는 새 판 하나에 넣는다. 다른 묶음이 이미 새 판을 열었으면 그 판에 더한다. 번호와 시행일은 사용자가 정한다(권장: v2.7, 첫 배포일 시행).

**Files:**
- Modify: `FE/components/LegalDocument.vue`, `FE/features/i18n/dictionary.mjs`
- 새 판으로 정했을 때만: `BE/auth/LegalEdition.java`, `BT/account/WithdrawalHttpTest.java`, `FT/{withdrawal-view,i18n-dictionary}.test.mjs`
- Test: `FT/browser-check-fixes.test.mjs` 등 처리방침 글을 읽는 시험, `BT/auth/LegalEditionTest.java`

- [ ] **Step 1:** 1항 '이용자가 직접 적거나 올릴 때'에 "버그 제보 스크린샷"과 "버그 제보에 함께 보내기로 둔 직전 화면 주소 형태, 앱 버전, 기기 종류·화면 크기, 브라우저 정보"가, 보관·파기 항에 "스크린샷은 올린 뒤 180일 안, 답변 완료 뒤 90일 안에 지웁니다. 직접 지울 수 있습니다"가 있는지 검사하는 시험을 쓴다.
- [ ] **Step 2:** 한국어·영어 본문을 고친다. 새 판이면 `LegalDocument.vue`의 판 목록과 바뀐 점, 서버 판, 판 문자열을 고정한 시험을 같은 커밋에서 고친다.
- [ ] **Step 3:** `./gradlew test --tests '*LegalEditionTest' --tests '*WithdrawalHttpTest' --console=plain`과 `node --test --test-concurrency=1 tests/*.test.mjs`를 통과시키고 커밋한다. `docs(legal): 버그 제보에 함께 보내는 정보와 보관 기간을 처리방침에 적음`

---

### Task 10: 문서와 전체 검증

**Files:**
- Modify: `scripts/docs/build_current_database.py`(`PURPOSES`), `docs/database/current-database-notes.json`, 다시 만드는 `docs/database/{current-schema.json,current-database.md}`, `backend/src/main/resources/db/workspace/README.md`, `docs/design/17-admin-console.md`(3-2절 '버그 제보 양식'의 첨부 칸), `docs/design/12-decisions-and-open-issues.md`(필요하면 상태만), `docs/releases/backlog.md`(IMP-034 (1)의 수용 기준과 결과), `docs/agent/records/`의 작업 기록

- [ ] **Step 1: 번호를 확인한다.** `git fetch` 뒤 main의 `db/workspace` 마지막 번호를 보고 다음 빈 번호로 파일 이름을 맞춘다. 바뀌면 `grep -rn "V22__support_screenshot" backend scripts docs`로 찾은 곳(`FeatureTestConfig`, `WithdrawalHttpTest`, 워크스페이스 README, 이 계획)과 이 묶음이 만든 DB 문서 문장을 함께 고친다. 다른 묶음의 설계 문서는 고치지 않는다. 이 묶음은 2단계 인증 묶음의 마이그레이션보다 먼저 병합한다.
- [ ] **Step 2: MySQL 8.4에서 적용한다.** 격리 DB(`infra/chat/compose.yml`)에 V21까지 적용한 스키마에서 새 마이그레이션이 적용되는지 본다. 스키마를 다시 캡처하고 `python3 scripts/docs/build_current_database.py --check`를 통과시킨다. 같은 계정의 동시 제보 두 건에서 10장 한도가 지켜지는지도 실제 MySQL로 확인한다.
- [ ] **Step 3: 문서를 고친다.** 설계 17의 첨부 칸은 전용 표로, IMP-034 (1)은 전용 표의 한도·권한 확인으로 바꾼다.
- [ ] **Step 4: 전체 시험을 돌린다.**

```bash
(cd backend && ./gradlew test --console=plain)
(cd frontend && node --test --test-concurrency=1 tests/*.test.mjs && npm run build:web && npm run build:admin)
node frontend/scripts/frontend-api-contract.mjs --check && node frontend/scripts/api-inventory.mjs --check
python3 scripts/docs/verify_documentation.py && git diff --check
```

- [ ] **Step 5: 실제 화면에서 확인한다.** 격리 서버와 시험 계정으로 1440·390·320px, 라이트·다크·고대비를 본다.
  - 네 스위치가 꺼진 상태에서 시작하고, 켠 뒤 알림함을 열면 조건에 맞는 알림이 한 번만 생긴다. 지우면 다시 생기지 않는다.
  - 알림을 누르면 할 일·날짜별 플래너·메모 목록·루틴이 열린다.
  - `/tasks/{실제 ID}`에서 문의로 가면 `/tasks/:id`가 보이고, 관리자 화면의 값과 같다. 스위치를 끄면 관리자 화면에 정보가 없다.
  - 키보드만으로 그림을 고르고 빼고 보낸다. 페이지 가로 넘침이 없다.
  - 회전된 휴대폰 사진이 미리보기와 관리자 화면에서 바로 서 있다.
  - 관리자가 그림을 열면 감사 로그에 남는다. 사용자의 파일 목록과 내려받기에는 그림이 없다.
- [ ] **Step 6: 실행 환경을 확인한다.** `infra/deploy/Dockerfile.api`의 이미지에서 PNG·JPEG 읽기·쓰기와 2000만 화소 세 장의 메모리 사용량을 잰다. iOS·Android 웹뷰와 Electron의 파일 선택, HEIC 선택도 본다. 하지 못한 항목은 `NOT_RUN`으로 적는다.
- [ ] **Step 7:** 설계 8-4절 수용 기준 12개를 하나씩 결과와 함께 작업 기록에 남기고 커밋한다. `docs: 자동화 알림과 버그 제보 첨부의 결과를 기록`

## 배포와 되돌리기

- 서버를 먼저, 사용자 화면과 관리자 화면을 다음에 배포한다. Task 7과 9는 같은 배포에 넣는다.
- 되돌릴 때는 화면을 먼저 되돌린다. `support_screenshot` 표와 `auto:` 알림 행은 남겨 둔다. 서버를 되돌린 동안에는 만료 정리가 돌지 않으므로 길어지면 만료된 내용을 직접 비운다.

## 다른 묶음과의 순서

- 권장 순서는 히스토리·공수 → 이 묶음 → 2단계 인증이다. Task 1~3은 새 표가 없어 먼저 병합할 수 있다.
- 처리방침, 사전, 라우터, `AdminService`, `SettingsService`, `AccountPurge`, 계약 생성기는 여러 묶음이 함께 고친다. 생성 문서(`docs/api/`)는 충돌을 손으로 풀지 말고 병합한 뒤 다시 만든다.
