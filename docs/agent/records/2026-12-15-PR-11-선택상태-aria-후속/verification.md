# 검증 기록

## Task 5 브라우저 확인 (2026-12-15)

- 실행 환경: macOS(Darwin 27.2), 브랜치 `feat/pr-11-selection-aria` HEAD `9be262b`. 프런트 Vite 개발 서버 127.0.0.1:5173(이 브랜치), 비교용 5174(임시 worktree `3ac0261` = main, 읽기 전용, 확인 뒤 `git worktree remove`로 지움). 격리 MySQL·Redis(`infra/chat/compose.yml`)와 백엔드 `bootRun`(chat-local, 8080)은 커뮤니티 하위 화면(SubPageHeader)에만 썼다. 나머지는 브라우저 로컬 시연 화면이라 백엔드 없이 확인했다.
- 브라우저: chrome-devtools MCP는 이 기기에 Google Chrome이 없어 못 쓴다. playwright-core 1.57(VS Code 확장 폴더, 프로젝트 의존성 아님) + Chrome for Testing 헤드리스(playwright 캐시 `chromium-1234`). 1440×900(마우스)과 390×900(터치)로 확인.
- 시험 계정 1개(가짜 주소 example.test)와 커뮤니티 1개는 격리 개발 DB에만 만들었다. 스크립트·계정·토큰은 저장소에 없다(세션 스크래치 폴더).
- 관리자 화면 2곳(구독/결제 관리, 전체 화면)은 관리자 권한 확인 API 두 개(`/api/admin/stats`, `/api/auth/me`)만 브라우저에서 가짜 응답으로 바꿔 열었다(두 화면의 데이터는 로컬 시연이라 서버를 안 쓴다). 이 가짜 세션 때문에 같은 화면에서 다른 API가 401을 받아 콘솔 오류 26건이 났다. 이 오류는 시험 장치 때문이고 변경한 코드와 무관하다. 두 화면의 aria 값·모양 확인에는 영향이 없다.
- 명령(스크립트는 저장소 밖): 묶음 그룹마다 `run.mjs`(클릭·Enter·Space·화살표·Tab 진입·계산 스타일·포커스 링·컨테이너 스크린샷 해시)를 이 브랜치와 main에서 같은 방식으로 실행. 82개 그룹×폭 단위, 확인 항목 706개 중 704 통과, 실패 2는 시험 기대가 틀린 것(아래 표 B 주)이다.
- 시험 장치 한계: 전환(transition)·애니메이션은 끄고 읽었다. 마우스 호버 상태는 비교하지 않았다.

### 결과 표

