# 검증 기록

- 실행 일시/환경: 2026-12-26, macOS, Node 시험(SSR과 가짜 DOM). 서버·브라우저·앱·DB는 실행하지 않았다.
- RED(세션): 관련 시험 52개 중 15개 실패. 확인표를 저장했고 `checkTwoFactor`가 없었다. FAIL(예상).
- RED(화면): `TwoFactorCode.vue`가 없어 화면 시험 묶음 전체가 실패했다. 한 건씩의 까닭은 아래 조건 빼 보기로 확인했다. FAIL(예상).
- RED(관리자 모듈): 24개 중 9개 실패. FAIL(예상).
- GREEN: `node --test --test-concurrency=1`로 계획 Task 4의 파일과 `sign-out-everywhere`·`tb-overlays`·`shell-layout`·`css-cleanup` 실행. 종료 0, 331개 실패 0·건너뜀 0. PASS.
- 그 뒤 사전에 서버 문구 두 개를 더했다. `admin-two-factor`와 `i18n-*` 58개 실패 0. PASS.
- `npm run build:web` 종료 0. PASS.
- 바뀐 파일을 읽거나 `src` 전체를 훑는 시험까지 넓혀 실행: 1,652개 중 2개 실패. `tb-modal-batch3`·`tb-modal-batch4`의 `TbModal` 호출 수(65곳)였다. 새 창 둘을 더한 67곳으로 고친 뒤 두 파일 PASS.
- 조건 빼 보기: 화면의 보호 조건을 하나씩 빼고 돌린 뒤 되돌렸다. 26가지 모두 시험이 실패했다. PASS.
  - 처음에 잡지 못한 것은 초기화 단추의 `isSuper` 하나다. 바깥 조건과 겹쳐 뺐고, 바깥 조건을 빼면 시험이 실패한다.
- 보안: IA PASS(코드가 맞기 전에는 로그인되지 않음). IN PASS(초기화는 다른 관리자에게만 보임, 서버도 거절). IL PASS(확인표·키·복구 코드가 sessionStorage와 앱 저장소에 쓰이지 않음).
- 웹 접근성: 이름표·오류 연결은 시험으로 PASS. 포커스가 실제로 옮겨지는지, 대비, 확대는 REVIEW.
- NOT_RUN: 320/390/1280px 화면, 네 테마, 키보드 이동, 두 창에서의 동작, `otpauth:` 링크, 실제 인증 앱, 프런트엔드 전체 시험(main이 실행).
- `node scripts/frontend-api-contract.mjs --check`: 실행하지 않았다. Task 5에서 맞춘다. NOT_RUN.
- 검토 뒤 수정 1회차(2026-12-26): 새 시험 8개 가운데 7개가 고치기 전에 실패했다(FAIL, 예상). 나머지 하나는 서버가 끝낸 때 코드가 남는지 지키는 시험이다. 고친 뒤 관련 시험 107개 파일 1,769개 실패 0·건너뜀 0, `npm run build:web` 종료 0. PASS. 조건 빼 보기 11가지 모두 시험이 실패했다. PASS.
- Task 5(API 계약·문서, 2026-12-26): 새 계약 시험 3개가 고치기 전에 실패(FAIL, 예상), 고친 뒤 8개 통과. `frontend-api-contract.mjs --check`·`api-inventory.mjs --check` 종료 0, 문서·계약을 읽는 시험 100개 실패 0, `verify_documentation.py`·`verify_agent_kit.py`·`git diff --check` 종료 0. PASS. `runbook.md`의 SQL과 Compose 명령은 NOT_RUN.
- Task 5 수정 1회차(2026-12-26): runbook의 첫 등록·분실 절차, refresh의 401·403, 환경 변수 안내. 계약 시험 9/9, 두 `--check`·문서 검사·agent kit·`git diff --check` 종료 0. PASS. SSH 터널·배포·SQL·Compose 명령은 NOT_RUN.
- 화면 수정 2회차(2026-12-26, 창을 닫은 뒤의 포커스): 새 시험 2개가 고치기 전에 실패(FAIL, 예상). headless Chromium 1280·390·320에서 고치기 전 네 가지 모두 `body`, 고친 뒤 모두 연 단추나 본문. PASS. 이때 `/api` 답은 브라우저 안에서 지어 낸 것이라 서버와 DB는 쓰지 않았다. 관련 시험 107개 파일 1,771개 실패 0, `npm run build:web` 종료 0, 조건 빼 보기 6가지 모두 시험이 실패. PASS. 이어서 [정지]·[강제 로그아웃]도 같은 곳에서 고쳤다: 시험 2개가 먼저 실패(FAIL, 예상), 세 너비의 브라우저에서 428 뒤와 성공 뒤 모두 누른 단추로 돌아온다. 관련 시험 1,773개 실패 0, `npm run build:web` 종료 0, 조건 빼 보기 5가지 모두 시험이 실패. PASS.
