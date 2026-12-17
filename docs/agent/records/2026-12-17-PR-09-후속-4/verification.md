# 검증 기록

- 실행 일시/환경: 2026-12-17, macOS(Darwin 27.2), JDK 17, Node(저장소 요구 >=22.12), 자동 시험 H2·MockMvc·Mockito, 브라우저·실서버는 격리 개발 MySQL 8.4·Redis 7.4(Docker)와 Chrome for Testing 151 헤드리스(puppeteer-core, 지정한 chrome-devtools 도구는 Google Chrome stable이 없어 쓰지 못함). 브라우저·서버의 시간대는 Asia/Seoul.
- 명령/버전/종료코드:
  - `backend`: `./gradlew cleanTest test --no-build-cache --console=plain` 5번 → 매번 `499 tests completed, 1 failed`(`TimerRecordingTest.serverInstantsAreMillisecondsSoTargetEndIsExact`, `ApiException: 일시정지 구간은 기록 안에서 시간 순서로 겹치지 않아야 합니다.`), 종료 코드 1. 마지막 실행의 결과 XML 합계 499개·실패 1·오류 0·건너뜀 0. 같은 시험 단독 `./gradlew cleanTest test --no-build-cache --tests '*TimerRecordingTest' --console=plain` → BUILD SUCCESSFUL, 종료 코드 0. 판정: **REVIEW**(나머지 498개 통과).
  - `backend`(참고): 처음 두 번(`./gradlew test`, `./gradlew cleanTest test`)은 Gradle이 이전 결과를 재사용(UP-TO-DATE·FROM-CACHE)해 시험을 실제로 돌리지 않았다. 이 둘은 증빙으로 쓰지 않았다.
  - 기준 main 비교: `git worktree add --detach <임시 폴더> 2c292eb`에서 같은 전체 명령 → `485 tests completed, 1 failed`(같은 시험 1개), 종료 코드 1. 작업 폴더는 지웠다(`git worktree list`는 본 폴더 하나뿐). 이 시험은 이번 변경과 무관하다(`git diff 2c292eb..HEAD`에 `RecordingTime.java`·`TimerRecordingTest.java` 없음).
  - `frontend`: `node --test --test-concurrency=1 tests/*.test.mjs` → `tests 678 / pass 678 / fail 0 / cancelled 0 / skipped 0`, 종료 코드 0. **PASS**.
  - `frontend`: `npm run build:web` → `✓ built in 1.23s`(청크 크기 경고만), 종료 코드 0. **PASS**.
  - `frontend`: `node scripts/frontend-api-contract.mjs --check` → `Verified 349 operations and 229 schemas`, 종료 코드 0. **PASS**.
  - 루트: `python3 scripts/docs/verify_documentation.py` → 종료 코드 0, `errors: []`(markdownFiles 69). **PASS**. `python3 -B scripts/verify_agent_kit.py` → 종료 코드 0, PASS 출력.
- 실제 테스트 결과(작업 중 실행, 각 Task 보고에서 옮김): RED→GREEN — Task 1 `settled`·루틴 저장소 시험 5개 실패 → 통과, 작성 창 시작일·동기화·pristine 시험 각각 실패 → 통과, 프런트 전체 674(Task 1)·676(Task 2 뒤)·677·678(수정 라운드). Task 2 서버 `DueRemindersTest` 봄 틈 1개 실패(`expected: <1> but was: <0>`) → 통과(가을·무관한 날·시작 0시 틈은 처음부터 통과), 프런트 `day-boundary-dst.test.mjs` 2개 실패(120개 순간이 서버와 갈림) → 통과. Task 3 측정 시험 처음부터 통과(`times(1)`→`times(2)` 변이 확인으로 시험이 재고 있음을 확인), 코드 변경 없음. Task 4 `UserTodayTest` 7개 모두 실패 → 통과, 모집장 기준 수정은 이전 코드로 되돌리면 9개 중 2개 실패(폴백 시험은 이전 코드에서도 통과).
- 브라우저·실서버(Task 5, 2026-12-17 08:22~08:52 KST, 코드 `88392eb`와 재확인 `2be6e7b`): 계정 3개(LA 시작 4시, Dhaka 시작 6시, Seoul 기본, 가상 이메일 `t5-*@example.com`). 1280·390px. 완료 PUT은 프로필 응답 뒤(4초 지연 포함)에 계정 날짜로 200, 메모 기본 날짜 LA·Dhaka 12-16, Seoul 12-17, 새 루틴 시작일 LA·Dhaka 12-16, Seoul 12-17. `/routines?new=1`은 처음 FAIL(LA 12-17로 굳음) → `2be6e7b` 뒤 PASS. 자세한 표는 07 RUN-315.
- 보안: 모집 마감 기준이 지원자의 설정이면 마감을 늘릴 수 있다는 자동 검토(MEDIUM) 지적을 고쳤다(`88392eb`, `UserTodayTest.applicantCannotMoveTheDeadlineByChangingTheProfile`). 새 입력·저장소 접근 없음(모집장 조회는 기존 `feature_member` 읽기 1회). SW 49·웹 28·OWASP 점검표 전체 대조는 **NOT_RUN**(해당 범위만 검토, REVIEW).
- 웹 접근성: 화면 모양 변경 없음 → KWCAG 전체 점검 **N/A**. 키보드 포커스·화면 낭독기·200% 확대·폭 320px은 **NOT_RUN**. 390px 가로 넘침 없음(`scrollWidth` 390)은 확인.
- 오탐 제외: 없음. 간헐 실패 시험은 제외·수정하지 않고 REVIEW로 둔다(IMP-035 (16)이 이미 추적하고 이번 관찰은 IMP-040 (17)에 더했다).
- 남은 위험과 승인 필요: 모집 마감 기준(모집장)·공지 기간(요청자)·DEC-92는 구현 판단이라 사용자 승인이 필요하다. 프로필 요청 시간 제한 없음(IMP-040 (1)), 공지 기간이 사용자 시간대마다 다름(IMP-040 (11)). 마지막 커밋 `297896d` 이후 브라우저 재확인과 최종 전체 리뷰는 하지 않았다(NOT_RUN). 푸시·PR은 요청 전이다.
