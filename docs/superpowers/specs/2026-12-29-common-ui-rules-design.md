# 공통 화면 규칙 설계 (IMP-127·033·034·128·031·110·112·038)

## 1. 상태·작성일·기준 커밋

- 상태: 설계 초안(사용자 검토 전). 구현·브라우저 확인은 하지 않았다.
- 작성일: 2026-12-29. 기준 커밋: `7c2e353f`.
- 경로 줄임: `FE/` = `frontend/src/`, `BE/` = `backend/src/main/java/kr/timebar/diary/`.
- 결정 번호: DEC-350~DEC-355. 새 마이그레이션 없음.

## 2. 의도·목표·제외 범위

backlog에 흩어진 화면 공통 항목을, 가능한 한 공용 코드 한 곳(`Tb*`, 공용 CSS, 공용 함수)에서 정리하는 규칙을 정한다.

| 항목 | 지금 코드 | 처리 |
|---|---|---|
| IMP-127 화면 이동 뒤 포커스 | 남음 | DEC-350 |
| IMP-033 (1) 카테고리 설정의 색 견본 이름 | 해소됨: `FE/views/settings/SettingsCategoryView.vue:163-175`에 색 이름(`aria-label`)과 `aria-pressed`가 있다 | 없음 |
| IMP-033 (1) 템플릿 두 화면의 색 견본 | 일부 남음: 이름이 "1번 색"이고 두 견본이 같은 색이다 | DEC-352 |
| IMP-033 (2) 탭 방식 | 남음 | DEC-351 |
| IMP-033 (5) 마지막으로 누른 행 | 할 일은 해소됨(`FE/design-system/components/TbListRow.vue:21`). 일정·플래너 템플릿은 남음. `PatternListDetail`은 시연 화면(IMP-033 (4))이라 제외 | DEC-351 |
| IMP-033 (9) 의미 선택 | 남음(규칙이 없음) | DEC-351 |
| IMP-034 (6) 선택 표시 | 남음 | DEC-351 |
| IMP-128 `disabledReason` 표시 | 남음 | DEC-353 |
| IMP-031 (5) 저장 실패를 모두 남기기 | 해소됨(DEC-142): `FE/components/PortfolioBundlePanel.vue:103-106`, `FE/features/career/portfolioBundles.mjs:90` | 없음 |
| IMP-031 (8) 삭제 실패·저장 성공 안내 | 해소됨: 삭제 실패는 화면 밖 저장소에 남고(`portfolioBundles.mjs:97`, 패널 `:126-128`), 저장 성공은 패널 `:102`가 알린다 | 없음 |
| IMP-110 ④ 통합 검색 | 남음 | DEC-354 |
| IMP-110 ⑤ 경력 탭을 바꾸면 입력이 사라짐 | 남음 | DEC-354 |
| IMP-110 ⑦ 도넛에 사용자 색 | 남음 | DEC-352 |
| IMP-112 (1) `ACTUAL` 항목 표시 | 남음 | DEC-355 |
| IMP-038 (4) 새벽 루틴 표시 | 남음(루틴 화면) | DEC-355 |

제외: IMP-125의 화면 기준(검색어·비슷한 질문·작성자 링크)은 `content-ops` 설계가 맡는다. 위 번호에 없는 하위 항목(IMP-110 ①②③⑥, IMP-112 (2)(3), IMP-033 (8)(13) 등)은 다루지 않는다.

## 3. 지금 상태 (코드 확인)

포커스
- 두 라우터가 `FE/router/scrollTop.mjs`의 `scrollTopOnPathChange`를 `afterEach`에 건다(`FE/router/index.js:355`, `FE/admin/router.js:30`). 스크롤만 올리고 포커스는 옮기지 않는다.
- 셸의 본문은 `#main-content`(`tabindex="-1"`, `FE/App.vue:200`, `FE/admin/AdminApp.vue:133`)다. 셸 없는 화면의 `<main class="bare-main">`(`FE/App.vue:195`, `FE/admin/RootAdmin.vue:22`)에는 id가 없다.
- "포커스가 `body`일 때만 본문으로" 옮기는 선례가 있다(`FE/App.vue:140`).

