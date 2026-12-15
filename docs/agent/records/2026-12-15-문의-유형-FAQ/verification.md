# 검증 기록

## Task 5 브라우저 확인 (2026-12-15)

- 환경: macOS(Darwin 27.2), 브랜치 `feat/support-ticket-types`(확인 시작 HEAD 9b9bebf, 결함 수정 뒤 948fdd2). Vite 127.0.0.1:5173, 백엔드 `bootRun`(chat-local) 8080, 격리 MySQL·Redis(`infra/chat/compose.yml`). 브라우저는 playwright-core(VS Code 확장 폴더, 프로젝트 의존성 아님)+Chrome for Testing 헤드리스. chrome-devtools MCP는 Google Chrome이 없어 못 씀. 1440×900(마우스)·390×900·320×900(터치). 전환·애니메이션은 끄고 읽음.
- 시험 계정(격리 개발 DB에만, 가짜 주소 `@example.test`, 비밀번호·토큰은 저장소에 없음): 일반 사용자 1개, 운영·CS 관리자 1개. 모두 앱의 `POST /api/auth/signup`으로 만듦.
- 관리자 권한: 서버는 `/api/admin/**`에 `hasRole("ADMIN")`(users.role)을 요구하고 화면 메뉴·검사는 `user_role` 역할 행(`UserRoleStore`)을 본다. 앱에 역할을 주는 API가 따로 없어 격리 개발 DB 컨테이너에서 직접 SQL 두 개를 실행함: `INSERT INTO user_role (user_id, role, granted_by, granted_at) VALUES (<시험 관리자 id>, 'ADMIN_OPS', NULL, now(6))`, `UPDATE users SET role='ADMIN' WHERE email='<시험 관리자 주소>'`. 결과 `/api/auth/me`의 roles는 `["ADMIN_OPS"]`(최고 관리자 아님)이고 `/api/admin/tickets`는 200. 운영 DB·다른 계정은 건드리지 않음.
- 옛 문의 시험 자료(격리 개발 DB `feature_record`, kind `TICKET`): 시험 사용자 소유 3행을 SQL INSERT로 직접 만듦(payload의 category가 `"결제 문의"`(자유 글자)·`""`(빈 글자)·키 없음). 그리고 이 DB에는 2026-11-22에 이미 있던 실제 옛 행 2개(다른 계정, category `"기능 문의"`·`"버그 신고"`)가 있어 같이 확인함. 변경 없이 읽기만 함.
- 시험 장치 한계: 네트워크 실패(`route.abort`)와 400 응답(`route.fulfill`)은 요청 가로채기로 만든 것이다. 서버가 실제로 400을 주는 경우는 아래 "변조 category" 행에서 실제 서버로 따로 확인함. 콘솔 오류 계수는 이 주입으로 생긴 "Failed to load resource" 메시지를 제외함(주입 전 0건을 먼저 확인).

### 결과 표

