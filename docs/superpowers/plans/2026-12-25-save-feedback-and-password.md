# 저장 실패 안내, 일정 비교, 비밀번호 변경 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 저장이 조용히 실패하거나 다른 기기의 변경을 덮는 자리를 고치고, 닉네임과 비밀번호를 화면에서 바꾸게 한다.

**Architecture:** 일정 창은 `EventListView.vue` 안에서 고친다. 옮겨 간 뒤의 실패는 앱 하나에 하나뿐인 메모리 목록(`features/records/failedSaves.mjs`)이 들고 `App.vue`가 보인다. 비밀번호는 서버가 새 토큰을 함께 돌려주고, 화면은 `session.js`의 기존 토큰 교체 경로로 받아들인다.

**Tech Stack:** Vue 3, Vite 6, `node --test`, Java 17, Spring Boot 3.5, JPA, MySQL 8.4(시험은 H2), JUnit 5.

**Spec:** `docs/superpowers/specs/2026-12-25-save-feedback-and-password-design.md`

## Global Constraints

- 새 의존성과 DB 스키마 변경은 없다. 적용된 Flyway 파일은 고치지 않는다.
- UI를 고치기 전에 루트 `DESIGN.md`를 처음부터 끝까지 읽는다. 색·간격은 토큰만 쓴다. 색만으로 성공·실패를 전하지 않는다.
- 새 화면 문구는 `tr()`로 감싸고 `src/features/i18n/dictionary.mjs`에 영어를 넣는다. 넣는 자리는 파일 끝이 아니라 비슷한 문구 옆이다. 스펙의 "안내 문구" 표를 그대로 쓴다.
- 토큰·비밀번호를 로그, 문서, 시험 출력에 남기지 않는다.
- 로그인하지 않은 시연 동작은 그대로다.
- 새 소스 파일의 첫 줄은 한 줄 한국어 설명 주석이다.
- `src/App.vue`는 다른 작업도 고친다. 이 작업의 변경은 컴포넌트 하나의 import와 태그 한 줄로 끝낸다.
- 고치지 않는 파일(다른 작업의 것): `features/attachments/saveBlob.mjs`, `store/docExport.js`, `views/share/`, `views/settings/SettingsDataView.vue`, `views/admin/AdminAuditView.vue`, `views/focus/`, `views/work/`, `views/legal/`, `features/auth/views/SignupView.vue`, `composables/useOverlayFocus.js`, `shell/`, `design-system/`, `main.js`, `vite.config.js`, `package.json`, `android/`, `ios/`, `capacitor.config.ts`.
- API를 바꾸면 `docs/api/`와 `frontend/scripts/frontend-api-contract.mjs`를 함께 고치고, `node scripts/api-inventory.mjs --check`와 `node scripts/frontend-api-contract.mjs --check`가 종료 0이어야 한다.

## Review Focus

1. 비밀번호를 바꾸는 사이 이 창이나 다른 창의 다른 요청이 옛 토큰으로 401을 받아 이 기기가 로그아웃된다 → Task 7의 `a request racing the change does not sign this device out` 시험.
2. 닉네임을 저장했더니 다른 화면에서 방금 바꾼 하루 시작 시각이 되돌아간다 → Task 8의 `nickname save keeps the latest intro and day start` 시험.
3. 계정 A의 저장 실패 안내가 남은 채 계정 B로 로그인해 B가 A의 입력을 저장한다 → Task 2의 `sign out clears failed saves` 시험.
4. 다시 저장을 두 번 눌러 할 일이 두 번 저장된다 → Task 2의 `retry runs once at a time` 시험.
5. 비밀번호에 한글이나 이모지를 섞은 긴 값에서 서버가 500을 낸다 → Task 6의 `password longer than 72 bytes is a 400` 시험.

---

### Task 1: 일정 창(나누기 뒤 저장, 없는 회차, 비교 화면)

**Files:**
- Modify: `frontend/src/views/events/EventListView.vue`, 필요하면 `frontend/src/utils/recurrence.mjs`(읽을 수 있는 반복 문구 함수), `frontend/src/features/i18n/dictionary.mjs`
- Test: 일정 창의 기존 시험 파일(`frontend/tests/` 아래에서 `EventListView`를 여는 것)