탭·선택
- `.tabs` 버튼 줄: `SettingsFormStyleView.vue:133`, `SettingsAutomationView.vue:43`, `CareerDocsView.vue:480`, `FriendsView.vue:120`, `SharedFilesView.vue:291`, `FocusView.vue:94`, `SubPageHeader.vue:41`(경로 링크).
- 공용 `TbTabs`는 `tablist`·화살표·Home·End가 있고, 고르지 않은 패널의 내용은 그리지 않는다(`TbTabs.vue`의 `v-if`).
- `DESIGN.md:595`: 같은 화면의 보기 변경은 `TbSegmented`, 경로나 내용 패널을 바꾸면 `TbTabs`.
- 일정 행은 `FE/views/events/EventListView.vue:627`의 `.row`에 `picked`만 있고, 플래너 템플릿 행은 `div @click`이라 키보드로 고를 수 없다(`PlannerTemplatesView.vue:249`).
- `.policy-row` 라디오 버튼 3곳(`CommunityCreateModal.vue:84,100`, `SettingsSupportView.vue:76`)은 테두리·배경으로만 선택을 보인다. `AdminSettingsView.vue:47`의 `.policy-row`는 정의 목록이라 다른 것이다.

색
- 템플릿 견본 값은 `mint`·`purple`·`blue`·`amber`이고 이름은 "{n}번 색"이다(`EventTemplatesView.vue:25,147`, `PlannerTemplatesView.vue:23,164`).
- `.tpl-dot.mint`와 `.purple`은 둘 다 `--c-ink`가 된다(`FE/styles.css:698-699`, `tokens.css:135,143`).
- 견본 버튼은 `.cat-swatch`(26px, `styles.css:503`)와 `.tpl-dot`(10px, `styles.css:697`)을 함께 갖고 뒤 규칙이 크기를 정하는 것으로 읽힌다(브라우저 확인 안 함).
- 도넛 색은 고정 표다(`FE/design-system/donut.mjs`의 `CATEGORY_COLORS`). 계정 카테고리 색은 `FE/store/categories.js`의 `categoryColor`에 있고 주간 플래너 막대는 이것을 쓴다.

비활성 이유
- `TbButton`은 이유를 `hidden` 요소에 넣고 `aria-describedby`로만 잇는다. `disabled-reason=`을 넘기는 곳은 23줄이다.
- `EventListView.vue:736-743`은 같은 이유를 여러 버튼에 넘긴다.
- `RecordSave.vue:21`은 `TbButton`의 `$el`에 포커스를 준다.

검색·경력 화면
- 기록 결과를 누르면 종류별 목록 경로로 간다(`FE/components/SearchPanel.vue:67,93`, `FE/features/search/recordSearch.mjs:7-13`).
- 서버 거르기는 `title`·`name`·`body`만 비교한다(`BE/feature/FeaturePage.java:11-24`).
- 채팅 검색의 `다시 시도`·`이전 검색 결과 더 보기`(`SearchPanel.vue:84,100`)에는 기록 검색의 포커스 복원(`listFocus`, 같은 파일 `moreRecords`)이 없다.
- 끝난 지원은 `showClosed`를 켜야 보인다(`FE/views/career/JobApplicationsView.vue:25-27`).
- `CareerDocsView`는 탭을 `v-if`로 바꿔 `DocumentVersionPanel`·`PortfolioLinkPanel`(한 번만 보이는 `created`, `:25`)이 사라진다.