| 묶음 | 화면(그룹) | 폭 | 확인한 것 | 결과 |
|---|---|---|---|---|
| A | 통계 보드·카테고리·비교 분석·갓생 리포트(`.filter`) | 1440·390 | 항목을 클릭하면 `aria-pressed`가 그 항목만 true, `.selected` 클래스와 일치. 다른 항목에서 Enter·Space로도 바뀜 | PASS |
| A | 휴지통(설정>휴지통), D-Day, 구독/결제 관리, 전체 화면(`.filter`) | 1440·390 | 같음 | PASS |
| B | 커뮤니티 하위 헤더 `SubPageHeader`: 게시판·챌린지·멤버(+홈 탭으로 이동) 3개 경로 | 1440·390 | 현재 탭에만 `aria-current="page"`(나머지는 속성 없음), 다른 탭을 누르면 이동한 화면의 탭으로 옮겨 감 | PASS |
| B | `/community/ranking`(탭 목록에 없는 화면) | 1440·390 | 현재 탭이 없는 화면이라 `aria-current`도 `.selected`도 없음(일치). 시험의 "정확히 하나" 기대가 이 화면엔 맞지 않아 실패로 나온 것 | REVIEW(기대 수정, 재실행 없음) |
| B | 업무 위키 문서 목록 | 1440·390 | 열린 문서 하나에만 `aria-current="true"`, 다른 문서를 누르면 옮겨 감 | PASS |
| C | `ListFilterBar` 8개 화면 13개 그룹: 할 일(2), 루틴(2), 일정(2), 메모(1), 머니로그(1), 프로젝트 캔버스(3), 업무 위키(1), 주소록(1) | 1440·390 | 클릭·Enter·Space에 aria-pressed가 선택을 따라 바뀜 | PASS |
| C | 알림 사이드 패널(전체/안 읽음) | 1440·390 | 같음. 390에서는 머리글 알림 아이콘이 `display:none`(styles.css 760px 이하, 이 브랜치 변경 아님)이라 코드로 클릭해 열었다 | PASS(주) |
| C | 홈(보기/화면 편집), 기간 요약(`role=group` 이름 "기간"), 업무 리포트(기간) | 1440·390 | 같음 | PASS |
| C | 프로젝트 캔버스 지연만 보기(단일 토글), 카드 모달 라벨(여러 개 켜기) | 1440·390 | 클릭·Enter·Space로 켜고 끌 때 aria-pressed가 켜짐 표시와 일치 | PASS |
| C | 탭 3곳: 자동화·AI, 글양식·화면 구성, 경력·포트폴리오(`role=group`+`aria-pressed`) | 1440·390 | 같음 | PASS |
| D | 글자 크기, 보낼 데이터 범위(AI), 이미지 모양, 공유할 소스(창), 우선순위(카드 창) | 1440·390 | `role=radiogroup`/`radio`, `aria-checked`가 선택 항목만 true, 선택 항목만 `tabindex=0`. 클릭 후 상태 일치 | PASS |
| D | 위 5곳 | 1440·390 | 화살표 ←↑→↓ 4방향 이동·선택 이동·포커스 이동, 양 끝 순환(끝에서 →/↓는 처음, 처음에서 ←/↑는 끝) | PASS |
| D | 위 5곳 | 1440·390 | Tab으로 묶음에 들어가면 선택 항목에 포커스, 다음 Tab은 묶음 밖. Shift+Tab으로 뒤에서 들어가도 선택 항목 | PASS |
| D | 공유할 소스(공유 동의 창), 우선순위(카드 창) | 1440·390 | 화살표로 지나가도 창이 닫히지 않고 주소가 바뀌지 않음 | PASS |
| D | 경력·포트폴리오 공개 범위(`role=group`+`aria-pressed`, radio 아님) | 1440·390 | 클릭·Enter·Space는 값이 바뀌고, 방향키는 값을 바꾸지 않음(로그아웃 상태 화면) | PASS |
| 검토 노트(6) | 보낼 데이터 범위 화살표 | 1440 | 화살표 4번 동안 네트워크 요청 0건(`/api` 포함, 정적 파일 제외). 로컬 저장소 `timeflow.ai.v1`의 `scope`만 바뀜(끝 값 `full`) | PASS |
| 검토 노트(6) | 글자 크기 화살표(→→←←) | 1440·390 | 매번 포커스 항목이 뷰포트 안(`inView` true), 스크롤 위치 0 그대로, 가로 넘침 없음(scrollWidth = 폭). 글자가 작게↔크게(15·16·18px)로 바뀌며 포커스 링이 같은 항목에 계속 보임 | PASS |
| 검토 노트(6) | 우선순위(카드 편집 창) | 1440·390 | 화살표로 초안 값만 바뀜. 입력칸의 ←는 영향 없음. Enter·Space로 창이 닫히지 않음. "취소"는 카드 값 유지, "변경 저장"은 카드 값 반영(보통→낮음) | PASS |
| 모양 | 위 모든 그룹의 선택/비선택 버튼 | 1440·390 | 배경·테두리색·글자색·굵기·글자 크기·그림자·radius·불투명도·너비·높이를 선택 위치마다 main과 비교: 81개 그룹×폭이 같음. 포커스 링(outline 2px solid, offset 2px, 색)도 같음 | PASS |
| 모양 | 통계 카테고리 1440 | 1440 | 계산 스타일은 같고 `.filter` 스크린샷 해시만 다름. 이 브랜치끼리, main끼리 두 번 찍어도 같은 곳이 다르게 나와 렌더 잡음임(같은 버전 둘의 비교에서도 발생) | PASS(주) |
| 포커스 | 포커스 링 | 1440·390 | 키보드 포커스에서 `:focus-visible`이 true이고 outline 2px solid가 보임(스크린샷 `screenshots/pr11-D-env-fontsize-*-focus.png` 등) | PASS |
| 콘솔 | 위 모든 화면 | 1440·390 | 콘솔 오류 0, Vue 경고 0(관리자 두 화면의 401은 위 시험 장치 사유로 제외) | PASS |
| 낭독기 | 화면 낭독기 실제 안내 | - | 이 환경에서 못 함 | NOT_RUN |
| 브라우저 | Safari·iOS Safari·Firefox·실기기·Electron·Capacitor | - | Chrome for Testing 하나뿐 | NOT_RUN |
| 확대 | 200% 확대 | - | 점검 안 함 | NOT_RUN |
| 터치 | `.filter` 버튼 높이 36px(데스크톱·390 모두, main도 같음) | 1440·390 | DESIGN.md 터치 44px 목표에는 못 미치나 이 브랜치가 바꾼 것이 아니다. 별도 정리 대상 | REVIEW |
| 접근성 | 390px에서 머리글 알림·검색·멘션 아이콘이 `display:none`(styles.css:340, `.actions .icon`)이라 알림 패널을 열 수단이 없어 보임(`/notifications` 화면은 별도) | 390 | 이 브랜치 변경 아님, main도 같음 | REVIEW |
| 모양 | 홈 390에서 떠 있는 채팅 버튼이 "화면 편집" 버튼 일부를 가림(스크린샷 확인) | 390 | 이 브랜치 변경 아님(레이아웃 불변). 별도 확인 대상 | REVIEW |

