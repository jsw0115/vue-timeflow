# 실제 기록과 타임라인 보강 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 끝낸 실제 기록을 5초 안에 되돌리고, 하루 타임라인에서 기록 중 블록·계획과의 차이·상세 열기를 제공하고, 바텀 시트를 끌어 닫고, D-Day 표 화면을 `/dday`로 합친다.

**Architecture:** 서버는 `POST /api/planner/recordings/{id}/reopen` 하나를 더하고, 실제 기록을 다른 항목에 잇는 길과 같은 계정 잠금(`AccountLock`)을 쓴다. 화면은 공유 상태 `useRecording`이 되돌릴 수 있는 기록(`undoable`)과 결과(`undoResult`)를 갖고, 셸(`App.vue`)이 새 공용 컴포넌트 `TbToast` 하나로 보인다. 타임라인은 `DayTimeline` 한 벌을 오늘과 플래너 일간이 같이 쓴다.

**Tech Stack:** Vue 3 SFC(JavaScript), Vue Router 4, Vite 6, `node --test` / Java 17, Spring Boot 4.2.1, JdbcTemplate, JUnit 5, H2(시험), MySQL 8.4(확인).

**Spec:** [`../specs/2026-12-29-record-timeline-design.md`](../specs/2026-12-29-record-timeline-design.md) (DEC-313~317, DEC-379의 해당 부분)

## Global Constraints

- 새 표·열·`FeatureType` 필드·Flyway 파일을 만들지 않는다. 마이그레이션 번호를 예약하지 않는다.
- 새 의존성을 넣지 않는다.
- 새 색·간격·모서리·그림자 값을 만들지 않는다. 토큰만 쓴다. px은 `1px`·`2px`만 직접 쓴다. 맥동의 2초 × 2회는 `docs/ui-redesign/DESIGN_SYSTEM.md` 10-2절의 값이다.
- 신호색은 지금선과 기록 중 표시에만 쓴다. 상태는 색만으로 알리지 않고 글자·모양을 같이 쓴다.
- UI를 고치기 전에 루트 `DESIGN.md`를 처음부터 끝까지 읽는다.
- 계획과 실제는 저장된 원본 연결(`sourceKind`·`sourceId`)로만 잇는다. 제목이나 시각이 비슷하다고 잇지 않는다. 진행 중 기록은 합계에 넣지 않는다.
- 화면 문구는 `tr()`로 감싸고 `frontend/src/features/i18n/dictionary.mjs`에 영어를 비슷한 문구 옆에 넣는다. 이미 있는 문구는 다시 넣지 않는다. 쓰지 않게 된 문구는 그 과제에서 지운다.
- iOS 14 규칙(D13): `inset`, `Array.prototype.at`, `:has()`를 쓰지 않는다. `:focus-visible`은 `[data-pointer]` 대체와 함께 쓴다.
- 새 소스 파일의 첫 줄은 한 줄 한국어 설명 주석이다.
- 관리자 API 코드를 사용자 앱 번들에 넣지 않는다. 이 묶음은 관리자 파일을 고치지 않는다.
- 실제 화면·기기·DB에서 돌리지 않은 확인은 `NOT_RUN`으로 적는다.
- 저장소가 공개다. 커밋·문서·PR에는 목표 동작과 확인 결과만 쓴다.
- 모든 명령은 이 작업 폴더(워크트리) 안에서 돌린다. 직접 띄운 서버·컨테이너만 그 ID로 끈다.
- 커밋마다 관련 시험이 통과해야 한다. 깨지는 기존 시험과 새 문구는 그것을 만든 과제에서 같이 고친다.
- 커밋 메시지 끝에 저장소의 커밋 꼬리말을 붙인다.

### 다른 묶음과 합치기

- 이 묶음은 이력·근로시간(history-labor), 입력 보호(input-safety), 자동화·오류 신고(automation-bugreport) 뒤에 합친다. 시작 전과 PR 전에 최신 `origin/main` 위로 다시 올린다.
- 고칠 자리는 행 번호가 아니라 함수 이름·문자열로 찾는다. 이 문서의 이름이 기준이다.
- 겹치는 파일: `App.vue`(input-safety), `router/index.js`(history-labor·automation-bugreport), `data/screens.js`·`FeatureTestConfig.java`(automation-bugreport), `dictionary.mjs`·`frontend-api-contract.mjs`(셋 다), `DESIGN.md`(history-labor). 양쪽 변경을 모두 살린다.
- `docs/api/` 아래 자동 생성 문서는 손으로 합치지 않는다. 합친 뒤 생성 명령을 다시 돌린다.
- RUN·IMP 번호와 버전 줄은 합칠 때의 다음 번호를 쓴다.
- input-safety는 토스트를 쓰지 않으므로 `TbToast`는 여기서 처음 만든다. 타임라인 편집 묶음(다음 차례)이 이 컴포넌트를 6초로 쓴다.

## 계획에서 정한 것(설계와 코드가 다른 곳, 설계에 없던 값)

1. **일정 블록.** DEC-379의 계획 상세 시트는 다음 묶음이 만든다. 이 묶음에서는 설계 5.2절의 조건에 따라 일정 블록이 `occurrenceLink(회차)`로 일정 상세를 연다. 플래너 계획 블록(`b:`)은 누를 수 없다. 다음 묶음은 `DayTimeline`의 `to` 값만 시트 열기로 바꾼다.
2. **플래너 `ACTUAL` 항목의 블록.** 코드에 아직 그 행이 없다. 화면 공통 규칙 묶음이 만들 때 처리한다.
3. **시간 높이.** 한 시간은 지금 값(`--sp-32`)을 유지한다. 64px은 DEC-378이다.
4. **토스트의 55초 한도.** `TbToast`가 `until`(기기 시계 밀리초)을 받아 멈춰 있어도 그때 닫는다. 화면이 다시 보일 때(`visibilitychange`)도 확인한다.
5. **결과 확인 중 상태.** `useRecording`이 `undoable.checking`으로 갖는다. 5초 간격과 `online`에서 조용히 다시 읽고 오류 문구를 건드리지 않는다.
6. **요청을 보내기 전에 막힌 되돌리기.** 보관된 요청이 있어 `recordingClient`가 보내지 않은 때는 결과를 모르는 것이 아니라 거절이다. 그 오류에 `notSent: true`를 단다.
7. **보관된 종료 요청의 재전송.** 종료 시각이 이미 정해져 있으므로 오프라인이어도 다시 묻지 않는다.
8. **플래너 일간의 종료.** 이 화면의 단추는 기록 중이면 숨고, 보관된 종료를 다시 보내는 일만 한다. 그래서 오프라인 확인 창은 셸의 종료(막대·칩·오늘·R)와 집중 화면에만 둔다.
9. **D-Day 보기 전환.** `DESIGN.md` 4장 "같은 묶음 안 전환은 history를 쌓지 않는다"에 맞춰 `router.replace`를 쓴다. 표에서 상세로 갔다가 뒤로 오면 표가 열린다.
10. **토스트 자리.** 설계 5.1절(넓은 화면 오른쪽 아래, 좁은 화면 하단 탭 위)을 따르고 `COMPONENT_SPECIFICATION.md` 11-1절의 자리 문장을 맞춘다. 바탕·글자색은 11-1절 그대로다.
11. **차이 계산의 입력.** 하루 경계가 필요하므로 `planGaps({ date, events, records, recording })`로 받는다. 불러오는 중이면 화면이 부르지 않는다.
12. **보이는 시간 밖의 차이.** 마지막 실제 블록이 그려지지 않으면 읽어 줄 블록이 없으므로 그 차이 줄은 `aria-hidden`을 달지 않는다.
13. **스크롤 잠금의 폭 변화.** 스크롤 막대가 자리를 차지하는 환경에서 겹침을 열 때 본문이 옆으로 움직이면 `.app-shell > main`에 `scrollbar-gutter: stable`을 더한다. 움직이지 않으면 넣지 않는다(Task 8에서 실제 화면으로 정한다).
14. **설계에 없던 고칠 시험.** `frontend/tests/touch-targets-imp026.test.mjs`의 "표로 관리" 단언. 계약 생성은 설계에 적힌 두 문서 외에 `specification.md`·`operations.json`·`openapi.json`도 바꾼다.

## Review Focus