실제 기록·루틴
- 플래너 항목 종류에 `ACTUAL`이 있고(`BE/planner/PlannerItem.java:10`), 통계는 `ACTUAL`을 따로 갈라 실제 시간으로 센다(`BE/records/InsightService.java:64-66`). 조건은 취소가 아님, 시각 있음, 끝이 시작보다 늦음이다(`:167-182`).
- 화면은 블록 조회에서 `ACTUAL`을 뺀다(`FE/features/planner/reschedule.mjs:28-30`). 타임바의 실제 줄은 타이머 기록만 받는다(`FE/features/planner/dayData.js:89`).
- 루틴 화면은 시각을 그대로 적는다(`FE/views/routines/RoutineListView.vue:371`). 홈 루틴 체크 목록에는 시각이 없고, `features/planner`는 루틴을 그리지 않는다.

## 4. 검토한 방식

| 주제 | 방식 | 판단 |
|---|---|---|
| 포커스 | (가) 이동할 때마다 본문 h1로 (나) 화면마다 처리 (다) 그린 뒤 포커스를 잃었을 때만 본문으로 | **(다)**. (가)는 두 칸 목록·`?record=1`·창 포커스 복귀를 덮는다. (나)는 새 화면에서 빠진다 |
| 탭 입력 유지 | (가) 입력을 화면 밖 저장소로 올리기 (나) `TbTabs`가 한 번 연 패널을 숨긴 채 유지 | **(나)**. 패널 코드를 고치지 않고 `TbTabs` 한 곳으로 끝난다 |
| 비활성 이유 | (가) 말풍선 (나) 버튼 안 둘째 줄 (다) 버튼 바로 뒤의 보이는 글 | **(다)**. (가)는 터치에서 안 보이고 `DESIGN.md:580`의 "이유 글자"가 아니다. (나)는 버튼 높이·이름이 바뀐다 |

## 5. 결정

### 사용자 결정

이 문서의 항목에 직접 해당하는 새 결정은 없다. 남은 묶음을 모두 설계한다는 2026-12-29 결정에 따라 썼다.

### 작업자 판단(사용자 검토 전)

**DEC-350 화면 이동 뒤 포커스.** `scrollTopOnPathChange` 안에서 처리해 두 앱에 함께 적용한다.
1. 실패한 이동, 경로가 같은 이동(탭·쿼리·해시), 첫 진입(`from.matched`가 빔)은 건드리지 않는다.
2. `nextTick` 뒤 `document.activeElement`가 `body`이거나 없을 때만 `#main-content`에 `focus({ preventScroll: true })`를 준다.
3. 셸 없는 화면의 `<main>`에도 `id="main-content" tabindex="-1"`을 단다.
4. 메뉴 링크처럼 누른 요소가 남아 있으면 그대로 둔다. 화면이 스스로 옮기는 포커스(창, `autofocus`, 기록 시작 버튼)가 우선한다.

**DEC-351 탭과 선택 표시.**
1. 내용 패널을 바꾸는 `.tabs` 4곳(글양식 설정, 자동화 설정, 경력 문서, 친구)은 `TbTabs`로 옮긴다.
2. 공유 파일의 버튼 줄은 같은 목록의 보기를 바꾸므로 `role="group"`·`aria-label`·`aria-pressed`로 둔다(지금 묶음에 이름이 없으면 단다). 타이머 종류는 지금 그대로, `SubPageHeader`는 링크라 `aria-current` 그대로다.
3. 이미 있는 거르기 묶음은 `aria-pressed`를 유지한다. 새 화면은 `DESIGN.md:595`를 따른다(`TbSegmented`·`TbTabs`·`TbSwitch`). 이유: 라디오 방식은 화살표를 누를 때마다 값이 바뀌어 거르기가 따라 움직인다. 거르기를 `TbSegmented`로 바꾸는 일은 이번에 하지 않는다. 거르기·보기 버튼 묶음(`aria-pressed`, 공유 파일 포함)은 `DESIGN.md:595`의 `TbSegmented` 규칙에 대한 예외로 그 문서에 적는다.
4. 마지막으로 누른 행은 `aria-current="true"`로 알린다. 일정 행은 속성만 더한다. 플래너 템플릿 행은 템플릿 이름을 `button`으로 만들어 그 버튼에 단다(행 누름은 유지).
5. `.policy-row button[aria-checked="true"]`에 CSS로 그린 체크 모양(테두리 두 변, `content: ''`)을 더한다. 글자를 넣지 않아 낭독이 늘지 않고, 테두리라 강제 색상에서도 남는다. 마크업은 고치지 않는다.

