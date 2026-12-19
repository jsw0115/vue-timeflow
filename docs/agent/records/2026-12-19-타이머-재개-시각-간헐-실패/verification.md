# 검증 기록

- 실행 일시/환경: 2026-12-19, macOS, JDK 17, Gradle Wrapper. 테스트는 H2. 개발 서버(Vite·bootRun)가 떠 있는 상태에서 실행했다.
- 결과 표기: PASS / FAIL / REVIEW / NOT_RUN / N/A

| 명령 | 종료 코드 | 결과 | 상태 |
|---|---|---|---|
| RED: `./gradlew test --rerun-tasks --tests ...TimerRecordingTest.resumeNeverStoresZeroLengthPauseAndRecordingCanFinish` (구현 전) | 1 | 11번째 반복에서 `from == to`로 실패 | PASS(의도한 실패) |
| GREEN: `./gradlew test --rerun-tasks --tests ...TimerRecordingTest` | 0 | 구현 후 3회 연속 성공 | PASS |
| 같은 명령 15회 반복 | 0 | 15/15 성공(수정 전 6회 중 1회 실패) | PASS |
| `./gradlew test --console=plain --rerun-tasks` 2회 | 0 | 500개, failures 0, errors 0, skipped 0 (기존 499 + 새 테스트 1) | PASS |
| `bash .claude/skills/timeflow-dev-cycle/scripts/verify.sh` | 0 | 백엔드 500개, 프런트엔드 955/955, build:web, API 계약, 문서, 에이전트 키트 모두 PASS | PASS |

## NOT_RUN / REVIEW
- REVIEW: 새 RED 테스트는 시계를 주입하지 않아 같은 밀리초를 강제하지 못하고 확률(JVM이 달면 약 89%)에 기댄다. 300회 반복이라 구현 전 RED는 확인했지만, 이론상 모두 1ms 이상이 나오면 통과할 수 있다.
- NOT_RUN: 실제 HTTP 경유(MockMvc 포함) 1ms 안 연타 재현, 다른 시간대·다중 인스턴스 시계 오차, 운영 환경.
- NOT_RUN: `finish`가 일시정지 상태에서 `endedAt == 일시정지 from`으로 길이 0 구간을 만드는 인접 경로(context-notes 참고).
- 보안: N/A. 웹 접근성: N/A. 오탐 제외: 없음.

## 남은 위험과 승인 필요
- 푸시·PR·병합은 사용자 지시 전까지 하지 않는다.
- 다음 명령: `git push -u origin fix/timer-recording-flaky` (사용자 승인 후).
