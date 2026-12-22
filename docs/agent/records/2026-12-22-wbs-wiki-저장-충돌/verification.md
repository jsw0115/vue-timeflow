# 검증 기록

- 실행 일시/환경: 2026-12-22, macOS(Darwin 27.2). 브라우저는 격리 개발 DB(Docker MySQL·Redis), `chat-local` 백엔드, Vite, Playwright Chromium.
- 명령/버전/종료코드:

| 명령 | 종료 코드 | 결과 |
| --- | --- | --- |
| `node --test --test-concurrency=1 tests/*.test.mjs` (frontend, `50eb36e` 내용) | 0 | PASS 1145/1145 |
| `npm run build:web` | 0 | PASS(청크 크기 경고) |
| `python3 scripts/docs/verify_documentation.py` | 0 | PASS(errors 0) |
| `python3 -B scripts/verify_agent_kit.py` | 0 | PASS(구조 확인이며 SAST·접근성 검사가 아님) |
| `git diff --check` | 0 | PASS(스테이징 내용은 `git diff --cached --check`) |

- 실제 테스트 결과:
  - RED: 첫 구현 전 새 시험 25개 중 23개 실패. 리뷰 반영 전 38개 중 10개 실패.
  - 시험 검출력: 소스를 7가지로 망가뜨려 각각 1~7개 실패를 확인하고 원래대로 되돌렸다.
  - 브라우저 PASS: 충돌 비교(두 화면), 다시 누르기, 두 선택, 삭제, 내 저장 중에 연 창 4가지, 로그아웃 상태 저장, 창을 연 채 로그아웃, 위키 상위 문서 삭제, 1440·768·320 넘침 0, 44px, 키보드·포커스 복귀, 화면 오류 0. 비교 중 두 번째 충돌, "내 내용으로" 연결 실패 뒤 포커스·입력 유지, 접기·고정 직후 재시도 흐름.
  - NOT_RUN: 화면낭독기, 200% 확대, iOS·Android, `syncedCollection` 수정이 닿는 다른 화면의 브라우저 확인, `50eb36e`의 재리뷰.
  - N/A: 백엔드 시험, API 계약(서버·API 변경 없음).
- 보안: 정식 SW 49·웹 28·OWASP 진단은 NOT_RUN. 변경 범위에서 인증·권한·서버 입력 검증은 바뀌지 않았고 `v-html`을 더하지 않았다.
- 웹 접근성: 키보드 조작·포커스 이동·`role=alert`·터치 44px 확인. 화면낭독기 NOT_RUN.
- 오탐 제외: 없음.
- 남은 위험과 승인 필요: backlog IMP-043. PR #38·#40·#41이 먼저 병합돼야 한다. 열린 문서 PR과 07·backlog·README가 겹칠 수 있다.
