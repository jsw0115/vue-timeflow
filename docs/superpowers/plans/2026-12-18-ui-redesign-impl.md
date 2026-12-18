# Timebar Diary UI 전면 개편 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 개편 설계 문서에 맞춰 Timebar Diary 웹·앱의 화면 계약을 바꾼다. 범위는 토큰·테마, 목적지 5개 셸, 공통 컴포넌트, 시범 화면 3개(오늘·할 일·환경설정), 플랫폼 일부다. 저장소·API·인증은 그대로 둔다.

**Architecture:** 단계 순서는 다음과 같다.

1. Critical 결함 5개를 지금 디자인에서 먼저 고친다.
2. 계약 문서(DESIGN.md 본문과 규칙 문서)를 바꾼다.
3. `tokens.css`를 유일한 토큰 원천으로 다시 만든다. 옛 이름은 별칭으로 남긴다.
4. `App.vue`를 `frontend/src/shell/`의 헤더·내비게이션 컴포넌트로 나눈다.
5. 공통 컴포넌트 `Tb*`를 `frontend/src/design-system/components/`에 만든다.
6. 시범 화면 3개를 이 컴포넌트로 옮긴다.
7. 전역 CSS를 정리한다.

각 단계는 저장소 방식대로 검사한다.
- 소스·정규식 검사는 `node --test`로 한다.
- 렌더 검사는 Vite SSR의 `renderToString`으로 한다.
- 실제 화면 확인은 headless Chrome으로 한다.

**Tech Stack:** Vue 3.5 SFC(JavaScript), Vue Router 4.6, Vite 6, Capacitor 7.4, Electron 41, node:test, postcss, puppeteer-core(스크래치패드), Python 3 문서 스크립트.

**Spec:** 설계 원문은 아래 문서다. 실행자는 이 계획과 함께 읽는다.
- `docs/ui-redesign/REDESIGN_PLAN.md`: 단계, 결정 D1–D16, 종료 조건
- `docs/ui-redesign/DESIGN_SYSTEM.md`: 값
- `docs/ui-redesign/INFORMATION_ARCHITECTURE.md`: 메뉴·화면
- `docs/ui-redesign/COMPONENT_SPECIFICATION.md`: 컴포넌트 API
- `docs/ui-redesign/PLATFORM_DESIGN_GUIDE.md`: 플랫폼
- 시안: `docs/ui-redesign/mockups/index.html`

## Global Constraints

**스택과 범위**
- Keep Vue 3 + Vite + Capacitor + Electron. No new UI framework.
- The only new dependencies are the 4 Capacitor plugins: `@capacitor/app`, `@capacitor/keyboard`, `@capacitor/status-bar`, `@capacitor/haptics`, all `^7`.
- No API, DB, or auth changes. Do not change store contracts.
- Do not replace real data with fake data. Keep login, signup, search, filters, permissions, and submissions.

**토큰과 크기**
- Tokens come from a single source (`frontend/src/design-system/tokens.css`). No raw hex, radius, or spacing values in components.
- iOS 14 is kept (D13).
  - No `dvh`, `inert`, or `@container` without the stated fallback.
  - Use `<dialog>` and `:focus-visible` only with the fallbacks in PLATFORM_DESIGN_GUIDE 4-6.
  - `HTMLDialogElement.showModal`은 Safari 15.4부터 있다. 그래서 `Modal.vue`를 `div role="dialog"`로 바꾼다(T4c).
- Hit targets: 44 on web/iOS, 48 on Android (`--hit-min`).

**표시 규칙과 문구**
- Plan and actual are never distinguished by color alone. Use pattern plus a text label.
- The signal color (`--c-signal`) is used only for 지금 and 기록.
- Copy follows the terms in DESIGN.md.
- New copy goes into `frontend/src/features/i18n/dictionary.mjs` (`tr`) or `messages.mjs` (`SHELL`) in the same commit.

**새 파일**
- Every new source file gets a one-line Korean header comment (AGENTS.md §5). It goes below `<script setup>` or the import directives. Config and generated files are exempt.

**태스크 마무리**
- Each task ends with three checks:
  - its own tests
  - the full test run, with no new failures against the T0 baseline
  - `cd frontend && npm run build:web`
- Add the browser scenario for the task when the task lists one.

**이번 계획에서 정한 사항** (설계 문서끼리 다르거나 비어 있던 곳)
- 공통 컴포넌트 위치는 `frontend/src/design-system/components/`다. 이름 앞에 `Tb`를 붙인다. COMPONENT_SPECIFICATION을 따랐고, REDESIGN_PLAN 4단계는 `components/`라고 적었다.
- `TbButton` 파괴 변형의 이름은 `destructive`다. 작업 지시의 "danger"는 쓰지 않는다.
- 이름 대응:

| 작업 지시의 이름 | 이 계획에서 쓰는 것 |
|---|---|
| `TbConfirmDialog` | `TbDialog` + 함수 `tbConfirm()` |
| `TbDemoNotice` | `TbBanner tone="demo"` |
| `TbStatusBadge` | `TbBadge variant="status"` |

- 포커스 가두기는 `frontend/src/composables/useOverlayFocus.js` 하나다. T1에서 만들고 T4c·T5b가 넓힌다.
- `/events/dday`는 리다이렉트하지 않는다. `DdayManageView`(표 보기·삭제)를 잃지 않기 위해서다. 메뉴에서만 빼고 `/dday`에서 링크한다. IA의 보기 전환 통합은 남은 일로 보고한다.
- 플래너 기본 보기 이관(D9)은 한 번만 한다(T3). 이관 뒤에 사용자가 다시 '일간'을 골라도 유지된다.
- 갓생 점수는 오늘 화면에서 뺀다. 집중 시간 입력이 시연 상수라서다(D16 계산은 `StatsGodlifeView.WEIGHTS` 그대로).

**커밋**
- `git add`에는 경로를 하나씩 적는다. `-A`와 `.`은 쓰지 않는다. 작업 트리에 사용자 변경(`.omd/preferences.md`)과 추적하지 않는 폴더(`graphify-out/`, `screenshots/`, 작업 기록 폴더)가 있다.
- 메시지는 한국어 conventional commit이다(`feat: …`, `fix: …`, `docs: …`, `refactor: …`, `test: …`).
- 메시지 끝에 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`을 붙인다.
- push·PR은 사용자 확인 뒤에만 한다.

**검증 환경**
- 백엔드 :8080과 Vite :5173은 사용자가 띄웠다. 끄거나 다시 시작하지 않는다.
- 테스트 계정은 `demo@timebar.local` / `Timebar2026!`(격리 개발 DB)이다.

## Review Focus

1. 세피아·강조색을 저장한 사용자, 그리고 플래너 기본 보기를 '일간'으로 저장한 사용자. 기대: 라이트·월간으로 한 번 옮겨지고 안내를 한 번 본다. 그 뒤 다시 고른 값은 유지된다. 테스트: T3 `preference-migration.test.mjs`.
2. 기록 중에 탭을 옮기거나 화면이 언마운트될 때. 기대: 진행 중 기록과 경과 시간이 그대로다. 타이머와 `recover()`는 하나만 돈다. 테스트: T5d `recording-shared.test.mjs`.
3. 리다이렉트된 경로(`/chat/mentions`, `/chat/tags`)나 숨긴 경로를 고정해 둔 내 메뉴. 기대: 새 경로로 옮겨지고 조용히 사라지지 않는다. 테스트: T4a `menu-model.test.mjs` "고정 항목 이관".
4. 숨긴 화면 딥링크(`/insight`, `/work/labor` 등). 기대: 화면이 그대로 열리고, 위에 "준비 중인 화면이에요…" 안내와 돌아가기 링크가 붙는다. 빈 화면이나 404가 아니다. 테스트: T4a `HiddenScreenNotice` SSR.
5. 라우트 이동으로 닫힌 겹침(알림 패널은 경로가 바뀌면 닫힌다). 기대: 배경의 `aria-hidden`이 풀리고 포커스가 돌아온다. 키보드 가둠이 남지 않는다. 테스트: T1 `hideOutside` 복원, T4c 언마운트 해제.

---

### Task 0: 기준선과 브라우저 검증 스크립트

**Files:**
- Create: `/private/tmp/claude-501/s/797406534218/scratchpad/browser/redesign-check.mjs` (저장소 밖)
- Modify: `docs/agent/records/2026-12-18-UI-전면개편-3단계-구현/plan.md`, `verification.md` (이미 있는 추적 안 된 작업 기록)

**Interfaces:**
- Produces:
  - 실행 형식: `node redesign-check.mjs --scenario <name> [--routes a,b] [--widths 390,768,1024,1440] [--theme light|dark|contrast] [--login]`
  - 결과: 경로×폭마다 `status`, `overflowX`(`scrollWidth > innerWidth`), 콘솔 오류 수, 스크린숏 `out-redesign/<scenario>/<route>-<w>-<theme>.png`
  - 시나리오 하나라도 실패하면 종료 코드 1이다.
  - 기준선 수치(통과·실패 테스트 이름)

- [ ] **Step 1: 기준선 테스트 실행**

Run: `cd "/Users/swjeong/Desktop/000. project/vue-timeflow/frontend" && node --test --test-concurrency=1 tests/*.test.mjs 2>&1 | tail -12`
Expected: `ℹ tests N`, `ℹ pass P`, `ℹ fail F`.
- N·P·F와 실패한 테스트 이름을 `verification.md`에 "T0 기준선"으로 적는다.
- `i18n-dictionary.test.mjs`를 따로 돌리면 13개 하위 테스트가 모두 통과했다(2026-12-18 확인). 그러니 미리 REVIEW로 적지 않는다.
- 전체 실행에서만 실패하면 REVIEW로 적는다. 사유는 경로 공백 문제다.

- [ ] **Step 2: 기준선 빌드·문서 검사**

Run: `npm run build:web && cd .. && python3 scripts/docs/verify_documentation.py && python3 -B scripts/verify_agent_kit.py && python3 scripts/docs/build_screen_catalog.py --check`
Expected: 네 명령 모두 종료 코드 0이다. 마지막 명령은 `화면 목록·라우터·컴포넌트 경로 일치.`를 출력한다.

- [ ] **Step 3: 브라우저 스크립트 작성**

같은 폴더의 `run6.mjs`가 쓰는 방식을 그대로 쓴다.
- `puppeteer-core`를 쓰고 `EXE`에는 `run6.mjs`의 Chrome 경로를 넣는다.
- `--login`이면 다음 순서로 세션을 만든다.
  1. `POST /api/auth/login`을 보낸다. 본문은 `{ email:'demo@timebar.local', password:'Timebar2026!' }`다.
  2. 받은 `data`를 `evaluateOnNewDocument`로 `sessionStorage['timeflow.session.v1']`에 넣는다.
- `--theme`이면 `localStorage['timeflow.theme.v1']`에 `{"theme":"<v>","followSystem":false}`를 넣는다.
- 시나리오는 이름별 함수로 둔다. 각 태스크가 함수를 하나씩 추가한다. 기본 시나리오 `overflow`는 경로×폭마다 위 결과를 기록한다.

- [ ] **Step 4: 기본 시나리오 실행**

Run: `cd /private/tmp/claude-501/s/797406534218/scratchpad/browser && node redesign-check.mjs --scenario overflow --routes /,/tasks,/settings/theme --widths 390,1440 --login`
Expected: 6행이 나오고 모두 `status 200`이다. `overflowX` 값은 기준선으로 적는다. 지금 실패하는 값도 적는다.

- [ ] **Step 5: 기록**

작업 기록 `plan.md`의 `[기입]`을 채운다. 요청, 범위, 이 계획의 링크 `docs/superpowers/plans/2026-12-18-ui-redesign-impl.md`를 적는다. 커밋하지 않는다(추적 안 된 폴더이고, Final에서 함께 다룬다).

---

### Task 1: Critical 선수정 C1–C5 (현재 디자인 유지)

**Files:**
- Create: `frontend/src/composables/useOverlayFocus.js`
- Create: `frontend/tests/critical-fixes.test.mjs`
- Create: `frontend/tests/inline-style-budget.test.mjs`
- Modify:
  - `frontend/src/views/tasks/TaskListView.vue:46-51,80,90-100`
  - `frontend/src/views/tasks/TaskDetailView.vue:165,229`
  - `frontend/src/views/home/DdayView.vue:44`
  - `frontend/src/views/settings/SettingsSupportView.vue:111`
  - `frontend/src/views/diary/DiaryEntryView.vue:193,206`
  - `frontend/src/styles.css:339-340,920`
  - `frontend/src/App.vue:226-241`
  - `frontend/src/views/home/NotificationsView.vue:100-103`
  - `frontend/src/features/inbox/views/UnifiedInbox.vue:74`
  - `frontend/src/features/i18n/dictionary.mjs`
  - `DESIGN.md:532`

**Interfaces:**
- Produces (`useOverlayFocus.js`):
  - `nextFocusIndex(count: number, current: number, backwards: boolean): number`. 끝에서 처음으로 돈다. `current === -1`이면 앞으로는 0, 뒤로는 `count-1`이다.
  - `hideOutside(container: Element, root?: Element = document.body): () => void`. `container`부터 `root` 바로 아래까지 올라가며 각 조상의 형제에 `aria-hidden="true"`를 단다. 돌려준 함수를 부르면 각 요소의 이전 값을 되돌린다. 이전 값이 없던 요소는 속성을 지운다.
  - `useOverlayFocus(open: Ref<boolean>, container: Ref<HTMLElement|null>, options: { onClose: () => void, returnTo?: Ref<HTMLElement|null> }): void`
    - 열릴 때: 지금 포커스를 기억하고, `hideOutside`를 부르고, 첫 포커스 대상으로 이동한다. Tab·Shift+Tab은 `nextFocusIndex`로 가둔다. Esc는 `onClose`를 부른다.
    - 닫힐 때와 `onScopeDispose` 때: 복원 함수를 부르고 포커스를 돌려준다.
- Consumes: 없음

- [ ] **Step 1: 실패하는 테스트 작성 (`critical-fixes.test.mjs`)**

소스는 `readFileSync`로 읽는다. 순수 함수는 `import`로 읽는다(`useOverlayFocus.js`가 `vue`만 import하므로 node에서 바로 불러진다).

```js
test('C1 할 일 행은 링크이고 첫 항목을 상세로 고정하지 않는다', () => {
  const v = read('views/tasks/TaskListView.vue')
  assert.doesNotMatch(v, /computed\(\(\) => visible\.value\[0\]\)/)
  assert.doesNotMatch(v, /class="row"[^>]*@click="router\.push/)
  assert.match(v, /<RouterLink[^>]*:to="`\/tasks\/\$\{t\.id\}`"/)
})
test('C1 같은 패턴: 상세 되돌아가기·D-Day 카드·약관 행·다이어리 태그와 플래너 항목', () => {
  assert.doesNotMatch(read('views/tasks/TaskDetailView.vue'), /<a @click="router\.push\('\/tasks'\)"/)
  assert.doesNotMatch(read('views/home/DdayView.vue'), /<article[^>]*@click=/)
  assert.doesNotMatch(read('views/settings/SettingsSupportView.vue'), /<div class="trow" @click/)
  const d = read('views/diary/DiaryEntryView.vue')
  assert.doesNotMatch(d, /<a style="cursor: pointer[^>]*@click="removeTag/)
  assert.doesNotMatch(d, /<div class="event"[^>]*@click=/)
})
test('C2 좁은 화면에서도 검색 버튼은 숨기지 않는다', () => {
  assert.doesNotMatch(css, /\.actions \.icon\{display:none\}/)
  assert.match(read('App.vue'), /class="icon header-search"/)
})
test('C3 메뉴 버튼은 aria-expanded·aria-controls, 사이드바는 닫히면 탭 순서에서 빠진다', () => {
  const app = read('App.vue')
  assert.match(app, /:aria-expanded="mobileNav \? 'true' : 'false'"/)
  assert.match(app, /aria-controls="app-sidebar"/)
  assert.match(app, /<aside id="app-sidebar"/)
  assert.match(app, /useOverlayFocus\(mobileNav,/)
  assert.match(mediaBlock(css, 'max-width:760px'), /\.sidebar:not\(\.open\)\{visibility:hidden/)
})
test('C4 좁은 화면이 내용을 display:none으로 숨기지 않는다(D-Day 마지막 카드, 다이어리 플래너 삽입)', () => {
  assert.doesNotMatch(mediaBlock(css, 'max-width:760px'), /\.metrics article:last-child\{display:none\}|\.routine\{display:none\}/)
  assert.doesNotMatch(mediaBlock(css, 'max-width:1150px'), /\.dday\{display:none\}/)
  assert.doesNotMatch(mediaBlock(css, 'max-width:1150px'), /\.calendar\{display:none\}|,\.calendar\{display:none\}/)
})
test('C5 안 읽음은 점과 보이는 글자로도 구분한다', () => {
  assert.match(read('views/home/NotificationsView.vue'), /v-if="!n\.read"[^>]*class="unread-dot"[\s\S]*tr\('안 읽음'\)/)
  assert.doesNotMatch(read('features/inbox/views/UnifiedInbox.vue'), />N<\/span>/)
})
test('nextFocusIndex는 양 끝에서 돈다', () => {
  assert.equal(nextFocusIndex(3, 2, false), 0); assert.equal(nextFocusIndex(3, 0, true), 2)
  assert.equal(nextFocusIndex(3, -1, false), 0); assert.equal(nextFocusIndex(3, -1, true), 2)
})
test('hideOutside는 형제만 숨기고 복원할 때 이전 값을 되돌린다', () => {
  // fakeEl(name, attrs)는 parentElement/children/getAttribute/setAttribute/removeAttribute를 가진 객체
  // root > [a(aria-hidden="true"), b > [target, c], d]
  const restore = hideOutside(target, root)
  assert.deepEqual([a, c, d].map(e => e.getAttribute('aria-hidden')), ['true', 'true', 'true'])
  assert.equal(b.getAttribute('aria-hidden'), null); assert.equal(target.getAttribute('aria-hidden'), null)
  restore()
  assert.equal(a.getAttribute('aria-hidden'), 'true'); assert.equal(c.getAttribute('aria-hidden'), null); assert.equal(d.getAttribute('aria-hidden'), null)
})
```

`mediaBlock(css, query)`는 이 파일 안에 둔다. `@media(${query})` 블록 본문들을 이어 붙여 돌려준다.

- [ ] **Step 2: 인라인 style 예산 테스트 작성 (`inline-style-budget.test.mjs`)**

`src/**/*.vue`에서 `/\s:?style="/g`가 나온 횟수를 센다. `assert.ok(count <= BUDGET, String(count))`로 검사한다.
- `BUDGET`은 아래 명령으로 잰 지금 값이다.
- 이후 태스크는 이 숫자를 낮추기만 한다. 줄이면 같은 커밋에서 `BUDGET`을 새 값으로 고친다.

