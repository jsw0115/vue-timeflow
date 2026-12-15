# PR-26 ② 포트폴리오 파일 첨부 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 포트폴리오 항목에 PDF·이미지를 붙이고, 파일마다 "공개 링크에 포함"을 켜면 그 항목을 담은 공개 링크에서 내려받을 수 있게 한다.

**Architecture:** 전용 테이블 `portfolio_attachment`(Flyway V15)와 `work/PortfolioAttachmentController`·`PortfolioAttachmentService`(JdbcTemplate)를 새로 둔다. 공개 링크는 `PortfolioLinkController.content()`에 항목별 공개 파일 목록을 더하고 비밀번호 확인을 메서드로 뽑아 새 내려받기와 함께 쓴다. 화면은 항목 수정 창의 새 컴포넌트와 공개 화면의 목록 하나다.

**Tech Stack:** Java 17 / Spring Boot 3.5 / JdbcTemplate, Vue 3, node:test, `frontend-api-contract.mjs`

**Spec:** docs/superpowers/specs/2026-12-15-pr26-portfolio-attachments-design.md

## Global Constraints

- 허용 형식 PDF·PNG·JPEG·WebP만. 파일당 5 MiB(5 242 880), 항목당 5개, 계정 합계 50 MiB. 확장자(`pdf png jpg jpeg webp`)와 매직 넘버(PDF `%PDF-`, PNG `89504E470D0A1A0A`, JPEG `FFD8FF`, WebP `RIFF`+`WEBP`)가 같은 형식이어야 한다. 클라이언트 `Content-Type`은 보지 않는다. SVG·HTML은 거부.
- 이름: `\` `/`·제어 문자는 `_`로 바꾸고, 빈 이름·점만 남는 이름·200자 초과는 400.
- 저장 위치는 새 테이블 `portfolio_attachment`뿐이다. `feature_file`과 `AttachmentController`는 바꾸지 않는다. Flyway는 새 번호 `V15`(`db/workspace`)이고 적용된 파일은 고치지 않는다.
- 모든 내 첨부 조회·변경은 `owner_id = CurrentUser.id()`로 거르고 남의 것은 404다.
- 공개 링크: `PUBLIC_FIELDS`·`create`·`list`·`revoke`·`read`·`openLink`·비밀번호 규칙(4~100자, 10번 틀리면 잠김)·만료 동작을 바꾸지 않는다. 공개 파일이 없는 항목의 공개 응답은 지금과 키까지 같아야 한다. `content()`가 더하는 키는 `attachments`뿐이다.
- 공개 내려받기는 링크가 열려 있고, 파일의 `portfolio_id`가 링크 `itemIds`에 있고, 파일 `owner_id`가 링크 소유자이고, `shared=1`일 때만. 아니면 같은 404. 비밀번호 링크는 `GET` 404, `POST {password}`가 `unlock`과 같은 확인·같은 틀린 횟수 세기.
- 내려받기 응답 헤더: `Content-Type: application/octet-stream`, `Content-Disposition: attachment`(UTF-8 `filename*`, `ContentDisposition` 빌더), `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, `Cache-Control: no-store`.
- 화면은 로그인(`onServer`) 상태에만. 새 색·radius·shadow·원시 간격 값을 만들지 않고 기존 토큰·공용 클래스를 쓴다. 누르는 높이 44px. 새 문구는 `features/i18n/dictionary.mjs`에 영어를 더한다. `v-html` 금지.
- 새 소스 파일 첫 줄(필수 지시문 아래)은 한 줄 한국어 주석.
- 실패하는 시험을 먼저 만들고 실패를 확인한다.
- 커밋 메시지 끝: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`
- `TimerRecordingTest.serverInstantsAreMillisecondsSoTargetEndIsExact`는 이 작업 전부터 가끔 실패한다. 실패하면 다시 돌리고 두 실행을 모두 적는다.
- `graphify-out/`·`screenshots/`는 사용자 것이라 커밋하지 않는다.

## Review Focus

1. 위장 파일(확장자와 내용 불일치, 허용 밖 형식)이 어떤 경로로도 저장되지 않는다. 오류일 때 부분 저장이 없다.
2. 다른 계정이 목록·내려받기·켜기·삭제·업로드 어느 것도 할 수 없다(404).
3. 켜지 않은 파일, 링크에 없는 항목의 파일, 닫힘·만료·비활성 계정 링크의 파일이 공개 응답·내려받기에 나오지 않는다.
4. 비밀번호 링크의 파일 내려받기가 틀린 횟수를 `unlock`과 함께 세고 열 번째에 잠근다. `GET`으로는 받을 수 없다.
5. 기존 공개 링크·잠금 시험이 바뀌지 않고 통과한다. 파일 없는 항목의 공개 응답이 이전과 같다.

---

### Task 1: 첨부 저장·검증·내 첨부 API(서버)

**Files:**
- Create: `backend/src/main/resources/db/workspace/V15__portfolio_attachment.sql`, `backend/src/main/java/kr/timebar/diary/work/PortfolioAttachmentService.java`, `work/PortfolioAttachmentController.java`
- Modify: `work/WorkService.java`(항목 삭제 때 파일 삭제), 필요하면 `backend/src/test/java/kr/timebar/diary/feature/FeatureTestConfig.java`
- Test (create): `backend/src/test/java/kr/timebar/diary/feature/PortfolioAttachmentTest.java`(서비스·MockMvc, `PortfolioBundleTest`·`FeatureHttpTest`의 구성을 본뜬다)

**Interfaces — Produces:**
- 테이블 `portfolio_attachment(id VARCHAR(26) PK, owner_id VARCHAR(36), portfolio_id VARCHAR(26), name VARCHAR(200), media_type VARCHAR(20), size_bytes INT, sha256 CHAR(64), content MEDIUMBLOB, shared TINYINT(1) DEFAULT 0, created_at VARCHAR(40))`, 색인 `(owner_id, portfolio_id)`·`(portfolio_id)`, 외래 키 없음.
- `GET /api/work/portfolio-attachments?itemId=` 메타 목록, `POST`(multipart `file`·`itemId`) 201, `PUT /{id}` `{shared}`, `DELETE /{id}` 204, `GET /{id}/download`. 메타 모양 `{ id, itemId, name, mediaType, sizeBytes, shared, createdAt }`(본문·`owner_id`·`sha256` 없음).
- `PortfolioAttachmentService`는 공개 쪽(Task 2)이 쓸 메서드를 낸다: 항목 ID 목록의 공개 파일 메타 조회, ID로 공개 파일 본문 조회(링크 소유자·`itemIds` 조건을 인자로 받아 거른다).

- [ ] **Step 1: 실패하는 시험** — 항목 `a`는 owner, `c`는 other가 만든다. 진짜 바이트 상수: PDF `%PDF-1.4\n…`, PNG 8바이트 서명+더미, JPEG `FFD8FF`+더미, WebP `RIFF` size `WEBP`.

| 시험 | 확인 |
| --- | --- |
| `uploadsAndDownloadsTheSameBytes` | 네 형식 각각 올리면 201, 메타에 `mediaType`이 내용으로 정한 값, 내려받기 본문이 같고 헤더 5개가 제약대로 |
| `rejectsSpoofedFiles` | 모두 400이고 목록이 비어 있음: PNG 내용+`x.pdf`, PDF 내용+`x.png`, `<html>`+`x.png`, `<svg>`+`x.png`, 실행 파일 서명(`MZ`)+`x.pdf`, 확장자 없는 이름, `x.svg`, `x.html`, 요청 `Content-Type`을 `application/pdf`로 속인 PNG |
| `enforcesSizeLimits` | 0바이트 400, 정확히 5 242 880바이트(PDF 서명 포함) 201, 5 242 881바이트 400 |
| `cleansFileNames` | `../../a.pdf`·`a\\b.pdf` → 경로 구분자가 `_`로, 제어 문자 `_`, 201자 400, `...` 400, 빈 이름 400 |
| `limitsFivePerItemAndFiftyMiBPerAccount` | 한 항목 5개 후 6번째 409, 다른 항목은 계속 가능. 합계: 5 MiB 파일 10개 후 11번째 409(항목 2개 이상에 나눠서) |
| `otherAccountCannotUseFiles` | other가 owner의 항목 `a`에 올리면 404, owner의 파일 목록(`itemId`로도)은 빈 목록, 내려받기·`PUT`·`DELETE` 404. 없는 `itemId`도 404 |
| `togglesShared` | `PUT {shared:true}` 후 메타 `shared:true`, 모르는 필드·`shared` 아닌 값 400 |
| `deletingItemDeletesItsFiles` | `work.delete(owner, PORTFOLIO, a, 1)` 뒤 그 항목 파일이 없음, 다른 항목 파일은 남음 |
| `deleteRemovesFile` | `DELETE` 후 내려받기 404 |

- [ ] **Step 2: 실패 확인** — `cd backend && ./gradlew test --tests 'kr.timebar.diary.feature.PortfolioAttachmentTest' --console=plain` → 컴파일 실패 또는 404. 출력에서 실패를 확인한다.
- [ ] **Step 3: 구현** — 형식 판정은 서비스의 작은 정적 메서드(앞 바이트 비교)로, 확장자→형식 표와 비교. 오류는 `FeatureInput.fail(...)`(400)·`ApiException(ErrorCode.NOT_FOUND)`·`ApiException(ErrorCode.CONFLICT, 문구)`을 쓴다(`AttachmentController`·`WorkService`와 같은 방식). 항목 소유 확인은 `FeatureStore.optional(user, FeatureType.PORTFOLIO, id)`. 개수·합계는 세고 넣는다 — `shortcut:` 주석(다른 항목에 동시에 올리면 최대 5 MiB × (동시 요청 수 − 1)까지 넘을 수 있다(항목당 5개 상한은 항목 행 잠금으로 동시 업로드에도 지켜진다), 계정 단위 잠금은 필요해질 때). `WorkService.delete`의 `PORTFOLIO` 분기에서 같은 트랜잭션으로 `DELETE FROM portfolio_attachment WHERE owner_id=? AND portfolio_id=?`. 문구: 개수 409 "항목마다 파일을 5개까지 붙일 수 있어요. 쓰지 않는 파일을 먼저 지워 주세요.", 합계 409 "첨부 파일은 합계 50 MiB까지예요. 쓰지 않는 파일을 먼저 지워 주세요.", 형식 400 "PDF·PNG·JPEG·WebP 파일만 올릴 수 있어요.", 불일치 400 "파일 이름의 확장자와 내용의 형식이 달라요.", 크기 400 "파일은 1바이트~5 MiB까지 올릴 수 있어요."
- [ ] **Step 4: 통과 확인** — 위 명령, 이어서 `./gradlew test --console=plain`(전체. 간헐 실패 시험은 위 제약대로).
- [ ] **Step 5: 커밋** `feat: 포트폴리오 항목에 PDF·이미지를 붙이고 형식을 검사한다`

### Task 2: 공개 링크에 첨부 연결(서버)

**Files:**
- Modify: `work/PortfolioLinkController.java`
- Test: `PortfolioAttachmentTest`에 공개 시험을 더하거나 `PortfolioAttachmentPublicTest`로 분리. 기존 `PortfolioUnlockConcurrencyTest`와 `FeatureHttpTest`의 공개 링크 시험은 수정하지 않고 통과해야 한다.

**Interfaces — Consumes:** Task 1의 서비스 메서드. **Produces:**
- `content()`가 항목마다 공개 파일이 있으면 `attachments: [{ id, name, mediaType, sizeBytes }]`를 더한다(없으면 키 없음). `unlock` 응답도 같다.
- `GET /api/public/portfolios/{token}/attachments/{id}`(비밀번호 없는 링크만, 비밀번호 링크는 404), `POST …/{id}` `{password}`(비밀번호 링크 확인·세기는 `unlock`과 같은 메서드, 없는 링크는 비밀번호 없이 허용).
- 비밀번호 확인을 뽑은 메서드: `unlock`의 `lock → 횟수 확인 → 비교 → 틀리면 횟수 저장 후 401` 부분. 응답·상태 코드·잠금 동작은 그대로.

- [ ] **Step 1: 실패하는 시험**

| 시험 | 확인 |
| --- | --- |
| `publicResponseListsOnlySharedFiles` | 항목 `a`에 파일 둘(하나만 `shared`) → 링크 응답 `a`의 `attachments`는 켠 것 하나이고 키는 `id name mediaType sizeBytes`뿐(`owner_id`·`portfolio_id`·`sha256`·`content` 없음). 파일 없는 항목의 키 집합은 이 작업 전과 같음 |
| `publicDownloadSendsSharedFileWithSafeHeaders` | 로그인 없이 `GET` → 200, 본문 같음, 헤더 5개 |
| `publicDownloadRefusesEverythingElse` | 모두 404: 꺼진 파일, 링크 `itemIds`에 없는 항목의 켠 파일, 다른 사람 파일 ID, 닫은(삭제한) 링크, 만료 링크, 비활성 계정, 형식 틀린 토큰, 없는 파일 ID |
| `togglingOffTakesEffectImmediately` | 링크를 만든 뒤 켰다 끄면 응답·내려받기에서 바로 빠짐. 항목을 지우면 파일도 사라짐 |
| `passwordLinkRequiresPostWithPassword` | 비밀번호 링크: `GET` 404, `POST` 틀림 401, 맞음 200+본문, 열 번째 틀림 403 이후 맞는 비밀번호도 403, 틀린 횟수가 `unlock`과 같은 저장값에 쌓임. 열기 전 `GET /api/public/portfolios/{token}`은 `items` 빔·`attachments` 없음 |
| `publicFieldsUnchanged` | `PortfolioLinkController.PUBLIC_FIELDS`가 기존 10개 그대로 |

- [ ] **Step 2: 실패 확인** — 해당 시험만 실행해 404·키 부재로 실패함을 확인.
- [ ] **Step 3: 구현** — 비밀번호 확인을 private 메서드로 뽑아 `unlock`과 새 `POST`가 쓰게 한다(`@Transactional(noRollbackFor = ApiException.class)` 유지, 행 잠금 후 읽기 유지). `content()`는 링크 소유자의 `itemIds`에 있는 항목의 공개 파일을 한 번에 조회해 항목 순서대로 붙인다. `openLink`를 그대로 쓴다.
- [ ] **Step 4: 통과 확인** — `./gradlew test --tests '*PortfolioAttachment*' --tests '*PortfolioUnlock*' --tests '*FeatureHttpTest*' --console=plain`, 이어서 전체.
- [ ] **Step 5: 커밋** `feat: 공개 링크가 공개로 켠 첨부만 내려받게 한다`

### Task 3: API 계약·문서·백업 안내

**Files:**
- Modify: `frontend/scripts/frontend-api-contract.mjs`, `docs/api/frontend-backend-2026-10-10/`(생성 파일은 생성기로만. `README.md`의 경력 화면 행은 손으로), `docs/api/current-api-inventory.md`(`node scripts/api-inventory.mjs`로), `docs/database/current-database.md`(ERD·테이블 목록·테이블 정의에 `portfolio_attachment`), `backend/src/main/java/kr/timebar/diary/operations/BackupService.java`(`EXCLUDED`에 "포트폴리오 첨부 파일")
- Test: `BackupTest`에 제외 목록 문구 확인(있으면 기존 방식), `node scripts/frontend-api-contract.mjs --check`, `node scripts/api-inventory.mjs --check`

**Interfaces — Consumes:** Task 1·2의 경로와 모양. **Produces:** 계약에 위 7개 경로(내 첨부 5, 공개 2), 스키마 `PortfolioAttachment`, `PublicPortfolioItem.attachments`(선택), 오류 코드 400·404·409(내 첨부), 401·403·404(공개 POST).

- [ ] **Step 1: 실패하는 확인** — 계약 소스를 먼저 고치고 `cd frontend && node scripts/frontend-api-contract.mjs --check`와 `node scripts/api-inventory.mjs --check`가 생성물과 어긋나 실패함을 확인한다. `BackupTest`는 백업 응답의 제외 목록에 새 문구가 없어 실패함을 확인한다.
- [ ] **Step 2: 구현** — 생성기 실행(쓰기 모드, `api-inventory.mjs`) → 생성 파일 포함. 각 경로 설명에 한도·형식·공개 조건·`unlock`과 틀린 횟수를 공유한다는 점을 적는다. `current-database.md`는 기존 표 형식을 따른다.
- [ ] **Step 3: 통과 확인** — 두 `--check`, `./gradlew test --tests '*BackupTest*'`, `python3 scripts/docs/verify_documentation.py`.
- [ ] **Step 4: 커밋** `docs: 포트폴리오 첨부 API·DB 문서와 계약을 맞춘다`

### Task 4: 프런트 모듈(확인·클라이언트·문구)

**Files:**
- Create: `frontend/src/features/career/portfolioAttachments.mjs`, `frontend/tests/portfolio-attachments.test.mjs`
- Modify: `frontend/src/features/i18n/dictionary.mjs`(이 Task에서 쓰는 문구)

**Interfaces — Produces:** 순수 함수 `attachmentProblem(file, { existing, totalBytes })`(확장자·크기·0바이트·항목당 5개·합계), `attachmentLabel(mediaType)`(PDF·PNG·JPEG·WebP), `attachmentErrorText(error)`(400·404·409·413·연결 실패), `publicCounts(list)`, 상수 `MAX_BYTES=5*1024*1024`·`MAX_PER_ITEM=5`·`ACCEPT`. 클라이언트 `createPortfolioAttachmentClient({ request, fetcher })`: `list(itemId?)`, `upload(itemId, file)`, `setShared(id, shared)`, `remove(id)`, `download(id)`(blob), 공개용 `downloadPublic(token, id, password?)`(비밀번호가 있으면 POST). `attachmentClient.mjs`를 본뜬다.

- [ ] **Step 1: 실패하는 시험**(`attachment-client.test.mjs` 방식) — 허용·거부 확장자(대소문자), 0바이트·5 MiB 경계, 6번째 개수·합계 거부 시 요청을 보내지 않음, 오류 문구, 요청 URL·메서드·본문(`itemId` 폼 필드, 비밀번호는 POST 본문이고 URL에 없음), 영어 사전에 새 문구가 모두 있음(`i18n-dictionary.test.mjs`).
- [ ] **Step 2: 실패 확인** — `cd frontend && node --test tests/portfolio-attachments.test.mjs`.
- [ ] **Step 3: 구현**.
- [ ] **Step 4: 통과 확인** — 위 시험과 `node --test --test-concurrency=1 tests/*.test.mjs`(알려진 `i18n-dictionary` 경로 공백 문제는 REVIEW로 적고 공백 없는 사본으로 따로 확인).
- [ ] **Step 5: 커밋** `feat: 포트폴리오 첨부의 확인·요청·문구 모듈`

### Task 5: 항목 수정 창의 첨부 구역

**Files:**
- Create: `frontend/src/components/PortfolioAttachmentPanel.vue`
- Modify: `frontend/src/views/work/CareerDocsView.vue`(편집 창에 패널, 목록 줄에 첨부 건수), `frontend/src/features/i18n/dictionary.mjs`, 필요하면 `frontend/src/store/career.js`(첨부 목록 저장소)
- Test: 시험은 Task 4의 모듈이 맡는다. 화면은 소스 정규식 시험(`touch-targets-imp026.test.mjs`·`selection-state-q33.test.mjs`의 방식)으로 `role="switch"`·`aria-label`·`v-html` 없음을 확인

**Interfaces — Consumes:** Task 4의 모듈. **Produces:** 설계 6절의 구역. `PortfolioAttachmentPanel`의 props `item-id`(저장 전이면 빈 값), 이벤트 없음(목록·건수는 저장소가 맡는다).

- [ ] **Step 1: 실패하는 시험** — 정규식 시험: 새 컴포넌트에 `role="switch"`와 `aria-label`, `v-html` 없음, 첨부 목록이 `CareerDocsView`의 편집 창과 항목 줄에 쓰임.
- [ ] **Step 2: 실패 확인**.
- [ ] **Step 3: 구현** — 설계 6절 그대로(불러오는 중·불러오기 실패와 다시 시도·빈 상태·올리는 중·올리기 실패·켜기 실패·삭제 확인과 실패는 해당 줄 아래 `role="alert"`·삭제 뒤 포커스는 제목). 업로드는 `<input type="file" hidden :accept>`를 버튼으로 연다(누르는 높이 44px). 새 항목이면 안내 문구만. 로그아웃 상태는 패널을 그리지 않는다. 계정이 바뀌면 목록을 비운다. 늦은 응답(연속 요청·창 닫기)은 반영하지 않는다.
- [ ] **Step 4: 통과 확인** — 프런트 전체 시험, `npm run build:web`.
- [ ] **Step 5: 커밋** `feat: 항목 수정 창에서 첨부 파일을 올리고 공개 여부를 정한다`

### Task 6: 공개 화면의 첨부 내려받기

**Files:**
- Modify: `frontend/src/views/share/PublicPortfolioView.vue`, `frontend/src/features/career/portfolioLinks.mjs`(필요하면), `frontend/src/features/i18n/dictionary.mjs`
- Test: `frontend/tests/portfolio-links.test.mjs`에 추가(순수 함수 부분)

**Interfaces — Consumes:** Task 4의 `downloadPublic`. **Produces:** 항목마다 `item.attachments`가 있을 때만 "첨부 파일" 목록과 `[내려받기]`(44px). 비밀번호 링크는 열 때 넣은 비밀번호를 이 화면의 메모리에만 두고 POST로 받는다. 파일이 없는 항목의 화면은 이전과 같다.

- [ ] **Step 1: 실패하는 시험** — 비밀번호 링크는 POST, 아니면 GET이고 URL에 비밀번호가 없음, 실패 문구(404·403·연결), `attachments`가 없으면 목록을 그리지 않음.
- [ ] **Step 2: 실패 확인**.
- [ ] **Step 3: 구현** — `fetch`로 blob을 받아 `<a download>`로 저장한다(`URL.createObjectURL` 해제). 내려받는 중 버튼 `aria-busy`, 실패는 그 줄 아래 `role="alert"`.
- [ ] **Step 4: 통과 확인** — 프런트 전체 시험, 빌드.
- [ ] **Step 5: 커밋** `feat: 공개 포트폴리오에서 공개로 켠 첨부를 내려받는다`

### Task 7: 기록·문서(브라우저 확인은 컨트롤러가 따로 한다)

**Files:**
- Modify: `docs/dev-docs/07-*.md`(RUN-306), `docs/dev-docs/10-개발-우선순위-통합표.md`(1-1절 PR-26 행, 7-2절 ② 행 삭제·후속 행, 7-4절 DEC-71~73과 변경 이력), `docs/design/12-decisions-and-open-issues.md`(DEC-71~73), `docs/releases/backlog.md`, `docs/agent/records/2026-12-15-PR-26-파일-첨부/`(checklist·context-notes·verification), 설계 문서 상태 `승인(2026-12-15 사용자)`
- 실행 증빙이 없는 PASS는 쓰지 않는다. 못 한 것은 `NOT_RUN`·`REVIEW`.

- [ ] **Step 1:** 컨트롤러가 브라우저 확인 결과를 주면 위 파일을 갱신한다.
- [ ] **Step 2:** `python3 scripts/docs/verify_documentation.py`, `python3 -B scripts/verify_agent_kit.py`.
- [ ] **Step 3: 커밋** `docs: PR-26 ② 파일 첨부 기록`
