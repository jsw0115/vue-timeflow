# 디자인 시스템 (UI 전면 개편 2단계 설계)

작성일 2026-12-18.

상태: 2단계 설계 제안(채택 전, 코드 변경 없음). 이 문서는 [DESIGN.md](../../DESIGN.md)를 대체하지 않는다. 채택되면 DESIGN.md 재작성과 CLAUDE.md 규칙 갱신이 [개편 계획](REDESIGN_PLAN.md)의 첫 단계다.

근거: 사용자 결정 2026-12-18(D1~D16, 아래 [근거](#근거)), 1단계 조사 문서 4종, 현재 소스(`frontend/src/design-system/tokens.css`, `components.css`, `styles.css`, `store/theme.js`, `utils/colorTheme.mjs`).

관련 문서

- 1단계 조사: [UI 감사](UI_AUDIT.md) · [현재 아키텍처](CURRENT_ARCHITECTURE.md) · [화면 목록](SCREEN_INVENTORY.md) · [개편 요구사항](REDESIGN_REQUIREMENTS.md)
- 2단계 설계: [정보구조](INFORMATION_ARCHITECTURE.md) · [컴포넌트 명세](COMPONENT_SPECIFICATION.md) · [플랫폼 디자인 가이드](PLATFORM_DESIGN_GUIDE.md) · [개편 계획](REDESIGN_PLAN.md)
- Figma 파일 "Timebar Diary Redesign": <https://www.figma.com/design/0hxZi5KhAQTsCOSTwW2FVF> (페이지 00 Design Principles · 01 Design Tokens · 02 Components · 03 Web Desktop · 04 Web Mobile · 05 iOS App · 06 Android App). 값이 다르면 이 문서가 기준이다.

## 목차

- [근거](#근거)
- [표기 규칙](#표기-규칙)
- [1. 디자인 컨셉](#1-디자인-컨셉)
- [2. 색](#2-색)
- [3. 타이포그래피](#3-타이포그래피)
- [4. 간격](#4-간격)
- [5. 그리드와 창 크기 등급](#5-그리드와-창-크기-등급)
- [6. 모서리](#6-모서리)
- [7. 그림자와 높이](#7-그림자와-높이)
- [8. 선·포커스·선택](#8-선포커스선택)
- [9. 아이콘](#9-아이콘)
- [10. 모션](#10-모션)
- [11. 데이터 시각화](#11-데이터-시각화)
- [12. 테마 모드와 이관](#12-테마-모드와-이관)
- [13. 화면별 시각 우선순위](#13-화면별-시각-우선순위)
- [14. 화면별 여백과 비율](#14-화면별-여백과-비율)
- [15. 토큰 대응표](#15-토큰-대응표)
- [16. 기존 vs 변경](#16-기존-vs-변경)
- [17. 사용한 도구와 바뀐 점](#17-사용한-도구와-바뀐-점)
- [18. 확인 불가와 남은 결정](#18-확인-불가와-남은-결정)

## 근거

사용자 결정 2026-12-18(질문 응답으로 확정). 이 문서의 값은 이 결정을 따른다.

| ID | 결정 |
| --- | --- |
| D1 | 제품 중심은 "오늘 계획 세우고 실제 기록 남기기" |
| D2 | 정보구조는 오늘 중심, 나머지는 "더보기"로 내림 |
| D3 | 완전히 새 브랜드. 컨셉 "정밀한 계기판": 흑연 무채색 + 신호색 하나, 계획 = 회색 점선 윤곽, 실제 = 짙은 잉크 채움, 숫자가 주인공 |
| D4 | 테마는 모드(라이트·다크·고대비, 2026-12-19부터 파스텔 포함 4개)만 유지. 강조색 5종 선택과 세피아 제거. 기존 저장값 이관 규칙 필요 |
| D5 | 글꼴은 Pretendard 하나 + 탭형 숫자(tabular-nums). JetBrains Mono 제거 |
| D6 | 준비 중·연결 전 화면은 메뉴에서 숨김, URL 유지 |
| D7 | 앱 표시 이름 Timebar Diary로 통일, 앱 ID `kr.timeflow.app` 유지 |
| D8 | Figma 새 파일 생성(위 링크) |
| D9 | 플래너 탭 기본 보기는 월간. 저장된 `daily`는 `monthly`로 이관(사용자 결정 2026-12-18). 이 문서에는 직접 영향 없음 |
| D10 | 배지 없는 시연 화면 3개와 설정 구역 `billing`·`integrations`도 메뉴에서 숨김, URL 유지(사용자 결정 2026-12-18). 이 문서에는 직접 영향 없음 |
| D11 | Critical 결함 5건은 개편 전에 현재 디자인에서 먼저 수정(사용자 결정 2026-12-18). 이 문서에는 직접 영향 없음 |
| D12 | Capacitor 플러그인 4종 승인(사용자 결정 2026-12-18). 이 문서에는 직접 영향 없음 |
| D13 | iOS 최소 버전 14 유지(사용자 결정 2026-12-18). `100dvh`·컨테이너 쿼리는 대체 구현([5절](#5-그리드와-창-크기-등급)) |
| D14 | 휴대폰은 세로 고정, 태블릿·폴더블은 회전 허용(사용자 결정 2026-12-18). 이 문서에는 직접 영향 없음 |
| D15 | 관리자 화면은 사용자 화면 개편 뒤. 그동안 새 토큰만 적용(사용자 결정 2026-12-18) |
| D16 | 갓생 점수는 통계 식(루틴 40 + 할 일 35 + 집중 25)으로 통일(사용자 결정 2026-12-18) |

이 결정은 현재 [CLAUDE.md](../../CLAUDE.md)·DESIGN.md의 "Forest 기본, 표면 × 강조색 분리, JetBrains Mono" 규칙과 충돌한다. 이번 단계는 문서 제안이며 두 파일과 코드를 바꾸지 않는다.

유지하는 원칙: Plan과 Actual을 색만으로 구분하지 않는다. 미완료를 빨강·실패 아이콘으로 탓하지 않는다. 로컬 시연을 서버 저장처럼 보이지 않는다. 데이터·API·인증·비즈니스 로직은 바꾸지 않는다. Vue 3 + Vite + Capacitor + Electron을 유지한다.

## 표기 규칙

- **확인한 사실**: 현재 소스에서 읽은 값. 파일 경로를 함께 적는다.
- **제안**: 이 설계의 목표 값. 표시가 없는 값은 제안이다.
- **추가 정의**: D1~D8과 설계 핵심 값에 없어서 이 문서가 같은 규칙으로 새로 정한 값.
- **변경 제안**: 설계 핵심 값을 검증해 보니 문제가 있어 바꾸자고 하는 값. 원래 값과 이유를 같이 적는다.
- **확인 불가**: 실기기·낭독·렌더 검증이 필요해 아직 판정하지 않은 항목.

대비는 WCAG 2.x 상대 휘도 공식으로 계산했다. 같은 공식이 `frontend/src/utils/colorTheme.mjs`의 `contrast()`에 있다. 소수 둘째 자리에서 반올림했다.

## 1. 디자인 컨셉

### 정밀한 계기판 (Precision Instrument)

한 줄 정의: **하루를 눈금으로 읽는 도구.** 장식 없이 눈금·숫자·선으로 위계를 만든다.

- 흑연 무채색이 화면의 95%를 차지한다. 신호색(번트 버밀리언)은 **지금**과 **기록 중** 두 의미에만 쓴다. 한 화면에서 신호색 면은 하나다.
- 주 버튼은 잉크(거의 검정) 채움이다. 신호색 버튼은 "기록 시작"과 "기록 중" 전용이다.
- 깊이는 1px 선과 표면 단계로 만든다. 그라디언트·글래스·장식 블롭·큰 그림자·이모지 아이콘은 쓰지 않는다.
- 시간 눈금(timebar)이 브랜드 모티프다. 15분마다 짧은 눈금, 1시간마다 긴 눈금과 탭형 숫자를 둔다. 로고, 빈 상태 그림, 로딩 표시도 이 눈금에서 가져온다.

### 원칙

| # | 원칙 | Do | Don't |
| --- | --- | --- | --- |
| P1 | **숫자가 주인공** | 시각·소요 시간·비율을 탭형 숫자로 크게 쓰고, 설명은 그 옆에 작게 쓴다 | 숫자를 아이콘·일러스트로 감싸 장식한다 |
| P2 | **신호는 하나** | 신호색은 지금선·기록 버튼·기록 중 행에만 쓴다 | 링크·선택·배지·차트 강조에 신호색을 쓴다 |
| P3 | **모양으로 말한다** | 계획 = 점선 윤곽, 실제 = 채움, 상태 = 아이콘 + 글자 | 색 차이 하나로 완료·안 읽음·오류를 알린다 |
| P4 | **선과 면으로 나눈다** | 구획은 1px 선과 표면 단계, 떠 있는 요소만 그림자 | 카드마다 그림자, 카드 안에 카드 |
| P5 | **행동 하나** | 화면마다 주 행동 하나(오늘 화면은 "지금부터 기록") | 같은 크기의 주 버튼 여러 개를 나란히 둔다 |
| P6 | **탓하지 않는다** | 계획보다 적게 한 시간은 중립 글자로 "계획보다 40분 적어요" | 미완료에 빨강, 실패 아이콘, 경고 문구 |
| P7 | **사실대로 보인다** | 시연·이 브라우저 저장·서버 저장을 같은 배너 규칙으로 구분한다 | 시연 수치를 실제 데이터와 같은 카드에 섞는다 |

### 피해야 할 흔한 생성형 디자인

청록 + 주황 SaaS 조합, 보라 그라디언트, 유리 질감, 큰 둥근 카드와 큰 그림자, 둥근 아이콘 배지 줄, 장식용 블롭, 일러스트 히어로, 이모지 아이콘. 이 목록은 [17절](#17-사용한-도구와-바뀐-점)의 검토에서 확인했다.

## 2. 색

### 2-1. 이름 규칙

새 색 변수는 `--c-` 접두를 쓴다. 역할 이름만 쓰고 색 이름(`--green`)은 쓰지 않는다. 콘텐츠(카테고리) 색만 `--c-cat-<이름>`으로 색 이름을 쓴다(사용자가 이름으로 고르기 때문).

### 2-2. 라이트

| 토큰 | 값 | 역할 | 대비(측정) | 기준 |
| --- | --- | --- | --- | --- |
| `--c-canvas` | #F7F7F6 | 앱 배경 | | |
| `--c-surface` | #FFFFFF | 목록 그룹·입력·시트·모달 | canvas와 1.07(선으로 구분) | |
| `--c-surface-sunken` | #EFEFED | 사이드바·구획·세그먼트 트랙 | | |
| `--c-line` | #E4E4E1 | 장식 구분선(의미 없음) | surface 1.27 | 장식이라 기준 없음 |
| `--c-line-strong` | #7A7C78 | 입력 외곽선·조작 경계 | surface 4.22 · canvas 3.93 · sunken 3.66 | 3:1 비텍스트 |
| `--c-ink` | #18191A | 제목·본문·주 버튼·Actual 채움·포커스 링 | canvas 16.42 · surface 17.61 · sunken 15.29 | 4.5:1 |
| `--c-ink-2` | #2E302D | 보조 본문 | surface 13.32 · canvas 12.42 | 4.5:1 |
| `--c-muted` | #5E605C | 캡션·메타 | canvas 5.93 · surface 6.36 · sunken 5.52 | 4.5:1 |
| `--c-plan` | #8A8C88 | Plan 점선 윤곽(1.5px dashed) | surface 3.39 · canvas 3.17 · plan-fill **3.00** | 3:1 비텍스트 |
| `--c-plan-fill` | #F1F1EF | Plan 블록 옅은 채움(선택) | ink 글자 15.57 | |
| `--c-signal` | #B8430C | 지금선·기록 버튼·기록 중 | surface 5.46 · canvas 5.09 · ink 채움과 3.23 | 4.5:1 |
| `--c-signal-hover` | #9E3807 | 기록 버튼 hover | 흰 글자 6.95 | 4.5:1 |
| `--c-signal-tint` | #FBEDE6 | 기록 중 행 배경 | signal 글자 4.77 · ink 글자 15.39 | 4.5:1 |
| `--c-on-ink` | #FFFFFF | 잉크 버튼 글자 | 17.61 | |
| `--c-on-signal` | #FFFFFF | 기록 버튼 글자 | 5.46 | 4.5:1 |
| `--c-success` | #1F7A4D | 저장 완료 | surface 5.32 · canvas 4.96 | 4.5:1 |
| `--c-warning` | #8A5A00 | 주의 | surface 5.93 · canvas 5.53 | 4.5:1 |
| `--c-danger` | #A3123F | 오류·위험(장미빛 크림슨) | surface 7.73 · canvas 7.21 | 4.5:1 |
| `--c-info` | #2456A6 | 정보 | surface 7.10 · canvas 6.63 | 4.5:1 |
| `--c-disabled-fg` | = `--c-muted` | 비활성 글자 | sunken 5.52 | 추가 정의. 투명도로 흐리게 하지 않는다(감사 B7) |
| `--c-disabled-bg` | = `--c-surface-sunken` | 비활성 채움 | | 추가 정의 |
| `--c-scrim` | rgba(17,18,17,.40) | 모달·시트 뒤 막 | | 추가 정의 |

### 2-3. 다크

다크는 라이트를 뒤집지 않는다. 잉크가 밝은색이 되고, Actual 채움도 밝은 잉크다.

| 토큰 | 값 | 대비(측정) | 비고 |
| --- | --- | --- | --- |
| `--c-canvas` | #111211 | | |
| `--c-surface` | #1A1B1A | canvas와 1.09(선으로 구분) | |
| `--c-surface-sunken` | #0B0C0B | | |
| `--c-surface-raised` | #222321 | | 추가 정의. 다크에서 그림자 대신 쓰는 팝오버·시트 표면 |
| `--c-line` | #2A2C2A | surface 1.23 | 장식 |
| `--c-line-strong` | #7E817C | surface 4.37 · canvas 4.76 | 3:1 비텍스트 |
| `--c-ink` | #F2F2EF | canvas 16.74 · surface 15.40 · sunken 17.47 | |
| `--c-ink-2` | #D6D7D2 | surface 11.94 | 추가 정의 |
| `--c-muted` | #A3A59F | canvas 7.55 · surface 6.94 · sunken 7.88 | |
| `--c-plan` | #8A8C88 | surface 5.09 · canvas 5.53 · plan-fill 4.65 | |
| `--c-plan-fill` | #222321 | ink 글자 14.07 | 추가 정의 |
| `--c-signal` | #FF7A45 | canvas 7.26 · surface 6.68 · **Actual 채움(ink)과 2.31** | 글자는 #111211 |
| `--c-signal-hover` | #FF9467 | on-signal 8.66 | 추가 정의 |
| `--c-signal-tint` | #2A1A12 | signal 글자 6.47 · ink 글자 14.92 | 추가 정의 |
| `--c-on-ink` | #111211 | 16.74 | 추가 정의 |
| `--c-on-signal` | #111211 | 7.26 | |
| `--c-success` | #4FC28A | surface 7.75 | |
| `--c-warning` | #E0A040 | surface 7.63 | |
| `--c-danger` | #FFB3C6 | surface 10.30 · canvas 11.19 · signal과 1.54 | 채택된 변경(옛 #FF6B8A는 signal과 1.05라 구분 불가). 아래 대비 점검표 참고 |
| `--c-info` | #7AA7F0 | surface 7.09 | |
| `--c-scrim` | rgba(0,0,0,.60) | | 추가 정의 |

### 2-4. 고대비

고대비는 밝은 바탕 하나만 둔다(어두운 고대비는 이번 범위 밖). 본문 글자는 7:1(AAA)을 목표로 했다.

| 토큰 | 값 | 대비(측정) | 비고 |
| --- | --- | --- | --- |
| `--c-canvas`, `--c-surface` | #FFFFFF | | |
| `--c-surface-sunken` | #EBEBEB | ink 17.62 · muted 9.54 | 추가 정의 |
| `--c-ink` | #000000 | 21.00 | |
| `--c-muted` | #3A3A3A | canvas 11.37 | |
| `--c-line`, `--c-line-strong` | #000000 | 21.00 | 1px, 장식선도 검정 |
| `--c-plan` | #000000 | 21.00 | 2px dashed |
| `--c-signal` | #B23C00 | canvas 5.93 · 흰 글자 5.93 · 검정 Actual과 3.54 | 7:1에는 못 미친다. 신호색은 글자보다 면·선으로 쓰고 글자에는 ink를 쓴다 |
| `--c-success` | #0A5C34 | 8.10 | 추가 정의 |
| `--c-warning` | #6B4500 | 8.48 | 추가 정의 |
| `--c-danger` | #8A0F33 | 9.56 | 추가 정의 |
| `--c-info` | #0A3F8F | 9.90 | 추가 정의 |
| 포커스 링 | 3px ink | | 설계 핵심 값 |

Windows 강제 색 모드(`forced-colors: active`)에서는 시스템 색을 따른다. Plan은 `border-style: dashed`가 남고 Actual은 `CanvasText` 채움으로 바뀌므로 모양 구분이 유지된다(제안, 확인 불가).

### 2-4a. 파스텔(2026-12-19 추가)

네 번째 모드 `pastel`이다. 값·대비 표는 루트 [DESIGN.md](../../DESIGN.md)의 Pastel 절이 원본이고 여기에 다시 적지 않는다. 설계 결정만 남긴다.

- 라벤더 한 색조를 바탕·선·잉크에만 쓴다. 신호색 4개 토큰, `on-ink`·`on-signal`, 상태색 넷, 분류색 여섯, scrim은 라이트와 같은 값이다(신호는 지금·기록 하나, P2). `tests/theme-modes.test.mjs`가 같은 값인지 검사한다.
- 후보 3개(라벤더·하늘·민트)의 쌍을 계산해 라벤더만 통과했다. 하늘은 info 색과 색조가 겹치고 signal/ink 2.95로 실패했다. 민트는 success 색과 겹치고 plan/plan-fill 2.85·signal/ink 2.90으로 실패했다.
- 글자 쌍 중 가장 낮은 값은 signal/surface-sunken 4.55다. sunken을 더 어둡게 칠하지 않는다.
- 시스템 따르기를 켜면 기기가 라이트/다크를 고르고 파스텔은 쓰이지 않는다(고대비와 같은 동작).

### 2-5. 대비 검토 결과와 조치

글자·선·표면 색 쌍 69개(라이트 38, 다크 31)와 고대비 13개를 계산했고 모두 기준을 넘었다(파스텔은 2-4a와 DESIGN.md Pastel 절). 그런데 **나란히 놓이는 그래픽 쌍**을 따로 재 보니 아래 셋이 나왔다.

| 쌍 | 측정 | 판정 | 조치 |
| --- | --- | --- | --- |
| 다크 지금선 `--c-signal` #FF7A45 ↔ 다크 Actual 채움 `--c-ink` #F2F2EF | 2.31 | **FAIL**(비텍스트 3:1) | 지금선이 Actual 블록을 지날 때 양쪽에 `--c-canvas` 색 1px 띠(halo)를 둔다. 띠와 ink 채움은 16.74다. 지금선 머리에 원형 표식과 현재 시각 글자를 둬 모양으로도 알린다. 모든 모드에 같은 규칙을 적용한다 |
| 다크 `--c-danger` #FF6B8A ↔ 다크 `--c-signal` #FF7A45 | 1.05 | **REVIEW**(같은 밝기, 색상 차 32°뿐) | **변경 반영**(설계 핵심 값 변경으로 채택): 다크 danger를 #FF6B8A에서 #FFB3C6으로 바꿨다. surface 10.30, canvas 11.19, signal과 1.54(라이트의 1.42와 같은 수준의 밝기 차). 그리고 danger는 늘 아이콘 + 글자와 함께 쓰고, 신호색 요소 바로 옆에 두지 않는다 |
| 라이트 `--c-plan` #8A8C88 ↔ `--c-plan-fill` #F1F1EF | 3.00 | 경계 PASS(여유 0) | plan-fill은 선택 사항이다. 더 어둡게 칠하지 않는다. Plan 식별의 1차 신호는 점선 모양과 "계획" 라벨이다 |

라이트 danger와 signal도 1.42라 밝기 차가 작다. 같은 규칙(아이콘 + 글자, 나란히 두지 않음)을 적용한다.

### 2-6. 의미 역할

| 의미 | 색 | 함께 쓰는 단서 | 쓰지 않는 곳 |
| --- | --- | --- | --- |
| 지금 | signal | 지금선 원형 머리 + 현재 시각 | 오늘 날짜 외 강조 |
| 기록 중 | signal, signal-tint | 녹화 점 아이콘 + "기록 중" + 경과 시간 | 일반 진행률 |
| 계획 | plan | 점선 윤곽 + "계획" 라벨(화면 읽기 "계획:") | |
| 실제 | ink | 채움 + "실제" 라벨(화면 읽기 "실제:") | |
| 성공·저장 완료 | success | 체크 아이콘 + "저장했어요" | 계획 달성률 |
| 주의 | warning | 삼각 아이콘 + 문구 | |
| 오류·위험 | danger | 원형 느낌표 아이콘 + 원인 문구 | 계획 미완료, 목표 미달 |
| 정보·시연 | info | 원형 i 아이콘 + 문구 | |
| 링크 | ink + 밑줄 | 밑줄 | signal |
| 선택 | surface-sunken + ink 막대 | 체크 아이콘 | signal |

### 2-7. 콘텐츠(카테고리) 색

사용자가 일정·할 일·메모에 붙이는 색이다. 서비스 색(ink·signal·상태)과 따로 쓴다. 작은 칩 표식과 타임라인 블록 왼쪽 4px 막대에만 쓰고 늘 이름과 함께 보인다. 넓은 면을 칠하지 않는다.

| 이름 | 라이트 | surface 대비 | 다크(추가 정의) | 다크 surface 대비 |
| --- | --- | --- | --- | --- |
| slate | #4A6274 | 6.38 | #8FA7BA | 6.91 |
| sage | #4F7A62 | 4.89 | #8DB89F | 7.81 |
| ochre | #8A6A3C | 4.99 | #C9A673 | 7.56 |
| rose | #9E5470 | 5.31 | #D696AE | 7.27 |
| violet | #62559A | 6.39 | #A99DDB | 7.02 |
| teal | #2F7672 | 5.31 | #7BBDB8 | 8.07 |

- 사용자가 예전에 직접 고른 hex 색은 그대로 보인다. 다크에서는 표시할 때만 밝기를 옮겨 3:1을 맞춘다(`colorTheme.mjs`의 계산 방식 재사용, 제안).
- 고대비에서는 칩 표식을 1px 검정 테두리 안에 둔다.
- violet은 사용자 콘텐츠 색이라 유지한다. 서비스 강조·배경·차트 기본 색에는 쓰지 않는다.

### 2-8. Plan과 Actual 표기

| 요소 | Plan(계획) | Actual(실제) | 기록 중 |
| --- | --- | --- | --- |
| 면 | 없음 또는 `--c-plan-fill` | `--c-ink` 채움 | `--c-signal-tint` |
| 선 | 1.5px dashed `--c-plan`(고대비 2px 검정) | 없음 | 왼쪽 2px `--c-signal` |
| 글자 | ink(채움 없을 때) | `--c-on-ink` | ink |
| 라벨 | "계획" | "실제" | 녹화 점 + "기록 중 00:42" |
| 화면 읽기 접두 | "계획: 09:00–10:30 기획 회의" | "실제: 09:10–10:20 기획 회의" | "기록 중: 기획 회의, 42분 경과" |
| 차이 표기 | | "계획보다 20분 적어요"(중립 muted 글자) | |

색이 하나도 구분되지 않는 흑백 인쇄에서도 점선·채움·라벨로 구분돼야 한다.

## 3. 타이포그래피

### 3-1. 글꼴

- `--font-sans: 'Pretendard Variable', 'Pretendard', -apple-system, BlinkMacSystemFont, system-ui, sans-serif`. 현재 값과 같다(확인한 사실, `tokens.css`).
- JetBrains Mono와 `--font-mono`를 없앤다(D5). 시각·수치는 Pretendard에 `font-variant-numeric: tabular-nums`를 켠다.
- 글꼴 파일은 외부 CDN `@import`(확인한 사실, `styles.css:1-2`) 대신 앱 번들에 넣는다(감사 4절 웹). Pretendard는 OFL이다. 동적 서브셋(woff2) 사용은 구현 단계에서 크기를 재고 정한다.

### 3-2. 글자 크기 단계

크기 사이 13px·15px 같은 중간값은 없다. 모든 크기는 rem으로 써서 글자 크기 설정과 iOS Dynamic Type 대응([플랫폼 가이드](PLATFORM_DESIGN_GUIDE.md))을 따른다.

| 토큰 | 크기/행간(px) | rem | 굵기 | 자간 | 용도 |
| --- | --- | --- | --- | --- | --- |
| `--t-display` | 40/44 | 2.5 | 700 | -0.02em | 오늘 화면 현재 시각, 큰 수치(tnum) |
| `--t-title-1` | 28/36 | 1.75 | 700 | -0.015em | 페이지 제목(iOS large title) |
| `--t-title-2` | 22/30 | 1.375 | 650 | -0.01em | 섹션 제목 |
| `--t-title-3` | 18/26 | 1.125 | 600 | 0 | 목록 그룹·시트 제목 |
| `--t-body` | 16/24 | 1 | 400 | 0 | 본문·입력 |
| `--t-body-strong` | 16/24 | 1 | 600 | 0 | 버튼·강조 |
| `--t-label` | 14/20 | 0.875 | 500 | 0 | 보조 버튼(36px)·탭·메타 |
| `--t-caption` | 12/16 | 0.75 | 500 | 0.01em | 눈금 숫자·배지. 최소 크기, 본문 금지 |

- 각 토큰은 `--t-<이름>-size`, `--t-<이름>-line`, `--t-<이름>-weight`, `--t-<이름>-track` 네 변수로 푼다. 컴포넌트는 묶음 클래스(`.t-title-2`)나 이 변수만 쓴다.
- compact 창에서 display는 32/36(2rem), title-1은 24/32(1.5rem)로 한 단계 낮춘다(추가 정의).
- 모바일 입력 글자는 16px 이상(iOS 확대 방지). 현재 보정(`typography.css:76-78`)을 토큰으로 흡수한다.

### 3-3. 탭형 숫자 규칙

| 쓰는 곳 | 쓰지 않는 곳 |
| --- | --- |
| 시각(09:30), 기간(1시간 20분), 경과 시간, 날짜 숫자, D-Day, 비율, 표의 숫자 열, 눈금 숫자, 배지 숫자 | 문장 속 숫자("3개의 할 일이 있어요"), 제목 속 연도 |

- 클래스 `.num`(= `font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1`)을 하나만 둔다. 현재 `.num-cell`(확인한 사실, `components.css`)을 흡수한다.
- 시각 구분자는 콜론(`09:30`), 기간 구분자는 en dash(`09:00–10:30`)로 통일한다.
- 큰 수치는 숫자와 단위를 다른 크기로 쓴다. 예: `1` (display) `시간` (label) `20` (display) `분` (label). 화면 읽기는 "1시간 20분"으로 한 번 읽게 `aria-label`을 붙인다.

### 3-4. 한국어 조판

- `word-break: keep-all; overflow-wrap: anywhere`를 body에 둔다(현재 규칙 유지, `components.css`).
- 본문 행간 1.5, 제목 1.27~1.36. 한글은 영문보다 행간이 넉넉해야 하므로 1.4 아래로 줄이지 않는다(display 제외, 숫자 전용).
- 긴 글(다이어리·메모 본문)의 한 줄 폭은 최대 `38em`(한글 약 38자)로 제한한다(추가 정의).
- 제목 끝에 마침표를 쓰지 않는다. 버튼은 "동사" 또는 "목적어 + 동사"("기록 시작", "할 일 추가").
- 제목 계층은 한 단계씩 내려간다(h1 → h2 → h3). 감사 H6의 h1 → h3 건너뛰기를 막는다.

## 4. 간격

### 4-1. 단계

4px 기반이고 **이름이 곧 px 값**이다.

| 토큰 | 값 | 주 용도 |
| --- | --- | --- |
| `--sp-0` | 0 | |
| `--sp-2` | 2px | 아이콘과 글자 미세 보정, 탭 사이 |
| `--sp-4` | 4px | 칩 안쪽, 배지 |
| `--sp-8` | 8px | 묶인 조작 사이 최소 간격(터치 타깃 사이 8px) |
| `--sp-12` | 12px | 행 안쪽 위아래, 라벨과 입력 사이 |
| `--sp-16` | 16px | compact 화면 여백, 목록 그룹 안쪽 |
| `--sp-20` | 20px | expanded 이상 목록 그룹 안쪽 |
| `--sp-24` | 24px | medium 화면 여백, compact 섹션 간격 |
| `--sp-32` | 32px | 섹션 간격, expanded 화면 여백 |
| `--sp-40` | 40px | large 화면 여백 |
| `--sp-48` | 48px | 큰 영역 구분 |
| `--sp-64` | 64px | 빈 상태 위아래 |

### 4-2. 이름 어긋남 해결

현재 코드는 `--space-sm`과 `--space-md`가 둘 다 8px이고, `--space-md`(8px)가 DESIGN.md의 `md`(16px)와 한 칸씩 어긋난다(확인한 사실, `tokens.css`, 감사 [6절](CURRENT_ARCHITECTURE.md#6-스타일토큰테마)). 새 이름은 값 자체라 어긋날 수 없다. `--sp-16`이 16px이 아니게 되는 재정의는 금지한다.

### 4-3. 밀도 설정

현재 `data-density='compact'|'roomy'`가 `--space-*` 값을 바꾼다(확인한 사실, `tokens.css`). 새 체계에서는 `--sp-N`을 바꾸지 않고, 의미 간격 토큰만 바꾼다(추가 정의).

| 의미 토큰 | 기본 | compact 밀도 | roomy 밀도 |
| --- | --- | --- | --- |
| `--gap-section` | `--sp-32`(compact 창 `--sp-24`) | `--sp-24` | `--sp-40` |
| `--pad-group` | `--sp-16`(expanded 이상 `--sp-20`) | `--sp-12` | `--sp-24` |
| `--row-pad-y` | `--sp-12` | `--sp-8` | `--sp-16` |
| `--page-margin` | 창 등급 값(5절) | 등급 값 − 8 | 등급 값 |

터치 기기(`pointer: coarse`)에서는 compact 밀도라도 조작 높이가 44px(Android 48dp) 아래로 내려가지 않는다.

### 4-4. 조작 높이

| 토큰 | 값 | 비고 |
| --- | --- | --- |
| `--hit-min` | 44px(web·iOS) / 48px(Android) | `data-platform="android"`에서 48. 추가 정의(ui-ux-pro-max 터치 기준) |
| `--control-h` | 44px | 버튼·입력 기본 |
| `--control-h-dense` | 36px | 데스크톱(`pointer: fine` + expanded 이상) 보조 버튼·탭만. 터치 기기에서 금지 |
| `--row-h` | 56px | 목록 한 줄 행(제목 + 메타 두 줄이면 72px) |
| `--tabbar-h` | 56px + safe-area | 하단 탭(iOS는 49pt 관례보다 높다. 라벨 12px 가독성 때문) |
| `--rail-w` | 72px | 내비게이션 레일 |
| `--sidebar-w` | 240px | large 사이드바(현재 248px) |
| `--topbar-h` | 56px(compact) / 64px(medium 이상) | |

## 5. 그리드와 창 크기 등급

### 5-1. 창 크기 등급

웹과 Android가 같은 경계를 쓴다(Material window size class와 같다). iOS도 같은 CSS를 쓰므로 iPad Split View 폭에 맞춰 자연히 등급이 바뀐다.

| 등급 | 폭 | 내비게이션 | 열 | 바깥 여백 | 열 간격 | 본문 최대 폭 |
| --- | --- | --- | --- | --- | --- | --- |
| compact | < 600 | 하단 탭 5 | 4 | 16 | 16 | 없음 |
| medium | 600–839 | 레일 72px(아이콘 + 라벨) | 8 | 24 | 16 | 없음 |
| expanded | 840–1199 | 레일 + 목록·상세 2분할 | 12 | 32 | 24 | 없음 |
| large | ≥ 1200 | 고정 사이드바 240px | 12 | 40 | 24 | 1200(사이드바 제외) |

- 미디어 쿼리 값은 `600`, `840`, `1200` 세 개만 쓴다. `min-width` 우선(모바일 먼저)으로 쓴다. 현재 9종(400·420·480·600·759·760·860·1000·1150, 감사 L3)을 모두 없앤다.
- CSS 변수는 미디어 쿼리에 못 쓰므로 세 값은 `design-system/layout.css` 한 파일에만 쓰고, 정적 검사(`tests/responsive-layout.test.mjs` 확장)가 다른 값을 막는다(제안).
- 1단계 요구사항 R-LAY-1은 DESIGN.md 목표(1200·960·760·600)를 제안했다. 이 문서는 Android와 같은 경계를 쓰려고 600·840·1200으로 바꿨다.
- 높이는 `100dvh`를 쓰되 iOS 14 대체를 먼저 둔다(D13): `height: calc(var(--vh, 1vh) * 100)`(JS가 `--vh`를 설정, 보조 `-webkit-fill-available`) 다음 `@supports (height: 100dvh)`로 덮는다([플랫폼 가이드 4-6절](PLATFORM_DESIGN_GUIDE.md#4-6-ios-14-유지에-따른-대체-구현-d13)). 하단 탭·시트·고정 버튼은 `env(safe-area-inset-*)`를 더한다.
- 본문 영역 기준으로 다단을 접는다. 레일·사이드바 폭을 뺀 폭이 기준이다(감사 L2). iOS 최소 버전을 14로 유지하므로(D13) 컨테이너 쿼리를 쓰지 않고, 창 크기 등급 미디어 쿼리(600·840·1200)로 접는다. 본문 폭 기준 경계는 레일(72)·사이드바(240)를 더한 뷰포트 경계로 환산한다([플랫폼 가이드](PLATFORM_DESIGN_GUIDE.md)).
- 가로 모드 compact 폰(높이 < 480)은 하단 탭을 유지하되 상단 앱 바를 48px로 줄인다(추가 정의).

### 5-2. 시간축 격자

타임라인은 이 제품의 중심 격자다.

| 요소 | 규칙 |
| --- | --- |
| 1시간 높이 | 기본 64px(15분 = 16px). 확대 단계 48·64·96px. 사용자가 핀치·Ctrl+휠·버튼으로 바꾼다 |
| 눈금 | 15분·45분 짧은 눈금 4px, 30분 6px, 정시 10px + 시각 숫자(caption, tnum, muted) |
| 눈금 선 | 1px `--c-line`. 정시 가로선만 본문 폭 전체로 긋고 15분 선은 눈금 막대 안에만 |
| 시각 열 폭 | 48px(compact) / 56px(medium 이상). 숫자 오른쪽 정렬 |
| 열 배치 | compact: Plan과 Actual을 한 열에 겹쳐 그림(점선 윤곽 위에 채움). medium 이상: Plan 열과 Actual 열 나란히 |
| 최소 블록 | 15분(16px). 30분 미만 블록은 제목을 블록 밖 오른쪽 여백에 한 줄로 쓰고 블록은 막대만 둔다(감사 L6 해결) |
| 스냅 | 만들기·옮기기는 15분에 맞춘다. 키보드는 ↑↓ 15분, Shift+↑↓ 1시간 |
| 지금선 | 2px signal 가로선 + 왼쪽 원형 머리 8px + 현재 시각 caption. Actual 채움 위에서는 1px canvas 띠(2-5절) |
| 보이는 범위 | 기본 06:00–24:00. 하루 시작 시각 설정(현재 `DayBoundarySettings`)을 따른다 |

## 6. 모서리

| 토큰 | 값 | 쓰는 곳 |
| --- | --- | --- |
| `--r-4` | 4px | 칩·배지·눈금 라벨·타임라인 블록 |
| `--r-6` | 6px | 버튼·입력·세그먼트·탭 |
| `--r-10` | 10px | 목록 그룹·카드·팝오버·메뉴 |
| `--r-16` | 16px | 시트 위 모서리·모달 |
| `--r-full` | 9999px | 아바타·스위치·지금선 머리 |

이 다섯 값 밖의 모서리를 쓰지 않는다. 현재는 4·8·10·14·18·9999 여섯 단계와 임의 px 31건이다(확인한 사실, `tokens.css`, 감사). 둥근 pill 버튼은 쓰지 않는다(현재 `.modal-secondary`의 `--radius-full`, `Modal.vue`).

## 7. 그림자와 높이

| 단계 | 쓰는 곳 | 라이트 | 다크 |
| --- | --- | --- | --- |
| 0 평면 | 캔버스, 목록 그룹, 카드 | 그림자 없음, 1px `--c-line` | 같음 |
| 1 고정 바 | 상단 앱 바, 하단 탭 | 그림자 없음, 1px `--c-line`(스크롤 시에만 보임) | 같음 |
| 2 떠 있음 | 팝오버·메뉴·드롭다운·툴팁 | `--shadow-overlay: 0 8px 24px rgba(17,18,17,.12)` | 그림자 없음, `--c-surface-raised` + 1px `--c-line-strong` |
| 3 막 위 | 모달·바텀 시트·사이드 시트 | `--shadow-modal: 0 16px 48px rgba(17,18,17,.18)` + `--c-scrim` | `--c-surface-raised` + `--c-scrim` |
| 4 알림 | 토스트·스낵바 | `--shadow-overlay` | `--c-surface-raised` + 1px `--c-line-strong` |

쌓임 순서(추가 정의): `--z-sticky: 10`, `--z-nav: 20`, `--z-popover: 30`, `--z-sheet: 40`, `--z-modal: 50`, `--z-toast: 60`. 현재 화면별 `z-index` 숫자를 이 여섯 값으로 바꾼다.

## 8. 선·포커스·선택

| 항목 | 규칙 |
| --- | --- |
| 장식선 | 1px `--c-line`. 목록 행 사이, 영역 구분 |
| 조작 경계 | 1px `--c-line-strong`. 입력·체크박스·보조 버튼 |
| Plan 선 | 1.5px dashed `--c-plan`. 정확한 4/3 점선은 SVG `stroke-dasharray: 4 3`로 그리는 타임라인에서만 보장하고, 그 밖의 Plan 표식은 `border-style: dashed`를 쓴다. 1배율 화면에서 1.5px는 1px로 반올림될 수 있다(확인 불가) |
| 포커스 | `outline: 2px solid var(--c-ink); outline-offset: 2px`. 고대비 3px. 키보드 포커스(`:focus-visible`)에서만 보인다. 고정 바 아래에 가려지지 않게 `scroll-margin`을 둔다 |
| 선택 | `--c-surface-sunken` 배경 + 2px ink 막대(세로 목록은 왼쪽, 가로 탭은 아래) + 체크 아이콘(다중 선택) 또는 굵기 600(단일 선택). `aria-selected`·`aria-current`·`aria-checked` 중 맞는 것을 쓴다 |
| hover | `color-mix(in srgb, var(--c-ink) 6%, transparent)` 덧칠(추가 정의). 위치 이동·확대·그림자 없음 |
| pressed | ink 10% 덧칠(추가 정의). 80~150ms 안에 반응. 크기·위치를 바꾸지 않는다 |
| 비활성 | `--c-disabled-fg` 글자 + `--c-disabled-bg` 채움 + 경계 `--c-line`. 투명도를 쓰지 않는다. 이유를 옆에 글자로 적는다 |

## 9. 아이콘

### 9-1. 원칙

- 자체 SVG 경로 세트(`frontend/src/components/icons/AppIcon.vue` + `iconPaths.mjs`, 확인한 사실)를 유지하고 다시 그린다. 새 아이콘 라이브러리 의존성은 추가하지 않는다.
- 24 격자, 선 1.5px(현재 1.75px, 확인한 사실 `AppIcon.vue`), 둥근 끝·둥근 이음. 크기 토큰 `--icon-16`(문장 안), `--icon-20`(기본), `--icon-24`(하단 탭·레일).
- 같은 단계에서 선 아이콘과 채운 아이콘을 섞지 않는다. 채운 모양은 "켜짐" 상태(고정·즐겨찾기, 선택된 하단 탭)에만 쓴다.
- 아이콘 옆에 글자가 있으면 아이콘은 `aria-hidden`. 아이콘만 있는 버튼은 44×44(Android 48) 터치 영역 + 접근 이름 필수.
- 글자 대체(`×`, `‹`, `⌕`)와 이모지 폴백을 없앤다. `AppIcon`의 `fallback` 속성과 `.app-icon-text`를 지운다(확인한 사실: 현재 이름이 없으면 fallback 글자를 그림).

### 9-2. 필요한 아이콘

`iconPaths.mjs`에 이미 있는 이름(확인한 사실)은 다시 그리고, 없는 것은 새로 그린다.

| 용도 | 이름 | 현재 | 비고 |
| --- | --- | --- | --- |
| 오늘 | `today` | 없음(`home` 있음) | 새로 그림: 원 안의 눈금 3개와 지금선. 브랜드 모티프 |
| 플래너 | `calendar` | 있음 | 다시 그림 |
| 기록 | `list` | 있음 | 체크 줄 형태로 다시 그림 |
| 돌아보기 | `bars` | 있음 | Plan 점선 막대 + Actual 채움 막대 한 쌍 |
| 더보기 | `more` | 없음(`grid`, `menu` 있음) | 새로 그림: 가로 점 세 개. iOS·Android 모두 같은 모양 |
| 기록 시작 | `record` | 없음 | 채운 원. 유일하게 채움 기본 |
| 기록 정지 | `stop` | 없음 | 채운 둥근 사각형 |
| 만들기 | `plus` | 있음 | |
| 검색 | `search` | 있음 | |
| 알림 | `bell` | 있음 | 안 읽음은 아이콘 밖 숫자 배지 |
| 닫기 | `close` | 있음 | |
| 뒤로(iOS) | `chevronLeft` | 있음 | |
| 뒤로(Android·웹) | `arrowLeft` | 없음 | 새로 그림 |
| 펼치기·이동 | `chevronDown`, `chevronRight` | 있음 | |
| 더 많은 행동 | `moreVertical` | 없음 | Android·웹 행 메뉴. iOS는 `more` |
| 편집 | `pen` | 있음 | |
| 삭제 | `trash` | 있음 | |
| 완료 | `check` | 있음 | |
| 시간 | `clock` | 있음 | |
| 반복 | `repeat` | 있음 | |
| 필터 | `sliders` | 있음 | |
| 정렬 | `sort` | 없음 | 새로 그림 |
| 설정 | `settings` | 없음 | 새로 그림(톱니). 현재 `sliders` 겸용을 분리 |
| 계정 | `user` | 있음 | |
| 태그 | `tag` | 있음 | |
| 메모 | `note` | 있음 | |
| 다이어리 | `book` | 있음 | |
| 루틴 | `repeat` 변형 `routine` | 없음 | 새로 그림: 반복 화살표 + 체크 |
| 공유 | `share` | 있음 | |
| 외부 링크 | `external` | 있음 | |
| 도움말 | `help` | 있음 | |
| 정보·시연 | `info` | 없음 | 새로 그림 |
| 주의 | `warning` | 없음 | 새로 그림(삼각) |
| 오류 | `error` | 없음 | 새로 그림(원 + 느낌표) |
| 성공 | `check` 변형 `success` | 없음 | 새로 그림(원 + 체크) |
| 오프라인·로컬 저장 | `cloudOff`, `device` | 없음(`sync` 있음) | 새로 그림 |
| 끌기 손잡이 | `grip` | 없음 | 새로 그림. 끌기에는 늘 버튼 대체 경로를 둔다 |
| 휴지통 | `archive` | 있음 | |

남은 기존 아이콘(`trophy`, `medal`, `sparkle`, `droplet` 등)은 더보기 아래 화면에서 쓰는지 확인한 뒤 정리한다(구현 단계, 확인 불가).

## 10. 모션

### 10-1. 시간과 곡선

| 토큰 | 값 | 쓰는 곳 |
| --- | --- | --- |
| `--dur-micro` | 120ms | hover·pressed·체크 |
| `--dur-state` | 200ms | 탭 전환 cross-fade, 펼침, 색 정착 |
| `--dur-enter` | 280ms | 시트·모달·토스트 진입 |
| `--dur-exit` | 196ms | 퇴장(= enter × 0.7) |
| `--ease-standard` | cubic-bezier(.2,0,0,1) | 진입·상태 변화. 현재 값과 같다 |
| `--ease-exit` | cubic-bezier(.4,0,1,1) | 퇴장 |

현재 `--motion-fast` 0.16s, `--motion-base` 0.22s(확인한 사실)를 대체한다.

### 10-2. 시그니처 모션 3개

| # | 이름 | 동작 | 줄인 모션 |
| --- | --- | --- | --- |
| 1 | 기록이 자라남 | "기록 시작"을 누르면 signal-tint 행이 지금선 위치에서 아래로 `--dur-enter` 동안 자란다(`transform: scaleY`, 기준점 위) | 즉시 나타남 |
| 2 | 지금선 맥동 | 기록 중에는 지금선 머리가 투명도 1 → .4 → 1로 2초에 한 번 맥동한다. **기록 시작 직후와 화면에 돌아왔을 때 2회만** 뛰고 멈춘다 | 맥동 없음 |
| 3 | 실제로 정착 | 기록을 멈추면 signal-tint 블록이 `--dur-state` 동안 ink 채움으로 바뀐다. 신호 → 기록이 된 순간을 보여 준다 | 즉시 색 변경 |

맥동을 2회로 제한한 이유: 설계 핵심 값은 "기록 중 지금선 맥동(2s)"만 정했다. 계속 깜빡이면 WCAG 2.2.2(5초 넘게 움직이는 콘텐츠는 멈출 수단 필요)에 걸리고 한 화면 신호 면 하나 원칙에도 시선을 계속 뺏는다. 기록 중 상태는 "기록 중" 글자와 경과 시간이 계속 알린다. 경과 시간 숫자는 기록 바에서만 초 단위로 바뀌고 다른 곳은 분 단위다.

### 10-3. 그 밖의 규칙

- 화면 하나에 움직이는 요소는 한두 개만. 스크롤에 따라 나타나는 효과, 시차 스크롤, 카드 들림 hover를 쓰지 않는다.
- 탭·세그먼트 전환은 내용 cross-fade(`--dur-state`)만. 슬라이드하지 않는다.
- `prefers-reduced-motion: reduce`와 앱 설정 `data-reduce-motion='on'`(확인한 사실, `styles.css:579`) 둘 다에서 이동·크기 변화를 없애고 투명도만 쓰거나 즉시 바꾼다.
- 스켈레톤 반짝임(shimmer)을 쓰지 않는다. 로딩 자리는 정적 `--c-surface-sunken` 막대다.

## 11. 데이터 시각화

- 기본은 흑백이다. Plan = 점선 윤곽 막대, Actual = ink 채움 막대, 둘을 같은 축에 겹친다.
- 카테고리 색은 사용자가 카테고리별 보기를 골랐을 때만 쓰고, 막대 옆에 이름을 직접 쓴다(범례 상자보다 직접 라벨).
- 신호색은 차트에서 "오늘" 한 칸의 눈금 표식에만 쓴다.
- 축 숫자는 caption + tnum + muted. 격자선은 정시·정수만 1px `--c-line`.
- 계획보다 적은 값은 빨강이 아니라 중립 글자로 차이를 쓴다("−40분"이 아니라 "계획보다 40분 적어요").
- 모든 차트는 같은 데이터를 표 또는 목록으로 볼 수 있는 대체 보기를 둔다(감사 A4). 차트 요소에는 `role="img"`와 요약 `aria-label`("이번 주 실제 12시간, 계획 15시간")을 준다.
- 시연·예시 데이터 차트는 차트 영역 위에 정보 배너("예시 데이터예요. 실제 기록이 아니에요")를 두고, 실제 차트와 같은 묶음에 섞지 않는다(감사 3-11절).
- "갓생 점수"는 공식이 둘이던 지표(감사 H3)다. 통계 식(루틴 40 + 할 일 35 + 집중 25)으로 통일하기로 했다(D16, 사용자 결정 2026-12-18). 오늘 화면과 돌아보기가 같은 식과 같은 이름을 쓴다. 구현은 [개편 계획](REDESIGN_PLAN.md) 5단계.

## 12. 테마 모드와 이관

### 12-1. 남는 모드

| 모드 | 저장 키 값 | 화면 이름 | `data-theme` |
| --- | --- | --- | --- |
| 라이트 | `light` | 라이트 | `light` |
| 다크 | `dark` | 다크 | `dark` |
| 고대비 | `contrast` | 고대비 | `contrast` |
| 파스텔 | `pastel` | 파스텔 | `pastel` |

- 강조색 선택(포레스트·잉크·플럼·클레이·모스·사용자 지정)과 세피아를 없앤다(D4). 저장 키 값 `contrast`는 그대로 둬 이관을 줄인다.
- "시스템 설정 따르기"(`followSystem`, 확인한 사실 `store/theme.js`)는 유지한다. 시스템이 어두우면 다크, 아니면 라이트. 시스템이 `prefers-contrast: more`면 고대비를 제안하는 안내를 한 번 보인다(자동 전환하지 않음, 제안). 2026-12-19에 구현했다: 닫음은 이 브라우저 저장소에 남기고 계정 값은 바꾸지 않는다(규칙 전문은 DESIGN.md Theme modes).
- 색 계산은 더 이상 실행 중에 하지 않는다. 네 모드 값은 CSS `:root[data-theme=…]` 블록에 고정하고, `applyTheme()`의 인라인 `setProperty` 주입(확인한 사실)을 `data-theme` 속성 변경 하나로 줄인다. `tokens.css`와 `store/theme.js`의 값 중복(감사)이 사라진다.

### 12-2. 기존 저장값 읽기 규칙

백엔드 변경 없이 클라이언트가 읽을 때 바꾼다.

| 저장 위치 | 현재 모양(확인한 사실) | 읽기 규칙(제안) |
| --- | --- | --- |
| `localStorage('timeflow.theme.v1')` | `{ theme, accent, customAccent, followSystem }` | `theme`: `light`→`light`, `dark`→`dark`, `sepia`→`light`, `contrast`→`contrast`, `pastel`→`pastel`, 그 밖→`light`. `accent`·`customAccent`는 무시. `followSystem` 유지 |
| 계정 `GET /api/settings/appearance`의 `value.theme` | 같은 모양. `features/settings/themeAccount.mjs`의 `cleanTheme()`가 알 수 없는 `accent`면 `null`을 돌려 덮어쓰기를 건너뜀 | 같은 대응표를 쓴다. `cleanTheme()`이 `accent`를 검사하지 않게 바꾼다 |
| 다음 저장 | 계정 구역의 다른 값을 보존하며 `theme` 객체를 덮어씀 | `{ theme, followSystem }`만 쓴다. `accent`를 빼면 옛 클라이언트의 `cleanTheme()`이 `null`을 돌려 옛 앱은 자기 로컬 값을 유지한다(서로 깨지지 않음) |

- 세피아·사용자 지정 색을 쓰던 사용자에게는 첫 실행 때 설정 화면 안 정보 배너로 한 번 알린다: "화면 테마가 라이트·다크·고대비·파스텔 네 가지로 바뀌었어요. 세피아는 라이트로 옮겼어요."
- 이 규칙의 테스트는 `tests/design-tokens.test.mjs`와 새 이관 단위 검사로 둔다(구현 단계).

## 13. 화면별 시각 우선순위

D2 정보구조의 1차 목적지 5개 기준이다. 세부 구조는 [정보구조](INFORMATION_ARCHITECTURE.md)를 따른다.

| 화면 | 1순위 | 2순위 | 3순위 | 신호색 면 |
| --- | --- | --- | --- | --- |
| 오늘 | 계획 vs 실제 타임라인과 지금선, 그 위 현재 시각(display, tnum) | "지금부터 기록" 버튼(기록 중이면 기록 바) | 오늘 할 일·루틴 체크 목록 | 기록 버튼 또는 기록 바 하나 |
| 플래너 | 계획표 탭의 주(기본)·월·연 기간 격자 | 고른 날의 일정 목록과 "일정 추가" | 상단 탭(계획표·캘린더·일정·D-Day, [정보구조 2-6절](INFORMATION_ARCHITECTURE.md#2-6-local-navigation-목적지별)) | 오늘 칸 눈금 표식 |
| 기록 | 세그먼트(할 일·루틴·메모·다이어리)로 고른 목록 | 목록 위 "추가" 행동 | 필터·정렬 | 없음 |
| 돌아보기 | 이번 주 실제 시간 합계와 계획 대비(display 숫자 한 쌍) | 요일별 Plan·Actual 막대 | 카테고리별 분포 | 오늘 칸 눈금 표식 |
| 더보기 | 묶음별 목록(커리어·업무·소셜·태그·휴지통) | 계정 행(아바타·이름·저장 위치) | 환경설정·도움말 | 없음 |

오늘 화면에서 "새 글 작성" 주 버튼, 유형 배너, 위젯 13종이 경쟁하던 문제(감사 H1)를 이 순서로 정리한다. 전역 만들기(+)는 헤더 아이콘 버튼이라 오늘 화면의 주 행동과 겨루지 않는다.

## 14. 화면별 여백과 비율

| 화면 | compact | medium | expanded | large |
| --- | --- | --- | --- | --- |
| 오늘 | 한 열. 현재 시각 + 기록 버튼(첫 화면 위 30%) → 타임라인(지금선이 첫 화면 가운데 오게 자동 스크롤) → 할 일 | 한 열, 타임라인 Plan·Actual 두 열 | 타임라인 7열 : 할 일·루틴 5열 | 타임라인 8열 : 할 일·루틴·빠른 메모 4열 |
| 플래너 | 주 보기는 하루씩 가로 넘김, 월 보기는 점 표식 + 아래 목록 | 주 7열 격자 | 주 격자 8열 : 고른 날 상세 4열 | 같은 비율, 최대 1200 |
| 기록 | 목록 → 상세는 새 화면 | 목록 → 상세는 새 화면 | 목록 5열 : 상세 7열 | 목록 4열 : 상세 8열 |
| 돌아보기 | 수치 한 쌍 → 막대 → 분포 세로 쌓기 | 같음 | 수치·막대 8열 : 분포 4열 | 같음 |
| 더보기 | 목록 그룹, 화면 여백 16 | 목록 최대 폭 640 가운데 | 목록 4열 : 고른 항목 8열 | 같음 |
| 환경설정 | 4묶음 목록 → 구역 화면 | 같음 | 묶음 목록 4열 : 구역 8열 | 같음 |

- 섹션 사이 `--gap-section`, 목록 그룹 안쪽 `--pad-group`, 화면 바깥 여백은 5-1절 값이다.
- 첫 화면에 배너는 하나만 쌓는다. 여러 개면 가장 중요한 것 하나와 "알림 2개 더" 링크로 줄인다(감사 M5).

## 15. 토큰 대응표

현재 값은 `frontend/src/design-system/tokens.css`와 `store/theme.js`에서 읽은 사실이다. **이름이 비슷해도 뜻이 다른 것**에 주의한다. 특히 옛 `--color-surface`(사이드바 바탕)는 새 `--c-surface-sunken`이고, 옛 `--color-card`(흰 카드)가 새 `--c-surface`다.

### 15-1. 색

| 기존 토큰(라이트 값) | 새 토큰 | 처리 |
| --- | --- | --- |
| `--color-canvas` #faf9f6 | `--c-canvas` #F7F7F6 | 이름 변경 |
| `--color-surface` #f3f0e9 | `--c-surface-sunken` #EFEFED | **뜻 주의**, 이름 변경 |
| `--color-card` #ffffff | `--c-surface` #FFFFFF | **뜻 주의**, 이름 변경 |
| `--color-foreground` #242721 | `--c-ink` | 이름 변경 |
| `--color-body` #41463f | `--c-ink-2` | 이름 변경 |
| `--color-muted` #62675f | `--c-muted` | 이름 변경 |
| `--color-hairline` #e1ddd4 | `--c-line` | 이름 변경 |
| `--color-divider` | `--c-line` | 별칭 제거 |
| `--color-control-border` #767b72 | `--c-line-strong` | 이름 변경 |
| `--color-text-disabled` | `--c-disabled-fg` | 이름 변경, 투명도와 같이 쓰지 않음 |
| `--color-accent` #2f5d46 | `--c-ink`(주 버튼·링크·포커스·선택) 또는 `--c-signal`(기록) | **둘로 나눔**. 쓰는 곳마다 판단 |
| `--color-accent-hover` | `--c-signal-hover` 또는 hover 덧칠 | 나눔 |
| `--color-accent-soft` | `--c-surface-sunken`(선택) | 제거 |
| `--color-on-accent`, `--color-on-primary` | `--c-on-ink`, `--c-on-signal` | 나눔 |
| `--color-data` #4e7963 | `--c-ink`(Actual 채움) | 제거 |
| `--color-on-data` | `--c-on-ink` | 제거 |
| `--color-content-sage·slate·ochre·rose` | `--c-cat-sage·slate·ochre·rose` | 이름 변경, 값 일부 변경 |
| `--color-content-steel` #5c7891 | 없음 | 제거. 이 색을 고른 기존 항목은 hex 그대로 보임 |
| (없음) | `--c-cat-violet`, `--c-cat-teal` | 새로 추가 |
| `--color-status-success·warning·danger·info` | `--c-success·warning·danger·info` | 이름 변경, 값 변경 |
| (없음) | `--c-plan`, `--c-plan-fill`, `--c-signal`, `--c-signal-tint`, `--c-scrim`, `--c-surface-raised`, `--c-disabled-bg` | 새로 추가 |
| `store/theme.js`의 `ACCENTS`, `CUSTOM_ACCENT`, 세피아 `THEMES.sepia` | 없음 | 제거(D4) |

### 15-2. 글자·간격·모서리·그림자·모션·치수

| 기존 토큰(값) | 새 토큰 | 처리 |
| --- | --- | --- |
| `--font-sans` | `--font-sans` | 유지 |
| `--font-mono` (JetBrains Mono) | `.num`(tabular-nums) | 제거(D5) |
| `--type-display-size` 30px | `--t-title-1` 28px | 변경 |
| `--type-title-lg-size` 22px | `--t-title-2` | 이름 변경 |
| `--type-title-md-size` 18px | `--t-title-3` | 이름 변경 |
| `--type-body-size` 15px | `--t-body` 16px | 변경 |
| `--type-body-sm-size` 14px | `--t-label` | 이름 변경 |
| `--type-control-size` 14px | `--t-body-strong` 16px(44px 버튼) / `--t-label` 14px(36px 버튼) | 나눔 |
| `--type-caption-size` 12px | `--t-caption` | 이름 변경 |
| `--type-time-size` 13px | 없음(`--t-caption`·`--t-label` + `.num`) | 제거 |
| `--type-*-weight·leading·tracking` | `--t-<이름>-weight·line·track` | 이름 변경 |
| (없음) | `--t-display` 40px | 새로 추가 |
| `--space-xs` 4 | `--sp-4` | 이름 변경 |
| `--space-sm` 8, `--space-md` 8 | `--sp-8` | 둘을 하나로 |
| `--space-lg` 12 | `--sp-12` | 이름 변경 |
| `--space-xl` 16 | `--sp-16` | 이름 변경 |
| `--space-xxl` 24 | `--sp-24` | 이름 변경 |
| `--space-block` 32 | `--sp-32` | 이름 변경 |
| `--space-gutter` 48 | `--sp-48` | 이름 변경 |
| `--space-section` 64 | `--sp-64` | 이름 변경 |
| `data-density` 덮어쓰기 블록 | `--gap-section`, `--pad-group`, `--row-pad-y`, `--page-margin` | 의미 토큰만 바꿈(4-3절) |
| `--page-padding-x` 40/24/16 | `--page-margin` 40/32/24/16 | 등급 4개로 |
| `--page-padding-y` | `--gap-section` | 통합 |
| `--content-max` 1240 | `--content-max` 1200 | 값 변경 |
| `--sidebar-width` 248 | `--sidebar-w` 240 | 값 변경 |
| `--nav-item-height` 36 | `--hit-min` | 44/48로 |
| `--radius-xs` 4 | `--r-4` | 이름 변경 |
| `--radius-sm` 8, `--radius-control` 8 | `--r-6` | 값 변경 |
| `--radius-md` 10 | `--r-6`(버튼·입력) | 값 변경 |
| `--radius-lg` 14 | `--r-10` | 값 변경 |
| `--radius-xl` 18 | `--r-16` | 값 변경 |
| `--radius-full` | `--r-full` | 이름 변경 |
| `--shadow-card`, `--shadow-raised` (none) | 없음 | 제거 |
| `--shadow-popover` | `--shadow-overlay` | 이름·값 변경 |
| `--shadow-overlay` 0 24px 70px | `--shadow-modal` | 이름·값 변경 |
| `--control-height` 42 | `--control-h` 44 | 값 변경 |
| `--input-height` 44 | `--control-h` | 통합 |
| `--icon-button-size` 40 | `--hit-min` | 값 변경 |
| `--tab-height` 36 | `--control-h-dense`(데스크톱만) / `--hit-min` | 나눔 |
| `--row-height` 48 | `--row-h` 56 | 값 변경 |
| `--control-padding-x·y`, `--input-padding` | `--sp-16`, `--sp-12` | 원시 토큰 사용 |
| `--motion-fast` 0.16s | `--dur-micro` 120ms | 값 변경 |
| `--motion-base` 0.22s | `--dur-state` 200ms | 값 변경 |
| `--ease-standard` | `--ease-standard` | 유지 |
| `--focus-ring-width` 2, `--focus-ring-offset` 2 | `--focus-w`, `--focus-offset` | 이름 변경 |
| `--opacity-disabled` 0.5 | `--c-disabled-fg`, `--c-disabled-bg` | 제거(감사 B7) |

### 15-3. 옮기는 방법

- 한 번에 전부 바꾸지 않는다. 새 `--c-*`·`--sp-*` 토큰을 먼저 정의하고, 옛 이름을 새 이름의 별칭으로 남긴 뒤 화면을 옮기면서 별칭을 지운다. 순서는 [개편 계획](REDESIGN_PLAN.md)이 정한다.
- `--color-accent`처럼 둘로 나뉘는 토큰은 별칭을 `--c-ink`로 두고, 기록 버튼(`.record`, 확인한 사실 `styles.css:99`, `:857`)만 먼저 `--c-signal`로 바꾼다.
- 대응표는 `tests/design-tokens.test.mjs`의 MAP 표(확인한 사실)를 새로 써서 검사한다.

## 16. 기존 vs 변경

| 항목 | 기존(Forest 체계, 확인한 사실) | 변경(정밀한 계기판, 제안) |
| --- | --- | --- |
| 인상 | 따뜻한 종이색 바탕 + 숲 녹색 강조 | 흑연 무채색 + 신호색 하나 |
| 테마 | 표면 4(라이트·다크·세피아·고대비) × 강조 5 + 사용자 지정 hex, 실행 중 색 계산 | 모드 3(라이트·다크·고대비), 값 고정 |
| 주 버튼 | 강조색 채움, 42px, 10px 모서리 | 잉크 채움, 44px, 6px 모서리 |
| 기록 버튼 | 보조 버튼 모양, 강조색 글자(감사 H4) | 신호색 채움, 오늘 화면의 유일한 주 행동 |
| Actual | `--color-data` 녹색 채움 | 잉크 채움 |
| Plan | 점선(일부 화면) | 회색 1.5px 점선 윤곽 + 라벨, 전 화면 같은 규칙 |
| 숫자 | JetBrains Mono 13px | Pretendard tabular-nums, display 40px까지 |
| 본문 | 15px | 16px |
| 간격 이름 | `--space-sm`=`--space-md`=8px, DESIGN과 한 칸 어긋남 | `--sp-N` = N px |
| 모서리 | 6단계 + 임의 31건 | 5단계 |
| 브레이크포인트 | 9종, 최대폭 우선 | 3개(600·840·1200), 최소폭 우선 |
| 내비게이션 | LNB 48항목, 모바일 햄버거 | 하단 탭·레일·사이드바(5 목적지) |
| 아이콘 | 선 1.75px + 글자·이모지 폴백 | 선 1.5px 한 벌, 폴백 없음 |
| 비활성 | 투명도 .5(약 2.1:1) | 정해진 비활성 색(5.52:1) |
| 모션 | 160·220ms | 120·200·280·196ms + 시그니처 3개 |
| 그림자 | 팝오버·오버레이 2단계 | 같은 2단계, 다크는 표면 단계로 대체 |

유지하는 것: 의미 토큰 방식, `word-break: keep-all`, 포커스 2px + 오프셋 2px, 카드에 그림자 없음, `prefers-reduced-motion`과 앱 동작 감소 설정, 표 목록의 좁은 화면 쌓기, `sr-only` 접두.

## 17. 사용한 도구와 바뀐 점

| 도구 | 실제로 한 일 | 이 문서에서 바뀐 점 |
| --- | --- | --- |
| taste-skill `design-taste-frontend` | 스킬을 불러 규칙을 읽었다. 이 스킬은 마케팅 웹페이지 제작 도구(사진·히어로·스크롤 장면·`gate.mjs`)라 앱 화면 설계에는 대부분 맞지 않는다. 스크립트는 실행하지 않았다 | 채택: 버튼·카드·링크 모양 한 벌, 좌우 가장자리 정렬, 제목 단계 건너뛰기 금지, 44px 터치, 스크롤 연동 효과 금지, "5초 넘게 움직이면 멈춤 수단"(→ 지금선 맥동 2회 제한, 10-2절). 거부: hover 시 카드 2px 들림·사진 확대(브랜드 P4와 충돌), 실사진·풀컬러 아이콘(앱 UI에 해당 없음). "보라색 금지"는 서비스 강조색에만 적용하고 사용자 콘텐츠 색 violet은 유지 |
| ui-ux-pro-max | `scripts/search.py`로 `--domain ux` 검색 9회("bottom sheet modal focus", "touch target size spacing", "tabular numbers timer", "confirm dialog destructive", "skeleton loading empty state", "unread indicator color only", "reduced motion animation duration", "dynamic type font scaling", "predictive back gesture navigation"), `references/pro-rules.md`의 출시 전 점검표를 읽었다 | 터치 최소를 iOS 44pt·Android 48dp로 나눔(`--hit-min`), 터치 타깃 사이 8px, 오류는 사라지는 토스트가 아니라 그 자리 고정 표시, 다크 대비 따로 계산, pressed가 크기·위치를 바꾸지 않음, 선 굵기 한 값(1.5px), 아이콘 크기 토큰, 스크림 따로 정의 |
| WCAG 대비 계산 | `colorTheme.mjs`의 `contrast()`와 같은 공식으로 82쌍 + 인접 그래픽 쌍 계산 | 2-5절의 FAIL 1건 조치, 변경 1건(다크 danger, 반영됨) |

## 18. 확인 불가와 남은 결정

| 항목 | 상태 |
| --- | --- |
| 실제 렌더에서 1.5px 점선, Pretendard tnum 폭, 다크 대비 체감 | 확인 불가(구현 후 1440·1024·768·390·320px와 실기기에서 확인) |
| 강제 색 모드에서 Plan·Actual 구분 | 확인 불가 |
| 다크 danger #FFB3C6 | 닫힘. 설계 핵심 값 변경으로 반영됨(2-3절·2-5절) |
| 지금선 맥동 2회 제한 | 닫힘. 설계 핵심 값 변경으로 반영됨(10-2절). 최소 터치 영역 44/48(`--hit-min`)도 같다 |
| 갓생 점수 공식 | 닫힘. 통계 식(루틴 40 + 할 일 35 + 집중 25)으로 통일(D16, 사용자 결정 2026-12-18) |
| Pretendard 번들 방식(전체·동적 서브셋)과 용량 | 구현 단계에서 측정 |
| iOS 최소 버전 | 닫힘. 14 유지(D13, 사용자 결정 2026-12-18). 컨테이너 쿼리 대신 미디어 쿼리, `100dvh` 대신 `--vh` 대체([플랫폼 가이드](PLATFORM_DESIGN_GUIDE.md)). 대체의 실제 동작은 기기 확인 전까지 확인 불가 |
