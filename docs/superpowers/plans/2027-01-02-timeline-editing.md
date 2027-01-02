# 타임라인 편집 구현 계획: 옮기기·길이 조절, 확대, 만들기, 계획 상세

- 설계: [`2026-12-29-timeline-editing-design.md`](../specs/2026-12-29-timeline-editing-design.md). 이하 "§"는 설계의 절이다. 이 계획에 적지 않은 동작과 문구는 설계 표 그대로다.
- 브랜치 `feat/timeline-editing`(origin/main `8fec90e9`). PR 하나.
- 덩어리 4개를 **순서대로** 한다. 거의 모두 `DayTimeline.vue`를 고쳐 동시에 하지 않는다.
- 경로 줄임: `FE` = `frontend/src`

## Global Constraints

- 프런트엔드만. 새 마이그레이션·API·의존성·새 `Tb*` 컴포넌트 없음.
- 번호: DEC-376~379(설계), DEC-475~479(구현 중 결정), IMP-175~179, RUN-465~469.
- 15분 맞춤. 최소 길이 15분. 결과의 시작·끝은 같은 달력 날짜, 끝은 늦어도 23:45(원래 23:59인 끝은 움직이지 않으면 유지).
- 확대 48·64·96px/시간, 기본 64. `--sp-48`, `calc(var(--sp-32) * 2)`, `calc(var(--sp-32) * 3)`. 스크롤 상자 최대 높이는 `calc(var(--sp-32) * 15)` 그대로.
- 저장 키 `timebar.planner.timelineZoom.v1`(모르는 값은 64).
- 마우스·펜 4px 이상이면 집기, 손잡이 8px(높이 24px 미만이면 없음). 터치 400ms 길게 누르기, 그 전에 8px 넘게 움직이면 스크롤. 가장자리 32px에서 자동 스크롤.
- 휠 연속 200ms에 한 단계. 핀치 비율 1.25 / 0.8에 한 단계. 토스트 6초.
- 분류 막대 4px, `categoryColor(category)`. 분류가 비면 없음.
- 색·간격은 토큰만. 새 문구는 `tr()`과 영어 사전에 **그 문구를 넣는 덩어리에서 함께** 넣는다.
- `DayTimeline`은 루트 요소 하나를 유지한다(부모가 `$el`과 class를 쓴다). `.tl-scroll`은 남긴다.
- 움직임 줄이기(`prefers-reduced-motion`, `data-reduce-motion="on"`)에서 놓기·확대·자리 이동에 전환 없음.
- 시험을 먼저 쓰고 실패를 본 뒤 고친다. 실행하지 않은 검사는 NOT_RUN.

## 설계와 다른 점

