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

## NOT_RUN / REVIEW
- NOT_RUN: 키보드 조작(Tab·화살표) 수동 점검, 화면 읽기 프로그램, 200% 확대, 320·768·1024px 전 경로(전 경로는 390·1440만), 실제 기기·실제 브라우저(headless 에뮬레이션만), 눈의 편안함·야외 가독성.
- NOT_RUN: 시스템 따르기를 켠 상태의 파스텔 선택 동작(설계상 기기 설정을 따름, 브라우저 확인 안 함).
- NOT_RUN: 구버전 앱이 `pastel` 값을 라이트로 읽는 동작의 실기 확인(설계·코드 분석만. `cleanTheme`의 알 수 없는 값 → light는 기존 테스트로 확인).
- REVIEW: 백엔드 `TimerRecordingTest` 간헐 실패.
- REVIEW: 일반 사용자가 `/sitemap`에서 관리자 권한 안내를 보는 것이 의도인지.
- 보안: N/A(입력·인증·권한·DB·업로드 변경 없음). 웹 접근성: 대비 수치와 선택 상태 표시만 확인.
- 오탐 제외: 없음.

## 남은 위험과 승인 필요
- 푸시·PR·병합은 사용자 지시 전까지 하지 않는다.
- 다음 명령: `git push -u origin feat/pastel-theme` (사용자 승인 후).
