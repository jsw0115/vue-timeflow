# PR-24 경력 수정·삭제 이력 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 경력 프로젝트를 고치거나 지우기 전 내용을 남기고, 본인이 `/work/career`에서 읽고 지울 수 있게 한다(REQ-F25).

**Architecture:** `feature_record`의 새 종류 `CAREER_HISTORY`에 `WorkService.update/delete`가 같은 트랜잭션에서 이전 내용을 적는다. 조회·지우기 API 두 개를 `WorkController`에 더하고, 화면은 패널 하나(`CareerHistoryPanel.vue`)와 순수 함수 모듈(`careerHistory.mjs`)이다.

**Tech Stack:** Java 17, Spring Boot 3.5, JDBC, JUnit 5 / Vue 3 SFC, node:test.

**Spec:** `docs/superpowers/specs/2026-12-14-pr24-career-history-design.md`

## Global Constraints

- Flyway 마이그레이션을 추가하지 않는다(`kind`는 `VARCHAR(40)`).
- 기존 경력 저장·삭제와 version 충돌(409) 동작은 바뀌지 않는다. 409·400이면 이력이 남지 않는다.
- 경력당 최근 **20건**. 보기만 한다(복구 없음). 모든 경력의 이력을 지울 수 있다.
- 조회·지우기는 본인 것만. 남의 것은 조회되지 않고 지우기는 404.
- 새 색·모서리·그림자 없음(`DESIGN.md`). 터치 44px. 새 문구는 `features/i18n/dictionary.mjs`에 영어를 넣는다.
- 새 소스 파일 첫 줄(필수 지시문 아래)에 한국어 설명 주석 한 줄.
- 실패하는 시험을 먼저 만들고 실패를 확인한다.

## Review Focus

1. 시작일 없이 기간 문구만 있는 예전 경력: 이력에 `기간`이 보여야 한다(Task 3).
2. 서버가 `current`를 빼거나 `null`로 준 삭제 경력: "삭제됨"으로 보이고 제목은 마지막 이력에서 온다(Task 3).
3. 회사명 비공개가 켜진 상태의 삭제·수정 이력: 회사명이 어디에도 나오지 않는다(Task 3).
4. 계정 전환·연속 저장 중 늦게 온 이전 응답: 화면을 덮지 않는다(Task 3 패널, Task 4 브라우저).
5. 긴 성과·담당 업무가 390px에서 가로 넘침 없이 줄바꿈된다(Task 4 브라우저).

---

### Task 1: 서버 이력 저장·조회·지우기

**Files:**
- Modify: `backend/src/main/java/kr/timebar/diary/feature/FeatureType.java`
- Modify: `backend/src/main/java/kr/timebar/diary/feature/FeatureStore.java`
- Modify: `backend/src/main/java/kr/timebar/diary/work/WorkService.java`
- Test: `backend/src/test/java/kr/timebar/diary/feature/CareerHistoryTest.java` (새 파일)

**Interfaces:**
- Produces:
  - `FeatureType.CAREER_HISTORY("careerId action sourceVersion snapshot", "careerId action snapshot")`
  - `FeatureStore.create(String owner, FeatureType type, String id, Map<String,Object> body, int maxBytes)` — 기존 4인자 `create`는 131072로 위임
  - `FeatureStore.ids(String owner, FeatureType type): List<String>` — `record_id`만, 오름차순
  - `WorkService.careerHistory(String user): List<Map<String,Object>>` — `{careerId, current, entries:[{version, action, changedAt, snapshot}]}`
  - `WorkService.purgeCareerHistory(String user, String careerId): void`

- [ ] **Step 1: 실패하는 시험 작성** — `@SpringJUnitConfig(FeatureTestConfig.class)`, `WorkService work`, `FeatureStore store` 주입. `owner`·`other`는 시험마다 새 ULID.

| 시험 | 동작 | 단언 |
|---|---|---|
| `keepsContentBeforeUpdateAndOnDelete` | 만들기(`title:"A", role:"개발"`) → `title:"B"`로 수정 → 삭제 | 묶음 1개, `current == null`, `entries[0]` = `deleted`·`snapshot.title "B"`, `entries[1]` = `updated`·`"A"`·`version 1` |
| `skipsUnchangedAndRejectedWrites` | 같은 내용 저장, 옛 version 수정(409), 역할 없는 수정(400), 옛 version 삭제(409) | `careerHistory(owner)`가 빈 목록 |
| `keepsLatestTwentyPerCareer` | 경력 둘, 하나를 25번 수정·다른 하나를 1번 수정 | 첫 경력 `entries` 20개(`version` 25…6), 둘째는 1개 |
| `historyIsOwnerScopedAndPurgeKeepsCareer` | 타인 조회·타인 `purge`·`purge("%")`·본인 `purge`·다시 `purge` | 타인 빈 목록, 타인·`%`·두 번째는 `NOT_FOUND`, 본인 뒤 빈 목록이고 `store.get(owner, CAREER, id)`는 남음 |
| `nearLimitCareerCanStillBeChanged` | `store.create`로 `encodedSize`가 131072인 경력 둘 → 하나는 작은 내용으로 `update`, 하나는 `delete` | 둘 다 성공하고 이력에 원래 `duties`가 온전히 있음 |

