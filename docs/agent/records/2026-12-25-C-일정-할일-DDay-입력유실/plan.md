# 작업 계획

- 요청: 2차 병렬 작업 갈래 C. backlog IMP-076의 (1)(2)(6)(13)(14). 입력·자료를 잃는 결함을 고친다.
- 현재 확인한 사실(b19f0f02 소스): (1) `EventListView.selectScope`가 범위를 바꿀 때마다 `resetDrafts()`로 입력을 다시 채운다. (2) 할 일·D-Day 상세에 나가기 확인이 없다. (6) `recheckSplit`은 저장·삭제 중이면 결과를 버리는데 저장소는 이미 막힘을 풀었다. (13) D-Day `remove()`는 화면을 떠났어도 `router.push('/dday')`를 부른다. (14) D-Day는 저장 중 삭제를 막지 않아 저장소의 busy 오류가 삭제 실패 문구가 된다.
- 범위/제외: `views/events/EventListView.vue`, `views/tasks/TaskDetailView.vue`, `views/home/DdayDetailView.vue`, 번역 사전, 관련 시험. 다른 IMP 항목(12·15 이후)은 제외.
- 성공 기준: 항목마다 실패 시험(RED)을 먼저 확인하고 고친 뒤 통과(GREEN). 관련 시험만 실행(전체 시험은 메인).
- 보안 관련 ID/검증: 계정이 바뀐 뒤 앞 계정 입력을 보이거나 묻지 않는다. 새 입력·API·권한 변경 없음.
- 접근성 대상/검증: 확인 창은 기존 `tbConfirm`, 비활성 삭제 단추는 `TbButton`의 `aria-disabled`+이유. 실제 화면 확인은 메인(NOT_RUN).
- 사용자 요청으로 이미 허용된 작업과 추가 확인이 필요한 작업: 자기 브랜치 커밋만. 푸시·PR·병합·서버·브라우저 실행 금지.
