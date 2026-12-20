# 검증 기록 (2026-12-20)

- PASS: `cd frontend && npm run build:web` — Vite 6.4.3 성공, 500 kB 초과 청크 경고.
- PASS: `cd frontend && npm run check:node` — 현재 Node 26.14.0/npm 11.21.3 요구 충족.
- PASS: `cd frontend && npx cap sync android` — Android assets와 plugin 동기화 완료.
- FAIL: `cd frontend && npx cap sync` — CocoaPods 미설치.
- NOT_RUN: Android Gradle 빌드 — Gradle user cache lock 생성 `Operation not permitted`.
- REVIEW: `cd frontend && npm run check:preview` — 2 pass, 1 실패. loopback 포트 `EPERM`으로 테스트 서버 열지 못함.
- NOT_RUN: iOS simulator — CoreSimulatorService 연결 실패.
- NOT_RUN: Android emulator/Maestro — adb, emulator, maestro를 PATH에서 찾지 못함.
- 범위: 웹/모바일 UI viewport, API 로그인, 접근성 실기기 확인은 NOT_RUN. 가상 기기에서 화면 확인하지 않음.
- 다음 명령: 개발 머신에서 CocoaPods/Android SDK/Simulator를 준비하고 `cd frontend && npm run mobile:ios`, `npm run mobile:android` 실행.
