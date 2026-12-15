# 결정·근거·인수인계 메모

- 현재 확인된 구현/설정: 브랜치 `feat/pr-11-selection-aria`(시작 main `3ac0261`, 코드 HEAD `9be262b`). 코드 커밋 3개: `05c6c8b`(묶음 A, `.filter` 8곳 `aria-pressed`), `edf53e7`(묶음 B·C, `aria-current` 2·`aria-pressed` 7·탭 3, 새 영어 문구 3), `9be262b`(묶음 D, `radiogroup` 5·공개 범위 `role="group"`+`aria-pressed`, 새 영어 문구 1). 합계 26묶음·22개 파일. 항목별 분류·결정·한계는 아래 Task 1~5.
- 선택한 대안/이유: 07 RUN-303 기준을 따랐다(토글=`aria-pressed`, 하나만 고르기=`radiogroup`+`radioKeys`, 현재 위치=`aria-current`). 탭 3곳은 저장소 선례(`FocusView`·`SharedFilesView`·`LegalViewerView`)대로 `role="group"`+`aria-pressed`로 하고 정식 `tablist`는 후속으로 미뤘다. 경력 문서 공개 범위는 `radioKeys`의 `click()`이 `private`에서 공유 목록을 비우므로 라디오가 아니라 `aria-pressed`로 했다. 선택이 0개일 수 있는 색 견본 3곳은 roving tabindex가 깨져 고치지 않았다.
- 오탐/예외와 근거·승인 상태: 오탐 제외 없음. 브라우저 확인에서 실패로 나온 2개 항목(`/community/ranking`의 `aria-current` "정확히 하나" 기대)은 그 화면이 탭 목록에 없어 시험 기대가 틀린 것이다. 기대를 고친 뒤 다시 돌리지 않았고 화면 값(aria·클래스 모두 없음)을 읽은 해석이므로 REVIEW로 읽는다. `TimerRecordingTest.serverInstantsAreMillisecondsSoTargetEndIsExact`의 결과는 verification.md "문서·전체 검증" 절.
- 다음 작업·미확인: backlog IMP-033 (1)~(15). 화면 낭독기, Safari·iOS·Firefox·실기기·Electron·Capacitor, 200% 확대, 호버 상태 비교는 NOT_RUN. 푸시·PR 생성은 하지 않았다.
- 마지막 실행 명령·종료 코드·증거 경로: verification.md "Task 5" 표(브라우저)와 "문서·전체 검증" 표. 스크린샷 50장은 `screenshots/pr11-*.png`(추적 안 됨).
- 완료한 체크리스트 항목과 남은 작업: checklist.md.
- 중단 원인과 재개 시 첫 명령: 중단 없음. 이어서 하려면 `git log --oneline 3ac0261..HEAD`와 `bash .claude/skills/timeflow-dev-cycle/scripts/verify.sh`.
- 사용자 변경과 자체 변경 구분: 사용자의 미커밋 변경(`graphify-out/`·`screenshots/`)은 건드리지 않았다. 자체 변경은 위 코드 커밋 3개와 문서 커밋(07 v1.126, 10 v1.92, backlog 수정일 2026-12-15, 이 폴더). 01은 PR-11 후속 문장이 없어 바꾸지 않았다.

---

# Task 1 재집계 (2026-12-15, 읽기 전용 감사. 코드·시험·문서 변경 없음)

기준: HEAD `3ac0261`(브랜치 `feat/pr-11-selection-aria`). 기준 문서는 07 RUN-302·RUN-303, 10 7-2절 "PR-11 후속(다른 선택 버튼)" 행, 이전 작업 기록(`2026-12-12-IMP-026-PR-11-터치-선택상태`, `2026-12-14-PR-11-후속-정리`), `utils/radioKeys.mjs`, `tests/selection-state-q33.test.mjs`, 루트 DESIGN.md(420행 선택 항목은 `aria-selected` 또는 `aria-pressed`, 446행 현재 위치는 `aria-current="page"`).

## 1. 센 방법(실행한 명령)

모든 명령은 `frontend/src`에서 실행했다(`rg` 대신 `grep -rnE`, `--include='*.vue'`).

