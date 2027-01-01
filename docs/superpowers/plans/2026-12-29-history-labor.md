# 루틴 히스토리·업무 히스토리·공수 계산의 계정 저장 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 시연 화면 세 개(`/routines/history`, `/work/history`, `/work/labor`)를 계정 기록으로 바꾸고 메뉴에 다시 올린다.

**Architecture:** 새 표 없이 `feature_record`에 종류 두 개(`WORK_LABOR`, `WORK_HANDOVER`)를 더한다. 누적 MD는 화면이 `GET /api/work/days`와 `summarize()`로 계산해 `/work` 공수 탭과 같은 식을 쓴다. 루틴 히스토리는 기존 이력 API를 읽기만 한다. 화면마다 얇은 뷰(로그인 안내)와 계정마다 새로 만드는 하위 컴포넌트로 나눈다.

**Tech Stack:** Java 17 / Spring Boot 4.2.1(`FeatureStore`, `FeatureInput`), Vue 3 SFC, Node test runner(`tests/helpers/ssr.mjs`), JUnit 5 + MockMvc + H2.

**Spec:** `docs/superpowers/specs/2026-12-29-history-labor-design.md` (DEC-258~DEC-261, 2026-12-29 사용자 확정)

약어: `BE/` = `backend/src/main/java/kr/timebar/diary/`, `BT/` = `backend/src/test/java/kr/timebar/diary/`, `FE/` = `frontend/src/`, `FT/` = `frontend/tests/`

## 설계와 코드를 맞춘 점

설계의 결정은 그대로다. 아래는 코드에 맞춰 구현 방법만 정한 것이다.

| # | 설계 | 코드에 맞춘 방법 |
|---|---|---|
| 1 | 화면을 `:key="session.userId"`로 다시 만든다 | `App.vue`의 `<router-view>`에는 key가 없다. `/work`처럼 뷰는 로그인 안내와 key만 갖고 내용은 하위 컴포넌트에 둔다. 설계 8절에 없던 새 파일이 생긴다(아래 작업별 Files) |
| 2 | `PUT labor`는 `items`·`version`만 받는다 | `date`·`confirmedAt`이 종류의 칸 목록에 있어 `FeatureInput.validate`는 두 칸을 허용한다. `saveDate`를 부르기 전에 서비스가 `FeatureInput.keys(body, {"items","version"})`로 확인한다 |
| 3 | 공수 문서는 기본 크기 한도 | 저장은 기본 한도(131072) 그대로. `confirm`은 서버가 `confirmedAt`을 더하므로 그만큼만 `131072 + 1024`로 준다(업무일지 이력과 같은 방식) |
| 4 | 확정·해제는 이미 원하는 상태면 지금 문서를 200으로 준다 | 받은 문서가 화면의 내용과 다를 수 있다. 확정·해제가 끝나면 화면은 초안을 남기지 않고 응답 문서로 다시 연다(`record.open`) |
| 5 | 409 두 갈래 | `RecordSave.vue`는 `state.latest`가 있으면 항상 비교를 그린다. 최신 문서에 `confirmedAt`이 있을 때는 `RecordSave` 대신 공수 화면의 안내를 그린다. `workRecord.mjs`·`RecordSave.vue`는 고치지 않는다 |
| 6 | 해제 응답의 `items`를 내 기준과 견준다 | 저장소에서 돌아온 JSON은 칸 순서가 다를 수 있다. 두 쪽 모두 `toBody`로 정리한 뒤 문자열로 견준다 |
| 7 | 이름은 일지 → WBS → '이름 없는 프로젝트' | `summarize().projects[].name`은 이름이 없으면 `projectId`를 준다. `name === projectId`면 이름이 없는 것으로 본다 |
| 8 | 기간 고르기 문구는 `/work`와 같다 | `PeriodPicker.vue`에 `options` prop(기본값은 지금의 `PERIODS`)을 더하고, `usePeriod.mjs`의 `problemOf`를 내보내 함께 쓴다. 저장 키와 상태는 새 모듈에 따로 둔다 |
| 9 | 인계 목록 `page`·`size` | 웹의 PDF 내보내기는 누른 순간에 창을 열어야 해서 목록이 전체 문서를 준다. 화면은 `page=0`만 쓰고 '더 보기'로 `size`를 20씩 100까지 늘린다. 쪽을 이어 붙이지 않아 삭제 뒤에 빠지거나 겹치는 문서가 없다 |
| 10 | `confirmedAt`이 요청 스키마에 새는지(10절) | 샌다. 계약 스크립트에서 `WORK_LABOR`는 요청 스키마를 따로 적는다(Task 3) |
| 11 | `valueOf`가 모르는 종류를 만나는지(10절) | `FeatureType.valueOf`는 `BackupService`가 자기 `TYPES`의 백업 기록에만 쓴다. 두 종류는 백업 대상이 아니어서 만나지 않는다 |
| 12 | 공수 화면의 CSS | `.labor-input`은 `WbsView.vue`도 쓰고 `touch-targets-imp026` 시험이 지킨다. 남긴다. `.labor-grid`는 이 화면만 쓰므로 새 배치로 바꾸면 `styles.css`에서 지운다 |

설계 8절에 없지만 함께 바뀌는 시험: `browser-check-fixes`의 IMP-016, `inline-style-budget`(`BUDGET` 낮춤), `save-blob`의 안내 문구 시험, `menu-model:60-81,95`의 숨긴 경로 예시.

## Global Constraints

