# 결정·근거·인수인계 메모

- 현재 확인된 구현/설정: `ScheduleService(FeatureStore, DayPolicy)`, `DayPolicy.Day.at(날짜, 시각)`, `DueReminders.generateRoutines`가 `day.at(today, time)` 사용, 프런트 `dayBoundary.today()`. Flyway·API 문서 변경 없음.
- 선택한 대안/이유: 날짜 기준 (a) `DayPolicy` 통일 / 새벽 루틴 "앞 날의 끝" — 둘 다 사용자 선택(AskUserQuestion). 설계 12 DEC-83·DEC-84, 10의 7-4절에 기록. 대안 (b) 서울 고정, (c) 요청이 날짜를 보냄은 채택하지 않음.
- 오탐/예외와 근거·승인 상태: `TimerRecordingTest.serverInstantsAreMillisecondsSoTargetEndIsExact` 전체 실행 1건 실패, 단독 재실행 통과(알려진 간헐 실패, REVIEW). 브라우저 확인은 chrome-devtools 도구가 아니라 Chrome for Testing 151을 puppeteer-core로 조작했다.
- 다음 작업·미확인: IMP-038 (프로필 로드 전 날짜, `isRoutineToday`·`isRestToday`, 루틴 폼 시작일, 새벽 루틴 화면 표시, 서울 고정이 남은 4곳, 서머타임 시험, 시험 보강, NOT_RUN 목록, 브라우저 관찰).
- 마지막 실행 명령·종료 코드·증거 경로: verification.md 참조. 브라우저 증거는 `.superpowers/sdd/2026-12-16-pr09-followup-3/browser-report.md`(git 무시 폴더)와 `/private/tmp/claude-501/s/787412685546/scratchpad/browser-verify/`(스크린샷, 임시).
- 완료한 체크리스트 항목과 남은 작업: checklist.md 참조.
- 중단 원인과 재개 시 첫 명령: 중단 없음. 재개하면 `git status`와 `git log --oneline -8`로 브랜치 `feat/pr-09-followup-3`를 확인한다.
- 사용자 변경과 자체 변경 구분: 시작 전 작업 트리에는 추적되지 않은 `graphify-out/`, `screenshots/`뿐이었고 건드리지 않았다. 나머지는 모두 이번 작업의 변경이다.
- 남은 개발 서버: 내가 켠 백엔드·프런트는 종료했다. Docker 컨테이너 `timeflow-chat-mysql-1`·`timeflow-chat-redis-1`은 켜 둔 채다(`stop/down` 금지 지시). 시험 계정 4개가 격리 DB에 남아 있다.
- 최종 전체 리뷰 반영: Critical 0·Important 1(`isRoutineToday`·`isRestToday`가 브라우저 날짜를 써 체크하면 400) → `574de87`로 고침, `38e2efc`로 서울 명시 계정 시험 보강. 새 항목은 IMP-038 (11)(12)와 (5)(6)(7)에 기록했다. 다음 명령: `git log --oneline -8`, 푸시·PR은 요청이 있을 때만.
