# 업무일지·업무보고·공수 + 남은 결함 병렬 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 업무일지를 한 번 적으면 주간보고·공수 보고·실적·점검이 나오게 하고, 같은 차례에 회원 탈퇴 유예와 남은 결함(IMP-026·031·039 (3)(4)·056·058·059·060, PR-24 후속, DEC-62)을 처리한다.

**Architecture:** 서버는 `feature_record` 저장·검증·기간 조회·공휴일만 맡는다. 계산과 보고 글은 `frontend/src/features/work/`의 순수 모듈이 만들고, 화면 두 개가 그것을 쓴다.

**Tech Stack:** Java 17, Spring Boot 3.5.16, JDK `HttpClient`, Vue 3, `node:test`. 새 의존성 없음. Flyway는 V16(탈퇴 신청 시각) 하나.

**Spec:** `docs/superpowers/specs/2026-12-23-work-log-report-design.md`(1~10절 승인 DEC-136, 11절은 승인 대기), `docs/superpowers/specs/2026-12-23-account-withdrawal-design.md`(승인 대기). 11절과 탈퇴 작업(T12~T17)은 그 설계를 승인한다는 사용자 문장이 있을 때만 시작한다. 화면 결정은 DEC-142·DEC-143.

## Global Constraints

- 저장소는 공개다. 코드·시험·기록에 고객사·사람 이름을 쓰지 않는다(`A프로젝트`, `B프로젝트`, `홍길동`).
- 승인된 스키마 변경은 `db/workspace/V16__account_withdrawal.sql` 하나다(DEC-140). 그 밖의 스키마 변경·의존성 추가는 먼저 사용자에게 묻는다. 적용된 Flyway 파일은 고치지 않는다.
- 모든 새 API는 로그인 계정 소유로 제한한다.
- 단가는 기본 꺼짐. 꺼져 있으면 금액·단가가 화면과 복사 글 어디에도 없다.
- 비밀번호로 감지한 줄은 보고 글에 나오지 않는다. 저장은 경고 후 사용자가 정한다.
- 화면을 고치면 루트 `DESIGN.md` 전체를 먼저 읽는다. 새 인라인 style 금지(상한 시험), 새 hex 금지.
- 실패 시험 먼저. 명령은 `taskpolicy -b`(팬 소음), Gradle은 `--no-daemon --max-workers=2`이며 **A만** 돌린다.
- 한 워크트리·한 브랜치. 에이전트는 자기 파일만 고치고 **커밋하지 않는다**. 동시에 4개까지만 띄운다(팬 소음).
- 총괄은 물결이 끝날 때마다 그 파일의 시험을 확인하고 커밋한다(중간에 끊겨도 남게).
- 총괄만 고치는 파일: `router/index.js`, `features/i18n/{messages,dictionary,translatedRoutes}.mjs`, `features/start/personas.mjs`, `frontend/scripts/frontend-api-contract.mjs`, `docs/**`, `build:web`. 새 `tr()` 문구는 에이전트가 보고한다(그래서 `i18n-dictionary` 시험은 T11까지 실패할 수 있다).
- `styles.css`는 **F만** 고친다. C·D는 기존 클래스와 컴포넌트의 `<style scoped>`를 쓴다.

## Review Focus

- 기간의 공수 합이 0이면 비율은 `-`이고 `NaN`·0으로 나누기가 없다(T5).
- 주말·공휴일·월 경계를 걸친 연차는 기간 안의 근무일만 센다(T5).
- 공휴일 응답이 HTML·빈 값·다른 연도면 이전 값을 유지한다(T3).
- 같은 날짜를 두 창에서 저장하면 409이고 화면은 적던 글을 지우지 않는다(T4·T9).
- WBS에서 지운 프로젝트의 옛 일지는 저장 때 이름으로 보이고 다시 저장된다(T4·T5).

## 배정과 순서

