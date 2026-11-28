# 검증 기록

- 실행 일시/환경: 2026-11-28, 컨테이너 Linux, Node 22, JDK 17, Chromium(Playwright)
- 명령/종료코드:
  - `cd frontend && node --test --test-concurrency=1 tests/*.test.mjs` → 0, 405개 통과
  - `cd frontend && npm run build:web` → 0
  - `cd frontend && node scripts/frontend-api-contract.mjs --check` → 0, 334개 일치
  - `cd backend && ./gradlew test --tests '*ProfileModeRemovedTest' --tests '*DayBoundaryTest' --tests '*SettingsLocaleTest'` → 0, 9개 통과
  - `python3 scripts/docs/verify_documentation.py`, `python3 -B scripts/verify_agent_kit.py` → PASS
- 실제 테스트 결과: PASS. 브라우저(`vite preview`)에서 예전 모드 저장 키를 넣고 8개 경로 × 390·768·1280px 확인: 가로 넘침 0, 모드 문구·고르기 없음, 예전 키 3개 지워짐. 루틴 작성 창 정상. 외부 글꼴 CDN 연결 실패 1건은 컨테이너 네트워크 제한.
- 보안: 입력 검증 범위 축소(프로필 `mode`를 받지만 저장하지 않음). 새 입력 경로 없음. N/A 외 항목 변화 없음.
- 웹 접근성: 지운 컨트롤만 있고 새 컨트롤 없음. 키보드·스크린리더 별도 점검 NOT_RUN.
- 오탐 제외: 없음
- 남은 위험과 승인 필요: 백엔드 전체 시험은 NOT_RUN(관련 3개 클래스만 실행). 설계 v1 예정 API 정의의 `mode`는 그대로다.
