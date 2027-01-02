---
version: alpha
name: Timebar Diary
description: >-
  A precise, calm instrument for comparing what people planned with what they actually
  did on one timeline. A neutral canvas, deep readable ink, and a single signal color
  reserved for "now" and "recording" keep the focus on time. Hierarchy comes from
  spacing, type, and alignment rather than decorative cards, gradients, or loud color.
colors:
  canvas: "#F7F7F6"
  surface: "#FFFFFF"
  surface-sunken: "#EFEFED"
  surface-raised: "#FFFFFF"
  line: "#E4E4E1"
  line-strong: "#7A7C78"
  ink: "#18191A"
  ink-2: "#2E302D"
  muted: "#5E605C"
  plan: "#8A8C88"
  plan-fill: "#F1F1EF"
  signal: "#B8430C"
  signal-hover: "#9E3807"
  signal-tint: "#FBEDE6"
  on-ink: "#FFFFFF"
  on-signal: "#FFFFFF"
  success: "#1F7A4D"
  warning: "#8A5A00"
  danger: "#A3123F"
  info: "#2456A6"
  scrim: "rgba(17, 18, 17, 0.4)"
  cat-slate: "#4A6274"
  cat-sage: "#4F7A62"
  cat-ochre: "#8A6A3C"
  cat-rose: "#9E5470"
  cat-violet: "#62559A"
  cat-teal: "#2F7672"
typography:
  display:
    fontFamily: "Pretendard Variable, Pretendard, sans-serif"
    fontSize: 40px
    fontWeight: 700
    lineHeight: 44px
    letterSpacing: -0.02em
  title-1:
    fontFamily: "Pretendard Variable, Pretendard, sans-serif"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.015em
  title-2:
    fontFamily: "Pretendard Variable, Pretendard, sans-serif"
    fontSize: 22px
    fontWeight: 650
    lineHeight: 30px
    letterSpacing: -0.01em
  title-3:
    fontFamily: "Pretendard Variable, Pretendard, sans-serif"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: 0
  body:
    fontFamily: "Pretendard Variable, Pretendard, sans-serif"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0
  body-strong:
    fontFamily: "Pretendard Variable, Pretendard, sans-serif"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0
  label:
    fontFamily: "Pretendard Variable, Pretendard, sans-serif"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0
  caption:
    fontFamily: "Pretendard Variable, Pretendard, sans-serif"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.01em
rounded:
  4: 4px
  6: 6px
  10: 10px
  16: 16px
  full: 9999px
spacing:
  0: 0
  2: 2px
  4: 4px
  8: 8px
  12: 12px
  16: 16px
  20: 20px
  24: 24px
  32: 32px
  40: 40px
  48: 48px
  64: 64px
components:
  app-shell:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
  sidebar:
    backgroundColor: "{colors.surface-sunken}"
    textColor: "{colors.ink-2}"
    padding: "{spacing.16}"
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.on-ink}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.6}"
    padding: "{spacing.12} {spacing.16}"
    height: 44px
  button-record:
    backgroundColor: "{colors.signal}"
    textColor: "{colors.on-signal}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.6}"
    padding: "{spacing.12} {spacing.16}"
    height: 44px
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.6}"
    padding: "{spacing.12} {spacing.16}"
    height: 44px
  icon-button:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.6}"
    size: 44px
  text-input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.6}"
    padding: "{spacing.12} {spacing.16}"
    height: 44px
  list-group:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.10}"
    padding: "{spacing.16}"
  segmented-control:
    backgroundColor: "{colors.surface-sunken}"
    textColor: "{colors.ink-2}"
    typography: "{typography.label}"
    rounded: "{rounded.6}"
    padding: "{spacing.2}"
  theme-option-card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.10}"
    padding: "{spacing.12}"
  time-block-plan:
    backgroundColor: "{colors.plan-fill}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.4}"
  time-block-actual:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.on-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.4}"
---

# Timebar Diary Design System

이 본문은 2026-12-18에 채택한 UI 개편 계약이다(사용자 결정 D1–D16). 근거와 세부 값은 [개편 계획](docs/ui-redesign/REDESIGN_PLAN.md), [디자인 시스템](docs/ui-redesign/DESIGN_SYSTEM.md), [정보구조](docs/ui-redesign/INFORMATION_ARCHITECTURE.md), [컴포넌트 명세](docs/ui-redesign/COMPONENT_SPECIFICATION.md), [플랫폼 설계 가이드](docs/ui-redesign/PLATFORM_DESIGN_GUIDE.md)에 있다. 이 문서와 원천 문서가 다르면 이 문서와 [구현 계획](docs/superpowers/plans/2026-12-18-ui-redesign-impl.md)의 결정을 따른다.

앞머리(YAML)의 색은 라이트 모드 값이고, 2단계(2026-12-18)부터 `frontend/src/design-system/tokens.css`와 같은 값이다. `tests/design-tokens.test.mjs`가 앞머리와 2장 `CSS token mapping`을 `tokens.css`와 비교하고, 다크·고대비·파스텔 값과 대비, 파스텔의 신호색 불변은 `tests/theme-modes.test.mjs`가 검사한다.

## 1. Overview

### Product and design intent

Timebar Diary(저장소 이름 `vue-timeflow`)는 계획(Plan)과 실제 기록(Actual)을 같은 시간축에서 비교하는 개인 시간관리 서비스다. 제품의 중심은 **오늘 계획을 세우고 실제 기록을 남기는 일**이다(D1). 커리어·업무·소셜 같은 나머지 영역은 더보기 아래에서 그대로 쓴다(D2).

핵심 사용자 작업은 다음 네 가지다.

1. 오늘의 계획과 할 일을 한눈에 본다.
2. "지금부터 기록"으로 실제 시간을 바로 남긴다.
3. 계획한 시간과 실제로 쓴 시간을 같은 눈금에서 비교한다.
4. 지난 기록을 부담 없이 돌아본다.

운영·관리 화면은 사용자 화면 개편 뒤에 바꾼다. 그동안 관리자 화면에는 새 토큰만 적용한다(D15).

### Adopted decisions

| ID | 결정 |
|---|---|
| D1 | 제품 중심은 "오늘 계획 세우고 실제 기록 남기기" |
| D2 | 오늘 중심 정보구조. 목적지 5개(오늘·플래너·기록·돌아보기·더보기), 나머지는 더보기 |
| D3 | 새 브랜드 "정밀한 계기판" |
| D4 | 테마는 모드 4개(라이트·다크·고대비·파스텔)만. 파스텔은 2026-12-19에 더했고 신호색·상태색·분류색은 라이트와 같다(파스텔은 바탕·선·잉크의 색조일 뿐 새 의미색이 아니다). 강조색 선택과 종이색 모드는 없앤다 |
| D5 | 글꼴은 Pretendard 하나 + 탭형 숫자(`tabular-nums`). 고정폭 글꼴은 없앤다 |
| D6 | 준비 중·연결 전 화면은 메뉴에서 숨기고 URL은 유지 |
| D7 | 앱 표시 이름은 Timebar Diary로 통일, 앱 ID `kr.timeflow.app` 유지 |
| D8 | Figma 새 파일 생성 |
| D9 | 플래너 기본 보기는 월간. 저장된 `daily`는 `monthly`로 한 번만 옮긴다 |
| D10 | 배지 없는 시연 화면과 설정 구역 `billing`·`integrations`도 메뉴에서 숨김, URL 유지. 실제 자료로 바뀐 화면은 다시 올린다(2026-12-27 `/diary/summary`, 2026-12-29 `/routines/history`·`/work/history`·`/work/labor`). 지금 남은 배지 없는 시연 화면은 없다 |
| D11 | Critical 결함 5건(C1–C5)은 개편 전에 현재 디자인에서 먼저 고친다 |
| D12 | Capacitor 플러그인 `@capacitor/app`·`keyboard`·`status-bar`·`haptics` 승인(설치 전 라이선스 재확인). 로그인 토큰은 `@aparajita/capacitor-secure-storage`(MIT, 2026-12-24 DEC-165) |
| D13 | iOS 최소 버전 15.0(2026-12-24에 14에서 올림: Xcode 27이 빌드하는 가장 낮은 값이 15.0, 사용자 결정). `dvh`·`inert`·컨테이너 쿼리·`showModal` 대체 구현은 웹 모바일 브라우저도 쓰므로 유지한다. flex `gap`은 iOS 14.0–14.4.x 웹 브라우저에서 간격이 0이 되는 한계를 알고 대체하지 않는다(2026-12-19, "iOS 14 fallbacks"의 유지 근거) |
| D14 | 휴대폰은 세로 고정, 태블릿·폴더블은 회전 허용 |
| D15 | 관리자 화면은 사용자 화면 개편 뒤. 그동안 새 토큰만 적용 |
| D16 | 갓생 점수는 통계 식(루틴 40 + 할 일 35 + 집중 25) 하나로 통일 |

### Atmosphere

**정밀한 계기판(Precision Instrument).** 한 줄 정의는 "하루를 눈금으로 읽는 도구"다. 장식 없이 눈금·숫자·선으로 위계를 만든다.

- 흑연 무채색(파스텔은 라벤더 색조의 중립)이 화면의 95%를 차지한다. 신호색(번트 버밀리언) 하나는 **지금**과 **기록 중** 두 의미에만 쓴다.
- 주 버튼은 잉크(거의 검정) 채움이다. 신호색 버튼은 "지금부터 기록"·"기록 시작" 전용이다.
- 깊이는 1px 선과 표면 단계로 만든다. 그라디언트·유리 질감·장식 블롭·큰 그림자·이모지 아이콘은 쓰지 않는다.
- 시간 눈금(timebar)이 브랜드 모티프다. 15분마다 짧은 눈금, 1시간마다 긴 눈금과 탭형 숫자를 둔다. 로고, 빈 상태 그림, 로딩 표시도 이 눈금에서 가져온다.

Claude 또는 다른 서비스의 화면을 그대로 복제하지 않는다. Timebar Diary의 색상·로고·정보 구조는 독자적으로 유지한다.

### Key characteristics

- 기본 화면은 **라이트**다. 모드는 라이트·다크·고대비·파스텔이고 시스템 설정을 따를 수 있다.
- 신호색은 한 화면에서 면 하나만 차지한다(기록 버튼 또는 기록 중 막대).
- Plan은 회색 점선 윤곽 + "계획" 라벨, Actual은 잉크 채움 + "실제" 라벨이다. 색만으로 두 상태를 구별하지 않는다.
- 숫자가 주인공이다. 시각·기간·비율은 Pretendard 탭형 숫자로 크게 쓴다.
- 카드 수를 늘려 화면을 채우지 않는다. 구획은 선과 표면 단계로 나눈다.
- 320px 화면과 200% 확대에서도 핵심 흐름을 유지한다.

### Product principles

| # | 원칙 | Do | Don't |
|---|---|---|---|
| P1 | 숫자가 주인공 | 시각·소요 시간·비율을 탭형 숫자로 크게 쓰고, 설명은 옆에 작게 쓴다 | 숫자를 아이콘·일러스트로 감싸 장식한다 |
| P2 | 신호는 하나 | 신호색은 지금선·기록 버튼·기록 중 행에만 쓴다 | 링크·선택·배지·차트 강조에 신호색을 쓴다 |
| P3 | 모양으로 말한다 | 계획 = 점선 윤곽, 실제 = 채움, 상태 = 아이콘 + 글자 | 색 차이 하나로 완료·안 읽음·오류를 알린다 |
| P4 | 선과 면으로 나눈다 | 구획은 1px 선과 표면 단계, 떠 있는 요소만 그림자 | 카드마다 그림자, 카드 안에 카드 |
| P5 | 행동 하나 | 화면마다 주 행동 하나(오늘 화면은 "지금부터 기록") | 같은 크기의 주 버튼 여러 개를 나란히 둔다 |
| P6 | 탓하지 않는다 | 계획보다 적게 한 시간은 중립 글자로 "계획보다 40분 적어요" | 미완료에 빨강, 실패 아이콘, 경고 문구 |
| P7 | 사실대로 보인다 | 시연·이 브라우저 저장·서버 저장을 같은 배너 규칙으로 구분한다 | 시연 수치를 실제 데이터와 같은 묶음에 섞는다 |

실제 기록은 주요 흐름에서 3번의 탭/클릭 안에 시작할 수 있어야 한다. 로컬 시연 저장이나 미연결 기능을 서버 저장·실제 연동처럼 표현하지 않는다.

## 2. Colors

### Naming

새 색 변수는 `--c-` 접두를 쓴다. 역할 이름만 쓰고 색 이름(`--green`)은 쓰지 않는다. 콘텐츠(카테고리) 색만 `--c-cat-<이름>`으로 색 이름을 쓴다(사용자가 이름으로 고르기 때문). 아래 표의 값은 2단계(2026-12-18)부터 `tokens.css`의 모드 블록(`:root, [data-theme="light"]`, `[data-theme="dark"]`, `[data-theme="contrast"]`)에 있다.

### Light (기본)

| 토큰 | 값 | 역할 | 대비(측정) |
|---|---:|---|---|
| `--c-canvas` | `#F7F7F6` | 앱 배경 | |
| `--c-surface` | `#FFFFFF` | 목록 그룹·입력·시트·모달 | canvas와 1.07(선으로 구분) |
| `--c-surface-sunken` | `#EFEFED` | 사이드바·구획·세그먼트 트랙·선택 배경 | |
| `--c-line` | `#E4E4E1` | 장식 구분선(의미 없음) | surface 1.27 |
| `--c-line-strong` | `#7A7C78` | 입력 외곽선·조작 경계 | surface 4.22 · canvas 3.93 · sunken 3.66 |
| `--c-ink` | `#18191A` | 제목·본문·주 버튼·Actual 채움·포커스 링 | canvas 16.42 · surface 17.61 · sunken 15.29 |
| `--c-ink-2` | `#2E302D` | 보조 본문 | surface 13.32 · canvas 12.42 |
| `--c-muted` | `#5E605C` | 캡션·메타 | canvas 5.93 · surface 6.36 · sunken 5.52 |
| `--c-plan` | `#8A8C88` | Plan 점선 윤곽(1.5px dashed) | surface 3.39 · canvas 3.17 · plan-fill 3.00 |
| `--c-plan-fill` | `#F1F1EF` | Plan 블록 옅은 채움(선택) | ink 글자 15.57 |
| `--c-signal` | `#B8430C` | 지금선·기록 버튼·기록 중 | surface 5.46 · canvas 5.09 · ink 채움과 3.23 |
| `--c-signal-hover` | `#9E3807` | 기록 버튼 hover | 흰 글자 6.95 |
| `--c-signal-tint` | `#FBEDE6` | 기록 중 행 배경 | signal 글자 4.77 · ink 글자 15.39 |
| `--c-on-ink` | `#FFFFFF` | 잉크 버튼 글자 | 17.61 |
| `--c-on-signal` | `#FFFFFF` | 기록 버튼 글자 | 5.46 |
| `--c-success` | `#1F7A4D` | 저장 완료 | surface 5.32 · canvas 4.96 |
| `--c-warning` | `#8A5A00` | 주의 | surface 5.93 · canvas 5.53 |
| `--c-danger` | `#A3123F` | 오류·위험 | surface 7.73 · canvas 7.21 |
| `--c-info` | `#2456A6` | 정보·시연 | surface 7.10 · canvas 6.63 |
| `--c-disabled-fg` | = `--c-muted` | 비활성 글자 | sunken 5.52 |
| `--c-disabled-bg` | = `--c-surface-sunken` | 비활성 채움 | |
| `--c-scrim` | `rgba(17,18,17,.40)` | 모달·시트 뒤 막 | |