- 표 집계: PASS 21행(PASS 19, PASS(주) 2), REVIEW 4행(main도 같은 3행 + 기대를 고친 `/community/ranking` 행), NOT_RUN 3행, FAIL 0행. 706개 확인 항목 중 704개 통과, 2개는 `/community/ranking` 시험 기대가 틀려서 실패로 나왔다. 그 기대를 고친 뒤 이 항목을 따로 다시 돌리지는 않았고 화면 값(aria·클래스 모두 없음, 서로 일치)을 읽은 해석에 근거한다. 그러므로 이 행은 PASS로 세지 않고 REVIEW(기대 수정, 재실행 없음)로 센다.
- 변경한 코드: 없음(결함을 찾지 못해 이 Task에서 코드 변경·커밋 없음).
- 코드가 바뀌지 않아 `node --test`·`npm run build:web`은 이 Task에서 다시 돌리지 않았다(Task 4 보고: 606 통과, 빌드 성공) → 이 Task 범위 N/A.
- 보안: N/A — 입력·인증·권한·소유권·업로드·DB 쿼리 변경 없음.
- 웹 접근성: 위 표의 범위만 확인. KWCAG 전체 점검 아님.
- 오탐 제외: 없음.
- 뒷정리: 내가 켠 Vite 5173·5174, 백엔드 8080을 포트로 확인해 끔. 임시 worktree 제거. `docker compose -f infra/chat/compose.yml stop`(down 아님). Docker Desktop은 내가 켰으므로 종료(그 사이 자동으로 올라온 기존 컨테이너 `tk_relay`도 같이 멈춤).

## 문서·전체 검증 (Task 6, 2026-12-15)

브랜치 `feat/pr-11-selection-aria`, 코드 HEAD `9be262b`. macOS(Darwin 27.2), Node v26.13.1. 백엔드 시험은 H2·MockMvc다(실제 MySQL·Redis 결과가 아니다).

