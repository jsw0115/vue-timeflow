# 테스트 결과서

작성일 2026-12-27. 수정일 2026-12-27. 대상 커밋 `3991f833`(소스 변경 없음). 케이스의 원문은 [테스트 계획](test-plan.md)이고, 누적 기록은 [07 테스트 시나리오 및 결과서](../dev-docs/07-테스트-시나리오-및-결과서.md)의 RUN-375~RUN-379다.

## 목차

- [한눈에 보기](#한눈에-보기)
- [자동 시험](#자동-시험)
- [테스트 케이스별 확인 범위](#테스트-케이스별-확인-범위)
- [실행하지 않은 것](#실행하지-않은-것)

## 한눈에 보기

| 구분 | 결과 | 자세한 문서 |
| --- | --- | --- |
| 서버 자동 시험 882개 | `PASS` | 아래 |
| 화면 자동 시험 2,643개 | `PASS`(2개는 따로 다시 실행) | 아래 |
| 명세·생성물·문서 검사 6종 | `PASS` | 아래 |
| 배포·백업·복원·되돌리기 | `PASS`(로컬, HTTPS 제외) | [배포 리허설](../deployment/rehearsal-2026-12-27.md) |
| 보안 점검 77항목 | `FAIL` 1, `REVIEW` 20 | [보안 점검 결과서](security-check-2026-12-27.md) |
| 접근성 점검 33항목 | `FAIL` 1, `REVIEW` 21 | [접근성 점검 결과서](accessibility-check-2026-12-27.md) |
| 성능 | 기준선만 측정, 판정 없음 | [성능 기준선](performance-test-2026-12-27.md) |

## 자동 시험

환경은 Linux, JDK 17, Node 22다.

| 명령 | 결과 |
| --- | --- |
| `./gradlew test bootJar` | `PASS`. 시험 묶음 107개, 시험 882개, 실패 0, 건너뜀 0 |
| `node --test --test-concurrency=1 tests/*.test.mjs` | 파일 196개를 네 묶음으로 나눠 동시에 실행. 2,643개 중 2,641개 통과, 2개 실패 |
| 실패한 두 파일을 따로 다시 실행 | `PASS`. 아래 설명 |
| `npm run build:web`(Linux 배포용 설정) | `PASS`. 500kB를 넘는 파일이 있다는 경고가 나옴 |
| `node frontend/scripts/api-inventory.mjs --check` | `PASS`. API 393개 |
| `node frontend/scripts/frontend-api-contract.mjs --check` | `PASS`. API 393개, 자료 형식 268개 |
| `python scripts/docs/build_current_database.py --check` | `PASS` |
| `python scripts/docs/build_screen_catalog.py --check` | `PASS` |
| `python scripts/docs/verify_documentation.py` | `PASS` |
| `python -B scripts/verify_agent_kit.py` | `PASS` |

처음 실패한 두 개는 제품 결함이 아니라 실행 조건 때문이었다.

| 시험 | 원인 | 다시 실행한 결과 |
| --- | --- | --- |
| `device-preview.test.mjs`의 "production HTML excludes the development preview" | 빌드 결과(`frontend/dist`)를 읽는 시험인데 빌드하지 않았다 | 빌드 결과를 두고 실행하면 3개 모두 통과 |
| `doc-export.test.mjs`의 "공유 창을 닫거나 인쇄 결과를 모르면…" | 시간을 재는 시험이라 네 묶음을 동시에 돌린 부하의 영향을 받은 것으로 본다 | 혼자 세 번 실행해 13개 모두 통과 |

## 테스트 케이스별 확인 범위

자동 시험 말고 **실제 배포 구성에 직접 요청해 본 케이스**만 적는다. 케이스의 일부만 확인했으면 `REVIEW`다.

| 케이스 | 결과 | 확인한 것 | 남은 것 |
| --- | --- | --- | --- |
| TC-01 가입 | `REVIEW` | 정상 201, 중복 409, 약한 비밀번호 400 | 약관 미동의 |
| TC-02 로그인·토큰 | `REVIEW` | 로그인, 갱신, 로그아웃 뒤 갱신 401. 바꾼 토큰 401 | 시간이 지나 만료하는 경우 |
| TC-03 남의 자료 | `PASS` | 메모 조회·수정·삭제, 할 일 조회·삭제, 파일 내려받기 404. 원래 자료 그대로 | 그룹·채팅 자료 |
| TC-04 관리자 구분 | `REVIEW` | 익명 401, 일반 계정 403, 2단계 인증 뒤 200 | 정지한 계정 |
| TC-22 파일 크기 | `REVIEW` | 작은 파일 201, 10MiB 초과와 12MiB 413(Nginx를 거침) | 정확히 10MiB |
| TC-35 새 설치 | `REVIEW` | 빈 DB에 전체 마이그레이션 적용, API 정상 | 개발 PC 설치 |
| TC-36 백업·복원 | `REVIEW` | 별도 DB에 복원, 표 38개의 행 수와 체크섬 일치 | 알 수 없는 표가 있는 DB |
| TC-37 노출 | `REVIEW` | 오류 본문, 공개 경로, 저장소의 키 형식 | 운영 로그 |
| TC-38 접근성 | `REVIEW` | 접근성 점검 결과서 참고 | 스크린리더 |
| TC-41 부하 | `REVIEW` | 로컬 기준선 | 운영 사양 |
| TC-42 실제 배포 | `REVIEW` | 로컬 배포·되돌리기 | 실제 서버, HTTPS |
| TC-43 문서·계약 | `PASS` | 위 검사 6종 | 없음 |

갱신 토큰은 바뀐 뒤에도 120초 안에 한 번은 다시 쓸 수 있다. 답이 끊긴 화면을 위한 의도한 동작이다(`AuthService.REUSE_SECONDS`).

## 실행하지 않은 것

- Android·iOS·데스크톱 앱의 빌드와 실행, Maestro 시험
- GitLab CI Runner에서의 실행
- TC-28~TC-34, TC-40: AI·결제처럼 아직 없는 기능
- 그 밖의 케이스는 이번에 직접 요청하지 않았다. 자동 시험이 일부를 확인한다.
