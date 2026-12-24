# 모바일 개발

## 현재 구성

Vue 3 + Vite 6 SPA를 Capacitor 7로 감쌌습니다. 프런트엔드는 `frontend/`에 있고, `frontend/dist`가 WebView 리소스입니다. 앱 ID는 `kr.timeflow.app`, 표시 이름은 Timebar Diary입니다. 기존 npm 및 `frontend/package-lock.json`을 사용합니다. 현재 설치 해석 버전은 `@capacitor/* 7.6.9`이며, package.json 범위는 `^7.4.3`입니다.

## 요구 환경

- Node.js 22.12 이상, npm 10 이상 (`frontend/package.json`)
- Java 17 (Android Gradle 구성 기준)
- Xcode 및 iOS Simulator: 저장소에 고정한 버전 없음. 설치된 Xcode와 선택된 Simulator 런타임에서 검증해야 합니다.
- Android Studio 및 Android SDK: 저장소에 고정한 버전 없음. `ANDROID_HOME` 또는 `ANDROID_SDK_ROOT`, `adb`, `emulator`가 필요합니다.
- Maestro: 선택적 UI 자동화 도구. 아직 프로젝트 의존성이나 검증된 설치 버전은 없습니다.

## 실행 명령

`frontend/`에서 실행합니다.

```sh
npm ci
npm run dev
npm run build:web
npm run mobile:sync
npm run mobile:ios
npm run mobile:android
npm run ios:open
npm run android:open
```

`mobile:sync`는 웹 빌드 후 Capacitor 리소스를 동기화합니다. `mobile:ios`는 동기화 뒤 `scripts/run-ios.sh`가 `xcodebuild`로 Debug 빌드를 만들어 켜져 있는 iPhone 시뮬레이터(없으면 목록의 마지막 iPhone)에 설치·실행합니다. 특정 기기는 `npm run mobile:ios -- <UDID>`로 고릅니다. Xcode 27에는 `Simulator.app`이 없어 `cap run ios`를 쓰지 않습니다. `mobile:android`는 동기화 뒤 Capacitor CLI로 기본 가상 기기에 실행을 요청합니다. Simulator/Emulator와 SDK가 준비되지 않으면 실행되지 않습니다. 네이티브 IDE에서 열려면 open 명령을 사용합니다.

iOS 시뮬레이터 앱에서 로그인까지 확인하려면 격리 DB와 `chat-local` 백엔드를 띄운 뒤 API 주소를 넣어 빌드합니다. `chat-local` 프로파일은 앱 출처 `capacitor://localhost`를 허용합니다.

```sh
docker compose -f infra/chat/compose.yml up -d --wait            # 루트
./gradlew bootRun --args="--spring.profiles.active=chat-local"    # backend
VITE_API_BASE_URL=http://localhost:8080 npm run mobile:ios        # frontend
```

## API 연결

브라우저 개발 서버는 `/api`를 `DEV_API_TARGET`로 프록시하며 기본은 `http://127.0.0.1:8080`입니다. 이 프록시는 Vite 개발 서버 전용입니다. `VITE_API_BASE_URL`은 브라우저가 직접 부를 API 주소이며 빌드 결과에서 공개되므로 비밀값을 넣지 않습니다. 정적 Capacitor 번들에는 Vite 프록시가 없으므로 API 서버의 접근 가능한 주소와 CORS 설정이 필요합니다. Android Emulator에서 Mac의 개발 서버에 연결할 때는 보통 `10.0.2.2`를 사용하되, 현재 앱의 API 구성은 emulator별 자동 치환을 하지 않습니다. iOS Simulator도 Mac의 LAN/loopback 접근과 서버 바인딩을 실제로 확인해야 합니다. 운영 설정, ATS, Android cleartext 정책을 넓게 완화하지 않습니다.

## 모바일 UI와 기능

