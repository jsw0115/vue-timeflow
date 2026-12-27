# 검증 기록

- 실행 일시/환경: 2026-12-27, Linux, CPU 4개, Java 17, Node 22.24.0, 로컬 Docker(MySQL 8.4, Redis 7.4, Nginx).

| 명령·확인 | 결과 |
| --- | --- |
| `./gradlew test --console=plain` | PASS, 892건 실패 0 |
| `node --test --test-concurrency=1`(세 묶음) | PASS, 2,642건 실패 0. 첫 실행의 실패 5건을 고친 뒤 전부 다시 실행 |
| `node --test tests/doc-export*.test.mjs` | PASS, 13건 |
| `npm run build:web`, `npm audit` | PASS, 취약점 0건 |
| `./gradlew assembleDebug`(Android, API 35) | PASS. 기기에서 실행하지 않음 |
| API 목록·계약, DB 정의, 라이선스 고지 `--check` | PASS |
| API 이미지 빌드 뒤 `/app/licenses` 확인 | PASS, 파일 3개 |
| 로컬 배포 구성의 실제 동작 | 07 RUN-381~RUN-388 |

- 보안: 가입 제한·헤더·의존성·신고 권한을 확인했다. 서버 라이브러리 15건은 `REVIEW`(IMP-104).
- 웹 접근성: 자동 검사 `PASS`, 스크린리더 `NOT_RUN`.
- 오탐 제외: 없음. `.trivyignore`를 만들지 않았다.
- NOT_RUN: iOS 빌드, Android 기기 실행, macOS·Windows 포장, 실제 서버 배포, 운영 DB의 V19 적용.
- 남은 위험과 승인 필요: 이용약관 본문 없이 가입 동의를 받는 상태, 공개 연락처 없음, 탈퇴 계정 자료를 지우지 않음(IMP-063).
