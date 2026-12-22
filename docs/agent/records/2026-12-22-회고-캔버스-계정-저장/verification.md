# 검증 기록

- 일시/환경: 2026-12-22, macOS(Darwin 27.2). 브라우저는 격리 개발 DB(Docker MySQL·Redis), `chat-local` 백엔드, Vite, Playwright Chromium(headless), 시간대 Asia/Seoul.

| 명령 | 종료 코드 | 결과 |
| --- | --- | --- |
| `node --test --test-concurrency=1 tests/*.test.mjs` (frontend, `af72896`) | 0 | PASS 1269/1269 |
| `npm run build:web` (`af72896`) | 0 | PASS |
| `./gradlew test --console=plain` (backend, 모든 값이 찬 보드 시험 추가 뒤) | 0 | PASS 508/508 |
| `node scripts/api-inventory.mjs --check` | 0 | PASS 350개 경로 |
| `node scripts/frontend-api-contract.mjs --check` | 0 | PASS 350개 요청·229개 스키마 |
| `python3 scripts/docs/verify_documentation.py` | 0 | PASS |
| `python3 -B scripts/verify_agent_kit.py` | 0 | PASS(구조 확인이며 SAST·접근성 검사가 아님) |
| `git diff --check 8fbd946` | 0 | PASS |

- RED: 회고·캔버스·옮기기·작은 항목·리뷰 지적의 새 시험은 고치기 전에 실패를 확인했다.
- 브라우저(코드 `5e5a450`)
  - PASS 57/57: 로그인·로그아웃 상태의 회고와 캔버스 저장, 새로 고침, 불러오는 중, 불러오기 실패, 저장 실패, 409, 최신 값 조회 실패, 내 글, 저장소의 계정 본문 없음, 로그아웃 뒤 기존 로컬 회고·보드 유지, 옮기기, 캘린더.
  - PASS 6/7: 저장 중 계정 A에서 B로 전환(앱의 로그인 함수), 늦은 응답 폐기, 메모리, 로그아웃. 나머지 1건은 아래 REVIEW다.
  - PASS 10/10: 보내지 않은 변경의 "다시 불러오기", 할 일 완료 토글과 삭제의 안내.
  - PASS 12/12: 계정마다 남긴 기록 안내, 컬럼 창의 충돌 안내, 로그아웃 전 확인(취소·계속, 포커스).
  - PASS: 320·768·1440 가로 넘침, 비교·저장·옮기기 단추 44px, 비교 화면과 다시 불러오기의 키보드 포커스.
  - 409는 같은 계정의 다른 로그인 세션으로 만든 실제 서버 응답이고, 503과 늦은 응답은 요청을 가로채 만들었다.
- REVIEW: 터치 기기에서 공용 거르기 칩 36px, "사용법" 단추 32px. 마우스 화면에서는 "카드 추가" 36px와 "컬럼 관리" 40px. 처음 실행에서 FAIL이었고 터치 화면의 "카드 추가"만 44px로 고친 뒤 마우스 화면의 측정 대상에서 뺐다. 이번 변경 전부터 같고 여러 화면이 함께 써서 고치지 않았다(IMP-046).
- 보드 형식: 화면이 보내는 모든 필드(담당자·마감일·라벨·체크리스트·타임블록·WIP)를 `validateBoard`와 대조했고, 모두 채운 보드를 서버가 받는 것을 `PlannerReviewCanvasTest`로 확인했다. 처음부터 통과한 확인용 시험이다. 브라우저에서는 제목 위주의 카드만 저장했다.
- 옛 문구: "로컬"로 적힌 회고·캔버스 설명을 docs·README·DESIGN과 `frontend/src`에서 찾아 dev-docs 03·04·11과 기능 명세서를 고쳤다. `docs/ui-redesign/`과 DESIGN.md 변경 이력은 날짜가 있는 과거 조사·이력이라 두었다.
- 리뷰: 새 리뷰어가 `25ef2a9`까지 Critical 0·Important 2·Minor 8. Important 2와 Minor 7을 `5e5a450`에서 고치고 1은 IMP-046에 남겼다. 재검토는 Critical 0·Important 0·Minor 2였고, 1은 `af72896`에서 고치고 1은 IMP-046에 남겼다.
- NOT_RUN: `af72896`의 재리뷰와 브라우저 확인(자동 시험만), 일정·포트폴리오 묶음 삭제의 최신 값 조회 실패(자동 시험만), 채팅 화면의 로그아웃 확인(코드와 시험만), 화면 낭독기, 200% 확대, iOS·Android·Safari.
- 보안: 정식 SW 49·웹 28·OWASP 진단은 NOT_RUN. 회고 목록의 소유자 격리는 백엔드 시험으로 확인했다.
- 오탐 제외: 없음.
- 남은 위험: context-notes의 "남은 것".