1. 되돌린 기록이 목록이나 타임라인에 두 번 나온다 → Task 3 `reopen keeps one row`, Task 6 `active and completed share one item`.
2. 응답을 잃은 되돌리기를 실패나 성공으로 단정한다 → Task 3의 `checking` 시험 네 개.
3. 진행 중으로 돌아간 기록이 프로젝트·경력 근거·챌린지 인증에 연결된다 → Task 2 동시 시험 세 개.
4. 알림이 닫히면서 키보드 포커스가 사라진다 → Task 4 `lost-focus`, Task 5 포커스 시험과 키보드 확인.
5. 같은 종료를 화면 읽기 프로그램이 두 번 읽는다 → Task 5 `saved line drops role`.
6. 진행 중 기록이 실제 합계에 들어간다 → Task 6 `totals ignore the running record`.
7. 겹침 둘 가운데 하나만 닫았는데 뒤 화면이 스크롤된다 → Task 8 `lock stays until the last overlay`.
8. 닫는 중인 시트가 눌리거나 포커스가 늦게 돌아온다 → Task 8.
9. `/dday?view=table`에서 저장 위치 안내나 오류가 두 번 나온다 → Task 9.

---

### 준비(Task 1 전에 한 번)

- [ ] 최신 `origin/main` 위로 올린다. 앞의 세 묶음이 합쳐졌는지 보고, 겹치는 파일을 다시 읽는다.
- [ ] 이 워크트리의 `frontend/`에서 `npm ci`를 한다. 의존성은 더하지 않는다.
- [ ] `python3 scripts/start_task.py --task record-timeline`으로 `docs/agent/records/<날짜>-record-timeline/`을 만든다. 과제마다 명령·종료 코드·결과와 `NOT_RUN` 이유를 `verification.md`에 바로 적는다.

### Task 1: 실제 기록을 다른 항목에 잇는 길의 공통 기준

실제 기록을 프로젝트에 넣기, 경력 활동의 근거로 붙이기, 챌린지 인증에 쓰기는 기록 시작·종료와 같은 순서로 처리한다. 계정 행을 먼저 잡고, 기록은 `store.lock`으로 읽고, 끝낸 기록만 받는다.

**Files:**
- Create: `backend/src/main/java/kr/timebar/diary/common/AccountLock.java`
- Modify: `backend/src/main/java/kr/timebar/diary/records/ActualRecordingService.java`(`lockAccount`)
- Modify: `backend/src/main/java/kr/timebar/diary/records/ProjectActuals.java`(`link`)
- Modify: `backend/src/main/java/kr/timebar/diary/career/ActivitySources.java`(생성자, `add`)
- Modify: `backend/src/main/java/kr/timebar/diary/social/ChallengeService.java`(`checkin`, `evidence`)
- Test: `backend/src/test/java/kr/timebar/diary/feature/FeatureTestConfig.java`(`ActivitySources` 빈), `records/ProjectActualsTest.java`, `career/ActivitySourcesTest.java`, `social/ChallengeCheckinTest.java`
- Modify: `frontend/scripts/frontend-api-contract.mjs`(경력 근거 추가의 설명), `docs/api/`(생성)

**Interfaces:**
- Produces: `AccountLock.hold(JdbcTemplate jdbc, String userId)`. 트랜잭션 안에서 부른다. 계정 행이 없으면 `NOT_FOUND`다. Task 2가 같은 메서드를 쓴다.
- 응답 코드는 그대로다. 없는 기록·다른 계정 기록은 404, 끝내지 않은 기록은 400이다.

`record_link`에서 실제 기록이 출발점이거나 활동의 근거가 되는 쓰기, `challenge_checkin.session_id` 쓰기는 이 세 곳뿐이다(2026-12-29 전체 검색). 기록을 시작할 때 만드는 원본 → 실제 연결은 되돌리기를 막는 연결이 아니다.

- [ ] **Step 1: 시험 계정을 `users` 행으로 만든다.** `ProjectActualsTest`·`ActivitySourcesTest`·`ChallengeCheckinTest`의 준비 코드에서 시험 계정마다 `jdbc.update("INSERT INTO users(id) VALUES (?)", id)`를 한다(`RecordLinkTest`와 같은 방법). `ChallengeCheckinTest.account()`는 mock 사용자에 더해 같은 ID의 행을 넣는다. `social/SocialPersistenceTest`도 `checkin`을 부르므로 함께 돌려 보고 필요하면 같게 한다.
- [ ] **Step 2: 새 시험을 쓴다.**

```java
// ProjectActualsTest
@Test void linkRequiresAnExistingAccount()          // users 행이 없는 계정은 404, record_link는 그대로
// ActivitySourcesTest
@Test void anActualSourceMustBeCompleted()          // RUNNING·PAUSED 기록은 VALIDATION_FAILED, 연결이 남지 않는다
@Test void scheduleAndWbsSourcesKeepTheirRules()    // 일정·WBS 근거는 전과 같이 붙는다
@Test void aForeignActualIsNotFound()               // 다른 계정 기록은 404
// ChallengeCheckinTest
@Test void checkinWithARunningRecordIsRejected()    // 400, 그 날짜의 기존 인증은 그대로 남는다
```

- [ ] **Step 3: 시험을 돌린다.** 새 규칙을 보는 시험은 FAIL이고, 유지를 보는 시험은 처음부터 통과할 수 있다. `cd backend && ./gradlew test --tests '*ProjectActualsTest' --tests '*ActivitySourcesTest' --tests '*ChallengeCheckinTest' --console=plain`
- [ ] **Step 4: 구현한다.**

```java
// 한 계정의 기록 상태를 바꾸거나 다른 항목에 잇는 요청이 차례로 처리되게 계정 행을 잡는다.
package kr.timebar.diary.common;

public final class AccountLock {
    private AccountLock() { }
    /** 트랜잭션 안에서, 상태를 읽기 전에 부른다. 계정이 없으면 404다. */
    public static void hold(JdbcTemplate jdbc, String userId) {
        if (jdbc.queryForList("SELECT id FROM users WHERE id=? FOR UPDATE", String.class, userId).isEmpty()) throw new ApiException(ErrorCode.NOT_FOUND);
    }
}
```

  - `ActualRecordingService.lockAccount`의 본문을 지우고 부르는 곳을 `AccountLock.hold(jdbc, user)`로 바꾼다. `BackupService`의 같은 이름 메서드는 이 묶음에서 건드리지 않는다.
  - `ProjectActuals.link`: 입력 검사 뒤 `AccountLock.hold` → `project(...)` → `store.lock(owner, ACTUAL_SESSION, actualId)` → 끝낸 기록 확인.
  - `ActivitySources.add`: 순서는 입력 검사(`KINDS`까지) → `AccountLock.hold` → `requireTitle` → `store.lock`과 `COMPLETED` 확인 → 개수·중복 읽기 → `links.link`다. `AccountLock.hold`와 기록 확인은 `kind`가 `actual`일 때만 하고, `hold`는 이 메서드의 첫 읽기보다 앞이다. 확인 문구는 "끝낸 실제 기록만 근거로 붙일 수 있어요."이다. 생성자에 `FeatureStore`를 더하고 `FeatureTestConfig`의 빈을 맞춘다.
  - `ChallengeService.checkin`: 잠그는 순서는 챌린지 행 → 계정 행 → 기록 행이다. `sessionId`가 있을 때만 `evidence` 바로 앞에서 `AccountLock.hold`를 부르고, `evidence`는 `store.lockIfPresent(...)`로 읽어 지금의 404 문구를 유지한다.
- [ ] **Step 5: PASS 확인.** Step 3 명령에 `--tests '*SocialPersistenceTest' --tests '*ActualRecordingTest' --tests '*TimerRecordingTest' --tests '*RecordingClockTest'`를 더한다.
- [ ] **Step 6: 계약 설명을 맞춘다.** 경력 근거 추가 요청 설명에 "실제 기록은 끝낸 것만" 조건을 쓴다. `cd frontend && node scripts/frontend-api-contract.mjs && node scripts/frontend-api-contract.mjs --check`
- [ ] **Step 7: Commit** `feat: 실제 기록을 프로젝트·경력 근거·챌린지에 잇는 기준을 하나로 맞춘다`

### Task 2: 끝낸 기록 되돌리기 API

**Files:**
- Modify: `backend/src/main/java/kr/timebar/diary/records/ActualRecordingController.java`, `ActualRecordingService.java`
- Create: `backend/src/test/java/kr/timebar/diary/records/RecordingReopenTest.java`, `RecordingReopenConcurrencyTest.java`
- Modify: `backend/src/test/java/kr/timebar/diary/feature/TimerRecordingTest.java`(HTTP 시험)
- Modify: `frontend/scripts/frontend-api-contract.mjs`(요청·응답·스키마 설명), `frontend/tests/frontend-api-contract.test.mjs`(필요할 때)
- Modify(생성): `docs/api/current-api-inventory.md`, `docs/api/frontend-backend-2026-10-10/{catalog.md,specification.md,operations.json,openapi.json}`

