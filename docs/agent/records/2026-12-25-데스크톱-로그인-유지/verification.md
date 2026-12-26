# 검증 기록

2026-12-26, macOS(arm64), Node 26.13.1, Electron 41.10.7(형식 선언만 읽음). 명령은 `frontend`에서 실행했다.

| 확인 | 명령·방법 | 결과 |
| --- | --- | --- |
| 구현 전 실패 | `node --test tests/desktop-login.test.mjs tests/login-keep-note.test.mjs` | 23건 중 21건 실패(전부터 있던 2건은 통과). 그 뒤 배포 출처 시험은 `desktop-app`으로 옮겼고, 로그아웃 순서 시험은 구현 뒤에 더해 지키는 줄을 빼면 실패하는 것을 봤다 |
| 관련 시험 | `node --test --test-concurrency=1` app-display-name·back-button·canvas-account·desktop-app·desktop-login·i18n-dictionary·i18n-shell·login-keep-note·session-app·session-logout-broadcast·session-order·session-shared-tokens·web-build-base | PASS 194/194, 종료 코드 0. `session-app`·`session-shared-tokens`는 고치지 않음 |
| 일부러 깨 보기 | 지키는 규칙 19곳을 하나씩 바꾸고 `desktop-login` 시험 | 19곳 모두 시험이 실패함(원복) |
| 웹 빌드 | `npm run build:web` | PASS, 종료 코드 0 |
| 데스크톱 빌드 | `npx vite build --mode desktop` | PASS, 종료 코드 0. `frontend/dist`에는 이 결과가 남아 있다 |
| 배포 설정 | 가짜 값으로 `docker compose -f infra/deploy/compose.yml config`(해석만) | PASS. `http://localhost:8088,timebar://app` |
| SC-22 평문 저장 | 가짜 암호화로 자료 폴더와 웹 저장소에 원문이 없는지 봄 | PASS(시험). 실제 키체인은 NOT_RUN |
| SC-23 하드코드 | 시험의 토큰은 가짜 글자 | PASS |
| SC-36 오류의 정보 노출 | 시험마다 로그에 토큰이 없는지 봄. 로그에는 오류 코드만 | PASS(시험) |
| SC-44 세션 분리 | 관리자 창의 쓰기 무시, 앱 화면이 아닌 곳의 읽기·쓰기 거절, 쓰기 실패 때 앞 계정 파일 지움 | PASS(시험) |
| 앱 실행과 다시 포장(설계 6절 4·5번), 키체인 허락 창 | - | NOT_RUN |
| 로그인 화면의 모양과 화면 낭독 | - | NOT_RUN |
| Windows·Linux 실행 | 경로만 `path.win32`로 시험 | NOT_RUN |
| 전체 시험 | - | NOT_RUN(메인) |

- 오탐 제외: 없음.
- 남은 위험: context-notes.md의 한계와 설계 9절.

## 검토 1회차 (2026-12-26)

메인의 판정: 암호화를 쓸 수 없는 실행은 저장된 파일을 두고 로그인 전으로 연다. 새 로그인과 로그아웃은 전처럼 지운다. 설계 3-2의 문장도 고쳤다.

| 확인 | 명령·방법 | 결과 |
| --- | --- | --- |
| 고치기 전 실패 | `node --test tests/desktop-login.test.mjs` | 23건 중 3건 실패 |
| 관련 시험 | 위와 같은 13개 파일 | PASS 197/197, 종료 코드 0 |
| 빌드 | `npm run build:web`, `npx vite build --mode desktop` | PASS, 둘 다 종료 코드 0 |
| 실제 키체인에서 거절한 뒤 다시 허락 | - | NOT_RUN |