- 작업 위치는 이 워크트리(`vue-timeflow-wt-history-labor`)뿐이다. 모든 셸 명령은 `set -e; cd "<워크트리>"`로 시작한다. 원본 폴더 `vue-timeflow`와 다른 워크트리는 읽지도 고치지도 않는다.
- **Flyway 마이그레이션이 없다.** 번호를 쓰지 않는다. 구현하다 표가 필요해 보이면 멈추고 알린다. RUN·IMP 번호는 병합할 때의 다음 빈 번호다(배정: RUN-421~424, IMP-130~134).
- 바꾸지 않는 파일: `AccountPurge`, `SettingsService`, `BackupService`, `ScheduleService`, `FE/router/index.js`, `FE/store/workPrivacy.js`, `FE/components/workreport/{workRecord.mjs,RecordSave.vue}`.
- 업무일지 MD를 WBS의 md나 실제 시간과 더하지 않는다(DEC-130). `/api/routines` 위에 만들지 않는다.
- 업무 내용을 브라우저 저장소에 두지 않는다. 예외는 `timeflow.work.history.range`의 `{userId, from, to}`뿐이다. 접근 기록(`logAccess`)에는 제목·인수자·내용을 넣지 않는다.
- 확정 여부와 소유자는 서버가 저장된 행과 토큰으로 판단한다. 화면 값에 기대지 않는다. 다른 계정의 ID는 404다.
- 관리자 API 코드가 사용자 앱 번들에 들어가지 않는다. `FT/user-build-no-admin.test.mjs`가 통과해야 한다.
- 화면을 고치기 전에 `DESIGN.md`를 처음부터 읽는다. `Tb*` 컴포넌트와 토큰만 쓰고 인라인 `style`, 임의 색·간격을 더하지 않는다. 신호색은 쓰지 않는다. 놓친 루틴에 위험 색을 쓰지 않는다. 한 화면의 primary 단추는 하나다. 토스트를 쓰지 않는다.
- 새 문구는 같은 커밋에서 `FE/features/i18n/dictionary.mjs`에 영어를 넣는다. 이미 있는 키는 다시 쓰고, 안 쓰게 된 키는 다른 곳에서 안 쓰는지 검색한 뒤 지운다.
- 새 소스 파일의 첫 줄(SFC는 `<script setup>` 바로 아래)에 한국어 설명 주석 한 줄을 둔다.
- 각 작업은 전체 시험이 통과한 상태로 끝난다. 화면이 바뀌어 깨지는 시험은 그 작업에서 고친다. 시험을 약하게 하지 않는다. 없앤 동작의 단언만 지우고 지운 이름과 이유를 보고한다.
- 공개 저장소다. 약점·비밀값·실제 연락처를 코드·문서·커밋에 적지 않는다. 시험 자료는 가짜 값만 쓴다.
- 이 맥에는 `python` 명령이 없다. `python3`를 쓴다.
- 커밋 메시지 끝에 저장소의 공동 작성자 줄을 붙인다. 푸시·병합·배포는 요청받은 것만 한다.

## Review Focus

1. 확정된 달에 다른 기기가 저장을 보냈다: 409이고 저장된 내용은 그대로다. 화면은 적던 값을 남기고 [확정 해제][최신 내용 보기]를 준다.
2. 확정 해제 뒤 자동 저장: 해제 응답의 항목이 내가 고치기 시작한 항목과 같을 때만 바로 저장한다. 하나라도 다르면 비교를 보인다.
3. 확정 응답을 잃고 다시 눌렀다: 200이고 화면은 응답 문서를 보인다.
4. 프로젝트가 하나인 날이 업무 히스토리 합계에 든다. 같은 기간의 `/work` 공수 탭과 숫자가 같다.
5. 인계 문서를 저장한 뒤 내보내기를 취소하거나 결과를 모른다: 문서가 목록에 남고 다시 내보낼 수 있다.
6. 루틴을 빠르게 두 번 바꿨다: 늦게 온 앞 응답이 화면을 덮지 않는다.
7. 금액 표시를 끄고 공수표를 저장했다: 저장한 단가가 그대로 남는다.

---

### Task 1: 공수 월 문서 API

**Files:**
- Modify: `BE/feature/FeatureType.java`(`WORK_CLASSIFY` 아래), `BE/feature/FeatureInput.java`(`:117-124` switch), `BE/work/WorkLogService.java`, `BE/work/WorkLogController.java`
- Create: `BT/work/WorkLaborHttpTest.java`(틀은 `WorkLogHttpTest`: `@SpringJUnitConfig(FeatureTestConfig.class)`, `standaloneSetup`)

**Interfaces:**
- Produces: `GET·PUT /api/work/labor/{month}`, `POST /api/work/labor/{month}/confirm`, `POST /api/work/labor/{month}/unlock`(설계 6-2). `WorkLogController` 생성자는 지금처럼 `WorkLogService` 하나만 받는다.
- 문서: `{id, date:"YYYY-MM-01", items, confirmedAt?, version, createdAt, updatedAt}`

- [ ] **Step 1: 실패하는 시험** `WorkLaborHttpTest`

```java
@Test void 저장한_달만_돌려주고_없는_달은_null이다()
@Test void 다른_계정의_같은_달과_섞이지_않는다()
@Test void 달_형식이_아니면_400이다()                       // "2026-13", "2026-1", "2026-12-01", "abcd-ef"
@Test void 본문은_items와_version만_받는다()                 // date, confirmedAt, 모르는 칸 → 400. items가 없거나 null → 400
@Test void 항목의_칸별_한도를_지킨다()                       // 아래 표를 @ParameterizedTest로
@Test void 단가를_안_보내면_칸이_없고_0을_보내면_0이다()
@Test void version이_다르거나_첫_저장이_겹치면_409다()       // 있는 달에 version 없이 PUT, 옛 version, 없는 달에 version=3은 새로 만든다(saveLog와 같다)
@Test void 확정한_달의_저장은_409이고_내용이_그대로다()
@Test void 해제하면_다시_저장된다()
@Test void 확정과_해제를_다시_보내면_version과_무관하게_200이다()
@Test void 항목이_없으면_확정이_400이고_문서가_없으면_404다()
@Test void 옛_version의_확정과_해제는_409다()
@Test void 최대_크기의_문서를_저장하고_확정한다()             // 100행, id 36자, projectId 26자, title 한글 200자, role 한글 100자
@Test void 항목_101개는_400이다()
```

항목의 경계 값(통과 / 400): `id` 100자 / 없음·빈칸·101자·문서 안 중복. `title` 200자 / 빈칸·201자. `role`·`projectId` 100자 / 101자. `people` 1, 100 / 0, 101, 1.5, "1". `days` 1, 31 / 0, 32. `ratio` 1, 100 / 0, 101. `rate` 0, 100000000 / -1, 100000001, 1.5. `actualMd` 0, 0.25, 3100 / -0.01, 3100.01, 0.001, 없음. 항목의 모르는 칸 / 400.

- [ ] **Step 2:** `cd backend && ./gradlew test --tests '*WorkLaborHttpTest' --console=plain` → FAIL
- [ ] **Step 3: 구현**

`FeatureType`:

```java
// 공수 계산표(한 달 1건, record_id=그 달 1일). confirmedAt은 서버만 넣고 뺀다
WORK_LABOR("date items confirmedAt", "date items"),
```

`FeatureInput`: `WORK_LABOR_LIMIT = 100`과 `case WORK_LABOR -> validateLabor(body);`. `manDay`의 소수 검사를 `decimals(row, key, min, max)`로 뽑아 함께 쓴다(문구는 지금과 같게 둔다).

```java
private static void validateLabor(Map<String, Object> body) {
    var ids = new HashSet<Object>();
    for (var row : elements(body, "items", WORK_LABOR_LIMIT, Set.of("id", "title", "role", "projectId", "people", "days", "ratio", "rate", "actualMd"))) {
        elementText(row, "id", 100, true); elementText(row, "title", 200, true);
        elementText(row, "role", 100, false); elementText(row, "projectId", 100, false);
        if (!ids.add(row.get("id"))) fail("항목 id가 겹칩니다.");
        number(row, "people", 1, 100, true); number(row, "days", 1, 31, true); number(row, "ratio", 1, 100, true);
        if (row.get("rate") != null) number(row, "rate", 0, 100_000_000, true);
        decimals(row, "actualMd", 0, 3100);
    }
}
```