**Interfaces:**
- Consumes: `AccountLock.hold`(Task 1).
- Produces: `POST /api/planner/recordings/{id}/reopen`, 요청 `{ "version": 정수 }`, 응답은 pause·resume과 같은 기록 한 건. `ActualRecordingService.reopen(String user, String id, Map<String,Object> body)`.

- [ ] **Step 1: 실패하는 시험을 쓴다.** `RecordingReopenTest`는 `RecordingClockTest`처럼 시계를 넣은 생성자를 쓰므로 `records` 패키지에 둔다.

```java
@Test void reopensARunningRecord()                    // RUNNING, startedAt 그대로, endedAt·finishKey·elapsedSeconds 없음, version+1
@Test void reopensAPausedRecordWithTheSameElapsed()   // 일시정지 중 종료 → PAUSED, 마지막 pause에 to가 없고 경과가 같다
@Test void aRecordResumedBeforeFinishingStaysRunning()// 앞선 일시정지 구간은 그대로 남는다
@Test void acceptsUntilSixtySeconds()                 // 60초 정각 성공, 60초+1밀리초 409 "되돌릴 수 있는 시간이 지났어요."
@Test void rejectsWhileAnotherRecordIsActive()        // RUNNING·PAUSED 각각 409 "다른 기록이 진행 중이라 되돌리지 않았어요."
@Test void rejectsWhenALaterRecordHasEnded()          // 409 "이 뒤에 끝낸 기록이 있어 되돌리지 않았어요."
@Test void rejectsARecordUsedElsewhere()              // 프로젝트·경력 근거·챌린지 인증 각각 409, 기록은 COMPLETED 그대로
@Test void sourceLinksDoNotBlock()                    // 일정·할 일에서 시작한 기록은 되돌려지고 원본 연결이 남는다
@Test void rejectsAnOldVersionAndARepeat()            // 옛 version 409, 같은 요청 두 번째 409
@Test void rejectsRecordsWithoutAFinishKey()          // 실시간으로 끝내지 않은 기록 409
@Test void aForeignOrMissingRecordIsNotFound()        // 404
@Test void canFinishAgain()                           // 새 requestId로 다시 끝난다
@Test void theOldFinishRequestNoLongerApplies()       // 되돌린 뒤 옛 finish(같은 requestId·옛 version) 409, RUNNING 유지
@Test void timerSettingsSurvive()                     // mode·targetMinutes 그대로
```

  `TimerRecordingTest`에 HTTP 시험 하나를 더한다: 로그인 없음 401, `{"version":2,"ownerId":"x"}` 400, 성공 200과 `$.data.state`, 다른 계정 404.

- [ ] **Step 2: 동시 시험을 쓴다.** `WorkLogConcurrencyTest`의 `overlapped`·`outcome` 방식과 `RepeatableReadDataSource`를 쓴다. 어떤 오류 코드인지가 아니라 **둘 다 성공하지 않고, 진행 중 기록이 다른 항목에 연결되어 있지 않다**는 것을 단언한다.

```java
@Test void reopenAndProjectLinkNeverBothSucceed()     // 앞뒤 순서 두 가지
@Test void reopenAndActivitySourceNeverBothSucceed()  // 앞뒤 순서 두 가지
@Test void reopenAndCheckinNeverBothSucceed()         // 앞뒤 순서 두 가지
@Test void reopenAndStartNeverLeaveTwoActiveRecords() // 진행 중 기록은 언제나 하나 이하
```

- [ ] **Step 3: FAIL 확인.** `cd backend && ./gradlew test --tests '*RecordingReopen*' --tests '*TimerRecordingTest' --console=plain`
- [ ] **Step 4: 구현한다.** `command(user, id, body, "COMPLETED", "끝낸 기록만 되돌릴 수 있습니다.")`가 계정 잠금·기록 잠금·version·상태를 확인한다. 그다음 순서는 설계 6절 표와 같다.

```java
/** 방금 끝낸 기록을 다시 잇는다(DEC-313). 끝낸 뒤 60초까지, 다른 항목에 넣지 않은 마지막 기록만 받는다. */
public Map<String,Object> reopen(String user, String id, Map<String,Object> body) {
    var row = command(user, id, body, "COMPLETED", "끝낸 기록만 되돌릴 수 있습니다.");
    if (FeatureInput.text(row, "finishKey").isEmpty()) throw new ApiException(ErrorCode.CONFLICT, "끝낸 기록만 되돌릴 수 있습니다.");
    Instant end = Instant.parse(row.get("endedAt").toString());
    if (clock.instant().isAfter(end.plusSeconds(REOPEN_SECONDS))) throw new ApiException(ErrorCode.CONFLICT, "되돌릴 수 있는 시간이 지났어요.");
    // 진행 중 기록, 더 늦게 끝난 기록, 다른 항목에 넣은 기록 순으로 확인한다
    ...
    var data = FeatureStore.payload(row);
    data.keySet().removeAll(List.of("endedAt", "finishKey", "elapsedSeconds"));
    // 마지막 일시정지가 종료 시각에서 닫혔으면 일시정지 중에 끝낸 기록이다. 다시 열고 PAUSED로 돌린다
    ...
    return store.replace(user, FeatureType.ACTUAL_SESSION, id, FeatureInput.version(body), data);
}
```

  - 진행 중·늦게 끝난 기록은 `list(user)`를 한 번 읽어 본다. 연결은 `record_link`(출발점이 이 기록, 또는 `activity` → 이 기록)와 `challenge_checkin`(본인, 이 `session_id`)의 개수로 본다.
  - 컨트롤러는 resume 바로 아래에 같은 모양으로 넣고 머리 주석의 동작 목록에 되돌리기를 더한다.
- [ ] **Step 5: PASS 확인.** Step 3 명령 → PASS.
- [ ] **Step 6: MySQL 8.4에서 동시 시험의 결과를 확인한다.** 이름과 포트를 따로 정한 일회용 컨테이너로 서버를 띄우고, 같은 기록에 reopen과 프로젝트 연결·근거 추가·인증을 겹쳐 보낸다. 하나는 200, 다른 하나는 409 또는 400이고 진행 중 기록에 연결이 없어야 한다. 끝나면 그 컨테이너만 ID로 지운다. 돌리지 못하면 `NOT_RUN`과 이유를 남긴다.
- [ ] **Step 7: 계약과 문서를 만든다.** `'POST /api/planner/recordings/{id}/resume'` 항목 옆에 같은 모양으로 요청과 응답을 넣는다. 설명: "끝낸 기록을 60초 안에 다시 진행 중(또는 일시정지)으로 돌린다. 시간이 지났거나, 다른 기록이 진행 중이거나, 뒤에 끝낸 기록이 있거나, 다른 항목에 넣은 기록이면 409."

```
cd frontend
node scripts/frontend-api-contract.mjs && node scripts/frontend-api-contract.mjs --check
npm run docs:api && node scripts/api-inventory.mjs --check
node scripts/audit-api-docs.mjs --check
node --test tests/frontend-api-contract.test.mjs
```

- [ ] **Step 8: Commit** `feat: 방금 끝낸 실제 기록을 되돌리는 API를 넣는다`

### Task 3: 되돌리기의 공유 상태

**Files:**
- Modify: `frontend/src/features/recording/recordingClient.mjs`, `frontend/src/features/recording/useRecording.js`
- Create: `frontend/tests/recording-undo.test.mjs`
- Modify: `frontend/tests/record-client.test.mjs`(`reopen` 요청 모양)

**Interfaces:**
- Produces(`recordingClient`): `reopen: command('reopen')`. `settled()`가 던지는 오류에 `notSent: true`.
- Produces(`useRecording().…`):
  - `undoable: Ref<null | { record, until, checking, message }>`. `until`은 `endedAt + 55초 - offset`(기기 시계 밀리초). `message`는 확인 중일 때만 있고, 처음 요청의 오류 문구다.
  - `undoResult: Ref<null | { ok: true, record } | { ok: false, message }>`. 끝난 되돌리기마다 새 객체다. 화면은 이것 하나로 결과를 안다.
  - `reopen(): Promise<'kept' | 'done' | 'refused' | 'checking'>`
  - `dismissUndo()`. 처리 중(`busy`)이거나 확인 중이면 아무것도 하지 않는다.

`reopen()`의 네 결과

