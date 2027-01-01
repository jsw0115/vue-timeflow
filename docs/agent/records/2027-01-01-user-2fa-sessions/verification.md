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

## 실서버 화면 확인 목록 (NOT_RUN)

준비 자료:

- 일회용 MySQL 8.4와 Redis, `chat-local` 서버(데이터 소스·Redis 포트를 일회용 것으로 덮어쓴다). `ADMIN_2FA_KEY` 환경변수를 32바이트 이상으로 넣는다(값은 기록하지 않는다).
- 관리자 스위치 끔(`ADMIN_2FA_ENABLED=false`, chat-local 기본)과 켬 두 번.
- 계정: 일반 사용자 2(2단계 인증 미등록·등록), 최고 관리자(`SUPER_ADMIN`), 관리 권한 `ADMIN_OPS`만 있는 관리자, 등록한 관리자.
- TOTP 코드 생성기, 복구 코드, 같은 계정으로 로그인한 브라우저 컨텍스트 2개.

| 화면 | 상태·동작 |
|---|---|
| 보안 · 계정(`/settings/security`) | 인증 앱 바꾸기 창, 복구 코드 다시 받기 창, 끄기 코드 제출. 켜짐·오류·저장 중·서버 응답 없음 상태 |
| 같은 화면의 로그인 목록 | 로그인 2개 이상, 하나 끊기, 끊긴 브라우저의 다음 요청, 불러오기·오류·하나뿐인 상태 |
| 같은 화면의 탈퇴 신청 | 등록 계정의 코드·복구 코드 제출, 틀린 코드, 횟수 제한 |
| 프로필의 비밀번호 변경 | 등록 계정의 코드 제출, 틀린 코드, 눌림 영역 |
| 로그인 코드 단계 | 틀린 코드, 만료, 횟수 제한, 눌림 영역 |
| 관리자 사용자 관리(`/admin`, 관리자 앱) | `SUPER_ADMIN`: 등록한 일반 사용자(스위치 끔·켬)와 `ADMIN` 계정(스위치 켬)의 초기화 단추와 확인 창, 초기화 뒤 상태, 감사 로그의 이름. `ADMIN_OPS`: 초기화 단추 0개 |
| 감사 로그(관리자 앱) | 등록한 사용자가 2단계 인증을 끈 뒤 그 항목이 '2단계 인증 끄기'로 보인다 |
| 공통 | 320·390·1200px 가로 넘침, 라이트·다크·고대비 대비, 키보드 초점, 콘솔 오류 |

## 2027-01-02 앞 브랜치 병합 뒤 검사

`feat/automation-bugreport` `88d346a4`를 병합 커밋으로 합치고(충돌 해결), `5604cf35`에서 DB 정의서의 기준 버전 표기를 V23으로 맞춘 소스다. macOS, JDK 17, Node 26.

| 명령 | 종료 코드 | 결과 |
|---|---|---|
| `./gradlew test --rerun --console=plain` | 0 | PASS, 1311건, 실패·오류·건너뜀 0 |
| `node --test --test-concurrency=1 tests/*.test.mjs` | 1 | FAIL, 3313건 중 3312건 통과, 건너뜀 0. 실패 1건은 알려진 `category-select`의 고정 날짜(D-Day) |
| 위 실행에 포함된 `user-build-no-admin.test.mjs` | - | PASS |
| `npm run build:admin`, `npm run build:web` | 0, 0 | PASS |
| `frontend-api-contract.mjs --check`, `api-inventory.mjs --check` | 0, 0 | PASS |
| `build_current_database.py --check`, `build_third_party_notices.py --check` | 0, 0 | PASS |
| `verify_agent_kit.py`, `verify_documentation.py` | 0, 0 | PASS |

| 확인 | 결과 |
|---|---|
| 일회용 MySQL 8.4, 빈 DB에 V22까지 적용하고 계정·refresh 토큰을 한 행씩 넣은 뒤 V23 적용(관리자 스위치 끔) | PASS. 서버 기동, 이력 V2~V23 실패 0, 두 행 유지, `login_session`과 `refresh_token`의 정렬 규칙 일치, 채팅 이력 존재 |
| 같은 DB에서 `build_current_database.py`로 DB 정의서 다시 생성(생성기의 컨테이너 이름 확인만 일회용 이름을 받게 감싸 실행) | PASS. 624행, 두 브랜치의 정의서에 있던 행 모두 포함 |
| 역할별 초기화 단추 시험(`admin-two-factor.test.mjs`)이 조건을 빼면 실패하고 되돌리면 통과 | PASS |
| 병합한 소스의 HTTP 흐름·겹친 요청(MySQL), 관리자 스위치 켬, 화면 확인 | NOT_RUN(병합 전 근거는 RUN-436·RUN-437) |

이어서 같은 브랜치의 `5fb9f1f2`(`feat/input-safety` 병합 포함)를 충돌 없이 합쳤다(`4ab57d76`). `backend/`는 `5604cf35`와 같아 백엔드 검사와 MySQL 확인은 위 결과를 쓴다. 두 앱 빌드와 계약·목록·DB 문서·고지·키트·문서 검사는 다시 PASS(종료 0)이고, 프런트 시험은 3343건 중 3342건 통과, 건너뜀 0, 실패 1건(같은 D-Day 사례)이라 FAIL이다.
