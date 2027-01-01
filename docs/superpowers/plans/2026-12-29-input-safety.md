# 입력 보호 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 반복 일정 나누기는 전부 반영되거나 아무것도 바뀌지 않고, 프로필은 바꾼 값만 저장하며, 로그인이 만료될 때 적던 글은 같은 계정으로 다시 로그인하면 채워진다.

**Architecture:** 나누기는 서버 요청 하나(`POST /api/schedules/{id}/split`)가 한 트랜잭션으로 처리한다. 프로필은 바꾼 값과 기준값을 보내(`PATCH /api/user/profile`) 계정 행을 잠근 뒤 항목별로 비교한다. 보관은 `features/auth/keptDrafts.mjs` 한 곳이 맡고, 화면은 `useKeptDraft` 도우미 하나로 등록한다. 세션은 만료·로그인·로그아웃의 네 자리에서만 보관 모듈을 부른다.

**Tech Stack:** Java 17·Spring Boot 4.2.1·JdbcTemplate(`FeatureStore`), Vue 3·Vite 6·JavaScript, `node --test`, JUnit 5·H2.

**Spec:** [입력 보호 설계](../specs/2026-12-29-input-safety-design.md) (DEC-338~343). 이 계획은 설계를 바꾸지 않는다. 코드에 맞춘 부분은 '계획에서 정한 것'에 적었다.

`FE`는 `frontend/src`, `BE`는 `backend/src/main/java/kr/timebar/diary`, `BT`는 `backend/src/test/java/kr/timebar/diary`다.

## Global Constraints

- 작업 폴더는 브랜치 `feat/input-safety`의 워크트리 `vue-timeflow-wt-input-safety` 하나다. 모든 셸 명령은 `set -e; cd "<이 워크트리의 절대 경로>"`로 시작한다. 원본 폴더와 다른 워크트리에는 쓰지도, 지우지도, 실행하지도 않는다.
- **마이그레이션 없음.** 새 표·열을 만들지 않는다. 설계가 잡아 둔 V32는 쓰지 않으므로 번호를 차지하지 않는다. 있는 일정 기록(`feature_record`)과 `idempotency_key`만 쓴다.
- 새 의존성 없음. 기존 일정 API와 `PUT /api/user/profile`의 요청·응답은 그대로다(배포된 앱이 쓴다).
- 저장소는 공개다. 코드 주석·문서·커밋·PR에는 목표 동작만 적고, 지금 코드의 약점이나 재현 방법은 적지 않는다.
- 관리자 API 코드는 사용자 앱 번들에 넣지 않는다. `views/admin/*`, `features/admin/*`에는 보관 대상을 등록하지 않는다. 관리자 사이트(`route.meta.adminSite`)에는 보관 안내·단추를 보이지 않는다.
- 보관분에는 비밀번호·인증 코드·토큰·전화번호·이메일·파일을 담지 않는다. 담는 칸은 `KEPT_FIELDS` 허용 목록 하나로 정한다. 보관 내용은 로그·오류 메시지·서버 요청에 넣지 않는다.
- 캔버스(`views/planner/ProjectCanvasView`, `store/canvas.js`)는 DEC-103 그대로 두고 고치지 않는다.
- **보관 규칙(DEC-343):** 1시간(3,600,000ms), 계정 합계 200,000자(넘는 항목은 통째로 뺀다), 웹은 `sessionStorage` 키 `timeflow.kept.v1`, 앱·데스크톱은 메모리만.
- 자동 저장은 하지 않는다. 채운 내용은 언제나 저장 전 상태다.
- UI를 고치기 전에 루트 `DESIGN.md`를 처음부터 끝까지 읽는다. 토스트를 쓰지 않고 `callout` 줄과 화면 안 안내를 쓴다. 색·간격은 토큰만, 새 hex·radius·shadow 없음. 단추 높이는 `--hit-min`, 390·320px에서 문장은 줄바꿈하고 단추는 아래로 쌓는다.
- 새 문구는 설계 6.2·6.5의 표에 있는 것만 쓴다. 셸 문구(`App.vue`의 `t()`)는 `FE/features/i18n/messages.mjs`, 화면 문구(`tr()`)는 `FE/features/i18n/dictionary.mjs`의 비슷한 문구 옆에 넣는다. 쓰는 곳이 없어진 문구는 사전에서 지운다.
- 새 소스 파일의 첫 줄은 한 줄 한국어 설명 주석이다.
- 시험 명령
  - 백엔드(`backend`): `./gradlew test --tests '<클래스>' --console=plain`, 전체는 `./gradlew test --console=plain`
  - 프런트엔드(`frontend`): `node --test --test-concurrency=1 tests/<파일>.test.mjs`, 전체는 `node --test --test-concurrency=1 tests/*.test.mjs`
  - API 계약(`frontend`): `node scripts/frontend-api-contract.mjs`로 만들고 `node scripts/frontend-api-contract.mjs --check`, `npm run docs:api`
- 과제마다 시험을 먼저 쓰고, 실패를 확인하고, 구현하고, 통과를 확인한 뒤 커밋한다. 실행하지 못한 확인은 `NOT_RUN`과 까닭을 적는다.
- 커밋 메시지 끝에는 `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`을 단다. 병합과 배포는 하지 않는다.

## 계획에서 정한 것(설계에 없거나 코드에 맞춘 값)

1. **서버 날짜 검사:** `date`는 `RecurrenceRule.plannedDates`에 있는 날이고 그보다 앞선 회차가 하나 이상 있어야 한다. 화면의 `splitRecurrence`와 같은 계산이라 쉬는 날(skip)로 정한 회차도 API는 받는다(화면은 그 회차를 열지 못한다). 앞선 회차는 원본 시작일부터 `min(date 전날, 시작일 + 100주)`까지만 센다. 매일·매월·매년 반복은 시작일이 첫 회차이고, 매주 반복의 첫 회차는 시작일에서 99주와 며칠 안에 나오기 때문이다.
2. **나누는 날짜가 달라졌거나 편집 창을 닫았다 다시 연 뒤에 저장한 경우(DEC-435, 추천안 적용, 사용자 확인 전):** 처음 요청을 다시 보내지 않고 잊은 뒤, 지금 입력을 새 키로 보낸다. 처음 요청이 반영돼 있었다면 원본 `version`이 달라 409가 되고 비교 화면으로 간다. 같은 날짜로 창을 연 채 내용만 바꿨으면 설계대로 처음 키를 먼저 보내고 뒷부분을 `PUT`으로 맞춘다. 받은 뒷부분의 `version`이 1이 아니고 이 창이 보낸 `PUT`의 결과도 아니면 `PUT`하지 않고 비교 화면으로 간다.
3. **처음 요청을 다시 보내 409를 받은 경우:** 지금 창의 기준 `version`이 처음 본문의 `version`과 같으면 비교 화면을 보인다. 이미 비교 화면에서 최신 기준을 골랐으면(다르면) 처음 요청을 잊고 새 키로 지금 입력을 보낸다.
4. **같은 키의 답에서 `tail`이 `null`인 경우:** 입력이 처음과 같으면 저장된 것으로 끝내고 목록을 다시 읽는다. 입력을 고쳤으면 입력을 남기고 저장 실패로 알린다.
5. **"처음 키·본문 먼저"는 도우미 하나로 만든다**(`FE/features/records/resend.mjs`). 나누기와 6.4-9의 생성이 함께 쓴다. 일정 템플릿의 `applyTemplate`은 규칙이 조금 달라 고치지 않는다.
6. **보관 모듈은 두 파일이다.** `FE/features/auth/keptDrafts.mjs`는 `session.js`가 부르므로 `session.js`·`store/locale`·라우터를 import하지 않는다. 화면용 도우미는 `FE/features/records/useKeptDraft.mjs`에 둔다. 설계의 '도우미 하나' 규칙은 그대로다.
7. **채움 안내는 공용 컴포넌트 하나**(`FE/components/KeptNotice.vue`)로 보인다. 화면마다 따로 만들지 않는다.
8. **늦게 성공한 요청:** 멱등 키로 보낸 생성과 나누기는 `recordClient`가 답을 받은 바로 그 자리(계정이 바뀐 답을 버리는 단계보다 앞)에서 `settleKept(키, 보낸 시각)`을 부른다. 요청을 보낸 **뒤에** 보관됐고 보관한 입력이 보낸 본문과 같을 때(`edited: false`)만 보관분을 지운다. 보낸 뒤 고친 글이 있으면 남기고, 뒷 저장(`amend`)까지 성공해 `finish('saved')`가 올 때 지운다. 키가 없는 생성은 화면의 `begin()`이 준 `finish('saved')`가 지운다.
9. **401로 거절된 요청:** 그 요청은 반영되지 않았다. 그래도 같은 키(키가 없으면 같은 입력)의 결과를 모른 적이 있으면(`unsure`) `sent`와 '이미 저장됐을 수 있어요' 표시를 그대로 둔다. 한 번도 없을 때만 `finish('refused')`가 둘을 지운다.
10. **로그인하지 않은 상태의 저장은 보관분을 지우지 않는다.** `begin()`이 요청을 시작할 때의 계정을 기억하고, 그 계정과 보관분의 계정이 같을 때만 지운다.
11. **안내는 한 줄이다**(`DESIGN.md` App shell '한 번에 하나만'). 여러 가지가 겹치면 한 `callout` 안에 잃은 것부터 적는다: `boardLost` → `draftLost` → 보관하지 못함 → 다른 계정의 것이라 지움 → 기한 지남 → 만료 안내. 보관한 것이 있으면 만료 안내의 문장을 보관 문구(웹 또는 앱·데스크톱)로 바꾼다.
12. **대상 화면의 수정은 모두 `version`이나 기준값을 쓴다**(2026-12-29 확인). `version` 없는 수정이 새로 생기면 설계 6.4-5의 '둘 다 보이고 고르기'를 따르고, 그때 이 계획에 적는다.
13. 연결이 끊겨 보내기 대기열로 넘어간 할 일·메모는 대기열이 맡으므로 저장된 것으로 보고 보관분을 지운다.
14. 개인정보처리방침의 '이용자의 기기에 저장하는 정보'와 `docs/policy/personal-data-inventory.md`에 새 보관을 더한다(설계의 파일 표에 없던 것). 판 번호는 다른 설계와 같은 규칙을 따른다: 배포일이 v2.6 시행일(2027-01-01) 전이고 v2.6에 동의한 운영 계정이 없으면 v2.6 본문에 넣고 `LegalEdition.java`는 그대로 둔다. 그 밖에는 새 판 번호와 시행일을 사용자가 정한다.
15. 설계의 '앞 설계에서 고칠 문장'은 `people-connect`·`photo-trash` 문서에 이미 반영돼 있다. 이 묶음에서 고치지 않는다.
16. 참석자 초대 이어받기와 `split_from`은 사람 연결(V26)을 구현할 때 split API에 더한다. 이 묶음은 넣지 않는다.
17. `선배의 하루` 작성 화면과 `views/field/FieldView`는 아직 없다(N/A). 만드는 묶음이 `KEPT_FIELDS`와 등록을 함께 넣는다.

