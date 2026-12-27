# 결정·근거·인수인계 메모

## 이어하기
- 작업 폴더(합치는 곳): `.claude/worktrees/ready-work`, 브랜치 `feat/ready-work`. 원본 폴더는 읽기만 한다.
- 원본의 시작 상태: `git status --porcelain`·`git diff | shasum`을 scratchpad `orig-status.txt`·`orig-diff.sha`에 저장. diff 해시 `d51a215640c110b42c77d99f1549f80e510b098b`.
- 항목 폴더: `.claude/worktrees/P<n>`, 브랜치 `wt/P<n>`, 화면 의존은 `ready-work/frontend/node_modules` 링크.
- 동시 실행: 최대 4, 서버 코드(P2·P3·P7·P13)는 동시에 최대 2.
- 차수마다: diff 읽기 → 하나씩 병합 → 검토 에이전트 1 → 결함 반려 → 전체 시험·빌드 → 폴더 제거.
- 남은 순서: 1차 → 2차 → 3차 → 브라우저 확인 → 메뉴 공개 → 문서 → 커밋·푸시.

## 원장
- 기준선(`ae24d780`+작업 기록): 서버 910 통과, 화면 2662(빌드 뒤 2662 통과), build:web 통과. 전체 화면 시험은 `npm run build:web` 뒤에 돌린다.
- 1차: P1·P2·P3 완료. P4·P5·P6·P7 실행 중.
- 에이전트 ID: P1 a6a2b5ea471c9036d, P2 a7b39580f5109fd8e, P3 a140788a2f971422a, P4 a10b73aa645fb9895, P5 aaa617475c29b1cb5, P7 aef6b64cf6daa92a4.

## 사용자 변경과 자체 변경 구분
- 원본 폴더의 `.omd/preferences.md`, `AGENTS.md`, `MOBILE_DEVELOPMENT.md`, `frontend/package.json` 수정(stash 충돌 표시 포함)과 미추적 파일은 사용자의 것이다. 건드리지 않는다.

## 차수 사이에 넘길 것
- P3 완료(4c1752d1, c83a4f5d). 2차(P8·P9·P10)에 줄 것:
  - `createStatsClient({request}).period(from,to)` → `/api/stat/plan-actual`, dashboard와 같은 형식, 최대 367일.
  - `categoryShares(stats)` → `[{category, plannedMinutes, actualMinutes, plannedShare, actualShare}]` 실제 시간 큰 순, 합계 0이면 share null.
  - `groupRows(rows, 'day'|'week'|'month', from, to)` → `[{from,to,minutes,empty}]`, 주는 월요일 시작.
  - `periodChange(cur, prev)` → `{difference, ratio}`, 앞 기간 0이면 ratio null.
  - `donut.mjs`: `groupSlices([{label,value}])` → `[{label,value,color,mark}]`, `colorOf(label)`, `donutBackground(slices)`는 합계 0이면 'none'. 도넛과 범례에 같은 groupSlices 결과를 쓴다. `tr()`은 "그 외"와 기본 분류 이름에만.
  - `sources.planned`는 일정 전체 분을 첫날에 몰아 넣는다(기존 동작).
  - 2차 시점에 확인: 위 함수 위치(statsClient.mjs / 새 파일)는 병합 뒤 export로 확인.
