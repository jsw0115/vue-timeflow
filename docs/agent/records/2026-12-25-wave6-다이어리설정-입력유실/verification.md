# 검증 기록

- 실행 일시/환경: 2026-12-25, macOS, Node v26.13.1
- 명령/버전/종료코드: `node --test --test-concurrency=1 <파일>` (frontend/), `npx vite build`, `git diff --check`
- 실제 테스트 결과:
  - RED: unsaved-leave + back-button, 41건 중 13건 FAIL(의도한 이유)
  - PASS: 관련 27개 파일 519/519, exit 0
  - PASS: tests/unsaved-leave.test.mjs 12/12, exit 0
  - PASS: vite build exit 0, git diff --check exit 0
  - NOT_RUN: 전체 시험(메인), 브라우저·Electron·시뮬레이터·에뮬레이터
- 보안: N/A(서버 입출력·인증 로직 변경 없음)
- 웹 접근성: NOT_RUN(기존 TbDialog를 그대로 씀, 브라우저 확인은 메인)
- 오탐 제외: 없음
- 남은 위험과 승인 필요: 로그인한 프로필의 닉네임(AccountProfile.vue, 맡은 파일 밖)은 여전히 묻지 않고 사라진다