| # | 설계 | 지금 코드에 맞춘 것 |
|---|---|---|
| 1 | 나누기가 정리되지 않은 일정(`eventStore.leftover`)은 끌기 끔 | 그런 상태가 없다. 나누기는 한 요청이고 진행 중은 `isPending`이 잡는다. 이 조건은 만들지 않는다 |
| 2 | 초대받은 일정 행, "초대" 표시 | 초대를 가르는 필드가 없다. N/A(설계 §9가 예고) |
| 3 | `fromItem` 실제 블록 | 타임라인의 실제 블록은 타이머 기록뿐이다. N/A |
| 4 | 반복 검사 `overridesError` + 예외 수 상한 | `recurrenceError(next.recurrence, next.startDate) \|\| overridesError(next)`를 쓴다(일정 화면과 같고 상한을 포함) |
| 5 | 계획 블록 저장 뒤 `changed` 알림 | 저장 결과 표가 다시 읽기의 성패를 알아야 한다. `changed` 대신 prop `reloadBlocks: () => Promise<boolean>` |
| 6 | 409면 최신 값 | `/api/planner/items`에는 항목 하나 조회가 없어 `createRecordClient`를 쓰지 않는다. `reloadBlocks` 뒤 목록에서 같은 ID를 찾는다 |
| 7 | 다시 읽기 실패 시 원래 자리 유지 | `reloadBlocks`는 실패하면 같은 계정의 앞 값을 남긴다 |
| 8 | 블록 높이 12~24px(15분) | 계획 블록(일정·블록)은 `--tl-span`을 실제 비율로 준다. 2% 하한은 실제·기록 중에만 남긴다 |
| 9 | "`AppIcon`에 없으면 더한다" | `plus`는 있고 `minus`가 없다. `iconPaths.mjs`에 `minus`만 더한다 |
| 10 | 토스트 | 셸의 기록 종료 되돌리기 토스트와 같은 자리다. 그쪽이 떠 있는 동안 타임라인 토스트는 숨겼다가 닫힌 뒤 보인다(prop `toastBlocked`) |
| 11 | 확인 문구 "참석자에게 시간 변경 알림이 갈 수 있어요. 바꿀까요?" | 일정 변경 알림을 보내는 기능이 아직 없다. 추천 문구 "참석자가 있는 일정이에요. 시간을 바꿀까요?" / "This event has attendees. Change the time?"(아래 물을 것 5) |
| 12 | "앞 설계에서 고칠 문장" 5건 | **모두 이미 반영됨**: 기록 보강 설계 94·95·166·169행, 사람 연결 설계 177행, `COMPONENT_SPECIFICATION.md` 411·417행. 과제 10에서 확인만 한다 |
| 13 | 기본 64px | 08~23시 보기(960px)가 상자 최대 높이(480px)를 넘어 안쪽 스크롤이 생긴다. 설계대로 두고 CSS 주석을 고친다 |
| 14 | 문서 | `DESIGN.md`의 "30분 미만은 제목을 블록 밖 오른쪽", "키보드 ↑↓ 15분"은 이번 범위에 없다(§1). 9장 Known gaps에 적는다 |

## 과제

### 1. 순수 함수 `timelineEdit.mjs` (§4 DEC-376·377·378)

- 파일: 새 `FE/features/planner/timelineEdit.mjs`, 새 `frontend/tests/timeline-edit.test.mjs`.
- 동작: 화면 날짜 0시 기준 분 ↔ 날짜·시각(`addDays(date, floor(m/1440))`, `m % 1440`). 옮기기(시작을 15분에 맞추고 길이 유지), 길이 조절(움직인 끝만 맞춤, 최소 15분), 보이는 범위·달력 날짜 제한(회차는 자기 날짜). 끌기 가능 판정: 없음 / 옮기기+길이 / 보이는 끝만. 조건은 데모 아님, 시작일 = 종료일, 종료 > 시작, 저장 중 아님, 불러오는 중 아님. 저장 값 만들기: 일정 `{ startDate, startTime, endDate, endTime }`(반복이 아니면 `time`, `date: startDate + ' ' + startTime`도), 회차 `{ recurrence: setOverride(r, 회차.startDate, changedFields(원본, { title: 그 날짜 override 제목 ?? 원본 제목, startTime, endTime })) }`와 검사 문구, 블록은 서버 항목 전체에 `date·startTime·endTime`만. "계획 추가" 시작값(지금이 그날이면 `floor(분/15)+1`번째 칸, 아니면 09:00), 빈 칸 값(15분 내림, 60분). 참석자 확인 필요 판정(로그인, `attendeeIds` 있음, 반복이 아니면서 전·후 모두 끝난 경우만 제외).
- 시험: 09:10 옮기기(맞춤·길이 유지), 최소 15분, 하루 시작 4시의 자정 걸침, 1440분 이상, 23:59 끝 유지, 잘린 블록, 판정 표의 각 행, 회차(그 날짜만 바뀜, 앞서 바꾼 제목 유지, 원본 시각이면 예외 제거, 상한이면 문구), 블록 본문에 메모·분류·상태 유지, 자정 넘는 60분, 확인 판정 3경우.
- 완료: 새 시험 통과.

### 2. 자료·보조 준비 (§8, DEC-378·379)

