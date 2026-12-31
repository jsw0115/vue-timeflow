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

## 화면 확인 목록 (모두 NOT_RUN)

따로 하는 화면 확인에서 본다. 자료는 로그인한 시험 계정 하나와 오늘 날짜의 일정·끝낸 실제 기록 한 건씩이면 된다.

| 경로 | 상태 | 필요한 자료·방법 |
| --- | --- | --- |
| `/`, `/planner/daily` | 기록 시작 직후: 옅은 신호색 블록이 위에서 아래로 한 번 자라고 "기록 중"이 한 줄 보인다. 지금선 머리가 두 번만 뛴다 | "지금부터 기록" |
| 같은 두 화면 | 일시정지에서 블록이 멈추고 "일시정지"로 바뀐다. 다시 시작해도 지금선이 새로 뛰지 않는다 | 집중 화면에서 일시정지·재개 |
| 같은 두 화면 | 종료하면 같은 블록이 잉크 채움으로 바뀌고 블록은 하나다 | 기록 종료 |
| 같은 두 화면 | 보내지 못한 종료가 있으면 그 종료 시각까지만 그린다 | 연결을 끊고 종료 |
| `/planner/daily` | 전날 시작한 기록은 하루 시작부터 그리고, 전날 화면에는 전날 몫이 나온다 | 전날 23시쯤 시작한 진행 중 기록 |
| `/planner/daily` | 08~23시 보기 밖의 기록은 "보이는 시간 밖" 수에 들어간다. "계획"만 보면 숨는다 | 08시 전에 시작한 진행 중 기록 |
| 같은 두 화면 | 다른 탭에 갔다가 돌아오면 지금선이 두 번 뛴다 | 진행 중 기록 |
| 같은 두 화면 | 320·390·1280px, 라이트·다크·고대비·파스텔, 강제 색(기록 중 블록 2px `Highlight` 테두리), 동작 줄이기(운영체제·앱 설정 각각)에서 움직임이 없다 | 진행 중 기록 |
| 로그인 안내 시트(로그아웃에서 `R`) 390px | 손잡이·머리를 끌면 따라 내려오고, 1/4 또는 80px를 넘기면 닫힌다. 덜 끌면 돌아온다. 위로는 끌리지 않는다. 닫기 단추·Esc·바탕 누르기도 닫는다. 닫힐 때 놓은 자리에서 이어 내려간다 | 로그아웃 |
| 같은 시트 1280px | 끌리지 않고 옅어지기만 한다 | 로그아웃 |
| 긴 화면에서 연 시트·`TbModal`·`TbDialog` | 뒤 화면이 움직이지 않고 스크롤 위치가 그대로다. 겹쳐 열고 어느 순서로 닫아도 마지막에 풀린다. 겹침 안 스크롤은 된다 | 스크롤할 만큼 긴 목록 |
| 같은 화면, 스크롤 막대가 늘 보이는 설정 | 겹침을 열 때 본문이 옆으로 움직이는지. 움직이면 `scrollbar-gutter: stable`을 더한다(계획 13번) | macOS "항상 표시" 또는 Windows |
| `TbToast` | 과제 5에서 셸에 붙인 뒤 본다. 아직 쓰는 화면이 없다 | 과제 5 |
| iOS·Android | 시트 끌기, 뒤 화면 고정, 토스트가 하단 탭 위에 뜨는지 | 실기기 또는 시뮬레이터 |

## 공통

- 보안: 인증 없음 401, 다른 계정 404, `version` 외 필드 400, SQL 자리표시자, 동시 요청을 시험으로 확인. 과제 4·6·8은 새 입력·API·저장이 없고 제목·문구는 Vue 글자 묶기로만 그린다. SW 49·웹 28 ID별 전수 점검은 NOT_RUN.
- 웹 접근성: 과제 4·6·8의 낭독 문장, 포커스 복귀, 끌기 대신 쓰는 단추, 동작 줄이기, 강제 색 규칙을 시험으로 확인. KWCAG ID별 점검과 화면 읽기 프로그램 확인은 NOT_RUN.
- 오탐 제외: 없음.
- NOT_RUN: 위 화면 확인 목록, 실기기. 과제 3·5·7·9·10은 아직 하지 않았다.
