# 검증 기록

- 실행 일시/환경: 2026-12-26, macOS, Node v26.13.1. 진짜 `main.cjs`·`preload.cjs`를 가짜 Electron으로 돌렸다.
- 명령/버전/종료코드(모두 `frontend/`에서):
  - 변경 전 기준: `node --test --test-concurrency=1` 관련 9개 파일 → 178/178 PASS.
  - RED: `node --test --test-concurrency=1 tests/save-blob.test.mjs tests/desktop-save.test.mjs` → 33개 중 8개 FAIL(새 동작).
  - GREEN: 관련 15개 파일(`back-button`, `canvas-account`, `confirm-admin`, `confirm-work`, `desktop-app`, `desktop-login`, `desktop-save`, `doc-export`, `i18n-dictionary`, `i18n-shell`, `login-keep-note`, `portfolio-attachment-panel`, `public-portfolio-attachments`, `save-blob`, `tb-modal-batch1`) → 246/246 PASS, 종료 코드 0.
  - `npm run build:web` → 종료 코드 0.
  - `npx vite build --mode desktop` → 종료 코드 0.
  - 리뷰 수정 1회차: 저장 밖 오류 단언 RED 1개 → 수정 뒤 같은 15개 파일 245/245 PASS(중단 분기 시험 1개를 뺌), 두 빌드 종료 코드 0.
- 실제 테스트 결과: PASS(위). 전체 시험 모음: NOT_RUN(메인이 실행). 앱 실행·저장 창·electron-builder 포장: NOT_RUN.
- 보안: IPC 증가분만 코드로 확인(REVIEW). SW 49 / 웹 28 / OWASP 전체 점검 NOT_RUN.
- 웹 접근성: 같이 집중 화면의 안내는 SSR 결과에 문구가 있는지만 확인. 대비·낭독·화면 확인 NOT_RUN.
- 오탐 제외: 없음.
- 남은 위험과 승인 필요: `context-notes.md`의 "다음 작업·미확인".
