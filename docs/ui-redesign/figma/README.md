# Timebar Diary 재설계 시안 · Figma 적용 도구

상태: **2단계 설계 제안, 채택 전.** 이 폴더의 색·글꼴·화면은 [DESIGN_SYSTEM.md](../DESIGN_SYSTEM.md)·[COMPONENT_SPECIFICATION.md](../COMPONENT_SPECIFICATION.md)·[INFORMATION_ARCHITECTURE.md](../INFORMATION_ARCHITECTURE.md)의 제안을 Figma에 옮긴 것이다. 루트 `DESIGN.md`(포레스트 기본, 표면×강조색, JetBrains Mono)와 다르며, 채택 전에는 제품 계약이 아니다. 예시 데이터는 시안용이고 서버 저장·실연동을 나타내지 않는다.

Figma MCP 호출 한도와 관계없이, 사용자가 Figma 데스크톱에서 개발용 플러그인을 직접 실행해 시안을 만든다. 플러그인은 네트워크를 쓰지 않는다(`networkAccess: none`).

## 파일

| 파일 | 내용 |
|---|---|
| `redesign-tokens.json` | 토큰 원본. W3C DTCG 형식(`$value`·`$type`)에 Tokens Studio 세트 구성(`$metadata.tokenSetOrder`, `$themes`). 세트: light·dark·high-contrast(색·카테고리·선 두께), dimension, typography, shadow, motion, state, grid |
| `redesign-screens.json` | 화면 명세. 기존 `docs/design/figma/timebar-screens.json`과 같은 형식에 확장을 더했다. 확장 목록은 파일 맨 위 `$description`에 있다 |
| `plugin/manifest.json` | Figma 개발용 플러그인 선언 |
| `plugin/code.js` | 렌더러. 두 JSON이 파일 안에 들어 있다(`@generated-data` 사이 구간) |
| `generate.mjs` | 두 JSON을 `plugin/code.js`에 다시 넣는 스크립트 |

## 적용 순서

1. Figma **데스크톱 앱**에서 시안을 만들 파일을 연다(예: "Timebar Diary Redesign"). 개발용 플러그인 가져오기는 브라우저판에서 되지 않는다.
2. Pretendard를 설치한다(아래 "글꼴"). 없으면 대체 글꼴로 그려진다.
3. 메뉴 **Plugins › Development › Import plugin from manifest…** 를 누르고 `docs/ui-redesign/figma/plugin/manifest.json`을 고른다.
4. **Plugins › Development › Timebar Diary 재설계 시안 생성** 에서 명령을 고른다.

| 명령 | 만드는 것 |
|---|---|
| 전체 시안 만들기 (라이트) | 변수·스타일 + 7개 페이지(00 원칙 · 01 토큰 · 02 컴포넌트 · 03 웹 데스크톱 · 04 웹 모바일 · 05 iOS · 06 Android) |
| 변수·스타일만 만들기 | 변수 컬렉션 2개, 글자 스타일 10개, 그림자 스타일 2개. 페이지는 만들지 않는다 |
| 화면만 만들기 | 00 원칙·01 토큰을 뺀 5개 페이지. **이 명령도 변수·스타일을 만들거나 갱신하고 02 컴포넌트 페이지를 새로 그린다**(화면이 컴포넌트 인스턴스를 쓰기 때문) |

실행이 끝나면 아래쪽 알림 줄에 결과와 대체 처리 내용이 나온다. 전체 실행이면 같은 내용이 00 원칙 페이지에도 적힌다.

## 만들어지는 것

- **변수**
  - `TD 재설계 · 색`: 모드는 라이트·다크·고대비이고 색 24개, 카테고리 6개, 선 두께 4개가 들어 있다. 코드 표기는 `var(--c-…)`.
  - `TD 재설계 · 치수`: 간격, 모서리, 크기 변수.
  - 모두 합쳐 70개다.
- **스타일**
  - 글자 스타일 `TD 재설계/<역할>` 10개. 줄 높이는 px, 자간은 %로 넣었다.
  - 그림자 스타일 `TD 재설계/shadow-overlay`와 `TD 재설계/shadow-modal`.
