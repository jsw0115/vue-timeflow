# 기록 보강 설계: 기록 종료 되돌리기와 타임라인 조작 (IMP-042)

- 작성일: 2026-12-29
- 상태: 구현(2027-01-02, `feat/record-timeline`). 작업자 판단은 2026-12-29 사용자 확정. 실제 서버 화면 확인은 NOT_RUN.
- 기준 커밋: 8ee9cd46
- 결정 번호: DEC-313~DEC-317
- Flyway: V31은 쓰지 않는다(새 표·열 없음).
- 앞 설계 의존: 없다. 2026-12-29의 다른 설계에는 `TbToast`를 만드는 내용이 없어 이 문서에서 만든다. 같이 집중(focus-together)은 상태를 실제 기록에서 읽을 때 계산하므로 되돌리기가 그대로 반영된다.
- 줄 번호의 `FE/`는 `frontend/src/`, `J/`는 `backend/src/main/java/kr/timebar/diary/`다.

## 1. 의도·목표·제외 범위

### 의도
실수로 끝낸 기록을 바로 되살리고, 타임라인에서 지금 기록 중인 것과 계획 대비 차이를 보고, 블록을 눌러 원본으로 갈 수 있게 한다.

### 목표
1. 기록 종료 직후 되돌리기(서버 API 추가).
2. 타임라인의 기록 중 블록과 지금선 맥동.
3. 타임라인 블록 탭과 계획 대비 차이 표시.
4. 바텀 시트의 끌어서 닫기, 닫힘 애니메이션, 뒤 스크롤 잠금.
5. `/events/dday`를 `/dday`로 합친다.

### 제외 범위
- 타임라인 끌어 옮기기·늘리기, 확대·축소, 빈 칸 눌러 만들기, "계획 추가" 버튼, 분류 색 막대, 새 계획 상세 시트(`COMPONENT_SPECIFICATION.md` 10-2·10-3). IMP-042에 적힌 항목이 아니다.
- IMP-042 (4)·(7)은 backlog에 완료로 적혀 있다.

설계가 아닌 남은 항목은 목록으로만 둔다.

| IMP-042 | 남은 것 |
|---|---|
| (1) | iOS·Android 플랫폼 작업(Capacitor 플러그인, 플랫폼 설정). 안드로이드 FAB는 채택하지 않기로 결정됨 |
| (2) | 미확인(NOT_RUN): iOS 14 실기기, VoiceOver·TalkBack, 해시 라우터, 200% 확대, 관리자 계정 화면, 두 계정 전환, Windows 고대비, 테마별 경로·환경설정·테마 화면 점검, overlay·chat-badge 시나리오, 수정 범위 재리뷰, `verify.sh` 전체 |
| (6) | iOS 14.0~14.4의 flex `gap`: 유지하기로 결정됨. 실기·사용 비율 자료가 생기면 다시 정함 |
| (8) | 개발 DB의 시험 기록 약 10건 정리 |

### 하지 말 것
- 새 색·radius·간격을 만들지 않는다. 신호색은 지금선과 기록 중에만 쓴다.
- 제목이나 시각이 비슷하다는 이유로 계획과 실제를 잇지 않는다.
- 진행 중 기록을 계획 대비 실제 합계에 더하지 않는다.

## 2. 지금 상태

이미 된 것
- 하루 타임라인: 계획(점선)·실제(잉크 채움) 두 줄, 시간순 `<ol>`, 지금선, 필터, 24시간 보기, 빈 문구(`FE/features/planner/DayTimeline.vue:41-67,112-120`). 오늘 화면과 플래너 일간이 함께 쓴다(`FE/views/planner/PlannerDailyView.vue:126`).
- 하루 합계와 "계획보다 … 적어요/많아요"(`FE/features/planner/PlanActualSummary.vue`, `FE/features/planner/dayData.js:51`).
- 어느 화면에서나 보이는 기록 막대·칩과 종료(`FE/design-system/components/TbRecordingBar.vue`, `FE/App.vue:130`). 기록 상태는 앱에 한 벌이다(`FE/features/recording/useRecording.js`).
- 일정에서 기록을 시작하면 `sourceKind=schedule`, `sourceId=일정 ID`가 남는다(`FE/views/events/EventListView.vue:42-48`, `J/records/ActualRecordingService.java:36`).
- 실제 기록 상세는 `/planner/daily?recording=ID`에 있다(`FE/views/planner/PlannerDailyView.vue:61,135`).