| 결과 | 언제 | `undoable` | `undoResult` |
|---|---|---|---|
| `kept` | 처리 중, 아직 못 읽음, 되돌릴 기록 없음, 이미 확인 중, 보내는 사이 계정이 바뀜 | 그대로 | 그대로 |
| `done` | 서버가 기록을 돌려줌 | 비움 | `{ ok: true, record }` |
| `refused` | 4xx, 또는 `notSent` | 비움 | `{ ok: false, message }` |
| `checking` | 상태 코드 없음, 5xx(시간 초과 504 포함) | `checking: true` | 그대로 |

`undoable`을 바꾸는 때

| 일 | 결과 |
|---|---|
| `run`이 완료 기록을 받음 | `endedAt`이 서버 시각 보정값 기준 10초 이내이고, 목표가 없거나 남은 시간이 60초 이상이면 채운다. 아니면 비운다 |
| `run`이 진행 중 기록을 받거나 기록을 취소함 | 비운다 |
| `run` 뒤 보관된 요청이 남음 | 비운다 |
| `adopt()`, 계정 전환 | 비운다(확인도 그만둔다) |
| `acquire()`(화면 이동), `release()` | 그대로 |
| `load()` 성공, 확인 중 | 같은 ID가 진행 중이면 성공, 아니면 실패로 끝낸다 |
| `load()` 성공, 확인 중 아님 | 진행 중 기록이 있거나, 같은 ID·같은 `version`의 완료 행이 없거나, 더 늦게 끝난 기록이 있으면 비운다 |
| `load()` 실패 | 그대로 |

- [ ] **Step 1: 실패하는 시험을 쓴다.** `recording-shared.test.mjs`의 `fakeServer` 방식을 쓴다. `mock.timers`로 `setInterval`과 `Date`를 고정한다.

```js
test('finish fills undoable only for a fresh finish')            // 10초 이내 채움, 11초 전 종료 재전송은 비어 있음
test('undoable stays empty near the timer goal')                 // 목표 도달·남은 59초 → 비어 있음, 60초 → 채움
test('reopen keeps one row')                                     // records에 같은 ID 하나, RUNNING, active가 그 행
test('reopen of a paused finish restores PAUSED')
test('reopen while busy or before the first load returns kept')  // 요청 0회, undoable 그대로
test('a 409 refuses and carries the server message')             // undoResult.ok === false, 목록을 다시 읽는다
test('a kept command refuses without sending')                   // notSent → refused, checking이 아니다
test('no response keeps checking')                               // 네트워크 오류·504·500 → checking, error는 빈 글자
test('checking survives failed reads and settles on the next successful one: active → ok')
test('checking settles to failed when the record is still completed')
test('checking re-reads every 5 seconds and on online, and stops after it settles')
test('account switch stops checking')                            // 타이머가 남지 않고 B의 상태에 섞이지 않는다
test('adopt and a new record clear undoable')
test('a screen change keeps undoable, a later finished record clears it')
test('until uses the corrected server clock')                    // offset ±30초에서도 endedAt + 55초
test('undoable and undoResult change in the same step')             // flush: 'sync' 감시자로 본다. 성공·거절·확인 뒤 모두
test('dismissUndo ignores busy and checking')
```

- [ ] **Step 2: FAIL 확인.** `cd frontend && node --test --test-concurrency=1 tests/recording-undo.test.mjs`
- [ ] **Step 3: 구현한다.** `reopen()`은 반드시 `run`을 거친다. `run`이 같은 ID의 행을 바꾸고 `active`를 채우므로 목록이 두 줄이 되지 않는다.

```js
async function reopen() {
  const target = undoable.value
  if (!target || target.checking || !client || busy.value || !loaded.value) return 'kept'
  const expected = generation
  let failure = null
  const row = await run(current => current.reopen(target.record).catch((e) => { failure = e; throw e }))
  if (row) return 'done' // undoable을 비우고 undoResult를 채우는 일은 run 안의 settleUndo가 한 번에 한다
  if (expected !== generation || !failure) return 'kept'
  // 답을 못 받았으면 되돌려졌는지 모른다. 서버 상태를 읽을 때까지 단정하지 않는다
  if (!failure.notSent && (!failure.status || failure.status >= 500)) { error.value = ''; undoable.value = { ...target, checking: true, message: failure.message }; return 'checking' }
  undoable.value = null; undoResult.value = { ok: false, message: failure.message }
  return 'refused'
}
```

  - 확인 읽기 `check()`는 `busy`를 잡고 `load()`만 부른다. 실패하면 조용히 다음 차례를 기다린다. `error`를 바꾸지 않는다.
  - 5초 타이머는 `syncTicker`와 같은 방식으로 "쓰는 화면이 있고 확인 중"일 때만 돈다. `online` 듣기는 `visibilitychange` 옆에 한 번 단다(`window`가 없는 시험 환경 허용).
  - 판정은 `settleUndo()` 한 곳에서 한다. `load()` 끝과 `run`의 성공 분기가 부른다. 같은 ID가 진행 중으로 돌아왔으면 `undoable`을 비우고 `undoResult`를 `{ ok: true, record }`로 채운다. 확인 결과가 실패면 `undoable.message`를 `undoResult.message`로 옮긴다.
  - `undoable`과 `undoResult`는 `await`를 사이에 두지 않고 함께 바꾼다. 그 사이에 화면이 그려지면 포커스가 `#main-content`를 거쳐 정지 단추로 두 번 움직인다.
- [ ] **Step 4: PASS 확인.** `node --test --test-concurrency=1 tests/recording-undo.test.mjs tests/recording-shared.test.mjs tests/recording.test.mjs tests/record-client.test.mjs`
- [ ] **Step 5: Commit** `feat: 방금 끝낸 기록을 되돌리는 공유 상태를 넣는다`

### Task 4: 공용 토스트 `TbToast`

**Files:**
- Create: `frontend/src/design-system/components/TbToast.vue`
- Create: `frontend/tests/tb-toast.test.mjs`

**Interfaces:**
- Props: `open: Boolean`, `message: String`, `action: { label: String, disabled?: Boolean } | null`, `duration: Number = 6000`, `until: Number | null = null`(기기 시계 밀리초), `hold: Boolean = false`(참이면 어떤 시간으로도 닫지 않는다)
- Emits: `action`, `close`, `lost-focus`(포커스가 안에 있는 채 닫힘)
- Exposes: `focusAction()`. 행동 단추로 포커스를 옮기고 옮겼는지 돌려준다.

- [ ] **Step 1: 실패하는 시험을 쓴다.** 그리기는 `render`, 타이머·포커스는 `drawn`과 `mock.timers`를 쓴다.

```js
test('the status region exists while closed and is empty')     // role="status"가 늘 있고 단추는 그 밖에 있다
test('closes after duration, default 6000 and 5000 when given')
test('hover and focus pause the timer and the rest continues') // 3초 뒤 멈춤 → 떠나면 남은 2초
test('until closes even while paused')
test('until is checked again when the page becomes visible')
test('hold stops both timers and releasing it continues')
test('Esc closes only from inside')
test('closing with focus inside emits lost-focus once')
test('a disabled action keeps focus and does not emit')         // aria-disabled
test('a new message while open restarts the timer')
test('styles use tokens only')                                  // hex 없음, px은 1·2만, --z-toast, 600px 분기
```

- [ ] **Step 2: FAIL 확인.** `node --test --test-concurrency=1 tests/tb-toast.test.mjs`
- [ ] **Step 3: 구현한다.**
  - 뿌리 요소와 `<p role="status">`는 늘 그린다. 닫혔을 때는 글자·단추를 비우고 바탕·테두리·여백을 없애며 `pointer-events: none`으로 둔다. `display: none`은 쓰지 않는다.
  - 단추는 `TbButton`이다. `disabled`는 `aria-disabled`라 포커스를 잃지 않는다.
  - 자리: 600 미만은 `left`·`right` `--sp-16`, `bottom: calc(var(--tabbar-h) + env(safe-area-inset-bottom, 0px) + var(--sp-8))`. 600 이상은 오른쪽 아래, 최대 폭 `calc(var(--sp-48) * 10)`. `z-index: var(--z-toast)`.
  - 색: 라이트는 `--c-ink` 바탕과 `--c-on-ink` 글자, 다크·고대비는 `--c-surface-raised`·`--c-ink`·1px `--c-line-strong`. 단추 글자와 포커스 선은 `currentColor`다. 강제 색에서는 테두리가 남는다.
  - 뜰 때 `--dur-enter`·`--ease-standard`. 동작 줄이기는 공용 규칙이 멈춘다.
  - 닫힘 감지는 `open`의 `flush: 'pre'` 감시에서 한다. DOM이 바뀌기 전이라 포커스가 안에 있었는지 알 수 있다.
