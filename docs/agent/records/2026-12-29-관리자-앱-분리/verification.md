# 검증 기록

- 실행 일시/환경: 2026-12-29, macOS, JDK 17, 브랜치 `feat/admin-app`. 구현 검증 대상 커밋 `80750cbc`.
- 상세 행: [07 RUN-408~RUN-412](../../../dev-docs/07-테스트-시나리오-및-결과서.md). 보안·접근성: [검토표](security-checklist.md). 화면 캡처는 저장소에 넣지 않았다.

| 검증 | 결과 |
| --- | --- |
| `./gradlew test --rerun bootJar` | PASS, 936개 통과, 실패 0 |
| `npm run build:web`, `npm run build:admin` | PASS(500kB를 넘는 파일 경고) |
| `node --test --test-concurrency=1 tests/*.test.mjs` | PASS, 2864/2864 |
| `frontend-api-contract.mjs --check`, `api-inventory.mjs --check` | PASS, 396 |
| `audit-api-docs.mjs --check` | FAIL(기존, 기준 브랜치에서도 같음) |
| `dist`의 `/api/admin`·`Admin*` 검색 | PASS, 0개 |
| 사용자 앱·관리자 앱 화면(1280·390·320) | PASS. 320px 서랍 메뉴의 초점 문제는 기존(IMP-119) |
| 배포 Compose의 80번·81번, 관리자 2단계 인증 | PASS. 폼 라벨 안내 5건은 REVIEW |
| 데스크톱 포장본, 복구 코드 로그인, 세션이 끝난 뒤 복구 코드 창의 닫기(X), 80번의 관리자 2단계 로그인, Safari, 실제 터널, GitLab 파이프라인, Caddy | NOT_RUN |

## 문서 작업 뒤(6B)

| 명령 | 결과 |
| --- | --- |
| `python3 -B scripts/verify_agent_kit.py` | PASS, 종료 0 |
| `python3 scripts/docs/verify_documentation.py` | PASS, 종료 0, `errors: []` |
| `python3 -B scripts/docs/build_screen_catalog.py --check` | PASS, 종료 0 |
| `git diff --check` | PASS, 종료 0 |
| `frontend`에서 `node --test --test-concurrency=1 tests/*.test.mjs` | PASS, 2864/2864, 실패 0 |

전체 실행 뒤의 작은 문서 정정(07, 03, backlog, 검토표)은 문서를 읽는 시험 23개 파일(445개, 실패 0)과 문서 검사를 다시 돌렸다.