### Dark

다크는 라이트를 뒤집지 않는다. 잉크가 밝은색이 되고, Actual 채움도 밝은 잉크다.

| 토큰 | 값 | 대비(측정) | 비고 |
|---|---:|---|---|
| `--c-canvas` | `#111211` | | |
| `--c-surface` | `#1A1B1A` | canvas와 1.09 | |
| `--c-surface-sunken` | `#0B0C0B` | | |
| `--c-surface-raised` | `#222321` | | 다크에서 그림자 대신 쓰는 팝오버·시트 표면 |
| `--c-line` | `#2A2C2A` | surface 1.23 | 장식 |
| `--c-line-strong` | `#7E817C` | surface 4.37 · canvas 4.76 | |
| `--c-ink` | `#F2F2EF` | canvas 16.74 · surface 15.40 · sunken 17.47 | |
| `--c-ink-2` | `#D6D7D2` | surface 11.94 | |
| `--c-muted` | `#A3A59F` | canvas 7.55 · surface 6.94 · sunken 7.88 | |
| `--c-plan` | `#8A8C88` | surface 5.09 · canvas 5.53 · plan-fill 4.65 | |
| `--c-plan-fill` | `#222321` | ink 글자 14.07 | |
| `--c-signal` | `#FF7A45` | canvas 7.26 · surface 6.68 · Actual 채움(ink)과 2.31 | 글자는 `#111211` |
| `--c-signal-hover` | `#FF9467` | on-signal 8.66 | |
| `--c-signal-tint` | `#2A1A12` | signal 글자 6.47 · ink 글자 14.92 | |
| `--c-on-ink` | `#111211` | 16.74 | |
| `--c-on-signal` | `#111211` | 7.26 | |
| `--c-success` | `#4FC28A` | surface 7.75 | |
| `--c-warning` | `#E0A040` | surface 7.63 | |
| `--c-danger` | `#FFB3C6` | surface 10.30 · canvas 11.19 · signal과 1.54 | 신호색과 구분되게 밝게 바꾼 값 |
| `--c-info` | `#7AA7F0` | surface 7.09 | |
| `--c-scrim` | `rgba(0,0,0,.60)` | | |

### High contrast

고대비는 밝은 바탕 하나만 둔다(어두운 고대비는 범위 밖). 본문 글자는 7:1(AAA)을 목표로 한다.

| 토큰 | 값 | 대비(측정) | 비고 |
|---|---:|---|---|
| `--c-canvas`, `--c-surface` | `#FFFFFF` | | |
| `--c-surface-sunken` | `#EBEBEB` | ink 17.62 · muted 9.54 | |
| `--c-ink` | `#000000` | 21.00 | |
| `--c-muted` | `#3A3A3A` | canvas 11.37 | |
| `--c-line`, `--c-line-strong` | `#000000` | 21.00 | 1px, 장식선도 검정 |
| `--c-plan` | `#000000` | 21.00 | 2px dashed |
| `--c-signal` | `#B23C00` | canvas 5.93 · 흰 글자 5.93 · 검정 Actual과 3.54 | 글자보다 면·선으로 쓰고 글자에는 ink를 쓴다 |
| `--c-success` | `#0A5C34` | 8.10 | |
| `--c-warning` | `#6B4500` | 8.48 | |
| `--c-danger` | `#8A0F33` | 9.56 | |
| `--c-info` | `#0A3F8F` | 9.90 | |
| 포커스 링 | 3px ink | | |

Windows 강제 색 모드(`forced-colors: active`)에서는 시스템 색을 따른다. Plan은 `border-style: dashed`가 남고 Actual은 `CanvasText` 채움으로 바뀌어 모양 구분이 유지된다(확인 불가).

### Pastel

파스텔은 밝은 바탕에 라벤더 한 색조만 얹은 네 번째 모드다(D4, 2026-12-19). 색조는 바탕·선·잉크에만 있다. **신호색(`--c-signal`·`-hover`·`-tint`)과 `--c-on-ink`·`--c-on-signal`, 상태색 넷, 분류색 여섯, `--c-scrim`은 라이트와 같은 값**이라 "신호는 지금과 기록, 하나"(P2)가 그대로다. 파스텔 분위기를 더하려고 신호색이나 상태색을 연하게 바꾸지 않는다(대비가 무너지고 새 의미색이 생긴다).

| 토큰 | 값 | 대비(측정) | 비고 |
|---|---:|---|---|
| `--c-canvas` | `#F5F2FC` | ink 15.81 · muted 6.65 · signal 4.94 | |
| `--c-surface`, `--c-surface-raised` | `#FDFCFF` | ink 17.10 · muted 7.19 · signal 5.34 | 파스텔은 그림자를 쓰므로 raised는 surface와 같다 |
| `--c-surface-sunken` | `#EDE8F8` | ink 14.57 · muted 6.13 · signal 4.55 | 글자 쌍 중 가장 낮은 값(4.5 바로 위). 더 어둡게 칠하지 않는다 |
| `--c-line` | `#DDD6EF` | surface 1.38 | 장식 |
| `--c-line-strong` | `#736C8D` | surface 4.82 · canvas 4.46 · sunken 4.11 | 입력·조작 경계 |
| `--c-ink` | `#1B1729` | | |
| `--c-ink-2` | `#332D47` | surface 12.78 | |
| `--c-muted` | `#585270` | | |
| `--c-plan` | `#7B7495` | surface 4.30 · canvas 3.98 · plan-fill 3.82 | |
| `--c-plan-fill` | `#F1EDFA` | ink 글자 15.18 | |
| `--c-signal` · `-hover` · `-tint` | `#B8430C` · `#9E3807` · `#FBEDE6` | signal/tint 4.77 · signal/ink 3.20 | 라이트와 같다 |
| `--c-on-ink` · `--c-on-signal` | `#FFFFFF` | on-signal 5.46 | 라이트와 같다 |
| `--c-success` · `warning` · `danger` · `info` | 라이트와 같다 | success/canvas 4.81 · warning/canvas 5.36 · danger/canvas 6.99 · info/canvas 6.42 | |
| `--c-scrim` | `rgba(17,18,17,.40)` | | 라이트와 같다 |

- 포커스 링은 라이트와 같은 2px ink다. 그림자 두 개(`--shadow-overlay`·`--shadow-modal`)도 라이트와 같다.
- 라벤더 색조를 쓰는 곳은 위 표의 바탕·선·잉크 토큰뿐이다. 화면 CSS에 색 코드를 따로 쓰지 않는다.
- 남은 한계: 눈의 편안함·실제 기기에서의 인상은 측정하지 않았다(Known gaps).

### Contrast rules

- 일반 텍스트는 배경과 최소 4.5:1, 큰 텍스트는 3:1, 조작 경계·의미 있는 아이콘·포커스 표시는 인접 색과 3:1 이상이다. 위 표들의 쌍은 모두 이 기준을 넘는다(라이트 38, 다크 31, 고대비 13쌍). 파스텔은 `tests/theme-modes.test.mjs`가 모드 공통 쌍과 신호색·상태색 쌍을 잰다.
- 나란히 놓이는 그래픽 쌍은 따로 잰다. 다크 지금선과 Actual 채움은 2.31이라, 지금선이 Actual 블록을 지날 때 위아래에 `--c-canvas` 1px 띠(halo)를 둔다. 지금선 머리에는 원형 표식과 현재 시각 글자를 둬 모양으로도 알린다. 모든 모드에 같은 규칙을 쓴다.
- `--c-danger`와 `--c-signal`은 밝기 차가 작다(라이트 1.42, 다크 1.54). danger는 늘 아이콘 + 글자와 함께 쓰고 신호색 요소 바로 옆에 두지 않는다.
- `--c-plan`과 `--c-plan-fill`은 3.00으로 여유가 없다. plan-fill은 선택 사항이고 더 어둡게 칠하지 않는다. Plan 식별의 1차 신호는 점선 모양과 "계획" 라벨이다.
- 네 모드 값은 CSS `:root[data-theme=…]` 블록에 고정한다. 실행 중 색을 계산해 주입하지 않는다.

### Color roles

| 의미 | 색 | 함께 쓰는 단서 | 쓰지 않는 곳 |
|---|---|---|---|
| 지금 | signal | 지금선 원형 머리 + 현재 시각 | 오늘 날짜 외 강조 |
| 기록 중 | signal, signal-tint | 녹화 점 아이콘 + "기록 중" + 경과 시간 | 일반 진행률 |
| 계획 | plan | 점선 윤곽 + "계획" 라벨(화면 읽기 "계획:") | |
| 실제 | ink | 채움 + "실제" 라벨(화면 읽기 "실제:") | |
| 성공·저장 완료 | success | 체크 아이콘 + "저장했어요" | 계획 달성률 |
| 주의 | warning | 삼각 아이콘 + 문구 | |
| 오류·위험 | danger | 원형 느낌표 아이콘 + 원인 문구 | 계획 미완료, 목표 미달 |
| 정보·시연 | info | 원형 i 아이콘 + 문구 | |
| 링크 | ink + 밑줄 | 밑줄 | signal |
| 선택 | surface-sunken + ink 막대 | 체크 아이콘 또는 굵기 600 | signal |

### Signal color rules

- 신호색(`--c-signal`)은 **지금**(지금선, 차트의 오늘 칸 눈금 표식)과 **기록**(기록 버튼, 기록 중 행·막대) 두 의미에만 쓴다.
- 한 화면에서 신호색 면은 하나다. 기록 중에는 기록 버튼이 숨고 기록 중 막대가 그 면을 차지한다.
- 주 버튼, 링크, 포커스, 선택, 배지, 일반 차트 강조, 넓은 배경에는 신호색을 쓰지 않는다. 이 자리는 ink다.
- 신호색은 사용자가 바꾸지 않는다. 사용자가 고르는 색은 콘텐츠 색뿐이다.
- 계획 미완료에는 danger를 쓰지 않는다. "다음에", "이월", "미기록"처럼 중립 문구를 쓴다.

### Content colors

사용자가 일정·할 일·메모에 붙이는 색이다. 서비스 색(ink·signal·상태)과 따로 쓴다. 작은 칩 표식과 타임라인 블록 왼쪽 4px 막대에만 쓰고 늘 이름과 함께 보인다. 넓은 면을 칠하지 않는다.

| 이름 | 라이트 | surface 대비 | 다크 | 다크 surface 대비 |
|---|---:|---:|---:|---:|
| `--c-cat-slate` | `#4A6274` | 6.38 | `#8FA7BA` | 6.91 |
| `--c-cat-sage` | `#4F7A62` | 4.89 | `#8DB89F` | 7.81 |
| `--c-cat-ochre` | `#8A6A3C` | 4.99 | `#C9A673` | 7.56 |
| `--c-cat-rose` | `#9E5470` | 5.31 | `#D696AE` | 7.27 |
| `--c-cat-violet` | `#62559A` | 6.39 | `#A99DDB` | 7.02 |
| `--c-cat-teal` | `#2F7672` | 5.31 | `#7BBDB8` | 8.07 |

- 사용자가 예전에 직접 고른 hex 색은 그대로 보인다. 다크에서는 표시할 때만 밝기를 옮겨 3:1을 맞추고 저장값은 덮어쓰지 않는다.
- 고대비에서는 칩 표식을 1px 검정 테두리 안에 둔다.
- 차트는 범례 상자보다 막대 옆 직접 라벨을 쓰고, 선 모양·점 모양·라벨을 함께 쓴다. 색만으로 시리즈를 구분하지 않는다.
- 조각이 맞닿는 차트(도넛)는 조각 사이에 바탕색 틈을 두고 범주마다 다른 토큰을 준다(2026-12-23, DEC-125).
- 콘텐츠 색은 `--c-cat-*` 6종이다(2단계). 옛 `--color-content-*`는 이 색을 가리키는 별칭이고, 새 표에 없는 `--color-content-steel`은 그 색을 고른 기존 항목을 위해 옛 값을 남겼다.

### Plan and Actual marks

| 요소 | Plan(계획) | Actual(실제) | 기록 중 |
|---|---|---|---|
| 면 | 없음 또는 `--c-plan-fill` | `--c-ink` 채움 | `--c-signal-tint` |
| 선 | 1.5px dashed `--c-plan`(고대비 2px 검정) | 없음 | 왼쪽 2px `--c-signal` |
| 글자 | ink | `--c-on-ink` | ink |
| 라벨 | "계획" | "실제" | 녹화 점 + "기록 중 00:42" |
| 화면 읽기 | "계획: 09:00–10:30 기획 회의" | "실제: 09:10–10:20 기획 회의" | "기록 중: 기획 회의, 42분 경과" |
| 차이 표기 | | "계획보다 20분 적어요"(muted 글자) | |

색이 하나도 구분되지 않는 흑백 인쇄에서도 점선(패턴)·채움·라벨로 구분돼야 한다.

### Theme modes

| 모드 | 저장 키 값 | 화면 이름 | `data-theme` |
|---|---|---|---|
| 라이트(기본) | `light` | 라이트 | `light` |
| 다크 | `dark` | 다크 | `dark` |
| 고대비 | `contrast` | 고대비 | `contrast` |
| 파스텔 | `pastel` | 파스텔 | `pastel` |

- "시스템 설정 따르기"(`followSystem`)는 유지한다. 시스템이 어두우면 다크, 아니면 라이트다. 켜 둔 동안에는 고른 모드(고대비·파스텔 포함)가 쓰이지 않고 기기 설정만 따른다.
- 고대비 제안(2026-12-19 구현): 시스템이 `prefers-contrast: more`이면 고대비 모드를 제안하는 안내를 셸 맨 위에 한 번 보인다. 자동으로 전환하지 않고 고르는 일은 테마 모드 화면에서 한다. `TbBanner info`(닫기 가능) 안에 문구와 "테마 모드 열기" 링크를 두고, 세피아 이관 안내가 보이는 동안과 채팅 화면에서는 뒤로 미룬다. 이미 고대비를 쓰는 사용자와 "시스템 설정 따르기"를 켠 사용자에게는 보이지 않는다(라이트·다크·파스텔 사용자에게는 보인다). 닫거나 링크를 누르거나 고대비를 고르면 이 브라우저 저장소(`timeflow.theme.contrastHint`)에 남겨 다시 보이지 않는다. 계정 `appearance` 값은 바꾸지 않는다(기기·브라우저 설정을 가리키는 안내라서). 시스템 설정이 실행 중에 바뀌면 안내를 보일지만 다시 정하고 모드는 건드리지 않는다. 구현은 `features/settings/contrastHint.mjs`, `store/theme.js`, `shell/ContrastHint.vue`다.
- 저장값 읽기 규칙(백엔드 변경 없음): `localStorage('timeflow.theme.v1')`과 계정 `GET /api/settings/appearance`의 `theme`을 `light`→`light`, `dark`→`dark`, `sepia`→`light`(이전 판 값), `contrast`→`contrast`, `pastel`→`pastel`, 그 밖→`light`로 읽는다. `accent`·`customAccent`는 무시하고, 다음 저장은 `{ theme, followSystem }`만 쓴다. 이 규칙은 `features/settings/themeAccount.mjs`의 `cleanTheme()`에 있다.
- 없어진 모드를 쓰던 사용자에게는 첫 실행 때 설정 화면 안 정보 배너로 한 번 알린다: "화면 테마가 라이트·다크·고대비·파스텔 네 가지로 바뀌었어요. 세피아는 라이트로 옮겼어요."(이전 판 모드 이름을 그대로 알리는 문구)

### CSS token mapping