`WorkLogService`(세 변경 요청 모두 `@Transactional(isolation = Isolation.READ_COMMITTED)`, 조회는 `readOnly`):

```java
public Map<String, Object> saveLabor(String user, String month, Map<String, Object> body) {
    String date = laborDate(month);
    // date·confirmedAt은 종류의 칸이라 validate가 막지 않는다. 둘 다 서버가 정한다
    FeatureInput.keys(body, Set.of("items", "version"));
    var old = store.lockIfPresent(user, FeatureType.WORK_LABOR, date);
    if (old.isPresent() && old.get().get("confirmedAt") != null) throw new ApiException(ErrorCode.CONFLICT, "확정한 달입니다. 확정을 해제한 뒤 저장해주세요.");
    var saved = records.saveDate(user, FeatureType.WORK_LABOR, date, body);
    if (old.isEmpty() && ((Number) saved.get("version")).longValue() != 1) throw new ApiException(ErrorCode.CONFLICT, "다른 요청에서 변경되었습니다. 다시 조회해주세요.");
    return saved;
}
/** 순서: 잠금(없으면 404) → 이미 그 상태면 지금 문서 → version(409) → 확정이면 항목 확인(400) → 저장. */
public Map<String, Object> confirmLabor(String user, String month, Map<String, Object> body, boolean confirmed)
```

  - `laborDate`: `\d{4}-\d{2}`가 아니면 400, `FeatureInput.date(month + "-01")`로 달을 확인한다.
  - `confirmLabor`: 본문은 `version`만 받는다. `FeatureStore.payload(row)`를 복사해 `confirmedAt`(`Instant.now().toString()`)을 넣거나 빼고 `store.replace(user, type, date, version, payload, 131072 + 1024)`로 저장한다.

- [ ] **Step 4:** 위 시험과 `--tests '*WorkLog*'` PASS, 이어 `./gradlew test --console=plain` PASS
- [ ] **Step 5:** 커밋 `feat(work): 공수 월 문서 저장·확정·해제 API`

### Task 2: 인계 문서 API

**Files:**
- Modify: `BE/feature/{FeatureType,FeatureInput}.java`, `BE/records/RecordService.java`(3인자 `create`), `BE/work/{WorkLogService,WorkLogController}.java`
- Create: `BT/work/WorkHandoverHttpTest.java`

**Interfaces:**
- Consumes: Task 1의 `decimals`
- Produces: `GET /api/work/handovers?page&size`, `POST /api/work/handovers`(+`Idempotency-Key`, 201), `DELETE /api/work/handovers/{id}?version=`(204). 목록의 `items`는 전체 문서다. 수정 API와 단건 조회 API는 없다.

- [ ] **Step 1: 실패하는 시험** `WorkHandoverHttpTest`

```java
@Test void 만들면_201이고_목록_맨_앞에_전체_내용으로_나온다()
@Test void 쪽과_크기를_지킨다()                                 // size 0, 101, page -1 → 400. total은 전체 수
@Test void 같은_키로_다시_보내면_처음_문서를_준다()
@Test void 같은_키의_다른_본문은_409다()
@Test void 같은_키의_문서를_지운_뒤_다시_보내면_404다()
@Test void 문서_101번째는_409이고_같은_키_재전송은_세지_않는다()   // 100건에서 100번째 키 재전송 → 201·같은 id
@Test void 칸별_한도와_모르는_칸을_거절한다()
@Test void 기간은_순서가_맞고_400일까지다()                      // 400일 통과, 401일·역순·형식 오류 400
@Test void 다른_계정의_문서는_목록에_없고_삭제가_404다()
@Test void 옛_version의_삭제는_409다()
@Test void 최대_크기의_문서를_저장하고_읽는다()                   // 항목 100개, name 한글 200자, tasks 한글 1000자, 긴 글 3칸 한글 5000자
@Test void 계정_내려받기에_두_종류가_들어간다()                   // SettingsService.export 결과의 work_labor, work_handover
```

경계 값(통과 / 400): `title` 200자 / 빈칸·201자. `receiver` 100자 / 빈칸·101자. `author` 없음·100자 / 101자. `items` 1, 100개 / 0, 101개·없음. 항목 `name` 200자 / 빈칸, `md` 0, 400, 12.25 / -1, 400.01, 0.001, `tasks` 1000자 / 1001자. `pending`·`contacts`·`cautions` 5000자 / 5001자.

- [ ] **Step 2:** `./gradlew test --tests '*WorkHandoverHttpTest' --console=plain` → FAIL
- [ ] **Step 3: 구현**

```java
// FeatureType: 인수인계 문서. 저장한 때의 이름·MD·작업 제목을 그대로 담고 고치지 않는다
WORK_HANDOVER("title receiver author from to items pending contacts cautions", "title receiver from to items"),
```

  - `FeatureInput`: `LONG_TEXTS`에 `pending contacts cautions`를 더하고, `case WORK_HANDOVER`에서 `receiver`·`author` 100자, 긴 글 세 칸 5000자, `range(from, to)`와 400일(`WorkLogService.MAX_DAYS`와 같은 값), `items` 1~100개를 확인한다.
  - `RecordService.create` 3인자, `CONTACT` 분기 다음:

```java
if (type == FeatureType.WORK_HANDOVER) {
    // shortcut: 100건 검사는 잠금 없이 센다. 동시 요청으로 한두 건 넘을 수 있다. 정확한 한도가 필요해지면 계정 행을 잠근다
    if (store.ids(user, type).size() >= 100) throw new ApiException(ErrorCode.CONFLICT, "문서는 100건까지 저장해요. 지난 문서를 지워 주세요.");
    // 한도 안의 한글 문서가 기본 128 KiB를 넘는다
    return store.create(user, type, UlidGenerator.newUlid(), data, 1 << 20);
}
```

  - `WorkLogService`: `handovers`는 `records.list(user, type, null, null, null, null, page, size)`, `createHandover`는 `records.create(user, type, body, key)`, `deleteHandover`는 `records.delete`. 셋 다 한 줄이다.
  - 컨트롤러의 `Idempotency-Key` 받는 모양은 `CareerController`와 같게 한다.

- [ ] **Step 4:** 시험 PASS, 전체 백엔드 시험 PASS
- [ ] **Step 5:** 커밋 `feat(work): 인계 문서 저장·목록·삭제 API`

### Task 3: API 계약과 명세

계약 시험은 이미 생성된 `docs/api`만 읽으므로 Task 1·2는 시험이 통과한 채 끝난다. 생성 스크립트의 `--check`는 Task 1부터 이 작업이 끝날 때까지 맞지 않는 것이 정상이다.

