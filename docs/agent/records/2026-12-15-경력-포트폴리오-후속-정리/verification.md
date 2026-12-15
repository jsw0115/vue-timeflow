# 검증 기록

- 실행 일시/환경: 2026-12-15, macOS(Darwin 27.2), 격리 MySQL 8.4·Redis(`infra/chat/compose.yml`, 포트 13316·16389), `bootRun`(chat-local, 8080), `vite`(127.0.0.1:5173). 브라우저는 chrome-devtools MCP를 쓰려 했으나 이 기기에 Google Chrome이 없어(`Could not find Google Chrome executable`) 실행하지 못했고, 대신 playwright-core 1.57 + Chrome for Testing(playwright 캐시의 chromium-1234, 헤드리스) 하나로 확인했다. 시험 계정 2개(가짜 주소 example.test, 주인·빈 계정)와 시험 파일(PDF·PNG)은 세션 스크래치 폴더에서만 만들었고 저장소에 스크립트·계정 정보는 없다. 스크린샷은 `screenshots/task4-*.png`(추적 안 됨).
- 범위: 브랜치 `feat/pr-26-followup`(시작 main `bc47540`, 코드 HEAD `040a7b3`). 코드 커밋 `1fb716b`·`e48c134`·`146a470`·`e0617d9`와 브라우저 확인 뒤 수정·보강 `95e561f`·`e5228ef`·`3bdff1b`·`68caf36`·`040a7b3`.
- 명령/버전/종료코드: 아래 "자동 검증" 표.
- 보안: 이번 작업은 CSS·포커스·시험만 바꿨고 입력·인증·소유권·SQL은 건드리지 않았다. 공개 화면은 브라우저에서 비밀번호 링크의 틀린 비밀번호 안내·맞는 비밀번호 열기·POST 내려받기와 닫힌 링크 안내만 확인했다(공개 필드 10개·만료·10회 잠금은 이 확인 범위 밖이며 기존 시험에 맡긴다). 시험 비밀번호·토큰은 문서에 적지 않았다.
- 웹 접근성: KWCAG 해당 항목 중 키보드 조작·초점·터치 대상 크기를 Chromium에서 실측했다. 화면 낭독기 확인은 NOT_RUN.
- 오탐 제외: 없음.

## 자동 검증

| 명령 | 종료 코드·결과 | 상태 |
| --- | --- | --- |
| `cd frontend && node --test --test-concurrency=1 tests/*.test.mjs`(HEAD `040a7b3`, 문서 작업 중 다시 실행) | 종료 코드 0, tests 573, pass 573, fail 0 | PASS |
| `npm run build:web`(같은 HEAD, 다시 실행) | 종료 코드 0, `✓ built in 1.25s`(500 kB 초과 청크 경고만, 기존과 같음) | PASS |
| 수정 전 실패 확인: `touch-targets-imp026.test.mjs`(내보낼 범위 상자 `max-width: 16rem`) | 수정 전 `pass 6 fail 1`(`max-width: min(100%, 16rem)`가 맞지 않음) → 수정 뒤 `pass 7 fail 0` | PASS |
| 수정 전 실패 확인: `career-history.test.mjs`·`portfolio-attachment-panel.test.mjs`(다시 시도 뒤 `rescueFocus`) | 수정 전 `pass 44 fail 2` → 수정 뒤 `pass 46 fail 0` | PASS |
| 수정 전 실패 확인: `touch-targets-imp026.test.mjs`(링크 패널 44px 규칙) | 수정 전 `pass 7 fail 1` → 수정 뒤 `pass 8 fail 0` | PASS |
| 호출 횟수 단언 보강(`portfolio-attachment-panel.test.mjs`): 가드를 지우면 멈추지 않고 `pass 29 fail 2`로 실패, 되살리면 통과(`040a7b3`) | `pass 31 fail 0` | PASS |

한계: 위 세 수정 시험은 소스 정규식이다(레이아웃·포커스는 node에서 잴 수 없다). 동작 증거는 아래 브라우저 표의 수정 전·후 실측이다.

## 문서·전체 검증(Task 5, 2026-12-15)

