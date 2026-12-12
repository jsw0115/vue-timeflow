# PR-25 이력서 템플릿 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 이력서에 신입·경력·기술 중심 구성 템플릿, 넣을 경력·활동·포트폴리오 선택, 자격증·어학·수상·연락처, 미리보기를 더하고 버전에 선택 항목 내용을 고정한다.

**Architecture:** 템플릿 정의와 조립은 화면 순수 모듈 `resumeTemplate.mjs` 한 곳에 둔다. 미리보기·내보내기·버전 보기가 같은 조립 결과를 쓴다. 서버는 `RESUME` 기록에 새 필드를 검사해 저장하고, 버전을 만들 때 선택된 기록에서 이력서에 그리는 칸만 복사한다. DB 마이그레이션은 없다.

**Tech Stack:** Spring Boot 3.5(Java 17, JUnit 5, H2), Vue 3 SFC, Node `node:test`

**Spec:** `docs/superpowers/specs/2026-12-12-resume-template-design.md`

## Global Constraints

- 템플릿 ID `entry`·`experienced`·`skills`. 템플릿 없음 = `experienced`.
- 항목 ID `profile contact education career activities portfolio skills certificates languages awards`. `profile`은 숨길 수 없다.
- 순서: entry = profile, contact, education, activities, skills, certificates, languages, awards, career, portfolio / experienced = profile, contact, career, activities, skills, certificates, languages, education, awards, portfolio / skills = profile, contact, skills, activities, portfolio, career, certificates, languages, education, awards.
- 제목: 기본 contact "연락처", education "학력", career "경력", activities "활동", portfolio "포트폴리오", skills "보유 기술", certificates "자격증", languages "어학", awards "수상". entry는 activities "활동·프로젝트", career "경력·인턴". experienced는 activities "프로젝트". skills는 activities "프로젝트·활동".
- 선택 배열 null = 예전 이력서: 경력 전체, 활동·포트폴리오 없음. 새 UI에서 저장하면 세 배열을 항상 배열로 보낸다.
- 한도: 선택 배열 각 200개(ID 1~100자), 자격증·어학·수상 각 30건, hiddenSections 10개, phone 40자(`[0-9 +()\-]`), education 2000자, date는 빈 값·`YYYY-MM`·`YYYY-MM-DD`.
- 버전 복사 칸: careers = id, sourceVersion, title, period, startDate, endDate, employmentStatus, role, company, department, stack / activities = id, sourceVersion, title, activityType, date, endDate, role, skillTags, achievements / portfolio = id, sourceVersion, title, kind, links, updatedAt.
- 버전 128 KiB 초과 문구(409): "고른 항목이 너무 많아 버전을 만들 수 없어요. 넣을 항목을 줄여 주세요."
- 연락처는 이력서 탭·미리보기·내보낸 파일·버전에만 쓴다. `v-html` 금지. 디자인 토큰만 쓴다(새 hex·radius·그림자 금지). UI 작업 전 `DESIGN.md` 전체를 읽는다.
- 새 소스 파일 첫 줄에 한국어 한 줄 머리 주석.

## Review Focus

1. 다른 계정의 경력·활동 ID를 이력서 선택에 넣고 버전을 만들면 내용이 들어가면 안 된다 → Task 2 `ignoresForeignAndDeletedIds`.
2. 선택한 기록을 지운 뒤 미리보기·버전이 깨지지 않아야 한다 → Task 2 같은 시험, Task 4 "지워진 ID는 무시한다".
3. 예전 이력서(새 필드 없음)와 예전 버전(careers 없음)이 그대로 열려야 한다 → Task 2 `legacyResumeKeepsAllCareers`, Task 5 "예전 버전은 기본 정보만".
4. 자격증 줄에서 이름을 비우고 저장하면 서버 400 대신 화면이 막아야 한다 → Task 6 저장 버튼 비활성 조건과 안내.
5. 보유 기술 추천이 이미 쓴 기술(대소문자 다름)을 다시 추천하면 안 된다 → Task 4 `skillSuggestions` 시험.

---

### Task 1: 서버 RESUME 필드와 검사

**Files:**
- Modify: `backend/src/main/java/kr/timebar/diary/feature/FeatureType.java`(RESUME 필드 문자열)
- Modify: `backend/src/main/java/kr/timebar/diary/feature/FeatureInput.java`(ARRAYS, 길이, `case RESUME`)
- Test: `backend/src/test/java/kr/timebar/diary/feature/ResumeTemplateInputTest.java`(새)

**Interfaces:**
- Produces: RESUME 필드 `name headline years skills education template hiddenSections careerIds activityIds portfolioIds certificates languages awards email phone links`, 필수 `name`.

