# 검증 기록

- 실행 일시/환경: 2026-12-16(KST), macOS(Darwin 27.2), Node 26.13.1(프로젝트 요구 Node >=22.12), JDK 17, 브랜치 `feat/pr-09-followup-2`. 자동 시험은 H2. 브라우저·경합 확인은 격리 MySQL 8.4·Redis(`infra/chat/compose.yml`) + `bootRun`(chat-local) + `vite`(127.0.0.1:5173) 위에서 Playwright + Chrome for Testing(헤드리스) 하나, 서울 시간대의 임시 계정(격리 개발 DB에만 있고 계정·비밀번호·토큰은 문서에 적지 않았다. chrome-devtools MCP는 이 기기에 Google Chrome이 없어 못 썼다). 아래 코드·브라우저 명령은 작업별 구현자와 통제 담당이 실행한 보고를 옮긴 것이고, 문서 검사 두 개만 이 기록을 쓰는 동안 직접 실행했다.
- 명령/버전/종료코드: 아래 표.

| 명령 | 종료 코드 | 결과 | 상태 |
| --- | --- | --- | --- |
| `backend`: `./gradlew test --console=plain --rerun-tasks --tests '*RoutineRulesTest' --tests '*DueRemindersTest' --tests '*NotificationActionsTest'` (수정 1회차 뒤) | BUILD SUCCESSFUL | RoutineRules 9·DueReminders 19·NotificationActions 17, 실패 0 | PASS |
| `backend`: `./gradlew test --console=plain` (`a8ffb0f`) | 실패 | 466개 중 1개 실패(`TimerRecordingTest.serverInstantsAreMillisecondsSoTargetEndIsExact`뿐) | REVIEW(알려진 간헐 실패) |
| `backend`: 같은 전체 실행 (`045c43a`, 수정 1회차 뒤) | 실패 | 468개 중 1개 실패(같은 `TimerRecordingTest`뿐). 이 시험만 `--rerun-tasks --tests '*TimerRecordingTest'`로 다시 돌린 것은 앞 회차에서 BUILD SUCCESSFUL | REVIEW(IMP-035 (16), PASS 아님, 안정됐다는 뜻 아님) |
| `frontend`: `node --test --test-concurrency=1 tests/*.test.mjs` (`0a362f8`, 작업 2) | 0 | 657/657 | PASS |
| `frontend`: `node --test --test-concurrency=1 tests/*.test.mjs` (`52796ad`, 작업 3) | 0 | 662/662(`routine-notifications.test.mjs` 27/27) | PASS |
| `frontend`: `npm run build:web` (`52796ad`) | 0 | 성공, 500 kB 초과 청크 경고만(기존과 같음) | PASS |
| `frontend`: `node scripts/frontend-api-contract.mjs --check` (`0a362f8`) | 0 | `Verified 349 operations and 229 schemas`(재생성 전에는 실패) | PASS |
| `frontend`: `node scripts/audit-api-docs.mjs` (변경 전·후) | 1 / 1 | 변경 전후 모두 실패, 알려진 IMP-035 (16), 건드리지 않음 | REVIEW(이번 변경과 무관) |
| `.`: `node scripts/tests/skip-vs-complete-race.mjs --base=http://127.0.0.1:8080 --rounds=30` (실제 MySQL 8.4, 현재 코드) | 0 | 30회 틈 0(건너뛰기 409·완료 200), 새 백엔드에서 25회 더 틈 0 | PASS |
| 같은 스크립트, `apply`의 READ_COMMITTED 한 줄만 지운 임시 복사본(복사본은 지움) | 1 | 30회 중 30회 틈(건너뛰기 200·완료 200, 완료와 쉬는 날이 함께 저장) | PASS(스크립트가 틈을 잡아낸다는 확인) |
| `backend`: `./gradlew test --console=plain --rerun-tasks --tests '*RoutineRulesTest' --tests '*DueRemindersTest' --tests '*NotificationActionsTest'` (`7036f29`, 최종 리뷰 수정 뒤) | BUILD SUCCESSFUL | RoutineRules 9·DueReminders 22·NotificationActions 17, 실패 0 | PASS |
| `backend`: `./gradlew test --console=plain` (`7036f29`) | 실패 | 471개 중 1개 실패(같은 `TimerRecordingTest`뿐) | REVIEW(IMP-035 (16)) |
| `frontend`: `node --test --test-concurrency=1 tests/*.test.mjs`·`npm run build:web`·`node scripts/frontend-api-contract.mjs --check` (`7036f29`) | 0 / 0 / 0 | 662/662, 빌드 성공, 349 작업·229 스키마(`docs/api` 변경 없음) | PASS |
| `.`: `bash .claude/skills/timeflow-dev-cycle/scripts/verify.sh` (통제 담당, `bec1e76`, 최종 리뷰 수정 전) | 0 | backend 468개 통과(알려진 간헐 실패가 그 실행에서 실패하지 않았을 뿐 고쳐졌다는 증거 아님), frontend 662/662, build·`--check`·문서 검사 두 개 종료 코드 0 | PASS(그 시점) |
| `.`: 수정 뒤 `verify.sh` 재실행(b31d88d·7036f29 포함, 문서 커밋 전) | 0 | 백엔드 `--rerun-tasks` 471개 PASS(이번에는 `TimerRecordingTest`도 통과, 고쳐졌다는 뜻 아님), 프런트 662/662, `build:web`·API 계약 `--check`·문서·지침 검사 종료 코드 0 | PASS |
| `.`: `python3 scripts/docs/verify_documentation.py` (문서 수정 뒤) | 0 | `"errors": []` | PASS |
| `.`: `python3 -B scripts/verify_agent_kit.py` (문서 수정 뒤) | 0 | 스킬 11종·필수 문서·로컬 링크·49/28/33 항목 확인 | PASS |

