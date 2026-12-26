# 검증 기록

- 실행 일시/환경: 2026-12-25, macOS, OpenJDK 17.0.21, H2(MySQL 모드). DB 서버 접속·앱 실행 없음.
- RED: `./gradlew test --console=plain --offline --tests '*TotpTest' --tests '*TwoFactorSecretsTest' --tests '*AdminTwoFactorStoreTest'` 종료 1, `compileTestJava`에서 `cannot find symbol`(AdminTwoFactorStore·TwoFactorSecrets 등). FAIL(예상).
- GREEN: `./gradlew test --console=plain --offline --tests '*TotpTest' --tests '*TwoFactorSecretsTest' --tests '*AdminTwoFactorStoreTest' --tests '*FeatureHttpTest' --tests '*FeaturePersistenceTest' --tests '*ApplicationStartupTest' --tests '*LoginSessionHttpTest' --tests '*WithdrawalHttpTest' --tests '*AdminRolesTest'` 종료 0, 117개 실패 0·건너뜀 0. PASS.
- 문서: `python3 scripts/docs/verify_documentation.py` 종료 0, errors 없음. PASS. `build_current_database.py --check` FAIL(변경 전부터).
- 백엔드 전체 시험: NOT_RUN(main이 실행).
- 보안: IL PASS(비밀 값은 암호문, 복구 코드는 해시만 저장함을 시험으로 확인. 예외 메시지에 키 없음. 새 코드에 로그 출력 없음). PR PASS(80비트, 한 번만 통함, 재발급 시 이전 코드 무효). IA·BF는 로그인·횟수 제한이 없는 단계라 N/A.
- 웹 접근성: N/A.
- 남은 위험(NOT_RUN): MySQL 8.4에서 V17 적용, 같은 코드 동시 요청에서 하나만 성공, 두 계정의 동시 첫 등록에 교착이 없는지. 운영 DB 적용은 별도 승인.