`frontend/index.html`에는 `viewport-fit=cover`와 `interactive-widget=resizes-content`가 이미 있습니다. `frontend/src/shell/viewport.js`가 뷰포트 높이를 관리합니다. 레이아웃, 키보드, safe area, 회전, 시스템 뒤로 가기는 실제 기기 크기에서 확인해야 합니다. 네이티브 플러그인과 Maestro 흐름은 아직 추가하지 않았습니다. 앱의 실제 주요 사용자 흐름을 확인한 뒤 `.maestro/flows`에 시나리오를 작성하고, 인증 비밀정보는 저장하지 마세요.

## 테스트 및 문제 확인

- 웹 빌드: `cd frontend && npm run build:web`
- Capacitor 동기화: `cd frontend && npx cap sync`
- iOS/Android 실행: `cd frontend && npm run mobile:ios` 또는 `npm run mobile:android`
- Maestro와 Playwright: 현재 package.json에는 테스트 실행 스크립트가 없습니다. 도구 설치와 화면 흐름 확인 후에만 명령을 추가하세요.
- iOS: `xcodebuild -version`, `xcrun simctl list devices available`
- Android: `java -version`, `adb devices -l`, `emulator -list-avds`

2026-12-20 확인 시 Node 26.13.1, npm 11.20.0, Xcode 27.3, Java 17이 있었습니다. CoreSimulatorService 연결 오류로 기기 목록을 읽지 못했고, `adb`, `emulator`, `maestro`는 PATH에서 발견되지 않았습니다. 따라서 네이티브 빌드·설치·실행 및 자동화 테스트는 아직 검증되지 않았습니다.

## 알려진 제한과 배포 전 작업

- Android SDK/Emulator 설치가 확인되지 않았습니다. Maestro는 저장소 의존성이 아닙니다.
- 프로젝트 iOS 최소 버전은 14.0(D13)인데 Xcode 27은 14.0 빌드를 만들지 못합니다. `run-ios.sh`는 시뮬레이터 빌드만 15.0으로 덮습니다. 출시 빌드 전에 최소 버전이나 Xcode를 정해야 합니다(IMP-069).
- `SceneDelegate`는 URL·Universal Link를 Capacitor로 넘기지 않습니다. 딥링크를 쓰기 전에 연결해야 합니다.
- iOS·Android 앱은 껐다 켜면 로그인이 풀립니다(`sessionStorage`).
- Emulator별 API 주소 및 CORS는 구성·검증이 필요합니다.
- safe area, 회전, 시스템 뒤로 가기는 전체 화면에서 확인하지 않았습니다.
- 앱 서명, 배포 인증서, 스토어 등록/심사, 운영 API 주소는 별도 결정이 필요합니다.

## 이번 작업의 검증 기록 (2026-12-20)

| 확인 | 결과 | 근거 |
| --- | --- | --- |
| 웹 빌드 | PASS | `npm run build:web` 성공. Vite가 500 kB 초과 청크 경고를 출력했습니다. |
| Node/npm 요구사항 | PASS | `npm run check:node` 성공 (Node 26.13.1, npm 11.20.0). |
| Android Capacitor 동기화 | PASS | `npx cap sync android`에서 Android assets 복사와 plugin update 완료. |
| 통합 Capacitor 동기화 | FAIL | `npx cap sync`가 CocoaPods 미설치로 iOS 단계에서 중단. |
| Android Gradle 빌드 | NOT_RUN | `bash ./gradlew assembleDebug`가 사용자 Gradle 캐시의 lock 파일 생성 권한 오류로 중단. |
| Preview 테스트 | REVIEW | 2/3 통과. 네트워크 테스트는 실행 환경의 loopback 포트 열기 `EPERM`으로 미실행. |
| Simulator/Emulator UI | NOT_RUN | CoreSimulatorService 오류, `adb`/`emulator`/Maestro PATH 부재. |

Android 빌드 재개에는 Gradle 사용자 캐시 쓰기 권한이 필요합니다. 통합 동기화와 iOS 실행에는 CocoaPods 및 정상 동작하는 CoreSimulatorService가 필요합니다.