1. `grep -rnE ":class=\"\{[^}]*\b(selected|active|on|current|is-active|is-selected|chosen|checked)\b[^}]*\}" --include='*.vue' .` → 객체 꼴 클래스 96줄·56개 파일(aria가 이미 있는 것 포함).
2. 같은 의미의 다른 꼴: `grep -rnE "(\? *'(selected|active|on|current|is-active|is-selected)'|'(selected|active|on|current)' *:|\"(selected|active|on)\" *:)" --include='*.vue' --include='*.js' --include='*.mjs' .` → 선택 버튼 없음(`PlannerYearlyView`의 상태 문자열, `appearance.js`의 dataset 값뿐).
3. 정적 클래스: `grep -rnE "class=\"[^\"]*\b(selected|active|on|picked)\b[^\"]*\"" … | grep -v ":class"` → `PatternAdminTable.vue:12`·`PatternListDetail.vue:14`·`PatternTimetable.vue:22`(`class="selected"` 고정), `SettingsThemeView.vue` 미리보기 장식(`pv-nav active`·`pv-seg i.on`, 낭독 대상 아님).
4. 클래스 문자열 조립·함수 반환: `grep -rnE "(class=|className|class:)[^\n]*(\`|\+)[^\n]*(selected|active|on|picked)"`, `grep -rnE ":class=\"[a-zA-Z_.]+\([^\"]*\)\""` → 선택 관련 없음(`stateClass`는 배지 색).
5. DOM 직접 조작·렌더 함수: `grep -rnE "classList\.(add|toggle|remove)|setAttribute\('class'|\.className"` → 0건. `h(`·`createVNode`는 `AppIcon.vue`뿐. `v-html`은 `HomeView.vue:108` 제목 한 곳(선택 아님).
6. 모든 `:class` 객체의 키 이름 전수(파이썬 한 줄 스크립트)로 `selected·on·active·picked·chip-on·record-on` 외에 선택처럼 쓰이는 키를 찾았다. 나머지(`done·ok·warn·today·open·mine·filled·next·sla-over·danger·collapsed·unread·changed·written·locked·out·pinned·editing·dragging·closed`)는 상태 표시·배지·열림이라 각각 `grep`으로 사용처를 열어 봤고 선택 버튼은 없었다(`pinned`는 `aria-pressed` 있음, `open`·`collapsed`는 `aria-expanded`).
7. CSS 선택자: `grep -rnE "(selected|\.active|\.picked|chip-on|is-active|\.on)\b" --include='*.css' .`와 `.vue` `<style>` 블록. 선택을 칠하는 클래스는 `selected, active, picked, on, chip-on, current(PlannerYearlyView 달력 장식)`뿐이다. `design-system/components.css:126-127`이 `:is(.segmented-tab, .tabs, .filter, .compose-tabs) > button`의 `.selected`·`[aria-selected='true']`·`[aria-pressed='true']`를 같은 모양으로 칠하므로 aria만 달아도 모양은 그대로다.
8. 판정 스크립트(저장소 밖 임시 파일): 모든 `.vue`의 여는 태그(여러 줄·따옴표 안 `>` 처리)를 뽑아 `:class`에 선택 키가 있으면 같은 태그에 `aria-(pressed|checked|selected|current)`나 `role=(radio|tab|option|switch…)`가 있는지 표시했다. 결과 107개 태그: aria 있음 49, 없음 58.
9. 스크립트 결과가 1번 grep(`selected` 67줄)를 다 덮는지 대조: 빠진 5줄은 여러 줄 태그의 `:class` 줄이라 태그 시작 줄로 이미 들어 있었다(`CommunityCreateModal` 87·103, `ListFilterBar` 61, `CalendarView` 138, `SettingsEnvView` 88).
10. 클래스 없이 `:style`로만 선택을 칠하는 버튼: 여러 줄 태그를 파싱해 `:style`에 `===`·`includes(`와 `click`이 있는 태그를 찾음 → `EventListView.vue:361` 색 견본(이미 `aria-label`+`aria-pressed`), `CareerDocsView.vue:548` 불투명도(이미 aria). 새 대상 없음.
11. 읽은 뒤 확인한 것: 각 대상의 스크립트(`ref`·`computed` 값, 배열 길이), `ListFilterBar` 사용처(14개 화면), `SubPageHeader` 사용처(7개 화면), `SettingsMenu.vue` 사용처(없음), `SelectionState` 시험 방식, `node_modules/@vue/{compiler-sfc,server-renderer}`(실제 렌더 시험 가능; `tests/portfolio-attachment-panel.test.mjs`가 `createSSRApp`·`renderToString` 선례).

## 2. 10 문서 "21개 파일 30개"와 비교

- **재현됨**: 위 8번 결과에서 `<button>` 태그 + `selected:` 객체 꼴 + aria 없음을 세면 정확히 **21개 파일, 30개 태그**다. 즉 10 문서의 수는 "여는 태그(`v-for` 한 줄은 1개)" 단위이고 `<label>`(8개, 아래 d)·`active`·`picked`·`chip-on` 꼴·정적 `class="selected"`는 센 적이 없다.
- 이번 재집계(의미 묶음 단위, 화면에서 한 묶음 = 버튼들이 한 줄로 모인 것): 선택 신호가 있는데 aria가 없는 곳은 **37개 파일, 46개 묶음(선택 컨트롤이 아닌 7곳은 제외)**, 이 중 **고칠 대상 29개 묶음·25개 파일**(고치지 않음 권장 제외하면 26개 묶음·22개 파일). 렌더되는 버튼 수로 보면 (a) 54개 + `ListFilterBar` 동적, (b) 28개, (c) 9개다(`v-for`라 태그 30개가 실제 버튼 약 90개).
- 차이의 원인: ① 태그 수가 아니라 묶음 수로 셈 ② `<label>` 라디오 8개 묶음(소스상 네이티브 `input[type=radio]`이며 낭독기는 NOT_RUN)을 d로 분리 ③ 다른 클래스명(`active`·`picked`·`chip-on`)과 정적 클래스, `ListFilterBar`처럼 한 태그가 14개 화면에 퍼지는 공용 컴포넌트를 따로 밝힘.

## 3. 분류 표

분류: a=보기·필터 토글(`aria-pressed`) · b=하나만 고르기(`radiogroup`/`radio`/`aria-checked`+`radioKeys`) · c=탭(패널 전환) · e=현재 항목·현재 위치(`aria-current`, DESIGN.md 446행. 과제 분류로는 d 안의 "aria-current가 맞는 것"이지만 고치는 대상이라 e로 따로 센다) · d=고치지 않음.
크기: S=한 파일 속성 몇 개 · M=공용 컴포넌트·키보드 추가·여러 줄 · L=구조 변경.