**Files:**
- Modify: `frontend/scripts/frontend-api-contract.mjs`, `FT/frontend-api-contract.test.mjs`
- Generate: `docs/api/frontend-backend-2026-10-10/{catalog.md,specification.md,openapi.json,operations.json}`, `docs/api/current-api-inventory.md`

**Interfaces:**
- Produces: 새 작업 7개(414 → 421. 다른 묶음이 먼저 병합되면 그만큼 다르다). 스키마 `WorkLaborItem`, `WorkHandoverItem`, `WORK_LABORUpsert`(`items`·`version`만), `WORK_LABORResponse`, `WORK_HANDOVERCreate`, `WORK_HANDOVERResponse`

- [ ] **Step 1: 실패하는 시험**

```js
test('공수 저장의 요청 스키마는 items와 version뿐이고 확정 시각은 응답에만 있다')   // additionalProperties false, 응답의 confirmedAt은 date-time
test('공수·인계 항목 스키마의 한도가 서버와 같다')                                  // 설계 6-2·6-3 표
test('인계 문서 생성은 Idempotency-Key를 적고 목록은 쪽 응답이다')
test('확정·해제 요청은 version만 받는다')
```

- [ ] **Step 2:** `cd frontend && node --test tests/frontend-api-contract.test.mjs` → FAIL
- [ ] **Step 3: 구현.** 종류 반복문(`:107`)에 두 종류의 `items`·긴 글(5000)·`receiver`/`author`(100) 분기를 더한다. `WORK_LABOR`는 `Create`·`Update`를 만들지 않고 `Upsert`를 `object({ items, version }, ['items'])`로 바꾼다. `confirmedAt`은 응답에서만 `date-time`이다. 요청 맵(`:221`), 응답 맵(`:428` 근처, 조회는 `orNull`, 목록은 `pageOf`), 설명(`:503` 근처: 확정이면 409, 이미 그 상태면 200, 100건 409, 크기 한도)을 더한다.
- [ ] **Step 4:** `node scripts/frontend-api-contract.mjs` → 생성, `node scripts/frontend-api-contract.mjs --check` → 종료 0. `node scripts/api-inventory.mjs` → 생성, `--check` → 종료 0. 생성 차이에 이 묶음 것만 있는지 `git diff --stat docs/api`로 본다. 시험 PASS
- [ ] **Step 5:** 커밋 `docs(api): 공수·인계 문서 계약과 명세`

### Task 4: 화면용 클라이언트와 계산 모듈

**Files:**
- Modify: `FE/features/work/workDaysClient.mjs`, `FT/work-days-client.test.mjs`
- Create: `FE/features/work/labor.mjs`, `FE/features/work/handover.mjs`, `FE/features/records/routineHistory.mjs`, `FT/work-labor.test.mjs`, `FT/work-history.test.mjs`, `FT/routine-history.test.mjs`(이 작업은 순수 함수 부분만. 화면 시험은 Task 5~7에서 같은 파일에 더한다)

**Interfaces:**

```js
// workDaysClient.mjs
labor(month), saveLabor(month, { items, version }), confirmLabor(month, version), unlockLabor(month, version)
handovers(size), createHandover(body, idempotencyKey), removeHandover(id, version)

// labor.mjs
MAX_ROWS = 100
toDraft(record)            // { items: [{ id, title, role, projectId, people, days, ratio, rate, actualMd }] } 칸 순서 고정, 없는 값은 ''
toBody(draft)              // 글 앞뒤 공백 정리, 빈 role·projectId·rate는 뺀다
sameItems(a, b)            // JSON.stringify(toBody(a)) === JSON.stringify(toBody(b))
rowProblems(row)           // 범위 밖이거나 빈 칸 이름의 Set
plannedMd(row)             // 소수 둘째 자리. 문제가 있으면 null
totals(rows)               // { planned, actual, diff, cost, pending, ratio }. planned 0이면 ratio null
byProject(rows)            // projectId로, 없으면 title로 묶는다
withRate(row, rates)       // rate가 ''일 때만 그 projectId의 단가를 채운다. 0은 빈 값이 아니다
logEffort(summary, row, rows) // { md, kind: 'none'|'same'|'fill'|'replace', overlap, left }  left = 나누지 않았거나 비어 있는 날 수

// handover.mjs
projectName(project, titles)          // 일지 이름 → WBS 제목 → '이름 없는 프로젝트'
handoverItems(projects, titles)       // [{ projectId, name, md, tasks }] tasks는 전체 제목을 ', '로 이어 1000자까지
secretCount(doc)                      // pending·contacts·cautions에서 isSecretLine인 줄 수
handoverSections(doc)                 // sectionsToHtml에 넘길 값. 비밀번호로 보이는 줄은 뺀다

// routineHistory.mjs
historyWeeks(items, from, to)         // 월요일 시작 53주 × 7일. status: done|missed|skipped|pending|none|outside
monthlyHistory(items)                 // [{ month, total, done, missed, skipped }] 최신 달 먼저. total = done + missed(서버의 total과 같은 뜻)
```

- [ ] **Step 1: 실패하는 시험**
  - `work-days-client`: 위 메서드의 경로·메서드·본문·헤더. `saveLabor`에 읽은 문서를 통째로 넘겨도 `items`·`version`만 나간다(`date`·`confirmedAt`·`id`·시각이 없다).
  - `work-labor`: `toDraft(toBody(x))`가 칸 순서와 무관하게 같다, `rate` 빈 값은 빠지고 0은 남는다, 단가 한 번 채우기(빈 값만, 0·적은 값·프로젝트 바꿈은 그대로), 1억 원을 넘는 단가가 채워지면 그 칸이 문제로 잡힌다, 산정 0이면 비율 null, 비용은 실제 MD × 일단가, 편차 0.5 미만은 일치, `logEffort`의 네 종류와 겹침·빠진 날.
  - `work-history`: 프로젝트가 하나인 날이 합계에 든다(`summarize` 결과로), 이름 세 단계와 ID가 나오지 않는 것, 작업 제목 1000자 자르기, 비밀번호로 보이는 줄이 내보낼 값에서 빠지고 수가 맞는다, 담당자 줄(`API 문의 - 민준 (minjun@timebar.kr)`)은 빠지지 않는다, 문서 값의 `<b>`가 글자로 나온다(`sectionsToHtml`까지).
  - `routine-history`: 격일 루틴이 제 날짜 자리에 놓인다, 회차가 아닌 날은 `none`, 기간 밖은 `outside`, 365일이 53주, 월 합계가 `items` 수와 맞는다.