남은 것
- 종료 취소 API가 없다. 컨트롤러에는 start·finish·pause·resume·cancel만 있고 cancel은 끝낸 기록을 받지 않는다(`J/records/ActualRecordingController.java:21-29`, `J/records/ActualRecordingService.java:117-122`).
- `TbToast` 컴포넌트가 없다. 단축키 R은 확인 창을 띄운다(`FE/App.vue:143,164`).
- 타임라인에는 완료한 기록만 넘긴다(`FE/features/planner/dayData.js:89`). 블록은 누를 수 없고, 블록별 차이와 맥동이 없다.
- 시트는 끌기 없이 버튼만 있고(`FE/design-system/components/TbBottomSheet.vue:23`), 닫으면 바로 사라진다(`:40`). 시트를 쓰는 곳은 로그인 안내 하나다(`FE/App.vue:228`).
- D-Day는 카드 화면 `/dday`와 표 화면 `/events/dday`가 따로 있다(`FE/router/index.js:240-246`).

## 3. 검토한 방식

### 되돌리기
| 방식 | 내용 | 판단 |
|---|---|---|
| A. 종료 요청을 5초 미룸 | 화면에서만 기다렸다가 finish를 보낸다 | 창을 닫으면 종료가 사라지고, 다른 화면·기기는 아직 기록 중으로 본다. 버림 |
| B. 새 기록을 이어서 시작 | 같은 제목으로 다시 start | 기록이 둘로 갈라지고 원본 연결·타이머 설정을 다시 맞춰야 한다. 버림 |
| C. 서버에서 종료를 취소 | 끝낸 기록을 진행 중으로 되돌리는 요청 하나 | 고름. 표가 필요 없고 pause·resume과 같은 모양이다 |

### 타임라인 블록 탭
| 방식 | 내용 | 판단 |
|---|---|---|
| A. 새 상세 시트·팝오버 | 명세 10-3 그대로 | 일정·기록 상세를 한 벌 더 만든다. 버림 |
| B. 있는 상세 화면으로 링크 | 일정은 `/events`, 기록은 `/planner/daily` | 고름. 일정 상세에 이미 "기록 시작"이 있어 원본 연결까지 남는다 |

## 4. 결정

### 사용자 결정
이 묶음에 해당하는 사용자 결정은 없다.

### 작업자 판단(2026-12-29 사용자 확정)

**DEC-313 기록 종료 되돌리기**
- 화면에서 5초 동안 "되돌리기"를 보인다. 포인터를 올렸거나 키보드 포커스가 있으면 멈춘다. 근거는 backlog IMP-042와 `INFORMATION_ARCHITECTURE.md` 3-5다. `DESIGN.md`의 "`TbToast` 6초"와 다르며, 구현할 때 그 행에 "되돌리기가 있는 기록 종료 알림은 5초"를 덧붙인다.
- 서버는 종료 시각(`endedAt`)에서 60초까지 받는다. 화면에서 멈춰 둔 시간을 위한 여유다. 늦게 다시 보낸 옛 종료 요청은 `endedAt`이 오래됐으므로 되살아나지 않는다.
- 멈춰 둘 수 있는 한계가 있다. 알림은 늦어도 `endedAt` + 55초에 닫는다. 서버가 거절할 단추를 남기지 않기 위해서다. 남은 시간은 `Date.now() + offset`(서버 시각 보정)으로 잰다. `serverNow`는 기록이 끝나면 갱신이 멈추므로 쓰지 않는다.
- 되돌리면 멈춘 적이 없는 것으로 본다. 종료와 되돌리기 사이의 시간은 기록 시간에 들어간다. 일시정지 중에 끝냈으면 일시정지 상태로 돌아간다.
- 프로젝트에 넣은 기록, 경력 증빙으로 연결한 기록(`source_kind='activity'`, `target_kind='actual'`), 챌린지 인증에 쓴 기록(`challenge_checkin.session_id`)은 되돌리지 않는다. 시작 출발점 연결(할 일·일정 → 실제)은 막지 않는다.
- 이 기록의 `endedAt`보다 늦게 끝난 다른 기록이 있으면 되돌리지 않는다. 되살린 기록이 그 시간과 겹친다.
- 온라인이면 단축키 R은 확인 창 없이 바로 끝낸다(`INFORMATION_ARCHITECTURE.md` 3-5). 오프라인(`navigator.onLine === false`)이면 R과 모든 종료 단추에 확인 창을 띄우고, 되돌리기는 보이지 않는다. 즉시 종료와 되돌리기는 온라인에서만 한다.
- 집중 타이머의 남은 시간이 60초 미만(목표 도달 포함)인 채 끝났으면 되돌리기를 보이지 않는다. 종료와 되돌리기 사이 시간이 기록에 들어가 되살리자마자 집중 화면이 다시 끝낼 수 있다(`FE/views/focus/FocusView.vue:37-42`).