- 파일: `FE/features/planner/reschedule.mjs`, `dayData.js`, `FE/components/PostComposer.vue`, `FE/components/icons/iconPaths.mjs`, `frontend/tests/helpers/ssr.mjs`, `frontend/tests/reschedule.test.mjs`.
- 동작: `timedBlocks`가 `category`와 `item`(서버 항목 원본)을 남긴다. `reloadBlocks`는 성패(boolean)를 돌려주고 실패 때 같은 계정의 앞 값을 남긴다. 더 새 호출에 밀려 버려진 호출은 실패가 아니다(`true`). `PostComposer`는 `const { sent: handed, stay, ...context }`로 `stay`를 초안에서 빼고, 저장 성공 뒤 `stay`면 창만 닫는다. `minus` 아이콘. 시험의 가짜 노드에 `removeEventListener`, pointer capture, `getBoundingClientRect`를 더한다.
- 시험: `timedBlocks` 새 모양(29행), 실패한 다시 읽기 뒤 블록 유지·`false`, 밀린 호출은 `true`, `stay`면 이동 없음, 저장 값에 `stay` 없음, 없으면 지금처럼 이동. `plan-actual-widget.test.mjs`가 그대로 통과하는지 본다.
- 완료: Node 시험 전체 통과.

### 3. 블록 버튼·분류 막대 (DEC-379, §5 키보드)

- 파일: `DayTimeline.vue`, `design-system/components.css`(강제 색: 막대 `CanvasText`), `timeline-recording.test.mjs`, `today-view.test.mjs`.
- 동작: 일정·계획 블록의 `<li>` 안은 `<button type="button">`이다(일정 `RouterLink` 없앰). 실제·기록 중은 지금의 링크 그대로. 접근 이름은 지금 문장 + "분류 {이름}"(있을 때) + ", 열기". 제목 뒤에 분류 이름(`categoryText`). 왼쪽 4px 막대. 계획끼리 겹치면 짧은 것이 위(`z-index`, `<ol>` 순서 유지). 계획 블록의 2% 하한 제거(다른 점 8).
- 시험: 접근 이름·분류 이름·막대, 분류 없으면 막대 없음, 겹침 순서. 고칠 기존 시험: `timeline-recording.test.mjs`의 일정 `href`, `<a>` 3개, `<a>` 이름 정규식, 블록 이름(", 열기" 추가), 일정 주소 누르기. `today-view.test.mjs`의 클래스·마크업 정규식.
- 완료: 타임라인 관련 시험 통과.

### 4. 상세 시트 `PlanSheet.vue` (DEC-379, §5)

- 파일: 새 `FE/features/planner/PlanSheet.vue`, `DayTimeline.vue`, 영어 사전.
- 동작: `TbBottomSheet` 하나. 순서: 제목과 "예시"·"블록" 표시 → 날짜·시각·분류 → 시작·종료 `type="time"`과 "저장"(끌 수 있는 종류만, 분 단위 그대로, 날짜 유지, 종료 ≤ 시작이면 문구) → 반복이면 "이 회차만 바뀌어요…" 늘 표시 → 겹치는 다른 계획 버튼 목록(있으면) → "이 계획으로 기록 시작"(데모 아닌 일정·블록, 로그인, `nowMinutes !== null`) → "일정 열기"(일정, `occurrenceLink`). 여러 날짜 일정·데모는 읽기. 기록 시작은 일정이면 `startRecordingFrom(제목, { kind: 'schedule', id: 원본 ID })`, 블록이면 출처 없이. `started: false`면 "이미 기록 중이에요", 실패면 오류 문구, 시작하면 `recordingShell?.started(...)`로 알리고(`PlannerDailyView`와 같음) 시트를 닫는다. 출처 없는 시작은 `recordingClient.start`가 `source` 없이 받는지 먼저 확인한다. 320px에서 입력은 위아래, 글자 16px 이상.
- 시험: 종류별 보이는 요소, 읽기 전용, 겹친 두 계획(같은 시각 포함)을 목록으로 모두 열기, 이미 기록 중.
- 완료: 키보드만으로 열고 닫을 수 있다.