- [ ] **Step 2:** `node --test tests/work-days-client.test.mjs tests/work-labor.test.mjs tests/work-history.test.mjs tests/routine-history.test.mjs` → FAIL
- [ ] **Step 3:** 구현. 날짜 계산은 `workSummary.mjs`의 `addDays`·`weekStart`를 쓴다. `saveLabor`는 `put()`을 쓰지 않고 두 칸만 골라 보낸다. 새 의존성은 없다.
- [ ] **Step 4:** 시험 PASS, 전체 프런트 시험 PASS
- [ ] **Step 5:** 커밋 `feat(work): 공수·인계 문서 클라이언트와 계산 모듈`

### Task 5: 루틴 히스토리 화면

**Files:**
- Modify: `FE/views/routines/RoutineHistoryView.vue`(얇은 뷰로), `FE/features/i18n/dictionary.mjs`, `FT/{routine-history,inline-style-budget}.test.mjs`
- Create: `FE/components/routines/RoutineHistoryPanel.vue`

**Interfaces:**
- Consumes: `historyWeeks`, `monthlyHistory`, `routineStore`(`store/appState.js`), `GET /api/routine-records/{id}/history?from&to`

- [ ] **Step 1: 실패하는 시험** (`tests/helpers/ssr.mjs`의 `render`·`mount`)

```js
test('로그아웃이면 로그인 안내만 있고 요청하지 않는다')
test('주소의 ?id 루틴을 고르고, 없거나 모르는 id면 첫 루틴이다')
test('달성률·현재 연속·최장 연속은 서버 값 그대로다')
test('total이 0이면 달성률은 기록 없음이고 0%가 아니다')
test('루틴을 바꾸면 늦게 온 앞 응답을 버린다')
test('이력이 404면 목록을 한 번 다시 읽고 첫 루틴을 고른다')
test('다시 고른 루틴도 404면 되풀이하지 않고 오류와 다시 시도를 보인다')
test('이력을 못 읽으면 오류와 다시 시도가 있다')
test('루틴이 없으면 /routines로 가는 루틴 만들기가 있다')
test('중지한 루틴은 고를 수 있고 중지 배지가 있다')
test('칸 영역은 role=img와 수행·놓침·쉼 수의 이름을 갖고 키보드로 스크롤된다')
test('예시 문구와 고정 수치가 없다')
```

- [ ] **Step 2:** `node --test tests/routine-history.test.mjs` → FAIL
- [ ] **Step 3: 구현**
  - 뷰: `<TbStateView v-if="!session.userId" state="login" …>` / `<RoutineHistoryPanel v-else :key="session.userId" />`. 모양은 `WorkReportView.vue`와 같다.
  - 패널: 기간은 `dayBoundary.settled()` 뒤 `today()`에서 364일 전부터. 요청은 `WorkReportTabs.vue`처럼 연 계정에 묶는다. 선택을 바꾸면 `router.replace({ query: { id } })`.
  - 404 뒤의 자동 다시 읽기는 한 번뿐이다. 또 404면 오류 상태로 멈추고, 이력을 읽었거나 사용자가 루틴을 고르거나 '다시 시도'를 누르면 다시 셀 수 있다.
  - 칸: 열 = 주, 행 = 요일. 12px, 간격 `--sp-2`. 수행 = 채움, 놓침 = 테두리와 사선, 쉼 = 가운데 점, 아직 = 점선 테두리. 범례에 글자를 함께 둔다. 처음에 스크롤을 오른쪽 끝으로 옮긴다. CSS는 이 파일에 `scoped`로 둔다(`.heat-cells`는 `PatternHeatmapCalendar.vue`가 쓰므로 그대로).
  - 월별 요약은 `ReportTable.vue`(`components/workreport`)를 쓴다. 열은 월·회차·수행·놓침·쉼이고 숫자 열은 `num`이다.
  - 안내 문장(5-4)은 지표 아래에 늘 보인다.
  - 쓰지 않게 된 문구를 사전에서 지우고 `BUDGET`을 줄어든 만큼 낮춘다.
- [ ] **Step 4:** 시험 PASS, 전체 프런트 시험 PASS, `npm run build:web` 성공. 1440·390·320px에서 페이지 가로 넘침이 없는지 화면으로 본다
- [ ] **Step 5:** 커밋 `feat(routines): 루틴 히스토리를 계정 이력으로 보인다`

### Task 6: 업무 히스토리와 인계 문서 화면

**Files:**
- Modify: `FE/views/work/WorkHistoryView.vue`(얇은 뷰로), `FE/components/workreport/PeriodPicker.vue`(`options` prop), `FE/components/workreport/usePeriod.mjs`(`problemOf` 내보내기만), `FE/features/i18n/dictionary.mjs`, `FT/{work-history,browser-check-fixes,tb-modal-batch2,doc-export,save-blob,desktop-save,inline-style-budget}.test.mjs`
- Create: `FE/components/workhistory/{WorkHistoryPanel.vue,HandoverDialog.vue,useHistoryPeriod.mjs}`

**Interfaces:**
- `useHistoryPeriod(client, userId)`는 `PeriodPicker`가 쓰는 모양(`state{id,from,to,problem,status}`, `pick`, `setRange`, `load`)과 `summary`를 준다. id는 `past-year`(기본, 오늘-364 ~ 오늘), `this-year`(1월 1일 ~ 오늘), `custom`이다.
- `WorkHistoryPanel`: `docs`, `notice`, `sent`, `exporting`, `exportDoc(doc, kind)`, `removeDoc(doc)`
- `HandoverDialog`: props `client`, `from`, `to`, `summary`, `titles`. emits `saved(record)`, `close`

- [ ] **Step 1: 실패하는 시험**

```js
// work-history.test.mjs에 더한다
test('로그아웃이면 로그인 안내만 있다')
test('같은 자료·기간이면 프로젝트별 MD가 /work 공수 탭과 같다')
test('기간은 직접 고른 날짜 둘만 계정 id와 함께 timeflow.work.history.range에 남고 /work의 키를 바꾸지 않는다')
test('다른 계정이 남긴 기간은 쓰지 않는다')
test('기간 오류 문구는 /work와 같다')                           // 빈 날짜, 순서, 401일
test('나누지 않은 날이 있으면 수와 /work 링크가 있다')
test('업무일지와 문서 목록의 실패를 따로 보이고 따로 다시 읽는다')
test('기록이 없으면 생성 단추를 끄고 이유를 보인다')
test('저장은 Idempotency-Key를 보내고, 같은 내용의 재시도는 같은 키, 바꾼 내용은 새 키다')
test('저장에 실패하면 창과 입력이 남고 role=alert로 알린다')
test('100건이면 서버가 준 안내를 보인다')
test('비밀번호로 보이는 줄이 있으면 저장 전에 수를 알리고 묻는다. 취소하면 보내지 않는다')
test('작성자는 세션 별명, 작성일은 계정의 오늘이다')
test('접근 기록에 제목·인수자가 없고, 저장과 내보내기를 따로 적는다')
test('기간을 바꾸면 그 기간으로 다시 계산해 모두 선택하고, 늦은 응답은 버린다')
test('지운 뒤 목록을 다시 읽고 포커스를 목록 제목으로 옮긴다')
test('더 보기는 20건씩 100건까지 늘린다')
```

