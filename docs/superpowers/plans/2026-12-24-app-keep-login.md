# 앱 로그인 유지 구현 계획

명세: [설계](../specs/2026-12-24-app-keep-login-design.md). 브랜치 `feat/app-keep-login`(기준 `ae356fbb`), 워크트리 `/Users/swjeong/Desktop/000. project/vue-timeflow-wt-applogin`.

## Global Constraints

- 답과 보고, 커밋 제목은 한국어로 쓴다. 커밋 제목은 `feat: …한다` / `fix: …한다` 꼴이다.
- `/Users/swjeong/Desktop/000. project/vue-timeflow` 폴더(워크트리 아님)와 다른 워크트리는 읽기만 한다. 셸은 명령마다 원래 폴더로 돌아가므로 늘 절대 경로를 쓴다.
- **웹 동작은 바뀌지 않는다.** 기존 `frontend/tests/session-*.test.mjs`를 고치지 않고 통과해야 한다.
- 토큰을 로그, 화면, 시험 출력, 문서에 남기지 않는다. `VITE_` 변수에 비밀값을 넣지 않는다.
- 새 의존성은 `@aparajita/capacitor-secure-storage` 7.1.6과, 그것이 요구하면 `@capacitor/app` 7.x뿐이다. 버전 범위는 Capacitor 7에 묶는다.
- 고치기 전에 실패하는 시험을 먼저 만들고 실패 출력을 보고서에 남긴다.
- 요청하지 않은 리팩터링과 추상화를 넣지 않는다. 앱 ID와 기존 Capacitor 프로젝트를 유지한다. ATS와 Android 평문 설정은 건드리지 않는다.
- 문서(`docs/`, `MOBILE_DEVELOPMENT.md`)는 마지막에 따로 고친다. DESIGN.md는 Task 1에서만 고친다. 푸시하지 않는다.
- 커밋 전에 프런트 전체를 한 번 돌린다: `frontend/`에서 `for i in 1 2 3 4; do node --test --test-concurrency=1 --test-shard=$i/4 tests/*.test.mjs & done; wait`

## Task 1: iOS 최소 버전을 15.0으로 올린다

1. `frontend/ios/App/Podfile`의 `platform :ios`와 `frontend/ios/App/App.xcodeproj/project.pbxproj`의 `IPHONEOS_DEPLOYMENT_TARGET` 4곳을 15.0으로 바꾼다. `pod install`(또는 `npx cap sync ios`)로 바뀐 `Podfile.lock`이 있으면 함께 커밋한다.
2. `frontend/scripts/run-ios.sh`에서 15.0 덮어쓰기와 그 `shortcut:` 주석을 지운다.
3. `DESIGN.md`: D13을 15.0으로 바꾸고 바꾼 날짜와 이유(Xcode 27의 최소값, 사용자 결정 2026-12-24)를 적는다. "iOS 14 fallbacks" 절은 대체 구현을 웹 모바일 브라우저도 쓰므로 유지한다고 바로잡고, flex `gap`의 간격 0 문제는 앱에서는 더 생기지 않는다고 고친다. 1089행 근처의 "iOS 14" 지원 행과 문서 끝의 변경 이력도 맞춘다. 다른 규칙은 건드리지 않는다.
4. 시험: `frontend/tests/ios-app-run.test.mjs`에 Podfile, 프로젝트 4곳, 실행 스크립트가 같은 최소 버전을 쓰는지 검사를 더한다. 지금 코드에서는 실패해야 한다. 기존 `ios14-compat.test.mjs`는 그대로 둔다.
5. 확인: `xcodebuild`로 시뮬레이터용 빌드가 덮어쓰기 없이 된다. 시뮬레이터를 켜거나 앱을 설치하지는 않는다(`-destination 'generic/platform=iOS Simulator'`).

## Task 2: 앱에서 토큰을 보안 저장소에 둔다