- [ ] **Step 4: PASS 확인.** Step 2 명령 → PASS.
- [ ] **Step 5: Commit** `feat: 되돌리기를 담는 공용 토스트를 넣는다`

### Task 5: 셸과 화면에 되돌리기 연결

R의 확인 창을 없애는 일과 되돌리기 알림을 보이는 일은 이 커밋 하나에 함께 들어간다.

**Files:**
- Create: `frontend/src/features/recording/confirmStop.js`
- Modify: `frontend/src/App.vue`(`useRecording` 구조 분해, `stopRecording`, `confirmStopRecording`, 단축키 `record`, 템플릿 한 곳)
- Modify: `frontend/src/views/home/HomeView.vue`(`stopRecord`)
- Modify: `frontend/src/views/planner/PlannerDailyView.vue`(`saved` 문장)
- Modify: `frontend/src/views/focus/FocusView.vue`("끝내고 저장", `saved` 문장)
- Modify: `frontend/src/features/i18n/dictionary.mjs`
- Modify: `frontend/tests/recording-shared.test.mjs`
- Create: `frontend/tests/recording-undo-shell.test.mjs`

**Interfaces:**
- Consumes: Task 3의 `undoable`·`undoResult`·`reopen`·`dismissUndo`, Task 4의 `TbToast`.
- Produces: `confirmStop(): Promise<boolean>`. 온라인이면 바로 `true`, `navigator.onLine === false`이면 `tbConfirm`("기록을 멈출까요?" / "기록 종료")의 답.
- `provide('recordingShell', { stop: stopRecording, started: announceStart, ... })`의 모양은 그대로다. 뒤 묶음이 같은 길을 쓴다.

알림의 상태

| 상태 | 글자 | 단추 | 닫히는 때 | 닫힌 뒤 포커스 |
|---|---|---|---|---|
| 보임 | "{title} {time}을(를) 저장했어요." | 되돌리기 | 5초(hover·focus면 멈춤), `endedAt` + 55초, Esc, 새 기록, 계정 전환, 늦게 끝난 기록 | 안에 있었으면 `#main-content` |
| 보내는 중(`busy`) | 같음 | 비활성 | 닫지 않음 | - |
| 확인 중 | "되돌렸는지 확인하는 중이에요." | 비활성 | 결과가 정해질 때, 계정 전환 | 결과를 따른다 |
| 성공 | 닫힘. "{title} 기록을 이어서 해요." 낭독 | - | 바로 | 보이는 기록 막대의 정지 단추 |
| 실패 | 닫힘. 기존 오류 띠에 이유 | - | 바로 | 안에 있었으면 `#main-content` |

다른 화면으로 가도 남은 시간 동안 보인다. 로그아웃 상태에서는 뜨지 않는다.

종료 뒤 포커스

| 끝낸 방법 | 포커스 |
|---|---|
| R(온라인) | "되돌리기". 겹침이 열려 있거나 오류 띠가 있으면 옮기지 않는다 |
| 단추, 포커스가 `body`로 빠졌고 `data-pointer`가 `mouse`가 아님 | "되돌리기" |
| 단추, 마우스 | 지금처럼 `#main-content` |
| 알림이 뜨지 않는 종료 | 지금과 같다 |

- [ ] **Step 1: 실패하는 시험을 쓴다.** `App.vue`는 서버 렌더로 띄운 `vm`의 함수를 직접 부른다. 감시자가 부르는 일은 이름 있는 함수(`onUndoShown`, `onUndoSettled`, `leaveUndo`)로 두어 시험이 부를 수 있게 한다.

```js
test('R stops without asking when online')                    // confirmState.open === false, finished === ['k1'], undoable 채워짐
test('R and every stop button ask first when offline')        // 취소하면 그대로, 확인하면 종료 요청
test('resending a kept finish never asks')
test('the finish announcement is empty while the toast shows, and speaks when it does not')
test('onUndoSettled announces the resumed record')
test('onUndoSettled puts a failure in the existing error strip')
test('focus goes to undo after R, not over an open overlay')
test('focus goes to undo after a keyboard press, to main after a mouse press')
test('another account never sees the previous toast text')
test('home keeps focus on undo after its own stop button')    // HomeView.stopRecord
test('saved line drops role while the toast shows')           // PlannerDailyView, FocusView
test('focus view asks first when offline, never at the goal') // 자동 종료는 묻지 않는다
test('App renders one toast for every screen')
```

- [ ] **Step 2: 기존 시험을 새 동작으로 바꾼다.** `recording-shared.test.mjs`
  - R 분기 정규식: `confirmStopRecording()` → `stopRecording({ byKey: true })`.
  - "R(기록 중)은 먼저 묻는다" 시험: 오프라인에서 묻고 온라인에서는 바로 끝낸다로 바꾼다.
  - "계정이 바뀌면 이전 계정의 종료 알림·오류가 보이지 않는다" 시험: 알림이 뜨는 종료에서는 문장이 토스트에 있으므로 토스트 글자를 본다.
  - `fakeServer`에 `/reopen`을 더한다.
- [ ] **Step 3: FAIL 확인.** `node --test --test-concurrency=1 tests/recording-undo-shell.test.mjs tests/recording-shared.test.mjs`
- [ ] **Step 4: 구현한다.**
  - `stopRecording({ byKey = false } = {})`: 보관된 종료가 아니면 `if (!(await confirmStop())) return`. 확인하는 사이 기록이 바뀌었으면 끝내지 않는다. 알림이 뜬 종료에서는 `announce`를 비운다. `confirmStopRecording`은 `confirmStop`으로 옮기고 단축키는 `stopRecording({ byKey: true })`를 부른다.
  - 템플릿: 공용 알림 `<p class="sr-only" role="status">` 아래에 `TbToast` 하나. `:duration="5000"`, `:until="undoable?.until"`, `:hold="recordingBusy || undoable?.checking"`, `@action="reopen"`, `@close="dismissUndo"`, `@lost-focus="leaveUndo"`.
  - `watch(undoable, onUndoShown, { flush: 'post' })`, `watch(undoResult, onUndoSettled, { flush: 'post' })`.
  - 성공 뒤 포커스: `.tb-recording button, .today-recording button` 가운데 `getClientRects().length`가 있는 첫 단추.
  - `leaveUndo`: `nextTick` 뒤 포커스가 `body`일 때만 `#main-content`로 옮긴다. 성공 처리가 먼저 옮겼으면 건드리지 않는다.
  - `HomeView.stopRecord`: 포커스가 `.tb-toast` 안에 있으면 기록 시작 단추로 옮기지 않는다.
  - `PlannerDailyView`·`FocusView`의 저장 문장: `:role="undoable ? undefined : 'status'"`.
  - `FocusView`: "끝내고 저장"은 `onFinish()`를 부른다. 확인 뒤 `active.value?.id`가 묻기 전과 같고 보관된 요청이 없을 때만 끝낸다(`onCancel`과 같은 방법). 목표 도달 자동 종료와 재전송은 묻지 않는다.
  - 새 문구: "{title} {time}을(를) 저장했어요.", "{title} 기록을 이어서 해요.", "되돌릴 수 있는 시간이 지났어요.", "되돌렸는지 확인하는 중이에요.", "이 뒤에 끝낸 기록이 있어 되돌리지 않았어요.", "다른 기록이 진행 중이라 되돌리지 않았어요.", "다른 항목에 넣은 기록이라 되돌리지 않았어요.". 영어는 설계 5.5절. 오류 띠에 나오는 서버 문구도 넣는다: "끝낸 기록만 되돌릴 수 있습니다."(Only a finished record can be resumed.), "기록이 다른 곳에서 바뀌었습니다. 기록 상태를 다시 확인해주세요."(This record changed elsewhere. Check its status again.). "되돌리기"는 이미 있다.
- [ ] **Step 5: PASS 확인.** Step 3 명령에 `tests/today-view.test.mjs tests/i18n-dictionary.test.mjs tests/overlay-focus.test.mjs tests/recording.test.mjs`를 더한다.
- [ ] **Step 6: 실제 화면에서 본다.** 390·1280px, 라이트·다크·고대비. 막대·칩·오늘·집중 화면·R로 끝내고 되돌린다. 키보드만으로 R → Enter. 채팅 화면(390)에서 입력칸과 겹치는지 본다. 개발자 도구로 오프라인을 켜 확인 창을 본다. 응답을 막아 "확인하는 중"이 풀리는지 본다.
- [ ] **Step 7: Commit** `feat: 기록을 끝낸 뒤 5초 동안 되돌릴 수 있게 한다`

