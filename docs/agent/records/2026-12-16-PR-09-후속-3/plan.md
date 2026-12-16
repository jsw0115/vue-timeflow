# 작업 계획

- 요청: PR-09 후속 3(backlog IMP-035 (2)(3) 시간대·하루 시작 시각). 기능 브랜치 `feat/pr-09-followup-3`에서 작업하고 커밋까지 한다. 푸시·PR 금지.
- 현재 확인한 사실: `ScheduleService.complete`와 `history`는 `Asia/Seoul` 고정이었고 알림 처리(`NotificationActions.day`)·생성(`DueReminders`)은 `DayPolicy`(사용자 시간대+하루 시작 시각)를 썼다. `DueReminders.generateRoutines`는 `today.atTime(시각)`으로 알림 시각을 계산했다. 프런트 `routineStore`는 브라우저 달력(`localDate()`)으로 완료 날짜를 보냈다.
- 사용자 결정(질문 선택, 2026-12-16): (a) 완료 기록의 오늘을 `DayPolicy`로 통일(DEC-83), 새벽 루틴은 앞 날의 끝(DEC-84).
- 범위/제외: 서버 `ScheduleService`·`DayPolicy.Day.at`·`DueReminders`, 프런트 `dayBoundary.today()`와 서버 비교용 오늘, 시험, 문서(설계 12 DEC-83·84, 10의 7-4절, 07 RUN-314, backlog IMP-035 (2)(3)·IMP-038), 경합 스크립트 머리말. 제외: 서울 고정이 남은 다른 곳, 화면 표시용 달력, 마이그레이션, 푸시·이메일·카카오톡.
- 성공 기준: 서울 밖(오클랜드·LA)·자정 전후·`dayStartHour` 4 계정의 완료 날짜·알림 시각이 계정 기준이고 서울 계정 동작은 그대로다. 새벽 루틴 알림이 그 하루의 끝에 생기고 완료·건너뛰기 날짜가 논리 날짜다.
- 보안 관련 ID/검증: 새 입력·저장소 접근 없음. 날짜 판정은 서버가 로그인 사용자 설정으로 한다. SW/웹/OWASP 점검표 전체 대조는 NOT_RUN(해당 범위 없음으로 판단, REVIEW).
- 접근성 대상/검증: 화면 모양 변경 없음. 알림 "완료" 버튼 Tab 접근·포커스 링을 서울 계정 1440px에서 1회 확인. KWCAG 전체 점검은 N/A(UI 변경 없음).
- 사용자 요청으로 이미 허용된 작업과 추가 확인이 필요한 작업: 허용 — 브랜치 생성, 구현, 커밋, 격리 개발 DB·개발 서버 실행(내가 켠 것만 종료, `docker compose stop/down` 금지). 추가 확인 필요 — 푸시, PR, 마이그레이션.
