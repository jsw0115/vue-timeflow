# 검증 기록

- 실행 일시/환경: 2027-01-02, macOS, JDK 17, H2(백엔드 시험), MySQL 8.4(일회용 격리 컨테이너), Node 26.

## 자동 검사

| 검사 | 결과 | 내용 |
| --- | --- | --- |
| `(cd backend && ./gradlew test --rerun --console=plain)` | PASS | 130개 클래스, 1226건, 실패 0, 건너뜀 0 |
| `node --test --test-concurrency=1 --test-timeout=60000 tests/*.test.mjs` | FAIL 1건 | 코드 수정이 끝난 상태에서 3279건 중 3278건 통과. 남은 `category-select`의 D-Day 화면 시험 1건은 `feat/input-safety`에서도 같은 실패이고 원인은 확인하지 않았다 |
| `npm run build:web`, `npm run build:admin` | PASS | 사용자 앱 묶음에 앱 버전이 들어가고 관리자 문의 API 경로는 없다 |
| `frontend-api-contract.mjs --check`, `api-inventory.mjs --check` | PASS | 424 작업, 281 스키마 |
| `build_current_database.py --check` | PASS | |
| `verify_agent_kit.py`, `verify_documentation.py`, `git diff --check` | PASS | |

## 실제 MySQL (일회용 격리 컨테이너, 확인 뒤 지움)

| 항목 | 결과 | 내용 |
| --- | --- | --- |
| V21까지 적용한 스키마에 V22 적용 | PASS | `flyway.target=21`로 올린 뒤 다시 올려 V22 1건 적용 |
| 24시간 10장 한도의 동시 요청 | PASS | 8장 상태에서 2장 요청 두 개를 서버 두 대에 동시에 보냄. 5회 모두 201 1건·429 1건, 합계 10장 |
| 자동화 알림 | PASS | 켜기 전 0건. 밀린 할 일·`#할일` 메모를 켜면 2건. 지운 뒤 새로 올린 서버에서 새로 고쳐도 0건 |
| 스키마 캡처 | PASS | `build_current_database.py --check` |

루틴 놓침과 일정 회고 알림은 아래 화면 확인에서 실제 MySQL로 확인했다.

## 화면 확인

1440·390·320px, 라이트·다크·고대비, 영어 표시, 가로 넘침, 키보드만 사용.

### 결과 (2027-01-02, HEAD `88d346a4`)

Headless Chromium, `chat-local` 서버, 일회용 MySQL 8.4·Redis 7.4(확인 뒤 지움). 코드는 고치지 않았다. 이 표의 FAIL 일곱 줄은 아래 '화면 확인 뒤 고친 동작'에서 고쳐 다시 확인했다.