`bash .claude/skills/timeflow-dev-cycle/scripts/verify.sh`(두 번 실행한 결과는 아래 표). 백엔드 시험은 이 스크립트에 들어 있어 실제로 돌았고, 이번 변경은 `backend/`·`docs/api/`를 바꾸지 않았다(코드 커밋 시점 기준: `git diff --stat bc47540..040a7b3 -- backend docs`가 비어 있음. 이 뒤의 문서 커밋은 `docs/dev-docs`·`docs/releases`·`docs/agent`만 바꾼다).

| 명령(`verify.sh`가 실행) | 1차(문서 수정 전) | 2차(07·10·backlog 수정 뒤) | 상태 |
| --- | --- | --- | --- |
| `backend`: `./gradlew test --console=plain --rerun-tasks` | 종료 코드 0, 430개 | 종료 코드 1, 430개 중 1개 실패(`TimerRecordingTest.serverInstantsAreMillisecondsSoTargetEndIsExact`, `TimerRecordingTest.java:47` `ApiException`) | REVIEW(같은 코드에서 1차 통과·2차 실패. RUN-307에서 main에서도 재현된 기존 간헐 실패) |
| `frontend`: `node --test --test-concurrency=1 tests/*.test.mjs` | 종료 코드 0, 573/573 | 종료 코드 0, 573/573 | PASS |
| `frontend`: `npm run build:web` | 종료 코드 0 | 종료 코드 0 | PASS |
| `frontend`: `node scripts/frontend-api-contract.mjs --check` | 종료 코드 0 | 종료 코드 0 | PASS |
| `.`: `python3 scripts/docs/verify_documentation.py` | 종료 코드 0 | 종료 코드 0 | PASS |
| `.`: `python3 -B scripts/verify_agent_kit.py` | 종료 코드 0 | 종료 코드 0 | PASS |

| 명령 | 종료 코드·결과 | 상태 |
| --- | --- | --- |
| `python3 scripts/docs/verify_documentation.py`(07 v1.123·10 v1.90·01 v1.91·backlog 수정 뒤, 리뷰 수정 2라운드 후 다시 실행) | 종료 코드 0, `"errors": []`, markdownFiles 69, localLinks 1075 | PASS |
| `python3 -B scripts/verify_agent_kit.py` | 종료 코드 0, `PASS: Codex 스킬 11종, 필수 문서·로컬 링크·Python 구문 및 고유 49/28/33 항목 확인` | PASS |

한계: 위 두 문서 검사는 구조·링크 검사이며 앱의 SAST/DAST·접근성 통과의 증거가 아니다. `backend` 시험의 `TimerRecordingTest.serverInstantsAreMillisecondsSoTargetEndIsExact`는 RUN-307에서 main에서도 실패로 재현된 간헐 실패이고 1차 실행에서는 통과했고 2차 실행에서는 실패했다(간헐 실패이며 고쳐졌다는 뜻이 아니다, 원인 미확인, REVIEW). 이번 변경 때문이 아니라고 보는 근거는 RUN-307의 main(`9f18100`) 재현과 `backend/` 무변경이다. `build_current_database.py --check`는 이번에 돌리지 않았다(NOT_RUN, DB 문서 변경 없음).

## 브라우저 확인(Chromium 하나, 1440·390)

측정은 `getBoundingClientRect`·`document.activeElement`·`getComputedStyle`이다. 폭 칸의 "—"는 폭과 무관한 항목이다.

### 경력 변경 이력(Task 1)