### 3-1. 고칠 대상

| 번호 | 파일:줄 | 묶음 선택자·설명 | 버튼 수 | 분류 | 근거·위험 | 크기 |
|---|---|---|---|---|---|---|
| 1 | `components/ListFilterBar.vue:57` | `.filter` v-for g(검색·필터 막대) | 동적(그룹×옵션) | a | 공용 컴포넌트, `NotificationsView·TaskListView·ProjectCanvasView·AdminUsersView·MyPostsView·RoutineListView·MemoInboxView·WorkWikiView·MoneyLogView·AddressBookView·EventTemplatesView·EventListView·DdayManageView·SharedFilesView` 14개 화면에 한 번에 퍼진다. 그룹에 `label` 값이 없다(주석엔 있으나 실제 `groups`는 `{id, all, options}`) → `role="group"`+이름을 못 달고 버튼마다 `aria-pressed`만 단다. 첫 옵션이 "담당 전체·라벨 전체·우선순위 전체"라 항상 하나가 눌린 상태라 pressed가 맞다 | M |
| 2 | `components/SidePanel.vue:51` | `.filter` notifFilter(`전체`·`안 읽음`) | 2 | a | 보기 거르기. 단순 | S |
| 3 | `views/ScreenDirectory.vue:38` | `.filter` phaseTabs | 6 | a | 거르기, 항상 하나 눌림 | S |
| 4 | `views/admin/AdminBillingView.vue:50` | `.filter` STATES | 6 | a | 거르기. 선례: `AdminAuditView`·`AdminCsView`가 `role="group"`+`aria-label`+`aria-pressed` | S |
| 5 | `views/diary/DiarySummaryView.vue:76` | `.filter` PRESETS(기간) | 6 | a | 기간 거르기. `직접 지정`(`custom`)은 날짜를 손으로 고쳐도(`onManualDate`) 켜지고, 누를 때마다 `applyPreset`이 날짜를 다시 계산함. 화살표 이동으로 날짜가 바뀌는 라디오보다 pressed가 안전 | S |
| 6 | `views/home/DdayView.vue:33-35` | `.filter` 3개 직접 나열(`전체 n`·`고정됨 n`·`지난 일정`) | 3 | a | 버튼 이름에 개수 변수가 들어 있어 이름은 그대로 두고 pressed만 | S |
| 7 | `views/home/HomeView.vue:130-131` | `.filter`(`보기`·`화면 편집`) | 2 | a | 화면 모드 전환. 편집 중에만 다른 버튼이 생김 | S |
| 8 | `views/planner/ProjectCanvasView.vue:177` | `.review.chip-on`(`지연만 보기`) | 1 | a | 켜고 끄는 진짜 토글 | S |
| 9 | `views/planner/ProjectCanvasView.vue:259` | `.filter` LABELS(카드 라벨, 여러 개 켜기) | 5 | a | 다중 선택 → 라디오 불가, pressed. 모달 안 | S |
| 10 | `views/stats/StatsBoardView.vue:106` | `.filter` RANGES | 3 | a | 기간 보기 | S |
| 11 | `views/stats/StatsCategoryView.vue:33` | `.filter` CATS(위쪽 분류) | 4 | a | 같은 파일 `.cat-compare`(71행)가 이미 pressed이고 같은 `active`를 공유 → 같게 맞춤 | S |
| 12 | `views/stats/StatsCompareView.vue:113` | `.filter` RANGES(일별·주별·월별) | 3 | a | 보기 | S |
| 13 | `views/stats/StatsGodlifeView.vue:97` | `.filter` RANGES | 3 | a | 보기 | S |
| 14 | `views/trash/TrashView.vue:39` | `.filter` TYPES(이름에 개수 변수) | 4 | a | 거르기 | S |
| 15 | `views/work/WorkReportView.vue:124` | `.toolbar` PERIODS(일간·주간·월간·연간) | 4 | a | `.toolbar .selected`(`styles.css:94`) 모양. 제목 `<b>`가 옆에 있어 `role="group"` 이름 후보 있으나 필수 아님 | S |
| 16 | `views/work/CareerDocsView.vue:531` | `.filter` VISIBILITY(나만 보기·링크가 있는 사람) | 2 | a | 값 고르기이므로 b처럼 보이나 `onVisibilityChange`가 `private`이면 공유 항목을 비우는 부작용이 있어 `radioKeys`(화살표로 옮기면서 `click`)가 의도치 않게 지울 수 있음. 그래서 b가 아니라 a | S |
| 17 | `views/planner/ProjectCanvasView.vue:254` | `.filter` PRIORITIES(높음·보통·낮음) | 3 | b | 값 하나, 항상 하나 선택(`draft.priority` 초기값 `normal`). 모달 안(화살표 키 충돌 없음). `radioKeys`·tabindex·`role="radiogroup"` 이름 `우선순위`(바로 위 `.section-label`이 있어 `aria-label`은 `tr('우선순위')`) | S |
| 18 | `views/settings/SettingsAutomationView.vue:64` | `.filter` AI_SCOPES(제목만·제목+집계값·본문 포함) | 3 | b | 값 하나. 항상 하나(`load()`가 보정). 같은 화면 `.ai-providers`는 단일 선택인데도 `aria-pressed`를 쓰고 있음(기존, 이번에 안 바꿈. 혼재 표시) | S |
| 19 | `views/settings/SettingsEnvView.vue:99` | `.filter` FONT_SIZES(작게·기본·크게) | 3 | b | 같은 파일 `.density-picker`가 이미 radiogroup, `radioKeys` import 이미 있음 → 가장 쉬운 b. `FONT_SIZES`가 객체라 `v-for="(f, key)"` | S |
| 20 | `views/share/SharePreviewView.vue:102` | `.filter` SHAPES(정사각형·스토리·카드형) | 3 | b | 값 하나, 항상 하나. 이름에 `tr` 필요(새 문구면 영어 사전 확인) | S |
| 21 | `components/ShareConsentModal.vue:31-32` | `.filter` 화면 공유·캠 공유 | 2 | b | 값 하나. 앞의 `<label>{{ tr('공유할 소스') }}</label>`는 `for`가 없어 이름으로 못 씀 → `aria-label` 필요. 모달 | S |
| 22 | `views/settings/SettingsAutomationView.vue:43-44` | `.tabs` 자동화 규칙·AI 연동 | 2 | c | 패널 전환(`v-if="tab === 'ai'"`). 화살표 키 없음. 아래 4절 판단 참고 | S |
| 23 | `views/settings/SettingsFormStyleView.vue:112-113` | `.tabs` 글양식·화면 구성 | 2 | c | 패널 전환. 같은 파일 `.domain-tabs`(126행)는 이미 pressed. 화살표 키 없음 | S |
| 24 | `views/work/CareerDocsView.vue:425` | `.tabs` TABS(경력기술서·이력서·자기소개서·포트폴리오·보안 설정) | 5 | c | 패널 전환. 화살표 키 없음 | S |
| 25 | `components/SubPageHeader.vue:43` | `.tabs.subpage-tabs`(router-link `custom` + button) | 동적(7개 화면) | e | 경로 이동이라 현재 위치 = `aria-current="page"`(DESIGN.md 446행). `isActive(t)`와 같은 조건. 선례 `AdminSettingsView`·`ChatWorkspace`가 `aria-current` 사용 | S |
| 26 | `views/work/WorkWikiView.vue:160` | `.wiki-item.active`(문서 목록 버튼) | 동적 | e | 목록에서 현재 문서를 가리키는 마스터 목록이라 `aria-current="true"`(선례 `ChatWorkspace.vue:187` 채팅방 목록) | S |
| 27 | `views/events/EventTemplatesView.vue:129` | `.cat-swatch.picked` 색 견본(`mint·purple·blue·amber`) | 4 | b(보류 권장) | 이름이 아예 없는 색 버튼. 영문 키가 화면 색(accent·foreground·slate·ochre)과 달라 이름을 새로 정해야 함(선례 `EventListView.vue:361`은 색 이름 + pressed) | M |
| 28 | `views/planner/PlannerTemplatesView.vue:198` | 같은 색 견본 | 4 | b(보류 권장) | 위와 같음 | M |
| 29 | `views/settings/SettingsCategoryView.vue:80` | `.cat-swatch.picked` 색 견본(6개, 값이 `var(--color-accent)`·hex) | 6 | b(보류 권장) | 이름 없음 + 수정 시 기존 카테고리 색이 견본에 없으면 선택 0개라 roving tabindex가 깨짐(`draft.color`가 임의 값) | M |

