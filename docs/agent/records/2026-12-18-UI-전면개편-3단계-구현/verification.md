# 검증 기록

- 실행 일시/환경: 2026-12-18, macOS(Darwin), 브랜치 feat/ui-redesign-impl. 백엔드 :8080·Vite :5173은 사용자가 띄운 것을 그대로 썼다. Node/npm/Python은 저장소 요구 버전으로 실행했다(버전 별도 확인 안 함).

## T0 기준선

| 항목 | 명령 | 종료코드 | 결과 |
|---|---|---|---|
| 프런트 전체 테스트 | `cd frontend && node --test --test-concurrency=1 tests/*.test.mjs` | 0 | PASS: tests 700, pass 700, fail 0, cancelled 0, skipped 0, 7.5초. 실패 테스트 없음(경로 공백 문제로 인한 REVIEW 항목도 없음) |
| 웹 빌드 | `cd frontend && npm run build:web` | 0 | PASS: 448 modules, built in 1.31s. 500 kB 초과 청크 경고만 있음(기준선 경고) |
| 문서 검증 | `python3 scripts/docs/verify_documentation.py` | 0 | PASS: errors [] |
| 에이전트 키트 | `python3 -B scripts/verify_agent_kit.py` | 0 | PASS: Codex 스킬 11종, 문서·링크·구문 확인 |
| 화면 목록 | `python3 scripts/docs/build_screen_catalog.py --check` | 0 | PASS: "화면 목록·라우터·컴포넌트 경로 일치." |

## T0 브라우저 기준선

`node redesign-check.mjs --scenario overflow --routes /,/tasks,/settings/theme --widths 390,1440 --login` (종료코드 0). demo 계정 로그인 상태. headless Chrome(chrome-headless-shell 158).

| 경로 | 폭 | status | overflowX | 콘솔 오류 |
|---|---|---|---|---|
| / | 390 | 200 | false | 0 |
| / | 1440 | 304 | false | 0 |
| /tasks | 390 | 200 | false | 0 |
| /tasks | 1440 | 304 | false | 0 |
| /settings/theme | 390 | 200 | false | 0 |
| /settings/theme | 1440 | 304 | false | 0 |

- 1440 행의 304는 같은 브라우저 안의 캐시 재검증이다. 페이지는 로그인 상태로 정상 렌더링되었다(최종 경로가 요청 경로와 같음, /tasks 390 스크린숏 확인).
- 현재 가로 넘침으로 실패하는 값은 없다.

- 보안: N/A(보안 관련 변경 없음, 기준선 기록만)
- 웹 접근성: NOT_RUN(기준선에서는 측정하지 않음)
- 오탐 제외: 없음
- 남은 위험과 승인 필요: 없음
