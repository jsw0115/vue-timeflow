# 컴포넌트 명세 (UI 전면 개편 2단계 설계)

작성일 2026-12-18.

상태: 2단계 설계 제안(채택 전, 코드 변경 없음). Vue 컴포넌트 이름과 props는 구현 단계의 출발점을 보이려는 스케치이며 코드 파일은 만들지 않았다.

근거: 사용자 결정 2026-12-18(D1~D16, [디자인 시스템 근거](DESIGN_SYSTEM.md#근거), 아래 추가 결정), [UI 감사](UI_AUDIT.md) 3절의 컴포넌트 문제, `frontend/src/components`·`design-system/components.css`·`styles.css`의 현재 구현.

추가 사용자 결정(사용자 결정 2026-12-18, 2차·3차 질문. 이 문서에 영향이 있는 것만)

- D13 iOS 최소 버전 14 유지. 시트·대화상자·드로어·내비게이션은 `inert`·`dvh`·컨테이너 쿼리 없이 동작해야 한다(아래 1절 "iOS 14 대체", [플랫폼 가이드 4-6절](PLATFORM_DESIGN_GUIDE.md#4-6-ios-14-유지에-따른-대체-구현-d13)).
- D10 배지 없는 시연 화면 3개와 설정 구역 `billing`·`integrations`는 메뉴(더보기 목록 포함)에서 숨긴다. D6과 같은 방식이다.
- D9 플래너 기본 보기 월간, D11 Critical 선수정, D12 플러그인 4종 승인, D14 휴대폰 세로 고정, D15 관리자 개편 시기, D16 갓생 점수 통일은 컴포넌트 명세에 직접 영향이 없다. [개편 계획](REDESIGN_PLAN.md) 참고.

관련 문서

- 1단계 조사: [UI 감사](UI_AUDIT.md) · [현재 아키텍처](CURRENT_ARCHITECTURE.md) · [화면 목록](SCREEN_INVENTORY.md) · [개편 요구사항](REDESIGN_REQUIREMENTS.md)
- 2단계 설계: [디자인 시스템](DESIGN_SYSTEM.md) · [플랫폼 디자인 가이드](PLATFORM_DESIGN_GUIDE.md) · [정보구조](INFORMATION_ARCHITECTURE.md) · [개편 계획](REDESIGN_PLAN.md)
- Figma 02 Components 페이지: <https://www.figma.com/design/0hxZi5KhAQTsCOSTwW2FVF>. 값이 다르면 이 문서와 디자인 시스템 문서가 기준이다.

## 목차

- [표기 규칙](#표기-규칙)
- [1. 공통 규칙](#1-공통-규칙)
- [2. 컴포넌트 목록](#2-컴포넌트-목록)
- [3. 버튼](#3-버튼)
- [4. 입력](#4-입력)
- [5. 카드와 목록](#5-카드와-목록)
- [6. 겹쳐 뜨는 화면](#6-겹쳐-뜨는-화면)
- [7. 탭과 세그먼트](#7-탭과-세그먼트)
- [8. 메뉴·드롭다운·팝오버](#8-메뉴드롭다운팝오버)
- [9. 내비게이션](#9-내비게이션)
- [10. 타임라인](#10-타임라인)
- [11. 알림과 상태 표시](#11-알림과-상태-표시)
- [12. 로딩·빈·오류 상태](#12-로딩빈오류-상태)
- [13. 아바타와 칩](#13-아바타와-칩)
- [14. 기존 → 새 컴포넌트 대응표](#14-기존--새-컴포넌트-대응표)
- [15. 확인 불가와 남은 결정](#15-확인-불가와-남은-결정)

## 표기 규칙

- **확인한 사실**: 현재 소스에서 읽은 것. 경로를 함께 적는다. 수치는 [UI 감사](UI_AUDIT.md)와 [현재 아키텍처](CURRENT_ARCHITECTURE.md)의 grep 집계다.
- **제안**: 이 문서의 목표. 표시가 없으면 제안이다.
- **확인 불가**: 실기기·낭독으로 확인해야 하는 항목.
- 토큰 이름은 [디자인 시스템](DESIGN_SYSTEM.md)의 새 이름(`--c-*`, `--sp-*`, `--r-*`, `--t-*`, `--dur-*`)이다.

## 1. 공통 규칙

- **이름**: 모든 공통 컴포넌트는 `Tb` 접두(Timebar)를 쓴다. 위치는 `frontend/src/design-system/components/`(제안). 지금 `src/components`에 섞인 프리미티브와 도메인 패널(확인한 사실)을 이 위치로 나눈다.
- **한 벌**: 버튼 모양 한 벌, 카드 모양 한 벌, 모서리 단계 하나, 링크 모양 하나. 화면 전용 버튼 클래스(현재 30여 종, 확인한 사실)를 새로 만들지 않는다.
- **상태 7종**: default · hover · focus-visible · pressed · selected · disabled · loading. 해당하는 것만 정의하되 정의한 것은 세 모드(라이트·다크·고대비)에서 모두 구분돼야 한다.
- **눌림 영역**: `--hit-min`(web·iOS 44px, Android 48px) 이상. 눈에 보이는 크기가 작으면 눌림 영역만 키운다. 이웃 타깃 사이 8px 이상.
- **글자**: 컴포넌트 안 글자는 `tr()` 사전을 거친다(확인한 사실, `features/i18n/dictionary.mjs`). 문구를 바꾸면 사전도 같이 바꾼다([현재 아키텍처 10절](CURRENT_ARCHITECTURE.md#10-다국어-처리)).
- **iOS 14 대체(D13)**: 컴포넌트는 `inert`·`dvh`·컨테이너 쿼리·`popover` 속성에 기대지 않는다. (1) 높이는 `calc(var(--vh, 1vh) * 100)` 기본, `@supports (height: 100dvh)`에서만 `100dvh`로 덮는다(`-webkit-fill-available` 보조). (2) 겹쳐 뜨는 화면(`TbDialog`·`TbModal`·`TbBottomSheet`·`TbSidePanel overlay`·`TbPopover`)이 열리면 뒤 배경에 `aria-hidden="true"`를 붙이고, 열린 안에서 Tab 순환(포커스 가두기), 처음 포커스 이동, 닫을 때 호출 요소로 포커스 복귀를 한다. 이 동작은 공용 composable 하나(제안 이름 `useOverlayFocus`, 1단계 산출물)에 두고 폴리필 의존성은 추가하지 않는다. (3) 레이아웃 전환(2분할, 열 수)은 창 크기 등급 미디어 쿼리(600·840·1200)로 하고, 본문 폭 기준은 레일(72)·사이드바(240)를 더한 뷰포트 경계로 환산한다.
- **인라인 스타일 금지**: 정적 `style="…"` 589건(확인한 사실)을 새 컴포넌트 안에 다시 만들지 않는다. 위치 계산(타임라인 블록 top·height)만 `:style`을 허용한다.
- **라이브 영역**: 한 화면에 `role="status"` 영역은 하나(앱 셸의 공용 알림 영역)를 원칙으로 한다. 컴포넌트가 각자 `role="status"`를 두는 현재 방식(303회, 확인한 사실)을 줄인다. 오류는 필드 옆 글자 + `aria-describedby`로 알리고, 제출 실패 때만 오류 요약으로 포커스를 옮긴다.

## 2. 컴포넌트 목록

| # | 컴포넌트 | 묶음 | 대체하는 현재 구현(확인한 사실) |
| ---: | --- | --- | --- |
| 1 | `TbButton` | 버튼 | `.primary`, `.button-secondary`, `.modal-secondary`, `.button-text`, `button.review`, `.record` |
| 2 | `TbIconButton` | 버튼 | `.icon`, `.icon-button`, 글자 버튼 `×`·`‹` |
| 3 | `TbFab` | 버튼 | 채택하지 않음(2026-12-19, 3-3절). 번호는 그대로 두고 개수에서 뺀다 |
| 4 | `TbField` | 입력 | `.input-field`, `.input-field-help`, `.form-note` |
| 5 | `TbTextField` | 입력 | `<input>` 직접 사용 299건 |
| 6 | `TbTextarea` | 입력 | `<textarea>` 직접 사용 |
| 7 | `TbSelect` | 입력 | `<select>` 직접 사용 |
| 8 | `TbDateTimeField` | 입력 | `EventDateFields.vue`, 화면별 date·time 입력 |
| 9 | `TbSearchField` | 입력 | `ListFilterBar.vue` 검색, 화면별 검색 입력 |
| 10 | `TbCheckbox` | 입력 | `input[type=checkbox]` + `accent-color` |
| 11 | `TbRadioGroup` | 입력 | `input[type=radio]` 묶음 |
| 12 | `TbSwitch` | 입력 | `.toggle`(18), `.switch`(4) |
| 13 | `TbCard` | 카드·목록 | `.card` |
| 14 | `TbSelectableCard` | 카드·목록 | `.theme-card`, `.persona-option`, `.goal-option` 등 11종 이상 |
| 15 | `TbListGroup` | 카드·목록 | `.list`, 화면별 목록 묶음 |
| 16 | `TbListRow` | 카드·목록 | `.list .row`, 클릭 `div` 행 |
| 17 | `TbDialog` | 겹쳐 뜨는 화면 | `window.confirm()` 59건, `RescheduleDialog`, `OutboxLogoutDialog`, `LocalMigrationPrompt` |
| 18 | `TbModal` | 겹쳐 뜨는 화면 | `Modal.vue`(고정 720×740) |
| 19 | `TbBottomSheet` | 겹쳐 뜨는 화면 | `PermissionRequestView.vue`의 가짜 시트, 모바일의 `Modal.vue` |
| 20 | `TbSidePanel` | 겹쳐 뜨는 화면 | `SidePanel.vue`(Modal 안 알림 패널), 화면별 `.detail` |
| 21 | `TbTabs` | 탭 | `aria-pressed` 탭(예 `CareerDocsView.vue`) |
| 22 | `TbSegmented` | 탭 | `.segmented-tab`, `.tabs`, `.filter`, `.compose-tabs` |
| 23 | `TbMenu` | 메뉴 | 행마다 텍스트 버튼 4개(예 `RoutineListView.vue`) |
| 24 | `TbPopover` | 메뉴 | `HelpPopover.vue`, `TermHint.vue` |
| 25 | `TbTopBar` | 내비게이션 | `App.vue` 헤더, `SubPageHeader.vue` |
| 26 | `TbPageHeader` | 내비게이션 | `PageActions.vue`, 본문 안 주 행동 |
| 27 | `TbBottomTabBar` | 내비게이션 | 없음(모바일 햄버거 드로어) |
| 28 | `TbNavRail` | 내비게이션 | 없음(태블릿에서 248px LNB) |
| 29 | `TbSidebar` | 내비게이션 | `App.vue` LNB 48항목 |
| 30 | `TbBreadcrumb` | 내비게이션 | 없음 |
| 31 | `TbTimeRuler` | 타임라인 | `PlannerDailyView.vue` 시간표 |
| 32 | `TbPlanBlock` | 타임라인 | 같은 파일의 점선 `div` 블록 |
| 33 | `TbActualBlock` | 타임라인 | 같은 파일의 실선 `div` 블록 |
| 34 | `TbNowLine` | 타임라인 | 같은 파일의 현재 시각 선 |
| 35 | `TbRecordingBar` | 타임라인 | `.record.record-on`, `useRecording.js` 표시부 |
| 36 | `TbToast` | 알림 | 없음 |
| 37 | `TbBanner` | 알림 | `StorageNote.vue`, `NoticeBanner.vue` 띠, `.callout`(14), `.sample-label`(22) |
| 38 | `TbBadge` | 알림 | `.badge`(75), `.icon-badge`, `.nav-status`, 안 읽음 배경색 |
| 39 | `TbSaveStatus` | 알림 | `SaveStatus.vue` |
| 40 | `TbStateView` | 상태 | `ListLoadState.vue`, `.empty-state`(154), 화면별 "불러오는 중" 60여 파일 |
| 41 | `TbAvatar` | 아바타·칩 | 화면별 프로필 이미지·이니셜 |
| 42 | `TbChip` | 아바타·칩 | `.tag`(103), `.pill`(9), `.chip`(6), `PersonTag.vue`, 다이어리 태그 삭제 `div` |

**공통 컴포넌트 41개**(3번 `TbFab`은 채택하지 않아 세지 않는다). 아이콘은 새 컴포넌트를 만들지 않고 `AppIcon.vue`를 유지한다(글자 폴백만 제거, [디자인 시스템 9절](DESIGN_SYSTEM.md#9-아이콘)). 괄호 숫자는 `.vue` 템플릿의 `class` 속성 grep 횟수다(2026-12-18).

## 3. 버튼

### 3-1. TbButton

- **목적**: 화면 안의 모든 글자 버튼. 변형 다섯 개로 우선순위를 나타낸다.
- **해부도**: [앞 아이콘 20] + 라벨 + [뒤 아이콘 20 또는 진행 표시]. 아이콘과 라벨 사이 `--sp-8`.
- **변형**

| 변형 | 채움 | 글자 | 경계 | 쓰는 곳 | 한 화면 개수 |
| --- | --- | --- | --- | --- | --- |
| `primary` | `--c-ink` | `--c-on-ink` | 없음 | 화면의 주 행동(저장, 계획 추가) | 1 |
| `record` | `--c-signal` | `--c-on-signal` | 없음 | "지금부터 기록"·"기록 시작"만 | 1, 신호색 면과 합쳐 1 |
| `secondary` | `--c-surface` | `--c-ink` | 1px `--c-line-strong` | 취소, 보조 행동 | 제한 없음 |
| `ghost` | 없음 | `--c-ink` | 없음 | 목록 안 문맥 행동, "더 보기" | 제한 없음 |
| `destructive` | `--c-danger` | `--c-on-ink` | 없음 | 확인 대화상자 안 삭제 실행만 | 1 |

- `destructive`는 목록 위에 바로 두지 않는다. 목록·화면에서 삭제는 `ghost` + 휴지통 아이콘 또는 메뉴 항목이고, 실행은 `TbDialog` 안에서 한다.
- **크기**: `md` 높이 `--control-h` 44px, 좌우 `--sp-16`, `--t-body-strong`, `--r-6`. `dense` 36px, 좌우 `--sp-12`, `--t-label`. `dense`는 `pointer: fine`이고 expanded 이상일 때만 허용하고, 터치 기기에서는 자동으로 `md`가 된다. `block`은 폭 100%(compact 시트·대화상자 하단).
- **상태**: hover = ink 6% 덧칠(primary는 `--c-ink-2`, record는 `--c-signal-hover`). focus-visible = 2px ink 링 + 2px 간격. pressed = ink 10% 덧칠, 크기·위치 그대로. disabled = `--c-disabled-bg`·`--c-disabled-fg`, 이유 글자를 버튼 아래 `TbField` 도움말 자리 또는 `aria-describedby`로. loading = 폭 고정, 라벨을 진행형("저장하는 중")으로, 앞 아이콘 자리에 진행 표시, `aria-busy="true"`, 두 번 누름 막음.
- **접근성**: 네이티브 `<button>` 또는 이동이면 `<a>`(`to` 속성). 아이콘만 있는 버튼은 만들지 않는다(→ `TbIconButton`). 비활성은 이유를 말할 수 있게 `aria-disabled="true"`를 기본으로 하고, 제출 중 중복만 `disabled`.
- **플랫폼**: iOS pressed는 덧칠 대신 투명도 .7(HIG 관례). Android pressed는 상태 레이어(ink 10%)만 쓰고 물결(ripple) 애니메이션은 쓰지 않는다(브랜드 결정, M3와의 차이로 기록). 웹 데스크톱은 hover가 있고 터치 기기는 hover 규칙을 `@media (hover: hover)` 안에 둔다.
- **대체**: `.primary`, `.button-secondary`, `.modal-secondary`(pill 모양 포함), `.button-text`, `button.review`, `.record`(보조 버튼 모양 + 강조색 글자, 감사 H4), 클래스 없는 버튼 79개.
- **props 스케치**: `variant: 'primary'|'record'|'secondary'|'ghost'|'destructive' = 'secondary'`, `size: 'md'|'dense' = 'md'`, `icon?: string`, `iconEnd?: string`, `loading = false`, `disabled = false`, `disabledReason?: string`, `block = false`, `type: 'button'|'submit' = 'button'`, `to?: RouteLocation`.

### 3-2. TbIconButton

- **목적**: 글자 없이 아이콘만 있는 행동(닫기, 더보기, 검색, 알림).
- **해부도**: 눌림 영역 `--hit-min` 정사각 + 가운데 아이콘 20(탭 바 24). 배지가 있으면 오른쪽 위에 `TbBadge`.
- **변형**: `plain`(배경 없음, 기본), `outlined`(1px `--c-line-strong`, 툴바 안 경계가 필요할 때), `toggle`(켜짐 = 채운 아이콘 + `aria-pressed="true"`).
- **상태**: TbButton과 같다. 켜짐은 색이 아니라 채운 모양으로 알린다.
- **접근성**: `aria-label` 필수(prop `label` 필수로 강제). 데스크톱은 hover·포커스 때 같은 글자의 툴팁(`TbPopover` tooltip 변형)을 보인다. 펼치는 버튼은 `aria-expanded`·`aria-controls`.
- **플랫폼**: iOS 내비게이션 바 버튼은 아이콘 대신 글자("완료", "취소")를 쓰는 곳이 있다(9절 TbTopBar). Android는 48dp.
- **대체**: `.icon`·`.icon-button`(40px 원형, 확인한 사실), `Modal.vue`의 `×` 글자, 글자 버튼 29개.
- **props 스케치**: `icon: string`(필수), `label: string`(필수), `variant: 'plain'|'outlined'|'toggle' = 'plain'`, `pressed?: boolean`, `badge?: number|'dot'`, `expanded?: boolean`, `controls?: string`.

### 3-3. TbFab (채택하지 않음)

- **결정(2026-12-19)**: 만들지 않는다. Android 오늘 화면도 다른 플랫폼처럼 머리의 `TbButton record`가 "지금부터 기록"을 맡는다. 번호를 유지하려고 절 제목만 남기고 이전 제안(해부도·상태·props)은 지웠다.
- **이유**: (1) 같은 행동이 오늘 화면 머리에 이미 있어 못 하는 일이 없다. (2) 떠 있는 버튼은 DESIGN.md App shell의 "떠 있는 대화 버튼은 없앤다" 방향과 어긋난다. (3) 신호색 면은 한 화면에 하나이고 기록이 시작되면 기록 중 막대가 그 면을 차지한다. FAB를 두면 스크롤 줄어듦과 기록 중 교체를 따로 설계·검증해야 하는데 얻는 것은 같은 행동의 위치 이동뿐이다.
- **확인하지 못한 것**: Android 실기에서 머리 버튼이 FAB보다 불편한지 측정하지 않았다(확인 불가).
- **다시 검토할 조건**: Android 실기 확인에서 오늘 화면 머리 버튼의 접근이 문제로 드러날 때. 그때는 새 제안으로 다시 쓴다.

## 4. 입력

### 4-1. TbField(입력 공통 틀)

- **목적**: 모든 입력에 라벨·도움말·오류를 같은 자리, 같은 연결로 붙인다.
- **해부도**: 라벨(`--t-label`, 600, ink) → `--sp-8` → 입력 → `--sp-8` → 도움말 또는 오류(`--t-caption`이 아니라 `--t-label` 14px, 본문급 정보라서). 필수 표시는 라벨 뒤 "(필수)" 글자. 선택 항목이 많은 폼은 반대로 "(선택)"만 쓴다.
- **오류**: 오류 아이콘 16 + 원인과 고칠 방법 한 문장("시작 시각이 끝 시각보다 늦어요. 시작을 10:00 앞으로 바꿔 주세요"). 입력 테두리 2px `--c-danger`. 글자·아이콘·테두리 셋으로 알린다(감사 B5).
- **접근성**: 라벨 `for`·`id` 연결, 도움말과 오류를 `aria-describedby`로 함께 연결, 오류면 `aria-invalid="true"`. 오류 시점은 제출할 때와 칸을 벗어날 때(입력 중에는 알리지 않음). 제출 실패 시 오류가 2개 이상이면 폼 위 오류 요약(`TbBanner danger`, 항목마다 필드로 가는 링크)으로 포커스를 옮긴다.
- **대체**: `.input-field`, `.input-field-help[data-state]`(122회) 대 `aria-invalid`(27회) 불일치, `.form-note`(124).
- **props 스케치**: `label`, `help?`, `error?`, `required = false`, `optional = false`, `id?`(없으면 `useId`).

### 4-2. TbTextField · TbTextarea · TbSearchField

| 항목 | TbTextField | TbTextarea | TbSearchField |
| --- | --- | --- | --- |
| 높이 | `--control-h` 44 | 최소 3줄(96px), 내용에 따라 최대 12줄까지 늘어남 | 44 |
| 모양 | `--c-surface`, 1px `--c-line-strong`, `--r-6`, 좌우 `--sp-12`, `--t-body` 16px | 같음, 위아래 `--sp-12` | 앞 `search` 아이콘, 값이 있으면 뒤 지우기 `TbIconButton` |
| 상태 | hover 경계 ink, focus 2px ink 링, 비활성 `--c-disabled-*`, 읽기 전용은 경계 `--c-line` + 배경 sunken | 같음 | 결과 수를 공용 알림 영역에 "결과 12개" 한 번 알림 |
| 키보드 속성 | `type`·`inputmode`·`autocomplete`·`enterkeyhint` 지정 | | `type="search"`, `enterkeyhint="search"`, Esc로 지우기 |
| 글자 수 | 최대 길이가 있으면 오른쪽 아래 "12/40"(tnum) | 같음 | |

- 자리표시 글자(placeholder)는 예시만 쓰고 라벨 대신 쓰지 않는다.
- **플랫폼**: 모바일 글자 16px(iOS 확대 방지). Android는 IME 높이만큼 내용이 밀리고 포커스 칸이 보이도록 스크롤([플랫폼 가이드](PLATFORM_DESIGN_GUIDE.md)).
- **props 스케치**: `modelValue`, `type`, `inputmode?`, `autocomplete?`, `maxlength?`, `readonly`, `disabled` + TbField props.

### 4-3. TbSelect

- **목적**: 정해진 목록에서 값 하나 고르기(카테고리, 반복 주기).
- **해부도**: TbTextField 모양 + 뒤 `chevronDown`.
- **플랫폼**: compact 창과 iOS·Android 앱에서는 네이티브 `<select>`를 써서 운영체제 선택기(iOS 휠·Android 목록)를 띄운다. 웹 expanded 이상에서 항목에 색·아이콘이 필요하면 `role="combobox"` + `listbox` 목록(키보드 ↑↓, Enter, Esc, 첫 글자 이동)을 쓴다.
- **대체**: 화면별 `<select>`.
- **props 스케치**: `modelValue`, `options: { value, label, icon?, color? }[]`, `native: 'auto'|'always'|'never' = 'auto'`.

### 4-4. TbDateTimeField

- **목적**: 날짜·시각·기간 입력. 이 제품에서 가장 자주 쓰는 입력이다.
- **해부도**: [날짜 칸] [시작 시각] – [끝 시각] + 아래 소요 시간 "1시간 30분"(tnum, muted). 모든 숫자 tnum.
- **변형**: `date`, `time`, `datetime`, `range`(시작·끝, 하루 종일 스위치).
- **규칙**: 시각은 15분 단위 제안 목록 + 직접 입력. 끝이 시작보다 앞서면 오류 대신 "다음 날 01:00까지"로 해석해 보여 주고 확인받는다(하루 경계 설정 존중). 날짜 형식은 `2026. 12. 18.(금)`처럼 사전의 지역 형식을 따른다.
- **플랫폼**: 앱과 compact 창은 네이티브 `<input type="date|time">`(운영체제 선택기). 데스크톱은 직접 입력 + 달력 팝오버(`TbPopover`). 기존 `EventDateFields.vue`의 검증 로직은 유지한다.
- **접근성**: 시작·끝을 `fieldset` + `legend`("시간")로 묶고 소요 시간은 `aria-live`가 아닌 도움말로 연결.
- **props 스케치**: `mode: 'date'|'time'|'datetime'|'range'`, `start`, `end?`, `allDay?`, `step = 15`, `dayBoundary?`.

### 4-5. TbCheckbox · TbRadioGroup · TbSwitch

| 항목 | TbCheckbox | TbRadioGroup | TbSwitch |
| --- | --- | --- | --- |
| 목적 | 여러 개 고르기, 할 일 완료 | 하나 고르기(2~6개) | 즉시 적용되는 켜기·끄기 설정 |
| 모양 | 20px 상자, 1.5px `--c-line-strong`, `--r-4`. 체크 = ink 채움 + `--c-on-ink` 체크 | 20px 원, 선택 = ink 고리 + 가운데 점 | 44×24 트랙, `--r-full`. 켜짐 = ink 트랙 + `--c-on-ink` 손잡이 + 트랙 안 체크 아이콘(다크에서도 손잡이와 트랙 대비 16:1 이상). 꺼짐 = sunken 트랙 + 경계 |
| 눌림 영역 | 라벨 포함 행 전체, 최소 `--hit-min` | 같음 | 라벨 포함 행 전체 |
| 할 일 완료 | 체크 + 제목 줄긋기 + muted 글자. 완료 색으로 녹색을 쓰지 않는다 | | |
| 접근성 | 네이티브 `input[type=checkbox]`, 부분 선택 `indeterminate` | `fieldset` + `legend`, 네이티브 radio(화살표 키 이동) | `<button role="switch" aria-checked>` 또는 `input[type=checkbox][role=switch]` |
| 플랫폼 | 같음 | 같음 | iOS는 HIG 스위치 비율(51×31pt)에 가깝게 `data-platform="ios"`에서 52×32, Android는 M3(52×32dp, 손잡이 아이콘) |
| 대체 | `accent-color` 체크박스, 동그란 완료 체크(`components.css`) | 라디오 카드 일부 | `.toggle`, `.switch` |

- 저장 버튼이 있는 폼 안에서는 스위치가 아니라 체크박스를 쓴다(스위치는 즉시 적용 의미).

## 5. 카드와 목록

### 5-1. 언제 카드를 쓰지 않는가

카드는 **서로 다른 종류의 독립 단위**(돌아보기의 수치 묶음, 더보기의 계정 요약)에만 쓴다. 같은 종류가 반복되면 `TbListGroup` + `TbListRow`를 쓴다. 카드 안에 카드를 넣지 않는다(최대 두 겹). 현재 홈 위젯 13종을 카드로 늘어놓은 구성(감사 H1·H2)은 오늘 화면에서 목록 그룹 2개(할 일, 루틴)로 줄인다.

### 5-2. TbCard

- **해부도**: `--c-surface`, 1px `--c-line`, `--r-10`, 안쪽 `--pad-group`. 머리(제목 `--t-title-3` + 뒤 ghost 행동 하나) → 본문 → 선택적 발.
- **상태**: 기본은 조작 불가. 카드 전체가 링크면 제목을 `<a>`로 하고 가상 요소로 눌림 영역을 카드 전체로 넓힌다. hover는 경계 `--c-line-strong`, 들림·그림자 없음.
- **대체**: `.card`(현재 `--radius-lg` 14px).
- **props 스케치**: `title?`, `to?`, `as = 'section'`.

### 5-3. TbSelectableCard

- **목적**: 시각 미리보기가 필요한 하나 고르기(테마 모드 3개, 온보딩 유형).
- **해부도**: TbCard + 오른쪽 위 라디오 표시 + 미리보기 + 이름 + 한 줄 설명.
- **선택**: 2px ink 테두리 + 채운 라디오 점 + "선택됨" 글자(sr-only 아님, 보이는 caption). 색만으로 알리지 않는다.
- **접근성**: 안쪽은 네이티브 `input[type=radio]`, 카드는 `<label>`. 묶음은 `fieldset`.
- **대체**: `.theme-card`, `.persona-option`, `.goal-option` 등 11종 이상(감사 B3).
- **props 스케치**: `modelValue`, `value`, `name`, `title`, `description?`, 슬롯 `preview`.

### 5-4. TbListGroup

- **해부도**: 선택적 그룹 제목(`--t-label`, muted, 위 `--sp-24` 아래 `--sp-8`) → `--c-surface` 상자(1px `--c-line`, `--r-10`) 안에 행들, 행 사이 1px `--c-line`(앞 여백 `--sp-16`부터). 그룹 아래 선택적 설명 caption.
- **변형**: `inset`(상자, 기본), `plain`(상자 없이 행과 구분선만, 전체 폭 목록·데스크톱 표).
- **플랫폼**: iOS는 `inset`이 설정 앱의 inset grouped 목록과 같은 모습. Android는 `plain`을 기본으로 하고 그룹 제목을 M3 subheader처럼 쓴다. 웹은 창 등급으로 고른다(compact `inset`, expanded 이상 `plain`).
- **props 스케치**: `title?`, `footnote?`, `variant: 'inset'|'plain'`, `as = 'ul'`.

### 5-5. TbListRow(키보드로 쓸 수 있는 행)

- **목적**: 할 일·일정·메모·알림·설정 항목 한 줄. 감사 A1·F1(할 일 행이 클릭 `div`, 상세는 늘 첫 항목)을 고치는 핵심 컴포넌트다.
- **해부도**: [앞 요소: 체크박스·아바타·아이콘·카테고리 막대] [본문: 제목 `--t-body` + 메타 `--t-label` muted(시각은 tnum)] [뒤 요소: 값·배지·`chevronRight`·`moreVertical` 메뉴]. 높이 `--row-h` 56(두 줄 72), 위아래 `--row-pad-y`, 좌우 `--sp-16`.
- **눌림 구조**: 행의 주 행동은 하나다. 본문 영역이 `<a>`(상세 이동) 또는 `<button>`(같은 화면 패널 열기)이다. 앞 체크박스와 뒤 메뉴 버튼은 각자 독립된 조작이며 행 링크 안에 넣지 않는다(중첩 조작 금지).
- **목록·상세 2분할(expanded 이상)**: 행을 누르면 오른쪽 상세가 **그 행**을 보이고 URL에 선택을 남긴다(`/tasks?id=…` 등, 경로 결정은 [정보구조](INFORMATION_ARCHITECTURE.md)). 선택 행은 `aria-current="true"` + sunken 배경 + 왼쪽 2px ink 막대. compact·medium에서는 같은 행이 상세 화면으로 이동한다.
- **상태**: hover 덧칠, focus-visible 링(행 안쪽 2px), pressed 덧칠, selected(위), 기록 중 행은 `--c-signal-tint` + 왼쪽 2px signal + "기록 중" 글자.
- **보조 행동**: 행마다 텍스트 버튼을 늘어놓지 않는다(감사 3-6절 루틴 4개). 자주 쓰는 하나는 뒤 아이콘 버튼, 나머지는 `TbMenu`.
- **스와이프**: iOS는 왼쪽 밀기로 "완료"·"삭제"를 보일 수 있다(선택 기능). 같은 행동이 늘 메뉴에도 있어야 한다. Android·웹은 스와이프를 쓰지 않는다.
- **접근성**: 목록은 `<ul>`·`<li>`. 행의 접근 이름은 제목 + 핵심 메타("기획서 초안, 오늘 15:00 마감"). 체크박스 이름은 "기획서 초안 완료". 메뉴 버튼 이름은 "기획서 초안 행동 더 보기". 화살표 키 탐색(roving tabindex)은 쓰지 않고 Tab 순서를 따른다(행 수가 많은 표에서만 별도 검토).
- **대체**: `.list .row`, `.row.picked`, `TaskListView.vue:46,80` 클릭 행, D-Day 카드·약관 행 클릭 `div`(감사 A1).
- **props 스케치**: `title`, `meta?`, `to?`, `selected = false`, `recording = false`, 슬롯 `leading`, `trailing`, `actions?: MenuItem[]`.

## 6. 겹쳐 뜨는 화면

### 6-1. 무엇을 언제 쓰나

| 상황 | compact | medium | expanded·large |
| --- | --- | --- | --- |
| 되돌릴 수 없는 행동 확인, 짧은 결정 | `TbDialog` | `TbDialog` | `TbDialog` |
| 만들기(+) 종류 고르기, 필터, 짧은 폼(계획 추가) | `TbBottomSheet` | `TbBottomSheet` | `TbPopover` 또는 `TbModal sm` |
| 긴 폼(일정 편집, 다이어리 작성) | 전체 화면 `TbModal full` | `TbModal md` | `TbModal md` |
| 비교·문서 미리보기 | 전체 화면 | `TbModal lg` | `TbModal lg` |
| 목록 항목 상세 | 새 화면 | 새 화면 | `TbSidePanel`(비모달, 2분할) |
| 알림 목록 | 새 화면(`/notifications`) | 새 화면 | 헤더 종에서 여는 `TbPopover`(최근 20개 + "모두 보기"). 규칙은 [정보구조 3-3절](INFORMATION_ARCHITECTURE.md#3-3-알림멘션) |

브라우저 기본 `window.confirm()`은 모두 `TbDialog`로 바꾼다(감사 B6, 59건).

### 6-2. TbDialog

- **해부도**: 제목(`--t-title-3`, 질문형) → 본문(결과 설명, 무엇이 사라지고 되돌릴 수 있는지) → 행동(오른쪽 정렬: 취소 `secondary` + 실행 `primary` 또는 `destructive`). 폭 400px(compact는 화면 폭 − 32), `--r-16`, `--c-surface`, `--shadow-modal`, `--c-scrim`.
- **문구 예**: 제목 "'아침 운동' 루틴을 삭제할까요?" 본문 "지난 기록 42개도 함께 지워져요." 버튼 "루틴 삭제" / "취소". 휴지통으로 가는 경우에만 "휴지통에서 되돌릴 수 있어요"를 덧붙인다(실제 동작을 확인한 뒤 쓴다).
- **접근성**: 네이티브 `<dialog>` + `showModal()`(현재 `Modal.vue` 방식 유지)를 쓰되, `<dialog>`가 없는 오래된 iOS(iOS 14 유지, D13)에서는 `role="dialog"`·`aria-modal="true"` 컨테이너 + 뒤 배경 `aria-hidden` + 포커스 가두기로 같은 동작을 낸다(1절 iOS 14 대체). `role="alertdialog"`(파괴적 확인), `aria-labelledby`·`aria-describedby`. 처음 포커스는 취소 버튼(파괴적일 때) 또는 실행 버튼. Esc는 취소. 닫으면 연 버튼으로 포커스 복귀, 그 버튼이 사라졌으면 목록의 다음 항목으로.
- **플랫폼**: iOS는 버튼을 가로 두 칸 같은 폭으로, Android는 M3 대화상자처럼 오른쪽 정렬 글자 버튼 모양에 가깝게(우리 `ghost` 변형) 둔다. 내용 규칙은 같다.
- **대체**: `window.confirm()` 59건, `RescheduleDialog.vue`, `OutboxLogoutDialog.vue`, `LocalMigrationPrompt.vue`.
- **props 스케치**: `title`, `description`, `confirmLabel`, `cancelLabel = '취소'`, `tone: 'default'|'destructive'`, `open`, 이벤트 `confirm`·`cancel`. 함수형 호출 `await tbConfirm({...})`도 제공해 `confirm()` 치환을 쉽게 한다.

### 6-3. TbModal

- **크기**: `sm` 400, `md` 560, `lg` 800 폭. 높이는 내용에 맞추고 최대 `calc(var(--vh, 1vh) * 100 − 48px)`(지원하면 `100dvh − 48px`, D13). `full`은 compact 창에서 자동(화면 전체, 위 safe-area 포함). 현재 하나뿐인 고정 크기 720×740(확인한 사실, `Modal.vue`)을 없앤다.
- **해부도**: 머리(제목 + 닫기 `TbIconButton`, compact full에서는 왼쪽 "취소"·오른쪽 "저장" 글자 버튼) → 선택적 툴바 → 본문(스크롤) → 발(행동). 머리·발은 고정, 본문만 스크롤, 스크롤 중일 때만 1px 구분선.
- **동작**: 현재 `Modal.vue`의 `showModal`, Esc 닫기, 바깥 누르기 닫기, 포커스 복귀, `EditPresence` 슬롯을 유지한다. 저장하지 않은 입력이 있으면 Esc·바깥 누르기·뒤로 가기 때 `TbDialog`로 "작성 중인 내용을 버릴까요?"를 묻는다.
- **대체**: `Modal.vue`(50개 파일 사용), `.modal-card.wide`, 알림 패널의 이중 머리(감사 D3).
- **props 스케치**: `title`, `size: 'sm'|'md'|'lg' = 'md'`, `fullOnCompact = true`, `dirty = false`, `editResource?`, 슬롯 `toolbar`·`footer`.

### 6-4. TbBottomSheet

- **해부도**: 위 모서리 `--r-16`, 손잡이 막대(36×4, `--c-line-strong`, 장식), 제목, 본문, 선택적 하단 고정 행동(+ 아래 safe-area). 배경 `--c-surface`(다크 `--c-surface-raised`).
- **높이 단계(detent)**: `medium`(화면 높이 50%), `large`(위 safe-area + 8px 남김). 내용이 짧으면 내용 높이. 끌어 올리기·내리기로 단계 전환, 아래로 끌면 닫기.
- **접근성**: `<dialog>` 모달(iOS 14에서는 `role="dialog"`·`aria-modal` + 뒤 배경 `aria-hidden` + 포커스 가두기, 1절). 최대 높이(`large` detent)는 `--vh` 기준(D13). 끌기 대신 쓸 수 있는 닫기 버튼과 "크게 보기" 버튼을 둔다. 손잡이는 `aria-hidden`. 열리면 제목으로 포커스.
- **플랫폼**: iOS는 HIG 시트(medium·large detent)와 같은 비율. Android는 M3 modal bottom sheet(손잡이 막대, 위 모서리 28dp가 기준이지만 우리 `--r-16`을 쓴다). 웹 medium 이상에서는 같은 내용을 `TbPopover` 또는 `TbModal sm`으로 띄운다.
- **대체**: `PermissionRequestView.vue`의 가짜 시트, 모바일에서 화면을 덮는 `Modal.vue`, `PostComposer`·`QuickCapture`의 모달.
- **props 스케치**: `title`, `detents: ('medium'|'large')[] = ['medium','large']`, `initial = 'medium'`, `dismissible = true`, 슬롯 `actions`.
- **지금 구현(DEC-316)**: 600px 미만에서 손잡이·머리를 아래로 끌어 닫는다. 끌어서 단계(detent)를 바꾸지는 않는다. 겹쳐 뜨는 화면이 열려 있는 동안 뒤 화면 스크롤을 막는다.

### 6-5. TbSidePanel

- **목적**: expanded 이상에서 목록 옆 상세(비모달). 알림은 이 컴포넌트가 아니라 헤더 팝오버다([정보구조 3-3절](INFORMATION_ARCHITECTURE.md#3-3-알림멘션)).
- **해부도**: 폭 expanded 360 / large 400, 왼쪽 1px `--c-line`, 머리(제목 + 닫기) → 본문.
- **변형**: `inline`(2분할 상세, 레이아웃 안, 그림자 없음, 포커스 가둠 없음), `overlay`(오른쪽에서 진입 `--dur-enter`, `--c-scrim`, 포커스 가둠. 현재 정해진 사용처 없음, 필요할 때만).
- **접근성**: `inline`은 `<aside aria-label="할 일 상세">` 영역, `overlay`는 `<dialog>`(iOS 14에서는 1절 대체). 닫혀 있을 때는 DOM에서 빼거나 `aria-hidden="true"` + `visibility: hidden`으로 탭 순서·보조기술에서 뺀다(`inert`는 iOS 14에 없어 쓰지 않음, D13. 감사 A2 드로어 문제 재발 방지). 열린 동안은 뒤 배경에 `aria-hidden`, 포커스 가둠, Esc·스크림 닫기, 호출 요소로 포커스 복귀.
- **대체**: `SidePanel.vue`(Modal 안 알림·채팅 분기, 채팅 분기는 호출부 없음), 화면별 `.detail`과 1150px 이하 `display:none`(감사 M3).
- **props 스케치**: `title`, `variant: 'inline'|'overlay'`, `open`, `width?`.

## 7. 탭과 세그먼트

| 항목 | TbTabs | TbSegmented |
| --- | --- | --- |
| 목적 | 같은 화면에서 다른 내용 패널 바꾸기(기록의 할 일·루틴·메모·다이어리, 경력 문서 탭) | 같은 내용의 보기·필터 바꾸기(주·월·연, 전체·안 읽음) |
| 모양 | 글자 탭 줄, 선택 = ink 글자 600 + 아래 2px ink 막대, 줄 아래 1px `--c-line` | `--c-surface-sunken` 트랙(`--r-6`) 안 항목, 선택 = `--c-surface` 항목 + 1px `--c-line-strong` + 600 |
| 개수 | 2~5. 넘으면 가로 스크롤(compact), 그 이상은 정보구조를 다시 본다 | 2~4 |
| 높이 | `--hit-min` | `--hit-min`(데스크톱 `--control-h-dense` 허용) |
| 의미 | `role="tablist"`·`tab`·`tabpanel`, ←→ 이동, Home·End, 자동 활성화 | 결과가 같은 자리 내용을 바꾸면 `radiogroup`(네이티브 radio), 화면 URL이 바뀌면 링크 목록 + `aria-current` |
| 전환 모션 | 패널 cross-fade `--dur-state` | 없음 |
| 플랫폼 | iOS는 화면 위 세그먼트 모양을 선호하므로 `data-platform="ios"`에서 기록 화면 탭을 TbSegmented 모양으로 그린다(의미는 tablist 유지). Android는 M3 primary tabs 모양 그대로 | 같음 |
| 대체 | `aria-pressed` 버튼 탭(감사 3-6절 `CareerDocsView.vue`) | `.segmented-tab`, `.tabs`, `.filter`, `.compose-tabs` |
| props 스케치 | `modelValue`, `tabs: { id, label, count? }[]`, 슬롯 `panel-<id>` | `modelValue`, `options: { value, label, icon? }[]`, `mode: 'radio'|'link'` |

현재 `role="tablist"` 사용은 0건이다(확인한 사실, 2026-12-18 grep).

## 8. 메뉴·드롭다운·팝오버

### 8-1. TbMenu

- **목적**: 행동 목록(행 더보기, 정렬 방법, 프로필 메뉴). 값 고르기는 `TbSelect`.
- **해부도**: `--c-surface`(다크 raised), 1px `--c-line`, `--r-10`, `--shadow-overlay`, 위아래 `--sp-4`. 항목 높이 `--hit-min`(데스크톱 40), 앞 아이콘 20 + 라벨 + 뒤 단축키 글자(데스크톱). 파괴적 항목은 맨 아래, 구분선 뒤, `--c-danger` 글자 + 아이콘.
- **접근성**: 트리거 `aria-haspopup="menu"`·`aria-expanded`, `role="menu"`·`menuitem`, ↑↓ 이동, Home·End, 첫 글자 이동, Enter 실행, Esc 닫고 트리거로 포커스 복귀, Tab은 닫기.
- **플랫폼**: compact 창과 앱에서는 같은 항목을 `TbBottomSheet`(행동 시트)로 띄운다. iOS는 HIG 행동 시트처럼 아래에 "취소"를 따로 둔다. Android는 M3 메뉴처럼 트리거 근처에 띄워도 된다(medium 이상).
- **props 스케치**: `items: { id, label, icon?, shortcut?, tone?: 'danger', disabled? }[]`, `placement = 'bottom-end'`, `sheetOnCompact = true`.

### 8-2. TbPopover

- **목적**: 비모달 보조 정보(용어 설명, 도움말, 데스크톱 달력, 아이콘 버튼 툴팁).
- **변형**: `popover`(눌러서 열기, 안에 조작 가능), `tooltip`(hover·포커스로 열림, 글자만, 조작 없음, 지연 500ms).
- **접근성**: `popover`는 트리거 `aria-expanded`·`aria-controls`, Esc·바깥 누르기 닫기, 포커스는 트리거에 남김. `tooltip`은 `aria-describedby`로 연결하고 터치 기기에서는 쓰지 않는다(정보가 툴팁에만 있으면 안 됨).
- **구현 메모**: HTML `popover` 속성은 iOS 17 이상이라 최소 iOS 14(확인한 사실, 감사 4절)에서는 쓸 수 없다. 자체 위치 계산을 쓴다(최소 버전은 14 유지로 결정, D13).
- **대체**: `HelpPopover.vue`, `TermHint.vue`.
- **props 스케치**: `variant: 'popover'|'tooltip'`, `placement`, 슬롯 `trigger`·`default`.

## 9. 내비게이션

목적지 다섯 개(오늘 · 플래너 · 기록 · 돌아보기 · 더보기)와 순서는 모든 플랫폼이 같다(D2). 구조 근거는 [정보구조](INFORMATION_ARCHITECTURE.md)를 따른다.

| 창 등급 | 1차 내비게이션 | 상단 |
| --- | --- | --- |
| compact | `TbBottomTabBar` | `TbTopBar` |
| medium | `TbNavRail` | `TbTopBar` |
| expanded | `TbNavRail` + 목록·상세 | `TbTopBar` |
| large | `TbSidebar` | `TbTopBar`(사이드바 오른쪽) |

### 9-1. TbBottomTabBar

- **해부도**: 높이 56 + 아래 safe-area, `--c-surface`, 위 1px `--c-line`(반투명·블러 없음). 항목 5개 같은 폭: 아이콘 24 + 라벨 `--t-caption` 12. 선택 = 채운 아이콘 + 라벨 600 + ink, 비선택 = 선 아이콘 + muted.
- **동작**: 이미 선택된 탭을 다시 누르면 그 목적지의 첫 화면으로 가고 맨 위로 스크롤한다. 각 탭은 자기 내비게이션 기록을 유지한다(앱).
- **접근성**: `<nav aria-label="주 메뉴">` 안 `<a>` 5개, 현재 위치 `aria-current="page"`. 더보기 탭 아래 화면에 있을 때도 더보기가 현재 위치다. 배지는 "알림 3개" 같은 글자로 이름에 포함.
- **플랫폼**: iOS는 HIG 탭 바 위치·비율. Android는 M3 navigation bar 모양으로 선택 항목 아이콘 뒤에 `--c-surface-sunken` 알약 표시(64×32, `--r-full`), 높이 80dp. 웹 compact는 iOS 쪽 모양(56px)을 쓴다.
- **키보드가 열리면** 탭 바를 숨긴다(앱, 입력 중 화면 확보). 탭 바 높이·위치는 `100dvh`가 아니라 `--vh`·`env(safe-area-inset-bottom)` 기준이다(D13).
- **대체**: 모바일 햄버거 드로어(감사 M2, A2).
- **props 스케치**: `items: { to, label, icon, badge? }[]`.

### 9-2. TbNavRail

- **해부도**: 폭 72, 위에 만들기(+) 버튼, 그 아래 목적지 5개(아이콘 24 + 라벨 12, 항목 높이 56), 맨 아래 프로필 아바타.
- **접근성·플랫폼**: TbBottomTabBar와 같은 의미. Android는 M3 navigation rail 모양(선택 알약). iOS iPad의 medium 폭은 같은 레일을 쓰되 알약 대신 TbBottomTabBar와 같은 채운 아이콘 표시.
- **props 스케치**: TbBottomTabBar와 같음 + `fab?`.

### 9-3. TbSidebar

- **해부도**: 폭 240, `--c-surface-sunken`, 오른쪽 1px `--c-line`. 위: 브랜드 표시 + 만들기 버튼. 가운데: 목적지 5개(높이 40, 데스크톱 포인터 전용이라 44 예외). 더보기는 펼치면 그 아래 묶음(커리어·업무·소셜…)이 들여쓰기로 보인다. 아래: 프로필·설정.
- **선택**: `--c-surface` 배경 + 왼쪽 2px ink 막대 + 600(현재 `nav button.active`의 accent-soft + accent 막대 규칙을 ink로 바꾼 것).
- **접근성**: `<nav aria-label="주 메뉴">` 안 `<a>`. 묶음 펼침은 `<button aria-expanded>`. 메뉴 항목을 `<router-link custom>` 안 `<button>`으로 만든 현재 구조(감사 N6)를 링크로 바꾼다.
- **준비 중 화면**: 메뉴에 넣지 않는다(D6). 현재 `.nav-status` 배지는 없어진다.
- **대체**: `App.vue` LNB(48항목 + 묶음 머리 7, 확인한 사실).
- **props 스케치**: `items`, `groups`, `collapsedGroups`.

### 9-4. TbTopBar

- **해부도**: 높이 56(compact) / 64(medium 이상), 위 safe-area 포함. [앞: 뒤로 또는 없음] [제목] [뒤: 검색 · 알림 · 만들기(+) · 프로필]. 검색은 모든 크기에서 보인다(감사 M1). compact에서 뒤쪽 아이콘은 최대 3개(검색·알림·+), 프로필은 더보기로.
- **플랫폼**
  - iOS: 오늘 화면은 large title(`--t-title-1`)이 본문 첫 줄에 있다가 스크롤하면 바에 inline 제목(`--t-body-strong`, 가운데)으로 줄어든다. 뒤로는 `chevronLeft` + 이전 화면 이름. 시트 안에서는 왼쪽 "취소", 오른쪽 "완료" 글자.
  - Android: M3 small top app bar. 제목 왼쪽 정렬, 뒤로는 `arrowLeft`. 스크롤하면 바 배경이 `--c-surface`로 바뀌고 아래 선이 생긴다.
  - 웹: compact는 Android와 같은 왼쪽 정렬. large는 검색이 입력 칸 모양(폭 320, 단축키 `/` 표시).
- **접근성**: `<header>`를 `<main>` 밖에 둬 banner 랜드마크가 되게 한다(감사 A6). 페이지 제목은 이 바가 아니라 본문의 `<h1>`이 담당하고, 바의 inline 제목은 `aria-hidden`(중복 낭독 방지).
- **대체**: `App.vue` 헤더(두 줄, 새 글 작성 버튼, 760px 이하 아이콘 숨김), `SubPageHeader.vue`.
- **props 스케치**: `title`, `back?: { to, label }`, `largeTitle = false`, 슬롯 `actions`.

### 9-5. TbPageHeader

- **해부도**: `<h1>`(`--t-title-1`) + 한 줄 설명(선택, muted) + 오른쪽 주 행동 하나(`TbButton primary`, compact에서는 제목 아래 전체 폭 또는 TopBar의 +로 흡수) + 보조 행동은 `TbMenu` 하나.
- **규칙**: 주 행동 위치를 모든 화면에서 같게 한다(감사 3-9절: 30화면은 헤더, 70여 화면은 본문). 오늘 화면은 주 행동이 "지금부터 기록"이고 이 머리 안에 있다(Android도 같다, 3-3절).
- **대체**: `PageActions.vue`, 본문 안 주 행동, 전역 "새 글 작성"(감사 B1).
- **props 스케치**: `title`, `description?`, 슬롯 `primary`·`more`.

### 9-6. TbBreadcrumb와 뒤로 가기

- 3단계 이상 깊은 화면(더보기 › 커리어 › 지원 관리)에서 large 웹만 `TbBreadcrumb`를 `<h1>` 위에 둔다. `<nav aria-label="현재 위치">` + `<ol>`, 마지막 항목 `aria-current="page"`.
- 그 밖의 크기와 앱은 TbTopBar의 뒤로 버튼 하나만 쓴다. 뒤로 버튼은 앱 안 이전 화면이 없으면 상위 목적지로 간다(예: 공유 링크로 바로 들어온 경우).

### 9-7. 더보기 목록

- 별도 컴포넌트를 만들지 않고 `TbListGroup inset` + `TbListRow`로 만든다. 묶음 순서와 항목은 [정보구조](INFORMATION_ARCHITECTURE.md)를 따른다.
- 맨 위 계정 행: `TbAvatar 40` + 이름 + 저장 위치 메타("계정에 저장 중" / "이 브라우저에만 저장 중").
- 각 행은 아이콘 20 + 이름 + `chevronRight`. 준비 중 화면과 숨기기로 한 시연 화면·미연결 설정 구역은 넣지 않는다(D6, D10).
- compact에서는 `/more` 라우트의 본문이다(O-IA-5, Claude 판단·사용자 확인 전). 시스템 뒤로가기·딥링크가 일반 라우트처럼 동작해, 이 화면 전용 닫기 처리는 필요 없다.

## 10. 타임라인

브랜드의 중심이다. 규칙 값은 [디자인 시스템 5-2절](DESIGN_SYSTEM.md#5-2-시간축-격자)과 [2-8절](DESIGN_SYSTEM.md#2-8-plan과-actual-표기)을 따른다.

### 10-1. 의미 구조

타임라인은 눈에는 절대 위치 블록이지만, 보조기술에는 **시간순 목록**이다. `<section aria-labelledby="오늘 타임라인 제목">` 안에 `<ol>`을 두고 Plan과 Actual 블록을 시작 시각 순서로 넣는다. 각 항목 이름은 "계획: 09:00–10:30 기획 회의", "실제: 09:10–10:20 기획 회의, 계획보다 20분 짧아요". 눈금과 지금선은 `aria-hidden`.

### 10-2. TbTimeRuler

- **해부도**: 왼쪽 시각 열(48/56px, 오른쪽 정렬 caption tnum muted) + 눈금 막대(정시 10px, 30분 6px, 15·45분 4px, 1px `--c-line`) + 정시 가로선.
- **동작**: 확대 단계 48·64·96px/시간. 핀치·Ctrl+휠·확대 버튼(`TbIconButton` 두 개)으로 바꾼다. 빈 칸을 누르면 지금의 `PostComposer` 창(DEC-378로 바뀜, 전에는 만들기 시트)이 "일정" 종류와 그 15분 칸 시각으로 열린다([정보구조 3-2절](INFORMATION_ARCHITECTURE.md#3-2-만들기)). 계획 상세 시트는 모든 폭에서 `TbBottomSheet` 하나다(DEC-379로 바뀜, 전에는 expanded 이상 `TbPopover`).
- **키보드**: 타임라인 앞에 "계획 추가" 버튼을 둬 끌기·누르기 없이 같은 일을 한다. 시작 시각 기본값은 지금 이후 첫 15분 칸.
- **props 스케치**: `start = '06:00'`, `end = '24:00'`, `hourHeight = 64`, `dayBoundary?`.

### 10-3. TbPlanBlock

- **해부도**: 1.5px dashed `--c-plan` 윤곽(타임라인 안은 SVG `stroke-dasharray: 4 3`), 선택적 `--c-plan-fill`, `--r-4`, 왼쪽 4px 카테고리 막대(사용자 색, 이름과 함께), 안쪽 제목(`--t-label`) + 시각(caption tnum). 30분 미만이면 제목을 블록 오른쪽 바깥에 한 줄로(이번에는 하지 않는다. 오른쪽이 실제 줄이다, DEC-376~379).
- **동작**: 누르면 계획 상세(시트·팝오버), 그 안에서 "이 계획으로 기록 시작"(record 버튼). 끌어서 옮기기·늘리기는 15분 스냅. 끌기 대신 상세 안 시각 입력으로 같은 일을 한다(끌기 전용 조작 금지).
- **상태**: hover 윤곽 ink, focus 링, 선택 2px ink 실선 윤곽(점선을 실선으로 바꾸지 않고 바깥에 링 추가), 지난 계획은 그대로(흐리게 하지 않음, 탓하지 않는다).
- **접근성**: `<button>`, 이름은 10-1절 형식 + ", 열기".
- **props 스케치**: `plan: { id, title, start, end, category? }`, `compact = false`, `selected = false`.

### 10-4. TbActualBlock

- **해부도**: `--c-ink` 채움, `--c-on-ink` 글자, `--r-4`, 왼쪽 4px 카테고리 막대(채움 위에서는 막대 앞 1px canvas 간격). medium 이상은 Plan 열 오른쪽 Actual 열, compact는 같은 열에서 Plan 윤곽 안쪽에 겹친다(윤곽이 계속 보이도록 좌우 4px 안쪽).
- **차이 표기**: 계획과 연결된 실제면 타임라인 상자 아래 목록에 일정마다 "계획보다 20분 적어요"를 muted 글자로(빨강 금지). 하루(24시간)보다 긴 회차는 적지 않는다. 계획 없는 실제는 "계획 없이 기록" caption.
- **기록 중**: 아직 끝나지 않은 실제는 `TbActualBlock`이 아니라 `--c-signal-tint` 블록 + 왼쪽 2px signal로 그리고, 멈추면 ink 채움으로 정착한다(시그니처 모션 3).
- **props 스케치**: `actual: { id, title, start, end, planId?, category? }`, `recording = false`.

### 10-5. TbNowLine

- **해부도**: 2px `--c-signal` 가로선 + 시각 열 쪽 원형 머리 8px(`--r-full`) + 머리 왼쪽 현재 시각 caption tnum(signal 글자, surface·canvas 위 5.09 이상). Actual 채움을 지나는 구간은 선 위아래 1px `--c-canvas` 띠(다크 대비 2.31 문제 해결, [디자인 시스템 2-5절](DESIGN_SYSTEM.md#2-5-대비-검토-결과와-조치)).
- **동작**: 1분마다 위치 갱신. 기록 중에는 머리가 2회 맥동(시그니처 모션 2). 오늘 화면을 열면 지금선이 화면 높이 1/3 지점에 오게 스크롤.
- **접근성**: `aria-hidden`. 현재 시각은 오늘 화면 머리의 display 숫자(`<time>`)가 담당하고 매분 낭독하지 않는다.
- **props 스케치**: `now: Date`, `recording = false`.

### 10-6. TbRecordingBar

- **목적**: 기록 중임을 어느 화면에서나 알리고 멈출 수 있게 한다.
- **해부도**: 높이 56, `--c-signal-tint` 배경, 위 1px signal 선. [녹화 점 아이콘(signal) + "기록 중"] [제목] [경과 시간 `--t-title-3` tnum, 초 단위] [정지 `TbButton secondary` 아이콘 `stop` + "정지"]. 신호색 면은 이 바 하나다(기록 버튼은 기록 중에 숨는다).
- **위치**: compact는 하단 탭 바 바로 위 고정(본문 아래 여백에 바 높이 추가). medium 이상은 TbTopBar 바로 아래 고정. 오늘 화면에서는 타임라인 위 머리 자리를 대신한다.
- **접근성**: `<section role="region" aria-label="기록 중">`. 시작·정지를 공용 알림 영역에 한 번씩 알림("기획 회의 기록을 시작했어요", "1시간 12분을 기록했어요"). 경과 시간은 `aria-live`가 아니다. 정지 단축키 R(웹).
- **플랫폼**: Android는 기록 중 상태 알림(foreground notification)이 필요하면 별도 플러그인 결정이 필요하다(이번 범위 밖, [플랫폼 가이드](PLATFORM_DESIGN_GUIDE.md)). iOS Live Activity도 범위 밖.
- **대체**: `.record.record-on`(확인한 사실 `styles.css:857`), `useRecording.js`를 쓰는 `PlannerDailyView`·`TaskDetailView`·`FocusView`의 각자 다른 표시(감사 F3).
- **props 스케치**: `recording: { title, startedAt }`, 이벤트 `stop`. 상태 출처는 기존 `useRecording.js`를 그대로 쓴다.

## 11. 알림과 상태 표시

### 11-1. TbToast

- **목적**: 화면 이동 없이 끝난 **성공**을 짧게 알리고, 되돌리기를 제공한다("할 일을 완료했어요 · 되돌리기").
- **규칙**: 서버 성공 응답 뒤에만 띄운다. 로컬 저장이면 "이 브라우저에 저장했어요"라고 쓴다. 오류·저장 실패는 토스트로 알리지 않는다(사라지면 읽기 전에 놓친다) → 그 자리의 `TbSaveStatus` 또는 `TbBanner danger`. 한 번에 하나.
- **해부도**: `--c-ink` 바탕 + `--c-on-ink` 글자(라이트), 다크는 `--c-surface-raised` + ink 글자 + 1px `--c-line-strong`. `--r-6`, 최대 폭 480, 행동 버튼 하나.
- **시간**: 6초, 포인터가 올라가거나 포커스가 들어오면 멈춤. 기록 정지의 "되돌리기" 시간은 [정보구조 3-5절](INFORMATION_ARCHITECTURE.md#3-5-기록-중-상태-전역)의 5초를 따른다(5초가 화면 읽기 사용자에게 짧은지는 15절 남은 결정). 기록 종료 알림은 포커스가 안에 있을 때 Esc로도 닫는다.
- **위치**: 600px 미만은 하단 탭 바로 위 `--sp-8`(좌우 `--sp-16`), 600px 이상은 오른쪽 아래. Android·iOS도 같은 위치다(HIG에 토스트 표준은 없다).
- **접근성**: 공용 `role="status"` 영역으로 낭독. 행동 버튼에 Tab으로 갈 수 있고, 같은 되돌리기가 다른 곳(휴지통, 기록 기록)에도 있어야 한다.
- **props**: `open`, `message`, `action?: { label, disabled? }`, `duration = 6000`, `until`(멈춰 있어도 닫는 기기 시각), `hold`(참이면 시간으로 닫지 않음). 이벤트는 `action`, `close`, `lost-focus`.

### 11-2. TbBanner(화면 안 알림)

- **목적**: 화면 전체에 걸린 사실을 본문 맨 위에 알린다. 한 화면에 하나.
- **해부도**: 1px 테두리 + 왼쪽 아이콘 20 + 제목(선택, 600) + 문장 + 선택 행동(ghost) + 선택 닫기. `--r-10`, 안쪽 `--sp-12 --sp-16`. 배경은 `--c-surface`, 테두리와 아이콘이 의미 색.

| 변형 | 아이콘 | 테두리·아이콘 색 | 문구 예 | 닫기 |
| --- | --- | --- | --- | --- |
| `info` | info | `--c-info` | "공지 제목 · 본문" (서버 공지) | 가능 |
| `success` | success | `--c-success` | "계정으로 옮겼어요" | 가능 |
| `warning` | warning | `--c-warning` | "다른 기기에서 바뀐 내용이 있어요. 비교해 주세요" | 불가 |
| `danger` | error | `--c-danger` | "목록을 불러오지 못했어요. 연결을 확인한 뒤 다시 시도해 주세요" + "다시 시도" | 불가 |
| `local` | device | `--c-line-strong` | "이 브라우저에만 저장돼요. 로그인하면 계정에 저장해 다른 기기에서도 볼 수 있어요" + "로그인" | 화면 단위로 접기 |
| `demo` | info | `--c-info` | "예시 데이터예요. 실제 기록이 아니에요" | 불가 |
| `offline` | cloudOff | `--c-warning` | "연결이 끊겼어요. 변경 3개를 보내지 못하고 기다리는 중이에요" + "보기" | 불가 |
| `unconnected` | info | `--c-line-strong` | "아직 연결되지 않은 기능이에요. 화면은 볼 수 있지만 실행하면 결과가 나오지 않아요" | 불가 |

- `local`·`demo`·`unconnected`는 저장 위치·데이터 출처를 사실대로 알리는 약속(디자인 원칙 P7)이다. 같은 문구를 화면마다 따로 쓰지 않고 이 변형만 쓴다. 현재 `StorageNote`의 문구(확인한 사실)를 `local` 문구로 그대로 옮긴다.
- **접근성**: 처음 그려질 때 낭독하지 않는다(페이지 내용의 일부). 나중에 생기는 `danger`·`offline`만 공용 알림 영역에 한 번 알린다. `role="alert"` 남발(102회, 확인한 사실)을 없앤다.
- **대체**: `StorageNote.vue`, `NoticeBanner.vue` 띠 공지(팝업 공지는 `TbDialog`), `.callout`, `.sample-label`, 시연 안내가 없는 화면(감사 3-11절).
- **props 스케치**: `tone: 'info'|'success'|'warning'|'danger'|'local'|'demo'|'offline'|'unconnected'`, `title?`, `dismissible?`, 슬롯 `action`.

### 11-3. TbBadge

- **변형**: `count`(숫자, caption 600 tnum, ink 바탕 on-ink 글자, 높이 16, `--r-full`, 99 넘으면 "99+"), `dot`(8px ink 점, 새 항목 있음), `status`(글자 배지: "준비 중" 대신 쓰는 "예시", "로컬", "서버 저장", 1px `--c-line-strong` 테두리 + ink 글자, `--r-4`).
- **안 읽음 표시(감사 A3)**: 행 앞 8px ink 점 + 제목 600 + 메타 끝 "안 읽음" 글자(보이는 caption) + 목록 위 "안 읽음만" 필터(`TbSegmented`). 배경색 차이는 쓰지 않는다. 화면 읽기 이름은 "안 읽음, 김지수님이 회고를 공유했어요, 5분 전".
- **접근성**: 아이콘 버튼 배지는 버튼 이름에 숫자를 넣는다("알림, 안 읽음 3개"). 페이지 제목에 숫자 배지를 섞지 않는다(감사 A6 "채팅 2").
- **대체**: `.badge`, `.icon-badge`, `.nav-status`, 알림·멘션 안 읽음 배경(`styles.css:676,920`).
- **props 스케치**: `variant: 'count'|'dot'|'status'`, `value?`, `label?`.

### 11-4. TbSaveStatus

- **목적**: 저장 요청의 진행·성공·실패를 저장 버튼 가까이에 사실대로 보인다.
- **규칙**: 현재 `SaveStatus.vue`의 동작(저장 중 → 저장했어요 / 이 브라우저에 저장했어요 / 실패 문구 + 다시 시도, `invalid`·`notFound`는 다시 시도 없음, 확인한 사실)을 그대로 유지하고 모양만 바꾼다. 앞에 진행 표시·`success`·`error` 아이콘, 글자는 `--t-label`. 성공 문구는 5초 뒤 사라지고, 실패는 고치거나 다시 시도할 때까지 남는다.
- **props 스케치**: 현재와 같음(`state`, `mode`, `savedText`, 이벤트 `retry`).

## 12. 로딩·빈·오류 상태

### 12-1. TbStateView

화면·목록·섹션의 상태를 한 컴포넌트로 보인다. 화면마다 로딩·오류·빈 분기를 복제하던 구조(감사 3-6절 `/career`)를 없앤다.

| 상태 | 모양 | 문구 예(탓하지 않는 한국어) | 행동 |
| --- | --- | --- | --- |
| `loading` | 400ms 동안은 아무것도 보이지 않음 → 그 뒤 정적 자리 막대(`--c-surface-sunken`, 행 3개, 반짝임 없음) + sr-only "할 일을 불러오는 중이에요". 1초 넘으면 보이는 글자도 표시 | "할 일을 불러오는 중이에요" | 없음 |
| `empty` (처음) | 눈금 모티프 그림 48px(선 1.5px, muted) + 제목 + 한 줄 + 행동 | "오늘 계획한 일이 없어요" / "시간을 정해 두면 실제 기록과 나란히 볼 수 있어요" | "계획 추가" |
| `empty` (필터 결과) | 그림 없음, 글자만 | "조건에 맞는 할 일이 없어요" | "필터 지우기" |
| `error` | error 아이콘 + 제목 + 원인·다음 할 일 | "할 일을 불러오지 못했어요" / "연결을 확인한 뒤 다시 시도해 주세요. 지금까지 쓴 내용은 그대로 있어요" | "다시 시도" |
| `login` | user 아이콘 + 설명 | "로그인하면 이 목록을 계정에 저장할 수 있어요" | "로그인", 보조 "이 브라우저에서 계속" |
| `unconnected` | info 아이콘 | "아직 연결되지 않은 기능이에요" / "준비되면 이 화면에서 바로 쓸 수 있어요" | 없음 또는 "다른 화면으로" |
| `forbidden` | lock 아이콘 | "이 내용을 볼 수 있는 권한이 없어요" | "돌아가기" |

- 쓰지 않는 말: "오류가 발생했습니다", "실패", "잘못된", "먼저 로그인해주세요"(빨간 오류처럼 보이던 감사 F4).
- 로그인하지 않은 사용자가 아무 행동도 안 했는데 오류 상태를 보이지 않는다.
- **접근성**: 상태가 바뀌어도 포커스를 옮기지 않는다. `error`만 공용 알림 영역에 한 번 알린다. 행동 버튼은 `TbButton`(`empty`는 primary, 그 밖은 secondary).
- **대체**: `ListLoadState.vue`(5개 화면), `.empty-state`(154), 화면별 "불러오는 중" 문구(60여 파일), 상태 표시 7가지 이상(감사 3-9절).
- **props 스케치**: `state: 'loading'|'empty'|'error'|'login'|'unconnected'|'forbidden'`, `title`, `body?`, `action?`, `secondaryAction?`, `store?`(기존 `listLoadState.mjs`의 `listLoading`·`listFailed`를 받아 자동 판정).

### 12-2. 버튼 안 로딩

`TbButton loading`이 담당한다(3-1절). 전체 화면을 막는 스피너는 쓰지 않는다.

## 13. 아바타와 칩

### 13-1. TbAvatar

- **크기**: 24(목록 메타), 32(댓글·채팅), 40(목록 앞, 계정 행), 64(프로필).
- **모양**: `--r-full`, 사진이 없으면 `--c-surface-sunken` 바탕 + 이름 첫 글자(ink, 600). 무작위 색을 쓰지 않는다.
- **상태 점**: 온라인 표시가 필요하면 오른쪽 아래 점 + 이름 옆 "접속 중" 글자. 점 색만으로 알리지 않는다.
- **접근성**: 옆에 이름이 보이면 `alt=""`, 아바타만 있으면 이름을 `alt`로.
- **props 스케치**: `name`, `src?`, `size: 24|32|40|64 = 40`, `presence?: 'online'|'away'`.

### 13-2. TbChip

| 변형 | 목적 | 모양 | 의미·접근성 |
| --- | --- | --- | --- |
| `filter` | 목록 필터 켜기·끄기 | 높이 32(눌림 영역 `--hit-min`), 1px `--c-line-strong`, `--r-4`. 켜짐 = sunken 바탕 + 체크 아이콘 + 600 | `<button aria-pressed>` |
| `input` | 붙인 태그·사람, 지울 수 있음 | 글자 + 뒤 `close` 아이콘 버튼 | 지우기 버튼 이름 "업무 태그 지우기". 다이어리 태그 삭제 클릭 `div`(감사 A1) 대체 |
| `category` | 카테고리 표시(조작 없음) | 8px 사각 색 표식 + 이름, 1px `--c-line`, `--r-4` | 색은 장식, 이름이 정보 |
| `mention` | 사람 멘션 | `@이름`, ink 600, 밑줄 없음, 누르면 프로필 | `<a>` |

- **대체**: `.tag`(103), `.pill`(9), `.chip`(6), `.state`, `PersonTag.vue`.
- **props 스케치**: `variant`, `label`, `pressed?`, `color?`(category만), `removable?`, 이벤트 `remove`.

## 14. 기존 → 새 컴포넌트 대응표

### 14-1. 컴포넌트 파일

| 현재(확인한 사실) | 새 컴포넌트 | 처리 |
| --- | --- | --- |
| `components/Modal.vue` | `TbModal`, `TbDialog` | 동작 유지, 크기 3종 + full, 글자 `×` → `close` 아이콘 |
| `components/SidePanel.vue` | 알림 `TbPopover`(expanded 이상), `/notifications` 화면(compact·medium) | 채팅 분기 제거(호출부 없음). [정보구조 3-3절](INFORMATION_ARCHITECTURE.md#3-3-알림멘션) |
| `components/ListLoadState.vue` | `TbStateView` | `listLoadState.mjs` 재사용 |
| `components/StorageNote.vue` | `TbBanner local` | 문구 유지 |
| `components/SaveStatus.vue` | `TbSaveStatus` | 동작 유지 |
| `components/NoticeBanner.vue` | `TbBanner info`(띠), `TbDialog`(팝업 공지) | 닫은 공지 기억 로직 유지 |
| `components/PageActions.vue` | `TbPageHeader` | |
| `components/SubPageHeader.vue` | `TbTopBar`의 뒤로 | |
| `components/ListFilterBar.vue` | `TbSearchField` + `TbChip filter` 줄 + `TbMenu`(정렬) | 약 30개 화면의 자체 구현도 같이 |
| `components/HelpPopover.vue`, `TermHint.vue` | `TbPopover` | |
| `components/GlobalSearchModal.vue`, `SearchPanel.vue` | compact `TbModal full`, large `TbModal md`(명령 팔레트 모양) | 단축키 `/`·⌘K |
| `components/PostComposer.vue`, `QuickCapture.vue` | 만들기(+) `TbBottomSheet` → 종류별 폼 | 저장 뒤 강제 이동 제거(감사 F2) |
| `components/RescheduleDialog.vue`, `OutboxLogoutDialog.vue`, `LocalMigrationPrompt.vue` | `TbDialog` | 내용 유지 |
| `components/PersonTag.vue` | `TbChip mention` | |
| `components/icons/AppIcon.vue` | `AppIcon`(유지) | `fallback` 제거, 선 1.5px |
| `components/brand/BrandMark.vue` | 유지, 새 브랜드 표식으로 다시 그림 | 그림은 Figma 00 페이지 결정 후 |
| `features/chat/components/FloatingChat.vue` | 없음 | 제거(D2, 채팅은 더보기 › 소셜) |
| `views/system/PermissionRequestView.vue` 가짜 시트 | `TbBottomSheet` | |
| `components/patterns/Pattern*.vue` 12개, `views/ScreenDetail.vue` | 없음 | 제거 후보(감사 D1, 관리자 셸 범위라 [개편 계획](REDESIGN_PLAN.md)에서 결정) |
| `window.confirm()` 59건 | `TbDialog`(`tbConfirm`) | |

### 14-2. 전역 클래스

| 현재 클래스(확인한 사실, `components.css`·`styles.css`) | 새 컴포넌트·변형 |
| --- | --- |
| `.primary` | `TbButton primary` |
| `.button-secondary`, `button.modal-secondary`, `.modal-secondary` | `TbButton secondary` |
| `.button-text`, `button.review` | `TbButton ghost` |
| `.record` | `TbButton record` |
| `.record.record-on` | `TbRecordingBar` |
| `.icon`, `.icon-button`, `.icon-button.pinned` | `TbIconButton`(`toggle`) |
| `.input-field`, `.input-field-help`, `.form-note` | `TbField` |
| `.segmented-tab`, `.tabs`, `.filter`, `.compose-tabs` | `TbSegmented` 또는 `TbTabs`(내용 패널을 바꾸면) |
| `.card` | `TbCard` |
| `.theme-card`, `.persona-option`, `.goal-option` 외 | `TbSelectableCard` |
| `.list`, `.list .row`, `.row.picked`, `.list-head` | `TbListGroup`, `TbListRow` |
| `.num-cell` | `.num`(tabular-nums 유틸리티) |
| `.tag`, `.pill`, `.chip`, `.state` | `TbChip` |
| `.badge`, `.icon-badge`, `.nav-status` | `TbBadge` |
| `.empty-state` | `TbStateView` |
| `.callout`, `.sample-label`, `.notice-strip`, `.storage-note` | `TbBanner` |
| `.toggle`, `.switch` | `TbSwitch` |
| `nav button`, `nav button.active`, `.sidebar nav …` | `TbSidebar`, `TbNavRail`, `TbBottomTabBar` |
| `.inline-link`, `.card-link` | 링크 한 모양(ink + 밑줄), 카드 제목 링크는 hover 밑줄 |
| `.sr-only` | 유지 |
| `.side-panel`, `.confirm-scrim`, `.confirm-card`, `.subrow`(사용처 없음, 감사 D4) | 삭제 |

## 15. 확인 불가와 남은 결정

| 항목 | 상태 |
| --- | --- |
| VoiceOver·TalkBack에서 타임라인 `<ol>` 낭독 순서와 블록 이름 | 확인 불가(구현 후 실기기) |
| iOS 스와이프 행동과 WebView 가장자리 뒤로 가기 충돌 | 확인 불가 |
| Android에서 물결(ripple) 없이 상태 레이어만 쓰는 결정 | 결정 필요(브랜드 일관성 vs M3 관례) |
| 기록 중 Android 상태 알림·iOS Live Activity | 범위 밖, 별도 결정 |
| `tbConfirm` 함수형 호출과 `<dialog>` 중첩(모달 위 확인) | 구현 단계에서 확인 |
| iOS 14에서 대체 구현(`aria-hidden`+포커스 가두기, `--vh`, `<dialog>` 없는 경로)의 실제 동작 | 확인 불가. 기기·시뮬레이터에서 확인([플랫폼 가이드 9-3절](PLATFORM_DESIGN_GUIDE.md#9-3-ios) I11~I13) |
| 기록 정지 "되돌리기" 5초(정보구조 3-5절)가 화면 읽기·운동 장애 사용자에게 충분한지(WCAG 2.2.1) | REVIEW, 실사용 확인 필요 |
| 할 일 상세 선택을 URL에 남기는 경로 형식 | [정보구조](INFORMATION_ARCHITECTURE.md)와 맞춘 뒤 확정 |
