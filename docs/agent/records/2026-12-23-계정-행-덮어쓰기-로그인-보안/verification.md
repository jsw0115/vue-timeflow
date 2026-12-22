# 검증 기록

- 실행 일시/환경: 2026-12-23, macOS(Darwin 27.2), JDK 17, 격리 개발 DB(Docker MySQL 8.4·Redis 7.4), `chat-local`.

| 검증 | 상태 | 결과 |
| --- | --- | --- |
| `./gradlew cleanTest test --no-build-cache --console=plain` | PASS | 533/533, 실패·건너뜀 0 |
| `node --test --test-concurrency=1 tests/*.test.mjs` | REVIEW | 앞선 두 번 1377/1377, 올리기 직전 1376/1377. `account-look.test.mjs` 단독 30회 중 실패 3·시간 초과 1(IMP-054). `frontend`는 바꾸지 않음 |
| `npm run build:web` | PASS | 종료 코드 0 |
| `node scripts/api-inventory.mjs --check` | PASS | 350 routes |
| `node scripts/frontend-api-contract.mjs --check` | PASS | 350 operations, 229 schemas |
| MySQL 겹침 전후 비교 | PASS | 전 `mysql-before.txt`·`mysql-before-added.txt`, 첫 수정 `mysql-review-red.txt`, 최종 `mysql-after.txt`. 최종 되돌려짐 0, 교착 0, 서버 로그의 `Deadlock found`·`ERROR` 0줄 |
| 로그인 응답 시간(40회 중앙값) | PASS | 전 58.4ms 대 5.4ms → 후 59.0ms 대 57.5ms, 응답 문구 1종 |
| 브라우저(Playwright Chromium, 1440·390·320) | PASS | 12/12: 로그인, 비밀번호 변경(API) 뒤 다시 로그인, 틀린 비밀번호 안내, 잠긴 계정 안내 |
| 리뷰(새 하위 에이전트) | PASS | Critical 0, Important 3: 모두 실패 시험 뒤 수정. Minor는 IMP-051 (5)·IMP-053과 07 RUN-327에 기록 |
| 운영·예전 DB, 여러 인스턴스, 부하, 모바일 기기, 화면 낭독기, 200% 확대, 정식 보안 진단 | NOT_RUN | |

- 보안: 인증·세션·동시성·오류 정보 노출을 확인했다. SW 49·웹 28 전체 점검은 NOT_RUN.
- 접근성: 화면 코드를 바꾸지 않아 N/A.
- 오탐 제외: 없음.
