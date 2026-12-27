# 모바일 개발

## 현재 구성

Vue 3 + Vite 6 SPA를 Capacitor 8로 감쌌습니다. 프런트엔드는 `frontend/`에 있고, `frontend/dist`가 WebView 리소스입니다. 앱 ID는 `kr.timeflow.app`, 표시 이름은 Timebar Diary입니다. 기존 npm 및 `frontend/package-lock.json`을 사용합니다. 현재 설치 해석 버전은 `@capacitor/core`·`cli`·`android`·`ios`가 8.7.2이며, package.json 범위는 `^8.7.2`입니다. Capacitor 9는 Node 24 이상이 필요해 Node 22를 쓰는 이 저장소에서는 8을 씁니다. 플러그인은 버전이 저마다 다릅니다(아래 '앱의 시스템 동작'의 표).

## 요구 환경

- Node.js 22.12 이상, npm 10 이상 (`frontend/package.json`)
- Java 21: Android 빌드용입니다. Capacitor 8이 Java 21로 컴파일하므로 17에서는 `invalid source release: 21`로 실패합니다. 백엔드는 Java 17을 쓰므로 Android 명령에만 `JAVA_HOME`을 지정합니다.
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

`mobile:sync`는 웹 빌드 후 Capacitor 리소스를 동기화합니다. `mobile:ios`는 동기화 뒤 `scripts/run-ios.sh`가 `xcodebuild`로 Debug 빌드를 만들어 켜져 있는 iPhone 시뮬레이터(없으면 목록의 마지막 iPhone)에 설치·실행합니다. 특정 기기는 `npm run mobile:ios -- <UDID>`로 고릅니다. Xcode 27에는 `Simulator.app`이 없어 `cap run ios`를 쓰지 않습니다. `mobile:android`는 동기화 뒤 `scripts/run-android.mjs`가 켜져 있는 에뮬레이터를 골라 `adb reverse`를 걸고 debug 앱을 설치·실행합니다. 에뮬레이터가 둘 이상이거나 실제 기기에 설치하려면 `npm run mobile:android -- <serial>`로 지정합니다. 에뮬레이터를 켜 주지는 않습니다. 켜져 있는 에뮬레이터가 없으면 바로 끝나며, 이번에 adb 서버를 띄웠거나 에뮬레이터가 `offline`이면 몇 초 다시 봅니다. Simulator/Emulator와 SDK가 준비되지 않으면 실행되지 않습니다. 네이티브 IDE에서 열려면 open 명령을 사용합니다.

iOS 시뮬레이터 앱에서 로그인까지 확인하려면 격리 DB와 `chat-local` 백엔드를 띄운 뒤 API 주소를 넣어 빌드합니다. `chat-local` 프로파일은 앱 출처 `capacitor://localhost`를 허용합니다.

```sh
docker compose -f infra/chat/compose.yml up -d --wait            # 루트
./gradlew bootRun --args="--spring.profiles.active=chat-local"    # backend
VITE_API_BASE_URL=http://localhost:8080 npm run mobile:ios        # frontend
```

Android를 처음 준비할 때(macOS 예, Android SDK command-line tools가 `cmdline-tools/latest`에 있어야 합니다):

```sh
brew install openjdk@21
export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home
export ANDROID_HOME="$HOME/Library/Android/sdk"
"$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" "platform-tools" "emulator" "platforms;android-36" "system-images;android-36;google_apis;arm64-v8a"
"$ANDROID_HOME/cmdline-tools/latest/bin/avdmanager" create avd -n timebar-galaxy -k "system-images;android-36;google_apis;arm64-v8a"
```

`mobile:sync`가 iOS도 함께 동기화하므로 macOS에서는 Android만 볼 때도 CocoaPods가 필요합니다. 시험한 갤럭시 크기(1080×2340, 480dpi)는 `~/.android/avd/timebar-galaxy.avd/config.ini`의 `hw.lcd.width`, `hw.lcd.height`, `hw.lcd.density`로 맞춥니다. 화면 키보드와 탐색 줄이 보이도록 `hw.keyboard=no`, `hw.mainKeys=no`도 확인합니다.

