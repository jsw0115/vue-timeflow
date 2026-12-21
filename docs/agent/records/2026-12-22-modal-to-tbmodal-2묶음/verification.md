# 검증 기록

- 실행 일시/환경: 2026-12-22, macOS, 워크트리 `vue-timeflow-wt-modal`, 격리 개발 DB(chat-local, Docker MySQL·Redis).

| 명령 | 종료 코드 | 결과 | 상태 |
|---|---|---|---|
| `node --test tests/tb-modal-batch*.test.mjs`(구현 전) | 1 | 17개 중 9 실패(묶음 2 전부와 묶음 1의 갱신분) | PASS(RED 확인) |
| `npm run build:web` | 0 | 성공 | PASS |
| `node --test --test-concurrency=1 tests/*.test.mjs` | 0 | 1052 통과, 실패 0 | PASS |
| `python3 scripts/docs/verify_documentation.py` | 0 | errors 0 | PASS |
| `python3 -B scripts/verify_agent_kit.py` | 0 | 스킬 11종, 49/28/33 | PASS |
| `git diff --check` | 0 | 공백 오류 없음 | PASS |
| 백엔드 시험 | - | 백엔드 변경 없음 | N/A |

## 브라우저(playwright-core + Chromium 1234 headless, 실제 로컬 API)

첫 실행에서 44px 미만 2종(필터 36px, 삭제·↑↓ 40px)을 찾았다. 필터는 편집 중 1묶음 규칙을 지운 탓이었다. 시험을 먼저 고친 뒤 CSS를 고치고 12곳을 다시 점검했다.

| 창 | Esc·×·바깥·Tab 가두기·복귀 | 320·768·1440 넘침·44px |
|---|---|---|
| 버전 비교, 버전 열기, 통합 검색(전역·채팅), 화면 사용법(`/share/files`), 화면 공유 동의, 대화 참여자, 참석자 선택(로그아웃), 컬럼 관리, 파일 미리보기, 포틀릿 구성, 인수인계 문서 | PASS | PASS |

| 겹침·이어 열기 | 결과 |
|---|---|
| 지원 편집창 위 버전 열기: Esc·×·바깥이 위 창만 닫고 편집창의 `열기`로 복귀 | PASS |
| 컬럼 관리 위 확인 창: Esc·취소·삭제 | PASS(삭제 뒤 포커스는 context-notes) |
| 미리보기 → 기간 설정: 창 1개, Esc·×·바깥·취소·적용 뒤 처음 파일로 복귀, 내려받기 뒤 창 유지 | PASS |
| 대화 참여자 열린 채 방 전환(뒤로 가기), 나가기 1차 클릭 뒤 전환, 위임·나가기 요청 지연 중 전환 | PASS(서버 상태로 A만 바뀐 것 확인) |
| 인수인계 작성 중 닫기: 묻기·유지·버리기·취소 버튼 | PASS |
| 동의 체크 → 실행 활성, 포틀릿 행 체크, 검색 결과 선택 시 닫힘 | PASS |
| 1묶음 7곳 다시 측정(320·1440) | PASS(머니로그 파일 입력 25px는 기존) |

## 접근성·보안

| 항목 | 상태 |
|---|---|
| 키보드 사용, 초점 가두기·복귀 | PASS(위 12곳) |
| 대상 크기 44px | PASS(12곳. 체크박스는 행 전체로 측정) |
| 명도 대비, 다크·고대비·파스텔 | NOT_RUN |
| 화면낭독기, 200% 확대 | NOT_RUN |

- NOT_RUN: 실기기(iOS·Android), safe-area·소프트 키보드, 화면 공유 권한 창 이후 흐름, 커뮤니티 채팅방 참여자 창, 내용이 다른 두 버전의 비교 화면.
- 보안: N/A. 오탐 제외: 없음.