**Interfaces:**
- Consumes: `eventOccurrences(events, from, to)`, `skipDates(rule)`, `ConflictCompare`의 `rows [{ label, mine, latest, key? }]`.
- Produces: 다른 과제가 쓰는 것은 없다.

- [ ] **Step 1: 실패하는 시험을 쓴다.**
  - `split notice blocks every save`: `나누기는 저장됐지만…` 안내가 뜬 뒤 `저장하기`, `이 회차 건너뛰기`, `변경 되돌리기`가 모두 막히고 이유가 보인다. 수정 범위를 바꿔도 풀리지 않는다. 창을 닫고 다시 열면 풀린다.
  - `no notice when nothing was edited after the split`: 나누기만 하고 고친 것이 없으면 그 안내가 뜨지 않는다.
  - `missing occurrence is not saved`: 최신 일정의 반복에 그 날짜가 없으면 요청을 보내지 않고 `다른 기기에서 반복이 바뀌어 …`가 보이며 입력이 남는다.
  - `skipped occurrence is not saved`: 최신 일정이 그 날짜를 건너뛰었으면 `다른 기기에서 … 건너뛰었어요`.
  - `a 409 whose latest lacks the occurrence offers no overwrite`: 409로 받은 최신 일정에 회차가 없으면 `내 내용으로 다시 저장`을 내놓지 않는다. 저장·되돌리기·건너뛰기 셋 다.
  - `compare shows recurrence and skipped dates`: 반복 설정이나 건너뛴 날짜가 다르면 비교 표에 `반복`, `건너뛴 날짜` 줄이 사람이 읽는 말로 나온다. 같으면 나오지 않는다.
  - `use latest works when the recurrence does not fit`: 최신 반복을 화면이 다룰 수 없으면 이유가 보이고 포커스가 그 안내로 간다.
- [ ] **Step 2: 실패를 확인하고 구현한다.** 회차 확인은 함수 하나로 두고 세 곳이 함께 쓴다.
- [ ] **Step 3: 두 브라우저로 확인한다.** 같은 계정으로 같은 반복 일정을 연 채 한쪽에서 그 회차를 건너뛰고, 다른 쪽에서 `이 회차만` 저장. 반복 요일을 바꾼 뒤 같은 일. 390·1280, 키보드만으로.
- [ ] **Step 4: Commit** `fix: 다른 기기가 없앤 회차를 되살리지 않고 비교 화면에 반복과 건너뛴 날짜를 보여 준다`

### Task 2: 옮긴 뒤의 저장 실패 안내

**Files:**
- Create: `frontend/src/features/records/failedSaves.mjs`, `frontend/src/components/FailedSaves.vue`
- Modify: `frontend/src/App.vue`(import 한 줄, 태그 한 줄), `views/tasks/TaskDetailView.vue`, `views/home/DdayDetailView.vue`, `views/events/EventListView.vue`, `views/memo/MemoInboxView.vue`
- Test: `frontend/tests/failed-saves.test.mjs`(새 파일), 네 화면의 기존 시험

**Interfaces:**
- Consumes: `session.userId`, `saveFailureMessage`(`features/records/saveState.mjs`).
- Produces:
  - `failedSaves`: 반응형 배열 `[{ key, name, reason: 'failed' | 'conflict' | 'unknown', busy }]`.
  - `reportFailedSave({ key, name, error, retry, open }): void` — 같은 `key`면 바꿔 넣는다. `retry(): Promise`는 남긴 입력으로 다시 저장하고, `open()`은 그 기록의 화면을 남긴 입력과 함께 연다.
  - `retryFailedSave(key)`, `dismissFailedSave(key)`.

