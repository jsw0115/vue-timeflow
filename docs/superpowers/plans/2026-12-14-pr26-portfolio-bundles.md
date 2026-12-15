# PR-26 ① 목적별 포트폴리오 묶음 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 포트폴리오 항목을 이름·메모·순서가 있는 묶음으로 저장하고, 공개 링크 만들기와 PDF·Word 내보내기에서 불러 쓴다.

**Architecture:** 새 기록 종류 `PORTFOLIO_BUNDLE`을 `feature_record`에 두고 기존 `WorkService` CRUD를 탄다. 화면은 묶음 패널을 새 컴포넌트로 만들고, 공개 링크 패널과 내보내기는 묶음의 항목 ID만 가져다 쓴다.

**Tech Stack:** Java 17 / Spring Boot 3.5, Vue 3, node:test, `frontend-api-contract.mjs`

**Spec:** docs/superpowers/specs/2026-12-14-pr26-portfolio-bundles-design.md

## Global Constraints

- Flyway 마이그레이션을 추가하지 않는다.
- `PortfolioLinkController`와 `PublicPortfolioView.vue`는 바꾸지 않는다(공개 필드·비밀번호·만료·저장된 `itemIds` 그대로).
- 묶음은 계정당 20개, 묶음당 항목 1~50개. 다른 계정·없는 ID·중복은 저장 때 빠지고 남는 것이 없으면 400. version이 어긋나면 409.
- 묶음 이름·목적 메모는 공개 화면, 내보낸 문서, 파일 이름에 나가지 않는다.
- 묶음 화면은 로그인(`onServer`) 상태에만 보인다.
- 새 색·radius·shadow·원시 간격 값을 만들지 않는다. 누르는 높이 44px. 새 문구는 `features/i18n/dictionary.mjs`에 영어를 더한다.
- 새 소스 파일 첫 줄(필수 지시문 아래)은 한 줄 한국어 주석.
- 실패하는 시험을 먼저 만든다.
- 커밋 메시지 끝: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`, `Claude-Session: https://claude.ai/code/session_01TKWnB8113mFZ5tAnXFqgRP`
- `TimerRecordingTest.serverInstantsAreMillisecondsSoTargetEndIsExact`는 이 작업 전부터 가끔 실패한다. 실패하면 다시 돌리고 두 실행을 모두 적는다.

## Review Focus

1. 포트폴리오 목록을 아직 못 불러왔거나 실패한 상태 → 묶음 줄이 "지운 항목"이라고 하지 않고, 수정·불러오기·묶음 내보내기가 막힌다(그대로 저장하면 항목이 전부 빠진다).
2. 담긴 항목이 모두 지워진 묶음 → 편집 창은 아무것도 고르지 않은 채 열리고 저장이 막히며, 불러오기·내보내기는 이유를 알린다.
3. 계정 전환 → 이전 계정의 묶음과 고른 "내보낼 범위"가 남지 않는다.
4. 긴 이름·메모·항목 제목 → 390px에서 줄바꿈되고 가로로 넘치지 않는다.
5. 저장 중 409(다른 창에서 먼저 고침) → 입력한 내용이 남고 최신 내용을 확인할 수 있다.

---

### Task 1: 묶음 저장과 검증(서버)

**Files:**
- Modify: `backend/src/main/java/kr/timebar/diary/feature/FeatureType.java`, `feature/FeatureInput.java`, `work/WorkService.java`
- Test (create): `backend/src/test/java/kr/timebar/diary/feature/PortfolioBundleTest.java` (`CareerHistoryTest`의 구성)

**Interfaces — Produces:**
- `FeatureType.PORTFOLIO_BUNDLE("title purpose itemIds", "title itemIds")`
- `FeatureInput.PORTFOLIO_BUNDLE_ITEM_LIMIT = 50`, `FeatureInput.PORTFOLIO_BUNDLE_LIMIT = 20`
- 기존 `WorkService.create/update/delete(user, FeatureType.PORTFOLIO_BUNDLE, …)`가 규칙을 적용한다. 새 메서드는 없다.