### 3-2. 고치지 않음(d)와 선택 아님

| 번호 | 파일:줄 | 설명 | 개수 | 이유 |
|---|---|---|---|---|
| 30 | `components/PersonaPicker.vue:26` | `label.persona-option.selected` | 묶음 1 | 안에 네이티브 `input[type=radio]`(`fieldset`+`legend`)가 있어 이미 선택이 낭독됨. `.selected`는 모양만 |
| 31 | `components/QuickCapture.vue:83` | `label.quick-time.selected` | 묶음 1 | 네이티브 radio + 바깥 `role="radiogroup"` 이미 있음 |
| 32 | `components/ResumeTemplateEditor.vue:79` | `label.resume-template-option.selected` | 묶음 1 | 네이티브 radio + `fieldset` |
| 33 | `views/career/CareerDashboardView.vue:94` | `label.goal-option.selected` | 묶음 1 | 네이티브 radio + `fieldset` |
| 34 | `views/settings/SettingsEnvView.vue:70` | `label.locale-option.selected`(표시 언어) | 묶음 1 | 네이티브 radio + `fieldset`. 같은 파일 19번(글자 크기)과 구분 |
| 35 | `views/settings/SettingsThemeView.vue:102` | `label.option-card.selected`(표면 모드) | 묶음 1 | 네이티브 radio + `fieldset` + `legend`. 체크 아이콘·`aria-describedby`까지 있음 |
| 36 | `views/settings/SettingsThemeView.vue:118` | `label.option-card.accent-card.selected`(색상 분위기) | 묶음 1 | 위와 같음 |
| 37 | `views/settings/SettingsThemeView.vue:127` | `label.custom-row.selected`(직접 고른 색) | 묶음 1 | `input[type=color]`는 선택/비선택 상태가 없고 `details`로 열림이 알려짐. 애매 → 보류(상태를 억지로 추가하지 않음) |
| 38 | `components/patterns/PatternAdminTable.vue:12` | `.filter > button.selected` 정적 | 3 | 시연용 화면 뼈대(`ScreenDetail`), `click` 없음, 선택이 바뀌지 않음 |
| 39 | `components/patterns/PatternListDetail.vue:14` | 같은 정적 `.filter` | 3 | 위와 같음 |
| 40 | `components/patterns/PatternTimetable.vue:22` | `.toolbar > button.selected` 정적 | 2 | 위와 같음 |
| 41 | `components/patterns/PatternChat.vue:21` | `div.chat-thread.active` | 동적 | `div`에 `@click`만 있어 키보드로도 못 누름(별도 접근성 문제). 시연 뼈대라 aria만 달아 의미 없음 |
| 42 | `views/events/EventListView.vue:295` | `.row.picked` 목록 행 | 동적 | 행 자체가 `role="button"`이고 누르면 상세가 열림. 토글이 아니라 "마지막으로 누른 행" 표시라 의미가 애매 → 보류(필요하면 `aria-current` 후속) |
| 43 | `views/planner/PlannerTemplatesView.vue:170` | `.row.picked` | 동적 | 행이 `div @click`(키보드 불가). 위와 같음 |
| 44 | `views/tasks/TaskListView.vue:80` | `.row.picked`(`t.id === activeId`) | 동적 | 클릭 시 `router.push`라 `picked`는 거의 의미 없음. 보류 |
| 45 | `components/patterns/PatternListDetail.vue:21` | `.row.picked` | 동적 | 정적 시연 |
| 46 | `views/settings/SettingsMenu.vue:14` | `button.active` 현재 설정 구역 | 동적 | **어디서도 import하지 않는 죽은 파일**(`router/settingsSections.js`는 `SettingsMenuView`를 가져옴, 06 문서 911행도 같은 설명). 고치지 않고 삭제 후보로만 적음 |
| 47 | `views/planner/PlannerDailyView.vue:99` | `.record.record-on` | 1 | 선택이 아니라 기록 중 표시이고 버튼 이름이 `지금부터 기록`↔`기록 종료`로 바뀌어 상태가 글로 전달됨 |
| 48 | `views/routines/RoutineListView.vue:326` | `.week-dots i.on` | 장식 | 막대 점(`title`만). 선택 컨트롤 아님 |
| 49 | `views/planner/PlannerTemplatesView.vue:187` | `i.tpl-bar` + 색 이름 | 장식 | 선택 아님 |
| 50 | `views/community/ChallengeView.vue:232-233` | `picked ? 'primary' : 'button-secondary'` | 2 | 변수 이름만 `picked`. 버튼 강조이고 `disabled`로 상태가 전달됨 |
| 51 | `views/work/WorkWikiView.vue:192` | `AppIcon.filled` | 1 | 별 아이콘 채움, 장식 |
| 52 | `features/chat/views/ChatWorkspace.vue:238·241` | `chat-presence-active` | 2 | 접속 표시 글자 옆 점, 글(`presenceLabel`)로 전달 |
| 53 | `views/stats/StatsCategoryView.vue:41` | `current.change >= 0 ? 'ok' : 'warn'` | 1 | 배지 색, 글 `+n%`로 전달 |

