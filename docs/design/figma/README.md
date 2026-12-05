# Figma 목업 만들기

작성일 2026-12-02. Timebar Diary의 웹·모바일 화면을 Figma 목업으로 만드는 개발용 플러그인과 데이터 파일이다. 디자인 계약의 원문은 루트 [DESIGN.md](../../../DESIGN.md)이고, 이 폴더는 그 계약과 현재 프런트엔드 코드를 Figma로 옮기는 도구다.

## 파일 구성

| 파일 | 역할 | 직접 수정 |
|---|---|---|
| `generate-figma-data.mjs` | 프런트엔드 소스에서 토큰·아이콘·메뉴를 읽어 `timebar-tokens.json`을 만들고, 두 JSON을 `plugin/code.js`에 넣는다 | 필요할 때 |
| `timebar-tokens.json` | 색(표면 4종 × 색상 분위기 5종), 간격, 모서리, 치수, 그림자, 글자, 선 아이콘, 브랜드 심볼, 메뉴 | 하지 않는다(생성 파일) |
| `timebar-screens.json` | 화면 명세. 템플릿, 컴포넌트, 페이지별 프레임 구조와 문구 | 한다 |
| `plugin/manifest.json` | Figma 개발 플러그인 정의와 메뉴 | 필요할 때 |
| `plugin/code.js` | JSON을 읽어 Figma 노드를 그리는 플러그인 본체. `@generated-data` 구간은 생성 스크립트가 덮어쓴다 | 렌더러 부분만 |

`timebar-tokens.json`의 값은 다음 소스에서 온다.

- 색: `frontend/src/store/theme.js`의 `THEMES`·`ACCENTS`를 `frontend/src/utils/colorTheme.mjs`의 `themeTokens()`로 계산한 값. 앱이 실제로 쓰는 계산과 같다.
- 간격·모서리·치수·그림자·콘텐츠 색: `frontend/src/design-system/tokens.css`
- 글자 크기·굵기·행간: `DESIGN.md` 앞머리 YAML의 `typography`
- 선 아이콘·메뉴 아이콘: `frontend/src/components/icons/iconPaths.mjs`
- 브랜드 심볼: `frontend/src/components/brand/BrandMark.vue`
- 메뉴: `frontend/src/router/index.js`의 `navGroups`, `frontend/src/router/settingsSections.js`
- 메뉴 상태 표시(준비 중·연결 전): `frontend/src/features/start/personas.mjs`의 `MENU_STATUS`

## 준비

- Figma 데스크톱 앱. 개발 플러그인을 manifest 파일로 가져오는 기능은 데스크톱 앱에 있다.
- Node 22.12 이상(저장소 런타임 요구와 같다). 데이터를 다시 만들 때만 필요하다.
- 글꼴: Pretendard를 설치해 두면 앱과 같은 글꼴로 그린다. 없으면 Noto Sans KR → Inter 순서로 대신 쓰고 안내 페이지에 적는다. 숫자·시각은 JetBrains Mono를 쓴다.

## 사용 순서

1. 소스의 토큰·테마·메뉴가 바뀌었거나 `timebar-screens.json`을 고쳤다면 저장소 루트에서 데이터를 다시 만든다.

   ```bash
   node docs/design/figma/generate-figma-data.mjs
   ```

2. Figma 데스크톱 앱에서 목업을 넣을 디자인 파일을 연다. 기존 작업과 섞이지 않게 새 파일을 권장한다.
3. 메뉴 **Plugins › Development › Import plugin from manifest…** 를 열고 `docs/design/figma/plugin/manifest.json`을 고른다. 한 번만 하면 된다.
4. **Plugins › Development › Timebar Diary 목업 생성**에서 메뉴를 고른다.
   - `전체 목업 만들기 · 포레스트(기본)`: 변수·스타일·컴포넌트·화면을 모두 만든다.
   - `다른 색상 분위기로 만들기`: 잉크·플럼·클레이·모스 중 하나로 같은 화면을 만든다.
   - `변수·텍스트 스타일만 만들기 · 포레스트`: 페이지 없이 디자인 토큰만 만든다.
5. 끝나면 화면 아래에 결과 문구가 뜨고 `00 안내` 페이지(페이지 수가 제한된 파일에서는 `00 안내` 섹션)로 이동한다.

## 만들어지는 것