- [ ] **Step 1: 실패하는 시험** — 항목 `a`,`b`는 owner, `c`는 other가 만든다.

| 시험 | 확인 |
| --- | --- |
| `keepsOrderAndDropsForeignMissingDuplicateItems` | `itemIds:[b,c,"none",a,b]`, `title:" 이직용 "` → 저장값 `itemIds` = `[b,a]`, `title` = `이직용`, `purpose` 유지 |
| `rejectsInvalidBundles` | 모두 400: `itemIds` `[]` / `[c]` / 51개 / 숫자 원소, `title` 없음, `purpose` 201자, 모르는 필드 |
| `limitsTwentyBundlesPerAccount` | 20개 성공, 21번째 CONFLICT. other는 계속 만들 수 있음 |
| `staleVersionConflictsAndDeletedItemDropsOnSave` | 항목 `a` 삭제 뒤 조회는 `[b,a]` 그대로, 다시 저장하면 `[b]`, 옛 version은 CONFLICT |
| `otherAccountCannotReadOrChange` | other의 `store.get`·`update`·`delete` 모두 NOT_FOUND |
| `deletingBundleKeepsItems` | 삭제 뒤 `a`,`b` 남음 |

- [ ] **Step 2: 실패 확인** — `./gradlew test --tests 'kr.timebar.diary.feature.PortfolioBundleTest' --console=plain` (backend) → 컴파일 실패
- [ ] **Step 3: 구현** — 형식 검사는 `FeatureInput`의 `case PORTFOLIO_BUNDLE`(빈 배열·50 초과·문자열 아닌 원소·100자 초과 400). 소유 필터는 `WorkService`의 `evidence`에 갈래를 더한다(순서 유지, 남는 것이 없으면 `FeatureInput.fail("담을 포트폴리오 항목을 골라 주세요.")`). 개수 상한은 `create`에서 `ApiException(ErrorCode.CONFLICT, "묶음은 20개까지 만들 수 있어요. 쓰지 않는 묶음을 먼저 지워 주세요.")`.
- [ ] **Step 4: 통과 확인** — 위 명령, 이어서 `./gradlew test --console=plain`
- [ ] **Step 5: 커밋** `feat: 포트폴리오 묶음을 저장하고 내 항목만 담는다`

### Task 2: API와 계약 문서

**Files:**
- Modify: `work/WorkController.java`, `backend/src/test/java/kr/timebar/diary/feature/FeatureHttpTest.java`
- Modify: `frontend/scripts/frontend-api-contract.mjs`, `docs/api/frontend-backend-2026-10-10/`(생성 파일은 생성기로만, `README.md`의 경력 화면 행은 손으로)

**Interfaces — Consumes:** Task 1의 종류와 규칙. **Produces:**
- `GET|POST /api/work/portfolio-bundles`, `GET|PUT /api/work/portfolio-bundles/{id}`, `DELETE …/{id}?version=` — 요청·응답·상태 코드는 `/api/work/portfolio`와 같은 방식(목록은 페이지, POST 201, DELETE 204)
- 항목 모양: `{ id, version, title, purpose, itemIds, createdAt, updatedAt }`

