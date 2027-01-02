# Figma 목업 만들기

작성일 2026-12-02, 고친 날 2027-01-02. Timebar Diary의 웹·모바일 화면을 Figma 목업으로 만드는 개발용 플러그인과 데이터 파일이다. 디자인 계약의 원문은 루트 [DESIGN.md](../../../DESIGN.md)이고, 이 폴더는 그 계약과 현재 프런트엔드 코드를 Figma로 옮기는 도구다.

## 파일 구성

| 파일 | 역할 | 직접 수정 |
|---|---|---|
| `generate-figma-data.mjs` | 프런트엔드 소스에서 토큰·색 모드·아이콘·메뉴를 읽어 `timebar-tokens.json`을 만들고, 두 JSON을 `plugin/code.js`에 넣는다 | 필요할 때 |
| `timebar-tokens.json` | 색(모드 4개 × 28색), 간격, 모서리, 치수, 그림자, 글자, 선 아이콘, 브랜드 심볼, 목적지, 메뉴 | 하지 않는다(생성 파일) |
| `timebar-screens.json` | 화면 명세. 템플릿, 컴포넌트, 페이지별 프레임 구조와 문구 | 한다 |
| `plugin/manifest.json` | Figma 개발 플러그인 정의와 메뉴 | 필요할 때 |
| `plugin/code.js` | JSON을 읽어 Figma 노드를 그리는 플러그인 본체. `@generated-data` 구간은 생성 스크립트가 덮어쓴다 | 렌더러 부분만 |

`timebar-tokens.json`의 값은 다음 소스에서 온다.

- 색: `frontend/src/design-system/tokens.css`의 모드 블록(`data-theme`)에 적힌 `--c-*` 값. 투명도가 있는 `--c-scrim`만 뺀다.
- 색 모드 목록: `frontend/src/features/settings/themeAccount.mjs`의 `THEME_MODES`(라이트·다크·고대비·파스텔). 이름·설명은 `views/settings/SettingsThemeView.vue`의 `MODES`
- 간격(`--sp-*`)·모서리(`--r-*`)·치수·그림자: `tokens.css`의 `:root`
- 글자 크기·굵기·행간·자간: `DESIGN.md` 앞머리 YAML의 `typography`(px 행간은 비율로, em 자간은 px로 바꿔 담는다)
- 선 아이콘·메뉴 아이콘: `frontend/src/components/icons/iconPaths.mjs`
- 브랜드 심볼: `frontend/src/components/brand/BrandMark.vue`
- 목적지 5개(오늘·플래너·기록·돌아보기·더보기): `frontend/src/shell/destinations.mjs`
- 메뉴: `frontend/src/router/index.js`의 `navGroups`에서 `features/start/personas.mjs`의 `visibleMenuGroups()`로 숨긴 화면을 뺀 7묶음 48항목. 환경설정은 `router/settingsSections.js`에서 숨긴 구역(`billing`·`integrations`)을 뺀 13구역

소스에서 찾던 것(블록, 배열, export, 줄 모양)이 없으면 생성 스크립트는 무엇을 못 찾았는지 말하고 멈춘다.

## 준비

- Figma 데스크톱 앱. 개발 플러그인을 manifest 파일로 가져오는 기능은 데스크톱 앱에 있다.
- Node 22.12 이상(저장소 런타임 요구와 같다). 데이터를 다시 만들 때만 필요하다.
- 글꼴: Pretendard를 설치해 두면 앱과 같은 글꼴로 그린다. 없으면 Noto Sans KR → Inter 순서로 대신 쓰고 안내 페이지에 적는다. 숫자·시각도 같은 글꼴을 쓴다(고정폭 글꼴 없음, D5).

## 사용 순서

1. 소스의 토큰·색 모드·메뉴가 바뀌었거나 `timebar-screens.json`을 고쳤다면 저장소 루트에서 데이터를 다시 만든다.

   ```bash
   node docs/design/figma/generate-figma-data.mjs
   ```

2. Figma 데스크톱 앱에서 목업을 넣을 디자인 파일을 연다. 기존 작업과 섞이지 않게 새 파일을 권장한다.
3. 메뉴 **Plugins › Development › Import plugin from manifest…** 를 열고 `docs/design/figma/plugin/manifest.json`을 고른다. 한 번만 하면 된다.
4. **Plugins › Development › Timebar Diary 목업 생성**에서 메뉴를 고른다.
   - `전체 목업 만들기`: 변수·스타일·컴포넌트·화면을 모두 만든다.
   - `변수·텍스트 스타일만 만들기`: 페이지 없이 디자인 토큰만 만든다.