Run: `cd frontend && grep -rEo '\s:?style="' src --include=*.vue | wc -l`

- [ ] **Step 3: 실패 확인**

Run: `node --test tests/critical-fixes.test.mjs tests/inline-style-budget.test.mjs`
Expected: 예산 테스트는 PASS다. critical-fixes는 C1–C5 6개가 FAIL이다. `nextFocusIndex`와 `hideOutside`는 "does not provide an export" 오류로 FAIL이다.

- [ ] **Step 4: `useOverlayFocus.js` 구현**

포커스 대상 선택자:
`a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])`

`keydown`은 `container`에 붙인다. 정리는 `onScopeDispose`에 등록한다. 이 등록이 Review Focus 5를 담당한다.

열고 닫기는 `watch([open, container], ([o, el]) => …, { immediate: true, flush: 'post' })`로 감지한다. 둘 다 참일 때만 활성화한다. 그래야 마운트될 때 이미 열려 있는 `Modal`(T4c)도 DOM이 생긴 뒤 활성화된다.

- [ ] **Step 5: C1 수정**
  - **TaskListView**
    - `activeId`, `activeTask`, `activeChecklist`와 그 `watch`를 지운다. 미리보기 `<aside class="card detail">`도 지운다. 넓은 화면의 상세는 T7이 `/tasks/:id`로 다시 만든다.
    - 행의 `@click`, `cursor`, `picked`를 지운다.
    - 제목 `<b>`를 `<RouterLink :to="\`/tasks/${t.id}\`" class="row-link">`로 감싼다.
    - `.row-link::after{content:'';position:absolute;inset:0}`와 `.row{position:relative}`를 `TaskListView`의 `<style>`에 넣는다. 체크박스 `label`은 `position:relative;z-index:1`로 위에 둔다.
  - **TaskDetailView**: 165·229행의 `<a @click=…>`을 `<RouterLink to="/tasks">`로 바꾼다.
  - **DdayView**: `<article>`의 `@click`과 `style`을 지운다. 이미 있는 제목 `RouterLink.card-link`에 같은 `::after` 방식을 쓴다.
  - **SettingsSupportView 111행**: `<RouterLink class="trow" to="/legal">`로 바꾼다.
  - **DiaryEntryView 193행**: `<button type="button" class="tag-remove" :aria-label="tr('#{name} 태그 빼기', { name: t })" @click="removeTag(t)">×</button>`로 바꾼다. 문구를 사전에 넣는다.
  - **DiaryEntryView 206행**: `div.event`를 `<button type="button" class="event">`로 바꾼다. 인라인 `style`도 지운다.

- [ ] **Step 6: C2 수정**
  - `styles.css` 340행의 `.actions .icon{display:none}`을 `.actions .icon:not(.header-search){display:none}`로 바꾼다.
  - `App.vue` 237행 검색 버튼의 class를 `icon header-search`로 바꾼다.
  - `DESIGN.md` 532행의 "760px 이하에서는 아이콘 버튼과 함께 숨는다."를 "760px 이하에서도 검색 버튼은 남고, 다른 아이콘 버튼만 숨는다."로 바꾼다.

- [ ] **Step 7: C3 수정**
  - `App.vue`
    - 사이드바에 `id="app-sidebar"`와 `ref="sidebarEl"`을 단다.
    - 햄버거에 `:aria-expanded="mobileNav ? 'true' : 'false'"`, `aria-controls="app-sidebar"`, `ref="menuButton"`을 단다.
    - `useOverlayFocus(mobileNav, sidebarEl, { onClose: () => { mobileNav.value = false }, returnTo: menuButton })`를 부른다.
    - 스크림 클릭은 `mobileNav = false`다.
  - `styles.css`의 760 블록에 `.sidebar:not(.open){visibility:hidden;transition:left .2s,visibility 0s .2s}`와 `.sidebar.open{visibility:visible;transition:left .2s}`를 넣는다. `inert`는 쓰지 않는다(D13).

- [ ] **Step 8: C4 수정**

`styles.css`의 760 블록에서 `.metrics article:last-child{display:none}`와 `.routine{display:none}`를 지운다. 1150 블록에서는 `.dday{display:none}`를 지우고, `.detail,.calendar{display:none}`은 `.detail{display:none}`로 바꾼다. `.routine`·`.dday`는 HomeView 145행의 루틴·D-Day 위젯 클래스라서, 지금은 휴대폰에서 오늘의 루틴이 보이지 않는다. `.diary{grid-template-columns:1fr}`가 이미 있어서 플래너 삽입은 아래로 쌓인다.

- [ ] **Step 9: C5 수정**
  - `NotificationsView`: 안 읽은 행의 `notif-main` 안 맨 앞에 아래 두 요소를 넣는다.
    - `<span v-if="!n.read" class="unread-dot" aria-hidden="true"></span>`
    - 제목 뒤 `<span v-if="!n.read" class="unread-label">{{ tr('안 읽음') }}</span>`
  - `UnifiedInbox`: `N` 배지를 `<span class="chat-count">{{ tr('안 읽음') }}</span>`로 바꾸고 `aria-label`을 지운다.
  - `styles.css` 920행 근처에 다음을 넣는다.
    - `.unread-dot{width:8px;height:8px;border-radius:var(--radius-full);background:var(--color-foreground)}`(accent 채움 허용 목록 `ACCENT_FILL_ALLOWED`에 걸리지 않게 foreground를 쓴다)
    - `.notif-row.unread b{font-weight:600}`

- [ ] **Step 10: 통과 확인**

Run: `node --test tests/critical-fixes.test.mjs tests/inline-style-budget.test.mjs tests/design-tokens.test.mjs tests/responsive-layout.test.mjs tests/touch-targets-imp026.test.mjs tests/selection-state-q33.test.mjs tests/i18n-dictionary.test.mjs`
Expected: 모두 PASS다. 제거한 인라인 style만큼 `BUDGET`을 낮추고 다시 돌린다.

- [ ] **Step 11: 전체·빌드·브라우저**

Run: `node --test --test-concurrency=1 tests/*.test.mjs` → 기준선 대비 새 실패가 0이다.
Run: `npm run build:web` → 종료 코드 0이다.

브라우저 시나리오 `critical`을 `redesign-check.mjs`에 추가하고 `--login`으로 돌린다. 확인할 것:
1. 1440 `/tasks`에서 Tab만으로 두 번째 할 일 링크까지 간다. Enter를 누르면 URL이 `/tasks/<둘째 id>`다. 상세의 "목록" 링크에서 Enter를 누르면 `/tasks`다.
2. 390 `/`에서 `.header-search`의 `offsetParent !== null`이다. 누르면 "통합 검색" 대화상자가 열린다.
3. 390에서 메뉴가 닫혀 있을 때 Tab 20회 동안 `#app-sidebar` 안에 포커스가 가지 않는다. 열면 Tab 30회 동안 포커스가 사이드바 밖으로 나가지 않는다. Esc를 누르면 닫히고 포커스가 햄버거로 돌아온다. 스크림 클릭도 닫는다.
4. 390 `/dday`에서 마지막 `.dday-card`의 높이가 0보다 크다. 390 `/diary/entry`에서 `.calendar .event` 버튼이 보이고, 누르면 본문에 삽입된다.
5. `/notifications`에서 안 읽은 행에 '안 읽음' 글자가 보인다.

- [ ] **Step 12: 커밋**

```bash
git add frontend/src/composables/useOverlayFocus.js frontend/tests/critical-fixes.test.mjs frontend/tests/inline-style-budget.test.mjs frontend/src/views/tasks/TaskListView.vue frontend/src/views/tasks/TaskDetailView.vue frontend/src/views/home/DdayView.vue frontend/src/views/settings/SettingsSupportView.vue frontend/src/views/diary/DiaryEntryView.vue frontend/src/styles.css frontend/src/App.vue frontend/src/views/home/NotificationsView.vue frontend/src/features/inbox/views/UnifiedInbox.vue frontend/src/features/i18n/dictionary.mjs DESIGN.md
git commit -m "fix: 할 일 행 링크·좁은 화면 검색·드로어 포커스·숨김 해제·안 읽음 표시를 고친다(C1–C5)"
```

---

### Task 2: 0단계 계약 문서

**Files:**
- Modify:
  - `DESIGN.md`: 본문 161행~끝. 앞머리 1–160행은 그대로 둔다.
  - `CLAUDE.md:26`, `CLAUDE.md:98-102`(6절)
  - `AGENTS.md:38`
  - `docs/design/UI_TASK_TEMPLATE.md:29,57-58`
  - `docs/design/03-menu-structure.md:1-5`
  - `README.md:32-33`

**Interfaces:**
- Consumes: 없음
- Produces: DESIGN.md 본문이 새 계약이 된다. 테스트가 읽는 아래 구조는 그대로 남긴다.
  - `### CSS token mapping` 제목과 그 아래 css 블록(값 포함), 그다음 `## 3.`로 시작하는 제목. `design-tokens.test.mjs`의 `section('### CSS token mapping','## 3.')`가 읽는다. 값은 T3이 바꾼다.
  - `### Existing class compatibility`와 `### Navigation` 사이의 클래스 목록. 12개 이상이고 모두 실제로 정의된 클래스다.

- [ ] **Step 1: 실패 확인 (grep 종료 조건)**

Run: `cd "/Users/swjeong/Desktop/000. project/vue-timeflow" && awk '/^---$/{c++; next} c>=2' DESIGN.md | grep -nE 'Forest|포레스트|Sepia|세피아|JetBrains|accent preset' | grep -v '이전 판' | wc -l; grep -nE 'Forest|포레스트|Sepia|세피아|JetBrains|accent preset' CLAUDE.md AGENTS.md docs/design/UI_TASK_TEMPLATE.md README.md | grep -v '이전 판' | wc -l`
Expected: 첫 줄 20 안팎, 둘째 줄 7. 이 값은 FAIL 상태다.

- [ ] **Step 2: DESIGN.md 본문 재작성**

장 제목 9개(`## 1. Overview` ~ `## 9. Agent Prompt Guide and Known Gaps`)와 위 두 구역은 그대로 둔다. 각 장의 내용은 아래 원천에서 옮긴다.

| 장 | 원천 |
|---|---|
| 1장 | REDESIGN_PLAN D1–D16 요약 |
| 2장 | DESIGN_SYSTEM §2 색 역할·모드 3개·신호색 규칙·콘텐츠 색 |
| 3장 | DESIGN_SYSTEM §3 글자 단계, Pretendard와 `tabular-nums`(D5) |
| 4장 | COMPONENT_SPECIFICATION의 `Tb*` 목록과 상태 규칙 |
| 5장 | INFORMATION_ARCHITECTURE 목적지 5개와 창 등급 600/840/1200 |
| 6장 | DESIGN_SYSTEM 그림자 2개와 z 단계 |
| 7장 | 브랜드 심볼 규칙. 포레스트 타일 파비콘은 "이전 판"으로 적는다 |
| 8장 | 반응형·접근성·iOS 14 대체(PLATFORM_DESIGN_GUIDE 4-6) |
| 9장 | 프롬프트와 남은 차이 |

추가 규칙:
- 2장 css 블록 바로 위에 다음 한 줄을 둔다. "아래 매핑은 현재 코드 값이다. 2단계(T3)에서 새 이름으로 바꾼다."
- 4장의 기본값 복원 문구는 "기본 테마(라이트)로 돌아갑니다."로 정한다(T3가 화면에 쓴다).
- 옛 값을 꼭 적어야 하는 문장에는 "이전 판"을 붙인다.

- [ ] **Step 3: 규칙 문서 수정**
  - `CLAUDE.md` 26행을 다음 문장으로 바꾼다. "기본은 라이트. 모드는 Light/Dark/High Contrast + 시스템 따르기. 신호색은 '지금'과 '기록'에만 쓴다."
  - `CLAUDE.md` 6절 첫 항목에 다음 문장을 붙인다. "2026-12-18 UI 개편 계약으로 본문을 다시 썼다(모드 3개, 신호색, 목적지 5개). 앞머리 값은 2단계에서 바뀐다."
  - `AGENTS.md` 38행의 "accent presets"를 "the single signal color"로 바꾼다.
  - `UI_TASK_TEMPLATE.md`
    - 29행: "기본 테마는 라이트다. 테마 기능이 영향을 받으면 다크·고대비에서도 검증한다."
    - 57행: "화면 모드: 라이트, 다크, 고대비, 시스템 따르기."
    - 58행: "신호색은 하나이며 사용자가 바꾸지 않는다."
  - `03-menu-structure.md`: 제목 다음 줄에 이 표시를 넣는다. "> 이전 제안(v2.1, 2026-11-20)이다. 현재 메뉴 구조는 [정보 구조](../ui-redesign/INFORMATION_ARCHITECTURE.md)를 따른다."
  - `README.md` 32–33행: "기본 화면은 **라이트**입니다. 모드는 라이트·다크·고대비이고 시스템 설정을 따를 수 있습니다."

- [ ] **Step 4: 통과 확인**

Run: Step 1의 두 명령을 다시 돌린다.
Expected: `0` 두 줄.

Run: `python3 scripts/docs/verify_documentation.py; echo $?; python3 -B scripts/verify_agent_kit.py; echo $?`
Expected: `0` 두 번.

Run: `cd frontend && node --test tests/design-tokens.test.mjs && node --test --test-concurrency=1 tests/*.test.mjs`
Expected: design-tokens가 PASS이고, 전체 결과가 T1 종료 시점과 같다.

- [ ] **Step 5: 커밋**

```bash
git add DESIGN.md CLAUDE.md AGENTS.md docs/design/UI_TASK_TEMPLATE.md docs/design/03-menu-structure.md README.md
git commit -m "docs: DESIGN.md 본문과 규칙 문서를 개편 계약(모드 3개·신호색·목적지 5개)으로 바꾼다"
```

---

### Task 3: 2단계 토큰·테마

**Files:**
- Modify:
  - `frontend/src/design-system/tokens.css`
  - `frontend/src/store/theme.js`
  - `frontend/src/utils/colorTheme.mjs`
  - `frontend/src/features/settings/themeAccount.mjs`
  - `frontend/src/store/plannerPreferences.js`
  - `frontend/src/views/settings/SettingsThemeView.vue`
  - `frontend/src/App.vue:35,96`
  - `frontend/src/styles.css:2`
  - `frontend/src/router/settingsSections.js`(theme 설명)
  - `frontend/src/features/i18n/dictionary.mjs`
  - `DESIGN.md`: 앞머리 1–160행과 `### CSS token mapping` 블록
- Test:
  - Create: `frontend/tests/preference-migration.test.mjs`, `frontend/tests/theme-modes.test.mjs`
  - Modify: `design-tokens.test.mjs`, `theme-account.test.mjs`, `selection-state-q33.test.mjs`
  - Delete: `frontend/tests/color-theme.test.mjs`(대비 값 검사는 `theme-modes`로 옮긴다)

**Interfaces:**
- Consumes: 없음
- Produces:
  - `themeAccount.mjs`
    - `THEME_MODES = ['light','dark','contrast']`
    - `THEME_DEFAULT = { theme: 'light', followSystem: false }`
    - `cleanTheme(value: unknown): { theme: 'light'|'dark'|'contrast', followSystem: boolean } | null`
      - 객체가 아니면 `null`이다.
      - `sepia`와 알 수 없는 값은 `light`가 된다.
      - `accent`와 `customAccent`는 무시한다.
    - `wasSepia(value: unknown): boolean`
    - `sameTheme(a, b): boolean`. `theme`과 `followSystem`만 비교한다.
    - `createThemeAccount({ request }): { load(): Promise<Theme|null>, save(theme: Theme): Promise<void> }`
      - `keys` 인자는 없앤다.
      - 저장은 서버 `value`의 다른 키(옛 `accent` 포함)를 지우지 않고 합친다. 서버 검증은 없다(`SettingsService`는 appearance 내용을 검사하지 않는다).
    - `themeErrorText`는 그대로 둔다.
  - `theme.js`
    - `STORAGE_KEY = 'timeflow.theme.v1'`
    - `themeState: { theme, followSystem }`
    - `themeMigrationNotice: Ref<boolean>`
    - `dismissThemeMigrationNotice(): void`. `localStorage['timeflow.theme.sepiaNotice'] = 'seen'`으로 저장한다.
    - `effectiveTheme(): 'light'|'dark'|'contrast'`
    - `applyTheme(): void`. `document.documentElement.dataset.theme`만 정한다. `setProperty`는 쓰지 않는다.
    - `watchSystemTheme(): void`
    - `THEMES`, `ACCENTS`, `CUSTOM_ACCENT`, `resolveTheme`는 지운다.
  - `colorTheme.mjs`: `isHex`, `luminance`, `contrast`만 남긴다. 다른 export는 import하는 곳이 없음을 grep으로 확인한 뒤 지운다.
  - `plannerPreferences.js`: `resolveDefaultView(saved: string|null, migrated: string|null): { view: 'daily'|'weekly'|'monthly'|'yearly', migrated: '2' }`. 이관 표시 키는 `'timebar.planner.default-view.migrated'`다.
  - `tokens.css`의 새 이름:
    - 모드 블록 `:root, [data-theme="light"]`, `[data-theme="dark"]`, `[data-theme="contrast"]`에 `--c-*` 색을 둔다. 값은 DESIGN_SYSTEM §2 표 그대로다.
    - `--sp-0/2/4/8/12/16/20/24/32/40/48/64`
    - `--r-4/6/10/16/full`
    - `--t-<step>-size|-line|-weight|-track`. 단계는 display, title-1, title-2, title-3, body, body-strong, label, caption이고 값은 §3이다.
    - `--dur-micro 120ms`, `--dur-state 200ms`, `--dur-enter 280ms`, `--dur-exit 196ms`
    - `--z-sticky 10`, `--z-nav 20`, `--z-popover 30`, `--z-sheet 40`, `--z-modal 50`, `--z-toast 60`
    - `--hit-min 44px`(`[data-platform="android"]`에서는 48px), `--control-h 44px`, `--control-h-dense 36px`, `--row-h 56px`, `--tabbar-h 56px`, `--rail-w 72px`, `--sidebar-w 240px`, `--topbar-h 56px`(≥840은 64px), `--content-max 1200px`
    - `--shadow-overlay`, `--shadow-modal`
    - 옛 `--color-*`, `--space-*`, `--radius-*`, `--control-height`는 DESIGN_SYSTEM §15 표의 새 이름을 가리키는 `var()` 별칭으로 바꾼다. 표에 없는 옛 이름은 지금 값을 그대로 둔다.
    - `--font-mono`는 `var(--font-sans)` 별칭이다. 쓰는 곳 정리는 T9에서 한다.