- [ ] **Step 1: 실패하는 시험** `portfolioBundlesArePrivate` — owner POST 201·목록에 있음 / other의 GET·PUT·DELETE 404, 목록 비어 있음 / other가 owner 항목 ID로 POST → 400 / `settings.export(owner)`에 `portfolio_bundle` 키 / owner가 묶음의 `[b,a]`로 공개 링크를 만들면 공개 조회 제목 순서가 b, a이고 응답에 묶음 이름·메모가 없음
- [ ] **Step 2: 실패 확인** → 404
- [ ] **Step 3: 구현** — `WorkController`의 portfolio 다섯 경로를 본뜬다. 소유자는 `CurrentUser.id()`만. 생성기는 `resources`에 `'/api/work/portfolio-bundles': 'PORTFOLIO_BUNDLE'`, `itemIds`는 1~50개, 설명에 20개·50개·남의 ID 빠짐·공개되지 않음을 적는다.
- [ ] **Step 4: 생성·확인** — `frontend/`에서 `node scripts/frontend-api-contract.mjs && node scripts/frontend-api-contract.mjs --check`, `node scripts/api-inventory.mjs && node scripts/api-inventory.mjs --check`(verify.sh에 없다), `node --test tests/frontend-api-contract.test.mjs`; `backend/`에서 `./gradlew test --console=plain`
- [ ] **Step 5: 커밋** `feat: 포트폴리오 묶음 API`

### Task 3: 묶음 패널(만들기·수정·삭제·순서)

**Files:**
- Create: `frontend/src/features/career/portfolioBundles.mjs`, `frontend/src/components/PortfolioBundlePanel.vue`, `frontend/tests/portfolio-bundles.test.mjs`
- Modify: `frontend/src/features/records/featureKinds.mjs`, `frontend/src/store/career.js`, `frontend/src/views/work/CareerDocsView.vue`, `frontend/src/features/i18n/dictionary.mjs`

**Interfaces — Produces:**
- `portfolioBundleKind` (`kind:'portfolioBundle'`, `path:'/api/work/portfolio-bundles'`, `fields:['title','purpose','itemIds']`), `bundleStore`(`store/career.js`, 로컬 이전 대상에 넣지 않는다)
- `MAX_BUNDLE_ITEMS = 50`, `MAX_BUNDLES = 20`
- `bundleItems(bundle, items): item[]` — 묶음 순서, 없는 ID는 건너뜀
- `missingCount(bundle, items): number`
- `bundleDraft(bundle|null, items): { title, purpose, itemIds }` — `itemIds`는 있는 것만
- `toggleItem(ids, id): string[]`(없으면 끝에 더함), `moveItem(ids, index, delta): string[]`(범위 밖이면 같은 내용)
- `<PortfolioBundlePanel :items="portfolio" :items-loaded="portfolioStore.state.loaded" />` — `PortfolioLinkPanel` 위, `v-if="onServer"`

- [ ] **Step 1: 실패하는 시험** — 위 순수 함수(순서 유지, 지운 ID 세기와 draft에서 빠짐, 맨 위에서 위로·맨 아래에서 아래로 무변화), `bundleStore` 종류 정의, 패널 배선(소스 검사는 기존 `career-history.test.mjs` 방식), 영어 사전(`i18n-dictionary.test.mjs`)
- [ ] **Step 2: 실패 확인** — `node --test tests/portfolio-bundles.test.mjs`
- [ ] **Step 3: 구현** — 화면·문구·상태는 설계 6절 그대로. 편집 창은 `CareerDocsView`의 포트폴리오 항목 편집 창 방식(저장 상태·409 처리 포함)을 따른다. `items-loaded`가 거짓이면 "지운 항목" 표시를 하지 않고 만들기·수정을 막는다. 순서 버튼의 이름은 `{title} 위로`·`{title} 아래로`, 옮긴 뒤 포커스는 그 항목의 버튼에 남긴다. 삭제 실패는 그 줄 아래 `role="alert"`, 삭제 성공 뒤 포커스는 패널 제목(`tabindex="-1"`). 묶음 목록은 `CareerDocsView`가 포트폴리오를 불러오는 곳에서 함께 불러온다.
- [ ] **Step 4: 통과 확인** — `node --test --test-concurrency=1 tests/*.test.mjs`, `npm run build:web`
- [ ] **Step 5: 커밋** `feat: 포트폴리오 탭에서 묶음을 만들고 순서를 정한다`

### Task 4: 공개 링크에서 불러오기와 묶음 내보내기

