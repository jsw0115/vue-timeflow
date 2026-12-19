# 검증 기록

- 실행 일시/환경: 2026-12-19, macOS, Node v26.13.1(스크립트 실행)·프로젝트 요구 Node >=22.12, JDK 17. 격리 개발 DB(`infra/chat/compose.yml`) + `chat-local` 백엔드 + Vite dev. 브라우저는 Playwright core 1.66 + chrome-headless-shell(에뮬레이션, 실제 기기 아님).
- 결과 표기: PASS / FAIL / REVIEW / NOT_RUN / N/A

## 단위·정적 검사
| 명령 | 종료 코드 | 결과 | 상태 |
|---|---|---|---|
| RED: `node --test tests/theme-modes.test.mjs tests/theme-account.test.mjs` (구현 전) | 1 | 4건 실패(모드 4개 기대, 파스텔 값, 키 정합, 저장) | PASS(의도한 실패 확인) |
| GREEN: 같은 파일 + `design-tokens`·`preference-migration` (구현 후) | 0 | 32/32 | PASS |
| `node --test --test-concurrency=1 tests/*.test.mjs` | 0 | 954/954 (이전 949 + 파스텔 5) | PASS |
| `npm run build:web` (verify.sh) | 0 | - | PASS |
| `node scripts/frontend-api-contract.mjs --check` (verify.sh) | 0 | - | PASS |
| `python3 scripts/docs/verify_documentation.py` | 0 | errors 없음 | PASS |
| `python3 -B scripts/verify_agent_kit.py` (verify.sh) | 0 | - | PASS |
| `./gradlew test --console=plain --rerun-tasks` (verify.sh) | 1 | 499개 중 1건 실패: `TimerRecordingTest.serverInstantsAreMillisecondsSoTargetEndIsExact`("일시정지 구간은 기록 안에서 시간 순서로 겹치지 않아야 합니다") | FAIL → REVIEW |
| `./gradlew test --rerun-tasks --tests ...TimerRecordingTest` 3회 | 0 | 3/3 성공 | PASS |

