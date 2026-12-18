# 검증 기록

실행: 2026-12-18, macOS(Darwin 27.2). 아래 자동 검증은 코드 `cf53068`에서 `bash .claude/skills/timeflow-dev-cycle/scripts/verify.sh`로 실행한 결과이고, 종료 코드는 확인된 것만 적는다. 브라우저는 `cf53068` 작업 트리에서 2026-12-18 11:10~11:14 KST에 확인했다.

## 자동 검증

| 명령 | 종료 코드 | 결과 | 상태 |
| --- | --- | --- | --- |
| `./gradlew test`(verify.sh) | 1 | 499개 중 1개 실패(`TimerRecordingTest.serverInstantsAreMillisecondsSoTargetEndIsExact`, 알려진 간헐, IMP-035 (16)) | REVIEW |
| `./gradlew test --rerun-tasks --tests '*TimerRecordingTest*'`(단독) | 0 | 통과 | PASS |
| frontend `node --test` | 0 | 700/700(691 → 700) | PASS |
| `account-day-notice.test.mjs`, TZ=America/Los_Angeles·Pacific/Auckland·Asia/Seoul·UTC | 0 | 각각 5/5 | PASS |
| `npm run build:web` | 0 | 성공 | PASS |
| `frontend-api-contract.mjs --check` | 0 | 통과 | PASS |
| `python3 scripts/docs/verify_documentation.py` | 0 | 통과 | PASS |
| `python3 -B scripts/verify_agent_kit.py` | 0 | 통과 | PASS |

RED 확인: `routine-store.test.mjs`의 LA·Auckland·error→ready 시험이 구현 전 실패(Task 1), `account-day-notice.test.mjs` 5개 중 4개 실패(Task 2), 포커스 가드 시험 1개 실패(`cf53068` 수정 전).

## 브라우저

환경: chrome-headless-shell 158 + puppeteer-core(scratchpad, 프로젝트 의존성에 넣지 않음), 격리 개발 DB·`chat-local`·Vite, 에뮬레이트 시간대 Asia/Seoul, `GET /api/user/profile`만 가로챔. 계정은 America/Los_Angeles·하루 시작 4시(브라우저 날짜 12-18, 계정 날짜 12-17), 시험 계정 `t7-*@example.com`(격리 개발 DB에만 있음).

| 시나리오 | 결과 | 상태 |
| --- | --- | --- |
| A 루틴 화면(1280 → 390px): 무응답 약 10.18초에 중단 뒤 안내 표시, 완료 클릭은 PUT 0건·차단 문구·체크 안 됨, 390px 가로 넘침 없음(scrollWidth 390), 버튼에 포커스 후 Enter(가로채기 해제)로 "계정 정보를 불러왔어요."·포커스가 안내로 이동(2px 외곽선)·두 안내 모두 사라짐·계정 날짜 12-17, 다시 클릭하면 `PUT /history/2026-12-17` 200이고 서버 이력에 12-17 완료 | 기대대로 | PASS |
| B `/routines?new=1`: 시작일 12-18(브라우저), 시작일 아래 안내와 버튼, 입력의 `aria-describedby`가 안내 id, Enter로 다시 불러오면 12-17, 저장 POST `startDate` 2026-12-17 201 | 기대대로 | PASS |
| C 홈: 안내 표시, 홈 루틴 클릭은 PUT 0건·차단 문구, 다시 불러오기 뒤 안내 사라짐 | 기대대로 | PASS |
| D 계정 전환(후속 5의 NOT_RUN 해소): A(LA) ready 뒤 로그아웃 없이 B(서울) 로그인, B 프로필 무응답 → 0.9초 시점 status loading·시간대 ''(A 값 비움), 10초 뒤 error·시간대 ''·안내 표시 | 기대대로 | PASS |
| E 삭제된 루틴(후속 5의 NOT_RUN 일부 해소): 화면을 띄운 뒤 API로 삭제하고 클릭 → PUT 404 → "다른 곳에서 삭제된 루틴이에요." | 기대대로 | PASS |
| F 키보드·포커스: 시작일 입력에서 Tab으로 버튼 도달, `:focus-visible` true, 2px 외곽선. 3초 지연 중 Enter 뒤 제목 칸으로 옮겨 입력하면 불러오기가 끝난 뒤에도 포커스는 제목 입력, 입력값 유지 | 기대대로 | PASS |
| 다시 불러오기 버튼 높이 42px(DESIGN.md 114·121행과 `--control-height` 토큰 42px을 따름, 터치 44px 목표(DESIGN.md 392·701행)와의 차이는 기존 시스템 전체 문제로 이번에 바꾸지 않음) | 확인 | REVIEW |

콘솔: 삭제 시나리오의 404 리소스 로드 오류 1건 외 pageerror 없음.

## NOT_RUN

- 320px, 200% 확대, 화면 낭독기, Chrome 외 브라우저·실기기
- 실제 오클랜드 계정(브라우저보다 앞선 시간대): 단위 시험만
- 오늘 이력 읽기 실패 때 PUT 미전송의 브라우저 확인(단위 시험만)
- 이력을 아직 못 읽은 상태에서 404가 나는 경로(`f6d91f3`의 삭제 루틴 경로)의 브라우저 재현(단위 시험만)

## 리뷰

- Task 1: 승인(Minor만). Task 2: Important 1건(성공 뒤 무조건 포커스 이동이 입력 중 포커스를 빼앗음)을 `cf53068`에서 고쳐 재검토 승인.
- 최종 전체 브랜치 리뷰(opus): With fixes. Important 1건은 문서·verify 미완(이 기록으로 처리). Important 1건은 기존 결함으로 `migrationEntry().adopt`가 계정 정보 실패 중에도 브라우저 날짜로 완료 PUT과 `startDate`를 보내는 것이며 이번에 고치지 않고 IMP-041 (a-1)로 기록(DEC-95는 이 경로를 막지 않음). Minor는 IMP-041 (e)에 기록.

- 보안: SW 49·웹 28·OWASP는 새 입력·권한·DB 조회가 없어 N/A.
- 웹 접근성: 색만으로 알리지 않고 문구와 버튼으로 알린다. 1280·390px, 키보드 조작·포커스는 브라우저로 확인(PASS). 320px·200% 확대·화면 낭독기는 NOT_RUN.
- 오탐 제외: 없음.
- 남은 위험: backlog IMP-041 (a-1)·(e)·(c)의 나머지. 화면 시험은 소스 검사 위주여서 화면 동작의 근거는 위 브라우저 결과다.
- 다음 명령: `git log --oneline 9638897..HEAD`, 이어서 `bash .claude/skills/timeflow-dev-cycle/scripts/verify.sh`와 `python3 scripts/docs/verify_documentation.py`.
