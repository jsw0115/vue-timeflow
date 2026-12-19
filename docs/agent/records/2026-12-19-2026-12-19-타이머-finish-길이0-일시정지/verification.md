# 검증 기록

- 일시: 2026-12-19, macOS, 백엔드 테스트는 H2(격리 DB 불필요)
- 서버 동작 변경: 일시정지 중 `endedAt == 마지막 일시정지 from`인 finish가 400 → 200. 요청·응답 모양은 그대로(사용자 승인: B안).

| 명령 | 결과 | 상태 |
|---|---|---|
| 재현(임시 테스트, 삭제함) | end==from → VALIDATION_FAILED "일시정지 구간은 기록 안에서…", from−1ms는 다른 문구로 거부, 실패 뒤 PAUSED·version 불변, from+1ms 정상 | 재현됨 |
| `gradlew test --tests '*TimerRecordingTest'` (수정 전) | 14개 중 새 테스트 1개 실패(ApiException, 183줄) | RED 확인 |
| 같은 명령 (수정 후) | 성공 | PASS |
| `verify.sh` backend `gradlew test --rerun-tasks` | 501개 | PASS |
| `verify.sh` frontend 테스트 / build / API 계약 `--check` / 문서 검증 / 에이전트 키트 | 960/960, 종료 0 ×4 | PASS |
| 계약 재생성 `node scripts/frontend-api-contract.mjs` | 한 줄씩 3개 산출물 변경 | PASS |

- 테스트가 확인하는 것: end==from 정상 종료, elapsedSeconds 540(앞선 일시정지 60초 제외)·600(하나뿐), 열린 일시정지만 제거, 같은 requestId 재전송 시 같은 version·pauses·elapsed, from−1ms는 VALIDATION_FAILED.
- NOT_RUN: 브라우저·실서버에서 화면의 finish 흐름, 화면 자동 재시도 여부(확인 불가).
- 보안: 입력 검증을 느슨하게 하지 않았다(시작 이전·미래 시각·from보다 이른 종료는 그대로 거부). 인증·소유권 경로는 변경 없음.