```css
/* 라이트 값. 다크·고대비는 [data-theme="dark"]·[data-theme="contrast"] 블록이 같은 이름을 덮어쓴다. */
:root {
  --c-canvas: #F7F7F6;
  --c-surface: #FFFFFF;
  --c-surface-sunken: #EFEFED;
  --c-surface-raised: #FFFFFF;
  --c-line: #E4E4E1;
  --c-line-strong: #7A7C78;
  --c-ink: #18191A;
  --c-ink-2: #2E302D;
  --c-muted: #5E605C;
  --c-plan: #8A8C88;
  --c-plan-fill: #F1F1EF;
  --c-signal: #B8430C;
  --c-signal-hover: #9E3807;
  --c-signal-tint: #FBEDE6;
  --c-on-ink: #FFFFFF;
  --c-on-signal: #FFFFFF;
  --c-success: #1F7A4D;
  --c-warning: #8A5A00;
  --c-danger: #A3123F;
  --c-info: #2456A6;
  --c-disabled-fg: var(--c-muted);
  --c-disabled-bg: var(--c-surface-sunken);
  /* 옮기는 동안 남긴 옛 이름(DESIGN_SYSTEM 15-3). 옛 accent는 잉크 쪽을 가리킨다. */
  --color-accent: var(--c-ink);
  --color-accent-hover: var(--c-ink-2);
  --color-surface: var(--c-surface-sunken);
  --color-card: var(--c-surface);
  --color-status-danger: var(--c-danger);
}
```

## 3. Typography

### Font family

| 서체 | 용도 | 원칙 |
|---|---|---|
| Pretendard Variable | 제목, 본문, 버튼, 내비게이션, 입력, 시각·수치 | 하나만 쓴다(D5). 시각·수치는 `font-variant-numeric: tabular-nums` |
| system sans-serif | 글꼴 로딩 실패 시 대체 | 레이아웃 이동을 줄이고 기본 가독성을 보존 |

- `--font-sans: 'Pretendard Variable', 'Pretendard', -apple-system, BlinkMacSystemFont, system-ui, sans-serif`. 현재 값과 같다.
- 고정폭 글꼴은 없앴다(2단계). 옮기는 동안 남긴 `--font-mono` 별칭과 쓰는 곳은 9단계(2026-12-18)에서 지웠다. 시각·수치는 `typography.css`의 `:where(time, .num, .num-cell)`이 `tabular-nums`를 켠다.
- 글꼴 파일은 외부 CDN `@import` 대신 앱 번들에 넣는다. Pretendard는 OFL이다. 동적 서브셋 사용은 구현 단계에서 크기를 재고 정한다.

### Type scale

크기 사이 13px·15px 같은 중간값은 없다. 모든 크기는 rem으로 써서 글자 크기 설정과 iOS Dynamic Type을 따른다.

| 토큰 | 크기/행간(px) | rem | 굵기 | 자간 | 용도 |
|---|---|---:|---:|---|---|
| `--t-display` | 40/44 | 2.5 | 700 | -0.02em | 오늘 화면 현재 시각, 큰 수치(tnum) |
| `--t-title-1` | 28/36 | 1.75 | 700 | -0.015em | 페이지 제목(iOS large title) |
| `--t-title-2` | 22/30 | 1.375 | 650 | -0.01em | 섹션 제목 |
| `--t-title-3` | 18/26 | 1.125 | 600 | 0 | 목록 그룹·시트 제목 |
| `--t-body` | 16/24 | 1 | 400 | 0 | 본문·입력 |
| `--t-body-strong` | 16/24 | 1 | 600 | 0 | 버튼·강조 |
| `--t-label` | 14/20 | 0.875 | 500 | 0 | 보조 버튼(36px)·탭·메타 |
| `--t-caption` | 12/16 | 0.75 | 500 | 0.01em | 눈금 숫자·배지. 최소 크기, 본문 금지 |

- 각 토큰은 `--t-<이름>-size`, `--t-<이름>-line`, `--t-<이름>-weight`, `--t-<이름>-track` 네 변수로 푼다. 컴포넌트는 묶음 클래스(`t-title-2`)나 이 변수만 쓴다.
- compact 창에서 display는 32/36(2rem), title-1은 24/32(1.5rem)로 한 단계 낮춘다.
- 모바일 입력 글자는 16px 이상(iOS 확대 방지).
- 앱 화면은 랜딩 페이지처럼 과도하게 큰 제목을 쓰지 않는다. display는 오늘 화면 현재 시각과 큰 수치에만 쓴다.

### Tabular numbers

| 쓰는 곳 | 쓰지 않는 곳 |
|---|---|
| 시각(09:30), 기간(1시간 20분), 경과 시간, 날짜 숫자, D-Day, 비율, 표의 숫자 열, 눈금 숫자, 배지 숫자 | 문장 속 숫자("3개의 할 일이 있어요"), 제목 속 연도 |

- 유틸리티 클래스 `num`(= `font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1`) 하나만 둔다. 현재 `num-cell`을 흡수한다.
- 시각 구분자는 콜론(`09:30`), 기간 구분자는 en dash(`09:00–10:30`)로 통일한다.
- 큰 수치는 숫자와 단위를 다른 크기로 쓴다. 예: `1`(display) `시간`(label) `20`(display) `분`(label). 화면 읽기는 "1시간 20분"으로 한 번 읽게 `aria-label`을 붙인다.

### Korean typesetting

- `word-break: keep-all; overflow-wrap: anywhere`를 body에 둔다. 한 글자씩 끊기는 줄바꿈은 금지한다.
- 본문 행간 1.5, 제목 1.27–1.36. 한글은 1.4 아래로 줄이지 않는다(display 숫자 제외).
- 긴 글(다이어리·메모 본문)의 한 줄 폭은 최대 `38em`이다.
- 제목 끝에 마침표를 쓰지 않는다. 버튼은 "동사" 또는 "목적어 + 동사"("기록 시작", "할 일 추가").
- 제목 계층은 한 단계씩 내려간다(h1 → h2 → h3).
- 대문자 영문 eyebrow를 장식처럼 반복하지 않는다. 제목·섹션 이름은 한국어를 우선한다.

## 4. Components

### Shared component rules

- **이름과 위치**: 공통 컴포넌트는 `Tb` 접두(Timebar)를 쓰고 `frontend/src/design-system/components/`에 둔다. 화면마다 새 버튼·입력·탭 디자인을 만들지 않는다.
- **한 벌**: 버튼 모양 한 벌, 카드 모양 한 벌, 모서리 단계 하나, 링크 모양 하나(ink + 밑줄).
- **상태 7종**: default · hover · focus-visible · pressed · selected · disabled · loading. 해당하는 것만 정의하되 정의한 것은 네 모드에서 모두 구분돼야 한다.
- **색·크기**: 2장 토큰만 쓴다. 컴포넌트 CSS에 임의의 hex·px 모서리·그림자·간격을 쓰지 않는다.
- **눌림 영역**: `--hit-min`(web·iOS 44px, Android 48px) 이상. 눈에 보이는 크기가 작으면 눌림 영역만 키운다. 이웃 타깃 사이 8px 이상.
- **글자**: 컴포넌트 안 글자는 `tr()` 사전(`features/i18n/dictionary.mjs`)을 거친다. 문구를 바꾸면 사전도 같은 변경에서 바꾼다.
- **겹쳐 뜨는 화면**: `TbDialog`·`TbModal`·`TbBottomSheet`·`TbSidePanel overlay`·`TbPopover`는 열리면 뒤 배경에 `aria-hidden="true"`를 붙이고, 안에서 Tab을 순환시키고(포커스 가두기), 처음 포커스를 옮기고, 닫을 때 호출 요소로 포커스를 돌린다. 이 동작은 `frontend/src/composables/useOverlayFocus.js` 하나에 둔다. `inert`·`popover` 속성·폴리필에 기대지 않는다(D13).
- **인라인 스타일 금지**: 정적 `style="…"`을 새 컴포넌트에 만들지 않는다. 위치 계산(타임라인 블록 top·height)만 `:style`을 허용한다.
- **라이브 영역**: 화면 밖에서 일어난 일(기록 시작·종료, 저장 결과처럼 화면을 바꿔도 남는 알림)은 앱 셸의 공용 알림 영역 하나로 알린다. 화면 안 불러오기·빈 상태·숨긴 화면 안내처럼 그 자리의 상태 글자는 그 요소에 `role="status"`를 둘 수 있다. 같은 내용을 두 영역에서 겹쳐 알리지 않는다. 오류는 필드 옆 글자 + `aria-describedby`로 알리고, 제출 실패 때만 오류 요약으로 포커스를 옮긴다.

### Component list

| 묶음 | 컴포넌트 |
|---|---|
| 버튼 | `TbButton`, `TbIconButton`. `TbFab`(Android 오늘 화면 Extended FAB)은 채택하지 않았다(2026-12-19, 8장 Mobile and platform interaction) |
| 입력 | `TbField`, `TbTextField`, `TbTextarea`, `TbSelect`, `TbDateTimeField`, `TbSearchField`, `TbCheckbox`, `TbRadioGroup`, `TbSwitch` |
| 카드·목록 | `TbCard`, `TbSelectableCard`, `TbListGroup`, `TbListRow` |
| 겹쳐 뜨는 화면 | `TbDialog`(+ 함수 `tbConfirm()`), `TbModal`, `TbBottomSheet`, `TbSidePanel` |
| 탭·메뉴 | `TbTabs`, `TbSegmented`, `TbMenu`, `TbPopover` |
| 내비게이션 | `TbTopBar`, `TbPageHeader`, `TbBottomTabBar`, `TbNavRail`, `TbSidebar`, `TbBreadcrumb` |
| 타임라인 | `TbTimeRuler`, `TbPlanBlock`, `TbActualBlock`, `TbNowLine`, `TbRecordingBar` |
| 알림·상태 | `TbToast`, `TbBanner`, `TbBadge`, `TbSaveStatus`, `TbStateView` |
| 아바타·칩 | `TbAvatar`, `TbChip` |

공통 컴포넌트는 41개다. 아이콘은 새 컴포넌트를 만들지 않고 `AppIcon.vue`를 유지한다. 시연 안내는 `TbBanner tone="demo"`, 상태 글자 배지는 `TbBadge variant="status"`로 쓴다. 상세 해부도·props는 [컴포넌트 명세](docs/ui-redesign/COMPONENT_SPECIFICATION.md)를 따른다.

### Motion

| 토큰 | 값 | 쓰는 곳 |
|---|---|---|
| `--dur-micro` | 120ms | hover·pressed·체크 |
| `--dur-state` | 200ms | 탭 전환 cross-fade, 펼침, 색 정착 |
| `--dur-enter` | 280ms | 시트·모달·토스트 진입 |
| `--dur-exit` | 196ms | 퇴장(= enter × 0.7) |
| `--ease-standard` | `cubic-bezier(.2,0,0,1)` | 진입·상태 변화 |
| `--ease-exit` | `cubic-bezier(.4,0,1,1)` | 퇴장 |

- 시그니처 모션은 셋이다. (1) 기록이 자라남: "기록 시작"을 누르면 signal-tint 행이 지금선 위치에서 아래로 `--dur-enter` 동안 자란다. (2) 지금선 맥동: 기록 중 지금선 머리가 투명도 1 → .4 → 1로 맥동하되, 기록 시작 직후와 화면에 돌아왔을 때 **2회만** 뛰고 멈춘다(WCAG 2.2.2). (3) 실제로 정착: 기록을 멈추면 signal-tint 블록이 `--dur-state` 동안 ink 채움으로 바뀐다.
- 화면 하나에 움직이는 요소는 한두 개만. 스크롤 연동 효과, 시차 스크롤, 카드 들림 hover를 쓰지 않는다. 탭·세그먼트 전환은 cross-fade만 쓴다.
- `prefers-reduced-motion: reduce`와 앱 설정 `data-reduce-motion='on'` 둘 다에서 이동·크기 변화를 없애고 투명도만 쓰거나 즉시 바꾼다.
- 스켈레톤 반짝임(shimmer)을 쓰지 않는다. 로딩 자리는 정적 `--c-surface-sunken` 막대다.

### Buttons

| 변형(`TbButton`) | 채움 | 글자 | 경계 | 쓰는 곳 | 한 화면 개수 |
|---|---|---|---|---|---|
| `primary` | `--c-ink` | `--c-on-ink` | 없음 | 화면의 주 행동(저장, 계획 추가) | 1 |
| `record` | `--c-signal` | `--c-on-signal` | 없음 | "지금부터 기록"·"기록 시작"만 | 1, 신호색 면과 합쳐 1 |
| `secondary` | `--c-surface` | `--c-ink` | 1px `--c-line-strong` | 취소, 보조 행동 | 제한 없음 |
| `ghost` | 없음 | `--c-ink` | 없음 | 목록 안 문맥 행동, "더 보기" | 제한 없음 |
| `destructive` | `--c-danger` | `--c-on-ink` | 없음 | 확인 대화상자 안 삭제 실행만 | 1 |

- `destructive`는 목록 위에 바로 두지 않는다. 목록·화면의 삭제는 `ghost` + 휴지통 아이콘 또는 메뉴 항목이고, 실행은 `TbDialog` 안에서 한다.
- 크기: `md` 높이 `--control-h` 44px, 좌우 `--sp-16`, `--t-body-strong`, `--r-6`. `dense` 36px, 좌우 `--sp-12`, `--t-label`은 `pointer: fine`이고 expanded 이상일 때만 허용한다. `block`은 폭 100%.
- 상태: hover = ink 6% 덧칠(primary는 `--c-ink-2`, record는 `--c-signal-hover`). focus-visible = 2px ink 링 + 2px 간격. pressed = ink 10% 덧칠, 크기·위치 그대로. disabled = `--c-disabled-bg`·`--c-disabled-fg`(투명도 금지)와 이유 글자. loading = 폭 고정, 진행형 라벨("저장하는 중"), `aria-busy="true"`, 두 번 누름 막음.
- 비활성은 이유를 말할 수 있게 `aria-disabled="true"`를 기본으로 하고, 제출 중 중복만 `disabled`다.
- 아이콘만 있는 행동은 `TbIconButton`(`label` 필수 → `aria-label`, 변형 `plain`·`outlined`·`toggle`)이다. 켜짐은 색이 아니라 채운 아이콘 + `aria-pressed="true"`로 알린다.
- 플랫폼: iOS pressed는 투명도 .7, Android pressed는 상태 레이어만(물결 없음), 터치 기기의 hover 규칙은 `@media (hover: hover)` 안에 둔다.

### Inputs and selection controls

- 입력은 보이는 label, 컨트롤, 선택적 도움말(`TbField`)로 구성한다. placeholder를 label 대용으로 쓰지 않는다.
- 입력 높이 `--control-h` 44px, 배경 `--c-surface`, 경계 1px `--c-line-strong`, 모서리 `--r-6`.
- Focus-visible은 2px ink 외곽 링과 2px offset이다. 고대비는 3px. `overflow: hidden` 컨테이너에 잘리지 않게 한다.
- 오류는 입력과 연결된 글자 + `aria-describedby` + `aria-invalid="true"`로 알린다. 테두리 색만 바꾸지 않는다.
- 인증 앱 등록의 QR 코드(`TwoFactorQr`)는 모든 모드에서 흰 바탕에 검은 칸이고 둘레에 흰 여백 4칸을 둔다. 카메라가 읽어야 하는 그림이라 테마 색을 쓰지 않는 예외다. 같은 내용의 키와 [인증 앱 열기]를 함께 둔다(DEC-272).
- Checkbox·radio·switch의 선택 상태는 체크 아이콘·손잡이 위치·레이블로도 확인할 수 있어야 한다.

