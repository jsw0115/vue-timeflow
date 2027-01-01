# 검증 기록

- 실행 일시/환경: 2026-12-29, macOS, JDK 17, H2(시험). 워크트리 `vue-timeflow-wt-record-timeline`.

## 과제 1: 실제 기록을 다른 항목에 잇는 길의 공통 기준

| 명령 | 종료 코드 | 결과 |
|---|---|---|
| `./gradlew test`(`ProjectActualsTest`·`ActivitySourcesTest`·`ChallengeCheckinTest`), 구현 전 | 1 | 새 규칙 시험 2개 FAIL(기대한 실패) |
| 위 셋과 `SocialPersistenceTest`·`ActualRecordingTest`·`TimerRecordingTest`·`RecordingClockTest`, 구현 뒤 | 0 | PASS |
| `node scripts/frontend-api-contract.mjs --check` | 0 | PASS |
| `node scripts/api-inventory.mjs --check` | 0 | PASS |
| `node scripts/audit-api-docs.mjs --check` | 1 | FAIL. 시작 커밋에서도 같은 오류다(`docs/api-info/current-operations.json`이 옛 판). 이 묶음에서 고치지 않는다 |

## 과제 2: 끝낸 기록 되돌리기 API

| 명령 | 종료 코드 | 결과 |
|---|---|---|
| `./gradlew test --tests '*RecordingReopen*' --tests '*TimerRecordingTest'`, 구현 전 | 1 | 새 시험 19개 FAIL(기대한 실패) |
| 같은 명령, 구현 뒤 | 0 | PASS |
| `./gradlew test --console=plain`(전체) | 0 | PASS. 1040개, 실패 0, 건너뜀 0 |
| MySQL 8.4.13(REPEATABLE READ) 겹침 확인 | 0 | PASS. 프로젝트 연결·근거 추가·챌린지 인증·새 기록 시작을 되돌리기와 30번씩 겹쳐 보냄. 120번 모두 한쪽만 200, 다른 쪽은 400 또는 409. 진행 중 기록에 연결 없음 |
| `node scripts/frontend-api-contract.mjs --check`, `node scripts/api-inventory.mjs --check` | 0 | PASS(415개) |
| `node --test tests/frontend-api-contract.test.mjs` | 0 | PASS |
| `node scripts/audit-api-docs.mjs --check` | 1 | FAIL. 과제 1과 같은 이유이며 시작 커밋에서도 같다 |

MySQL 확인은 새로 만든 일회용 컨테이너(MySQL·Redis)와 이 브랜치의 서버로 했고, 끝난 뒤 그 컨테이너만 지웠다.

## 과제 4: 공용 토스트 (2026-12-31)

앞 묶음의 작업 위(`55990d89`)로 다시 올린 뒤 시작했다. 올린 직후 관련 백엔드 시험 75개(기록·프로젝트 실적·활동 근거·챌린지·소셜 저장), 웹 빌드, 프런트 전체 시험 3033개가 모두 PASS였다. API 문서 충돌은 생성기로 다시 만들었고 `--check` 두 개가 0이다.

| 명령(`frontend`) | 종료 코드 | 결과 |
| --- | --- | --- |
| `node --test --test-concurrency=1 tests/tb-toast.test.mjs`(구현 전) | 1 | 12개 FAIL(컴포넌트 없음) |
| `node --test --test-concurrency=1 tests/tb-toast.test.mjs tests/design-tokens.test.mjs tests/forced-colors.test.mjs` | 0 | PASS(31개) |

`design-tokens.test.mjs`의 컴포넌트 토큰 이름 목록에 DESIGN.md 5장의 `--tabbar-h`를 더했다.

## 과제 6: 기록 중 블록과 지금선 맥동 (2026-12-31)

| 명령(`frontend`) | 종료 코드 | 결과 |
| --- | --- | --- |
| `node --test --test-concurrency=1 tests/timeline-recording.test.mjs tests/forced-colors.test.mjs`(구현 전) | 1 | 20개 중 15개 FAIL |
| 같은 명령(구현 뒤) | 0 | PASS(20개) |
| 위 두 파일 + today-view·reschedule·account-wall-clock·plan-actual-widget·i18n-dictionary·design-tokens·planner-today·day-boundary-dst | 0 | PASS(137개) |

