# IMP-026 터치 대상 · PR-11 선택 상태 통일 구현 계획

작성일 2026-12-12. 브랜치 `feat/imp026-pr11-touch-selection`.

## Spec

- IMP-026: `docs/releases/backlog.md` IMP-026 항목, `docs/design/12-decisions-and-open-issues.md` DEC-41~43.
- PR-11 선택 상태: `docs/dev-docs/09-잔여-개발-항목-기획서.md` Q-33(2026-12-12 결정), `docs/dev-docs/06-구현-방안.md` IM-11 7a 결정·결과표(foreground로 바꾼 곳 목록).
- 디자인 계약: 루트 `DESIGN.md` 2장 Color roles(선택 = accent 옅은 배경 + accent 테두리/글자 + 체크, 색만으로 알리지 않음), 4장 Inputs and selection controls·Segmented controls, 8장 Mobile interaction(터치 44×44, hover만으로 행동을 숨기지 않음).

## Global Constraints

- 색·크기는 기존 토큰만 쓴다: `--color-accent`, `--color-accent-soft`, `--color-on-accent`, `--color-foreground`, `--color-control-border`, `--radius-*`, `--space-*`. 새 hex·새 토큰을 만들지 않는다.
- DESIGN.md는 고치지 않는다(Q-33 결정: "DESIGN.md는 그대로 두고 foreground 방식으로 된 코드와 테스트를 고친다").
- 보이는 배치는 바꾸지 않는 것이 기본이다. 누르는 영역만 넓힐 때는 음수 margin 또는 `::after` 등으로 주변 배치를 유지한다(IMP-024와 같은 방식, `styles.css`의 `.person-info::after`).
- 프런트엔드 테스트 실행: `frontend`에서 `node --test --test-concurrency=1 tests/*.test.mjs`. 빌드: `npm run build:web`. `npm test`는 없다.
- 새 소스 파일(테스트 포함)은 첫 줄에 한국어 한 줄 헤더 주석을 둔다(AGENTS.md 5절).
- 의존성을 추가하지 않는다. 커밋 메시지는 저장소 형식(`feat(scope): 한국어 문장 …했다`)과 끝에 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Task 1: IMP-026 남은 작은 터치 대상 3곳

대상과 결정:

1. **공수 계산 숫자 칸**(DEC-41): `frontend/src/views/work/LaborReportView.vue`의 `.labor-input`(표 안 숫자 칸 4개). CSS는 `frontend/src/styles.css`의 `.labor-input{…padding:5px 7px…}`. 휴대폰 폭(기존 breakpoint `@media (max-width: 600px)`)에서 `min-height: 44px`로 키운다. 데스크톱 모양은 그대로.
2. **할 일·루틴 줄의 완료 체크**(DEC-42): `styles.css`의 `.routine input,.task input,.row input{…width:17px;height:17px…}`. 보이는 원은 17px 그대로 두고 **체크 영역만** 44×44로 넓힌다. 줄의 나머지를 누르면 지금처럼 상세가 열려야 한다. `appearance:none` 입력에는 `::after`가 안정적으로 붙지 않으므로, 해당 템플릿에서 체크박스를 감싸는 요소(예: `<label class="check-hit">`)를 두고 그 요소를 44×44 + 음수 margin으로 배치를 유지한다. 감싼 영역 클릭이 줄의 상세 열기로 전파되지 않게 한다(`@click.stop` 등). 어느 템플릿이 이 체크박스를 그리는지 `rg "class=\"(task|routine)"`와 `.row` 사용처를 찾아 할 일·루틴 목록 줄에만 적용한다(관리 표 `.row`는 상세 열기와 상관없으면 건드리지 않는다).
3. **프로젝트 캔버스 열 이동 버튼**(DEC-43): `frontend/src/views/planner/ProjectCanvasView.vue`의 `.kanban-card-move` 버튼(←/→). CSS는 `styles.css`의 `.kanban-card-move{…opacity:0…}`, `.kanban-card:hover .kanban-card-move{opacity:1}`, `.kanban-card-move button{width:20px;height:20px…}`. 터치 기기(`@media (hover: none), (pointer: coarse)`)에서는 항상 보이고(`opacity:1`) 버튼 44×44. 키보드 사용자도 볼 수 있게 `.kanban-card:focus-within .kanban-card-move{opacity:1}`을 더한다. 44px 버튼이 카드 제목을 가리면 터치 기기에서만 카드 제목 쪽에 오른쪽 여백을 준다.

테스트: `frontend/tests/touch-targets-imp026.test.mjs`(새 파일). 다른 CSS 테스트(`tests/browser-check-fixes.test.mjs`)처럼 소스 문자열을 읽어 다음을 확인한다: `.labor-input`에 600px 이하 `min-height:44px` 규칙, 체크 감싸개가 44px이고 템플릿이 그것을 쓰며 클릭 전파를 막음, 캔버스 이동 버튼이 `hover: none`/`pointer: coarse`에서 opacity 1·44px, `focus-within`에서 보임. 먼저 실패를 확인하고 구현한다.

완료 조건: 새 테스트 통과, 전체 프런트 테스트 통과, `npm run build:web` 성공.

## Task 2: PR-11 선택 상태를 DESIGN.md accent 방식으로 통일(Q-33)

규칙(DESIGN.md 2장): 선택됨 = `background: var(--color-accent-soft)` + `border-color: var(--color-accent)` + `color: var(--color-accent)`(글자) + 색 외 신호(`font-weight: 600`, 체크, `aria-pressed`/`aria-selected`/`checked`). 포커스 링과는 따로 둔다.