### 5. 저장·결과·되돌리기 한 길 (DEC-376·377 저장·결과 표)

- 파일: `DayTimeline.vue`, 저장 함수는 새 `FE/features/planner/timelineSave.mjs`, `PlanSheet.vue`, `HomeView.vue`(`reloadBlocks`를 꺼내 넘김), `PlannerDailyView.vue`, 영어 사전, 새 `frontend/tests/timeline-save.test.mjs`.
- 동작: 시트(이후 끌기도)가 같은 함수를 쓴다. 보내기 직전의 최신 원본(일정은 `sourceId ?? id`로 `eventStore` 목록에서)에 시각만 덮는다. 참석자 확인(다른 점 11)에서 취소하면 요청 없음. 블록은 `PUT /api/planner/items/{id}` 뒤 `reloadBlocks`. 블록 요청 전후의 `session.userId`가 다르면 결과를 버린다(일정은 `stale` 오류를 버린다).
- 참석자 확인: 확인 창이 열린 동안 블록을 잠그고, 최신 원본은 `tbConfirm`이 끝난 뒤에 찾는다.
- 블록 저장 성공: 다시 읽기 성패와 상관없이 `PUT` 응답 행(새 `version`)을 목록에 먼저 반영한다(`useDayData`에 반영 함수를 두고 prop으로 넘긴다).
- 다시 읽기 판정: 일정은 `await eventStore.reload()` 뒤 `eventStore.state.error`로 본다. 블록 다시 읽기가 실패하면 화면의 `planFailed` 상자가 "다시 시도"를 맡으므로 인라인 안내에는 저장 문구만 둔다(버튼 중복 없음).
- 계정 전환: `session.userId`가 바뀌면 떠 있는 토스트를 닫고 되돌리기 값을 버린다.
- 결과 분기 순서: `stale` → 401(원래 자리, 지금 만료 흐름) → 409(`conflict`: 다시 읽고 문구 / `unread`: "최신 내용을 불러오지 못했어요" + 다시 불러오기) → 404 → 400(서버 문구) → 상태 없음·시간 초과·5xx(다시 읽고 "저장됐는지 확인하지 못했어요", 실패면 원래 자리 + 다시 불러오기). 자동 재전송 없음. 오프라인 대기열 안 씀.
- 성공: `TbToast` 6초 "{제목}: {날짜} {from}–{to}로 바꿨어요"(로그아웃은 "이 브라우저에 저장했어요") + 되돌리기. 확인 창을 거쳤으면 되돌리기 없음. 되돌리기는 **저장 응답 행**(그 `version`)에 이전 값을 다시 저장한다(목록에서 새로 찾지 않는다). 로그아웃 저장은 행을 제자리에서 바꾸므로 보내기 전에 이전 값을 복사한다. 반복은 이전 `recurrence`.
- 실패 안내: 끌기는 타임라인 위 `role="alert"`, 시트는 시트 안(입력 유지, 충돌이면 "지금 저장된 시각은 {from}–{to}예요", 다시 눌러야 보냄, 성공하면 닫음). 저장 중 날짜를 옮겼으면 문구에 제목·날짜를 넣고 포커스를 옮기지 않는다. 저장 중 블록은 새 자리 "저장 중" + 잠금. 저장 뒤 옮긴 블록에 포커스(범위 밖이면 `.tl-scroll`).
- 토스트·시트·안내는 `.tl-gaps`보다 앞에 둔다.
- 시험: 결과 표의 행마다 화면 상태, 되돌리기가 응답 `version` 사용, 409 뒤 다시 저장해도 다른 곳에서 바꾼 제목·메모 유지, 로그아웃 저장 뒤 `time`·`date`와 되돌리기, 확인 취소면 요청 없음, 확인 거치면 되돌리기 없음, 계정 전환이면 결과 버림, 토스트가 떠 있는 중 계정 전환이면 닫힘(되돌리기 요청 없음), `PUT` 성공 + 다시 읽기 실패면 새 시각·새 `version` 유지, `toastBlocked`.
- 완료: 수용 기준 3·4(§8).