- 블록의 끝(일시정지 시각·보관된 종료 시각·지금)은 `recordingOn` 한 곳에서 정하고, 자리는 계정 시간대로 바꿔 그린다.
- NOT_RUN: 실제 화면(320·390·1280px, 라이트·다크·고대비·강제 색, 동작 줄이기).

## 과제 8: 바텀 시트 끌어 닫기와 뒤 화면 고정 (2026-12-31)

| 명령(`frontend`) | 종료 코드 | 결과 |
| --- | --- | --- |
| `node --test --test-concurrency=1 tests/tb-overlays.test.mjs tests/overlay-focus.test.mjs`(구현 전) | 1 | 46개 중 11개 FAIL |
| 같은 명령(구현 뒤) | 0 | PASS(46개) |
| 위 두 파일 + overlays·tb-modal-batch1·back-button·recording-shared·design-tokens·shell-layout | 0 | PASS(142개) |

- 끌기 시험은 흉내 낸 포인터 이벤트다. 실제 손가락 끌기, 닫힘 움직임, 스크롤 고정과 위치 유지, 스크롤 막대가 늘 보이는 환경의 폭 변화는 화면에서 보지 않았다(NOT_RUN). `scrollbar-gutter`는 그 확인 뒤에 정한다(계획 13번).
- `design-tokens.test.mjs`의 실행 중 값 예외에 `--tb-sheet-drag`를 더했다.

## 과제 4·6·8 뒤의 전체 확인 (2026-12-31, `43925a67`)

| 명령 | 종료 코드 | 결과 |
| --- | --- | --- |
| `npm run build:web`, `npm run build:admin` | 0 | PASS |
| `node --test --test-concurrency=1 tests/*.test.mjs` | 0 | PASS(3072개, 실패 0, 건너뜀 0) |
| `node scripts/frontend-api-contract.mjs --check`, `node scripts/api-inventory.mjs --check` | 0 | PASS(423개) |
| `python3 -B scripts/verify_agent_kit.py`, `python3 scripts/docs/verify_documentation.py` | 0 | PASS |

백엔드 전체 시험은 다시 올린 뒤 돌리지 않았다(NOT_RUN). 관련 시험 75개만 PASS다.

## 화면 확인 (2027-01-01)

방법: 워크트리 개발 서버(5211, `DEV_API_TARGET`은 닫힌 포트)와 헤드리스 Chromium, 브라우저 안에서 가로챈 가짜 API, 시험 계정 세션. 실제 백엔드·DB와는 확인하지 않았다. 스크립트는 저장소 밖 임시 폴더에 두었다.

| 경로 | 확인한 것 | 결과 |
| --- | --- | --- |
| `/`, `/planner/daily` | "지금부터 기록" 직후 블록이 280ms 동안 위에서 아래로 자라고 "기록 중"이 보인다. 지금선 머리는 2초씩 두 번만 뛴다. 기록 API 응답을 120ms·600ms 늦춰도, `/tasks`에서 `R` 뒤 Enter로 시작해도 같다 | PASS |
| 같은 두 화면 | 일시정지 글자와 맥동 없음, 재개 때 새로 뛰지 않는다. 서버 상태를 바꾸고 `visibilitychange`를 흉내 내 읽었다(집중 화면 단추는 누르지 않음) | PASS |
| 같은 두 화면 | 종료하면 같은 `li`가 잉크 채움 실제 블록이 되고 하나만 남는다 | PASS |
| 같은 두 화면 | 종료 요청을 끊으면 블록 끝이 멈춘다(65초 동안 그대로) | PASS |
| `/planner/daily` | 전날 시작한 기록은 하루 시작부터, 전날 화면에는 전날 몫 | PASS |
| `/planner/daily` | 08~23시 밖 기록은 "보이는 시간 밖" 수에 들어가고 "계획"만 보면 숨는다 | PASS |
| 같은 두 화면 | 탭 복귀 때 두 번 뛴다(`visibilityState`를 흉내 냄) | PASS(흉내) |
| 같은 두 화면 | `/`와 `/planner/daily`의 320·390·1280·1440px에서 가로 넘침 없음. 라이트·다크·고대비·파스텔 태그 글자 대비 5.5:1 이상. 강제 색 2px `Highlight` 테두리. 동작 줄이기(운영체제·앱 설정)에서 자람·맥동 없음 | PASS(고친 뒤) |
| 로그인 안내 시트 320·390px | 마우스·터치(320은 터치만)로 끌어 닫기, 덜 끌면 돌아옴, 위로·본문·닫기 단추에서는 끌리지 않음, 놓은 자리에서 이어 내려감, 닫기·Esc·바탕. Tab 가두기와 연 단추로 포커스 복귀. 320×320에서 안쪽 스크롤 | PASS |
| 같은 시트 1280px | 끌리지 않고 옅어지기만 한다 | PASS |
| 시트·만들기·검색 모달·종료 확인 대화상자, 1440·390·320px | 잠금 중 뒤 화면 스크롤 위치 그대로, 닫으면 풀림. 만들기 모달 위 버리기 확인을 겹쳐 닫기, 모달 안 스크롤 | PASS(고친 뒤) |
| 같은 겹침, 폭을 차지하는 스크롤 막대(8px로 강제) | 고치기 전 본문 폭 +8px, 고친 뒤 0px. macOS "항상 표시"·Windows 실기에서는 보지 않았다 | PASS(흉내) |
| `TbToast` | 과제 5에서 셸에 붙인 뒤 보았다(아래 "과제 3·5·7") | PASS |
| iOS·Android | 시트 끌기, 뒤 화면 고정, 토스트 자리 | NOT_RUN |