**DEC-314 기록 중 블록과 맥동**
- 진행 중 기록을 타임라인의 실제 줄에 옅은 신호색과 왼쪽 2px 신호선으로 그리고 "기록 중"(또는 "일시정지") 글자를 넣는다.
- 지금선 머리는 기록 중일 때 2회만 맥동한다. 기록을 시작했을 때, 화면에 돌아왔을 때다. 일시정지 중에는 뛰지 않는다.

**DEC-315 블록 탭과 차이 표시**
- 일정·계획 블록은 계획 상세 시트를 연다(DEC-379로 바뀜). 일정 상세는 시트의 '일정 열기'로 간다. 실제·기록 중 블록은 기록 상세로 간다.
- 차이 문장은 타임라인 상자 바로 아래 목록에 일정마다 한 줄로 둔다. `DESIGN.md`는 "블록 옆에"라고 하지만 한 시간이 기본 64px(DEC-378로 바뀜, 전에는 `--sp-32`)이고 블록이 넘침을 자르므로(`FE/features/planner/DayTimeline.vue:149-154`) 1시간보다 짧은 블록에는 셋째 줄이 보이지 않는다.
- 차이는 일정에서 시작한 기록에만 쓴다. 할 일에서 시작한 기록, 직접 시작한 기록, 계획 블록에는 쓰지 않는다. 명세 10-4의 "계획 없이 기록" 글자도 넣지 않는다. 연결만 안 했을 뿐 계획한 일일 수 있다.
- 문구는 합계 위젯과 같은 "적어요/많아요"를 쓴다. `DESIGN.md` 4장 예시의 "짧아요"도 구현할 때 "적어요"로 맞춘다.

**DEC-316 바텀 시트**
- 600px 미만에서 손잡이·머리를 아래로 끌어 닫는다. 버튼은 그대로 둔다. "끌기는 두지 않는다"는 지금 구현 선택을 바꾼다.
- 뒤 스크롤 잠금은 `useOverlayFocus`에 넣어 대화상자·모달에도 함께 적용한다.

**DEC-317 D-Day 합치기**
- `/events/dday`는 `/dday?view=table`로 보낸다. `/dday`에서 "카드 / 표"를 바꿔 본다. `INFORMATION_ARCHITECTURE.md`(549·651행)가 정한 모습이며, 라우터의 "리다이렉트하지 않는다"(`FE/router/index.js:240`)를 바꾼다.

## 5. 화면

### 5.1 되돌리기 알림

넓은 화면(오른쪽 아래)
```
                         +----------------------------------------------+
                         | 기획 회의 42분을 저장했어요.      [되돌리기] |
                         +----------------------------------------------+
```
390·320px(하단 탭 바로 위, 좌우 16px)
```
+------------------------------------+
| 기획 회의 42분을 저장했어요.       |
|                        [되돌리기]  |
+------------------------------------+
| 오늘 | 플래너 | 기록 | 돌아보기 |… |
```
- 서버가 종료를 저장했다고 답한 뒤에만 뜬다. 어느 화면에서 끝냈든 같은 알림 하나다.
- 닫히는 때: 5초 뒤(멈춰 두어도 `endedAt` + 55초), 되돌리기 성공, 서버의 거절, 새 기록 시작, 계정 전환, 포커스가 안에 있을 때 Esc. 포커스가 알림 안에 있는 채 닫히면 `#main-content`로 보낸다. 다른 화면으로 가도 남은 시간 동안 보인다.
- 누르는 동안과 다른 기록 요청이 처리 중(`busy`)인 동안 단추는 비활성이다. `run`이 요청을 보내지 않고 null을 돌려주면(처리 중, 아직 못 읽음) 알림을 그대로 둔다. 성공하면 알림을 닫고 "{title} 기록을 이어서 해요."를 낭독한 뒤 보이는 기록 막대의 정지 단추로 포커스를 보낸다(`PlannerDailyView.vue`의 시작 뒤 처리와 같은 방법).
- 실패하면 알림을 닫고 기존 오류 띠(`FE/App.vue:213`)에 이유를 보인다. 토스트로 오류를 알리지 않는다.
- 응답을 못 받았으면 결과를 모르는 것으로 둔다. 알림에 "되돌렸는지 확인하는 중이에요."를 보이고 단추는 비활성이며, 서버가 답할 때까지 5초 간격과 `online` 때 다시 읽는다. 이 동안은 5초·55초로 닫지 않는다. 같은 ID가 진행 중이면 성공, 아니면 실패로 처리한다. 계정 전환은 확인을 그만둔다.
- 비로그인: 기록이 없으므로 뜨지 않는다. 오프라인이거나 종료 요청이 보관된 동안에도 뜨지 않는다. 다시 보내 성공해도 `endedAt`이 서버 시각 보정값 기준 10초 이내일 때만 뜬다.
- 포커스: R로 끝냈으면 대화상자나 오류 띠가 없는 한 "되돌리기"에 포커스를 준다. 단추로 끝냈으면 누른 단추가 사라져 포커스가 `body`로 빠졌고 `data-pointer`가 `mouse`가 아닐 때만(`FE/App.vue:176-177`) 준다. 그 밖에는 지금처럼 처리한다(`FE/App.vue:140`).
- 낭독: 알림의 `role="status"` 영역은 늘 만들어 둔다. 알림이 뜨는 종료에서는 `App.vue`의 종료 낭독(`:227`)을 비운다. 플래너 일간(`PlannerDailyView.vue:111`)과 집중 화면(`FocusView.vue:124`)의 저장 문장은 글자는 두고 그동안 `role="status"`를 뺀다. 두 곳이 같은 종료를 다시 읽지 않게 한다.

