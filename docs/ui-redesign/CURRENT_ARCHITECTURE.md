# 현재 아키텍처 (UI 전면 개편 1단계 조사)

작성일 2026-12-18. 수정일 2026-12-27(버전 표만 지금 값으로 바꿈).

상태: 1단계 조사 결과(코드 변경 없음). 채택된 설계가 아니다. 브랜치 `docs/ui-redesign-audit` 기준.

함께 읽을 문서는 [UI 감사](UI_AUDIT.md), [화면 목록](SCREEN_INVENTORY.md), [개편 요구사항](REDESIGN_REQUIREMENTS.md)이다.

## 목차

- [근거와 확인 방법](#근거와-확인-방법)
- [1. 판정 요약](#1-판정-요약)
- [2. 저장소 구조](#2-저장소-구조)
- [3. 기술 스택](#3-기술-스택)
- [4. 웹·모바일·데스크톱 포장 구조](#4-웹모바일데스크톱-포장-구조)
- [5. 컴포넌트 구조](#5-컴포넌트-구조)
- [6. 스타일·토큰·테마](#6-스타일토큰테마)
- [7. 상태 관리와 저장 방식 분기](#7-상태-관리와-저장-방식-분기)
- [8. API와 인증](#8-api와-인증)
- [9. 라우팅](#9-라우팅)
- [10. 다국어 처리](#10-다국어-처리)
- [11. 빌드와 테스트](#11-빌드와-테스트)
- [12. 개편 때 위험이 되는 구조](#12-개편-때-위험이-되는-구조)

## 근거와 확인 방법

| 구분 | 내용 | 결과 |
| --- | --- | --- |
| 소스 정독·grep 집계 | `frontend/src`, `frontend/{android,ios,electron}`, `backend/build.gradle`, `application.yml`, 라우터, CSS 5개 | 확인한 사실 |
| 빌드 산출물 크기 | 기존 `frontend/dist`(git 무시, 2026-12-18 생성) 파일 크기 측정 | 확인한 사실 |
| 브라우저 | 로그아웃 시연 상태, Vite 개발 서버, headless Chrome 1440·1024·768·390px(캡처는 저장소 밖, 미보관) | 확인한 사실 |
| 로그인 데이터 화면, 실기기·시뮬레이터, Capacitor·Electron 실행, 네이티브 빌드 | 실행하지 않음 | NOT_RUN |

표기는 **사실**(소스·설정에서 확인), **추정**(실행으로 확인하지 않은 해석), **제안**(개편 방향)으로 나눈다. 수치는 아래 grep 기준이다. 예를 들어 인라인 스타일은 `style="`(바인딩 `:style` 제외)를 센 값이다.

## 1. 판정 요약

- **웹과 모바일 앱은 별도 프로젝트가 아니다(사실).** 웹, iOS, Android, Windows·macOS·Linux 데스크톱은 모두 `frontend/src`의 Vue 3 SPA 하나를 `npm run build:web`(데스크톱은 `vite build --mode desktop`)으로 만든 `dist`를 감싼다. `mobile:sync`는 `build:web && cap sync`, `desktop:build`는 `vite build --mode desktop && electron-builder`다(`frontend/package.json`, 2026-12-25부터).
- **React Native·Flutter는 쓰지 않는다(사실).** 저장소에 `pubspec.yaml`, `.dart`, `react-native` 의존성이 없다. 모바일은 Capacitor 8 WebView 래퍼, 데스크톱은 Electron 45 래퍼다.
- **"모바일 앱 화면"은 반응형 웹 화면 그 자체다(사실).** 네이티브로 그린 화면은 없다. 2026-12-25부터 앱에서만 도는 코드가 있다(07 RUN-339): 뒤로 가기, 키보드, 상태 표시줄, 파일 저장, PDF, 로그인 보관. Capacitor 플러그인은 6개이고 앱인지는 `features/auth/session.js`의 `inApp`으로 가른다. 데스크톱인지는 같은 파일의 `onDesktop`(`window.timeflowDesktop` 또는 `timebar:` 주소)으로 가른다.
- **사용자 UI와 관리자 UI는 같은 번들의 두 셸이다(사실).** `RootApp.vue`가 `route.meta.admin`이면 `AdminApp.vue`, 아니면 `App.vue`를 렌더한다.

## 2. 저장소 구조

모노레포 하나다. 개편과 관련된 경로만 적는다.

| 경로 | 역할 | 개편 관련성 |
| --- | --- | --- |
| `frontend/src` | Vue SPA 전체(사용자·관리자) | 개편 대상 본체 |
| `frontend/android`, `frontend/ios/App` | Capacitor 템플릿 프로젝트. 2026-09-26 커밋 1회 후 변경 없음 | 플랫폼 보강 대상 |
| `frontend/electron` | `main.cjs`, `preload.cjs`, `login.cjs`(설정은 `frontend/electron-builder.yml`) | 데스크톱 보강 대상 |
| `frontend/dev-preview` | 개발 서버 전용 `/__preview` 기기 폭 미리보기(320·360·390·430·768) | 개편 검증 도구로 재사용 가능 |
| `frontend/mock-demo` | 독립 정적 시연 페이지 | 개편 범위 밖 |
| `frontend/tests` | `node --test` 정적 검사 95개 | 개편 안전망(약함) |
| `backend` | Spring Boot API | 개편에서 바꾸지 않음 |
| `DESIGN.md` | 목표 디자인 계약(785줄) | 개편 기준 문서 |
| `docs/design`, `docs/product` | 메뉴 IA 제안, UI 가이드, 화면 명세·경로 목록 | 대조 대상 |

## 3. 기술 스택

### 프런트엔드 (사실, `frontend/package.json`과 lockfile)

| 패키지 | 선언 | lockfile 해석 |
| --- | --- | --- |
| vue | ^3.5.48 | 3.5.48 |
| vue-router | ^4.6.4 | 4.6.4 |
| vite | ^6.4.6 | 6.4.6 |
| @vitejs/plugin-vue | ^5.2.1 | 5.2.4 |
| @capacitor/core·cli·android·ios | ^8.7.2 | 8.7.2 |
| electron (dev) | ^45.8.2 | 45.8.2 |
| electron-builder (dev) | ^26.18.0 | 26.18.0 |
| typescript (dev) | ^5.9.2 | 5.9.3, `capacitor.config.ts` 전용 |

- 언어는 JavaScript SFC다. TypeScript 앱 코드는 없다.
- 없는 것은 상태관리 라이브러리(Pinia·Vuex), UI 컴포넌트 라이브러리, CSS 프레임워크(Tailwind·SCSS), 아이콘 패키지, i18n 라이브러리, 린터, 컴포넌트·E2E 테스트 도구(vitest·Playwright)다.
- 런타임 요구는 Node >=22.12, npm >=10이다.

### 백엔드 (사실, `backend/build.gradle`)

- Java 17, Spring Boot 4.2.1, Spring Security(Stateless JWT), JPA·Querydsl 7.9(OpenFeign)·JDBC, Flyway, springdoc-openapi 3.3.1, MySQL 8.4·Redis 7.4(격리 Compose), 테스트 H2.
- 컨트롤러 44개, 도메인 패키지는 auth·task·records·planner·chat·routine·contract·event·career·social·work·integration 등이다.
- 개편은 화면 계층만 다루며 백엔드를 바꾸지 않는다([요구사항 5절](REDESIGN_REQUIREMENTS.md#5-기술적-제약사항)).

## 4. 웹·모바일·데스크톱 포장 구조

| 항목 | 웹 | iOS (Capacitor) | Android (Capacitor) | 데스크톱 (Electron) |
| --- | --- | --- | --- | --- |
| UI 코드 | `frontend/src` | 같은 `dist` | 같은 `dist` | 같은 `dist` |
| 식별자 | 제품명 Timebar Diary | `kr.timeflow.app`, 표시명 `Timeflow` | `kr.timeflow.app`, minSdk 24·target 36 | `kr.timeflow.desktop`, `Timebar Diary` |
| 기기 범위 | 320px 이상 목표 | iPhone+iPad(`TARGETED_DEVICE_FAMILY "1,2"`), iOS 14 이상, 전 방향 허용 | 모든 방향, `resizeableActivity` 기본값 | 창 1440×960, 최소 1024×700 |
| 플러그인·권한 | 해당 없음 | Capacitor·CapacitorCordova와 플러그인 pod 6개, 권한 설명 키는 `NSPhotoLibraryAddUsageDescription` 하나(2026-12-25, 07 RUN-339) | 권한 `INTERNET`만, 딥링크 없음 | preload가 `timeflowDesktop`만 노출(로그인 값·저장 결과) |
| 라우터 모드 | 개발·Pages는 상황별(`VITE_ROUTER_MODE`) | 기본 history(해시 지정 없음) | 기본 history | 기본 history + `timebar://app`(`protocol.handle`) |
| API 주소 | `VITE_API_BASE_URL` 또는 상대 `/api` | 주입 없음, 상대 `/api` | 주입 없음, 상대 `/api` | 빌드 때 주입(기본 `http://localhost:8080`), CSP로 그 서버만 |

- **추정 위험(NOT_RUN).** 네이티브 번들은 API 주소가 주입되지 않아 상대 `/api`가 앱 자체 출처(`https://localhost`, `capacitor://localhost`)로 향한다(`features/auth/apiEndpoint.mjs`). 로그인·서버 저장이 동작하지 않을 가능성이 높다.
- 사실(2026-12-25): Electron은 `file://`의 `loadFile` 대신 `timebar://app`에서 `dist`를 준다. history 라우터(`router/index.js`)는 그대로다. 하위 경로 새로고침에서 자원 경로가 깨지던 것은 `base`를 `/`로 바꿔 웹 빌드와 휴대폰 앱에서 고쳤고(07 RUN-339), 데스크톱 빌드도 같은 `base`를 쓴다. macOS 포장본의 첫 화면·로그인·하위 화면 새로 고침은 PASS(작업 1 뒤, IMP-077), Windows·Linux는 NOT_RUN이다.
- 사실: CI(`.gitlab-ci.yml`)에는 Pages와 선택적 Linux 컨테이너 잡만 있고 Android·iOS·Electron 빌드 잡이 없다.

## 5. 컴포넌트 구조

### 수량 (사실)

| 구분 | 수 | 비고 |
| --- | ---: | --- |
| `.vue` 전체 | 182 | views 101, components 69, features 9, 셸 3(`App`·`RootApp`·`AdminApp`) |
| `<button>` | 795 | Button 컴포넌트 없음. 전역 클래스(`primary`, `button-secondary`, `review` 등)로만 규칙화 |
| `<input>` | 299 | Input·Field·Select 컴포넌트 없음 |
| `src/design-system/` | CSS 2개 | `tokens.css`(116줄), `components.css`(244줄). 컴포넌트 라이브러리가 아니라 클래스 규약 |

### 공통과 화면 컴포넌트의 분리 상태 (사실)

- `src/components`는 평면 구조에 UI 프리미티브와 도메인 패널이 섞여 있다.
  - 프리미티브·패턴은 `Modal`, `SidePanel`, `SubPageHeader`, `PageActions`, `ListFilterBar`, `ListLoadState`, `SaveStatus`, `StorageNote`, `NoticeBanner`, `HelpPopover`, `TermHint`, `icons/AppIcon`, `brand/BrandMark`다.
  - 도메인 패널은 `CareerHistoryPanel`, `Portfolio*Panel`, `DocumentVersion*`, `ResumePreview`, `ProjectReportPanel`, `PostComposer`, `QuickCapture` 등이다.
- 화면 위치 규칙이 셋이다. `views/`, `features/*/views`(chat·inbox·auth), 그리고 화면처럼 쓰이는 `components/*Panel.vue`다.
- 공통 컴포넌트 채택률은 고르지 않다. 아래 수치는 import한 파일 수다.

| 공통 요소 | 사용 파일 | 개별 구현 |
| --- | ---: | --- |
| `Modal.vue` | 50 | 우회 없음. 다만 `FloatingChat`이 `role="dialog"`를 따로 구현 |
| `PageActions` | 약 30 | 나머지 화면은 본문 안에 주 행동 |
| `ListFilterBar` | 14 | 약 30개 화면이 `.page-tools`·`.toolbar`+자체 입력 |
| `SaveStatus` | 13 | |
| `ListLoadState` | 5 | "불러오는 중" 문구가 60여 파일에 개별 존재 |
| `AppIcon` | 14 | 글자 아이콘(`×`, `‹`, `⌕` 등)과 이모지 폴백 병존 |

### 죽은 계층과 고아 (사실)

- `components/patterns/Pattern*.vue` 12개는 `views/ScreenDetail.vue`(`/screens/:id`, 관리자 셸)에서만 import된다. 실제 화면은 쓰지 않는다.
- 어디서도 import되지 않는 뷰가 3개다. `views/chat/ChatListView.vue`, `features/chat/views/ChatInbox.vue`, `views/settings/SettingsMenu.vue`(2027-01-02 삭제).
- 사용처가 없는 CSS가 있다. `.side-panel`·`.side-panel-scrim`, `.confirm-scrim`·`.confirm-card`, `.subrow` 등(`styles.css`).

### 큰 화면 파일 (사실, 줄 수)

| 파일 | 줄 | 특징 |
| --- | ---: | --- |
| `views/work/CareerDocsView.vue` | 705 | 탭 4, 모달 3, 하위 패널 10여 개, 인라인 스타일 최다 |
| `views/events/EventListView.vue` | 414 | 목록·필터·상세·모달 |
| `views/routines/RoutineListView.vue` | 412 | 행마다 텍스트 버튼 4개 |
| `views/share/SharedFilesView.vue` | 397 | |
| `views/career/CareerDashboardView.vue` | 314 | 섹션 5개마다 로딩·오류·빈 분기 복제 |
| `views/planner/ProjectCanvasView.vue` | 309 | |
| `views/settings/SettingsThemeView.vue` | 292 | DESIGN 테마 화면 요구를 거의 충족 |
| `views/home/HomeView.vue` | 282 | 위젯 13종 |
| `App.vue` | 271 | 줄은 적지만 20KB. 셸 전체 로직 |

한 줄이 매우 긴 파일이 많아 줄 수는 복잡도를 과소평가한다.

## 6. 스타일·토큰·테마

### CSS 계층 (사실)

`main.js`가 `design-system/tokens.css → styles.css → interaction.css → typography.css → design-system/components.css` 순으로 불러온다. 뒤에 오는 파일이 같은 특이성 규칙을 덮는다.

| 파일 | 줄 | 성격 |
| --- | ---: | --- |
| `styles.css` | 964 | 구형 전역 규칙. 한 줄에 수십 규칙을 붙인 압축 형식. 요소 셀렉터(`header`, `nav`, `main`, `p`) 포함 |
| `interaction.css` | 114 | 보정 |
| `typography.css` | 84 | 보정. 셸 높이를 `100dvh`로 덮고 LNB 항목 최소 높이 40px 지정 |
| `design-system/components.css` | 244 | 신규 클래스 규약. 기존 클래스를 별칭으로 연결 |
| `design-system/tokens.css` | 116 | CSS 변수 |
| `.vue` 안 `<style>` | 94개 파일 | 80개 scoped, 14개 비scoped |

- Tailwind·SCSS는 없다. 순수 CSS와 CSS 변수다. `var(--…)` 사용은 약 2,900회로 토큰 채택은 넓다.
- 인라인 정적 `style="…"` 589건, `:style` 바인딩 77건이다. 상위 파일은 `CareerDocsView` 37, `SettingsAutomationView` 26, `ProjectCanvasView` 25, `RoutineListView` 22다.
- 간격·반경은 임의 px가 많다(`padding|margin|gap: Npx` 약 660건, `border-radius: Npx` 31건). 색은 대부분 토큰이다. `.vue` 안 hex는 18건이며 카테고리·일정 색 예시가 대부분이다.
- 폰트는 `styles.css:1-2`에서 jsDelivr(Pretendard)와 Google Fonts(JetBrains Mono)를 `@import`한다. 번들 폰트가 없다.

### 브레이크포인트 (사실)

`@media`가 77건이고 최대폭 기준이 9가지(400·420·480·600·759·760·860·1000·1150)다. `min-width` 쿼리는 2건뿐이라 데스크톱 우선 설계다. 브레이크포인트 토큰은 없다. 포인터 대응 `(hover:none),(pointer:coarse)`는 칸반 1건이다.

### 토큰과 테마 (사실)

- 표면 4종(light·dark·sepia·contrast)과 포인트 5종(forest·ink·plum·clay·moss)+사용자 지정 hex를 독립 축으로 저장한다(`store/theme.js`, `utils/colorTheme.mjs`). `localStorage('timeflow.theme.v1')`에 저장하고, 로그인 시 계정 설정(`features/settings/themeAccount.mjs`)으로 덮어쓴다.
- `applyTheme()`는 계산한 색을 `document.documentElement.style.setProperty`로 인라인 주입하고 `data-theme`만 속성으로 둔다. 밀도·글자 크기·모션 감소는 `data-density`, `data-font`, `data-reduce-motion` 속성이다.
- 토큰 값이 `tokens.css`와 `store/theme.js`에 중복 정의된다. `tests/design-tokens.test.mjs`가 일부 일치를 검사한다.
- 간격 토큰 이름이 DESIGN.md와 한 칸씩 어긋난다(코드 `--space-md`=8px, DESIGN `md`=16px). `--space-sm`과 `--space-md`가 같은 8px다.

## 7. 상태 관리와 저장 방식 분기

### 구조 (사실)

- Pinia·Vuex 없이 모듈 스코프 `reactive`·`ref` 싱글턴이다. `src/store/*.js` 40개(약 3천 줄)는 얇은 조립·지속 계층이고, 서버 연동 로직은 `src/features/**/*.mjs`에 있다.
- 뷰가 데이터 계층에 직접 붙는다. i18n을 제외하면 45개 뷰가 도메인 store를, 63개 뷰가 `features/*` 로직을 import하고, 17개 뷰가 `apiRequest`·`fetch`를 직접 호출한다.

### 로컬 시연과 서버 저장 분기 (사실)

- `features/records/syncedCollection.mjs`의 `createSyncedCollection`이 `session.userId` 유무로 분기한다. 로그인이면 서버 목록, 로그아웃이면 `store/localCollection.js`(`localStorage` 키 `timeflow.demo.v1.<name>`)를 같은 모양으로 노출한다.
- 각 스토어는 `mode`(`'local'|'server'`)를 노출하고 화면은 `StorageNote`, `SaveStatus`로 저장 위치를 알린다. 서버 저장은 성공 응답 뒤에만 목록에 반영하고, 계정이 바뀌면 늦은 응답을 버린다.
- 오프라인 대기열(`features/offline/outbox.mjs`, `offlineQueue.js`), 충돌 비교(`ConflictCompare`), 버전 필드가 있다.
- 시드 데이터는 `origin:'demo'`로 표시해 로그인 때 계정으로 옮기지 않는다(`store/appState.js`). 반면 `HomeView.vue`에는 하드코딩 시연 수치가 있다.
- 메뉴 준비 상태는 `features/start/personas.mjs`의 `MENU_STATUS`(준비 중 7, 연결 전 2)가 정하고 LNB 배지로 보인다.
- 화면별 저장 방식(듀얼·서버·로컬·시연·미연결)은 [화면 목록](SCREEN_INVENTORY.md#1-범례와-플랫폼-공통-사항)에 정리했다.

## 8. API와 인증

- 세션은 `features/auth/session.js`의 `reactive` 객체이며 웹에서는 `sessionStorage('timeflow.session.v1')`, iOS·Android 앱에서는 보안 저장소에 저장한다(DEC-165). 다른 창 로그아웃은 `BroadcastChannel('timeflow.auth.v1')`로 전파한다. 401이면 단일 비행 refresh 후 재시도하고, 실패하면 세션 종료 배너를 띄운다.
- `features/auth/apiRequest.js`는 `{success, data, message}` 봉투를 검증하는 얇은 래퍼다. 클라이언트는 `features/*/…Client.mjs`로 분산돼 있고 약 75개 파일이 import한다.
- **라우터 가드가 없다(사실).** `beforeEach`·`beforeEnter`가 0건이다. 로그아웃 상태에서도 모든 사용자 화면이 열리고(로컬 시연), 로그인 요구는 화면·스토어가 개별 판단한다.
- 관리자 접근은 `AdminApp.vue`가 `/api/auth/me`와 관리자 API 응답(403)으로 메뉴를 숨기고, 서버가 매 요청 `ROLE_ADMIN`과 세부 역할을 다시 검사한다. 메뉴 숨김은 보안 통제가 아니다.
- 채팅은 토큰 유무로 실제 API와 시연 API를 바꾸고, 실시간은 fetch 기반 SSE(`/api/chat/events`)다.
- 서버는 Stateless JWT(access 900초, refresh 14일), CSRF 비활성, CORS 기본 허용 출처에 `https://localhost`, `capacitor://localhost`를 포함한다. AI·음성·결제·외부 캘린더는 503 경계다(`integration/IntegrationController.java`). 이 문서는 보안 판정을 하지 않는다.

## 9. 라우팅

- `frontend/src/router/index.js`(382줄) 하나, 라우트 레코드 91개다. 구성은 [화면 목록](SCREEN_INVENTORY.md)에 있다.
- `navGroups` 배열 하나가 메뉴 정의, 라우트 정의, 컴포넌트 매핑, 제목 문구를 겸한다. 관리자는 `adminGroups`다. 환경설정 15구역은 `router/settingsSections.js`에 있고 `/settings/:section?` 라우트 하나가 셸 안에서 구역을 바꾼다.
- 중첩 라우트(children)가 0개, 동적 import가 0건이다. 모든 화면을 정적 import한다.
- 라우트 `name`이 한국어 문자열이고 `App.vue`가 `route.name === '홈'`처럼 이름으로 분기한다. 이름을 바꾸면 동작이 깨진다.
- catch-all(404) 라우트는 `router/index.js:392`에 있다. 이 문서를 처음 쓸 때는 없었다.
- 경로 문자열을 따로 들고 있는 곳이 많다. `App.vue`의 활성 판정, `features/i18n/translatedRoutes.mjs`, `features/start/personas.mjs`, `features/nav/favorites.mjs`, `data/screens.js`, `dev-preview/model.mjs`다. IA를 바꾸면 모두 동기화해야 한다.

## 10. 다국어 처리

- 라이브러리 없이 한국어 원문을 키로 쓰는 사전 방식이다. `tr('한국어 문장', vars)`가 `features/i18n/dictionary.mjs`(3,718줄)에서 영어를 찾고 없으면 한국어를 그대로 쓴다. `.vue` 안 `tr(` 호출은 4천 회 이상이다.
- 셸 문구는 `features/i18n/messages.mjs`의 `shellText`, 번역 범위는 `translatedRoutes.mjs`에 경로로 나열한다.
- 추정 위험: 개편에서 카피를 다듬으면 사전 키가 어긋나 영어가 조용히 한국어로 돌아간다. 카피 변경과 사전 갱신을 같은 작업으로 묶어야 한다.

## 11. 빌드와 테스트

- 빌드 산출물(사실): JS 한 덩어리 1,577,999바이트, CSS 246,563바이트, 검색 워커 1.9KB. 화면별 청크 분할이 없다.
- 테스트(사실): `frontend/tests/*.test.mjs` 95개, `node --test`. CSS를 postcss로 읽는 정적 검사(`responsive-layout.test.mjs`, `design-tokens.test.mjs`)와 로직 검사가 중심이다. 컴포넌트 렌더·E2E·시각 회귀·접근성 자동 검사는 없다. `package.json`에 `npm test` 스크립트가 없다. `postcss`는 직접 선언되지 않은 전이 의존이다.

## 12. 개편 때 위험이 되는 구조

| # | 구조 문제 | 근거 | 개편 영향 |
| --- | --- | --- | --- |
| 1 | 셸 로직이 `App.vue` 한 파일에 집중 | `App.vue`(사이드바·헤더·검색·알림·채팅·페르소나·관리자 창) | 하단 탭·레일 내비 도입 시 파일 전체 수정 |
| 2 | 메뉴·라우트·제목·컴포넌트가 `navGroups` 하나에 결합, 한국어 이름 비교 | `router/index.js`, `App.vue` | IA 변경이 동작 회귀로 이어짐 |
| 3 | 전역 CSS 3겹과 요소 셀렉터 | `styles.css`, `interaction.css`, `typography.css`, `components.css` | 새 레이아웃이 기존 규칙과 충돌. 우선순위가 바뀌면 구형 스타일이 되살아남 |
| 4 | Button·Field·Tabs·Card 컴포넌트 부재 | `<button>` 795, `<input>` 299 직접 사용 | 디자인 시스템 교체 시 대량 치환 |
| 5 | 뷰가 store·API에 직접 결합 | 뷰 45·63·17개 | 화면만 바꾸려면 store 계약(`mode`, 목록, 저장 상태)을 고정해야 함 |
| 6 | 단일 번들·정적 import | `dist` 1.58MB | 모바일 첫 로딩 불리, 화면 단위 점진 교체 어려움 |
| 7 | 브레이크포인트 9종, 토큰 없음 | `@media` 77건 | 화면마다 접히는 시점이 다름 |
| 8 | 토큰 이중 정의, 간격 이름 어긋남 | `tokens.css`, `store/theme.js` | 토큰 개편 비용 증가 |
| 9 | 네이티브 대응 부재 | `viewport-fit` 없음, 플러그인 0, 뒤로가기 연동 없음(2026-12-25에 고침, 07 RUN-339) | 앱 품질 검증 불가 상태 |
| 10 | 정적 검사 중심 테스트 | 95개 node test | 시각·접근성 회귀를 막지 못함 |
| 11 | 문서용 죽은 계층 | `patterns/`, `ScreenDetail`, `data/screens.js` | 정리 또는 개편 시안 연결 대상 |
| 12 | 번역 키가 한국어 문장 | `features/i18n/dictionary.mjs` | 카피 개편 시 영어 회귀 |