**DEC-352 색.**
1. 템플릿 견본은 저장 값(`mint` 등)을 그대로 두고 보이는 색과 이름만 바꾼다: `mint`→청록(`--c-cat-teal`), `purple`→보라(`--c-cat-violet`), `blue`→파랑(`--c-cat-slate`), `amber`→노랑(`--c-cat-ochre`). 이름은 카테고리 설정의 색 이름을 쓴다. 목록의 점(`.tpl-dot`)과 선택한 템플릿의 막대(`.tpl-bar`, `styles.css:702-706`)는 같은 분류색을 쓴다. 저장 충돌 비교 글도 같이 바뀐다. 알 수 없는 저장 값은 지금처럼 값 그대로 보인다.
2. 편집 창 견본은 보이는 크기 24px 이상, 누름 영역 `--hit-min`(44px). 목록의 점은 10px 그대로다.
3. 도넛 3곳(통계 보드·통계 일간·월간 플래너)은 `groupSlices`에 "이름→계정 카테고리 색" 함수를 넘긴다. 색 배정:
   - 두 번에 나눠 정한다. 먼저 모든 조각이 큰 것부터 자기 카테고리 색이 비어 있으면 받는다.
   - 그다음에 색이 겹쳤거나 목록에 없는 이름이 남은 분류색 6개에서 받는다(DEC-125의 "한 도넛에서 겹치지 않음" 유지). 한 번에 정하면 큰 조각이 빌린 색이 작은 조각의 자기 색을 가져갈 수 있다.
   - 남은 색이 없으면 작은 조각부터 '그 외'로 묶고 계정 카테고리 색을 쓸 때의 '그 외'는 `--c-ink`를 쓴다. 기본 카테고리와 '미분류'도 묶일 수 있다.
   - '휴식'은 지금처럼 줄무늬이고 분류색을 쓰지 않는다(DEC-164).
   - 로그아웃, 카테고리 읽는 중·실패는 고정 표를 쓰고 '그 외'까지 지금 동작 그대로다.

**DEC-353 비활성 이유를 보인다.** `TbButton` 한 곳에서 한다.
1. `disabled`이고 `disabledReason`이 있고 `loading`이 아니면 버튼 바로 뒤에 이유 글을 보인다(`--t-caption`, `--c-muted`, 줄바꿈 허용, `flex-basis: 100%`, `grid-column: 1 / -1`). 버튼의 `aria-describedby`가 이 글을 가리킨다. 버튼 안에는 넣지 않는다(이름·높이 유지).
2. `disabled-reason`을 넘기지 않는 버튼은 DOM과 스타일이 지금과 같아야 한다. 루트를 하나로 그릴지 둘로 그릴지는 값이 비었는지가 아니라 속성을 **넘겼는지**(`disabledReason !== undefined`, 기본값 `undefined`, `TbButton.vue:13`)로 정한다. 막힘이 없을 때 호출부는 `undefined`가 아니라 `''`를 넘긴다.
3. 넘기는 버튼은 활성·비활성이 바뀌어도 `button` 요소가 새로 만들어지지 않아야 한다(포커스 유지). 이유 글 요소는 보이지 않을 때도 자리에 두고 숨긴다. 루트가 둘이 되므로 `class`·`id`·이벤트는 `button`(`a`)에 직접 넘기고, `TbButton`은 `focus()`를 노출한다. `RecordSave.vue`는 `$el` 대신 이것을 쓴다. 루트가 둘이면 부모의 scoped CSS가 닿지 않으므로 해당 호출부는 `:deep()`으로 고친다(예: `TwoFactorSetup.vue`의 `> .tb-button`).
4. 같은 버튼 줄에서 같은 이유를 여러 버튼이 넘기면 한 버튼만 보인다. 나머지는 `reasonHidden`(새 속성)으로 낭독 연결만 남긴다.
5. 한 줄로 고정된 flex 줄은 `flex-wrap: wrap`을 더해 이유가 아래 줄로 가게 한다. 23줄을 하나씩 확인한다.