### 5.2 타임라인

넓은 화면
```
        ┆ 계획                 █ 실제
 09:00  ┌┄┄┄┄┄┄┄┄┄┄┄┄┄┄┐
        ┆ 기획 회의     ┆      ████████████████████  (09:10)
 10:00  ┆ 09:00–10:30   ┆      █ 기획 회의 1시간 10분 █
        └┄┄┄┄┄┄┄┄┄┄┄┄┄┄┘                            (10:20)
 11:00 ●─────────────────────────────────────────────  (지금선)
                                ▌● 기록 중  자료 정리   (옅은 신호색, 왼쪽 선)
───────────────────────────────────────────────────────
기획 회의: 계획보다 20분 적어요                          (상자 아래, muted)
```
390·320px: 지금과 같은 두 줄을 쓴다. 좁은 블록의 글자는 줄바꿈 뒤 잘린다. 잘려도 화면 읽기 이름에는 전부 들어간다.

- 기록 중 블록: 시작부터 지금까지. 일시정지면 일시정지 시각에서 멈춘다. 저장 못 한 종료 요청이 있으면 그 종료 시각까지다. 전날 시작했으면 하루 시작에서 잘라 그린다. 08~23시 보기 밖이면 "보이는 시간 밖" 수에 센다. "계획" 필터에서는 숨긴다. 높이는 최소 글자 한 줄(`--t-label-line` + 위아래 `--sp-2`)이라 시작 직후에도 "기록 중"이 보인다. 지금 시각 값이 시작보다 이른 때도 같다.
- 자람·정착: 시작 직후(경과 2초 이내)에만 위에서 아래로 `--dur-enter` 동안 자란다. 종료하면 같은 항목이 `--dur-state` 동안 잉크 채움으로 바뀐다. 목록 키를 완료 기록과 같은 `r:ID`로 쓰면 CSS 전환만으로 된다.
- 동작 줄이기에서는 자람·전환·맥동이 없다(`FE/design-system/components.css:253-261`의 기존 규칙).
- 고대비·강제 색: 기록 중 블록은 `Highlight` 2px 테두리와 글자로 구분한다(`components.css:285` 옆에 추가).
- 차이: 타임라인 상자 바로 아래 목록에 "{일정 제목}: {차이 문장}"을 muted 글자로 쓴다. 빨강을 쓰지 않는다. 목록은 `aria-hidden`이고, 같은 문장을 그 일정의 마지막 실제 블록 접근 이름 끝에 붙인다. "계획" 필터에서는 숨긴다. `DayTimeline` 안에 두어 오늘·플래너 일간이 함께 쓴다.

차이 계산 규칙
- 화면에 넘긴 일정 가운데 예시(`origin: 'demo'`)가 아닌 것만 본다.
- `sourceKind`가 `schedule`이고 `String(sourceId)`가 `String(일정의 sourceId ?? id)`인 그날 기록을 모두 더한다. 일시정지는 뺀다(`recordingSeconds`).
- 계획 시간은 그 회차의 시작~끝 전체, 실제는 기록 전체 길이다. 하루 경계로 자르지 않는다. 더하는 기록은 `startedAt`이 화면 날짜의 하루(하루 시작 시각 기준)에 드는 것뿐이다. 자정을 넘긴 기록은 다음 날 화면에 블록은 보여도 차이에는 넣지 않는다.
- 하루(24시간)보다 긴 회차는 비교하지 않는다(2027-01-02). 그날 기록만으로 여러 날의 전체 길이와 견주면 사실과 다르게 읽힌다.
- 일정마다 합계 하나의 차이를 한 번만 낸다.
- 같은 일정의 회차가 그날 둘 이상이거나, 그 일정의 기록이 진행 중이면 쓰지 않는다.

