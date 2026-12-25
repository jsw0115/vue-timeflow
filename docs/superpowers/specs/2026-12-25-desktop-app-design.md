# 데스크톱 앱 1차 설계 (설치·로그인·저장)

작성일 2026-12-25. 상태: **사용자 승인 대기**. 구현한 것은 없다. 관련: DEC-97, DEC-178~181, DEC-183, DEC-165·170·174, `docs/ui-redesign/PLATFORM_DESIGN_GUIDE.md` 6절.

근거 표시: **[실행]** 메인이 앱을 띄워 본 것, **[확인]** 이번에 소스·형식 선언·빌드 결과로 본 것, **[추론]** 코드로 판단했고 띄워 보지 않은 것. 줄 번호는 `b19f0f02` 기준이다.

## 1. 왜 하는가

데스크톱 앱은 포장 설정만 있고 쓸 수 없다. 첫 화면이 "찾을 수 없음"이고, 서버가 이 앱의 출처를 받지 않으며, 끄면 로그인이 풀린다. 설치해서 로그인하고 파일을 저장하는 데까지 되게 한다.

| 지금 | 근거 |
| --- | --- |
| `vite build --base=./` 뒤 `loadFile`로 열면 앱 틀은 그려지지만 첫 화면이 "찾을 수 없음 / 찾는 화면이 없어요"다. history 라우터가 파일 경로를 주소로 읽는다. `location.origin`은 `file://`이고 콘솔에 Insecure Content-Security-Policy 경고가 있다 | [실행] 포장본, 서버 연결, `main.cjs`, preload는 보지 않았다 |
| `file://` 화면의 요청은 출처가 `null`이라 서버가 거절한다. API 주소도 비어 있어 `/api`가 파일 경로로 간다 | [추론] `apiEndpoint.mjs`, `WebConfig.java` |
| 관리자 창과 PDF 창이 열리지 않는다. `https://`가 아니면 모두 막는다 | [추론] `main.cjs`의 `setWindowOpenHandler` |
| 앱이 스스로 아는 이름은 `Timeflow`가 아니라 `timebar-diary-web`이다. Electron은 `package.json`의 `productName`, 없으면 `name`을 읽는데, 포장 도구는 yml의 `productName`을 거기에 옮기지 않는다. 자료 폴더와 키체인 항목이 이 이름을 쓴다 | [확인] Electron 41.10.7 내장 코드, `app-builder-lib/out/fileTransformer.js` |

## 2. 목표와 비목표

목표

1. 포장한 앱을 열면 오늘 화면이 나오고, 어느 주소에서 새로 고쳐도 화면이 나온다.
2. 만들 때 정한 서버(기본 `http://localhost:8080`)에 로그인하고, 껐다 켜도 로그인이 유지된다(DEC-179·181·183).
3. 관리자 창과 PDF 인쇄 창이 열리고, 그 밖의 새 창과 이동은 막힌다.
4. 파일은 고른 위치에 저장하고, 취소했으면 저장했다고 말하지 않는다(DEC-180의 첫 번째).
5. 설치한 앱의 이름은 Timebar Diary다(DEC-178).

비목표: 폴더 연결·폴더에서 첨부·txt·md 고치기(3차), 자동 업데이트, 앱 메뉴와 단축키, 창 위치 기억, 창 배경색 맞춤, 화면 공유, 오프라인 글꼴, 앱 안에서 서버 주소 바꾸기.

실패 조건

- 웹과 휴대폰 앱의 로그인·내려받기·PDF가 전과 달라진다.
- 토큰이 암호화 없이 디스크에 남는다(`sessionStorage` 포함). 로그아웃한 뒤 다시 켰을 때 로그인돼 있다.
- 서버 CORS에 `null`이나 와일드카드가 들어간다.
- 앱이 연 창이 앱 밖의 주소로 바뀌거나, 앱 화면이 아닌 곳에서 로그인 값을 읽는다.
- 저장을 취소했는데 저장했다고 하거나 쓰던 내용을 지운다.