| 물결 | 에이전트 | 작업 | 파일(이것만. 각 파일의 시험 포함) |
|---|---|---|---|
| 1 | A 백엔드 | T1→T2→T3→T4→T12→T13 순서대로 | `backend/**` |
| 1 | B 계산 모듈 | T5→T6→T14 | `frontend/src/features/work/*.mjs`, `frontend/tests/work-{summary,report,days-client,extra}.test.mjs` |
| 1 | E 오늘·캘린더 | T7 | `views/home/{HomeView,CalendarView}.vue`와 거기서 쓰는 위젯 |
| 1 | F 스타일·색·시험 | T8 | `styles.css`, `interaction.css`, `features/chat/**`, `views/settings/SettingsCategoryView.vue`, `views/events/EventListView.vue`, T8의 시험 3개 |
| 1b (자리 나면) | G 포트폴리오·경력 | T15 | `views/work/CareerDocsView.vue`, `components/{CareerHistoryPanel,PortfolioLinkPanel}.vue`, `components/share/TeamResults.vue`, `features/career/**` |
| 1b | H 요청·자동 저장 | T16 | `features/auth/apiRequest.js`, `features/offline/**`, `shell/AppNav.vue`, `features/start/startAccount.mjs`, `store/personaStart.js`, `views/settings/{SettingsMenuView,SettingsWidgetsView}.vue` |
| 2 (B 뒤) | C 업무일지 | T9 | `views/work/WorkLogView.vue`, `components/worklog/**`, `WorkRecords.vue`, `PostComposer.vue`, `featureKinds.mjs`, `utils/postValidation.mjs` |
| 2 (B 뒤) | D 업무 리포트 | T10 | `views/work/WorkReportView.vue`, `components/workreport/**` |
| 2 (A 뒤) | I 탈퇴 화면 | T17 | `views/settings/SettingsSecurityView.vue`, `views/legal/LegalViewerView.vue`, `components/account/**` |
| 3 | 총괄 | T11 | 공용 파일, 검증, 리뷰, 기록, 커밋 |

E의 파일을 고쳐야 하는 T16 부분(홈의 위젯 저장)은 H가 보고하고 E가 고친다. E가 이미 끝났으면 총괄이 E를 이어서 부르거나 직접 고친다.

## 고정 계약 (A·B·C·D가 그대로 쓴다)

기록 본문

- `WORK_LOG`: `{date, startTime?, endTime?, items:[{id, projectId, projectName, sub, title, details:[string], status:'done'|'doing'|'planned', excluded:boolean}], shares:[{projectId, md}]}`
- `WORK_WEEK`: `{date:월요일, items:[{id, projectId, projectName, sub, title, state:'todo'|'doing'|'done'|'hold', carried:0 이상 정수}]}` (200개까지)
- `WORK_TEMPLATE`: `{body, project, sub, item, detail}`
- `WORK_RATE`: `{enabled:boolean, rates:[{projectId, rate:0 이상 정수}]}` (100개까지)

API (`ApiResponse`로 감싼다. 없는 기록의 조회는 `null`)

| 요청 | 응답 |
|---|---|
| `GET /api/work/days?from&to` (최대 400일) | `{logs, leaves, holidays:[{date,name}], holidayYears:[int]}`. `leaves`는 기간과 겹치는 `연차`·`반차`·`휴무` |
| `PUT /api/work/logs/{date}`, `DELETE …?version=` | 기록 / 204. 있는데 `version` 없이 저장하면 409 |
| `GET /api/work/weeks/{monday}` | `{plan, previous}`. `previous`는 그 전에 마지막으로 저장한 계획 |
| `PUT /api/work/weeks/{monday}` | 기록 |
| `GET·PUT·DELETE /api/work/report-template` | 기록 / 204 |
| `GET·PUT /api/work/rates` | 기록 |

추가 범위(설계 11절)와 탈퇴의 계약