| 명령 | 종료 코드 | 결과 | 상태 |
| --- | --- | --- | --- |
| `cd frontend && node --test --test-concurrency=1 tests/*.test.mjs` | 0 | tests 606, pass 606, fail 0(실측은 묶음 A 582 → B·C 594 → D 606개. 574개는 582−8로 계산한 값이며 시작 시점 전체 시험은 실행하지 않음) | PASS |
| `cd frontend && npm run build:web` | 0 | `✓ built in 1.73s`(500 kB 초과 청크 경고만, 기존과 같음) | PASS |
| `git diff --stat 3ac0261..9be262b -- backend docs/api`(코드 커밋 범위) | 0 | 출력 없음 = `backend/`·`docs/api/` 무변경. 같은 범위의 변경은 `frontend/src` 22개 .vue 파일과 `dictionary.mjs`, 새 시험 1개 | PASS |
| `bash .claude/skills/timeflow-dev-cycle/scripts/verify.sh` | 0 | backend 430개(`./gradlew test --console=plain --rerun-tasks`, 종료 코드 0), frontend 606/606, `build:web`, `frontend-api-contract.mjs --check`, `verify_documentation.py`, `verify_agent_kit.py` 모두 종료 코드 0 | PASS |
| `python3 scripts/docs/verify_documentation.py`(07·10·backlog·이 폴더를 고친 뒤 단독 재실행) | 0 | `errors: []`, markdownFiles 69, localLinks 1078, fragmentLinks 492 | PASS |
| `python3 -B scripts/verify_agent_kit.py`(같은 시점) | 0 | `PASS: Codex 스킬 11종, 필수 문서·로컬 링크·Python 구문 및 고유 49/28/33 항목 확인` | PASS |

- 알려진 간헐 실패 `TimerRecordingTest.serverInstantsAreMillisecondsSoTargetEndIsExact`(07 RUN-308)는 이번 `verify.sh` 실행에서는 실패하지 않고 430개에 포함돼 통과했다. 원인은 확인하지 않았으므로 안정됐다는 뜻이 아니다. 이 변경은 `backend/`를 바꾸지 않았다.
- 새 시험 32개의 수정 전 실패(RED): 묶음 A 8/8, 묶음 B·C 12/12, 묶음 D 12/12(각 Task 보고의 수정 전 소스 실행). 이번 Task에서는 수정 전 소스를 다시 실행하지 않았고, 위 수는 그 보고에 근거한다.
- 문서 검사: 위 두 python 검사는 문서 구조·링크·키트 구성 확인이며 앱의 접근성·보안 통과를 뜻하지 않는다.
- 보안: N/A — 입력·인증·권한·소유권·업로드·DB 쿼리 변경 없음(속성과 시험만). 웹 접근성: 위 Task 5 표의 범위만 확인했고 KWCAG 전체 점검이 아니다. 오탐 제외: 없음.
- 바꾼 문서: `docs/dev-docs/07-…`(v1.123 → v1.126, RUN-309와 검토 보정 2회, 수정일 2026-12-15), `docs/dev-docs/10-…`(v1.90 → v1.92, 검토 보정 1회, 1-2절 PR-11 행·7-2절 행), `docs/releases/backlog.md`(IMP-033 신규, 목차·변경 서술 갱신, 수정일 2026-12-15), 이 폴더. `docs/dev-docs/01-…`은 PR-11 후속 문장이 없어 그대로(원본과 10이 어긋나지 않음). 서버 코드·`docs/api`·Flyway·의존성은 건드리지 않았다.
- 문서에 적은 수는 소스·보고에서 다시 확인했다: 묶음 수(a 16·b 5·c 3·e 2 = 26, 22개 파일)는 `git diff --stat 3ac0261..9be262b`의 .vue 22개와 Task 보고의 묶음 표로 맞췄고, `git log 3ac0261..HEAD`의 커밋 3개 제목과 일치한다.