## Review Focus

1. 뒷부분 일정이 검증에 걸리거나 두 요청이 겹쳐도 원본과 일정 수가 그대로인가 → Task 1.
2. 응답을 잃은 뒤 여러 번 누르거나 입력을 고쳐 눌러도 뒷부분이 하나인가 → Task 3.
3. 한 기기의 닉네임과 다른 기기의 시간대가 둘 다 남는가 → Task 2·4.
4. 다른 계정으로 로그인하는 순간, 화면이 앞 계정의 글을 한 번도 받지 않는가 → Task 5.
5. 로그인이 이미 끝난 창이 다른 창의 로그아웃 알림을 받아 보관분을 지우는가 → Task 5.
6. 어떤 화면도 허용 목록 밖의 칸을 담지 않는가 → Task 5·16.
7. 로그인한 뒤 화면이 다시 만들어지지 않은 경우에도 채워지는가 → Task 5·6.

---

### Task 1: 서버 — 반복 일정 나누기 API

**Files:**
- Modify: `BE/records/ScheduleController.java`, `BE/records/RecordLinks.java`
- Modify: `frontend/scripts/frontend-api-contract.mjs`, `docs/api/current-api-inventory.md`, `docs/api/frontend-backend-2026-10-10/`(생성 결과)
- Test: `BT/records/ScheduleSplitTest.java`(새 파일)

**Interfaces:**
- Consumes: `FeatureStore.lockIfPresent·optional·create·replace·payload`, `IdempotencyKeys.create`, `RecurrenceRule.plannedDates`, `FeatureInput.validate`
- Produces: `POST /api/schedules/{id}/split`, 머리글 `Idempotency-Key`(선택), 본문 `{ version, date, tail }`, 응답 201 `{ original, tail }`(지워진 쪽은 `null`). `RecordLinks.splitSchedule(String owner, String key, String id, Map<String,Object> body)`

처리 순서(한 트랜잭션, 순서를 바꾸지 않는다)

1. 본문 모양 검사(`version`·`date`·`tail` 말고는 400).
2. `store.lockIfPresent(owner, SCHEDULE, id)`가 트랜잭션의 첫 문장이다. 그 앞에 일반 읽기를 두지 않는다.
3. `idempotency.create(owner, key, 요청, 만들기, 결과 → tail의 id, 다시 읽기)`. 해시에 넣는 요청은 `{ id, version, date, tail }`이다.
4. 만들기 안에서: 원본 없음 404 → `version` 다름 409 → 반복이 아니거나 첫 회차 뒤의 실제 회차가 아니면 400 → `tail`을 일정 생성과 같은 `FeatureInput.validate(SCHEDULE, …)`로 검사 → 원본 반복을 `endMode: until`, `until: date 전날`, 예외는 `date`보다 앞선 것만으로 바꿔 `store.replace` → `store.create`.
5. 다시 읽기: 원본과 뒷부분을 `store.optional`로 읽는다. 없는 쪽은 `null`이고 404를 던지지 않는다.

- [ ] **Step 1: 실패하는 시험을 쓴다.**

```java
@Test void splitsIntoTwoEventsAtOnce()              // 원본은 전날까지, 뒷부분은 보낸 값. 일정 수 +1, 원본 version +1
@Test void rejectsFirstOccurrenceNonOccurrenceAndPlainEvents() // 첫 회차, 회차 아닌 날, 반복 없음 → 400, 일정 그대로
@Test void acceptsTheSecondOccurrenceOfEveryFrequency() // daily·weekly(간격 99, 시작일이 요일 밖)·monthly(31일)·yearly(2/29)
@Test void rejectsSomeoneElsesEvent()               // 404, 상대 일정 그대로
@Test void rejectsAnOldVersion()                    // 409, 일정 수·원본 그대로
@Test void invalidTailLeavesTheOriginalUntouched()  // 종료가 시작보다 빠름 → 400, 원본 version·반복 그대로
@Test void sameKeyReturnsTheFirstResult()           // 원본 version이 올라간 뒤에도 같은 두 일정, 일정 수 그대로
@Test void sameKeyWithOtherContentIsRejected()      // tail 제목·date·경로 id를 바꿈 → 409
@Test void sameKeyAfterDeletesReturnsNulls()        // 뒷부분만, 원본만, 둘 다 지운 뒤 → 201과 null
@Test void withoutKeyAMissingEventIs404()
@Test void splitCopiesCountEndAndExceptionsLikeTheScreen() // 횟수 종료, 앞뒤의 skip·override. frontend/tests/occurrence-edit의 기대값과 같은 예
@Test void concurrentSplitsMakeOneTail()            // RepeatableReadDataSource. 같은 키 둘 → 같은 결과, 다른 키 둘 → 하나는 409. 일정 수 +1
```

- [ ] **Step 2: 실패를 확인한다.** `./gradlew test --tests 'kr.timebar.diary.records.ScheduleSplitTest' --console=plain` → FAIL
- [ ] **Step 3: 구현한다.** 컨트롤러는 경로·머리글·본문만 넘긴다. 매핑은 한 줄 문자열로 쓴다(API 목록 생성기가 읽는다).
- [ ] **Step 4: 통과를 확인한다.** 위 시험과 `RecordLinkTest`·`IdempotencyHttpTest`·`RecurrenceExceptionTest`, 이어서 전체 `./gradlew test`
- [ ] **Step 5: 격리 MySQL 8.4(`infra/chat/compose.yml`)에서** 나누기 한 번, 같은 키 재전송, 동시 두 요청을 보내 상태 코드와 일정 수를 적는다. 돌리지 못하면 `NOT_RUN`
- [ ] **Step 6: API 계약을 만든다.** 요청·응답 스키마(응답 두 칸은 `null` 허용)와 설명을 더하고 생성·`--check`·`npm run docs:api`
- [ ] **Step 7: Commit** `feat(backend): 반복 일정을 한 요청으로 나누는 API를 추가`

### Task 2: 서버 — 바꾼 값만 저장하는 프로필 API

**Files:**
- Modify: `BE/contract/UserProfileController.java`, `BE/operations/SettingsService.java`
- Modify: `frontend/scripts/frontend-api-contract.mjs`, `docs/api/current-api-inventory.md`, `docs/api/frontend-backend-2026-10-10/`
- Test: `BT/operations/ProfileChangeTest.java`(새 파일)

**Interfaces:**
- Produces: `PATCH /api/user/profile` 본문 `{ changes, base }`, 응답은 `GET /api/user/profile`과 같다. `SettingsService.changeProfile(String user, Map<String,Object> body)`

규칙