- `WORK_LOG`에 `features?:[{projectId, sub, md}]`
- `WORK_LOG_HISTORY`(서버만 씀): `{date, savedAt, log}`, 기록 ID `{date}_{epochMillis}`, 날짜마다 20건
- `WORK_CLASSIFY`: ID `categories` = `{categories:[{id,name,projectIds,keywords,names}], moves:[{key,categoryId}]}`(50·500), ID `defects` = `{items:[{number, type:'defect'|'improve'|'spec'}]}`(2000)
- `WORK_RECORD`: `booking`·`approval`·`claim` = `''|'todo'|'done'`(외근·출장만), 외근도 `transport`·`expense`
- `GET·DELETE /api/work/logs/{date}/history` → `[{savedAt, log}]`(최신 먼저)
- `GET·PUT /api/work/classify/{categories|defects}`
- `GET·POST·DELETE /api/user/withdrawal` → `{requestedAt, closesAt}`, `POST {password}`

프런트 모듈 (B가 만들고 C·D가 쓴다)

- `workSummary.mjs`: `taskKey(item)`, `weekStart(date)`, `weekLabel(monday)`, `summarize({from,to,today,logs,leaves,holidays,holidayYears})` → `{days:[{date, kind:'work'|'half'|'leave'|'holiday'|'off'|'weekend', capacity, shares, state:'ok'|'unknown'|'needsSplit'|'remaining'|'none', mismatch}], projects:[{projectId,name,md,ratioAll,ratioWorked,titles}], workdays, leaveDays, leaveDates:[{date,half}], unknown, needsSplit, remaining, skippedLeaves, missingHolidayYears}` (비율은 분모가 0이면 `null`)
- `secrets.mjs`: `isSecretLine(line)`, `secretLines(log)` → `[{itemId, field, index, text}]`
- `weekPlan.mjs`: `carryOver({plan, previous, logs, weekStart})` → `{items, candidates}` (`plan`은 그 주에 저장한 계획 또는 `null`)
- `weeklyReport.mjs`: `DEFAULT_TEMPLATE`, `renderWeekly({template,name,weekStart,logs,summary,nextPlan})` → `{text, removedLines}`
- `costReport.mjs`: `renderCost({summary, from, to, rates})` → `{rows, total, text}`(총 공수는 `summary.total`)
- `summarize`는 `total`(선택, 사용자가 적은 총 공수)을 더 받아 `ratioAll`·`ratioWorked`에 쓰고 `total`·`totalTooSmall`을 돌려준다
- `featureTotals.mjs`: `featureTotals({summary, logs})` → `{rows:[{sub, md, projects:[{projectId,name,md}]}], unsplit, over:[date]}`
- `defectStats.mjs`: `defectStats({logs, picks})` → `{rows:[{number,type,reopened,first,last}], counts:{defect,improve,spec,unclassified,reopened}}`
- `classify.mjs`: `classify({logs, config})` → `{groups:[{categoryId,name,items,missingNames}], text}`
- `phases.mjs`: `phaseTotals({summary, wbs})` → `{rows:[{projectId,phaseId,title,md}], outside, overlap}`, `currentPhase(wbs, projectId, date)`
- `renderWeekly`는 `phases`(선택, `{[projectId]:{title, md}}`)를 더 받아 `{단계}`·`{단계공수}`를 채운다
- `workDaysClient.mjs`: `createWorkDaysClient(request)` → `{days, saveLog, removeLog, week, saveWeek, template, saveTemplate, resetTemplate, rates, saveRates, history, clearHistory, classify, saveClassify}`

## Tasks

### T1: IMP-060과 실행률 (A)

- [ ] 실패 시험: `ExecutionRateTest` — `ACTUAL` 유형 플래너 항목이 계획 분에 들어가지 않는다(DEC-128). `InsightServiceTest` — 계획 블록이 하루 시작 시각을 따르고 `CANCELLED`는 빠진다(060 (2)). `ReschedulerTest` — 하루 시작이 04:00일 때 01:00 블록이 전날 대상이다(060 (1)). `InsightServiceTest` — 367일 요청이 오류 없이 끝난다(060 (4). 시험이 처음부터 통과하면 고치지 않고 그 사실을 보고한다).
- [ ] `records/ExecutionRate.java`, `records/InsightService.java`, `planner/Rescheduler.java`를 고친다.
- [ ] 060 (5)(채팅 SSE 429)는 재현만 하고 원인을 보고한다.

### T2: 새 기록 종류와 검증 (A)