Android 에뮬레이터에서도 백엔드는 같습니다. `chat-local` 프로파일은 앱 출처 `https://localhost`도 허용합니다. 아래 경로는 Homebrew와 Android Studio의 기본 위치이므로 설치한 곳에 맞게 바꿉니다.

```sh
export ANDROID_HOME="$HOME/Library/Android/sdk"
export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home
"$ANDROID_HOME/emulator/emulator" -avd timebar-galaxy &            # 에뮬레이터 켜기
"$ANDROID_HOME/platform-tools/adb" -e wait-for-device shell 'while [ "$(getprop sys.boot_completed)" != 1 ]; do sleep 1; done'  # 부팅 기다리기
VITE_API_BASE_URL=http://localhost:8080 npm run mobile:android    # frontend
"$ANDROID_HOME/platform-tools/adb" -e reverse tcp:8080 tcp:8080   # 연결만 다시 걸 때
```

## API 연결

브라우저 개발 서버는 `/api`를 `DEV_API_TARGET`로 프록시하며 기본은 `http://127.0.0.1:8080`입니다. 이 프록시는 Vite 개발 서버 전용입니다. `VITE_API_BASE_URL`은 브라우저가 직접 부를 API 주소이며 빌드 결과에서 공개되므로 비밀값을 넣지 않습니다. 정적 Capacitor 번들에는 Vite 프록시가 없으므로 API 서버의 접근 가능한 주소와 CORS 설정이 필요합니다. Android 앱의 화면은 `https://localhost`에서 열리므로 `http://10.0.2.2:8080`은 평문을 허용해도 섞인 콘텐츠로 막힙니다. 대신 `adb reverse`로 에뮬레이터의 `localhost:8080`을 개발 PC에 잇고 `http://localhost:8080`을 부릅니다. 이 연결은 에뮬레이터나 adb 서버가 다시 뜨면 사라집니다. 평문은 debug 빌드의 `localhost`에만 허용되고(`android/app/src/debug/`) release에는 들어가지 않습니다. iOS Simulator도 Mac의 LAN/loopback 접근과 서버 바인딩을 실제로 확인해야 합니다. 운영 설정, ATS, Android cleartext 정책을 넓게 완화하지 않습니다.

### 공개 포트폴리오 링크

앱 화면의 주소(`capacitor://localhost`, `https://localhost`, `timebar://app`)는 앱 밖에서 열리지 않습니다. 앱에서 공개 링크를 만들고 복사하려면 공개 웹의 주소를 `VITE_PUBLIC_WEB_URL`로 넣어 빌드합니다(`mobile:sync`·`mobile:ios`·`mobile:android`·`desktop:build`). 이 값이 비었거나 쿼리(`?`) 없는 http(s) 주소가 아니면 앱은 링크 만들기를 막고 웹에서 만들라고 알립니다. 웹 빌드는 이 값을 쓰지 않습니다.

```sh
VITE_PUBLIC_WEB_URL=https://example.com npm run mobile:sync        # frontend
```

공개 웹이 `VITE_ROUTER_MODE=hash`(GitLab Pages용 `build:pages`는 늘 이 값입니다)면 `"https://example.com/app/#"`처럼 `#`까지 적습니다. `.env` 파일에서는 따옴표가 없으면 `#` 뒤가 주석으로 잘립니다. 주소가 실제 공개 웹과 맞는지는 빌드가 확인하지 않으므로, 배포 전에 만든 링크를 다른 기기에서 열어 봅니다.

## 모바일 UI와 기능

`frontend/index.html`에는 `viewport-fit=cover`와 `interactive-widget=resizes-content`가 이미 있습니다. `frontend/src/shell/viewport.js`가 뷰포트 높이를 관리합니다. 레이아웃, 키보드, safe area, 회전, 시스템 뒤로 가기는 실제 기기 크기에서 확인해야 합니다. 앱에서 이것들을 맡는 코드와 네이티브 플러그인은 아래 '앱의 시스템 동작'에 있습니다. Maestro 흐름은 아직 저장소에 없습니다. 앱의 실제 주요 사용자 흐름을 확인한 뒤 `.maestro/flows`에 시나리오를 작성하고, 인증 비밀정보는 저장하지 마세요.