| # | 항목 | 폭 | 상태 | 측정값 | 결과 |
| --- | --- | --- | --- | --- | --- |
| 1 | 값 칸 폭 | 390 | ko | 값(dd) 304px(패널 358, 목록 안쪽 여백·이력 목록 들여쓰기 포함). 이전 104px. 표의 이름표는 값 위에 쌓임 | PASS(목표 ~346은 들여쓰기 12px·목록 여백이 빠지지 않은 값이라 실제 304px. 104→304) |
| 2 | 값 칸 폭 | 1440 | ko | 값 898.5px, 이름표 55.6px, 지우기 버튼은 펼친 영역 옆(x=1291) | PASS |
| 3 | 지우기 버튼 높이 | 1440·390 | ko·en | 44px(폭 87.8) | PASS |
| 4 | 영어 이름표 한 줄 | 1440·390 | en | 'Employment type'·'Employment status'·'Results' 높이 24px(한 줄), 이름표 폭 129px(1440) | PASS |
| 5 | 영어 건수·종류·버튼 | 1440·390 | en | "· Entries: 1", 종류 "Edited"·"Removed", 버튼 "Clear history"(aria-label "Clear history for …") | PASS |
| 6 | 여러 줄 값 이전/이후 | 1440·390 | ko·en | `성과`가 "이전/이후"(Before/After) 글자 라벨이 붙은 두 덩어리, 한 줄 값은 "이전 → 이후" 한 줄 | PASS |
| 7 | 접힌 행 높이 | 390 | ko | 한 행 105px(제목 48 + 지우기 버튼 44, 두 줄), 1440은 57px. 9행이면 목록이 약 945px | REVIEW(긴 목록이면 길다. 요약 줄을 접어 버튼 옆에 두는 안은 설계 결정이라 고치지 않음) |
| 8 | 패널 폭별 값 칸·버튼 위치 | 390·480·600·601·700·768·900(패널 358~668) | ko | 값 폭 304·394·418·356·455·259·391px. 버튼 아래로 내려가는 폭은 ≤약 480, 600부터 옆 | PASS(가장 좁은 값 259px(768px 화면, 사이드바 때문에 패널 472px). 이전 104px보다 큼) |
| 9 | subgrid 이름표 칸 | 1440 | ko | 한 경력의 모든 이름표(역할·고용 형태·재직 상태·종료일·성과) 폭이 55.6px로 같음 | PASS |
| 10 | 변경 이력 다시 시도 뒤 포커스 | 1440 | ko | 수정 전 `BODY`(FAIL) → `e5228ef` 뒤 `H3 변경 이력` | PASS(수정 전 FAIL 확인) |
| 11 | 이력 지우기 키보드 | 390 | ko | Enter → 확인 → 행 9→8, 포커스 `H3 변경 이력`, 낭독 문구 "…변경 이력을 지웠어요." | PASS |
| 12 | 빈 상태·오류 상태 | 1440·390 | ko·en | 빈 계정 "아직 이력이 없어요…"/"No history yet…", 요청 차단 오류 "이력을 불러오지 못했어요…"+다시 시도(44px) | PASS |
| 13 | 삭제된 경력 이력 | 390 | ko·en | "삭제됨 · 1건"/"Removed · Entries: 1", 값 폭 304px | PASS |

### 포트폴리오 묶음·링크·항목 편집(Task 2)

| # | 항목 | 폭 | 상태 | 측정값 | 결과 |
| --- | --- | --- | --- | --- | --- |
| 14 | 묶음 목록 다시 시도 뒤 포커스 | 1440·390 | ko·en | `H3 묶음`/`H3 Bundles`, 다시 시도 버튼 44px | PASS |
| 15 | 항목 편집 창 닫기 ×·글 입력 | 1440·390 | ko | 닫기 44×44, 글 입력·선택 상자 44px(여러 줄 칸 70~92px), 창 가로 넘침 없음 | PASS |
| 16 | 내보낼 범위 상자 옆 PDF·Word(긴 묶음 이름) | 1440 | ko | 수정 전 라벨 675.6px로 한 줄을 다 써 버튼 y=213(상자 y=157) → `95e561f` 뒤 라벨 328.6px, 버튼 y=159로 같은 줄 | PASS(수정 전 FAIL 확인) |
| 17 | 같은 위치 | 390 | ko | 라벨 328.6px, 버튼은 다음 줄(여유 폭 없음) | REVIEW(좁은 화면의 줄바꿈이라 의도한 모양) |
| 18 | 같은 위치 | 1440 | en | PDF는 같은 줄, Word는 다음 줄(제목·사용법·배지·상자가 이미 한 줄 대부분을 씀) | REVIEW(긴 이름 때문이 아닌 일반 줄바꿈) |
| 19 | 체크 줄 높이 | 1440·390 | ko | 묶음 창 `.bundle-check` 44, 링크 패널 `.portfolio-check` 44(범위 라디오 45.4), 항목 창 `.menu-check` 44 | PASS |
| 20 | 묶음 만들기 창 | 1440·390 | ko·en | 닫기 44×44, 입력 44, 취소·만들기 44, 가로 넘침 없음 | PASS |
| 21 | 링크 패널에서 체크한 항목을 지운 뒤 링크 만들기 | 1440 | ko | 체크 2→지운 뒤 살아 있는 체크 1, 버튼 켜짐, POST 201(404 없음), 이어서 비밀번호 링크도 201 | PASS |
| 22 | 같은 묶음이 둘 생기지 않음 | 1440 | ko | 닫는 중 실패(요청 중단)한 만들기 줄 → 같은 이름으로 새로 만들기 성공 → 실패 줄 사라짐 → 이름이 겹치는 묶음 없음(POST 2번: abort, ok) | PASS |
| 23 | "· 비밀번호 있음"·"· 지워진 근거 있음" 앞 빈칸 | 1440 | ko·en | "90일 뒤 닫혀요 · 비밀번호 있음", "근거 2건 · 지워진 근거 있음", 영어 "Closes in 7 days · Password set"·"Evidence: 2 · Some evidence deleted" | PASS |
| 24 | `:has` 규칙이 첨부 패널을 해치지 않음 | 1440·390 | ko | 패널 버튼 44, 패널·창 가로 넘침 없음, 스크린샷에서 모양 정상 | PASS |
| 25 | 링크 패널 버튼·선택 상자·입력 높이 | 1440·390 | ko | 수정 전 링크 만들기·닫기 42, "열어 둘 기간" 선택 22, 비밀번호 입력 28.5 → `3bdff1b` 뒤 모두 44 | PASS(수정 전 FAIL 확인. 원래 항목 범위(체크 줄) 밖의 추가 발견) |
| 26 | PDF·Word 내보내기 버튼 높이 | 1440·390 | ko | 40px(`button.review` 공용 규칙) | REVIEW(기존·이번 항목 밖. 다른 화면과 같은 공용 규칙이라 고치지 않음) |