**DEC-354 검색 결과와 탭 입력.**
1. 기록 결과는 그 기록으로 간다. 목적 화면은 목록을 읽은 뒤 `[data-id]`로 찾아 스크롤하고, 포커스는 `body`(또는 DEC-350이 옮긴 `#main-content`)에 있을 때만 옮기며 쿼리에서 식별자를 지운다(`EventListView`의 선례).

| 종류 | 경로 | 화면이 할 일 |
|---|---|---|
| 경력 프로젝트 | `/work/career?tab=career&id=` | 카드(`section`, `CareerDocsView.vue:500`)에 `data-id`·`tabindex="-1"` |
| 포트폴리오 | `/work/career?tab=portfolio&id=` | 행(`div`, `CareerDocsView.vue:599`)에 `data-id`·`tabindex="-1"` |
| 경력 활동 | `/career/activities?id=` | 유형 거르기에 가려지면 '전체'로 |
| 지원 기록 | `/career/applications?id=` | 읽은 목록(`items`)으로 있는지 판단한다. 있으면 끝난 지원은 `showClosed`를 켜고, 단계별(board) 보기로 바꾼 뒤 `data-id`를 찾는다 |
| 보고서 | `/work?project=&from=&to=` | 키 `wd-{프로젝트}-{시작}-{끝}`을 **뒤에서부터** 푼다(끝의 `YYYY-MM-DD` 두 개, 프로젝트 ID에는 하이픈이 있을 수 있다). 프로젝트·기간(직접 입력)을 채우고 초안을 연다. 키 모양이 다르면 `/work`만 연다 |

   찾는 기록이 없으면 "찾는 기록이 없어요. 지워졌을 수 있어요."를 `role="status"`로 보이고 목록을 그대로 둔다. 같은 화면에 있을 때 다시 검색해 눌러도 동작하게 쿼리를 감시한다.
   - 검색 결과의 `id`는 저장 행의 id다(`SearchController.java:44-49`). 경력·활동·지원 화면 API도 같은 저장소를 읽는다(`WorkController.java:62`, `CareerController.java:30,44`).
   - `CareerDocsView`에는 쿼리→탭, 탭→쿼리 감시가 이미 있다(`:56-57`). 그대로 두고 `id` 감시와 `id`만 지우는 처리(`tab`은 남김)를 더한다. 항목은 보이는 패널 안에서만 찾는다.
   - 보고서 초안에 고친 내용이 있으면(`ProjectReportPanel.vue:31`의 `edited`) 다른 초안을 열기 전에 `tbConfirm()`으로 묻는다. 취소하면 프로젝트·기간·글을 그대로 둔다. 묻지 않고 덮지 않는다.