- [ ] **Step 1: 실패하는 이관 테스트 작성 (`preference-migration.test.mjs`)**: Review Focus 1

```js
test('세피아·강조색 저장값은 라이트로 옮기고 시스템 따르기는 유지한다', () => {
  assert.deepEqual(cleanTheme({ theme: 'sepia', accent: 'plum', customAccent: '#123456', followSystem: true }), { theme: 'light', followSystem: true })
  assert.equal(wasSepia({ theme: 'sepia' }), true); assert.equal(wasSepia({ theme: 'dark' }), false)
})
test('알 수 없는 모드는 라이트, 객체가 아니면 null', () => {
  assert.deepEqual(cleanTheme({ theme: 'neon' }), { theme: 'light', followSystem: false })
  assert.equal(cleanTheme(null), null); assert.equal(cleanTheme('dark'), null)
  assert.deepEqual(cleanTheme({ theme: 'contrast', followSystem: 'yes' }), { theme: 'contrast', followSystem: false })
})
test('계정 읽기가 실패하면 로컬 값을 유지한다', async () => {
  const account = createThemeAccount({ request: async () => { throw new Error('offline') } })
  await assert.rejects(account.load())   // 호출하는 쪽(App.vue)은 실패 시 themeState를 바꾸지 않는다: 아래 정적 검사
  assert.match(read('App.vue'), /catch\s*\{[^}]*\/\/ 로컬 테마 유지/)
})
test('플래너 기본 보기: 저장값 daily는 한 번만 monthly로 옮기고, 이후 고른 daily는 유지한다', () => {
  assert.deepEqual(resolveDefaultView('daily', null), { view: 'monthly', migrated: '2' })
  assert.deepEqual(resolveDefaultView('daily', '2'), { view: 'daily', migrated: '2' })
  assert.deepEqual(resolveDefaultView(null, null), { view: 'monthly', migrated: '2' })
  assert.deepEqual(resolveDefaultView('weekly', null), { view: 'weekly', migrated: '2' })
  assert.deepEqual(resolveDefaultView('bogus', null), { view: 'monthly', migrated: '2' })
})
```

- [ ] **Step 2: 실패하는 모드 테스트 작성 (`theme-modes.test.mjs`)**

`postcss.parse(tokens.css)`로 세 모드 블록의 `--c-*`를 모은다. 라이트 값을 기본으로 깔고 각 모드 값을 덮어쓴다. 대비는 `colorTheme.mjs`의 `contrast`로 잰다. 기대값은 아래와 같다.

```js
for (const mode of ['light', 'dark', 'contrast']) test(`${mode}: 글자 4.5, 조작 경계 3`, () => {
  const c = tokensFor(mode)
  for (const [fg, bg] of [['ink','canvas'],['ink','surface'],['muted','surface'],['signal','surface'],['on-signal','signal'],['on-ink','ink'],['success','surface'],['warning','surface'],['danger','surface'],['info','surface']])
    assert.ok(contrast(c[fg], c[bg]) >= 4.5, `${mode} ${fg}/${bg}`)
  for (const [fg, bg] of [['line-strong','surface'],['plan','canvas']]) assert.ok(contrast(c[fg], c[bg]) >= 3, `${mode} ${fg}/${bg}`)
})
test('라이트 값은 DESIGN_SYSTEM §2 그대로', () => { assert.equal(tokensFor('light').signal, '#B8430C'); assert.equal(tokensFor('light').canvas, '#F7F7F6'); assert.equal(tokensFor('dark').signal, '#FF7A45') })
test('JetBrains Mono를 불러오지 않는다', () => { assert.doesNotMatch(read('styles.css'), /JetBrains/) })
test('applyTheme은 data-theme만 정하고 색을 주입하지 않는다', () => { assert.doesNotMatch(read('store/theme.js'), /setProperty\(/) })
```

대비 검사가 실패하면 값을 고치지 말고 멈춘다. 값의 원천은 DESIGN_SYSTEM이므로 그 사실을 보고한다.

- [ ] **Step 3: 기존 테스트 수정**
  - `design-tokens.test.mjs`
    - `MAP`을 새 앞머리 키로 다시 쓴다(colors → `--c-<key>`, rounded → `--r-<key>`, spacing → `--sp-<key>`).
    - 단일 원천 정규식을 `/--(?:color|space|radius|shadow|type|font|c|sp|r|t|dur|z|hit|control|row|tabbar|rail|sidebar|topbar|content)-[\w-]+\s*:/`로 넓힌다.
    - 상태 색 테스트(125행)를 바꾼다. 세 모드 블록에 있는 `--c-success|warning|danger|info`의 hex들은 `tokens.css` 밖의 `src` 파일 어디에도 없어야 한다(대소문자 무시). `colorTheme.mjs`의 `STATUS_BASE` 조건은 지운다.
  - `theme-account.test.mjs`: `keys` 인자를 지운다. 기대값을 `{theme, followSystem}`으로 바꾼다. "appearance의 다른 값을 지우지 않는다"는 서버 `value`에 `accent:'plum'`을 넣고 저장 본문에 그대로 남는지 본다.
  - `selection-state-q33.test.mjs`: 27·54·76행의 `.accent-chip.selected`를 지운다(강조색 칩 제거, D4).
  - `writing-flows.test.mjs` 178–190행은 바꾸지 않는다. 통과해야 한다.

- [ ] **Step 4: 실패 확인**

Run: `cd frontend && node --test tests/preference-migration.test.mjs tests/theme-modes.test.mjs tests/design-tokens.test.mjs tests/theme-account.test.mjs`
Expected: FAIL. 원인은 다음 셋이다.
- `wasSepia`·`resolveDefaultView` export가 없다.
- `--c-canvas`가 정의되어 있지 않다.
- MAP 값이 다르다.

- [ ] **Step 5: 구현**
  - **`tokens.css`**: 위 이름과 값으로 다시 쓴다.
  - **`DESIGN.md`**
    - 앞머리 colors·rounded·spacing을 새 키와 값으로 바꾼다. typography의 `fontFamily`에서 JetBrains를 지운다.
    - `### CSS token mapping` css 블록을 새 이름으로 바꾸고, Step 2(T2)에서 단 "현재 코드 값" 한 줄을 지운다.
  - **`styles.css`**: 2행 JetBrains `@import`를 지운다.
  - **`theme.js`**
    - `load()`는 `cleanTheme(JSON.parse(localStorage[STORAGE_KEY]))`를 쓴다. 값이 없으면 `THEME_DEFAULT`다.
    - `wasSepia`이고 `sepiaNotice` 키가 없으면 `themeMigrationNotice = true`다.
    - 저장은 `{theme, followSystem}`만 한다.
  - **`plannerPreferences.js`**: 모듈 시작에서 `resolveDefaultView(saved, migratedKey)`를 부른다. 결과의 `view`와 `migrated`를 저장한다. `plannerLanding()`의 대체값은 `'/planner/monthly'`다.
  - **`App.vue`**
    - 35·96행을 `createThemeAccount({ request: apiRequest })`로 바꾼다.
    - 계정 읽기의 `catch` 블록에 `// 로컬 테마 유지` 주석을 단다.
    - `themeMigrationNotice`가 참이면 세션 종료 안내와 같은 자리에 `<p class="callout" role="status">`를 보여 준다. 문구는 "화면 테마가 라이트·다크·고대비 세 가지로 바뀌었어요. 세피아는 라이트로 옮겼어요."이고, 닫기 버튼은 `dismissThemeMigrationNotice`를 부른다.
  - **`SettingsThemeView.vue`**
    - 강조색 칩, 사용자 색, `previewStyle`을 지운다. 모드 카드 3개와 "시스템 설정 따르기" 스위치를 둔다.
    - 미리보기 컨테이너에 `:data-theme="draft.theme"`를 단다. 토큰 블록이 속성 선택자라서 이 영역에만 적용된다.
    - 대비 표 `checks`는 미리보기 요소의 `getComputedStyle`로 `--c-ink/--c-canvas/--c-muted/--c-surface/--c-signal`을 읽어 `contrast()`로 계산한다.
    - 적용·취소·기본값 복원·계정 저장의 흐름은 그대로다. 복원 문구는 "기본 테마(라이트)로 돌아갑니다."다.
  - **`settingsSections.js`**: theme의 `desc`를 '라이트·다크·고대비'로 바꾼다. 영어(`messages.mjs SETTINGS_EN.theme`)도 맞춘다.

- [ ] **Step 6: 통과 확인**

Run: `node --test tests/preference-migration.test.mjs tests/theme-modes.test.mjs tests/design-tokens.test.mjs tests/theme-account.test.mjs tests/selection-state-q33.test.mjs tests/writing-flows.test.mjs tests/typography.test.mjs tests/i18n-dictionary.test.mjs`
Expected: PASS.

Run: `cd .. && grep -rniE 'JetBrains|#2F5D46|sepia' DESIGN.md frontend/src | grep -v 'themeAccount.mjs\|store/theme.js\|이전 판' | wc -l` (이관 코드 두 파일은 옛 값 `sepia`를 읽어야 하므로 뺀다)
Expected: `0`.

- [ ] **Step 7: 전체·빌드·브라우저**

Run: 전체 테스트와 `npm run build:web`.

브라우저 시나리오 `theme`을 돌린다. 경로는 `/`, `/planner/daily`, `/tasks`, `/stats`, `/settings/theme`이고, 폭은 320·390·768·1024·1440, 모드는 light·dark·contrast다(`--login`).
- 모두 `status 200`이다. 새 `overflowX`는 0이다(T0 기준선의 넘침은 T9가 맡는다).
- 세피아 이관 확인: `localStorage`에 `{"theme":"sepia","accent":"plum"}`을 넣고 `/`를 연다. `html[data-theme="light"]`이고, 안내가 한 번 보이고, 닫은 뒤 새로고침하면 다시 보이지 않는다.

- [ ] **Step 8: 커밋**

```bash
git add frontend/src/design-system/tokens.css frontend/src/store/theme.js frontend/src/utils/colorTheme.mjs frontend/src/features/settings/themeAccount.mjs frontend/src/store/plannerPreferences.js frontend/src/views/settings/SettingsThemeView.vue frontend/src/App.vue frontend/src/styles.css frontend/src/router/settingsSections.js frontend/src/features/i18n/messages.mjs frontend/src/features/i18n/dictionary.mjs DESIGN.md frontend/tests/preference-migration.test.mjs frontend/tests/theme-modes.test.mjs frontend/tests/design-tokens.test.mjs frontend/tests/theme-account.test.mjs frontend/tests/selection-state-q33.test.mjs
git rm frontend/tests/color-theme.test.mjs
git commit -m "feat: 토큰을 새 이름으로 옮기고 테마를 라이트·다크·고대비와 시스템 따르기로 줄인다(D4·D5·D9)"
```

---

### Task 4a: 메뉴 모델·라우트

**Files:**
- Create:
  - `frontend/src/shell/destinations.mjs`
  - `frontend/src/shell/HiddenScreenNotice.vue`
  - `frontend/src/views/more/MoreView.vue`
  - `frontend/src/views/NotFoundView.vue`
  - `frontend/tests/helpers/ssr.mjs`
  - `frontend/tests/menu-model.test.mjs`
- Modify:
  - `frontend/src/router/index.js`(라우트 `/more`와 catch-all 추가, 350–351행을 리다이렉트로)
  - `frontend/src/router/settingsSections.js`
  - `frontend/src/features/start/personas.mjs`
  - `frontend/src/features/nav/favorites.mjs`
  - `frontend/src/store/navFavorites.js`
  - `frontend/src/components/SearchPanel.vue:28`
  - `frontend/src/features/i18n/translatedRoutes.mjs`
  - `frontend/src/features/i18n/messages.mjs`(`NAV_EN`, `SETTINGS_GROUPS_EN`)
  - `frontend/src/components/icons/iconPaths.mjs`(`NAV_ICONS`)
  - `frontend/src/App.vue`(router-view 위에 `HiddenScreenNotice`)
  - `frontend/src/components/SidePanel.vue`와 `frontend/src/features/chat/views/ChatWorkspace.vue:178`(옛 경로 링크)
  - `frontend/tests/i18n-dictionary.test.mjs:206`
  - `docs/product/screen-catalog.md`(생성기로 다시 만든다)

**Interfaces:**
- Consumes: 없음
- Produces:
  - `destinations.mjs`
    - `DESTINATIONS`:
      ```js
      [{id:'today',label:'오늘',path:'/',icon:'home'},
       {id:'planner',label:'플래너',path:'/planner',icon:'calendar'},
       {id:'records',label:'기록',path:'/tasks',icon:'check'},
       {id:'review',label:'돌아보기',path:'/stats',icon:'bars'},
       {id:'more',label:'더보기',path:'/more',icon:'menu'}]
      ```
    - `activeDestination(path: string, opts?: { date?: string, today?: string }): 'today'|'planner'|'records'|'review'|'more'`. 규칙은 IA 110–114행이다.
    - `isDestinationRoot(path: string): boolean`
  - `personas.mjs`
    - `MENU_STATUS`는 12개다. 기존 9개에 `'/routines/history':'demo'`, `'/diary/summary':'demo'`, `'/work/labor':'demo'`를 더한다.
    - `isHiddenPath(path: string): boolean`
    - `visibleMenuGroups(groups): groups`. 숨긴 항목을 빼고, 비게 된 묶음도 뺀다.
  - `settingsSections.js`
    - `SETTINGS_GROUPS`는 4묶음이다.
      - 계정: profile, security, billing, support
      - 화면과 테마: theme, env, widgets, menu, forms
      - 알림과 연동: notifications, automation, integrations
      - 데이터와 개인정보: data, category, trash
    - `billing`과 `integrations`에 `hidden: true`를 단다.
    - `visibleSettingsGroups(): typeof SETTINGS_GROUPS`
    - `findSection(id)`는 그대로 둔다.
  - `favorites.mjs`
    - `LEGACY_PATHS = { '/chat/mentions': '/mentions', '/chat/tags': '/tags' }`
    - `cleanFavorites(raw, validPaths, max, aliases = {})`. 경로를 `aliases`로 바꾼 뒤 유효성을 검사하고, 중복은 뺀다.
    - `pinnableItems(groups)`는 숨긴 경로를 뺀다.
  - `tests/helpers/ssr.mjs`
    - `startSsr(): Promise<void>`
    - `stopSsr(): Promise<void>`
    - `load(path: string): Promise<module>`
    - `render(path: string, props?: object, url?: string): Promise<string>`
    - 구현은 `writing-flows.test.mjs` 1–28행의 Vite SSR 방식을 그대로 옮긴다. `globalThis.localStorage`/`sessionStorage`의 메모리 대체도 넣는다.
  - `HiddenScreenNotice.vue`: props `{ path: String }`. 숨긴 경로면 `<p class="callout" role="status">`를 그린다. 문구는 "준비 중인 화면이에요. 여기서 바꾼 내용은 저장되지 않아요."이고, 그 뒤에 `<RouterLink to="/more">돌아가기</RouterLink>`를 둔다. 숨긴 경로가 아니면 아무것도 그리지 않는다.
  - 라우트:
    - `{ path: '/more', name: '더보기', component: MoreView }`
    - `{ path: '/chat/mentions', redirect: to => ({ path: '/mentions', query: to.query }) }`, `/chat/tags`도 같은 방식이다.
    - 마지막에 `{ path: '/:pathMatch(.*)*', name: '찾을 수 없음', component: NotFoundView, meta: { bare: false } }`
  - `router/index.js`는 이미 만드는 라우트 배열을 `export const routes`로도 내보낸다. history 생성은 `typeof window === 'undefined'`이면 `createMemoryHistory()`를 쓰게 한 줄로 바꾼다. 지금은 Node에서 라우터를 불러오는 테스트가 없다(`career-ledger`·`persona-start`는 소스 문자열만 읽는다). 그래서 SSR에서 불러오면 `createWebHistory`가 `window`·`location`을 읽다가 오류가 날 수 있다.
  - 테스트는 `createRouter({ history: createMemoryHistory(), routes })`로 라우터를 만들어 쓴다.

- [ ] **Step 1: 실패하는 테스트 작성 (`menu-model.test.mjs`)**

