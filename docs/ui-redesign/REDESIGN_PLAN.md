# UI 전면 개편 계획 (2단계 설계)

작성일 2026-12-18.

상태: 2단계 설계 제안(채택 전, 코드 변경 없음). 브랜치 `docs/ui-redesign-audit` 기준이다. 이 문서의 단계·범위·종료 조건은 모두 **제안 (채택 전)**이다. 구현은 사용자가 채택한 뒤 별도 단계에서 한다.

근거는 사용자 결정 D1~D16(사용자 결정 2026-12-18)이다. D9~D16은 같은 날 2차·3차 질문 응답으로 추가됐다.

| ID | 결정 | 이 계획에 미치는 영향 |
| --- | --- | --- |
| D1 | 제품 중심은 "오늘 계획 세우고 실제 기록 남기기" | 화면 개편 순서의 첫 번째가 오늘 화면 |
| D2 | 오늘 중심 IA, 나머지는 더보기 | 3단계 셸·내비게이션 |
| D3 | 새 브랜드 "정밀한 계기판" | 0단계 DESIGN.md 재작성, 2단계 토큰 |
| D4 | 테마는 모드(라이트·다크·고대비)만, 강조색·세피아 제거 | 2단계 저장값 이관 |
| D5 | Pretendard 하나 + 탭형 숫자, JetBrains Mono 제거 | 2단계 글꼴 |
| D6 | 준비 중·연결 전 화면은 메뉴에서 숨김, URL 유지 | 3단계 메뉴 정의 |
| D7 | 앱 표시 이름 Timebar Diary로 통일, 앱 ID `kr.timeflow.app` 유지 | 6단계 플랫폼 |
| D8 | Figma 새 파일 생성 | 0단계 채택 자료 |
| D9 | 플래너 탭 기본 보기는 월간, 저장된 `daily`는 `monthly`로 이관(사용자 결정 2026-12-18) | 2단계 저장값 이관 |
| D10 | 배지 없는 시연 화면 3개와 설정 구역 `billing`·`integrations`도 메뉴에서 숨김, URL 유지(사용자 결정 2026-12-18) | 3단계 메뉴 정의, 5-11 |
| D11 | Critical 결함 5건은 개편 전에 현재 디자인에서 먼저 수정(사용자 결정 2026-12-18) | Critical 선수정(3절 맨 앞) |
| D12 | Capacitor 플러그인 `@capacitor/app`·`keyboard`·`status-bar`·`haptics` 4종 승인. 설치는 구현 단계, 설치 전 라이선스 재확인(사용자 결정 2026-12-18) | 4절, 6단계 |
| D13 | iOS 최소 버전 14 유지(사용자 결정 2026-12-18). `dvh`·`inert`·컨테이너 쿼리는 대체 구현 | 1·3·6단계, 위험 |
| D14 | 휴대폰은 세로 고정, 태블릿·폴더블은 회전 허용(사용자 결정 2026-12-18) | 6단계 |
| D15 | 관리자 화면은 사용자 화면 개편 뒤. 그동안 새 토큰만 적용(사용자 결정 2026-12-18) | 2·7단계 |
| D16 | 갓생 점수는 통계 식(루틴 40 + 할 일 35 + 집중 25)으로 통일(사용자 결정 2026-12-18) | 5-4, 5-1 |

관련 문서

- 1단계 조사: [UI 감사](UI_AUDIT.md) · [현재 아키텍처](CURRENT_ARCHITECTURE.md) · [화면 목록](SCREEN_INVENTORY.md) · [개편 요구사항](REDESIGN_REQUIREMENTS.md)
- 2단계 설계: [정보구조](INFORMATION_ARCHITECTURE.md) · [디자인 시스템](DESIGN_SYSTEM.md) · [컴포넌트 명세](COMPONENT_SPECIFICATION.md) · [플랫폼 설계 가이드](PLATFORM_DESIGN_GUIDE.md)
- Figma: https://www.figma.com/design/0hxZi5KhAQTsCOSTwW2FVF (Starter 한도로 일부만 생성) · Figma 적용 JSON과 로컬 플러그인: [figma/README.md](figma/README.md) · HTML 시안: [mockups/index.html](mockups/index.html)

## 목차

