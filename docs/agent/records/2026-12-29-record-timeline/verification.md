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

## 공통

- 보안: 인증 없음 401, 다른 계정 404, `version` 외 필드 400, SQL 자리표시자, 동시 요청을 시험으로 확인. SW 49·웹 28 ID별 전수 점검은 NOT_RUN.
- 웹 접근성: N/A(화면 변경 없음).
- 오탐 제외: 없음.
- NOT_RUN: 프런트 빌드·전체 시험·화면 확인. 화면 과제(3~9)를 아직 하지 않았다.
