# 결정·근거·인수인계 메모

- 선택한 대안과 이유는 설계 3절에 있다. 구현할 때 헷갈리기 쉬운 것만 적는다.
- 로그인 값은 주 창만 쓴다. 처음에는 두 창이 다 쓰고 계정을 견주는 방법을 생각했으나, 관리자 창은 주 창이 닫히면 함께 닫히므로 쓰는 창을 하나로 두면 견줄 것이 없다.
- 값은 JSON 글자로 IPC에 넘긴다. Vue 반응형 배열이 들어 있으면 복사가 `DataCloneError`로 실패한다(Node로 확인).
- 서버 주소 기본값은 `.env.desktop`이 아니라 `vite.config.js`에 둔다. `.gitignore`의 `.env.*`가 그 파일을 막는다.
- `basic_text`(Linux)는 열쇠가 고정돼 있어 암호화로 치지 않는다.
- 다음 작업: 사용자가 설계를 승인하면 작업 1부터 한다. 작업 1 뒤에 설계 6절의 1~3을 먼저 앱에서 본다.
- 사용자 변경과 자체 변경 구분: 이 워크트리에 사용자 변경은 없었다.

## 작업 1 (2026-12-25)

- 경로 검사는 디코딩 → `path.join` → `path.relative`가 `..`로 시작하면 파일을 들여다보지 않는다. 설계의 "그 밖" 행에 해당해 `index.html`(자산 경로면 404)을 준다. Windows의 UNC 경로는 `stat`만 해도 접속하므로 검사가 `stat`보다 앞이어야 한다.
- API 주소는 `define`으로 넣는다. `process.env`를 바꾸면 같은 프로세스의 다른 설정 읽기에 샌다.
- 빌드한 `index.html`의 CSP는 작은따옴표가 `&#39;`로 적힌다. 속성 값이라 브라우저가 되돌린다.
- `canvas-account`의 가짜 Electron에 `protocol`을 작업 1에서 먼저 더했다(main.cjs 최상위에서 부른다).
- `identity: '-'`: electron-builder 26.15.3은 이름에 `-`가 든 서명 인증서가 키체인에 있으면 그것을 고를 수 있다. 이 Mac은 인증서 0개라 임시 서명이 됐다.
- `frontend/release/`는 검토 1회차에서 `.gitignore`에 더했다.
- 허용 출처를 바꾸면 `application*.yml`과 함께 `backend/.env.example`도 바꾼다. 복사한 `.env`가 기본값을 덮는다.
- 다음 작업: 설계 5절의 작업 2(창 규칙, 앱 하나만 켜기, 개발 실행 분리, 약관 링크).


## 작업 2 (2026-12-25)

- Electron은 `about:blank` 창에 부모의 webPreferences를 베끼고 창 옵션으로 바꿀 수 없다(41.10.7 `docs/api/window-open.md`). 설계의 "preload를 빼고"는 `preload.cjs`가 `about:`에서 다리를 놓지 않는 것으로 했다. 그 창에서 preload가 실제로 도는지는 NOT_RUN.
- 반대로 관리자 창은 preload를 물려받지 않아(내장 `makeWebPreferences`의 물려받는 목록에 없음) 창 옵션에 적는다.
- 열린 창의 규칙은 `did-create-window`의 `details.url`로 고른다. 인쇄 창은 `document.write` 뒤 주소가 바뀔 수 있다.
- 주 창을 닫으면 관리자 창이 닫히는 것은 Electron 기본 동작이다. 시험은 `outlivesOpener`를 켜지 않는 것까지만 본다.
- 개발 실행의 앱 주소는 `http:`라 관리자 주소 검사가 기본 브라우저 줄보다 앞이어야 한다.
- 잠금을 못 얻으면 `app.quit()` 뒤에 `whenReady`를 걸지 않는다. quit만으로는 창 만드는 코드가 막히지 않는다.
- 알고 두는 것: 데스크톱의 "공개 화면 열기"(`timebar://app/p/…`)는 새 창 표가 막아 아무 일이 없다. 전에도 `https`가 아니라 막혔다(설계 8절 3번, backlog).
- 다음 작업: 설계 5절의 작업 3(로그인 유지). 인계할 이름은 `.superpowers/sdd/2026-12-25-wave6/report-a2.md`.
