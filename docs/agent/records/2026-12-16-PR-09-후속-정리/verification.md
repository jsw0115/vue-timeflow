# 검증 기록

- 실행 일시/환경: 2026-12-16(KST), macOS(Darwin 27.2), Node 26.13.1(프로젝트 요구 Node >=22.12), JDK 17(OpenJDK 17.0.21.1), Python 3.15.3, 브랜치 `feat/pr-09-followup`. 자동 시험은 H2. 브라우저는 격리 MySQL 8.4·Redis(`infra/chat/compose.yml`) + `bootRun`(chat-local) + `vite`(127.0.0.1:5173) 위에서 Playwright + Chrome for Testing(헤드리스) 하나(chrome-devtools MCP는 이 기기에 Google Chrome이 없어 못 씀). 시험 계정 12개는 격리 개발 DB에만 있고 계정·비밀번호·토큰은 문서에 적지 않았다. 아래 코드·브라우저 명령은 작업별 구현자와 통제 담당이 실행한 보고를 옮긴 것이고, 문서 검사 두 개만 이 기록을 쓰는 동안 직접 실행했다.
- 명령/버전/종료코드: 아래 표.

| 명령 | 종료 코드 | 결과 | 상태 |
| --- | --- | --- | --- |
| `backend`: `./gradlew test --console=plain --tests '*DueRemindersTest' --tests '*NotificationActionsTest' --tests '*RoutineRulesTest'` (`668b195`) | BUILD SUCCESSFUL | 합계 36개(13 + 16 + 7), 실패 0·건너뜀 0 | PASS |
| `backend`: `./gradlew test --console=plain` (`3a19af7`, 1회차) | 실패 | 458개 중 1개 실패(`TimerRecordingTest.serverInstantsAreMillisecondsSoTargetEndIsExact`뿐) | REVIEW(알려진 간헐 실패) |
| `backend`: 같은 전체 실행 (`3a19af7`, 2회차) | BUILD SUCCESSFUL | 실패 0 | PASS(그 시점) |
| `bash .claude/skills/timeflow-dev-cycle/scripts/verify.sh` 안의 `backend`: `./gradlew test --console=plain --rerun-tasks` (HEAD `ccfae6f`, 최종 리뷰 뒤) | 1 | 459개 중 1개 실패(`TimerRecordingTest.serverInstantsAreMillisecondsSoTargetEndIsExact`뿐, 알려진 간헐 실패 IMP-035 (16)) | REVIEW(PASS 아님) |
| 같은 시험만 `./gradlew test --console=plain --rerun-tasks --tests '*TimerRecordingTest'` (HEAD `ccfae6f`) | BUILD SUCCESSFUL | 통과 | PASS(그 시점, 안정됐다는 뜻 아님) |
| 같은 `verify.sh` 안의 `frontend`: `node --test --test-concurrency=1 tests/*.test.mjs` | 0 | 656/656 | PASS |
| 같은 `verify.sh` 안의 `npm run build:web` | 0 | 성공 | PASS |
| 같은 `verify.sh` 안의 `node scripts/frontend-api-contract.mjs --check` | 0 | 성공 | PASS |
| 같은 `verify.sh` 안의 `python3 scripts/docs/verify_documentation.py` / `python3 -B scripts/verify_agent_kit.py` (HEAD `ccfae6f`) | 0 / 0 | 통과 | PASS |
| `frontend`: `node --test --test-concurrency=1 tests/*.test.mjs` (`3459728`) | 성공 | 656/656 통과 | PASS |
| `frontend`: `npm run build:web` (`3459728`) | 성공 | 500 kB 초과 청크 경고만(기존과 같음) | PASS |
| `frontend`: `node scripts/frontend-api-contract.mjs --check` (`668b195`) | 성공 | `Verified 349 operations and 229 schemas` | PASS |
| `.`: `python3 scripts/docs/verify_documentation.py` (문서 수정 뒤, 이 수정 이후 다시 실행) | 0 | `"errors": []` | PASS |
| `.`: `python3 -B scripts/verify_agent_kit.py` (문서 수정 뒤) | 0 | 스킬 11종·필수 문서·로컬 링크·49/28/33 항목 확인 | PASS |