- [ ] **Step 1: 실패하는 시험을 쓴다.**
  - `a save that fails after moving on is announced`: 할 일 A를 저장하는 중에 B로 옮기고 A가 500이면 상단에 A의 이름이 든 안내가 뜬다. B의 창에는 아무것도 나오지 않는다. D-Day와 일정도 같다.
  - `a save that succeeds after moving on is silent`.
  - `retry sends the kept input once`: `다시 저장`은 A에 쓴 내용을 보내고, 되면 안내가 사라진다. `retry runs once at a time`: 기다리는 동안 다시 눌러도 요청은 하나다.
  - `conflict opens the compare screen`: 409면 단추가 `비교하기`이고, A의 화면이 내 입력과 최신 값의 비교와 함께 열린다. 덮어쓰지 않는다.
  - `timeout says unknown`: 시간 초과면 `저장됐는지 알 수 없어요`이고 `확인하기`는 A를 다시 읽어 보여 준다.
  - `several failures stay side by side`: 두 기록이 실패하면 둘 다 남고, 화면을 옮겨도 닫을 때까지 남는다.
  - `sign out clears failed saves`: 로그아웃하거나 다른 계정이 되면 비운다. 늦게 온 앞 계정의 실패도 넣지 않는다.
  - `failure text is inside the window`: 할 일·메모·D-Day의 창에서 저장이 실패하면 문구가 창 안의 보이는 자리에 있다(IMP-072 (14)). 390 폭에서 저장 단추를 누른 뒤 스크롤하지 않고 보인다.
- [ ] **Step 2: 실패를 확인하고 구현한다.** 안내는 `role="alert"`이고 포커스를 뺏지 않는다. 입력은 `localStorage`·`sessionStorage`에 쓰지 않는다. 메모 창이 저장 중 잠겨 옮겨 갈 수 없으면 상단 안내는 붙이지 않고 보고서에 적는다.
- [ ] **Step 3: 브라우저로 확인한다.** 390·1280, 키보드 포커스, 다크.
- [ ] **Step 4: Commit** `fix: 저장하는 중에 다른 기록으로 옮겨도 저장하지 못한 것을 알리고 다시 저장하게 한다`

### Task 3: 409 뒤의 삭제

**Files:**
- Modify: `frontend/src/views/admin/AdminNoticesView.vue`, `views/admin/AdminContentView.vue`, `components/worklog/logEditor.mjs`
- Test: 각 화면·모듈의 기존 시험

- [ ] **Step 1: 실패하는 시험을 쓴다.**
  - `delete after a conflict uses what the admin has seen`: 삭제가 409면 목록을 새로 불러오고, 최신 내용을 보인 뒤 다시 확인을 받아야 최신 버전으로 지운다. 자동으로 다시 지우지 않는다.
  - `delete after a conflict that is already gone`: 최신 목록에 없으면 이미 지워졌다고 알린다.
  - `worklog delete with unsaved input`: 저장하지 않은 입력이 있을 때의 삭제 확인 창이 그 사실을 말한다.
- [ ] **Step 2: 실패를 확인하고 구현한다.**
- [ ] **Step 3: Commit** `fix: 다른 곳에서 먼저 고친 공지와 콘텐츠를 다시 확인한 뒤에 지운다`

### Task 4: 동시 가입

**Files:**
- Modify: `backend/src/main/java/kr/timebar/diary/auth/AuthService.java`
- Test: `backend/src/test/java/kr/timebar/diary/auth/`

- [ ] **Step 1: 실패하는 시험을 쓴다.** `concurrent signups with one email`: 두 스레드가 같은 이메일로 동시에 가입하면 하나는 201, 하나는 409 `DUPLICATE_EMAIL`이고 계정은 하나다. `other constraint failures are not called duplicate email`: 이메일 유일 키가 아닌 위반은 바꾸지 않는다.
- [ ] **Step 2: 실패를 확인하고 구현한다.**
- [ ] **Step 3: 실제 MySQL로 확인한다.** 격리 개발 DB에 붙인 서버에 같은 이메일로 20번 동시에 보내 201이 하나, 409가 열아홉, 500이 없다.
- [ ] **Step 4: Commit** `fix: 같은 이메일로 동시에 가입하면 500 대신 409로 답한다`

### Task 5: 모든 기기에서 로그아웃의 늦은 답

**Files:**
- Modify: `frontend/src/features/auth/logoutEverywhere.js`
- Test: `frontend/tests/sign-out-everywhere.test.mjs`

- [ ] **Step 1: 실패하는 시험을 쓴다.** `a late answer after signing in again keeps the new memo`: 요청을 보낸 뒤 다시 로그인해 메모를 쓰고, 그다음 늦은 성공 답이 오면 메모와 새 로그인이 그대로다. 같은 계정으로 다시 로그인한 경우와 다른 계정인 경우 둘 다.
- [ ] **Step 2: 실패를 확인하고 구현한다.** 다시 로그인한 적이 있는지를 요청마다 기억한다.
- [ ] **Step 3: Commit** `fix: 늦게 온 로그아웃 답이 다시 로그인한 뒤에 쓴 메모를 지우지 않게 한다`