### Task 6: 타임라인의 기록 중 블록과 지금선 맥동

**Files:**
- Modify: `frontend/src/features/planner/DayTimeline.vue`, `frontend/src/features/planner/dayData.js`(`recordingOn`)
- Modify: `frontend/src/views/home/HomeView.vue`, `frontend/src/views/planner/PlannerDailyView.vue`(속성 전달)
- Modify: `frontend/src/styles.css`(`data-reduce-motion` 규칙에 `*::before`, `*::after`)
- Modify: `frontend/src/design-system/components.css`(강제 색 규칙), `frontend/src/features/i18n/dictionary.mjs`
- Create: `frontend/tests/timeline-recording.test.mjs`
- Modify: `frontend/tests/forced-colors.test.mjs`(새 규칙 단언)

**Interfaces:**
- `DayTimeline`의 새 속성: `recording: Object | null = null`(진행 중 기록), `nowMs: Number = 0`(블록 끝 시각, 밀리초).
- 화면이 넘기는 값: `recording`은 `useRecording().active`가 그 날짜의 하루와 겹칠 때만, 아니면 `null`. `nowMs`는 보관된 종료 요청이 있으면 그 `endedAt`, 아니면 `useNow()`의 값. 두 화면이 같은 계산을 쓰도록 `dayData.js`에 순수 함수 `recordingOn({ date, recording, pending, now })` → `{ recording, nowMs }`를 둔다.
- 목록 키는 완료 기록과 같은 `r:ID`다. `useDayData`의 `records`는 완료 기록만 담으므로 같은 기록이 두 번 그려지지 않는다.

- [ ] **Step 1: 실패하는 시험을 쓴다.** `today-view.test.mjs`의 `render(DT, …)` 방식을 쓴다.

```js
test('a running record is drawn from start to now with its label')   // "기록 중: 자료 정리, 25분 경과", 보이는 글자 "기록 중"
test('a paused record stops at the pause and says 일시정지')
test('a kept finish draws until its endedAt')
test('a record from the previous day starts at the day start, one outside the day is not drawn')
test('outside 08~23 it counts as hidden, and the plan filter hides it')
test('now earlier than the start still draws one line')
test('active and completed share one item')                          // 키 r:ID, 전환 뒤 <li> 하나
test('totals ignore the running record')                             // dayTotals 결과 불변
test('grows only within two seconds of the start')
test('the now line pulses twice after a start and when the page is shown again, not when paused or after resume')
test('no pulse without a running record, and pausing or finishing clears it')
test('both reduced-motion rules cover ::before and ::after')
test('styles: signal tint, 2px left line, settle over --dur-state, no new values')
```

- [ ] **Step 2: FAIL 확인.** `cd frontend && node --test --test-concurrency=1 tests/timeline-recording.test.mjs tests/forced-colors.test.mjs`
- [ ] **Step 3: 구현한다.**
  - `view` 계산에서 `showActual`일 때 `add('r:' + id, 'recording', from, max(from, nowMs), …)`. 경과는 `recordingSeconds(recording, nowMs)`이다. `KIND_CLASS.recording = 'tl-item tl-recording'`. 기존 클래스 문자열과 `--tl-start`·`--tl-span` 인라인 규칙은 시험이 보고 있으므로 그대로 둔다.
  - 모양: `--c-signal-tint` 바탕, 왼쪽 2px `--c-signal` 선, `--c-ink` 글자, "기록 중" 또는 "일시정지" 작은 글자. 최소 높이는 `calc(var(--t-label-line) + var(--sp-2) * 2)`이고 아래 끝에서 넘치지 않게 `top`을 그만큼 위로 묶는다.
  - 자람: 기록 ID가 처음 나타날 때 경과가 2초 이하이면 한 번만 클래스를 붙인다. `transform: scaleY`가 글자를 누르므로 `clip-path: inset(...)`로 위에서 아래로 연다.
  - 정착: `.tl-item`에 `background-color`·`border-color`·`color` 전환을 `--dur-state`로 둔다. 키가 같아 같은 `<li>`가 바뀐다.
  - 맥동: `pulse`(0부터 세는 수)를 `.tl-now`의 `:key`로 쓰고 `:data-pulse="pulse > 0 ? '' : undefined"`를 둔다. 움직임은 `.tl-now[data-pulse]::before`에만 건다: `tl-pulse 2s var(--ease-standard) 2`(투명도 1 → .4 → 1). 클래스 이름 `tl-now`는 시험이 보고 있으므로 늘리지 않는다.
    - 올리는 때: 기록 ID가 새로 생겨 `RUNNING`일 때, `RUNNING`인 채로 화면이 다시 보일 때(`visibilitychange`), 이미 `RUNNING`인 화면을 처음 열 때.
    - 0으로 돌리는 때: `PAUSED`, 종료, 기록 없음. 같은 기록을 다시 시작해도 올리지 않는다.
  - `components.css`의 강제 색 블록에서 `:root .tl-actual` 옆에 `:root .tl-recording { border: 2px solid Highlight; }`. 동작 줄이기에서는 운영체제 설정과 앱 설정 모두 자람·정착·맥동이 없다. `styles.css`의 `:root[data-reduce-motion='on'] *` 규칙에 `*::before`, `*::after`를 넣어 `components.css`의 운영체제 규칙과 대상을 맞춘다.
  - 새 문구: "기록 중: {title}, {time} 경과", "일시정지: {title}, {time} 경과".
- [ ] **Step 4: PASS 확인.** Step 2 명령에 `tests/today-view.test.mjs tests/reschedule.test.mjs tests/account-wall-clock.test.mjs tests/plan-actual-widget.test.mjs tests/i18n-dictionary.test.mjs`를 더한다.
- [ ] **Step 5: 실제 화면에서 본다.** 오늘·플래너 일간, 320·390·1280px, 라이트·다크·고대비·강제 색. 시작 → 일시정지 → 다시 시작 → 종료 → 되돌리기를 하며 블록이 하나인지, 동작 줄이기(운영체제·앱 설정)에서 움직임이 없는지 본다.
- [ ] **Step 6: Commit** `feat: 타임라인에 기록 중 블록과 지금선 맥동을 넣는다`

### Task 7: 계획과의 차이와 블록 열기

**Files:**
- Modify: `frontend/src/features/planner/dayData.js`(`planGaps`)
- Modify: `frontend/src/features/planner/DayTimeline.vue`(링크, 차이 줄)
- Modify: `frontend/src/views/home/HomeView.vue`, `frontend/src/views/planner/PlannerDailyView.vue`
- Modify: `frontend/src/features/i18n/dictionary.mjs`
- Create: `frontend/tests/plan-gaps.test.mjs`
- Modify: `frontend/tests/timeline-recording.test.mjs`(링크·차이 줄)

**Interfaces:**
- Produces: `planGaps({ date, events, records, recording })` → `[{ key, title, minutes, lastRecordId }]`. `key`는 `occurrenceKey`, `minutes`는 실제 − 계획(내림한 분), `lastRecordId`는 더한 기록 가운데 가장 늦게 시작한 것.
- `DayTimeline`의 새 속성 `gaps: Array = []`, 새 이벤트 `open-record(id)`.

- [ ] **Step 1: 실패하는 시험을 쓴다.**

```js
// plan-gaps.test.mjs
test('sums every record started from the event and compares with the full occurrence')
test('uses pauses-free seconds')
test('compares ids as text')                                  // 숫자 id와 문자열 sourceId
test('counts a record only on the day it started, using the day start hour')
test('a record past midnight is not cut')
test('skips an event with two occurrences that day')
test('skips an event whose record is still running')
test('skips demo events, task records and unlinked records')
test('repeating events compare with that day only')
test('equal time gives 0')
// timeline-recording.test.mjs에 더함
test('event, actual and running blocks are links, plan blocks are not')  // occurrenceLink, /planner/daily?date=화면 날짜&recording=ID
test('link names end with 열기 and the visible text stays hidden from assistive tech')
test('the gap list is under the box, hidden from assistive tech, and the last block reads it')
test('a gap whose block is outside the visible hours is read from the list')
test('the plan filter hides gaps')
test('pressing the same record block twice focuses the detail title both times')
test('a modified click does not move focus')                  // ⌘·Ctrl·Shift 클릭
```