### 6. 확대 (DEC-378)

- 파일: `DayTimeline.vue`, 영어 사전, 새 시험(`timeline-editing.test.mjs`).
- 동작: `data-zoom` → `--tl-hour`, 눈금·선·높이는 모두 `--tl-hour`에서. `TbIconButton` 두 개(`minus`·`plus`, 끝 단계 비활성, 44px). Ctrl+휠(`passive: false`, Ctrl일 때만 `preventDefault`), 두 손가락 핀치, `.tl-scroll`에 `touch-action: pan-x pan-y`. 버튼은 상자 가운데, 휠·핀치는 포인터의 시각을 같은 자리에 남긴다. 기기 저장.
- 시험: 기본 64, 모르는 값 64, 끝 단계 비활성, 휠 200ms 묶음, 시각 고정 계산.
- 완료: 확대 시험 통과, 확대 뒤에도 기준 시각이 같은 자리.

### 7. 빈 칸과 "계획 추가" (DEC-378)

- 파일: `DayTimeline.vue`, 영어 사전, 시험.
- 동작: 타임라인 상자 앞 한 줄에 확대 버튼 → "계획 추가"(좁으면 줄바꿈). 둘 다 `openPostComposer('일정', '', { startDate, startTime, endDate, endTime, stay: true })`. 빈 칸은 계획 줄만(모두 보기는 왼쪽 절반, 계획 보기는 전체, 실제 보기 없음), 불러오는 중·끌기·핀치 뒤에는 열지 않는다. 빈 칸에 탭 정지 없음.
- 시험: 시작값(자정 넘김 포함), 보기별 반응, 불러오는 중, Tab 순서.
- 완료: 수용 기준 6(§8).

### 8. 마우스·펜 끌기와 길이 조절 (DEC-376)

- 파일: `DayTimeline.vue`, `components.css`(강제 색 미리보기), 시험.
- 동작: 과제 1의 판정·계산, 과제 5의 저장. 손잡이·미리보기(`09:15–10:15`)는 `aria-hidden`. Esc·`pointercancel` 취소, 4px 미만은 저장 없음, 끌고 난 `click` 무시, 자동 스크롤. 놓을 때 한 번만 저장. 불러오는 중·저장 중 끔.
- 시험: 가짜 pointer 이벤트로 집기·놓기·취소·잘린 블록·24px 미만 손잡이 없음·실제 블록에 손잡이 없음.
- 완료: 수용 기준 1·2.

### 9. 터치 끌기 (DEC-376)

- 파일: `DayTimeline.vue`, 시험.
- 동작: 400ms 길게 눌러 옮기기만(길이는 시트). `passive: false` `touchmove`는 마운트 때 붙이고 집은 상태에서만 `preventDefault`. 블록의 글 선택·길게 누르기 메뉴 끔. `touchcancel` 취소. 두 손가락이면 집기를 버리고 핀치.
- 시험: `mock.timers`로 400ms 전 이동은 스크롤(저장 없음), 뒤에는 옮김.
- 완료: 브라우저 터치 에뮬레이션에서 수용 기준 5. iOS 실기기는 NOT_RUN으로 기록.

### 10. 문서·확인 (§8, "앞 설계에서 고칠 문장")