- [ ] **Step 1: 실패 시험** `ResumeTemplateInputTest`
  - `acceptsTemplateSelectionsAndEntries`: template "entry", hiddenSections ["contact"], careerIds ["a"], activityIds 21개(포트폴리오 20개 제한이 걸리지 않음), certificates [{name:"정보처리기사", issuer:"한국산업인력공단", date:"2024-06"}], languages [{test:"TOEIC", score:"900", date:"2024-05-01"}], awards [], email "me@example.com", phone "+82 10-1234-5678", links ["https://github.com/me"], education 1500자 → 통과
  - `rejectsBadValues`: template "modern", hiddenSections ["profile"], hiddenSections ["unknown"], careerIds 201개, certificates 31건, certificates [{issuer:"x"}](name 없음), certificates [{name:"x", extra:"y"}], languages [{test:"x", date:"2024/06"}], phone "010-12a", email "bad", links ["ftp://x"], education 2001자 → 각각 `VALIDATION_FAILED`
  - `legacyResumeStillValid`: name·headline·years·skills·education만 → 통과
- [ ] **Step 2:** `cd backend && ./gradlew test --tests '*ResumeTemplateInputTest' --console=plain` → FAIL
- [ ] **Step 3: 구현** `FeatureType.RESUME` 필드 추가. `FeatureInput`: ARRAYS에 `hiddenSections careerIds portfolioIds certificates languages awards` 추가, education 길이 2000(별도 한도), `case RESUME -> validateResume(body)`(years 검사 유지 + 위 규칙, 링크는 `validateLinks`). 객체 배열 항목은 Map이고 허용 키만.
- [ ] **Step 4:** 같은 명령 PASS, `CareerDetailInputTest`·`FeatureHttpTest` PASS
- [ ] **Step 5: Commit** `feat(career): 이력서 템플릿·선택·자격증·연락처 필드를 서버에서 검사한다`

### Task 2: 버전에 선택 항목 고정

**Files:**
- Modify: `backend/src/main/java/kr/timebar/diary/career/DocumentVersions.java`(`content` resume 분기, 크기 초과 처리)
- Test: `backend/src/test/java/kr/timebar/diary/career/DocumentVersionsTest.java`

**Interfaces:**
- Consumes: Task 1 필드
- Produces: 버전 `content` = `{ resume, sourceVersion, careers: [...], activities: [...], portfolio: [...] }`(칸은 Global Constraints)

- [ ] **Step 1: 실패 시험**(DocumentVersionsTest에 추가)
  - `resumeVersionCopiesSelectedRecordsOnly`: 경력 2개(c1, c2), 활동 2개(a1, a2), 포트폴리오 1개 저장, 이력서 careerIds [c2], activityIds [a1], portfolioIds [] → 버전 careers id 목록 [c2], activities [a1], portfolio []. 경력 c2의 `duties`가 버전에 없다. 이후 c2 title 변경 → 버전의 title은 그대로
  - `legacyResumeKeepsAllCareers`: careerIds 없음 → careers 2개, activities·portfolio 빈 배열
  - `ignoresForeignAndDeletedIds`: other 계정 경력 ID와 지운 활동 ID를 선택에 넣음 → 버전에 없음
  - `tooLargeResumeVersionIsConflict`: 활동 achievements를 길게 채워 128 KiB를 넘김 → `CONFLICT`, 메시지 Global Constraints 문구
- [ ] **Step 2:** `./gradlew test --tests '*DocumentVersionsTest' --console=plain` → FAIL
- [ ] **Step 3: 구현** `content(owner, "resume")`에서 선택 ID 순서대로 `store.optional(owner, type, id)`로 찾고 칸만 복사. ids가 null이면 경력은 `store.all` 전체, 나머지는 빈 목록. resume 버전을 저장하기 전에 JSON 크기가 131072바이트를 넘으면 `ApiException(CONFLICT, 문구)`.
- [ ] **Step 4:** 같은 명령 PASS, `CareerHttpTest` PASS
- [ ] **Step 5: Commit** `feat(career): 이력서 버전에 고른 경력·활동·포트폴리오를 고정한다`

### Task 3: API 계약

**Files:**
- Modify: `frontend/scripts/frontend-api-contract.mjs`(RESUME 전용 속성, DocumentVersionDetail 설명)
- Regenerate: `docs/api/frontend-backend-2026-10-10/{catalog.md,specification.md,openapi.json,operations.json}`