### 3-3. 이미 aria가 있는 49개 태그(확인만)

`aria-pressed`·`aria-current`·`role="radio"`·`aria-selected` 중 하나가 같은 태그에 있다. 예: `AdminAuditView`·`AdminContentView`·`AdminCsView`·`AdminModerationView`·`AdminNoticesView`·`CareerActivitiesView`·`JobApplicationsView`·`FocusView`·`LegalViewerView`·`SharedFilesView`(4곳)·`StatsDailyView`·`WorkRecords`·`PostComposer`·`CalendarView`·`ChatWorkspace`·`SettingsAutomationView`(57·89·118)·`SettingsEnvView`(81)·`SettingsFormStyleView`(126·139)·스위치류(`on`). 이 중 `.tabs`·`.filter`가 단일 선택인데도 `aria-pressed`를 쓰는 선례가 많다(`FocusView`·`SharedFilesView` `.tabs`·`LegalViewerView`·`SettingsAutomationView .ai-providers`).

## 4. 판단 메모

- **선례가 둘로 갈려 있다**: RUN-303은 "값 하나 고르기 → radio", 그 전에 만든 화면은 값 고르기·탭도 `aria-pressed`+`role="group"`+`aria-label`이다. 이번에는 RUN-303 기준을 따르되, 선택이 없을 수도 있거나(`custom`) 화살표 이동이 부작용을 부르는 곳(16번 공개 범위)은 a로 두었다.
- **탭(c) 22·23·24번**: 정식 `tablist`/`tab`/`tabpanel`은 패널에 `id`·`aria-controls`·`aria-labelledby`와 화살표 키(`radioKeys`는 `role="radio"`만 찾으므로 못 씀, 새 도우미 필요)를 요구한다. 현재 화살표 키는 없다. 저장소에서 같은 `.tabs`를 이미 `aria-pressed`+`role="group"`으로 낭독하는 선례(`FocusView`·`SharedFilesView`·`LegalViewerView`)가 있어, **이번 PR은 선례대로 `aria-pressed`(+`role="group"`·`aria-label`)로 하고 정식 tablist는 후속**을 권장한다. 이 선택은 컨트롤러가 정해 주세요(정식 tablist를 원하면 새 키 도우미와 패널 연결이 필요해 크기 L).
- **공용 컴포넌트 1·25번**: 한 번 고치면 14개/7개 화면에 퍼지므로 실제 렌더 시험(`createSSRApp`+`renderToString`, `tests/portfolio-attachment-panel.test.mjs` 선례) 한 번이 효과가 크다. `SidePanel`·`SubPageHeader`는 `vue-router`·store를 import해서 SSR 렌더에 모의가 필요할 수 있다(위험).
- **번역**: `aria-label`에 새 한국어 문구를 쓰면 `tr()`+영어 사전(`i18n-dictionary.test.mjs`)을 맞춰야 한다. 이미 사전에 있는 문구(`우선순위`, `표시 언어` 등)를 재사용하면 줄일 수 있다.
- **라디오 위험**: ① `radioKeys`는 화살표로 `focus()+click()`하므로 `click`에 부작용이 있는 곳은 부적합(16번). ② 선택이 0개일 수 있는 곳은 roving tabindex가 깨짐(5번, 29번). ③ 이름 없는 아이콘 버튼은 라디오로 만들기 전에 이름이 필요(27~29번).