### Segmented controls and tabs

- 같은 화면 보기 변경은 `TbSegmented`(라디오 그룹), 경로나 내용 패널을 바꾸면 `TbTabs`(`role=tab`), 값 on/off는 `TbSwitch`다.
- 세그먼트 트랙은 `--c-surface-sunken`, 선택 항목은 `--c-surface` + ink 글자 600 + 아래 2px ink 막대(가로 탭)다. signal을 쓰지 않는다.
- 선택 항목은 `aria-selected`·`aria-checked`·`aria-current` 중 맞는 것을 함께 적용한다.
- 탭은 경로와 1:1로 묶고, 탭 전환은 history를 쌓지 않는다(replace). compact에서 탭은 최대 4개다.

### Existing class compatibility

아래는 현재 코드의 공통 클래스와 별칭이다. 4단계에서 오른쪽 `Tb*` 컴포넌트로 옮긴다. 옮기기 전까지 새 화면도 이 공통 클래스를 쓴다.

| 역할 | 공통 클래스 | 기존 별칭/화면 클래스 | 새 컴포넌트 |
|---|---|---|---|
| Primary button | `.primary` | 기존 동일 클래스 | `TbButton primary` |
| Secondary button | `.button-secondary` | 없음 | `TbButton secondary` |
| Icon button | `.icon-button` | `.icon` | `TbIconButton` |
| Input | `.input-field`, `.input-field-help` | 기존 입력 구조 | `TbField` |
| Segmented tab | `.segmented-tab` | `.tabs`, `.filter`, `.compose-tabs` | `TbSegmented`, `TbTabs` |
| Card | `.card` | 기존 동일 클래스 | `TbCard` |
| Status badge | `.tag` | `.state`, `.ok`, `.warn`, `.danger`, `.info` | `TbChip`, `TbBadge` |
| Empty state | `.empty-state` | 기존 동일 클래스 | `TbStateView` |
| Tertiary(text) button | `.button-text` | `.review`(button) | `TbButton ghost` |
| Switch | `.toggle` | `role="switch"` + `aria-label` 필수 | `TbSwitch` |
| 화면 대표 행동 자리 | `.page-actions` | `components/PageActions.vue` | `TbPageHeader` |

### Navigation

- 1차 목적지는 5개이고 모든 플랫폼에서 순서가 같다: **오늘 · 플래너 · 기록 · 돌아보기 · 더보기**(D2). 목적지·경로는 5장을 따른다.
- 창 크기 등급별 1차 내비게이션: compact `TbBottomTabBar`(하단 탭 5개), medium·expanded `TbNavRail`(72px), large `TbSidebar`(240px). 상단은 모든 등급에서 `TbTopBar`다.
- 하단 탭: 높이 56 + 아래 safe-area, `--c-surface`, 위 1px `--c-line`. 항목 5개 같은 폭, 아이콘 24 + 라벨 `--t-caption`. 선택 = 채운 아이콘 + 라벨 600 + ink, 비선택 = 선 아이콘 + muted. 선택된 탭을 다시 누르면 그 목적지 첫 화면으로 가고 맨 위로 스크롤한다. 키보드가 열리면 탭 바를 숨긴다.
- 레일: 폭 72, 위에 만들기(+), 그 아래 목적지 5개(아이콘 24 + 라벨 12, 항목 높이 56), 맨 아래 프로필. 더보기 안 항목은 레일에 펼치지 않는다.
- 사이드바: 폭 240, `--c-surface-sunken`, 오른쪽 1px `--c-line`. 위 워드마크 + 만들기, 가운데 목적지, 더보기 묶음(접힘 상태 저장), 아래 저장 위치·환경설정·도움말·계정. 항목 높이 40(데스크톱 포인터 전용 예외).
- 현재 위치는 `--c-surface` 배경 + 왼쪽 2px ink 막대 + 굵기 600 + `aria-current="page"`로 알린다. 색 하나로만 알리지 않고 signal을 쓰지 않는다.
- 메뉴는 `<nav aria-label="주 메뉴">` 안 `<a>`로 만든다. 묶음 펼침은 `<button aria-expanded aria-controls>`다.
- 준비 중·연결 전 화면과 숨기기로 한 시연 화면·설정 구역은 메뉴(사이드바·레일·하단 탭·더보기·허브 탭)와 검색 결과에 넣지 않는다(D6, D10). 이름 옆 '준비 중'·'연결 전' 배지(`nav-status`)는 없어진다.
- 아이콘은 한 라이브러리, 한 스트로크 스타일이다.
- 3단계에서 목적지 5개(하단 탭·레일·사이드바)로 바꿨다. 사이드바의 '모든 메뉴'는 더보기와 같은 목록을 펼친다.

### Overlays

| 상황 | compact | medium | expanded·large |
|---|---|---|---|
| 되돌릴 수 없는 행동 확인, 짧은 결정 | `TbDialog` | `TbDialog` | `TbDialog` |
| 만들기(+) 종류 고르기, 필터, 짧은 폼 | `TbBottomSheet` | `TbBottomSheet` | `TbPopover` 또는 `TbModal sm` |
| 긴 폼(일정 편집, 다이어리 작성) | 전체 화면 `TbModal` | `TbModal md` | `TbModal md` |
| 비교·문서 미리보기 | 전체 화면 | `TbModal lg` | `TbModal lg` |
| 목록 항목 상세 | 새 화면 | 새 화면 | `TbSidePanel`(비모달 2분할) |
| 알림 목록 | `/notifications` 화면 | 같은 화면 | 헤더 종 `TbPopover`(최근 20개 + "모두 보기") |

- `TbDialog`·`TbModal`·`TbBottomSheet`는 `<dialog>`와 `showModal()`을 쓰지 않고 `div role="dialog"` + `aria-modal="true"` 컨테이너로 만든다. `showModal()`은 Safari 15.4부터라 앱의 최소 버전인 iOS 15.0에도 없다(D13). 파괴적 확인은 `role="alertdialog"`, `aria-labelledby`·`aria-describedby`를 붙인다.
- 열리면 제목 또는 첫 행동으로 포커스가 들어가 갇히고, Esc·스크림으로 닫히며(파괴적 확인 `TbDialog`는 실수로 닫히지 않게 스크림을 눌러도 닫히지 않고 Esc·취소로만 닫는다), 닫으면 연 버튼으로 포커스가 돌아온다. 연 버튼이 사라졌으면 목록의 다음 항목으로 간다. 새로 만들어서 연 버튼이 사라졌으면 새로 만든 것의 제목으로 간다(2026-12-23).
- `TbDialog`: 제목(`--t-title-3`, 질문형) → 본문(무엇이 사라지고 되돌릴 수 있는지) → 행동(취소 `secondary` + 실행 `primary` 또는 `destructive`). 폭 400px(compact는 화면 폭 − 32), `--r-16`. 브라우저 기본 `window.confirm()`은 모두 `tbConfirm()`으로 바꾼다.
- `TbModal`: 크기 `sm` 400, `md` 560, `lg` 800, compact에서는 전체 화면. 머리·발은 고정, 본문만 스크롤. 저장하지 않은 입력이 있으면 닫기 전에 "작성 중인 내용을 버릴까요?"를 묻는다.
- `TbBottomSheet`: 위 모서리 `--r-16`, 손잡이(`aria-hidden`), 높이 단계 medium(50%)·large. 끌기 대신 쓸 수 있는 닫기 버튼과 "크게 보기" 버튼을 둔다. 600px 미만에서는 손잡이·머리를 아래로 끌어서도 닫는다(닫을 수 없는 시트는 제외). 겹쳐 뜨는 화면이 열려 있는 동안 뒤 화면 스크롤을 막는다(DEC-316).
- 높이 기준은 `calc(var(--vh, 1vh) * 100)`이고 `@supports (height: 100dvh)`에서만 `100dvh`로 덮는다.

### Cards, lists and tables

- Card는 실제로 서로 다른 콘텐츠 단위나 작업 흐름이 있을 때만 쓴다. 모든 영역을 카드로 감싸지 않고, 카드 안에 카드를 두지 않는다.
- 카드(`TbCard`)는 `--c-surface`, 1px `--c-line`, `--r-10`, 그림자 없음이다.
- 목록은 `TbListGroup` + `TbListRow`다. 행 높이 `--row-h` 56px(제목 + 메타 두 줄이면 72px). 행은 키보드로 열 수 있는 `<a>` 또는 `<button>`이고, 클릭 `div` 행을 만들지 않는다.
- 표의 비교 숫자 열은 오른쪽 정렬 + `num` 유틸리티다. 지출·감소 같은 음수는 부호와 문구로 알리고 기본 글자색을 쓴다.
- 표는 열 제목, 정렬 기준, 빈·로딩·오류 상태를 둔다. 600px 미만에서는 표 머리를 숨기고 행을 '제목 줄 + 메타 줄'로 쌓는다.
- 클릭 가능한 카드 전체 영역은 단일 행동일 때만 허용한다. 중첩된 클릭 대상을 만들지 않는다.

### Plan and Actual time blocks

| 컴포넌트 | 모양 | 의미 |
|---|---|---|
| `TbPlanBlock` | 1.5px dashed `--c-plan` 윤곽(타임라인 안은 SVG `stroke-dasharray: 4 3`), 선택적 plan-fill, `--r-4`, 왼쪽 4px 카테고리 막대, "계획" 라벨 | 예정·의도한 시간 |
| `TbActualBlock` | `--c-ink` 채움, `--c-on-ink` 글자, `--r-4`, 왼쪽 4px 카테고리 막대, "실제" 라벨 | 실제로 기록한 시간 |
| 기록 중 블록 | `--c-signal-tint` + 왼쪽 2px signal, 멈추면 ink 채움으로 정착 | 아직 끝나지 않은 실제. 600 미만은 제목을 "기록 중" 앞에 두어 낮은 블록에서도 제목이 보인다(상태 글자는 기록 막대에 있다) |
| `TbNowLine` | 2px signal 가로선 + 원형 머리 8px + 현재 시각 caption. Actual 채움 위에서는 1px canvas 띠 | 지금 |
| `TbRecordingBar` | 높이 56, signal-tint 배경, 위 1px signal 선, "기록 중"(일시정지면 "일시정지") + 제목 + 경과 시간(tnum) + 기록 종료 | 어느 화면에서나 기록 중임을 알림. 390 미만은 높이 56 안에서 두 줄(상태 / 경과·제목)이고 종료 버튼은 오른쪽에 둔다 |

- Plan과 Actual은 패턴(점선/채움)과 라벨로 구분한다. 색만으로 구분하지 않는다.
- 보조기술에는 타임라인을 시간순 `<ol>`로 준다. 항목 이름은 "계획: 09:00–10:30 기획 회의", "실제: 09:10–10:20 기획 회의, 계획보다 20분 짧아요". 눈금과 지금선은 `aria-hidden`이다.
- 계획과 연결된 실제는 타임라인 상자 아래에 일정마다 "계획보다 20분 적어요"를 muted 글자로 쓴다(빨강 금지). 하루(24시간)보다 긴 일정은 적지 않는다. 지난 계획을 흐리게 하지 않는다.
- 끌기로 옮기기·늘리기는 15분 스냅이고, 끌기 대신 상세 안 시각 입력과 "계획 추가" 버튼으로 같은 일을 할 수 있다.

### Feedback: toast, banner, badge

- `TbToast`: 서버 성공 응답 뒤에만 띄우는 짧은 성공 알림 + 되돌리기 하나. 로컬 저장이면 "이 브라우저에 저장했어요"라고 쓴다. 오류·저장 실패는 토스트로 알리지 않는다. 6초, 포인터·포커스가 있으면 멈춤. 기록 종료의 "되돌리기"만 5초이고, 포커스가 안에 있을 때 Esc로 닫는다. 되돌렸는지 확인하는 중에 닫으면 알림만 숨기고 결과는 공용 알림 영역에 알린다.
- `TbBanner`: 화면 전체에 걸린 사실을 본문 맨 위에 하나만 알린다. 변형은 `info`·`success`·`warning`·`danger`·`local`·`demo`·`offline`·`unconnected`다. `local`·`demo`·`unconnected`는 저장 위치·데이터 출처를 사실대로 알리는 약속(P7)이라 화면마다 따로 쓰지 않는다. `demo` 문구는 "예시 데이터예요. 실제 기록이 아니에요"다.
- `TbBadge`: `count`(ink 바탕, 99+), `dot`(8px ink 점), `status`(글자 배지, 1px `--c-line-strong` 테두리).
- 안 읽음은 행 앞 8px ink 점 + 제목 600 + 보이는 "안 읽음" 글자다. 배경색 차이만으로 알리지 않는다(WCAG 1.4.1).
- `TbSaveStatus`는 지금 `SaveStatus.vue`의 동작(저장 중 → 저장했어요 / 이 브라우저에 저장했어요 / 실패 문구 + 다시 시도)을 유지한다. 실패는 고치거나 다시 시도할 때까지 남는다.

### Empty, loading and error states

`TbStateView` 하나가 화면·목록·섹션의 상태를 보인다.

| 상태 | 모양 | 문구 예 | 행동 |
|---|---|---|---|
| `loading` | 400ms 동안 아무것도 보이지 않음 → 정적 자리 막대(행 3개) + sr-only 문구. 1초 넘으면 보이는 글자 | "할 일을 불러오는 중이에요" | 없음 |
| `empty`(처음) | 눈금 모티프 그림 48px + 제목 + 한 줄 + 행동 | "오늘 계획한 일이 없어요" | "계획 추가" |
| `empty`(필터 결과) | 글자만 | "조건에 맞는 할 일이 없어요" | "필터 지우기" |
| `error` | error 아이콘 + 원인·다음 할 일 | "할 일을 불러오지 못했어요" | "다시 시도" |
| `login` | user 아이콘 + 설명 | "로그인하면 이 목록을 계정에 저장할 수 있어요" | "로그인", "이 브라우저에서 계속" |
| `unconnected` | info 아이콘 | "아직 연결되지 않은 기능이에요" | 없음 |
| `forbidden` | lock 아이콘 | "이 내용을 볼 수 있는 권한이 없어요" | "돌아가기" |

- Empty state는 무엇이 비었는지 먼저 말하고, 유용할 때만 행동 하나를 둔다. 장식 이모지·거대 일러스트를 넣지 않는다.
- 쓰지 않는 말: "오류가 발생했습니다", "실패", "잘못된", "먼저 로그인해주세요".
- 로그인하지 않은 사용자가 아무 행동도 안 했는데 오류 상태를 보이지 않는다. 상태가 바뀌어도 포커스를 옮기지 않는다.

### Settings: theme mode screen

화면 위치는 `환경설정 > 화면과 테마 > 테마 모드`(`/settings/theme`)다.