| 항목 | 결과 | 비고 |
| --- | --- | --- |
| 자동화 설정: 비로그인, 불러오는 중, 불러오기 실패와 다시 읽기, 저장 중, 저장 실패, 409 | PASS | 409는 다른 세션이 먼저 저장해 실제로 냈다. 실패 응답은 모의 |
| 자동화 설정: [다시 시도]를 키보드로 누른 뒤 포커스 | FAIL | 버튼이 사라지면서 포커스가 문서 처음으로 간다 |
| 자동화 설정: 기본 꺼짐, 놓친 횟수(0·15·2.5·빈 값), 업무 카테고리 두 문구, 주간 메일·갓생 메일 카드 없음, AI 탭 | PASS |  |
| 실제 MySQL 알림 네 가지 생성과 알림함 표시 | PASS | 밀린 할 일, 메모, 일정 회고, 루틴 놓침 |
| 중복 없음: 5분 안 재호출, 5분 뒤, 서버 재시작 뒤, 동시 8건, 지운 알림 | PASS | 켠 규칙이 없는 계정은 0건 |
| 알림함 거르기와 네 알림 누르기, 메모 후보·배너, 루틴 배너 없음 | PASS | 할 일·일간 플래너 날짜·메모·루틴으로 이동 |
| 버그 제보: 직전 화면·알 수 없음·스위치 끔, 안내·FAQ 문구 | PASS |  |
| 버그 제보: 그림 고르기·미리보기·빼기 포커스·4장째·준비 중·거부 문구, 키보드만으로 첨부·전송 | PASS | 긴 변 2560px 축소, 회전 JPEG 바로 섬 |
| 보내는 중, 413·429·503 뒤 글·그림 유지 | PASS | 모의 응답 |
| 24시간 10장 한도(뺀 그림 포함) | PASS | 실제 서버 429 |
| 유형 전환 뒤 유지, 로그인 만료 뒤 글·스위치 복원 | PASS | access 수명을 줄여 실제로 만료 |
| 내 문의 장수, 지우기 확인 창 Esc·취소 | PASS |  |
| 스크린샷을 지운 뒤 키보드 포커스 | FAIL | 포커스가 문서 처음으로 간다 |
| 전송 중 취소 뒤 다시 열어 보내기 | FAIL | 문의가 2건 생긴다(이번 변경 전부터의 동작) |
| 그림을 고른 뒤 유형을 일반 문의로 바꿔 전송 | FAIL | 다음 버그 제보에 그림이 남아 있다 |
| 접수일·지워지는 날 표시 | FAIL | UTC 날짜라 한국 시간 00~09시 값은 하루 이르게 보인다 |
| 관리자: 함께 온 정보, [보기] 창 겹침·Esc·답변 유지, 받는 중·지워진 파일·다시 시도, 2단계 확인 코드 창, 감사 로그, 320px | PASS | 코드 창은 확인 시각이 지난 시험 토큰으로 냈다 |
| 관리자: 실제 서버 응답(`application/octet-stream`)의 그림 표시 | PASS | Chromium, PNG·JPEG. 답변 뒤 보관 기한 90일도 확인 |
| 관리자: 창보다 긴 그림을 키보드로 스크롤 | FAIL | 화살표·PageDown·End가 듣지 않는다. 마우스 휠은 된다 |
| Chromium·WebKit 27.2(Playwright)의 캔버스 JPEG·PNG 업로드, 배포 설정 CSP에서 `blob:` 미리보기 | PASS | 관리자 그림의 CSP 확인은 Chromium |
| 폭 1440·768·390·320 × 라이트·다크·고대비의 페이지 가로 넘침: 자동화 설정, 알림함, 메모, 루틴, 고객지원, 관리자 문의 목록·답변 창·그림 창 | PASS | 768px 관리자 목록은 카드 안 가로 스크롤(기존 구조) |
| 영어 표시: 자동화 설정, 알림함, 메모, 버그 제보, 관리자 문의 | PASS | 화면 문구 기준. 서버가 만드는 알림 제목은 기존 마감 알림처럼 한국어로 남는다 |
| 390·320px 알림함의 '자동화' 종류 이름 | FAIL | 글자 중간에서 2~3줄로 나뉜다(320px에서 최대 3줄) |
| Firefox | NOT_RUN | 시험 환경에서 브라우저가 시작하지 않았다 |
| 실제 Safari | NOT_RUN |  |
| HEIC 선택 뒤 변환, iOS·Android 웹뷰·Electron 파일 선택, 화면 낭독기, 실기기 | NOT_RUN | Chromium의 HEIC 거부 문구만 확인 |

### 준비 자료

- 격리 DB와 서버(`chat-local`, 관리자 2단계 인증 꺼짐), 일반 계정 2개, OPS 권한 계정 1개.
- 일반 계정: 마감이 이틀 지난 할 일, `#할일` 메모와 태그 없는 메모, 3번 연속 놓친 루틴, 어제 끝난 '업무' 일정, '업무' 카테고리를 지운 계정 1개.
- 그림: PNG 화면 캡처, 세로로 회전된 휴대폰 JPEG, WebP, HEIC, 긴 변 2560px를 넘는 그림, 글자가 아닌 파일.

### 볼 화면과 상태

1. `/settings/automation`
   - 비로그인(스위치 비활성, 안내), 불러오는 중, 불러오기 실패와 [다시 시도], 저장 중(누른 스위치만, 포커스 유지), 저장 실패·409.
   - 네 스위치가 꺼진 상태에서 시작. 놓친 횟수 칸(켠 뒤에만, 0·15 입력 시 이전 값). 회고 카드의 업무 카테고리 두 문구. 주간 메일 항목이 없음. 갓생 화면의 메일 카드가 없음.
   - AI 연동 탭이 전과 같음.