- 받는 키는 `nickname`·`timeZone`·`dayStartHour`. `changes`가 비었거나, `changes`의 키가 `base`에 없거나, 값이 `null`이거나 형식이 다르면 400이다.
- 계정 행을 먼저 잠그고(`locked`) 그 뒤에 읽는다. 비교하는 지금 값은 `GET`이 돌려주는 값과 같다. 저장값이 없는 `dayStartHour`는 0, `nickname`은 앞뒤 공백을 뺀 값으로 비교한다.
- 항목마다 지금 값 = 새 값이면 통과, 지금 값 = 기준값이면 적용, 그 밖이면 전체 409. **모든 항목을 비교한 뒤에** 적용할 항목만 `PUT`과 같은 규칙(80자, `BlockedWords`, IANA 시간대, 0~`DayPolicy.MAX_START_HOUR`)으로 검사하고 저장한다. 규칙은 `PUT`과 함께 쓰는 메서드로 꺼낸다.
- 설정 기록 `profile`은 `dayStartHour`가 바뀔 때만 쓴다. 저장된 값을 복사해 그 칸만 바꾼다(`intro` 등 다른 값 유지).

- [ ] **Step 1: 실패하는 시험을 쓴다.**

```java
@Test void differentFieldsFromTwoDevicesBothRemain()   // A: nickname, B: timeZone. B의 기준값에 옛 닉네임이 없어도 통과
@Test void sameFieldChangedElsewhereIs409AndNothingChanges() // 두 항목 중 하나만 어긋나도 둘 다 그대로
@Test void alreadyTheSameValuePasses()                  // 기준값이 달라도 새 값과 같으면 200
@Test void missingDayStartHourComparesAsZero()
@Test void onlyChangedFieldsAreChecked()                // 금지어·81자 닉네임·없는 시간대·7시는 400, 바뀌지 않는 항목은 검사하지 않음
@Test void keepsIntroAndOtherStoredValues()
@Test void rejectsUnknownMissingAndNullKeys()           // email, base에 없는 키, null, 빈 changes → 400
@Test void putStillWorks()                              // 옛 PUT의 응답·저장 그대로
```

- [ ] **Step 2:** `./gradlew test --tests 'kr.timebar.diary.operations.ProfileChangeTest' --console=plain` → FAIL
- [ ] **Step 3:** 구현한다.
- [ ] **Step 4:** 위 시험, `ProfileModeRemovedTest`·`AccountRowConcurrencyTest`, 전체 `./gradlew test` → PASS
- [ ] **Step 5:** API 계약 생성·`--check`·`npm run docs:api`
- [ ] **Step 6: Commit** `feat(backend): 프로필에서 바꾼 값만 비교해 저장하는 PATCH를 추가`

### Task 3: 화면 — 일정 나누기를 한 요청으로

**Files:**
- Create: `FE/features/records/resend.mjs`
- Modify: `FE/features/records/recordClient.mjs`, `useRecordCollection.mjs`, `syncedCollection.mjs`, `scheduleStore.mjs`, `failedSaves.mjs`
- Modify: `FE/views/events/EventListView.vue`, `FE/features/i18n/dictionary.mjs`
- Test: `frontend/tests/resend.test.mjs`(새 파일), `schedule-store.test.mjs`, `conflict-save-delete.test.mjs`, `failed-saves.test.mjs`, `imp065-timeout-wording.test.mjs`, `occurrence-edit.test.mjs`

**Interfaces:**
- Consumes: Task 1의 API
- Produces:

```js
// resend.mjs — 결과를 모르는 생성의 키·본문을 자리(slot)별로 기억하고, 다음 저장 때 그것부터 다시 보낸다
createResender(toBody, { newKey = uuid }) → {   // toBody는 저장소의 것(store.toBody). 화면 값과 서버 기록을 같은 요청 본문 모양으로 바꿔 견준다
  run(slot, body, { send, amend, forget, fresh, record }), // send(body, key) → 결과, amend(결과, body) → 고친 결과
                        // fresh(처음 본문, 지금 본문)가 참이면 처음 것을 다시 보내지 않고 새 키로 지금 본문을 보낸다
                        // record(결과, 지금 본문)는 결과에서 만든 기록을 꺼낸다(기본은 결과 그대로). 만든 뒤 다른 곳에서 바뀐 기록이면 amend하지 않고 잊은 뒤 changed를 단 실패를 던진다
  pending(slot, body),  // { key, body, edited, unsure, tried } | null. 보관(Task 5)의 sent로 쓴다. 보내는 중에도 돌려준다
                        // edited: 지금 본문(body)이 보낸 본문과 다름, unsure: 이 키의 결과를 모른 적이 있음, tried: 반영됐을 수 있는 amend의 본문들
  restore(slot, sent),  // 보관했던 것을 되돌린다
  clear(slot),
}
// scheduleStore
split(record, head, tailFields, date) → { original, tail }   // 로그아웃 상태는 지금처럼 이 브라우저 목록에서 나눈다
pendingSplit(id, body) / restoreSplit(id, sent)
forgetSplit(id)         // 편집 창을 새로 열 때 부른다. 보관한 것을 채울 때는 창을 연 뒤에 restoreSplit을 부른다
```

동작

- `run`: 기억한 것이 없으면 새 키와 본문을 **보내기 전에** 자리에 적고 `send`한다. 성공하거나 확실히 거절되면(4xx) 지우고, 결과를 모르면(시간 초과·끊김·5xx) `unsure`로 남긴다. `unsure`인 것이 있으면 처음 키·본문을 먼저 보낸다. 성공했고 본문이 같으면 끝, 다르면 `amend`(받은 기록이 만든 뒤 다른 곳에서 바뀌었으면 하지 않는다). 400·404면 잊고 새 키로 지금 본문을 보낸다. 그 밖의 실패(401·429·끊김)는 처음 결과를 여전히 모르므로 `unsure`인 채로 계속 기억한다. `amend`가 실패하면 기억을 남기고 다음에도 `amend`까지 한다.
- 견주기: 제목·이름의 앞뒤 공백과 빈 값(`''`·`null`·없음)의 차이는 같은 것으로 본다(서버가 저장하며 다듬는다). 본문에 아예 없는 칸은 서버가 채우므로 보지 않는다. 칸은 있고 값이 `undefined`면 비운 것으로 보고 견주므로, 서버가 채우는 칸(메모 `date`, 할 일 `durationMin`)은 본문에 넣지 않는다. 결과를 모르는 `amend`의 본문은 모두 기억하고, 거절된 것은 뺀다.
- 나누기는 `recordClient`의 새 메서드 `split(record, body, { idempotencyKey })`로 보낸다. `create`와 `split`은 키를 붙여 보내는 내부 함수 하나를 함께 쓴다(Task 5가 그 자리에 `settleKept`를 넣는다).
- 나누기의 409와 날짜 변경, `tail: null`은 '계획에서 정한 것' 2~4를 따른다. 본문 비교는 `date`와 `tail`로 한다(`version`은 목록을 다시 읽으면 달라진다).
- 나누기의 404는 원본을 다시 읽어 없을 때만 `notFound`다. 있거나 읽지 못하면, 그리고 405면 `server`다.
- 뒷부분 `PUT`의 충돌·삭제는 `latest` 없이 `server`로 바꿔 원본의 비교 화면을 열지 않는다.
- 성공하면 목록에 원본과 뒷부분을 함께 넣는다. `null`인 원본은 목록에서 뺀다.
- 지운다: `endedAs`, `leftovers`·`leftover`, `recheckSplit`, `splitting`, `splitOnServer`, `createTail`, 쓰는 곳이 없으면 `reread`·`rowOf`. `EventListView`의 `splitLeft`·`splitChanged`·`splitSaved`·`splitMessage`·`rechecking`·`recheckSplit()`과 "다시 불러오기" 단추, `failedSaves`의 `orphan` 분기.
- `failedSaves`: 같은 키로 다시 보내는 저장은 `again: true`로 알린다(`creates` 대신). 결과를 몰라도 `다시 저장`을 주고, 누르면 옛 기준과 처음 키로 다시 보낸다.
- 사전에서 "이 회차부터 저장하는 중 문제가 생겼어요…", "나누기는 저장됐지만…", "나누기는 저장됐어요.", "새 일정이 남아 있지 않아요…", "일정이 다른 곳에서 바뀌어 새 일정을 지우지 않았고…"를 쓰는 곳이 없음을 확인하고 지운다.

- [ ] **Step 1: 실패하는 시험을 쓴다.**
  - `resend.test.mjs`: 첫 전송 성공, 결과 모름 뒤 같은 본문은 같은 키, 고친 본문은 처음 것 먼저 → `amend`, 400·404면 새 키, 결과 모름 뒤의 401·429·끊김은 계속 기억, 첫 전송이 401이면 잊음, 보내는 중에도 `pending`이 키와 본문을 줌, `amend` 실패 뒤 재시도, `restore` 뒤의 `run`, 자리와 계정이 다르면 섞이지 않음.
  - `schedule-store.test.mjs`: 나누기가 요청 하나다. 결과를 모른 뒤 세 번 눌러도 뒷부분 하나. 내용 수정 → `PUT` 뒷부분. 날짜 변경 → 새 나누기. 409 → `latest`가 있는 비교. 404·405의 구분. `tail: null`. 로그아웃 상태는 요청 없음.
  - `conflict-save-delete.test.mjs`: 결과를 모르면 창과 입력이 남고 `다시 시도`가 처음 키를 다시 보낸다. 성공하면 창이 닫히고 새 일정을 고른다. 충돌은 비교 화면. 나누는 중에 다른 일정을 열어도 그 창을 막지 않는다.
  - `failed-saves.test.mjs`: `again` 저장은 결과를 몰라도 `다시 저장`이다.