## 5. 합계

| 분류 | 묶음 | 파일 | 버튼 |
|---|---|---|---|
| a 보기·필터 `aria-pressed` | 16(1~16) | 15 | 54 + ListFilterBar 동적 |
| b 하나 고르기 radio | 5 권장(17~21) + 3 보류(27~29) | 5 + 3 | 14 + 14 |
| c 탭 | 3(22~24) | 3(이 중 새 파일은 `SettingsFormStyleView`뿐) | 9 |
| e `aria-current`(d 중 고칠 것) | 2(25~26) | 2 | 동적 |
| d 고치지 않음(선택 컨트롤) | 17(30~46) | 14 | — |
| 선택 아님(47~53) | 7곳 | 7 | — |
| **고칠 대상 합계** | **29묶음(보류 3 포함) / 26묶음(보류 제외)** | **25파일 / 22파일** | |

(a)(b)(c)(e) 전체 파일 25 = a 15 + b 새로 7(`SettingsAutomationView`·`SettingsEnvView`·`SharePreviewView`·`ShareConsentModal`·`EventTemplatesView`·`PlannerTemplatesView`·`SettingsCategoryView`) + c 새로 1 + e 2. 보류 3(27~29)을 빼면 22파일.

## 6. 구현을 나누는 방법 권고

1. **묶음 A(가장 안전, 먼저)**: 단일 파일 `.filter`에 `aria-pressed`(+`type="button"`은 건드리지 않음)만 추가. 파일 8개, 묶음 8개, 버튼 32개: `StatsBoardView`·`StatsCategoryView`·`StatsCompareView`·`StatsGodlifeView`·`TrashView`·`AdminBillingView`·`ScreenDirectory`·`DdayView`(3·4·10~14번 + 6번). 키보드·클릭 변화 없음, 모양 변화 없음(`components.css`가 `[aria-pressed='true']`도 같은 모양).
2. **묶음 B(현재 위치 `aria-current`)**: `SubPageHeader`(25)·`WorkWikiView`(26). 파일 2개. 속성 하나씩이라 안전하나 `SubPageHeader`는 7개 화면에 퍼지고 vue-router 모의가 필요. A 다음.
3. **묶음 C(나머지 a와 공용 컴포넌트)**: `HomeView`(7)·`DiarySummaryView`(5)·`WorkReportView`(15)·`SidePanel`(2)·`ListFilterBar`(1, 14개 화면)·`ProjectCanvasView`(8·9와 b의 17 포함). 파일 6개, 묶음 8개. `ProjectCanvasView`가 a·b가 섞이니 같은 묶음에서 한꺼번에.
4. **묶음 D(라디오와 탭)**: `SettingsEnvView`(19)·`SettingsAutomationView`(18 + 탭 22)·`SharePreviewView`(20)·`ShareConsentModal`(21)·`SettingsFormStyleView`(탭 23)·`CareerDocsView`(탭 24 + 공개 범위 16). 파일 6개, 묶음 8개. 키보드(`radioKeys`) 변경이 들어가므로 마지막에, Task 3(브라우저)에서 화살표·Tab 진입·양 끝 순환 확인이 필요. 탭은 컨트롤러가 4절 결정을 먼저.
5. 각 묶음마다 `selection-state-q33.test.mjs`에 실제 렌더 시험(수정 전 RED)을 추가. 파일당 템플릿 정규식만으로는 증명 못 함(원칙). 새 SFC 렌더가 어려운 `SidePanel`·`SubPageHeader`는 모의 라우터를 쓰거나 `@vue/compiler-sfc`로 템플릿만 컴파일해 렌더.

**고치지 않기를 권하는 것**: ① 색 견본 3곳(27~29): 이름 짓기가 디자인 결정이고 29번은 선택 0개 상태가 있어 라디오가 안 맞음 → 후속 IMP로 backlog. ② 네이티브 radio `label` 8묶음(30~37): 소스상 네이티브 radio라 낭독될 것으로 봄(낭독기 NOT_RUN, 직접 고른 색 `input[type=color]`는 같은 근거 아님), 손대면 중복일 수 있음. ③ 시연 `Pattern*` 4곳: 선택이 안 바뀌는 뼈대. ④ `.row.picked` 4곳: 토글이 아니고 의미 애매, 행이 `div @click`이라 키보드 문제가 먼저. ⑤ `SettingsMenu.vue`: 죽은 파일(삭제는 별도 정리). ⑥ 정식 `tablist`: 후속.

## 7. 기계적으로 찾지 못한 것(한계)