## 앱의 로그인 유지

앱에서만 로그인 토큰을 `@aparajita/capacitor-secure-storage`로 iOS 키체인·Android 키스토어에 둡니다(`frontend/src/features/auth/appSession.js`). 웹은 전처럼 `sessionStorage`를 씁니다.

- 로그아웃하거나 서버가 갱신을 거절하면(비밀번호 변경, 모든 기기에서 로그아웃, 14일 만료) 지웁니다. 연결이 끊긴 것만으로는 지우지 않습니다.
- iOS 키체인은 앱을 지워도 남으므로, 다시 깐 뒤 첫 실행에서 지웁니다. 표시는 `localStorage`의 `timeflow.app.installed.v1`입니다.
- Android는 백업과 기기 사이 옮기기를 껐습니다(`allowBackup="false"`, `data_extraction_rules.xml`).
- 토큰이 네이티브 로그에 남지 않게 `capacitor.config.ts`의 `loggingBehavior`를 `none`으로 두었습니다. 그래서 Xcode와 logcat에는 `console.log`가 나오지 않습니다. 웹 로그는 Safari 웹 검사기나 `chrome://inspect`로 봅니다.
- `ios/App/Podfile`의 `post_install`은 플러그인 pod의 최소 버전을 맞추는 데 필요하므로 지우지 않습니다.

## 앱의 시스템 동작

아래는 모두 앱에서만 돕니다. 웹은 플러그인 코드를 내려받지 않고 전처럼 동작합니다(결정은 설계 12의 DEC-171~173, 결과는 07 RUN-339).

| 동작 | 하는 일 | 코드 |
| --- | --- | --- |
| 뒤로 가기(Android) | 열린 창이나 메뉴 닫기 → 앞 화면 → 탭의 첫 화면 → 오늘 → 앱 내려두기. 한 번에 하나만 합니다. 키보드가 열려 있으면 Android가 키보드부터 닫습니다. 작성 중인 창, 업무일지, 다이어리는 버릴지 묻습니다(다이어리의 예외는 backlog IMP-075 (1)). iOS에는 시스템 뒤로 가기가 없습니다 | `src/shell/backButton.js`, `@capacitor/app` |
| 키보드 | 웹뷰가 키보드만큼 줄고 하단 탭이 숨고, 고른 칸이 보이는 자리로 옮겨집니다. Android 15부터는 `MainActivity`가 시스템 줄과 키보드의 여백을 함께 넣고, 14까지는 `adjustResize`가 줄입니다. 둘을 함께 쓰면 두 번 줄어드므로 버전 조건을 지우지 않습니다 | `src/shell/nativeShell.js`, `MainActivity.java`, `@capacitor/keyboard` |
| 상태 표시줄 | 웹뷰가 시스템 줄 안쪽에 놓이고, 표시줄의 바탕과 글자색이 시스템 모드가 아니라 앱 테마를 따릅니다. Android 15부터는 표시줄 자리에 창 배경이 보여 `WindowBackground` 플러그인으로 칠합니다 | `src/shell/nativeShell.js`, `MainActivity.java`, `AppDelegate.swift`, `@capacitor/status-bar` |
| 파일 저장 | 캐시 폴더 `exports/`에 파일을 만들고 운영체제 공유 창을 엽니다. 웹뷰가 `a[download]`를 무시하기 때문입니다. 새 저장 자리는 `saveBlob`을 부르고 결과를 `savedText`로 말합니다. Android는 저장했는지를 알려 주지 않아 "저장했어요"라고 하지 않습니다 | `src/features/attachments/saveBlob.mjs`, `@capacitor/filesystem`, `@capacitor/share` |
| PDF | Android는 시스템 인쇄 화면을 엽니다(거기에서 `PDF로 저장`). iOS는 A4 PDF 파일을 만들어 공유 창을 엽니다. 앱 안의 작은 플러그인 `PdfExport`가 맡고, 문서를 그리는 웹뷰는 JavaScript와 네트워크를 끕니다 | `src/store/docExport.js`, `PdfExportPlugin.java`, `PdfExportPlugin.swift` |
| 임시 파일 | `exports/`는 다음 저장 전, 앱을 켤 때, 계정이 바뀔 때(로그아웃, 만료, 탈퇴) 지웁니다. 저장에 실패하면 두 플랫폼 모두 바로 지우고, iOS에서는 공유 창을 닫았을 때도 바로 지웁니다. 받는 앱이 파일을 아직 열지 않았는데 로그아웃하면 그 앱은 읽지 못합니다 | `src/features/attachments/saveBlob.mjs`, `src/main.js` |
| 화면 방향 | 휴대폰(짧은 변 600dp 미만)은 세로로 고정하고 태블릿은 회전합니다(DESIGN.md D14) | `MainActivity.java`, `Info.plist` |