- [ ] **Step 2: 옛 동작의 시험을 고치거나 지운다**(제목으로 찾는다).
  - 지움: `schedule-store`의 "분할에서 원래 일정 수정이 실패하면…"부터 "다시 읽는 사이 다른 호출이 먼저 정리했으면…"과 "남은 새 일정은 계정별로 기억해…"까지의 되돌리기·막힘 시험, "고쳐서 다시 저장한 나누기에서 원래 일정 수정이 거절되면…", "같은 일정의 나누기가 겹치면 하나만 보내…". `conflict-save-delete`의 "나누기의 새 일정을 다시 불러와 지운 뒤…", "새 일정이 남아 막힌 채…", "나누는 중 로그아웃했다가 같은 계정으로 돌아오면 저장을 막은 이유를…", "나누는 중에 뒤로 가기로 다른 일정이 열린 뒤 새 일정이 남으면…", "나누기가 저장된 것을 다시 불러와 알았을 때…"(셋), "나누기 뒤에 고친 내용이 저장되지 않았다는 안내는…", "나누기가 저장됐다는 안내가 뜨면…", "나누다 새 일정이 남았으면 알림이…", "나누기를 다시 확인하는 사이 삭제를…", "나누기의 입력을 다른 범위에 둔 창이 막혀 있으면…", "나누기를 다시 불러오는 사이 삭제를…". `imp065-timeout-wording`의 "나누기를 확인하지 못하면…".
  - 새 요청으로 고쳐 남김: `schedule-store`의 "나누기의 새 일정 응답을 잃고…"부터 "계정을 바꾼 뒤에는 앞 계정의 키를 쓰지 않고…"까지의 키 시험, "로그아웃 상태 분할은…". `conflict-save-delete`의 "로그인 전의 '이 회차부터'는…", "나누는 중에 로그아웃되거나 계정이 바뀌면…", "나누기가 저장된 뒤 다시 연 창에서…", "나누기의 새 일정을 만들다 시간 초과했으면…". `imp065`의 "일정 창은 저장이 막히면…"은 남은 막힘(충돌·저장 중)만 본다.
- [ ] **Step 3: 실패를 확인하고 구현한다.**
- [ ] **Step 4:** 위 다섯 파일과 `i18n-dictionary`·`event-leave-history`·`user-build-no-admin`, 이어서 전체 프런트엔드 시험 → PASS
- [ ] **Step 5: Commit** `feat(frontend): 이 회차부터 저장을 한 요청으로 보내고 재시도는 처음 요청부터 확인`

### Task 4: 화면 — 닉네임과 하루의 기준

**Files:**
- Modify: `FE/features/records/dayBoundary.mjs`, `FE/components/account/AccountProfile.vue`, `FE/components/DayBoundarySettings.vue`, `FE/features/i18n/dictionary.mjs`
- Test: `frontend/tests/day-boundary.test.mjs`, `account-profile.test.mjs`, `unsaved-leave.test.mjs`, 하루의 기준 화면 시험(있는 파일에 더한다)

**Interfaces:**
- Consumes: Task 2의 API
- Produces: `dayBoundary.save(changes, base)`. 충돌이면 `{ kind: 'conflict', latest: { nickname, timeZone, dayStartHour } }`를 던지고 상태에는 다시 읽은 값을 넣는다. 다시 읽은 값이 기준값과 같거나 읽지 못하면 `kind: 'server'`, 404·405도 `server`다.

동작

- `save`는 저장 전에 다시 읽지 않고 `PATCH` 하나만 보낸다. 줄 세우기와 계정이 바뀐 답을 버리는 규칙은 그대로 둔다. 쓰는 곳이 없어진 `profileBody`는 지운다.
- 칸마다 처음 손댄 때의 값을 기준값으로 잡는다. 값이 기준값과 같아지면 손대지 않은 칸이 되고 기준값을 버린다. 손댄 칸만 `changes`·`base`에 넣는다.
- 프로필을 다시 읽으면 손대지 않은 칸만 새 값으로 바꾼다. `DayBoundarySettings`의 `draft`도 이 규칙으로 바꾼다.
- 충돌 안내(설계 6.2의 문구)는 저장 단추 옆 `role="alert"` 줄이다. `SaveStatus`에는 새 종류를 더하지 않는다. 안내에 값을 보인 칸만 그 값을 새 기준값으로 삼는다. 시간대와 시작 시각이 함께 바뀌었으면 `{value}`에 둘 다 적는다.

- [ ] **Step 1: 실패하는 시험을 쓴다.** 손댄 칸만 보낸다. 저장 전 `GET`이 없다. 다시 읽어도 손댄 칸과 기준값이 남는다. 충돌 → 안내에 지금 값, 입력 유지, 한 번 더 저장하면 그 값이 기준값으로 나간다. 계정 잠금 409 → 서버 오류 문구. 404·405 → 저장 실패와 입력 유지. 계정이 바뀐 답은 버린다. 한국어·영어 문구.
- [ ] **Step 2:** 실패를 확인하고 구현한다. `account-profile.test.mjs`의 `WRITE`는 `PATCH /api/user/profile`이 된다.
- [ ] **Step 3:** 위 시험과 `i18n-dictionary`, 전체 프런트엔드 시험 → PASS
- [ ] **Step 4: Commit** `feat(frontend): 닉네임과 하루의 기준은 바꾼 값만 저장하고 충돌을 알린다`

### Task 5: 보관 모듈과 세션 연결

**Files:**
- Create: `FE/features/auth/keptDrafts.mjs`, `FE/features/records/useKeptDraft.mjs`
- Modify: `FE/features/auth/session.js`, `FE/features/records/recordClient.mjs`, `FE/features/account/withdrawal.mjs`
- Test: `frontend/tests/kept-drafts.test.mjs`(새 파일), `browser-check-fixes.test.mjs`(BUG-015 시험의 `session.js` 모양 확인)

**Interfaces:**
- Consumes: `onDesktop`(`features/auth/appSession.js`), Task 3의 `pending`·`restore`
- Produces:

```js
// keptDrafts.mjs — vue와 appSession.js만 import한다
KEPT_KEY = 'timeflow.kept.v1', KEPT_MS = 3_600_000, KEPT_MAX = 200_000
KEPT_FIELDS                    // { 이름: [담는 칸] }. 과제 7~16이 자기 줄을 더한다. 여기에 없는 칸은 담기지 않는다.
                               // 목록·객체로 든 값(체크리스트, 업무 항목 등)은 화면의 read()가 표의 칸만 골라 넣는다
kept = reactive({ account, userId, entries, persistent, notices: { missed, otherAccount, expired } })
// account: 지금 로그인한 계정(없으면 ''), userId: 보관분의 계정, entries: [{ key, path, label, at, data, base, sent, maybeSaved, gone }]
setupKept({ storage, now, persistent }) // 시험용. 기본은 웹 sessionStorage, 앱·데스크톱 메모리. 쓰지 못하면 메모리로 바꾼다
keptAccount(userId)            // 기한 지난 것을 지우고, 다른 계정의 것이면 모두 지운 뒤 account를 바꾼다.
                               // 빈 userId(로그인 끝)는 다른 계정이 아니다. account만 비우고 보관분은 둔다
registerKept(source) → 해제     // { key(), path(), label(), read() } — read()는 손대지 않았으면 null, 아니면 { data, base, sent, maybeSaved }
collectKept(userId)            // 등록된 화면을 하나씩 동기로 모은다. 던지지 않는다. 하나라도 담지 못하면(표에 이름이 없거나 남는 칸이 없을 때 포함) notices.missed
takeKept(key)                  // 같은 계정으로 로그인했을 때만 준다. 지우지 않는다
openKept(key)                  // 이 항목을 채우라고 적어 두고 항목의 path를 돌려준다. 화면은 직접 부르지 않고 openWaiting을 쓴다
dropKept(key) / discardKept(userId) / settleKept(idempotencyKey, startedAt)
keptPath()                     // 가장 최근 항목의 주소. 없으면 ''

// useKeptDraft.mjs — 화면용 도우미 하나
openWaiting(key, router)       // 줄의 `열기`. 항목의 화면으로 옮긴 뒤 채운다. 버릴지는 한 번만 묻고, 옮기지 못했으면 열지 않는다
useKeptDraft(name, {
  id,        // () => 기록 ID. 새 입력이면 null — 창마다 임시 ID를 만들어 `이름:new:<임시 ID>`로 구분한다.
             // 편집 창이 닫혀 있으면 undefined — 등록하지 않고, 채울 항목만 찾는다
  path, label, read,
  ready,     // () => 지금 계정의 불러오기가 끝나 채울 수 있는가
  fill,      // (entry) => true | 'gone'. 창을 열어야 하는 화면은 여기서 연다
             // 다른 글이 적힌 화면에서도 `열기` 뒤 버리기를 고르면 불리므로 담는 칸을 모두 덮어 채운다
  guard,     // true면 나가기·새로 고침 확인을 이 도우미가 단다(확인이 없는 화면)
}) → {
  slot,                        // ref. 새 입력의 임시 ID. createResender의 자리로 `slot.value`를 쓴다.
                               // 저장 성공, 버리기, 로그인이 끝나 비워진 때 새로 만들고, 새 입력을 채울 때는 fill보다 먼저 이어받는다
  restored, maybeSaved,        // 채움 안내에 쓴다
  begin(sent) → finish(result),// 저장을 보낼 때 부른다. result는 'saved' | 'refused' | 'unknown'
  discard(),                   // 버리기, 나가기 확인의 버리기. 로그인한 계정의 것이고 이 화면에 채웠거나 이 화면에서 보관한 항목만 지운다
  wasKept(),                   // 로그인이 끝난 뒤, 지금 적힌 것이 보관한 것과 같거나 적힌 것이 없는가. 이어 적었으면 거짓이다
                               // 나가기 확인과 lostDraft를 건너뛸 때 본다
}
```