- 고르는 것은 모드 하나다: 라이트(기본), 다크, 고대비. 그와 따로 "시스템 설정 따르기" 스위치를 둔다. 색 분위기·사용자 지정 색 선택은 없다.
- 각 모드 카드(`TbSelectableCard`)는 작은 미리보기 조각(바탕·목록 행·주 버튼·Plan/Actual 한 쌍), 이름, 한 줄 설명, 선택 상태(체크 + 테두리 + 라디오 의미)를 함께 보인다. 색 차이만으로 옵션을 구분하지 않는다.
- 고르면 미리보기에 바로 반영하되, 저장 전에는 "미리보기 중" 상태를 분명히 보인다.
- `적용하기`는 저장이 성공한 뒤에만 완료를 보인다. `취소`는 이전 저장값으로 되돌린다. `기본값으로 복원`은 라이트를 미리보기 값으로 두고, 실제 저장은 적용을 확정할 때 한다.
- 저장 중 중복 클릭을 막고, 실패하면 기존 설정을 유지하며 오류를 그 자리에 알린다.
- "시스템 설정 따르기"가 켜진 동안에는 고른 모드(라이트·다크·고대비·파스텔)가 쓰이지 않고 기기 설정이 라이트·다크를 정한다. 카드는 그대로 고를 수 있게 두고, 스위치 행 안에 위 "시스템 따르기 켜짐" 한 줄을 보여 스위치 설명(`aria-describedby`)에 잇는다.
- 로그인하면 계정 설정(`/api/settings/appearance`)에, 로그아웃이면 이 브라우저에 저장한다. 계정 테마는 브라우저 저장소에 쓰지 않고 새로 고칠 때 깜빡이지 않게 이 탭의 사본만 두며, 로그아웃하거나 계정이 바뀌면 로그인 전 테마로 돌아간다(2026-12-23, DEC-104). 로컬 저장을 서버 동기화처럼 표현하지 않는다.

| 상황 | 문구 |
|---|---|
| 설명 | 화면을 밝게, 어둡게, 또는 더 또렷하게 볼 수 있어요. |
| 미리보기 | 아직 저장되지 않은 테마를 미리 보고 있어요. |
| 저장 중 | 테마를 적용하는 중이에요. |
| 저장 완료 | 화면 테마를 적용했어요. |
| 오류 | 테마를 저장하지 못했어요. 기존 설정을 유지했어요. |
| 기본값 복원 | 기본 테마(라이트)로 돌아갑니다. |
| 시스템 따르기 켜짐 | 시스템 설정 따르기를 끄면 고른 모드가 적용돼요. |

## 5. Layout

### Destinations

| 순서 | 목적지 | 대표 경로 | 들어 있는 것 | 활성으로 보는 경로 |
|---|---|---|---|---|
| 1 | 오늘 | `/` | 계획 대비 실제 타임라인과 지금선, "지금부터 기록"(유일한 주 행동), 오늘 할 일·루틴 체크, 빠른 메모 | `/`, `/planner/daily`(오늘 날짜일 때), `/focus` |
| 2 | 플래너 | `/planner` | 계획표(주·월·연), 캘린더, 일정, D-Day | `/planner/*`(오늘 날짜 daily 제외), `/calendar`, `/events`, `/events/templates`, `/dday`, `/dday/:id` |
| 3 | 기록 | `/tasks` | 할 일 · 루틴 · 메모 · 다이어리 세그먼트 | `/tasks`, `/tasks/:id`, `/routines`, `/memos`, `/diary`, `/diary/entry`, `/diary/summary` |
| 4 | 돌아보기 | `/stats` | 통계, 갓생 리포트(실제 데이터만, 시연은 분리·표시) | `/stats`, `/stats/daily`, `/stats/category`, `/stats/compare`, `/stats/godlife`, `/stats/sources` |
| 5 | 더보기 | `/more` | 커리어, 업무·프로젝트, 소셜, 태그, 휴지통, 환경설정, 도움말(머니로그를 여기 두는 것은 제안) | 그 밖의 모든 셸 화면 |

- 활성 판정은 경로 접두어 표로 한다. 메뉴 정의를 라우트 정의와 분리하고 `route.name ===` 비교를 쓰지 않는다.
- 플래너 기본 보기는 월간이다(D9). 저장된 `daily` 값은 한 번만 `monthly`로 옮기고, 그 뒤 사용자가 다시 고른 일간은 유지한다.
- `/events/dday`는 `/dday?view=table`로 리다이렉트한다. D-Day 화면에서 카드·표 보기를 `TbSegmented`로 바꾼다(DEC-317).
- 경로 `/chat/mentions`→`/mentions`, `/chat/tags`→`/tags`는 리다이렉트한다. 새 경로는 `/more` 하나다.

### Hidden screens

준비 중·연결 전 화면은 메뉴와 검색 결과에서 숨기고 URL은 그대로 둔다(D6). 지금 숨긴 화면은 `/insight`·`/sync`(연결 전)이고 준비 중 화면은 없다. 설정 구역 `billing`·`integrations`도 숨긴다(D10). 숨김 여부의 원본은 `features/start/personas.mjs`의 `MENU_STATUS` 하나다.

- 숨긴 화면을 URL로 열면 셸 안에서 그대로 열고, 제목 아래 `TbBanner`로 "준비 중인 화면이에요. 여기서 바꾼 내용은 저장되지 않아요."와 상위 목적지로 돌아가는 링크를 보인다. 연결 전 화면은 "외부 서비스와 아직 연결되지 않았어요."다.
- 숨긴 화면에 있을 때 내비게이션은 그 상위 목적지를 현재 위치로 표시한다.
- 주간 플래너(`/planner/weekly`)는 계정 기록으로 그린다. 로그아웃하면 이 브라우저의 일정만 보이고, 예시 일정에는 예시 표시를 붙인다.
- `/sitemap`(전체 화면)은 사용자 앱에 없고 관리자 앱(`frontend/src/admin`, 셸 `AdminApp`) 안의 화면이다. 사용자 앱에서 열면 '찾을 수 없음'이다. 관리자 앱에 일반 계정으로 로그인하면 셸이 `/api/admin/stats`의 403을 받아 "이 계정에는 관리자 권한이 없어요" 안내만 본다(UT-199). 2026-12-19 결정(관리자 전용)은 유지하고 2026-12-29에 관리자 앱으로 옮겼다(docs/design 12 DEC-251).

### Window size classes

| 등급 | 폭 | 내비게이션 | 열 | 바깥 여백 | 열 간격 | 본문 최대 폭 |
|---|---|---|---|---|---|---|
| compact | < 600 | 하단 탭 5 | 4 | 16 | 16 | 없음 |
| medium | 600–839 | 레일 72px(아이콘 + 라벨) | 8 | 24 | 16 | 없음 |
| expanded | 840–1199 | 레일 + 목록·상세 2분할 | 12 | 32 | 24 | 없음 |
| large | ≥ 1200 | 고정 사이드바 240px | 12 | 40 | 24 | 1200(사이드바 제외) |

- 미디어 쿼리 값은 `600`, `840`, `1200` 셋만 쓰고 `min-width` 우선(모바일 먼저)으로 쓴다. 세 값은 `design-system/layout.css` 한 파일에만 둔다.
- 본문 폭 기준 접기는 레일(72)·사이드바(240)를 더한 뷰포트 경계로 환산한다. 컨테이너 쿼리는 쓰지 않는다(D13).
- Electron 창 최소 폭이 1024px라 데스크톱 앱은 expanded·large만 쓴다.

### App shell

- 셸은 [1차 내비게이션] + `TbTopBar` + 본문이다. `<header>`는 `<main>` 밖에 둬 banner 랜드마크가 되게 하고, 화면 제목은 본문 `<h1>`이 한 번만 쓴다.
- 상단 바 높이는 56(compact) / 64(medium 이상), 위 safe-area 포함. [앞: 뒤로] [제목] [뒤: 검색 · 알림 · 만들기(+) · 프로필]. compact에서는 뒤쪽 아이콘을 검색·알림·+ 셋으로 줄이고 프로필은 더보기 맨 위 계정 행으로 옮기는 것을 제안한다.
- 검색 버튼은 모든 창 크기에서 보인다(C2, 2026-12-18 수정).
- 전역 "새 글 작성"은 만들기(+) 아이콘 하나로 바꾼다. 종류는 compact에서 바텀 시트, expanded 이상에서 팝오버로 고르고, 저장 뒤에는 현재 화면에 머문다.
- 화면 대표 행동은 `TbPageHeader`의 제목 줄 오른쪽(compact는 본문 첫 줄)에 하나만 둔다. 만들기(+)는 아이콘 버튼이라 대표 행동과 겨루지 않는다.
- 떠 있는 대화 버튼은 없앤다. 채팅은 더보기 › 소셜 › 채팅(`/chat`)과 알림으로 들어간다.
- 기록 중이면 어느 목적지에서든 `TbRecordingBar`가 보인다. compact는 하단 탭 바로 위, medium 이상은 상단 바 아래, 오늘 화면에서는 타임라인 위 머리 자리다.
- 저장 위치는 셸 한 곳에서 알린다. large는 사이드바 바닥, compact는 오늘 화면 첫 줄과 더보기 맨 위 계정 행이다.
- 배너(공지, 보내기 대기, 세션 만료)는 상단 바 아래 한 줄로 쌓고 한 번에 하나만 보인다.
- 로그인·약관·점검·공개 포트폴리오처럼 앱 셸 밖 화면(라우터 `meta.bare`)에는 셸 내비게이션을 두지 않는다.

### Settings groups

환경설정 15구역을 4묶음으로 다시 묶는다. 구역 id와 경로 `/settings/<id>`는 그대로다.

| 묶음 | 구역 |
|---|---|
| 계정 | 프로필(`profile`), 보안(`security`), 구독(`billing`, 숨김), 도움말·문의(`support`) |
| 화면과 테마 | 테마 모드(`theme`), 기본 설정(`env`), 오늘 화면 구성(`widgets`), 고정 항목(`menu`), 작성 양식(`forms`) |
| 알림과 연동 | 알림(`notifications`), 자동화(`automation`), 연동(`integrations`, 숨김) |
| 데이터와 개인정보 | 백업·내보내기(`data`), 카테고리(`category`), 휴지통(`trash`) |

compact·medium은 묶음 목록 → 구역 화면, expanded는 2분할, large는 왼쪽 구역 목록 + 오른쪽 내용이다. `<select>` 구역 선택은 쓰지 않는다.

### Page composition

각 화면은 다음 순서를 기본 골격으로 삼되, 필요한 영역만 쓴다.

1. **Context** — 날짜 범위, 필터, 선택된 프로젝트.
2. **Page header** — `<h1>`, 짧은 설명, 대표 행동 하나.
3. **Primary content** — 핵심 작업 영역.
4. **Supporting content** — 비교·참고·최근 활동.
5. **Feedback** — 저장·오류·빈 상태를 작업 문맥 가까이에.

| 화면 | 1순위 | 2순위 | 3순위 | 신호색 면 |
|---|---|---|---|---|
| 오늘 | 계획 vs 실제 타임라인과 지금선, 현재 시각(display, tnum) | "지금부터 기록"(기록 중이면 기록 막대) | 오늘 할 일·루틴 체크 | 기록 버튼 또는 기록 막대 하나 |
| 플래너 | 계획표 기간 격자(기본 월간) | 고른 날의 일정 목록과 "일정 추가" | 상단 탭(계획표·캘린더·일정·D-Day) | 오늘 칸 눈금 표식 |
| 기록 | 세그먼트로 고른 목록 | 목록 위 "추가" | 필터·정렬 | 없음 |
| 돌아보기 | 이번 주 실제 합계와 계획 대비(display 숫자 한 쌍) | 요일별 Plan·Actual 막대 | 카테고리별 분포 | 오늘 칸 눈금 표식 |
| 더보기 | 묶음별 목록 | 계정 행 | 환경설정·도움말 | 없음 |

첫 화면에서 핵심 작업을 찾기 어렵게 만드는 배너, 과도한 hero, 장식 카드, 같은 중요도의 CTA 반복을 금지한다. 갓생 점수는 오늘 화면에 두지 않는다(집중 시간 입력이 아직 시연 상수다).

### Timeline grid

| 요소 | 규칙 |
|---|---|
| 1시간 높이 | 기본 64px(15분 = 16px). 확대 단계 48·64·96px |
| 눈금 | 15·45분 4px, 30분 6px, 정시 10px + 시각 숫자(caption, tnum, muted) |
| 눈금 선 | 1px `--c-line`. 정시 가로선만 본문 폭 전체 |
| 시각 열 폭 | 48px(compact) / 56px(medium 이상), 숫자 오른쪽 정렬 |
| 열 배치 | compact: Plan 윤곽 위에 Actual 채움을 겹침. medium 이상: Plan 열과 Actual 열 나란히 |
| 최소 블록 | 15분. 30분 미만 블록은 제목을 블록 밖 오른쪽에 한 줄로 |
| 스냅 | 15분. 키보드 ↑↓ 15분, Shift+↑↓ 1시간 |
| 지금선 | 2px signal + 원형 머리 8px + 현재 시각 caption. 오늘 화면을 열면 화면 높이 1/3 지점에 오게 스크롤 |
| 보이는 범위 | 기본 06:00–24:00, 하루 시작 시각 설정을 따른다 |

### Spacing and rhythm

4px 기반이고 **이름이 곧 px 값**이다. `--sp-16`이 16px이 아니게 되는 재정의는 금지한다.

| 토큰 | 값 | 주 용도 |
|---|---:|---|
| `--sp-0` | 0 | |
| `--sp-2` | 2px | 아이콘과 글자 미세 보정 |
| `--sp-4` | 4px | 칩 안쪽, 배지 |
| `--sp-8` | 8px | 묶인 조작 사이 최소 간격 |
| `--sp-12` | 12px | 행 안쪽 위아래, 라벨과 입력 사이 |
| `--sp-16` | 16px | compact 화면 여백, 목록 그룹 안쪽 |
| `--sp-20` | 20px | expanded 이상 목록 그룹 안쪽 |
| `--sp-24` | 24px | medium 화면 여백, compact 섹션 간격 |
| `--sp-32` | 32px | 섹션 간격, expanded 화면 여백 |
| `--sp-40` | 40px | large 화면 여백 |
| `--sp-48` | 48px | 큰 영역 구분 |
| `--sp-64` | 64px | 빈 상태 위아래 |

밀도 설정(`data-density`)은 `--sp-N`을 바꾸지 않고 의미 토큰만 바꾼다.

| 의미 토큰 | 기본 | compact 밀도 | roomy 밀도 |
|---|---|---|---|
| `--gap-section` | `--sp-32`(compact 창 `--sp-24`) | `--sp-24` | `--sp-40` |
| `--pad-group` | `--sp-16`(expanded 이상 `--sp-20`) | `--sp-12` | `--sp-24` |
| `--row-pad-y` | `--sp-12` | `--sp-8` | `--sp-16` |
| `--page-margin` | 창 등급 값 | 등급 값 − 8 | 등급 값 |

| 치수 토큰 | 값 |
|---|---|
| `--hit-min` | 44px(web·iOS) / 48px(Android, `data-platform="android"`) |
| `--control-h` | 44px |
| `--control-h-dense` | 36px(데스크톱 `pointer: fine` + expanded 이상만) |
| `--row-h` | 56px |
| `--tabbar-h` | 56px + safe-area |
| `--rail-w` | 72px |
| `--sidebar-w` | 240px |
| `--topbar-h` | 56px(compact) / 64px(medium 이상) |
| `--content-max` | 1200px |

터치 기기(`pointer: coarse`)에서는 compact 밀도라도 조작 높이가 `--hit-min` 아래로 내려가지 않는다.

### Corner radius

| 토큰 | 값 | 쓰는 곳 |
|---|---:|---|
| `--r-4` | 4px | 칩·배지·눈금 라벨·타임라인 블록 |
| `--r-6` | 6px | 버튼·입력·세그먼트·탭 |
| `--r-10` | 10px | 목록 그룹·카드·팝오버·메뉴 |
| `--r-16` | 16px | 시트 위 모서리·모달 |
| `--r-full` | 9999px | 아바타·스위치·지금선 머리 |

이 다섯 값 밖의 모서리를 쓰지 않는다. 둥근 pill 버튼은 쓰지 않는다. 8px 이하의 각진 표식(달력의 할 일 표식)은 둥글리지 않는다(0, 2026-12-23). 값의 선택이 아니라 모양으로 종류를 가르는 것이다.