- [ ] **Step 2:** `node --test tests/work-history.test.mjs` → FAIL
- [ ] **Step 3: 구현**
  - 배치와 상태는 설계 5-2의 그림과 표를 그대로 따른다. primary 단추는 '인수인계 문서 생성' 하나다. 600px 아래에서는 프로젝트와 문서를 카드로 쌓는다.
  - 지표의 문서 수는 응답의 `total`이다. 화면의 주요 작업은 5개까지, 문서에는 전체 제목을 담는다.
  - 창은 `TbModal`(`:dirty`)이다. 칸은 설계 5-2, 입력마다 서버 한도와 같은 `maxlength`를 둔다. 포함할 프로젝트가 0개이거나 100개를 넘으면 저장을 끄고 이유를 보인다. 미리보기는 `handoverSections` 결과다.
  - 저장이 끝나면 `logAccess('인수인계 문서 생성')`, 창을 닫고 목록을 다시 읽고 `role="status"`로 알린다.
  - `exportDoc`은 이미 읽은 문서로 본문을 만들어 **`await` 없이 바로** `exportPdf`·`exportWord`를 부른다. `exporting` 잠금 하나를 모든 줄이 함께 쓴다. `ok`이고 `cancelled`가 아니면 `logAccess('인수인계 문서 내보내기')`. 결과 문구는 `savedText`, 워터마크는 `타임바 다이어리 · {별명} · {오늘}`(보안 설정을 켠 경우)이다.
  - 비밀번호로 보이는 줄이 있는 문서의 줄에는 내보낼 때 빠지는 수를 보인다.
  - 도움말의 '누적 시간'·'템플릿' 용어는 '누적 MD' 하나로 바꾼다. PDF·Word 안내(`form-note`) 문장은 문서 목록 쪽으로 옮긴다.
- [ ] **Step 4: 기존 시험 고치기**
  - `browser-check-fixes`: BUG-008(업무 히스토리 예시 문구) 시험을 지우고, 예시 문구와 '지수'·`2026-08`이 없다는 단언으로 바꾼다.
  - `tb-modal-batch2`: 경로를 `components/workhistory/HandoverDialog.vue`로. `input-field`는 7개(제목, 인수자, 시작, 끝, 진행중, 담당자, 주의사항). 작성 중 닫기 확인은 유지한다. 창은 열 때마다 새로 만들어지므로 `openCreate`가 없다. `:dirty="JSON.stringify(draft) !== pristine"`은 그대로 두고, `openCreate` 단언은 `HandoverDialog.vue`가 처음 값으로 `pristine`을 정한다는 단언으로 바꾼다(기간에 맞춰 프로젝트가 자동으로 채워진 것은 작성으로 보지 않는다).
  - `doc-export`(두 시험), `save-blob`(업무 히스토리, 안내 문구, 잠금 목록), `desktop-save`: `mount('components/workhistory/WorkHistoryPanel.vue')`와 `exportDoc(문서, 형식)`으로 바꾼다. 취소·실패·결과 모름에서 **문서가 목록에 남고 다시 내보낼 수 있다**를 단언한다. Android 두 번 누르기와 내보내는 중 잠금 단언은 유지한다.
- [ ] **Step 5:** 전체 프런트 시험 PASS, `npm run build:web` 성공. `/work`의 기간 고르기가 전과 같은지 확인
- [ ] **Step 6:** 커밋 `feat(work): 업무 히스토리를 업무일지로 누적하고 인계 문서를 계정에 저장한다`

### Task 7: 공수 계산 화면

**Files:**
- Modify: `FE/views/work/LaborReportView.vue`(얇은 뷰로), `FE/features/i18n/dictionary.mjs`, `FE/styles.css`(`.labor-grid` 삭제), `FT/{work-labor,browser-check-fixes,confirm-work,terms-help,tb-modal-batch3,inline-style-budget}.test.mjs`
- Create: `FE/components/labor/LaborSheet.vue`

**Interfaces:**
- Consumes: `labor.mjs`, `workRecord`(key = `YYYY-MM`), `RecordSave.vue`, `ConflictCompare`, `client.rates()`, `client.days()`, `summarize()`, `wbsNodes`

- [ ] **Step 1: 실패하는 시험**

```js
// work-labor.test.mjs에 더한다
test('로그아웃이면 로그인 안내만 있다')
test('처음은 계정의 이번 달이고 달마다 따로 읽는다')
test('저장하지 않은 입력이 있으면 달을 옮기거나 떠나기 전에 묻는다')
test('저장은 items와 version만 보낸다')
test('확정한 달은 입력·추가·저장·불러오기·삭제가 없고 확정 시각과 확정 해제가 있다')
test('저장하지 않았거나 항목이 없으면 확정을 끄고 이유를 보인다')
test('확정·해제가 끝나면 응답 문서를 그린다')                       // 응답 items가 화면과 다른 경우 포함
test('409 뒤 최신 문서가 확정됐으면 입력을 남기고 확정 해제와 최신 내용 보기를 준다')
test('409 해제: 최신 항목이 내 기준과 같으면 받은 version으로 바로 저장한다')   // 응답 JSON의 칸 순서를 섞는다
test('409 해제: 최신 항목이 다르면 저장하지 않고 비교를 보인다')
test('확정되지 않은 409는 일반 비교를 보인다')
test('확정·해제의 409는 최신 문서를 다시 그리고 알린다')
test('불러오기: 공수가 없거나 0이면 행을 바꾸지 않고 알린다')
test('불러오기: 0보다 큰 다른 값은 묻고, 같은 프로젝트의 다른 행이 있으면 겹침을 함께 알린다')
test('불러오기는 저장을 누르기 전까지 서버에 보내지 않는다')
test('프로젝트 없는 행은 불러오기를 끈다')
test('금액 표시가 꺼졌거나 못 읽으면 단가·비용이 없고 안내가 있다. 저장한 단가는 그대로 보낸다')
test('빈 칸·범위 밖은 aria-invalid, 산정 MD는 —, 저장은 꺼진다')
test('100행이면 추가를 끄고 이유를 보인다')
test('시연 문구와 고정 행이 없고 역할은 적은 그대로 보인다')
```

- [ ] **Step 2:** `node --test tests/work-labor.test.mjs` → FAIL
- [ ] **Step 3: 구현**