5. 끝나면 화면 아래에 결과 문구가 뜨고 `00 안내` 페이지(페이지 수가 제한된 파일에서는 `00 안내` 섹션)로 이동한다.

## 만들어지는 것

| 종류 | 이름 | 내용 |
|---|---|---|
| 변수 컬렉션 | `Timebar · 색상` | 색 28개. 모드는 라이트·다크·고대비·파스텔. 각 변수에 웹 코드 문법 `var(--c-…)`을 적는다 |
| 변수 컬렉션 | `Timebar · 치수` | `space/*` 12개, `radius/*` 5개, `size/*` 9개 |
| 텍스트 스타일 | `Timebar/display` 외 7개 | DESIGN.md typography 8개 역할 |
| 효과 스타일 | `Timebar/shadow-overlay`, `Timebar/shadow-modal` | tokens.css 그림자 |
| 페이지 `00 안내` | 기준 상태·데이터 출처·글꼴·알림 | |
| 페이지 `01 토큰` | 색 모드 4개 견본, 글자, 간격, 모서리, 브랜드 심볼, 선 아이콘 75개 | |
| 페이지 `02 컴포넌트` | 컴포넌트 세트 4개 | Button(주 버튼 기본·hover·focus·비활성·로딩, 보조 버튼 기본·hover·비활성, 텍스트 버튼), Input(기본·focus·오류), Checkbox(꺼짐·켜짐), TimeBlock(Plan 점선 윤곽·Actual 잉크 채움) |
| 페이지 `03 웹 1440` | 로그인, 홈(+다크·고대비·파스텔), 일간 플래너, 환경설정 › 테마 · 디자인 | |
| 페이지 `04 모바일 390` | 로그인, 홈, 일간 플래너 | 600px 미만 셸(하단 탭 5칸), 위젯 1열, 빠른 기록 세로 쌓기 |

같은 파일에서 다시 실행하면 같은 이름의 변수 컬렉션·텍스트 스타일·효과 스타일은 값만 갱신한다. 페이지와 화면은 지우지 않고 `(2)`를 붙여 새로 만든다.

## Figma 요금제 제한

### 페이지 수

Starter(무료) 요금제는 파일 하나에 페이지를 3개까지만 만들 수 있다. 플러그인이 새 페이지를 만들지 못하면, 이번 실행에서 만든 빈 페이지를 지우고 **현재 페이지 안에 섹션 5개**(`00 안내` ~ `04 모바일 390`)로 나눠 그린다. 섹션은 현재 페이지의 기존 내용 오른쪽에 위에서 아래로 쌓인다. 이 경우 결과 문구는 "현재 페이지에 섹션 5개"로 끝난다.

### 변수 모드

색 모드 4개는 색상 컬렉션의 모드로 만든다. Figma는 요금제에 따라 컬렉션 하나에 만들 수 있는 모드 수가 다르다. 모드를 더 만들 수 없으면 플러그인은 실패하지 않고, 만들지 못한 모드를 변수 대신 고정 색으로 그린 뒤 `00 안내` 페이지에 알림을 남긴다. 이때 홈 화면의 다크·고대비·파스텔 사본도 고정 색으로 그린다.

모드가 모두 만들어진 파일에서는 프레임을 고르고 오른쪽 패널의 변수 모드를 바꾸면 모드를 전환할 수 있다.

## 목업과 실제 앱의 차이