| 종류 | 이름 | 내용 |
|---|---|---|
| 변수 컬렉션 | `Timebar · 색상 (포레스트)` | 색 25개. 모드는 라이트·다크·세피아·고대비. 각 변수에 웹 코드 문법 `var(--color-…)`을 적는다 |
| 변수 컬렉션 | `Timebar · 치수` | `space/*` 8개, `radius/*` 6개, `size/*` 10개 |
| 텍스트 스타일 | `Timebar/display-lg` 외 8개 | DESIGN.md typography 9개 역할 |
| 효과 스타일 | `Timebar/shadow-popover`, `Timebar/shadow-overlay` | tokens.css 그림자 |
| 페이지 `00 안내` | 기준 상태·데이터 출처·글꼴·알림 | |
| 페이지 `01 토큰` | 표면 4종 색 견본, 글자, 간격, 모서리, 브랜드 심볼, 선 아이콘 68개 | |
| 페이지 `02 컴포넌트` | 컴포넌트 세트 4개 | Button(주 버튼 기본·hover·focus·비활성·로딩, 보조 버튼 기본·hover·비활성, 텍스트 버튼), Input(기본·focus·오류), Checkbox(꺼짐·켜짐), TimeBlock(Plan 점선·Actual 실선+왼쪽 띠) |
| 페이지 `03 웹 1440` | 로그인, 홈(+다크·세피아·고대비), 일간 플래너, 환경설정 › 테마 · 디자인 | |
| 페이지 `04 모바일 390` | 로그인, 홈, 일간 플래너, 메뉴 열림 | 760px 이하 규칙(햄버거 메뉴, 오프캔버스 사이드바, 위젯 1열, 빠른 기록 세로 쌓기) |

같은 파일에서 다시 실행하면 같은 이름의 변수 컬렉션·텍스트 스타일·효과 스타일은 값만 갱신한다. 페이지와 화면은 지우지 않고 `(2)`를 붙여 새로 만든다.

## Figma 요금제 제한

### 페이지 수

Starter(무료) 요금제는 파일 하나에 페이지를 3개까지만 만들 수 있다. 플러그인이 새 페이지를 만들지 못하면, 이번 실행에서 만든 빈 페이지를 지우고 **현재 페이지 안에 섹션 5개**(`00 안내` ~ `04 모바일 390`)로 나눠 그린다. 섹션은 현재 페이지의 기존 내용 오른쪽에 위에서 아래로 쌓인다. 이 경우 결과 문구는 "현재 페이지에 섹션 5개"로 끝난다.

### 변수 모드

표면 4종은 색상 컬렉션의 모드로 만든다. Figma는 요금제에 따라 컬렉션 하나에 만들 수 있는 모드 수가 다르다. 모드를 더 만들 수 없으면 플러그인은 실패하지 않고, 만들지 못한 표면을 변수 대신 고정 색으로 그린 뒤 `00 안내` 페이지에 알림을 남긴다. 이때 홈 화면의 다크·세피아·고대비 사본도 고정 색으로 그린다.

모드가 모두 만들어진 파일에서는 프레임을 고르고 오른쪽 패널의 변수 모드를 바꾸면 표면을 전환할 수 있다.

## 목업과 실제 앱의 차이

- **로그아웃 상태, 사용자 유형을 고르기 전**의 시연 화면이다. 사이드바는 '내 메뉴' 없이 메뉴 묶음을 모두 보이고(App.vue 기본), 홈 맨 위에 유형 고르기 안내가 있다. 계정 영역은 로그인 안내이고, 테마 저장 안내도 로그아웃 문구를 쓴다. 서버 저장·실연동을 나타내지 않는다.
- 문구와 예시 데이터는 앱 소스에서 옮겼다. 일정·할 일·루틴은 `store/appState.js`의 시연 시드, 차트·D-Day 수치는 `HomeView.vue`의 시연 상수, 홈 문구와 회고 안내는 `store/formProfile.js`다. 기준일은 2026-12-02(수)다.
- 플래너의 실제 기록 블록(`디자인 싱크 미팅 · 48:00`)은 계획과 비교하는 모습을 보여 주려고 넣은 **목업 예시**다. 앱의 실제 기록은 서버에서 온다.
- 홈 대시보드는 `store/dashboard.js`의 기본 배치에서 켜진 위젯 9개를 앱과 같은 순서로 그렸다(오늘의 흐름, 커리어 요약, 오늘의 루틴, 할 일 진행, 루틴 달성률, 집중 시간, 다가오는 날, 카테고리 비중, 갓생 점수). 웹은 4열 격자(행 높이 132px)를 빈칸 채우기 순서대로 옮겼고, 앱에서 스크롤되는 위젯 안쪽 넘침은 잘린 모습으로 보인다.
- 크기는 CSS 규칙을 옮겼지만 브라우저 렌더링과 픽셀 단위로 같지는 않다. 특히 로그인 입력칸 높이는 근사값이다.
- 색은 DESIGN.md 표가 아니라 **코드가 계산한 값**을 쓴다. 다크·세피아·고대비 표면의 accent·data·상태 색은 `colorTheme.mjs`가 대비 기준에 맞춰 조정한 값이라 DESIGN.md의 시작 색과 다르다.
- 글자 크기는 DESIGN.md typography를 따른다. `tokens.css`의 일부 값(예: title-md 행간 1.35, 자간 em 단위)과 조금 다를 수 있다.