## 3. 방법

새 의존성은 없다. Electron과 브라우저 기능만 쓴다.

### 3-1. 앱의 주소와 빌드

**출처는 `timebar://app`이다.** `standard`·`secure`·`supportFetchAPI`로 등록하고 `protocol.handle`이 `dist`의 파일을 준다. 휴대폰 앱의 `capacitor://localhost`와 같은 방식이다.

| 요청 | 답 |
| --- | --- |
| 호스트가 `app`이 아님 | 404 |
| `dist` 안에 있는 파일 | 그 파일 |
| `/assets/`인데 파일이 없음 | 404. HTML을 스크립트로 읽어 빈 화면이 되는 일을 막는다. 배포 Nginx와 같은 규칙이다 |
| 그 밖 | `index.html` |

경로는 **디코딩한 뒤** `dist` 안인지 검사한다. `..%2f`는 URL 해석기가 정리하지 않고, 디코딩하면 `dist` 밖을 가리킨다([확인] Node로 돌려 봄).

- **라우터:** `router/index.js`는 고치지 않는다. 출처가 생기면 history 모드가 그대로 맞고, 해시로 바꿀 이유가 없다.
- **base:** PR #64는 `base`를 `/`로 바꿔 `/auth/login`을 새로 고쳐도 자산을 `/assets/`에서 찾게 했고, 데스크톱만 `file://` 때문에 `--base=./`로 남겼다. 이제 `file://`이 아니므로 이 예외를 없앤다. 남겨 두면 같은 빈 화면이 난다.
- **빌드:** `desktop:build`는 `vite build --mode desktop && electron-builder`가 된다. `vite.config.js`가 `desktop`일 때만 다음 셋을 한다.
  1. `VITE_API_BASE_URL`이 비었으면 `http://localhost:8080`으로 둔다. `.env.desktop` 파일은 `.gitignore`의 `.env.*`에 걸려 쓰지 않는다.
  2. `https://`나 이 컴퓨터(`localhost`, `127.0.0.1`)가 아닌 `http://` 주소면 빌드를 멈춘다. 토큰이 암호화 없이 나간다.
  3. `index.html`에 CSP를 넣는다. 요청은 만들 때 정한 서버로만 나간다.

```text
default-src 'self'; script-src 'self'; connect-src 'self' <서버 출처>;
style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; font-src 'self' https://cdn.jsdelivr.net;
img-src 'self' data: blob:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'
```

jsdelivr는 `styles.css` 첫 줄의 글꼴이고, `'unsafe-inline'`은 화면의 `style` 속성과 인쇄 문서의 `<style>`에 필요하다. 1번과 3번의 방식은 저장소 밖에서 빌드해 봤다. 주소와 메타 태그가 들어가고 자산 주소는 `/assets/`다([확인]).

**서버:** `application.yml`과 `application-chat-local.yml`의 `allowed-origins`에 `timebar://app`을 더한다. `WebConfig.java`는 목록을 읽기만 해 고칠 것이 없다.

### 3-2. 로그인 유지

**`sessionStorage`는 쓰지 않는다.** Chromium은 이것도 앱 자료 폴더의 `Session Storage`에 파일로 남긴다. 이 Mac의 앱 자료 폴더에도 그런 폴더가 여럿 있다([확인] 개수만 셌고 내용은 보지 않았다). Android와 같은 이유로 토큰을 두지 않는다.

**주 프로세스가 로그인 값 하나를 갖고, 주 창만 쓴다.**