```js
const record = workRecord({ read: (month) => client.labor(month), write: (month, body) => client.saveLabor(month, body), toDraft, toBody })
const locked = computed(() => !!record.state.record?.confirmedAt)
// 다른 곳에서 확정해 저장이 409가 된 상태. 이때는 RecordSave 대신 안내를 그린다
const confirmedElsewhere = computed(() => !!record.state.latest?.record?.confirmedAt)

// 고친 것이 없을 때만 누를 수 있다. 이미 그 상태였으면 내용이 다를 수 있어 응답으로 다시 연다
async function setConfirmed(on) {
  const send = (version) => (on ? client.confirmLabor : client.unlockLabor)(record.state.key, version)
  if (await record.submit(send, record.state.draft)) record.open(record.state.record)
  else if (record.state.latest) { record.open(record.state.latest.record); /* role=status: 최신 내용을 불러왔어요 */ }
}
async function unlockAndSave() {
  const latest = await client.unlockLabor(record.state.key, record.state.latest.record.version) // 409면 다시 읽어 latest를 바꾼다
  record.state.latest = { record: latest, draft: toDraft(latest) }
  if (sameItems(JSON.parse(record.state.base), record.state.latest.draft)) return record.keepMine()
}
```

  - 확정한 달에는 `RecordSave`가 없으므로 확정·해제의 실패(`state.failure`, `detail`)는 확정 띠 옆에 `role="alert"`로 보인다.
  - `unlockAndSave`는 진행 중 잠금(`busy`)을 두고, 요청 뒤 화면이 사라졌거나 달이 바뀌었으면 아무것도 하지 않는다. 실패하면 입력을 남기고 `role="alert"`로 알린다.
  - 배치·상태는 설계 5-3의 그림과 표를 따른다. `/work`와 같은 떠나기 확인(`onBeforeRouteLeave`, `beforeunload`, `sessionNotice.lostDraft`)을 쓴다. primary 단추는 확정하기 전에는 '저장'이고 추가·확정은 보조다.
  - 숫자 입력은 `.labor-input`을 쓰고 `inputmode`를 준다. 실제 MD의 `step`은 0.01이다. 새 배치 CSS는 이 파일에 `scoped`로 두고 `max-width: 839.98px`·`599.98px`만 쓴다.
  - 삭제한 프로젝트가 걸린 행은 선택 칸에 '이름 없는 프로젝트'로 남기고 값을 지우지 않는다.
  - 행 삭제 확인: 제목은 지금 문구, 설명은 '저장해야 계정에 반영돼요'.
  - 확정 시각은 계정 시간대로 보인다(`formatDate`와 `dayBoundary.state.timeZone`).
- [ ] **Step 4: 기존 시험 고치기**(읽는 파일을 `components/labor/LaborSheet.vue`로)
  - `browser-check-fixes`: BUG-009의 네 라벨은 유지, IMP-016에서 공수 화면을 빼고 일정 템플릿만 남긴다.
  - `confirm-work`: 삭제 확인의 `scope`·`desc`를 새 문구로. `removeRow`의 반환값을 쓰지 않는 단언은 유지.
  - `terms-help`: `TermHint` 세 개, MD 설명, `const MD_PER_MM = 20`은 유지(상수는 `LaborSheet.vue`에 둔다).
  - `tb-modal-batch3`: 경로만 바꾼다. `showAdd`, `openAdd`, `emptyDraft()`, `:dirty`는 유지.
  - `touch-targets-imp026`은 고치지 않고 통과해야 한다.
- [ ] **Step 5:** 전체 프런트 시험 PASS, `npm run build:web` 성공. `/work/wbs`의 공수 칸 모양이 전과 같은지 확인
- [ ] **Step 6:** 커밋 `feat(work): 공수 계산을 월별로 저장하고 확정한다`

### Task 8: 메뉴 공개

세 화면이 모두 끝난 뒤에만 한다. 배포에서도 화면과 이 변경은 한 번에 나간다.

**Files:**
- Modify: `FE/features/start/personas.mjs`(`:28,31,32` 삭제), `FE/features/i18n/messages.mjs`(세 메뉴의 영어 부제가 새 내용과 맞는지), `FE/data/screens.js`(`:63,78,79` 역할 설명), `FT/menu-model.test.mjs`, `DESIGN.md`(`:208`, `:740`, 변경 기록), `docs/design/figma/{timebar-tokens.json,plugin/code.js}`(생성)

- [ ] **Step 1: 실패하는 시험** `menu-model.test.mjs`: 숨김 수 3, `['/routines/history','/work/history','/work/labor']`는 `isHiddenPath`가 거짓이고 메뉴·검색에 나온다. `:60-81`의 `/work/labor` 예시와 `:95`의 `/work/history` 예시는 `/focus/together`로 바꾼다('준비 중' 글자 단언은 그대로).
- [ ] **Step 2:** `node --test tests/menu-model.test.mjs` → FAIL
- [ ] **Step 3:** 구현. 라우터는 고치지 않는다. `DESIGN.md`에서 숨긴 화면 목록 두 곳을 실제와 맞춘다.
- [ ] **Step 4:** `node docs/design/figma/generate-figma-data.mjs` 뒤 `--check` 종료 0(차이가 없으면 그대로 둔다). 전체 프런트 시험 PASS
- [ ] **Step 5:** 커밋 `feat(menu): 루틴 히스토리·업무 히스토리·공수 계산을 메뉴에 올린다`

### Task 9: 개인정보 문구

판을 어떻게 할지는 사용자가 정한다. v2.6 본문을 고칠 수 있는 때는 **배포일이 2027-01-01 전이고, v2.6에 동의한 운영 계정이 없다는 것이 확인된 경우뿐**이다. PR을 만들 때 둘 중 하나라도 아니거나 모르면 v2.6 본문을 조용히 고치지 않는다. 이 작업을 커밋에서 빼고 사용자에게 새 판 번호와 시행일을 묻는다. 새 화면은 문구가 정해지기 전에 배포하지 않는다. Task 1~8의 개발은 이 결정을 기다리지 않는다.

**Files:**
- Modify: `FE/components/LegalDocument.vue:136`, `FT/work-history.test.mjs`
- 판을 올릴 때만: `FE/components/LegalDocument.vue:17`, `BE/auth/LegalEdition.java:6`, `FE/features/i18n/dictionary.mjs`(판 문자열), `FT/{withdrawal-view,i18n-dictionary}.test.mjs`, `BT/auth/LegalEditionTest.java`가 읽는 값

- [ ] **Step 1: 실패하는 시험** `test('처리방침의 업무 기록에 공수 계산표와 인수인계 문서, 적은 다른 사람의 정보가 있다')`
- [ ] **Step 2:** 시험 → FAIL
- [ ] **Step 3:** "업무 기록" 뒤에 `(공수 계산표, 인수인계 문서 포함. 인수인계 문서에 이용자가 적은 인수자 이름과 담당자·연락처 같은 다른 사람의 정보 포함)`을 더한다.
  - 위 두 조건이 맞으면 v2.6 본문에 넣는다. 아니면 사용자가 정한 새 판으로 올린다. 판은 1차 묶음 전체에서 한 번만 올린다.