### 첨부 패널·공개 화면(Task 3)

| # | 항목 | 폭 | 상태 | 측정값 | 결과 |
| --- | --- | --- | --- | --- | --- |
| 27 | 첨부 패널 안쪽 여백 | 1440·390 | ko | 8px, 옆 근거 상자(`.portfolio-evidence-pick`)와 같은 8px·같은 모서리(10px)·테두리 1px. 스크린샷 육안으로 어색하지 않음 | PASS(육안 판단 포함) |
| 28 | 올리는 중 안내 횟수 | 1440·390 | ko | 보이는 글 "올리는 중" 1회, 낭독 영역 1개 | PASS |
| 29 | 한 줄 작업 중 다른 줄 동작 | 1440·390 | ko | 줄 1 공개 PUT 진행 중 줄 2 공개 PUT 진행, 같은 줄 재클릭은 서버 호출 없음(PUT 총 2번), 끝난 뒤 줄 1·2 true | PASS |
| 30 | 같은 줄 이유 문구 | 1440·390 | ko | 진행 중 줄에 "이 파일을 처리하는 중이에요."(role=status), 내려받기·삭제는 흐리게 | PASS |
| 31 | 줄 하나의 상태 문구가 줄 높이를 흔드는 정도 | 1440·390 | ko | 공개 바꾸는 중 그 줄만 62.4→87.8px(+25.4px), 1440·390 같음(390은 166.4→191.8). 끝나면 원래 | REVIEW(일시적·한 줄만. 자리를 미리 비우는 안은 설계 결정) |
| 32 | 공개 화면 내려받기(비밀번호 없음) | 1440·390 | ko | 버튼 98×44, 받는 동안 `aria-disabled=true`·`disabled` 속성 없음, 포커스가 버튼에 남음(outline 2px), Enter·Enter·Space에도 GET 1번, 파일 `ok.pdf` 18B, 끝난 뒤 aria-disabled 해제·포커스 유지, 줄 높이 62.4→83.8px(+21.4px) | PASS(높이 변화는 31과 같은 REVIEW) |
| 33 | 공개 화면 내려받기(비밀번호 있음) | 1440·390 | ko | 틀린 비밀번호 alert "비밀번호가 맞지 않아요. 다시 넣어 주세요."(401 콘솔 줄은 의도한 요청), 맞으면 열림, 받는 동안 위와 같고 요청은 POST 1번 | PASS |
| 34 | 키보드 Tab 이동 | 1440 | ko | 첨부 패널: 파일 올리기 → (스위치 → 내려받기 → 삭제)×줄, 포커스 링 solid 2px. 공개 화면: 버튼 1 → 버튼 2 → 문서 끝 → 결과물 링크 | PASS |
| 35 | 첨부 삭제 키보드 뒤 포커스 | 1440 | ko | Enter → 확인 → 줄 3→2, 포커스 `H4 첨부 파일 2/5` | PASS |
| 36 | 첨부 목록 오류·다시 시도 | 1440 | ko | 요청 차단 시 "첨부 파일을 불러오지 못했어요…"+다시 시도 44px. 다시 시도 뒤 포커스: 수정 전 `BODY`(FAIL) → `e5228ef` 뒤 `H4 첨부 파일 2/5` | PASS(수정 전 FAIL 확인) |
| 37 | 영어 공개·첨부 화면 | 1440·390 | en | "Download ok.pdf" 버튼 44px, "Attachments", 닫힌 링크 "This link is closed or has expired…", 첨부 패널 버튼 영어·44px | PASS |
| 38 | 빈 상태 | 1440·390 | ko·en | 빈 계정: 묶음·링크·항목·첨부·이력 모두 안내 문구, 가로 넘침 없음 | PASS |
| 39 | 다른 줄 삭제 중 다른 줄 내려받기 등 키보드 복합 시나리오 | — | — | 시험(`createAttachmentActions`)만 있고 브라우저에서 두 줄을 동시에 삭제·내려받기하는 것은 하지 않음 | NOT_RUN |

