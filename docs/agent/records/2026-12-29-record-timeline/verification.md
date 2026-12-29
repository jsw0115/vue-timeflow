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