- 백엔드 실패는 이번 변경(프런트엔드·문서만)과 무관한 간헐 실패다. 전체 실행에서만 나고 단독 실행은 통과한다는 패턴이 이전 작업(PR #19 마무리)에서도 같았다. 원인은 확인하지 못했고 고치지 않았다. 별도 이슈로 다뤄야 한다.

## 브라우저 점검 (에뮬레이션)
시연 계정, 격리 DB, 폭 390·1440, `reducedMotion: reduce`. 경로 76개 × 2폭 = 152건/모드.

| 모드 | 전 경로 | `/sitemap` 재점검(새 판정) |
|---|---|---|
| 파스텔 | 150 PASS / 2 FAIL / 0 NOT_RUN | 2/2 PASS |
| 라이트 | 150 PASS / 2 FAIL / 0 NOT_RUN | 2/2 PASS |
| 다크 | 150 PASS / 2 FAIL / 0 NOT_RUN | 2/2 PASS |
| 고대비 | 150 PASS / 2 FAIL / 0 NOT_RUN | 2/2 PASS |

- 각 건은 `data-theme` 일치, HTTP 상태, 콘솔·페이지 오류, 가로 넘침, 본문 비어 있음, 글자 대비 4.5 미만 요소 수를 본다. 대비 미달 요소는 전 경로에서 0이었다.
- 2 FAIL은 모두 `/sitemap`(390·1440)의 `/api/admin/stats` 403이다. 설계된 관리자 권한 확인이라 앱 결함이 아니다. 점검 스크립트 판정을 "그 403 제외 + 권한 안내 표시 확인"으로 고친 뒤 `/sitemap`만 네 모드로 다시 돌려 통과했다. 따라서 "전 경로" 숫자의 FAIL 2는 판정 규칙 변경 전 값이고, 규칙 변경 후 전 경로를 다시 돌리지는 않았다(`/sitemap` 외 경로는 판정 로직 영향 없음).
- 위 점검은 고대비 실행이 새 판정 규칙을 읽었는지 불확실해 `/sitemap`을 별도로 다시 돌렸다.

## 설정 화면(`/settings/theme`) 파스텔 상호작용
390·768·1440px에서 26/26 PASS: 카드 4개, 파스텔 선택 표시(체크+"선택됨"), 미리보기 `data-theme=pastel`, 적용 전 앱 테마 유지, 견본 `data-theme`, 가로 넘침 없음, 대비 목록(본문 15.81·보조 7.19·기록 색 5.34, 모두 "통과" 표시), 페이지 오류 없음. 1440px에서 적용하기 → 앱 `data-theme=pastel` → 새로고침 후 유지. 스크린샷은 scratchpad `out/theme-ui/`.
- 대비 목록 검사는 항목 수(≥3)만 단언하고 값은 출력 문구로 확인했다.

## 계정 테마 복원
시험 전 `contrast`(followSystem false) → 시험 중 변경 → 시험 후 `contrast`로 복원, `get`으로 확인(version 245).

## 후속 작업(2026-12-19): 시스템 따르기 안내 문구 + NOT_RUN 채우기
커밋 `0bcbb5f`. 결정: `/sitemap`은 관리자 전용 유지(코드 변경 없음, DESIGN.md에만 기록), 시스템 따르기가 켜진 동안 모드 카드는 그대로 두고 안내 한 줄을 더한다.

| 항목 | 명령/방법 | 결과 | 상태 |
|---|---|---|---|
| RED | `node --test tests/settings-groups.test.mjs` (구현 전) | 안내 요소가 없어 실패 | PASS(의도한 실패) |
| RED 보정 | 첫 GREEN 시도에서 실패 | 테스트의 카드 개수 정규식 오류(`class="selected option-card"`를 놓침). 구현이 아니라 테스트를 `input[name=surface]` 기준으로 고침 | - |
| GREEN | 같은 파일 + `i18n-dictionary` | 30/30. 구현을 빼면 같은 테스트가 실패함을 확인 | PASS |
| 프런트엔드 전체 | `node --test --test-concurrency=1 tests/*.test.mjs` | 955/955 | PASS |
| 문서 | `verify_documentation.py` | errors 없음 | PASS |
| 키보드·포커스 링 4개 모드(1440) | Playwright, 화살표 이동·포커스 링 | 라이트 2px, 다크 2px, 고대비 3px, 파스텔 2px, 화살표로 파스텔까지 이동 | PASS |
| Tab 순서·Space | 선택된 카드에서 시작 | 카드 그룹 → 시스템 따르기 → 복원 → 취소 → 적용하기, Space로 스위치 켜짐 | PASS |
| 시스템 따르기 ON(파스텔·고대비) | 기기 다크/라이트 에뮬레이션 | 안내 보임·스위치 설명에 연결, 카드 선택 가능, 미리보기는 기기 설정을 따름, 끄면 안내 사라지고 고른 모드로 미리보기, 가로 넘침 없음, 320px 줄바꿈만 됨 | PASS |
| 폭별 점검 | 목적지 6개 + `/settings/theme`, 폭 320·640·720·768·1024, 모드 4개 | 모드마다 35/35 PASS(고대비는 아래 단서) | PASS |

- 위 두 줄 키보드 점검은 스크립트 가정 오류(비선택 라디오에서 시작, Tab 5회 뒤 Space)로 2건이 처음 FAIL이었고 스크립트를 고쳐 다시 돌렸다. 앱 결함이 아니다.
- 200% 확대는 CSS 뷰포트 폭 절반(1440→720, 1280→640)으로 대신 측정했다. 실제 브라우저 확대 기능은 쓰지 않았다.
- 고대비 폭별 점검 첫 실행에서 640px `/more`·`/settings`·`/settings/theme` 3건이 `data-theme=pastel`로 FAIL(대비 위반 아님, 모드 불일치). 같은 명령 재실행은 35/35 PASS라 재현되지 않았다. 원인은 확인하지 못했다. 점검 중 계정 테마가 잠시 바뀐 것으로 보이며(로컬에서 화면을 보는 다른 세션이 있었을 가능성 포함) 가설일 뿐이다. REVIEW.
- 계정 테마는 마지막 실행이 `contrast`로 두었고 `get`으로 확인했다(version 252).
- `/sitemap`은 관리자 셸 전용으로 유지(DESIGN.md 5장 Hidden screens에 기록).
- 이 후속 커밋은 아직 푸시하지 않았다. 푸시는 사용자 지시 후.

## NOT_RUN / REVIEW
- NOT_RUN: 화면 읽기 프로그램, 320·768·1024px에서 6개 목적지 밖 경로(전 경로는 390·1440만), 실제 브라우저 확대 기능, 실제 기기·실제 브라우저(headless 에뮬레이션만), 눈의 편안함·야외 가독성. (키보드, 6개 목적지의 320·640·720·768·1024px, 시스템 따르기 ON은 위 후속 작업에서 확인함.)
- NOT_RUN: 구버전 앱이 `pastel` 값을 라이트로 읽는 동작의 실기 확인(설계·코드 분석만. `cleanTheme`의 알 수 없는 값 → light는 기존 테스트로 확인).
- REVIEW: 백엔드 `TimerRecordingTest` 간헐 실패.
- 결정 완료: `/sitemap`은 관리자 전용으로 유지.
- REVIEW: 고대비 폭별 점검의 1회성 `data-theme=pastel` 불일치(재현 안 됨).
- 보안: N/A(입력·인증·권한·DB·업로드 변경 없음). 웹 접근성: 대비 수치와 선택 상태 표시만 확인.
- 오탐 제외: 없음.

## 남은 위험과 승인 필요
- 푸시·PR·병합은 사용자 지시 전까지 하지 않는다.
- 다음 명령: `git push -u origin feat/pastel-theme` (사용자 승인 후).
