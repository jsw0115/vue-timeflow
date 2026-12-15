# PR-09 루틴 알림과 오늘 건너뛰기 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 앱·알림함을 열면 오늘 회차인 루틴의 알림이 서버에서 만들어지고, 알림에서 "완료"·"오늘 건너뛰기"·"10분 뒤"를 한 번만 처리한다.

**Architecture:** `DueReminders`에 루틴 알림 생성을 더하고(설정 `notifications.routineReminders`), 알림 `action`에 `{kind:"routine", id, date}`를 허용해 `NotificationActions`가 `kind`로 갈라 처리한다. 건너뛰기는 새 저장 방식이 아니라 `RecordService.update`로 루틴 `recurrence.exceptions`에 오늘의 `skip`을 더한다(PR-22 규칙 그대로). Flyway 없음.

**Tech Stack:** Java 17·Spring Boot·JUnit5(H2, `FeatureTestConfig`), Vue 3 SFC·Node 내장 테스트(`node --test`).

**Spec:** `docs/superpowers/specs/2026-12-16-pr09-routine-skip-today-design.md` (승인 2026-12-16). 충돌하면 spec이 우선한다.

## Global Constraints

- 사용자 결정: DEC-74 루틴별 `reminderMinutes` 사용, `notify` 꺼진 루틴은 알림 없음 / DEC-75 이미 완료한 날은 알림 없음·건너뛰기 409 "이미 완료했어요." / DEC-76 버튼은 "완료"·"오늘 건너뛰기"·"10분 뒤" / DEC-77 알림함 켜기/끄기만 저장, 푸시·이메일·카카오톡은 만들지 않고 "아직 이 채널로는 보내지 않아요"를 화면에 적는다.
- 알림 ID `routine:{루틴ID}:{YYYY-MM-DD}`, `kind` "루틴", `link` `/routines`, `action` `{kind:"routine", id, date}`, `expiresAt` 사용자 하루의 끝(`DayPolicy.Day.end(date)`). 제목 "오늘 ‘{제목}’ 루틴 {HH:mm}".
- `reminderMinutes`가 없으면 10(입력 화면 기본값), 0이면 시작 시각에. `notify`가 없으면 켜짐으로 본다(화면 `r.notify !== false`와 같다).
- 할 일 알림의 완료·10분 뒤 동작과 메시지는 바뀌지 않는다(기존 `NotificationActionsTest`·`DueRemindersTest` 통과).
- 건너뛰기는 완료 기록을 지우거나 바꾸지 않는다. 오늘은 `retro`가 아니라 연 5번 한도를 쓰지 않는다. 쉬는 날 366개 한도는 기존 검증이 막는다.
- 로그아웃(시연) 알림에는 처리 버튼을 만들지 않는다. 서버 저장·발송이 없는 것을 있는 것처럼 쓰지 않는다.
- 새 소스 파일은 `package` 아래 한 줄 한국어 머리 주석을 둔다. 새 색·간격·모서리 값, 새 의존성, Flyway 파일을 만들지 않는다. 화면 문구는 `tr()`로 감싸고 `frontend/src/features/i18n/dictionary.mjs`에 영어를 더한다.
- 프런트 화면 작업 전에 루트 `DESIGN.md`를 처음부터 끝까지 읽는다(Task 4).
- 작업 단위마다 커밋한다. 푸시·PR은 하지 않는다. 커밋 끝에 `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

- 알림 날짜가 사용자 "오늘"이 아닐 때(자정 뒤에 어제 알림을 누름): 409, 루틴·알림 모두 바뀌지 않는다. (Task 2)
- 두 기기가 같은 알림을 눌러 두 번째가 오는 때: 409 "이미 건너뛰었어요."/"이미 완료했어요.", 루틴 쉬는 날은 한 번만 늘어난다. (Task 2)
- 알림을 만든 뒤 루틴을 지웠거나 그날을 루틴 화면에서 먼저 쉬는 날로 바꾼 때: 지웠으면 404로 알림 불변, 이미 쉬는 날이면 `result=already`. (Task 2)
- 시간대가 `Asia/Seoul`이 아닌 사용자의 "오늘": `ScheduleService.complete`의 서울 고정 날짜 검사에 걸리지 않고 사용자 오늘 기준으로 처리한다. (Task 2)
- 중지 중·시작일 전·오늘이 회차 아님·`notify` 꺼짐·이미 완료·이미 쉬는 날인 루틴, 그리고 설정 `routineReminders=false`: 알림이 만들어지지 않는다. 앱을 여러 번 열어도 같은 날 알림은 한 개다. (Task 1)

---

### Task 1: 루틴 알림 생성과 설정 `routineReminders`

**Files:**
- Modify: `backend/src/main/java/kr/timebar/diary/records/DueReminders.java`
- Modify: `backend/src/main/java/kr/timebar/diary/records/ScheduleService.java` (`planned` → 패키지 공개 정적)
- Modify: `backend/src/main/java/kr/timebar/diary/operations/SettingsService.java:51-53` 부근(notifications 검증)
- Test: `backend/src/test/java/kr/timebar/diary/records/DueRemindersTest.java`, 설정 검증 시험(`dueReminders` 검증 시험이 있는 파일을 `grep -rn dueReminders backend/src/test`로 찾아 같은 곳에 더한다)

**Interfaces:**
- Consumes: `DayPolicy.Day`(`today()`, `zone()`, `start(date)`, `end(date)`), `RoutineRules.paused(routine, day)`, `FeatureStore.all/optional/create`.
- Produces: `static boolean ScheduleService.planned(Map<String,Object> routine, LocalDate day)`(지금의 private 인스턴스 메서드와 같은 본문, 인스턴스 필드를 쓰지 않으므로 정적으로 바꾼다. 쉬는 날 예외는 따로 확인한다). `DueReminders.generate(String user, DayPolicy.Day day, Instant now)`의 반환값은 만든 알림 수 그대로이고 루틴 알림도 센다. 설정 `notifications.routineReminders`(boolean, 기본 true). Task 2·3이 알림 `action`의 모양 `{kind:"routine", id, date}`와 ID `routine:{id}:{date}`에 의존한다.

- [ ] **Step 1: 실패하는 시험을 쓴다.** `DueRemindersTest`에 다음 이름으로 더한다. 루틴은 `store.create(user, FeatureType.ROUTINE_RECORD, Map.of(...))`로 `title, startDate, time, duration, days, goal` 필수값을 채워 만든다(`FeatureType.ROUTINE_RECORD` 필수 필드 참고).
  - `routineIsRemindedFromItsOwnLeadTimeOnce`: 서울 2026-11-23 19:00 루틴(`reminderMinutes:10`, `notify:true`, 매일). 18:49에는 0개, 18:50에는 1개, 같은 시각에 다시 돌려도(`lastRun`을 피하려고 `generate` 직접 호출) 개수가 늘지 않는다. 알림은 `id=routine:{루틴ID}:2026-11-23`, `kind=루틴`, `link=/routines`, `action={kind:routine,id:루틴ID,date:2026-11-23}`, `expiresAt`은 서울 2026-11-24 00:00의 UTC 시각, 제목 `오늘 ‘{제목}’ 루틴 19:00`.
  - `routineReminderSkipsRoutinesThatDoNotApplyToday`: 각각 따로 만들어 모두 0개 — `notify:false`, `paused:true`, 시작일이 내일, 오늘이 쉬는 날(`recurrence.exceptions=[{date:2026-11-23,action:skip}]`), 오늘 요일이 아닌 주간 반복, 오늘 `ROUTINE_COMPLETION`(`routineId@날짜`, `completed:true`)이 있는 루틴.
  - `routineReminderIsIndependentFromDueReminders`: 설정 `notifications`에 `{dueReminders:false}`면 루틴 알림은 여전히 만들어지고, `{routineReminders:false}`면 루틴 알림만 안 만들어지고 할 일 알림은 만들어진다. `reminderMinutes`가 없는 루틴은 10분 전부터, `0`이면 시작 시각부터 만든다.
  - 설정 검증 시험: `routineReminders`에 문자열을 저장하면 400 "루틴 알림 켜기 값은 true 또는 false입니다.", `true`·`false`는 저장된다.
- [ ] **Step 2: 시험이 실패하는지 확인한다.** Run: `cd backend && ./gradlew test --tests '*DueRemindersTest' --tests '<설정 시험 클래스>' --console=plain`. Expected: 새 시험이 FAIL(알림 0개/검증 없음), 기존 시험은 PASS.
- [ ] **Step 3: 구현한다.** `DueReminders.generate`를 둘로 나눈다: 기존 본문은 `Boolean.FALSE.equals(settings.get("dueReminders"))`이면 건너뛰고 그대로, 새 `generateRoutines(user, day, now, settings)`는 `Boolean.FALSE.equals(settings.get("routineReminders"))`이면 건너뛴다. 루틴마다 `ScheduleService.planned` + `RecurrenceRule.skipDates` + 오늘 완료 기록을 확인하고, 시각은 `today.atTime(LocalTime.parse(time)).atZone(day.zone())`, `remindAt = 시작 − reminderMinutes분`, `until = day.end(today)`. 만들기는 기존 `create(user, id, title, link, extra)`를 `kind`만 "루틴"으로 바꿀 수 있게 오버로드하고 `Map.of("action", Map.of("kind","routine","id",id,"date",today.toString()), "expiresAt", until.toString())`를 `extra`로 준다. `SettingsService` notifications 검증에 `routineReminders` boolean 검사를 `dueReminders` 검사 옆에 더한다.
- [ ] **Step 4: 시험이 통과하는지 확인한다.** Run: 위와 같은 명령. Expected: 전부 PASS.
- [ ] **Step 5: 커밋.** `git add backend && git commit -m "feat: 앱을 열 때 오늘 회차 루틴의 시작 전 알림을 만든다(PR-09)"`.

---

### Task 2: 알림에서 루틴 완료·오늘 건너뛰기·10분 뒤

**Files:**
- Modify: `backend/src/main/java/kr/timebar/diary/records/NotificationActions.java`
- Modify: `backend/src/main/java/kr/timebar/diary/records/ScheduleService.java`
- Modify: `backend/src/main/java/kr/timebar/diary/contract/NotificationRefreshController.java` (주석만: action에 skip 추가)
- Modify: `docs/api/frontend-backend-2026-10-10/specification.md:2176-` 부근, `docs/api/current-api-inventory.md`와 `catalog.md`의 해당 행 설명, 필요하면 `frontend/scripts/frontend-api-contract.mjs`
- Test: `backend/src/test/java/kr/timebar/diary/records/NotificationActionsTest.java`

**Interfaces:**
- Consumes: Task 1의 알림 모양(`action={kind:routine,id,date}`), `ScheduleService.planned`, `RecordService.update(String user, FeatureType type, String id, Map<String,Object> body)`(본문에 `version` 필요), `DayPolicy.of(user).today()`.
- Produces:
  - `NotificationActions.apply(String user, String id, String action)`가 `action`으로 `complete|snooze|skip`을 받는다(그 밖은 400). 반환 `Map`의 `result`는 `completed|already|snoozed|skipped`.
  - `boolean ScheduleService.completeFromReminder(String user, String routineId, LocalDate date)`: 변경했으면 true, 이미 완료면 false. 서울 고정 미래 날짜 검사를 쓰지 않는다(호출한 쪽이 사용자 "오늘"을 검증한다). 루틴이 없으면 NOT_FOUND, 회차가 아니거나 쉬는 날이면 CONFLICT.
  - 생성자: `@Autowired NotificationActions(FeatureStore, TaskService, ScheduleService, RecordService, DayPolicy)`, 시험용 `NotificationActions(FeatureStore, TaskService, ScheduleService, RecordService, DayPolicy, Clock)`.
  - 처리된 알림의 `handled`는 `completed` 또는 `skipped`.

- [ ] **Step 1: 실패하는 시험을 쓴다.** `NotificationActionsTest`에서 새 생성자로 바꾸고(할 일 시험은 그대로 통과해야 한다), 루틴 알림 헬퍼 `routineNote(routineId, date, expiresAt)`를 둔다. 서비스는 `FeatureTestConfig`의 빈(`ScheduleService`, `RecordService`)을 쓰고 `DayPolicy`는 `new DayPolicy(users, store, Clock.fixed(NOW, UTC))`로 만든다. 시험 이름과 단언:
  - `skipAddsTodayAsARestDayOnce`: 첫 `skip`은 `result=skipped`, 루틴의 `recurrence.exceptions`에 `{date:오늘,action:skip}`가 하나이고 `retro`가 없다, 알림 `handled=skipped`·`read=true`. 같은 알림을 다시 누르면 CONFLICT "이미 건너뛰었어요."이고 쉬는 날은 여전히 하나다. `ScheduleService.history`의 `skipped`가 1, 그날은 `rate` 분모에서 빠진다.
  - `skipRefusesADayAlreadyCompleted`: 오늘 `ROUTINE_COMPLETION completed:true`가 있으면 CONFLICT "이미 완료했어요.", 루틴 `recurrence`와 알림 `handled`는 그대로다.
  - `skipOnAlreadyRestDayClosesTheNotification`: 알림을 만든 뒤 루틴 화면에서 오늘을 쉬는 날로 바꿨으면 `result=already`, `handled=skipped`, 쉬는 날은 늘지 않는다.
  - `completeRecordsTheRoutineOnceAndAlreadyWhenDone`: `complete`는 `ROUTINE_COMPLETION`을 `completed:true`로 만들고 `result=completed`(`handled=completed`). 이미 완료한 날의 알림이면 `already`. 쉬는 날이면 CONFLICT.
  - `snoozeWorksForRoutineNotifications`: `showAfter = NOW + 10분`, `result=snoozed`, `handled` 없음.
  - `routineActionsRejectStaleOrMissingTargets`: 알림의 `date`가 사용자 오늘이 아니면(어제 알림) CONFLICT이고 루틴·알림 불변 / 알림 `expiresAt`이 지났으면 CONFLICT / 루틴을 지운 뒤에는 NOT_FOUND이고 알림 `handled` 없음 / 중지 중이거나 오늘이 회차가 아니면 CONFLICT / 할 일 알림에 `skip`을 보내면 CONFLICT / 모르는 action은 400.
  - `routineActionUsesTheUsersToday`: 사용자 `timeZone`을 `America/Los_Angeles`로 바꾸고(`FeatureTestConfig`의 `UserRepository`는 모의 객체이고 `users` 표에 시간대 열이 없다. `@Autowired UserRepository users`에 `when(users.findById(user)).thenReturn(Optional.of(entity))`로 `getTimeZone()`이 그 값을 돌려주는 `UserEntity` 모의를 준다) 그 시간대의 "오늘" 날짜로 만든 알림은 `complete`·`skip`이 성공한다(서울 기준으로는 날짜가 달라도).
- [ ] **Step 2: 시험이 실패하는지 확인한다.** Run: `cd backend && ./gradlew test --tests '*NotificationActionsTest' --console=plain`. Expected: 새 시험 FAIL(컴파일 실패 포함 가능), 기존 할 일 시험은 생성자 교체 뒤 PASS.
- [ ] **Step 3: 구현한다.** `apply`는 기존 순서(action 검증 → 행 잠금 → `handled` 409 → 만료 409)를 유지하고, 그 뒤 `target.kind`로 갈라 `"task"`는 기존 코드를 그대로, `"routine"`은 새 `applyRoutine(...)`을 부른다. `handled` 메시지는 `completed`→"이미 완료했어요.", `skipped`→"이미 건너뛰었어요.", 그 밖→"이미 처리한 알림이에요.". 할 일 알림에 `skip`은 CONFLICT. `applyRoutine`: ① `LocalDate.parse(target.date)`가 `days.of(user).today()`와 다르면 CONFLICT "오늘 회차가 아니라 처리하지 않았어요." ② `store.lock(user, ROUTINE_RECORD, id)` ③ `complete`는 `schedules.completeFromReminder`, `skip`은 (이미 쉬는 날이면 `already`) → 오늘 완료 기록이 있으면 CONFLICT "이미 완료했어요." → `ScheduleService.planned`가 거짓이면 CONFLICT → 저장된 루틴에서 허용 필드(`FeatureType.ROUTINE_RECORD`의 입력 필드)만 추려 `recurrence.exceptions`에 `{date, action:"skip"}`를 더하고 현재 `version`을 넣어 `RecordService.update`로 저장(검증과 `RoutineRules.prepare`를 거치게), `snooze`는 기존 `showAfter` 처리 ④ 알림을 `store.replace`로 `handled`·`read`·(snooze면 `showAfter`)와 함께 저장한다. `completeFromReminder`는 `complete`의 검사 중 서울 고정 미래 검사만 뺀 같은 본문이다. 컨트롤러·API 문서의 action 설명에 `skip`(루틴 알림 전용)과 `result` 값, 알림 `action.kind=routine`을 적는다. `frontend/scripts/frontend-api-contract.mjs`가 이 응답을 검사하면 맞춘다.
- [ ] **Step 4: 시험이 통과하는지 확인한다.** Run: `cd backend && ./gradlew test --tests '*NotificationActionsTest' --tests '*DueRemindersTest' --tests '*RoutineRulesTest' --tests '*RecurrenceExceptionTest' --console=plain`(없는 클래스는 빼고), 이어서 `cd .. && node frontend/scripts/frontend-api-contract.mjs`(실행법은 `frontend/package.json`·TEST_GUIDE.md를 따른다). Expected: 전부 PASS.
- [ ] **Step 5: 커밋.** 서버 코드와 API 문서·계약을 따로 두 번 커밋한다: `feat: 루틴 알림에서 완료·오늘 건너뛰기·10분 뒤를 한 번만 처리한다(PR-09)`, `docs: 알림 바로 처리 API에 루틴 알림 action과 skip을 적는다`.

---

### Task 3: 프런트 모듈(알림 행·설정·저장소)

**Files:**
- Modify: `frontend/src/features/notifications/notificationClient.mjs`
- Modify: `frontend/src/features/notifications/dueSettings.mjs`
- Modify: `frontend/src/store/people.js:109-123`(`actOnNotification` 메시지)
- Test: `frontend/tests/due-reminders.test.mjs`(기존 `readDueSettings` `deepEqual` 단언에 새 키를 반영), 새 `frontend/tests/routine-notifications.test.mjs`

**Interfaces:**
- Consumes: 서버 알림 행 `{action:{kind:"routine",id,date}, handled:"completed"|"skipped", expiresAt}`, 설정 `notifications.routineReminders`.
- Produces: `canAct(n, now)`가 `action.kind`가 `task` 또는 `routine`일 때 참. `actionKind(n): "task"|"routine"|null`. `handledLabel(n): "건너뜀"|"처리됨"|""`(`handled==="skipped"`이면 "건너뜀", 그 밖의 값이 있으면 "처리됨"). `readDueSettings(value)`의 결과에 `routineEnabled: boolean`(기본 true, 저장값이 `false`일 때만 거짓)이 더해지고 `createDueSettings().save(next)`가 `routineReminders: next.routineEnabled`를 합쳐 저장한다(다른 키는 지우지 않는다). `createNotificationClient(request).act(n, action)`이 `action`으로 `skip`도 보낸다(`POST /api/notifications/{id}/actions/skip`). Task 4가 이 이름들을 쓴다.

- [ ] **Step 1: 실패하는 시험을 쓴다.** `routine-notifications.test.mjs`: ① `canAct`가 루틴 알림은 참, 처리됨·만료·`action` 없음은 거짓, 할 일 알림은 그대로 참 ② `handledLabel`이 `skipped`→"건너뜀", `completed`→"처리됨", 없음→"" ③ `readDueSettings(undefined).routineEnabled === true`, `{routineReminders:false}`면 false, 문자열 같은 이상한 값이면 true ④ `save`가 `quietHours` 같은 다른 키를 지우지 않고 `routineReminders`를 보낸다 ⑤ `act(n,'skip')`이 `POST …/actions/skip`을 부른다 ⑥ `people.js`가 `skipped` 결과에 "오늘은 건너뛰었어요. 루틴 화면의 쉬는 날 목록에서 되돌릴 수 있어요."를, 루틴 알림의 `already`에 "이미 처리된 루틴이었어요. 알림을 처리됨으로 바꿨어요."를 쓰는지 소스 검사(저장소 시험 방식). 기존 `due-reminders.test.mjs`의 `readDueSettings` 단언에 `routineEnabled: true`를 더한다.
- [ ] **Step 2: 시험이 실패하는지 확인한다.** Run: `cd frontend && node --test --test-concurrency=1 tests/routine-notifications.test.mjs tests/due-reminders.test.mjs`. Expected: FAIL.
- [ ] **Step 3: 구현한다.** 위 인터페이스 그대로. `actOnNotification`의 성공 메시지를 `result`와 `n.action?.kind`로 고른다: `skipped`→건너뜀 문구, `already`+루틴→루틴 문구, 그 밖은 기존 문구 그대로(할 일 동작 불변). `actionErrorText`의 404 문구는 루틴도 맞게 "대상이 지워져 처리하지 않았어요."로 바꾸되 기존 시험이 문구를 검사하면 함께 맞춘다.
- [ ] **Step 4: 통과 확인.** Run: `cd frontend && node --test --test-concurrency=1 tests/*.test.mjs`(전체). Expected: 새·기존 시험 PASS. 저장소 경로 공백 때문에 `i18n-dictionary.test.mjs`만 실패하면 PASS로 적지 말고 REVIEW로 기록한다(새 실패는 아니다).
- [ ] **Step 5: 커밋.** `git add frontend && git commit -m "feat: 알림 행·설정 모듈이 루틴 알림과 건너뛰기를 다룬다(PR-09)"`.

---

### Task 4: 알림함·설정 화면

**Files:**
- Modify: `frontend/src/views/home/NotificationsView.vue:78-86`
- Modify: `frontend/src/components/DueReminderSettings.vue`
- Modify: `frontend/src/views/settings/SettingsNotificationsView.vue:89-92`(채널 안내 문구만 확인, 필요하면 한 줄)
- Modify: `frontend/src/features/i18n/dictionary.mjs`
- Test: `frontend/tests/routine-notifications.test.mjs`(템플릿 소스 검사 더하기)

**Interfaces:**
- Consumes: Task 3의 `canAct`, `actionKind`, `handledLabel`, `readDueSettings().routineEnabled`, `actOnNotification(n, 'complete'|'skip'|'snooze')`.
- Produces: 화면만. 서버·모듈 인터페이스는 만들지 않는다.

- [ ] **Step 0: 루트 `DESIGN.md`를 처음부터 끝까지 읽고**, 기존 `.button-secondary`·`.button-text`·`.badge`·44px 터치 규칙, 선택·상태 표시 규칙(색만으로 알리지 않기)을 확인한다. 새 색·간격·모서리 값은 만들지 않는다.
- [ ] **Step 1: 실패하는 시험을 쓴다.** 템플릿 소스 검사: 알림 행이 `actionKind(n) === 'routine'`일 때 "완료"·"오늘 건너뛰기"·"10분 뒤" 버튼 셋을 보이고 각 버튼 `aria-label`에 알림 제목(`n.title`)이 들어간다(`tr('{name} 오늘 건너뛰기', { name: n.title })` 꼴), 할 일 알림은 기존 버튼 둘 그대로, 처리된 알림은 `handledLabel(n)`을 `badge`와 글자로 보인다. 설정 컴포넌트는 `routineEnabled` 스위치(이름 "루틴 알림을 알림함에 받기")를 가지고, 채널 안내에 "아직 이 채널로는 보내지 않아요"가 있다. `dictionary.mjs`에 새 문구마다 영어가 있다(기존 사전 시험 방식).
- [ ] **Step 2: 실패 확인.** Run: `cd frontend && node --test --test-concurrency=1 tests/routine-notifications.test.mjs`. Expected: FAIL.
- [ ] **Step 3: 구현한다.** `NotificationsView.vue`: 루틴 알림이면 `완료`·`오늘 건너뛰기`·`10분 뒤`를 `button-secondary`·`button-secondary`·`button-text`로 두고(할 일 알림은 기존 그대로), 처리된 알림의 배지 글자는 `handledLabel(n)`(건너뜀은 윤곽선/글자로 완료 배지와 구분, 색만으로 알리지 않는다). 건너뛴 알림 행 아래에 `/routines`로 가는 링크 "쉬는 날 되돌리기"를 보인다. `DueReminderSettings.vue`에 스위치를 더하고 저장은 기존 `createDueSettings` 흐름(낙관적 표시 없이 저장 뒤 서버 값)을 따른다. 로그아웃 상태에서는 설정을 보이지 않는 기존 조건(`v-if="session.userId"`)을 유지한다.
- [ ] **Step 4: 통과 확인.** Run: `cd frontend && node --test --test-concurrency=1 tests/*.test.mjs && npm run build:web`. Expected: PASS(`i18n-dictionary.test.mjs` 공백 경로 실패는 위와 같이 REVIEW), 빌드 성공.
- [ ] **Step 5: 커밋.** `git add frontend && git commit -m "feat: 알림함에서 루틴을 완료·오늘 건너뛰기·10분 뒤로 처리하고 설정에서 루틴 알림을 켜고 끈다(PR-09)"`.

---

### Task 5: 문서·기록

**Files:**
- Modify: `docs/dev-docs/07-테스트-시나리오-및-결과서.md`(새 RUN, 가장 큰 RUN 번호 다음), `docs/dev-docs/10-개발-우선순위-통합표.md`(1-1절 PR-09 행, 7-2절 "PR-09" 행, 7-4절 결정 표, 변경 이력), `docs/releases/backlog.md`(새 항목: 채널 선택·발송), `docs/design/12-decisions-and-open-issues.md`(7절 기록에 DEC-74~77), `docs/dev-docs/09-잔여-개발-항목-기획서.md`(UF-126 행의 루틴 건너뛰기 문구), 위 문서들의 버전·수정일·변경 이력
- Modify: `docs/agent/records/2026-12-16-PR-09-루틴-오늘-건너뛰기/`(checklist·verification·context-notes)

**Interfaces:**
- Consumes: Task 1~4의 커밋과 검증 결과, 컨트롤러가 브라우저로 확인한 결과(controller가 verification.md에 먼저 적어 둔다).
- Produces: 문서.

- [ ] **Step 1: 사실만 적는다.** 07 새 RUN: 실행한 명령·종료 코드·시험 수(실행 증빙이 있는 것만 PASS, 못 한 것은 NOT_RUN/REVIEW). 10: PR-09 "남은 것"에서 "루틴 알림과 오늘 건너뛰기"를 완료로, 메일·메신저·푸시·카카오톡 발송과 채널 선택은 남은 것으로 둔다. 7-2절 "PR-09" 행을 같은 내용으로 줄이고 7-4절에 DEC-74~77을 한 줄씩. 설계 12에 DEC-74~77을 기존 DEC-71~73 형식(작성일·결정자·문제와 배경·선택지·선택한 안·선택 근거·영향·보안·마이그레이션·테스트·재검토 조건)으로 쓴다. backlog에 접수 항목을 새 번호로 더한다(이유와 수용 기준 포함: 채널 선택·발송은 제공자 결정 뒤, 시간대 어긋남 REVIEW, 앱을 열어야 알림이 생기는 한계, 루틴 화면 쉬는 날 추가에도 완료한 날 거부를 둘지).
- [ ] **Step 2: 문서 검증.** Run: `python3 scripts/docs/verify_documentation.py && python3 -B scripts/verify_agent_kit.py`. Expected: 둘 다 종료 코드 0.
- [ ] **Step 3: 커밋.** `git add docs && git commit -m "docs: PR-09 루틴 알림과 오늘 건너뛰기의 결과·결정(DEC-74~77)·남은 것을 기록한다"`.