2. 알림함: 켠 뒤 5분 간격 새로 고침에서 한 번만 생김, `자동화` 거르기, 누르면 할 일·`/planner/daily?date=`·`/memos`·`/routines`로 이동, 지운 알림이 다시 생기지 않음.
3. `/memos`: '할일 후보'에 `#할일` 메모, '아이디어'에는 없음, 켠 계정에만 배너. 메모 내용은 그대로.
4. `/routines`: '자동화 켜짐' 배너가 없음.
5. `/settings/support`(버그 제보)
   - `/tasks/{ID}`에서 들어오면 `/tasks/:id`, 새로 고침 뒤에는 '알 수 없음'. 스위치 끔 문구.
   - 그림 고르기·미리보기·빼기(포커스: 다음 빼기 버튼, 없으면 파일 칸), 4장째, 준비 중, 거부 문구, 보내는 중, 실패 뒤 글·그림 유지(413·429·503).
   - 유형을 바꿨다 돌아오면 유지. 로그인 만료 뒤 글과 스위치만 복원.
   - 내 문의의 "스크린샷 n장"과 지우기 확인 창(Esc·취소).
   - FAQ `private-info` 답과 버그 안내 문구.
6. 관리자 `/admin/cs`: 함께 온 정보(화면에서 보낸 값과 같음, 끄면 없음), [보기] 창(답변 창 위에 겹침, Esc가 위 창만 닫음, 쓰던 답변 유지), 받는 중·지워진 파일·실패와 다시 시도, 2단계 인증 만료 때 코드 창, 감사 로그의 '스크린샷 열람', 320px에서 그림 폭.
7. 브라우저별: Safari·Firefox·Chrome이 캔버스로 만든 JPEG와 PNG를 서버가 받는지, 회전 사진이 바로 서는지, 배포 CSP(`blob:`)에서 미리보기가 보이는지.

## 그 밖의 NOT_RUN

- `infra/deploy/Dockerfile.api` 이미지의 PNG·JPEG 읽기·쓰기와 2000만 화소 세 장의 메모리.
- iOS·Android 웹뷰와 Electron의 파일 선택, HEIC 선택, 화면 낭독기.

## 수용 기준(설계 8-4)

| 번호 | 결과 | 근거 |
| --- | --- | --- |
| 1 | PASS(자동, MySQL) | `nothingIsCreatedUntilARuleIsOn`, `automation-settings`의 꺼짐 기본값 시험, MySQL 켜기 전 0건 |
| 2 | PASS(자동, 화면) | `refreshWaitsFiveMinutesOnlyWhenARuleIsOn`, `reviewIsOnePerDateAndNoneWhenReviewed`의 다시 실행 0건 |
| 3 | PASS(자동, MySQL) | `dismissedOnesStayAwayForGood`, MySQL 지운 뒤 0건 |
| 4 | PASS(자동, 화면) | `overdueStartsWhereTheDueReminderEnds`, MySQL 알림의 `/tasks/{id}` 링크 |
| 5 | PASS(자동, 화면) | `reviewIsOnePerDateAndNoneWhenReviewed`의 링크 단언 |
| 6 | PASS(자동, 화면) | `support-bug-report`, `admin-ticket-screenshots`, `TicketInputTest` |
| 7 | PASS(자동) | `support-last-screen`, `TicketInputTest.screenIsAnAddressPatternWithoutRealIds` |
| 8 | 관리자 열람·감사: PASS(자동). 파일 목록·백업: NOT_RUN | `adminListsAndOpensAndLeavesAnAuditRow`, `membersAndOtherAdminRolesAreForbidden`. 파일 목록과 백업에 없음을 직접 단언하는 시험은 없다(전용 표를 쓴다) |
| 9 | PASS(화면, Chromium) | 1440·390·320px 가로 넘침 없음, 키보드만으로 첨부·제거·전송 |
| 10 | PASS(자동, MySQL, 화면) | `memoMatchesFlagOrTag`(링크 포함), `automation-settings`의 후보 판정, MySQL 메모 알림. '메모 내용이 바뀌지 않는다'를 직접 단언하는 시험은 없다 |
| 11 | PASS(자동) | `overdueIgnoresDoneCanceledAndUndated`, `streakIgnoresMutedPausedDoneTodayAndOldRoutines` |
| 12 | PASS(자동, 화면) | `tenImagesPerDayIncludingRemovedOnes` |