- 결정 필요(사용자): 도넛 색은 분류 이름에 고정돼 P7의 사용자 분류색이 반영되지 않는다.
- 문서: `/api/stat/*`의 실제·집중 분류는 읽을 때 원본 할 일·일정에서 정한다. 백업 복원 기록은 "미분류".
- P1 문서: IMP-072 (3) 처리, 새로고침 뒤 재시도는 남은 한계. 결정: 기억이 남은 채 새 일정을 직접 고친 뒤 다시 나누면 덮어씀.
- 새로 찾은 결함(범위 밖, 고치지 않음, 백로그에 기록): 가입·관리자 계정 만들기에 이메일 길이 검사가 없어 255자를 넘으면 500(P2 보고).
- P4 완료(7521afe9, 3d716cbf). 결정 필요: 결과를 모른 채 다시 적용하면 처음 일정을 새 날짜로 옮김 / 템플릿 색은 일정에 넘기지 않음. 문서: DESIGN.md의 일정 템플릿 삭제 "예시 전용" 문구 갱신, `/events/templates` 메뉴 공개(MENU_STATUS). 남은 틈(기록만): `POST /api/events/templates`는 멱등 키를 받지 않음. P4가 tb-modal-batch3·4의 TbModal 수를 70→71로 바꿈(병합 때 합산).
- P5 완료(d8a52336, f74ca1f9). 메뉴 공개 대상 `/diary/summary`(DESIGN.md D10·숨김 목록도 갱신). 범위 밖 기록: DiaryListView 기본 달이 localDate(), "하이라이트로 저장"이 저장 없이 성공 표시(기존). 결정: 같은 날 여러 편은 날마다 한 번만 셈, 태그는 tags+본문 #태그.
- P7 완료(e22b9634, a83bd802, d700977d). 2차 P11에 줄 것(`frontend/src/store/categories.js`): `categories`(reactive {items:[{id,label,color,subs}], version, status:'signedOut'|'loading'|'ready'|'failed', saving, message}), `categoryColor(name)`, `categoryText(name)`(기본 7개만 번역), `loadCategories()`, `saveCategories(items, base?)`. option value는 label 원문, 표시는 categoryText. 기록의 지금 분류가 목록에 없어도 선택지에 남긴다. PostComposer의 머니로그 분류는 별개라 바꾸지 않는다.
  - 문서: docs/api에 categories 구역 값 모양·한도(30개, 이름 60자, 하위 20개)·400·409. 범위 밖 기록: validateDashboard `size` 없음·work-privacy `portfolioVisibility: null`이면 500 가능(미확인).
