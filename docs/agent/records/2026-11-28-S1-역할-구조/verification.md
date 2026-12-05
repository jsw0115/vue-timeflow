# 검증 기록

- 실행 일시/환경: 2026-11-28(UTC), 컨테이너 Linux, Node 22, JDK 17, MySQL 8.4(격리 compose), Chromium(Playwright)
- 명령/종료코드:
  - `cd backend && ./gradlew test --console=plain` → 0, 386개 통과(실패 0)
  - `cd frontend && node --test --test-concurrency=1 tests/*.test.mjs` → 0, 407개 통과
  - `cd frontend && npm run build:web` → 0
  - `cd frontend && node scripts/frontend-api-contract.mjs --check` → 0, 335개 일치
  - `python3 scripts/docs/verify_documentation.py`, `python3 -B scripts/verify_agent_kit.py` → PASS
- 실제 테스트 결과: PASS. `bootRun`(chat-local)이 V14를 적용해 ADMIN 5개가 SUPER_ADMIN 5행이 됐다. 실제 API: 콘텐츠 관리자 통계·콘텐츠·공지 200, 문의·사용자·감사·모니터링 403, 선배 역할 주기 400, 일반 계정 관리자 통계 403. 브라우저 1280·390px: 콘텐츠 관리자 메뉴 4개와 권한 없음 안내, 최고 관리자 메뉴 11개·역할 열·역할 관리 창. 가로 넘침 0, 화면 오류 0.
- 보안: 관리자 API 역할별 서버 검사(권한 상승 방지), 역할 변경 시 토큰 폐기, 자기 최고 관리자 제거·마지막 최고 관리자 제거 차단, 감사 로그. 입력: 역할 값 목록 검증(모르는 값·줄 수 없는 값 400).
- 웹 접근성: 역할 창은 Modal(dialog)·label 체크 상자·fieldset legend(sr-only)를 쓴다. 키보드·화면 낭독기 별도 점검 NOT_RUN.
- 오탐 제외: 없음
- 남은 위험과 승인 필요: 운영 DB에는 V14를 적용하지 않았다(운영 적용 조건은 workspace README V7과 같음). 관리자 2단계 인증(DEC-36)은 아직 없다.
- 후속(2026-12-05): S1에서 `node frontend/scripts/api-inventory.mjs --check`(GitLab CI build_pages 단계)를 실행하지 않아 `docs/api/current-api-inventory.md`에 `PUT /api/admin/users/{id}/roles`가 빠져 있었다. main·master 반영 전에 다시 생성했다(334 → 335개). 같은 때 `npm run build:pages`, `./gradlew --no-daemon check bootJar`도 종료 코드 0.
