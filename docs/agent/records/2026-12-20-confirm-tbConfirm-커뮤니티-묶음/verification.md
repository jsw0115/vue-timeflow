# 검증 기록

- 실행 일시/환경: 2026-12-20, macOS, Node v26.13.1, 격리 개발 DB(chat-local, MySQL 8.4·Redis 7.4), Chromium(Playwright 캐시) 헤드리스.
- 명령/버전/종료코드:
  - RED: `node --test tests/confirm-community.test.mjs` → 구현 전 8/8 실패(구현자 보고서 기록, 호출 수 단언이 맨 앞).
  - GREEN: 같은 명령 → 8/8 통과(구현자와 리뷰어가 각각 실행).
  - `node --test --test-concurrency=1 tests/*.test.mjs` → 999개 중 999 통과, 실패 0.
  - `npm run build:web` → 성공.
  - `python scripts/docs/verify_documentation.py` → 종료 0, errors 없음. `python -B scripts/verify_agent_kit.py` → PASS.
- 실제 테스트 결과: PASS — 브라우저(격리 DB) 9경우(챌린지 2종, 글 삭제, 나가기 2곳, 신청 취소 3곳, 내보내기) × 320·768·1440px = 27건 전부: 열림, 화면 안 배치, 가로·세로 넘침 없음, 버튼 높이 ≥ 44px, 처음 포커스(파괴적은 취소, 기본 톤은 실행 버튼), Tab 4번 뒤에도 대화상자 안, Esc로 닫힘, 포커스가 누른 버튼으로 복귀, Esc에서 서버 변경 호출 0건. 1440px에서 취소 버튼은 상태·서버 호출 없음(9/9), 확인하면 DELETE 정확히 1회와 버튼이 사라짐(9/9).
- 보안: N/A — 입력·인증·소유권·쿼리·비밀 값 변경 없음. 서버 권한 검사는 그대로.
- 웹 접근성: PASS(자동 측정 범위) — 역할(alertdialog/dialog), 포커스 가두기·복귀, 터치 높이. NOT_RUN — 화면 낭독기, 200% 확대, 실제 iOS·Android 기기, 영어 화면의 실제 렌더(영어 문구는 사전 포함만 시험으로 확인).
- 오탐 제외: 없음.
- 남은 위험과 승인 필요: 시험은 소스 모양을 정규식으로 검사하므로 대화상자 노출은 브라우저 점검이 보증한다. 백엔드는 바꾸지 않아 Gradle 시험은 NOT_RUN. 문구는 현재 서버 소스를 근거로 하므로 서버가 바뀌면 다시 확인해야 한다. 푸시·PR은 사용자 승인 필요.