플러그인과 라이선스(2026-12-27 `package-lock.json`, Gradle 의존성 목록, 각 패키지와 저장소의 LICENSE에서 확인):

| 패키지 | 버전 | 라이선스 |
| --- | --- | --- |
| `@capacitor/app` / `keyboard` / `status-bar` | 8.1.3 / 8.0.7 / 8.0.5 | MIT |
| `@capacitor/filesystem` / `share` | 8.1.7 / 8.0.4 | MIT |
| 함께 들어오는 것 | `@capacitor/synapse` 1.0.4, IONFilesystemLib 2.0.1(iOS), ionfilesystem-android 2.0.0, kotlinx-coroutines-core 1.10.2(Android) | ISC, MIT, MIT, Apache-2.0 |

고친 네이티브 파일. 다른 작업이 이 파일을 다시 만들거나 덮으면 위 동작이 사라집니다.

- Android(`frontend/android/`): `app/src/main/AndroidManifest.xml`(`adjustResize`), `MainActivity.java`, `PdfExportPlugin.java`(새 파일), `res/values/styles.xml`, `res/values/colors.xml`·`res/values-night/colors.xml`(새 파일, 창 배경색), `app/capacitor.build.gradle`·`capacitor.settings.gradle`(`cap sync`가 만듭니다)
- iOS(`frontend/ios/App/`): `App/Info.plist`(방향, 사진 저장 안내 문구), `App/AppDelegate.swift`, `App/PdfExportPlugin.swift`(새 파일, 플러그인을 등록하는 `MainViewController`도 여기 있습니다), `App/PrivacyInfo.xcprivacy`(새 파일), `App/Base.lproj/Main.storyboard`, `App.xcodeproj/project.pbxproj`, `Podfile`, `Podfile.lock`
- 공통: `frontend/capacitor.config.ts`의 `SystemBars: { disabled: true }`. Capacitor 8에 새로 들어온 플러그인인데, 화면을 돌리거나 접을 때 표시줄 색을 시스템 테마로 되돌려 앱 테마와 어긋나므로 끕니다. Capacitor 7의 `adjustMarginsForEdgeToEdge`는 8에서 없어져 같은 계산을 `MainActivity`에 옮겼습니다

평문 허용과 서명 설정은 바꾸지 않았습니다. iOS 개인정보 매니페스트 `ios/App/App/PrivacyInfo.xcprivacy`는 App 대상의 리소스입니다. `@capacitor/filesystem`의 안내대로 파일 시각 API 사유(`NSPrivacyAccessedAPICategoryFileTimestamp`, `C617.1`)를 적었고, 2026-12-27에 수집하는 정보 9종류와 추적하지 않는다는 값을 더했습니다. 빌드한 `.app`에 들어가는지와 App Store 제출은 확인하지 않았습니다. 수집하는 정보가 바뀌면 [개인정보 항목표](docs/policy/personal-data-inventory.md)와 이 파일을 함께 고칩니다.

앱의 웹뷰 주소가 `/auth/login` 같은 하위 주소일 때 새로 읽어도 빈 화면이 되지 않게 `vite.config.js`의 `base`는 `/`입니다. 데스크톱 앱도 `timebar://app`에서 열려 같은 `base`를 씁니다([빌드 안내](BUILD_GUIDE.md)).

## 테스트 및 문제 확인