2. 경력 프로젝트 검색은 `role`·`duties`·`stack`·`achievements`도 비교한다. `achievements`는 목록이라 이어 붙여 비교한다. `SearchController`의 검색에서만 넓히고, 공용 `FeaturePage.of`를 쓰는 다른 목록과 응답 모양은 바꾸지 않는다. 지금 `FeaturePage.of`가 하는 검색어 200자 확인(`FeaturePage.java:16`)은 그대로 남긴다.
3. 채팅 검색의 `다시 검색`·`다시 시도`·`더 보기`는 `aria-busy`로 두 번 누름을 막고(`disabled`를 쓰지 않음), 누른 버튼이 없어져 포커스가 `body`로 빠졌을 때만(`listFocus`처럼) 새 첫 결과, 없으면 검색 칸으로 옮긴다. 실패 안내의 버튼은 글자가 두 줄로 나뉘지 않는다(버튼 전체가 다음 줄로 간다).
4. `TbTabs`에 `keepMounted`를 더한다. 한 번 연 패널은 `hidden`으로 남는다. 열지 않은 패널은 만들지 않는다. 경력 문서는 이것을 켜고 `:key="session.userId"`로 계정이 바뀌면 새로 만든다. 탭 유지를 위해 저장소에 쓰지 않는다. 로그인 만료 보관은 `input-safety` 설계를 따르며 만든 링크·비밀번호는 담지 않는다. 다른 화면으로 나가거나 새로 고치면 지금처럼 사라진다(IMP-110 ⑤의 범위는 탭 바꾸기).
   - 패널이 함께 남아도 id는 겹치지 않는다(버전 패널은 `versions-{문서}`, `DocumentVersionPanel.vue:59`. 이력·링크 패널은 하나뿐).
   - 버전·링크 패널은 처음 그릴 때만 목록을 읽는다(`DocumentVersionPanel.vue:34`, `PortfolioLinkPanel.vue:49`). 두 패널에 `active` 속성을 더해 다시 켜질 때 `load()`한다. 입력 값, 만든 링크, 고른 비교 대상은 그대로 둔다(지금 `load()`는 `resetCompare()`를 부르므로, 고른 버전이 목록에 남아 있으면 유지한다). 읽는 동안 입력 칸을 떼지 않는다.

**DEC-355 `ACTUAL` 항목과 새벽 루틴.**
1. 취소가 아니고 시작·끝 시각이 있으며 끝이 시작보다 늦은 `ACTUAL` 플래너 항목(통계와 같은 조건, `InsightService.java:64-66,171-178`)은 오늘 화면·일간·주간 타임바의 **실제** 줄과 '계획 대비 실제' 합계에 넣는다. 이미 읽는 블록 조회 결과에서 만들고, `timedBlocks`(계획)는 바꾸지 않는다.
   - `useDayData`의 `records`에 `{ id: 'item:'+id, title, state: 'COMPLETED', startedAt, endedAt, pauses: [], fromItem: true }`로 더한다. 시각은 ISO 문자열(`instantAt` 결과를 `toISOString()`)이고, 타이머 기록과 같은 "그 하루에 걸침" 조건을 쓴다.
   - 기록 상세가 없으므로 `?recording=` 링크를 만들지 않는다. 주간 블록은 `?date=`만 연다.
   - 일간의 '실제 기록' 목록(`PlannerDailyView.vue:131-132`)에서 `fromItem` 행은 링크 없는 글로 적는다. 타임라인의 `fromItem` 블록도 링크를 달지 않는다.
   - 실제 상태는 블록 조회의 로딩·실패도 포함한다. `HomeView.vue:72`의 `actualState`에 `blocksStatus`의 로딩·실패를 더하고, `PlannerDailyView.vue:67-68,130`의 시간표·빈 상태 판단도 같게 한다.
   - 블록 조회가 실패하면 실제 합계도 완전하지 않으므로 0이나 부분 합을 확정값처럼 보이지 않고 실패·다시 시도를 보인다.
2. 새벽 루틴: 계정의 하루 시작 시각이 0시보다 늦고 루틴 시각의 '시'가 그보다 이르면 루틴 화면에 "다음 날 02:00"으로 적는다. 시간표에는 루틴을 새로 그리지 않고, 정렬 순서도 바꾸지 않는다. 앞으로 루틴을 시각순으로 늘어놓는 곳은 이 루틴을 하루 끝에 둔다.

## 6. 화면

