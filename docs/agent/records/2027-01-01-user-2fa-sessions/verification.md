# 검증 기록

2027-01-01, macOS, JDK 17, Node 26. 상세는 [07](../../../dev-docs/07-테스트-시나리오-및-결과서.md)의 RUN-435~RUN-438이다.

| 확인 | 결과 |
|---|---|
| `./gradlew cleanTest test --console=plain` | PASS, 1311건 |
| `node --test --test-concurrency=1 tests/*.test.mjs` | FAIL, 3069건 중 3067건 통과, 실패 2건, 건너뜀 0(이 변경과 무관한 2건) |
| `npm run build:web`, `npm run build:admin` | PASS |
| `frontend-api-contract.mjs --check`, `api-inventory.mjs --check`, `build_current_database.py --check` | PASS |
| `verify_agent_kit.py`, `verify_documentation.py` | PASS |
| MySQL 8.4 흐름과 겹친 요청 | PASS |
| 브라우저 화면(RUN-437에 적은 범위), QR 내용 | PASS |
| 남의 로그인 끊기 거절, 비밀번호·코드 횟수 제한, 감사 로그(H2 자동 시험) | PASS |
| 키와 복구 코드가 브라우저 저장소에 없음 | PASS |
| 인증 앱 바꾸기·복구 코드 다시 받기 창과 끄기·비밀번호 변경·탈퇴 코드 제출의 브라우저 확인, 나머지 상태의 대비, 관리자 화면 초기화의 브라우저 확인, 실제 인증 앱, 화면 낭독기, 실기기, Safari·Firefox, 데스크톱 앱 | NOT_RUN |