- 템플릿 밖(스크립트에서 만든 HTML·`v-html` 문자열)은 `HomeView.vue:108` 하나뿐이고 선택 버튼은 없다. 렌더 함수는 `AppIcon.vue`뿐.
- `:class`를 계산 속성·메서드가 통째로 돌려주는 경우(`:class="cls(x)"`)는 `AdminBillingView`·`AdminUsersView`의 `stateClass`(배지)뿐이라 선택 클래스를 만드는 것은 못 찾았다.
- 부모에서 `class`를 `props`로 내려 자식 버튼 모양을 바꾸는 경우(컴포넌트 `v-bind="$attrs"`)는 코드 검색으로 구분하기 어렵다. `Modal`·`PageActions`·`ListFilterBar` 외 공용 컴포넌트는 `selected`를 prop으로 받는 것이 없었다(`grep -rn "selected" components/*.vue` 확인).
- 선택이 아예 클래스·aria 없이 글자 `✓`로만 표시되는 버튼(예: 메뉴 항목에 체크 글자)은 이름 검색 대상이 아니라 확인하지 못했다. 필요하면 별도 `grep "✓"` 필요(이번에는 실행하지 않음).
- 브라우저에서 실제 낭독기·DOM을 확인하지 않았다(소스 읽기만). 개수는 소스 기준이다.
- 사용자 변경과 구분: 이 절은 이 파일만 바꿨다. 소스·시험·docs는 건드리지 않았다.
- 브리핑 후보 중 대상이 아니던 것: `components/PortfolioLinkPanel.vue`(`selected`는 체크박스 목록의 ref 이름, `class` 선택 아님), `SettingsThemeView`·`PersonaPicker`·`CareerDashboardView`·`ResumeTemplateEditor`(네이티브 radio, d), `PatternTimetable·PatternListDetail·PatternAdminTable`(정적 시연, d), `ShareConsentModal`(실제 대상, b).

---

# Task 2 구현 배치 A (2026-12-15, 커밋 05c6c8b)

- 대상 8파일 8묶음(32 버튼)을 소스에서 다시 확인했다: 모두 `.filter > button`이 `:class="{ selected: … }"`만 있고 aria 없음, 보기·기간·종류 거르기(분류 a). 파일마다 `class="filter"`가 하나뿐이다. 고치지 않은 것 없음.
- 결정: aria-pressed만 추가(`role="group"`·`aria-label`은 새 문구가 필요해 i18n 사전을 건드리므로 넣지 않음. 후속 가능). 클래스·순서·핸들러 불변.
- 시험: `frontend/tests/selection-aria-pressed-filters.test.mjs` 새 파일, "묶음 A" 블록(Task 3·4는 같은 파일에 "묶음 B/C", "묶음 D" 블록으로 덧붙이면 충돌 없음). 소스에서 `.filter` 블록만 잘라 `createSSRApp`+`renderToString`으로 렌더(한계: 화면 전체가 아님, 식은 소스 그대로, 값은 시험 setup).
- RED: 수정 전 8개 모두 `aria-pressed` 없음으로 실패. GREEN: 수정 후 8개 통과. 전체 582개 통과·0 실패, `npm run build:web` 성공.

---

# Task 3 구현 배치 B+C (2026-12-15, 커밋 edf53e7)

- 소스에서 대상 모두 다시 확인: 전부 `:class`만 있고 aria 없음, 분류가 맞음. 고치지 않음: 없음. 단 ProjectCanvasView 우선순위(`.filter` PRIORITIES, 분류 b 라디오)는 묶음 D로 그대로 둠(이번에 건드리지 않음).
- **B aria-current**: SubPageHeader 탭 = 경로가 바뀌는 `router-link`라 `aria-current="page"`(DESIGN.md 446행, `isActive(t)`와 같은 조건, 아닌 탭은 속성 없음=undefined). WorkWikiView 문서 목록 = 같은 화면 안에서 보는 문서만 바뀌고 URL은 안 바뀌므로 page가 아니라 `aria-current="true"`(선례 ChatWorkspace 채팅방 목록).
- **C aria-pressed**: ListFilterBar(`valueOf(g) === o.value`, 공용·그룹 이름 없어 role="group" 안 붙임, props/emits 불변), SidePanel 알림 거르기, HomeView 보기/화면 편집, WorkReportView 기간(`.toolbar`), ProjectCanvasView 지연만 보기(단일 토글)·라벨(여러 개 켜기). DiarySummaryView 기간은 ruling대로 aria-pressed + 기존 사전 키 `기간`으로 role="group" 이름.
- **탭 3곳(SettingsAutomation·SettingsFormStyle·CareerDocs)**: ruling대로 role="group"+aria-label+aria-pressed. 새 영어 문구 3개(`자동화 설정 구역`·`글양식 설정 구역`·`경력 문서 종류`)를 dictionary.mjs에 추가. ProjectCanvas 라벨 그룹은 기존 키 `라벨` 재사용. 정식 tablist는 후속(backlog).
- 모양 확인: `components.css:126-127`이 `.tabs/.filter > button`의 `[aria-pressed='true']`를 `.selected`와 같게 칠함(모양 동일). `[aria-current]`·`[aria-pressed]`를 칠하는 다른 규칙은 `chat.css`(`.chat-nav a`, `.chat-tag-cloud button`, `.chat-filters button`), `PlannerViewSettings.vue`(`.planner-mode-switch a`), `PlannerDailyView.vue`(`.actual-list a`), `CalendarView.vue`(`.cal-kinds > button`)뿐이며 모두 이번 대상이 아닌 클래스 아래라 영향 없음(grep). WorkWiki `.wiki-item`·ProjectCanvas `.review`에 속성 선택자 없음.
- 시험(`frontend/tests/selection-aria-pressed-filters.test.mjs`, "묶음 B·C" 블록): 소스에서 해당 블록만 잘라 SSR 렌더. SubPageHeader는 `router-link`를 slot만 부르는 stub으로, WorkWikiView는 `AppIcon`을 빈 stub으로 대신함. 한계: 화면 전체·실제 라우터·store를 불러오지 않고 값은 시험 setup이 줌. RED 12개(수정 전 소스로 되돌려 실행) → GREEN. 전체 594개 통과, 빌드 성공.
- 사용자 변경과 구분: 이 절과 소스·시험만 바뀜. 문서·backend·의존성 없음.