- [ ] **Step 4:** 시험과 `LegalEditionTest` PASS
- [ ] **Step 5:** 커밋 `docs(legal): 처리방침에 공수 계산표와 인수인계 문서를 적는다`

### Task 10: 문서와 전체 검증

**Files:**
- Modify: `docs/database/current-database-notes.json`(업무일지 계열 문단에 두 종류) → `python3 scripts/docs/build_current_database.py`로 `docs/database/current-database.md` 생성, `docs/dev-docs/03-기능개발-목록서.md`(FD-25·FD-50), `04-메뉴기능-목록서.md`(MN-25·MN-47·MN-48, `:234`), `06-구현-방안.md`(MN-25 줄), `07-테스트-시나리오-및-결과서.md`(실행 결과), `11-서비스-개요-및-메뉴-기능-목록서.md`(세 메뉴), `13-사용자-매뉴얼.md`(세 화면 새로, 예시 화면 목록과 한도 표), `docs/handbook/source/05-기능-명세서.md`(`:78,108,109`), `docs/releases/backlog.md`
- Create: `docs/agent/records/<날짜>-history-labor/`(`python3 scripts/start_task.py --task history-labor`)

- [ ] **Step 1: 문서.** 실제로 구현된 것만 적는다. 날짜가 박힌 기록(`docs/ui-redesign/*`, 지난 backlog 항목)은 고치지 않는다. `docs/handbook/*.docx`는 최근에도 원문만 고쳐 왔으므로 그대로 두고 보고에 적는다.
- [ ] **Step 2: 자동 검증.** 명령과 종료 코드를 `verification.md`에 적는다. 실행하지 못한 것은 `NOT_RUN`과 이유다.

```bash
(cd backend && ./gradlew test --console=plain)
cd frontend
npm run build:web && npm run build:admin
node --test --test-concurrency=1 tests/*.test.mjs
node --test tests/user-build-no-admin.test.mjs      # 새 dist 기준
node scripts/frontend-api-contract.mjs --check && node scripts/api-inventory.mjs --check
cd ..
python3 scripts/docs/build_current_database.py --check
python3 -B scripts/verify_agent_kit.py
python3 scripts/docs/verify_documentation.py
git diff --check
```

- [ ] **Step 3: 실제 화면.** 격리 DB(`infra/chat/compose.yml`)와 `chat-local` 백엔드로 가짜 계정 두 개를 쓴다. 포트가 쓰이고 있으면 남의 프로세스를 끄지 말고 다른 포트를 쓴다.
  - 설계 9절 수용 기준 1~11을 하나씩 확인한다. 3·6번은 브라우저 창 두 개로, 2번은 같은 기간의 `/work` 공수 탭과 숫자를 나란히 적는다.
  - 1440·1024·768·390·320px, 한국어·영어, 라이트·다크·고대비에서 가로 넘침·잘림·남은 한국어를 본다. 200% 확대도 본다.
  - 키보드만으로: 루틴 고르기와 칸 스크롤, 기간 고르기, 인계 문서 저장·내보내기·삭제, 공수 추가·저장·확정·해제. 창을 닫거나 항목을 지운 뒤 포커스 위치를 적는다.
  - 네트워크를 끊고 저장해 입력이 남는지, 확정 응답을 잃은 뒤 다시 눌러 정상인지 본다.
  - 휴대폰 앱·데스크톱 앱의 내보내기는 돌리지 않았으면 `NOT_RUN`이다.
- [ ] **Step 4: 보안 확인.** `security/SECURITY_POLICY.md`에 따라 바뀐 범위(입력 검증, 인증·소유자 확인, 오류 응답, 개인정보, DOM 출력, 파일 내보내기)만 골라 결과와 근거를 적는다. 해당 없음은 이유를 적는다. 로그와 화면 캡처에 실제 개인정보가 없는지 본다.
- [ ] **Step 5:** 커밋 `docs: 공수·업무 히스토리·루틴 히스토리의 결과를 기록한다`

## 배포와 되돌리기

1. 백엔드(새 API, 마이그레이션 없음)를 먼저 배포하고 `GET /api/work/labor/{이번 달}`이 200(`data: null`)인지 본다.
2. 웹·앱(화면과 `MENU_STATUS` 삭제)을 한 번에 배포한다.

되돌릴 때는 웹을 먼저 되돌려 화면을 숨기고, 필요하면 백엔드를 되돌린다. 저장된 행은 남고 계정을 지울 때 함께 지워진다.

## 다른 1차 묶음과 겹치는 파일

이 묶음은 다른 묶음에 기대지 않는다. 먼저 병합하기를 권한다. `input-safety`의 작성 내용 보관은 업무 히스토리·공수 화면을 이 묶음 뒤의 대상으로 두고 있고, `automation-bugreport`의 순서도 이 묶음 다음이다.

| 파일 | 겹치는 묶음 | 합칠 때 |
|---|---|---|
| `frontend-api-contract.mjs`, `docs/api/*` | 다섯 묶음 모두 | 스크립트만 합치고 문서는 다시 생성한다 |
| `dictionary.mjs` | 다섯 묶음 모두(input-safety는 설계에 파일 이름이 없지만 새 안내 문구가 있다) | 양쪽 추가를 모두 남긴다 |
| `components/workreport/{PeriodPicker.vue,usePeriod.mjs}` | input-safety(업무 보고의 작성 내용 보관) | 이 묶음은 prop 하나와 `export` 하나만 더한다 |
| `components/workhistory/HandoverDialog.vue`, `components/labor/LaborSheet.vue` | input-safety(뒤에 더할 작성 내용 보관) | 보관 대상은 뷰가 아니라 이 두 파일이다 |
| `personas.mjs` | 다른 묶음은 고치지 않는다고 적었다 | 겹침 없음 |
| `FeatureType.java`, `FeatureInput.java` | automation-bugreport | 서로 다른 종류라 양쪽을 남긴다 |
| `LegalDocument.vue`(판을 올리면 `LegalEdition.java`) | automation-bugreport, user-2fa-sessions | 판은 한 번만 올린다 |
| `current-database*` | automation-bugreport, user-2fa-sessions | notes를 합치고 다시 생성한다 |
| `DESIGN.md`, `menu-model.test.mjs` | record-timeline(`DESIGN.md`는 input-safety도) | 다른 줄이다 |
| `docs/dev-docs`, `docs/releases/backlog.md` | 모두 | 번호는 병합할 때의 다음 빈 번호 |

## 하지 않는 것

새 표, 400일을 넘는 누적, 업무 유형 입력, 인계 문서 수정·복사, 지난달 공수 복사, 여러 사람이 함께 쓰는 공수표, 루틴 규칙 이력, 백업·복원 대상 추가, 검색·공유 대상 추가.