- 실제 테스트 결과(작업별): 작업 1 서버는 시험을 먼저 써서 처음 실패(RED)를 확인했다. 먼저 실패한 시험: `DueRemindersTest.skippedAlertComesBackWhenTheRestDayIsReleased`, `NotificationActionsTest.applyReadsCommittedSoItSeesCompletionsCommittedWhileWaitingOnTheLock`, 쉬는 날 조회 횟수 시험. 처음부터 통과한 음성·회귀 시험(구현 전에도 맞게 동작): `dismissedSkippedAlertStaysGone`, `completedDayIsNotRevived`, `expiredOrWrongDayAlertIsNotRevived`(만료·다른 날 두 경우), `completedAlertIsNotRevived`, 수정 1회차의 `alertWithoutExpiresAtIsNotRevived`·`manyAddedRestDaysLookUpCompletionsInOneRead`. 격리 수준 시험은 애노테이션 값만 보고, 두 트랜잭션을 겹친 Java 시험은 없다(H2로는 REPEATABLE READ 틈을 못 보임): 실제 동작은 위 MySQL 경합 확인이 대신한다(스크립트는 자동 시험·CI에 들어 있지 않다). 검토 APPROVED, 판단 사항 Important(쉬는 날 검사가 모든 완료 기록을 읽음)는 7개 이하 날짜별·초과 한 번으로 고쳐 재검토 APPROVED. 작업 2: `actionErrorText`의 400 시험이 먼저 실패한 뒤 통과, 검토 APPROVED(작은 지적: 생성기의 불필요한 공백, 일반 400 문구, IMP-037 (6)(10)으로 옮김). 작업 3: 새 시험 5개 모두 구현 전에 먼저 실패한 뒤 통과, 검토 APPROVED(작은 지적: 배지 정렬 2px 이동, 스냅샷, 안내 지우기의 한계, 소스 정규식 시험, IMP-037 (2)(3)). 브라우저·MySQL(증거는 작업 폴더 밖이라 저장소에 없다): M1 경합 PASS, M2 되살리기 PASS(같은 행, `version` 3, 삭제한 알림은 안 돌아옴), M3 루틴 화면에서 쉬는 날을 만들었다 해제한 뒤 새로고침하면 알림 생성 PASS, M4 105개 루틴 계정의 링크 표시·해제 후 사라짐 PASS(실제 화면은 모든 페이지를 읽어 단건 읽기를 쓰지 않음, 단건 읽기 경로는 1쪽 응답을 빈 목록으로 바꿔 따로 확인했고 실제 사용에서 그 경로를 타는 것은 REVIEW), M5 옛 안내가 사라지고 건너뜀 배지·409 안내는 남음 PASS, M6 한도 문구 한국어·영어와 버튼 유지 PASS, M7 390px에서 낡은 행 배지 왼쪽 = 종류 글자 왼쪽(패널 37·알림함 45)·가로 넘침 없음·1440/768 행 높이 불변 PASS(낡은 행은 다른 행보다 2px 오른쪽, 알림함 768px의 루틴 109px·할 일 85px는 기준값이 없어 REVIEW), M8 콘솔·네트워크는 의도한 409·400·막은 요청뿐 PASS. 버그는 찾지 못했다. 최종 전체 리뷰(opus, Critical 0·Important 2)가 `reviveSkipped`의 오래된 루틴 읽기(트랜잭션이 아니라서 그 사이 다른 기기의 건너뛰기가 커밋되면 쉬는 날이 남은 채 되살릴 수 있음, 자료는 안전)와 남아 있던 틀린 "첫 100개" 주석을 찾았고, `b31d88d`가 되살리기 직전에 루틴과 오늘 완료를 다시 읽게 고쳤다(시험 3개 추가: 두 읽기 사이에 쉬는 날·완료가 생기는 시험 둘은 수정 전에 실패, 기준선은 처음부터 통과). 경합 스크립트도 판단 불가(완료가 2xx가 아닌 라운드 → 종료 코드 2)·원격 `--base` 거부·토큰 환경변수 우선·중간 오류 때 틈 개수 출력으로 보강했다. 이 스크립트의 판단 불가·틈 발견·수정 뒤 정리 경로는 서버에 돌려 보지 않았다(문법 검사와 인자 없음·원격 주소 거부 종료 코드 2만 확인: NOT_RUN). `7036f29`는 주석·시험 제목과 생성기 공백만 바꿨다. 커밋 `52796ad`의 제목은 틀린 전제를 담고 있어 PR 본문에서 정정한다.
- 보안(`security/SECURITY_POLICY.md`에서 이번 변경에 해당하는 것만):
- 소유권 범위: 되살림(`reviveSkipped`)·쉬는 날 검사·경합 스크립트가 만지는 모든 저장소 접근이 로그인한 사용자 계정 기준이다(알림·루틴·표지 조회에 사용자 ID를 넘김, 다른 계정의 같은 알림 ID에 영향 없음, 소스 확인). `GET /api/routine-records/{id}`는 기존 계정별 조회를 그대로 쓴다. 새로 여는 API 경로는 없다.
- 입력 검증: 알림·루틴 ID는 기존 검증을 쓰고, 알림 처리 `action` 허용 목록과 날짜 검사는 DEC-74~77 그대로다. 되살림은 서버가 `handled`·`showAfter`·`read`를 정하며 클라이언트 입력을 믿지 않는다. 쉬는 날 검사는 새로 더한 날짜만 완료 기록과 비교하고 한도 366개 400은 그대로다.
- 비밀값·개인정보: 새 비밀값·계정 정보 없음. 경합 스크립트는 토큰을 인자·환경변수로만 받고 출력하지 않으며 자기가 만든 루틴·알림만 지운다(이번 문서에도 계정·토큰을 적지 않았다).
- 경쟁: READ_COMMITTED가 알림 건너뛰기와 루틴 완료의 틈을 막는다는 것은 실제 MySQL에서 관찰했다(PASS, 위 표). 단 두 트랜잭션을 겹친 Java 시험은 없다(REVIEW, IMP-037 (4)).
- SW 49·웹 28·OWASP 나머지 항목: 점검하지 않았다(N/A 판정이 아니라 NOT_RUN).
- 웹 접근성(KWCAG 해당 항목만): 낡음·건너뜀은 색이 아니라 글자 배지(영어 포함)로 알리고, "쉬는 날 되돌리기"는 실제 `<a href="/routines">`(RouterLink, aria-label에 알림 제목)이며 버튼이 아니다. 한도 문구는 안내 영역의 글자로 보이고 처리 버튼이 남는다. 폭 1440·768·390에서 문서 가로 넘침 없음(실측). 키보드 순서와 포커스 윤곽은 PR-09 본 작업(07 RUN-311)에서 잰 값에서 달라지지 않았고 이번에는 다시 재지 않았다. 화면 낭독기, 200% 확대, 폭 320px, Chrome 외 브라우저·실기기는 NOT_RUN이다. KWCAG 전체 통과가 아니다.
- 오탐 제외: 없음.
- 남은 위험과 승인 필요: 푸시·이메일·카카오톡 발송과 채널 선택은 만들지 않았다(DEC-77). 두 트랜잭션을 겹친 Java 시험이 없고 MySQL 스크립트가 자동 시험이 아니다, `TimerRecordingTest` 간헐 실패(REVIEW, 원인 미확인), `readOne`·`needsRoutineLookup`은 안전망일 뿐이며 IMP-036 (4)의 "첫 100개만" 전제는 틀렸다(IMP-037 (1)), 되살린 알림이 헤더 종 아이콘 수에 반영되는지는 NOT_RUN. 최종 리뷰 수정의 범위 재검토는 APPROVED(Critical·Important 없음)이고 수정 뒤 전체 검증 스크립트 재실행은 종료 코드 0(백엔드 471개 PASS, 프런트 662/662, 빌드·API 계약·문서·지침 검사 종료 코드 0). 되살림 재조회 직후의 쉬는 날 재추가라는 좁은 틈은 남았다(IMP-037 (11)). 나머지는 backlog IMP-037. 푸시·PR·병합·배포는 요청이 없어 하지 않았다.
