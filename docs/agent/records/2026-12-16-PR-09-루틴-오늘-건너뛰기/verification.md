# 검증 기록

- 실행 일시/환경: 2026-12-16(KST), macOS(Darwin 27.2), Node 26.13.1(프로젝트 요구 Node >=22.12), JDK 17(OpenJDK 17.0.21.1), Python 3.15.3, 브랜치 `feat/pr-09-routine-skip-today` HEAD `06b8b8f`(문서 작성 전). 자동 시험은 H2. 브라우저는 격리 MySQL 8.4·Redis(`infra/chat/compose.yml`) + `bootRun`(chat-local) + `vite`(127.0.0.1:5173) 위에서 Playwright + Chrome for Testing(헤드리스) 하나(chrome-devtools MCP는 이 기기에 Google Chrome이 없어 못 씀). 시험 계정은 격리 개발 DB에만 있고 비밀번호·토큰은 문서에 적지 않았다.
- 명령/버전/종료코드: 아래 표(`bash .claude/skills/timeflow-dev-cycle/scripts/verify.sh`, 이 문서를 쓰는 동안 실행, 문서 수정 전).

| 명령 | 종료 코드 | 결과 | 상태 |
| --- | --- | --- | --- |
| `backend`: `./gradlew test --console=plain --rerun-tasks` | 1 | 443개 중 1개 실패(`TimerRecordingTest.serverInstantsAreMillisecondsSoTargetEndIsExact`, `TimerRecordingTest.java:47`의 `ApiException`) | REVIEW(간헐 실패, 아래) |
| `backend`: `./gradlew test --tests '*TimerRecordingTest' --rerun-tasks --console=plain` | 0 | 12개 통과, 실패 0 | PASS |
| `frontend`: `node --test --test-concurrency=1 tests/*.test.mjs` | 0 | 618/618 통과(`i18n-dictionary.test.mjs` 포함, 경로 공백 실패 없음) | PASS |
| `frontend`: `npm run build:web` | 0 | `✓ built in 1.24s`, 500 kB 초과 청크 경고만(기존과 같음) | PASS |
| `frontend`: `node scripts/frontend-api-contract.mjs --check` | 0 | `Verified 349 operations and 229 schemas` | PASS |
| `.`: `python3 scripts/docs/verify_documentation.py` | 0 | errors 없음(문서 수정 전) | PASS |
| `.`: `python3 -B scripts/verify_agent_kit.py` | 0 | 스킬 11종·필수 문서·링크 확인(문서 수정 전) | PASS |
| `.`: `python3 scripts/docs/verify_documentation.py && python3 -B scripts/verify_agent_kit.py` (문서 수정 뒤 다시 실행) | 0, 0 | 둘 다 통과 | PASS |

- 실제 테스트 결과(작업별):
  - 서버 `eb6cab2`: `DueRemindersTest`+`SettingsNotificationsTest` 먼저 실패(7개 중 3개, RED) → 7/7 통과. 전체 434개.
  - 서버 `04476fb`: `NotificationActionsTest` 컴파일 실패(RED) → 13/13 통과(기존 할 일 4 + 루틴 9). 전체 443개 중 간헐 실패 1개(`TimerRecordingTest`, 단독 재실행 통과).
  - 프런트 `6dc650c`: 새 `routine-notifications.test.mjs` RED(SyntaxError) → 613/613. `815906e` 616/616 → `bd2c00e` 617/617 → `06b8b8f` 618/618.
  - 브라우저(`.superpowers/sdd/2026-12-16-pr09-routine-skip-today/browser-report.md`, 작업 폴더 밖 증거): A 알림 생성·중복 없음, B 오늘 건너뛰기(배지 `건너뜀` 글자·쉬는 날 목록·분모와 연속 기록에서 빠짐), C 완료, D 10분 뒤, E 충돌·DEC-75(완료한 날 skip 409 "이미 완료했어요."), F 헤더 패널, G 설정 스위치(저장·새로고침 유지·요청 실패 때 되돌림·포커스), H 로그아웃 시연 알림에 처리 버튼 없음, I 폭 1440/768/390/320 가로 넘침 없음·키보드 순서, J 영어 UI, K 콘솔·네트워크 오류 없음 모두 PASS. 결함 BUG-1(헤더 패널 루틴 행이 390px에서 제목 폭 29px로 깨짐)을 찾아 `06b8b8f`에서 고치고 같은 방식으로 재확인(제목 폭 170px·한 줄, 넘침 없음)했다.