명세의 "동작" 표와 "앱을 지웠다 다시 깔 때", "백업"을 그대로 구현한다. 만드는 파일은 앱 전용 저장 모듈 하나(`frontend/src/features/auth/` 아래)와 그 시험이다. 바꾸는 파일은 `session.js`, `main.js`, `package.json`·lockfile, iOS `Podfile`·`Podfile.lock`, Android `AndroidManifest.xml`과 백업 규칙 XML, `cap sync`가 바꾸는 추적 파일이다.

1. 앱인지는 `globalThis.Capacitor?.isNativePlatform?.()`로 판단한다. 웹에서는 새 모듈의 플러그인 코드를 내려받지 않는다(동적 import). 웹 빌드의 첫 화면 묶음에 플러그인이 들어가지 않는지 빌드 결과로 확인한다.
2. `session.js`의 저장은 한 곳(`save`)이다. 앱이면 보안 저장소에, 웹이면 지금처럼 `sessionStorage`에 쓴다. 앱에서는 `sessionStorage`에 토큰을 쓰지 않는다. 저장하는 값은 지금 `sessionStorage`에 쓰는 것과 같은 JSON이다.
3. 쓰기는 순서대로 하고, 로그인 직후 로그아웃처럼 겹쳐도 마지막 상태가 남는다. refresh 토큰이 없는 값은 쓰지 않고 지운다. 로그아웃은 저장된 토큰이 지워질 때까지 기다린 뒤 끝나되, 지우기가 막혀도 3초를 넘게 붙잡지 않는다.
4. `main.js`는 앱이면 저장된 로그인을 읽은 뒤 화면을 그린다. 웹이면 지금처럼 바로 그린다. 읽기는 3초까지만 기다리고, 늦게 온 값은 버리되 저장된 것은 지우지 않는다. 읽은 값이 깨졌으면(형식이 다르거나 토큰이 없으면) 지우고 로그인 전으로 연다.
5. iOS 키체인 접근은 `whenUnlockedThisDeviceOnly`, 동기화는 끔.
6. 설치 표시는 `localStorage`의 `timeflow.app.installed.v1`이다. 표시가 없으면 저장된 토큰을 먼저 지우고, 지우기가 성공했을 때만 표시를 쓴다.
7. Android: `allowBackup="false"`, `dataExtractionRules`로 클라우드 백업과 기기 간 옮기기에서 모든 영역을 뺀다. minSdk 23에서도 빌드된다.
8. 플러그인이 `@capacitor/app`을 실제로 쓰는지 소스로 확인한다. Capacitor는 `package.json`에 직접 적힌 플러그인만 네이티브에 넣으므로, 쓰지 않으면 직접 적지 않는다.

시험(가짜 플러그인을 넣어 실제 동작을 본다): 명세 "동작" 표의 각 행, 겹친 쓰기의 순서, 첫 실행 지우기와 그 실패, 3초 제한, 웹에서는 `sessionStorage`만 쓰고 플러그인을 부르지 않음, 매니페스트의 백업 설정. 기존 세션 시험은 그대로 통과한다.

## Task 3: 앱과 브라우저에서 확인한다

1. iPhone 17 시뮬레이터(`66DF494B-2103-495E-9C45-3043E7E2F6B2`)에 `npm run mobile:ios`로 설치한다. 다른 시뮬레이터(`nthlife-customer`)는 건드리지 않는다. 백엔드는 이미 `http://127.0.0.1:8080`에 켜져 있다.
2. 앱: 로그인 → 앱 종료 → 재실행 → 로그인 유지와 계정 자료 표시. 로그아웃 → 종료 → 재실행 → 로그인 전 화면. 다른 계정으로 로그인 → 재실행 → 새 계정만 보임. 비밀번호 변경 → 재실행. 앱 삭제 → 재설치 → 로그인 전 화면. 서버에서 로그인을 끝낸 뒤 재실행 → 만료 안내.
3. 브라우저(1280, 390): 로그인 → 새로 고침 유지, 새 탭은 로그인 전, 로그아웃하면 다른 창도 로그아웃. `ae356fbb`의 화면과 나란히 비교해 같은지 본다.
4. 확인한 것마다 화면이나 저장소 상태를 증거로 남긴다. 토큰 값은 남기지 않는다. Android에서 확인하지 못한 것은 NOT_RUN이다.