세션이 부르는 자리(이 다섯뿐이다)

| 자리 | 부르는 것 |
|---|---|
| 모듈을 읽을 때(저장된 로그인을 되살린 직후)와 `show()`의 맨 앞(새 `userId`를 세션에 넣기 전) | `keptAccount(userId)` |
| `refresh()`가 거절로 끝나 로그인을 끝내는 갈래, `clearSession()` 바로 앞(`ending`이면 부르지 않는다) | `collectKept(userId)` |
| `finishSession()`의 `leave`(창을 닫으며 끝낼 때 포함) | `discardKept(userId)` |
| `authChannel.onmessage`의 맨 앞, `userId` 검사보다 먼저. `type`이 `logout`이면 | `discardKept(data.userId)` |
| `logoutEverywhere()`가 끝났을 때 로그인이 먼저 끝나 있고 그사이 다시 로그인하지 않았으면 | `discardKept(누른 계정)` |

- `withdrawal.mjs`는 탈퇴 신청이 받아들여지면 `discardKept(session.userId)`를 부른다.
- `recordClient`의 키를 붙여 보내는 함수(`create`·`split`이 함께 쓴다)는 요청이 성공하면 답을 돌려주기 전에 `settleKept(키, 보낸 시각)`을 부른다.

채우기 규칙

- 거르기는 `keptDrafts`가 한 곳에서 한다. `data`와 `base`는 둘 다 `KEPT_FIELDS`의 칸(과 `id`·`version`)만 남긴다. `sent.body`는 한 글자도 바꾸지 않는다(바꾸면 같은 키의 다른 내용이 되어 거절된다). 대신 `sent.body`에 금지 칸이 있으면 그 항목을 담지 않고 `missed`를 켠다.
- `[account, ready(), key, 열기로 고른 항목]`이 바뀔 때마다 본다. 처음 만들어질 때만 보지 않는다. 로그인 뒤 화면이 다시 만들어지지 않아도 채운다.
- 찾는 순서: `열기`로 고른 항목 → 기록 ID가 있으면 그 항목, 새 입력이면 이 창의 임시 ID → 창이 닫혀 있거나(`undefined`) 새 입력이면 이름과 주소가 같은 항목이 하나뿐일 때 그 항목. 여럿이면 채우지 않고 줄로 둔다. 창이 닫혀 있으면 `fill(entry)`가 그 기록의 창을 열고 채운다.
- 이미 손댄 화면은 덮어 채우지 않는다. `열기`로 고른 항목이면 지금 입력을 버릴지 묻고 채운다. 채운 뒤에도 항목은 남고, `begin()`의 계정과 보관분의 계정이 같은 저장 성공, `discard()`, 기한 경과 때만 지운다. 저장 성공과 `discard()`는 이 화면에 채운 항목과, 로그인이 끝날 때 이 화면에서 보관한 뒤 비우지 않은 항목(저장은 보낸 뒤에 같은 내용으로 보관된 항목도)만 지운다.
- 채운 화면은 옛 `version`이나 기준값을 그대로 쓴다. `sent`가 있으면 Task 3의 `restore`로 되돌려 처음 키·본문이 먼저 나간다.

- [ ] **Step 1: 실패하는 시험을 쓴다**(`kept-drafts.test.mjs`).
  - 만료에서만 모은다. 로그아웃(이 창), 창을 닫으며 로그아웃, 다른 창의 로그아웃, 탈퇴 신청, 다른 계정 로그인에서는 남지 않는다.
  - 로그인이 이미 끝난 창이 같은 계정의 로그아웃 알림을 받으면 지운다. 다른 계정의 알림이면 그대로 둔다.
  - 다른 계정으로 로그인할 때 `session.userId`를 동기로 감시하는 쪽이 앞 계정의 항목을 한 번도 보지 못한다.
  - 1시간: 열 때, 읽을 때, 타이머. 200,000자: 넘는 항목만 통째로 빠지고 `missed`가 켜진다.
  - 모으기 하나가 던져도 나머지를 모으고 로그인 종료가 끝난다.
  - 손대지 않은 화면은 빠지고, 새로 모은 것이 없으면 이미 있던 항목이 남는다. 새 입력 둘은 따로 남고, 같은 기록은 하나로 합쳐진다.
  - 채운 뒤에도 저장 전까지 남는다. 로그인하지 않은 상태의 저장은 지우지 않는다.
  - 늦은 성공(키 있음·없음)은 지운다. 나누기의 늦은 성공도 지운다. 보낸 뒤 고친 글은 남고, 채운 뒤 `amend`까지 성공해야 지워진다.
  - 첫 전송이 401이면 `sent`·`maybeSaved`를 지운다. 시간 초과 뒤 같은 키의 재시도가 401이면 둘 다 남고, 새로 고친 다음 로그인해 저장해도 처음 키로 나간다.
  - 보내는 중 만료된 생성은 키와 본문이 담기고, 새로 고친 다음 로그인해 저장해도 하나만 생긴다.
  - 로그인이 끝나며 `keptAccount('')`가 불려도 방금 모은 것이 남는다.
  - 창이 닫힌 화면은 항목이 하나면 창을 열어 채우고, 여럿이면 줄로 두었다가 `openKept`로 고른 것을 채운다.
  - `base`도 허용 칸만 남고, `sent.body`는 그대로다.
  - 화면을 다시 만들지 않고 로그인해도 채운다. 불러오기가 실패하면 항목이 남고, 다시 시도한 뒤 채운다.
  - 앱·데스크톱은 `sessionStorage`에 쓰지 않는다. 웹에서 쓰기가 실패하면 메모리에 둔다.
  - `KEPT_FIELDS`에 없는 칸은 담기지 않는다. 모든 이름에 대해 `password`·`code`·`token`·`phone`·`email`·`file`이 든 칸이 없다(과제 7~16이 더하는 줄도 이 시험이 본다).
- [ ] **Step 2:** 실패를 확인하고 구현한다.
- [ ] **Step 3:** 위 시험, 세션·로그아웃·캔버스 시험(`browser-check-fixes`, `canvas-account`, `desktop-login`), 전체 프런트엔드 시험 → PASS. `npm run build:web`, `npm run build:admin` 성공
- [ ] **Step 4: Commit** `feat(frontend): 로그인이 만료되면 적던 내용을 같은 계정에만 1시간 보관`

### Task 6: 안내, 로그인 화면, 남은 항목 줄

**Files:**
- Create: `FE/components/KeptNotice.vue`
- Modify: `FE/App.vue`, `FE/views/auth/LoginView.vue`, `FE/components/FailedSaves.vue`, `FE/features/i18n/messages.mjs`, `FE/features/i18n/dictionary.mjs`, `FE/components/LegalDocument.vue`, `docs/policy/personal-data-inventory.md`
- Test: `frontend/tests/kept-notice.test.mjs`(새 파일), `browser-check-fixes.test.mjs`, `canvas-account.test.mjs`("사라졌다는 안내는 앱 안내 한 줄과…", "바로 바뀐 계정의 안내는…"), `desktop-login.test.mjs`("앱 시작은 거절된 저장 로그인을…")

**Interfaces:**
- Consumes: `kept`, `keptPath`, `openKept`, `dropKept`, `discardKept`, `useKeptDraft`의 `restored`·`maybeSaved`
- Produces: `<KeptNotice :draft="…" />` — `role="status"`, `tabindex="-1"`, 채워지면 초점을 받는다. '이미 저장됐을 수 있어요…'를 함께 보이고 `닫기`는 안내만 닫는다.