- **02 컴포넌트**: 컴포넌트 세트 25개, 변형 141개.
  - Button은 Variant 5 × State 6 × Size 2(44/36)로 60개다. 변형마다 라벨이 다르다:
    - Primary: "계획 추가"
    - Record: "지금부터 기록"
    - Secondary: "다시 시도"
    - Ghost: "모두 보기"
    - Destructive: "휴지통으로 옮기기"
    - Loading 상태에는 진행형 라벨이 들어간다.
  - 그 밖의 세트: IconButton, TextField, Checkbox, Switch, Segmented, Tabs(Web 44 · Android 48), ListRow, Chip, Badge(점·수·안 읽음·상태), BottomTabBar(Web·iOS·Android), NavRail, Sidebar, TopBar, BottomSheet, Dialog, Toast, InlineNotice("이 기기에만 저장돼요 · 로그인하면 계정에 저장돼요" 포함), StateView(빈·로딩·오류), TimeRuler, NowLine, PlanBlock, ActualBlock, RecordingBar, Fab.
- **화면**: 프레임 15개(정의 12 + 다크·고대비 사본 3). 00 원칙·01 토큰 페이지의 프레임 5개는 따로다.

  | 페이지 | 프레임 |
  |---|---|
  | 03 웹 데스크톱 1440 | 오늘(다크·고대비 사본 포함), 기록 › 할 일 목록·상세, 환경설정 › 화면과 테마(4묶음 구역 목록) |
  | 04 웹 모바일 390 | 오늘, 더보기, 만들기 시트, 기존 vs 변경 비교(오늘/홈) |
  | 05 iOS 393×852 | 오늘(large title, 다크 사본), 만들기 시트, 설정 › 화면과 테마 |
  | 06 Android | 412×915 오늘(Extended FAB, M3 navigation bar), 840 기록(레일 + 목록·상세). 눌림 영역은 hit-min-android(48)로 그렸다 |

  840dp는 창 크기 등급상 **expanded(840–1199)의 시작점**이다. medium(600–839)은 레일에 목록 한 단만 둔다.
- **예시 기준**
  - 날짜와 시각: 2026-12-18(금) 10:40.
  - 일정: 09:00–10:00 디자인 검토 계획, 09:10–10:05 실제 기록.
  - 운동, 독서, 할 일 "주간 보고서 작성", 루틴 "물 2L".

변수 모드를 쓸 수 있는 파일에서는 프레임을 고른 뒤 오른쪽 패널 Layer 영역의 변수 모드 적용 버튼에서 라이트·다크·고대비를 바꿔 볼 수 있다. 다크·고대비 사본은 이 모드를 미리 지정한 복제본이다.

## 요금제 제한과 대체 처리

| 제한 | 플러그인의 처리 |
|---|---|
| 페이지 수(Starter: 파일당 3페이지) | 새 페이지를 못 만들면 이번 실행에서 만든 빈 페이지를 지우고, 현재 페이지에 **섹션 7개**(화면만 만들기는 5개)로 나눠 그린다 |
| 변수 모드 수(Starter: 컬렉션당 1모드) | 라이트 모드만 변수로 만든다. 다크·고대비 사본은 변수 대신 **고정 색**으로 다시 그리고, 사본 안 컴포넌트도 인스턴스 대신 고정 색으로 다시 그린다 |
| 변수 컬렉션을 만들 수 없음 | 변수 없이 고정 색·값으로 그린다 |
| Pretendard 없음 | Pretendard Variable → Noto Sans KR → Inter 순으로 대체한다 |

어느 대체가 일어났는지는 실행 결과 알림과 00 원칙 페이지에 적힌다. 플러그인을 다시 실행하면 변수·스타일은 이름으로 찾아 **갱신**하지만, 페이지·섹션·컴포넌트는 **새로 하나 더** 만든다(페이지 이름 뒤에 "(2)"). 다시 만들 때는 이전 결과를 지우고 실행한다.