- [ ] **Step 1:** RESUME 분기: `template` choice, `hiddenSections` array(9개 항목 ID choice, max 10), `careerIds`·`activityIds`·`portfolioIds` array(string(100), max 200), `certificates`·`awards` array(object {name, issuer, date}, required name, max 30), `languages` array(object {test, score, date}, required test, max 30), `phone` pattern, `education` string(2000), `email` format email. `RESUMECreate.description`에 null 선택 규칙과 연락처 범위 한 문장. DocumentVersionDetail 설명에 careers·activities·portfolio와 409 크기 문구.
- [ ] **Step 2:** `cd frontend && node scripts/frontend-api-contract.mjs && node scripts/frontend-api-contract.mjs --check && node --test tests/frontend-api-contract.test.mjs` → PASS
- [ ] **Step 3: Commit** `docs(api): 이력서 템플릿 필드와 버전 내용을 계약에 반영했다`

### Task 4: 조립 모듈 `resumeTemplate.mjs`

**Files:**
- Create: `frontend/src/features/career/resumeTemplate.mjs`
- Test: `frontend/tests/resume-template.test.mjs`(새)

**Interfaces:**
- Produces:
  - `TEMPLATES: [{ id, label, order: string[], headings: Record<string,string> }]`, `SECTION_IDS`, `HIDEABLE_SECTIONS`(profile 제외), `templateOf(id) → template`(없거나 모르면 experienced)
  - `selectRecords(resume, { careers, activities, portfolio }) → { careers, activities, portfolio }` 선택 규칙·정렬(경력 startDate 내림차순, 활동 date 내림차순, 포트폴리오 updatedAt 내림차순), 지워진 ID 무시
  - `initialSelection(resume, careers) → { careerIds, activityIds, portfolioIds }` null이면 경력 전체 ID·[]·[]
  - `unselectedCount(resume, lists) → number` 배열이 하나라도 null이면 0
  - `composeResume(resume, { careers, activities, portfolio }, { maskCompany = false, t = korean } = {}) → Section[]` 이미 고른 목록을 받는다. Section = `{ id, heading, text?, lines?, table?: { head, rows }, items?: [{ title, meta, bullets }] }`, profile은 `{ id:'profile', name, headline, years }`. 빈 항목·숨긴 항목 제외
  - `skillSuggestions(skills, careers, activities) → string[]` 최대 12, 대소문자 무시 중복 제거, `stack`은 `,` `·` `/` 구분
  - `toExportSections(sections) → sectionsToHtml 입력`(title/meta/h2/p/list/table)
- [ ] **Step 1: 실패 시험** — 템플릿 3개 순서·제목이 Global Constraints와 같다 / 템플릿 없음은 experienced / null 선택은 경력 전체·활동 없음 / 배열 선택은 그 ID만, 지워진 ID는 무시한다 / 숨긴 항목과 빈 항목은 빠진다 / 경력 표는 기간·역할·소속·프로젝트이고 maskCompany면 "회사명 비공개" / 자격증 줄 "정보처리기사 · 한국산업인력공단 · 2024-06" / `skillSuggestions('vue · SQL', [{ stack: 'Vue, React / SQL' }], [{ skillTags: ['Docker', 'react'] }])` = `['React', 'Docker']` / toExportSections 첫 항목 title이 이름
- [ ] **Step 2:** `cd frontend && node --test tests/resume-template.test.mjs` → FAIL
- [ ] **Step 3: 구현** 위 시그니처. 기간 글은 기존 `periodLabel`, 활동 종류는 `activityTypeLabel` 재사용
- [ ] **Step 4:** 같은 명령 PASS
- [ ] **Step 5: Commit** `feat(career): 이력서 템플릿 조립 모듈을 더했다`

### Task 5: 저장소·버전 보기 연결

**Files:**
- Modify: `frontend/src/features/records/resumeStore.mjs`(RESUME fields·empty)
- Modify: `frontend/src/features/career/documentVersions.mjs`(`snapshotSections` resume 분기, `entries` resume 키)
- Test: `frontend/tests/document-versions.test.mjs`, `frontend/tests/career-store.test.mjs`

**Interfaces:**
- Consumes: Task 4 `composeResume`
- Produces: resume empty = 기존 + `template:''`, `hiddenSections:[]`, `careerIds:null`, `activityIds:null`, `portfolioIds:null`, `certificates:[]`, `languages:[]`, `awards:[]`, `email:''`, `phone:''`, `links:[]`