| 일 | 동작 |
| --- | --- |
| 앱 켜기 | 창을 만들기 **전에** 파일을 풀어 메모리에 둔다. 키체인이 허락을 묻는 동안 화면의 3초 제한에 걸리지 않는다 |
| 화면이 읽기 | 메모리 값을 준다. 주 창과 관리자 창이 같은 값을 받고, 새로 고쳐도 같다 |
| 로그인, 토큰 갱신, 비밀번호 변경 | 주 창이 보낸 값을 암호화해 임시 파일에 쓴 뒤 이름을 바꾼다. 쓰다 꺼져도 반쪽 파일이 남지 않는다 |
| 로그아웃, 로그인 만료 | `refreshToken`이 없는 값은 "지우기"다. 메모리와 파일을 함께 지운다 |
| 관리자 창의 쓰기 | 무시한다 |
| 파일을 풀지 못함 | 로그인 전으로 연다. 파일은 두고, 다음 로그인이 덮는다 |

- **토큰 회전:** 지금 있는 `BroadcastChannel`을 그대로 쓴다. 관리자 창이 갱신하면 새 토큰을 알리고, 주 창이 받아 저장한다. 늦게 뜬 창이 옛 토큰을 들고 있어도 이미 있는 "묻기"로 받는다. 관리자 창은 자기를 연 주 창이 닫히면 함께 닫히므로([확인] Electron 내장 코드) 저장할 창은 늘 있다.
- **두 창이 다 쓰게 하지 않은 까닭:** 관리자 창에서 따로 로그인하거나 만료되면 주 창의 로그인을 덮거나 지운다.
- **앱은 하나만 켜진다**(`requestSingleInstanceLock`). 두 번 켜면 서로 알릴 길이 없어 한쪽의 갱신이 다른 쪽 로그인을 끊는다. 두 번째 실행은 이미 열린 창을 앞으로 가져온다.
- **암호화를 쓸 수 없으면**(Linux의 `basic_text` 포함) 메모리에만 두고 남은 파일을 지운다. 앱을 끄면 로그인이 풀린다. 평문으로 대신하지 않는다.
- **`session.js`:** `inApp`은 켜지 않는다. `onDesktop`(`timeflowDesktop`이 있는가)을 따로 두고, 저장·복원·삭제를 가르는 여섯 곳만 `inApp || onDesktop`으로 바꾼다. 화면이 안내에 쓸 `keepsLogin`도 내보낸다.
- **`appSession.js`:** 데스크톱이면 앞에서 갈라져 다리로 보낸다. 휴대폰의 설치 표시(`localStorage`)는 쓰지 않는다. 표시가 잠깐 없는 사이에 뜬 창이 로그인을 지울 수 있다. 값은 JSON 글자로 보낸다. `renameSession`이 넘기는 반응형 배열은 IPC로 복사되지 않는다.

토큰은 웹처럼 화면의 메모리에 있다. 화면에서 악성 코드가 실행되면 막지 못한다. 그래서 CSP를 함께 넣는다.

### 3-3. 창과 IPC

| 새 창 주소 | 처리 |
| --- | --- |
| 빈 주소(`about:blank`) | 연다(PDF 인쇄 창). preload를 빼고, 이동과 새 창을 모두 막는다 |
| `timebar://app/admin`과 그 아래 | 연다. 주 창과 같은 크기·보안 설정·preload·규칙을 준다 |
| `https:`, `http:` | 기본 브라우저로 보낸다 |
| 그 밖 | 막는다 |

- `http:`를 더하는 까닭: `isWebUrl`은 `http` 링크를 받아 보여 주는데, 지금은 눌러도 아무 일이 없다.
- 모든 앱 창에서 `will-navigate`는 `timebar://app/` 안만 허용한다. 창에 파일을 떨어뜨려 화면이 바뀌는 일도 막힌다.
- 창 규칙은 함수 하나로 묶어 주 창과 관리자 창에 똑같이 건다. 이탈 확인(`will-prevent-unload`)도 여기 들어가, 관리자 창이 말없이 닫히지 않는 일을 막는다.
- 로그인 IPC 처리기는 `ipcMain`이 아니라 그 창의 `webContents.ipc`에 둔다. PDF 창에는 처리기가 없다. 처리기는 `senderFrame`의 주소가 앱 주소인지도 본다. 값이 `null`이면 거절한다.
- 개발 실행(`desktop:dev`)은 앱 주소만 `http://localhost:5173`으로 바뀌고 규칙은 같다. 이름과 자료 폴더를 `Timebar Diary Dev`로 나눈다. 나누지 않으면 설치한 앱과 함께 켤 수 없고, 다른 서버에 붙다가 설치한 앱의 로그인을 지운다.
- 권한 처리기는 두지 않는다. 앱 화면만 열리므로 Electron 기본값으로 충분하다.