```js
test('목적지 5개와 경로', () => assert.deepEqual(DESTINATIONS.map(d => [d.id, d.label, d.path]), [['today','오늘','/'],['planner','플래너','/planner'],['records','기록','/tasks'],['review','돌아보기','/stats'],['more','더보기','/more']]))
test('활성 목적지 표(IA 110–114)', () => {
  const t = '2026-12-18'
  for (const [p, o, want] of [['/',{},'today'],['/focus',{},'today'],['/planner/daily',{today:t},'today'],['/planner/daily',{date:t,today:t},'today'],['/planner/daily',{date:'2026-01-01',today:t},'planner'],['/planner/weekly',{},'planner'],['/calendar',{},'planner'],['/events',{},'planner'],['/dday/3',{},'planner'],['/events/dday',{},'planner'],['/tasks/5',{},'records'],['/routines',{},'records'],['/memos',{},'records'],['/diary/entry',{},'records'],['/stats/godlife',{},'review'],['/career',{},'more'],['/settings/theme',{},'more'],['/more',{},'more']])
    assert.equal(activeDestination(p, o), want, p)
})
test('숨김 12개(D6·D10)는 메뉴·설정 메뉴·검색에서 빠지고 URL은 남는다', async () => {
  assert.equal(Object.keys(MENU_STATUS).length, 12)
  for (const p of ['/routines/history','/diary/summary','/work/labor']) assert.ok(isHiddenPath(p))
  assert.deepEqual(visibleMenuGroups(navGroups).flatMap(g => g.items).filter(i => isHiddenPath(i.path)), [])
  assert.deepEqual(visibleSettingsGroups().flatMap(g => g.items).map(s => s.id).filter(id => ['billing','integrations'].includes(id)), [])
  assert.match(read('components/SearchPanel.vue'), /!isHiddenPath\(route\.path\)/)
  const paths = router.getRoutes().map(r => r.path)
  for (const p of Object.keys(MENU_STATUS)) assert.ok(paths.includes(p), p)
})
test('고정 항목 이관: 리다이렉트 경로는 새 경로로, 숨긴 경로는 남긴다', () => {
  const valid = new Set(['/mentions','/tags','/insight','/tasks'])
  assert.deepEqual(cleanFavorites(['/chat/tags','/insight','/tags','/gone'], valid, 10, LEGACY_PATHS), ['/tags','/insight'])
  assert.ok(!pinnableItems(navGroups).some(i => isHiddenPath(i.path)))
})
test('리다이렉트는 쿼리를 유지하고, /events/dday는 리다이렉트하지 않는다', () => {
  const r = router.getRoutes().find(x => x.path === '/chat/mentions')
  assert.deepEqual(r.redirect({ query: { q: '1' } }), { path: '/mentions', query: { q: '1' } })
  assert.ok(router.getRoutes().find(x => x.path === '/events/dday').components)
})
test('/more와 catch-all(마지막)', () => {
  const list = router.options.routes.flatMap(function f(r) { return [r, ...(r.children ?? []).flatMap(f)] }).map(r => r.path)
  assert.ok(list.includes('/more')); assert.equal(list.at(-1), '/:pathMatch(.*)*')
})
test('숨긴 화면 딥링크: 안내와 돌아가기 링크, 아닌 화면은 비어 있다', async () => {
  const html = await render('shell/HiddenScreenNotice.vue', { path: '/insight' })
  assert.match(html, /준비 중인 화면이에요\. 여기서 바꾼 내용은 저장되지 않아요\./); assert.match(html, /href="\/more"/)
  assert.doesNotMatch(await render('shell/HiddenScreenNotice.vue', { path: '/tasks' }), /준비 중/)
  assert.ok(read('App.vue').indexOf('<HiddenScreenNotice') < read('App.vue').indexOf('<router-view'))
})
test('찾을 수 없는 화면 문구', async () => { const h = await render('views/NotFoundView.vue'); assert.match(h, /찾는 화면이 없어요/); assert.match(h, /오늘로 가기/) })
```

`routes`, `navGroups`, `MENU_STATUS`는 `load()`로 읽는다. `const router = createRouter({ history: createMemoryHistory(), routes })`로 만든다. `before(startSsr)`와 `after(stopSsr)`를 단다.

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/menu-model.test.mjs`
Expected: FAIL. 원인은 "Cannot find module .../shell/destinations.mjs"와 "Cannot find module .../tests/helpers/ssr.mjs"다.

- [ ] **Step 3: 구현**
  - `MoreView.vue` 구성(IA 4절 compact 배치)
    1. 계정 행: 로그인했으면 `/settings/profile`, 아니면 `/auth/login`
    2. 고정 항목(`favorites`)
    3. `visibleMenuGroups(navGroups)`에서 `activeDestination(path) === 'more'`인 항목을 묶음 그대로 보여 준다. 채팅 행에는 `unreadChats` 수를 붙인다.
    4. 휴지통 `/settings/trash`, 환경설정 `/settings`, 도움말·문의 `/settings/support`
    5. 관리자 콘솔(`canOpenAdmin`일 때만)
    6. 버전(`package.json`의 `version`을 JSON import로 읽는다)과 약관 `/legal`
    - 목록은 `<ul>`의 `<li><RouterLink>`로 만든다. TbListRow는 T5c 뒤에 T9에서 바꿔 단다.
  - 옛 경로 정리: `grep -rn "'/chat/mentions'\|'/chat/tags'" frontend/src`로 찾는다. 라우터의 리다이렉트와 `LEGACY_PATHS`를 뺀 나머지를 새 경로로 바꾼다.
  - `navFavorites.js`: `initNavFavorites`에서 `cleanFavorites(raw, valid, MAX_FAVORITES, LEGACY_PATHS)`를 쓴다. 바뀐 결과는 같은 키에 다시 저장한다.
  - `translatedRoutes.mjs`: `TRANSLATED_PATHS`에 `'/more'`를 넣는다.
  - `i18n-dictionary.test.mjs` 206행: `paths`를 거를 때 `!path.includes('pathMatch')`를 더한다. `/없는-화면 → ko` 검사는 그대로 둔다.
  - 이름표: `NAV_EN['/more'] = ['More', 'All other menus']`, `NAV_ICONS['/more'] = 'menu'`. `SETTINGS_GROUPS_EN`을 새 묶음 4개로 바꾼다.
  - `/dday` 화면 머리에 `<RouterLink to="/events/dday">{{ tr('표로 관리') }}</RouterLink>`를 넣는다. `/events/dday`는 `navGroups`에서 빼서 메뉴에 나오지 않게 한다.

- [ ] **Step 4: 통과 확인**

Run: `node --test tests/menu-model.test.mjs tests/nav-favorites.test.mjs tests/persona-start.test.mjs tests/i18n-dictionary.test.mjs tests/i18n-shell.test.mjs tests/portfolio-links.test.mjs`
Expected: PASS.

Run: `cd .. && python3 scripts/docs/build_screen_catalog.py && python3 scripts/docs/build_screen_catalog.py --check && python3 scripts/docs/verify_documentation.py`
Expected: `화면 목록·라우터·컴포넌트 경로 일치.` 그리고 종료 코드 0.

- [ ] **Step 5: 전체·빌드·브라우저**

전체 테스트와 빌드를 돌린다. 브라우저 시나리오 `menu`(1440, `--login`)에서 확인할 것:
- `/chat/tags?tag=a`는 `/tags?tag=a`가 된다.
- `/insight`는 안내 문구를 보여 주고, 화면 본문도 함께 렌더된다.
- `/nope`는 "찾는 화면이 없어요"를 보여 준다.
- `/more`에 `/insight`가 없다.
- 통합 검색에서 "인사이트"로 메뉴 결과가 0이다.

- [ ] **Step 6: 커밋**

```bash
git add frontend/src/shell/destinations.mjs frontend/src/shell/HiddenScreenNotice.vue frontend/src/views/more/MoreView.vue frontend/src/views/NotFoundView.vue frontend/tests/helpers/ssr.mjs frontend/tests/menu-model.test.mjs frontend/src/router/index.js frontend/src/router/settingsSections.js frontend/src/features/start/personas.mjs frontend/src/features/nav/favorites.mjs frontend/src/store/navFavorites.js frontend/src/components/SearchPanel.vue frontend/src/features/i18n/translatedRoutes.mjs frontend/src/features/i18n/messages.mjs frontend/src/features/i18n/dictionary.mjs frontend/src/components/icons/iconPaths.mjs frontend/src/App.vue frontend/src/components/SidePanel.vue frontend/src/features/chat/views/ChatWorkspace.vue frontend/src/views/home/DdayView.vue frontend/tests/i18n-dictionary.test.mjs docs/product/screen-catalog.md
git commit -m "feat: 목적지 5개 메뉴 모델·더보기·숨김 화면 안내·리다이렉트·찾을 수 없음 화면을 더한다(D2·D6·D10)"
```

---

### Task 4b: 셸 레이아웃(헤더·내비게이션·창 등급)

**Files:**
- Create:
  - `frontend/src/shell/AppHeader.vue`
  - `frontend/src/shell/AppNav.vue`
  - `frontend/src/shell/viewport.js`
  - `frontend/src/design-system/layout.css`
  - `frontend/tests/shell-layout.test.mjs`
- Modify:
  - `frontend/src/App.vue`(사이드바·헤더 마크업을 두 컴포넌트로 옮긴다. 드로어·햄버거·`@` 버튼을 지운다)
  - `frontend/src/main.js`(`layout.css` import, `installViewportHeight()`)
  - `frontend/index.html:5`
  - `frontend/src/styles.css`(옛 `.sidebar`·`.hamburger`·`.scrim`·`header` 셸 규칙을 지운다)
  - 정규식 이전 대상 테스트 7개(Step 3 표)

**Interfaces:**
- Consumes: `DESTINATIONS`, `activeDestination`(T4a), `visibleMenuGroups`, `isHiddenPath`, `MENU_STATUS_LABEL`(personas), `SHELL`(messages)
- Produces:
  - `viewport.js`: `installViewportHeight(win: Window = window): () => void`. `win.document.documentElement.style.setProperty('--vh', \`${win.innerHeight / 100}px\`)`를 지금 한 번, 그리고 `resize` 때마다 한다. 돌려준 함수는 리스너를 지운다.
  - `AppNav.vue`: props 없음. 한 컴포넌트가 세 모양을 그린다. 창 등급은 CSS가 고른다.
    - `<nav class="app-tabbar" :aria-label="t('mainNav')">`: 목적지 5개
    - `<nav class="app-rail">`: 목적지 5개
    - `<aside class="sidebar" :lang="locale">`: 목적지 + 고정 항목 + 접힌 "모든 메뉴"
    - 링크는 모두 `<RouterLink>`이고, 활성 목적지에 `aria-current="page"`를 단다.
  - `AppHeader.vue`: emits `open-search`, `open-create`. 들어가는 것은 다음과 같다.
    - 페이지 제목 `h1.page-heading :lang="headingLang"`
    - `#page-actions` 자리
    - 검색 버튼 `class="icon header-search"`, `:aria-label="t('search')"`, 상시 노출
    - 알림 버튼(안 읽은 수 포함)
    - 만들기 버튼 `:aria-label="tr('만들기')"`
    - 프로필 메뉴
  - `layout.css`: 미디어 쿼리는 `(min-width: 600px)`, `(min-width: 840px)`, `(min-width: 1200px)` 세 개만 둔다.
    - <600: 탭 바를 보인다. 바닥 여백은 `calc(var(--tabbar-h) + env(safe-area-inset-bottom))`다.
    - 600–1199: 레일(`--rail-w`)을 보인다.
    - ≥1200: 사이드바(`--sidebar-w`)를 보인다.
    - 셸 높이: `min-height: calc(var(--vh, 1vh) * 100)` 다음에 `@supports (height: 100dvh) { min-height: 100dvh }`를 둔다.
    - 헤더 위 여백은 `env(safe-area-inset-top)`이다.
  - `messages.mjs SHELL`: `mainNav`(ko '주 메뉴', en 'Main'), `create`(ko '만들기', en 'Create')를 더한다. `openMenu`, `mentions`, `chatCallout`은 지운다(T4c에서 FloatingChat과 함께).

- [ ] **Step 1: 실패하는 테스트 작성 (`shell-layout.test.mjs`)**

```js
test('viewport 메타는 viewport-fit=cover와 interactive-widget를 둔다', () => assert.match(read('../index.html'), /content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content"/))
test('layout.css 미디어 쿼리는 600/840/1200만 쓴다', () => {
  const q = [...read('design-system/layout.css').matchAll(/@media\s*\(([^)]*)\)/g)].map(m => m[1].replace(/\s/g, ''))
  assert.deepEqual([...new Set(q)].sort(), ['min-width:1200px', 'min-width:600px', 'min-width:840px'])
})
test('높이는 --vh 대체 뒤 dvh를 @supports로 덮고, 탭 바는 safe-area를 더한다(iOS 14)', () => {
  const css = read('design-system/layout.css')
  assert.match(css, /min-height:\s*calc\(var\(--vh,\s*1vh\)\s*\*\s*100\)/); assert.match(css, /@supports\s*\(height:\s*100dvh\)/)
  assert.match(css, /\.app-tabbar[^}]*env\(safe-area-inset-bottom\)/); assert.doesNotMatch(css, /\binert\b|@container/)
})
test('installViewportHeight는 --vh를 정하고 resize를 따르며 정리한다', () => { /* 가짜 win: innerHeight 800 → '8px', resize 후 600 → '6px', cleanup 뒤 removeEventListener 호출 */ })
test('헤더: 검색 상시, 알림, 만들기, 프로필. @ 버튼 없음', async () => {
  const h = await render('shell/AppHeader.vue')
  assert.match(h, /class="icon header-search"[^>]*aria-label="통합 검색"/); assert.match(h, /aria-label="만들기"/)
  assert.doesNotMatch(h, /aria-label="멘션함/)
})
test('내비게이션: 목적지 5개 링크, nav 이름, 첫 방문 사이드바 링크 12개 이하', async () => {
  const h = await render('shell/AppNav.vue')
  const tab = h.slice(h.indexOf('class="app-tabbar"'), h.indexOf('</nav>', h.indexOf('class="app-tabbar"')))
  assert.equal((tab.match(/<a /g) || []).length, 5); assert.match(h, /<nav class="app-tabbar" aria-label="주 메뉴"/)
  const side = h.slice(h.indexOf('<aside class="sidebar"')); assert.ok((side.slice(0, side.indexOf('</aside>')).match(/<a /g) || []).length <= 12)
})
test('App.vue에 드로어·햄버거·@ 버튼이 없다', () => { const a = read('App.vue'); assert.doesNotMatch(a, /hamburger|mobileNav|class="scrim"/) })
```

C3 관련 검사(`critical-fixes.test.mjs`의 'C3' 테스트)는 드로어가 사라지므로 지운다. 그 자리에 "탭 바·레일은 드로어 없이 목적지를 보인다"를 위 테스트가 맡는다고 주석으로 적는다. `hideOutside`·`nextFocusIndex` 테스트는 남긴다.

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/shell-layout.test.mjs`
Expected: FAIL. 원인은 다음 셋이다.
- `index.html` 메타가 다르다.
- `layout.css`가 없다.
- `shell/AppHeader.vue`를 불러오지 못한다.

- [ ] **Step 3: 정규식 이전 대상 테스트 다시 가리키기**

각 검사가 읽는 파일만 바꾼다. 검사 내용은 그대로다.

| 테스트 | 검사 | 새 위치 |
|---|---|---|
| `browser-check-fixes` | skip-link가 사이드바보다 앞 | `App.vue`에서 `skip-link` 위치 < `<AppNav` 위치 |
| `browser-check-fixes` | `<main id="main-content" tabindex="-1"`, `skipToMain`, `refreshAdminButton` watch, session-ended, `document.title`, `bare-main` | `App.vue` 유지 |
| `career-ledger` | `canOpenAdmin`, `openAdmin('/admin')` | `shell/AppHeader.vue`(프로필 메뉴) |
| `i18n-shell` | `<aside class="sidebar" :lang="locale">`, `navName(item, locale)` | `shell/AppNav.vue`(`:class="{ open: mobileNav }"`는 정규식에서 뺀다) |
| `i18n-shell` | `page-heading :lang="headingLang"` | `shell/AppHeader.vue` |
| `i18n-shell` | `aria-label="통합 검색"` 리터럴 없음 | `App.vue`, `AppHeader.vue`, `AppNav.vue` 셋 다 |
| `nav-favorites` | `v-if="favorites.length"`가 묶음 반복보다 앞, `initNavFavorites(navGroups)` | `shell/AppNav.vue`. 반복 정규식은 `v-for="group in menuGroups"` |
| `notices` | `<NoticeBanner v-if="!isChat" />` | `App.vue` 유지 |
| `persona-start` | nav-all `aria-expanded`, `nav-status` 템플릿, `allMenusOpen` | `shell/AppNav.vue` |
| `portfolio-links` | router `bareRoutes`~`navItems` 슬라이스 | 바뀌지 않음 |

- [ ] **Step 4: 구현**

`App.vue`에는 다음만 남긴다.
- skip-link
- `<AppNav />`
- `<main>`. 안에 `<AppHeader>`, 안내들, `<HiddenScreenNotice>`, `<router-view>`가 들어간다.
- bare 분기, 모달들

`main.js` import 순서는 `tokens.css` → `layout.css` → `styles.css` → `interaction.css` → `typography.css` → `components.css`다. 맨 앞(tokens)과 맨 끝(components)은 그대로라서 기존 순서 테스트를 통과한다. `applyTheme()` 다음에 `installViewportHeight()`를 부른다.

- [ ] **Step 5: 통과 확인**

Run: `node --test tests/shell-layout.test.mjs tests/browser-check-fixes.test.mjs tests/career-ledger.test.mjs tests/i18n-shell.test.mjs tests/nav-favorites.test.mjs tests/notices.test.mjs tests/persona-start.test.mjs tests/portfolio-links.test.mjs tests/critical-fixes.test.mjs tests/typography.test.mjs tests/touch-targets-imp026.test.mjs tests/design-tokens.test.mjs`
Expected: PASS. `typography.test`의 `.sidebar nav button, .sidebar .nav-link` 40px 검사는 `AppNav.vue`의 클래스 이름을 유지해 통과시킨다.

- [ ] **Step 6: 전체·빌드·브라우저**

브라우저 시나리오 `shell`을 320·390·768·1024·1440에서 돌린다(`--login`). 경로는 `/`, `/tasks`, `/more`, `/settings/theme`이다. 확인할 것:
- 보이는 것: <600은 `.app-tabbar`, 768·1024는 `.app-rail`, 1440은 `.sidebar`
- 탭 바 링크 5개를 차례로 누르면 URL이 목적지 경로다.
- 검색 버튼이 모든 폭에서 보인다.
- `overflowX`가 0이다.
- 헤더에 `@` 버튼이 0개다.

- [ ] **Step 7: 커밋**

```bash
git add frontend/src/shell/AppHeader.vue frontend/src/shell/AppNav.vue frontend/src/shell/viewport.js frontend/src/design-system/layout.css frontend/tests/shell-layout.test.mjs frontend/src/App.vue frontend/src/main.js frontend/index.html frontend/src/styles.css frontend/src/features/i18n/messages.mjs frontend/src/features/i18n/dictionary.mjs frontend/tests/browser-check-fixes.test.mjs frontend/tests/career-ledger.test.mjs frontend/tests/i18n-shell.test.mjs frontend/tests/nav-favorites.test.mjs frontend/tests/persona-start.test.mjs frontend/tests/critical-fixes.test.mjs
git commit -m "feat: 셸을 헤더·내비게이션으로 나누고 탭 바·레일·사이드바와 safe-area·--vh 대체를 더한다(D13)"
```

---

### Task 4c: 겹쳐 뜨는 화면·접근성·단축키

**Files:**
- Create:
  - `frontend/src/shell/shortcuts.mjs`
  - `frontend/tests/overlays.test.mjs`
- Modify:
  - `frontend/src/composables/useOverlayFocus.js`(겹침 등록)
  - `frontend/src/components/Modal.vue`(`<dialog>`를 `div role="dialog"`로)
  - `frontend/src/App.vue`(`route.name ===` 5곳, 단축키, FloatingChat 제거)
  - `frontend/src/features/i18n/messages.mjs`
- Delete: `frontend/src/features/chat/components/FloatingChat.vue`

**Interfaces:**
- Consumes: `useOverlayFocus`, `hideOutside`(T1)
- Produces:
  - `useOverlayFocus.js`에 더할 것:
    - `registerOverlay(onClose: () => void): () => void`. 열린 겹침 스택에 넣는다. 돌려준 함수는 스택에서 뺀다.
    - `closeTopOverlay(): boolean`. 맨 위 겹침의 `onClose`를 부르고 `true`를 돌려준다. 없으면 `false`다.
    - `useOverlayFocus`가 열릴 때 `registerOverlay`를 부른다.
  - `App.vue`가 `document.documentElement.dataset.pointer`를 `pointerdown`이면 `'mouse'`, `keydown`이면 `'keyboard'`로 정한다. `:focus-visible` 대체용이다(PLATFORM 4-6, T5a가 쓴다).
  - `shortcuts.mjs`: `shortcutFor(event: { key, metaKey?, ctrlKey?, altKey?, isComposing?, target? }): 'search'|'create'|'record'|null`
    - `/`이면 search다.
    - ⌘K(`metaKey && key==='k'`)와 Ctrl+K도 search다.
    - `n`·`N`이면 create, `r`·`R`이면 record다.
    - 아래 경우는 `null`이다.
      - `isComposing`
      - ⌘K가 아닌 수식키 조합
      - `target`이 INPUT·TEXTAREA·SELECT이거나 `isContentEditable`
  - `Modal.vue`
    - 루트는 `<div class="app-dialog-scrim">` 안의 `<div ref="dialog" class="app-dialog" role="dialog" aria-modal="true" :aria-labelledby="titleId" tabindex="-1">`다.
    - `useOverlayFocus(open, dialog, { onClose: () => emit('close') })`를 부른다. `open`은 마운트 동안 `true`다.
    - 스크림 클릭은 닫는다. 높이는 `calc(var(--vh, 1vh) * 100 - 24px)`이고 `@supports (height: 100dvh)`로 덮는다.
    - 클래스 이름 `.app-dialog`, `.modal-card`, `.modal-head`, `.modal-body`, `.modal-footer`는 그대로 둔다(portfolio·touch-targets 테스트가 쓴다).

- [ ] **Step 1: 실패하는 테스트 작성 (`overlays.test.mjs`)**

```js
test('Modal은 <dialog>·showModal 없이 role=dialog·aria-modal·useOverlayFocus를 쓴다(iOS 14)', () => {
  const m = read('components/Modal.vue')
  assert.doesNotMatch(m, /<dialog|showModal/); assert.match(m, /role="dialog"/); assert.match(m, /aria-modal="true"/); assert.match(m, /useOverlayFocus\(/)
  assert.match(m, /class="app-dialog"/); assert.doesNotMatch(m.replace(/@supports[\s\S]*?\}\s*\}/g, ''), /100dvh/)
})
test('겹침 스택: 맨 위부터 닫고, 비면 false', () => {
  const calls = []; const offA = registerOverlay(() => calls.push('a')); const offB = registerOverlay(() => calls.push('b'))
  assert.equal(closeTopOverlay(), true); assert.deepEqual(calls, ['b']); offB(); offA(); assert.equal(closeTopOverlay(), false)
})
test('경로 이동으로 언마운트돼도 aria-hidden과 스택을 푼다', () => {
  const src = read('composables/useOverlayFocus.js')
  assert.match(src, /onScopeDispose\(\s*release\s*\)/); assert.match(src, /function release\(\)[\s\S]*restore\?\.\(\)[\s\S]*unregister\?\.\(\)/)
})
test('단축키', () => {
  const body = { tagName: 'BODY' }
  assert.equal(shortcutFor({ key: '/', target: body }), 'search'); assert.equal(shortcutFor({ key: 'k', metaKey: true, target: body }), 'search')
  assert.equal(shortcutFor({ key: 'N', target: body }), 'create'); assert.equal(shortcutFor({ key: 'r', target: body }), 'record')
  assert.equal(shortcutFor({ key: 'n', isComposing: true, target: body }), null); assert.equal(shortcutFor({ key: 'n', ctrlKey: true, target: body }), null)
  assert.equal(shortcutFor({ key: 'n', target: { tagName: 'INPUT' } }), null); assert.equal(shortcutFor({ key: '/', target: { isContentEditable: true } }), null)
})
test('App.vue: route.name 비교 0, 떠 있는 채팅 0, data-pointer 설정', () => {
  const a = read('App.vue'); assert.doesNotMatch(a, /route\.name\s*===/); assert.doesNotMatch(a, /FloatingChat/); assert.match(a, /dataset\.pointer = /)
  assert.ok(!existsSync(src + 'features/chat/components/FloatingChat.vue')); assert.doesNotMatch(read('features/i18n/messages.mjs'), /chatCallout/)
})
```

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/overlays.test.mjs`
Expected: FAIL. 원인은 `registerOverlay` export 없음, `<dialog` 있음, `route.name ===` 있음이다.