### 하지 못한 것

| 항목 | 상태 | 이유 |
| --- | --- | --- |
| Safari·iOS Safari·Firefox·Electron·Capacitor 실기기 WebView | NOT_RUN | 이 환경에 Chrome for Testing 하나뿐 |
| 화면 낭독기(`role="status"` 낭독, 올리는 중·받는 중 안내가 두 번 읽히는지) | NOT_RUN | 낭독기 없음. 보이는 글·낭독 영역 개수만 DOM으로 확인 |
| 200% 확대, 다크·세피아·고대비·다른 색 테마, 768·1280px 화면 | NOT_RUN | 이번 확인은 1440·390에 더해 경력 이력만 390~900 사이 7개 폭 |
| 파일 5개 가득·합계 50 MiB 안내, 5 MiB 업로드 | NOT_RUN | 서버 규칙은 백엔드 시험이 다룬다 |
| chrome-devtools MCP | NOT_RUN | Google Chrome 미설치로 실행 불가(playwright-core로 대체) |

## 남은 위험과 승인 필요

- 표의 REVIEW 5행(4종류: 접힌 행 길이, 영어·좁은 폭 PDF·Word 줄바꿈(2행), 줄 상태 문구의 높이 변화, 내보내기 버튼 40px)은 설계 결정이거나 이번 항목 밖이라 고치지 않았다. Task 5에서 backlog에 남긴다.
- 링크 만들기 성공 문구가 "링크 공개 링크를 만들었어요."로 "링크"가 겹쳐 읽힌다(범위 이름 "링크 공개" + "링크를 만들었어요"). 이번 항목 밖의 문구 점검 대상으로 backlog에 남긴다.
- 이 확인은 Chromium 하나이며 위 NOT_RUN을 PASS로 읽으면 안 된다.

## 최종 리뷰 수정(HEAD c5162bf 뒤)

| 확인 | 결과 | 상태 |
| --- | --- | --- |
| 창이 닫힌 뒤 도착한 내려받기 응답 시험이 새 `deferred`를 쓰는지(`save` 가드 `if (current(mine)) save(...)`를 작업 트리에서만 지움) | 가드 제거 시 `pass 30 / fail 1`, `actual: [ [ [Object], 'a.pdf' ] ], expected: []`. 원본으로 되돌려 `git diff`가 비어 있음 | PASS |
| 첨부 삭제 뒤 포커스를 `rescueFocus`로(수정 전 새 시험 `fail 1` → 수정 뒤 통과) | 소스 정규식 시험(브라우저 재확인 안 함) | PASS(소스) / 브라우저 NOT_RUN |
| `node --test --test-concurrency=1 tests/*.test.mjs`, `npm run build:web` | tests 574, pass 574, fail 0 / `✓ built in 1.24s` | PASS |