### 3-4. 파일 저장

**고른 위치에 저장하는 것은 Electron 기본 동작으로 될 것이다.** 저장 경로를 정하지 않으면 보통 저장 창을 띄운다고 형식 선언에 적혀 있다(`electron.d.ts`의 `setSavePath`, [추론]).

**모자란 것은 결과다.** `saveBlob`은 링크를 누르자마자 `downloaded`를 돌려준다. 저장 창에서 취소해도 "저장했어요"가 나오고, 업무 히스토리는 기록을 남기고 쓰던 내용을 닫는다. 그래서 결과만 돌려받는다.

1. 주 프로세스가 `will-download`의 `done`을 기다려, 내려받은 `blob:` 주소와 결과를 그 창에 알린다.
2. `saveBlob`은 링크를 누르기 전에 그 주소의 결과를 기다리기 시작한다. 웹과 휴대폰의 길은 바뀌지 않는다.
3. 데스크톱에서는 `blob:` 주소를 1초 뒤가 아니라 결과가 온 뒤에 해제한다.

| 결과 | `saveBlob` | 문구 |
| --- | --- | --- |
| `completed` | `downloaded` | 화면이 쓰던 문구 그대로 |
| `cancelled` | `cancelled` | `저장하지 않았어요.`(새 문구. 지금 것은 "공유 창을 닫아서…"다) |
| `interrupted` | 실패로 던짐 | `파일을 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.` |

파일 내용을 IPC로 넘겨 직접 쓰는 방법은 고르지 않았다. 녹화본처럼 큰 파일을 통째로 복사하게 된다.

**PDF**는 웹과 같은 인쇄 창을 쓴다. `docExport.js`는 고칠 것이 없다.

### 3-5. 이름과 포장

- `productName`은 `package.json`에 `Timebar Diary`로 두고 `electron-builder.yml`에서는 지운다. 포장 도구도 `package.json`의 값을 읽으므로([확인]) 한 곳이면 된다. `appId: kr.timeflow.desktop`은 그대로 둔다.
- `files`에서 `node_modules`를 뺀다. 화면은 Vite가 묶고 주 프로세스는 Electron과 Node 기본 기능만 쓴다. 지금은 쓰지 않는 패키지 126개, 약 42MB가 함께 들어간다([확인] 잠금 파일로 셈, 포장본에서는 보지 않음).
- macOS는 `identity: '-'`, `hardenedRuntime: false`로 임시 서명한다. 이 Mac에 서명 인증서가 없고, 인증서가 없으면 포장 도구는 서명을 건너뛴다([확인]). 8절 1번의 답에 따라 바뀐다.

**첫 배포 뒤에는 바꾸기 어려운 것:** 출처 `timebar://app`(바꾸면 화면 설정과 보내지 않은 기록을 잃는다), 앱 이름(자료 폴더와 키체인 항목), `appId`.

## 4. 관리자 2단계 인증(B)과 합칠 때

관리자의 로그인 응답은 토큰 없이 `{twoFactor, challenge}`만 온다. 지킬 것은 하나다. **코드를 확인하기 전에는 `save()`를 부르지 않는다.** 불렀더라도 주 프로세스는 `refreshToken`이 없는 값을 저장하지 않는다. 다만 "지우기"로 읽어 앞 로그인이 지워진다.

합친 뒤 확인: 코드 입력 단계에서 앱을 껐다 켜면 로그인 전이다. 코드를 확인한 뒤 껐다 켜면 관리자로 로그인돼 있다.

## 5. 작업 순서