기존 포레스트 목업 도구([docs/design/figma](../../design/figma/README.md), 변수·스타일 이름 "Timebar · …")와 이름 접두가 달라(`TD 재설계`) 같은 파일에서 실행해도 서로 덮어쓰지 않는다. 그 도구는 현행 DESIGN.md 기준 목업이고, 이 폴더는 재설계 제안이다.

## 글꼴

- [Pretendard](https://github.com/orioncactus/pretendard)(SIL Open Font License 1.1)를 설치한다. Regular·Medium·SemiBold·Bold 네 굵기를 쓴다. 설치한 뒤 Figma를 다시 시작해야 목록에 나온다.
- 굵기 650(title-2)은 Figma 정적 글꼴에 없어 **SemiBold(600)** 로 그린다. 스타일 설명에 적어 두었다.
- **탭형 숫자(tnum)는 플러그인이 켤 수 없다.** 플러그인 API에서 글자 노드의 OpenType 기능이 읽기 전용이기 때문이다. 시각·수치 글자를 고른 뒤 글자 패널 › 고급 설정 › 숫자에서 고정폭(Tabular)을 켠다. 대상은 레이어 이름에 "(tnum)"이 붙은 글자(현재 시각·요약), 타임라인 시각(`Time`), 경과 시간(`Elapsed`), 안 읽음 수(`Count`)다.

## 토큰 JSON 가져오기

`redesign-tokens.json`은 DTCG 형식이며 Tokens Studio 세트·테마 구조를 따른다. **Figma 기본 기능의 변수 JSON 가져오기가 이 파일을 그대로 받아들이는지는 확인 불가**(실제 Figma에서 시험하지 않음)이다. 변수는 이 플러그인으로 만드는 것을 기본 경로로 한다. 웹 CSS 변수 이름은 `$metadata.webPrefixes`와 각 변수의 코드 표기를 따른다.

## JSON을 고친 뒤 다시 만들기

```bash
node docs/ui-redesign/figma/generate.mjs           # 두 JSON을 plugin/code.js에 넣는다
node docs/ui-redesign/figma/generate.mjs --check   # code.js가 JSON과 같은지 확인(다르면 종료 코드 1)
node --check docs/ui-redesign/figma/plugin/code.js
```

그다음 Figma에서 플러그인을 다시 실행한다. manifest를 다시 가져올 필요는 없다. `code.js`의 `@generated-data` 구간은 직접 고치지 않는다.

## 알려진 차이

- 탭형 숫자는 수동으로 켜야 한다(위 "글꼴").
- 굵기 650은 600으로 그린다.
- 포커스 링은 그림자 두 겹 대신 바깥쪽 2px(고대비 3px) 선을 가진 사각형 레이어 "포커스 링"으로 그렸다. 투명 버튼에서 그림자가 글자 모양을 따라가는 문제를 피하려는 선택이다.
- 선택된 탭·내비게이션 아이콘은 채운 모양 대신 굵은 선(2px)으로 구분했다. 글자 굵기 600과 함께 쓴다.
- 변수 모드로 만든 다크 사본은 그림자 스타일을 그대로 유지한다(그림자 색이 변수에 묶여 있지 않음). 고정 색으로 다시 그린 다크 사본은 그림자를 뺐다(고대비 사본은 유지). 다크 모드 규칙은 그림자 대신 표면 단계다.
- Android의 Segmented(보기 전환)는 웹과 같은 컴포넌트라 항목 높이 40(전체 44)이다. M3처럼 보이는 높이 40에 눌림 영역 48을 따로 두는 표현은 Figma 프레임으로 나타내지 않았다.
- 기존 vs 변경 비교의 "기존"은 구조 도식이며 기존 화면의 색·글꼴을 재현하지 않았다.
- 실제 Figma에서의 렌더링 결과는 **확인 불가**(개발 환경에서는 Plugin API 규칙을 흉내 낸 가짜 `figma` 객체로만 실행을 시험했다).