### Task 6: 비밀번호 변경이 이 기기의 새 토큰을 돌려준다(서버)

**Files:**
- Modify: `backend/src/main/java/kr/timebar/diary/operations/SettingsService.java`, `contract/UserProfileController.java`, `auth/AuthService.java`(refresh 토큰 저장을 함께 쓰는 데 필요한 만큼), 필요하면 `auth/PasswordPolicy.java`
- Modify: `frontend/scripts/frontend-api-contract.mjs`, `docs/api/`(생성 스크립트로)
- Test: `backend/src/test/java/kr/timebar/diary/auth/LoginSessionHttpTest.java`와 관련 시험

**Interfaces:**
- Produces: `PUT /api/user/password` 200의 `data`는 `{ accessToken, refreshToken }`(`TokenPairResponse`). 기기 쿠키는 지금처럼 새로 준다. 오류 응답은 그대로다.

- [ ] **Step 1: 실패하는 시험을 쓴다.**
  - `the changing device keeps working`: 돌려받은 access 토큰으로 `/api/user/profile`이 200, refresh 토큰으로 갱신이 200.
  - `other devices are signed out`: 다른 기기의 access 토큰은 401, refresh 토큰은 거절된다. 바꾸기 전 이 기기의 토큰도 거절된다.
  - `the old password no longer signs in`, `the new password signs in`.
  - `a wrong current password changes nothing`: 400이고 토큰이 없으며 기존 로그인이 유지된다.
  - `password longer than 72 bytes is a 400`: 한글이 섞여 72자 이하지만 72바이트가 넘으면 500이 아니라 400이고, 가입도 같다.
  - `change and refresh at the same time`: 같은 계정의 갱신과 변경이 겹쳐도 500이 없고, 끝난 뒤 살아 있는 토큰은 변경이 준 것뿐이다.
- [ ] **Step 2: 실패를 확인하고 구현한다.** 한 트랜잭션에서 비밀번호 변경 → 모두 폐기 → 새 가족 발급 순서로 한다.
- [ ] **Step 3: API 문서와 계약을 만든다.** 두 `--check`가 종료 0.
- [ ] **Step 4: Commit** `feat: 비밀번호를 바꾸면 이 기기의 새 토큰을 돌려준다`

### Task 7: 비밀번호 변경이 이 기기를 유지한다(화면 쪽 세션)

**Files:**
- Modify: `frontend/src/features/auth/session.js`
- Create: `frontend/src/features/auth/passwordChange.mjs`
- Test: `frontend/tests/password-change.test.mjs`(새 파일)와 세션의 기존 시험

**Interfaces:**
- Consumes: Task 6의 응답, `session.js`의 `renew`, `announce`, `refresh`, `withTimeout`.
- Produces:
  - `passwordProblem(value): string` — 규칙에 맞으면 `''`, 아니면 스펙의 규칙 문구. 72바이트 규칙도 서버와 같다.
  - `changePassword({ currentPassword, newPassword }): Promise<{ status: 'changed' | 'unknown' }>` — 서버가 거절하면 그 오류를 던진다.

- [ ] **Step 1: 실패하는 시험을 쓴다.**
  - `new tokens replace the old ones`: 저장된 토큰이 새것이고 `session.userId`가 그대로다. 앱이면 보안 저장소에도 새것이 쓰인다.
  - `other windows follow`: 같은 브라우저의 다른 창이 옛 토큰을 들고 있으면 새 토큰을 받는다.
  - `a request racing the change does not sign this device out`: 변경을 기다리는 동안 다른 요청이 401을 받고 갱신도 거절돼도 세션이 끝나지 않고, 변경이 끝나면 새 토큰으로 다시 보낸다. 변경이 거절되거나 답이 없으면 갱신 결과를 그대로 따른다.
  - `the change itself can refresh first`: access 토큰이 만료된 채로 바꾸면 한 번 갱신하고 이어 간다. 서로 기다리다 멈추지 않는다.
  - `no answer is unknown`: 시간 초과나 연결 끊김이면 `{ status: 'unknown' }`. 뒤늦게 성공 답이 오면 새 토큰을 받아들인다. 그사이 로그아웃했거나 계정이 바뀌었으면 버린다.
  - `nothing sensitive is logged`: `console`에 토큰·비밀번호가 남지 않는다.
