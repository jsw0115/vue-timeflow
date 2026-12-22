# 검증 기록
- 일시/환경: 2026-12-22, macOS(Darwin 27.2). 브라우저는 격리 개발 DB(Docker MySQL·Redis), `chat-local` 백엔드, Vite, Playwright Chromium(headless).

| 명령 | 종료 코드 | 결과 |
| --- | --- | --- |
| `node --test --test-concurrency=1 tests/*.test.mjs` (frontend, `a5b9808`) | 0 | PASS 1180/1180 |
| `npm run build:web` (`a5b9808` 내용) | 0 | PASS |
| `python3 scripts/docs/verify_documentation.py` | 0 | PASS |
| `python3 -B scripts/verify_agent_kit.py` | 0 | PASS(구조 확인이며 SAST·접근성 검사가 아님) |
| `git diff --check` | 0 | PASS |

- RED: 새 시험 31개 중 29개 실패. 통과한 2개는 바뀌지 않아야 하는 동작(새 템플릿 추가, 로그아웃 상태의 저장)이다. 포커스 시험 1개와 리뷰 반영 시험 5개도 고치기 전에 실패했다.
- 시험 검출력: 소스 사본을 36가지로 바꿔 모두 시험이 실패하는 것을 확인했다.
- 브라우저(다른 기기는 같은 계정으로 따로 로그인한 API 세션이며 실제 서버 409다):
  - PASS 근무 기록 25/25, 템플릿 25/25: 비교 화면과 저장 잠금, 다시 누르기, 두 선택, 또 충돌, 연결 실패 뒤 포커스와 입력, 삭제(남은 행이 있을 때·없을 때), 창을 연 채 로그아웃, 320·768·1440 넘침 0, 선택·저장·색 버튼 44px, 키보드.
  - PASS 새 기록 추가와 로그아웃 상태의 저장 5/5.
  - PASS 리뷰 반영 8/8: 저장 중 입력 잠금, 빈 칸 포커스, 이름이 같은 작업, 반차.
  - PASS WBS 비교 화면의 Tab 순서 4/4. 첫 실행에서 두 화면의 Tab 순서가 FAIL이었고 `c31ddc6`에서 고친 뒤 통과했다.

| 창 | 로그아웃 상태에서 추가·수정 | 로그인 상태에서 추가·수정 | 창을 연 채 로그아웃한 뒤 저장 |
| --- | --- | --- | --- |
| 루틴 | PASS(이 브라우저에 저장) | PASS(서버에 저장) | PASS(창·입력 유지, 로컬에 적지 않음) |
| 일정 | PASS | PASS | PASS |
| 다이어리 | PASS | PASS | PASS |
| 경력 프로젝트 | N/A(로그인 전용, 추가·수정 버튼 없음 확인) | PASS | PASS |

- REVIEW: 로그인 중에는 기록 목록과 별도로 검색·태그 색인(`localStorage`의 `timeflow.demo.v1.post-index`)에 제목과 본문 사본이 평문으로 생긴다. 첫 확인에서 "브라우저 저장소에 없음"이 루틴·일정·다이어리에서 이 색인 때문에 FAIL이었고, 색인을 빼고 기록 목록만 보도록 검사를 나눈 뒤 PASS다. 로그아웃하면 지워지지만, 로그아웃하지 않고 탭을 닫으면 앱을 다시 열 때까지 남는다. `tagging.js`·`postIndex.js`는 이 브랜치에서 바꾸지 않은 기존 동작이다(backlog IMP-044).
- 리뷰: `0ede505` 검토에서 Critical 0·Important 2(템플릿 창이 저장 중 입력을 잠그지 않아 친 글이 사라짐, 비교 제목의 Tab 순서)·Minor 6. Important와 코드·시험 Minor 5를 `c31ddc6`·`a5b9808`에서 고쳤고 나머지 Minor 1(작업 기록 미작성)은 기록 작성으로 처리했다. `a5b9808`까지 후속 리뷰는 지적 0건(리뷰어는 가짜 서버로 확인). 리뷰어가 전체 시험을 되풀이하던 중 `tests/device-preview.test.mjs`가 한 번 멈췄고 원인은 조사하지 않았다(REVIEW)
- NOT_RUN: 할 일·메모·활동·지원 등 다른 창의 브라우저 확인, 화면 낭독기, 200% 확대, iOS·Android·Safari, 휴대폰 시트의 Tab 순서(자동 시험만).
- N/A: 백엔드 시험, API 계약(서버·API 변경 없음).
- 보안: 정식 SW 49·웹 28·OWASP 진단은 NOT_RUN. 인증·권한·서버 입력 검증을 바꾸지 않았고 `v-html`을 더하지 않았다.
- 오탐 제외: 없음.
- 남은 위험: backlog IMP-043 (2)(3), IMP-044.
