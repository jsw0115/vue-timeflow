# 검증 기록

환경: macOS(arm64), Java 17, Node 26, Docker 29.9. 명령은 저장소 루트 기준이다. 아래는 `fix/admin-account-state` 위로 옮긴 뒤 다시 실행한 결과다(셸 세 곳과 Compose·컨테이너 확인은 옮기기 전 결과이며, 옮기면서 그 파일은 바뀌지 않았다).

| 명령 | 종료 코드 | 결과 |
| --- | --- | --- |
| `cd backend && ./gradlew cleanTest test --console=plain` | 0 | 122개 클래스 1028건, 실패·건너뜀 0 |
| `cd frontend && npm run build:web` | 0 | PASS |
| `cd frontend && npm run build:admin` | 0 | PASS |
| `cd frontend && node --test --test-concurrency=1 tests/*.test.mjs` | 0 | 2924건, 실패·건너뜀 0 |
| `node --test tests/deploy-monitoring.test.mjs`(macOS `sh`, `dash`, `node:22-alpine`) | 0 | 셸마다 35건, 실패 0 |
| `docker compose --profile watch config`(예시 값) | 0 | `watch`가 `infra/deploy/backups`를 읽기 전용으로 마운트 |
| `node frontend/scripts/api-inventory.mjs --check` | 0 | 413개 경로 |
| `node frontend/scripts/frontend-api-contract.mjs --check` | 0 | 작업 413개, 스키마 271개 |
| `python3 -B scripts/verify_agent_kit.py` | 0 | 구조 검사 PASS(앱의 보안·접근성 검사는 아님) |
| `python3 scripts/docs/verify_documentation.py` | 0 | PASS |
| `git diff --check` | 0 | PASS |
| `shellcheck` | - | NOT_RUN: 설치돼 있지 않음 |

## 수용 기준(설계 9절)

| 번호 | 결과 | 근거 |
| --- | --- | --- |
| 1. 두 번 설치해도 한 줄, 다른 줄은 글자까지 같음 | PASS | `deploy-monitoring.test.mjs`(가짜 crontab, 세 셸). 시험 앞뒤로 개발 컴퓨터의 예약은 바뀌지 않음 |
| 2. 누락 알림 한 번, 새 백업 뒤 복구 알림 한 번 | PASS(컨테이너 로그), NOT_RUN(실제 Discord) | `nginx:1.28-alpine`에서 누락 문장 한 번, 새 덤프를 넣고 60초쯤 뒤 복구 문장 한 번. 덤프는 `backup.sh`가 아니라 같은 이름·권한의 파일로 넣음 |
| 3. 감시에서 목록은 보이고 내용은 읽히지 않음 | PASS | uid 65534, 읽기 전용 컨테이너에서 `ls`는 되고 `cat`은 Permission denied |
| 4. `backup.sh`의 동작과 종료 코드가 전과 같음 | PASS | 파일 변경 없음, 기존 백업 시험 통과 |
| 5. 관리자 화면의 최근 응답 시간 | PASS | `admin-monitoring.test.mjs`, `build:admin`, 아래 화면 확인. 390·320px에서 가로 스크롤 없음 |
| 6. 사용자 빌드에 관리자 코드 없음 | PASS | `user-build-no-admin.test.mjs`, `dist`에서 관리자 모듈 이름 검색 0건 |

## 보안 점검

| 항목 | 상태 | 근거 |
| --- | --- | --- |
| 새 입력·새 API 경로 | N/A | 기존 `GET /api/admin/monitoring`에 정수 세 개만 더함 |
| 권한 | PASS | `SYSTEM` 권한 그대로. `AuditLogTest`, `AdminRolesTest` 통과 |
| 파일 권한 | PASS | 백업 파일을 소유자만 읽게 좁힌 것을 확인한 뒤에만 폴더를 엶. 실패하면 열지 않는 시험 통과 |
| 명령 실행 | PASS | 예약 줄은 고정 문장과 저장소·docker 폴더 경로로만 만들고, `'`나 `%`가 든 경로는 거절. crontab 줄을 셸로 풀지 않음 |
| 비밀값 출력 | PASS | 설치 스크립트의 모든 시험에서 웹훅 주소가 출력에 없음. 알림은 고정 문장 |
| 의존성·DB 변경 | N/A | 없음 |
| SW 49·웹 28·OWASP의 나머지 항목 | N/A | 새 웹 입력·출력·인증 흐름이 없음 |

## 화면 확인(`/admin/logs`)

헤드리스 Chrome 151, `npm run dev:admin`, 가짜 API 응답. 28개 조합을 재고 그림으로도 확인했다.

| 확인 | 결과 | 내용 |
| --- | --- | --- |
| 값 있음·최근 요청 없음·오류(1440·390·320px) | PASS | 값은 "50ms 이하"·"2,500ms 이하", 없으면 두 값이 "—"이고 "최근 20분쯤 요청이 없어요.", 오류면 문구와 다시 시도 |
| 새 필드 없는 이전 서버·불러오는 중·권한 없음(390px) | PASS | 이전 서버는 최근 요청 없음과 같음. 나머지는 화면의 기존 처리 그대로 |
| 가로 넘침(1440·1024·768·600·599·390·320px) | PASS | 문서와 본문 스크롤 영역 모두 폭이 같음(본문 영역은 600px 이하에서 잼). 카드 밖으로 나가거나 줄이 바뀐 숫자 없음. 1,234,567ms도 320px 카드 안에 들어감 |
| 카드 배치 | PASS | 넓은 화면은 위 묶음과 같은 세 칸 폭, 1024~600px는 두 칸, 599px 이하는 한 칸 |
| 영어·네 모드 | PASS | 영어는 1440·390·320px, 다크·고대비·파스텔은 1440·320px |
| 키보드(값 있음·없음·오류, 세 폭) | PASS | 새 묶음에 초점이 가는 요소가 없음. 초점 표시가 모두 보이고 화면 안에 있음. 오류면 '다시 시도'까지 이어짐 |
| 콘솔 오류 | PASS | 화면 코드의 오류 없음. 오류·권한 없음 상태에서만 가짜 500·403 응답의 네트워크 기록이 남음 |
| 200% 확대 | REVIEW | 1280px 화면의 200%에 해당하는 640px·2배 밀도로 쟀고 넘침 없음. 브라우저의 실제 확대 기능은 쓰지 않음 |
| 화면 낭독기·실기기·다른 브라우저 | NOT_RUN | - |

## 접근성

- 새 조작 요소와 낭독 영역이 없다. 값은 글자로 보인다.

## 남은 위험

- 실제 Linux 서버의 cron, 실제 Discord, 배포와 되돌리기는 NOT_RUN이다(IMP-090).
- 실제 사용량에서 구간 경계가 맞는지와 메모리 사용은 확인하지 않았다.
