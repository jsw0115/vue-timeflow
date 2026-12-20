# 검증 기록

- 실행 일시/환경: 2026-12-20, macOS, Node v26.13.1, 격리 개발 DB(chat-local, MySQL 8.4·Redis 7.4), Chromium(Playwright 캐시) 헤드리스.
- 명령/버전/종료코드:
  - RED: `node --test tests/confirm-share.test.mjs` → 6/6 실패(빈 채로 통과하던 3건은 호출 수 단언을 더한 뒤 확인).
  - GREEN: 같은 명령 → 6/6 통과.
  - `node --test --test-concurrency=1 tests/*.test.mjs` → 997개 중 997 통과, 실패 0(종료 0).
  - `npm run build:web` → 성공.
  - `python scripts/docs/verify_documentation.py`, `python -B scripts/verify_agent_kit.py` → PASS.
- 실제 테스트 결과: PASS — 브라우저(격리 DB) 호출 12곳 + 친구 찾기 모달 위 차단 1건 × 320·768·1440px = 39건. 모두 열림, 대화상자가 화면 안, 가로 넘침 없음, 버튼 높이 ≥ 44px, 처음 포커스(파괴적은 취소, 기본은 실행), Tab 4번 뒤에도 대화상자 안, Esc로 닫힘, 닫은 뒤 포커스가 누른 버튼으로 복귀, 상태 그대로. 1440px에서 취소 버튼은 상태를 바꾸지 않고(12/12), 실행하면 행이 사라지거나 주소가 이동(12/12). 모달 위 확인 창의 Esc는 확인 창만 닫고 모달은 남음(3/3).
- 보안: N/A — 입력·인증·소유권·쿼리·비밀 값 변경 없음. 서버 권한 검사는 그대로.
- 웹 접근성: PASS(자동 측정 범위) — 역할(alertdialog/dialog), 포커스 가두기·복귀, 터치 높이. NOT_RUN — 화면 낭독기, 200% 확대, 실제 iOS·Android 기기, 영어 화면의 실제 렌더(영어 문구는 사전 포함만 시험으로 확인).
- 오탐 제외: 없음.
- 남은 위험과 승인 필요: 백엔드는 바꾸지 않아 Gradle 시험은 NOT_RUN. 문구가 서버 동작의 현재 소스를 근거로 하므로 서버가 바뀌면 문구도 다시 확인해야 한다. 푸시·PR은 사용자 승인 필요.