처리방침 새 시행본은 아직 없다. 스크린샷 화면의 배포 조건이다.

## 화면 확인 뒤 고친 동작 (2027-01-02)

`feat/input-safety`를 merge한 뒤의 코드에서 확인했다. 자동 시험은 `frontend/tests/support-screen-state.test.mjs`다. 브라우저는 headless Chromium(Playwright, 시간대 Asia/Seoul), Vite 개발 서버이고 API 응답은 흉내 냈다. 실제 서버로는 다시 확인하지 않았다.

| 동작 | 결과 | 브라우저에서 본 것 |
| --- | --- | --- |
| 보내는 중에 취소하고 다시 열어도 한 번만 보낸다 | PASS(자동, 화면) | 단추가 '보내는 중'으로 잠기고 전송 1회. 그림이 있는 전송과 없는 전송 |
| 일반 문의로 바꿔 보내면 골라 둔 그림도 비운다 | PASS(자동, 화면) | 다시 버그 제보를 골라도 그림 0장 |
| 내 문의 목록은 지금 계정의 마지막 응답만 쓴다 | PASS(자동, 화면) | 계정을 바꾼 뒤 늦게 온 목록은 쓰지 않는다 |
| 스크린샷을 지운 뒤와 자동화 '다시 시도' 뒤의 포커스 | PASS(자동, 화면) | 다음 지우기 단추, 없으면 '내 문의' 제목. 다시 실패하면 '다시 시도', 성공하면 첫 스위치. 고객지원 목록은 다시 실패하면 '다시 시도', 성공하면 '내 문의' 제목 |
| 접수일과 지워지는 날은 이 기기의 날짜다 | PASS(자동, 화면) | `16:30Z`가 다음 날로 보인다 |
| 알림함의 종류 이름은 한 줄이다 | PASS(화면) | 390·320px 한 줄, 가로 넘침 0 |
| 관리자 [보기]의 긴 그림을 키보드로 넘긴다 | PASS(화면) | 600x900, 1440x700에서 Tab 뒤 End로 끝까지 |

| 명령(위 코드, 2027-01-02) | 종료 코드 | 결과 |
| --- | --- | --- |
| `node --test --test-concurrency=1 --test-timeout=60000 tests/*.test.mjs` | 1 | 3325건 중 3324건 통과. 실패 1건은 `category-select`의 "목록 화면은 영어에서도 사용자가 지은 분류 이름을 두고 …" |
| `npm run build:web`, `npm run build:admin` | 0 | PASS |
| `node --test tests/user-build-no-admin.test.mjs`(새 빌드) | 0 | 5건 통과 |
| `TZ=UTC node --test tests/support-screen-state.test.mjs` | 0 | 16건 통과 |
| `verify_agent_kit.py`, `verify_documentation.py` | 0 | PASS |
| `./gradlew test` | NOT_RUN | merge와 이번 수정이 `backend/`를 바꾸지 않았다 |

## input-safety 7ac5ea14 병합 뒤 (2027-01-02)

병합 커밋 555a6663. 충돌은 `docs/releases/backlog.md`뿐이고 양쪽 내용을 남겼다.

| 명령 | 종료 코드 | 결과 |
| --- | --- | --- |
| `npm run build:web`, `npm run build:admin` | 0 | PASS |
| `node --test --test-concurrency=1 tests/*.test.mjs` | 1 | 3419건 중 3418건 통과. 실패 1건은 `category-select` D-Day 시험 |
| `node --test tests/user-build-no-admin.test.mjs`(새 빌드) | 0 | 5건 통과 |
| `verify_agent_kit.py`, `verify_documentation.py` | 0 | PASS |
| `./gradlew test` | NOT_RUN | 병합이 `backend/`를 바꾸지 않았다 |