화면에서 찾아 고친 결함 (시험을 먼저 실패시킨 뒤 고쳤다)

| 결함 | 고침 |
| --- | --- |
| 시작 뒤 10~35분 동안 지금선이 "기록 중"과 제목 가운데를 지났다 | 블록 글자를 선 위에 둔다 |
| 스크롤한 화면에서 `/`·`N`으로 겹침을 열면 본문이 위로 끌려 올라갔다(이전부터 있던 동작) | 헤더 버튼이 보일 때만 포커스를 옮긴다 |
| 폭을 차지하는 스크롤 막대에서 겹침을 열면 본문이 8px 다시 흘렀다(계획 13번) | `.app-shell > main`에 `scrollbar-gutter: stable` |
| 강제 색에서 시트 손잡이가 바탕에 묻혔다 | 손잡이를 `CanvasText`로 |
| 키보드로 시트를 열면 제목에 포커스 링이 그려졌다(과제 8 전부터 같음) | 선택자를 `.tb-sheet .tb-sheet-title:focus`로 |

고치지 않고 남긴 것

- 320px `/planner/daily`에서는 한 시간이 안 된 기록 중 블록에 "기록 중"만 보이고 제목은 잘린다(한 줄 보장은 지킨다).
- 스크롤 막대가 폭을 차지하면 `/chat`과 스크롤 없는 화면에도 오른쪽에 막대 자리 8px이 비어 있다.
- 헤더가 화면 밖으로 밀린 상태에서 `/`·`N`으로 연 겹침을 닫으면 포커스가 헤더 버튼이 아니라 `body`에 남는다. 보던 위치를 지키는 대신이며 `R`과 같다.

### 고친 뒤 전체 확인

전체 시험은 마지막 수정(시트 제목 링) 전에 돌렸다. 그 뒤에는 겹침·토큰·강제 색 시험 68개 PASS와 `build:web` PASS를 확인했다.

| 명령 | 종료 코드 | 결과 |
| --- | --- | --- |
| `npm run build:web`, `npm run build:admin` | 0 | PASS |
| `node --test --test-concurrency=1 tests/*.test.mjs` | 1 | FAIL. 3076개 중 3075개 PASS. `category-select.test.mjs`의 D-Day 1건은 고정 자료 날짜 `2026-12-31`이 실행일(2027-01-01)에 지난 날짜가 되어 목록에서 빠진다. `TZ=Etc/GMT+12`(아직 2026-12-31)에서는 이 파일 18개가 모두 PASS다. 이 묶음에서 바꾼 파일이 아니라 고치지 않았다 |
| `python3 -B scripts/verify_agent_kit.py`, `python3 scripts/docs/verify_documentation.py` | 0 | PASS |

## 과제 3·5·7 (2027-01-01)

