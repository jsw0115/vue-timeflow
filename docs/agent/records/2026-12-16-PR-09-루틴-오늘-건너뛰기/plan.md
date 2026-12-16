# 작업 계획

- 요청: PR-09 남은 것 가운데 루틴 알림과 "오늘 건너뛰기"를 만든다(알림함에서 루틴을 완료·오늘 건너뛰기·10분 뒤로 처리, 설정에서 루틴 알림 켜고 끄기). 이메일·푸시·카카오톡 발송과 채널 선택은 이번 범위 밖(DEC-77).
- 설계·계획: [설계](../../../superpowers/specs/2026-12-16-pr09-routine-skip-today-design.md)(승인 2026-12-16), [구현 계획](../../../superpowers/plans/2026-12-16-pr09-routine-skip-today.md). 결정은 설계 12 DEC-74~77.
- 현재 확인한 사실: 구현 전 서버 알림은 할 일·지원 마감뿐이었고 루틴 `notify`·`reminderMinutes`는 저장만 되고 읽는 곳이 없었다. 쉬는 날은 `recurrence.exceptions`의 `skip`(PR-22)이다. 구현 결과는 07 RUN-311.
- 범위/제외: 범위는 서버 `DueReminders`·`NotificationActions`·`ScheduleService`·`SettingsService`, 프런트 `notificationClient`·`dueSettings`·`people.js`·`NotificationsView`·`SidePanel`·`DueReminderSettings`·영어 사전, API 계약 생성기(`frontend-api-contract.mjs`)와 `openapi.json`·`operations.json`. 제외는 Flyway 변경(없음), 채널 발송·선택, 루틴 화면의 쉬는 날 추가 규칙 변경.
- 성공 기준: (1) 오늘 회차 루틴의 알림이 앱·알림함을 열 때 하루 한 번만 만들어지고, 중지·다른 요일·시작 전 아님·쉬는 날·이미 완료·알림 끔·설정 끔에는 만들어지지 않는다. (2) 알림에서 완료·오늘 건너뛰기·10분 뒤가 한 번만 처리되고 건너뛰기는 쉬는 날(PR-22 구조)로 남아 달성률·연속 기록 분모에서 빠진다. (3) 이미 완료한 날의 건너뛰기는 409. (4) 건너뜀·처리됨을 글자로 구분한다. (5) 로그아웃 시연 알림에는 처리 버튼이 없다.
- 보안 관련 ID/검증: 알림·루틴 행 소유권(`store.lock(user, …)`), action 값 허용 목록 검증, 날짜 검증, 비밀값 없음. 결과는 verification.md.
- 접근성 대상/검증: 버튼 이름에 루틴 제목, 건너뜀 배지는 글자, 키보드 도달·포커스 링, 폭 1440/768/390/320 넘침, 영어 UI. 낭독기는 NOT_RUN.
- 사용자 요청으로 이미 허용된 작업과 추가 확인이 필요한 작업: 허용 — 설계 승인, 구현, 브라우저 확인(격리 개발 DB), 문서 기록, 의미 단위 커밋(푸시 제외). 추가 확인 필요 — 푸시·병합·배포, 채널 발송(제공자 결정 뒤), `feat/support-ticket-types` 병합 시 RUN-310·IMP-034와의 번호 정리.
