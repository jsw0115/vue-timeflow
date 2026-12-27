# 바로 개발할 수 있는 항목과 서브에이전트 프롬프트 (2026-12-27)

기준은 `main`의 `909c81ab`다. 외부 계약, 운영 서버, 실제 기기, 사용자 결정 없이 시작할 수 있는 항목만 골랐다. 각 항목의 현재 상태는 이 커밋의 소스에서 확인했다.

- [1. 조율자에게 붙여 넣을 프롬프트](#1-조율자에게-붙여-넣을-프롬프트)
- [2. 항목과 순서](#2-항목과-순서)
- [3. 공통 규칙](#3-공통-규칙)
- [4. 1차 프롬프트](#4-1차-프롬프트)
- [5. 2차 프롬프트](#5-2차-프롬프트)
- [6. 3차 프롬프트](#6-3차-프롬프트)
- [7. 검토 프롬프트](#7-검토-프롬프트)
- [8. 이번에 뺀 항목](#8-이번에-뺀-항목)

## 1. 조율자에게 붙여 넣을 프롬프트

새 세션이나 지금 세션에 아래 글을 그대로 붙여 넣는다. 일부만 하려면 첫 줄의 범위를 바꾼다(예: "1차만", "P1과 P2만").

```text
docs/superpowers/plans/2026-12-27-ready-work-prompts.md의 1차, 2차, 3차를 서브에이전트로 개발해줘.
너는 조율자다. 제품 코드는 서브에이전트가 고치고, 너는 나누기, 합치기, 전체 확인, 문서를 맡는다.

준비
1. 문서 전체와 CLAUDE.md, AGENTS.md를 읽는다. git status가 깨끗한지, 작업 브랜치가 최신 main을 담고 있는지 확인한다.
2. 문서의 "현재 상태"가 지금 소스와 다른 항목이 있으면 그 항목의 프롬프트를 고친 뒤 시작한다. 이미 끝난 항목은 뺀다.
3. python3 scripts/start_task.py --task ready-work 로 작업 기록을 만든다.

차수마다 반복
4. 항목마다 작업 폴더를 만든다.
   git worktree add .claude/worktrees/P1 -b wt/P1 HEAD
   ln -s "$PWD/frontend/node_modules" .claude/worktrees/P1/frontend/node_modules
   심볼릭 링크를 쓸 수 없는 환경이면 그 폴더의 frontend에서 npm ci를 실행한다.
5. 서브에이전트(general-purpose)를 항목마다 하나씩 띄운다. 동시에 최대 4개, 서버 코드를 고치는 항목은 동시에 최대 2개다.
   프롬프트는 이렇게 준다. <ID>와 <절대 경로>만 바꾼다.
   "작업 폴더는 <절대 경로>다. 이 폴더 안에서만 읽고 고친다. docs/superpowers/plans/2026-12-27-ready-work-prompts.md의 '3. 공통 규칙'과 '<ID>' 절을 처음부터 끝까지 읽고 그대로 수행한다. 끝나면 공통 규칙의 보고 양식으로 답한다."
6. 모두 끝나면 보고만 믿지 말고 커밋의 diff를 직접 읽는다. 맡은 파일 밖을 고쳤으면 이유를 확인한다.
7. 작업 브랜치에 하나씩 병합한다. 번역 사전과 시험 파일의 충돌은 양쪽을 모두 남긴다.
8. "7. 검토 프롬프트"로 검토 에이전트를 차수마다 하나 띄운다. 확인한 결함은 그 항목을 맡았던 에이전트에게 돌려보낸다.
9. 전체 화면 시험, 서버 시험, npm run build:web을 실행한다. 모두 통과해야 다음 차수로 간다.
10. 다음 차수의 작업 폴더는 합친 HEAD에서 새로 만든다. 끝난 폴더는 git worktree remove로 지운다.

마무리
11. 격리 DB와 chat-local 서버를 띄우고 바뀐 화면을 실제 브라우저에서 1280, 390, 320px로 확인한다. 로그인, 로그아웃, 빈 계정, 서버 오류 상태를 모두 본다. 내가 띄운 프로세스만 끝낸다.
12. 실제 자료로 바뀐 숨긴 화면을 메뉴에 올린다. frontend/src/features/start/personas.mjs의 MENU_STATUS에서 /events/templates, /stats/daily, /stats/category, /stats/compare, /diary/summary 가운데 끝난 것만 지우고 menu-model, persona-start, shell-layout 시험을 맞춘다.
13. 문서를 맞춘다. 대상은 docs/releases/backlog.md, docs/dev-docs의 03, 04, 07, 11, 13, docs/design/12, 바뀐 API가 있으면 docs/api다. 03에서 이미 고쳤는데 옛 상태로 남은 네 행(갓생 리포트 안내, 열람 기록 예시, D-Day 알림 시점, 닫힌 계정의 자료 지우기)도 고친다. DEC, RUN, IMP 번호는 너만 정한다.
14. 의미 단위로 커밋하고 이 세션의 작업 브랜치에만 푸시한다. PR은 내가 요청할 때만 만든다.

끝나면 항목마다 바뀐 점, 실행한 명령과 결과, 내가 확인할 결정("정해 둔 기준")을 표로 보여줘. 실행하지 않은 확인은 NOT_RUN으로 적는다.
```

## 2. 항목과 순서

같은 차수의 항목은 서로 다른 제품 파일을 고친다. 뒤 차수는 앞 차수를 합친 뒤에 시작한다.

| 차수 | ID | 할 일 | 서버 | 화면 | 먼저 끝나야 할 것 |
| --- | --- | --- | --- | --- | --- |
| 1차 | P1 | 반복 일정을 나누다 시간 초과했을 때 일정이 두 개 생기는 결함 | - | O | - |
| 1차 | P2 | 관리자 공지·콘텐츠의 공개 전환 충돌, 가입 닉네임 길이, 관리자 계정 만들기 충돌 | O | O | - |
| 1차 | P3 | 통계의 기반(실제 기록의 분류, 집계 도우미, 도넛 색) | O | O | - |
| 1차 | P4 | 일정 템플릿을 계정에 저장하고 적용 | - | O | - |
| 1차 | P5 | 다이어리의 달력, 플래너 항목, 이번 주 요약, 기간 요약 | - | O | - |
| 1차 | P6 | 플래너 기본 보기를 계정에 저장 | - | O | - |
| 1차 | P7 | 카테고리 관리를 계정에 저장 | O | O | - |
| 2차 | P8 | 주간 플래너, 월간·연간 플래너의 남은 예시 수치 | - | O | P3 |
| 2차 | P9 | 일간·카테고리·비교 통계 | - | O | P3 |
| 2차 | P10 | 통계 보드의 남은 포틀릿, 갓생 리포트 | - | O | P3 |
| 2차 | P11 | 기록을 쓸 때 내 카테고리에서 고르기 | - | O | P4, P7 |
| 3차 | P12 | 화면을 옮긴 뒤 실패한 삭제 알림 | - | O | P11 |
| 3차 | P13 | 통합 검색에서 경력·포트폴리오·지원 기록 찾기 | O | O | - |

급한 순서로 하나씩 한다면 P1, P2, P3, P9, P8, P7, P11, P4, P5, P6, P10, P12, P13이다.

## 3. 공통 규칙

모든 서브에이전트가 지킨다.

**작업 범위**

- 준 작업 폴더 안에서만 일한다. 원본 폴더와 다른 항목의 폴더는 건드리지 않는다.
- 절에 적힌 "맡는 파일"과 그 시험, 번역 사전만 고친다. 다른 파일이 필요하면 고치지 말고 보고한다.
- 시작할 때 `CLAUDE.md`, `AGENTS.md`를 읽는다. 화면을 고치면 `DESIGN.md`를 처음부터 끝까지 읽고 `.omd/preferences.md`도 확인한다.
- 절에 적힌 "현재 상태"를 소스에서 먼저 확인한다. 다르면 멈추고 보고한다.
- 하위 에이전트를 만들지 않는다. 새 라이브러리를 더하지 않는다. 관련 없는 정리는 하지 않는다.

**구현**

- 실패하는 시험을 먼저 쓰고 실패를 확인한 뒤 고친다. 화면 시험의 도우미는 `frontend/tests/helpers/`에 있다.
- 서버 호출은 `features/auth/apiRequest.js`, 기록 저장은 `features/records/`의 저장소와 클라이언트를 다시 쓴다. 새 호출 방식을 만들지 않는다.
- 로그인, 로그아웃, 불러오는 중, 빈 자료, 오류를 모두 다룬다. 계정이 바뀌면 앞 계정의 값을 바로 비우고, 늦게 온 앞 계정의 응답은 버린다.
- 자료가 없으면 0이나 예시 대신 없다고 알린다. 로그인한 사람에게 예시 값을 내 기록처럼 보이지 않는다. 로그아웃 상태의 예시에는 지금 있는 "예시" 안내를 남긴다.
- 날짜와 시각은 계정 시간대와 하루 시작 시각을 따른다. `features/records/dayBoundary.mjs`와 `store/plannerDate.js`를 쓰고 브라우저 날짜를 바로 쓰지 않는다.
- 409가 오면 자동으로 덮어쓰지 않는다. 최신 값을 읽어 보이고 사용자가 다시 고르게 한다.
- 색, 간격, 둥글기, 글자 크기는 `DESIGN.md`의 토큰만 쓴다. 색만으로 뜻을 전하지 않는다. 신호색은 "지금"과 "기록"에만 쓴다.
- `tr()`로 부르는 한국어 문구는 `frontend/src/features/i18n/dictionary.mjs`에 영어를 넣는다. 사전 끝에 몰지 않고 같은 화면의 문구 옆에 둔다. 더는 쓰지 않는 문구는 다른 곳에서도 쓰지 않는지 확인한 뒤 지운다.
- 새 소스 파일은 첫 줄에 한국어 한 줄 주석을 둔다. 문구는 짧고 자연스러운 한국어로 쓴다.
- DB 구조는 바꾸지 않는다. 필요하다고 판단하면 멈추고 보고한다.
- 다른 계정의 자료가 보이거나 바뀌는 길이 없는지 서버 시험으로 확인한다(서버를 고친 경우).

**확인**

- 관련 화면 시험은 `frontend/`에서 `node --test --test-concurrency=1 tests/<파일>.test.mjs`로 돌린다. 화면을 고쳤으면 `i18n-dictionary.test.mjs`를 늘 함께 돌린다. `npm test`는 없다.
- 서버 시험은 `backend/`에서 `./gradlew test --tests '<클래스>' --console=plain`으로 돌린다.
- 화면을 고쳤으면 `npm run build:web`도 실행한다. 전체 시험, 서버 실행, 브라우저 확인은 조율자가 한다.
- 시험을 건너뛰거나 기준을 낮춰 통과시키지 않는다. 옛 예시를 전제로 한 시험은 새 동작을 확인하게 고치고, 무엇을 왜 바꿨는지 보고한다.

**커밋과 문서**

- 자기 브랜치에 의미 단위로 커밋한다. 제목은 `type(scope): 한국어 요약`이고, 세션이 알려 준 서명 줄이 있으면 끝에 붙인다. 푸시, 병합, PR은 하지 않는다.
- `docs/`는 고치지 않는다. 문서에 적을 내용은 보고에 쓴다. 비밀값, 토큰, 개인 정보는 코드와 보고에 적지 않는다.

**보고 양식**

1. 결과 한 줄과 커밋 목록
2. 바뀐 파일과 사용자가 보게 되는 변화
3. 실행한 명령과 결과(통과·실패 개수). 하지 않은 것은 `NOT_RUN`과 이유
4. "정해 둔 기준"과 다르게 한 것, 새로 정해야 할 것
5. 맡은 파일 밖에서 고쳐야 할 것, 새로 찾은 결함

## 4. 1차 프롬프트

### P1

**목표.** 반복 일정을 "이 회차부터" 나누다 응답을 받지 못한 뒤 다시 저장해도 새 일정이 하나만 생기게 한다. (원장 IMP-072의 (3))

**현재 상태.** `scheduleStore.mjs`의 `split()`은 새 일정을 `synced.create(tail)`로 먼저 만든다. 멱등 키를 보내지 않아, 서버가 만들었는데 응답만 잃으면 다시 저장할 때 하나를 더 만든다. 서버의 `POST /api/schedules`는 이미 `Idempotency-Key`를 받고, `synced.create(fields, { idempotencyKey })`도 이 값을 전한다. 서버는 같은 키와 같은 내용이면 처음 만든 일정을, 같은 키와 다른 내용이면 409를 돌려준다.

**맡는 파일.** `frontend/src/features/records/scheduleStore.mjs`, `frontend/tests/schedule-store.test.mjs`. `EventListView.vue`는 읽기만 한다.

**할 일**

1. 나누기의 새 일정 만들기에 멱등 키를 붙인다. 결과를 모르는 실패(시간 초과, 연결 끊김, 5xx)면 계정과 원래 일정별로 키와 보낸 내용을 기억한다.
2. 같은 내용으로 다시 저장하면 같은 키를 쓴다.
3. 그사이 내용을 고쳤으면 기억한 내용과 키로 먼저 다시 보내 처음 만든 일정을 확인하고, 그 일정을 새 내용으로 고친다. 새 키로 바로 만들지 않는다.
4. 처음 만든 일정이 그사이 지워져 404가 오면 기억을 지우고 새 키로 만든다.
5. 멱등 키 때문에 온 409에는 비교할 최신 일정이 없다. `EventListView`가 이것을 수정 충돌로 여기고 빈 비교 화면을 열지 않게, 화면이 지금 받는 오류 종류를 확인해 맞춘다.
6. 성공했거나 확실히 거절됐으면(4xx) 기억을 지운다. 이미 있는 `leftovers`와 `recheckSplit()`의 동작은 유지한다.

**시험할 것.** 응답 유실 뒤 같은 내용으로 재시도, 내용을 고쳐 재시도, 지워진 뒤 재시도, 계정을 바꾼 뒤 앞 계정의 키를 쓰지 않음, 확실한 거절 뒤 새 키, 로그아웃 상태의 나누기는 그대로. `event-leave-history`, `conflict-save-delete`, `unread-conflict`, `request-timeout` 시험도 돌린다.

### P2

**목표.** 작은 결함 세 가지를 고친다. (원장 IMP-076의 (15)(16)(17), IMP-078의 ⑧)

**현재 상태**

- `AdminNoticesView.vue`의 `togglePublished()`와 `AdminContentView.vue`의 `toggleLive()`는 409를 받으면 안내만 하고 목록은 옛 version 그대로 둔다. 목록을 다시 불러올 때까지 계속 실패한다. 삭제는 `adminClient.mjs`의 `afterBlockedDelete()`로 최신 행을 다시 읽어 이 문제가 없다.
- `SignupRequest.java`의 닉네임에는 길이 제한이 없고 DB 칸은 80자다. API로 81자 이상을 보내면 500이 난다. 화면은 80자로 막고 있다.
- `AdminService`의 계정 만들기는 `existsByEmail()`로만 확인한다. 같은 이메일로 동시에 만들면 500이 날 수 있다. 일반 가입은 `AuthService.signup()`이 이 경우를 409로 바꾼다.

**맡는 파일.** `frontend/src/views/admin/AdminNoticesView.vue`, `AdminContentView.vue`, `frontend/src/features/admin/adminClient.mjs`, `backend/src/main/java/kr/timebar/diary/auth/`의 가입 관련 파일, `operations/AdminService.java`, 관련 시험.

**할 일**

1. 공개 전환이 409나 404로 막히면 최신 행을 읽어 목록을 바꾸고, 바꾸지 않았다는 것과 다시 누르면 된다는 것을 알린다. 자동으로 다시 보내지 않는다. 삭제용 문구를 그대로 쓰지 않는다. 행이 사라지면 포커스를 삭제와 같은 규칙으로 옮긴다.
2. 가입 닉네임이 앞뒤 공백을 뺀 뒤 80자를 넘으면 400과 한국어 안내를 돌려준다. 80자는 통과한다. 프로필 수정과 같은 기준이다.
3. 관리자 계정 만들기가 이메일 중복으로 막히면 409를 돌려준다. 실패한 트랜잭션 밖에서 판단하는 `AuthService.signup()`의 방식을 따른다. 감사 로그는 성공한 한 건만 남아야 한다. 다른 원인의 오류를 이메일 중복으로 바꾸지 않는다.

**시험할 것.** `conflict-save-delete`, `admin-content`, `notices`, `confirm-admin` 화면 시험. 서버는 `SignupConcurrencyTest`, `AccountSecurityTest`, `AdminRolesTest`, `AuditLogTest`.

### P3

**목표.** 2차의 통계 화면들이 함께 쓸 서버 집계와 화면 도우미를 만든다. 화면 파일은 고치지 않는다.

**현재 상태**

- `InsightService.stats()`는 타이머로 남긴 실제 기록(`ACTUAL_SESSION`)을 모두 "미분류"로 센다. 기록에는 분류 칸이 없지만, 할 일이나 일정에서 시작한 기록에는 `sourceKind`(task, schedule)와 `sourceId`가 있다. 그래서 지금 자료로는 카테고리별 실제 시간이 거의 "미분류"로만 나온다.
- 같은 메서드가 분류 없는 일정을 `categories`에는 빈 이름으로, `sources`에는 "미분류"로 넣어 둘이 어긋난다.
- `statsClient.mjs`에는 `dashboard(range, date)`만 있다. 임의 기간은 `GET /api/stat/plan-actual?from=&to=`(최대 367일)가 같은 형식으로 준다.
- `donut.mjs`는 업무, 공부, 건강, 휴식의 색만 안다. 다른 분류는 색이 `undefined`가 되고, 합계가 0이면 `NaN%`가 나온다. 1%보다 작은 조각은 사이 틈(1%) 때문에 끝이 시작보다 앞선다.

**맡는 파일.** `backend/src/main/java/kr/timebar/diary/records/InsightService.java`와 시험, `frontend/src/features/stats/statsClient.mjs`, `frontend/src/design-system/donut.mjs`, `frontend/tests/stats-client.test.mjs`, `stats-donut.test.mjs`.

**정해 둔 기준**

- 실제 기록의 분류는 원본 할 일이나 일정의 지금 분류를 따른다. 읽을 때 계산하고 기록에 저장하지 않는다. 원본의 분류를 바꾸면 지난 통계도 바뀐다.
- 원본이 없거나 지워졌거나 분류가 비었으면 "미분류"다.

**할 일**

1. 위 기준으로 `categories`, `sources.actual`, `sources.focus`의 분류를 맞춘다. 원본은 한 번에 읽어 기록 수만큼 조회가 늘지 않게 한다.
2. `timeBlocks()`의 분류 거르기도 같은 분류를 쓴다. 이 메서드를 부르는 `ReportController`의 동작을 확인한다.
3. 분류 없는 일정을 "미분류"로 합친다. 응답의 칸 이름과 구조, 합계는 바꾸지 않는다.
4. `statsClient.mjs`에 기간 조회와 순수 함수 세 가지를 더한다. 분류별 계획·실제 분과 비중, 원본 행을 일·주·월로 묶은 합계(빈 구간은 0으로 채우고 자료가 없다는 표시도 준다), 앞 기간과의 차이다. 앞 기간이 0이면 비율은 `null`이다. 한 주는 월요일에 시작한다.
5. `donut.mjs`에 개인, 가족, 기타, 미분류와 모르는 이름의 색을 더한다. `DESIGN.md`의 분류색 토큰만 쓰고 네 모드에서 카드 바탕과 3:1 이상이어야 한다. 구별되는 색이 모자라면 비중이 작은 것을 "그 외"로 묶는 함수를 둔다. 합계 0과 1%보다 작은 조각도 다룬다. 지금 네 분류의 색과 줄무늬는 그대로다.

**시험할 것.** 할 일에서 시작한 기록, 일정에서 시작한 기록, 원본을 지운 기록, 원본 없는 기록, 다른 계정의 원본, 자정과 하루 시작 시각을 넘긴 기록, 분류별 합계와 전체 합계가 같음. `InsightServiceTest`, `DayBoundaryTest`, `RecordLinkTest`, `ActualRecordingTest`, `TimerRecordingTest`, `ProjectActualsTest`.

**보고에 더할 것.** 새 화면 함수의 이름, 인자, 돌려주는 값. 2차 에이전트에게 그대로 전한다.

### P4

**목표.** 일정 템플릿을 계정에 저장하고, 템플릿으로 실제 일정을 만든다. (FD-20)

**현재 상태.** `EventTemplatesView.vue`의 목록은 화면 안의 예시다. "적용"은 `/events?new=...&template=제목`으로 가지만 `EventListView.vue`가 `template`을 읽지 않아 빈 새 일정 창만 열린다. 서버에는 `/api/events/templates`의 조회·생성·수정·삭제와 `/apply`가 있다. 받는 칸은 title, color, category, duration(1~1440분), repeat, alarm이다. 사용 횟수 칸은 없다.

**맡는 파일.** `frontend/src/views/events/EventTemplatesView.vue`, 새 `frontend/src/store/eventTemplates.js`, 관련 시험. `EventListView.vue`와 서버는 고치지 않는다.

**정해 둔 기준**

- 일정에는 알림 칸이 없고 템플릿의 반복은 글자일 뿐이라, 적용해도 반영되지 않는다. 화면에서 반복, 알림, 사용 횟수를 뺀다. 이미 저장된 값이 있으면 수정할 때 지우지 않는다.
- 일정은 `/apply`가 아니라 `eventStore.create()`로 만든다. 멱등 키를 붙일 수 있고 일정 목록에도 바로 나타난다.

**할 일**

1. `store/plannerTemplates.js`와 `PlannerTemplatesView.vue`의 방식대로 저장소를 만들고 화면을 잇는다. 저장 중, 실패, 409 비교도 같은 방식으로 다룬다.
2. "적용"을 누르면 날짜와 시작 시각을 묻는 작은 창을 연다. 기본값은 계정 기준 오늘이다. 끝나는 시각을 함께 보이고, 자정을 넘기면 이유를 알리고 막는다.
3. 만든 뒤 `/events?id=<새 일정>`으로 간다. 두 번 눌러도, 응답을 잃고 다시 눌러도 일정은 하나다.
4. 템플릿 색을 일정 색으로 넘길 수 있는지 일정이 받는 값을 확인한다. 맞지 않으면 색은 넘기지 않는다.
5. 로그아웃 상태는 `PlannerTemplatesView.vue`처럼 예시를 보이되 실제 일정에 넣지 않고 로그인을 안내한다.
6. 메뉴 숨김은 조율자가 푼다. 분류 선택지는 지금 다섯 개를 유지한다(P11이 바꾼다).

**시험할 것.** `browser-check-fixes`, `confirm-personal`, `tb-modal-batch3`와 새 시험.

### P5

**목표.** 다이어리의 고정 값을 내 다이어리로 바꾼다. (FD-26)

**현재 상태**

- `DiaryEntryView.vue`의 "이번 달" 달력은 쓴 날이 고정 배열(`written`)이고 늘 31일이며 첫날의 요일도 맞지 않는다. 예시라는 표시가 없다.
- 같은 화면의 "오늘의 플래너 항목"은 날짜로 거르지 않고 모든 일정을 보인다. 사용자에게 필요 없는 "보충 반영 · DIARY-001-F04" 표시도 있다.
- "이번 주 요약"은 고정 문장이고 "예시"라고 표시한다.
- `DiarySummaryView.vue`(`/diary/summary`, 메뉴에서 숨김)는 오늘을 2026-08-31로 고정하고 계산식으로 만든 수치를 보인다.

**맡는 파일.** `frontend/src/views/diary/DiaryEntryView.vue`, `DiarySummaryView.vue`, 새 `frontend/src/features/diary/diarySummary.mjs`, 관련 시험.

**정해 둔 기준.** 요약은 센 값만 보인다. 쓴 날 수, 기분별 날 수, 자주 쓴 태그까지다. 본문의 낱말 분석이나 추정 문장은 만들지 않는다.

**할 일**

1. 달력은 "기록 날짜"의 달을 정확한 날 수와 요일로 그리고, 다이어리가 있는 날을 표시한다. 색 말고 다른 표시와 읽을 수 있는 이름도 둔다. 제목도 그 달에 맞춘다.
2. 플래너 항목은 `features/planner/dayData.js`의 `eventsOn()`으로 "기록 날짜"의 것만 보인다. 없으면 없다고 알린다. 내부 번호 표시를 지운다.
3. 이번 주 요약과 기간 요약을 순수 함수로 계산한다. 기분은 `utils/mood.mjs`를 쓴다. 같은 날 다이어리가 여럿일 때 세는 방법을 시험으로 정한다.
4. 기간 요약의 오늘은 계정 기준 오늘이다. 저장하지 않는 값(예: 하이라이트가 저장되지 않는다면 그 수)은 화면에서 뺀다. 자료가 없으면 빈 상태를 보인다.
5. 적던 글을 지키는 나가기 확인과 충돌 비교는 건드리지 않는다.

**시험할 것.** `unsaved-leave`, `leave-history`, `writing-flows`, `account-wall-clock`, `critical-fixes`, `typography`, `selection-aria-pressed-filters`와 새 시험. 2월, 윤년, 달을 걸친 주, 하루 시작 시각이 0시가 아닌 계정을 넣는다.

### P6

**목표.** 플래너 기본 보기를 계정에 저장해 다른 기기에서도 같게 한다. (FD-14)

**현재 상태.** `store/plannerPreferences.js`는 `localStorage`에만 저장하고 기본값은 월간이다. 서버의 `GET·PUT /api/planner/preferences`는 `defaultView`(DAILY, WEEKLY, MONTHLY, YEARLY)와 `version`을 주고받는다. 저장한 적이 없으면 version 0과 DAILY를 돌려준다.

**맡는 파일.** `frontend/src/store/plannerPreferences.js`, `frontend/src/components/PlannerViewSettings.vue`, 필요하면 새 `frontend/src/features/planner/viewPreference.mjs`, 관련 시험.

**정해 둔 기준**

- version 0은 "저장한 적 없음"이다. 서버의 DAILY로 바꾸지 않고 이 브라우저의 값을 쓴다. 이 값을 계정에 자동으로 올리지 않는다.
- 계정 값은 브라우저 저장소에 쓰지 않는다. 로그아웃하면 브라우저 값으로 돌아간다.

**할 일**

1. 로그인하면 계정 값을 읽어 적용한다. 읽지 못하면 브라우저 값을 쓰고 플래너 이용은 막지 않는다.
2. "기본 보기로 저장"은 서버가 저장한 뒤에 저장됐다고 알린다. 실패하면 이유와 다시 시도할 방법을 보인다. 409면 최신 값을 읽어 알리고 자동으로 덮지 않는다.
3. 첫 화면 이동(`plannerLanding()`)은 동기 함수로 남긴다. `router/index.js`와 `shell/backButton.js`의 쓰임을 확인하고, 늦게 온 응답이 보고 있는 화면을 옮기지 않게 한다.

**시험할 것.** `preference-migration`, `back-button`, `writing-flows`, `planner-today`, `today-view`, `chip-targets-imp051`과 새 시험.

### P7

**목표.** 카테고리 관리를 계정에 저장한다. (FD-72)

**현재 상태.** `SettingsCategoryView.vue`의 목록은 화면 안의 예시라 저장되지 않는다. 서버의 `/api/settings/categories`는 읽기와 저장이 되지만 값의 내용을 검사하지 않는다. 기록은 분류를 이름(글자)으로 저장한다.

**맡는 파일.** `frontend/src/views/settings/SettingsCategoryView.vue`, 새 `frontend/src/store/categories.js`, `backend/src/main/java/kr/timebar/diary/operations/SettingsService.java`, 관련 시험. 기록 화면의 선택 칸은 P11이 맡는다.

**정해 둔 기준**

- 이름을 바꾸거나 지워도 이미 쓴 기록의 분류는 바꾸지 않는다. 화면에 이 사실을 알린다.
- 하위 카테고리는 저장만 한다. 기록에서 고르는 기능은 없다고 알린다.
- 저장한 적이 없으면 지금 화면의 여섯 개(업무, 공부, 건강, 휴식, 개인, 기타)에 기록 창이 이미 쓰는 "가족"을 더한 일곱 개를 기본으로 보인다.

**할 일**

1. 저장 형식은 `{ items: [{ id, label, color, subs }] }`로 한다. 색은 색상 코드가 아니라 `slate`, `sage`, `ochre`, `rose`, `violet`, `teal` 같은 이름으로 저장한다.
2. 서버가 개수(30개까지), 이름 길이와 빈 이름, 겹친 이름, 색 이름, 하위 개수와 길이, 모르는 칸을 검사한다. 이름의 최대 길이는 할 일 등 기록의 분류 칸 길이를 확인해 그 안에서 정한다. `validateStart()`와 `validateDashboard()`의 방식을 따른다.
3. 저장은 `features/start/startAccount.mjs`의 읽기·version 방식을 따른다. 여섯 색 견본, 창, 삭제 확인은 지금 것을 쓴다.
4. `store/categories.js`는 분류 목록, 이름으로 색 찾기, 불러오기 상태를 내보낸다. 목록에 없는 이름도 안전하게 다룬다.
5. 로그아웃 상태는 기본 목록만 보이고 로그인하면 저장할 수 있다고 알린다.

**시험할 것.** `settings-groups`, `imp059-front`, `tb-modal-batch3`와 새 화면 시험. 서버는 `SettingsStartTest`를 본떠 새 시험을 만들고 `SettingsStartTest`, `SettingsLocaleTest`, `SettingsNotificationsTest`, `BackupTest`를 함께 돌린다.

**보고에 더할 것.** `store/categories.js`가 내보내는 이름과 쓰는 법. P11에 그대로 전한다.

## 5. 2차 프롬프트

조율자는 P3의 새 함수와 P7의 저장소 사용법을 해당 프롬프트 끝에 덧붙인다.

### P8

**목표.** 주간 플래너를 실제 기록으로 그리고, 월간·연간 플래너의 남은 예시 수치를 바꾼다. (FD-11)

**현재 상태.** `PlannerWeeklyView.vue`는 시간표, 카테고리 시간, 계획 대비 실제가 모두 고정 값이다. `PlannerMonthlyView.vue`는 카테고리 비중이, `PlannerYearlyView.vue`는 올해 총 집중 시간, 완료한 D-Day, 최장 연속 기록이 고정 값이다. 실행률과 칸은 이미 `/api/stat/execution`을 쓴다.

**맡는 파일.** 위 화면 세 개, 필요하면 새 `frontend/src/features/planner/weekData.js`, 관련 시험. `dayData.js`와 `executionRate.mjs`는 읽어서 쓰고, 고쳐야 하면 지금 쓰는 곳의 동작을 바꾸지 않는다.

**할 일**

1. 주간 시간표는 `store/plannerDate.js`의 `weekDays` 일곱 날에 일정 회차, 계획 블록, 끝낸 실제 기록을 놓는다. 일간 화면(`useDayData()`, `DayTimeline.vue`)과 같은 자료와 하루 경계를 쓴다. 계획과 실제는 모양과 이름으로도 구분한다.
2. 화면이 그리는 08~23시 밖의 기록을 말없이 빼지 않는다. 전체 시간을 볼 수 있게 하거나 밖에 있는 건수를 알린다. 겹친 블록도 읽을 수 있어야 한다.
3. 블록을 누르거나 키보드로 고르면 그 기록이나 그날의 일간 화면으로 간다.
4. 카테고리 시간은 P3의 분류별 합계를, 계획 대비 실제는 `/api/stat/execution`의 주간 합계를 쓴다. 두 값은 겹친 시간을 세는 방법이 다르므로 무엇을 센 값인지 화면에 적는다.
5. 월간 카테고리 비중은 그 달의 실제 기록으로 계산한다. 실제 기록이 없으면 계획으로 대신하지 않고 없다고 알린다.
6. 연간 집중 시간은 서버 집계를 쓴다. 완료한 D-Day와 최장 연속 기록은 저장된 자료로 뜻을 분명히 정할 수 있을 때만 계산한다. 정할 수 없으면 카드를 빼고 보고한다.
7. 일곱 날의 블록을 읽다가 일부가 실패하면 비어 있는 날로 보이지 않게 하고 다시 시도할 방법을 준다. 주를 빨리 옮겨도 늦은 응답이 섞이지 않게 한다.

**시험할 것.** `planner-today`, `execution-rate`, `stats-donut`, `touch-targets-imp026`, `today-view`와 새 시험. 자정을 넘긴 기록, 반복 일정, 하루 시작이 4시인 계정, 해를 걸친 주를 넣는다.

### P9

**목표.** 숨겨 둔 일간·카테고리·비교 통계를 실제 기록으로 바꾼다. (FD-40)

**현재 상태.** `StatsDailyView.vue`, `StatsCategoryView.vue`, `StatsCompareView.vue`는 모두 고정 값이나 계산식으로 만든 값이다. 일간의 히트맵은 `Math.random()`을 쓴다. 비교 화면은 이 값으로 다음 기간의 목표 달성 확률까지 보인다.

**맡는 파일.** 위 화면 세 개, 관련 시험. 도우미가 더 필요하면 `frontend/src/features/stats/`에 새 파일을 만든다. `statsClient.mjs`와 `donut.mjs`는 고치지 않는다.

**정해 둔 기준**

- 추정과 확률은 보이지 않는다. 기록이 적을 때 근거 없는 숫자가 되기 때문이다.
- "방해 요인"처럼 저장할 곳이 없는 입력은 화면에서 뺀다.
- 목표 값이 없으므로 "목표 대비" 비율은 보이지 않는다.

**할 일**

1. 일간은 고른 날의 계획·실제·집중 시간, 완료한 할 일, 분류별 계획과 실제를 보인다. 날짜를 옮길 수 있게 한다.
2. 카테고리는 최근 8주의 분류별 실제 시간 추이와 앞 기간과의 차이를 보인다. 아직 끝나지 않은 이번 주는 진행 중이라고 표시한다.
3. 비교는 일별 14일, 주별 8주, 월별 6개월의 계획과 실제를 보인다. 분류별 차이도 실제 값으로 바꾼다.
4. 수치마다 집계 기간과 시간대를 보이고, 가능한 것은 `sourcePath()`로 원본 목록에 잇는다. 원본 화면이 받지 못하는 기간이면 잇지 않는다.
5. 그래프마다 같은 값을 읽을 수 있는 표나 글을 둔다.
6. 로그아웃 상태는 예시 대신 로그인 안내만 보인다. 메뉴 숨김은 조율자가 푼다.

**시험할 것.** `stats-client`, `stats-donut`, `screen-notices-imp103`, `selection-aria-pressed-filters`, `selection-state-q33`, `terms-help`와 새 시험. 자료 없음, 앞 기간 0, 367일 한도, 하루 시작 시각을 넣는다.

### P10

**목표.** 통계 보드의 나머지 포틀릿과 갓생 리포트를 실제 기록으로 바꾼다. (FD-41)

**현재 상태.** `StatsBoardView.vue`는 "한눈에 보기"만 서버 값을 쓰고 나머지 포틀릿은 고정 값이다. `StatsGodlifeView.vue`는 루틴과 할 일만 내 목록으로 계산하고 집중 시간, 지난주 점수, 골든 타임, 뱃지는 고정 값이다. 기간을 바꿔도 루틴과 할 일 점수는 그대로다.

**맡는 파일.** 위 화면 두 개, `frontend/src/store/statsPortlets.js`, 새 `frontend/src/features/stats/godlife.mjs`, 관련 시험. `statsClient.mjs`와 `donut.mjs`는 고치지 않는다.

**정해 둔 기준**

- 점수 비중(루틴 40, 할 일 35, 집중 25)과 주간 집중 목표 900분은 지금 값을 유지한다. 화면에 이 기준을 적는다.
- 할 일 점수는 서버의 `completedTasks`와 `totalTasks`를 쓴다. 이 값은 마감일이 기간 안에 있는 할 일을 센다.
- 루틴 점수는 `/api/routine-records/{id}/history`의 그 기간 기록으로 계산한다.
- 저장된 자료로 계산할 수 없는 것은 뺀다. "이번 주 MVP"(그룹 안 순위)와 할 일 "이월"이 여기에 든다.
- 항목에 셀 자료가 없으면 0점으로 깎지 않고 "기록 없음"으로 보인다. 점수가 있는 항목만으로 100점을 다시 계산하지 않고, 어떤 항목이 빠졌는지 알린다.

**할 일**

1. 포틀릿마다 서버 집계, 실제 기록 목록, 루틴 기록 가운데 맞는 자료를 잇는다. 고른 기간이 모든 포틀릿에 똑같이 적용돼야 한다.
2. 계산할 수 없는 포틀릿은 목록에서 빼고, 사용자가 저장해 둔 구성에 그 ID가 있어도 화면이 깨지지 않게 한다.
3. 갓생 리포트의 이번 주, 지난주, 이번 달을 같은 함수로 계산하고 지난주와의 차이를 보인다. 비교할 자료가 없으면 차이를 보이지 않는다.
4. 골든 타임은 끝낸 실제 기록의 시각으로 계산한다. 기록이 적어 말하기 어려우면 그렇게 알린다. 그 기준을 시험으로 정한다.
5. 업무 기록은 점수에 넣지 않는다는 안내와 계산이 맞는지 확인한다. 맞지 않으면 안내와 계산을 어떻게 맞출지 보고한다.
6. 메일로 받기 스위치는 실제로 보내지 않는다. 켜면 메일이 오는 것처럼 보이지 않게 한다.
7. 점수 숨기기 설정은 그대로 지킨다.

**시험할 것.** `hide-scores`, `stats-donut`, `css-cleanup`, `screen-notices-imp103`, `touch-targets-imp026`, `selection-aria-pressed-filters`, `tb-modal-batch2`, `terms-help`와 새 시험.

### P11

**목표.** 기록을 쓰거나 고칠 때 내 카테고리에서 고르게 한다. (FD-72)

**현재 상태.** 선택지가 화면마다 고정돼 있고 서로 다르다. 새 글 창은 개인, 업무, 공부, 건강, 휴식, 가족을 보이지만 할 일과 일정 상세에는 "가족"이 없고, D-Day 상세에는 "휴식"이 없다. 그래서 새 글 창에서 고른 분류가 상세 화면의 선택지에 없을 수 있다.

**맡는 파일.** 새 `frontend/src/components/CategorySelect.vue`, `components/PostComposer.vue`, `views/tasks/TaskDetailView.vue`, `views/events/EventListView.vue`, `views/events/EventTemplatesView.vue`, `views/routines/RoutineListView.vue`, `views/home/DdayDetailView.vue`, 관련 시험. 목록의 거르기 칩이 고정 목록을 쓰는지도 확인하고, 다른 파일이면 보고한다.

**할 일**

1. P7의 `store/categories.js`를 쓰는 공용 선택 칸을 만들고 위 화면의 선택지를 바꾼다.
2. 지금 기록의 분류가 목록에 없어도 그 이름을 선택지에 남겨 보인다. 화면을 열거나 다른 칸만 고쳐 저장했을 때 분류가 바뀌거나 지워지면 안 된다.
3. 분류 없음도 저장된 그대로 보인다. 새 기록의 기본 분류는 지금 값을 유지하고, 그 분류를 지운 계정은 목록의 첫 분류를 쓴다.
4. 카테고리를 불러오지 못해도 기본 목록으로 기록을 쓸 수 있어야 한다.
5. 사용자가 지은 이름은 번역하지 않는다. 기본 이름은 지금처럼 `tr()`로 보인다.
6. 머니로그, 커뮤니티, 문의의 분류는 다른 것이므로 건드리지 않는다.

**시험할 것.** `tasks-list-detail`, `task-due-time`, `conflict-save-delete`, `critical-fixes`, `event-leave-history`, `dday-links`, `writing-flows`, `routine-today-account`, `imp058-front`, `imp059-front`, `tb-modal-batch3`, `tb-modal-batch4`, `tb-modal-batch5`와 새 시험.

## 6. 3차 프롬프트

### P12

**목표.** 삭제를 누른 뒤 다른 화면으로 옮겼는데 삭제가 실패하면 알린다. (원장 IMP-076의 (12))

**현재 상태.** 저장은 `features/records/failedSaves.mjs`가 옮긴 뒤의 실패를 화면 위에 알린다. 삭제는 알리지 않는다. 예를 들어 `TaskDetailView.vue`의 `remove()`는 그사이 다른 할 일로 옮겼으면 결과와 관계없이 끝난다.

**맡는 파일.** `frontend/src/features/records/failedSaves.mjs`, `frontend/src/components/FailedSaves.vue`, `views/tasks/TaskDetailView.vue`, `views/events/EventListView.vue`, `views/home/DdayDetailView.vue`, `views/memo/MemoInboxView.vue`, 관련 시험.

**할 일**

1. 네 화면에서 옮긴 뒤 실패한 삭제를 같은 자리의 알림으로 보인다. 저장 실패와 구별되는 문구를 쓴다.
2. 연결 실패처럼 다시 보내도 되는 것은 "다시 삭제"를 준다. 409는 최신 기록을 열어 다시 확인하게 하고 자동으로 지우지 않는다. 404는 이미 지워진 것이므로 알리지 않는다.
3. 시간 초과는 지워졌을 수 있으므로 실패했다고 단정하지 않는다. 다시 읽어 확인한 뒤 알린다.
4. 같은 기록의 저장 실패 알림이 이미 있으면 적던 내용을 잃지 않게 한다. 계정이 바뀌면 알림을 비운다.
5. 화면에 그대로 있을 때의 지금 동작은 바꾸지 않는다.

**시험할 것.** `failed-saves`, `conflict-save-delete`, `unread-conflict`, `request-timeout`, `imp065-timeout-wording`, `tasks-list-detail`, `event-leave-history`, `dday-links`와 새 시험.

### P13

**목표.** 통합 검색에서 지금 찾지 못하는 경력, 포트폴리오, 경력 활동, 지원 기록, 보고서를 찾게 한다. (FD-42)

**현재 상태.** `SearchPanel.vue`는 `store/postIndex.js`가 모은 기록(할 일, 일정, 루틴, 메모, 다이어리, D-Day, 회고, 업무 기록, 머니로그, WBS)과 위키, 메뉴, 채팅을 찾는다. 위 다섯 종류는 이 색인에 없다. 서버의 `GET /api/search`는 이 종류까지 찾지만 화면이 부르지 않는다. 서버 결과에는 구형 일정과 구형 루틴(`event`, `routine`)도 섞여 있어 그대로 붙이면 같은 기록이 두 번 보인다.

**맡는 파일.** `frontend/src/components/SearchPanel.vue`, 새 `frontend/src/features/search/recordSearch.mjs`, `backend/src/main/java/kr/timebar/diary/records/SearchController.java`, 관련 시험.

**정해 둔 기준.** 화면의 지금 색인은 그대로 두고 빠진 다섯 종류만 서버에서 찾는다. 쪽 나누기가 맞도록 서버에서 종류를 거른다.

**할 일**

1. `/api/search`에 종류를 거르는 선택 매개변수를 더한다. 보내지 않으면 지금과 똑같이 동작하고, 모르는 종류는 400이다. 고른 종류만 읽는다.
2. 로그인했을 때만 부른다. 입력이 멈춘 뒤 보내고, 늦은 응답은 버린다. 검색어를 로그에 남기지 않는다.
3. 서버 검색이 실패해도 지금 결과는 그대로 보이고, 실패한 부분만 다시 시도하게 한다.
4. 종류마다 여는 화면을 라우터에서 확인한다. 열 화면이 없는 종류는 결과에서 빼고 보고한다.
5. 검색 범위 선택에 새 종류를 넣고 키보드로도 쓸 수 있게 한다.

**시험할 것.** `menu-model`, `post-date-text`, `tb-modal-batch2`, `post-index-privacy`, `search-recurrence`와 새 화면 시험. 서버는 새 매개변수, 다른 계정의 기록이 섞이지 않는지, 기존 응답이 그대로인지 시험한다. `FeatureHttpTest`, `FeaturePersistenceTest`도 돌린다.

**보고에 더할 것.** API 문서에 적을 매개변수 설명.

## 7. 검토 프롬프트

차수를 합친 뒤 조율자가 `<기준 커밋>`과 항목 ID를 넣어 새 에이전트에게 준다. 구현 보고는 함께 주지 않는다.

```text
작업 폴더는 <절대 경로>다. 파일을 고치지 말고 읽기와 시험 실행만 한다.
git diff <기준 커밋>...HEAD 를 검토한다. 요구 사항은 docs/superpowers/plans/2026-12-27-ready-work-prompts.md의 '3. 공통 규칙'과 <항목 ID들> 절이다.

확인할 것
1. 각 절의 목표와 할 일을 실제 코드가 지키는가. "정해 둔 기준"과 다른 곳이 있는가.
2. 적던 내용이나 자료를 잃는 길, 같은 기록이 두 번 생기는 길이 있는가.
3. 계정을 바꾸거나 화면을 빨리 옮겼을 때 앞 계정이나 앞 기간의 값이 보이는가.
4. 로그인한 사람에게 예시 값이 내 기록처럼 보이는 곳이 남았는가.
5. 시간대, 하루 시작 시각, 자정, 달과 해의 경계에서 값이 맞는가.
6. 시험이 동작을 확인하는가, 소스 글자만 보는가. 기준을 낮춘 시험이 있는가.
7. 항목끼리 합치면서 빠지거나 겹친 코드가 있는가.
8. DESIGN.md의 토큰, 키보드 조작, 초점, 화면 이름을 지키는가.

결함마다 파일과 줄, 재현 순서나 입력, 잘못된 결과, 심각도를 적는다. 재현했거나 코드로 확실히 보인 것과 추측을 나눈다. 취향 문제는 적지 않는다. 결함이 없으면 없다고 답한다.
```

## 8. 이번에 뺀 항목

| 항목 | 시작하지 못하는 이유 |
| --- | --- |
| 휴지통 복구 | 지운 할 일과 루틴을 새벽에 완전히 지운다. 보관 기간을 먼저 정해야 한다 |
| 선배 2편(공개 프로필·팁·질문·신고) | 공개에 꼭 필요한 프로필 항목과 배포 여부를 정해야 한다(IMP-093). 계획은 `2026-12-26-mentor-2-content.md`에 있다 |
| 프로필 사진 | 저장 위치, 크기, 공개 범위를 정해야 한다 |
| 업무 히스토리 저장 | 서버 API가 없다. 저장할 내용과 보관 기간을 정해야 한다 |
| 시작 화면·날짜 형식·한 주의 시작 설정 | 거의 모든 화면에 영향을 준다. 적용 범위를 먼저 정해야 한다 |
| 자동화 규칙 실행 | 메일이나 푸시를 보낼 업체가 있어야 하는 규칙이 섞여 있다 |
| 비밀번호 재설정, 푸시·알림톡, 소셜 로그인, AI·음성, 결제, 외부 캘린더, 같이 집중 영상 | 외부 업체나 계약이 필요하다 |
| Android PDF와 로그아웃이 겹치는 결함, iOS 키보드 가림 | 에뮬레이터, 시뮬레이터나 기기에서 재현하고 확인해야 한다 |
| 실제 서버 배포, 데스크톱 서명, 스크린리더, 동시 사용 부하 | 서버, 인증서, 기기가 필요하다 |