| 명령(`frontend`) | 종료 코드 | 결과 |
| --- | --- | --- |
| `node --test --test-concurrency=1 tests/recording-undo.test.mjs`(구현 전) | 1 | FAIL(기대한 실패) |
| 과제 3: recording-undo·recording-shared·recording·record-client·timer-client | 0 | PASS(77개) |
| 과제 5: recording-undo-shell·recording-shared(구현 전) | 1 | FAIL(기대한 실패) |
| 과제 5: 위 둘과 recording-undo·tb-toast·today-view·i18n-dictionary·overlay-focus·recording·design-tokens·shell-layout | 0 | PASS(159개) |
| 과제 7: plan-gaps·timeline-recording(구현 전) | 1 | FAIL(기대한 실패) |
| 과제 7: 위 둘과 today-view·reschedule·plan-actual-widget·i18n-dictionary·stats*·design-tokens·forced-colors·ios14-compat | 0 | PASS(188개) |

### 화면 확인

방법은 앞의 "화면 확인"과 같다(개발 서버 5211, 헤드리스 Chromium, 브라우저 안 가짜 API). 실제 백엔드·DB와는 확인하지 않았다.

| 경로 | 확인한 것 | 결과 |
| --- | --- | --- |
| `/tasks` 1280·390·320px | 키보드만으로 `R` → Enter: 묻지 않고 끝나고 "되돌리기"에 포커스, 되돌린 뒤 보이는 정지 단추로 포커스, 낭독 문장 하나 | PASS |
| `/`·`/planner/daily`·`/focus`·`/tasks` | 정지 단추를 키보드로 누르면 "되돌리기", 마우스·터치(390px, `/planner/daily` 제외)로 누르면 본문(오늘은 기록 시작 단추)으로 포커스. 5초 뒤 닫힘, 포커스·hover면 멈춤 | PASS |
| `/tasks` | 거절(409)은 오류 띠에 이유. 응답을 잃으면 "확인하는 중", 서버를 읽은 뒤 되돌려졌으면 성공, 아니면 오류 띠 | PASS |
| `/tasks` | 오프라인이면 먼저 묻고 취소하면 그대로. 다른 화면으로 가도 알림이 남음 | PASS |
| 알림 1280·390·320px | 라이트·다크·고대비·파스텔 글자 대비 14:1 이상(문장·단추), 긴 제목은 줄바꿈, 가로 넘침 없음. 강제 색에서 테두리와 포커스 선 | PASS(고친 뒤) |
| `/chat` 대화방 390px | 입력칸은 가리지 않지만 그 아래 보내기 단추 줄을 알림이 떠 있는 동안 덮는다. 1280px은 겹치지 않는다 | REVIEW |
| `/`·`/planner/daily` 1280·390·320px | 차이 문장이 한 번 보이고 마지막 실제 블록 이름에 붙음, Tab이 시작 순, 겹친 블록이 앞으로 나오고 포커스 선이 잘리지 않음, 긴 제목 줄바꿈, 가로 넘침 없음. 라이트·다크·고대비·파스텔·강제 색 | PASS |
| `/planner/daily` 1280·390px | 기록 블록을 누르면 상세 제목으로 포커스, 같은 블록을 다시 눌러도 같음, 목록에서 누르면 옮기지 않음, 기록 중 블록도 Enter로 열림 | PASS |
| `/` | 일정 블록을 Enter로 열면 그 일정 상세가 뜸 | PASS |

화면에서 찾아 고친 결함: 알림 문장이 전역 `p` 색을 써 라이트·파스텔에서 읽히지 않았다(글자색을 물려받게 함). 응답을 잃은 되돌리기의 실패 이유가 브라우저 영문 오류였다(우리말 문구로 바꿈). 플래너 일간에서 기록 블록마다 `aria-current="page"`가 붙었다(지움). 셋 다 시험을 먼저 실패시킨 뒤 고쳤다.

NOT_RUN: 실제 백엔드를 붙인 되돌리기, 화면 읽기 프로그램 낭독, iOS·Android 실기, 200% 확대, 두 탭·두 기기 동시 사용. (실제 백엔드를 붙인 되돌리기는 아래 2027-01-02 실행에서 확인했다.)

### 전체 확인

커밋 `81083ab8`에서 돌렸다.

