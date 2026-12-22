# 검증 기록

- 일시/환경: 2026-12-22, macOS(Darwin 27.2). 브라우저는 격리 개발 DB(Docker MySQL·Redis), `chat-local` 백엔드, Vite(마지막 코드로 다시 켬), Playwright Chromium(headless).

| 명령 | 종료 코드 | 결과 |
| --- | --- | --- |
| `node --test --test-concurrency=1`로 `tests/*.test.mjs` 전체(frontend, `c59bb34`, 여섯 묶음 동시 실행) | 0 | PASS 1305/1305 |
| `npm run build:web` (`c59bb34`) | 0 | PASS |
| `./gradlew test --console=plain` (backend, `b2f38d0` 뒤 서버 변경 없음, 다시 실행하면 UP-TO-DATE) | 0 | PASS 509/509 |
| `node scripts/api-inventory.mjs --check` | 0 | PASS 350개 경로 |
| `node scripts/frontend-api-contract.mjs --check` | 0 | PASS 350개 요청·229개 스키마 |
| `python3 scripts/docs/verify_documentation.py` | 0 | PASS |
| `python3 -B scripts/verify_agent_kit.py` | 0 | PASS(구조 확인이며 SAST·접근성 검사가 아님) |
| `git diff --check` | 0 | PASS |

- RED: 백엔드 409, 계정 전환, 캔버스 이탈·안내, 자동화 탭, 리뷰 지적의 새 시험은 고치기 전에 실패를 확인했다. 예외로 "모든 메뉴 항상 펼치기만 골라도 올린다"와 늦은 목표 응답 시험 등 보호 코드 확인용은 처음부터 통과했다. 불러오기를 기다리는 중의 계정 전환 시험은 보호 코드를 빼면 실패하는 것을 확인했다.
- 브라우저(코드 `c59bb34`): 계정 전환 20/20, 리뷰 수정 15/15, 이력서·자기소개서 19/19, 캔버스 17/17, 자동화 설정 10/10. 모두 PASS.
  - 409는 같은 계정의 다른 로그인 세션으로 만든 실제 서버 응답이고, 500·503과 늦은 응답은 요청을 가로채 만들었다.
  - 320·768·1440 가로 넘침은 다섯 시나리오에서 보았다(로그인 화면의 안내는 320만). 키보드는 비교 화면의 단추, 캔버스 안내의 닫기, 자동화 규칙 스위치(포커스 유지 포함)에서 확인했다. 캔버스 안내, 자동화 설정, 내 메뉴의 화면은 스크린샷으로도 보았다.
- 리뷰: 새 리뷰어가 `2a78459`까지 Critical 0·Important 3·Minor 6. Important 3과 Minor 3을 `dcd68c0`에서 고쳤다. 재검토는 Critical 0·Important 0·Minor 5였고 4건을 `c59bb34`에서 고쳤다. 나머지는 IMP-047에 적었다.
- NOT_RUN: `c59bb34`의 재리뷰, 내 메뉴·위젯의 실패 안내와 계정이 바뀔 때 닫히는 목표 고르기의 키보드·포커스, Electron 실행과 이탈 확인 창(`node --check electron/main.cjs`만 종료 코드 0), 화면 낭독기, 200% 확대, iOS·Android·Safari.
- 보안: 정식 SW 49·웹 28·OWASP 진단은 NOT_RUN. 계정 사이의 값 섞임과 브라우저 저장소의 계정 값은 시험과 브라우저로 확인했다.
- 오탐 제외: 없음.
- 남은 위험: context-notes의 "남은 것".
