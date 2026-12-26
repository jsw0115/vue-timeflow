# 검증 기록

- 실행 일시/환경: 2026-12-26, macOS, Node v26.13.1, `frontend/`
- 명령/버전/종료코드:
  - `npm run build:web` → 0
  - `node --test --test-concurrency=1 tests/*.test.mjs` → 0
  - `node --test tests/device-preview.test.mjs` → 0
  - `node --test --test-concurrency=1 tests/{conflict-save-delete,unsaved-leave,tb-modal-batch4,confirm-personal,imp065-timeout-wording,imp059-front}.test.mjs tests/i18n-*.test.mjs` → 0
- 실제 테스트 결과:
  - PASS 전체 2340/2340, 지정 묶음 269/269, 미리보기 3/3, 웹 빌드
  - RED: 화면 파일을 BASE로 되돌리면 두 시험 파일 171개 중 11개 실패. 조건별로 되돌려도 `!blocked.value`를 빼고 모두 실패했다. 사전만 되돌리면 2개 실패. 되돌린 파일은 복원하고 해시를 확인했다.
  - `production HTML excludes the development preview`: 빌드 전 FAIL(`dist/index.html` 없음, ENOENT), 빌드 뒤 PASS
- 수정 1회차(검토 반영, 같은 명령): 웹 빌드 0, 지정 묶음 271/271, 전체 2342/2342. RED: 거절된 저장 시험이 고치기 전에 네 경우 모두 묻지 않고 PUT을 보냈다. 고친 뒤 `conflict-save-delete` 158/158.
- 보안: N/A (SW 49·웹 28·OWASP 대상 변경 없음). 계정이 바뀌면 보내지 않는 것은 시험했다.
- 웹 접근성: NOT_RUN (브라우저·화면 읽기·화면 크기 확인 안 함). 기존 `tbConfirm`을 그대로 썼다.
- 오탐 제외: 없음
- 남은 위험과 승인 필요: `context-notes.md`의 "다음 작업·미확인"