| 항목 | 화면 | 폭 | 확인한 것 | 결과 |
|---|---|---|---|---|
| FAQ 구조 | 사용자 고객지원 | 1440·390·320 | 질문 6개, 처음 모두 `aria-expanded="false"`·답 `hidden`·마커 `+` | PASS |
| FAQ 열고 닫기 | 같은 화면 | 1440·390·320 | 클릭으로 열면 그 항목만 true·답 보임·마커 `−`, 다시 누르면 닫힘. Enter·Space로도 토글. 여러 개 동시 열림(6개 모두 열기) | PASS |
| FAQ 요청 | 같은 화면 | 1440·390·320(ko·en) | 토글하는 동안 `/api` 요청 0건 | PASS |
| FAQ 터치 높이 | 같은 화면 | 1440·390·320 | 질문 버튼 최소 44px(제목이 두 줄이면 58px) | PASS |
| FAQ 포커스 링 | 같은 화면 | 1440·390·320 | 키보드 포커스에서 `:focus-visible` true, outline 2px solid accent, offset 2px | PASS |
| FAQ 가로 넘침 | 같은 화면(6개 모두 열림) | 1440·390·320(ko·en) | scrollWidth = clientWidth(1440·390·320) | PASS |
| FAQ 영어 | 같은 화면 | 1440·390·320 | 질문·답이 영어로 나오고 줄바꿈만 늘어남(질문 높이 44→58px), 잘림·넘침 없음. 6번째 질문이 "Contact us message"라 쓰고 버튼은 "Ask a question"이라 같은 기능의 영어 이름이 둘이다(기존 사전 용어 그대로) | PASS(주) |
| 로그아웃 상태 | 사용자 고객지원 | 1440·390·320 | FAQ 6개 보임·열림, 1:1 문의 자리는 안내문+로그인 링크(`/auth/login`), 유형 radio·폼 없음, `/api` 요청 0건, 콘솔 오류·경고 0 | PASS |
| 유형 radiogroup 구조 | 문의 폼 | 1440·390·320(ko·en) | `role=radiogroup` `aria-label` "문의 유형"(영어 "Type of question"), radio 3개, 처음 일반 문의가 `aria-checked=true`·`.selected`·`tabindex=0`, 나머지 -1 | PASS |
| 유형 화살표 | 문의 폼 | 1440·390·320 | →→→←←↑↓↓ 순서에서 선택이 1·2·0·2·1·0·1·2로 이동(양 끝 순환), 포커스와 `aria-checked`·`.selected`가 같은 항목 | PASS |
| 유형 화살표 요청 | 문의 폼 | 1440·390·320 | 화살표 동안 요청 0건 | PASS |
| 유형 Tab | 문의 폼 | 1440·390·320 | Shift+Tab으로 들어가면 선택 항목(두 번째 선택 상태에서 확인)에 포커스, 다음 Tab은 제목 입력(묶음 밖) | PASS |
| 유형 포커스 링 | 문의 폼 | 1440·390·320 | 유형 버튼 `:focus-visible` true, outline 2px solid accent, offset 2px | PASS |
| 유형 높이 | 문의 폼 | 1440·390·320 | 수정 뒤 모든 폭 51px(≥44). 수정 전 320px에서는 72px(한글)·135px(영어)로 글자가 여러 줄 | PASS |
| 선택 모양(Q-33) | 문의 폼 | 1440·390·320 | 선택: 테두리 1px accent(rgb 47,93,70)+안쪽 1px 링(inset box-shadow, 합쳐 2px 윤곽)+옅은 틴트 배경(rgb 약 234,239,237). 비선택: 테두리 1px hairline(rgb 225,221,212), 흰 배경, 그림자 없음. 글자 굵기는 둘 다 400. 보통 모드에서의 구분 근거와 한계는 아래 주 참고. 체크 표시 글자는 없다(DESIGN.md 4장 "선택 상태는 체크 아이콘·손잡이·레이블로도 확인"과 비교하면 체크가 없어 열린 문제). 스크린샷 `screenshots/support-form-ko-1440.png`·`support-form-ko-320.png`·`support-type-focus-*` | REVIEW |
| 유형 영어 줄바꿈 | 문의 폼 | 390·320(en, 수정 전) | 세 열이 좁아 "Improvement"가 "Improvem/ent", "General question"이 "Gener/al/questi/on"처럼 단어 중간에서 끊김(가로 넘침은 없음) | FAIL(수정함) |
| 유형 영어 줄바꿈(수정 뒤) | 문의 폼 | 390·320(en·ko), 761~1280(en·ko 측정) | 760px 이하는 한 열(버튼 너비 316/246px, 높이 51px, 줄바꿈 없음). 761px 이상은 세 열이고 가장 좁은 761px에서 버튼 133px, 영어는 단어 사이에서만 줄이 바뀜. 스크린샷 `support-form-en-390.png` | PASS |
| 유형별 안내 | 문의 폼 | 1440·390·320 | 유형마다 내용 칸 안내·placeholder가 바뀌고 textarea `aria-describedby="support-body-hint"`로 연결. 버그 제보 안내는 "무엇을 하다가 → 어떤 일이 생겼는지 → 기대한 결과" 순서와 자동 첨부 없음 문장 | PASS |
| 빈 입력 | 문의 폼 | 1440·390·320 | 보내기 버튼 비활성, 강제 클릭해도 요청 0건. 공백만 넣어도 비활성 | PASS |
| 보내기 성공(유형별) | 문의 폼+내 문의 | 1440·390·320(ko·en) | 일반·버그·개선 각각 요청 정확히 1건(`POST /api/support/tickets`), 본문 category가 고른 값(GENERAL·BUG·IMPROVEMENT), 보낸 뒤 폼이 닫히고 내 문의에 유형 이름표(윤곽)+상태 이름표(채움) 표시, 다시 열면 유형 일반 문의·제목 빈 상태로 초기화. 서버 저장값은 `GET /api/admin/tickets`로도 확인(BUG) | PASS |
| 보내기 실패(네트워크) | 문의 폼 | 1440·390·320(ko·en) | 요청 abort 시 실패 문구("쓴 내용은 그대로 두었으니…", 영어 "What you wrote was kept…"), 제목·본문(줄바꿈 포함)·선택한 유형 그대로, 요청 1건 | PASS |
| 보내기 실패(서버 400) | 문의 폼 | 1440·390·320(ko·en) | 400 응답 가로채기 시 문구("제목은 200자, 내용은 20,000자까지…"), 입력·유형 유지. 단 이 문구는 category 오류에도 같은 글이 나온다(화면은 category를 항상 목록 안의 값으로 보내 이 경로에 닿지 않음). | PASS(주) |
| 옛 문의(사용자 화면) | 내 문의 | 1440·390·320(ko·en) | 자유 글자("결제 문의")·빈 글자·키 없음 3건 모두 유형 이름표 "일반 문의"(영어 "General question") | PASS |
| 변조 category(실제 서버) | 페이지에서 fetch | 1440 | `bug`·빈 글자·`결제 문의`·숫자 5·` BUG ` 모두 400(`category 값을 확인해주세요.`·숫자는 `category는 문자열이어야 합니다.`), category 생략은 201로 `GENERAL` 저장. 추가로 API 직접 호출에서 `null`도 GENERAL | PASS |
| 관리자: 구조·이름표 | /admin/cs(운영·CS 계정) | 1440·390·320(ko·en) | "처리 상태 거르기"·"유형 거르기" 두 `role=group`, 유형 거르기 항목 전체·일반 문의·버그 제보·개선 요청, 모든 행에 유형 이름표(윤곽)+상태 이름표(채움) 2개 | PASS |
| 관리자: 유형 거르기 | /admin/cs | 1440·390·320(ko·en) | 클릭마다 `aria-pressed`가 그 항목만 true이고 `.selected`와 일치, 보이는 행이 모두 그 유형. 유형별 20·11·10건 합 41건 = 전체. 클릭 동안 요청 0건 | PASS |
| 관리자: 옛 문의 | /admin/cs | 1440·390·320(ko·en) | 시험 3건과 이미 있던 실제 옛 행 2건("기능 문의"·"버그 신고")이 모두 일반 문의 거르기에 나오고, 버그 제보 거르기에는 안 나옴 | PASS |
| 관리자: 상태 AND 유형 | /admin/cs | 1440·390·320(ko·en) | 개선 요청 AND 답변 완료 → 행 0건과 "이 조건의 문의가 없어요. 다른 상태나 유형을 골라 보세요."(영어 "No questions match. Choose another status or type."), 전체로 돌리면 처음 목록과 같은 순서 41건 | PASS |
| 관리자: 답변 흐름 | /admin/cs 답변 모달 | 1440 | 버그 제보 행을 답변 완료로 저장하면 `PUT /api/admin/tickets/{id}` 1건, 이름표 "버그 제보"·"답변 완료" 유지, 서버에서 category=BUG·status=ANSWERED 그대로, 상태(답변 완료) AND 유형(버그 제보) 거르기에 나옴 | PASS |
| 관리자: 수치 | /admin/cs | 1440·390·320 | 전체 문의 41, 거르기를 바꿔도 수치 불변(전체 41·미답변 41→답변 저장 뒤 40·초과 5는 답변으로만 변함) | PASS |
| 관리자: 거르기 높이 | /admin/cs | 1440·390·320 | 상태·유형 거르기 버튼 높이 36px(터치 44 목표 미달). 기존 `.filter` 공용 규칙이라 상태 거르기도 같음(PR-11 기록 REVIEW와 같은 사항) | REVIEW |
| 관리자: 선택 모양 | /admin/cs | 1440·390·320 | 선택 항목: 흰 배경·글자 굵기 600·1px 테두리(rgb 118,123,114), 비선택: 투명 배경·500·투명 테두리. 색만이 아님(배경·굵기·테두리) | PASS |
| 관리자: 포커스 링 | /admin/cs | 1440·390·320 | 유형 거르기 버튼 `:focus-visible` outline 2px solid | PASS |
| 관리자: 가로 넘침 | /admin/cs(영어 포함) | 1440·390·320 | scrollWidth = clientWidth. 320 영어에서 두 거르기 묶음과 새로 불러오기가 줄바꿈되어 모두 보임, 이름표 "General question"+"Received"가 한 줄에 들어감 | PASS |
| 콘솔 | 모든 위 화면 | 1440·390·320 | 실패 주입 전 오류·경고 0, Vue 경고 0. 주입한 실패(abort·400)가 남긴 "Failed to load resource" 메시지만 있음 | PASS |
| 스크린샷 | - | - | `screenshots/support-*.png` 63장(untracked) | - |
| 브라우저 | Safari·iOS Safari·Firefox·실기기 | - | Chrome for Testing 하나뿐 | NOT_RUN |
| 낭독기 | 화면 낭독기 | - | 이 환경에서 못 함 | NOT_RUN |
| 확대 | 200% 확대 | - | 점검 안 함 | NOT_RUN |
| 태블릿 | 600~1024px 전체 화면 | - | 유형 선택 버튼의 너비·줄바꿈만 761~1280에서 측정, 화면 전체는 보지 않음 | NOT_RUN |

