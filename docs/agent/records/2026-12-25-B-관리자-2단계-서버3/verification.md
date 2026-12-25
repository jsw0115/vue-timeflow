# 검증 기록

- 실행 일시/환경: 2026-12-25, macOS, OpenJDK 17.0.21, H2(MySQL 모드, 새 시험은 기본 격리 수준 REPEATABLE READ). DB 서버 접속·앱 실행 없음(시험 안에서 띄운 것만).
- RED: `./gradlew test --offline --tests '*AdminTwoFactorHttpTest' --tests '*TwoFactorSecretsTest' --tests '*AccountRowConcurrencyTest' --tests '*LoginSessionHttpTest'` 종료 1, 98개 중 28개 실패. FAIL(예상).
- GREEN 1: 같은 명령 종료 0. PASS.
- GREEN 2: 계획 Task 3의 명령에 `*Login*Test`·`*SignupConcurrencyTest`·`*AccountSecurityTest`·`*ApplicationStartupTest`·`*ErrorDispatchTest`·`*ChatConnectionTest`·`*FlowTest`·`*TotpTest`·`*Jwt*Test`를 더해 실행. 종료 0, 26개 클래스 239개 실패 0·건너뜀 0. PASS.
- 조건 빼 보기: 아래를 하나씩 빼고 돌린 뒤 되돌렸다. 모두 시험이 실패했다. PASS.
  - 격리 수준, 계정 버전, 로그아웃 확인, 확인표 종류, 초기화의 되돌리기, 비밀번호 변경의 버전 비교, 이미 등록한 계정의 거절, 쓴 코드의 거절
  - 로그에 코드 남기기, 감사 로그에 코드 남기기. 로그 쪽은 처음에 잡지 못해 시험을 고친 뒤 다시 확인했다.
- 시험 출력: MockMvc는 시험이 실패하면 요청 본문(코드·확인표)을 출력에 남긴다. `AdminTwoFactorHttpTest`에서 이 출력을 껐고, 일부러 실패시켜 본문이 4건에서 0건이 된 것을 확인했다. 그 뒤 이 클래스만 다시 실행, 종료 0, 40개 실패 0. PASS.
- 프런트엔드: 서버 파일을 읽는 시험 20개 파일 195개 중 194개 통과, 1개 실패. `admin-policy.test.mjs`의 "서버 unsupported 목록과 화면 이름표의 키가 같다"이고 계획 Task 4에서 푼다. FAIL(예상).
- `node scripts/api-inventory.mjs --check` FAIL(새 API가 목록에 없음), `node scripts/frontend-api-contract.mjs --check` FAIL(`Map request lacks a contract: POST /api/admin/2fa/confirm`). 계획 Task 5에서 맞춘다.
- `python3 scripts/docs/verify_documentation.py` errors 없음. PASS.
- 보안: IA PASS(다른 종류의 토큰·바뀐 계정의 확인표·로그아웃한 로그인 거절). BF PASS(다섯 번에 15분 잠금, 로그인 단계와 관리자 화면을 함께 셈). IN PASS(초기화는 다른 최고 관리자만). IL PASS(감사 로그·내보내기·로그에 비밀 값·코드·복구 코드·확인표 없음).
- 웹 접근성: N/A.
- NOT_RUN: 백엔드 전체 시험(main이 실행). MySQL 8.4(복구 코드를 동시에 다시 받기, 같은 코드를 동시에 두 번 보내기, 교착). 실제 인증 앱으로 등록하기.