작업마다 실패하는 시험을 먼저 쓴다. 앞 작업이 끝나야 다음 작업을 앱에서 확인할 수 있다.

| # | 작업 | 파일 | 시험 |
| --- | --- | --- | --- |
| 1 | 앱 주소, 빌드, CORS | `electron/main.cjs`, `vite.config.js`, `package.json`, `.env.example`, `application.yml`, `application-chat-local.yml` | `web-build-base`(데스크톱의 `./` 기대를 바꿈), 경로 규칙과 `dist` 밖 접근, 주소 기본값과 `http` 거절, `WebConfigTest` |
| 2 | 창 규칙, 앱 하나만 켜기, 개발 실행 분리 | `electron/main.cjs` | `canvas-account`의 가짜 Electron에 새 기능을 더함, 새 창 표의 네 줄, 이동 막기 |
| 3 | 로그인 유지 | `electron/login.cjs`(새 파일), `preload.cjs`, `main.cjs`, `appSession.js`, `session.js` | 가짜 `safeStorage`로 3-2 표의 줄마다 하나, 암호화 불가, 관리자 창의 쓰기 무시. `session-app`·`session-shared-tokens`는 고치지 않고 통과 |
| 4 | 저장 결과 | `main.cjs`, `preload.cjs`, `saveBlob.mjs`, 번역 사전 한 줄 | `save-blob`에 완료·취소·실패, 웹은 전과 같음 |
| 5 | 이름과 포장 | `package.json`, `electron-builder.yml` | `app-display-name`의 `Timeflow` 기대를 바꿈 |

## 6. 메인이 앱에서 확인할 것

아직 아무도 보지 않은 것이다. 1~3이 틀리면 설계를 고쳐야 하므로 작업 1 직후에 먼저 본다. `npx electron-builder --dir`로 만든 앱이면 된다.

1. 첫 화면이 오늘이고, `/auth/login`과 `/settings/security`에서 새로 고쳐도 화면이 나온다. 검색의 worker와 글꼴이 CSP에 막히지 않는다.
2. 서버가 받은 `Origin`이 `timebar://app`이고 로그인이 된다.
3. `http://localhost:8080` 요청에 Chromium의 로컬 네트워크 권한 검사가 붙지 않는다(붙을 수 있다는 것은 추측이다).
4. 껐다 켜면 로그인돼 있고, 로그아웃하고 껐다 켜면 로그인 전이다. 자료 폴더의 파일에 토큰 원문이 없다.
5. 관리자 창이 로그인된 채 열린다. 어느 창에서 갱신해도 둘 다 유지되고, 로그아웃하면 관리자 창이 닫힌다.
6. 저장 창이 뜨고 이름이 채워져 있다. 5초 넘게 열어 뒀다 저장해도 파일이 온전하다. 취소하면 `done`이 오고 "저장하지 않았어요."가 나온다. `done`이 오지 않으면 단추가 계속 기다리므로 방법을 바꿔야 한다.
7. PDF 창이 열리고 인쇄 창이 한 번만 뜬다(코드는 `onload`와 0.4초 뒤에 각각 부른다). 그 창에 `timeflowDesktop`이 없다.
8. 앱을 두 번 켜면 이미 열린 창이 앞으로 온다. `desktop:dev`와 함께 켤 수 있다.
9. 포장본의 이름이 Timebar Diary이고 `node_modules`가 들어 있지 않다.
10. 합친 뒤: 다이어리·설정에 쓰던 내용이 있으면 창을 닫을 때 묻는다(E의 `beforeunload`).

## 7. 맡지 않은 곳에 필요한 것