- [ ] **Step 1: 실패 시험** — 새 버전(content.careers 등)은 템플릿 순서의 항목별 `{ heading, rows }`가 된다 / 예전 버전은 기본 정보만 / 두 resume 버전 비교에서 활동 하나 추가가 바뀜으로 잡힌다(항목 단위 키 `section:<id>`) / 저장소가 새 필드를 보내고 받는다
- [ ] **Step 2:** `node --test tests/document-versions.test.mjs tests/career-store.test.mjs` → FAIL
- [ ] **Step 3: 구현** snapshotSections resume: content.careers가 있으면 `composeResume(content.resume, { careers: content.careers, activities: content.activities ?? [], portfolio: content.portfolio ?? [] }, { maskCompany, t })` 결과를 `{ heading, rows }`로 바꾼다(profile은 '기본 정보'). 없으면 기존 출력 그대로.
- [ ] **Step 4:** 같은 명령 PASS
- [ ] **Step 5: Commit** `feat(career): 이력서 저장소와 버전 보기를 템플릿 구성에 맞췄다`

### Task 6: 이력서 탭 화면

**Files:**
- Create: `frontend/src/components/ResumeTemplateEditor.vue`(템플릿·연락처·학력·자격증·어학·수상·넣을 항목·숨길 항목·기술 추천 입력)
- Create: `frontend/src/components/ResumePreview.vue`(`composeResume` 결과 표시)
- Modify: `frontend/src/views/work/CareerDocsView.vue`(이력서 탭, `exportDoc` resume 분기를 `toExportSections`로, 충돌 비교 행, 로그아웃 예시)
- Modify: `frontend/src/features/i18n/dictionary.mjs`(새 문구 영어)
- Test: `frontend/tests/resume-template-view.test.mjs`(새, 소스 문자열 검사), `frontend/tests/i18n-dictionary.test.mjs`

**Interfaces:**
- Consumes: Task 4·5
- `ResumeTemplateEditor` props `{ modelValue, careers, activities, portfolio, editable }`, emit `update:modelValue`. `ResumePreview` props `{ sections }`.

- [ ] **Step 0:** `DESIGN.md` 전체와 `.omd/preferences.md`를 읽고, 기존 `.tabs`·`.filter`·`.form-row`·`.card` 패턴을 확인한다.
- [ ] **Step 1: 실패 시험** — 템플릿이 `role="radiogroup"`과 `aria-checked`를 쓴다 / 미리보기 영역은 `aria-label`이 있고 `aria-live`·`v-html`이 없다 / 저장할 때 세 선택 배열이 배열이다(`initialSelection` 사용) / 이름이 빈 자격증·어학·수상 줄이 있으면 저장 버튼이 막히고 안내가 보인다 / "아직 고르지 않은 항목" 문구가 `unselectedCount`를 쓴다 / 내보내기 resume 분기가 `toExportSections`를 쓴다 / 새 화면 파일에 hex 색이 없다
- [ ] **Step 2:** `node --test tests/resume-template-view.test.mjs tests/i18n-dictionary.test.mjs` → FAIL
- [ ] **Step 3: 구현** 데스크톱(≥1024px) 입력·미리보기 2열, 그 아래는 1열. 경력·활동·포트폴리오 목록은 로그인 때 기존 저장소에서 불러온다. 로그아웃은 예시 이력서로 템플릿·미리보기만 동작하고 저장 안내.
- [ ] **Step 4:** 같은 명령 PASS, `npm run build:web` 성공
- [ ] **Step 5: 브라우저 확인** 격리 DB + `chat-local` 백엔드 + `npm run dev`. 320·768·1280px에서 가로 넘침 0, 키보드로 템플릿·체크·추가·삭제·추천·저장, 저장 → 새로고침 유지, 버전 만들기 → 원본 경력 수정 → 버전 그대로, PDF 내보내기 순서가 템플릿과 같다
- [ ] **Step 6: Commit** `feat(career): 이력서 탭에 템플릿·항목 선택·미리보기를 더했다`

### Task 7: 전체 검증과 문서

**Files:**
- Modify: `docs/dev-docs/01·06·07·09·10`, `docs/dev-docs/README.md`, 작업 기록 `docs/agent/records/2026-12-12-PR-25-이력서-템플릿/`

- [ ] **Step 1:** `cd backend && ./gradlew test --console=plain` PASS
- [ ] **Step 2:** `cd frontend && node --test --test-concurrency=1 tests/*.test.mjs` PASS, `npm run build:web` PASS
- [ ] **Step 3:** 01·10 PR-25를 완료로, 06 IM-15 5단계 처리 결과, 07 RUN 행(명령·결과), README 버전 갱신. `python3 scripts/docs/verify_documentation.py` PASS
- [ ] **Step 4: Commit** `docs(dev-docs): PR-25 이력서 템플릿 완료를 기록했다`