- [ ] 실패 시험 `backend/src/test/java/kr/timebar/diary/work/WorkLogRulesTest.java`: 상태 값 밖 400, 항목 51개·세부 51줄·501자 400, `md` 0·1.01 400, `projectId` 없는 항목 400, `items`의 모르는 필드 400, `휴무` 업무 기록 저장 성공.
- [ ] `feature/FeatureType.java`에 `WORK_LOG`·`WORK_WEEK`·`WORK_TEMPLATE`·`WORK_RATE`, `feature/FeatureInput.java`에 원소 검증과 `휴무`(`validateWork`). 상한은 설계 4-1.

### T3: 공휴일 (A)

- [ ] 실패 시험 `work/HolidayCalendarTest.java`: 2027년 묶음 목록에 `2027-05-03`·`2027-07-19`가 있다. 받아오기가 HTML·`{}`·2026년 키를 돌려주면 2027년 값이 그대로다. 정상 응답이면 바뀐다. 2024년은 `years()`에 없다.
- [ ] `work/HolidayCalendar.java`: `between(from,to)`, `years()`, 시작 시와 하루 한 번 새로 고침(올해·내년). 받아오는 함수는 생성자로 주입해 시험이 밖으로 나가지 않게 한다. `app.holidays.refresh=false`면 받지 않는다. `@SpringBootTest` 시험이 있으면 그 값을 끈다.
- [ ] `backend/src/main/resources/holidays/{2025,2026,2027}.json`(holidays.hyunbin.page에서 받은 원문)과 `NOTICE.txt`(MIT 전문, 출처).

### T4: API (A)

- [ ] 실패 시험 `work/WorkLogHttpTest.java`: 위 표의 응답 모양, 다른 계정의 일지가 `days`에 안 나온다, 기간 전에 시작한 연차가 `leaves`에 나온다, 같은 날짜를 `version` 없이 두 번 저장하면 409, 401일 요청 400, `monday`가 월요일이 아니면 400.
- [ ] `work/WorkLogController.java`와 `work/WorkLogService.java`. 저장은 `RecordService.saveDate`의 방식을 쓴다.

### T5: 공수 계산 (B)

- [ ] 실패 시험 `frontend/tests/work-summary.test.mjs`(설계 6-1·6-2·6-4):
  - 2026-12-01~24, A프로젝트 11일·B프로젝트 4일·연차 3일 → `workdays 18`, A프로젝트 `md 11`, `ratioAll 61.1`, `ratioWorked 73.3`
  - 2026-04-20~05-20, 공휴일 05-01·05-05 → `workdays 21`
  - 연차 11-30~12-01을 12월로 집계 → `leaveDays 1`. 담당 `동료`는 `skippedLeaves 1`. `취소`는 무시
  - 프로젝트 둘·`shares` 없음 → `needsSplit 1`, 그 날 `md` 없음
  - `excluded` 항목만 있는 날 → `unknown`. 오늘과 앞 날 → `remaining`
  - 합이 0 → 비율 `null`. 휴일 근무는 `shares`가 있을 때만
  - `weekLabel('2026-11-30') === '12월 1주차'`, `weekLabel('2026-12-14') === '12월 3주차'`
- [ ] `features/work/workSummary.mjs`.

### T6: 보고 글·이월·감지·클라이언트 (B)

- [ ] 실패 시험 `frontend/tests/work-report.test.mjs`:
  - 감지: `비번 abc123!`·`PW: x`는 참, `비밀번호 변경 API 연동`·`password 정책 검토`는 거짓
  - 기본 양식 출력이 설계 6-5의 예와 같다. 연차 없는 주는 `연차 :` 줄이 없다. 모르는 `{x}`는 남는다. 감지 줄은 빠지고 `removedLines`에 센다
  - 이월: 계획의 미완료는 `carried+1`, `hold`도 넘김, 그 뒤 일지에서 `done`이면 안 넘김, 저장한 계획이 2주 전이어도 넘김. `plan`이 있으면 `items`는 그대로이고, 그 뒤 일지의 "예정" 작업 중 `taskKey`가 없는 것이 `candidates`에 나온다
  - 비밀번호 누출: 제목이나 세부 줄에 `비번 abc123!`을 넣은 일지로 `renderWeekly`의 본문과 차주 예정, `renderCost`의 주요 작업, `carryOver`의 `items`·`candidates` 어디에도 `abc123!`이 없다
  - 단가 꺼짐(`rates` 없음 또는 `enabled:false`) → `text`에 `원`이 없고 `total null`. 켜면 `MD × 단가` 반올림, 단가 없는 프로젝트는 `-`