- [ ] **Step 3: 구현**
  - `useOverlayFocus.js`: 내부 `release()` 하나가 `restore?.()`와 `unregister?.()`를 부르고 포커스를 돌려준다. 닫힐 때와 `onScopeDispose(release)` 때 둘 다 이 함수를 부른다.
  - `App.vue` 5곳
    - `route.name === '홈'` → `route.path === '/'`
    - `route.name === '화면 상세'` → `route.path.startsWith('/screens/')`
  - `App.vue` 단축키: `window`에 `keydown`을 단다.
    - `shortcutFor(e) === 'search'`이면 검색을 연다.
    - `'create'`이면 `openComposer()`를 부른다.
    - `'record'`는 T5d가 연결한다. 지금은 `return`이다.
    - 처리했으면 `preventDefault()`다.
  - FloatingChat 정리: import와 `<FloatingChat>`를 지운다. 270행과 259행의 `chatCallout` 안내 문단도 지운다.

- [ ] **Step 4: 통과 확인**

Run: `node --test tests/overlays.test.mjs tests/critical-fixes.test.mjs tests/portfolio-bundles.test.mjs tests/touch-targets-imp026.test.mjs tests/writing-flows.test.mjs tests/i18n-shell.test.mjs`
Expected: PASS.

- [ ] **Step 5: 전체·빌드·브라우저**

브라우저 시나리오 `overlay`(1440·390, `--login`)에서 확인할 것:
1. `/`에서 `/`를 누르면 검색이 열린다. `#app`의 `aria-hidden`이 `"true"`다. Tab 30회 동안 포커스가 `.app-dialog` 안에 있다. Esc를 누르면 닫히고, `aria-hidden`이 없어지고, 포커스가 검색 버튼으로 돌아온다.
2. 알림 패널을 연다. `page.goto('/tasks')` 대신 패널 안 알림 링크를 클릭해 경로를 바꾼다. 그 뒤 `#app`에 `aria-hidden`이 없다(Review Focus 5).
3. 입력칸에서 `n`을 입력하면 글자가 들어가고 작성 창이 열리지 않는다.
4. `/chat`에 떠 있는 버튼 `.floating-chat-launcher`가 0개다.

- [ ] **Step 6: 커밋**

```bash
git add frontend/src/shell/shortcuts.mjs frontend/tests/overlays.test.mjs frontend/src/composables/useOverlayFocus.js frontend/src/components/Modal.vue frontend/src/App.vue frontend/src/features/i18n/messages.mjs
git rm frontend/src/features/chat/components/FloatingChat.vue
git commit -m "feat: 대화상자를 iOS 14에서도 동작하는 포커스 가두기로 바꾸고 단축키를 더하며 떠 있는 채팅을 없앤다"
```

---

### Task 5a: 공통 조작 컴포넌트

**Files:**
- Create:
  - `frontend/src/design-system/components/TbButton.vue`
  - `frontend/src/design-system/components/TbIconButton.vue`
  - `frontend/src/design-system/components/TbField.vue`
  - `frontend/src/design-system/components/TbTabs.vue`
  - `frontend/src/design-system/components/TbSegmented.vue`
  - `frontend/tests/tb-controls.test.mjs`
- Modify: `frontend/tests/design-tokens.test.mjs`(`design-system/components/*.vue`의 `<style>`도 hex 금지, px는 1px·2px만)

**Interfaces:**
- Consumes: `tests/helpers/ssr.mjs`(T4a), `radioKeys(event)`(`frontend/src/utils/radioKeys.mjs`), `AppIcon`
- Produces:
  - `TbButton`
    - props: `variant: 'primary'|'record'|'secondary'|'ghost'|'destructive' = 'secondary'`, `size: 'md'|'dense' = 'md'`, `icon?: string`, `iconEnd?: string`, `loading = false`, `disabled = false`, `disabledReason?: string`, `block = false`, `type: 'button'|'submit' = 'button'`, `to?: string|object`
    - 그리는 것: `to`가 있으면 `<RouterLink>`, 없으면 `<button>`이다. 공통으로 `class="tb-button"`, `data-variant`, `data-size`를 단다.
    - 상태:
      - `loading`이면 `aria-busy="true"`다.
      - `disabled`이면 `aria-disabled="true"`다. 네이티브 `disabled`는 달지 않는다. 클릭을 막고, `disabledReason`은 `aria-describedby`로 연결한다.
    - 색:
      - `primary`는 `--c-ink` 채움과 `--c-on-ink` 글자다.
      - `record`는 `--c-signal` 채움과 `--c-on-signal` 글자다.
    - 높이는 `--control-h`(dense는 `--control-h-dense`)이고, 최소 터치 영역은 `--hit-min`이다.
  - `TbIconButton`
    - props: `icon`(필수), `label`(필수), `variant: 'plain'|'outlined'|'toggle' = 'plain'`, `pressed?: boolean`, `badge?: number|'dot'`, `expanded?: boolean`, `controls?: string`
    - `aria-label=label`이다. `toggle`이면 `aria-pressed`를 단다. `expanded`가 정의되어 있으면 `aria-expanded`를 단다.
  - `TbField`
    - props: `label`(필수), `help?`, `error?`, `required = false`, `optional = false`, `id?`(없으면 `useId()`)
    - 기본 slot에 `{ id, describedby, invalid }`를 넘긴다. 오류는 `<p :id="errId" class="tb-field-error">`다.
  - `TbTabs`
    - props: `tabs: Array<{id,label}>`, `modelValue: string`, `label: string`
    - `role="tablist"`와 `role="tab"`을 쓰고, `aria-selected`와 roving tabindex를 둔다.
    - 키: ←→로 움직이고 Home·End로 처음·끝에 간다.
    - 패널은 `#panel-<id>` slot이다.
  - `TbSegmented`
    - props: `options: Array<{value,label,to?}>`, `modelValue?`, `mode: 'radio'|'link' = 'radio'`, `label: string`
    - `radio`는 `role="radiogroup"`과 `role="radio"`를 쓰고, `aria-checked`와 `radioKeys`를 쓴다.
    - `link`는 `<nav :aria-label="label">`과 `<RouterLink>`를 쓰고, 현재 항목에 `aria-current="page"`를 단다.

- [ ] **Step 1: 실패하는 테스트 작성 (`tb-controls.test.mjs`, SSR)**

```js
test('TbButton 변형·로딩·비활성', async () => {
  assert.match(await render('design-system/components/TbButton.vue', { variant: 'record' }), /class="tb-button"[^>]*data-variant="record"/)
  const busy = await render('design-system/components/TbButton.vue', { loading: true }); assert.match(busy, /aria-busy="true"/)
  const off = await render('design-system/components/TbButton.vue', { disabled: true, disabledReason: '로그인이 필요해요' })
  assert.match(off, /aria-disabled="true"/); assert.doesNotMatch(off, /\sdisabled(=|\s|>)/); assert.match(off, /aria-describedby="[^"]+"/); assert.match(off, /로그인이 필요해요/)
  assert.match(await render('design-system/components/TbButton.vue', { to: '/tasks' }), /<a [^>]*href="\/tasks"[^>]*class="tb-button/)
})
test('TbButton 색: primary=ink, record=signal, destructive=danger', () => {
  const css = style('TbButton.vue')
  assert.match(css, /\[data-variant="primary"\][^}]*background:\s*var\(--c-ink\)/); assert.match(css, /\[data-variant="record"\][^}]*background:\s*var\(--c-signal\)/)
  assert.match(css, /\[data-variant="destructive"\][^}]*var\(--c-danger\)/); assert.match(css, /min-height:\s*var\(--hit-min\)/)
})
test('TbIconButton 이름·눌림·펼침', async () => {
  const h = await render('design-system/components/TbIconButton.vue', { icon: 'bell', label: '알림', variant: 'toggle', pressed: true, expanded: false, controls: 'p' })
  assert.match(h, /aria-label="알림"/); assert.match(h, /aria-pressed="true"/); assert.match(h, /aria-expanded="false"/); assert.match(h, /aria-controls="p"/)
})
test('TbField 오류 연결', async () => { const h = await render('design-system/components/TbField.vue', { label: '제목', error: '제목을 적어 주세요', id: 'f' }, '/', { default: ({ id, describedby, invalid }) => vh('input', { id, 'aria-describedby': describedby, 'aria-invalid': invalid }) }); assert.match(h, /<label for="f"/); assert.match(h, /aria-invalid="true"/); assert.match(h, /제목을 적어 주세요/) })
test('TbTabs 역할과 roving tabindex', async () => { const h = await render('design-system/components/TbTabs.vue', { tabs: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], modelValue: 'b', label: '보기' }); assert.match(h, /role="tablist"/); assert.match(h, /aria-selected="true"[^>]*tabindex="0"|tabindex="0"[^>]*aria-selected="true"/); assert.equal((h.match(/tabindex="-1"/g) || []).length, 1) })
test('TbSegmented link 모드는 nav·aria-current', async () => { const h = await render('design-system/components/TbSegmented.vue', { mode: 'link', label: '기록', options: [{ value: 't', label: '할 일', to: '/tasks' }, { value: 'r', label: '루틴', to: '/routines' }] }, '/tasks'); assert.match(h, /<nav aria-label="기록"/); assert.match(h, /aria-current="page"[^>]*>할 일|href="\/tasks"[^>]*aria-current="page"/) })
```

