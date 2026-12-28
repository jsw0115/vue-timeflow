# 빌드·실행 안내

Node >=22.12.0, npm >=10, JDK 17을 준비한다. Android 앱을 빌드할 때만 JDK 21이 더 필요하며 그 명령에만 `JAVA_HOME`으로 지정한다(백엔드는 17 그대로, [모바일 개발](MOBILE_DEVELOPMENT.md)). 아래는 실제 [npm scripts](frontend/package.json), [Gradle](backend/build.gradle), [CI](.gitlab-ci.yml) 기준이다. 자세한 환경은 [도구 준비](docs/development/environments.md)와 [로컬 실행](docs/handbook/source/01-로컬-실행-가이드.md)을 따른다.

프런트엔드 폴더에서 실행한다.

```powershell
cd frontend
npm ci
npm run dev
# 웹 빌드 또는 Pages 빌드가 필요한 경우.
npm run build:web
npm run build:pages
```

백엔드 폴더의 검증·패키징 명령이다.

```powershell
cd backend
.\gradlew.bat test bootJar --console=plain
```

격리 MySQL·Redis 개발 실행은 프로젝트 루트에서 `docker compose -f infra/chat/compose.yml up -d --wait`, 별도 backend 터미널에서 `.\gradlew.bat bootRun --args="--spring.profiles.active=chat-local"`을 사용한다. 기존 DB나 운영 환경에 이 예시를 그대로 적용하지 않는다.

관리자 2단계 인증은 `ADMIN_2FA_ENABLED`(기본 true, chat-local만 false)와 `ADMIN_2FA_KEY`(32바이트 이상 무작위 값, `JWT_SECRET`과 다른 값)를 쓴다. 켜져 있는데 키가 없거나 짧으면 서버가 시작하지 않는다.
## 데스크톱 앱(Electron)

```powershell
cd frontend
# 설치 파일은 frontend/release에 생긴다.
npm run desktop:build
# 개발 실행(Vite 5173과 /api 프록시를 쓴다. 다른 Vite는 먼저 끈다).
npm run desktop:dev
```

- **서버 주소**: 만들 때 `VITE_API_BASE_URL`(환경변수 또는 `frontend/.env.local`)로 정하고 앱 안에서는 바꾸지 못한다. 비우면 `http://localhost:8080`이다. `https` 주소나 이 컴퓨터(`localhost`, `127.0.0.1`)의 `http` 주소만 받고, 그 밖이면 빌드가 멈춘다. 앱의 CSP는 API 요청(`connect-src`)을 앱 자신과 그 서버로만 허용한다(글꼴도 앱 안의 파일을 쓴다).
- **CORS**: 포장한 앱의 출처는 `timebar://app`이다. 휴대폰 앱의 출처는 `capacitor://localhost`(iOS)와 `https://localhost`(Android)다. `application.yml` 기본값, `chat-local`, `infra/deploy/compose.yml`에는 셋 다 들어 있다. `APP_CORS_ALLOWED_ORIGINS`를 직접 적은 환경(`backend/.env` 등)에는 이 값을 더한다.
- **공개 웹 주소**: 앱에서 공개 포트폴리오 링크를 만들고 복사하려면 빌드할 때 `VITE_PUBLIC_WEB_URL`(환경변수 또는 `frontend/.env.local`)에 공개 웹의 주소(예: `https://example.com`)를 넣는다. 없으면 앱은 링크 만들기를 막는다. 해시 라우터의 `#`과 따옴표는 [MOBILE_DEVELOPMENT.md의 공개 포트폴리오 링크](MOBILE_DEVELOPMENT.md#공개-포트폴리오-링크)를 따른다.
- **관리자 화면**: 데스크톱·휴대폰 앱에는 관리자 화면이 없다. 관리자 화면은 따로 빌드하는 웹(`npm run build:admin`, 결과는 `frontend/dist-admin`, 개발은 `npm run dev:admin` 5174)이며, 배포 서버에서는 SSH 터널로만 연다([운영 매뉴얼](docs/operations/runbook.md#관리자-화면-접속)).
- **웹 배포 전**: `desktop:build`는 웹과 같은 `frontend/dist`를 덮고 `infra/deploy/Dockerfile.web`은 `frontend/dist`와 `frontend/dist-admin`을 그대로 담는다. 웹 이미지를 만들기 전에 `npm run build:web`과 `npm run build:admin`을 둘 다 다시 돌린다. 관리자 빌드는 `.env.production`(`.local`)을 읽지 않으므로 두 빌드에 함께 줄 `VITE_` 값은 환경변수로 넘긴다(CI는 `VITE_API_BASE_URL`을 비우고 `VITE_DEPLOY_TARGET=linux`로 만든다).
- **지원 운영체제**: Electron 45라 macOS는 13(Ventura) 이상이 필요하다.
- **서명**: macOS는 임시 서명(ad-hoc)만 하고 공증하지 않는다. 다른 Mac은 실행을 막을 수 있고, 새로 만들 때마다 키체인이 허락을 다시 물을 수 있다. Windows 서명은 없다.
- **로그인 유지**: Electron `safeStorage`로 암호화해 앱 자료 폴더의 `login.bin`에 두고 로그아웃하면 지운다. 암호화를 쓸 수 없으면 평문으로 두지 않아 앱을 끄면 풀린다. 앱을 지워도 파일이 남으므로 지우기 전에 로그아웃한다.
- **확인한 범위**: 2026-12-26에 macOS 포장본(`npm run desktop:build`, dmg 포함, 임시 서명)에서 로그인 유지(실제 키체인)·로그아웃·저장·PDF·관리자 창·닫기 확인을 확인했다(07 RUN-341). 2026-12-29에 관리자 창을 없앤 뒤의 포장본은 NOT_RUN이다. Windows·Linux의 포장과 실행, 내려받은 dmg의 Gatekeeper는 NOT_RUN이다. 임시 서명이라 새로 빌드한 앱은 키체인 암호를 다시 물을 수 있다.

에이전트 스크립트는 Python 표준 라이브러리만 사용하며 [TEST_GUIDE.md](TEST_GUIDE.md)의 명령으로 검증한다. 도구 설치·의존성 다운로드 실패와 코드 실패를 구분하고 실행하지 않은 결과를 성공으로 기록하지 않는다.