블록 탭
| 블록 | 가는 곳 |
|---|---|
| 일정·계획 블록 | 계획 상세 시트를 연다(DEC-379로 바뀜). 일정 상세(`occurrenceLink(회차)`, `FE/utils/recurrence.mjs:166`)는 시트의 '일정 열기'로 간다. 타임라인 편집 설계와 함께 만들면 일정 블록의 `RouterLink`는 만들지 않는다 |
| 실제·기록 중 | `/planner/daily?date=화면 날짜&recording=ID`. 플래너 `ACTUAL` 항목에서 온 실제 블록은 `recording` 없이 `?date=`만 연다(DEC-350~355로 더함) |

- 실제·기록 중 블록은 `<li>` 안을 가득 채우는 `RouterLink`다(일정·계획 블록을 여는 방식은 타임라인 편집 설계, DEC-379). 접근 이름은 지금의 `sr-only` 문장(지금 문장 형식 뒤에 ", 열기")이고 보이는 글자는 계속 `aria-hidden`이다.
- 플래너 일간에서 기록 블록을 누르면 기록 상세의 제목으로 스크롤하고 포커스를 옮긴다.
- 키보드: Tab은 시작 시각 순으로 이동한다. 포커스가 있는 블록은 겹친 블록보다 위에 그리고 포커스 선은 안쪽에 그린다(스크롤 상자에서 잘리지 않게).
- 블록 높이는 시간에 비례하므로 44px를 강제하지 않는다. 같은 목적지를 플래너 일간의 기록 목록과 일정 화면에서도 열 수 있다.
- 로딩·오류·비로그인 상태는 지금 화면 그대로다. 차이는 자료가 다 있을 때만 나타난다.

### 5.3 바텀 시트
- 600px 미만이고 닫을 수 있는 시트만: 손잡이·머리를 누르고 아래로 끌면 따라 내려온다. 시트 높이의 1/4 또는 80px를 넘겨 놓으면 닫고, 아니면 제자리로 돌아간다. 위로는 끌리지 않는다. 머리의 단추에서 시작한 누름은 끌기로 보지 않는다.
- 닫기: `--dur-exit` 동안 내려가고 바탕이 옅어진다. `open`이 거짓이 되는 순간 포커스 복귀·바깥 숨김 해제·Esc 처리는 바로 끝낸다. 사라지는 중인 시트는 누를 수 없다.
- 600px 이상 가운데 대화상자는 옅어지기만 한다.
- 닫을 수 없는 시트는 지금처럼 손잡이가 없고 끌리지 않는다.
- 뒤 스크롤 잠금: 겹침이 하나라도 열려 있으면 `<html data-overlay-open>`을 달고, `html`과 `#main-content`의 스크롤을 막는다. 마지막 겹침이 닫히면 푼다. 스크롤 위치는 그대로다. 겹침 안 스크롤은 된다.

### 5.4 D-Day
```
[전체 3] [고정됨 1] [지난 일정 0]      (카드 | 표)  [+ D-Day 추가]     ← 카드 보기
(카드 | 표)                                        [+ 새 D-Day]      ← 표 보기
[이름·분류 검색] [분류 필터]
이름 | 날짜 | D-Day | 알림 | 고정 | 상세·삭제
```
- 보기 전환은 `TbSegmented`다. 리다이렉트는 기존 쿼리를 유지한다. 주소의 `view=table`이 상태이고 새로 고침·뒤로 가기가 동작한다. 그 밖의 값은 카드다.
- 표 보기는 지금 표 화면을 그대로 안에 넣는다(검색, 분류 필터, 고정, 상세, 삭제, 새로 만들기). "D-Day 화면과 같은 목록이에요" 문구와 "표로 관리" 링크는 없앤다. 저장 위치 안내·오류·목록 상태가 두 번 나오지 않게 표 보기에서는 카드 화면의 것을 숨긴다.
- 390·320px 표 모습은 지금과 같다. 고정 메뉴의 `/events/dday`는 이미 `/dday`로 바뀐다(`FE/store/navFavorites.js:9`).