- [ ] **Step 2: FAIL 확인.** `node --test --test-concurrency=1 tests/plan-gaps.test.mjs tests/timeline-recording.test.mjs`
- [ ] **Step 3: 구현한다.**
  - `planGaps`는 `dayRange`·`recordingSeconds`·`eventSpan`을 쓴다. 같은 일정은 `String(event.sourceId ?? event.id)`로 묶는다.
  - 화면은 자료가 다 있을 때만 넘긴다: `timelineUnknown`이면 `[]`.
  - `DayTimeline`: 항목에 `to`를 둔다. `e:`는 `occurrenceLink(회차)`, `r:`는 플래너 일간 주소, `b:`는 없음. `to`가 있으면 `<li>` 안을 채우는 `RouterLink.tl-link`가 지금의 두 글자 묶음을 감싼다. 이름은 `{지금 문장}[, {차이 문장}]` 뒤에 ", 열기".
  - 차이 줄은 `.tl-scroll` 바로 아래 `<ul class="tl-gaps">`이다. 문장은 사전에 있는 "계획보다 {time} 적어요"·"계획보다 {time} 많아요"·"계획한 시간과 같아요"를 쓴다. 색은 `--c-ink-muted` 하나다.
  - 포커스: `.tl-item:focus-within`을 위로 올리고 포커스 선은 `outline-offset`을 음수로 해 안쪽에 그린다. `[data-pointer]` 대체 규칙을 함께 쓴다.
  - 플래너 일간: `open-record`를 받아 `wanted`에 ID를 두고, `selectedRecord.id === wanted`가 되면 상세 `<h3 tabindex="-1">`로 스크롤·포커스한 뒤 비운다. 주소가 같은 두 번째 누름도 같은 길이다. 목록·다른 화면에서 온 이동은 지금과 같다.
  - 새 문구: "{label}, 열기".
- [ ] **Step 4: PASS 확인.** Step 2 명령에 `tests/today-view.test.mjs tests/reschedule.test.mjs tests/plan-actual-widget.test.mjs tests/i18n-dictionary.test.mjs`를 더한다.
- [ ] **Step 5: 실제 화면에서 본다.** 1시간 일정에서 시작해 30분 뒤 끝낸 자료로 문장이 한 번 나오는지, Tab·Enter로 열리는지, 겹친 블록에서 포커스 선이 잘리지 않는지, 320px에서 긴 제목이 넘치지 않는지 본다.
- [ ] **Step 6: Commit** `feat: 타임라인에서 계획과의 차이를 보이고 블록을 열 수 있게 한다`

### Task 8: 바텀 시트 끌어 닫기와 뒤 화면 스크롤 잠금

**Files:**
- Modify: `frontend/src/design-system/components/TbBottomSheet.vue`
- Create: `frontend/src/utils/sheetDrag.mjs`
- Modify: `frontend/src/composables/useOverlayFocus.js`, `frontend/src/styles.css`(잠금 규칙)
- Modify: `frontend/tests/tb-overlays.test.mjs`, `frontend/tests/overlay-focus.test.mjs`

**Interfaces:**
- Produces: `closesSheet(distance, height)` → `distance > Math.min(height / 4, 80)`.
- Produces: 겹침이 하나라도 열려 있으면 `<html data-overlay-open>`. `useOverlayFocus`가 켜고 끈다. 메뉴·펼침 목록만 등록하는 `registerOverlay`(`shell/backButton.js`)는 잠그지 않는다.

- [ ] **Step 1: 실패하는 시험을 쓴다.**

```js
// tb-overlays.test.mjs
test('a drag closes past a quarter of the sheet or 80px, and returns otherwise')
test('an upward drag does not move the sheet')
test('a press that starts on a head button is not a drag')
test('pointercancel returns the sheet')
test('the sheet returns when the owner keeps it open')          // 닫기를 받아도 open이 그대로면 0으로
test('a sheet that cannot be dismissed has no handle and no drag')
test('at 600px and wider there is no drag')                     // 손잡이가 보이지 않으면 끌기 없음
test('a leaving sheet takes no pointer events and slides for --dur-exit')
// overlay-focus.test.mjs
test('focus returns as soon as open turns false, before the sheet leaves')
test('lock stays until the last overlay closes, in either order')
test('a scope that ends releases the lock')
test('a document without documentElement is tolerated')
```

- [ ] **Step 2: 기존 시험을 새 동작으로 바꾼다.** `tb-overlays.test.mjs`의 "끌기 없음"·`pointer-events: none`(손잡이)·`doesNotMatch(/pointermove|touchmove|@drag/)`, 닫힌 시트의 렌더 결과. 단추(닫기·크게 보기)가 그대로 있다는 단언은 남긴다.
- [ ] **Step 3: FAIL 확인.** `node --test --test-concurrency=1 tests/tb-overlays.test.mjs tests/overlay-focus.test.mjs`
- [ ] **Step 4: 구현한다.**
  - 템플릿: `Teleport`는 늘 두고 안에 `<Transition name="tb-sheet">`와 `v-if="open"`. 여는 움직임은 지금 keyframes를 쓴다. 닫을 때는 `.tb-sheet-leave-active`에서 `--dur-exit`·`--ease-exit`로 시트가 내려가고 바탕이 옅어지며 `pointer-events: none`이다. 600 이상은 옅어지기만 한다. 동작 줄이기 규칙에 닫힘도 넣는다.
  - 끌기: 손잡이와 머리에 `pointerdown`(주 포인터만)·`pointermove`·`pointerup`·`pointercancel`과 포인터 캡처. `event.target.closest('button')`이면 시작하지 않는다. 손잡이의 `getClientRects().length`로 600 미만인지 가려 분기 값을 두 번 쓰지 않는다. 움직인 만큼은 `--tb-sheet-drag`로 넘기고 닫힘 움직임은 그 자리에서 이어진다. 두 자리에 `touch-action: none`.
  - 잠금: `activate`에서 수를 올리고 `release`에서 내린다. 0이 되면 속성을 지운다. `styles.css`: `html[data-overlay-open], html[data-overlay-open] #main-content { overflow: hidden; }`.
- [ ] **Step 5: PASS 확인.** Step 3 명령에 `tests/overlays.test.mjs tests/tb-modal-batch1.test.mjs tests/back-button.test.mjs tests/recording-shared.test.mjs`를 더한다.
- [ ] **Step 6: 실제 화면에서 본다.** 390px에서 로그인 안내 시트를 끌어 닫기·되돌아가기·단추·Esc·바탕 누르기, 시트 안 스크롤, 뒤 화면 고정과 위치 유지. 1280px에서 `TbModal`·`TbDialog`를 겹쳐 열고 닫기. 스크롤 막대가 늘 보이는 설정에서 본문이 옆으로 움직이는지 보고, 움직이면 "계획에서 정한 것" 13번대로 한다. iOS·Android는 `.agents/skills/mobile-qa/SKILL.md`를 읽고 되는 만큼 하고 나머지는 `NOT_RUN`.
- [ ] **Step 7: Commit** `feat: 바텀 시트를 끌어 닫고 겹침이 열린 동안 뒤 화면을 고정한다`

### Task 9: D-Day 표 화면 합치기

**Files:**
- Modify: `frontend/src/router/index.js`(`/events/dday` 경로, `DdayManageView` import), `frontend/src/App.vue`(`openComposer`의 `/events/dday` 조건)
- Modify: `frontend/src/views/home/DdayView.vue`, `frontend/src/views/events/DdayManageView.vue`
- Modify: `frontend/src/data/screens.js`(`EVT-004`의 `existingPath`를 `'/dday?view=table'`로), `frontend/src/features/i18n/translatedRoutes.mjs`, `frontend/src/store/navFavorites.js`(주석), `frontend/src/features/i18n/dictionary.mjs`
- Create: `frontend/tests/dday-table-view.test.mjs`
- Modify: `frontend/tests/menu-model.test.mjs`, `frontend/tests/touch-targets-imp026.test.mjs`, `frontend/tests/category-select.test.mjs`

**Interfaces:**
- `/dday?view=table`이 표, 그 밖은 카드다. `/events/dday`는 쿼리를 유지한 채 그리로 간다.
- `DdayManageView`는 `.page-tools`의 첫 칸에 기본 slot을 둔다. `DdayView`가 보기 전환을 그 자리에 넣는다.

- [ ] **Step 1: 실패하는 시험을 쓴다.**

