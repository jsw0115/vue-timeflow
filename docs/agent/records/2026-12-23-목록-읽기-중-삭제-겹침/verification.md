# 검증 기록

- 일시/환경: 2026-12-23, macOS(Darwin 27.2). 브라우저는 격리 개발 DB(Docker MySQL·Redis), `chat-local` 백엔드, Vite(고친 뒤 다시 켬), Playwright Chromium(headless). 코드 `80bc8f7`과 같은 내용이다.

| 명령 | 종료 코드 | 결과 |
| --- | --- | --- |
| `node --test --test-concurrency=1 tests/*.test.mjs` (빌드 전) | 1 | 1341/1342. `device-preview.test.mjs`가 읽는 `dist/index.html`이 없어 1건 실패 |
| `npm run build:web` | 0 | PASS |
| `node --test --test-concurrency=1 tests/*.test.mjs` (빌드 뒤) | 0 | PASS 1342/1342 |
| `node scripts/api-inventory.mjs --check` | 0 | PASS 350개 경로 |
| `node scripts/frontend-api-contract.mjs --check` | 0 | PASS 350개 요청·229개 스키마 |
| `./gradlew test` | - | N/A(백엔드 변경 없음) |
| `python3 scripts/docs/verify_documentation.py` | 0 | PASS |
| `python3 -B scripts/verify_agent_kit.py` | 0 | PASS(구조 확인이며 보안·접근성 검사가 아님) |
| `git diff --check` | 0 | PASS |

- RED: 새 시험 13건 중 11건이 고치기 전에 실패했다. 삭제는 뒤 페이지의 첫 행이 빠지고 지운 행이 남아서, 추가는 새 행이 없고 같은 행이 두 번 들어가서, 계정 전환은 다시 읽기가 시작되지 않아서 실패했다. "읽을 때마다 겹침"은 추가가 겹칠 때 같은 행이 두 번 들어가서 실패했다(삭제 쪽은 거기까지 확인하지 않음). 요청 수 유지와 "같은 수로 겹친 경우"는 지금 동작을 고정하는 시험이라 처음부터 통과했다.
- 전체 시험 뒤에 계정 전환 시험만 보강했다(마지막 읽기에서 계정이 바뀌게 함). 그 뒤에는 `tests/record-client.test.mjs`만 다시 돌려 19/19 PASS(종료 코드 0). 결과를 버리는 코드를 잠깐 빼면 이 시험이 실패하는 것을 확인하고 되돌렸다.
- 브라우저 비교(기록 201건, 2쪽 요청을 붙잡은 사이 다른 로그인 세션이 변경):
  - 고치기 전 7/12: 메모와 다이어리 삭제는 101번째 행이 빠지고 지운 행이 남았다. 메모 추가는 새 행이 보이지 않았다.
  - 고친 뒤 12/12 PASS.
- 브라우저 회귀 21/21 PASS: 겹침 없는 요청 수(150건 2번, 3건 1번), 메모 순서·검색·새로 고침, 할 일 101건, 다이어리, 읽을 때마다 삭제가 겹치는 경우(6번 요청에서 멈춤), 다시 읽는 중 계정 전환, 320·768·1440의 세 화면 가로 넘침, 키보드로 메모를 열기.
- NOT_RUN: 일정·루틴·머니로그 등 같은 함수를 쓰는 다른 화면의 겹침 재현, 통합 검색 화면, 화면 낭독기, iOS·Android·Safari, 정식 보안·접근성 진단.
- 오탐 제외: 없음.
- 남은 위험: context-notes의 "막지 못하는 경우".

## 리뷰 뒤 다시 확인(2026-12-23, 코드 `38f99d9`)

- 리뷰: Critical 0, Important 0, Minor 5. 병합 가능 판단. 같은 행만 오는 응답에서 끝나지 않던 것을 실패 시험부터 고쳤다. 그 수정분은 리뷰어가 다시 보지 않았다.
- 프런트 전체 PASS 1344/1344, `fix/account-switch-followup`을 합친 뒤 PASS 1353/1353. 빌드 종료 코드 0.
- 브라우저 PASS 12/12, 21/21(백엔드 변경이 없어 계정 전환 작업의 서버를 함께 썼다).