### 5.5 문구
| 한국어 | 영어 |
|---|---|
| {title} {time}을(를) 저장했어요. | Saved {title}, {time}. |
| 되돌리기 | Undo |
| {title} 기록을 이어서 해요. | Resumed recording {title}. |
| 되돌릴 수 있는 시간이 지났어요. | It is too late to undo. |
| 되돌렸는지 확인하는 중이에요. | Checking whether it was undone. |
| 이 뒤에 끝낸 기록이 있어 되돌리지 않았어요. | Not undone because a later record has already ended. |
| 다른 기록이 진행 중이라 되돌리지 않았어요. | Not undone because another recording is running. |
| 다른 항목에 넣은 기록이라 되돌리지 않았어요. | Not undone because this record is linked elsewhere. |
| 기록 중: {title}, {time} 경과 | Recording: {title}, {time} elapsed |
| 일시정지: {title}, {time} 경과 | Paused: {title}, {time} elapsed |
| {label}, 열기 | {label}, open |
| 계획보다 {time} 적어요 / 많아요, 계획한 시간과 같아요 | 사전에 있는 문구 사용 |
| 카드 / 표 | Cards / Table |

`{label}, 열기`는 타임라인의 모든 링크에 쓴다. 이미 사전에 있는 문구는 다시 넣지 않는다.

## 6. API

`POST /api/planner/recordings/{id}/reopen`
- 인증: JWT. 본인 기록만. 다른 계정·없는 ID는 404.
- 요청: `{ "version": 정수 }`. 다른 필드는 400.
- 응답: pause·resume과 같은 기록 한 건. `state`는 `RUNNING` 또는 `PAUSED`, `endedAt`·`elapsedSeconds`·`finishKey`는 없다. `version`은 1 늘어난다.
- 처리 순서: 계정 잠금, 기록 행 잠금(finish와 같은 방식), 아래를 모두 확인.
- 기록을 다른 항목에 넣는 세 곳(`ProjectActuals.link`, `ActivitySources`의 연결 추가, `ChallengeService.checkin`의 `sessionId` 있는 경우)도 같은 계정 잠금을 잡고 기록 상태를 `store.lock`으로 읽는다. 잠금 읽기가 아니면 되돌리기 직전 상태를 볼 수 있다. 잠금이 없으면 되돌린 진행 중 기록이 연결될 수 있다.

| 조건 | 아니면 |
|---|---|
| `version` 일치 | 409 |
| `state`가 `COMPLETED`이고 `finishKey`가 있음 | 409 |
| 서버 현재 시각 - `endedAt` ≤ 60초 | 409 "되돌릴 수 있는 시간이 지났어요." |
| 진행 중·일시정지 기록이 없음 | 409 "다른 기록이 진행 중이라…" |
| 이 `endedAt`보다 늦게 끝난 다른 기록이 없음 | 409 "이 뒤에 끝낸 기록이 있어…" |
| 이 기록이 출발점(`source_kind='actual'`)인 `record_link`가 없음 | 409 "다른 항목에 넣은 기록이라…" |
| `source_kind='activity'`이고 대상이 이 기록(`target_kind='actual'`)인 `record_link`가 없음 | 위와 같음 |
| `challenge_checkin.session_id`가 이 기록인 본인 인증이 없음 | 위와 같음 |

- 되살리는 법: `endedAt`·`finishKey`·`elapsedSeconds`를 지운다. 마지막 일시정지의 `to`가 `endedAt`과 같으면 `to`를 지우고 `PAUSED`, 아니면 `RUNNING`. 원본 연결(`sourceKind`, `sourceId`, `record_link`)과 타이머 설정은 그대로다.
- 받아들이는 한계: 일시정지를 시작한 순간과 같은 밀리초로 끝낸 기록은 finish가 그 구간을 버려서(`J/records/ActualRecordingService.java:89`) `RUNNING`으로 돌아온다. 재개와 같은 밀리초로 끝낸 기록은 `PAUSED`로 돌아올 수 있다. 둘 다 한 번 더 누르면 바로잡히므로 상태 표식은 더하지 않는다.
- 중복 요청: 두 번째는 version이 달라 409. 별도 요청 식별자와 별도 한도는 두지 않는다.
- 종료를 다시 보내는 동작: 화면은 종료 성공 때 보관 요청을 지운다. 다른 기기가 보관한 옛 종료 요청은 되돌린 뒤에는 version이 달라 409다.

## 7. 저장

- 새 표·열·`FeatureType` 필드 없음. Flyway V31은 비워 둔다.
- 보관 기간, 계정 삭제(AccountPurge), 내려받기·백업: 바뀌는 것 없음. 백업은 완료 기록만 담는다(`J/operations/BackupService.java:42`).
- 브라우저 저장: 되돌리기 상태는 메모리에만 둔다. 새로 고치면 사라진다.
- 개인정보 문구(`LegalDocument.vue`): 바꾸지 않는다. 새로 모으는 정보가 없다.

