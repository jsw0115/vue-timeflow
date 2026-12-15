# 작업 체크리스트

- [x] 실제 소스·변경 상태 확인 — `FeatureInput`·`SupportController`·`AdminService`·`SettingsSupportView.vue`·`AdminCsView.vue`를 읽고 TICKET 생성 경로가 하나임을 확인(context-notes.md Task 1). 시작 `git status`의 사용자 변경(`graphify-out/`·`screenshots/`)은 건드리지 않음
- [x] 구현 계획·영향 분석 — context-notes.md의 결정(유형 값, 예전 문의 읽기 규칙, FAQ 근거표, 범위 밖 판정)
- [ ] 최소 변경 구현 — Task 1~5는 끝났고 일부는 의도적으로 열어 둠(아래 `[ ]`). 코드 커밋 `ceeeaf3`·`b3245ab`·`cce8814`·`028fe89`·`8915576`·`9b9bebf`·`948fdd2`
  - [x] 서버 `category` 검증·기본값(Task 1) — RED 2개 실패 확인 뒤 통과, 백엔드 433개(두 번째 전체 실행)
  - [x] 모델·사용자 문의 화면(Task 2) — RED 확인 뒤 통과
  - [x] FAQ 6개(Task 3) — RED 확인 뒤 통과, 답마다 소스 근거 확인
  - [x] 관리자 이름표·유형 거르기(Task 4) — RED 확인 뒤 통과
  - [x] 영어 390·320px 단어 끊김 수정(Task 5, `948fdd2`) — RED→GREEN, 브라우저로 재확인
  - [ ] 버그 제보 자동 첨부·스크린샷, 버그·개선 요청 상태 흐름·심각도·묶기, 유형별 수치, 관리자가 편집하는 FAQ·옮기기 버튼·FAQ 효과 — 범위 밖, backlog IMP-034 (1)~(4)
  - [ ] 유형 버튼 체크 표시(Q-33)·약관 불일치·FAQ region·이름표 낭독기 접두사·`.tag-type` 중복·`filterTickets` null·클릭 시험·760~761px 틈·영어 용어·320px 채팅 버튼 — 고치지 않음, backlog IMP-034 (5)~(19)
- [ ] 브라우저 확인 — 결과 행 40개: PASS 32(PASS(주) 2 포함)·FAIL 1(고침)·REVIEW 2·NOT_RUN 4·판정 없는 스크린샷 행 1. NOT_RUN(Safari·iOS·Firefox·실기기, 화면 낭독기, 200% 확대, 600~1024px 전체 화면)과 REVIEW(체크 표시 없음, 관리자 `.filter` 36px)가 남아 있어 닫지 않음. 표는 verification.md
- [ ] 관련 SW 49·웹 28·OWASP 체크 — 변조 `category` 400과 소유자·관리자 구분만 확인. 전체 점검은 하지 않음(N/A 판정이 아니라 NOT_RUN)
- [ ] UI KWCAG 2.2 확인 — 구조·키보드·포커스 링·44px·가로 넘침을 Chromium에서 확인. 화면 낭독기·200% 확대·다른 브라우저 NOT_RUN, 체크 표시 REVIEW
- [x] 테스트/실제 증빙 기록 — verification.md, 07 RUN-310, backlog IMP-034, 10 7-2절, 설계 17 3-2절·7절
- [ ] 백엔드 전체 시험 안정 — `verify.sh` 첫 실행에서 `TimerRecordingTest.serverInstantsAreMillisecondsSoTargetEndIsExact` 1개 실패(종료 코드 1) → 같은 클래스 3번과 전체 재실행 통과 → 문서 수정 뒤 `verify.sh` 통과(종료 코드 0). 코드가 같은데 결과가 달랐고 원인 미확인이라 닫지 않음
- [x] 기존 사용자 변경 보존, 자체 변경만 커밋 — `graphify-out/`·`screenshots/`는 건드리지 않음
- [x] 중단·재개를 위한 마지막 결과와 다음 작업 기록 — context-notes.md 마지막 절
- [ ] 푸시·PR 생성 — 요청 범위 밖(NOT_RUN)