| 명령 | 종료 코드 | 결과 |
| --- | --- | --- |
| `npm run build:web`, `npm run build:admin` | 0 | PASS |
| `node --test --test-concurrency=1 tests/*.test.mjs` | 1 | FAIL. 3134개 중 3133개 PASS. 남은 1건은 앞과 같은 `category-select.test.mjs`의 D-Day 날짜(고정 자료 `2026-12-31`)이고 다른 브랜치에서 고친다. `TZ=Etc/GMT+12`에서는 이 파일 18개가 모두 PASS다 |
| `node scripts/frontend-api-contract.mjs --check`, `node scripts/api-inventory.mjs --check` | 0 | PASS(423개) |
| `python3 -B scripts/verify_agent_kit.py`, `python3 scripts/docs/verify_documentation.py` | 0 | PASS |

백엔드는 이번에 바꾸지 않아 시험을 돌리지 않았다(NOT_RUN).

## 공통

- 보안: 인증 없음 401, 다른 계정 404, `version` 외 필드 400, SQL 자리표시자, 동시 요청을 시험으로 확인. 과제 4·6·8은 새 입력·API·저장이 없고 제목·문구는 Vue 글자 묶기로만 그린다. SW 49·웹 28 ID별 전수 점검은 NOT_RUN.
- 웹 접근성: 과제 4·6·8의 낭독 문장, 포커스 복귀, 끌기 대신 쓰는 단추, 동작 줄이기, 강제 색 규칙을 시험으로 확인. KWCAG ID별 점검과 화면 읽기 프로그램 확인은 NOT_RUN.
- 오탐 제외: 없음.
- 과제 3·5·7은 새 저장이 없고 새 요청은 `POST /api/planner/recordings/{id}/reopen`(과제 2) 하나다. 서버 문구와 제목은 Vue 글자 묶기로만 그린다.
- NOT_RUN: 실제 백엔드를 붙인 화면 확인, 실기기. 과제 9·10은 아직 하지 않았다.

## 과제 9·10과 작은 지적 (2027-01-02)

`feat/user-2fa-sessions`를 merge 한 뒤 진행했다. 병합으로 `lean-qr`가 늘어 `npm ci --before=2026-12-28T00:00:00Z`를 다시 돌렸다(종료 코드 0, 잠금 파일 변화 없음).

| 명령 | 종료 코드 | 결과 |
| --- | --- | --- |
| `node --test --test-concurrency=1 tests/dday-table-view.test.mjs tests/menu-model.test.mjs tests/touch-targets-imp026.test.mjs`(구현 전) | 1 | 36개 중 7개 FAIL |
| 위 파일과 category-select·confirm-personal·browser-check-fixes·account-wall-clock·selection-aria-pressed-filters·critical-fixes·i18n-dictionary(구현 뒤) | 0 | PASS(169개) |
| `node --test --test-concurrency=1 tests/tb-toast.test.mjs tests/recording-undo.test.mjs`(Esc, 구현 전) | 1 | 2개 FAIL |
| `node --test --test-concurrency=1 tests/tb-toast.test.mjs tests/recording-*.test.mjs`(구현 뒤) | 0 | PASS(75개) |
| `node --test tests/plan-gaps.test.mjs`(하루를 넘는 일정, 구현 전) | 1 | 1개 FAIL |
| `node --test --test-concurrency=1 tests/plan-gaps.test.mjs tests/timeline-recording.test.mjs`(구현 뒤) | 0 | PASS(37개) |

`category-select.test.mjs`는 `fix/npm-ci-lock`의 내용을 그대로 가져왔다. 계획의 표 화면 경로 인자 변경은 하지 않았고, 표 보기 주소는 `dday-table-view.test.mjs`가 본다.

### 전체 확인 (`2fa464b5`)

| 명령 | 종료 코드 | 결과 |
| --- | --- | --- |
| `./gradlew test --rerun --console=plain`(`backend`) | 0 | PASS. 1335개, 실패·오류·건너뜀 0 |
| `npm run build:web`(`frontend`) | 0 | PASS |
| `node --test --test-concurrency=1 tests/*.test.mjs` | 0 | PASS. 3452개, 실패 0 |
| `node scripts/frontend-api-contract.mjs --check` | 0 | PASS(430개) |
| `node scripts/api-inventory.mjs --check` | 0 | PASS(430개) |
| `node scripts/audit-api-docs.mjs --check` | 1 | FAIL. `Current operations JSON is stale`. 이 묶음 전부터 같다 |
| `python3 -B scripts/verify_agent_kit.py` | 0 | PASS |
| `python3 scripts/docs/verify_documentation.py` | 0 | PASS |

