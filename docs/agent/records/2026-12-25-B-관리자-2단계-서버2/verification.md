# 검증 기록

- 실행 일시/환경: 2026-12-25, macOS, OpenJDK 17.0.21, H2(MySQL 모드). DB 서버 접속·앱 실행 없음(시험 안에서 띄운 것만).
- RED 1: `./gradlew compileTestJava --offline` 오류 22개(새 서명 없음). FAIL(예상).
- RED 2: 서명만 더하고 동작 없이 `*AdminTwoFactorHttpTest`·`*RefreshRotationTest`·`*ApplicationStartupTest`·`*ErrorDispatchTest` 실행. 종료 1, 33개 중 16개 실패. FAIL(예상).
- GREEN: 계획 Task 2의 명령에 `*FeatureHttpTest`·`*AdminRolesTest`·`*AdminPolicyTest`·`*JwtConfigurationTest`·`*TwoFactor*Test`·`*TotpTest`를 더해 실행. 종료 0, 195개 실패 0·건너뜀 0. PASS. 그 뒤 시험 한 줄(유예)을 더하고 `*AdminTwoFactorHttpTest`를 다시 실행, 종료 0. PASS.
- 프런트엔드: 고친 서버 파일을 읽는 시험 7개 파일(31개) 종료 0. PASS.
- `node scripts/api-inventory.mjs --check` PASS. `node scripts/frontend-api-contract.mjs --check` FAIL(`openapi.json`이 소스와 다름). 로그인 응답에 두 칸이 늘어 예상한 실패이고 계획 Task 5에서 맞춘다.
- `python3 scripts/docs/verify_documentation.py` errors 없음. PASS.
- 백엔드 전체 시험: NOT_RUN(main이 실행).
- 보안: IA PASS(비밀번호만으로 토큰·쿠키 없음, 확인표로 API·갱신을 열지 못함, 컨트롤러에서 뽑은 모든 관리자 경로가 오래된 확인에 428). IL PASS(키는 오류 문구·시험 출력에 없음). BF는 코드 입력이 없어 N/A.
- 웹 접근성: N/A.
- NOT_RUN: MySQL 8.4에서의 로그인·갱신, `docker compose config`로 두 환경 변수 확인, `chat-local` 프로파일 기동(YAML 칸의 위치만 확인).