- 선택 모양(Q-33) 주(2026-12-16 정정): 보통 모드(1440·390·320, Chrome for Testing)에서는 테두리 색 + 안쪽 1px 고리(합쳐 2px 윤곽, 두께 차이) + 옅은 배경으로 구분함(위 계산 스타일 측정). 강제 색상·고대비 모드는 측정하지 않았다(NOT_RUN): 소스에 `forced-colors` 규칙이 없고(`grep -rn "forced-colors\|prefers-contrast" frontend/src` 결과 없음) 안쪽 고리는 `box-shadow`라 그 모드에서 지워질 수 있으며, 그러면 `aria-checked` 외 시각 단서가 없다(체크 표시 없음) → REVIEW. 이 모양을 쓰는 공용 `.policy-row` 버튼 라디오 묶음은 소스에서 `CommunityCreateModal.vue` 2곳(공개 설정·가입 정책)과 이 화면 1곳으로 확인했다(`AdminSettingsView.vue`의 `.policy-row`는 scoped dl 줄이라 다른 것이다).

### 결함과 수정

- 결함 1(FAIL → 수정): 영어 화면 390·320px에서 유형 선택 세 열이 좁아 단어가 중간에서 끊김. 원인은 `SettingsSupportView.vue`의 scoped `.type-row { grid-template-columns: repeat(3, …) }`가 공용 `interaction.css`의 `.policy-row`(760px 이하 한 열) 규칙을 덮어쓴 것. 수정: 세 열을 `@media (min-width: 761px)`에만 걸어 760px 이하는 공용 한 열 규칙을 따르게 함. 새 토큰·hex·radius·간격 없음.
- 시험: `tests/support-ticket-types-view.test.mjs`에 "유형 선택 세 열은 760px 이하에서 공용 한 열 규칙을 덮어쓰지 않는다" 추가(scoped CSS는 SSR로 그릴 수 없어 `<style scoped>` 소스를 본다). RED: 수정 전 `pass 6 / fail 1`("세 열 규칙이 min-width 761px 미디어 쿼리 안에 있어야 함"). GREEN: 수정 뒤 `pass 7 / fail 0`. 실제 효과는 브라우저에서 390·320(ko·en)과 761~1280(en·ko) 측정으로 다시 확인.
- 커밋: 948fdd2 `fix: 문의 유형 선택이 좁은 화면에서 영어 단어를 중간에서 끊지 않도록 760px 이하는 한 열로 둔다`.