전체 확인 뒤에는 문서만 고쳤다. 문서를 읽는 화면 시험 285개와 문서 검사 두 개를 다시 돌려 PASS다.

## 남은 화면 확인 (2027-01-02 실행)

환경: 격리 MySQL 8.4·Redis 7.4 컨테이너, 이 브랜치의 chat-local 백엔드 jar, Vite 개발 서버, headless Chromium(Playwright, ko-KR, Asia/Seoul). 가짜 API 응답은 쓰지 않았고, 연결 끊기만 브라우저에서 만들었다. 390px 조작은 터치 에뮬레이션이다.

자료: 시험 계정, 오늘 09:00~10:00 일정 1건, 어제부터 나흘에 걸친 일정 1건, D-Day 2건(하나는 고정, 분류 있음), 대화방 1개. 경과 시간은 이 확인용 DB의 시작 시각을 앞당겨 만들었다.

| # | 확인 | 결과 | 한 것 |
|---|---|---|---|
| 1 | 기록 종료 뒤 5초 안에 "되돌리기". 새 항목 없이 같은 기록이 이어진다 | PASS | 1440·390. 같은 id, 행 수 그대로, 새로 고침 뒤에도 진행 중. 알림은 약 4.9초 뒤 사라진다 |
| 2 | 일시정지 상태에서 끝낸 기록을 되돌리면 일시정지이고 경과 시간이 같다 | PASS | 1440·390. DB 상태 PAUSED, 몇 초 뒤와 새로 고침 뒤에도 같은 시간 |
| 3 | 키보드만으로 되돌리기. 알림 안에서 Esc로 닫힌다. 서버를 끊고 되돌리기를 눌러 확인 중일 때도 Esc로 닫히고 결과가 나중에 읽힌다 | PASS | 1440만. 포커스가 알림에 있으면 7초 뒤에도 남는다. 요청이 서버에 닿지 않은 경우와 닿았지만 답을 잃은 경우를 나눠 확인했다. 나중 결과는 라이브 영역 글자로 확인했고 실제 화면 읽기는 아래 NOT_RUN이다 |
| 4 | 기록 중 블록이 타임라인에 보이고 합계는 바뀌지 않는다 | PASS | 1440·390, 24시간 보기. 홈의 실제 합계가 기록 중에도 같고(합계 비교는 1440) "기록 중인 시간은 끝낸 뒤에 더해요"가 보인다 |
| 5 | 일정에서 시작한 기록에 "계획보다 30분 적어요"가 한 번 보인다. 이틀보다 긴 일정에는 그 일정이 걸친 어느 날에도 차이 문장이 없다 | PASS | 일정 화면에서 기록을 시작해 앞당긴 뒤 끝냈다. 긴 일정은 걸친 나흘 모두에 연결된 실제 시간을 두고 확인했다(셋은 DB에 복사) |
| 6 | 일정·실제 블록을 Tab·Enter로 연다 | PASS | 계획은 일정 상세 대화상자, 실제는 기록 상세로 가고 제목에 포커스가 간다. 390은 탭으로도 확인 |
| 7 | 390px 시트를 끌어 닫는다. 열려 있는 동안 뒤 화면이 움직이지 않는다 | PASS | 터치 이벤트, 로그아웃 상태의 로그인 안내 시트로 확인. 짧게 끌면 제자리, 길게 끌거나 제목을 끌면 닫힘. 시트가 없을 때는 같은 손짓에 본문이 움직이고 열려 있을 때는 그대로, 닫은 뒤 다시 움직인다 |
| 8 | `/events/dday`가 `/dday?view=table`로 간다. 320·390·1280px에서 두 보기의 머리 줄바꿈, 새로 고침, 상세에 갔다가 뒤로, 고정 메뉴. 표 보기에 저장 위치 안내·목록 상태가 한 벌이다 | PASS | 가로 넘침 없음. 고정해 둔 옛 경로는 D-Day로 옮겨진다. 저장 위치 안내(로그아웃)와 불러오기 실패 안내가 각각 한 번 |
| 9 | "카드 / 표"를 방향키로 바꾸면 고른 단추에 포커스가 남는다 | PASS | 네 방향키, 1440·390. 포커스 링이 잘려 보이는 것은 아래 C |
| 10 | 동작 줄이기에서 토스트·맥동·시트 움직임 | PASS | 보통 설정에서는 tb-toast-in·tl-pulse·tl-grow·tb-sheet-in이 돌고, 동작 줄이기에서는 도는 애니메이션이 없다 |
| 11 | 오프라인에서 끝내면 확인 창이 뜨고 되돌리기가 없다 | PASS | 1440·390. 취소하면 그대로. 확인하면 서버에 닿지 않아 "기록 중"이 남고, 다시 연결해 한 번 더 끝내면 처음 끝낸 시각으로 저장되며 되돌리기는 없다 |
| 12 | 쓰인 기록과 뒤에 끝낸 기록이 있으면 되돌리지 않는다(MySQL) | PASS | 1440만. 알림의 되돌리기로 두 경우를 따로 확인. 409 안내가 오류 띠에 보이고 DB 행은 그대로다. "쓰인 기록"은 경력 활동의 근거로 연결해 만들었다 |