## 6. Elevation

### Surface hierarchy

| 단계 | 쓰는 곳 | 라이트 | 다크 |
|---|---|---|---|
| 0 평면 | 캔버스, 목록 그룹, 카드 | 그림자 없음, 1px `--c-line` | 같음 |
| 1 고정 바 | 상단 바, 하단 탭 | 그림자 없음, 1px `--c-line`(스크롤 시에만 보임) | 같음 |
| 2 떠 있음 | 팝오버·메뉴·드롭다운·툴팁 | `--shadow-overlay` | 그림자 없음, `--c-surface-raised` + 1px `--c-line-strong` |
| 3 막 위 | 모달·바텀 시트·사이드 시트 | `--shadow-modal` + `--c-scrim` | `--c-surface-raised` + `--c-scrim` |
| 4 알림 | 토스트 | `--shadow-overlay` | `--c-surface-raised` + 1px `--c-line-strong` |

### Shadow rules

그림자는 두 개뿐이다.

| 토큰 | 값 | 쓰는 곳 |
|---|---|---|
| `--shadow-overlay` | `0 8px 24px rgba(17,18,17,.12)` | 팝오버·메뉴·토스트 |
| `--shadow-modal` | `0 16px 48px rgba(17,18,17,.18)` | 모달·시트 |

- 카드·목록·고정 바에는 그림자를 쓰지 않는다. 선과 표면 단계로 구분한다.
- 다크 모드에서는 그림자 대신 `--c-surface-raised`와 1px `--c-line-strong`을 쓴다.
- 한 화면에서 두 종류 이상의 강한 그림자를 겹치지 않는다. 검은 그림자 테두리를 만들지 않는다.

### Stacking order

| 토큰 | 값 | 쓰는 곳 |
|---|---:|---|
| `--z-sticky` | 10 | 목록 머리 등 고정 요소 |
| `--z-nav` | 20 | 상단 바, 하단 탭, 레일, 사이드바 |
| `--z-popover` | 30 | 팝오버·메뉴 |
| `--z-sheet` | 40 | 바텀 시트·사이드 시트 |
| `--z-modal` | 50 | 모달·대화상자 |
| `--z-toast` | 60 | 토스트 |

화면별 `z-index` 숫자는 이 여섯 값으로 바꾼다.

## 7. Brand and Iconography

### Wordmark and app mark

기존 브랜드 파일이 있는지 먼저 확인하고, 운영 자산의 비율·형식을 임의로 바꾸지 않는다.

- 심볼 컨셉은 시간축 위의 두 기록이다. 세로 기준선과 두 개의 짧은 가로 트랙으로 Plan(점선)과 Actual(실선)을 나타낸다. 시간 눈금 모티프와 같은 기하다.
- 심볼은 1–2개의 선 굵기만 쓰고 장식·그라데이션을 넣지 않는다.
- 워드마크는 `Timebar Diary`를 Pretendard Variable 600으로 쓴다. 앱 표시 이름도 Timebar Diary로 통일한다(D7). 데스크톱(Electron) 앱의 이름도 Timebar Diary다(2026-12-25, DEC-178이 DEC-97의 유지 결정을 바꿈).
- 라이트·고대비 배경은 잉크(`--c-ink`) 심볼, 다크 배경은 밝은 잉크 심볼을 쓴다. 앱 아이콘·파비콘에는 신호색을 쓰지 않고 잉크 심볼만 쓴다(2026-12-19 결정, P2). 파비콘 타일은 라이트 `--c-canvas` 바탕에 라이트 `--c-ink` 심볼이다.
- 앱 아이콘·파비콘은 심볼만 쓰고 작은 크기에 워드마크를 넣지 않는다.
- 로고 주변 최소 여백은 심볼 너비의 0.5배 이상이다. 늘리거나 기울이거나 외곽선을 추가하지 않는다. 로고를 버튼·배지·상태 아이콘처럼 반복하지 않는다.
- Claude/Anthropic의 radial-spike mark, 다른 서비스의 워드마크, 타사 제품 아이콘을 복제하지 않는다.

### Timebar mark construction concept

```svg
<svg viewBox="0 0 24 24" role="img" aria-label="Timebar Diary">
  <path d="M5 4.5v15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
  <path d="M9 8h10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-dasharray="2.2 2.2"/>
  <path d="M9 16h6.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
  <circle cx="18" cy="16" r="2" fill="currentColor"/>
</svg>
```

심볼은 `viewBox 0 0 24 24`, 둥근 선 끝을 유지한다. 상단 점선은 계획, 하단 실선과 점은 실제 기록이다. 서비스 이름은 별도 워드마크 텍스트로 조합하고 SVG에 텍스트를 경로로 넣지 않는다.

현재 구현: 앱 안 심볼은 `frontend/src/components/brand/BrandMark.vue`(currentColor)다. 웹 파비콘 `frontend/public/favicon.svg`·`favicon.ico`(16·32·48)·`apple-touch-icon.png`(180)는 2026-12-19에 같은 기하를 라이트 canvas 타일 위 라이트 ink 심볼로 다시 그렸다(`tests/brand-icons.test.mjs`가 기하 일치·두 색만 사용·크기별 식별을 검사한다). iOS·Android·Electron 네이티브 앱 아이콘과 스플래시는 2026-12-19에 같은 기하의 ink 심볼로 바꿨다(이전 판은 Capacitor 기본 템플릿). iOS 앱 아이콘 1024는 알파 없는 전면 canvas, 스플래시는 가운데 작은 심볼(라이트 canvas만, 다크 변형은 후속), Android는 적응형 전경(심볼 폭 45dp, 66dp 안전 원 안)·배경 canvas·`monochrome` 테마 아이콘 레이어·옛 방식 런처·둥근 런처·스플래시 11장, Electron은 `frontend/build/icon.png` 1024(기본 경로, 신규)다. `tests/native-icons.test.mjs`가 크기·두 색만 사용·대비·식별·안전 영역을 검사한다. 앱 표시 이름은 같은 날 Capacitor `appName`·iOS `CFBundleDisplayName`·Android `app_name`·`title_activity_main`을 Timebar Diary로 바꿨고(`tests/app-display-name.test.mjs`), 앱 ID는 그대로다. Electron `productName`은 2026-12-25에 `Timebar Diary`로 바꿨다(`frontend/package.json`, DEC-178).

### Iconography

- 자체 SVG 경로 세트(`frontend/src/components/icons/AppIcon.vue` + `iconPaths.mjs`)를 유지하고 다시 그린다. 새 아이콘 라이브러리 의존성은 추가하지 않는다.
- 24 격자, 선 1.5px, 둥근 끝·둥근 이음. 크기 토큰 `--icon-16`(문장 안), `--icon-20`(기본), `--icon-24`(하단 탭·레일).
- 선 아이콘과 채운 아이콘을 섞지 않는다. 채운 모양은 "켜짐" 상태(고정·즐겨찾기, 선택된 하단 탭)와 기록 시작(`record`)에만 쓴다.
- 아이콘 옆에 글자가 있으면 아이콘은 `aria-hidden`. 아이콘만 있는 버튼은 `--hit-min` 터치 영역 + 접근 이름 필수, 데스크톱은 같은 글자의 툴팁.
- 글자 대체(`×`, `‹`, `⌕`)와 이모지 폴백을 쓰지 않는다. `AppIcon`의 `fallback` 속성은 4단계에서 지운다.
- 새로 그릴 아이콘: `today`, `more`, `record`, `stop`, `arrowLeft`, `moreVertical`, `sort`, `settings`, `routine`, `info`, `warning`, `error`, `success`, `cloudOff`, `device`, `grip`. 전체 표는 [디자인 시스템 9절](docs/ui-redesign/DESIGN_SYSTEM.md)이다.

### Do and Don't

**Do**

- 정렬과 여백을 먼저 바로잡고, 색은 마지막에 쓴다.
- 같은 의미의 컴포넌트는 같은 토큰과 상태를 쓴다.
- 사용자가 실제로 기록한 데이터를 핵심 시각 정보로 보인다.
- 작은 화면에서 주 행동과 핵심 데이터가 먼저 보이도록 재배치한다.

**Don't**

- 청록 + 주황 SaaS 조합, 보라 그라디언트, 유리 질감, 네온 테두리, 과한 blur/glow를 쓰지 않는다.
- 큰 둥근 카드와 큰 그림자, 둥근 아이콘 배지 줄, 장식 블롭, 일러스트 히어로를 쓰지 않는다.
- 신호색을 지금·기록 밖에 쓰거나, 페이지마다 새 포인트 색·모서리·그림자를 추가하지 않는다.
- 이모지, 임의 SVG, 다른 브랜드의 로고로 브랜드 자산을 대체하지 않는다.
- 실제 저장·결제·AI·음성·외부 캘린더 연동이 완료되지 않았는데 성공한 것처럼 표현하지 않는다.
- 계획 미완료나 루틴 미달성을 오류/실패/위험처럼 표시하지 않는다.

### Voice and microcopy

- 기본 로케일은 한국어(ko)다. 모든 UI 문자열은 한국어를 1차 기준으로 하고 `tr()` 사전의 용어를 따른다.
- 짧고 구체적인 안내형 문장을 쓴다. 사용자가 다음에 할 행동을 문장 앞부분에 둔다. 과한 느낌표, 장식용 영문 카피, 이모지를 피한다.
- 용어: Plan=계획, Actual=실제 기록(라벨은 "실제"), Event=일정, Task=할 일, Routine=루틴, Diary=다이어리.
- 목적지 이름: 오늘, 플래너, 기록, 돌아보기, 더보기. 전역 작성은 "만들기", 기록 행동은 "지금부터 기록"·"기록 시작"·"기록 종료"다.
- 차이는 탓하지 않는 중립 문구로 쓴다: "계획보다 40분 적어요".

## 8. Responsive Behavior and Accessibility

### Breakpoints

| 폭 | 레이아웃 |
|---|---|
| ≥ 1200px(large) | 고정 사이드바 240px + 본문 최대 1200, 목록·상세 2분할 |
| 840–1199px(expanded) | 레일 72px + 목록·상세 2분할 |
| 600–839px(medium) | 레일 72px, 상세는 다음 화면 |
| < 600px(compact) | 하단 탭 5개, 16px 좌우 여백, 상세는 다음 화면, 표·타임라인은 제한된 내부 스크롤 |
| 320px | 최소 지원 폭. 버튼·폼·핵심 정보가 잘리거나 겹치지 않아야 함 |

- 셸과 옮긴 화면은 600·840·1200 경계(최대폭 쿼리는 839.98·1199.98)를 쓴다. 옮기지 않은 화면과 관리자 앱 셸에는 400·420·480·760·1000·1150 등 옛 최대폭 경계가 남아 있다(Known gaps). 화면을 옮길 때 바꾸고, 한 번에 치환하지 않는다.
- 휴대폰은 세로 고정, 태블릿·폴더블은 회전을 허용한다(D14). 가로 모드 compact 폰(높이 < 480)은 하단 탭을 유지하되 상단 바를 48px로 줄인다.

### Accessibility

- 일반 텍스트 대비 4.5:1 이상, 큰 텍스트 3:1 이상, 의미 있는 UI 경계·아이콘·포커스 표시 3:1 이상이다.
- 키보드로 모든 주요 작업을 할 수 있어야 한다. Tab 순서, Enter/Space, Escape, 화살표 이동 등 역할에 맞는 키 동작을 둔다. 단축키: `/` 검색, `N` 만들기, `R` 기록 시작·종료(입력 중이 아닐 때).
- 포커스 링은 `outline: 2px solid var(--c-ink); outline-offset: 2px`(고대비 3px)이고 키보드 포커스에서만 보인다. 고정 바 아래에 가려지지 않게 `scroll-margin`을 둔다.
- 컨트롤은 보이는 label 또는 접근 이름을 갖는다. 아이콘 버튼에는 `aria-label`, 배지 숫자는 버튼 이름에 넣는다("알림, 안 읽음 3개").
- 상태는 색 외에 글자·아이콘·패턴을 함께 쓴다(Plan 점선 + "계획", Actual 채움 + "실제", 안 읽음 점 + "안 읽음").
- 모달은 제목·설명을 연결하고, 열 때 포커스를 옮기고, 닫을 때 원래 트리거로 돌린다.
- 차트에는 `role="img"`와 요약 `aria-label`을 주고, 같은 데이터를 표나 목록으로 보는 대체 보기를 둔다.
- 200% 확대에서 글자·버튼·입력이 겹치지 않아야 한다. 확대를 막는 viewport 설정을 넣지 않는다.
- 최소 지원 폭은 320px이다. 표·시간표 내부 스크롤을 빼고 페이지 전체 가로 넘침을 허용하지 않는다.
- `prefers-reduced-motion`과 앱 동작 줄이기 설정을 존중한다.

### iOS 14 fallbacks

앱의 iOS 최소 버전은 15.0이다(D13, 2026-12-24). 아래 대체 구현은 웹 모바일 브라우저(iOS 14 포함)도 쓰고 해당 기능이 iOS 15.0에도 없으므로 그대로 유지한다. 다음 기능은 쓰지 않고 대체한다. 폴리필 의존성은 추가하지 않는다.

| 쓰지 않는 기능 | 대체 구현 | 쓰는 곳 |
|---|---|---|
| `100dvh` | `height: calc(var(--vh, 1vh) * 100)`. `--vh`는 `installViewportHeight()`가 `innerHeight`의 1%로 두고 `resize`에서 갱신. 보조 `min-height: -webkit-fill-available`. 지원하면 `@supports (height: 100dvh)`로 덮음 | 셸 높이, 시트·대화상자 최대 높이, 전체 화면 모달 |
| `inert` | 뒤 배경 `aria-hidden="true"` + 포커스 가두기·처음 포커스·복귀(`useOverlayFocus.js`) | 시트, 대화상자, 모달, 오버레이 사이드 패널, 알림 팝오버 |
| 컨테이너 쿼리(`@container`) | 창 크기 등급 미디어 쿼리(600·840·1200). 본문 폭 기준은 레일·사이드바를 더한 뷰포트 경계로 환산 | 목록·상세 2분할, 카드 열 수 |
| `<dialog>` + `showModal()` | `div role="dialog"` + `aria-modal="true"` 컨테이너와 위 포커스 가두기. Esc·포커스 복귀 동작을 직접 구현 | `TbDialog`, `TbModal`, `TbBottomSheet` |
| `:focus-visible` | `:focus` 규칙 + 마우스·터치 입력 때 JS가 `data-pointer` 표시를 달아 링을 끔 | 포커스 링 |

지원 범위는 저장소 밖 정보라 기기·시뮬레이터로 확인한다(확인 불가).

**대체하지 않는 것: flex `gap`(2026-12-19 결정, 유지).** flex 컨테이너의 `gap`은 Safari 14.1(iOS 14.5)부터라 iOS 14.0–14.4.x에서는 간격이 0이 된다(grid `gap`은 14.0부터 지원). 앱은 최소 버전이 15.0이라(2026-12-24) 이 문제가 더 생기지 않고, iOS 14.0–14.4.x 웹 브라우저에만 남는다. 대체하지 않고 지금 상태로 둔다.