동작

- 로그인 전 줄과 로그인 뒤 줄은 '계획에서 정한 것' 11의 순서로 한 `callout`에 합친다. 만료 줄은 `role="alert"`이고 `닫기`가 보관분을 지우지 않는다. 안내에는 글 내용과 계정 이름이 없다.
- 로그인 화면: 보관분이 있으면 같은 문구와 `보관한 내용 지우기`를 보인다. 누르면 파괴 확인 창(`tbConfirm`) 뒤에 지운다. 관리자 사이트에서는 보이지 않는다.
- 로그인 뒤 갈 곳: `redirect` → `keptPath()` → `/`. `keptPath()`도 `redirect`와 같은 규칙(앱 안 주소만)으로 거른다.
- `FailedSaves` 자리에 아직 채우지 않은 항목을 줄로 보인다: 제목, `열기`, `버리기`(파괴 확인). 같은 계정으로 로그인한 뒤에만 보인다. `gone` 항목은 `열기` 대신 읽기 전용 글과 `복사`를 준다. 권한이 없어진 대상도 같다.
- 처리방침 '이용자의 기기에 저장하는 정보'의 브라우저 저장소 줄에 "로그인이 만료될 때 적던 내용(이 탭에만 1시간, 로그아웃하면 지움)"을 더한다. 개인정보 목록의 `sessionStorage` 줄도 맞춘다. 판은 '계획에서 정한 것' 14를 따른다.

- [ ] **Step 1: 실패하는 시험을 쓴다.** 웹과 앱의 만료 문구, 여러 안내가 겹칠 때 한 줄과 순서, 로그인 전 화면에 항목 제목이 없음, `보관한 내용 지우기`의 확인·취소, 관리자 사이트에서 숨김, 갈 곳의 우선순위와 바깥 주소 거름, 줄의 `열기`·`버리기`·`복사`, 채움 안내의 초점과 `role`, 한국어·영어.
- [ ] **Step 2:** 실패를 확인하고 구현한다. 새 줄은 `FailedSaves`의 모양과 클래스를 그대로 쓴다.
- [ ] **Step 3:** 위 시험, `i18n-dictionary`, `LegalEditionTest`, 전체 프런트엔드 시험 → PASS
- [ ] **Step 4:** 브라우저에서 390·320px, 라이트·다크·고대비, 키보드로 만료 줄·로그인 화면·항목 줄을 본다. 가로 스크롤이 없어야 한다.
- [ ] **Step 5: Commit** `feat(frontend): 보관한 글의 안내와 열기·버리기, 로그인 화면의 지우기를 추가`

---

## 과제 7~16에 함께 적용하는 규칙

화면을 붙이는 과제는 모두 아래 순서를 따른다. 각 과제에는 화면별 표만 적는다.

- [ ] **Step 1: 실패하는 시험을 쓴다.** 화면마다 ① 만료 → 로그인 전에는 그 글이 화면에 없음 → 같은 계정 로그인 → 채워지고 저장 전 상태, ② 저장하면 옛 `version`이나 기준값으로 나가고, 성공하면 항목이 지워짐, ③ 그사이 다른 기기가 고쳤으면 기존 비교 화면, ④ 나가기 확인의 `버리기`가 항목을 지움, ⑤ 표의 '생성 키'가 있는 화면은 결과를 모른 생성이 처음 키로 다시 나가 하나만 생김, 없는 화면은 '이미 저장됐을 수 있어요'가 보임, ⑥ 모든 칸을 채운 화면에서 실제로 담긴 값의 키를 끝까지 훑어도 비밀번호·코드·토큰·전화번호·이메일·파일이 없음.
- [ ] **Step 2: 실패를 확인하고 구현한다.** `KEPT_FIELDS`에 표의 칸을 더하고 `useKeptDraft`를 부르고 `KeptNotice`를 화면(또는 창) 맨 위에 둔다. `finish()`는 계정이 바뀐 답을 버리는 `return`보다 **앞에서** 부른다. 화면이 이미 사라졌어도 불려야 한다.
- [ ] **Step 3:** 그 화면의 기존 시험, `kept-drafts`, 전체 프런트엔드 시험 → PASS
- [ ] **Step 4: Commit** `feat(frontend): <화면 묶음>에서 적던 내용을 만료 뒤 다시 채운다`

표의 칸은 구현할 때 실제 `draft`와 대조하고, 다르면 `draft`를 따른다(금지 칸은 언제나 뺀다). 다르게 넣은 것은 `context-notes.md`에 적는다.

표의 '확인 추가'가 `예`면 `guard: true`로 나가기·새로 고침 확인을 단다. `아니오`인 화면은 지금의 확인에 `wasKept()`와 `discard()`만 더한다. '생성 키'는 서버가 그 생성에서 `Idempotency-Key`를 받는지다. 받으면 Task 3의 `createResender`로 보낸다. 모든 새 입력은 `기준`이 없다.

### Task 7: 다이어리, 할 일, D-Day

먼저 '과제 7~16에 함께 적용하는 규칙'을 읽고 그 Step 1~4를 따른다.

**Files:** Modify `FE/views/diary/DiaryEntryView.vue`, `FE/views/tasks/TaskDetailView.vue`, `FE/views/home/DdayDetailView.vue`, `FE/features/auth/keptDrafts.mjs`(표). Test `frontend/tests/kept-personal.test.mjs`(새 파일), `unsaved-leave.test.mjs`

| 화면 | 이름 | 담는 칸 | 기준 | 생성 키 | 확인 추가 |
|---|---|---|---|---|---|
| DiaryEntryView | `diary` | title, date, body, tags, mood | `base`의 version | 있음(새 글) | 아니오 |
| TaskDetailView | `task` | title, body, date, dueTime, category, priority, subtasks(title, done) | `base` version, `baseline` 체크리스트 | 해당 없음(수정만) | 아니오 |
| DdayDetailView | `dday` | title, body, date, category | `base` version | 해당 없음(수정만) | 아니오 |

- 할 일은 지금의 `resume` 경로로 채워, 체크리스트의 기준과 비교 규칙을 그대로 쓴다.
- 다이어리의 파일 선택은 담지 않는다.

### Task 8: 일정 창

먼저 '과제 7~16에 함께 적용하는 규칙'을 읽고 그 Step 1~4를 따른다.

**Files:** Modify `FE/views/events/EventListView.vue`, `FE/features/auth/keptDrafts.mjs`(표). Test `frontend/tests/kept-events.test.mjs`(새 파일), `event-leave-history.test.mjs`

| 화면 | 이름 | 담는 칸 | 기준 | 생성 키 | 확인 추가 |
|---|---|---|---|---|---|
| EventListView 상세 | `event` | scope, occurrence(회차 날짜), title, body, startDate, endDate, startTime, endTime, category, color, recurrence, attendeeIds(계정 ID만) | 연 일정의 version | 나누기(`pendingSplit`) | 새로 고침만 |

- 수정 범위마다 적어 둔 입력(`stash`)도 범위별로 함께 담는다. 범위마다 표의 칸만 고르고, 채울 때 보던 범위와 다른 범위의 입력을 모두 되돌린다.
- 결과를 모르는 나누기는 `pendingSplit`의 값을 `sent`로 담고, 채울 때 `restoreSplit`으로 되돌린다. 채운 뒤 저장은 처음 키·본문부터 나간다.
- 시험에 더할 것: 나누기를 보내는 중 만료 → 로그인 → 저장해도 뒷부분은 하나. 주소록 연락처(숫자 ID)는 담기지 않는다.

### Task 9: 메모, 루틴, 글쓰기, 빠른 입력, 닉네임

먼저 '과제 7~16에 함께 적용하는 규칙'을 읽고 그 Step 1~4를 따른다.

**Files:** Modify `FE/views/memo/MemoInboxView.vue`, `FE/views/routines/RoutineListView.vue`, `FE/components/PostComposer.vue`, `FE/components/QuickCapture.vue`, `FE/components/account/AccountProfile.vue`, `FE/App.vue`(글쓰기 창 열기 한 줄), `FE/store/postComposer.js`, `FE/store/ddays.js`, `FE/store/wiki.js`, `FE/features/records/taskStore.mjs`, `FE/features/auth/keptDrafts.mjs`(표). Test `frontend/tests/kept-composer.test.mjs`(새 파일), `account-profile.test.mjs`, 할 일 저장소 시험