---

# Task 4 구현 배치 D (2026-12-15, 커밋 9be262b)

- 소스에서 다시 확인: 5개 `.filter`(SettingsEnv 글자 크기, SettingsAutomation 보낼 데이터 범위, SharePreview 이미지 모양, ShareConsentModal 공유할 소스, ProjectCanvas 우선순위)는 모두 하나만 고르고, 클릭이 `값 = 선택값` 대입뿐이다(보낼 데이터 범위는 deep watch 저장, 이미지 모양은 canvas 다시 그리기, 글자 크기는 `data-font` 적용 — 모두 멱등). 소스 공유는 `proceed()`를 눌러야 시작하므로 화살표로 지나가도 공유가 시작되지 않는다. → radiogroup+radioKeys 적용.
- 선택 0개: 5곳 모두 항상 하나(`load()`가 보정·초기값 있음). ProjectCanvas만 저장 카드(localStorage)가 정리되지 않아 세 가지 밖 값이 가능하므로 첫 항목에 tabindex 0을 주는 식을 템플릿에 넣었다. 나머지는 넣지 않았다(과잉).
- CareerDocsView 공개 범위: `onVisibilityChange('private')`가 `portfolioSharedIds = []`로 공유 목록을 비우고 접근 기록(`logAccess`)도 남기므로 radioKeys 금지. Task 3은 이 묶음을 건드리지 않았으므로 `role="group"`+`aria-label="공개 범위"`(기존 사전 키)+버튼 `aria-pressed`+`type="button"`을 이번에 달았다.
- 이름: 기존 사전 키 재사용(`글자 크기`·`보낼 데이터 범위`·`공유할 소스`·`우선순위`·`공개 범위`), 새 키 하나 `이미지 모양`/`Image shape`만 추가.
- 모양: `components.css:126-127`은 `.filter > button`의 `.selected`·`[aria-selected]`·`[aria-pressed]`만 본다. `role=radio`·`aria-checked`를 선택자로 쓰는 CSS는 저장소에 없다(grep `\[role=`·`aria-checked` 결과 0). `.selected` 클래스를 그대로 두었으므로 모양 변화 없음. roving tabindex(-1)는 포커스 순서만 바꾼다.
- 시험: `frontend/tests/selection-aria-pressed-filters.test.mjs` "묶음 D" 블록. 소스에서 해당 `<div>`를 그대로 잘라 SSR 렌더(선택값마다 role·aria-checked·.selected·tabindex·컨테이너 radiogroup 이름·@keydown·@click 문구 확인) + 실제 `radioKeys`를 4방향×모든 시작점으로 호출해 포커스·클릭 순서와 다시 그린 aria 상태 확인(한계: 클릭은 대입으로 모형화, 실제 DOM·포커스 이동 없음). RED 12개(수정 전 소스를 git archive로 푼 곳에서 실행) → GREEN. 전체 606개 통과, 빌드 성공.
- 남김(고치지 않음): 색 견본 3곳, 네이티브 radio label, Pattern*, `.row.picked`, 죽은 `SettingsMenu.vue`. 탭 3곳은 Task 3에서 처리 완료.

---

# Task 5 브라우저 확인 (2026-12-15, 코드 변경 없음)

- 이 브랜치 HEAD `9be262b`를 1440·390에서 확인했다. 결과 표와 환경은 같은 폴더 verification.md의 "Task 5" 절. 결함을 찾지 못해 코드·시험·커밋은 없다.
- 방법: playwright-core + Chrome for Testing 헤드리스. 이 브랜치(5173)와 임시 worktree `3ac0261`(5174)에서 같은 시험을 돌려 계산 스타일·포커스 링을 비교했다(81개 그룹×폭 동일, 1건은 스크린샷 해시 잡음).
- 서버가 필요했던 것은 커뮤니티 하위 화면(SubPageHeader)뿐이라 격리 DB·백엔드를 켰다. 관리자 두 화면은 권한 확인 API만 가짜 응답으로 바꿔 열었다(시험 장치, 서버 저장 아님).
- 못 한 것: 화면 낭독기, Safari·iOS·Firefox, 200% 확대(NOT_RUN). 이 브랜치와 무관한 관찰(REVIEW): `.filter` 버튼 높이 36px, 390px에서 머리글 알림·검색·멘션 아이콘 숨김(`styles.css:340`), 홈 390의 떠 있는 채팅 버튼이 "화면 편집" 일부를 가림.
- 다음 Task 6(문서·기록)에서 이 결과를 07 새 RUN 항목에 요약하면 된다.