- 근거 1: 쓰는 곳이 flex 컨테이너 CSS 규칙 324개, 파일 80개다(2026-12-19 `frontend/src`의 `.css`·`.vue` 스타일을 규칙 단위로 센 값). 대체 규칙을 한꺼번에 넣으면 회귀 위험이 크다.
- 근거 2: iOS 14.0–14.4 사용자 비율은 저장소 밖 정보라 확인 불가다. 이 값 없이 대체를 넣을 근거가 없다.
- 확인하지 않은 것: 간격이 0일 때 글자·버튼이 겹치거나 눌림 영역이 붙는지(기기·시뮬레이터 확인 불가).
- 다시 정하는 조건: 사용자 비율 자료가 생기거나 iOS 14.0–14.4 웹 브라우저에서 화면이 깨지는 것을 확인했을 때. 선택지는 자식 margin으로 대신함이다. `@supports not (gap: 1px)`은 쓸 수 없다: iOS 14.0도 grid `gap`을 알아 이 조건이 참이 되지 않는다.

### Mobile and platform interaction

- 터치 타깃은 `--hit-min`(web·iOS 44px, Android 48px) 이상, 이웃 타깃 사이 8px 이상이다.
- hover만으로 주요 정보나 행동을 숨기지 않는다.
- 하단 탭·시트·고정 버튼은 `env(safe-area-inset-*)`를 더한다. 키보드가 열리면 하단 탭을 숨긴다.
- 입력 글자는 16px 이상으로 두어 포커스 때 화면이 확대되지 않게 한다.
- Android 오늘 화면의 "지금부터 기록"도 다른 플랫폼과 같이 오늘 화면 머리의 `TbButton record`다. Extended FAB(`TbFab`)는 채택하지 않았다(2026-12-19). 이유: (1) 같은 행동이 머리에 이미 있다. (2) 떠 있는 버튼은 App shell의 "떠 있는 대화 버튼은 없앤다" 방향과 어긋난다. (3) 신호색 면 하나 규칙을 지키려면 스크롤 줄어듦과 기록 중 교체를 따로 설계·검증해야 하는데 얻는 것은 위치 이동뿐이다. Android 실기에서 머리 버튼이 불편한지는 확인하지 않았다(확인 불가).
- 플랫폼별 뒤로 가기·Safe Area·Dynamic Type·TalkBack/VoiceOver 규칙은 [플랫폼 설계 가이드](docs/ui-redesign/PLATFORM_DESIGN_GUIDE.md)를 따른다.

## 9. Agent Prompt Guide and Known Gaps

### Always-on instruction

아래 내용을 Claude/Codex 프롬프트에 포함한다.

> 작업 전에 저장소 루트의 `DESIGN.md`를 처음부터 끝까지 읽고, 이번 작업에 영향을 주는 실제 화면·컴포넌트·라우터·테마 저장소·CSS 토큰을 확인한다. 이 문서는 2026-12-18에 채택한 목표 디자인 계약이며, 현재 코드에 이미 구현되었다고 가정하지 않는다. 기본은 라이트이고 모드는 라이트·다크·고대비·파스텔이다. 신호색은 '지금'과 '기록'에만 쓴다. 공통 컴포넌트(`Tb*`)와 semantic token을 재사용하고, 새 색이나 스타일을 임의로 만들지 않는다. 변경 범위와 검증 결과를 근거와 함께 보고한다.

### Screen implementation prompt

> Timebar Diary의 [화면명]을 구현/개선한다.
>
> - 목적지: [오늘 / 플래너 / 기록 / 돌아보기 / 더보기 중 하나]
> - 사용자 목표: [사용자가 이 화면에서 완료할 작업]
> - 핵심 행동: [가장 중요한 행동 1개]
> - 주요 정보: [항상 보여야 할 정보]
> - 보조 정보: [필요할 때만 보여줄 정보]
> - 상태: 기본/로딩/빈 상태/오류/성공/비활성/선택 상태를 포함한다.
> - 레이아웃: `DESIGN.md`의 창 크기 등급(600·840·1200)·셸·페이지 구성·간격 규칙을 따른다. 같은 크기의 카드만 나열하지 않는다.
> - 테마: 라이트를 기본값으로 하고 다크·고대비에서도 읽기와 대비가 유지되게 한다. 신호색은 지금·기록 외에 쓰지 않는다.
> - Plan/Actual: 점선 윤곽 + "계획", 잉크 채움 + "실제"로 구분한다. 색만으로 구분하지 않는다.
> - 브랜드: 기존 Timebar Diary 로고와 아이콘 자산을 재사용한다.
> - 반응형: 1440px, 1024px, 768px, 390px, 320px 및 200% 확대를 점검한다.
> - 접근성: 키보드, focus-visible, accessible name, 색 외 상태 표시, reduced motion, iOS 14 대체를 점검한다.
> - 구현 제한: 실제 저장·API·연동 상태를 확인하고, 연결되지 않은 기능을 완료된 것처럼 표시하지 않는다.
> - 검증: 관련 테스트와 빌드를 실행하고, 결과 및 미실행 이유를 보고한다.

### Theme settings prompt

> `환경설정 > 화면과 테마 > 테마 모드` 화면을 만든다. 모드는 라이트(기본)·다크·고대비·파스텔 넷이고, "시스템 설정 따르기"는 따로 켜고 끈다. 색 분위기나 사용자 지정 색은 두지 않는다. 각 모드 카드는 이름·한 줄 설명·바탕/목록 행/주 버튼/Plan·Actual 축소 미리보기를 보이고, 선택은 체크와 테두리·라디오 의미로도 알린다. 미리보기와 저장된 값을 구분하고 적용/취소/기본값 복원(라이트)을 구현한다. 저장 성공을 확인하기 전 완료 문구를 보이지 않는다. 없어진 모드 저장값은 2장 읽기 규칙대로 옮기고 한 번 안내한다. 작은 화면에서는 1열로 쌓는다.

### Visual review checklist

- [ ] 실제 프로젝트의 기존 로고·아이콘·컴포넌트·토큰을 먼저 확인했다.
- [ ] 디자인 계약과 현재 코드의 차이를 구분했고, 구현되지 않은 기능을 완료된 것처럼 말하지 않았다.
- [ ] 제목, 핵심 행동, 주요 콘텐츠, 보조 정보의 위계가 분명하다.
- [ ] 신호색은 지금·기록에만, 한 화면에 면 하나만 썼다.
- [ ] 색은 semantic token에서 가져오고 네 모드의 대비를 확인했다.
- [ ] 선택, 포커스, 오류, 성공, 로딩, 빈 상태가 각각 구분된다.
- [ ] Plan과 Actual을 색뿐 아니라 패턴·라벨로 구분했다.
- [ ] 로고와 아이콘 스타일이 일관되고 타사 자산을 복제하지 않았다.
- [ ] 320px, 390px, 768px, 1024px, 1440px 및 200% 확대에서 확인했다.
- [ ] 키보드 접근성, 터치 타깃, reduced motion, accessible name, iOS 14 대체를 점검했다.
- [ ] 관련 테스트/빌드 결과와 남은 위험을 보고했다.

### Known gaps and implementation boundary

이 문서는 목표 계약이다. UI 개편 1–6단계(2026-12-18 브랜치 `feat/ui-redesign-impl`)를 마친 뒤 현재 코드와 다음이 다르다(남은 차이, 2026-12-19 최종 리뷰 반영).

| 항목 | 계약 | 현재 코드 | 남은 일 |
|---|---|---|---|
| 공통 컴포넌트 | `TbModal`·`TbSidePanel`·`TbPopover` 등 4장 Component list | `design-system/components/`에 `TbButton`·`TbDialog`·`TbModal`·`TbBottomSheet`·`TbListRow` 등 16개. `TbModal`(2026-12-22)은 크기 sm·md·lg, compact 전체 화면, 작성 중 닫기 확인(×·Esc·바깥 누르기만, 발의 취소는 바로 닫음), `editResource`(편집 중 표시), `locked`(저장 중 본문 입력 잠금)까지이고 `toolbar` slot·compact 머리의 취소/저장 배치·`TbBottomSheet` 전환은 없다. 63곳이 모두 `TbModal`이고 옛 `components/Modal.vue`(720×740 한 크기)는 지웠다(2026-12-23). 새 글 작성의 종류 선택은 `toolbar` 대신 본문 맨 위에 둔다 | `toolbar` slot과 compact 머리 배치는 필요해지면 더한다 |
| 확인 창 | `window.confirm()`은 모두 `tbConfirm()` | 설정·셸·관리자 화면 4개(사용자·공지·콘텐츠·커뮤니티 관리), 공유·소셜 화면 4개(친구·그룹 상세·그룹 목록·공유 첨부), 커뮤니티 화면 6개(챌린지·게시판·커뮤니티 목록·홈·가입 신청·멤버 관리), 일정·개인 화면 12개(프로필 창·보내지 못한 변경 패널·다이어리 작성·D-Day 관리·일정·일정 템플릿·집중·메모·머니로그·플래너 템플릿·프로젝트 캔버스·루틴), 업무·경력 화면·패널 12개 파일(업무 위키·경력·포트폴리오 문서·WBS·공수 계산·취업·이직 지원·활동 타임라인·업무 기록·프로젝트 리포트·포트폴리오 묶음·포트폴리오 첨부·문서 버전·경력 이력)까지 모든 `confirm()`이 `tbConfirm()`으로 바뀌었다(2026-12-20, 남은 `confirm()` 호출 0곳 확인) | 새 화면에서도 `window.confirm()`을 쓰지 않는다 |
| 강제 색 모드 | 상태를 색 하나로만 알리지 않음 | `components.css`의 `@media (forced-colors: active)`가 스위치·탭 바·탭·목록 행·세그먼트·눌린 아이콘 버튼·레일·사이드바 현재 위치·포커스 링·실제 기록·지금선을 시스템 색으로 다시 그린다. 화면별 배경만으로 칠한 선택(달력 날짜 칸, 칩, 카드 선택 등)은 확인하지 않았다 | 실제 Windows 고대비 확인과 화면별 보강 |
| 경계 | 600·840·1200 | 셸과 옮긴 화면은 839.98·1199.98. 관리자 앱 셸(D15)은 760에서 사이드바를 접고, 옮기지 않은 화면에 400·480·760·1000·1150 등이 남았다 | 관리자 화면을 옮길 때 840으로 |
| iOS 14 | 앱은 15.0부터 지원(D13). 대체 구현은 웹 모바일 브라우저 몫까지 유지 | 런타임 API는 대체했다(`ios14-compat` 테스트가 막는다). flex `gap`은 Safari 14.1(iOS 14.5)부터라 iOS 14.0–14.4.x 웹 브라우저에서는 간격이 0이 된다(앱에서는 생기지 않는다). `:has()`(포트폴리오·경력 문서 일부)는 지원하지 않는 버전에서, `Intl` `dateStyle`(Safari 14.1)은 iOS 14.0–14.4.x 웹 브라우저에서 기능 없이 물러난다 | 없음(flex `gap`은 유지로 결정, 2026-12-19). 다시 정하는 조건은 "iOS 14 fallbacks" 절 |
| 파비콘·앱 아이콘 | 잉크 심볼(신호색 없음) | 웹 파비콘 3종과 iOS·Android·Electron 네이티브 아이콘·스플래시를 잉크 심볼로 교체했다 | 네이티브 빌드·실기기 표시·서명·스토어 검수는 확인하지 않았다(Xcode·Android SDK 없음, 저장소만으로 확인 불가). 스플래시 다크 변형은 별도 작업 |
| 앱 표시 이름 | Timebar Diary로 통일(D7) | iOS·Android(Capacitor)는 Timebar Diary로 바꿨다. Electron `productName`도 Timebar Diary다(`frontend/package.json`) | 없음(2026-12-25 DEC-178이 DEC-97의 `Timeflow` 유지를 바꿈). 기존 설치본·스토어 표기에 미치는 영향은 확인하지 못했다 |
| 타임라인의 짧은 블록 제목 | 30분 미만 블록은 제목을 블록 밖 오른쪽에 한 줄 | 블록 안에 두고 넘치면 자른다. 오른쪽은 실제 줄이라 타임라인 편집에서 하지 않았다(DEC-376~379). 제목은 블록을 눌러 여는 상세 시트에서 본다 | 실제 줄과 겹치지 않는 자리를 정한 뒤 |
| 타임라인 키보드 이동 | ↑↓ 15분, Shift+↑↓ 1시간 | 방향키 이동은 없다. 블록에서 Enter로 상세 시트를 열어 시각을 입력한다(DEC-379) | 필요해지면 더한다 |

- 타임라인의 끌기·길게 누르기·핀치는 모의 API와 headless Chromium의 터치 에뮬레이션으로만 확인했다(2027-01-02). iOS·Android 실기기, 태블릿 펜, Safari·Firefox, 화면 읽기 프로그램, Windows 강제 색은 확인하지 않았다.
- 기록 종료 "되돌리기" 5초가 화면 읽기 사용자에게 충분한지는 실기기로 확인하기 전까지 REVIEW다. 앱 아이콘 신호색은 쓰지 않기로 정했다(2026-12-19).
- 고대비 제안은 브라우저 개발자 도구의 `prefers-contrast: more` 에뮬레이션으로만 확인했다. 실제 OS 설정(macOS '대비 증가', Windows 고대비)과의 연결, 화면 읽기 프로그램의 낭독, 안내가 처음 보이는 위치가 맞는지에 대한 사용자 반응은 확인하지 않았다. 안내는 `role="status"`를 두지 않아 처음 그려질 때 낭독되지 않는다(4장 라이브 영역 규칙).
- 파스텔의 눈 편안함·야외 가독성·실제 기기 색 재현은 확인하지 않았다(대비 수치와 브라우저 에뮬레이션만 확인했다). 구버전 앱은 모르는 `pastel` 저장값을 라이트로 읽는다. 계정 값은 그 앱이 "적용하기"를 눌러야만 바뀐다.
- 실제 기기에서 1.5px 점선, Pretendard tnum 폭, 다크 대비 체감, 강제 색 모드(브라우저 에뮬레이션으로만 확인), iOS 14 대체 동작은 아직 확인하지 않았다.
- `/events/dday`와 `/dday`는 2027-01-02에 보기 전환으로 합쳤다.
- `.omd/system` 그래프는 이전 형식에 묶여 있어 권위가 아니다. 이번 재작성에서 다시 만들지 않았다.

### Related source locations

| 파일 | 책임 |
|---|---|
| `frontend/src/design-system/tokens.css` | 디자인 토큰(단일 원천) |
| `frontend/src/design-system/components.css` | 공통 컴포넌트 스타일 |
| `frontend/src/design-system/components/` | `Tb*` 공통 컴포넌트(4단계에서 생김) |
| `frontend/src/composables/useOverlayFocus.js` | 겹쳐 뜨는 화면의 포커스 가두기·복귀 |
| `frontend/src/store/theme.js` | 테마 모드와 선택 상태 |
| `frontend/src/utils/colorTheme.mjs` | 대비 계산(`contrast()`) |
| `frontend/src/router/index.js` | 화면 라우팅 |
| `frontend/src/features/start/personas.mjs` | 숨김 여부 원본(`MENU_STATUS`) |
| `frontend/src/features/i18n/dictionary.mjs` | UI 문구 사전(`tr()`) |
| `frontend/tests/design-tokens.test.mjs` | 토큰과 문서 정합성 테스트 |
| `frontend/scripts/dev/overflow-sweep.html` | 화면 가로 넘침 점검 |

### Change log

