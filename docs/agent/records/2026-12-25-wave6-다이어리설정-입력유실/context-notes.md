# 결정·근거·인수인계 메모

- 계정이 바뀌는 순간의 `ownSignOut.active`를 `flush: 'sync'` watch로 적는다. 떠나는 때에는 이미 꺼져 있다. `store/canvas.js`와 같은 신호다.
- 새 공용 헬퍼를 만들지 않기로 한 계획에 따라 6화면에 같은 가드를 그대로 뒀다.
- 설정 구역 이동은 `onBeforeRouteUpdate`다. `/settings`는 프로필을 그리므로 `/settings`와 `/settings/profile`은 같은 화면으로 보고 묻지 않는다.
- 테마 미리보기 값은 화면 안에만 있어 버리고 떠나면 저장 전 값으로 돌아간다. 따로 되돌리는 코드는 넣지 않았다(시험으로 확인).
- `beforeunload`는 `globalThis.window?.`로 건다. 창 없이 화면을 그리는 기존 시험(account-profile, account-switch-start)이 있다.
- 웹도 묻게 돼, 저장 뒤 제목 끝 빈칸을 지우는 처리를 웹에도 적용했다.
- 맡은 목록 밖에서 고친 시험: `back-button.test.mjs`(웹은 묻지 않는다·`ended`로 로그아웃을 흉내 내던 단언), `confirm-personal.test.mjs`(`mayLeave` 머리 줄). 둘 다 바꾼 동작을 직접 단언하던 것이다.
- 남긴 것: 로그인한 프로필의 닉네임(`AccountProfile.vue`)은 여전히 묻지 않고 사라진다. 알림 화면의 카카오 번호·인증·동의 칸은 저장 대상이 아니라 묻지 않는다.
- 사용자 변경과 자체 변경 구분: 시작 때 워크트리는 깨끗했다. 모든 변경은 이 작업의 것이다.
