# 검증 기록

- 실행 일시/환경: 2026-12-24, macOS(Darwin 27.2), JDK 17, Chromium(Playwright), 격리 개발 DB(Docker MySQL 8.4·Redis 7.4), `chat-local`. 기준 `ae356fbb`, 확인한 코드 `c5e89f56`.

| 확인 | 명령·방법 | 결과 |
| --- | --- | --- |
| 고치기 전 실패 | 항목마다 새 시험을 고치기 전 코드에서 실행 | 모두 실패를 확인(구현 에이전트 보고. 전체 검토에서 나온 것은 검토자가 따로 재현) |
| 프런트 전체 | `node --test`(`--test-shard`로 여섯으로 나눔) | PASS, 1923/1923(실패 0, 건너뜀 0). `86c60cd4`에서는 1922/1923이었다(인라인 style 개수 상한). `c5e89f56`에서 고치고 전체를 다시 돌렸다 |
| 웹 빌드 | `npm run build:web` | PASS, 종료 0 |
| 백엔드 전체 | `./gradlew test --rerun --console=plain` | PASS, 665개 실패 0(세 프로세스로 나눠 실행) |
| 채팅 시험 반복 | `ChatConnectionTest`만 도는 임시 Gradle 작업 10개(저장소 밖 init 스크립트) | PASS, 10/10회(회마다 17개, 실패 0). `94d9f7ac`에서 세 개씩 함께 돌렸다. 그 뒤 백엔드 코드는 바뀌지 않았다 |
| 채팅 시험, 고치기 전 | `./gradlew test --rerun --tests '*ChatConnectionTest'` 10회 | 6회 실패(구현 에이전트 보고) |
| 브라우저 390·1280 | 저장소 밖 임시 스크립트, 실제 서버 | PASS 327줄, FAIL 0, REVIEW 2(나누기 확인을 두 번 실패한 뒤 창이 닫히면 포커스가 body로 간다, 두 폭). 일정 나누기·충돌·삭제·친구 찾기·할 일 줄. 앞서 `cb7e7a8a`에서 바뀐 화면 전체를 본 결과는 PASS 452, FAIL 12, REVIEW 8, N/A 10, NOT_RUN 5였고, FAIL은 모두 고쳐 다시 확인했다 |
| 문서·지침 | `verify_documentation.py`, `verify_agent_kit.py` | PASS, 둘 다 종료 0 |
| 실제 프록시 뒤 채팅 창 | 배포용 Nginx 1.28·Caddy 2.10, `proxy-check.mjs`, 고치기 전 서버와 번갈아 | REVIEW. 아래 표 |

## 실제 프록시 뒤의 채팅 창(429 수/시도 수)

| 조건 | 고친 서버 | 고치기 전 서버 |
| --- | --- | --- |
| 서버에 바로, 창 하나를 닫은 바로 뒤 / 셋 함께 | 0/5, 0/15 | 재지 않음 |
| 프록시 뒤, 번갈아 하나씩, 창 하나 | 36/45 | 30/45 |
| 프록시 뒤, 번갈아 하나씩, 셋 함께 | 118/135 | 120/135 |

프록시 뒤에서는 나아지지 않았다. 같은 서버에서도 시간에 따라 비율이 크게 달라(8/15~14/15) Docker Desktop이 연결 종료를 늦게 전하는 영향으로 추정한다. Linux 컨테이너 안의 측정은 NOT_RUN(Java 17 이미지가 없어 새로 받지 않음).

- 보안: 권한·소유권·API를 바꾸지 않았다. 창 한도 5개와 429는 그대로다(`ChatConnectionTest`). 정식 SW 49·웹 28·OWASP 진단 NOT_RUN.
- 웹 접근성: 바뀐 단추와 안내의 포커스만 확인. 정식 KWCAG 진단 NOT_RUN.
- NOT_RUN: iOS·Android 앱에서 이 변경의 화면 확인, 실기기, Safari·Firefox.
- 오탐 제외: 없음.
- 남은 위험: backlog IMP-072.
