# 검증 기록

## 환경

- 2026-12-22, macOS, worktree `vue-timeflow-wt-modal`, 브랜치 `feat/modal-to-tbdialog-4`(기준 ee3b2e6).
- 브라우저: 격리 개발 DB(`infra/chat/compose.yml`) + `chat-local` 백엔드 + Vite, Playwright Chromium(headless).

## 명령 (검토 수정 92d52ea 이후)

| 명령 | 종료 코드 | 결과 |
|---|---|---|
| `node --test --test-concurrency=1 tests/*.test.mjs` | 0 | PASS 1107/1107 |
| `npm run build:web` | 0 | PASS (chunk 크기 경고는 기존) |
| `python3 scripts/docs/verify_documentation.py` | 0 | PASS (errors 없음) |
| `python3 -B scripts/verify_agent_kit.py` | 0 | PASS (구조 검사이며 앱 보안·접근성 판정은 아님) |
| `git diff --check`, `git diff --check ee3b2e6..HEAD` | 0 | PASS |

실패를 먼저 확인한 시험: 첫 5곳 14건, 나머지 10곳 14건, 배치 1건, 검토 지적 5건.

## 브라우저

| 항목 | 결과 |
|---|---|
| 15곳의 Esc·×·바깥·Tab(40회)·포커스 복귀·작성 중 닫기 확인 | PASS |
| 320·768·1440 가로 넘침·44px (15곳) | PASS. 첫 측정은 반복 요일 버튼의 겹침을 놓쳤고(창 테두리 기준), 검토 뒤 버튼 좌표로 다시 재서 고침 |
| 같은 줄 칸 정렬·80px 미만 칸 (15곳) | PASS (4곳 고친 뒤) |
| 저장 중 닫기 차단·본문 잠금·누른 버튼만 진행 표시 (재배치·묶음 밖의 13곳) | PASS |
| 묶음 창: 저장 중 닫기 → 패널 안내 → 실패 안내 → 다시 열기 | PASS (설계상 닫힘) |
| 재배치 옮기기·되돌리기 중 잠금·닫기 차단 (응답은 가짜) | PASS |
| 409 문구 (응답은 가짜) | PASS |
| 저장·삭제 뒤 포커스 | PASS |
| 로그아웃 일정 창: 참석자 영역, 프로필 창 겹침·Esc 순서 | PASS |
| 검토 수정: 앞 요청 중 저장, 저장 중 태그 추천, 날짜·시간 칸 잠금, 320px 저장 뒤 포커스 | PASS |
| 관리자 창: 시험 계정 임시 권한 → 점검 → 복구(`USER`, `user_role` 0행) | PASS |

## 보안·접근성·남은 것

- 보안: N/A. 인증·권한·API·저장 본문 변환을 바꾸지 않았다. `syncedCollection`은 겹친 요청을 실패로 알리는 분기만 바뀌었다.
- 접근성: REVIEW. 키보드·포커스·크기는 위와 같이 확인했고, 화면낭독기·200% 확대·다크·고대비·파스텔은 NOT_RUN.
- NOT_RUN: 실기기·iOS 14·Android·Electron, iOS에서 날짜 칸 `readOnly`가 무시되는지(대신 `disabled`로 잠금), 실제 서버의 409(가짜 응답으로 확인), 검토 수정 diff의 재검토.
- 오탐 제외: 없음.