- [표기 규칙](#표기-규칙)
- [1. 요약](#1-요약)
- [2. 개편과 관계없이 고칠 Critical 결함](#2-개편과-관계없이-고칠-critical-결함)
- [3. 단계별 계획](#3-단계별-계획)
- [4. 승인이 필요한 의존성](#4-승인이-필요한-의존성)
- [5. 단계별 테스트 전략](#5-단계별-테스트-전략)
- [6. 공통 작업 규칙](#6-공통-작업-규칙)
- [남은 결정](#남은-결정)
- [확인 불가](#확인-불가)

## 표기 규칙

| 표기 | 뜻 |
| --- | --- |
| **사실** | 저장소 소스로 확인한 현재 상태. 근거 경로를 붙인다 |
| **제안** | 이 문서의 계획. 모두 채택 전이다 |
| **확인 불가** | 실행하지 않았거나 저장소만으로 알 수 없는 것 |

우선순위는 1단계 문서의 P0·P1·P2를 Critical·High·Medium·Low로 바꿔 쓴다. 기준은 [정보구조 표기 규칙](INFORMATION_ARCHITECTURE.md#표기-규칙)과 같다(Critical = 핵심 작업 불가·데이터 손실·WCAG A 실패, High = 여러 화면의 큰 불편, Medium = 일관성, Low = 외형·정리). 1단계의 "P0 선결 검증"(V1~V3)은 결함이 아니라 착수 차단 조건이라 1단계(선결 검증)에 둔다.

## 1. 요약

| 단계 | 이름 | 목표 한 줄 | 선행 조건 | 규모(거친 추정) |
| --- | --- | --- | --- | --- |
| 선 | Critical 선수정 | 현재 디자인에서 Critical 결함 5건을 작게 먼저 고친다(D11) | 없음(개편 채택과 무관) | S~M |
| 0 | 채택 결정 | 새 브랜드·IA를 계약 문서로 올린다 | 사용자 채택 | S |
| 1 | 선결 검증 | 네이티브·Electron에서 개편 결과를 검증할 수 있는 상태를 만든다 | 0 | M |
| 2 | 토큰·테마 이관 | 새 색·글꼴·간격 토큰과 3모드 테마로 바꾼다. 화면 구조는 그대로 | 0 | M |
| 3 | 셸·내비게이션 | 목적지 5개, 하단 탭·레일·사이드바, 헤더 전역 기능 | 1, 2 | L |
| 4 | 핵심 컴포넌트 | 버튼·입력·탭·목록·시트·상태 컴포넌트 | 2 | L |
| 5 | 화면별 개편 | 오늘부터 우선순위대로 화면을 새 구조로 옮긴다 | 3, 4 | L(화면 묶음마다 M) |
| 6 | 플랫폼 하드닝 | iOS·Android·Electron 동작과 정체성 | 3, 의존성 승인 | M |
| 7 | 정리 | 죽은 CSS·고아 뷰·인라인 스타일·토큰 별칭 제거 | 5 | M |

- 2와 4는 0 다음에 나란히 갈 수 있다. 3은 1의 빌드 프로필 결과가 있어야 네이티브에서 확인할 수 있다.
- 규모는 S(1일 이내)·M(2~5일)·L(1주 이상)로, 1단계 감사의 기준을 따른다. 사람 수·일정은 확인 불가다.

## 2. 개편과 관계없이 고칠 Critical 결함

[UI 감사 5절](UI_AUDIT.md#5-개선-우선순위)의 P0 결함 5개다. 개편이 늦어지면 사용자 피해가 계속되므로, 개편 1단계보다 앞서 현재 디자인에서 작은 수정으로 먼저 고친다(D11, 사용자 결정 2026-12-18). 실행 계획은 3절 맨 앞 [Critical 선수정](#critical-선수정)이다.

| # | 결함 | 근거 ID | 최소 수정(개편 전) | 개편에서 흡수되는 곳 | 규모 |
| --- | --- | --- | --- | --- | --- |
| C1 | 할 일 상세를 키보드로 열 수 없고, 상세 패널이 항상 첫 항목 | A1, F1 | 행을 `<router-link>`로, 상세 패널이 선택 항목(`/tasks/:id`)을 따름 | 5단계 기록 > 할 일 | S |
| C2 | 휴대폰에서 통합 검색 진입점이 사라짐 | M1 | `styles.css:340`의 `.actions .icon{display:none}`에서 검색 버튼 제외 | 3단계 헤더 | S |
| C3 | 모바일 드로어에 `inert`·`aria-expanded`·Esc·포커스 이동이 없음 | A2, N6 | 드로어 닫힘에 `aria-hidden`(iOS 14에서는 `inert`가 없다, D13)과 포커스 이동 방지, 햄버거에 `aria-expanded`·`aria-controls`, Esc·스크림 닫기, 포커스 가두기·복귀(자체 구현) | 3단계(드로어 자체가 하단 탭으로 바뀜) | M |
| C4 | 좁은 화면에서 데이터·기능을 `display:none`으로 숨김(마지막 D-Day 카드, 다이어리 플래너 항목 삽입) | M3 | `/dday`의 `.metrics article:last-child` 숨김 해제, `/diary/entry` 삽입 카드를 1150px 이하에서 아래로 쌓기 | 5단계 D-Day·다이어리 | S |
| C5 | 알림·멘션 안 읽음이 배경색뿐(WCAG 1.4.1) | A3 | 안 읽음 점 + 보이는 "안 읽음" 글자 | 3단계 알림 팝오버 | S |

- C3을 포함해 5건 모두 선수정한다(D11). 개편 3단계에서는 드로어가 하단 탭으로 바뀌므로 C3의 수정은 버려지지만, 개편이 끝날 때까지 보조기술 사용자의 피해를 막는 비용으로 받아들인다.
- DESIGN.md 5장의 "760px 이하에서는 아이콘 버튼과 함께 숨는다" 문구가 C2의 숨김을 전제하므로, C2를 먼저 고치면 그 문구도 같은 변경에서 고친다([UI 감사 6절](UI_AUDIT.md#6-조사-중-바로잡은-사실)).

## 3. 단계별 계획

### Critical 선수정

- **목표.** [UI 감사 5절](UI_AUDIT.md#5-개선-우선순위) P0 결함 5건을 **현재 디자인 그대로** 작게 고친다(D11, 사용자 결정 2026-12-18). 새 브랜드·셸·컴포넌트는 쓰지 않는다. 개편 0~1단계보다 앞서며, 개편 채택 여부와 무관하다.
- **범위(파일, 모두 UI 감사 근거 열의 위치).**

| # | 결함 | 고칠 파일(사실, UI 감사) | 수정 방향 |
| --- | --- | --- | --- |
| C1 | 할 일 상세를 키보드로 못 열고 패널이 항상 첫 항목(A1, F1) | `frontend/src/views/tasks/TaskListView.vue:80`. 같은 패턴: `views/home/DdayView.vue`, `views/settings/SettingsSupportView.vue`, `views/diary/DiaryEntryView.vue`(태그 삭제) | 행을 링크·버튼으로, 상세가 선택 항목(`/tasks/:id`)을 따름 |
| C2 | 휴대폰에서 통합 검색 진입점 소실(M1) | `frontend/src/styles.css:340`(`.actions .icon{display:none}`). DESIGN.md 5장 "760px 이하에서는 아이콘 버튼과 함께 숨는다" 문구 | 검색 버튼은 숨김에서 제외. DESIGN.md 문구도 같은 변경에서 수정 |
| C3 | 모바일 드로어 접근성 없음(A2, N6) | `frontend/src/App.vue:226-230`, `styles.css:340` | `aria-hidden`+포커스 가두기·복귀·Esc, 햄버거 `aria-expanded`·`aria-controls`(`inert`에 기대지 않음, D13) |
| C4 | 좁은 화면에서 데이터·기능 `display:none`(M3) | `styles.css:339-340`, `frontend/src/views/home/DdayView.vue:43-44`, `views/diary/DiaryEntryView.vue:198-207` | D-Day 마지막 카드 숨김 해제, 다이어리 플래너 항목 삽입을 1150px 이하에서 아래로 쌓기 |
| C5 | 알림·멘션 안 읽음이 배경색뿐(A3) | `styles.css:676,920`, `frontend/src/views/home/NotificationsView.vue:100-103` | 안 읽음 점 + 보이는 "안 읽음" 글자 |

  `styles.css`는 `frontend/src/styles.css`다.
- **산출물.** 결함별 작은 PR(또는 커밋) 5개, 각각 수정 전후 확인 기록.
- **종료 조건.**
  - 키보드만으로 두 번째 이후 할 일의 상세를 열고 Esc·되돌아가기로 목록에 돌아옴(C1).
  - 390px에서 검색 버튼이 보이고 통합 검색이 열림(C2).
  - 390px 드로어: 닫힌 상태에서 메뉴 버튼이 탭 순서에 없음, 열면 포커스가 안으로 들어와 갇히고 Esc·스크림으로 닫히며 햄버거로 포커스가 돌아옴. iOS 14 WKWebView에서도 같은 결과(C3).
  - 390px `/dday`에서 마지막 D-Day 카드가 보이고 `/diary/entry`에서 플래너 항목 삽입이 가능(C4).
  - 알림·멘션 목록에서 안 읽음이 색 없이도(글자·점) 구분됨(C5).
  - 관련 기존 테스트 회귀 0(`responsive-layout`, `touch-targets-imp026`, `selection-state-q33` 등)과 실행 결과 기록.
- **위험.** `styles.css`의 전역 선택자를 건드리므로 다른 화면 회귀가 가능하다. C3의 수정은 3단계에서 드로어가 하단 탭으로 바뀌며 사라진다. C5의 안 읽음 표시는 새 컴포넌트(`StatusBadge`)로 다시 만든다.
- **되돌리기.** 결함별 PR이라 하나씩 되돌린다.

### 0단계. 채택 결정

- **목표.** 사용자가 2단계 설계(정보구조·디자인 시스템·컴포넌트·플랫폼·Figma)를 채택하면, 새 브랜드와 IA를 저장소의 계약 문서로 올린다. 지금 계약(DESIGN.md·CLAUDE.md·AGENTS.md)은 포레스트 기본·표면×강조색 분리·JetBrains Mono를 요구해 새 설계와 정면으로 충돌한다.
- **범위(파일).** `DESIGN.md`, `CLAUDE.md`, `AGENTS.md`, `docs/design/UI_TASK_TEMPLATE.md`, `docs/design/03-menu-structure.md`, `docs/README.md`. 코드는 바꾸지 않는다.

DESIGN.md에서 바꿔야 하는 곳(사실: 2026-12-18 기준 785줄의 줄 번호)

| 위치 | 지금 내용(사실) | 바꿀 내용(제안) |
| --- | --- | --- |
| 앞머리 1–160 | `description`(4–9) "warm paper-neutral canvas … one user-selected nature-inspired accent", `colors`(10~, `primary: "#2F5D46"`, `canvas: "#FAF9F6"` 등), 글꼴 `fontFamily: "JetBrains Mono…"`(79), 컴포넌트 `textColor` 참조 | "정밀한 계기판" 설명, `--c-*` 색, Pretendard 하나 + `tnum`. **값 교체는 2단계와 같은 변경에서 한다**(아래 주의) |
| 1장 Atmosphere 179–184, characteristics 185–194 | "따뜻한 종이색 배경 … 녹색 계열 기본 포인트"(181), "기본 테마는 라이트 + 포레스트"(187) | 흑연 무채색 95% + 신호색 하나, 기본은 라이트 |
| 2장 Colors 206–346 | Default palette(208–233, accent 214–216), Color roles(234–251), Theme moods(252–265), 프리셋 대비(266–279), Surface themes에 세피아(280–290, 286), 대비 규칙(291–301), Category colors(302–319), CSS 매핑(320–346) | 라이트·다크·고대비 표, 신호색 사용 규칙(지금·기록 두 의미만), 프리셋·세피아 절 삭제, 콘텐츠 색 6종, 새 CSS 매핑. 값은 [디자인 시스템 2절](DESIGN_SYSTEM.md#2-색)과 [15절](DESIGN_SYSTEM.md#15-토큰-대응표) |
| 3장 Typography 347–383 | JetBrains Mono 용도(354, 357), 시간·수치에 JetBrains Mono(378–379) | Pretendard 하나, 탭형 숫자 규칙, 8단계 크기(13·15px 없음) |
| 4장 Components 384–522 | 주 버튼 = accent(398), "검정 버튼을 모든 테마에 강제하지 않는다"(404), 포커스 accent(413), 세그먼트 accent 틴트(419), Navigation LNB 244–248·항목 36px·'메인'만 펼침·준비 중 배지(442–451), Plan/Actual(462–471), 테마 설정 화면 표면 4·분위기 5·사용자 지정(479–522, 492–494·499·508·516·521) | 주 버튼 = 잉크 채움, 신호색 버튼은 기록 전용, 포커스 = 잉크 링, 선택 = sunken + 막대 + 체크. Navigation은 목적지 5개·하단 탭·레일·사이드바 240·D6 숨김. Plan = 회색 점선 윤곽, Actual = 잉크 채움(색 외 구분 원칙은 유지). 테마 설정은 모드 3 + 시스템 따르기 |
| 5장 Layout 523–582 | App shell LNB 244–248(527), 본문 최대 1240(529), "760px 이하에서는 아이콘 버튼과 함께 숨는다"(532), 떠 있는 대화 버튼(533), Spacing 이름(557–571), Radius(572–582) | 창 크기 등급 4개와 셸 구조, 본문 최대 1200, 검색 상시 노출, 떠 있는 버튼 삭제, `--sp-N` 간격, `--r-4/6/10/16/full` |
| 6장 Elevation 583–602 | 표면 단계와 그림자 규칙 | 카드 그림자 없음, overlay·modal 그림자 2종 |
| 7장 Brand 603–669 | 라이트·세피아 배경에 포레스트 심볼(612), 포레스트 타일 파비콘(631), 새 포인트 색 금지(658) | 잉크 심볼, 신호색은 앱 아이콘에서만 쓸지 결정, 파비콘 교체 계획 |
| 8장 Responsive 670–705 | 폭 표 1200·960·760·600(672–686) | 600·840·1200 창 크기 등급, 하단 탭·레일 규칙 |
| 9장 Prompt Guide 706–785 | 화면 프롬프트 "라이트+포레스트 기본"(724), 설정 프롬프트 표면 4·분위기 5(733), Known gaps(749–756), Change log(770–780) | 새 기본값과 모드 3개, 변경 기록 한 줄 |

다른 규칙 문서에서 바꿔야 하는 곳

| 파일 | 위치(사실) | 지금 | 바꿀 내용(제안) |
| --- | --- | --- | --- |
| `CLAUDE.md` | 26행 | "Use the Forest theme as the default. Keep surface mode (Light/Dark/Sepia/High Contrast) independent from accent mood (Forest/Ink/Plum/Clay/Moss)." | "기본은 라이트. 모드는 Light/Dark/High Contrast + 시스템 따르기. 신호색은 '지금'과 '기록'에만 쓴다." |
| `CLAUDE.md` | 27행 | 테마 설정의 미리보기·적용·취소·복원·대비 점검·저장 | 유지(모드 3개에도 그대로 적용) |
| `CLAUDE.md` | 6절 "주의할 기존 문서 상태" | DESIGN.md 9장 형식, 부록 B 언급 | 새 DESIGN.md 판과 이 계획 링크 |
| `AGENTS.md` | 38행 | "Keep theme modes, accent presets, semantic status colors, and user-selected category colors separate." | "accent presets"를 "the single signal color"로. 나머지 분리 원칙 유지 |
| `docs/design/UI_TASK_TEMPLATE.md` | 29행, 58행 | 라이트 + 포레스트 기본, 색상 분위기 5종 | 라이트 기본, 모드 3개 |
| `docs/design/03-menu-structure.md` | 머리 | v2.1 메뉴 제안 | "이전 제안" 표시와 [정보구조](INFORMATION_ARCHITECTURE.md) 링크 |

- **주의(사실).** `frontend/tests/design-tokens.test.mjs`가 DESIGN.md 앞머리 토큰과 `design-system/tokens.css`가 같은지 검사한다. 이 밖에도 `color-theme`, `empty-states`, `responsive-layout`, `selection-state-q33`, `touch-targets-imp026` 테스트가 DESIGN.md를 읽는다. 그래서 0단계에서는 **본문 규칙과 목표 값 표만** 바꾸고, 앞머리 값 교체는 2단계 토큰 변경과 같은 커밋에서 한다. 그러지 않으면 0단계에서 테스트가 깨진다.
- `.omd/system`의 그래프 해시는 이전 형식에 묶여 있어 권위가 아니다(CLAUDE.md 6절). 이번 재작성에서 다시 만들지 않는다. `.omd/preferences.md`의 pending 항목이 새 팔레트와 충돌하면 목록으로 보고만 한다.
- **산출물.** 새 DESIGN.md(본문), 규칙 문서 4개 수정, 채택 기록(`docs/agent/records/`의 작업 폴더에 결정·근거).
- **종료 조건.**
  - DESIGN.md 본문(앞머리 제외)과 CLAUDE.md·AGENTS.md·UI_TASK_TEMPLATE.md에서 `Forest`·`포레스트`·`Sepia`·`세피아`·`JetBrains`·`accent preset`이 "이전 판" 설명 외에 0건(grep). 앞머리는 2단계에서 바꾸므로 이 검사에서 뺀다.
  - `python3 scripts/docs/verify_documentation.py` 종료 코드 0, `python3 -B scripts/verify_agent_kit.py` 종료 코드 0.
  - `frontend/tests` 95개가 0단계 전과 같은 결과(앞머리 값을 안 바꿨으므로).
- **위험.** 새 계약과 코드가 2단계 끝까지 어긋난다. 이 기간에 다른 작업이 옛 규칙(포레스트)으로 화면을 고칠 수 있다.
- **되돌리기.** 문서만 바뀌므로 해당 커밋을 되돌린다. 코드 영향 없음.

### 1단계. 선결 검증

- **목표.** 1단계 감사의 V1~V3(추정, NOT_RUN)과 iOS 14 대체 구현 V4을 실제로 재현해 사실로 확정하고, 개편 결과를 네이티브·Electron에서 검증할 수 있게 만든다.
- **범위(파일).** `frontend/src/features/auth/apiEndpoint.mjs`, `frontend/src/router/index.js`(라우터 모드, catch-all), `frontend/vite.config.js`(`base`), `frontend/package.json`(빌드 스크립트), `frontend/index.html`(`viewport-fit=cover`), `frontend/capacitor.config.ts`, `frontend/electron/main.cjs`, `frontend/ios/`, `frontend/android/`.

| 검증 | 확인할 것 | 근거(사실) |
| --- | --- | --- |
| V1 빌드 프로필 | 네이티브·Electron 번들의 API 주소 주입, 라우터 모드(hash 또는 history + 대체), `base`, 없는 경로 처리 | `apiEndpoint.mjs`가 상대 `/api`, 라우터 기본 history(`router/index.js:380`), catch-all 없음(지금은 `router/index.js:392`에 있음), `base: './'`(2026-12-25에 `/`로 바꿈, 07 RUN-339) |
| V2 safe-area | iPhone 노치·홈 인디케이터, Android 15 edge-to-edge에서 헤더·하단 겹침 | `index.html:5`에 `viewport-fit` 없음, `env(safe-area-inset-*)`는 `FloatingChat.vue:84` 한 곳 |
| V3 뒤로가기 | Android 뒤로가기와 시트·모달·드로어·채팅 연동, iOS 가장자리 스와이프 | `@capacitor/app` 없음(D12로 도입 승인, 설치는 6단계). 지금은 7.1.2가 설치돼 있고 Android 뒤로 가기가 이어져 있음(2026-12-25, 07 RUN-339). iOS 가장자리 스와이프는 하지 않음 |
| V4 iOS 14 대체 구현(D13) | iOS 14 시뮬레이터 또는 기기에서 높이(`100vh` + JS `--vh` 또는 `-webkit-fill-available`), `aria-hidden`+포커스 가두기, 창 크기 등급 미디어 쿼리(컨테이너 쿼리 없이)가 의도대로 동작하는지 | `project.pbxproj`의 `IPHONEOS_DEPLOYMENT_TARGET = 14.0`(유지, D13). WKWebView 지원 범위는 저장소 밖 정보 |

- **산출물.**
  - 플랫폼별 빌드 프로필 정의(환경변수 이름, 라우터 모드, `base`).
  - "찾을 수 없는 화면" catch-all 라우트(경로 91 → 92개, 사용자 화면은 그대로. `/more`는 3단계에서 추가).
  - `viewport-fit=cover`.
  - iOS 14 대체 구현의 공통 조각(D13): `--vh` 설정 함수, 시트·드로어·대화상자의 `aria-hidden`+포커스 가두기·복귀 composable(폴리필 의존성 없이 자체 작성), 창 크기 등급 미디어 쿼리 표. 3~4단계가 이것을 쓴다.
  - 검증표: 플랫폼 × (첫 화면, 로그인, 하위 경로 새로고침, 뒤로가기, 노치 겹침)를 PASS·FAIL·NOT_RUN으로 기록.
- **종료 조건.** iOS 시뮬레이터·Android 에뮬레이터·Electron 패키지에서 위 5항목이 모두 기록되고, FAIL마다 원인과 처리 단계(1·3·6)가 정해짐. 뒤로가기 처리는 `@capacitor/app` 승인 여부에 따라 6단계로 미룰 수 있다.
- **위험.** 라우터 모드를 hash로 바꾸면 기존 공유 링크(`/p/:token` 등) 모양이 바뀐다. 웹은 history를 유지하고 네이티브·Electron만 바꾸는 분기가 필요하다. 시뮬레이터·에뮬레이터 확보가 확인 불가다.
- **되돌리기.** 빌드 프로필은 환경변수로 켜고 끄므로 웹 기본 동작은 바뀌지 않는다. catch-all은 라우트 한 줄 삭제로 되돌린다.

### 2단계. 토큰·테마 이관

- **목표.** 화면 구조를 바꾸지 않고 색·글꼴·간격·모서리·그림자 토큰을 새 값으로 바꾸고, 테마를 3모드로 줄인다(D3·D4·D5).
- **범위(파일).** `frontend/src/design-system/tokens.css`, `frontend/src/store/theme.js`, `frontend/src/utils/colorTheme.mjs`, `frontend/src/features/settings/themeAccount.mjs`, `frontend/src/views/settings/SettingsThemeView.vue`, `frontend/src/styles.css`(1–2행 글꼴 `@import`), `frontend/src/typography.css`, `DESIGN.md` 앞머리, 테스트 `design-tokens`·`color-theme`·`theme-account`·`typography`.
- **토큰 옮기는 방법.** [디자인 시스템 15절](DESIGN_SYSTEM.md#15-토큰-대응표)의 대응표를 따른다. 새 `--c-*`·`--sp-*` 토큰을 먼저 정의하고 옛 `--color-*`·`--space-*` 이름을 새 값의 별칭으로 남긴다. `--color-accent`는 별칭을 `--c-ink`로 두고 기록 버튼(`.record`)만 `--c-signal`로 바꾼다. 별칭 제거는 7단계다.
- **테마 저장값 이관(D4).** 규칙의 원문은 [디자인 시스템 12절](DESIGN_SYSTEM.md#12-테마-모드와-이관)이다. 요점과 이 계획이 덧붙이는 점은 아래와 같다.

| 저장 위치(사실) | 지금 모양(사실) | 이관(제안) |
| --- | --- | --- |
| `localStorage('timeflow.theme.v1')` | `{ theme, accent, customAccent, followSystem }`, `theme`은 `light·dark·sepia·contrast` | 읽을 때 `sepia → light`, `accent`·`customAccent`는 무시. 키 이름은 유지 |
| 계정 `/api/settings/appearance`의 `value.theme` | 같은 모양. `cleanTheme()`은 알 수 없는 표면·색이면 `null`을 돌려 덮어쓰지 않음(`themeAccount.mjs:8-18`) | `cleanTheme()`이 `sepia`를 `light`로 바꿔 받아들이고 `accent`를 검사하지 않게 고침. **`sepia`를 허용 목록에서 지우기만 하면 세피아 사용자의 계정 값이 이관되지 않고 조용히 무시된다** |
| 플래너 기본 보기 `localStorage('timebar.planner.default-view')` | `daily·weekly·monthly·yearly` | `daily → monthly`(D9, 사용자 결정. 정보구조 O-IA-1) |
| 내 메뉴(고정 항목) | 경로 목록 | `/events/dday → /dday` 등 리다이렉트 경로를 새 경로로 바꿔 저장 |

- 백엔드 API·DB는 바꾸지 않는다. appearance 구역은 JSON 값이라 서버 변경이 필요 없다(사실: `SettingsService.java`의 `SECTIONS`에 `appearance`).
- `makePostDraft`의 카테고리 기본색 `color: '#2f5d46'`(`store/postComposer.js`)은 사용자 콘텐츠 색이지 브랜드 토큰이 아니다. 2단계에서 바꾸지 않고 7단계에서 정한다. 기존 사용자 카테고리 색은 저장값을 덮어쓰지 않고 표시할 때만 가장 가까운 콘텐츠 색 6종으로 매핑한다(O-PL-11, Claude 판단·사용자 확인 전).
- 글꼴: JetBrains Mono `@import`(`styles.css:2`)를 지우고 시간·수치에 `font-variant-numeric: tabular-nums`를 쓴다. Pretendard는 지금 CDN(`styles.css:1`)이다. Pretendard는 OFL 라이선스로 자체 호스팅한다(O-PL-9, Claude 판단·사용자 확인 전, 라이선스 고지 포함).
- **산출물.** 새 토큰 파일, 3모드 테마 store, 이관 함수와 단위 검사, 바뀐 테마 설정 화면(모드 3 + 시스템 따르기, 미리보기·적용·취소·기본값 복원·계정 저장 유지), DESIGN.md 앞머리 값 교체.
- **종료 조건.**
  - 새 토큰 쌍의 대비 계산 검사 PASS(본문 4.5:1, 경계·아이콘·포커스 3:1).
  - 이관 단위 검사: `sepia → light`, 알 수 없는 값 → `light`, `accent` 무시, 계정 값 읽기 실패 때 로컬 값 유지.
  - `frontend/tests` 전체 실행 결과 기록(고친 테스트 외 회귀 0).
  - DESIGN.md 앞머리를 포함해 `JetBrains`·`#2F5D46`·`sepia` 0건(grep, "이전 판" 설명 제외).
  - 1440·1024·768·390·320px에서 라이트·다크·고대비 3모드 주요 화면 5개 캡처 확인(경로: `/`, `/planner/daily`, `/tasks`, `/stats`, `/settings/theme`).
- **위험.**
  - 화면 구조는 그대로인데 색만 바뀐 중간 상태가 나온다. 1단계 감사가 경고한 "기존 컴포넌트에 색만 바꾸기"처럼 보일 수 있으니, 2단계만 배포하지 않고 3단계와 묶어 배포하는 것을 추천한다.
  - 관리자 셸도 같은 전역 CSS를 쓴다. 관리자 화면에는 새 토큰만 적용되어 시각이 함께 바뀐다. 관리자 화면의 구조 개편은 사용자 화면 개편 뒤다(D15). 그동안 관리자 12개 경로의 대비·가로 넘침만 확인한다.
  - 계정 테마 저장 때 `accent`를 빼고 쓰면 되돌린 뒤에는 그 계정의 옛 강조색이 기본값으로 돌아간다. 잃는 것은 색 취향 하나다.
- **되돌리기.** 토큰은 별칭 구조라 `tokens.css`·`store/theme.js` 커밋을 되돌리면 이전 색으로 돌아간다. 로컬 저장 키 모양을 바꾸지 않으므로 로컬 값은 손실 없다. 계정 값은 위 위험 항목 참고.

### 3단계. 셸·내비게이션

- **목표.** [정보구조](INFORMATION_ARCHITECTURE.md)의 목적지 5개, 창 크기 등급별 내비게이션(하단 탭·레일·사이드바), 헤더 전역 기능(검색·알림·만들기·프로필), 기록 중 상태, 더보기 화면, 환경설정 4묶음, D6·D10 숨김을 만든다.
- **범위(파일).**
  - 셸: `frontend/src/App.vue`(셸 로직 집중, 아키텍처 12절 #1)를 헤더·내비게이션·본문·전역 오버레이 컴포넌트로 나눔.
  - 메뉴 정의: `frontend/src/router/index.js`의 `navGroups`를 라우트 정의와 분리한 메뉴 표로(R-IA-3), `router/settingsSections.js` 4묶음.
  - 메뉴 상태: `features/start/personas.mjs`(`MENU_STATUS`, 사용자 유형), `features/nav/favorites.mjs`(고정 항목), `store/navCollapse.js`.
  - 경로 문자열 사본: `features/i18n/translatedRoutes.mjs`, `data/screens.js`, `dev-preview/model.mjs`.
  - 전역 요소: `components/PostComposer.vue`·`store/postComposer.js`(만들기 시트, 저장 후 머묾), `components/GlobalSearchModal.vue`, `components/SidePanel.vue`(알림 팝오버), `features/chat/components/FloatingChat.vue`(제거).
  - 문구: `features/i18n/messages.mjs`(`shellText`), `features/i18n/dictionary.mjs`.
  - CSS: `styles.css`·`typography.css`·`interaction.css`의 셸 규칙, `@media` 값을 600·840·1200 세 개로.
  - iOS 14 대체(D13): 셸 높이는 `100dvh` 대신 `100vh` + JS `--vh`(또는 `-webkit-fill-available`), 드로어·시트·대화상자 뒤 배경은 `inert` 대신 `aria-hidden` + 포커스 가두기·복귀(1단계 composable), 본문 폭에 따른 다단 접기는 컨테이너 쿼리 대신 창 크기 등급 미디어 쿼리(레일·사이드바 폭을 뺀 값을 CSS 변수로 계산). `dvh`·`inert`·`@container`는 이 단계에서 쓰지 않는다.
  - `/more` 라우트(O-IA-5, Claude 판단).
- **산출물.**
  - 새 셸, 리다이렉트 3개(`/events/dday`, `/chat/mentions`, `/chat/tags`), 경로 접두어 활성 표.
  - 키보드 단축키 `/`·`N`·`R`.
  - Critical 결함 C2·C3·C5의 개편형 재구현(선수정으로 현재 디자인에서 이미 고쳐진 상태이므로 새 셸에서 같은 검사를 다시 통과시킨다).
  - 문서 갱신: `docs/product/screen-catalog.md` 재생성, 03 문서 행 갱신(03 문서 8절 규칙).
- **종료 조건.**
  - 91개 라우트(+ `/more` + catch-all)가 새 셸에서 렌더되고, 0단계 기준 기능 회귀 0(아래 [5절](#5-단계별-테스트-전략) 3단계 검사).
  - 390·768·1024·1440px에서 목적지 5개 모두 1회 조작, 검색 1회 조작(R-NAV-1, R-NAV-5).
  - 첫 방문 사이드바 항목 12개 이하(R-IA-1).
  - `App.vue`에 `route.name ===` 비교 0건(R-IA-3).
  - 메뉴 항목이 `<a>`, `<nav>`에 이름(R-NAV-3).
  - 시트·대화상자 키보드 열기·이동·Esc 닫기·포커스 복귀 PASS(R-NAV-4).
  - 320~1440px 문서·`main` 가로 넘침 0(R-LAY-5).
  - 떠 있는 채팅 버튼 0, 헤더 `@` 버튼 0.
  - `MENU_STATUS` 화면(D6 9개 + D10 3개)과 숨긴 설정 구역 `billing`·`integrations`가 메뉴·검색 결과에 0건.
  - iOS 14 기기·시뮬레이터에서 셸 높이가 주소창·키보드 변화에 맞고, 열린 시트·드로어 뒤 요소가 탭 순서·스크린리더에서 빠지며, 닫으면 호출한 버튼으로 포커스가 돌아옴.
- **위험.**
  - 라우트 `name` 한국어 문자열 비교가 여러 곳에 있다(아키텍처 9절). 이름을 바꾸면 동작이 깨진다.
  - 카피 변경으로 영어 사전 키가 어긋나 영어가 한국어로 돌아간다(아키텍처 10절).
  - 셸 교체는 한 번에 모든 화면에 영향을 준다.
  - iOS 14 대체 구현(D13)은 직접 만든 포커스 가두기·`--vh`라 기기별 차이가 생길 수 있다. 1단계 V4와 이 단계 종료 조건으로 확인하고, 폴리필 의존성은 추가하지 않는다.
- **되돌리기.** 셸 교체를 한 PR로 만들고, 화면 쪽은 기존 `PageActions`·`#page-actions` 자리 규칙을 유지해 화면 코드가 새 셸에 의존하지 않게 한다. 문제가 생기면 셸 PR만 되돌린다. 리다이렉트 3개는 라우트 레코드 삭제로 되돌린다.

### 4단계. 핵심 컴포넌트

- **목표.** [컴포넌트 명세](COMPONENT_SPECIFICATION.md)의 공통 컴포넌트를 상태·키보드 동작까지 만든다. 새 UI 라이브러리를 들이지 않고 기존 `components/`·`design-system/`을 확장한다(요구사항 5절).
- **범위(파일).**
  - 새 컴포넌트: `frontend/src/components/` 아래 Button·IconButton·Field·Tabs·SegmentedControl·ListRow·ListDetail·Card·SelectableCard·Dialog·ConfirmDialog·BottomSheet·StateView·StatusBadge·DemoNotice·Toast·PageHeader.
  - 재사용: `Modal.vue`(네이티브 `<dialog>` 동작 유지), `components/icons/AppIcon.vue`·`iconPaths.mjs`(아이콘 다시 그림, 새 아이콘 의존성 없음), `design-system/components.css`.
  - 시범 화면: `/tasks`, `/` (오늘), `/settings/theme`.
- **산출물.** 컴포넌트, 컴포넌트별 상태 목록(기본·hover·focus-visible·pressed·selected·disabled·loading·error·empty), 시범 화면 3개 적용.
- **종료 조건.**
  - 컴포넌트마다 키보드 동작과 터치 44px(Android 48dp) 확인 기록.
  - 시범 화면 3개에서 버튼 클래스 별칭·인라인 `style=`·`confirm()` 0건.
  - 라이브 영역은 화면당 하나(A5).
  - 비활성 글자 대비 4.5:1(B7).
- **위험.** `<button>` 795개·`<input>` 299개를 직접 쓰는 구조라(아키텍처 12절 #4) 전 화면 치환은 5단계까지 길게 간다. 중간에 새·옛 모양이 섞인다.
- **되돌리기.** 새 컴포넌트는 추가만 하고 옛 클래스는 7단계까지 남긴다. 시범 화면 PR을 화면별로 나눠 하나씩 되돌릴 수 있게 한다.

### 5단계. 화면별 개편

- **목표.** [정보구조 11절](INFORMATION_ARCHITECTURE.md#11-페이지별-기존-구조와-변경-후-구조)의 "변경 내용"을 화면별로 구현한다. store 계약(`mode`, 목록, 저장 상태, 오류 필드)은 바꾸지 않는다.
- **범위와 순서.** 화면마다 `docs/design/UI_TASK_TEMPLATE.md`를 채우고 시작한다.

| 순서 | 화면 묶음 | 주요 경로 | 가장 높은 등급 | 이유 |
| --- | --- | --- | --- | --- |
| 5-1 | 오늘 | `/`, `/planner/daily`, `/focus` | Critical | 제품 중심(D1). 홈·일간 플래너 통합, 기록 시작 주 행동, 빈 시간에서 계획(H4·H5·L6). 오늘 화면의 갓생 점수는 통계 식(D16) |
| 5-2 | 기록 | `/tasks`, `/tasks/:id`, `/routines`, `/memos`, `/diary`, `/diary/entry` | Critical | C1·C4(다이어리 삽입), 목록·상세 패턴 |
| 5-3 | 플래너 | `/planner/*`, `/calendar`, `/events`, `/dday`, `/dday/:id`, `/planner/templates` | Critical | C4(D-Day 카드), D-Day 두 화면 합침 |
| 5-4 | 돌아보기 | `/stats`, `/stats/godlife`, `/stats/sources` | High | 실제·시연 분리(3-11절), 갓생 점수 공식은 통계 식으로 통일(루틴 40 + 할 일 35 + 집중 25, D16) |
| 5-5 | 환경설정 | `/settings/*` 15구역 | High | 4묶음, `confirm()` 대체, 시연 표시 |
| 5-6 | 커리어 | `/career`, `/career/activities`, `/work/career`, `/career/applications` | High | 경력·포트폴리오 분할, 로그아웃 주 버튼 |
| 5-7 | 알림·멘션·태그·내 글·머니로그 | `/notifications`, `/mentions`, `/tags`, `/my-posts`, `/money` | Critical(알림 A3는 3단계에서 해결) | 저장 위치 표시 |
| 5-8 | 업무·프로젝트 | `/work/wbs`, `/work/wiki`, `/planner/canvas` | Medium | 허브 탭, 터치 이동 |
| 5-9 | 소셜·커뮤니티·채팅 | `/share*`, `/address`, `/community*`, `/chat` | High(채팅) | 채팅 2분할, 이름 정리 |
| 5-10 | 셸 밖 | `/auth/*`, `/legal`, `/system/*`, `/p/:token` | High(로그인·재설정) | 폼 먼저, 미연결 사전 표시, 법적 링크 줄 |
| 5-11 | 숨김 화면 | D6 9개 + D10 3개 | Low | 새 셸 안에서 준비 중 안내만. 구조 개편 안 함 |

- **산출물.** 화면별 PR, 화면별 상태 정의와 확인 기록.
- **종료 조건(화면마다).**
  - 상태 7종(기본·로딩·빈·오류·성공·비활성·선택) 정의.
  - 1440·1024·768·390·320px와 200% 확대 확인.
  - 키보드 핵심 흐름 PASS(할 일 열기·완료, 계획 만들기, 실제 기록 시작·종료, 다이어리 저장, 설정 변경).
  - store 계약 변경 0.
  - 시연·로컬·서버 표시 규칙 준수.
  - 그 화면의 `display:none` 기능 숨김 0.
- **위험.**
  - 오늘 화면은 홈(`HomeView.vue`)과 일간 플래너(`PlannerDailyView.vue`)를 합친다. 위젯 배치(`store/dashboard.js`)·회고(로컬)·실제 기록(서버 전용) 저장 방식이 섞여 있다.
  - 하드코딩 시연 수치(`HomeView.vue`)를 실제처럼 옮기지 않아야 한다.
- **되돌리기.** 화면 묶음마다 PR을 나눈다. 셸이 화면 내부에 의존하지 않으므로 한 묶음을 되돌려도 다른 화면은 영향이 없다.

### 6단계. 플랫폼 하드닝

- **목표.** [플랫폼 설계 가이드](PLATFORM_DESIGN_GUIDE.md)의 iOS·Android·Electron 동작과 앱 정체성을 맞춘다.
- **범위(파일).** `frontend/capacitor.config.ts`(`appName: 'Timeflow'` → `Timebar Diary`, D7), `frontend/ios/App/App/Info.plist`(표시 이름, 권한 설명 키, 한국어 로컬라이제이션), `frontend/android/app/src/main/res/values/strings.xml`·`styles.xml`·`values-night`, `AndroidManifest.xml`(`windowSoftInputMode`), `frontend/electron/main.cjs`(창 배경 `#f8f8fc` → 새 canvas, 관리자 새 창 허용 범위), 앱 아이콘·스플래시(O-PL-12, Claude 판단: 앱 아이콘·파비콘 새 디자인 포함), 플랫폼 분기(`<html data-platform>`), 방향 고정(D14: Info.plist `UISupportedInterfaceOrientations`(iPhone 세로)·`~ipad`(전 방향), Android는 `MainActivity`에서 `smallestScreenWidthDp < 600`일 때만 세로 고정. 방향 플러그인은 추가하지 않는다), `package.json`의 Capacitor 플러그인 4종(D12).
- **산출물.**
  - 뒤로가기 처리(열린 시트·모달 먼저 닫기 → 하위 화면 → 목적지 루트 → 종료 확인).
  - 키보드 가림 처리, 시스템 바 색.
  - 기록 시작 햅틱(`@capacitor/haptics`, D12 승인).
  - 휴대폰 세로 고정, 태블릿·폴더블 회전 허용(D14).
  - iOS 14 대체 구현을 iOS·Android 실기기·에뮬레이터에서 최종 확인(D13).
  - 앱 이름 통일, 앱 ID `kr.timeflow.app`·`kr.timeflow.desktop`은 유지.
- **종료 조건.**
  - iPhone(노치)·iPad·Android 소형·대형·태블릿 또는 폴더블 에뮬레이터 점검표가 PASS·FAIL·NOT_RUN으로 기록됨.
  - VoiceOver·TalkBack 핵심 흐름 시나리오 5개(J2·J3·J4·J7·J8) 결과 기록.
  - Electron 패키지 첫 화면·관리자 콘솔 열기 확인.
- **위험.** 플러그인 4종은 승인됐지만(D12) 설치 직전에 각 패키지의 `LICENSE`를 다시 확인해야 하고, 라이선스가 다르면 그 플러그인만 멈춘다. Capacitor 7과 맞는 주 버전을 써야 하고 iOS 14 최소 버전(D13)을 지원하는지 설치 전에 확인한다. 휴대폰 세로 고정은 접힌 폴더블 화면과 펼친 화면이 다르므로 폭 기준(`smallestScreenWidthDp`)으로 판단한다. 스토어 제출·서명은 이 단계 범위가 아니다.
- **되돌리기.** 플러그인은 각각 별도 커밋으로 추가해 하나씩 제거할 수 있게 한다. 표시 이름은 설정 값 되돌리기.

### 7단계. 정리

- **목표.** 개편 중 남겨 둔 별칭과 죽은 코드를 지운다.
- **범위(파일).**
  - 죽은 CSS: `styles.css`의 `.side-panel`·`.confirm-card`·`.subrow`·`.switch` 등(D4).
  - 고아 뷰: `views/chat/ChatListView.vue`, `features/chat/views/ChatInbox.vue`, `views/settings/SettingsMenu.vue`(2027-01-02 삭제)(D2).
  - 기획 미리보기 계층: `components/patterns/Pattern*.vue` 12개, `ScreenDetail`, `ScreenDirectory`, `data/screens.js`(D1). 관리자 셸의 `/sitemap`·`/screens/:id`가 쓰므로 관리자 개편(D15, 사용자 화면 개편 뒤) 때 판단.
  - 인라인 스타일 589건, 클래스 별칭, 옛 `--color-*`·`--space-*` 별칭, 글리프·이모지 아이콘.
  - 내부 기획 코드 노출(D5)과 하루 모드 잔여 문구(D6).
- **산출물.** 삭제 PR(묶음별), 남은 별칭 0 확인 기록.
- **종료 조건.**
  - 옛 토큰 별칭 사용 0(grep), `confirm(` 0, 비관리자 화면 인라인 정적 `style=` 0 또는 예외 목록 문서화.
  - 고아 뷰 0, `@media` 값 3종(600·840·1200) 밖 0, 번들 크기 전후 기록.
- **위험.** 전역 CSS 셀렉터를 지우면 우선순위가 바뀌어 옛 스타일이 되살아날 수 있다(아키텍처 12절 #3).
- **되돌리기.** 삭제를 파일 묶음별 커밋으로 나눠 개별로 되돌린다.

## 4. 승인이 필요한 의존성

Capacitor 공식 플러그인 4종은 **사용자가 승인했다**(D12, 사용자 결정 2026-12-18). 설치는 구현 단계이며, 설치 전에 각 패키지의 `LICENSE`를 다시 확인한다(CLAUDE.md 2절). 그 밖의 도구(아래 결정 후보)는 승인되지 않았다. 라이선스 열은 저장소 밖 일반 정보이며 승인 시점에 각 패키지의 `LICENSE`로 다시 확인한다(확인 불가).

| 의존성 | 쓰는 곳 | 없을 때 대체 | 라이선스(확인 필요)·승인 | 단계 |
| --- | --- | --- | --- | --- |
| `@capacitor/app` | Android 뒤로가기·예측형 뒤로, 앱 상태 | 웹 `popstate`만. 하드웨어 뒤로가기가 시트를 닫지 못하고 앱이 종료될 수 있음 | MIT로 알려짐, 승인됨(D12), 설치 전 재확인 | 1(검증), 6 |
| `@capacitor/keyboard` | 키보드 높이·표시 이벤트, 탭 바 숨김 | `visualViewport` 이벤트(WebView 지원 범위 확인 필요) | MIT로 알려짐, 승인됨(D12), 설치 전 재확인 | 6 |
| `@capacitor/status-bar` | 시스템 바 색·겹침, edge-to-edge | CSS `env(safe-area-inset-*)`만 | MIT로 알려짐, 승인됨(D12), 설치 전 재확인 | 6 |
| `@capacitor/haptics` | 기록 시작·정지 햅틱 | 햅틱 없음 | MIT로 알려짐, 승인됨(D12), 설치 전 재확인 | 6 |

- 버전은 지금 Capacitor 7(`frontend/package.json`의 `^7.4.3`)에 맞는 주 버전을 쓴다.
- 결정 후보(이번 단계에서 추가 제안하지 않음, 승인 전): 시각 회귀·E2E 도구(O-PL-7·8, 구현 단계에서 의존성 승인 대상), 컴포넌트 렌더 검사 도구, 접근성 자동 검사 도구. Pretendard 글꼴 파일(OFL, O-PL-9)은 의존성이 아니라 자산이다. 모두 같은 승인 절차를 거친다.
- 폴리필 의존성(`inert`, 컨테이너 쿼리 등)은 추가하지 않는다(D13).

## 5. 단계별 테스트 전략

**사실.** 테스트는 `frontend/tests/*.test.mjs` 95개, `node --test` 정적·로직 검사다. 컴포넌트 렌더·E2E·시각 회귀·접근성 자동 검사가 없다. `npm test` 스크립트가 없어 `node --test --test-concurrency=1 tests/*.test.mjs`로 돌린다(CLAUDE.md 3절). grep 기준으로 셸·메뉴·토큰·작성 모듈·DESIGN.md를 참조하는 테스트가 21개다(`account-day-notice`, `admin-monitoring`, `admin-policy`, `browser-check-fixes`, `career-ledger`, `design-tokens`, `i18n-dictionary`, `i18n-shell`, `moderation`, `nav-favorites`, `notices`, `persona-start`, `portfolio-links`, `responsive-layout`, `routine-today-account`, `selection-state-q33`, `support-tickets`, `task-due-time`, `touch-targets-imp026`, `typography`, `writing-flows`). 이와 별도로 `color-theme`, `theme-account`, `empty-states`가 테마·DESIGN.md에 묶여 있다.

| 단계 | 다시 쓸 테스트 | 새로 둘 검사(제안) | 수동 확인 |
| --- | --- | --- | --- |
| 선(Critical 선수정) | `responsive-layout`, `touch-targets-imp026`, `selection-state-q33` | 결함별 재현 검사(키보드로 두 번째 할 일 열기, 390px 검색·드로어·D-Day 카드·안 읽음 글자). 가능하면 정적 검사 추가 | 390px 키보드·VoiceOver 드로어 확인, iOS 14 드로어 |
| 0 | 없음(앞머리 값 유지) | 문서 검사 2종 | 규칙 문서 grep |
| 1 | 없음 | 빌드 프로필 값 검사(플랫폼별 API 주소·라우터 모드), catch-all 존재 | 시뮬레이터·에뮬레이터·Electron 점검표(iOS 14 대체 구현 V4 포함) |
| 2 | `design-tokens`, `color-theme`, `theme-account`, `typography` | 토큰 쌍 대비 계산, 테마 이관 단위 검사, JetBrains Mono 참조 0 | 3모드 × 5폭 캡처 |
| 3 | `responsive-layout`(브레이크포인트 3종), `nav-favorites`, `persona-start`, `i18n-shell`, `touch-targets-imp026`, `selection-state-q33` | 메뉴 표 검사(목적지 5개 순서, `MENU_STATUS` 화면이 메뉴·검색에 없음, 활성 접두어 표), 리다이렉트 3개, 라우트 91개 + `/more` + catch-all, `route.name ===` 0건 | 키보드만으로 목적지 이동·검색·만들기·알림 |
| 4 | `empty-states`, `touch-targets-imp026` | 컴포넌트 SFC 정적 검사(접근 이름, `aria-*`, 44px 클래스). 렌더 검사는 도구 결정 뒤 | 컴포넌트 상태표 |
| 5 | 화면별 기존 로직 테스트(`writing-flows`, `task-due-time`, `routine-today-account`, `career-ledger` 등) | 화면별 `confirm(`·`display:none` 기능 숨김 0 검사 | 화면별 5폭·200%·키보드 |
| 6 | 없음 | 플랫폼 설정 값 검사(표시 이름, `viewport-fit`, 창 배경) | VoiceOver·TalkBack 시나리오 |
| 7 | 별칭을 참조하던 테스트 | 옛 토큰·`confirm(`·인라인 정적 스타일 수 검사 | 번들 크기 전후 |

- **시각 회귀(결정 필요, O-PL-7, 구현 단계 의존성 승인 대상).** 핵심 화면 7개(정보구조 12절) × 4폭(390·768·1024·1440) × 3모드 기준 캡처를 3단계부터 둔다. 지금 저장소에는 도구가 없다.
- **E2E(결정 필요, O-PL-8, 구현 단계 의존성 승인 대상).** 여정 J2·J3·J4·J7·J9를 로그아웃 시연 상태로 자동화하고, 로그인 상태는 격리 DB(`infra/chat/compose.yml`)로 돌린다. 도구가 없어 의존성 결정이 먼저다.
- 실행 증빙이 없는 PASS는 쓰지 않는다. 결과는 PASS·FAIL·REVIEW·NOT_RUN·N/A로 `docs/agent/records/`에 남긴다(CLAUDE.md 7절).

## 6. 공통 작업 규칙

- API·DB·인증·저장 방식(로컬 시연·서버)·비즈니스 규칙은 바꾸지 않는다. 바꿔야 하면 별도 결정과 별도 작업이다.
- 기존 URL 91개를 유지하고, 바뀌는 3개는 리다이렉트를 둔다([정보구조 11-5](INFORMATION_ARCHITECTURE.md#11-5-바뀌는-경로와-리다이렉트)).
- 카피를 바꾸면 `features/i18n/dictionary.mjs`·`translatedRoutes.mjs`를 같은 변경에서 갱신한다.
- 좁은 화면에서 기능을 `display:none`으로 없애지 않고 시트·다음 화면으로 옮긴다.
- 로컬 시연·미연결 기능을 서버 저장·연결 성공처럼 보이지 않는다.
- 사용자의 미커밋 변경을 보존하고, 커밋·푸시·배포는 요청 범위 안에서만 한다.

## 남은 결정

결정 현황이다. 사용자가 정한 항목(사용자 결정 2026-12-18)은 닫았고, 사용자가 아직 고르지 않은 항목은 Claude가 정한 제안값으로 표시한다. 정보구조에 관한 결정(O-IA-1~6)은 [정보구조 15절](INFORMATION_ARCHITECTURE.md#15-확인-불가와-남은-결정)에 있다.

### 닫힌 결정 (사용자 결정 2026-12-18)

| ID | 질문 | 결정 | 반영 위치 |
| --- | --- | --- | --- |
| O-PL-1 | iOS 최소 버전 | **14 유지**(D13). `dvh`·`inert`·컨테이너 쿼리는 대체 구현: 높이 `100vh` + JS `--vh`(또는 `-webkit-fill-available`), 뒤 배경 `aria-hidden` + 포커스 가두기·복귀(자체 구현, 폴리필 의존성 없음), 컨테이너 쿼리 대신 창 크기 등급 미디어 쿼리 | 1단계 V4, 3단계, [플랫폼 가이드](PLATFORM_DESIGN_GUIDE.md), [컴포넌트 명세](COMPONENT_SPECIFICATION.md) |
| O-PL-2 | 폰 가로 모드 | **휴대폰은 세로 고정, 태블릿·폴더블은 회전 허용**(D14) | 6단계 |
| O-PL-3 | 관리자 셸 개편 시기 | **사용자 화면 개편 뒤**(D15). 그동안 새 토큰만 적용 | 2단계, 7단계 |
| O-PL-4 | 갓생 점수 공식 | **통계 식: 루틴 40 + 할 일 35 + 집중 25**(D16). 오늘·돌아보기 모두 | 5-1, 5-4 |
| O-PL-5 | Critical 결함 선수정 시점 | **개편 전에 현재 디자인에서 먼저 수정**(D11). 개편 1단계 앞의 별도 작은 단계 | [Critical 선수정](#critical-선수정) |
| O-PL-6 | 네이티브 플러그인 4종 | **4개 모두 승인**(D12). 설치는 구현 단계, 설치 전 라이선스 재확인 | 4절, 6단계 |

### Claude 판단 (제안, 사용자 확인 전)

| ID | 질문 | Claude 판단 | 대안 | 영향 |
| --- | --- | --- | --- | --- |
| O-PL-9 | Pretendard 제공 방식 | OFL 라이선스로 **자체 호스팅**한다(오프라인·사내망 대응, 라이선스 고지 포함) | CDN 유지 | 번들 크기, 글꼴 라이선스 고지 |
| O-PL-10 | 화면 단위 동적 import | **라우트 단위로 코드 분할**한다(3단계와 함께 목적지 단위부터) | 단일 번들 유지 | 모바일 첫 로딩(번들 1.58MB) |
| O-PL-11 | 카테고리 기본색 `#2f5d46`과 기존 사용자 카테고리 색 | 저장된 색은 **덮어쓰지 않고**, 표시할 때 가장 가까운 새 콘텐츠 색 6종으로 매핑한다. 새 기본값만 6종 중 하나 | 기존 저장 색도 6종으로 이관 | 사용자 데이터 변경 없음 |
| O-PL-12 | 앱 아이콘·파비콘 | **새 디자인에 포함**한다(잉크 바탕 + 눈금 모티프, 6단계) | 지금 BrandMark 유지, 색만 교체 | 스토어 자산 |

### 남은 결정

구현 단계에서 의존성 승인이 필요한 항목이다. 지금은 정하지 않는다.

| ID | 질문 | 추천 | 대안 | 영향 |
| --- | --- | --- | --- | --- |
| O-PL-7 | 시각 회귀 도구 도입 | 3단계 전에 도입(의존성 승인 필요) | 수동 캡처 비교 | 회귀 탐지 범위 |
| O-PL-8 | E2E 도구 도입 | 3단계 전에 도입(의존성 승인 필요) | 수동 여정 점검 | 여정 검증 |

## 확인 불가

| 항목 | 이유 |
| --- | --- |
| 단계별 기간·인원 | 저장소에 일정·인원 정보 없음 |
| V1~V3 실제 증상 | 시뮬레이터·에뮬레이터·Electron 패키지 미실행(1단계에서 확인) |
| 플러그인 라이선스 | 저장소 밖 정보. 승인 시 패키지 `LICENSE`로 확인 |
| iOS 14 WKWebView에서 대체 구현(`100vh`+`--vh`/`-webkit-fill-available`, `aria-hidden`+포커스 가두기)의 실제 동작 | 기기·시뮬레이터 미실행. 1단계 V4와 3단계에서 확인([요구사항 5절](REDESIGN_REQUIREMENTS.md#5-기술적-제약사항)) |
| 형제 문서와의 세부 일치 | [디자인 시스템](DESIGN_SYSTEM.md)·[컴포넌트 명세](COMPONENT_SPECIFICATION.md)·[플랫폼 설계 가이드](PLATFORM_DESIGN_GUIDE.md)는 같은 날 다른 작업에서 쓰였다. 충돌이 있으면 토큰 값은 디자인 시스템, 컴포넌트 동작은 컴포넌트 명세, 플랫폼 동작은 플랫폼 가이드를 따른다 |
