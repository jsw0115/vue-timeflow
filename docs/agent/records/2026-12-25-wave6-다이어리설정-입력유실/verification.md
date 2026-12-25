# 검증 기록

- 실행 일시/환경: 2026-12-25, macOS, Node v26.13.1
- 명령/버전/종료코드: `node --test --test-concurrency=1 <파일>` (frontend/), `npx vite build`, `git diff --check`
- 실제 테스트 결과:
  - RED: unsaved-leave + back-button, 41건 중 13건 FAIL(의도한 이유)
  - PASS: 관련 27개 파일 519/519, exit 0
  - PASS: tests/unsaved-leave.test.mjs 12/12, exit 0
  - PASS: vite build exit 0, git diff --check exit 0
  - RED(로그인한 프로필 추가분): tests/unsaved-leave.test.mjs 16건 중 3건 FAIL(의도한 이유)
  - PASS: tests/unsaved-leave.test.mjs 16/16, exit 0
  - PASS: 관련 61개 파일 1156/1156, exit 0 (AccountProfile 추가 뒤의 마지막 코드)
  - PASS: vite build exit 0, git diff --check exit 0 (추가 뒤 다시 실행)
  - NOT_RUN: 전체 시험(메인), 브라우저·Electron·시뮬레이터·에뮬레이터
- 보안: N/A(서버 입출력·인증 로직 변경 없음)
- 웹 접근성: NOT_RUN(기존 TbDialog를 그대로 씀, 브라우저 확인은 메인)
- 오탐 제외: 없음
- 남은 위험과 승인 필요: 로그인한 프로필은 만료·다른 창의 로그아웃 때 부모가 칸을 먼저 없애, 적던 닉네임이 묻지도 알리지도 않고 사라진다. 두 번 묻지 않는지와 실제 부모를 거친 동작은 브라우저 확인 필요