- 실제 테스트 결과(작업별): 작업 1 `3a19af7`은 구현을 시험보다 먼저 써서 시험 먼저 실패(RED) 순서를 지키지 못했다. 대신 변이 검사(쉬는 날 검사 호출 제거와 표지 확인·정리 끔)에서 5개가 실패하고 원복 뒤 통과했다. 처음부터 통과한 시험(서버가 이미 맞게 동작): 366개 한도 400과 알림 미처리, 어제 알림 `snooze` 거부, 표지 없는 알림 경로, 완료 기록 없는 날의 쉬는 날 허용. 수정 1회차 `668b195`: 서버 전용 표지 종류를 생성된 API 문서에서 뺐고(`--check` 233 → 229 스키마), 정리 충돌 시험을 더했으며(변이로 실패 확인) 한도 시험이 메시지도 확인하게 했다. 작업 2 `b7e37dc`: 새 시험이 import 오류로 먼저 실패한 뒤 650/650. 작업 3 `5e80566`: `canUndoSkip` 없음으로 먼저 실패한 뒤 656/656. 수정 `3459728`: 단언 3개를 더하고 되돌린 상태에서 1건 실패를 확인한 뒤 적용, 656/656. 작업별 코드 검토: 작업 1 CHANGES NEEDED 후 수정 1회차로 해소, 작업 2·3은 Important 이상 지적 없음. 브라우저(증거는 작업 폴더 밖이라 저장소에 없다): K1 되돌리기 링크 수명, K2 409 낡은 버튼과 네트워크 실패 때 버튼 유지, K3 완료한 날 쉬는 날(클라이언트가 오늘을 막고 서버 400 문구는 낡은 화면·지난 날에서 보임), K4 지운 알림 재생성 없음, K5 설정(불러오기 실패 때 컨트롤 막힘·바꾼 키만 합침), K6 헤더 패널, K7 이미 쉬는 날인 알림 건너뛰기, K8 영어, K9 콘솔·네트워크 모두 PASS이고 BUG-1(390px에서 낡은 루틴 행 제목이 43px 열)을 `3459728`로 고친 뒤 R1~R3 PASS(제목 148px, 행 94px, 넘침 없음). 폭은 1440·768·390만 쟀다.
- 보안(`security/SECURITY_POLICY.md`에서 이번 변경에 해당하는 것만):
  - 소유권 범위: 새 표지와 쉬는 날 검사가 모두 계정 기준이다(표지는 `owner_id`별 한 알림 ID당 한 행, 루틴 행은 `store.lock(user, …)`로 잠가 읽음). 다른 계정의 같은 알림 ID에 영향이 없음을 시험으로 확인(PASS).
  - 입력 검증: 쉬는 날은 새로 더한 날짜만 이전 저장값과 비교해 완료 기록이 있으면 400이고(시험), 알림 ID는 `due:`·`routine:` 접두 알림에만 표지를 남긴다. 알림 처리 `action` 허용 목록·날짜 검사는 DEC-74~77 그대로(어제 알림 `snooze` 거부, 366개 한도 400을 시험으로 확인).
  - 새 저장 종류 누수 점검: `FeatureType.values()` 순회는 내 자료 내려받기 한 곳뿐이라 거기서 제외했고, 수동 백업은 허용 목록이라 포함되지 않으며, 생성된 API 문서에서는 `frontend-api-contract.mjs`의 제외 목록으로 뺐다. 사용자 API가 이 종류를 읽거나 쓰는 경로는 없다(컨트롤러가 종류를 명시 매핑, 소스 확인). 계정 삭제는 상태만 바꾸고 기록 행을 지우지 않아 표지도 같은 처리다.
  - 비밀값·개인정보: 새 비밀값·계정 정보 없음. 표지는 알림 ID와 정리 시각만 담는다.
  - 경쟁: `RecordService.update`가 루틴 행을 먼저 잠근다. 완료와 쉬는 날 추가가 서로 기다린다는 것은 REVIEW다: 코드 추론만 있고 동시 실행 시험 없음(H2, 서비스를 `new`로 만들어 쓰는 시험이라 두 트랜잭션이 겹치지 않는다). 알림 건너뛰기 경로의 MySQL REPEATABLE READ 틈은 최종 리뷰에서 이 브랜치의 수용 위험으로 판정했다(REVIEW, backlog IMP-036 (1)(9)).
  - SW 49·웹 28·OWASP 나머지 항목: 점검하지 않았다(N/A 판정이 아니라 NOT_RUN).
- 웹 접근성(KWCAG 해당 항목만): 처리할 수 없게 된 알림을 색이 아니라 글자 배지로 알린다(영어 포함, 알림함·헤더 패널), "쉬는 날 되돌리기"는 실제 `<a href="/routines">`(RouterLink, aria-label에 알림 제목)이고 버튼이 아니며, 불러오기 실패 때 컨트롤은 `disabled`다. 폭 1440·768·390에서 문서 가로 넘침 없음(실측), 키보드 순서와 포커스 윤곽은 PR-09 본 작업(07 RUN-311)에서 잰 값에서 달라지지 않았고 이번에는 다시 재지 않았다. 화면 낭독기, 200% 확대, 폭 320px, Chrome 외 브라우저·실기기는 NOT_RUN이다. KWCAG 전체 통과가 아니다.
- 오탐 제외: 없음.
- 남은 위험과 승인 필요: 푸시·이메일·카카오톡 발송과 채널 선택은 만들지 않았다(DEC-77). 알림 건너뛰기와 루틴 화면 완료의 MySQL 동시성 틈(REVIEW), `TimerRecordingTest` 간헐 실패(REVIEW, 원인 미확인), 409 표시가 탭 메모리뿐이라는 한계, 완료와 쉬는 날이 겹친 예전 자료의 브라우저 수정 NOT_RUN. 최종 전체 리뷰(opus, 2026-12-16): Critical 0, Important 2(REPEATABLE READ 틈 → 수용 위험, 증빙 없는 동시성 PASS → 이 기록에서 REVIEW로 정정), Minor 4(2건 문서 정정, 2건 IMP-036 (10)(11)). 이 수정(96dcf7c)의 범위 재검토는 APPROVED(Critical·Important 없음). 나머지는 backlog IMP-036. 푸시·PR·병합·배포는 요청이 없어 하지 않았다.