- [ ] `frontend/tests/work-days-client.test.mjs`: 요청 경로·메서드·`version`이 위 표와 같다.
- [ ] `secrets.mjs`, `weekPlan.mjs`, `weeklyReport.mjs`, `costReport.mjs`, `workDaysClient.mjs`.

### T7: IMP-059 (1)(2)(3)(5)(8) (E)

- [ ] 각 항목의 실패 시험(backlog IMP-059 문구가 수용 기준): 위젯을 끈 상태의 프로필 실패 안내, 일정 조회 실패를 "없음·0"으로 말하지 않기, 오류 상자 하나로, 캘린더 그날 목록의 중복 할 일, `.kind-dday` 모서리 0.
- [ ] 고치고 390·1440px에서 확인할 항목을 보고한다.

### T8: IMP-059 (4)(6)(7)(9)(10), IMP-039 (3)(4) (F)

- [ ] `.head button` 정렬, 320px 채팅 머리 단추 높이, `.tag-chip` 터치 44px와 `.chat-message-tags` 간격, 안 쓰는 `.search-results`·`.search-result-row*` 삭제(쓰는 곳이 없음을 검색으로 확인).
- [ ] `post-index-privacy`·`canvas-account`·`account-switch-start` 시험: 30회 반복해 실패율을 재고, 실패하면 IMP-054와 같은 방식으로 고친다. 실패가 없으면 고치지 않고 보고한다.
- [ ] 실패 시험 후 `SettingsCategoryView.vue`·`EventListView.vue`의 고르는 색을 `--c-cat-{slate,sage,ochre,rose,violet,teal}` 6종으로(DEC-129). 먼저 색이 어떤 값(`var(...)`인지 hex인지)으로 저장되고 서버·DB가 형식이나 길이를 제한하는지 확인해 보고한다. 이미 저장된 hex는 그대로 보이고 다시 저장해도 바뀌지 않는다.

- [ ] IMP-026 (DEC-143): 실패 시험 후 루틴 완료 label의 누르는 높이를 44px 이상으로. 대상은 버튼이 제목 아래 줄에 붙는 540~600px(지금 40.5px, compact 36.5px)와 글자 크기 "작게"의 800·390px(43px). `styles.css:722`, `interaction.css:72` 둘레. 줄이 높아지는 것은 허용한다. 브라우저에서 잰 값을 보고한다.

### T9: 업무일지 화면 (C)

- [ ] 설계 11-1·11-2·11-5도 실패 시험부터: 이전 내용 보기·되돌리기·이력 지우기, 하위 구분이 두 가지 이상일 때만 기능별 MD 칸, 외근·출장의 상태 셋과 "처리할 것만", 외근 경비 저장.
- [ ] 실패 시험 `frontend/tests/work-log-view.test.mjs`: 로그아웃이면 요청 없이 로그인 안내. 409면 적던 값이 남고 안내. 감지 줄이 있으면 저장 전에 `tbConfirm`, 취소하면 요청 없음. 상태가 색 말고 글자로도 나온다. 새 프로젝트를 바로 만들 수 있다. 이 화면에서 넣은 연차·반차·휴무는 업무 기록 API로 저장되고 담당이 `나`다. "보고에서 빼기"가 저장된다.
- [ ] `views/work/WorkLogView.vue`(달력 + 하루 편집, 설계 5-1), `components/worklog/*`.
- [ ] `WORK_TYPES`에 `휴무`를 더하고 `WorkRecords.vue`·`PostComposer.vue`·`postValidation.mjs`를 맞춘다.

### T10: 업무 리포트 화면 (D)

