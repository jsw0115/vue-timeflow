# 검증 기록

- 실행 일시/환경: 2026-12-23, macOS(Darwin 27.2), JDK 17, 격리 개발 DB(Docker MySQL 8.4·Redis 7.4), Playwright Chromium headless. 무거운 명령은 `taskpolicy -b`.

| 검사 | 명령 | 결과 |
|---|---|---|
| 프런트 전체(시작 전) | `node --test --test-concurrency=1 tests/*.test.mjs`, `ac817d4` | PASS, 1673/1673 |
| 프런트 전체(최종) | 같은 시험 파일 155개를 세 부분으로 나눠 동시에, `4bad254` | PASS, 종료 0, 1726/1726 |
| 백엔드 전체(최종) | `./gradlew test --rerun --console=plain --no-daemon --max-workers=2`, `4bad254` | PASS, 종료 0, 627개(결과 XML 90개, 실패·오류·건너뜀 0), 두 번 연속. 첫 실행은 FAIL 3개(아래) |
| 빌드 | `npm run build:web` | PASS, 종료 0. 결과물에 lookbehind 정규식 없음(500kB 초과 번들 경고 남음) |
| API 목록·계약 | `api-inventory.mjs --check`, `frontend-api-contract.mjs --check` | PASS, 종료 0(374개) |
| 문서·지침 | `verify_documentation.py`, `verify_agent_kit.py` | PASS, 종료 0(구조 검사) |
| 공백 검사 | `git diff --check origin/main...HEAD` | PASS, 종료 0 |
| 실제 서버와 브라우저 | `ui-flow.cjs`, 320·390·768·1440px, 화면 `4bad254`·서버 `48eb052`(그 뒤 서버는 시험만 바뀜) | PASS, 162/162. 서버 ERROR 0줄 |
| 관리자 회원 화면 | 같은 스크립트, `/api/admin/*` 응답을 흉내 냄 | PASS(화면만). 실제 서버의 `closed` 값은 백엔드 시험으로 확인 |

실제 MySQL 8.4 겹침(`mysql-wave4.mjs`, 각 22회). 출력은 `mysql-wave4-before.txt`, `-after.txt`(`6d8440e`), `-final.txt`(`48eb052`).

| 겹친 요청 | 고치기 전 `ac817d4` | 최종 `48eb052` | 결과 |
|---|---|---|---|
| 업무일지 저장 × 이력 지우기 | 409가 17회 | 0회 | PASS |
| 이력 지우기 × 이력 지우기 | 409가 20회 | 0회 | PASS |
| 같은 version 저장 둘 | 0회 어긋남 | 0회 어긋남(200 하나·409 하나) | PASS |
| 최고 관리자 역할 빼기 × 정지 | 0명이 됨 22회 | 0회 | PASS |
| 최고 관리자 역할 빼기 × 삭제 | 0명이 됨 22회 | 0회 | PASS |
| 최고 관리자 탈퇴 신청 × 역할 빼기 | 0회 | 0회 | PASS |
| 채팅 창 5개를 닫은 뒤 다시 열기 | 429×5 | 200×5(열린 5개 뒤에는 429) | PASS |
| 서버 ERROR 로그 | 28줄 | 0줄 | PASS |

- 리뷰: 묶음마다 새 리뷰어. Critical 0. Important 2건: 막힌 채팅 창으로 요청 스레드를 묶을 수 있음(`f944144`), 토큰 갱신의 409를 로그인 만료로 다룸(`eb43038`). 고친 부분을 다시 검토받았고, C의 재검토에서 나온 회귀 1건(`4bad254`)도 고쳐 한 번 더 확인받았다(지적 0). 나머지는 backlog IMP-065~IMP-067.
- 보안(해당 항목만): 비밀번호 확인 실패는 401이 아니라 400이고 실패 횟수가 한 번만 는다. 닫힌 계정의 채팅·실시간 연결 차단(`ChatConnectionTest`), 최고 관리자가 0명이 되지 않음(`SuperAdminConcurrencyTest`), 계정마다 연결 정리 하나(`ChatConnectionTest`), 계정이 바뀔 때 설정이 다음 계정으로 가지 않음(`account-switch-start.test.mjs`). SW 49·웹 28 정식 진단은 NOT_RUN.
- 웹 접근성: 다시 시도 뒤 포커스, 분류 옮기기의 키보드 조작과 포커스, 44px 단추, 가로 넘침을 확인했다. 화면낭독기·200% 확대·Safari·실기기·KWCAG 전체 점검은 NOT_RUN.
- REVIEW: 채팅 창 정리를 Nginx·Caddy 뒤에서 확인하지 않았다. 플래너의 오늘은 브라우저 시간대에 하루 시작 시각을 더한 값이다(IMP-066 (2)).
- 백엔드 첫 실행의 실패: `ErrorDispatchTest` 3개가 응답 없이 끊겼다. 서버 로그에 요청이 닿은 흔적이 없었고, 시험이 받은 임시 포트 55504를 Unity 편집기(`*:55504`)가 듣고 있는 것을 `lsof`로 확인했다. 실패한 그 순간의 목록은 남아 있지 않아 원인은 정황으로 판단했다. 뒤이은 전체 2회와 포트를 여는 시험 셋만 6회는 모두 통과했다.
- 오탐 제외: 없음.
- 남은 위험: 개인정보처리방침 v2.4는 법률 검토를 받지 않았다. 운영 DB에는 아무것도 적용하지 않았다. 관리자 2단계 인증은 설계뿐이라 관리자 계정은 아직 비밀번호만으로 열린다.
