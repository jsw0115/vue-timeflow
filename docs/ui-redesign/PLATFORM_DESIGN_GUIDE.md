# 플랫폼 디자인 가이드 (UI 전면 개편 2단계 설계)

작성일 2026-12-18.

상태: 2단계 설계 제안(채택 전, 코드 변경 없음). 네이티브 설정 파일과 의존성은 바꾸지 않았다. 아래 "바꿀 파일"과 "승인 필요 의존성"은 구현 단계의 목록이다.

근거: 사용자 결정 2026-12-18(D1~D16, [디자인 시스템 근거](DESIGN_SYSTEM.md#근거), 아래 추가 결정), [UI 감사 4절 플랫폼별 분석](UI_AUDIT.md#4-플랫폼별-분석), [현재 아키텍처 4절](CURRENT_ARCHITECTURE.md#4-웹모바일데스크톱-포장-구조), `frontend/capacitor.config.ts`, `frontend/index.html`, `frontend/ios/App/App/Info.plist`, `frontend/android/app/src/main/AndroidManifest.xml`, `frontend/android/variables.gradle`, `frontend/electron/main.cjs`, `frontend/electron-builder.yml`.

추가 사용자 결정(사용자 결정 2026-12-18, 2차·3차 질문. 이 문서에 영향이 있는 것만)

- D12 Capacitor 플러그인 `@capacitor/app`·`keyboard`·`status-bar`·`haptics` 4종 승인. 설치는 구현 단계이며 설치 전 라이선스를 다시 확인한다.
- D13 iOS 최소 버전 14 유지. `dvh`·`inert`·컨테이너 쿼리는 대체 구현으로 쓴다([4-6절](#4-6-ios-14-유지에-따른-대체-구현-d13)).
- D14 휴대폰은 세로 고정, 태블릿·폴더블은 회전 허용.
- D9~D11·D15·D16(플래너 기본 월간, 시연 화면 추가 숨김, Critical 선수정, 관리자 개편 시기, 갓생 점수 통일)은 이 문서의 플랫폼 설계에 직접 영향이 없다. [개편 계획](REDESIGN_PLAN.md) 참고.

관련 문서

- 1단계 조사: [UI 감사](UI_AUDIT.md) · [현재 아키텍처](CURRENT_ARCHITECTURE.md) · [화면 목록](SCREEN_INVENTORY.md) · [개편 요구사항](REDESIGN_REQUIREMENTS.md)
- 2단계 설계: [디자인 시스템](DESIGN_SYSTEM.md) · [컴포넌트 명세](COMPONENT_SPECIFICATION.md) · [정보구조](INFORMATION_ARCHITECTURE.md) · [개편 계획](REDESIGN_PLAN.md)
- Figma 03 Web Desktop · 04 Web Mobile · 05 iOS App · 06 Android App 페이지: <https://www.figma.com/design/0hxZi5KhAQTsCOSTwW2FVF>

## 목차

- [표기 규칙](#표기-규칙)
- [1. 전제: 코드베이스 하나, 행동은 플랫폼답게](#1-전제-코드베이스-하나-행동은-플랫폼답게)
- [2. 플랫폼 판별과 분기 규칙](#2-플랫폼-판별과-분기-규칙)
- [3. 웹](#3-웹)
- [4. iOS](#4-ios)
- [5. Android](#5-android)
- [6. Electron 데스크톱](#6-electron-데스크톱)
- [7. 컴포넌트 × 플랫폼 차이표](#7-컴포넌트--플랫폼-차이표)
- [8. 바꿀 네이티브 파일과 승인 필요 의존성](#8-바꿀-네이티브-파일과-승인-필요-의존성)
- [9. 플랫폼별 확인 목록](#9-플랫폼별-확인-목록)
- [10. 확인 불가와 남은 결정](#10-확인-불가와-남은-결정)

## 표기 규칙

- **확인한 사실**: 현재 저장소에서 읽은 설정·소스. 경로를 적는다.
- **제안**: 이 설계의 목표. 표시가 없으면 제안이다.
- **승인 필요**: 새 의존성 또는 네이티브 설정 변경. 사용자 승인 전에는 설치·수정하지 않는다. Capacitor 플러그인 4종은 승인됐다(D12, 구현 단계에 설치).
- **확인 불가**: 실기기·시뮬레이터·낭독 도구로 확인해야 하는 항목. 9절 확인 목록은 전부 이 상태에서 시작한다.

## 1. 전제: 코드베이스 하나, 행동은 플랫폼답게

### 확인한 사실

- 웹, iOS, Android, 데스크톱은 모두 `frontend/src`의 Vue 3 SPA 하나를 빌드한 `dist`를 쓴다. iOS·Android는 Capacitor 7 WebView, 데스크톱은 Electron 41이다([현재 아키텍처 1절](CURRENT_ARCHITECTURE.md#1-판정-요약)).
- Capacitor 플러그인은 6개다(2026-12-25, 07 RUN-339): `@capacitor/app`·`keyboard`·`status-bar`·`filesystem`·`share`와 `@aparajita/capacitor-secure-storage`. D12가 승인한 4종 가운데 `@capacitor/haptics`는 아직 넣지 않았다. 플러그인 import는 `src`의 다섯 파일에만 있고(`shell/nativeShell.js`, `shell/backButton.js`, `features/attachments/saveBlob.mjs`, `store/docExport.js`, `features/auth/appSession.js`), 화면은 `features/auth/session.js`의 `inApp`으로 앱인지 가른다.
- 앱 ID는 `kr.timeflow.app`(iOS·Android), `kr.timeflow.desktop`(Electron)이다. 표시 이름은 iOS·Android가 `Timebar Diary`(`capacitor.config.ts`의 `appName`, `Info.plist`의 `CFBundleDisplayName`, Android `res/values/strings.xml`의 `app_name`·`title_activity_main`, 2026-12-19 변경), Electron도 `Timebar Diary`(`package.json`의 `productName`, 2026-12-25, DEC-178)다.
- iOS 최소 버전 14.0(`project.pbxproj`의 `IPHONEOS_DEPLOYMENT_TARGET`, **D13으로 14 유지**), Android `minSdkVersion 23`, `targetSdkVersion 35`(`android/variables.gradle`).

### 이 가이드의 원칙

- SwiftUI·Jetpack Compose로 다시 쓰지 않는다. 같은 Vue 컴포넌트가 `data-platform`에 따라 모양과 동작 몇 가지만 바꾼다.
- **같은 것**: 정보구조(목적지 5개와 순서, D2), 기능, 데이터, 문구, 색·글꼴 토큰, 브랜드.
- **다른 것**: 내비게이션 컨테이너의 모양, 뒤로 가기 방식, 시트·메뉴의 모양, 눌림 반응, 터치 최소 크기(44pt·48dp), 날짜·선택 입력기, 글자 크기 시스템 연동.
- 플랫폼 관례를 억지로 통일하지 않는다. 예: iOS 뒤로는 `chevronLeft` + 이전 화면 이름, Android는 `arrowLeft`와 시스템 뒤로 가기.
- 앱 표시 이름은 **Timebar Diary**로 바꾸고 앱 ID는 그대로 둔다(D7). 앱 ID를 바꾸면 스토어에서 다른 앱이 되기 때문이다.

## 2. 플랫폼 판별과 분기 규칙

| 값 | 판별(제안) | 설정 위치 |
| --- | --- | --- |
| `data-platform="ios"` | `Capacitor.getPlatform() === 'ios'` | `<html>` |
| `data-platform="android"` | `Capacitor.getPlatform() === 'android'` | `<html>` |
| `data-platform="web"` | 그 밖 | `<html>` |
| `data-shell="electron"` | preload가 노출하는 `window.timeflowDesktop` 존재(확인한 사실: 로그인 유지·저장 결과·약관 창이 쓴다. `data-shell` 속성은 아직 없다) | `<html>`, 추가 정의 |

- `@capacitor/core`는 이미 의존성이라 판별에 새 패키지가 필요 없다.
- 판별은 앱 시작 때 한 번, `main.js`에서 `applyTheme()` 근처에 둔다. 사용자 에이전트 문자열로 판별하지 않는다.
- **분기 허용 범위**: CSS 선택자 `:root[data-platform=…]`와 소수 컴포넌트(`TbTopBar`, `TbBottomTabBar`, `TbNavRail`, `TbButton` pressed, `TbBottomSheet`, `TbSelect`, `TbDateTimeField`, `TbSwitch`, `TbDialog` 버튼 배치)만. `TbFab`은 채택하지 않았다(5-6절). 화면(`views/`)에서 플랫폼으로 분기하지 않는다.
- 창 크기 등급(compact·medium·expanded·large)은 플랫폼과 별개다. iPad·Android 태블릿·데스크톱 창 모두 폭으로 등급이 정해진다([디자인 시스템 5절](DESIGN_SYSTEM.md#5-그리드와-창-크기-등급)).

## 3. 웹

### 3-1. 창 크기별

| 등급 | 대표 기기 | 내비게이션 | 화면 구성 | 감사에서 고치는 문제 |
| --- | --- | --- | --- | --- |
| large ≥ 1200 | 데스크톱 1440 | 사이드바 240 | 본문 최대 1200, 목록·상세 2분할, 오늘 화면 8:4 | LNB 아래 잘림(L4) |
| expanded 840–1199 | 노트북 1024, 가로 태블릿 | 레일 72 | 목록·상세 2분할, 본문 폭 기준으로 접기 | 1024에서 상세 패널 사라짐(L2, M3) |
| medium 600–839 | 세로 태블릿 768 | 레일 72 | 한 열, 상세는 새 화면 | 768에서 248 LNB로 본문 470(L1) |
| compact < 600 | 휴대폰 390·360·320 | 하단 탭 5 | 한 열, 시트 | 검색 사라짐(M1), 햄버거만(M2), 가로 스크롤(M6) |

- 좁은 화면에서 `display:none`으로 기능을 없애지 않는다. 시트·후속 화면·접기로 옮긴다([개편 요구사항 1절](REDESIGN_REQUIREMENTS.md#1-범위와-원칙)).
- 320px에서 가로 넘침 0을 확인 목록에 둔다(지금까지 측정하지 않음, 감사).

### 3-2. 키보드

| 키 | 동작 | 조건 |
| --- | --- | --- |
| `/` | 검색 열기 | 입력 칸에 포커스가 없을 때 |
| ⌘K / Ctrl+K | 검색 열기 | 언제나 |
| `N` | 만들기(+) 열기 | 입력 칸 밖 |
| `R` | 기록 시작 / 정지 | 입력 칸 밖. 정지는 확인 없이 바로, 토스트에 "되돌리기"([정보구조 3-5절](INFORMATION_ARCHITECTURE.md#3-5-기록-중-상태-전역)) |
| `G` 다음 `T`·`P`·`L`·`S`·`M` | 오늘·플래너·기록·돌아보기·더보기로 이동 | 입력 칸 밖(추가 정의) |
| `?` | 단축키 목록 대화상자 | 입력 칸 밖 |
| Esc | 가장 위의 겹친 화면 닫기 | |

- 한 글자 단축키는 WCAG 2.1.4에 따라 설정에서 끌 수 있어야 한다(환경설정 › 화면과 테마, 제안).
- 한국어 입력기(IME) 조합 중(`event.isComposing`)에는 단축키를 무시한다.
- 단축키는 메뉴·툴팁·`?` 목록에 표시하고 `aria-keyshortcuts`로 알린다.

### 3-3. hover·포커스

- hover 규칙은 `@media (hover: hover) and (pointer: fine)` 안에만 둔다. 터치 기기에서 hover가 눌린 뒤 남는 문제를 막는다.
- 포커스는 `:focus-visible`에서만 2px ink 링. 고정 상단 바·하단 탭에 가리지 않게 `scroll-padding-top`·`scroll-padding-bottom`을 바 높이만큼 둔다(WCAG 2.4.11).
- 본문 바로가기 링크(확인한 사실: `App.vue`에 있음)를 유지하고, 첫 Tab에서 보이게 한다.

### 3-4. 브라우저 뒤로 가기와 주소

- 화면 이동은 모두 URL을 바꾸고 브라우저 뒤로 가기로 돌아올 수 있다. 메뉴 항목은 `<a>`라서 새 탭 열기·링크 복사가 된다(감사 N6).
- compact에서 전체 화면으로 뜨는 `TbModal full`과 `TbBottomSheet`는 열 때 history 항목을 하나 쌓아, 뒤로 가기가 화면 이동이 아니라 시트 닫기가 되게 한다. 작은 `TbDialog`·`TbMenu`는 history를 쌓지 않는다(Esc·바깥 누르기로 닫음).
- 목록·상세 2분할에서 고른 항목은 URL에 남긴다(새로 고침·공유 후에도 같은 항목, [컴포넌트 명세 5-5절](COMPONENT_SPECIFICATION.md#5-5-tblistrow키보드로-쓸-수-있는-행)).
- 없는 경로는 catch-all 화면("찾는 화면이 없어요" + "오늘로 가기")으로 보낸다(감사: catch-all 없음).
- 각 화면의 `document.title`은 "화면 이름 · Timebar Diary"(현재 제목 갱신 장치 유지).

### 3-5. 모바일 브라우저

- `viewport` 메타를 `width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content`로 바꾼다(확인한 사실: 지금은 `width=device-width, initial-scale=1.0`, `frontend/index.html:5`).
- 높이는 `100dvh`를 쓰되, iOS 14·15 Safari 대체값을 먼저 둔다: `height: calc(var(--vh, 1vh) * 100)`(`--vh`는 JS가 `visualViewport?.height ?? innerHeight`의 1%로 설정, 크기 변경 때 갱신) 다음 `@supports (height: 100dvh) { height: 100dvh }`([4-6절](#4-6-ios-14-유지에-따른-대체-구현-d13)). 하단 탭·고정 버튼은 `padding-bottom: env(safe-area-inset-bottom)`.
- 화상 키보드가 열리면 `visualViewport`로 하단 고정 요소를 키보드 위로 올리거나 숨긴다(하단 탭은 숨김, 시트 하단 행동은 키보드 위).
- 홈 화면에 추가(PWA)는 이번 범위 밖이다.

## 4. iOS

### 4-1. 내비게이션(HIG)

| 항목 | 설계 |
| --- | --- |
| 탭 바 | 하단 `TbBottomTabBar` 5개(오늘·플래너·기록·돌아보기·더보기). 반투명·블러 없이 `--c-surface` + 위 1px 선. 높이 56 + 홈 인디케이터 영역 |
| 큰 제목 | 오늘·플래너·기록·돌아보기·더보기의 첫 화면은 본문 첫 줄에 large title(`--t-title-1`, 왼쪽 정렬). 스크롤해 제목이 바 아래로 지나가면 바 가운데 inline 제목(`--t-body-strong`)이 나타난다(`--dur-state` 투명도) |
| 내비게이션 스택 | 탭마다 자기 스택을 유지한다. 하위 화면은 오른쪽에서 밀려 들어오는 전환(`--dur-enter`, 줄인 모션이면 cross-fade). 뒤로 버튼은 `chevronLeft` + 이전 화면 이름(길면 "뒤로") |
| 가장자리 밀어 뒤로 | 아래 4-2절 |
| 시트 | 만들기(+), 필터, 짧은 폼은 `TbBottomSheet`(medium 50% · large detent). 긴 폼은 전체 화면 모달: 왼쪽 "취소", 가운데 제목, 오른쪽 "저장"(굵게) |
| 행동 시트 | 행 더보기 메뉴는 아래에서 올라오는 행동 목록 + 따로 떨어진 "취소" |
| 확인 대화상자 | 가운데 `TbDialog`, 버튼 두 개 가로 같은 폭, 파괴적 버튼은 danger 글자 |
| 당겨서 새로 고침 | 목록 화면에서 지원(제안). 서버 목록일 때만, 로컬 시연 목록에서는 쓰지 않음 |

### 4-2. 가장자리 밀어 뒤로 가기(WebView 안에서)

WebView 안 SPA는 기본으로 iOS의 왼쪽 가장자리 밀기 뒤로 가기가 없다(확인한 사실: 관련 설정 없음, 감사 4절 iOS).

| 방법 | 내용 | 장단점 |
| --- | --- | --- |
| A(추천) | WKWebView의 `allowsBackForwardNavigationGestures`를 켠다. Capacitor의 `CAPBridgeViewController`를 상속한 뷰 컨트롤러에서 한 줄 설정. SPA는 `history.back()`과 같은 효과 | 네이티브 Swift 파일 1개 추가 + `Main.storyboard` 연결(승인 필요). 웹 history와 자동으로 맞음. 전환 그림이 이전 페이지 스냅숏이라 시트가 열린 상태에서는 어색할 수 있음(확인 불가) |
| B | 웹에서 왼쪽 20px 가장자리 터치 끌기를 직접 감지해 `router.back()` | 네이티브 변경 없음. 스크롤·가로 넘김(플래너 주 보기)과 충돌 위험, 손맛이 네이티브와 다름 |

- 어느 방법이든 시트·모달이 열려 있으면 밀기는 시트 닫기로 동작해야 하고, 각 탭의 첫 화면에서는 아무 일도 하지 않는다.
- 결정은 [개편 계획](REDESIGN_PLAN.md)의 선결 검증(감사 V3와 같은 묶음)에서 한다.

### 4-3. Safe Area

- `viewport-fit=cover`를 켜고(3-5절) 셸이 `env(safe-area-inset-top|right|bottom|left)`를 반영한다. 지금은 `FloatingChat.vue` 한 곳만 쓴다(확인한 사실).
- 상단: `TbTopBar`가 상태 바·노치·Dynamic Island 높이만큼 위 여백을 갖는다. 바 배경은 상태 바 뒤까지 채운다.
- 하단: `TbBottomTabBar`, `TbRecordingBar`, 시트 하단 행동, 토스트가 홈 인디케이터 영역을 피한다. 스크롤 본문 끝에 탭 바 + 기록 바 높이만큼 여백.
- 방향(D14): iPhone은 세로 고정(`Info.plist`의 `UISupportedInterfaceOrientations`에 세로만, iPad용 `~ipad` 키는 전 방향 유지). 따라서 가로 모드 inset은 iPad에서만 확인한다. 좌우 inset(노치·카메라 쪽)을 셸 여백에 더하고, 타임라인 시각 열이 그 아래로 들어가지 않게 한다.
- 키보드: `@capacitor/keyboard`(승인됨, D12)로 키보드 표시·높이 이벤트를 받고 WebView 크기 조절 방식(`resize`)을 제어한다. 웹 브라우저에서는 `visualViewport` `resize` 이벤트로 같은 동작을 한다. 시트 하단 행동과 입력 칸은 키보드 위에 둔다.
- 상태 바 글자색: 라이트·고대비는 어두운 글자, 다크는 밝은 글자. `UIViewControllerBasedStatusBarAppearance`(확인한 사실: Info.plist에 키가 있음) 아래에서 바꾸려면 `@capacitor/status-bar`(승인됨, D12)를 쓴다. 설치 전에는 시스템 기본을 따른다.

### 4-4. 네이티브 반응

- **햅틱**: `@capacitor/haptics`를 쓴다(**승인됨, D12**, 설치는 구현 단계). 설치 전에는 햅틱을 쓰지 않는다. 쓰는 곳은 세 군데로 제한한다.

| 순간 | 햅틱 |
| --- | --- |
| 기록 시작·정지 | impact medium |
| 할 일 체크·스위치 전환 | selection |
| 파괴적 실행 확정(삭제) | notification warning |

- 시스템 설정 "햅틱 끔"을 따른다(플러그인이 처리). 앱 설정에 별도 끄기는 두지 않는다.
- **눌림**: 버튼·행은 눌리는 동안 투명도 .7(HIG 관례), 크기 변화 없음.
- **길게 누르기**: 행 길게 누르기로 행동 메뉴를 띄울 수 있다(선택). 같은 메뉴가 행 뒤 더보기 버튼에도 있어야 한다.
- **스크롤**: 관성·바운스는 WKWebView 기본을 따른다. 고정 바 아래로 내용이 지나갈 때만 1px 선이 생긴다.

### 4-5. Dynamic Type

- WKWebView는 Dynamic Type을 자동으로 따르지 않는다. `:root[data-platform=ios] { font: -apple-system-body; }`로 루트 글자 크기를 시스템 설정에 묶고, 글꼴 이름만 `--font-sans`로 다시 지정한다(제안).
- 이렇게 하면 기본 설정(Large)에서 루트가 17px이 되어 모든 rem 토큰이 약 6% 커진다. HIG 본문 17pt와 맞으므로 iOS에서는 이 크기를 받아들인다. 입력 글자 16px 이상 조건도 유지된다.

| iOS 글자 크기 설정 | 루트(대략) | `--t-body` | `--t-display` |
| --- | --- | --- | --- |
| xSmall | 14px | 14px | 35px |
| Large(기본) | 17px | 17px | 42.5px |
| xxxLarge | 23px | 23px | 57.5px |
| 손쉬운 사용 최대(AX5) | 53px | 53px | 상한 적용 |

- 손쉬운 사용 크기에서 레이아웃 규칙: 목록 행은 한 줄 메타를 두 줄로, 타임라인 시각 열은 넓어지고 1시간 높이가 글자 크기에 비례해 커진다. `--t-display`는 `min(…, 3.5rem)` 상한을 둔다. 200%까지 정보 손실 없음(WCAG 1.4.4)을 목표로 한다(확인 불가).
- 앱 안 글자 크기 설정(`data-font='sm'|'lg'`, 확인한 사실 `typography.css:4-5`)은 iOS에서 시스템 값에 곱하는 배율로 남긴다.

### 4-6. VoiceOver

| 항목 | 설계 |
| --- | --- |
| 제목 | 화면마다 `<h1>` 하나, 그 아래 `<h2>`·`<h3>`를 건너뛰지 않음. 로터 "제목"으로 섹션 이동 가능 |
| 랜드마크 | `<header>`(banner, `<main>` 밖), `<nav aria-label="주 메뉴">`(탭 바), `<main>`, 기록 바 `region "기록 중"`. 로터 "랜드마크" |
| 탭 바 | 링크 5개 + `aria-current="page"`. "오늘, 현재 페이지" 식으로 읽힘. 배지는 이름에 포함("더보기, 새 알림 3개") |
| 라벨 | 아이콘 버튼은 모두 이름. 시각 숫자는 "오후 2시 5분"처럼 읽히도록 `<time datetime>` 사용 |
| 타임라인 | 시간순 `<ol>`(컴포넌트 명세 10-1절). 블록 이름은 "계획: 09:00–10:30 기획 회의". 끌기 대신 블록 안 "시각 바꾸기" |
| 라이브 영역 | 앱 셸의 공용 `role="status"` 하나. 기록 시작·정지, 저장 결과, 검색 결과 수만 알림. 경과 시간은 알리지 않음 |
| 모달·시트 | 열리면 제목으로 포커스, 바깥 내용은 `aria-hidden="true"`로 가리고 포커스를 안에 가둔다(`inert`는 iOS 14에 없어 쓰지 않음, D13). 두 손가락 Z 제스처(escape)로 닫혀 Esc와 같은 닫기 처리를 탄다. 닫으면 호출한 요소로 포커스 복귀 |
| 숨김 | 닫힌 메뉴·시트는 DOM에서 빼거나 `aria-hidden="true"` + `visibility: hidden`(감사 A2 재발 방지, `inert` 대신 D13) |

### 4-6. iOS 14 유지에 따른 대체 구현 (D13)

최소 버전을 14로 유지하므로 다음 기능은 쓰지 않고 대체한다. 모두 의존성을 추가하지 않는다(폴리필 금지). 웹 모바일 브라우저(오래된 iOS Safari 포함)에도 같은 대체를 쓴다.

| 쓰지 않는 기능 | 대체 구현 | 쓰는 곳 |
| --- | --- | --- |
| `100dvh` | `height: calc(var(--vh, 1vh) * 100)`. `--vh`는 JS가 `visualViewport?.height ?? innerHeight`의 1%로 설정하고 `resize`·`orientationchange`(iPad)에서 갱신. 보조로 `min-height: -webkit-fill-available`. 지원하면 `@supports (height: 100dvh)`로 덮음 | 셸 높이, 시트 최대 높이, 대화상자 최대 높이, 전체 화면 모달 |
| `inert` | 뒤 배경에 `aria-hidden="true"`를 붙이고, 열린 컨테이너 안에서 Tab·Shift+Tab 순환(포커스 가두기), 열 때 제목으로 포커스, 닫을 때 호출 요소로 복귀. 직접 만드는 작은 composable 하나로 시트·대화상자·모달·드로어가 같이 쓴다(1단계 산출물) | `TbBottomSheet`, `TbDialog`, `TbSidePanel`(overlay), 알림 팝오버, 더보기 닫기 |
| 컨테이너 쿼리(`@container`) | 창 크기 등급 미디어 쿼리(600·840·1200). 본문 폭 기준 접기는 레일(72)·사이드바(240)를 더한 뷰포트 경계로 환산해 쓴다 | 목록·상세 2분할, 카드 열 수 |
| `<dialog>` 요소(iOS 15.4 이상 지원으로 알려짐, 확인 불가) | `role="dialog"` + `aria-modal="true"`인 컨테이너와 위 포커스 가두기. 네이티브 `<dialog>`가 동작하는 환경에서는 그대로 써도 되지만, 두 경로의 동작(Esc, 포커스 복귀)을 같게 한다 | `TbDialog`, 시트 |
| `:focus-visible`(iOS 15.4 이상 지원으로 알려짐, 확인 불가) | `:focus` 규칙 + 마우스·터치 입력 때 JS가 `data-pointer` 표시를 달아 링을 끔 | 포커스 링 |

- 지원 범위는 저장소 밖 정보이므로 기기·시뮬레이터로 확인한다(9-3절 I11~I13, [개편 계획 1단계 V4](REDESIGN_PLAN.md#1단계-선결-검증)).
- 같은 기능을 쓰는 곳은 [컴포넌트 명세](COMPONENT_SPECIFICATION.md)의 접근성 항목에 이 대체를 적었다.

## 5. Android

### 5-1. Material Design 3 대응

우리 컴포넌트를 M3 이름에 대응시킨다. 모양은 브랜드 토큰을 쓰고, 동작·위치·크기 관례는 M3를 따른다.

| M3 컴포넌트 | 우리 컴포넌트 | M3와 다르게 하는 점 |
| --- | --- | --- |
| Navigation bar | `TbBottomTabBar` | 활성 알약 `--c-surface-sunken`, 아이콘 ink. 높이 80dp는 M3 그대로 |
| Navigation rail | `TbNavRail` | 같음 |
| Navigation drawer(standard·permanent) | `TbSidebar`(large) | 모달 드로어는 쓰지 않음(햄버거 없음) |
| Top app bar(small) | `TbTopBar` | 제목 왼쪽 정렬, 스크롤 시 배경색 변화 대신 1px 선 |
| Extended FAB | 쓰지 않음(채택 안 함, 2026-12-19, 5-6절) | "지금부터 기록"은 오늘 머리의 `TbButton record`가 맡는다 |
| Buttons(filled·outlined·text) | `TbButton primary`·`secondary`·`ghost` | 모서리 `--r-6`(M3 기본은 완전 둥근 알약). 브랜드 결정 |
| Icon button | `TbIconButton` | 48dp |
| Segmented button | `TbSegmented` | |
| Tabs(primary) | `TbTabs` | |
| Text field(outlined) | `TbTextField` | 라벨은 칸 위 고정(떠오르는 라벨 쓰지 않음, 웹·iOS와 같은 폼 규칙) |
| Menu | `TbMenu` | |
| Dialog | `TbDialog` | 버튼 오른쪽 정렬 |
| Bottom sheet(modal) | `TbBottomSheet` | 위 모서리 `--r-16`(M3 28dp) |
| Side sheet | `TbSidePanel` | |
| Snackbar | `TbToast` | 오류는 스낵바로 알리지 않음 |
| Chips(filter·input·assist) | `TbChip` | |
| Switch | `TbSwitch` | 손잡이 안 체크 아이콘 |
| Badge | `TbBadge` | |
| Ripple·state layer | 상태 레이어(ink 6%·10%)만 | **물결 애니메이션 없음**(결정 필요, [컴포넌트 명세 15절](COMPONENT_SPECIFICATION.md#15-확인-불가와-남은-결정)) |

### 5-2. 적응형 레이아웃과 창 크기 등급

| 등급 | 대표 | 내비게이션 | 구성 |
| --- | --- | --- | --- |
| compact < 600dp | 폰 세로 360·412 | Navigation bar | 한 열 |
| medium 600–839dp | 폴더블 펼침 세로, 작은 태블릿 | Navigation rail | 한 열, 상세는 새 화면 |
| expanded 840–1199dp | 태블릿 가로, 폴더블 펼침 가로 | Navigation rail | 목록·상세 2분할 |
| large ≥ 1200dp | 큰 태블릿 가로, ChromeOS·데스크톱 모드 창 | Permanent drawer(`TbSidebar`) | 2분할, 본문 최대 1200 |

- 웹과 같은 CSS 경계를 쓰므로 WebView의 CSS px가 dp와 같다는 전제다(Android WebView 기본 동작, 확인 불가).
- 창 크기 변경·멀티 윈도·폴더블 접기 펼치기는 `configChanges`로 Activity를 다시 만들지 않고 WebView만 다시 그린다(확인한 사실: `orientation|…|screenSize|smallestScreenSize|screenLayout` 포함). CSS 등급이 바뀌어도 현재 화면·스크롤·입력값을 유지해야 한다(확인 불가).
- 폴더블 접힘 자세(table-top)는 이번 범위 밖이다.
- 큰 화면 가로 모드에서 폼·다이어리 본문은 최대 폭(`38em`)을 지킨다.
- 방향(D14): 휴대폰(`smallestScreenWidthDp < 600`)은 세로 고정, 태블릿·폴더블 펼침 화면은 회전을 허용한다. Manifest 한 줄로는 기기별 구분이 안 되므로 `MainActivity`에서 시작할 때 `resources.configuration.smallestScreenWidthDp`로 `requestedOrientation`을 정한다(방향 플러그인은 승인 목록에 없고 추가하지 않는다). 접힘·펼침이 바뀌면 `configChanges`로 다시 판단한다(확인 불가).

### 5-3. Edge-to-edge (targetSdk 35)

- targetSdk 35 앱은 Android 15에서 edge-to-edge가 강제된다. 시스템 바 뒤까지 WebView가 그려지므로 상단 바·하단 탭이 상태 바·내비게이션 바와 겹칠 수 있다(감사 V2, 확인 불가).
- 셸은 iOS와 같은 `env(safe-area-inset-*)` 규칙을 쓴다. 다만 Android WebView가 이 값을 올바르게 주는지는 WebView 버전에 따라 다르다(확인 불가). 값이 0으로 오면 Capacitor 쪽 설정(Capacitor 7의 Android edge-to-edge 여백 옵션) 또는 `@capacitor/status-bar`(승인됨, D12)로 inset을 CSS 변수로 주입하는 방법을 검토한다(옵션 이름·동작은 구현 전에 Capacitor 문서로 확인).
- 시스템 바 아이콘 색: 라이트·고대비는 어두운 아이콘, 다크는 밝은 아이콘. `res/values/styles.xml`과 새 `res/values-night/styles.xml`의 `android:windowLightStatusBar`·`windowLightNavigationBar`로 정한다(네이티브 파일 변경, 승인 필요). 앱 안 테마를 시스템과 다르게 고른 경우는 `@capacitor/status-bar`(승인됨, D12)로 맞춘다.
- 앱 테마 색이 Capacitor 기본 인디고다(감사 4절 Android). 스플래시·창 배경을 `--c-canvas`(라이트 #F7F7F6, 다크 #111211)로 바꾼다.
- 3버튼 내비게이션 기기에서는 하단 탭 아래 내비게이션 바 영역에 `--c-surface`를 채운다.

### 5-4. 시스템 뒤로 가기와 예측형 뒤로 가기

- 구현됨(2026-12-25, 07 RUN-339). 앱에서 뒤로 가기가 아래 순서를 따른다. Android 15와 14 에뮬레이터에서 확인했다. 그전에는 어디서든 앱이 닫혔다(감사 V3).
- `@capacitor/app`의 `backButton` 이벤트로 처리한다(D12, 7.1.2 설치됨, `src/shell/backButton.js`). 처리 순서:

| 순서 | 열린 상태 | 뒤로 가기 결과 |
| --- | --- | --- |
| 1 | 메뉴·팝오버 | 닫기 |
| 2 | 대화상자·시트·전체 화면 모달 | 닫기(작성 중이면 "작성 중인 내용을 버릴까요?") |
| 3 | 사이드 패널(overlay)·알림 팝오버 | 닫기 |
| 4 | 탭 안 하위 화면 | 그 탭 스택에서 한 단계 뒤로 |
| 5 | 오늘이 아닌 탭의 첫 화면 | 오늘 탭으로 |
| 6 | 오늘 탭의 첫 화면 | 앱을 백그라운드로(`App.minimizeApp()`), 종료 확인 대화상자 없음 |

- 예측형 뒤로 가기(Android 14+ 미리보기 애니메이션)는 Manifest `android:enableOnBackInvokedCallback="true"`로 켠다(네이티브 파일, 승인 필요). 켠 뒤 `@capacitor/app`의 `backButton`이 그대로 동작하는지, 6번(앱 밖으로 나가는 경우)에서 시스템 홈 미리보기가 보이는지 확인한다(확인 불가).
- 웹 history와 같은 순서를 쓴다. 같은 규칙 표가 웹의 브라우저 뒤로 가기(3-4절)에도 적용된다.

### 5-5. 화상 키보드(IME)

- Manifest에 `android:windowSoftInputMode="adjustResize"`를 명시한다(확인한 사실: 지금 명시 없음, 승인 필요).
- 키보드가 열리면 하단 탭을 숨기고, 시트 하단 행동은 키보드 바로 위에 둔다. 포커스된 입력 칸이 키보드에 가리면 보이도록 스크롤한다(`scrollIntoView({ block: 'nearest' })`).
- edge-to-edge에서 `adjustResize`가 WebView 크기를 줄이지 않는 경우가 있다(확인 불가). 그때는 `visualViewport`와 IME inset 값으로 직접 맞춘다.
- 입력 칸마다 `inputmode`·`enterkeyhint`를 지정한다(시각은 `numeric`, 검색은 `search`).

### 5-6. Extended FAB "지금부터 기록" (채택하지 않음)

- 2026-12-19 결정: Android에도 FAB를 두지 않는다. "지금부터 기록"은 모든 플랫폼에서 오늘 화면 머리의 `TbButton record`다. M3의 Extended FAB 관례를 따르지 않는 의도적 선택이다.
- 이유: 같은 행동이 머리에 이미 있고, 떠 있는 버튼은 셸 규칙("떠 있는 대화 버튼은 없앤다")과 어긋나며, 신호색 면 하나 규칙을 지키려면 스크롤 줄어듦·기록 중 교체·본문 끝 여백을 따로 설계·검증해야 한다.
- 기록 중이면 머리의 record 버튼은 숨고 `TbRecordingBar`가 하단 탭 위에 나타난다. 정지하면 record 버튼이 돌아온다.
- 확인하지 못한 것: Android 실기에서 머리 버튼의 접근이 불편한지(확인 불가). 불편이 드러나면 새 제안으로 다시 검토한다.

### 5-7. TalkBack

| 항목 | 설계 |
| --- | --- |
| 라벨 | 모든 조작에 이름. 아이콘 버튼은 `aria-label`, 상태는 `aria-pressed`·`aria-checked`·`aria-expanded` |
| 이동 순서 | DOM 순서 = 보이는 순서. 상단 바 → 본문 → 하단 탭 |
| 제목 이동 | 제목 단계 건너뛰기 없음(TalkBack 읽기 컨트롤 "제목") |
| 동작 | TalkBack 사용자 정의 동작(custom actions)은 웹에서 쓸 수 없다. 행의 보조 행동은 늘 보이는 더보기 버튼으로 제공한다. 스와이프 전용 동작 없음 |
| 목록 | `<ul>`이라 "목록, 항목 12개" 안내 |
| 터치 크기 | 48dp(`--hit-min`). 감사에서 26~40px 요소 다수(M7) |
| 라이브 영역 | iOS와 같은 공용 영역 하나 |
| 시스템 글꼴 크기 | Android WebView는 시스템 글꼴 크기를 `textZoom`으로 반영한다(기본 동작, 확인 불가). rem 토큰이 함께 커지는지, 200%에서 레이아웃이 깨지지 않는지 확인 |

## 6. Electron 데스크톱

| 항목 | 현재(확인한 사실, `electron/main.cjs`, `electron-builder.yml`) | 설계 |
| --- | --- | --- |
| 창 크기 | 1440×960, 최소 1024×700 | 최소 1024×700 유지(expanded 등급). 사이드바는 1200 이상에서만. 창 크기·위치 기억은 범위 밖 |
| 창 배경 | `#f8f8fc`(DESIGN 캔버스 색 아님) | 모드별 `--c-canvas`(#F7F7F6 / #111211 / #FFFFFF). `nativeTheme`으로 시스템 다크 따르기와 맞춤 |
| 이름 | `productName: Timebar Diary`(`package.json`), `appId: kr.timeflow.desktop`. 개발 실행은 `Timebar Diary Dev` | 표시 이름 Timebar Diary(D7, DEC-178), appId 유지 |
| 메뉴 | 기본 메뉴 | 앱 메뉴: 파일(새로 만들기 ⌘N/Ctrl+N), 보기(오늘~더보기 ⌘1~⌘5, 검색 ⌘K, 확대·축소), 기록(기록 시작·정지 ⌘R/Ctrl+R 대신 ⌘⇧R — ⌘R은 새로 고침과 충돌), 창, 도움말. 메뉴 항목은 웹 단축키와 같은 동작을 부른다 |
| 제목 표시줄 | 운영체제 기본 | 기본 유지. 사용자 정의 제목 표시줄은 쓰지 않는다 |
| 키보드 | | 3-2절 웹 단축키 + 메뉴 가속키. macOS ⌘, Windows·Linux Ctrl |
| 첫 화면 | `timebar://app/`(`protocol.handle`이 `dist`를 준다). 웹의 `/`와 같은 화면, history 라우터 그대로. 없는 `/assets/` 파일은 404, 그 밖의 없는 경로는 `index.html` | 유지 |
| 새 창 | 빈 주소(`about:blank`)는 PDF 인쇄 창(`timeflowDesktop` 다리 없음, 이동·새 창 막음), `/admin`과 그 아래는 주 창과 같은 크기·보안 설정·규칙의 관리자 창, `http:`·`https:`는 기본 브라우저, 그 밖은 막음 | 유지 |
| 이동·닫기 | 창 안 이동은 앱 주소만. 저장하지 못한 변경이 있으면 나가기 전에 묻는다. 주 창을 닫으면 관리자 창도 닫히고, 관리자 창이 열려 있으면 먼저 묻는다(앱 끝내기 포함, DEC-188). 앱은 하나만 켜진다 | 유지 |

## 7. 컴포넌트 × 플랫폼 차이표

차이가 없는 컴포넌트는 적지 않았다. "같음"은 세 플랫폼이 같은 모양·동작이라는 뜻이다.

| 컴포넌트 | 웹 | iOS | Android |
| --- | --- | --- | --- |
| 1차 내비게이션(compact) | 하단 탭 56px | 하단 탭 56 + 홈 인디케이터 | Navigation bar 80dp, 활성 알약 |
| 1차 내비게이션(medium·expanded) | 레일 72 | 레일 72(iPad) | Navigation rail |
| 1차 내비게이션(large) | 사이드바 240 | 사이드바 240(iPad 가로 큰 화면) | Permanent drawer |
| 상단 바 제목 | 왼쪽 정렬 | 첫 화면 large title → inline 가운데 | 왼쪽 정렬 |
| 뒤로 | `arrowLeft` + 브라우저 뒤로 | `chevronLeft` + 이전 화면 이름, 가장자리 밀기 | `arrowLeft` + 시스템·예측형 뒤로 |
| "지금부터 기록" | 오늘 머리의 record 버튼, 단축키 R | 오늘 머리의 record 버튼 | 오늘 머리의 record 버튼 |
| 버튼 눌림 | ink 10% 덧칠 | 투명도 .7 | 상태 레이어 10%(물결 없음) |
| 터치 최소 | 44px(포인터 정밀하면 데스크톱 36px 허용) | 44pt | 48dp |
| 바텀 시트 | compact만, medium 이상은 팝오버·모달 | medium·large detent | M3 modal bottom sheet |
| 행동 메뉴 | 팝오버 메뉴(compact는 시트) | 행동 시트 + 분리된 취소 | 메뉴(medium 이상), 시트(compact) |
| 확인 대화상자 버튼 | 오른쪽 정렬 | 가로 두 칸 같은 폭 | 오른쪽 정렬 글자 버튼 |
| 선택 입력 | 데스크톱 listbox, compact 네이티브 | 네이티브 휠 | 네이티브 목록 |
| 날짜·시각 | 데스크톱 입력 + 달력 팝오버 | 네이티브 선택기 | 네이티브 선택기 |
| 스위치 | 44×24 | 52×32(HIG 비율) | 52×32(M3, 손잡이 아이콘) |
| 목록 그룹 | compact inset, expanded 이상 plain | inset grouped | plain + subheader |
| 행 보조 행동 | 더보기 메뉴 | 더보기 메뉴 + 선택적 왼쪽 밀기 | 더보기 메뉴 |
| 토스트 | compact 하단, large 왼쪽 아래 | 하단 탭 위 | Snackbar 위치 |
| 햅틱 | 없음 | 기록·체크·삭제(`@capacitor/haptics`, 승인됨 D12) | 없음(제안, 같은 플러그인으로 같은 세 곳 검토) |
| 글자 크기 | 브라우저 확대 + 앱 설정 | Dynamic Type + 앱 배율 | 시스템 글꼴 크기(textZoom) + 앱 배율 |
| 단축키 | 3-2절 | 하드웨어 키보드 연결 시 웹과 같음 | 하드웨어 키보드 연결 시 웹과 같음 |
| 상태 바 색 | 해당 없음 | 시스템 기본(`@capacitor/status-bar` 설치 후 모드 연동) | `values-night` XML |

## 8. 바꿀 네이티브 파일과 승인 필요 의존성

### 8-1. 파일(구현 단계, 이번에는 바꾸지 않음)

| 파일 | 바꿀 내용 | 근거 |
| --- | --- | --- |
| `frontend/capacitor.config.ts` | `appName: 'Timebar Diary'`. `appId: 'kr.timeflow.app'` 유지 | D7 |
| `frontend/ios/App/App/Info.plist` | `CFBundleDisplayName` → Timebar Diary. `UIRequiredDeviceCapabilities`의 `armv7` 정리 검토, 한국어 지역화(`CFBundleDevelopmentRegion` ko 검토) | D7, 감사 4절 iOS |
| `frontend/android/app/src/main/res/values/strings.xml` | `app_name`, `title_activity_main` → Timebar Diary. `package_name`·`custom_url_scheme`(`kr.timeflow.app`) 유지 | D7 |
| `frontend/android/app/src/main/AndroidManifest.xml` | `android:windowSoftInputMode="adjustResize"`, `android:enableOnBackInvokedCallback="true"` | 5-4, 5-5절 |
| `frontend/android/app/src/main/res/values/styles.xml`, 새 `values-night/styles.xml` | 창 배경 `--c-canvas`, 시스템 바 아이콘 밝기 | 5-3절 |
| `frontend/index.html` | viewport에 `viewport-fit=cover`, `interactive-widget=resizes-content` | 3-5, 4-3절 |
| `frontend/electron/main.cjs` | 창 배경색, 앱 메뉴 | 6절 |
| `frontend/package.json` | `productName` Timebar Diary(2026-12-25 반영), `appId`(`electron-builder.yml`) 유지 | D7, DEC-178 |
| `frontend/ios/App/App/Info.plist`(방향) | `UISupportedInterfaceOrientations` iPhone 세로만, `UISupportedInterfaceOrientations~ipad` 전 방향 | D14, 4-3절 |
| `frontend/android/app/src/main/java/.../MainActivity` | `smallestScreenWidthDp < 600`이면 세로 고정, 아니면 회전 허용 | D14, 5-2절 |
| iOS 뷰 컨트롤러 Swift 파일(새로) + `Main.storyboard` | 가장자리 밀기 뒤로(방법 A를 고르면) | 4-2절 |

표시 이름을 바꾸면 홈 화면 아이콘 아래 이름이 바뀐다. 앱 아이콘 그림 교체는 새 브랜드 표식이 정해진 뒤 별도 작업이다.

### 8-2. 의존성(4종 승인됨, D12)

| 패키지 | 용도 | 없을 때 대안 | 상태 |
| --- | --- | --- | --- |
| `@capacitor/app` | Android 시스템·예측형 뒤로, 앱 백그라운드 전환 | 없음(뒤로 가기 결함이 남음) | **설치됨(D12, 2026-12-25)**, 7.1.2, MIT |
| `@capacitor/haptics` | iOS 햅틱 3곳 | 햅틱 없이 출시 | **승인됨(D12)**, 설치 전 라이선스 재확인 |
| `@capacitor/status-bar` | 앱 안 테마에 맞춘 상태 바 색 | 시스템 기본 + Android XML | **설치됨(D12, 2026-12-25)**, 7.0.6, MIT |
| `@capacitor/keyboard` | WebView 크기 조절 방식 제어 | `visualViewport` | **설치됨(D12, 2026-12-25)**, 7.0.6, MIT |

라이선스(모두 Capacitor 공식 플러그인, MIT로 알려짐)는 설치 전에 패키지 메타데이터로 다시 확인한다. Capacitor 7과 맞는 주 버전을 쓰고, iOS 14 최소 버전(D13)을 지원하는지도 함께 확인한다.

## 9. 플랫폼별 확인 목록

모든 항목은 **확인 불가**에서 시작한다. 구현 후 실제로 실행한 기기·도구·결과를 `PASS / FAIL / REVIEW / NOT_RUN / N/A`로 기록한다. ui-ux-pro-max `references/pro-rules.md`의 출시 전 점검표를 이 제품에 맞게 줄였다.

### 9-1. 공통

| # | 확인 | 상태 |
| --- | --- | --- |
| C1 | 라이트·다크·고대비 각각에서 본문 4.5:1, 조작 경계 3:1(실제 렌더 측정) | 확인 불가 |
| C2 | 줄인 모션 켜면 시그니처 모션 3개가 즉시 상태 변경으로 바뀜 | 확인 불가 |
| C3 | 320·360·390·412·430px 폭에서 문서·`main` 가로 넘침 0 | 확인 불가 |
| C4 | 글자 200%에서 정보·기능 손실 없음 | 확인 불가 |
| C5 | 끌기로만 되는 조작 없음(타임라인·정렬) | 확인 불가 |
| C6 | 고정 바·시트가 키보드 포커스를 가리지 않음 | 확인 불가 |
| C7 | 시연·로컬·서버 저장 표시가 `TbBanner` 규칙대로 모든 해당 화면에 있음 | 확인 불가 |

### 9-2. 웹

| # | 확인 | 상태 |
| --- | --- | --- |
| W1 | 1440·1024·768·390에서 내비게이션이 사이드바·레일·레일·하단 탭으로 바뀜 | 확인 불가 |
| W2 | 키보드만으로 오늘 → 기록 시작 → 정지 → 할 일 상세(두 번째 항목) 열기 | 확인 불가 |
| W3 | `/`, ⌘K, N, R, G 조합, `?`가 입력 칸 밖에서만 동작, IME 조합 중 무시, 설정에서 끌 수 있음 | 확인 불가 |
| W4 | compact 시트를 브라우저 뒤로 가기로 닫음, 없는 경로에서 catch-all 화면 | 확인 불가 |
| W5 | NVDA(Windows)·VoiceOver(macOS)로 랜드마크·제목·탭 이동 | 확인 불가 |

### 9-3. iOS

| # | 확인 | 상태 |
| --- | --- | --- |
| I1 | 노치·Dynamic Island 기기(세로)와 홈 버튼 기기, iPad(가로·세로)에서 상단 바·탭 바·기록 바·토스트가 safe area 안. iPhone이 가로로 돌아가지 않음(D14) | 확인 불가 |
| I2 | large title이 스크롤에 따라 inline 제목으로 바뀜 | 확인 불가 |
| I3 | 가장자리 밀기 뒤로(선택한 방법)가 탭 스택에서 동작, 시트 열림 상태와 각 탭 첫 화면에서 의도대로 | 확인 불가 |
| I4 | 바텀 시트 medium·large 전환, 아래로 끌어 닫기, 닫기 버튼 대체 | 확인 불가 |
| I5 | 키보드가 열리면 시트 하단 행동이 키보드 위, 입력 칸 안 가림, 입력 글자 확대 없음 | 확인 불가 |
| I6 | Dynamic Type xSmall~AX5에서 레이아웃 유지 | 확인 불가 |
| I7 | VoiceOver 로터(제목·랜드마크), 타임라인 블록 낭독, 탭 바 현재 위치 | 확인 불가 |
| I8 | 햅틱 3곳(`@capacitor/haptics` 설치 후), 시스템 햅틱 끔 존중 | 확인 불가 |
| I9 | iPad Split View 폭 변화에 따라 등급 전환, 화면 상태 유지 | 확인 불가 |
| I10 | 홈 화면 표시 이름 "Timebar Diary" | 확인 불가 |
| I11 | **iOS 14** 기기·시뮬레이터에서 셸·시트 높이가 주소창·키보드 변화에 맞음(`--vh` 대체, `100dvh` 의존 없음) | 확인 불가 |
| I12 | **iOS 14** 시트·대화상자·드로어가 열리면 뒤 요소가 VoiceOver·Tab에서 빠지고(`aria-hidden`+포커스 가두기), 닫으면 호출 요소로 포커스 복귀 | 확인 불가 |
| I13 | **iOS 14** 목록·상세 2분할이 컨테이너 쿼리 없이 창 크기 등급 미디어 쿼리로 올바르게 접힘(iPad Split View 포함) | 확인 불가 |

### 9-4. Android

| # | 확인 | 상태 |
| --- | --- | --- |
| A1 | Android 15(targetSdk 35) edge-to-edge에서 상단·하단이 시스템 바와 겹치지 않음, 제스처·3버튼 내비 모두 | 확인 불가 |
| A2 | 뒤로 가기 6단계 순서표대로 동작, 오늘 첫 화면에서 앱이 백그라운드로 | 확인 불가 |
| A3 | 예측형 뒤로 미리보기(Android 14+, 개발자 옵션) | 확인 불가 |
| A4 | IME가 열리면 입력 칸 보임, 하단 탭 숨김 | 확인 불가 |
| A5 | 360·412dp 폰, 폴더블 접기·펼치기, 태블릿 가로에서 bar·rail·drawer 전환과 상태 유지. 폰은 가로로 돌려도 세로 유지, 태블릿·펼친 폴더블은 회전(D14) | 확인 불가 |
| A6 | 기록 중에는 오늘 머리의 record 버튼이 숨고 기록 바가 하단 탭 위에 나타남(FAB 없음, 채택 안 함) | 확인 불가 |
| A7 | TalkBack 이동 순서(상단 → 본문 → 탭), 라벨, 48dp 터치 | 확인 불가 |
| A8 | 시스템 글꼴 크기 최대에서 레이아웃 | 확인 불가 |
| A9 | 다크 모드에서 시스템 바 아이콘 밝기, 스플래시·창 배경 색 | 확인 불가 |
| A10 | 런처 표시 이름 "Timebar Diary" | 확인 불가 |

### 9-5. Electron

| # | 확인 | 상태 |
| --- | --- | --- |
| E1 | 패키지 앱 첫 화면이 비지 않음(history 라우터 + `timebar://app`) | PASS(macOS 포장본, 2026-12-25 작업 1 뒤, IMP-077). Windows·Linux NOT_RUN |
| E2 | 최소 창 1024×700에서 expanded 레이아웃 | 확인 불가 |
| E3 | 앱 메뉴 가속키가 웹 단축키와 같은 동작, ⌘R 새로 고침과 충돌 없음 | 확인 불가 |
| E4 | 창 배경색이 모드와 일치(시작 깜빡임 없음) | 확인 불가 |

## 10. 확인 불가와 남은 결정

| 항목 | 상태 |
| --- | --- |
| iOS 가장자리 밀기 뒤로: 방법 A(네이티브 한 줄) 또는 B(웹 감지) | 결정 필요 |
| Capacitor 플러그인 4종(`app`·`keyboard`·`status-bar`·`haptics`) 설치 | 승인됨(D12). 설치는 구현 단계, 설치 전 라이선스 재확인 |
| Android에서 물결 애니메이션 없이 상태 레이어만 쓰기 | 결정 필요 |
| iOS 최소 버전 | **14 유지로 결정**(D13). 대체 구현은 4-6절. 대체의 실제 동작은 기기 확인 전 확인 불가 |
| 휴대폰 세로 고정, 태블릿·폴더블 회전 허용 | 결정됨(D14) |
| 그 밖에 iOS 15 이상에서 도입된 웹 기능(`<dialog>`, `:focus-visible` 등)의 iOS 14 동작 | 확인 불가. 4-6절 대체 사용, 기기에서 확인 |
| Android WebView의 `env(safe-area-inset-*)` 값과 Capacitor 7 edge-to-edge 옵션 동작 | 확인 불가 |
| 네이티브 API 주소 주입과 라우터 모드(감사 V1). Electron은 정해짐(빌드 때 주소 주입, history 라우터) | 선결 검증, [개편 계획](REDESIGN_PLAN.md) |
| 기록 중 Android 상태 알림·iOS Live Activity | 범위 밖 |
| 앱 아이콘·스플래시 그림(새 브랜드 표식) | Figma 00 페이지 결정 후 |