### 추가 확인

| 항목 | 결과 | 내용 |
|---|---|---|
| A. 1440·768·390·320px × 라이트·다크·고대비: 알림, 진행 블록, 시트, D-Day 두 보기 | PASS | 가로 넘침 없음, 잰 글자 대비 5.5:1 이상. 좁은 폭의 블록 글자 잘림은 G |
| B. 영어 | FAIL | 320px에서 휴대폰 기록 막대의 "Stop recording" 단추가 오른쪽으로 잘린다(홈에서 가장 크게). 막대 코드는 이 브랜치에서 바꾸지 않았다 |
| C. 키보드 포커스 표시 | FAIL | "카드 / 표"의 포커스 링이 한 변만 보인다. 전역 `[tabindex]:focus-visible`(interaction.css)의 바깥 링이 `TbSegmented`의 안쪽 링을 덮고 가로 스크롤 트랙이 자른다. 빌드한 CSS에서도 interaction.css 규칙이 뒤에 온다. 원인 두 파일은 이 브랜치에서 바꾸지 않았고 "카드 / 표" 전환은 이 브랜치에서 새로 넣었다. 되돌리기 단추의 링은 온전하다 |
| D. iOS·Android 네이티브, 실기기 | NOT_RUN | 옛 iOS의 뒤 화면 고정 포함 |
| E. 실제 화면 읽기(5초가 충분한지 포함) | NOT_RUN | |
| F. Safari·Firefox, Windows 강제 색, 200% 확대 | NOT_RUN | |
| G. 좁은 폭의 진행 블록 제목 | FAIL | 24px 높이 블록에서 "기록 중"/"Recording" 표시가 첫 줄을 차지해 제목이 가려진다(320px 한국어, 390px 영어). 390px 한국어는 한 줄로 보인다. 접근 이름에는 제목이 있다 |
| H. 영어의 되돌리기 실패 문구 | NOT_RUN | 확인 중 문구까지만 화면에서 봤다 |

관찰(실패로 세지 않음): 390px 대화방에서 알림이 보내기 줄을 가리는 것은 다시 보였다(IMP-150). 오프라인 종료의 오류 안내는 브라우저 문구 "Failed to fetch" 그대로다(main에도 같은 처리). 홈의 하루 합계 차이는 긴 일정도 더해 "계획보다 23시간 …"처럼 보인다(일정별 차이 문장과 별개). D-Day 새로 만들기 단추 이름이 카드와 표에서 다르다. 24시간 보기의 30분 블록 글자와 320px의 1시간 계획 블록 둘째 줄이 잘린다(이 브랜치 전부터인지는 견주지 않았다).

배포 순서: 서버를 먼저, 화면을 나중에 낸다. 되돌릴 때는 화면이 먼저다. 이 묶음 자체의 DB 변경은 없다.

알려진 남은 점: 위 B·C·G, 390px 대화방에서 되돌리기 알림이 떠 있는 동안 보내기 줄을 가린다(backlog IMP-150). 5초가 화면 읽기 사용자에게 충분한지는 실기기 확인 전까지 REVIEW, 옛 iOS의 뒤 화면 고정은 NOT_RUN이다.

