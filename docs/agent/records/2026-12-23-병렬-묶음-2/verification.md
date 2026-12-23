# 검증 기록

- 실행 일시/환경: 2026-12-23, macOS(Darwin 27.2), JDK 17, 격리 개발 DB(Docker MySQL 8.4·Redis 7.4), Playwright Chromium headless. 무거운 명령은 `taskpolicy -b`.

| 검사 | 명령 | 결과 |
|---|---|---|
| 백엔드 전체 | `./gradlew test --console=plain --rerun-tasks --no-daemon --max-workers=2` | PASS, 종료 0, 552개(실패·오류·건너뜀 0) |
| 프런트 전체 | `node --test --test-concurrency=1 tests/*.test.mjs` | PASS, 종료 0, 1505/1505 |
| 빌드 | `npm run build:web` | PASS, 종료 0(500kB 초과 번들 경고 남음) |
| API 목록·계약 | `api-inventory.mjs --check`, `frontend-api-contract.mjs --check` | PASS, 종료 0 |
| 문서·지침 | `verify_documentation.py`, `verify_agent_kit.py` | PASS, 종료 0(구조 검사) |
| 공백 검사 | `git diff --check origin/main..HEAD` | PASS, 종료 0 |
| 반복 | `account-look.test.mjs` 보통 우선순위 100회 | PASS, 실패 0 (`account-look-repeat.txt`) |
| MySQL 겹침 | `imp057-mysql-before.txt`·`imp057-mysql-after.txt` | PASS |
| 브라우저 | `ui-flow.cjs`, `ui-flow.txt` | PASS(11번은 고친 뒤 재실행), 일부 REVIEW |

- 보안(IMP-057): 로그인 제한의 횟수(5회)·잠금 시간(15분)·응답 코드는 바꾸지 않았다. 잠금 뒤 403과 없는 이메일의 동작을 확인했다. SW 49·웹 28 정식 진단은 NOT_RUN.
- 웹 접근성: 바꾼 곳의 키보드 포커스 이동, 터치 높이 44px, `aria-describedby` 연결을 확인했다. 화면낭독기·200% 확대·색각 이상 시뮬레이션은 NOT_RUN. KWCAG 전체 점검은 NOT_RUN.
- 리뷰: 새 리뷰어 에이전트, Critical 0, Important 1(`useCommunity`의 늦은 응답)은 실패 시험부터 고쳤다. Minor는 backlog IMP-059.
- 오탐 제외: 없음.
- 남은 위험: MySQL에서만 나는 교착은 H2 시험이 잡지 못한다. 시험 계정과 자료가 격리 개발 DB에 남아 있다.
