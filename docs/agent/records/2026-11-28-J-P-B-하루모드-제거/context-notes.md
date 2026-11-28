# 맥락 메모

- 기능은 거의 모두 프런트엔드(브라우저 저장)였다. 서버는 프로필 `extra.mode`를 검증·저장만 하고 다른 곳에서 읽지 않았다.
- 예전 앱(이미 배포된 Capacitor·Electron 빌드)이 `mode`를 보내도 400이 나지 않도록 서버는 키를 받되 무시한다. 저장된 값은 다음 프로필 저장 때 빠진다.
- `.workspace` 클래스는 관리자 창의 '사용자 화면으로' 버튼도 쓰므로 CSS를 지우지 않았다. 모드 고르기 전용(`.workspace-switcher`·`.workspace-options`·`.workspace-chev`·`.mode-picker`)만 지웠다.
- App.vue는 `dayBoundary` 모듈을 가져와 로그인 때 하루 기준을 불러왔다. 평일 모드를 지운 뒤에도 같은 동작을 위해 부수 효과 import로 남겼다.
- 플래너는 B 순서(타임라인 먼저)로 고정했다.
- 남은 것: 설계 v1 예정 API(`frontend/scripts/design-docs/model.mjs`·`endpoints.mjs`, `docs/api-info`)의 Onboarding `mode` 정의.