`vh`는 `import { h as vh } from 'vue'`다(결과 문자열 변수 `h`와 겹치지 않게). `render`의 넷째 인자로 slot을 넘기도록 `helpers/ssr.mjs`의 `render(path, props, url, slots)`를 넓힌다(기본값 `{}`). `style(name)`은 SFC의 `<style>` 본문을 돌려주는 이 파일 안 도우미다.

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/tb-controls.test.mjs`
Expected: FAIL with "Failed to load url /src/design-system/components/TbButton.vue".

- [ ] **Step 3: 구현**

다섯 SFC의 `<style>`(scoped 아님, 저장소 관례)에는 `--c-*`, `--sp-*`, `--r-*`, `--t-*`, `--dur-*`만 쓴다. `:focus-visible`에는 `[data-pointer="mouse"] .tb-button:focus{outline:none}` 대체를 함께 둔다(PLATFORM 4-6).

- [ ] **Step 4: 통과 확인**

Run: `node --test tests/tb-controls.test.mjs tests/design-tokens.test.mjs`
Expected: PASS.

- [ ] **Step 5: 전체·빌드 후 커밋**

```bash
git add frontend/src/design-system/components/TbButton.vue frontend/src/design-system/components/TbIconButton.vue frontend/src/design-system/components/TbField.vue frontend/src/design-system/components/TbTabs.vue frontend/src/design-system/components/TbSegmented.vue frontend/tests/tb-controls.test.mjs frontend/tests/helpers/ssr.mjs frontend/tests/design-tokens.test.mjs
git commit -m "feat: 공통 조작 컴포넌트 TbButton·TbIconButton·TbField·TbTabs·TbSegmented를 더한다"
```

---

### Task 5b: 공통 겹침 컴포넌트와 tbConfirm

**Files:**
- Create:
  - `frontend/src/design-system/components/TbBottomSheet.vue`
  - `frontend/src/design-system/components/TbDialog.vue`
  - `frontend/src/design-system/components/tbConfirm.js`
  - `frontend/src/design-system/components/TbConfirmHost.vue`
  - `frontend/tests/tb-overlays.test.mjs`
- Modify: `frontend/src/App.vue`(`<TbConfirmHost />`를 한 번 둔다)

**Interfaces:**
- Consumes: `useOverlayFocus`(T1·T4c), `TbButton`(T5a)
- Produces:
  - `TbBottomSheet`
    - props: `open: boolean`, `title: string`, `detents: Array<'medium'|'large'> = ['medium','large']`, `initial: 'medium'|'large' = 'medium'`, `dismissible = true`
    - emits: `close`
    - slots: default, `actions`
    - <600: 아래에서 올라오는 시트다. 높이는 `medium`이 `calc(var(--vh,1vh)*50)`, `large`가 `calc(var(--vh,1vh)*92)`이고, `@supports (height:100dvh)`로 덮는다.
    - ≥600: 가운데 대화상자다.
    - `role="dialog"`, `aria-modal="true"`, `aria-labelledby`를 단다. z는 `--z-sheet`다.
  - `TbDialog`
    - props: `open`, `title`, `description?`, `confirmLabel`, `cancelLabel = '취소'`, `tone: 'default'|'destructive' = 'default'`
    - emits: `confirm`, `cancel`
    - `destructive`이면 `role="alertdialog"`다. 처음 포커스는 취소 버튼이다. Esc는 `cancel`이다. z는 `--z-modal`이다.
  - `tbConfirm.js`
    - `tbConfirm(opts: { title: string, description?: string, confirmLabel: string, cancelLabel?: string, tone?: 'default'|'destructive' }): Promise<boolean>`
    - `confirmState`(reactive: `{ open, opts, resolve }`)를 export한다.
  - `TbConfirmHost.vue`: `confirmState`를 `TbDialog`로 그린다.

- [ ] **Step 1: 실패하는 테스트 작성 (`tb-overlays.test.mjs`)**

```js
test('TbDialog destructive: alertdialog, 처음 포커스 취소', async () => {
  const h = await render('design-system/components/TbDialog.vue', { open: true, title: '삭제할까요?', confirmLabel: '삭제', tone: 'destructive' })
  assert.match(h, /role="alertdialog"/); assert.match(h, /aria-modal="true"/); assert.match(h, /data-initial-focus[^>]*>취소|>취소<[\s\S]*data-initial-focus/)
  assert.match(read('design-system/components/TbDialog.vue'), /useOverlayFocus\(/)
})
test('TbBottomSheet: dialog 역할, 높이는 --vh 대체와 @supports dvh', async () => {
  const h = await render('design-system/components/TbBottomSheet.vue', { open: true, title: '만들기' }); assert.match(h, /role="dialog"[^>]*aria-modal="true"/)
  const css = style('TbBottomSheet.vue'); assert.match(css, /calc\(var\(--vh,\s*1vh\)\s*\*\s*50\)/); assert.match(css, /@supports\s*\(height:\s*100dvh\)/); assert.match(css, /z-index:\s*var\(--z-sheet\)/)
})
test('tbConfirm은 확인 true, 취소 false로 끝나고 상태를 비운다', async () => {
  const { tbConfirm, confirmState } = await load('design-system/components/tbConfirm.js')
  const p = tbConfirm({ title: 'a', confirmLabel: '확인' }); assert.equal(confirmState.open, true); confirmState.resolve(true); assert.equal(await p, true); assert.equal(confirmState.open, false)
  const q = tbConfirm({ title: 'b', confirmLabel: '확인' }); confirmState.resolve(false); assert.equal(await q, false)
})
test('App.vue에 TbConfirmHost가 한 번', () => assert.equal((read('App.vue').match(/<TbConfirmHost/g) || []).length, 1))
```

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/tb-overlays.test.mjs`
Expected: FAIL with "Failed to load url …/TbDialog.vue".

- [ ] **Step 3: 구현**

`TbDialog`의 취소 버튼에 `data-initial-focus`를 단다. `useOverlayFocus`는 `[data-initial-focus]`가 있으면 그곳에 먼저 포커스를 둔다(T1 함수에 이 한 줄을 더한다).

- [ ] **Step 4: 통과 확인**

Run: `node --test tests/tb-overlays.test.mjs tests/overlays.test.mjs tests/design-tokens.test.mjs`
Expected: PASS.

- [ ] **Step 5: 전체·빌드 후 커밋**

```bash
git add frontend/src/design-system/components/TbBottomSheet.vue frontend/src/design-system/components/TbDialog.vue frontend/src/design-system/components/tbConfirm.js frontend/src/design-system/components/TbConfirmHost.vue frontend/tests/tb-overlays.test.mjs frontend/src/App.vue frontend/src/composables/useOverlayFocus.js
git commit -m "feat: TbBottomSheet·TbDialog와 confirm() 대체 tbConfirm을 더한다"
```

---

### Task 5c: 공통 표시 컴포넌트

**Files:**
- Create:
  - `frontend/src/design-system/components/TbListRow.vue`
  - `frontend/src/design-system/components/TbStateView.vue`
  - `frontend/src/design-system/components/TbBadge.vue`
  - `frontend/src/design-system/components/TbBanner.vue`
  - `frontend/src/design-system/components/TbPageHeader.vue`
  - `frontend/tests/tb-display.test.mjs`

**Interfaces:**
- Consumes: `TbButton`(T5a), `AppIcon`
- Produces:
  - `TbListRow`
    - props: `title`, `meta?`, `to`(필수), `selected = false`, `recording = false`
    - slots: `leading`, `trailing`, `actions`
    - 본문은 `<RouterLink class="tb-row-link">`다. `selected`이면 `aria-current="true"`를 단다. `actions` slot은 링크 밖 형제로 둔다(중첩 조작 금지). 높이는 `--row-h` 이상이다.
  - `TbStateView`
    - props: `state: 'loading'|'empty'|'error'|'login'|'unconnected'|'forbidden'`, `title?`, `body?`, `action?: { label, to?, onClick? }`, `secondaryAction?`
    - `error`는 `role="alert"`, 나머지는 `role="status"`다.
    - `loading`은 400ms 뒤에 보인다(`onMounted` + `setTimeout`이라 SSR에서는 빈 `role="status"`만 그린다).
    - 기본 문구는 state별로 COMPONENT_SPECIFICATION 문구를 쓴다.
  - `TbBadge`
    - props: `variant: 'count'|'dot'|'status'`, `value?: number`, `tone?: 'success'|'warning'|'danger'|'info'|'neutral'`, `label?: string`
    - `dot`은 점(`aria-hidden`)과 보이는 `label`(기본 '안 읽음')을 그리고, 글자 굵기는 600이다.
    - `status`는 모양 아이콘과 보이는 `label`을 그린다. 색만으로 구분하지 않는다.
  - `TbBanner`
    - props: `tone: 'info'|'success'|'warning'|'danger'|'local'|'demo'|'offline'|'unconnected'`, `title?`, `dismissible = false`
    - emits: `dismiss`
    - `demo`이고 slot이 비었으면 문구는 "예시 데이터예요. 실제 기록이 아니에요"다.
    - `danger`는 `role="alert"`, 나머지는 `role="status"`다.
  - `TbPageHeader`
    - props: `title`, `description?`
    - slots: `primary`, `more`
    - 제목은 `<h1>`이다. 셸 헤더 제목과 겹치지 않게, 이 컴포넌트를 쓰는 화면은 `route.meta.ownHeading = true`로 표시한다. `AppHeader`는 이 표시가 있으면 `h1` 대신 `<p class="page-heading">`을 그린다. 이 표시는 T6·T7·T8이 `TbPageHeader`를 쓰는 라우트(`/`, `/tasks`, `/tasks/:id`, `/settings/:section?`)에 단다.

- [ ] **Step 1: 실패하는 테스트 작성 (`tb-display.test.mjs`)**

```js
test('TbListRow: 본문은 링크, 선택은 aria-current, 조작은 링크 밖', async () => {
  const h = await render('design-system/components/TbListRow.vue', { title: '보고서', to: '/tasks/2', selected: true }, '/', { actions: () => vh('button', '완료') })
  assert.match(h, /<a [^>]*href="\/tasks\/2"[^>]*aria-current="true"/); const link = h.slice(h.indexOf('<a '), h.indexOf('</a>')); assert.doesNotMatch(link, /<button/)
})
test('TbStateView 역할', async () => { assert.match(await render('design-system/components/TbStateView.vue', { state: 'error', title: '불러오지 못했어요' }), /role="alert"/); assert.match(await render('design-system/components/TbStateView.vue', { state: 'empty', title: '없어요' }), /role="status"/) })
test('TbBadge: 안 읽음은 점+보이는 글자, 상태는 아이콘+글자', async () => {
  const dot = await render('design-system/components/TbBadge.vue', { variant: 'dot' }); assert.match(dot, /aria-hidden="true"/); assert.match(dot, />안 읽음</)
  const st = await render('design-system/components/TbBadge.vue', { variant: 'status', tone: 'danger', label: '실패' }); assert.match(st, /<svg/); assert.match(st, />실패</)
})
test('TbBanner demo 기본 문구', async () => assert.match(await render('design-system/components/TbBanner.vue', { tone: 'demo' }), /예시 데이터예요\. 실제 기록이 아니에요/))
test('TbPageHeader h1', async () => assert.match(await render('design-system/components/TbPageHeader.vue', { title: '할 일' }), /<h1[^>]*>할 일<\/h1>/))
```

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/tb-display.test.mjs`
Expected: FAIL with "Failed to load url …/TbListRow.vue".

- [ ] **Step 3: 구현**

시그니처는 위 Produces를 따른다. `AppHeader`의 `ownHeading` 분기도 같은 커밋에 넣는다.

- [ ] **Step 4: 통과 확인**

Run: `node --test tests/tb-display.test.mjs tests/shell-layout.test.mjs tests/design-tokens.test.mjs tests/i18n-dictionary.test.mjs`
Expected: PASS.

- [ ] **Step 5: 전체·빌드 후 커밋**

```bash
git add frontend/src/design-system/components/TbListRow.vue frontend/src/design-system/components/TbStateView.vue frontend/src/design-system/components/TbBadge.vue frontend/src/design-system/components/TbBanner.vue frontend/src/design-system/components/TbPageHeader.vue frontend/tests/tb-display.test.mjs frontend/src/shell/AppHeader.vue frontend/src/features/i18n/dictionary.mjs
git commit -m "feat: TbListRow·TbStateView·TbBadge·TbBanner·TbPageHeader를 더한다"
```

---

### Task 5d: 기록 상태 공유와 기록 중 표시

**Files:**
- Create:
  - `frontend/src/design-system/components/TbRecordingBar.vue`
  - `frontend/tests/recording-shared.test.mjs`
- Modify:
  - `frontend/src/features/recording/useRecording.js:7-12`
  - `frontend/src/App.vue`(R 단축키, 기록 바 배치)
  - `frontend/src/shell/AppHeader.vue`(≥600 칩 자리)
  - `frontend/src/shell/AppNav.vue`(<600 탭 바 위 자리)

**Interfaces:**
- Consumes: `TbButton`(T5a), `TbBottomSheet`(T5b), `shortcutFor`(T4c), `session`(`features/auth/session.js`)
- Produces:
  - `useRecording()`
    - 반환 모양은 그대로다: `{active, records, pending, error, busy, loaded, saved, elapsed, serverNow, refresh, toggle, startTimer, pause, resume, finish, retry, cancel}`.
    - 상태(ref들)와 타이머는 모듈 안 한 벌이다. 처음 부를 때 만든다. 부를 때마다 사용자 수를 하나 늘리고, `onScopeDispose`에서 하나 줄인다. 0이 되면 `clearInterval`하고 `generation += 1`한다. `recover()`는 처음 한 번만 돈다.
  - `TbRecordingBar`
    - props: `recording: { title: string, startedAt: string } | null`, `elapsed: string`, `placement: 'bar'|'chip' = 'bar'`
    - emits: `stop`
    - "기록 중" 글자, 제목, 경과(`.num`), `TbButton variant="record"` 정지 버튼을 그린다.
  - 배치
    - `/`(오늘)에서는 보이지 않는다.
    - <600에서는 탭 바 바로 위(`placement="bar"`), ≥600에서는 헤더 칩(`placement="chip"`)이다.

- [ ] **Step 1: 실패하는 테스트 작성 (`recording-shared.test.mjs`)**: Review Focus 2

```js
test('두 곳에서 부른 useRecording은 같은 상태를 쓰고, 한쪽이 사라져도 기록이 남는다', async () => {
  const { useRecording } = await load('features/recording/useRecording.js')
  const { effectScope } = await import('vue')
  const a = effectScope(), b = effectScope()
  const ra = a.run(() => useRecording()), rb = b.run(() => useRecording())
  assert.equal(ra.active, rb.active); assert.equal(ra.elapsed, rb.elapsed)
  ra.active.value = { id: 'r1', title: '집중', startedAt: new Date().toISOString() }
  a.stop(); assert.equal(rb.active.value?.id, 'r1')
  b.stop()
})
test('정리는 onScopeDispose, 컴포넌트 전용 onBeforeUnmount가 아니다', () => {
  const s = read('features/recording/useRecording.js'); assert.match(s, /onScopeDispose\(/); assert.doesNotMatch(s, /onBeforeUnmount\(/)
})
test('기록 바: 기록 중 글자·경과·정지(record 변형)', async () => {
  const h = await render('design-system/components/TbRecordingBar.vue', { recording: { title: '집중', startedAt: '2026-12-18T09:00:00Z' }, elapsed: '00:12:03' })
  assert.match(h, />기록 중</); assert.match(h, /class="num"[^>]*>00:12:03/); assert.match(h, /data-variant="record"/)
})
test('App: R은 기록 중이면 멈추고, 아니면 오늘로 가서 기록 입력에 포커스, 로그아웃이면 로그인 시트', () => {
  const a = read('App.vue'); assert.match(a, /case 'record'/); assert.match(a, /router\.push\(\{ path: '\/', query: \{ record: '1' \} \}\)/); assert.match(a, /<TbBottomSheet[^>]*:open="loginSheet"/)
})
```

`load`는 `helpers/ssr.mjs`를 쓴다. `apiRequest`가 네트워크를 타지 않게 `session`이 비어 있는 상태로 둔다(`recover()`는 로그아웃이면 아무것도 하지 않는다. 실행 전에 `useRecording.js`에서 이 동작을 확인하고, 다르면 `globalThis.fetch`를 실패하는 가짜로 바꾼다).

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/recording-shared.test.mjs`
Expected: FAIL. `ra.active !== rb.active`이고 TbRecordingBar를 불러오지 못한다.

- [ ] **Step 3: 구현**
  - `useRecording.js`의 상태 생성을 모듈 수준 `shared()`로 옮긴다. 반환 객체는 같은 키로 둔다.
  - 기록 시작 버튼이 있는 네 곳(`PlannerDailyView`, `FocusView`, `TaskDetailView`, `EventListView`)은 코드를 바꾸지 않고 그대로 동작해야 한다.
  - `App.vue`의 R 단축키
    - 로그인 안 함: 로그인 시트를 연다. 문구는 "로그인하면 기록을 계정에 저장할 수 있어요."이고 `/auth/login` 링크를 둔다.
    - 기록 중: `toggle()`을 부른다.
    - 그 밖: `/?record=1`로 간다.
  - 정지 뒤 5초 되돌리기는 만들지 않는다. 서버에 되돌리기 API가 없다. 남은 일로 보고한다.

- [ ] **Step 4: 통과 확인**

Run: `node --test tests/recording-shared.test.mjs tests/writing-flows.test.mjs tests/reschedule.test.mjs`
Expected: PASS. 기록 관련 기존 테스트는 `grep -l useRecording tests/*.mjs`로 찾아 함께 돌린다.

- [ ] **Step 5: 전체·빌드·브라우저**

시나리오 `recording`(390·1440, `--login`)에서 확인할 것:
1. `/planner/daily`에서 기록을 시작한다.
2. 탭 바나 레일로 `/tasks`에 간다. 기록 바(390)나 헤더 칩(1440)에 같은 제목이 보이고, 경과가 늘어난다.
3. `/`에 가면 바가 보이지 않는다.
4. 바의 정지를 누르면 기록이 끝나고 `/planner/daily` 목록에 실제 기록이 1건 늘어난다.
5. 콘솔 오류가 0이다.

- [ ] **Step 6: 커밋**

```bash
git add frontend/src/design-system/components/TbRecordingBar.vue frontend/tests/recording-shared.test.mjs frontend/src/features/recording/useRecording.js frontend/src/App.vue frontend/src/shell/AppHeader.vue frontend/src/shell/AppNav.vue frontend/src/features/i18n/dictionary.mjs
git commit -m "feat: 기록 상태를 화면 사이에 공유하고 기록 중 표시와 R 단축키를 더한다"
```

---

### Task 6: 오늘 화면(5-1)

**Files:**
- Create:
  - `frontend/src/features/planner/dayData.js`
  - `frontend/src/features/planner/DayTimeline.vue`
  - `frontend/tests/today-view.test.mjs`
- Modify:
  - `frontend/src/views/home/HomeView.vue`. 파일 경로를 유지한다(테스트 10개가 읽는다).
  - `frontend/src/views/planner/PlannerDailyView.vue`(`dayRecords`, `dayEvents`, `dayBlocks`, `blockStyle`을 `dayData.js`와 `DayTimeline`으로 옮긴다)
  - `frontend/src/store/dashboard.js:29-43`
  - 영향받는 테스트(Step 3)

**Interfaces:**
- Consumes: `useRecording`(T5d), `TbSegmented`, `TbButton`, `TbPageHeader`(T5), `QuickCapture`, `dashboardState`
- Produces:
  - `dayData.js`: `useDayData(date: Ref<string>): { blocks, records, events }`. 세 값은 `PlannerDailyView`의 지금 computed를 그대로 옮긴 것이고 모양도 같다.
  - `DayTimeline.vue`
    - props: `date: string`, `blocks`, `records`(위 모양), `nowMinutes: number|null`, `filter: 'all'|'plan'|'actual' = 'all'`, `fullDay: boolean`
    - 레인 머리에 보이는 글자 '계획'과 '실제'를 둔다.
    - 계획 막대(`.tl-plan`)는 점선 테두리 `--c-plan`과 채움 `--c-plan-fill`이다.
    - 실제 막대(`.tl-actual`)는 실선 채움 `--c-ink`다.
    - 지금 선(`.tl-now`)은 `--c-signal`이다. 다크에서는 1px `--c-canvas` 띠(halo)를 두른다.
    - 위치는 `:style="{ '--tl-start': …, '--tl-span': … }"`처럼 사용자 정의 속성만 인라인으로 둔다. 기존 `blockStyle`을 대체하므로 인라인 style 수가 늘지 않는다.
  - `HomeView.vue`(오늘) 구성:
    - `TbPageHeader title="오늘"`과 날짜 앞뒤 이동(`?date=`, 기본은 오늘)
    - 오늘이면 지금 시각을 `--t-display`와 `.num`으로 보인다.
    - `TbSegmented` 모두/계획/실제
    - `DayTimeline`
    - 기록 입력과 `TbButton variant="record"`. 문구는 `PlannerDailyView`의 기존 '지금부터 기록'을 그대로 쓴다. `?record=1`이면 기록 입력에 포커스한다.
    - 오른쪽 열(≥1200에서 8:4 분할)
      - 남긴 위젯 격자. 편집 기능은 그대로다.
      - `QuickCapture`
      - 하루 마무리 링크 `/planner/daily?date=<d>`
  - `dashboard.js`
    - `DEFAULT_LAYOUT`과 `WIDGET_CATALOG`에서 `focusTime`, `categoryDonut`, `weekdayBar`, `planVsActual`, `godlifeScore`를 지운다. 시연 상수이거나 시연 입력을 쓰는 위젯이다.
    - `dday`는 `ddayStore`를 읽는지 HomeView 239행에서 확인한다. 읽으면 남기고 `sample-label`만 지운다. 상수를 읽으면 지운다.
    - 이미 저장된 배치에 있는 옛 id는 `loadLayout`의 `WIDGET_CATALOG` 거르기가 지운다.

- [ ] **Step 1: 실패하는 테스트 작성 (`today-view.test.mjs`)**

```js
test('오늘은 계획·실제를 한 눈금에, 색 말고 글자·무늬로도 구분한다', async () => {
  const h = await render('features/planner/DayTimeline.vue', { date: '2026-12-18', blocks: [], records: [], nowMinutes: 600, filter: 'all', fullDay: false })
  assert.match(h, />계획</); assert.match(h, />실제</)
  const css = style('features/planner/DayTimeline.vue'); assert.match(css, /\.tl-plan[^}]*border-style:\s*dashed/); assert.match(css, /\.tl-now[^}]*var\(--c-signal\)/)
})
test('오늘 화면은 시연 상수와 갓생 점수를 쓰지 않고, 기록은 useRecording에 연결한다', () => {
  const v = read('views/home/HomeView.vue')
  for (const s of ['CATEGORIES', 'WEEKDAYS', 'PLAN_ACTUAL', 'godlifeScore', 'sample-label']) assert.ok(!v.includes(s), s)
  assert.match(v, /useRecording\(\)/); assert.match(v, /<DayTimeline/); assert.match(v, /<QuickCapture /); assert.match(v, /route\.query\.record/)
})
test('플래너 일간도 같은 타임라인을 쓰고 ?date=·?recording=을 유지한다', () => {
  const p = read('views/planner/PlannerDailyView.vue'); assert.match(p, /<DayTimeline/); assert.match(p, /useDayData\(/); assert.match(p, /route\.query\.date/); assert.match(p, /route\.query\.recording/); assert.doesNotMatch(p, /function blockStyle/)
})
test('저장된 옛 위젯 id는 걸러진다', async () => {
  localStorage.setItem('timeflow.dashboard.v3', JSON.stringify([{ id: 'focusTime', visible: true }, { id: 'routine', visible: true }]))
  const { dashboardState } = await load('store/dashboard.js?t=' + Date.now()); assert.ok(!dashboardState.layout.some(w => w.id === 'focusTime')); assert.ok(dashboardState.layout.some(w => w.id === 'routine'))
})
```

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/today-view.test.mjs`
Expected: FAIL. `DayTimeline.vue`가 없고 HomeView에 `CATEGORIES`가 있다.

- [ ] **Step 3: 구현과 영향받는 테스트 정리**

구현 뒤에 다음 10개를 돌린다: `account-day-notice`, `admin-content`, `career-ledger`, `hide-scores`, `public-content`, `quick-input`, `selection-aria-pressed-filters`, `terms-help`, `writing-flows`, `reschedule`.
- 남긴 동작은 오늘 화면에서 계속 통과해야 한다. 계정 기준 오늘 안내, `career` 위젯, `QuickCapture`, 편집의 `aria-pressed`가 여기에 든다.
- 꼭 남길 것: `admin-content.test.mjs:45`가 요구하는 `features/content/publicContent.mjs` import, `public-content.test.mjs:38`이 요구하는 `<figure v-if="quote" class="today-quote">`(오늘의 문장, `v-html` 금지).
- 지운 위젯에 대한 검사만 테스트에서 뺀다(`hide-scores`의 HomeView 항목, `terms-help`의 갓생 점수 용어 등). 뺀 검사와 이유를 커밋 본문에 적는다.

- [ ] **Step 4: 통과 확인**

Run: `node --test tests/today-view.test.mjs tests/account-day-notice.test.mjs tests/admin-content.test.mjs tests/career-ledger.test.mjs tests/hide-scores.test.mjs tests/public-content.test.mjs tests/quick-input.test.mjs tests/selection-aria-pressed-filters.test.mjs tests/terms-help.test.mjs tests/writing-flows.test.mjs tests/reschedule.test.mjs tests/inline-style-budget.test.mjs`
Expected: PASS.

- [ ] **Step 5: 전체·빌드·브라우저**

시나리오 `today`(390·768·1440, light·dark, `--login`)에서 확인할 것:
- `/`에 타임라인, '계획'·'실제' 글자, 지금 선이 보인다.
- '지금부터 기록'을 누르면 `useRecording`이 시작되고 경과가 보인다. 다시 누르면 끝나고 실제 막대가 1개 늘어난다.
- `/?record=1`이면 기록 입력에 포커스가 있다.
- `/planner/daily?date=2026-12-17`은 그날을 보여 준다.
- `overflowX`가 0이다.

- [ ] **Step 6: 커밋**

```bash
git add frontend/src/features/planner/dayData.js frontend/src/features/planner/DayTimeline.vue frontend/tests/today-view.test.mjs frontend/src/views/home/HomeView.vue frontend/src/views/planner/PlannerDailyView.vue frontend/src/store/dashboard.js frontend/src/features/i18n/dictionary.mjs <Step 3에서 고친 테스트 경로들>
git commit -m "feat: 오늘 화면에 계획·실제 타임라인과 지금부터 기록을 합치고 시연 위젯을 걷어낸다"
```

---

### Task 7: 기록 > 할 일(5-2)

**Files:**
- Create:
  - `frontend/src/views/records/RecordsNav.vue`
  - `frontend/tests/tasks-list-detail.test.mjs`
- Modify:
  - `frontend/src/views/tasks/TaskListView.vue`
  - `frontend/src/views/tasks/TaskDetailView.vue`(`id` prop, `embedded` prop, `confirm()`을 `tbConfirm`으로)
  - `frontend/src/router/index.js`(`/tasks/:id` 컴포넌트를 `TaskListView`로)
  - `/routines`, `/memos`, `/diary`에 연결된 뷰 3개(router에서 이름을 확인한다. `RecordsNav`를 넣는다)
  - `docs/product/screen-catalog.md`(다시 만든다)

**Interfaces:**
- Consumes: `TbListRow`, `TbStateView`, `TbPageHeader`, `TbButton`, `TbSegmented`(link), `TbBadge`, `tbConfirm`, `taskStore`(계약은 그대로)
- Produces:
  - `RecordsNav.vue`: `TbSegmented mode="link" label="기록"`이고 항목은 할 일 `/tasks`, 루틴 `/routines`, 메모 `/memos`, 다이어리 `/diary`다.
  - `TaskDetailView` props: `id?: string`(없으면 `route.params.id`), `embedded = false`(true면 자기 `TbPageHeader`와 되돌아가기 링크를 그리지 않는다)
  - `TaskListView` 배치: `.tasks-layout`에 `:data-detail="!!route.params.id"`를 단다.
    - ≥840: 목록과 상세(`<TaskDetailView :id embedded>`)를 2열로 놓는다.
    - <840: `data-detail`이면 목록 열을 감추고 상세만 보인다. 이건 화면 이동 상태라서 C4의 숨김 금지에 걸리지 않는다. 되돌아가기 링크 `/tasks`가 있다.

- [ ] **Step 1: 실패하는 테스트 작성 (`tasks-list-detail.test.mjs`)**

```js
test('/tasks/:id는 목록 화면이 상세를 함께 그린다', async () => { const { routes } = await load('router/index.js'); const r = createRouter({ history: createMemoryHistory(), routes }).resolve('/tasks/7'); assert.match(r.matched.at(-1).components.default.__file, /TaskListView\.vue$/) })
test('행은 TbListRow 링크, 선택은 경로 id를 따른다, 첫 항목 고정 없음', () => {
  const v = read('views/tasks/TaskListView.vue')
  assert.match(v, /<TbListRow[^>]*:to="`\/tasks\/\$\{t\.id\}`"[^>]*:selected="String\(t\.id\) === String\(route\.params\.id\)"/); assert.doesNotMatch(v, /visible\.value\[0\]/)
  assert.match(v, /<TaskDetailView v-if="route\.params\.id" :id="String\(route\.params\.id\)" embedded/)
})
test('로딩·오류·빈 상태는 TbStateView, 시연 저장 안내는 유지', () => {
  const v = read('views/tasks/TaskListView.vue'); for (const s of ['state="loading"', 'state="error"', 'state="empty"']) assert.ok(v.includes(s), s); assert.match(v, /<StorageNote /)
})
test('삭제 확인은 tbConfirm(destructive)', () => { const d = read('views/tasks/TaskDetailView.vue'); assert.doesNotMatch(d, /window\.confirm/); assert.match(d, /tbConfirm\(\{[^}]*tone: 'destructive'/) })
test('기록 하위 내비게이션', async () => { const h = await render('views/records/RecordsNav.vue', {}, '/routines'); assert.match(h, /<nav aria-label="기록"/); assert.match(h, /href="\/routines"[^>]*aria-current="page"|aria-current="page"[^>]*href="\/routines"/) })
test('좁은 화면 상세 전환은 840 기준', () => assert.match(style('views/tasks/TaskListView.vue'), /@media\s*\(max-width:\s*839\.98px\)[^{]*\{[^}]*\[data-detail="true"\] \.tasks-list/))
```

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/tasks-list-detail.test.mjs`
Expected: FAIL. `/tasks/7`은 `TaskDetailView.vue`로 연결되고, `TbListRow`가 없다.

- [ ] **Step 3: 구현**

체크박스 토글(`taskStore.toggle`, `isPending`)은 `TbListRow`의 `leading` slot에 둔다. 필터 `ListFilterBar`, `PageActions`의 '+ 새 할 일', `?new=1` 열기는 유지한다.

- [ ] **Step 4: 통과 확인**

Run: `node --test tests/tasks-list-detail.test.mjs tests/critical-fixes.test.mjs tests/task-due-time.test.mjs tests/empty-states.test.mjs tests/writing-flows.test.mjs tests/i18n-dictionary.test.mjs && cd .. && python3 scripts/docs/build_screen_catalog.py && python3 scripts/docs/build_screen_catalog.py --check`
Expected: PASS. 마지막 명령은 `화면 목록·라우터·컴포넌트 경로 일치.`를 출력한다. `critical-fixes`의 C1 정규식은 `TbListRow`에 맞춰 같은 커밋에서 고친다.

- [ ] **Step 5: 전체·빌드·브라우저**

시나리오 `tasks`(390·1024·1440, `--login`)에서 확인할 것:
1. 1440 `/tasks`에서 키보드만으로 둘째 행에 가서 Enter를 누른다. URL이 `/tasks/<id>`이고 오른쪽 상세 제목이 그 할 일이다. 해당 행에 `aria-current="true"`가 있다.
2. 390에서는 같은 동작 뒤 상세만 보이고, '목록' 링크로 돌아간다.
3. 로딩·빈 상태를 확인한다. 검색어 `zzzz`를 넣으면 빈 상태 문구가 보인다.
4. 1024 `/routines`에서 `RecordsNav`의 '루틴'이 현재 항목이다.

- [ ] **Step 6: 커밋**

```bash
git add frontend/src/views/records/RecordsNav.vue frontend/tests/tasks-list-detail.test.mjs frontend/src/views/tasks/TaskListView.vue frontend/src/views/tasks/TaskDetailView.vue frontend/src/router/index.js frontend/tests/critical-fixes.test.mjs frontend/src/features/i18n/dictionary.mjs docs/product/screen-catalog.md <RecordsNav를 넣은 뷰 3개>
git commit -m "feat: 할 일을 목록·상세 2열과 경로 기반 선택으로 바꾸고 기록 하위 내비게이션을 더한다"
```

---

### Task 8: 환경설정(5-5)

**Files:**
- Create: `frontend/tests/settings-groups.test.mjs`
- Modify:
  - `frontend/src/views/settings/SettingsView.vue:40-90`
  - `frontend/src/views/settings/SettingsProfileView.vue:48`
  - `frontend/src/views/settings/SettingsSecurityView.vue:36,42,47`
  - `frontend/src/views/settings/SettingsCategoryView.vue:46`
  - `frontend/src/views/settings/SettingsThemeView.vue`(Tb 컴포넌트로)

**Interfaces:**
- Consumes: `visibleSettingsGroups`, `findSection`(T4a), `TbListRow`, `TbPageHeader`, `TbButton`, `TbSegmented`, `tbConfirm`(T5)
- Produces:
  - `SettingsView` 배치
    - `/settings`: 4묶음 목록을 `TbListRow`로 그린다. 묶음 이름은 `<h2>`다.
    - `/settings/:section`
      - ≥840: 왼쪽에 같은 목록(현재 항목 `selected`), 오른쪽에 구역이다.
      - <840: 구역만 보이고, 머리에 `RouterLink to="/settings"` '환경설정'을 둔다.
    - `<select>`는 지운다.
    - `billing`·`integrations`는 목록에 없다. URL로 열면 T4a의 숨김 안내와 같은 문구를 보인다(`findSection(id).hidden`).

- [ ] **Step 1: 실패하는 테스트 작성 (`settings-groups.test.mjs`)**

```js
test('설정 묶음 4개와 이름', async () => { const { visibleSettingsGroups } = await load('router/settingsSections.js'); assert.deepEqual(visibleSettingsGroups().map(g => g.label), ['계정', '화면과 테마', '알림과 연동', '데이터와 개인정보']) })
test('설정 내비게이션은 select 없이 TbListRow', () => { const v = read('views/settings/SettingsView.vue'); assert.doesNotMatch(v, /<select/); assert.match(v, /<TbListRow/); assert.match(v, /visibleSettingsGroups\(\)/) })
test('설정 안 confirm()은 tbConfirm(destructive)', () => {
  for (const f of ['SettingsProfileView', 'SettingsSecurityView', 'SettingsCategoryView']) { const s = read(`views/settings/${f}.vue`); assert.doesNotMatch(s, /window\.confirm/, f); assert.match(s, /await tbConfirm\(/, f) }
})
test('숨긴 설정 구역을 URL로 열면 안내', () => assert.match(read('views/settings/SettingsView.vue'), /section\.hidden[\s\S]*준비 중인 화면이에요/))
test('테마 설정은 TbSegmented 또는 카드 radiogroup, 적용·취소·기본값 복원 유지', () => { const t = read('views/settings/SettingsThemeView.vue'); for (const s of ['apply', 'cancel', 'restoreDefault']) assert.match(t, new RegExp(`function ${s}\\(`)); assert.match(t, /<TbButton[^>]*variant="primary"[^>]*@click="apply"/) })
```

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/settings-groups.test.mjs`
Expected: FAIL. `<select`가 있고 `window.confirm`이 있다.

- [ ] **Step 3: 구현**

`tbConfirm` 문구는 지금 `confirm()` 문장을 `title`로 옮기고, `confirmLabel`은 동작 이름이다('삭제하기', '연동 해제', '로그아웃', '지우기'). 계정 삭제·기기 로그아웃은 `tone: 'destructive'`다.

- [ ] **Step 4: 통과 확인**

Run: `node --test tests/settings-groups.test.mjs tests/nav-favorites.test.mjs tests/preference-migration.test.mjs tests/i18n-dictionary.test.mjs tests/support-tickets.test.mjs`
Expected: PASS.

- [ ] **Step 5: 전체·빌드·브라우저**

시나리오 `settings`(390·1024·1440, `--login`)에서 확인할 것:
1. 390 `/settings`에 4묶음 목록이 있다. '화면 테마'를 누르면 `/settings/theme`이 되고, '환경설정' 링크로 돌아간다.
2. 1440에서는 2열이다.
3. `/settings/billing`은 안내를 보인다.
4. 보안의 '모든 기기 로그아웃'을 누르면 `role="alertdialog"`가 열리고, 처음 포커스가 '취소'다. Esc를 누르면 닫히고 요청을 보내지 않는다(네트워크 기록으로 확인).
5. 테마를 다크로 바꾸고 적용한 뒤 새로고침해도 다크가 유지된다.

- [ ] **Step 6: 커밋**

```bash
git add frontend/tests/settings-groups.test.mjs frontend/src/views/settings/SettingsView.vue frontend/src/views/settings/SettingsProfileView.vue frontend/src/views/settings/SettingsSecurityView.vue frontend/src/views/settings/SettingsCategoryView.vue frontend/src/views/settings/SettingsThemeView.vue frontend/src/features/i18n/dictionary.mjs
git commit -m "feat: 환경설정을 4묶음 목록·2열로 바꾸고 확인 창을 tbConfirm으로 옮긴다"
```

---

### Task 9: 전역 정리

**Files:**
- Create: `frontend/tests/css-cleanup.test.mjs`
- Modify:
  - `frontend/src/styles.css`
  - `frontend/src/design-system/components.css`
  - `frontend/src/interaction.css`
  - `frontend/src/typography.css`
  - `--font-mono`를 쓰는 파일 약 14곳(`grep -rln -- '--font-mono' frontend/src`로 찾는다)
  - `frontend/src/views/more/MoreView.vue`(`TbListRow`로)
  - `frontend/src/design-system/tokens.css`(`--font-mono` 별칭 삭제)

**Interfaces:**
- Consumes: T3 토큰과 T5 컴포넌트
- Produces:
  - 버튼 클래스 `.primary`, `.button-secondary`, `.modal-secondary`, `.button-text`, `.review`는 `TbButton`의 변형 규칙과 같은 선언 블록을 선택자 목록으로 함께 쓴다. 따로 정의한 규칙은 0이다.
  - 옛 미디어 쿼리는 다음과 같이 바꾼다. 셸 밖 `styles.css`에 남는 폭은 이 두 값뿐이다.
    - `max-width:760px` → `max-width:839.98px`
    - `max-width:1150px` → `max-width:1199.98px`
  - 숫자 정렬은 `font-variant-numeric: tabular-nums`로 한다. `--font-mono`는 0곳이다.

- [ ] **Step 1: 실패하는 테스트 작성 (`css-cleanup.test.mjs`)**

```js
test('같은 미디어 안에서 같은 선택자·속성·값이 두 번 정의되지 않는다', () => {
  // styles.css·components.css·interaction.css·typography.css를 postcss로 읽어 `${media}|${selector}|${prop}|${value}` 키 중복을 모은다
  assert.deepEqual(duplicates, [])
})
test('셸 밖 미디어 쿼리 폭은 839.98·1199.98만', () => { const w = [...read('styles.css').matchAll(/max-width:\s*([\d.]+)px/g)].map(m => m[1]); assert.deepEqual([...new Set(w)].sort(), ['1199.98', '839.98']) })
test('--font-mono 없음, 숫자는 tabular-nums', () => { assert.equal(grepSrc(/--font-mono/).length, 0); assert.match(read('typography.css'), /:where\(time, \.num, \.num-cell\)\s*\{\s*font-variant-numeric:\s*tabular-nums/) })
test('버튼 변형은 한 곳', () => { const c = read('design-system/components.css'); assert.match(c, /\.primary,\s*\.tb-button\[data-variant="primary"\]/); assert.equal(grepSrc(/^\.primary\s*\{/m, ['styles.css', 'interaction.css']).length, 0) })
```

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/css-cleanup.test.mjs`
Expected: FAIL. 중복 목록이 비어 있지 않고 `760`이 남아 있다.

- [ ] **Step 3: 구현**

규칙을 지우거나 합칠 때마다 `responsive-layout`, `touch-targets-imp026`, `selection-state-q33`, `typography`, `design-tokens`, `portfolio-bundles`를 돌린다. 이 테스트가 미디어 블록 안 값을 확인하므로 같은 커밋에서 바뀐 폭 문자열(`760px` → `839.98px`)로 고친다. 검사 내용은 바꾸지 않는다.

- [ ] **Step 4: 통과 확인**

Run: `node --test --test-concurrency=1 tests/*.test.mjs`
Expected: 기준선 대비 새 실패 0. `inline-style-budget`의 `BUDGET`은 T1 값 이하다.

- [ ] **Step 5: 빌드·브라우저 (전 라우트)**

시나리오 `all-routes`를 돌린다(`--login`, light). 경로는 `docs/product/screen-catalog.md` 표의 경로에서 `:param`이 없는 것과, `/tasks/<첫 id>`, `/dday/<첫 id>`다. 폭은 390·768·1024·1440이다.
Expected: 모든 행이 `status 200`이고 `overflowX`는 false다. 넘침이 있는 경로는 고치고 다시 돌린다. 관리자 경로(`/admin*`)는 데모 계정 권한에 따라 접근 안내가 떠도 된다. 그 경우도 넘침은 0이어야 한다.

- [ ] **Step 6: 커밋**

```bash
git add frontend/tests/css-cleanup.test.mjs frontend/src/styles.css frontend/src/design-system/components.css frontend/src/interaction.css frontend/src/typography.css frontend/src/design-system/tokens.css frontend/src/views/more/MoreView.vue <--font-mono를 고친 파일들> <폭 문자열을 고친 테스트들>
git commit -m "refactor: 버튼 변형과 중복 CSS를 정리하고 미디어 쿼리 폭과 숫자 글꼴을 새 기준으로 맞춘다"
```

---

### Task 10: 6단계 플랫폼 일부

**Files:**
- Create:
  - `frontend/src/shell/platform.js`
  - `frontend/src/shell/backButton.js`
  - `frontend/tests/platform.test.mjs`
- Modify:
  - `frontend/capacitor.config.ts`
  - `frontend/android/app/src/main/res/values/strings.xml:3-4`
  - `frontend/ios/App/App/Info.plist:7-8,33-38`
  - `frontend/android/app/src/main/java/kr/timeflow/app/MainActivity.java`
  - `frontend/src/main.js`
  - `frontend/src/features/recording/useRecording.js`(기록 시작 햅틱)
  - `frontend/src/store/theme.js`(상태 표시줄)
  - `frontend/package.json`, `frontend/package-lock.json`

**Interfaces:**
- Consumes:
  - `closeTopOverlay()`(T4c)
  - `isDestinationRoot`(T4a)
  - `Capacitor`(`@capacitor/core`, 이미 의존성)
- Produces:
  - `platform.js`
    - `detectPlatform(cap = Capacitor, ua = navigator.userAgent): { platform: 'ios'|'android'|'web', shell: 'electron'|null }`
      - `platform`은 `cap.getPlatform()`이다.
      - `shell`은 `/Electron\//.test(ua)`이면 `'electron'`이다.
    - `applyPlatform(doc = document): void`. `data-platform`과(Electron이면) `data-shell`을 단다. `main.js`에서 `applyTheme()` 다음에 부른다.
    - `tapFeedback(): Promise<void>`. 네이티브이면 `@capacitor/haptics`를 동적 import해 `impact({ style: 'LIGHT' })`를 부른다. 웹에서는 아무것도 하지 않는다.
  - `backButton.js`
    - `decideBack({ overlayOpen: boolean, path: string, canGoBack: boolean }): 'close-overlay'|'back'|'to-today'|'exit'`. 순서는 PLATFORM 5-4다.
      1. 겹침이 열려 있으면 `close-overlay`
      2. 목적지 루트가 아니면 `back`
      3. 오늘이 아닌 목적지 루트이면 `to-today`
      4. `/`이면 `exit`
    - `installBackButton(router): Promise<void>`. 네이티브일 때만 `@capacitor/app`을 동적 import해 `backButton`을 듣는다. `exit`이면 `App.minimizeApp()`을 부른다.

- [ ] **Step 1: 플러그인 설치와 라이선스 확인**

Run: `cd frontend && npm install @capacitor/app@^7 @capacitor/keyboard@^7 @capacitor/status-bar@^7 @capacitor/haptics@^7 && for p in app keyboard status-bar haptics; do node -p "require('./node_modules/@capacitor/$p/package.json').license + ' ' + require('./node_modules/@capacitor/$p/package.json').version"; head -3 node_modules/@capacitor/$p/LICENSE; done`
Expected: 네 줄 모두 `MIT 7.x.x`이고, LICENSE 첫 줄이 MIT 문구다. 하나라도 MIT가 아니면 여기서 멈춘다. `package.json`과 lockfile을 되돌리고(`git checkout -- frontend/package.json frontend/package-lock.json`) 보고한다.

- [ ] **Step 2: 실패하는 테스트 작성 (`platform.test.mjs`)**

```js
test('앱 이름은 Timebar Diary, appId는 그대로', () => {
  const c = read('../capacitor.config.ts'); assert.match(c, /appName: 'Timebar Diary'/); assert.match(c, /appId: 'kr\.timeflow\.app'/)
  assert.match(read('../android/app/src/main/res/values/strings.xml'), /<string name="app_name">Timebar Diary<\/string>/)
  assert.match(read('../ios/App/App/Info.plist'), /<key>CFBundleDisplayName<\/key>\s*<string>Timebar Diary<\/string>/)
})
test('방향: iPhone 세로만, iPad 전 방향, Android 600dp 미만 세로 고정(D14)', () => {
  const plist = read('../ios/App/App/Info.plist'); const phone = plist.slice(plist.indexOf('<key>UISupportedInterfaceOrientations</key>'), plist.indexOf('<key>UISupportedInterfaceOrientations~ipad</key>'))
  assert.deepEqual(phone.match(/UIInterfaceOrientation\w+/g), ['UIInterfaceOrientationPortrait'])
  assert.equal((plist.slice(plist.indexOf('~ipad')).match(/UIInterfaceOrientation\w+/g) || []).length >= 4, true)
  assert.match(read('../android/app/src/main/java/kr/timeflow/app/MainActivity.java'), /smallestScreenWidthDp < 600[\s\S]*SCREEN_ORIENTATION_PORTRAIT/)
})
test('플랫폼 판별', () => {
  assert.deepEqual(detectPlatform({ getPlatform: () => 'ios' }, 'Mozilla'), { platform: 'ios', shell: null })
  assert.deepEqual(detectPlatform({ getPlatform: () => 'web' }, 'Mozilla Electron/41.0'), { platform: 'web', shell: 'electron' })
})
test('뒤로가기 순서(PLATFORM 5-4)', () => {
  assert.equal(decideBack({ overlayOpen: true, path: '/', canGoBack: true }), 'close-overlay')
  assert.equal(decideBack({ overlayOpen: false, path: '/tasks/3', canGoBack: true }), 'back')
  assert.equal(decideBack({ overlayOpen: false, path: '/tasks', canGoBack: true }), 'to-today')
  assert.equal(decideBack({ overlayOpen: false, path: '/', canGoBack: false }), 'exit')
})
test('플러그인은 네이티브에서만 동적 import(웹 번들 영향 없음)', () => {
  for (const f of ['shell/platform.js', 'shell/backButton.js']) { const s = read(f); assert.doesNotMatch(s, /^import .*@capacitor\/(app|haptics|keyboard|status-bar)/m, f); assert.match(s, /isNativePlatform\(\)/, f) }
})
```

- [ ] **Step 3: 실패 확인**

Run: `node --test tests/platform.test.mjs`
Expected: FAIL. `appName: 'Timeflow'`이고 `shell/platform.js`가 없다.

- [ ] **Step 4: 구현**
  - `capacitor.config.ts`
    - `appName: 'Timebar Diary'`
    - `plugins: { Keyboard: { resize: 'native' } }`(viewport의 `interactive-widget=resizes-content`와 같은 동작)
  - 앱 표시 이름
    - `strings.xml`의 `app_name`과 `title_activity_main`을 "Timebar Diary"로 바꾼다.
    - `Info.plist`의 `CFBundleDisplayName`도 "Timebar Diary"로 바꾼다.
    - `electron-builder.yml`의 `productName`은 바꾸지 않는다. 설치 경로가 바뀌기 때문이다. 남은 일로 보고한다.
  - `Info.plist` 33–38행에서 `LandscapeLeft`와 `LandscapeRight`를 지운다.
  - `MainActivity.java`: `onCreate(Bundle)`을 재정의한다. `super.onCreate` 다음에 `if (getResources().getConfiguration().smallestScreenWidthDp < 600) setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);`를 부른다.
  - `theme.js`의 `applyTheme`: 네이티브일 때만 `@capacitor/status-bar`를 동적 import한다. `effectiveTheme() === 'dark'`이면 `Style.Dark`, 아니면 `Style.Light`다.
  - `useRecording`: 기록 시작에 성공한 뒤 `tapFeedback()`을 부른다.
  - `main.js`: `applyPlatform()`과 `installBackButton(router)`를 부른다.

- [ ] **Step 5: 통과 확인**

Run: `node --test tests/platform.test.mjs tests/recording-shared.test.mjs tests/theme-modes.test.mjs && npm run build:web`
Expected: PASS이고 빌드 종료 코드는 0이다. `ls dist/assets | xargs -I{} grep -l "minimizeApp" dist/assets/{}`로 확인하면 플러그인 코드는 별도 청크에만 있다.

Run: `npx cap sync`
Expected: 종료 코드 0. CocoaPods나 Android SDK가 없어 실패하면 `NOT_RUN`으로 적고 이유를 남긴다.

Run: `cd android && ./gradlew :app:compileDebugJavaWithJavac`
Expected: `BUILD SUCCESSFUL`. SDK가 없으면 `NOT_RUN`이다.

- [ ] **Step 6: 커밋**

```bash
git add frontend/src/shell/platform.js frontend/src/shell/backButton.js frontend/tests/platform.test.mjs frontend/capacitor.config.ts frontend/android/app/src/main/res/values/strings.xml frontend/ios/App/App/Info.plist frontend/android/app/src/main/java/kr/timeflow/app/MainActivity.java frontend/src/main.js frontend/src/features/recording/useRecording.js frontend/src/store/theme.js frontend/package.json frontend/package-lock.json <cap sync가 바꾼 추적 파일들>
git commit -m "feat: 앱 이름·화면 방향·플랫폼 판별·안드로이드 뒤로가기·기록 햅틱을 더한다(D7·D12·D14)"
```

---

### Final: 검증·문서·PR

**Files:**
- Modify:
  - `README.md`(화면 구성 절: 목적지 5개, 테마 3모드, 로컬 시연 경계는 그대로)
  - `docs/releases/backlog.md`(2026-12-18 항목: 개편 3단계와 남은 일)
  - `docs/agent/records/2026-12-18-UI-전면개편-3단계-구현/{plan,checklist,context-notes,verification}.md`
  - `docs/product/screen-catalog.md`(`--check` 통과 확인)

- [ ] **Step 1: 전체 검증**

Run: `cd "/Users/swjeong/Desktop/000. project/vue-timeflow" && bash .claude/skills/timeflow-dev-cycle/scripts/verify.sh`
Expected: 표 6행(backend, frontend, build, contract, docs, agentkit)이 모두 PASS다. frontend가 REVIEW라면 T0 기준선에도 같은 실패가 있었을 때만 허용한다. 표를 `verification.md`에 붙인다.

Run: `python3 scripts/docs/build_screen_catalog.py --check`
Expected: `화면 목록·라우터·컴포넌트 경로 일치.`

- [ ] **Step 2: 브라우저 최종 확인**

Run: `node redesign-check.mjs --scenario all-routes --widths 320,390,768,1024,1440 --login` 그리고 `--theme dark`로 한 번 더 돌린다. 이어서 `critical`, `menu`, `overlay`, `recording`, `today`, `tasks`, `settings` 시나리오를 다시 돌린다.
Expected: 실패 0. 스크린숏 경로와 확인한 폭·상태를 `verification.md`에 적는다(AGENTS §6). 실제 기기(iOS 14 Safari, Android 뒤로가기)는 `NOT_RUN`으로 적는다.

- [ ] **Step 3: 문서**

`README.md`, `backlog.md`, 작업 기록 네 파일을 채운다. 남은 일로 다음을 적는다.
- `/events/dday` 보기 통합
- 기록 정지 되돌리기
- Electron `productName`
- `StatsBoardView` 갓생 점수 `78+scale`(가짜 값)
- 관리자 화면 개편(D15)
- `:has()` 선택자의 iOS 14 미지원(portfolio 대화상자 스타일)
- AndroidManifest `adjustResize`·`enableOnBackInvokedCallback`

Run: `python3 scripts/docs/verify_documentation.py && python3 -B scripts/verify_agent_kit.py`
Expected: 종료 코드 0.

- [ ] **Step 4: 커밋**

```bash
git add README.md docs/releases/backlog.md "docs/agent/records/2026-12-18-UI-전면개편-3단계-구현/plan.md" "docs/agent/records/2026-12-18-UI-전면개편-3단계-구현/checklist.md" "docs/agent/records/2026-12-18-UI-전면개편-3단계-구현/context-notes.md" "docs/agent/records/2026-12-18-UI-전면개편-3단계-구현/verification.md" docs/superpowers/plans/2026-12-18-ui-redesign-impl.md
git commit -m "docs: UI 개편 3단계 구현 기록과 README·백로그를 갱신한다"
```

- [ ] **Step 5: PR (사용자 확인 뒤)**

사용자가 push를 허락하면 다음 명령을 돌린다.

`git push -u origin feat/ui-redesign-impl && gh pr create --base main --title "feat: UI 전면 개편 3단계 구현" --body-file <본문>`

본문에는 태스크별 변경, 검증 표, NOT_RUN 항목, 남은 일을 넣는다. 끝에 `🤖 Generated with [Claude Code](https://claude.com/claude-code)`를 붙인다.