### 명령·결과(코드가 바뀐 뒤)

| 명령 | 종료 코드 | 결과 | 상태 |
|---|---|---|---|
| `cd frontend && node --test --test-concurrency=1 tests/*.test.mjs` | (파이프 출력에서 종료 코드 칸이 비어 `fail 0`으로 판정) | tests 633, pass 633, fail 0, cancelled 0, skipped 0 | PASS |
| `cd frontend && npm run build:web` | 0 | `✓ built in 1.26s`(청크 크기 경고만, 기존과 같음) | PASS |

- 보안: 서버 소스 변경 없음. 변조 category 400·소유자 격리는 위 표(변조 행·관리자 답변 행)에서 실제 서버로 확인한 범위만 PASS. 웹 접근성: 위 표의 범위만 확인했고 KWCAG 전체 점검이 아님.
- 오탐 제외: 없음.
- 남은 열린 문제: (1) 유형 선택(사용자)에 체크 표시 글자가 없음(REVIEW, 설계 결정 필요: 공용 `.policy-row` 전체와 같이 판단). (2) 관리자 거르기 버튼 36px(공용 `.filter`). (3) 서버 400 문구는 제목·내용 길이 안내 하나뿐이라 category 400이면 문구가 맞지 않음(화면이 항상 올바른 값을 보내 도달하지 않음).

