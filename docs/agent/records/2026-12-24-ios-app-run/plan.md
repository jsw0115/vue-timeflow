# 작업 계획

- 요청: iOS 앱 실행 수정을 PR로 올린다(2026-12-24). 병합은 하지 않는다.
- 현재 확인한 사실: Xcode 27.3 SDK로 만든 앱은 Scene 수명주기가 없으면 실행 직후 중단된다. Xcode 27에는 `Simulator.app`이 없어 `cap run ios`가 실패한다. 번들 앱의 출처(`capacitor://localhost`)와 `Idempotency-Key` 헤더가 CORS에서 허용되지 않아 앱에서 로그인·저장 요청이 막혔다.
- 범위: `WebConfig.java`, `application-chat-local.yml`, `WebConfigTest.java`, `frontend/package.json`, `scripts/run-ios.sh`, `tests/ios-app-run.test.mjs`, `Info.plist`, `AppDelegate.swift`, `Podfile.lock`, `App.xcworkspace/contents.xcworkspacedata`, `MOBILE_DEVELOPMENT.md`
- 제외: 화면 결함(별도 PR), 로그인 유지, Android, 출시 빌드·서명, iOS 최소 버전 결정(IMP-069)
- 성공 기준: `npm run mobile:ios`로 시뮬레이터에 앱이 뜨고 계정으로 로그인된다. 새 시험은 고치기 전에 실패한다.
- 보안 관련 ID/검증: CORS 출처 추가는 `chat-local` 프로파일에만 있다. 허용 헤더에 `Idempotency-Key`만 더했다. 와일드카드 출처·ATS 완화 없음.
- 접근성 대상/검증: N/A(화면 변경 없음)
- 권한: 커밋·푸시·PR 생성은 요청에 포함. 병합은 하지 않는다.