| 곳 | 필요한 것 | 안 하면 |
| --- | --- | --- |
| `infra/deploy/compose.yml:48` | `APP_CORS_ALLOWED_ORIGINS`에 `timebar://app`을 더한다. 지금은 웹 주소 하나뿐이라 휴대폰 앱의 두 출처도 없다 | 배포 서버에 로그인할 수 없다 |
| `SignupView.vue:92-93` | `inApp`이면 약관을 창 안에서 여는 분기에 `onDesktop`을 더한다 | 데스크톱에서 약관 링크를 눌러도 아무 일이 없다 |
| `LoginView.vue:70` | `inApp` 대신 `keepsLogin`으로 가른다. 데스크톱인데 유지하지 못하면 "앱을 닫으면 다시 로그인해야 해요." | "이 탭을 사용하는 동안"이라고 틀리게 안내한다 |
| `PortfolioLinkPanel.vue:32` | 공개 링크를 지금 주소로 만든다. 데스크톱은 `timebar://app/p/…`, 휴대폰은 `capacitor://localhost/p/…`가 된다([추론]) | 받은 사람이 열 수 없다(8절 3번) |
| `BUILD_GUIDE.md`, `docs/development/environments.md`, `docs/handbook/source/01`~`03`, `PROJECT_CONTEXT.md` | 데스크톱 빌드 명령, 서버 주소 정하기, 서명 상태 | 문서가 `loadFile`과 "주소를 따로 준비"로 남는다 |
| `DESIGN.md`(7장, 9장), `PLATFORM_DESIGN_GUIDE.md` 6절 | 이름 유지(DEC-97)를 DEC-178로, 새 창 규칙과 첫 화면을 사실대로 | 문서와 앱이 다르다 |
| backlog | 화면 공유: Electron은 화면 고르기를 앱이 만들어야 해서 "공유를 시작하지 못했어요."가 나온다([추론]) | - |

배포 Nginx는 `/api/admin`을 404로 막는다(DEC-36). 공개 주소로 만든 앱에서는 관리자 창이 열려도 쓸 수 없다. 웹과 같으며, 관리자용은 내부 주소로 만들어야 한다.

## 8. 사용자가 정할 것

DEC-171~184에 없는 것이다.

| # | 물음 | 권장 | 틀리면 드는 것 |
| --- | --- | --- | --- |
| 1 | 이번 설치 파일을 누가 쓰는가 | **이 Mac에서만 쓴다.** 임시 서명으로 만들고, 남에게 주기 전에 Apple 개발자 인증서로 서명·공증한다 | 임시 서명한 파일을 받은 다른 Mac은 실행을 막을 수 있다. 앱을 새로 만들 때마다 키체인이 허락을 다시 물을 수 있고, 거절하면 로그인이 유지되지 않는다. 인증서는 유료이고 설정 몇 줄이 바뀐다 |
| 2 | 어느 운영체제까지 된다고 하는가 | **macOS(Apple 칩)만.** Windows·Linux 설정은 남기되 확인하지 않았다고 적는다 | Windows에서 바로 써야 한다면 확인할 PC가 필요하다. 확인 없이 주면 로그인 유지, 저장 창, 인쇄가 어긋나도 모른다 |
| 3 | 앱에서 복사한 공개 포트폴리오 링크를 이번에 고치는가 | **이번에는 등록만 한다.** 휴대폰 앱도 같아서, 웹 주소를 정해 함께 고친다 | 고칠 때까지 앱에서 복사한 링크는 받은 사람이 열 수 없다. 웹에서 복사하면 된다 |

## 9. 알고 두는 한계

- 새 토큰을 받고 쓰기 전에 앱이 죽으면 다시 로그인해야 할 수 있다. 휴대폰 앱과 같다.
- 관리자 창에서 로그아웃하면 주 창이 알림을 받을 때(길어도 몇 초) 저장된 로그인이 지워진다. 그사이 앱이 강제로 꺼지면 남는다.
- 주 창을 닫으면 관리자 창은 묻지 않고 닫힌다. 관리자 창 안에서 사용자 화면으로 옮겨 쓰던 내용이 있으면 잃는다.
- 로그인 실패를 기기별로 세는 쿠키(DEC-161)는 출처가 달라 저장되지 않는다. 휴대폰 앱과 같다([추론]).
- 연결이 없으면 글꼴이 시스템 글꼴로 보인다.
