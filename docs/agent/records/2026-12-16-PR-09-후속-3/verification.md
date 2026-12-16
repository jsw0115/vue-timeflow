# 검증 기록

- 실행 일시/환경: 2026-12-16, macOS(Darwin 27.2), JDK 17, Node(저장소 요구 >=22.12), 자동 시험 H2, 브라우저·경합은 격리 개발 MySQL 8.4·Redis 7.4(Docker), Chrome for Testing 151 헤드리스.
- 명령/버전/종료코드:
  - `backend`: `./gradlew test --console=plain` → 484개 중 1개 실패(`TimerRecordingTest.serverInstantsAreMillisecondsSoTargetEndIsExact`, 알려진 간헐 실패), 종료 코드 1. 같은 시험 단독 `./gradlew test --console=plain --tests '*TimerRecordingTest'` → BUILD SUCCESSFUL. 판정: **REVIEW**(나머지 483개 통과).
  - `frontend`: `node --test --test-concurrency=1 tests/*.test.mjs` → 664 pass, 0 fail. **PASS**.
  - `frontend`: `npm run build:web` → built(청크 크기 경고만). **PASS**.
  - `frontend`: `node scripts/frontend-api-contract.mjs --check` → `Verified 349 operations and 229 schemas`, 종료 코드 0. **PASS**.
  - 루트: `python3 scripts/docs/verify_documentation.py` → `errors: []`. **PASS**. `python3 -B scripts/verify_agent_kit.py` → PASS.
- 실제 테스트 결과: 새 시험 — `ScheduleTimeZoneTest` 7, `DueRemindersTest` +4(26), `NotificationActionsTest` +2(19), 프런트 `day-boundary`·`routine-store` 케이스. 브라우저·실서버 시나리오 A(Auckland)·B(LA)·C(Kiritimati 시작 4시 새벽 02:00)·D(서울 회귀)·E(서울 계정 1440·390px, 키보드)·F(경합 스크립트 5라운드, 종료 코드 0) 모두 PASS. 경합은 5라운드 모두 skip 409로 졌고 반대 순서 사례 없음(REVIEW). 상세는 07 RUN-314.
- 보안: SW 49·웹 28·OWASP 대조 NOT_RUN(새 입력·권한·저장소 접근 없음).
- 웹 접근성: KWCAG 점검 N/A(모양 변경 없음). 알림 "완료" 버튼 Tab 접근·2px 포커스 링 PASS(서울 계정 1440px). 화면 낭독기·Chrome 외 브라우저·실기기·200% 확대·320px NOT_RUN.
- 오탐 제외: 없음.
- 남은 위험과 승인 필요: IMP-038(프로필 로드 전 날짜 어긋남 가능, 화면 표시용 오늘 판정, 서울 고정이 남은 4곳 등). 푸시·PR은 요청 전이다.

## 최종 전체 리뷰 반영 (opus, Critical 0·Important 1 → 수정)

- 지적: `appState.js`의 `isRoutineToday`·`isRestToday`가 브라우저 `localDate()`·`getDay()`를 써서, 하루 시작 4시 계정이 화 02:00에 "화요일에만 하는 루틴"을 체크하면 월요일 날짜 PUT이 나가 서버가 400을 돌려주는 회귀.
- 수정 커밋: `574de87`(두 함수와 기본 요일을 `dayBoundary.today()` 기준으로, 시험 `frontend/tests/routine-today-account.test.mjs` 2개), `38e2efc`(`ScheduleTimeZoneTest`에 `Asia/Seoul` 명시 계정 시험 1개).
- RED: `node --test --test-concurrency=1 tests/routine-today-account.test.mjs` → 고치기 전 2개 모두 실패(소스 검사: 두 함수에 `new Date().getDay()`·`localDate()` 남음, 새벽 시험: 화요일 루틴이 오늘 루틴이 아님). GREEN: 고친 뒤 2 pass.
- 재실행: `frontend`에서 `node --test --test-concurrency=1 tests/*.test.mjs` → 666 pass, 0 fail. **PASS**. `npm run build:web` → built(청크 크기 경고만). **PASS**. `backend`에서 `./gradlew test --console=plain --tests '*ScheduleTimeZoneTest'` → BUILD SUCCESSFUL, 8개 실패 0. **PASS**. 서버 전체·계약 검사는 이번 수정이 서버 운영 코드·API를 바꾸지 않아 다시 돌리지 않았다(NOT_RUN).
- 문서: 루트 `python3 scripts/docs/verify_documentation.py` → `errors: []`. **PASS**. `python3 -B scripts/verify_agent_kit.py` → PASS.
- 남은 위험: 프로필을 불러오기 전에는 두 함수도 브라우저 시간대·시작 0시로 판정한다(IMP-038 (1)(2)). 푸시·PR은 요청 전이다.