바꿀 곳(2026-12-12 소스 확인, IM-11 7a에서 foreground로 바꾼 선택 표시):

| 위치 | 지금 | 바꿀 모양 |
| --- | --- | --- |
| `styles.css` `.domain-tabs button.selected` | foreground 채움 + on-primary 글자 | accent-soft 배경 + accent 테두리·글자 + 600 |
| `styles.css` `.day-picker button.selected` | foreground 채움 | 같음 |
| `styles.css` `.cat-compare.selected` | foreground 채움 | 같음 |
| `styles.css` `.tag-chip.selected` | foreground 채움 | 같음 |
| `components/RepeatSettings.vue` `.repeat-weekdays button[aria-pressed="true"]` | foreground 채움 | 같음 |
| `features/chat/styles/chat.css` `.chat-mention-picker [aria-selected="true"]` | foreground 채움 | accent-soft 배경 + accent 글자(테두리 없는 목록이면 테두리 대신 `inset 2px 0 0 var(--color-accent)` 표식) |
| `styles.css` `.density-picker button.selected`, `.ai-providers button.selected`, `.policy-row button.selected` | foreground 테두리 + surface 배경 | accent 테두리 + accent-soft 배경 |
| `styles.css` `.theme-card.selected`, `.accent-chip.selected`, `.tag.selected` | foreground 테두리 | accent 테두리(+ 카드형은 accent-soft 배경). 기존 체크·굵기 표시는 유지 |
| `styles.css` `.switch.on` | foreground 채움 | accent 채움(손잡이 위치가 색 외 신호) |
| 모달 네이티브 체크박스 `accent-color: var(--color-foreground)` | foreground | `var(--color-accent)` (`rg "accent-color"`로 찾는다) |

바꾸지 않는 곳(판정):

- 개수 배지(`.icon-badge em`, `.chat-unread`): 선택 상태가 아니다. foreground 유지.
- 할 일·루틴 **완료** 체크(`.routine/.task/.row/.subrow input:checked`): 선택이 아니라 완료 기록이다. 지금 렌더링 그대로 둔다.
- 공통 segmented 선택(`components.css` `:is(.segmented-tab, …) > button:is(.selected…)`)과 `.toolbar .selected`: DESIGN.md 4장이 "card 또는 accent 옅은 틴트"를 허용하고 지금 card + control-border + 굵기다. 유지.
- 내비게이션 현재 위치(`nav button.active`, `.nav-link.active`, `.setting-menu button.active`): 선택 상태가 아니라 현재 위치 규칙(DESIGN.md Navigation)이다. 이번 범위 밖.
- `.mode.selected`: 이미 accent 테두리다.

각 바꾼 선택자에 색 외 신호가 있는지 확인한다(`font-weight:600`, 체크 아이콘, 해당 템플릿의 `aria-pressed`/`aria-selected`/`aria-checked`/네이티브 checked). 없으면 CSS에 `font-weight:600`을 더하고, 템플릿에 aria가 없으면 보고서에 적는다(템플릿 대규모 수정은 하지 않는다).

다크 테마: `--color-accent`와 `--color-accent-soft`는 `colorTheme.mjs`·`tokens.css`가 테마별로 보정한다. accent 글자가 accent-soft 위에서 4.5:1을 넘는지 라이트·다크 포레스트에서 계산해 보고서에 적는다(`frontend/src/utils/colorTheme.mjs`의 대비 함수를 쓴다).

테스트: `frontend/tests/selection-state-q33.test.mjs`(새 파일). 위 "바꿀 곳" 선택자마다 규칙 본문에 `--color-foreground` 채움/테두리가 없고 `--color-accent`(및 해당 시 `--color-accent-soft`)를 쓰는지 확인한다. 개수 배지가 foreground로 남는지도 확인한다. 기존 테스트 중 foreground 선택을 기대하는 것이 있으면 Q-33에 맞게 고친다.

완료 조건: 새 테스트 통과, 전체 프런트 테스트 통과, `npm run build:web` 성공.

## Task 3: 문서와 작업 기록

- `docs/releases/backlog.md` IMP-026: `[x]`로 바꾸고 완료일 2026-12-12, 고친 내용, 검증 RUN 번호를 적는다.
- `docs/dev-docs/09-잔여-개발-항목-기획서.md` Q-33: "구현 대기"를 "구현(2026-12-12)"으로, PR-11 행의 남은 일 갱신. 변경 이력 한 줄.
- `docs/dev-docs/06-구현-방안.md` IM-11 7b 행·처리 결과: 선택 테두리 완료, 남은 것은 pending 18건(`/omd-learn`). 7a 결과표의 "foreground로 바꾼 곳"에 Q-33으로 선택 표시는 accent로 되돌렸다는 주석. 변경 이력 한 줄.
- `docs/dev-docs/10-개발-우선순위-통합표.md`: 1-2 PR-11 남은 일, 7-2 IMP-026 행, 7-4 Q-33 행 갱신. 문서 버전·수정일·변경 이력.
- `docs/dev-docs/07-테스트-시나리오-및-결과서.md`: 새 RUN 번호(마지막 RUN 다음)로 실행 명령·환경·결과를 PASS/FAIL로 적는다. 실행 증빙이 없는 PASS를 쓰지 않는다.
- `docs/agent/records/2026-12-12-IMP-026-PR-11-터치-선택상태/`의 plan·checklist·context-notes·verification을 채운다.
- 문서 검사: 루트에서 `python scripts/docs/verify_documentation.py`.