- [ ] 실패 시험 `frontend/tests/work-report-view.test.mjs`: 시연 숫자가 없다. 탭 4개(주간보고·공수·실적·점검). 공수 탭에 총 공수 칸(기간을 바꾸면 비움)·기능별 표·단계별 표, 실적 탭에 분류 편집·옮기기와 결함·개선 고르기. "금액도 보기"는 기본 꺼짐이고 금액 열이 없다. 자료 없는 연도에 "공휴일 자료 없음". 복사 글이 모듈 출력과 같다. 양식 저장·되돌리기. 직접 고른 마지막 기간을 기억한다. 이번 주 계획의 상태를 바꿔 저장한다. 점검 탭에 설계 6-3의 다섯 가지와 세지 않은 휴가 수가 나온다. `{이름}`은 계정 표시 이름이다.
- [ ] `WorkReportView.vue`의 시연 본문을 지우고 `components/workreport/*`를 둔다. `ProjectReportPanel`은 남긴다(설계 5-2).

### T12: 업무일지 이력 (A, 설계 11-1)

- [ ] 실패 시험 `work/WorkLogHistoryTest.java`: 22번 저장 → 이력 20개·가장 오래된 것 없음·최신 먼저, 다른 계정은 빈 목록, `DELETE history` 뒤 빈 목록, 업무일지 삭제 → 그 날 이력 없음, 409가 난 저장은 이력을 남기지 않는다.
- [ ] 실패 시험: 128 KiB에 100바이트 안으로 가까운 일지를 덮어써도 저장되고 이력이 남는다.
- [ ] `FeatureType.WORK_LOG_HISTORY`, `WorkLogService`의 저장·삭제와 같은 트랜잭션. `work/WorkService.keepCareerHistory`와 같은 방식을 쓴다(기록 ID `{date}@{덮어쓴 version 10자리}`, 한도 `131072 + 1024`, 오래된 것 지우기). 일지 본문은 `{date, savedAt, log}`로 감싼다.

### T13: 분류·업무 기록 칸·게시글 쪽 조회·가져오기 한도·탈퇴 (A, 설계 11-4·11-5, 탈퇴 설계)

- [ ] 실패 시험: `WORK_CLASSIFY` 두 ID의 저장과 상한, `booking` 값 밖 400, 외근에 `transport`·`expense` 저장, `WORK_LOG.features`의 `md` 범위 400.
- [ ] 구현: `FeatureType`·`FeatureInput`에 `WORK_CLASSIFY`(배열 상한은 이 종류만 2000), `WORK_LOG.features`, `WORK_RECORD`의 `booking`·`approval`·`claim`과 외근 경비. `WorkLogController`에 classify API.
- [ ] IMP-056 (4): 128 KiB에 약 100바이트 안으로 가까운 팀 결과물을 개인 포트폴리오로 가져오면 400이다. 실패 시험 후 감싸는 칸만큼 한도를 더 주어 고친다(`keepCareerHistory`와 같은 방식).
- [ ] IMP-058 (2): `SocialService.posts`가 돌려줄 쪽의 글만 좋아요·댓글을 조회한다. 응답은 그대로(기존 시험 통과).
- [ ] 실패 시험 `account/WithdrawalHttpTest.java`: 탈퇴 설계 6절의 예 전부(최고 관리자 둘의 차례 신청 포함)와 닫힌 계정의 공개 링크 404.
- [ ] `V16__account_withdrawal.sql`, `UserEntity.isActive()`, `contract/UserProfileController`, `operations/AdminService.requireOtherSuperAdmin`(탈퇴 신청 중인 계정은 세지 않는다). `changeAdminState`는 신청 시각을 건드리지 않는다.

### T14: 추가 계산 모듈 (B, 설계 6-2·11-2·11-3·11-4·11-6)

