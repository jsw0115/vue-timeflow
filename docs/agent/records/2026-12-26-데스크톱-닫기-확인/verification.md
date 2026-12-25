# 검증 기록

- 실행 일시/환경: 2026-12-26, macOS, `frontend/`에서 `node --test`. 가짜 Electron(`tests/helpers/electron.mjs`)이며 앱은 띄우지 않았다.
- 명령/버전/종료코드:
  - 구현 전 `node --test tests/desktop-close.test.mjs`: 10개 중 통과 2, 실패 8(RED). 통과 2는 묻지 않아야 하는 경우다.
  - 구현 뒤 `node --test --test-concurrency=1 tests/desktop*.test.mjs tests/canvas-account*.test.mjs`: 97/97, 종료 0.
  - `main.cjs`의 규칙을 하나씩 뺀 여섯 가지(before-quit, 사라진 주 창 검사, 두 취소 뒤 초기화, 마저 끝내기, close 물음) 모두 1개 이상 실패. 원본은 되돌렸다.
  - `python3 -B scripts/docs/verify_documentation.py`: errors 0, 종료 0.
  - `git diff --check`: 종료 0.
- 실제 테스트 결과: PASS(위 시험 범위). 앱 실행·포장·빌드는 NOT_RUN.
- 보안: N/A(입력·인증·저장 경로를 바꾸지 않음).
- 웹 접근성: 확인 창의 기본·Esc 취소는 시험으로 PASS, 앱에서의 키보드·낭독은 NOT_RUN.
- 오탐 제외: 없음.
- 남은 위험과 승인 필요: 가짜 Electron의 이벤트 순서는 소스를 읽어 만든 것이라 앱 확인이 필요하다(REVIEW).
  - 빨간 단추·Cmd+W·Cmd+Q·dock의 종료에서 물음이 뜨고, 취소하면 두 창이 남는가.
  - 관리자 창이 앞일 때 주 창의 확인 창이 눈에 보이는가. 주 창이 최소화·전체 화면일 때도 같은가.
  - 주 창에 쓰던 내용이 있을 때 두 물음의 순서와 취소.
  - 확인 창이 떠 있는 동안 dock에서 종료를 누르면 창이 남는가(Electron의 `close()`는 붙은 창을 먼저 닫는다). 두 번째 확인 창에서 `닫기`를 눌렀는데 창만 닫히고 앱이 dock에 남을 수 있다(추정, 다음 Cmd+Q로 끝남, 잃는 것 없음).
  - 확인 뒤 앱 프로세스가 끝나는가.