- **홈과 일간 플래너의 본문 배치는 2026-12-18 UI 개편 전 모습이다.** 2027-01-02에는 색 모드·토큰·메뉴·셸(사이드바, 상단 바, 하단 탭)·환경설정 목록·테마 화면만 지금 앱에 맞췄다. 지금의 오늘 화면(계획 대비 실제 타임라인)과 플래너 월간 보기는 담지 않았고, 홈의 갓생 점수 설명(루틴 50% + 할 일 50%)도 지금 식(D16)과 다르다. 레일(600~1199px)과 더보기 화면도 없다.
- **로그아웃 상태, 사용자 유형을 고르기 전**의 시연 화면이다. 사이드바는 목적지 5개와 접힌 '모든 메뉴'를 보이고, 환경설정 화면에서만 '모든 메뉴'를 펼친 모습이다. 계정 영역은 로그인 안내이고, 테마 저장 안내도 로그아웃 문구를 쓴다. 서버 저장·실연동을 나타내지 않는다.
- 문구와 예시 데이터는 앱 소스에서 옮겼다. 일정·할 일·루틴은 `store/appState.js`의 시연 시드, 차트·D-Day 수치는 `HomeView.vue`의 시연 상수, 홈 문구와 회고 안내는 `store/formProfile.js`다. 기준일은 2026-12-02(수)다.
- 플래너의 실제 기록 블록(`디자인 싱크 미팅 · 48:00`)은 계획과 비교하는 모습을 보여 주려고 넣은 **목업 예시**다. 앱의 실제 기록은 서버에서 온다.
- 홈 대시보드는 위젯 9개(오늘의 흐름, 커리어 요약, 오늘의 루틴, 할 일 진행, 루틴 달성률, 집중 시간, 다가오는 날, 카테고리 비중, 갓생 점수)를 그린다. 웹은 4열 격자(행 높이 132px)이고, 앱에서 스크롤되는 위젯 안쪽 넘침은 잘린 모습으로 보인다.
- 크기는 CSS 규칙을 옮겼지만 브라우저 렌더링과 픽셀 단위로 같지는 않다. 특히 로그인 입력칸 높이는 근사값이다.
- 글자 크기는 DESIGN.md typography를 따른다. `tokens.css`의 좁은 창 값(display·title-1)과 조금 다를 수 있다.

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
| `sidebar`·`tabbar` | `active`(목적지 경로 또는 `/settings`), `allMenus` | 목적지 5개로 사이드바와 하단 탭을 만든다. `allMenus`는 라우터 메뉴를 펼친다 |
| `settingsMenu` | `active`(구역 id), `w` | 환경설정 왼쪽 목록을 만든다 |

- 색은 토큰 이름(`tokens.css`의 `--c-`를 뗀 `canvas`, `ink`, `signal`, `danger` 등)을 쓴다. 토큰 이름을 쓰면 변수에 연결된다. `#rrggbb`는 변수에 연결되지 않으므로 오버레이 같은 예외에만 쓴다.
- 간격·모서리는 토큰 이름을 **문자열**(`"16"`, `"10"`)로 쓰면 `Timebar · 치수` 변수에 연결된다. 숫자로 쓰면 값만 들어간다.
- 어떤 노드든 `"if": "{{값}}"`을 주면 값이 비었을 때 그리지 않는다.

## 소스와 맞는지 확인

```bash
node docs/design/figma/generate-figma-data.mjs --check
```

소스가 바뀌었는데 데이터를 다시 만들지 않았으면 종료 코드 1과 함께 어긋난 파일을 알려 준다.

## 검증 범위

- 2027-01-02: 생성 스크립트를 지금 소스 모양(`tokens.css` 모드 블록, 목적지 5개, 숨긴 메뉴 2개·설정 구역 2개)에 맞추고 `--check`를 통과시켰다. `frontend/tests/figma-plugin.test.mjs`가 Figma API를 흉내 낸 환경에서 `code.js`를 돌려 전체·토큰만·요금제 제한 조건을 확인한다. 실제 Figma 앱 실행은 하지 않았다(NOT_RUN).
- 2026-12-05: `main`(하루 모드 제거·사용자 유형별 첫 화면 반영) 기준으로 목업을 맞췄다. 사이드바의 하루 모드 전환 버튼을 빼고 메뉴 상태 표시를 더했다. 홈 문구·유형 고르기 안내·기본 위젯 9개, 플래너 두 열 폭(오른쪽 340px)과 회고 안내를 소스대로 고쳤다. 모의 실행 5가지 조건과 문구 대조를 다시 했다.
- 2026-12-05: Starter 요금제 파일에서 `in createPage: The Starter plan only comes with 3 pages` 오류가 보고되어, 페이지를 만들 수 없으면 현재 페이지의 섹션으로 그리도록 고쳤다. 모의 환경에서 페이지 제한 3개·1개 조건을 확인했다.
- 2026-12-02: 생성 스크립트와 `--check`를 실행했다. Figma API 규칙(오토 레이아웃 FILL·HUG 제약, 글꼴 로드 전 글자 수정 금지, 변수 모드 수 제한 등)을 흉내 낸 모의 환경에서 `code.js`를 실행해 모드 4개·2개·1개, Pretendard 유무, 색상 분위기 3종, 토큰만 만들기 조건을 확인했다.
- 실제 Figma 앱에서의 실행과 화면 캡처 비교는 아직 하지 않았다. 처음 실행할 때 결과 문구와 `00 안내` 페이지의 알림을 확인하고, 오류가 나면 문구를 그대로 기록한다.