- 웹 빌드: `cd frontend && npm run build:web`
- Capacitor 동기화: `cd frontend && npx cap sync`
- iOS/Android 실행: `cd frontend && npm run mobile:ios` 또는 `npm run mobile:android`
- Maestro와 Playwright: 현재 package.json에는 테스트 실행 스크립트가 없습니다. 도구 설치와 화면 흐름 확인 후에만 명령을 추가하세요.
- iOS: `xcodebuild -version`, `xcrun simctl list devices available`
- Android: `java -version`, `adb devices -l`, `emulator -list-avds`

2026-12-20 확인 시 Node 26.13.1, npm 11.20.0, Xcode 27.3, Java 17이 있었습니다. CoreSimulatorService 연결 오류로 기기 목록을 읽지 못했고, `adb`, `emulator`, `maestro`는 PATH에서 발견되지 않았습니다. 따라서 그때는 네이티브 빌드·설치·실행을 확인하지 못했습니다. 그 뒤의 결과는 아래 플랫폼별 결과를 봅니다.

## 알려진 제한과 배포 전 작업

- Android 최소 API는 24, 대상 API는 36입니다. 2026-12-27에 Capacitor 8로 옮기며 debug와 서명하지 않은 release를 빌드했고 `lintDebug` 오류는 0건입니다. **이 버전은 에뮬레이터와 기기에서 아직 실행하지 않았습니다.** 상태 표시줄, 키보드, 뒤로 가기, 로그인 유지, 파일 저장을 다시 봅니다(backlog IMP-106).
- iOS는 Capacitor 8로 옮긴 뒤 빌드하지 않았습니다. `Podfile.lock`은 CocoaPods를 돌리지 못해 각 podspec에서 버전과 체크섬을 계산해 고쳤습니다. macOS에서 `npm run mobile:sync`를 먼저 돌리고 `Podfile.lock`이 바뀌는지 확인합니다.
- Capacitor 7에서는 Android 에뮬레이터의 debug 빌드만 실행해 봤습니다. 실제 기기와 서명한 release 앱은 확인하지 않았습니다. Maestro는 저장소 의존성이 아닙니다.
- 프로젝트 iOS 최소 버전은 15.0입니다(DEC-166). 시험한 것은 iOS 27.3뿐이고 15~26은 확인하지 않았습니다. Android는 15와 14만 봤습니다.
- `SceneDelegate`는 URL·Universal Link를 Capacitor로 넘기지 않습니다. 딥링크를 쓰기 전에 연결해야 합니다.
- 2026-12-24에 Android에서 찾은 화면 결함(PDF, 파일 저장, 뒤로 가기, 키보드, 상태 표시줄 등)은 고쳤습니다(backlog IMP-074). 남은 것은 IMP-075에 있습니다. 먼저 볼 것은 로그인이 만료된 뒤 다이어리를 잃는 경우, 저장하지 않은 설정이 뒤로 가기에 사라지는 것, 인쇄 화면이 열리는 사이의 로그아웃입니다.
- 앱 서명, 배포 인증서, 스토어 등록/심사, 운영 API 주소는 별도 결정이 필요합니다.

## 플랫폼별 결과 (2026-12-25, 화면 결함을 고친 뒤)

코드 `0cdaac89`의 debug 앱입니다. 자세한 조건은 07 RUN-339와 `docs/agent/records/2026-12-25-휴대폰-앱-화면-결함/verification.md`에 있습니다.

