# 검증 기록

- 실행 일시/환경: 2026-12-26, macOS, JDK 17, Node, MySQL 8.4.13·Redis(격리), headless Chrome. 코드 `4247e513`.
- `verify.sh`는 작업 폴더에 없어(다른 저장소 폴더를 검사하게 되므로) 쓰지 않고 검사를 하나씩 실행했다.

| 명령 | 종료 코드 | 결과 |
| --- | --- | --- |
| `./gradlew test --console=plain` (backend) | 0 | PASS, 시험 869개, 실패 0, 건너뜀 0 |
| `npm run build:web` (frontend) | 0 | PASS |
| `node --test --test-concurrency=1 tests/*.test.mjs` | 0 | PASS, 2618개, 실패 0 |
| `node frontend/scripts/frontend-api-contract.mjs --check` | 0 | PASS |
| `node frontend/scripts/api-inventory.mjs --check` | 1 → 0 | 처음 FAIL(목록이 옛것), 다시 만든 뒤 PASS(393개) |
| `python3 scripts/docs/build_current_database.py --check` | 0 | PASS |
| `python3 scripts/docs/verify_documentation.py` | 0 | PASS |
| `python3 -B scripts/verify_agent_kit.py` | 0 | PASS |

- MySQL·API·화면 확인: dev-docs 07 RUN-353·RUN-354. 모두 PASS.
- 보안: 인가·소유권·업로드 크기·증빙 파기·잠금 순서를 시험과 실제 실행으로 확인. SW 49·웹 28·OWASP 항목별 점검표는 NOT_RUN.
- 웹 접근성: 키보드 Tab 순서, 창의 처음 포커스·Esc·되돌림, 320·390·1280·640px 가로 넘침, 파스텔·다크·고대비 확인(REVIEW). 화면 낭독기, 브라우저의 실제 확대는 NOT_RUN.
- NOT_RUN: Safari·Firefox, 휴대폰 앱, 운영체제 파일 선택 창, 배포 프록시의 413, 실제 인증 앱, 운영 DB.
- 오탐 제외: 없음.
- 남은 위험과 승인 필요: 지운 증빙이 백업·바이너리 로그에 남는 기간(DEC-203, 운영자 확인). 배포 전 조건은 IMP-093.
- 최종 검토 수정(2026-12-26, 정지 확인 문구·탈퇴 안내·내려받은 증빙 안내·운영 문서·DB/API 설명): `npm run build:web` 0, `node --test --test-concurrency=1 tests/*.test.mjs` 0(2620개, 실패 0), 계약·API 목록·DB 문서 `--check`와 `verify_documentation.py`·`verify_agent_kit.py` 0. 백엔드 Java 변경이 없어 `./gradlew test`는 NOT_RUN. 바꾼 화면의 브라우저 확인은 NOT_RUN. runbook의 SQL 문은 바꾸지 않았다.

## main 병합 뒤 확인 (2026-12-26)

- 대상: `origin/main` `109e7ac6`(모니터링 1차)을 합친 병합 커밋 `528e9f16`. macOS, JDK 17, Node, H2.
- 충돌은 11개 파일이었다. `AdminService` 생성자는 양쪽 의존성을 모두 받고, 문서는 양쪽 내용을 두고 버전을 이어서 매겼다(설계 12 v2.51, dev-docs 04 v1.73·07 v1.175·11 v1.30).

| 명령 | 종료 코드 | 결과 |
| --- | --- | --- |
| `./gradlew cleanTest test --console=plain` (backend) | 1 → 0 | 처음 FAIL(병합을 고치다 시험의 생성자 호출 하나를 잘못 바꿔 컴파일 실패), 바로잡은 뒤 PASS, 882개, 실패 0, 건너뜀 0 |
| `npm run build:web` (frontend) | 0 | PASS |
| `node --test --test-concurrency=1 tests/*.test.mjs` | 0 | PASS, 2643개, 실패 0, 건너뜀 0 |
| `node frontend/scripts/frontend-api-contract.mjs` 생성 뒤 `--check` | 0 | PASS(393개, 생성 결과는 자동 병합본과 같음) |
| `node frontend/scripts/api-inventory.mjs --check` | 0 | PASS(393개) |
| `python3 scripts/docs/build_current_database.py --check` | 0 | PASS |
| `python3 scripts/docs/verify_documentation.py` | 0 | PASS |
| `python3 -B scripts/verify_agent_kit.py` | 0 | PASS |

- 시험 누락: 두 부모의 시험 이름이 모두 병합 결과에 있다. 충돌 표시는 남지 않았다.
- NOT_RUN: 병합 뒤의 MySQL 8.4 확인과 브라우저 확인.