- 최종 전체 리뷰 수정(커밋 `43cf2e9`): 최종 전체 리뷰에서 같은 세션 루틴 화면 갱신 누락(Important)을 찾아 고쳤고(`routineStore.refreshRoutine`을 `actOnNotification`이 부른다) 같은 페이지에서의 건너뛰기→되돌리기 브라우저 재확인은 했다(PASS: 건너뜀→새로고침 없이 `/routines` "쉬는 중" 탭·쉬는 날 대화상자에 오늘, 해제 성공, "오늘" 탭 복귀; 완료·10분 뒤·영문 409·헤더 패널도 확인, 콘솔 오류 없음). 폭 390/768과 10분 경과 뒤 재노출은 NOT_RUN. 증거: 작업 폴더 밖 `.superpowers/sdd/…/browser-report.md` "최종 수정 재확인(a160a68)" 절(추적 안 됨). 같은 수정에서 시각이 깨진 루틴 한 건이 나머지 알림을 막지 않게 했고(`DueRemindersTest` 8/8) 새 서버 안내 문구·"쉬는 날 되돌리기" 링크(RouterLink)를 더했다. 자동: 프런트 `node --test --test-concurrency=1 tests/*.test.mjs` 종료 코드 0·621/621, `npm run build:web` 종료 코드 0, 백엔드 `DueRemindersTest` 8·`NotificationActionsTest` 14·`SettingsNotificationsTest` 1 모두 통과(PASS).
- 실행하지 않은 것(NOT_RUN): 10분 뒤 재노출, 5분 제한 해제 뒤 재생성, 알림이 서울 자정을 넘길 때 만료, 폭 390/320에서 종 아이콘으로 헤더 패널 열기(종 아이콘이 768px 미만에서 숨겨짐), 화면 낭독기, Chrome 외 브라우저·실기기, 200% 확대.
- REVIEW: 버튼 높이 완료 42px·오늘 건너뛰기 42px·10분 뒤 40px(DESIGN.md 터치 목표 44px 미달, 기존 할 일 버튼과 같은 공용 클래스). 헤더 패널의 처리 가능 루틴 행은 1440px에서도 버튼이 제목 아래로 내려가 행이 약 62px → 111px. 백엔드 간헐 실패 `TimerRecordingTest.serverInstantsAreMillisecondsSoTargetEndIsExact`: 전체 실행에서 가끔 실패하고 단독·재실행에서 통과하며 이 변경을 되돌린 상태(stash)에서도 통과했다. 원인은 확인하지 않았다(RUN-307·RUN-308 기록과 같은 시험). `audit-api-docs.mjs`는 이 변경 전(stash)에도 실패한다(기존 문제).
- 보안(`security/SECURITY_POLICY.md`에서 이번 변경에 해당하는 것만):
  - 인가·소유권: 알림 행과 루틴 행을 `store.lock(user, …)`로 잠가 로그인한 사용자 것만 읽고 바꾼다(`NotificationActions.java`). 다른 계정의 알림 id와 다른 계정 루틴을 가리키는 알림은 최종 리뷰 수정에서 `NotificationActionsTest.otherUsersNotificationOrRoutineIsNotFoundAndNothingIsWritten`으로 NOT_FOUND·쓰기 없음을 확인했다(PASS).
  - 입력 검증: action 값은 `FeatureInput.choice`로 `complete|snooze|skip`만 받고, 알림의 `action.kind`는 `task|routine`만, 알림 날짜는 파싱과 사용자 오늘 비교를 거친다. 할 일 알림에 skip은 409. 건너뛰기 저장은 `RecordService.update`를 거쳐 기존 검증(366개 한도 포함)을 그대로 쓴다. 시험 `NotificationActionsTest`.
  - 중복·경쟁: 알림 id `routine:{id}:{날짜}`로 하루 한 번, 알림 행 잠금으로 한 번만 처리(이미 처리·기간 지남·다른 날짜는 409). 운영 트랜잭션 롤백은 시험이 직접 검증하지 않는다(시험이 서비스를 직접 생성).
  - 비밀값·개인정보: 새 비밀값·계정 정보 없음. 알림 제목에 루틴 제목이 들어간다(본인에게만 보임).
  - SW 49·웹 28·OWASP 나머지 항목: 점검하지 않았다(N/A 판정이 아니라 NOT_RUN).
- 웹 접근성(KWCAG 해당 항목만): 건너뜀·처리됨을 색이 아닌 글자 배지로 구분(건너뜀 배지는 중립색, 처리됨만 `ok`), 버튼 accessible name에 루틴 제목, Tab 순서 완료 → 오늘 건너뛰기 → 10분 뒤 → 읽음과 focus-visible 윤곽선 2px(실측), 설정 스위치 포커스·Space 토글, 폭 1440/768/390/320 가로 넘침 없음, 영어 UI에서 버튼·배지·설정 문구 번역(서버가 만든 알림 제목은 한국어 그대로). 터치 대상 44px는 위 REVIEW. "쉬는 날 되돌리기"는 링크가 아니라 `<button>`(router.push). 화면 낭독기·200% 확대는 NOT_RUN. KWCAG 전체 통과가 아니다.
- 오탐 제외: 없음.
- 남은 위험과 승인 필요: 푸시·이메일·카카오톡 발송과 받을 곳 선택은 만들지 않았다(DEC-77). 설정 화면의 채널 목록은 여전히 저장되지 않는 예시이며 "아직 이 채널로는 보내지 않아요"라고 적었다. 앱·알림함을 열어야 알림이 만들어진다(Q-32). 시간대: `ScheduleService.complete`는 `Asia/Seoul` 고정, 알림 처리는 사용자 시간대(`DayPolicy`)를 쓴다. 하루 시작 시각이 0이 아닌 사용자의 새벽 루틴은 `today.atTime(time)`(REVIEW). 나머지는 backlog IMP-035. 푸시·병합·배포는 요청이 없어 하지 않았다. `feat/support-ticket-types`(병합 전)가 RUN-310·IMP-034를 이미 써서 이 작업은 RUN-311·IMP-035를 쓴다. 병합할 때 번호·문서 변경 이력 충돌을 손으로 정리해야 할 수 있다.