| 화면 | 이름 | 담는 칸 | 기준 | 생성 키 | 확인 추가 |
|---|---|---|---|---|---|
| MemoInboxView 편집 창 | `memo` | title, body | version | 해당 없음(수정만) | 예 |
| RoutineListView 편집 창 | `routine` | title, body, category, startDate, time, duration, days, goal, notify, reminderMinutes, recurrence | version | 없음(이 창의 새 루틴) | 예 |
| PostComposer | `composer` | kind와 그 종류의 `makePostDraft` 칸. attendeeIds는 계정 ID만 | 회고만 `base` | 있음: 할 일·일정·다이어리·메모·D-Day·머니로그·업무 위키·업무 기록. 없음: 루틴·회고 | 새로 고침만 |
| QuickCapture | `capture` | kind, text, chosenTime | — | 글쓰기와 같다 | 예 |
| AccountProfile | `profile` | nickname | 닉네임의 기준값 | 해당 없음 | 아니오 |

- `savePostDraft(kind, draft, progress, { idempotencyKey })`가 키를 저장소까지 넘긴다. `addDday`·`addDoc`·`taskStore.createWithChecklist`도 같은 선택값을 받는다.
- 체크리스트가 있는 할 일은 처음 키로 받은 할 일의 지금 체크리스트를 읽어 `previous.baseline`으로 넘긴다. 항목이 두 번 생기지 않는 시험을 더한다.
- 회고는 `PUT`이고 `base`로 비교하므로 '이미 저장됐을 수 있어요'를 보이지 않는다.
- 글쓰기 창은 앱 셸에 있어 라우터의 나가기 확인이 없다. 채운 창은 지금 규칙대로 화면을 옮겨도 닫히지 않는다. 보관할 때의 주소로 돌아오면 `App.vue`가 창을 열고 채운다.
- 프로필은 비밀번호 칸을 담지 않는다. 채운 뒤 충돌은 Task 4의 안내로 간다.

### Task 10: 업무일지, 업무 보고, 프로젝트 보고

먼저 '과제 7~16에 함께 적용하는 규칙'을 읽고 그 Step 1~4를 따른다.

**Files:** Modify `FE/views/work/WorkLogView.vue`, `FE/components/worklog/logEditor.mjs`, `FE/components/workreport/WorkReportTabs.vue`, `workRecord.mjs`, `useWeekly.mjs`, `useRecords.mjs`, `FE/components/ProjectReportPanel.vue`, `FE/features/auth/keptDrafts.mjs`(표). Test `frontend/tests/kept-work-report.test.mjs`(새 파일), `work-log-view.test.mjs`("적던 글이 있는 채로 로그인이 끝나거나…"), `work-report-view.test.mjs`("고친 글이 있는 채로 로그인이 끝나면…")

| 화면 | 이름 | 담는 칸 | 기준 | 생성 키 | 확인 추가 |
|---|---|---|---|---|---|
| 업무일지(날짜마다) | `worklog` | date, startTime, endTime, items, split, shares, features | 그날 기록의 version | 해당 없음(날짜별 저장) | 아니오 |
| 업무 보고 | `workreport` | 주(monday), 고친 보고 글(override), 다음 주 계획, 양식, 단가, 구분, 결함의 고친 것만 | 기록마다 version | 해당 없음 | 아니오 |
| ProjectReportPanel | `projectreport` | projectId, period, range, text | `saved.version`과 만든 글(generated) | 해당 없음 | 예 |

- `logEditor`는 `lost()`를 부르기 전에 보관됐는지 묻는다. `WorkReportTabs`도 같다. 보관됐으면 `sessionNotice.lostDraft`를 켜지 않고, 담지 못했으면 지금처럼 켠다.
- 업무 보고는 `workRecord`가 `{ draft, version }`을 내주고 되돌려 받는 두 함수만 더한다. 탭마다 따로 등록하지 않고 `WorkReportTabs`에서 한 번 등록한다.
- 다른 주·다른 날을 보고 있어도 보관한 주·날로 옮긴 뒤 채운다.

### Task 11: 업무 기록, WBS, 위키, 플래너 템플릿

먼저 '과제 7~16에 함께 적용하는 규칙'을 읽고 그 Step 1~4를 따른다.

**Files:** Modify `FE/components/WorkRecords.vue`, `FE/views/work/WbsView.vue`, `FE/views/work/WorkWikiView.vue`, `FE/views/planner/PlannerTemplatesView.vue`, `FE/features/auth/keptDrafts.mjs`(표). Test `frontend/tests/kept-work.test.mjs`(새 파일)

| 화면 | 이름 | 담는 칸 | 기준 | 생성 키 | 확인 추가 |
|---|---|---|---|---|---|
| WorkRecords 편집 창 | `workrecord` | `featureKinds`의 업무 기록 `fields` | `editingBase` version | 해당 없음(새 기록은 글쓰기 창) | 예 |
| WbsView | `wbs` | title, body, md, owner, progress, startDate, endDate, parentId | `editingBase` version | 있음 | 예 |
| WorkWikiView 편집 창 | `wiki` | title, body, space, parentId | `editingBase` version | 해당 없음(새 문서는 글쓰기 창) | 예 |
| PlannerTemplatesView | `plannertemplate` | title, color, blockText | `editingBase` version | 없음 | 예 |

### Task 12: 경력

먼저 '과제 7~16에 함께 적용하는 규칙'을 읽고 그 Step 1~4를 따른다.

**Files:** Modify `FE/views/work/CareerDocsView.vue`, `FE/components/ResumeTemplateEditor.vue`, `FE/components/DocumentVersionPanel.vue`, `FE/components/PortfolioBundlePanel.vue`, `FE/views/career/CareerActivitiesView.vue`, `FE/views/career/JobApplicationsView.vue`, `FE/features/auth/keptDrafts.mjs`(표). Test `frontend/tests/kept-career.test.mjs`(새 파일)

| 화면 | 이름 | 담는 칸 | 기준 | 생성 키 | 확인 추가 |
|---|---|---|---|---|---|
| 이력서(`ResumeTemplateEditor` 포함) | `resume` | `resumeStore`의 `RESUME_FIELDS`에서 email·phone을 뺀 것, linksText | 문서 version | 해당 없음(계정에 하나) | 예 |
| 자기소개서 | `coverletter` | title과 다섯 항목 | 문서 version | 해당 없음 | 예 |
| 경력 프로젝트 창 | `careerproject` | `featureKinds`의 `fields` | version | 있음 | 예 |
| 포트폴리오 항목 창 | `portfolioitem` | title, body, kind, role, stack, problem, process, outcome, contribution, linksText, activityIds, experienceId | version | 없음 | 예 |
| 포트폴리오 묶음 창 | `portfoliobundle` | title, purpose, itemIds | version | 없음 | 예 |
| 버전 남기기(`DocumentVersionPanel`) | `docversion` | label, note, language | — | 없음 | 예 |
| 활동 창 | `careeractivity` | `careerModel`의 활동 `fields` | version | 있음 | 예 |
| 지원 창 | `jobapplication` | `JobApplicationsView`의 `FIELDS` | version | 있음 | 예 |

- 이력서의 전화번호·이메일은 채울 때 불러온 값을 그대로 둔다. 두 칸이 보관분에 없고 저장 본문에는 불러온 값이 들어가는 시험을 더한다.
- 한 화면에 여러 입력이 있으면 나가기 확인은 한 번만 묻는다(`useKeptDraft`를 여러 번 불러도 확인은 하나로 합친다. Task 5의 도우미가 맡는다).

### Task 13: 커뮤니티, 공유, 문의

먼저 '과제 7~16에 함께 적용하는 규칙'을 읽고 그 Step 1~4를 따른다.

**Files:** Modify `FE/views/community/CommunityBoardView.vue`, `ChallengeView.vue`, `JoinRequestView.vue`, `FE/components/CommunityCreateModal.vue`, `FE/views/share/ShareGroupsView.vue`, `FE/components/share/TeamResults.vue`, `FE/views/settings/SettingsSupportView.vue`, `FE/features/auth/keptDrafts.mjs`(표). Test `frontend/tests/kept-social.test.mjs`(새 파일)

| 화면 | 이름 | 담는 칸 | 기준 | 생성 키 | 확인 추가 |
|---|---|---|---|---|---|
| CommunityBoardView | `communitypost` | draft, replies(글마다) | — | 없음 | 예 |
| ChallengeView 만들기 | `challenge` | `emptyChallengeDraft`의 칸 | — | 없음 | 예 |
| JoinRequestView | `joinrequest` | message | — | 없음 | 예 |
| CommunityCreateModal | `communitycreate` | title, category, intro, capacity, deadline, visibility, joinPolicy | — | 없음 | 예 |
| ShareGroupsView 만들기 | `sharegroup` | title, description | — | 없음 | 예 |
| TeamResults 창 | `teamresult` | title, kind, linksText와 구성 칸 | 연 행의 version | 없음(새 결과물) | 예 |
| SettingsSupportView | `support` | title, body, category | — | 없음 | 예 |

- 커뮤니티 ID·그룹 ID·글 ID는 키에 넣는다. 그 대상을 볼 수 없게 됐으면(404·403) `gone`이다.
- 신고 창·가입 반려 사유·친구 찾기는 등록하지 않는다.

### Task 14: 선배

먼저 '과제 7~16에 함께 적용하는 규칙'을 읽고 그 Step 1~4를 따른다.