## 8. 고칠 파일, 시험, 수용 기준, 배포

### 8.1 고칠 파일
| 파일 | 내용 |
|---|---|
| `J/records/ActualRecordingController.java`, `ActualRecordingService.java` | `reopen` |
| `J/records/ProjectActuals.java`, `J/career/ActivitySources.java`, `J/social/ChallengeService.java` | 6절의 계정 잠금과 잠금 읽기 |
| `frontend/scripts/frontend-api-contract.mjs`, `docs/api/current-api-inventory.md`, `docs/api/frontend-backend-2026-10-10/catalog.md` | 새 경로 |
| `FE/features/recording/recordingClient.mjs` | `reopen: command('reopen')`(26-30행 방식) |
| `FE/features/recording/useRecording.js` | 공유 `undoable`, `reopen`. `reopen`은 반드시 `run`을 거친다. `run`이 같은 ID의 완료 행을 바꾸고 `active`를 채우므로(73-76행) 블록이 두 번 그려지거나 합계에 남지 않는다. `run`의 완료 분기에서 `endedAt`이 10초 이내이고 목표 시간이 남았거나 없으면 채운다. 계정 전환·새 기록·`adopt()`에서 비운다. `load()`는 읽은 결과에 진행 중 기록이 있거나, 그 ID가 같은 `version`의 완료 행이 아니거나, 더 늦게 끝난 기록이 있을 때 비운다(결과 확인 중이면 먼저 성공·실패를 정한다). 화면 이동에 따른 다시 읽기로는 알림이 사라지지 않는다 |
| `FE/design-system/components/TbToast.vue`(새) | 글자, 행동 하나, `duration`, hover·focus 멈춤. `--z-toast` 사용 |
| `FE/App.vue` | 토스트 한 개, 되돌리기 처리, 포커스, R의 확인 창은 오프라인에서만(`confirmStopRecording` 유지) |
| `FE/views/planner/PlannerDailyView.vue:111`, `views/focus/FocusView.vue:124` | 알림이 뜬 동안 `role="status"` 빼기, 오프라인 종료 확인 창 |
| `FE/features/planner/DayTimeline.vue` | `recording`·`nowMs` 속성, 기록 중 블록, 링크, 차이 줄, 맥동(`visibilitychange`에 다시 그림) |
| `FE/features/planner/dayData.js` | 순수 함수 `planGaps(events, records, recording)` |
| `FE/views/home/HomeView.vue`, `views/planner/PlannerDailyView.vue` | `recording`·`nowMs` 전달. 일간은 기록 상세 포커스 |
| `FE/design-system/components/TbBottomSheet.vue` | 끌기, `<Transition>`, 머리 주석 갱신 |
| `FE/composables/useOverlayFocus.js` | `data-overlay-open` 달고 떼기(`documentElement`가 없는 시험 환경 허용) |
| `FE/design-system/layout.css`, `components.css` | 스크롤 잠금, 강제 색 |
| `FE/router/index.js`, `views/home/DdayView.vue`, `views/events/DdayManageView.vue`, `data/screens.js:57`, `features/i18n/translatedRoutes.mjs` | D-Day 합치기. `components/icons/iconPaths.mjs:87`의 `/events/dday` 아이콘은 남겨도 해가 없다 |
| `FE/features/i18n/dictionary.mjs` | 5.5 문구, 안 쓰게 된 문구 정리 |
| `DESIGN.md`, `docs/releases/backlog.md` | 5초·"적어요" 반영, IMP-042 (3)(5) 상태 |

`DayTimeline`의 진행 중 기록은 `records`와 따로 넘긴다. `records`는 합계가 함께 쓴다.

### 8.2 깨질 기존 시험
- `frontend/tests/recording-shared.test.mjs:316`: R 분기가 `confirmStopRecording()`을 바로 부른다는 정규식. 온라인·오프라인 분기로 바꾼다.
- `frontend/tests/recording-shared.test.mjs` 375-395행 부근: R이 확인 창을 띄운다는 단언.
- `frontend/tests/tb-overlays.test.mjs`: 113·122행(끌기 없음, `pointermove` 금지), 94행 부근(손잡이), 닫힌 시트의 렌더 결과.
- `frontend/tests/menu-model.test.mjs:53,84`: `/events/dday` 비리다이렉트.
- `category-select.test.mjs:236`, `confirm-personal.test.mjs:54`, `browser-check-fixes.test.mjs:23`, `account-wall-clock.test.mjs:223`, `i18n-dictionary.test.mjs:109`: 표 화면 경로·문구. 파일은 남으므로 경로 인자와 사라진 문구만 확인한다.

