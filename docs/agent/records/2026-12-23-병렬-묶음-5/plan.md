# 작업 계획

- 요청(사용자 말): "병렬 묶음 5를 서브에이전트로 진행해줘. 커밋까지만 하고 푸시·PR은 하지 마."
- 브랜치: `fix/next-wave-5`(`origin/main` `cfd330e`, PR #56 병합 뒤)
- 기준: [backlog](../../../releases/backlog.md) IMP-059·061·065·066·067, [지난 기록](../2026-12-23-병렬-묶음-4/context-notes.md)
- 사용자 결정(2026-12-23, 시작 때)
  - DEC-161 IMP-065 (3): 로그인에 성공한 브라우저의 서명된 기기 표시(쿠키)로 실패 횟수를 따로 센다.
  - DEC-162 IMP-066 (1): 이력을 못 읽은 루틴은 '–' 칸으로 잠그고 다시 시도를 둔다.
  - DEC-163 IMP-066 (2): 오늘 날짜와 시간표를 모두 계정 시간대와 하루 시작 시각으로 통일한다.
  - DEC-164 IMP-059 (11): 도넛 3개의 '휴식'에 줄무늬를 넣는다.

| 묶음 | 항목 | 담당 파일 |
|---|---|---|
| A 서버 | IMP-065 (3), IMP-067 (1)(3)(4)(5)(6)(7), IMP-061 (5)(7), IMP-065 (1)(5)의 서버 몫 | `backend/**` |
| B 로그인·설정 저장 | IMP-065 (1)(2)(4)(5)(6)(9), (7)의 personaStart, IMP-059 (10) | `features/auth`, `store/personaStart·theme·careerGoal`, `features/settings/themeAccount`, `features/career/careerGoalAccount`, `shell/AppHeader.vue`, `AdminApp.vue`와 그 시험 |
| C 문구·할 일 | IMP-065 (7)의 나머지, (8), (10) | backlog (7)의 화면·모듈, `views/tasks`, `features/records/taskStore.mjs` |
| D 오늘·플래너·모양 | IMP-066 (1)~(6), IMP-059 (11) | `views/home·routines·planner`, `features/planner`, `features/records/dayBoundary·routineStore`, `components/RescheduleDialog·DayRecords`, `store/plannerDate·canvas·adminOps·appState`, `shell/AppNav.vue`, `design-system`, `styles.css`, `chat.css`, 도넛 통계 화면 |
| 조정자 | 사전, 문서, API 명세·계약, 기록, 커밋, IMP-067 (2) 로컬 확인 | |

- 성공 기준: 항목마다 고치기 전에 실패하는 시험을 본다. 묶음마다 diff를 읽고 관련 시험 뒤 커밋, 새 리뷰어의 검토와 고친 부분의 재검토. 마지막에 백엔드·프런트 전체, 빌드, API 목록·계약, 문서 검사, MySQL 8.4 겹침, 실제 서버와 브라우저.
- 기준 시험 수(묶음 4 최종): 프런트 1726, 백엔드 627. `a7afa81`과 `cfd330e`의 트리가 같아 다시 재지 않는다.
- 스키마 변경·의존성 추가: 없음. 필요해지면 먼저 묻는다. 관리자 2단계 인증은 범위 밖.
- 허용: 커밋까지. 푸시·PR·병합·배포 없음. 원본 폴더 `vue-timeflow`는 고치지 않는다.