## 결함 B·C·G 수정과 재확인 (2027-01-02, 커밋 `cf36a574`·`03821da4`·`7c1dd16e`)

위 표의 FAIL 3건은 수정 전 결과다. 같은 구성(격리 MySQL 8.4·Redis 7.4, chat-local 백엔드, headless Chromium, ko-KR·Asia/Seoul, 타임라인 24시간 보기)에서 수정 전 상태를 다시 재현하고 고친 뒤 확인했다.

| 항목 | 수정 | 재확인 | 한 것 |
|---|---|---|---|
| C 포커스 링 | `TbSegmented`의 포커스 규칙 특정도를 전역 `[tabindex]:focus-visible`보다 높였다. `interaction.css`는 그대로다 | PASS | 빌드한 번들. 라디오("카드 / 표")와 링크(기록 하위 메뉴) 방식, 선택하지 않은 칸, 라이트·다크·고대비, 1440px. 네 변이 모두 보인다. 쓰는 곳은 세 곳이다: `DdayView`·`RecordsNav`는 브라우저에서 봤고 `HomeView`는 같은 컴포넌트라 코드로만 확인했다 |
| B "Stop recording" 잘림 | 390px 미만의 기록 막대를 높이 56 안에서 두 줄(상태 / 경과·제목)로 바꿨다. 360·375px 영어는 한 줄에서 제목이 반 글자만 남아 같은 배치에 넣었다 | PASS | 320·360·390·1440px × 한·영 × 세 테마(40분 경과, 진행 중): 단추 잘림·가로 넘침 없음, compact 막대 높이 56. 일시정지·2시간 경과는 320·390px 라이트(360·375px 영어는 2시간 경과만)에서 봤다. 이때는 규칙이 아직 막대 컴포넌트 파일에 있었다 |
| G 진행 블록 제목 가림 | 600px 미만에서 제목을 "기록 중" 앞에 둔다. 접근 이름은 그대로다 | PASS | 320·390px 한·영, 시작 직후·40분·2시간·일시정지. 제목이 첫 줄에 보인다. 24px 블록에서는 상태 글자가 보이지 않고, 제목이 세 줄이 되는 약 67px(2시간) 블록에서도 상태 글자가 잘린다. 상태는 기록 막대가 알린다. 긴 제목은 말줄임 없이 블록에서 잘린다 |

| 명령 | 종료 코드 | 결과 |
|---|---|---|
| `node --test --test-concurrency=1 tests/*.test.mjs`(`frontend`, `7c1dd16e`) | 0 | PASS. 3452개, 실패 0 |
| `npm run build:web` | 0 | PASS |
| `npm run build:admin` | 0 | PASS |
| `node --test tests/user-build-no-admin.test.mjs` | 0 | PASS. 5개 |
| `python3 -B scripts/verify_agent_kit.py` | 0 | PASS |
| `python3 -B scripts/docs/verify_documentation.py` | 0 | PASS |

`backend`는 바꾸지 않아 다시 돌리지 않았다(N/A).

남은 NOT_RUN은 D·E·F·H다. M3(390px 대화방에서 알림이 보내기 줄을 가림, IMP-150)은 고치지 않았다. `TbTabs`는 같은 안쪽 링 규칙을 쓰지만 이번에 확인하지 않았다(NOT_RUN).

## 앞 브랜치 병합 뒤 (2027-01-02, `e671d04a`)

`feat/user-2fa-sessions` `103790d5`(`feat/input-safety` `7ac5ea14` 포함)를 충돌 없이 합쳤다.

| 명령 | 종료 코드 | 결과 |
| --- | --- | --- |
| `./gradlew test --rerun --console=plain`(`a6809f69`, 이후 `backend/` 변경 없음) | 0 | PASS. 1335건, 실패·오류·건너뜀 0 |
| `node --test --test-concurrency=1 tests/*.test.mjs` | 0 | PASS. 3569건, 실패 0 |
| `npm run build:web`, `npm run build:admin` | 0 | PASS |
| `node --test tests/user-build-no-admin.test.mjs`(새 빌드) | 0 | 5건 통과 |
| `verify_agent_kit.py`, `verify_documentation.py` | 0 | PASS |