- [ ] 실패 시험 `frontend/tests/work-extra.test.mjs`: 설계 11-8의 예시 네 가지(이력 제외 셋)와 총 공수 20·연차 3·A 11 → `55.0`·`64.7`, 총 공수가 연차 이하 → `ratioWorked null`. 분류는 옮김 > 키워드 > 프로젝트 > 미분류, 작업 없는 이름은 `missingNames`, 비밀번호 줄은 `text`에 없다.
- [ ] `featureTotals.mjs`, `defectStats.mjs`, `classify.mjs`, `phases.mjs`와 `workSummary.mjs`·`weeklyReport.mjs`·`costReport.mjs`·`workDaysClient.mjs`의 추가분.

### T15: 포트폴리오·경력 화면 (G)

- [ ] 실패 시험 후: IMP-031 (5)(7)(8) 실패한 저장을 모두 남겨 보이고 화면을 옮겼다 와도 다시 열 수 있다(DEC-142), (9)(10) 묶음 고르기는 "적용"을 눌러야 반영하고 결과를 알린다. 경력 이력의 지우기 단추를 펼친 안으로(DEC-143). IMP-056 (5)((4)는 서버라 T13). IMP-058 (9) 권한 안내 상태에서 "팀 결과물 추가" 단추 끄기. 서버를 고쳐야 하면 보고한다.
- [ ] 390·1440px에서 확인할 항목을 보고한다.

### T16: 요청 제한 시간과 저장 재전송 (H)

- [ ] 실패 시험 후: IMP-058 (7) 30초 동안 응답이 없으면 요청을 끝내고 다시 시도할 수 있게 한다(파일 올리기·채팅 SSE·백업·복원·자료 내보내기는 제외, 내 판단). 쓰기 요청의 시간 초과는 서버에 저장됐을 수 있으므로 "저장 실패"로 단정하지 않고 확인해 달라고 알린다. DEC-62 내 메뉴·위젯 직접 편집의 저장 실패를 PR-12 재전송 구조(`features/offline/outbox.mjs`)로 나중에 다시 보낸다. 다른 계정으로 보내지 않는다.

### T17: 탈퇴 화면과 약관 (I, 탈퇴 설계 4·5절)

- [ ] 실패 시험 `frontend/tests/withdrawal-view.test.mjs`: 신청은 비밀번호와 `tbConfirm`을 거친다, 유예 중이면 닫히는 날짜와 취소 단추, 안내 줄 컴포넌트(`components/account/WithdrawalBanner.vue`, 총괄이 셸에 붙인다), 약관에 "즉시 파기"가 없다.

### T11: 연결·검증·기록 (총괄)

- [ ] `/work/log` 라우트(업무·프로젝트 첫 항목), `NAV_EN`, 사전, `WithdrawalBanner` 붙이기, `docs/database/current-database.md`(V16), `MENU_STATUS`의 `'/work': 'demo'` 삭제(지금은 메뉴에서 숨겨져 있다. `frontend/tests/menu-model.test.mjs`의 숨김 12개 → 11개와 `/work`를 준비 중 예시로 쓰는 시험을 `/work/history`로 바꾼다), 계약 스크립트, `docs/api/`, 배포 문서의 바깥 요청(`holidays.hyunbin.page`), 보안 문서의 저장 항목.
- [ ] 검증: `./gradlew test --rerun-tasks`, `node --test --test-concurrency=1 tests/*.test.mjs`, `npm run build:web`, `api-inventory.mjs --check`, `frontend-api-contract.mjs --check`, `verify_documentation.py`, `verify_agent_kit.py`, `git diff --check`.
- [ ] 격리 MySQL·서버를 켜고 390·1440px·키보드로 업무일지 저장 → 주간보고 복사 → 공수 → 점검, 바꾼 다른 화면. 공휴일을 실제로 받아 오는지 로그로 확인. 켠 것만 끈다(`docker compose stop`).
- [ ] 새 리뷰어에게 전체 diff 검토. Critical·Important는 실패 시험부터.
- [ ] 07 새 RUN, backlog(IMP-026·031·039·056·058·059·060), 10 갱신, 병렬 묶음 2의 "PR 전"을 "PR #54 병합"으로. 11절·탈퇴 설계 상태를 `승인(날짜 사용자)`로. 의미 단위 커밋: 서버 → 계약 → 모듈 → 화면 → 결함 → 문서.