- [ ] **Step 2: 실패를 확인하고 구현한다.**
- [ ] **Step 3: Commit** `feat: 비밀번호를 바꿔도 이 기기와 같은 브라우저의 다른 창은 로그인된 채로 둔다`

### Task 8: 프로필 화면

**Files:**
- Modify: `frontend/src/views/settings/SettingsProfileView.vue`, `frontend/src/features/records/dayBoundary.mjs`, `frontend/src/features/i18n/dictionary.mjs`
- Test: 프로필 화면과 `dayBoundary`의 기존 시험

**Interfaces:**
- Consumes: `passwordProblem`, `changePassword`(Task 7), `dayBoundary.mjs`의 `state.profile`, `load()`, `save(values)`, `profileBody(profile, values)`.
- Produces: `save({ nickname })`도 받는 `dayBoundary`. 저장 직전에 프로필을 다시 읽어 바꾸지 않은 값을 최신 값으로 보낸다.

- [ ] **Step 1: 실패하는 시험을 쓴다.**
  - `signed out keeps the sample`: 로그인 전 화면은 지금과 같다.
  - `signed in shows the account`: 실제 이메일(고칠 수 없음)과 닉네임. 불러오는 중과 실패(다시 불러오기)가 있다.
  - `nickname save keeps the latest intro and day start`: 다른 화면이 하루 시작 시각을 바꾼 뒤 닉네임을 저장해도 소개·하루 시작·시간대가 최신 값으로 간다.
  - `nickname save updates the header`: `session.nickname`이 바뀌고 앱을 새로 고쳐도 유지된다.
  - `photo is coming soon`: 사진 단추는 막혀 있고 `준비 중`이 보인다.
  - `password form follows the server rules`: 규칙에 안 맞거나 두 칸이 다르면 요청을 보내지 않고 그 칸 아래에 이유가 보인다.
  - `wrong current password stays in the form`: 400의 이유가 현재 비밀번호 칸 아래에 보이고 새 비밀번호 입력은 남는다. 403(잠김)도 이유가 보인다.
  - `success clears the three fields`, `unknown never says changed or not changed`: 스펙의 문구 그대로.
  - `enter submits once`: 기다리는 동안 다시 눌러도 요청은 하나다.
- [ ] **Step 2: 실패를 확인하고 구현한다.** 비밀번호 칸에는 `autocomplete="current-password"`·`new-password`를 단다.
- [ ] **Step 3: 브라우저로 확인한다.** 390·1280, 키보드, 다크·고대비. 두 브라우저: 한쪽에서 바꾸면 그쪽은 유지, 같은 브라우저의 다른 창도 유지, 다른 브라우저는 로그아웃, 옛 비밀번호 거절.
- [ ] **Step 4: Commit** `feat: 프로필에서 닉네임과 비밀번호를 바꾸게 한다`

### Task 9: 마지막 확인과 기록

**Files:**
- Modify: `docs/dev-docs/07-테스트-시나리오-및-결과서.md`(RUN-340), `docs/design/12-decisions-and-open-issues.md`(DEC-174~177), `docs/dev-docs/10-개발-우선순위-통합표.md`, `docs/dev-docs/README.md`, `docs/releases/backlog.md`(IMP-072·IMP-073 갱신, IMP-076 새 항목), 작업 기록 4개

- [ ] **Step 1:** 앱 하나(조정자가 정한 기기)에서 비밀번호를 바꾸고, 앱을 껐다 켜도 로그인이 유지되는지 본다.
- [ ] **Step 2:** 기록을 쓴다. 웹·앱 결과를 따로 적고, 실행하지 않은 것은 `NOT_RUN`이다. 증빙 없는 PASS는 쓰지 않는다.
- [ ] **Step 3:** `python3 scripts/docs/verify_documentation.py`, `python3 -B scripts/verify_agent_kit.py` 둘 다 종료 0.
- [ ] **Step 4: Commit** `docs: 저장 실패 안내와 비밀번호 변경의 결과와 결정을 기록한다(RUN-340)`
