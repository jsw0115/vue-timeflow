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
