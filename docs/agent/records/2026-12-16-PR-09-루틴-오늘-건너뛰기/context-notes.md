# 결정·근거·인수인계 메모

- 현재 확인된 구현/설정(2026-12-16, 소스 확인): 서버 알림은 할 일·지원 마감뿐이다(`DueReminders`). 루틴 `notify`·`reminderMinutes`는 저장만 되고 읽는 곳이 없다. 알림 바로 처리는 `action.kind=="task"`만 받는다(`NotificationActions`). 쉬는 날은 `ROUTINE_RECORD.recurrence.exceptions`의 `skip`이고 지난 날짜만 연 5번 한도(`RoutineRules`). 달성률·연속 기록은 쉬는 날을 뺀다(`ScheduleService.history`). 채널(푸시·이메일·카카오톡) 설정은 저장되지 않는 예시다. 자세한 표는 설계 2절.
- 선택한 대안/이유: 알림 생성과 건너뛰기 액션은 한 브랜치에서 두 단계로 나눠 만든다(제 판단: 알림이 없으면 건너뛰기를 붙일 곳이 없다. 단계마다 커밋). 접근 A(기존 알림 구조 확장). 사용자 결정 DEC-74~77(루틴별 알림 값, 완료한 날 거부, 버튼 3개, 알림함 켜기/끄기만 저장).
- 오탐/예외와 근거·승인 상태: 설계 문서 상태 "사용자 승인 대기". 승인 전에는 제품 코드를 쓰지 않는다.
- 다음 작업·미확인: 설계 승인 → writing-plans로 계획 문서 → 계획을 사용자에게 보여 준 뒤 구현. 시간대(`Asia/Seoul` 고정 vs `DayPolicy`) 어긋남은 구현 중 시험으로 확인. 루틴 화면의 쉬는 날 추가에도 "완료한 날 거부"를 둘지는 구현 중 확인.
- 마지막 실행 명령·종료 코드·증거 경로: 읽기 전용 확인만 했다(git switch main, git switch -c feat/pr-09-routine-skip-today, grep·Read). 시험·빌드는 아직 실행하지 않았다(NOT_RUN).
- 완료한 체크리스트 항목과 남은 작업: 현황 확인·설계 문서 작성 완료. 계획·구현·검증·문서 갱신 남음.
- 중단 원인과 재개 시 첫 명령: 설계 승인 대기. 재개하면 `git status --short`로 브랜치 `feat/pr-09-routine-skip-today` 확인 후 설계 문서를 읽는다.
- 사용자 변경과 자체 변경 구분: 추적되지 않은 `graphify-out/`, `screenshots/`는 사용자 것이라 건드리지 않았다. `feat/support-ticket-types` 브랜치는 병합 전이라 건드리지 않았다. 자체 변경은 이 작업 기록 폴더와 설계 문서뿐이다.