| 날짜 | 변경 |
|---|---|
| 2026-11-20 | getdesign.md의 토큰+근거 구조를 반영해 문서를 재구성하고, 브랜드·레이아웃·테마 설정·접근성·에이전트 프롬프트 기준을 명확히 함 |
| 2026-11-20 | UI 리뉴얼 적용분 기록: 콘텐츠 색 토큰, 헤더 대표 행동 자리(PageActions), 선 아이콘 세트, 목록 좁은 화면 쌓기, tertiary·switch 호환 클래스 |
| 2026-11-21 | 정보 구조에 커리어·업무·프로젝트 영역 추가(docs/design 03 §2) |
| 2026-11-23 | 전체 UI 점검 반영: LNB 밀도, 헤더 '새 글 작성' 아이콘화, 표 행 48px·숫자 열 오른쪽 정렬, 지출 중립색, 선 아이콘, 굵기 상한 600, 셸 밖 화면의 대화 버튼 제거 |
| 2026-11-28 | 하루 모드(J/P/B) 제거(docs/design 12 DEC-01) |
| 2026-11-29 | 사용자 유형별 첫 화면: 사이드바 '내 메뉴'·'모든 메뉴', 유형 고르기 라디오 카드(docs/design 12 DEC-53~57) |
| 2026-12-18 | Critical 선수정 C2: 좁은 화면에서도 검색 버튼을 남김 |
| 2026-12-18 | UI 개편 계약으로 본문을 다시 씀(D1–D16): "정밀한 계기판", 모드 3개(라이트·다크·고대비) + 시스템 따르기, 신호색 하나(지금·기록), Pretendard + 탭형 숫자, 목적지 5개와 창 크기 등급 600·840·1200, `Tb*` 컴포넌트, `div role="dialog"`, 그림자 2개와 z 단계. 앞머리 값은 2단계에서 바꿈 |
| 2026-12-18 | 2단계 토큰·테마: 앞머리와 CSS 매핑을 새 토큰(`--c-*`·`--sp-*`·`--r-*`·`--t-*`)으로 바꿈, 테마를 모드 3개 + 시스템 따르기로 줄이고 이전 판 저장값을 라이트로 읽음, 플래너 기본 보기 월간 이관(한 번) |
| 2026-12-19 | 결정 반영(문서만): `TbFab`은 채택하지 않음(컴포넌트 41개, Known gaps 행 삭제, 8장 제안 문구를 결정으로 바꿈), iOS 14 flex `gap`은 대체하지 않고 유지(D13 보강, "iOS 14 fallbacks"에 근거·재검토 조건 추가) |
| 2026-12-19 | 웹 파비콘 3종(`favicon.svg`·`favicon.ico` 16·32·48·`apple-touch-icon.png` 180)을 라이트 canvas 타일 위 ink 심볼로 교체하고 앱 아이콘 신호색은 쓰지 않기로 결정함. 네이티브 아이콘은 별도 작업으로 남김 |
| 2026-12-19 | 네이티브 아이콘·스플래시 교체: iOS 앱 아이콘·스플래시, Android 적응형(배경·전경·monochrome)·런처·스플래시, Electron `build/icon.png`를 ink 심볼로 바꾸고 쓰지 않던 Android 기본 템플릿 2개를 지움. 앱 표시 이름은 그대로 |
| 2026-12-19 | 고대비 제안 구현: 시스템이 `prefers-contrast: more`이면 고대비 모드를 제안하는 셸 안내를 한 번 보임(자동 전환 없음, 이미 고대비·시스템 따르기 사용자 제외, 닫음은 이 브라우저 저장소). Known gaps의 "고대비 제안" 행 삭제 |
| 2026-12-19 | 확인 창 이전(관리자 묶음): 사용자 계정 상태 바꾸기·강제 로그아웃, 공지·콘텐츠 삭제, 신고된 글 삭제의 `window.confirm()` 5곳을 `tbConfirm()`으로 바꾸고 제목은 질문형, 본문에 무엇이 사라지고 되돌릴 수 있는지를 적음. 확인 함수가 Promise를 돌려줘도 취소가 지켜지도록 첨부 삭제 헬퍼를 `await`로 고침 |
| 2026-12-20 | 확인 창 이전(커뮤니티 묶음): 챌린지 참여 취소, 게시글 삭제, 커뮤니티 나가기·가입 신청 취소(목록·홈·신청 화면), 회원 내보내기의 `window.confirm()` 8곳을 `tbConfirm()`으로 바꿈. 서버 동작을 확인해 되돌릴 수 없는 것(챌린지 인증 삭제와 끝난 챌린지 재참여 불가, 글·댓글·좋아요 삭제)과 다시 들어와야 하는 탈퇴·내보내기는 파괴적 톤, 신청 취소는 기본 톤으로 씀. 나가기·내보내기는 상대·방장에게 알림이 가지 않는다는 사실을 문구에 적음 |
| 2026-12-20 | 확인 창 이전(공유·소셜 묶음): 친구 요청 거절·취소, 친구 삭제, 차단(친구 목록·그룹 멤버), 멤버 내보내기, 초대 취소·거절, 그룹 나가기·삭제, 공유 파일 삭제·기간 지난 파일 정리의 `window.confirm()` 12곳을 `tbConfirm()`으로 바꿈. 설명은 서버 동작(알림이 가는지, 다시 되돌릴 수 있는지, 함께 사라지는 자료)을 확인해 적고, 되돌릴 수 없는 것과 다시 만들 수 없는 관계는 파괴적 톤으로 씀 |
| 2026-12-20 | 확인 창 이전(일정·개인 묶음): 프로필 창 차단·차단 해제, 보내지 못한 변경 지우기, 다이어리 템플릿 이어 쓰기, D-Day·일정(반복 일정 포함)·메모·머니로그·루틴·플래너 템플릿 삭제, 일정 템플릿 삭제, 집중 타이머 취소, 프로젝트 캔버스 카드·컬럼 삭제와 보드 초기화의 `window.confirm()` 14곳을 `tbConfirm()`으로 바꿈. 로그인하면 서버에서 실제로 지워지고 되돌릴 수 없는 항목과, 이 브라우저·예시 목록에만 저장돼 서버에는 없는 항목(로그아웃 상태, 일정 템플릿, 캔버스, 프로필 창 차단 예시)을 문구에서 구분해 적음. 기본 톤은 이어 쓰기, 차단 해제, 일정 템플릿 삭제, 로그아웃 상태의 플래너 템플릿 삭제이고 나머지는 파괴적 톤 |
| 2026-12-20 | 확인 창 이전(업무·경력 묶음, 마지막): 업무 위키 문서 삭제·위키 초기화, 경력 프로젝트·포트폴리오 항목 삭제, WBS 작업 삭제, 공수 항목 삭제, 지원 기록·활동 삭제, 업무 기록 삭제, 프로젝트 리포트 초안 다시 만들기, 포트폴리오 묶음·첨부 파일·문서 버전 삭제, 경력 이력 지우기의 `window.confirm()` 14곳을 `tbConfirm()`으로 바꿔 화면 코드의 `confirm()`이 0곳이 됨. 서버 삭제는 실제 DELETE라 되돌릴 수 없고, 경력 프로젝트는 삭제 직전 내용이 변경 이력에 남아 보기만 되며, 묶음 삭제는 항목과 공개 링크가 그대로, 포트폴리오 항목 삭제는 첨부가 함께 지워지고 공개 링크는 그 항목만 빠진다는 점을 문구에 적음. 위키 초기화·로그아웃 상태 위키·WBS·업무 기록은 이 브라우저에서만 지워지고 서버에는 없다고, 공수 계산 예시 행은 화면 안 예시라고 적음. 기본 톤은 공수 예시 행 삭제 하나이고 나머지는 파괴적 톤 |
| 2026-12-22 | `TbModal` 신설과 `Modal.vue` 첫 묶음 7곳 이전(채팅 활성 상태, 주소록 그룹 초대, 집중 방 만들기, 머니로그 외부 연동, 비밀번호 변경, 공유 파일 일괄 기간, 경력기술서 생성 문장). 집중 방·비밀번호 창은 작성 중 닫기 확인을 넣었고, 일괄 기간은 저장 중에 닫히지 않고 누른 순간의 기간으로 저장함 |
| 2026-12-22 | `Modal.vue` 둘째 묶음 12곳을 `TbModal`로 이전(버전 비교·열기, 통합 검색 2곳, 화면 사용법, 화면 공유 동의, 대화 참여자, 참석자 선택, 컬럼 관리, 파일 미리보기, 포틀릿 구성, 인수인계 문서). 비교·열기·미리보기는 `lg`. 인수인계 창은 작성 중 닫기 확인을 넣었고, 대화 참여자 창은 방이 바뀌면 닫히며 위임·나가기는 누른 방에만 적용됨. 미리보기의 기간 설정은 미리보기를 닫고 엶 |
| 2026-12-22 | `Modal.vue` 셋째 묶음 17곳을 `TbModal`로 이전(카테고리, 캔버스 카드, 플래너·일정 템플릿, 공수 항목, 환불 거절, 관리자 역할, 문의 답변, 메모의 할 일 변환, 루틴 쉬는 날, 챌린지 만들기·공개 동의·인증, 가입 거절, 파일 올리기, 다운로드 기간, 그룹 만들기). 입력이 있는 창은 작성 중 닫기 확인(공개 동의 제외), 저장 중에는 닫기·중복 제출 차단, 저장·삭제로 연 버튼이 사라지면 다음 항목으로 포커스. 캔버스 카드는 키보드로 열 수 있게 함 |
| 2026-12-22 | `Modal.vue` 넷째 묶음 15곳을 `TbModal`로 이전(업무 기록, 일정 상세·회차, 루틴 수정, WBS 작업, 위키 문서, 포트폴리오 묶음, 연락처, 밀린 계획 재배치, 활동, 지원, 경력 프로젝트, 포트폴리오 항목, 관리자 콘텐츠·공지, 메모 수정). `TbModal`에 `editResource`와 `locked`를 더함. 작성 중 닫기 확인, 저장 중 입력 잠금과 누른 버튼만 진행 표시, 저장·삭제 뒤 포커스 이동. 묶음 창은 저장 중에도 닫히고 패널이 결과를 알림. compact 머리의 취소/저장 배치는 4장이 머리·발 고정만 요구해 더하지 않음 |
| 2026-12-23 | 마지막 묶음 11곳을 `TbModal`로 옮기고 `Modal.vue`를 지움(커뮤니티·친구·그룹 초대, 커뮤니티 만들기, 새 글 작성, 프로필, 로그아웃 전 보내기, 브라우저 기록 옮기기, 팝업 공지, 알림, 새 대화). 쓴 내용이 있는 커뮤니티 만들기·새 글 작성·새 대화는 닫기 전에 확인하고, 처리 중에는 닫기·중복 실행을 막음. 띠 공지는 창이 아니라 그대로. 공용 거르기 칩 묶음의 간격을 4px에서 8px로 맞추고, 터치 기기의 `.domain-tabs` 버튼을 `--hit-min`으로 키움 |
| 2026-12-23 | 테마 저장 규칙 변경: 계정 테마를 브라우저 저장소에 쓰지 않고, 로그아웃하거나 계정이 바뀌면 로그인 전 테마로 돌아감(표시 언어도 같은 규칙, DEC-104) |
| 2026-12-19 | 앱 표시 이름 통일(D7 이행): Capacitor `appName`, iOS `CFBundleDisplayName`, Android `app_name`·`title_activity_main`을 Timebar Diary로 바꿈. 앱 ID는 그대로, Electron `productName`은 설치 경로가 바뀌므로 `Timeflow`로 유지(7장 문구 그대로) |
| 2026-12-19 | 파스텔 후속: 시스템 따르기가 켜진 동안 모드 카드는 그대로 두고 "끄면 적용돼요" 안내를 더함, `/sitemap`은 관리자 셸 전용으로 유지한다고 적음 |
| 2026-12-19 | 파스텔 모드 추가(D4 변경): 4번째 모드 `pastel`, 신호색·상태색·분류색은 라이트와 같은 값, 저장값 읽기에 `pastel` 추가, 설정 화면 카드 2×2 |
| 2026-12-19 | 최종 리뷰 반영: Known gaps를 개편 뒤 코드 기준으로 다시 씀, 라이브 영역 규칙(공용 알림 영역과 자리 상태 글자), 파괴적 확인의 스크림 예외, 기록 행동 이름 "기록 종료", `TbFab`는 제안으로 표시 |
| 2026-12-23 | 오늘 화면에 실제 기록으로 계산하는 '계획 대비 실제' 위젯 추가(점선·채움 막대, 중립 차이 문구, 실패 이유와 다시 시도, docs/design 12 DEC-110·DEC-111) |
| 2026-12-24 | D13 변경: iOS 최소 버전을 14에서 15.0으로 올림(Xcode 27이 빌드하는 가장 낮은 값이 15.0, 사용자 결정). `Podfile`·Xcode 프로젝트를 15.0으로 바꾸고 실행 스크립트의 덮어쓰기를 지움. 대체 구현은 웹 모바일 브라우저도 쓰므로 유지 |
| 2026-12-25 | 데스크톱(Electron) 앱 이름을 Timebar Diary로 바꿈(DEC-178이 DEC-97을 바꿈). 앱 ID `kr.timeflow.desktop`은 그대로 |
| 2026-12-29 | 관리자 화면을 별도 관리자 앱으로 분리: 사용자 앱에서 '관리자 콘솔' 진입점과 관리자 화면을 없애고 `/sitemap`·`/screens/:id`를 관리자 앱으로 옮김. 관리자 셸의 '사용자 화면으로'는 '로그아웃'으로 바뀜(docs/design 12 DEC-251·DEC-252) |
| 2026-12-27 | 토큰은 그대로. Pretendard를 외부 CDN 대신 앱에 든 파일로 제공. 월간 플래너의 다른 달 날짜와 활동 칸의 글자 대비를 4.5:1 이상으로 맞춤. 받은 채팅 메시지에 '신고' 단추를 더함(IMP-098, IMP-101, IMP-102) |
| 2026-12-29 | 토큰은 그대로. 루틴 히스토리·업무 히스토리·공수 계산을 계정 자료로 바꿔 메뉴에 다시 올림. 이력 칸은 색이 아니라 모양(채움·사선·점·점선)으로 상태를 가르고, 공수 표는 840px 아래에서 항목마다 쌓음(docs/design 12 DEC-258~DEC-261) |
| 2027-01-01 | 보안 · 계정에 2단계 인증과 로그인 목록을 두고 소셜 연동·기기·보안 옵션의 시연 구역을 지움. QR 코드의 흰 바탕 예외를 적음(DEC-270~274) |
| 2027-01-02 | 토큰은 그대로. 기록 종료 5초 되돌리기(`TbToast`), 타임라인의 기록 중 블록·블록 누르기·계획 대비 차이, 시트 뒤 스크롤 막기, D-Day 카드·표 보기 합치기(DEC-313~317) |
| 2027-01-02 | 토큰은 그대로. 같이 집중을 집중 화면의 '같이 하기' 카드로 옮기고(`/focus/together`는 그 카드로 이동) 혼자 타이머의 녹화 문구를 이 기기 안의 미리 보기로 바꿈(DEC-266~269, DEC-460) |
| 2027-01-02 | 토큰은 그대로. 타임라인에서 계획을 끌어 옮기고 길이를 조절하며(터치는 길게 눌러 옮기기), 확대 48·64·96px, 빈 칸·"계획 추가"로 만들기, 계획 상세 시트와 분류 막대를 더함(DEC-376~379, DEC-475~479) |

### Reference

- [getdesign.md](https://getdesign.md/) — 에이전트가 읽을 색상·타이포그래피·레이아웃·컴포넌트 디자인 계약의 구조 참고.
- [What is DESIGN.md?](https://getdesign.md/what-is-design-md) — YAML 토큰, 컴포넌트 참조, Overview 및 Known Gaps 구성 참고.
- UI 개편 설계 문서: [docs/ui-redesign](docs/ui-redesign/REDESIGN_PLAN.md).
