# 검증 기록

- 실행 일시/환경: 2026-12-28, macOS, JDK 17, Node 26.13.1, 워크트리 `vue-timeflow-wt-imp109`.
- 명령/버전/종료코드(모두 0):
  - `backend`: `./gradlew test --console=plain` — 936개, 실패 0, 건너뜀 0
  - `frontend`: `npm run build:web`, `node --test --test-concurrency=1 tests/*.test.mjs` — 2852개, 실패 0
  - `frontend`: `node scripts/frontend-api-contract.mjs --check` — 396 operations, 271 schemas
  - 루트: `python3 -B scripts/verify_agent_kit.py`, `python3 scripts/docs/verify_documentation.py` — 오류 0
- 실제 테스트 결과: PASS(07 RUN-404~RUN-407). 브라우저는 격리 개발 DB·chat-local에서 1280·390·320px. 검토 뒤 고친 것 중 건수 표시와 새 안내는 브라우저로 다시 확인. 서머타임·날짜 경계·İ 이메일은 자동 시험만. ⑦은 확인한 날의 두 기준 달이 같아 자동 시험이 근거.
- 보안: ③은 REVIEW였던 İ 이메일까지 고침. PR #79의 인증·관리자·검색 8개 파일은 `PR_SECURITY_CHECKLIST.md`로 FAIL·REVIEW 0(실행 시험·DAST·의존성 스캔 NOT_RUN). SW 49·웹 28 ID별 전수 점검 NOT_RUN.
- 웹 접근성: 가로 넘침 PASS. 키보드·화면 낭독기·대비·어두운·고대비 NOT_RUN.
- 오탐 제외: 없음.
- 남은 위험과 승인 필요: DEC-250은 사용자 확인 필요. 실제 휴대폰·데스크톱 앱, MySQL에서의 통계 성능 NOT_RUN. IMP-112. 병합·배포는 하지 않음.