```js
test('/events/dday goes to /dday?view=table and keeps its query')
test('view=table draws the table once: one storage note, one notice, one load state')
test('any other view value draws cards')
test('the switch is a labelled radio group and replaces the address')   // 다른 쿼리는 유지
test('the table keeps search, category filter, pin, detail, delete and new')
test('the old link and sentence are gone')
```

- [ ] **Step 2: 기존 시험을 새 동작으로 바꾼다.**
  - `menu-model.test.mjs`: "`/events/dday`는 리다이렉트하지 않는다" → 리다이렉트한다. 53행의 고정 메뉴 이름 바꾸기 단언은 그대로다.
  - `touch-targets-imp026.test.mjs`: "표로 관리" 단언 → `TbSegmented` 사용 단언. 옛 글자 목록에서도 뺀다.
  - `category-select.test.mjs`: 표 화면의 경로 인자를 `/dday?view=table`로 바꾼다.
- [ ] **Step 3: FAIL 확인.** `node --test --test-concurrency=1 tests/dday-table-view.test.mjs tests/menu-model.test.mjs tests/touch-targets-imp026.test.mjs tests/category-select.test.mjs`
- [ ] **Step 4: 구현한다.**

```js
// 옛 표 화면 주소는 D-Day 화면의 표 보기로 간다. 쿼리는 그대로 넘긴다
{ path: '/events/dday', redirect: to => ({ path: '/dday', query: { ...to.query, view: 'table' } }) },
```

  - `DdayView`: 카드 보기와 표 보기를 `v-if`로 가른다. 표 보기에서는 `DdayManageView`만 그려 저장 위치 안내·오류·목록 상태가 한 벌이다. `route.query.new` 감시는 두 보기에서 그대로 동작한다.
  - 전환: `TbSegmented`(radio), `label` "D-Day 보기", 항목 "카드"·"표". `router.replace({ path: '/dday', query })`이고 카드로 갈 때 `view`를 지운다.
  - `DdayManageView`의 "D-Day 화면과 같은 목록이에요"와 `DdayView`의 "표로 관리"를 지우고 사전에서도 뺀다. 다른 곳에서 쓰지 않는지 먼저 검색한다.
  - 새 문구: "카드"·"표"·"D-Day 보기". 사전에 이미 있으면 다시 넣지 않는다.
- [ ] **Step 5: PASS 확인.** Step 3 명령에 `tests/confirm-personal.test.mjs tests/browser-check-fixes.test.mjs tests/account-wall-clock.test.mjs tests/selection-aria-pressed-filters.test.mjs tests/critical-fixes.test.mjs tests/i18n-dictionary.test.mjs`를 더한다.
- [ ] **Step 6: 실제 화면에서 본다.** 320·390·1280px에서 두 보기의 머리 줄바꿈, 새로 고침, 상세에 갔다가 뒤로, 옛 주소, 고정 메뉴.
- [ ] **Step 7: Commit** `feat: D-Day 표 화면을 D-Day 화면의 표 보기로 합친다`

### Task 10: 문서, 전체 확인, PR

**Files:**
- Modify: `DESIGN.md`: `TbBottomSheet` 끌기 문장, 차이 문구("적어요"로 통일), `TbToast`의 5초 예외, 목적지 표와 `/events/dday` 문장, 공용 컴포넌트 수(그때 세어 쓴다), 9장의 5초·합치기 남은 일, 변경 기록
- Modify: `docs/ui-redesign/COMPONENT_SPECIFICATION.md`(6-4절, 10장, 11-1절의 자리와 5초), `docs/ui-redesign/INFORMATION_ARCHITECTURE.md`(`/events/dday`)
- Modify: `docs/dev-docs/04-메뉴기능-목록서.md`·`11-서비스-개요-및-메뉴-기능-목록서.md`(MN-21), `docs/product/screen-catalog.md`, `docs/dev-docs/07-테스트-시나리오-및-결과서.md`(다음 RUN 번호와 버전 줄), `docs/releases/backlog.md`(IMP-042의 해당 항목), `docs/design/12-decisions-and-open-issues.md`(DEC-313~317 상태)
- Modify: `docs/agent/records/<날짜>-record-timeline/`(준비 단계에서 만든 기록)

- [ ] **Step 1: 문서를 고친다.** 구현한 것과 하지 않은 것(끌어 옮기기·계획 상세 시트·64px)을 나눠 쓴다. `docs/design/figma/`의 생성 파일은 고치지 않는다.
- [ ] **Step 2: 전체 확인.** 명령·종료 코드·결과를 `verification.md`에 남긴다.

```
cd backend && ./gradlew test --console=plain
cd frontend && npm run build:web                                  # 빌드 결과를 읽는 시험이 있어 먼저 돌린다
cd frontend && node --test --test-concurrency=1 tests/*.test.mjs
cd frontend && node scripts/frontend-api-contract.mjs --check && node scripts/api-inventory.mjs --check && node scripts/audit-api-docs.mjs --check
python3 -B scripts/verify_agent_kit.py
python3 scripts/docs/verify_documentation.py
```

- [ ] **Step 3: 이 브랜치의 서버로 화면을 확인한다.** 임시 포트·임시 DB로 서버와 화면을 띄우고 아래 수용 기준 11개를 차례로 본다. 끝나면 직접 띄운 것만 끈다. 시험 자료의 제목에 개인 정보를 쓰지 않는다.
- [ ] **Step 4: 배포 순서를 PR에 적는다.** 서버를 먼저, 화면을 나중에 낸다. 되돌릴 때는 화면 먼저다. DB 변경이 없다.
- [ ] **Step 5: PR 보안 점검표를 채운다.**

| 항목 | 볼 것 |
|---|---|
| 인증 | 로그인 없이 `reopen` 401 |
| 권한·소유권 | 다른 계정 기록 404, 소유자는 토큰에서만 정한다 |
| 입력 | `version` 외 필드 400 |
| SQL | 모두 자리표시자 |
| 동시성 | Task 2의 동시 시험과 MySQL 결과 |
| 출력 | 기록 제목은 Vue 글자 바인딩으로만 그린다(`v-html` 없음) |
| 이동 | 리다이렉트는 고정된 내부 경로와 받은 쿼리만 쓴다 |
| 번들 | 사용자 번들에 관리자 API 경로가 없다 |
| 비밀값·로그 | 새 설정·새 로그 없음 |

- [ ] **Step 6: Commit** `docs: 실제 기록 되돌리기와 타임라인 보강의 결과를 기록한다`. 그다음 푸시하고 PR을 연다. 병합과 배포는 하지 않는다.

## 수용 기준과 과제

| 설계 8.4절 | 과제 | 확인 |
|---|---|---|
| 1. 5초 되돌리기, 새 항목 없음 | 2, 3, 5 | 서버·화면 시험, 실제 화면 |
| 2. 일시정지로 되돌림, 경과 같음 | 2, 3 | 서버·화면 시험 |
| 3. 키보드만으로 되돌리기, 55초 | 4, 5 | 시험, 키보드 확인 |
| 4. 기록 중 블록, 합계 불변 | 6 | 시험, 실제 화면 |
| 5. "계획보다 30분 적어요" 한 번 | 7 | 시험, 실제 화면 |
| 6. 일정·실제 블록을 Tab·Enter로 열기 | 7 | 시험, 키보드 확인 |
| 7. 390px 시트 끌어 닫기, 뒤 화면 고정 | 8 | 시험, 실제 화면(실기기는 따로 표기) |
| 8. `/events/dday` → 표 보기 | 9 | 시험, 실제 화면 |
| 9. 동작 줄이기 | 4, 6, 8 | CSS 시험, 두 설정으로 확인 |
| 10. 오프라인 확인 창, 되돌리기 없음 | 5 | 시험, 오프라인 확인 |
| 11. 쓰인 기록·뒤에 끝낸 기록은 그대로 | 1, 2 | 서버 시험, MySQL 확인 |

설계 8.2절의 깨질 시험은 Task 5(기록), Task 8(시트), Task 9(D-Day)에서, 8.3절의 새 시험은 Task 2(서버), 3·4·5(되돌리기), 6·7(타임라인·`planGaps`), 8(시트), 9(D-Day)에서 만든다.

## 남기는 것

- 5초가 화면 읽기 사용자에게 충분한지는 VoiceOver·TalkBack 실기기로 확인할 때까지 `REVIEW`다.
- 옛 iOS에서 뒤 화면 고정은 실기기로 볼 때까지 `NOT_RUN`이다.
- 되돌리기는 끝낸 기기에서만 보인다(설계 9절).
- 계획 상세 시트, 끌어 옮기기, 확대, 플래너 `ACTUAL` 항목의 블록은 뒤 묶음이 한다.