- P6 완료(0c4f6a51, ca517f1f). 문서: docs/planning/traceability.md의 FD-14, backlog, frontend/scripts/api-inventory.mjs 34행 문구 검토. 결정: 저장한 적 없으면 같은 보기에서도 저장 가능, 다른 기기 변경은 다시 열 때 반영.
- 1차 일곱 개 모두 병합. 다음: 합친 화면 시험·빌드, 서버 시험, 검토 에이전트.
- 1차 검토 에이전트 a74651d806572b046 실행 중(폴더 `.claude/worktrees/review1`, 끝나면 제거). 합친 HEAD 1fd54ef2에서 서버 시험·화면 시험·빌드 실행 중(scratchpad w1-be/w1-fe/w1-build.log).
- 1차 게이트 통과(HEAD 1fd54ef2): 서버 919/0, 화면 2738/0, build:web 통과. 검토 결과 대기.
- 2차 지시에 덧붙일 것: P11은 `store/categories.js`가 loading·failed면 items가 빈다(할 일 4: 불러오지 못해도 기본 목록으로 써야 함) → 필요하면 categories.js에 기본 목록 export를 더할 수 있게 맡는 파일에 포함.
- 1차 검토 결과 5건: [중] P4 PUT 응답 유실 뒤 고른 시각과 다른 일정이 성공 처리 / [낮] P7 409 뒤 재읽기 실패에 "불러왔어요" / [낮] P7 저장 전 GET 실패에 "저장됐는지 확인 못 함" / [낮] P5 화면을 연 채 날짜가 바뀌면 오늘 미갱신 / [낮] P7 포커스 시험이 소스 글자만 봄. P4·P5·P7에 반려. P1·P2·P3·P6 결함 없음.
- 결함 수정 실행 중: P4·P5·P7 에이전트를 다시 시작(폴더는 601a050a로 올림). 셋이 끝나면 diff 확인 → 병합 → 시험·빌드 → P8~P11 시작(2차 폴더는 그때 새로 만듦).
- 1차 완료(aa097401): 서버 919/0, 화면 2745/0, build:web 통과. 1차 폴더 제거. 2차(P8~P11) 시작.
- 2차 에이전트 ID: P8 afe2abb985624d9e5, P9 ae6c056be5b5014e9, P10 a70dda7b8a3429a43, P11 a71ace2de495a2d08 (폴더 cf92f9cb에서 시작). 끝나면 diff 확인 → 병합 → 중복 키 → 검토 에이전트 1 → 게이트.
- P9 완료(bc24d703, 98c8759b, diff 확인). 메뉴 공개 대상 /stats/daily·category·compare. 사전 키 37개 삭제(병합 뒤 i18n 시험이 실패하면 그 키만 되살림). 결정: 모든 기간 끝은 계정 오늘 / 카테고리 앞 기간은 8주 앞 같은 길이 / 원본 링크는 끝난 주·달의 실제만 / 완료한 할 일은 기한 기준 / 여러 날 일정의 계획은 시작일에. 브라우저에서 볼 것: 1200px 미만 2열 카드와 "기록이 아직 없어요" 큰 글자.
- P11 1차 완료(7643f321, 76160304, diff 확인). Ruling: 파일 밖 항목 중 할 일 3(QuickCapture·MemoInbox 기본 분류)과 5(사용자 분류 번역 안 함, 빈 칩)는 P11에 후속으로 맡김 — 할 일을 지키는 데 필요 — 틀리면 그 커밋만 되돌리면 됨. 후속 실행 중. 결정: 거르기 칩은 기록에서 만듦, 기본 7개로 순서가 바뀌고 "기타" 추가, 목록을 비운 계정은 분류 없음.
- P11 후속 완료(99167f37). 남음(병합 뒤 검토 차례에 함께 처리): StatsSourcesView.vue:75·GroupDetailView.vue:195,213의 tr(category)가 사용자 분류 이름을 번역, P8 PlannerWeeklyView 분류 표시 확인. 빠른 기록은 카테고리를 못 읽은 동안 "개인"을 저장(알려진 한계).
- P10 완료(652d4eb2, e7dc76d0). 결정 필요(사용자): 업무 분류가 실제로는 점수에 들어가서 안내 문구를 사실대로 바꿈("업무 분류는 점수에 들어가고, 업무 기록 화면의 글은 셈하지 않는다"). 대안은 계산에서 빼기. 그 밖의 기준: 골든 타임 3일·180분 이상, 연속 뱃지 3일, 아침형 절반 이상 5~12시, 월 900×4·연 900×52, 로그아웃은 예시 없이 로그인 안내. 범위 밖: store/automations.js 41~44행 weekly-report 문구가 "메일로 보내드려요"·기본 켬(실제로는 안 보냄).
- 병합 주의: P9·P10이 stats-donut·screen-notices-imp103·dictionary를 함께 고침.
- P8 완료(48615cc6, 6b58ddde, 4d0bf0dd). 결정 필요: 로그아웃 주간의 예시 시간표를 없앰(월간·연간은 예시 유지), 완료 D-Day 카드 제거, 최장 연속은 보는 해 안, 블록 최소 1시간 높이. 문서: DESIGN.md 744행 갱신. 범위 밖: reschedule.mjs timedBlocks가 type=ACTUAL을 안 거름, 주간 화면을 연 채 기록을 끝내면 옆 카드는 다시 안 읽음, 하루 시작≠0이면 블록 14번 요청(shortcut). 브라우저: 주간 표 열 88px 가로 스크롤·글자 잘림.
- 2차 네 개 병합(151c3332). P10 병합 때 사전·screen-notices 충돌을 풂(빈 반복 시험 1개 삭제, 중복 문구 1줄). 게이트 실행 중(w2-fe.log), 검토 에이전트 a28dbcf5c6fdc4786(폴더 review2).
- 검토 뒤 P11에 함께 맡길 것: StatsSourcesView.vue:75·GroupDetailView.vue:195,213의 tr(category)를 categoryText로.
- 2차 게이트 통과(151c3332): 화면 2802/0, build:web 통과. 서버 코드 변경 없음(919 결과 유효). 검토 결과 대기.
- 2차 검토: 낮음 4건(P8 결함 없음). P9 겹친 계획 시간을 더한다는 설명 없음 / P11 HomeView:304 빈 분류의 구분점·분류 번역 / P10 골든 타임이 시각별 버림 뒤 합산 / P10 작은 비율이 보드는 "0%". 참고: 분류 색이 화면마다 다름(주간은 사용자 색, 도넛은 고정 색). P9·P10·P11에 반려.
- 2차 결함 수정 실행 중(P9·P10·P11 재시작, 700be7ae 기준). 끝나면 diff 확인 → 병합 → 게이트 → P8~P11 폴더 제거 → 3차(P12·P13).
- 2차 완료(da41b958): 화면 2809/0, build:web 통과, 서버 코드 변경 없음(919 유효). 2차 폴더 제거. 3차 P12·P13 시작.
- 3차 에이전트 실행 중: P12, P13 (폴더 d0e1ab0a에서 시작). 끝나면 diff 확인 → 병합 → 서버 시험·화면 시험·빌드 → 검토 → 브라우저 확인 → 메뉴 공개 → 문서 → 푸시.
- P13 완료(8f0fab49, ee23ea84, diff 확인). 병합 뒤 frontend에서 `node scripts/frontend-api-contract.mjs` 실행(안 하면 --check 실패, CI). API 문서: GET /api/search types(허용값 schedule, routine_record, diary, memo, dday, money, review, work_record, wiki, wbs, career, portfolio, report, career_activity, job_application, task, routine, event; 빈 값·모르는 값 400). 결정 필요: 회사명으로 검색 안 됨·결과에 회사명 숨김. 남은 것: 끝난 지원 결과는 화면에서 숨겨져 안 보임, 기록을 바로 열지 않고 목록을 엶. 후속(CareerDocsView 탭) 실행 중.
- P12 완료(e6714109, diff 확인). 문서: IMP-076 (12) 처리, 브라우저 확인 NOT. 결정: "다시 삭제"는 확인 창을 거침. 범위 밖: 메모 삭제는 확인 창 뒤 계정 변경을 안 봄(기존), 다른 화면의 삭제는 미확인. P13 후속이 끝나면 P12·P13 병합.
- P13 후속 완료(427dabc7). 결정 필요: 탭이 바뀌면 문서 버전 이름·공개 링크 입력·한 번만 보이는 링크 주소 등 저장 전 입력이 묻지 않고 사라짐(탭 단추와 같은 동작).
- 3차 병합(P12·P13)·API 문서(5c829753). 게이트 실행 중(w3-*.log), 검토 에이전트 ade4901c2fc121370(폴더 review3).
- 메뉴 공개 에이전트 a5f1f5bbca1eb4c53(폴더 `.claude/worktrees/menu`, 브랜치 wt/menu). 게이트 통과 뒤 병합. 문서 번호: IMP-109~, DEC-239~, RUN-399~.
- 3차 게이트 통과(5c829753): 서버 928/0, 화면 2835/0, build:web 통과.
- 브라우저 확인 환경(내가 띄움, 끝나면 지움): docker ready-verify-mysql(127.0.0.1:13399), ready-verify-redis(16399), 백엔드 18099, vite 15173.
- 메뉴 병합(2d75b1a1). 브라우저 확인 중: 로그아웃·빈 계정·데이터 계정 1280 확인. 결함 1: 1280에서 주간 시간표 토·일 가림 → P8 에이전트(afe2abb985624d9e5)가 `.claude/worktrees/fix8`(wt/fix8)에서 수정 중. 확인 계정 verify@example.com / empty@example.com(일회용 DB).
- 브라우저 확인(chrome-devtools 격리 컨텍스트, 서버 18099·vite 15173): 로그아웃·빈 계정·데이터 계정, 390·320px 15개 화면 넘침·잘림 0, 서버 끔 상태 12개 화면 안내+다시 시도, 통합 검색 새 종류 OK, P12 삭제 실패 알림 OK. 결함: (1) 1280 주간 토·일 가림 → fix8 b483c7a8 병합(ea47ba58). 겹침 3일 이상이면 여전히 시간표 안 가로 스크롤(결정 항목). (2) 일간 통계 빈 값 2rem, 도넛 글자 겹침 → fix9(P9 에이전트) 진행 중. (3) 범위 밖: 플래너 ACTUAL 항목이 계획 블록으로 보임(앱은 만들지 않음).
- 3차 검토(ade4901c2fc121370) 낮음 3건. 409 뒤 읽기 실패→P12 에이전트, 검색 단추 초점→P13 에이전트에 보냄. 보고서 결과가 /work를 여는 것은 결정 항목(서버 응답에 프로젝트·기간 없음). 경력은 제목만 검색(역할·기술 등 안 걸림).
- 검토 결함 2건 병합(922bee97→98ff9e44, 4db04a97→9dde8cdb). 최종 게이트 통과(RUN-403). 남은 것: 정리(서버·컨테이너·작업 폴더), 원본 폴더 확인, feat/ready-work 푸시, 예약 삭제, 최종 보고.
- 사용자가 모든 기능의 시연·녹화를 요청했다가 "지금 하지 말고 하던 작업 진행"이라고 함. 중단한 시연 자료 스크립트는 일회용 DB에만 썼고 컨테이너와 함께 지운다.
- 완료: feat/ready-work 푸시(PR 없음), 확인용 서버·컨테이너·작업 폴더·예약 정리, 원본 폴더 변화 없음. 다음: 사용자가 설계 12 DEC-239~DEC-244를 확인하고, 필요하면 PR을 요청한다. ready-work 작업 폴더는 병합 전이라 남긴다.
