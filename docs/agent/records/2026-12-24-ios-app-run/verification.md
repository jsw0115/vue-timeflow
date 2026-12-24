# 검증 기록

- 실행 일시/환경: 2026-12-24, macOS(Darwin 27.2), Xcode 27.3, iPhone 17 시뮬레이터(iOS 27.3), JDK 17, 격리 개발 DB(Docker MySQL 8.4·Redis 7.4), `chat-local`. 기준 `ef007a32`.

| 확인 | 명령 | 결과 |
| --- | --- | --- |
| 고치기 전 실패 | 수정 없는 `ef007a32` 사본에서 `node --test tests/ios-app-run.test.mjs`, `./gradlew test --tests '*WebConfigTest'` | 예상대로 2개·2개 모두 실패 |
| 프런트 전체 | `node --test --test-concurrency=1`(`--test-shard`로 넷으로 나눔) | PASS, 1814/1814 |
| 웹 빌드 | `npm run build:web` | PASS, 종료 0(청크 크기 경고만) |
| 백엔드 전체 | `./gradlew test --rerun --console=plain` | REVIEW, 종료 1. 2회 실행에서 664개 중 2개·1개 실패, 모두 `ChatConnectionTest`(429). 새 `WebConfigTest` 2개는 통과 |
| 실패가 이 변경 때문인지 | `ef007a32` 사본에서 `./gradlew test --rerun-tasks --tests '*ChatConnectionTest'` 4회 | 4회 중 2회 같은 시험이 실패. 이 변경 전부터 있던 불안정 시험(IMP-070) |
| iOS 빌드·설치·실행 | `VITE_API_BASE_URL=http://localhost:8080 npm run mobile:ios -- <UDID>` | PASS, 종료 0. 오늘 화면이 뜬 것을 화면으로 확인 |
| 앱에서 로그인 | Maestro 2.14.0(저장소 밖에 받음)으로 더보기 → 로그인 | PASS. 계정의 할 일·메모가 앱에 보임 |
| CORS preflight | `curl -X OPTIONS`, 출처 `capacitor://localhost`, 헤더 `authorization,content-type,idempotency-key` | PASS, 200 |
| 문서·지침 | `verify_documentation.py`, `verify_agent_kit.py` | PASS, 종료 0 |

- 보안: 출처 추가는 `chat-local` 프로파일에만 있다. 정식 SW 49·웹 28·OWASP 진단 NOT_RUN.
- 웹 접근성: N/A(화면 변경 없음).
- NOT_RUN: 실기기, iOS 14·15 기기, 출시(Archive) 빌드·서명, Android.
- 오탐 제외: 없음.
- 남은 위험: backlog IMP-069·IMP-070.