- [ ] **Step 2:** `cd backend && ./gradlew test --tests '*CareerHistoryTest' --console=plain` → 컴파일 실패(`careerHistory` 없음).
- [ ] **Step 3: 구현.**
  - `WorkService.update`: 입력 검사 뒤, `type == CAREER && !FeatureStore.payload(old).equals(data)`이면 이력 저장. `delete`: 일반 삭제 갈래에서 `store.delete` 전에 `type == CAREER`면 저장.
  - 이력 `record_id` = `careerId + "@" + String.format("%010d", version)`, payload `{careerId, action, sourceVersion, snapshot: FeatureStore.payload(old)}`, 한도 `131072 + 1024`.
  - 저장 뒤 `store.ids`에서 `careerId + "@"`로 시작하는 것 중 뒤에서 20개만 남기고 `store.delete(…, 1)`.
  - `careerHistory`: `store.all(user, CAREER_HISTORY)`를 `careerId`로 묶어 `entries`는 `record_id` 내림차순, 묶음은 가장 최근 `createdAt`(`Instant.parse`) 내림차순. `current`는 `store.optional(user, CAREER, careerId)`의 payload 또는 `null`.
  - `purgeCareerHistory`: `ids`를 `startsWith(careerId + "@")`로 고르고, 없으면 `ApiException(ErrorCode.NOT_FOUND)`. `LIKE`를 쓰지 않는다.
- [ ] **Step 4:** 같은 명령 → PASS. 이어서 `./gradlew test --console=plain` → 전체 PASS.
- [ ] **Step 5:** 커밋 `feat: 경력을 고치거나 지우기 전 내용을 이력으로 남긴다`.

### Task 2: API와 계약 문서

**Files:**
- Modify: `backend/src/main/java/kr/timebar/diary/work/WorkController.java`
- Modify: `frontend/scripts/frontend-api-contract.mjs`
- Generated: `docs/api/frontend-backend-2026-10-10/` (생성기 출력)
- Test: `backend/src/test/java/kr/timebar/diary/feature/FeatureHttpTest.java`

**Interfaces:**
- Consumes: Task 1의 `careerHistory`, `purgeCareerHistory`
- Produces: `GET /api/work/career/history`(200, `ApiResponse` 목록), `DELETE /api/work/career/history/{careerId}`(204)

- [ ] **Step 1: 실패 시험** `careerHistoryIsPrivate`: HTTP로 경력 만들기·수정 → 본인 `GET` `data[0].entries[0].snapshot.title` 확인, `settings.export(owner)`에 `career_history` 키, `authenticate(other)` 뒤 `GET`은 `data` 빈 배열·`DELETE`는 404, 본인 `DELETE`는 204.
- [ ] **Step 2:** `./gradlew test --tests '*FeatureHttpTest' --console=plain` → 404로 FAIL.
- [ ] **Step 3:** 컨트롤러에 두 메서드 추가(`CurrentUser.id()`만 사용). 계약 생성기에 `CareerHistoryGroup` 응답 스키마와 두 경로 설명(20건, 지우기는 이력만)을 넣는다.
- [ ] **Step 4:** 시험 PASS. `cd frontend && node scripts/frontend-api-contract.mjs && node scripts/frontend-api-contract.mjs --check` → 종료 코드 0, `node --test tests/frontend-api-contract.test.mjs` PASS.
- [ ] **Step 5:** 커밋 `feat: 경력 이력 조회·지우기 API`.

### Task 3: 화면

**Files:**
- Create: `frontend/src/features/career/careerHistory.mjs`
- Create: `frontend/src/components/CareerHistoryPanel.vue`
- Modify: `frontend/src/views/work/CareerDocsView.vue` (경력 탭의 `DocumentVersionPanel` 위에 패널, `removeProject` 확인 문구)
- Modify: `frontend/src/features/i18n/dictionary.mjs`
- Test: `frontend/tests/career-history.test.mjs` (새 파일)

**Interfaces:**
- Consumes: Task 2의 두 API
- Produces:
  - `createCareerHistoryClient(request)` → `{ list(), purge(careerId) }`(`careerId`는 `encodeURIComponent`)
  - `historyRows(item, { maskCompany = false, t = korean })` → `[[이름, 값]]`, 순서: 프로젝트, 역할, 회사, 부서, 고용 형태, 재직 상태, 시작일, 종료일, 기간(시작일이 없을 때만), 기술, 담당 업무, 성과(줄바꿈 연결)
  - `historyGroups(list, options)` → `[{ careerId, title, deleted, entries: [{ version, action, changedAt, changes: [{ label, before, after }] }] }]`
  - 패널 props: `projects: Array`, `maskCompany: Boolean`