**Files:**
- Modify: `frontend/src/components/PortfolioLinkPanel.vue`, `frontend/src/views/work/CareerDocsView.vue`, `frontend/src/features/career/portfolioBundles.mjs`, `features/i18n/dictionary.mjs`
- Test: `frontend/tests/portfolio-bundles.test.mjs`

**Interfaces — Consumes:** `bundleItems`, `bundleStore`. **Produces:**
- `portfolioDocument(items, { name, visibilityLabel }): { title, sections }` — 지금 `buildDoc`의 portfolio 갈래를 옮긴 것(출력 동일). 묶음 객체를 받지 않는다.

- [ ] **Step 1: 실패하는 시험** — `portfolioDocument`가 항목 순서를 따르고 지금과 같은 구역을 낸다(제목 `{name} 포트폴리오`); 묶음에서 만든 문서에 묶음 이름·메모 문자열이 없다; 링크 패널이 `bundleItems`로 선택을 **바꾼다**(더하지 않는다)
- [ ] **Step 2: 실패 확인**
- [ ] **Step 3: 구현** — 링크 패널에 `bundles` prop과 "묶음에서 고르기" 선택 상자(묶음이 있을 때만). 고르면 `selected`를 `bundleItems(...)`의 ID로 바꾸고 상자는 비운다. 남은 항목이 없으면 선택을 그대로 두고 "이 묶음에 남아 있는 항목이 없어요."를 알린다(링크 만들기는 없는 ID가 하나라도 있으면 404다). 내보내기는 포트폴리오 탭·`onServer`·묶음이 있을 때 "내보낼 범위" 선택 상자(전체 항목 / 묶음 이름). 고른 묶음이 없어지면 전체로 되돌리고, 남은 항목이 없으면 "이 묶음에 남아 있는 항목이 없어 내보내지 않았어요."를 알리고 멈춘다.
- [ ] **Step 4: 통과 확인** — `node --test --test-concurrency=1 tests/*.test.mjs`, `npm run build:web`
- [ ] **Step 5: 커밋** `feat: 묶음으로 공개 링크를 고르고 묶음만 내보낸다`

### Task 5: 브라우저 확인·기록·PR

- [ ] **Step 1: 브라우저** — 격리 DB + Vite(켜기 전 포트 확인, 내가 켠 것만 끄고 `compose stop`). 1440·390, 키보드로 만들기·순서·삭제, 빈 상태·불러오기 실패·저장 실패·409·삭제 실패, 지운 항목 표시, 계정 전환, 묶음으로 만든 링크의 공개 화면 순서와 비밀번호 링크, 묶음 내보내기 문서 내용. Review Focus 다섯 가지를 각각 확인한다.
- [ ] **Step 2: 기록** — 설계 12(DEC-68 3개 PR·묶음 먼저, DEC-69 링크는 만들 때 불러오기, DEC-70 메모·순서·묶음 내보내기), 10(1-1 PR-26 행, 7-1에 ③을 막는 공개 승인 정책, 7-2 남은 ②③과 정할 것, 7-4), 01 PR-26 행, 03 FD-54·FD-90, 04·11(메뉴 기능 변화), 05·`docs/database/current-database.md`(종류 설명), 06 IM-15, 07 새 RUN, `docs/dev-docs/README.md`, backlog, 설계 상태 `승인`, 작업 기록. 버전·수정일·변경 이력을 맞추고 실행 증빙이 없는 PASS는 쓰지 않는다.
- [ ] **Step 3:** `python3 scripts/docs/verify_documentation.py`, `python3 -B scripts/verify_agent_kit.py` → 종료 코드 0, 커밋 `docs: PR-26 묶음 결과를 기록`
- [ ] **Step 4 (controller):** 전체 diff 최종 리뷰 → 지적 수정 → `bash .claude/skills/timeflow-dev-cycle/scripts/verify.sh` → 푸시 → PR(병합하지 않음)