## 문서·전체 검증(Task 6, 2026-12-16)

- 환경: macOS(Darwin 27.2), Node v26.13.1(프로젝트 요구 Node >=22.12), JDK 17.0.21. HEAD `948fdd2`(코드), 이후는 문서 변경만. Docker는 켜지 않았다(`verify.sh`의 백엔드는 H2).
- 07 RUN-310에 쓴 자동 결과의 출처다. 계산한 값은 따로 표시한다.

| 명령 | 종료 코드 | 결과 | 상태 |
|---|---|---|---|
| `bash .claude/skills/timeflow-dev-cycle/scripts/verify.sh` (1. 첫 실행, 문서 변경 전) | 1 | 아래 여섯 줄 중 백엔드만 실패 | FAIL(간헐 시험 1개, 아래) |
| `backend`: `./gradlew test --console=plain --rerun-tasks` (위 실행 안) | 1 | 433개 중 1개 실패: `TimerRecordingTest.serverInstantsAreMillisecondsSoTargetEndIsExact`(`TimerRecordingTest.java:47`, `ApiException`) | FAIL |
| `frontend`: `node --test --test-concurrency=1 tests/*.test.mjs` | 0 | tests 633, pass 633, fail 0, cancelled 0, skipped 0 | PASS |
| `frontend`: `npm run build:web` | 0 | `✓ built in 1.29s`(500 kB 초과 청크 경고만, 기존과 같음) | PASS |
| `frontend`: `node scripts/frontend-api-contract.mjs --check` | 0 | Verified 349 operations and 229 schemas | PASS |
| `python3 scripts/docs/verify_documentation.py` (문서 변경 전) | 0 | errors [] | PASS |
| `python3 -B scripts/verify_agent_kit.py` (문서 변경 전) | 0 | Codex 스킬 11종, 필수 문서·로컬 링크·49/28/33 항목 확인 | PASS |
| (2) `backend`: `./gradlew test --console=plain --rerun-tasks --tests '*TimerRecordingTest*'` 3번 | 0, 0, 0 | 모두 BUILD SUCCESSFUL | PASS |
| (2) `backend`: `./gradlew test --console=plain --rerun-tasks` (전체 다시, 클래스 3번 다음) | 0 | BUILD SUCCESSFUL, test-results XML 합계 433개, `SupportTicketFlowTest` 5개(실패·오류·건너뜀 0) | PASS |
| `bash .claude/skills/timeflow-dev-cycle/scripts/verify.sh` (3. 문서 변경 뒤 한 번 더) | 0 | 백엔드 433개, 프런트 633/633, 빌드·계약 검사·`verify_documentation.py`·`verify_agent_kit.py` 모두 종료 코드 0, 여섯 줄 모두 PASS(이때 간헐 실패는 나오지 않음) | PASS |
| `frontend`: `node scripts/api-inventory.mjs --check` | 0 | API inventory verified: 349 routes | PASS |
| `git diff --stat 08cfd6c..948fdd2 -- backend/src/main/resources` | 0 | 출력 없음(Flyway·리소스 무변경). `backend/`에서 바뀐 파일은 `FeatureInput.java`와 `SupportTicketFlowTest.java` 둘 | PASS |
| `git diff --check -- docs` (07·10·README·설계 17·backlog 수정 뒤) | 0 | 출력 없음 | PASS |
| `python3 scripts/docs/verify_documentation.py` (07·10·README·설계 17·backlog·이 폴더 수정 뒤) | 0 | markdownFiles 69, localLinks 1082, fragmentLinks 493, errors [] | PASS |
| `python3 -B scripts/verify_agent_kit.py` (같은 시점) | 0 | 위와 같은 PASS 줄 | PASS |