**Files:** Modify `FE/views/mentor/MentorWriteView.vue`, `MentorPostView.vue`, `MentorMeView.vue`, `FE/features/auth/keptDrafts.mjs`(표). Test `frontend/tests/kept-mentor.test.mjs`(새 파일)

| 화면 | 이름 | 담는 칸 | 기준 | 생성 키 | 확인 추가 |
|---|---|---|---|---|---|
| MentorWriteView | `mentorpost` | kind, title, body, topic, jobGroup, anonymous | version | 없음(새 글) | 아니오 |
| MentorPostView | `mentorreply` | 새 답글 body, 고치던 답글의 id·body | 고치던 답글의 version | 없음(새 답글) | 아니오 |
| MentorMeView 소개 | `mentorprofile` | employment, jobSub, industry, companySize, intro, topics, showCompany, showEmployment, status | version | 해당 없음 | 아니오 |

- 인증 신청의 회사·재직 증빙·파일(`form`)과 신고 내용(`MentorReport`)은 담지 않는다.
- 익명 글의 줄 제목에는 글 제목만 쓰고 익명 여부를 적지 않는다.

### Task 15: 채팅

먼저 '과제 7~16에 함께 적용하는 규칙'을 읽고 그 Step 1~4를 따른다.

**Files:** Modify `FE/features/chat/model/chatStore.js`, `FE/features/chat/views/ChatWorkspace.vue`, `FE/features/auth/keptDrafts.mjs`(표). Test `frontend/tests/kept-chat.test.mjs`(새 파일)와 있는 채팅 저장소 시험

| 화면 | 이름 | 담는 칸 | 기준 | 생성 키 | 확인 추가 |
|---|---|---|---|---|---|
| 대화방마다 | `chat` | roomId, draft, mentionIds, pending(clientMessageId, body, mentionUserIds) | — | `clientMessageId` | 아니오 |

- 채팅은 셸이 붙잡고 있는 저장소라 `ChatWorkspace`가 아니라 `chatStore`에서 등록한다. 모으기는 계정이 바뀌어 비우기 전에 끝난다.
- `pending`은 보내는 중이던 것도 `failed`로 되살리고, 다시 보낼 때 같은 `clientMessageId`를 쓴다. 불러온 대화에 같은 `clientMessageId`가 있으면 되살리지 않고 지운다. 늦게 성공한 답도 그 항목을 지운다.
- 대화방에 들어갈 수 없게 됐으면 `gone`이다.
- 미리보기 채팅은 담지 않는다.
- 시험에 더할 것: 보내는 중 만료 → 로그인 → 다시 보내기 → 같은 `clientMessageId`로 한 번. 두 방의 쓰던 글이 섞이지 않는다.

### Task 16: 저장 실패 알림에 남은 입력

먼저 '과제 7~16에 함께 적용하는 규칙'을 읽고 그 Step 1~4를 따른다.

**Files:** Modify `FE/features/records/failedSaves.mjs`, `FE/features/auth/keptDrafts.mjs`(표). Test `frontend/tests/failed-saves.test.mjs`, `kept-drafts.test.mjs`

- `failedSaves`가 들고 있는 저장 실패(할 일·일정·메모·D-Day)를 그 화면과 같은 이름·키·`KEPT_FIELDS`로 담는다. 입력 객체를 통째로 담지 않는다. 삭제 실패 알림은 담지 않는다.
- 같은 기록이 화면에도 열려 있으면 화면의 것이 이긴다.
- 열 기록이 없어 알림에 그대로 보이던 글(`typed`)은 `gone` 항목이 된다.
- 로그인 뒤에는 화면이 채우거나 Task 6의 줄로 나온다. 실패 알림 자체는 되살리지 않는다.
- [ ] 시험: 네 화면의 실패 입력이 허용 칸만 담겨 채워진다. 허용 목록에 이름이 없는 저장은 담기지 않는다. 앞 계정의 알림은 지금처럼 바로 사라진다.
- [ ] Commit `feat(frontend): 저장 실패로 남은 입력도 만료 뒤 다시 채운다`

### Task 17: 업무 히스토리와 공수(조건부)

`history-labor` 묶음(서버 저장)이 `main`에 병합된 뒤에만 한다. 이 묶음이 먼저 병합되면 `history-labor` 쪽이 아래를 함께 넣고, 이 과제는 `N/A`로 적는다.

**Files:** Modify `FE/views/work/WorkHistoryView.vue`, `FE/views/work/LaborReportView.vue`, `FE/features/auth/keptDrafts.mjs`(표). Test `frontend/tests/kept-work.test.mjs`

- 인계 창의 글 칸과 공수 항목(제목, 역할, 인원, 일수, 비율, 단가, 실제 공수)을 담는다. 인계 문서의 연락처 칸은 담지 않는다. 기준과 생성 키는 그 묶음의 API를 따른다.

### Task 18: 전체 검증과 문서

**Files:**
- Modify: `docs/design/12-decisions-and-open-issues.md`(DEC-338~343 상태, DEC-435), `docs/releases/backlog.md`(IMP-072 (4)(5), IMP-076 (3), IMP-080 ②⑱, IMP-125의 해당 부분), `docs/superpowers/specs/2026-12-29-input-safety-design.md`(상태 줄과 '계획에서 정한 것' 연결), `docs/dev-docs/07-테스트-시나리오-및-결과서.md`(새 RUN), `docs/dev-docs/13-사용자-매뉴얼.md`(만료 뒤 다시 채우기, 1시간·같은 계정)
- Create: `docs/agent/records/2026-12-29-입력-보호/`(plan·checklist·context-notes·verification, `python scripts/start_task.py`)

- [ ] **Step 1:** 백엔드 전체 시험, 프런트엔드 전체 시험, `npm run build:web`, `npm run build:admin`, API 계약 `--check`, `npm run docs:api` 뒤 변경 없음, `python -B scripts/verify_agent_kit.py`, `python scripts/docs/verify_documentation.py`. 명령·종료 코드·결과를 `verification.md`에 적는다.
- [ ] **Step 2: 브라우저 확인**(격리 MySQL + 로컬 서버). 다이어리·일정·글쓰기·채팅에서 적는 중 만료 → 안내 → 로그인 → 채움 → 저장. 390·320px과 1280px, 키보드만으로, 라이트·다크·고대비. 다른 계정 로그인, 두 창 로그아웃, 새로 고침 뒤 채움도 본다.
- [ ] **Step 3: 옛 서버와의 만남.** 새 화면을 두 API가 없는 서버에 붙여, 나누기와 프로필 저장이 '삭제됨'이 아니라 저장 실패로 보이고 입력이 남는지 본다.
- [ ] **Step 4: 앱·데스크톱**은 따로 적는다. 돌리지 못한 것(iOS·Android 실제 만료, 모바일 웹이 뒤에 둔 탭의 `sessionStorage`)은 `NOT_RUN`이다.
- [ ] **Step 5:** 수용 기준 1~6을 시험 이름이나 화면 기록에 하나씩 연결한다.
- [ ] **Step 6: Commit** `docs: 입력 보호 구현 결과와 검증을 기록`

---

## 배포와 되돌리기

- 서버를 먼저, 웹·앱을 나중에 배포한다. 되돌릴 때는 화면이 먼저다. 옮길 자료는 없다.
- 사람 연결(V26)과 휴지통(V28)은 split API를 전제로 하므로 이 묶음이 먼저 병합돼야 한다.

## 다른 묶음과 함께 고치는 파일

| 파일 | 함께 고치는 묶음 |
|---|---|
| `BE/operations/SettingsService.java` | automation-bugreport, user-2fa-sessions |
| `FE/views/auth/LoginView.vue`, `FE/components/account/AccountProfile.vue`, `FE/features/account/withdrawal.mjs` | user-2fa-sessions |
| `FE/App.vue` | record-timeline |
| `FE/views/memo/MemoInboxView.vue`, `FE/views/routines/RoutineListView.vue`, `FE/views/settings/SettingsSupportView.vue` | automation-bugreport |
| `FE/views/work/WorkHistoryView.vue`, `FE/views/work/LaborReportView.vue` | history-labor |
| `FE/components/LegalDocument.vue` | history-labor, automation-bugreport, user-2fa-sessions |
| `docs/design/12-decisions-and-open-issues.md`, `docs/dev-docs/07-테스트-시나리오-및-결과서.md`, `docs/dev-docs/13-사용자-매뉴얼.md` | 결과를 기록하는 묶음 모두 |
| `FE/features/i18n/dictionary.mjs`, `frontend/scripts/frontend-api-contract.mjs`, `docs/api/`(생성 결과), `docs/releases/backlog.md` | 모든 묶음 |

- 생성 파일(`docs/api/`)의 충돌은 손으로 고치지 않고 병합 뒤 다시 만든다.
- Task 1~4는 겹침이 적어 먼저 끝낼 수 있다. Task 6·9·13은 나중에 병합되는 쪽이 맞춘다.