## 화면 명세 고치기

`timebar-screens.json`의 노드는 아래 형식이다. 고친 뒤에는 반드시 생성 스크립트를 다시 실행한다.

| `type` | 주요 속성 | 설명 |
|---|---|---|
| `frame` | `dir`(`H`/`V`), `gap`, `pad`, `w`·`h`(숫자·`fill`·`hug`), `fill`, `stroke`, `dash`, `radius`, `align`, `cross`, `wrap`, `clip`, `mode`, `abs` | 오토 레이아웃 프레임. `dir`이 없으면 일반 프레임 |
| `text` | `text`, `style`(typography 역할), `color`, `weight`, `size`, `w`, `strike`, `truncate` | 글자 |
| `icon` | `icon`(iconPaths.mjs 이름), `size`, `color` | 선 아이콘 |
| `brand` | `size`, `color` | 브랜드 심볼 |
| `rect`·`ellipse` | `w`, `h`, `fill`, `stroke`, `dash`, `radius` | 도형 |
| `instance` | `component`(`세트/변형`), `texts`({레이어 이름: 문구}), `showIcon`, `w` | 컴포넌트 인스턴스 |
| `ref`·`each` | `ref`, `args` / `items` | `templates`·`fragments`의 조각을 `{{이름}}` 값으로 채워 넣는다 |
| `sidebar`·`settingsMenu` | `active`, `open` | 라우터 메뉴로 사이드바와 환경설정 메뉴를 만든다 |

- 색은 토큰 이름(`canvas`, `accent`, `status-danger` 등)을 쓴다. 토큰 이름을 쓰면 변수에 연결된다. `#rrggbb`는 변수에 연결되지 않으므로 오버레이 같은 예외에만 쓴다.
- 간격·모서리는 토큰 이름(`md`, `lg`)을 쓰면 `Timebar · 치수` 변수에 연결된다.
- 어떤 노드든 `"if": "{{값}}"`을 주면 값이 비었을 때 그리지 않는다.

## 소스와 맞는지 확인

```bash
node docs/design/figma/generate-figma-data.mjs --check
```

소스가 바뀌었는데 데이터를 다시 만들지 않았으면 종료 코드 1과 함께 어긋난 파일을 알려 준다.

## 검증 범위

- 2026-12-05: `main`(하루 모드 제거·사용자 유형별 첫 화면 반영) 기준으로 목업을 맞췄다. 사이드바의 하루 모드 전환 버튼을 빼고 메뉴 상태 표시를 더했다. 홈 문구·유형 고르기 안내·기본 위젯 9개, 플래너 두 열 폭(오른쪽 340px)과 회고 안내를 소스대로 고쳤다. 모의 실행 5가지 조건과 문구 대조를 다시 했다.
- 2026-12-05: Starter 요금제 파일에서 `in createPage: The Starter plan only comes with 3 pages` 오류가 보고되어, 페이지를 만들 수 없으면 현재 페이지의 섹션으로 그리도록 고쳤다. 모의 환경에서 페이지 제한 3개·1개 조건을 확인했다.
- 2026-12-02: 생성 스크립트와 `--check`를 실행했다. Figma API 규칙(오토 레이아웃 FILL·HUG 제약, 글꼴 로드 전 글자 수정 금지, 변수 모드 수 제한 등)을 흉내 낸 모의 환경에서 `code.js`를 실행해 모드 4개·2개·1개, Pretendard 유무, 색상 분위기 3종, 토큰만 만들기 조건을 확인했다.
- 실제 Figma 앱에서의 실행과 화면 캡처 비교는 아직 하지 않았다. 처음 실행할 때 결과 문구와 `00 안내` 페이지의 알림을 확인하고, 오류가 나면 문구를 그대로 기록한다.