- 백엔드 간헐 실패를 있었던 순서대로 적는다. (1) `verify.sh` 첫 실행에서 위 시험 1개가 실패해 `verify.sh`는 종료 코드 1이었다(`TimerRecordingTest.java:47`의 `service.finish`에서 `ApiException`). (2) 곧바로 같은 클래스를 3번, 백엔드 전체를 1번 다시 돌렸고 모두 종료 코드 0이었다. (3) 문서를 고친 뒤 `verify.sh`를 한 번 더 돌렸을 때는 종료 코드 0이었다. 코드가 같은데 결과가 달랐으므로 그 시험은 여전히 불안정한 것으로 읽는다. 이전 RUN(RUN-301·RUN-305·RUN-306·RUN-308)에도 같은 시험의 간헐 실패가 적혀 있고, RUN-307은 같은 시험의 실패를 main(`9f18100`, 임시 워크트리)에서도 재현했다고 적었다. 원인은 아직 확인하지 않았다. 이번 `backend/` 변경은 `FeatureInput.java`의 TICKET 분기와 `SupportTicketFlowTest.java`뿐이고 타이머 코드는 바뀌지 않았다. 그러나 원인을 모르므로 "안정됐다"고 쓰지 않는다.
- 첫 `verify.sh`의 문서 검사 두 줄은 이 작업의 문서 변경 전에 돈 것이라, 변경 뒤 결과는 위 표 마지막 두 줄이다.
- 계산한 값(측정 아님): 프런트 633 − 606 = 27, 백엔드 433 − 430 = 3. 기준 606·430은 07 RUN-309의 기록값이다.
- 브라우저 표는 위 "Task 5"의 것을 옮겼고 이번에 다시 재지 않았다(브라우저·Docker를 켜지 않음). 결과 행을 다시 센 값: PASS 30, PASS(주) 2, FAIL(수정함) 1, REVIEW 2, NOT_RUN 4, 판정 없음 1(스크린샷 행), 합계 40.
- 문서 쪽 확인: 07 v1.127(RUN-310, TS-49 확장), 10 v1.93(7-2절 행), dev-docs README v1.120(07·10 버전 칸), 설계 17 v1.3(3-2절 구현 상태 열, 7절), backlog 수정일 2026-12-16(IMP-034와 하단 서술). `docs/api`(`openapi.json`·`specification.md`)는 `b3245ab`의 변경을 읽어 확인만 했다: TICKETCreate의 `category`는 enum GENERAL·BUG·IMPROVEMENT, TICKETResponse의 `category`는 예전 자유 글자 때문에 enum이 아니다. Update·Upsert 스키마에도 같은 enum이 들어갔고 `specification.md` 제약 칸은 생성기 고정 문구("기능 규약 참조")다(backlog IMP-034 (17)). 틀린 곳은 찾지 못했다.
- 오탐 제외: 없음. SW 49·웹 28·OWASP·KWCAG 전체 점검은 하지 않았다(NOT_RUN).
