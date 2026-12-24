# 휴대폰 앱 화면 결함 수정 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** iOS·Android 앱에서 파일·PDF 저장, 뒤로 가기, 키보드, 시스템 줄 겹침, 약관, 문서 높이의 결함을 고친다. 웹 동작은 그대로다.

**Architecture:** 앱인지는 `features/auth/session.js`의 `inApp` 하나로 가른다. 앱에서만 쓰는 플러그인은 `src/shell/` 아래의 작은 모듈이 감싸고, 화면은 플러그인을 직접 부르지 않는다. 네이티브 코드는 Android·iOS에 플러그인 하나씩(`PdfExport`)만 더한다.

**Tech Stack:** Vue 3, Vite 6, Capacitor 7.6.9(iOS 15.0+, Android minSdk 23·targetSdk 35), Java(Android), Swift(iOS), `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-25-app-shell-defects-design.md`

## Global Constraints

- 새 의존성은 `@capacitor/filesystem`, `@capacitor/share`, `@capacitor/app`, `@capacitor/keyboard`, `@capacitor/status-bar` 7.x 다섯 개뿐이다.
- 웹(390·1280)의 PDF·내려받기·약관·뒤로 가기 동작과 문구는 전과 같다.
- `build:pages`는 바꾸지 않는다. `desktop:build`가 만드는 `dist/index.html`은 전과 같이 `./assets/`를 쓴다. `electron/`과 `electron-builder.yml`은 고치지 않는다.
- 평문 허용(`android/app/src/debug/`), 서명 설정, `loggingBehavior: 'none'`, `allowBackup="false"`는 그대로 둔다.
- UI를 고치기 전에 루트 `DESIGN.md`를 처음부터 끝까지 읽는다. 색·간격은 토큰만 쓴다. 새 hex, radius, shadow를 넣지 않는다(네이티브 자원의 `--c-canvas` 값 #F7F7F6·#111211은 예외).
- 새 화면 문구는 `tr()`로 감싸고 `src/features/i18n/dictionary.mjs`에 영어를 넣는다. 넣는 자리는 파일 끝이 아니라 비슷한 문구 옆이다.
- 새 소스 파일의 첫 줄은 한 줄 한국어 설명 주석이다.
- `src/App.vue`는 다른 작업도 고친다. 이 작업의 변경은 import와 호출을 합쳐 두세 줄로 끝낸다.
- 고치지 않는 파일(다른 작업의 것): `views/events/EventListView.vue`, `views/tasks/TaskDetailView.vue`, `views/home/DdayDetailView.vue`, `views/memo/MemoInboxView.vue`, `views/settings/SettingsProfileView.vue`, `views/admin/AdminNoticesView.vue`, `views/admin/AdminContentView.vue`, `components/worklog/logEditor.mjs`, `features/auth/session.js`, `features/auth/logoutEverywhere.js`, `components/SaveStatus.vue`, `components/ConflictCompare.vue`, `backend/`.
- 예측형 뒤로 가기(`enableOnBackInvokedCallback`)는 켜지 않는다.

## Review Focus

1. 공유 창을 닫았거나 결과를 모르는데 "저장했어요"가 나온다 → Task 3의 `share cancelled`·`share unknown` 시험.
2. 작성 중인 창에서 뒤로 가기를 누르면 묻지 않고 입력이 사라진다 → Task 5의 `back asks before closing a dirty modal` 시험.
3. 앱 테마가 시스템과 다를 때(앱은 다크, 휴대폰은 라이트) 상태 표시줄 글자가 배경에 묻힌다 → Task 2의 `status bar follows the app theme` 시험과 기기 확인.
4. 이전 계정의 백업 파일이 캐시에 남는다 → Task 3의 `clears old exports` 시험.
5. 내보낸 PDF의 한글이 깨지거나 여러 쪽이 한 쪽으로 잘린다 → Task 4의 기기 확인(긴 경력 문서 2쪽 이상).

---

### Task 1: 두 기기의 고치기 전 상태와 빈 화면

**Files:**
- Modify: `frontend/vite.config.js`, `frontend/package.json`(`desktop:build`)
- Test: `frontend/tests/web-build-base.test.mjs`(새 파일)
- Modify: `docs/agent/records/2026-12-25-휴대폰-앱-화면-결함/context-notes.md`

**Interfaces:**
- Produces: `base: '/'`인 `build:web` 결과. 뒤의 과제는 이 결과를 `npx cap sync`로 앱에 넣는다. 고치기 전 사진 폴더(보고서에 경로를 적는다)를 뒤의 과제가 전후 비교에 쓴다.

- [ ] **Step 1: 고치기 전 상태를 두 기기에서 기록한다.** main 코드로 만든 debug 앱을 Android 에뮬레이터와 iOS 시뮬레이터에 넣고, 스펙 목표 1~8의 결함이 각각 iOS에도 있는지 본다. 항목마다 Android·iOS를 `있음 / 없음 / 확인 못 함`으로 표에 적고 사진 이름을 단다.
- [ ] **Step 2: 실패하는 시험을 쓴다.**
  - `web build opens nested addresses`: `vite.config.js`를 production으로 풀었을 때 `base === '/'`.
  - `desktop build keeps relative assets`: `package.json`의 `scripts['desktop:build']`에 `--base=./`가 있고 `electron-builder`로 끝난다.
  - `pages build still passes its own base`: `scripts/build-pages.mjs`가 `'--base', settings.base`를 넘긴다.
- [ ] **Step 3: 실패를 확인한다.** `node --test tests/web-build-base.test.mjs` → 앞의 두 시험 FAIL.
- [ ] **Step 4: 고친다.** `base: '/'`. `"desktop:build": "vite build --base=./ && electron-builder"`.
- [ ] **Step 5: 확인한다.** 시험 PASS. `build:web` 결과를 없는 주소에 `index.html`로 답하는 서버로 열어 네 주소의 `#app` 글자 수가 0보다 크다. `vite build --base=./`의 `dist/index.html`이 `./assets/`를 쓴다. 두 앱에서 `/auth/login`을 전체 새로 고침해도 화면이 나온다.
- [ ] **Step 6: Commit** `fix: 웹 빌드와 앱에서 하위 주소를 새로 고쳐도 빈 화면이 되지 않게 한다`

### Task 2: 시스템 줄, 키보드, 화면 방향

**Files:**
- Modify: `frontend/package.json`·`package-lock.json`(플러그인 5개), `frontend/capacitor.config.ts`, `frontend/android/app/src/main/AndroidManifest.xml`, `.../res/values/styles.xml`, 새 `.../res/values-night/`, `.../java/kr/timeflow/app/MainActivity.java`, `frontend/ios/App/App/Info.plist`, `frontend/ios/App/Podfile.lock`
- Create: `frontend/src/shell/nativeShell.js`
- Modify: `frontend/src/main.js`(한 줄), `frontend/src/design-system/layout.css`(탭 숨김)
- Test: `frontend/tests/native-shell.test.mjs`(새 파일)

**Interfaces:**
- Consumes: `inApp`(`features/auth/session.js`), 화면 테마(`store/theme`).
- Produces: `installNativeShell({ plugins?, doc?, theme? }): void` — 앱에서만 일한다. 키보드가 열리면 `document.documentElement.dataset.keyboard = 'open'`, 닫히면 지운다. 앱 테마가 바뀔 때마다 상태 표시줄 글자색을 맞춘다.

- [ ] **Step 1: 플러그인 5개를 설치한다.** 설치 뒤 `node_modules/@capacitor/*/package.json`의 `license`가 모두 `MIT`인지 확인해 보고서에 적는다. `npx cap sync` 뒤 두 앱이 빌드되는지 본다.
- [ ] **Step 2: 실패하는 시험을 쓴다.**
  - `web does nothing`: `inApp`이 아니면 플러그인을 하나도 부르지 않는다.
  - `keyboard hides the tab bar`: `keyboardWillShow` 뒤 `dataset.keyboard === 'open'`, `keyboardWillHide` 뒤 `undefined`.
  - `keyboard keeps the focused field visible`: 열린 뒤 `activeElement.scrollIntoView`가 `{ block: 'nearest' }`로 불린다.
  - `status bar follows the app theme`: 라이트·고대비는 어두운 글자(`Style.Light`), 다크는 밝은 글자(`Style.Dark`). 테마를 바꾸면 다시 부른다.
  - `phones stay portrait, tablets rotate`: `Info.plist`의 iPhone 방향은 세로 하나, iPad는 네 방향. `MainActivity`가 `smallestScreenWidthDp < 600`으로 가른다.
  - `release keeps cleartext off`: `src/main` 매니페스트에 `usesCleartextTraffic`·`networkSecurityConfig`가 없다.
- [ ] **Step 3: 실패를 확인한다.**
- [ ] **Step 4: 시스템 줄부터 고친다.** `android.adjustMarginsForEdgeToEdge: 'auto'`를 기기에서 시험한다. 되면 그대로 쓰고, 안 되면 inset을 CSS 변수로 넣고 이유를 적는다. 창 배경은 `--c-canvas`(라이트 #F7F7F6, 다크 #111211)이고, 앱 테마가 시스템과 달라도 표시줄 자리의 배경과 글자가 함께 맞아야 한다.
- [ ] **Step 5: 키보드를 고친다.** `windowSoftInputMode="adjustResize"`. 여백 처리와 함께 WebView 높이가 키보드만큼 줄지 않으면 `@capacitor/keyboard`의 설정이나 `visualViewport`로 맞추고 이유를 적는다. 대상: 채팅 입력칸, 새 창의 취소·저장, 가입·로그인의 비밀번호 칸, 활동 기록의 성과 칸, 머니로그의 금액 칸.
- [ ] **Step 6: 방향을 고친다.** D14.
- [ ] **Step 7: 두 기기에서 확인한다.** 시스템 줄, 로그인 화면을 내렸을 때의 로고, 키보드 다섯 자리, 회전(휴대폰은 세로 유지), 앱 다크 + 시스템 라이트, 앱 라이트 + 시스템 다크. 전후 사진.
- [ ] **Step 8: Commit** `fix: 앱에서 시스템 줄과 키보드가 화면을 가리지 않게 하고 휴대폰은 세로로 고정한다`

### Task 3: 파일 저장

**Files:**
- Modify: `frontend/src/features/attachments/saveBlob.mjs`, `frontend/src/store/docExport.js`(`exportWord`), `views/share/SharePreviewView.vue`, `views/settings/SettingsDataView.vue`, `views/share/SharedFilesView.vue`, `views/admin/AdminAuditView.vue`, `views/focus/FocusView.vue`, `views/focus/CoFocusView.vue`, `features/career/portfolioAttachmentActions.mjs`, `components/PortfolioAttachmentPanel.vue`, `views/share/PublicPortfolioView.vue`, `views/work/CareerDocsView.vue`, `views/work/WorkHistoryView.vue`, `src/main.js` 또는 `shell/nativeShell.js`(켤 때 임시 파일 지우기), `ios/App/App/Info.plist`
- Test: `frontend/tests/save-blob.test.mjs`(있으면 더하고, 없으면 새 파일)와 각 화면의 기존 시험

**Interfaces:**
- Produces:
  - `saveBlob(blob, name, env = globalThis): Promise<{ status: 'downloaded' | 'shared' | 'cancelled' | 'unknown' }>` — 웹은 링크 클릭까지 동기로 하고 `downloaded`. 만들거나 열지 못하면 던진다.
  - `shareFile(uri, name): Promise<{ status: 'shared' | 'cancelled' | 'unknown' }>` — 이미 있는 파일의 공유. Task 4가 쓴다.
  - `savedText(result, webText): string` — 결과를 스펙의 "안내 문구" 표대로 바꾼다. `downloaded`면 `webText`를 그대로 돌려준다.
  - `clearExports(): Promise<void>` — 캐시의 `exports/`를 비운다.
- `exportWord(...)`는 `Promise<{ ok: true, status } | { ok: false, reason }>`가 된다.

- [ ] **Step 1: 실패하는 시험을 쓴다.**
  - `web clicks the link before any await`: 웹에서는 `saveBlob`을 부른 바로 그 순간(동기)에 링크가 눌린다. 브라우저의 사용자 동작 제한 때문이다.
  - `app writes to the cache and opens the share sheet`: `Filesystem.writeFile`이 `Directory.Cache`의 `exports/<이름>`에, `Share.share`가 그 `uri`로 불린다. 링크는 만들지 않는다.
  - `share cancelled`: 공유가 취소로 거절되면 `{ status: 'cancelled' }`이고 `savedText`는 `공유 창을 닫아서 저장하지 않았어요.`
  - `share unknown`: 플랫폼이 취소를 알려 주지 않는 경우 `unknown`이고 "저장했어요"·"내려받았어요"가 들어 있지 않다.
  - `write failure throws`: 쓰기가 실패하면 던지고 공유 창을 열지 않는다.
  - `clears old exports`: 쓰기 전에 `exports/`를 비우고, 없어서 나는 오류는 무시한다.
  - `safe file names`: `a/b:c*.pdf` → `a_b_c_.pdf`.
  - `large files are written in pieces`: 3MiB보다 크면 나눠 쓰고, 이어 붙인 base64가 원본과 같다.
  - `no other download code is left`: `src/` 아래에서 `.download =`와 `:download=`는 `saveBlob.mjs`에만 있다.
- [ ] **Step 2: 실패를 확인한다.**
- [ ] **Step 3: `saveBlob.mjs`를 만들고 여덟 곳을 바꾼다.** 화면의 성공 문구는 모두 `savedText(result, 지금 문구)`를 거친다. 실패는 각 화면의 지금 실패 자리에 보인다. 열람 기록(`logAccess`)과 업무 이력의 `saveRecord()`는 `cancelled`면 남기지 않는다.
- [ ] **Step 4: `NSPhotoLibraryAddUsageDescription`을 넣는다.** 문구: `공유 이미지를 사진 앱에 저장할 때 사용해요.`
- [ ] **Step 5: 두 기기에서 확인한다.** 이미지, JSON 백업, 공유 첨부 받기, Word, 포트폴리오 첨부. 공유 창에서 파일 앱(Android는 Files 또는 Drive가 없으면 나오는 대상)에 저장해 크기를 원본과 견주고, 창을 닫았을 때의 문구를 본다. iOS는 `이미지 저장`까지 누른다. 녹화본은 앱에서 나타날 수 있는지 먼저 보고, 없으면 N/A.
- [ ] **Step 6: 웹 확인.** 390·1280에서 같은 다섯 가지가 전과 같은 이름으로 내려받아진다.
- [ ] **Step 7: Commit** `fix: 앱에서 파일을 공유 창으로 내보내고 저장하지 않았으면 저장했다고 하지 않는다`

### Task 4: PDF

**Files:**
- Create: `frontend/android/app/src/main/java/kr/timeflow/app/PdfExportPlugin.java`, `frontend/ios/App/App/PdfExportPlugin.swift`(Xcode 프로젝트에 등록)
- Modify: `MainActivity.java`(플러그인 등록), iOS 등록 자리(`Main.storyboard`의 뷰 컨트롤러 클래스), `frontend/src/store/docExport.js`(`exportPdf`), `CareerDocsView.vue`, `WorkHistoryView.vue`
- Test: `frontend/tests/doc-export.test.mjs`(있으면 더한다)

**Interfaces:**
- Consumes: Task 3의 `shareFile`, `savedText`.
- Produces: 네이티브 플러그인 `PdfExport.export({ html, name })`. Android는 인쇄 화면을 열고 `{ status: 'unknown' }`. iOS는 캐시에 PDF를 만들어 `{ uri }`. `exportPdf(...)`는 `Promise<{ ok: true, status } | { ok: false, reason }>`이고, 웹에서는 `window.open`을 첫 `await` 전에 부른다.

- [ ] **Step 1: Capacitor 7 공식 문서(Custom Native Android Code, Custom Native iOS Code)로 앱 안 플러그인 등록 방법을 확인한다.** 기억으로 쓰지 않는다. 등록만 한 빈 플러그인이 두 앱에서 불리는지 먼저 본다.
- [ ] **Step 2: 실패하는 시험을 쓴다.**
  - `web opens the print window synchronously`: 지금과 같은 `window.open('', '_blank', 'width=900,height=1000')`이 동기로 불린다.
  - `web keeps the popup message`: 막히면 `팝업이 차단됐어요. 팝업 허용 후 다시 시도해주세요.`
  - `app never opens a window`: 앱에서는 `window.open`을 부르지 않는다.
  - `ios shares the made file`: `{ uri }`가 오면 `shareFile(uri, '<제목>.pdf')`.
  - `android print result is unknown`: 문구에 "내보냈어요"가 없다.
- [ ] **Step 3: 실패를 확인하고 구현한다.** 용지 A4, 여백은 문서의 `@page { margin: 18mm }`와 같게 보인다. Android는 `WebSettings.setJavaScriptEnabled(false)`, 파일·콘텐츠 접근과 네트워크 이미지 끄기, 인쇄가 끝날 때까지 WebView를 잡아 둔다. iOS도 JavaScript를 끈다.
- [ ] **Step 4: 두 기기에서 확인한다.** 경력 PDF(2쪽 이상)와 업무 이력 PDF. Android는 `PDF로 저장`까지 해서 파일을 꺼내 쪽수와 한글을 본다. iOS는 파일 앱에 저장해 같은 것을 본다. 끝난 뒤 앱 화면과 로그인이 그대로인지 본다.
- [ ] **Step 5: 웹 확인.** 390·1280에서 인쇄 창이 전처럼 뜬다.
- [ ] **Step 6: Commit** `fix: 앱에서 PDF를 저장해도 화면을 잃지 않게 한다`

### Task 5: 뒤로 가기와 가입 약관

**Files:**
- Create: `frontend/src/shell/backButton.js`
- Modify: `frontend/src/App.vue`(두세 줄), `frontend/src/composables/useOverlayFocus.js`(주석), 겹침 목록에 없는 메뉴·팝오버·사이드 패널이 있으면 그 컴포넌트, `frontend/src/features/auth/views/SignupView.vue`, `frontend/src/views/legal/LegalViewerView.vue`(내용을 나눠 쓰는 데 필요한 만큼)
- Test: `frontend/tests/back-button.test.mjs`(새 파일), 가입 화면의 기존 시험

**Interfaces:**
- Consumes: `closeTopOverlay()`, `DESTINATIONS`, `activeDestination(path, …)`, `isDestinationRoot(path)`.
- Produces: `handleBack({ path, canGoBack, closeOverlay, back, go, minimize }): 'overlay' | 'back' | 'root' | 'today' | 'minimized'`, `installBackButton(router): () => void`(앱에서만 등록하고, 돌려준 함수가 푼다).

- [ ] **Step 1: 실패하는 시험을 쓴다.**
  - `overlay first`: 겹침이 있으면 그것만 닫고 경로는 그대로다.
  - `back asks before closing a dirty modal`: 작성 중인 `TbModal`이면 버릴지 묻는 창이 뜨고, 모달과 입력은 남는다. 한 번 더 누르면 묻는 창만 닫힌다.
  - `locked modal stays`: 저장 중이면 닫히지 않고 앱도 내려가지 않는다.
  - `detail goes one step back`: `/tasks/3`에서 기록이 있으면 `back`.
  - `detail opened directly goes to its tab`: `/tasks/3`에서 기록이 없으면 `/tasks`.
  - `other tab root goes to today`: `/planner` → `/`.
  - `today minimizes`: `/` → `minimizeApp`, 종료 확인 창 없음.
  - `login goes back or to today`: `/auth/login`에서 기록이 없으면 `/`.
  - `web registers nothing`.
  - `app opens terms over the form`: 앱의 가입에서 `약관 전문 보기`가 링크가 아니라 단추이고, 누르면 창이 열리고, 닫으면 입력한 이메일·비밀번호·동의가 그대로다.
  - `web keeps the new tab link`: 웹에서는 지금의 `target="_blank"` 링크와 문구가 같다.
- [ ] **Step 2: 실패를 확인하고 구현한다.** `closeTopOverlay`를 거치지 않는 메뉴·팝오버·사이드 패널을 찾아 `registerOverlay`에 올린다. 앱에서 보이는 약관 단추의 문구는 `약관 전문 보기`다.
- [ ] **Step 3: 두 기기에서 확인한다.** Android 뒤로 가기: 새 할 일 창(빈 것·작성 중), 통합 검색, 더보기 메뉴, 사이드 패널, 할 일 상세, 플래너, 오늘, 로그인. 내려간 앱을 다시 열면 화면과 로그인이 그대로다. 약관은 두 기기 모두.
- [ ] **Step 4: 웹 확인.** 390·1280에서 브라우저 뒤로 가기와 약관 새 창이 전과 같다.
- [ ] **Step 5: Commit** `fix: 앱의 뒤로 가기가 열린 창과 앞 화면부터 닫게 하고 가입 중 약관을 창으로 연다`

### Task 6: 문서 높이와 가로 밀림

**Files:**
- Modify: 원인에 따라 `frontend/src/design-system/layout.css`, `components.css`, `styles.css`, 해당 화면
- Test: `frontend/tests/` 아래 새 시험 하나와, 브라우저로 재는 스크립트(저장소 밖)

- [ ] **Step 1: 원인을 잰다.** 390 폭에서 환경 설정·약관·경력·업무일지의 `document.scrollingElement.scrollHeight - innerHeight`와, 문서를 늘리는 요소를 찾는다. 플래너·일정·루틴·업무 위키·내 글·머니로그·캔버스·공유 첨부·할 일·알림·메모의 `scrollWidth - clientWidth`와 넘치는 요소를 찾는다. 추측으로 고치지 않는다.
- [ ] **Step 2: 원인을 붙잡는 시험을 쓰고 실패를 확인한다.** 예: `.sr-only`가 원인이면 스크롤하는 본문이 위치 기준(`position: relative`)인지.
- [ ] **Step 3: 공용 자리에서 한 번에 고친다.** 화면마다 `overflow-x: hidden`으로 가리지 않는다.
- [ ] **Step 4: 근무 기록의 `처리할 것만` 체크 테두리를 고친다.**
- [ ] **Step 5: 확인한다.** 위 화면 전부에서 두 값이 0(소수점 오차 1px까지)이다. 웹 320·390·768·1280과 두 앱. 화면 읽기용 글자가 여전히 접근성 트리에 있다.
- [ ] **Step 6: Commit** `fix: 화면이 아래와 옆으로 밀리지 않게 하고 근무 기록의 체크 테두리를 고친다`

### Task 7: 마지막 확인과 기록

**Files:**
- Modify: `MOBILE_DEVELOPMENT.md`, `docs/dev-docs/07-테스트-시나리오-및-결과서.md`(RUN-339), `docs/design/12-decisions-and-open-issues.md`(DEC-171~173), `docs/dev-docs/10-개발-우선순위-통합표.md`, `docs/dev-docs/README.md`, `docs/releases/backlog.md`(IMP-074 갱신, IMP-075 새 항목), 작업 기록 4개

- [ ] **Step 1:** 마지막 코드로 두 앱을 다시 만들어 스펙의 목표 1~8을 한 번씩 더 확인하고 전후 사진을 `~/Movies/timebar-diary/timebar-app-shell-20261225/`에 둔다.
- [ ] **Step 2:** 서명 없는 release 빌드(Android `assembleRelease`, iOS `Release` 구성 `CODE_SIGNING_ALLOWED=NO`)가 종료 0이고, 병합 매니페스트에 평문 허용이 없다.
- [ ] **Step 3:** 기록을 쓴다. 웹·iOS·Android 결과를 따로 적고, 실행하지 않은 것은 `NOT_RUN`이다. 배포 이미지는 `.gitlab/ci/linux.yml`이 `--base=/`로 만들어 원래 비지 않았다는 것도 적는다.
- [ ] **Step 4:** `python3 scripts/docs/verify_documentation.py`, `python3 -B scripts/verify_agent_kit.py` 둘 다 종료 0.
- [ ] **Step 5: Commit** `docs: 휴대폰 앱 화면 결함 수정의 결과와 결정을 기록한다(RUN-339)`
