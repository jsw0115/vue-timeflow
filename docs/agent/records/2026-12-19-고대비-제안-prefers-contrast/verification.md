# 검증 기록

- 실행 일시/환경: 2026-12-19, macOS, headless Chromium(chrome-headless-shell, Playwright core), 격리 DB(MySQL 8.4·Redis 7.4 컨테이너), 백엔드 `chat-local`, Vite dev
- 서버·API·DB 계약 변경: 없음(닫음은 브라우저 저장소 `timeflow.theme.contrastHint`만 사용)

## 자동 검증
| 명령 | 결과 | 상태 |
|---|---|---|
| `node --test tests/contrast-hint.test.mjs` | 구현 전 11개 전부 FAIL(RED), 구현 후 11/11, 간격 테스트 추가 후 RED 1건 → 12/12 | PASS |
| `verify.sh` backend `gradlew test --rerun-tasks` | 500개 | PASS |
| `verify.sh` frontend 전체 테스트 | 972/972 | PASS |
| `verify.sh` `npm run build:web`, API 계약, 문서 검증, 에이전트 키트 | 종료 0 | PASS |

## 브라우저 점검(prefers-contrast: more는 CDP `Emulation.setEmulatedMedia`로 에뮬레이션)
점검 스크립트 `scratchpad/browser/contrast-hint.mjs`: 130/130 PASS, FAIL 0. 로그인 계정 흐름 `hint-account.mjs` 1/1 PASS.

| 구분 | 확인 | 상태 |
|---|---|---|
| 라이트·다크·파스텔 × 320·768·1440 | 안내가 보임, 문구·링크, 모드 자동 전환 없음(data-theme 유지), 뷰포트 안·가로 넘침 없음, 링크·닫기 눌림 44px 이상, 둘이 겹치지 않음, 아래 내용과 16px 간격 | PASS(27 조합) |
| 고대비 × 320·768·1440 | 안내가 안 보임(이미 고대비 사용자) | PASS(3) |
| 대비 | 글자 11.94~13.32:1(기준 4.5), 테두리 6.42~7.70:1(기준 3) | PASS |
| 안 보여야 하는 경우 | 시스템이 높은 대비를 원하지 않음 / 시스템 따르기 켬(라이트) / 시스템 따르기 켬(고대비 선택) | PASS(3) |
| 키보드(라이트·다크·파스텔, 768) | Tab으로 링크 도달, 이름 "테마 모드 열기", 포커스 링 2px 이상, Enter로 `/settings/theme` 이동, 이동 뒤 안내 사라짐·닫음 저장·모드 불변, 다시 열어도 안 보임 | PASS |
| 키보드 닫기 | Tab으로 닫기 버튼 도달, 이름 "닫기", Space로 닫힘, 새로고침해도 안 보임 | PASS |
| 로그인 | 계정 테마 contrast → 안내 안 보임 / 계정 테마 light → 안내 보임·모드 불변 | PASS |
| 눈으로 확인 | 320px 라이트, 1440px 다크 스크린샷. 간격 결함(안내가 제목에 붙음) 발견 → 수정 → 재점검 gap=16 | PASS(수정 뒤) |

- 시연 계정 테마: 시험 중 light로 바꿨다가 `contrast`(followSystem false)로 복원, `acct.mjs get`으로 확인(version 252→254, 값 동일).
- 점검 스크립트 오류: 첫 실행의 테두리 대비 FAIL 6건은 `body` 배경이 투명이라 검정으로 계산한 스크립트 오류(앱 값 정상). 바탕을 `.app-shell`로 고쳐 재실행.

## NOT_RUN / REVIEW / 확인 불가
- NOT_RUN: 실제 OS 설정(macOS '대비 증가', Windows 고대비)과의 연결, 실기기, Safari·Firefox, 화면 읽기 프로그램 낭독, 키보드 포커스 링 고대비 모드(고대비 사용자에게는 안내가 안 보여 해당 없음).
- NOT_RUN: 세피아 이관 안내와 동시에 있을 때 뒤로 미루는 동작, 채팅 화면 숨김(코드 `v-if`와 소스 테스트로만 확인, 브라우저 미확인).
- NOT_RUN: 200% 확대(CSS 폭 절반 근사도 하지 않음).
- REVIEW: 안내가 처음 보이는 위치·문구가 사용자에게 적절한지(사용자 반응 미확인).
- 보안: 입력·인증·DB 변경 없음 — N/A. 웹 접근성: 대비·키보드·이름·눌림 영역 위 확인, KWCAG 정식 점검은 미실시.