- 상태: 새 화면은 없다. 검색 이동은 목적 화면의 로딩이 끝난 뒤 찾고, 읽기 실패면 그 화면의 실패·다시 시도를 그대로 보이며 다시 읽은 뒤 찾는다. 로그인 전에는 기록 검색 결과가 없다(지금과 같음). 도넛·실제 줄의 빈 상태 문구는 지금 그대로다.
- 키보드: `TbTabs`로 옮긴 4곳은 Tab으로 고른 탭에 들어가고 ←→·Home·End로 바로 바꾼다. 화면 이동 뒤 Tab은 본문 첫 조작부터다. 플래너 템플릿 이름 버튼은 Enter·Space로 고른다.
- 390·320px: 탭 줄은 `TbTabs`의 가로 스크롤을 쓴다. 비활성 이유는 줄바꿈한다. 견본 4개는 한 줄에 44px씩 둔다. 문서 전체의 가로 스크롤이 없어야 한다.
- 고대비·강제 색상: 체크 모양과 `aria-current` 행이 구분돼야 한다.
- 눈에 띄는 변화: 탭 4곳이 밑줄 탭 모양이 된다. 템플릿 색과 도넛 색이 달라진다. 비활성 버튼 아래에 이유가 늘 보인다. 통계에만 있던 실제 시간이 타임바에도 보인다. 분류가 많으면 도넛의 '그 외'로 묶이는 조각이 늘 수 있다.

문구(영어는 `tr()` 사전에 같이 넣는다. 이미 있으면 다시 넣지 않는다)

| 한국어 | English |
|---|---|
| 다음 날 {time} | Next day {time} |
| 찾는 기록이 없어요. 지워졌을 수 있어요. | We couldn't find that record. It may have been deleted. |
| 친구 구역 | Friends sections |
| 공유 파일 보기 | Shared file view |
| 파랑·노랑·보라·청록 | Blue·Yellow·Purple·Teal |

## 7. API

- 새 경로 없음. `GET /api/search`는 경력 프로젝트의 일치 칸만 늘고 요청·응답 모양은 같다. 검색 API 명세에 비교 칸을 적는다.
- 관리자 API는 건드리지 않는다.

## 8. 저장

새 표·Flyway·설정 키 없음. 계정 삭제·내려받기·백업·휴지통에 영향 없다. 템플릿 색의 저장 값은 그대로라 자료 이전이 없다.

## 9. 고칠 파일·시험·수용 기준·배포

### 고칠 파일

| 결정 | 파일 |
|---|---|
| 350 | `FE/router/scrollTop.mjs`, `FE/App.vue`, `FE/admin/RootAdmin.vue` |
| 351 | 탭 4개 화면, `SharedFilesView.vue`, `EventListView.vue`, `PlannerTemplatesView.vue`, `FE/styles.css` |
| 352 | `FE/styles.css`(`.tpl-dot`·`.tpl-bar`), 템플릿 두 화면, `donut.mjs`, `StatsBoardView.vue`, `StatsDailyView.vue`, `PlannerMonthlyView.vue` |
| 353 | `TbButton.vue`, `RecordSave.vue`, `disabled-reason` 호출부(필요한 곳만) |
| 354 | `recordSearch.mjs`, `SearchPanel.vue`, `CareerDocsView.vue`, `CareerActivitiesView.vue`, `JobApplicationsView.vue`, `ProjectReportPanel.vue`, `DocumentVersionPanel.vue`, `PortfolioLinkPanel.vue`, `TbTabs.vue`, `BE/records/SearchController.java` |
| 355 | `dayData.js`, `weekData.js`, `DayTimeline.vue`, `HomeView.vue`, `PlannerDailyView.vue`, `RoutineListView.vue` |
| 문서 | `DESIGN.md`(비활성 이유 표시, `TbTabs` 유지 속성, 거르기·보기 버튼 묶음 예외, 변경 이력), 사전, 검색 API 명세, 설계 12, backlog |

`SettingsFormStyleView`·`CareerDocsView`·`EventListView`·`SearchPanel`은 2026-12-29의 다른 설계(계정 저장, 날짜 표시 등)도 고친다. 먼저 들어간 쪽 위에서 고친다.

### 시험