- [ ] **Step 1: 실패 시험**
  - `day-only change is visible`: `startDate` `2026-03-01`→`2026-03-15`면 `{label:'시작일', before:'2026-03-01', after:'2026-03-15'}`
  - `newest update compares with current`, `older update compares with the next entry`
  - `deleted group lists the last content`: `current` 없음(키 생략과 `null` 둘 다) → `deleted: true`, `title`은 최신 이력, 삭제 항목 `changes`에 채워진 칸 전부(`after: ''`)
  - `legacy period text is shown`: `startDate` 없이 `period: '2020 상반기'` → `기간` 행
  - `masked company never leaks`: `maskCompany: true`면 `JSON.stringify(결과)`에 회사 원문이 없음
  - `client paths`: `GET /api/work/career/history`, `DELETE /api/work/career/history/a%2Fb`
  - `panel wiring`: `CareerDocsView`에 `<CareerHistoryPanel v-if="onServer"`와 새 삭제 확인 문구, 패널에 `<details`·`<summary`, 지우기 버튼은 `<summary>` 밖이고 `aria-label`이 있음
- [ ] **Step 2:** `cd frontend && node --test tests/career-history.test.mjs` → 모듈 없음 FAIL.
- [ ] **Step 3: 구현.**
  - 패널은 `onMounted`와 `projects`의 `id:version` 문자열이 바뀔 때 다시 불러온다. 요청마다 번호를 올려 늦게 온 응답은 버린다. 상태: 불러오는 중 / 실패+다시 시도 / 빈 목록 / 지우기 실패.
  - 시각은 `documentVersions.mjs`의 `savedAt`. 빈 값은 `(비어 있음)`, 수정 항목의 `changes`가 비면 "표시할 바뀐 내용이 없어요."
  - `summary`는 `padding-block: 12px`로 44px를 확보하고 값은 `white-space: pre-line; overflow-wrap: anywhere`.
  - 확인 문구(설계 7절): 살아 있는 경력 "‘{title}’의 변경 이력을 모두 지울까요? 경력은 그대로 두고, 지운 이력은 되돌릴 수 없어요.", 삭제한 경력 "‘{title}’의 변경 이력을 모두 지울까요? 지운 이력은 되돌릴 수 없어요."
  - 안 쓰게 된 사전 키 "‘{title}’ 프로젝트를 삭제할까요?"는 지운다.
- [ ] **Step 4:** `node --test --test-concurrency=1 tests/*.test.mjs` 전체 PASS, `npm run build:web` 종료 코드 0.
- [ ] **Step 5:** 커밋 `feat: 경력 화면에 변경 이력을 보이고 지울 수 있게 한다`.

### Task 4: 브라우저 확인과 기록

**Files:**
- Create: `docs/agent/records/2026-12-14-PR-24-경력-이력/` (`python3 scripts/start_task.py --task "PR-24-경력-이력"`)
- Modify: `docs/design/12-decisions-and-open-issues.md`(DEC-63~DEC-67), `docs/dev-docs/10-…`(7-4절, 1-1·7-2절 PR-24), `07-…`(새 RUN), `06-…`(IM-15), `docs/dev-docs/README.md`, `docs/releases/backlog.md`, `docs/database/current-database.md`(종류 설명), 설계서 상태

- [ ] **Step 1:** 격리 DB(`docker compose -f infra/chat/compose.yml up -d --wait`) + `bootRun chat-local` + Vite. 이미 떠 있는 포트는 건드리지 않는다.
- [ ] **Step 2:** 시험 계정으로 수정→삭제→이력 표시, 빈 상태, 서버를 막은 오류 상태, 이력 지우기(살아 있는 경력·삭제한 경력), 1440·390 가로 넘침, 키보드로 펼치기·지우기, 44px, Review Focus 4·5. 결과를 `verification.md`에 PASS/FAIL/NOT_RUN으로.
- [ ] **Step 3:** 문서 갱신(버전·수정일·변경 이력). `python3 scripts/docs/verify_documentation.py`, `python3 -B scripts/verify_agent_kit.py` → 종료 코드 0.
- [ ] **Step 4:** 내가 켠 서버만 끄고 `compose stop`. 커밋 `docs: PR-24 경력 이력 결과를 기록`.
- [ ] **Step 5:** 새 리뷰어의 전체 diff 검토 → 지적 반영 → `bash .claude/skills/timeflow-dev-cycle/scripts/verify.sh` → 푸시, PR 생성(병합하지 않음).
