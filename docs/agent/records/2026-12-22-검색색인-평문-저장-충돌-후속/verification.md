# 검증 기록

- 일시/환경: 2026-12-22, macOS(Darwin 27.2). 브라우저는 격리 개발 DB(Docker MySQL·Redis), `chat-local` 백엔드, Vite, Playwright Chromium(headless).

| 명령 | 종료 코드 | 결과 |
| --- | --- | --- |
| `node --test --test-concurrency=1 tests/*.test.mjs` (frontend, `53421a0`) | 0 | PASS 1215/1215 |
| `npm run build:web` (`53421a0`) | 0 | PASS |
| `python3 scripts/docs/verify_documentation.py` | 0 | PASS |
| `python3 -B scripts/verify_agent_kit.py` | 0 | PASS(구조 확인이며 SAST·접근성 검사가 아님) |
| `git diff --check d282af8` | 0 | PASS |

- RED: 색인 시험 7개 중 5개, 충돌 시험 13개 중 9개, 화면 시험 4개가 고치기 전에 실패했다. 브라우저 확인과 리뷰에서 나온 문제도 실패를 먼저 확인했다(각 2개, 7개, 재검토 4개). 이력서 계정 전환 시험은 기존 보호 코드용이라 처음부터 통과했고, 변이로 검출력을 확인했다.
- 시험 검출력: 소스 사본을 22가지로 바꿔 모두 시험이 실패했다.
- 브라우저
  - PASS 저장소 12/12(고치기 전 소스는 4/12): 로그인 중, 로그아웃 없이 탭을 닫은 직후, 로그아웃 뒤, 예전 사본.
  - PASS 고치기 전후 비교: WBS 화면을 연 뒤의 검색·태그·내 글·멘션함·캘린더 항목과 로그아웃 상태의 저장이 같다. WBS 화면을 연 적 없는 로그인 사용자는 예외로, 계정 WBS가 내 글·검색에 새로 나온다(의도한 변경, 태그·멘션함·캘린더는 같음). 로그인 상태의 내 글·검색은 나열 순서만 다르다.
  - PASS 최신 값 조회 실패 53/53: 창 6개, 이력서, 다이어리, 늦은 목록.
  - PASS 리뷰 반영 7/7: 로컬 WBS 복귀, 삭제됨 뒤 포커스, 추가 거절.
  - REVIEW 스크립트 3개가 한 차례 첫 페이지 열기에서 시간 초과로 끝났다. 동시에 돌리던 중 시험 계정 로그인이 409로 끝난 것도 1개 있었다. 코드 변경 없이 다시 돌려 통과했고 원인은 확인하지 않았다.
- 리뷰: `5d71a52`까지 Critical 0·Important 2·Minor 5. Important와 Minor 4를 고쳤고 Minor 1은 IMP-045에 남겼다. 수정분(`11de2fd`까지) 재검토는 Critical 0·Important 1(새 할 일의 체크리스트가 409면 아무 안내가 없음, 기존 문제)·Minor 4였다. Important와 Minor 3을 `53421a0`에서 실패 시험부터 고쳤고, 남은 Minor 1(100건이 넘는 목록에서 읽는 중 삭제가 겹치면 한 행이 다음 읽기까지 안 보일 수 있음)은 코드 주석과 IMP-045에 남겼다. `53421a0`은 다시 리뷰받지 않았다(NOT_RUN).
- REVIEW: `tests/device-preview.test.mjs`는 전체 시험 다섯 번 동안 멈추지 않았다. 지난 멈춤의 원인은 찾지 못했다.
- NOT_RUN: 할 일·일정·D-Day·지원·활동·경력 프로젝트 창의 최신 값 조회 실패(자동 시험만), 화면 낭독기, 200% 확대, iOS·Android·Safari.
- N/A: 백엔드 시험, API 계약(서버·API 변경 없음).
- 보안: 정식 SW 49·웹 28·OWASP 진단은 NOT_RUN. 인증·권한·서버 검증을 바꾸지 않았고 `v-html`을 더하지 않았다.
- 오탐 제외: 없음.
- 남은 위험: context-notes의 저장소 조사 표에서 "화면이 서버에 연결되지 않음"인 두 곳(회고·캔버스)은 공용 기기에서 다음 사용자에게 보인다.