- `route-scroll-top`: 포커스를 잃었을 때만 옮김, 같은 경로·첫 진입·실패 제외.
- `tb-controls`: 이유 글이 보이고 `aria-describedby`가 가리킴, 비활성 전환에 같은 `button` 유지, 이유를 안 넘기면 단일 루트, `reasonHidden`, `keepMounted`.
- `selection-state-q33`·`selection-aria-pressed-filters`·`settings-automation-tabs`: 옮긴 탭의 소스 모양에 맞춰 고친다.
- `stats-donut`(와 `stats-screens`): 사용자 색, 겹침, 6색 초과, 휴식, 카테고리 실패.
- `search-records`: 경로 5종, 키 풀기, 없는 기록. 백엔드 `SearchTypesTest` 옆에 경력 칸 일치와 남의 기록 제외.
- `today-view`·`plan-actual-widget`·`account-wall-clock`: `ACTUAL` 항목의 실제 줄·합계, 취소·시각 없음 제외, 하루 시작 4시.
- 새벽 루틴 표시: 시작 0시는 그대로, 시작 4시의 02:00·04:00.
- 지금 마크업을 고정한 시험도 함께 확인한다: `work-template-save-conflict`(`cat-swatch`), `support-ticket-types-view`(`policy-row`), `document-versions`·`portfolio-links`·`portfolio-link-app`·`portfolio-bundles`·`portfolio-items`(경력 문서), `friend-sent-home-copy`·`confirm-share`(친구), `confirm-work`·`tb-modal-batch5`·`touch-targets-imp026`.

### 수용 기준

1. 키보드로 링크·버튼을 눌러 화면이 바뀌고 그 요소가 사라지면 포커스가 본문에 있다. 남아 있으면 그대로다.
2. 옮긴 탭이 화살표·Home·End로 동작하고, 경력 문서에서 탭을 오가도 적던 버전 이름·링크 입력·만든 링크가 남는다. 계정을 바꾸면 없다.
3. 템플릿 견본 4개가 서로 다른 색과 색 이름을 갖고 누름 영역이 44px다.
4. 도넛 색이 카테고리 색과 같고(겹치는 경우 제외) 한 도넛에 같은 색이 없다.
5. 비활성 이유가 화면에 보이고, 1440·390·320px에서 버튼 줄이 깨지지 않는다.
6. 검색 결과 5종이 그 기록을 연다. 역할·담당 업무·기술·성과의 낱말로 경력이 찾아진다.
7. `ACTUAL` 항목이 타임바와 합계에 통계와 같은 시간으로 보인다(겹친 시간은 화면 합계에서 한 번).

### 배포와 되돌리기

프런트와 백엔드를 따로 배포해도 된다. 저장 값이 바뀌지 않아 코드를 되돌리면 이전 화면이 된다. 결정마다 커밋을 나눠 하나만 되돌릴 수 있게 한다.

### 앞 설계에서 고칠 문장

- `2026-12-29-record-timeline-design.md:167`의 "실제·기록 중 → `/planner/daily?date=화면 날짜&recording=ID`"에 "플래너 `ACTUAL` 항목에서 온 실제 블록은 `recording` 없이 `?date=`만 연다"를 더한다.
- `2026-12-29-timeline-editing-design.md`: "플래너 `ACTUAL` 항목에서 온 실제 블록(`fromItem`)은 타이머 기록이 아니다. 실제 블록에 붙이는 조작(상세·편집·이어 기록)에서 뺀다"를 더한다.

## 10. 남은 확인

- NOT_RUN: 브라우저 동작, 화면 낭독기(이동 뒤 낭독, 이유 글, `aria-current`), Windows 강제 색상, Safari·iOS·Android 실기기, 200% 확대.
- 확인 안 함: 견본 10px가 실제 화면에서도 그런지, 알림 등 다른 곳의 루틴 시각 표시, 사전에 색 이름이 이미 있는지.
- 사용자 검토가 필요한 선택: 도넛 색 변화(예: 기본 '공부'는 잉크에서 보라로, '건강'은 노랑에서 초록으로), 비활성 이유를 늘 보이기, 거르기 묶음을 라디오로 바꾸지 않기.