### 8.3 새 시험
- 서버: 진행 중 → 종료 → reopen이 `RUNNING`, 일시정지 종료는 `PAUSED`이고 경과 시간이 유지됨, 61초 뒤 409, 뒤에 끝난 기록이 있으면 409, 경력 증빙·챌린지 인증에 쓴 기록 409, 되돌리기와 연결·인증을 동시에 보내면 하나만 성공, 다른 기록 진행 중 409, 프로젝트에 넣은 기록 409, 남의 기록 404, 옛 version 409. 되돌린 기록을 다시 끝낼 수 있음.
- 화면: reopen 뒤 `records`에 같은 ID가 하나이고 `RUNNING`, `active`가 그 행. 알림이 `endedAt` + 55초에 닫힘. `undoable`이 목표 도달 타이머와 오래된 종료에서 비어 있음, 남은 시간 59초 타이머에서 비어 있음, 응답 유실 뒤 다시 읽기가 실패해도 알림이 남고 성공한 읽기에서 결정됨, null 반환 때 알림 유지, `adopt()` 뒤 비워짐, 온라인 R은 확인 없이 끝내고 오프라인은 확인 창.
- `planGaps`: 자정 넘김 기록은 `startedAt` 날짜에만, 기록 둘 합산, 반복 일정, 같은 날 두 회차 제외, 진행 중 제외, 할 일·무연결 제외.
- 타임라인: 기록 중 블록의 이름, "계획" 필터에서 숨김, 합계 불변, 링크 주소.
- 시트: 기준 거리 전후의 닫힘, 닫을 수 없는 시트, 닫는 즉시 포커스 복귀, 겹침 둘에서 잠금 해제 시점.
- D-Day: 리다이렉트, `view=table` 렌더.

### 8.4 수용 기준
1. 기록을 끝내면 5초 동안 "되돌리기"가 보이고, 누르면 같은 시작 시각의 기록이 이어진다. 기록 목록에 새 항목이 생기지 않는다.
2. 일시정지 상태에서 끝낸 기록을 되돌리면 일시정지 상태이고 경과 시간이 같다.
3. 키보드만으로 R → 되돌리기까지 할 수 있고, 포커스가 있는 동안 알림은 종료 뒤 55초까지 남는다.
4. 기록 중이면 오늘 타임라인에 "기록 중" 글자가 있는 블록이 보이고 합계에는 더해지지 않는다.
5. 1시간 일정에서 시작해 30분 뒤 끝내면 타임라인 아래에 "계획보다 30분 적어요"가 일정 제목과 함께 한 번 보인다. 직접 시작한 기록에는 없다.
6. 일정·실제 블록을 Tab과 Enter로 열 수 있다.
7. 390px에서 로그인 안내 시트를 끌어 닫을 수 있고, 열린 동안 뒤 화면이 스크롤되지 않는다. 닫기 단추와 Esc도 그대로 된다.
8. `/events/dday`로 가면 `/dday?view=table`이 열리고 검색·분류·삭제가 된다.
9. 운영체제의 동작 줄이기와 앱 설정(`data-reduce-motion`, `FE/styles.css:567`) 어느 쪽이든 맥동·자람·닫힘 움직임이 없다.
10. 오프라인에서 R이나 종료를 누르면 확인 창이 뜨고 되돌리기는 보이지 않는다.
11. 챌린지 인증·경력 증빙·프로젝트에 쓴 기록, 뒤에 끝낸 기록이 있는 기록은 되돌려지지 않고 그대로 남는다.

### 8.5 배포·되돌리기
- 배포 순서: 서버 먼저, 그다음 화면. 화면이 먼저 나가면 되돌리기가 404가 된다.
- 되돌리기: 화면을 먼저 되돌린 뒤 서버를 되돌린다. 데이터 변환이 없어 남는 것이 없다.

## 9. 남은 확인
- 5초가 화면 읽기 사용자에게 충분한지(`DESIGN.md` 1093행의 남은 항목). 포커스 옮기기로 보완했으나 터치 화면 읽기(VoiceOver·TalkBack)에서는 확인하지 않았다.
- 60초 동안 다른 기기에서 되돌릴 수 있는 화면은 없다. 알림은 끝낸 기기에만 뜬다.
- iOS 구버전에서 `overflow: hidden`만으로 터치 스크롤이 막히는지 실기 확인 필요(확인 안 함).
- 분류 색 막대, 빈 칸 눌러 만들기 등 제외한 타임라인 명세를 따로 등록할지.