- 파일: `docs/design/12-decisions-and-open-issues.md`(DEC-376~379 구현 상태, 추가 결정은 DEC-475~479), `docs/releases/backlog.md`(IMP-175~179), `docs/dev-docs/07-테스트-시나리오-및-결과서.md`(RUN-465~469, 판 올림), `docs/dev-docs/04`·`11`의 메뉴 기능 설명(타임라인을 적은 곳만), `DESIGN.md` Known gaps·변경 이력(다른 점 14), 작업 기록 `docs/agent/records/2027-01-02-timeline-editing/`.
- 앞 설계 문장 5건(다른 점 12)이 반영돼 있는지 확인해 기록에 적는다. 빠진 것이 있으면 설계 문구로 고친다.
- `security/SECURITY_POLICY.md` 적용: 새 서버 진입점 없음, 소유·`version` 검사는 서버 그대로, 제목·메모는 Vue 보간만(`v-html` 없음). `security/templates/PR_SECURITY_CHECKLIST.md`를 채워 PR 본문 재료로 남긴다.
- 검증(`frontend`): `npm run build:web`, `node --test --test-concurrency=1 tests/*.test.mjs`. 루트: `python -B scripts/verify_agent_kit.py`, `python scripts/docs/verify_documentation.py`.
- 화면: 1280·390·320px, 라이트·다크·고대비, 마우스·키보드·터치 에뮬레이션, 움직임 줄이기, 가로 스크롤 없음, 수용 기준 1~7. iOS 실기기(길게 누른 뒤 스크롤 막힘), Android WebView, 실제 화면 읽기 프로그램은 실행하지 못하면 NOT_RUN.
- 완료: 전체 시험·빌드 결과를 작업 기록에 남기고 수용 기준 7(320px 가로 스크롤 없음)을 확인한다.

## 구현 덩어리

| 덩어리 | 과제 | 내용 | 끝난 상태 |
|---|---|---|---|
| A | 1, 2 | 순수 함수와 자료·보조 준비 | 화면 변화 없음, 시험 통과 |
| B | 3, 4, 5 | 블록 버튼, 시트, 저장·되돌리기 | 끌기 없이 시각 수정 가능 |
| C | 6, 7, 8, 9 | 확대, 만들기, 끌기 | 설계 동작 전부 |
| D | 10 | 문서, 전체 시험·빌드, 화면 확인 | PR 준비 |

## 고치는 파일

- 새 파일: `FE/features/planner/timelineEdit.mjs`, `PlanSheet.vue`, `timelineSave.mjs`, `frontend/tests/timeline-edit.test.mjs`, `timeline-save.test.mjs`, `timeline-editing.test.mjs`
- `FE/features/planner/DayTimeline.vue`, `reschedule.mjs`, `dayData.js`
- `FE/views/home/HomeView.vue`, `FE/views/planner/PlannerDailyView.vue`
- `FE/components/PostComposer.vue`, `FE/components/icons/iconPaths.mjs`
- `FE/design-system/components.css`, `FE/features/i18n/dictionary.mjs`
- `frontend/tests/helpers/ssr.mjs`, `reschedule.test.mjs`, `timeline-recording.test.mjs`, `today-view.test.mjs`
- `DESIGN.md`, `docs/design/12-decisions-and-open-issues.md`, `docs/releases/backlog.md`, `docs/dev-docs/04`·`07`·`11`, `docs/agent/records/2027-01-02-timeline-editing/`

다른 묶음과 겹칠 수 있는 파일: `dictionary.mjs`, `components.css`, `iconPaths.mjs`, `HomeView.vue`, `docs/design/12-…`, `backlog.md`, `07-…`, `DESIGN.md`.

## 사용자에게 물을 것

답이 없으면 추천안으로 간다. 1~4는 설계 §9의 검토 항목이다.

| # | 질문 | 추천 |
|---|---|---|
| 1 | 반복 일정을 타임라인에서 끌면 "이 회차만" 바꿀까요(범위를 묻지 않음)? | 예(설계 DEC-377) |
| 2 | 터치에서는 끌기로 옮기기만 하고, 길이는 시트에서 바꿀까요? | 예(DEC-376) |
| 3 | 오늘 화면에서도 끌기를 켤까요? | 예(설계) |
| 4 | 타임라인 막대 색은 일정의 개별 색 대신 분류 색을 쓸까요? | 예(DEC-379) |
| 5 | 일정 변경 알림이 아직 없습니다. 참석자 확인 문구를 "참석자가 있는 일정이에요. 시간을 바꿀까요?"로 할까요, 설계 문구("알림이 갈 수 있어요")를 둘까요? | 바꾼 문구. 확인 창과 "되돌리기 없음"은 설계대로 |