| 확인 | 웹(Chromium 390·1280) | iOS 시뮬레이터(iPhone 17, 27.3) | Android 에뮬레이터(15, 360×780) | Android 에뮬레이터(14) |
| --- | --- | --- | --- | --- |
| 하위 주소 새로 고침 | PASS(`ac4fe57e`) | PASS | PASS | NOT_RUN |
| 파일 저장 6곳 | PASS(`9e8beb33`, 전과 같음) | PASS | PASS(받은 앱이 끝까지 저장했는지는 REVIEW) | PASS(이미지, 경력 Word), 나머지 4곳 NOT_RUN |
| PDF 2곳 | PASS(`24660413`, 전과 같음) | PASS | PASS | PASS(경력), 업무 히스토리 NOT_RUN |
| 시스템 뒤로 가기 | N/A(브라우저 뒤로 가기는 전과 같음) | N/A | PASS | PASS(채팅과 업무일지는 NOT_RUN) |
| 키보드 6곳 | N/A | PASS | PASS | PASS |
| 상태 표시줄(앱 라이트·다크 × 시스템 라이트·다크) | N/A | PASS | PASS | PASS |
| 가입 중 약관 | PASS(`4377f1a9`, 전과 같음) | PASS | PASS | PASS |
| 문서 높이, 가로 밀림 | PASS(`93e6255b`) | PASS | PASS | PASS |
| 서명하지 않은 release 빌드 | N/A | PASS(빌드만) | PASS(빌드만, 평문 허용 없음) | N/A |
| 실제 기기, 서명한 release 앱 | N/A | NOT_RUN | NOT_RUN | NOT_RUN |

괄호 안의 커밋은 그 변경을 넣을 때 확인했고 마지막 코드로 다시 하지 않았다는 뜻입니다. PDF 2곳은 인쇄 창이 열리는 것만 마지막 코드(`0cdaac89`)로 다시 봤습니다. PDF의 내용과 가입 중 약관은 같은 변경을 브랜치에 옮기기 전 코드에서 봤습니다.

## 플랫폼별 결과 (2026-12-24, 고치기 전)

| 플랫폼 | 확인 | 결과 |
| --- | --- | --- |
| 웹 | 빌드, 프런트 자동 시험 | PASS. `npm run build:web` 종료 0, 프런트 1937/1937(main과 합친 뒤) |
| 웹 | 전체 메뉴 | NOT_RUN(이번 작업에서 다시 하지 않음). 휴대폰 화면 결함 확인은 07 RUN-335 |
| iOS 시뮬레이터 | 전체 메뉴 | NOT_RUN(이번 작업에서 다시 하지 않음). 앞선 결과는 07 RUN-334와 `timebar-ios-final-20261224.md`(저장소 밖) |
| Android 에뮬레이터 | 설치·실행, 가입·로그인·저장 | PASS. Android 15, 1080×2340, debug 앱 |
| Android 에뮬레이터 | 전체 메뉴 59개 | REVIEW. 통과 49, 확인 필요 10 |
| Android 에뮬레이터 | 뒤로 가기, 키보드, 상태 표시줄, 가로 넘침, 회전, PDF(8개) | FAIL 6, REVIEW 1(회전), PASS 1(첫 화면의 뒤로 가기). 결함은 IMP-074 |
| Android release | 병합 매니페스트의 평문 허용 | PASS. 없음. 서명하지 않은 빌드만 만들었고 설치·실행은 NOT_RUN |
| 실제 iPhone·Android 기기 | 전체 | NOT_RUN |

## 앱 로그인 유지 검증 기록 (2026-12-25)

| 확인 | 결과 | 근거 |
| --- | --- | --- |
| 웹: 새로 고침, 새 탭, 로그아웃 | PASS | 고치기 전과 같음. Chromium 1280·390 |
| 웹: 모든 기기에서 로그아웃(새 단추) | PASS | 두 브라우저로 로그인해 확인. Chromium 1280·390 |
| iOS 시뮬레이터: 껐다 켜기, 로그아웃, 모든 기기에서 로그아웃 | PASS | iPhone 17(iOS 27.3), debug 앱, `71d52d94` |
| iOS 시뮬레이터: 로그아웃 직후 강제 종료, 계정 바꾸기, 재설치, 서버 끊김 | PASS | 같은 시뮬레이터, `076cbde6`. 최종 코드로 다시 하지 않음 |
| Android 에뮬레이터: 껐다 켜기, 로그아웃, 모든 기기에서 로그아웃, 계정 바꾸기, 재설치 | PASS | Android 15, `fix/android-app-run`과 합친 debug 앱, `71d52d94` |
| 출시용 빌드 | REVIEW | 서명 없이 빌드만 확인(iOS·Android 종료 0). 설치·실행하지 않음 |
| 실제 iPhone·Android 기기 | NOT_RUN | 기기 없음 |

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
