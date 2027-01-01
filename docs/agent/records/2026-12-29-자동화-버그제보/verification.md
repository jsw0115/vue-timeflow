# 검증 기록

- 실행 일시/환경: 2027-01-02, macOS, JDK 17, H2(백엔드 시험), MySQL 8.4(일회용 격리 컨테이너), Node 26.

## 자동 검사

| 검사 | 결과 | 내용 |
| --- | --- | --- |
| `(cd backend && ./gradlew test --rerun --console=plain)` | PASS | 130개 클래스, 1226건, 실패 0, 건너뜀 0 |
| `node --test --test-concurrency=1 --test-timeout=60000 tests/*.test.mjs` | FAIL 1건 | 3279건 중 5건 실패. 4건(주간 메일 카드 숨김, `TbModal` 수, 관리자 창 함수 시험)은 시험을 고친 뒤 해당 파일만 다시 실행해 PASS. 남은 `category-select`의 D-Day 화면 시험 1건은 `feat/input-safety`에서도 같은 실패다. 고친 뒤 전체 재실행은 하지 않았다 |
| `npm run build:web`, `npm run build:admin` | PASS | |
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

루틴 놓침과 일정 회고 알림의 실제 MySQL 확인은 NOT_RUN이다(H2 시험만).

## 화면 확인 (모두 NOT_RUN)

1440·390·320px, 라이트·다크·고대비, 영어 표시, 가로 넘침, 키보드만 사용.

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
| 2 | PASS(자동) / 화면 NOT_RUN | `refreshWaitsFiveMinutesOnlyWhenARuleIsOn`, `reviewIsOnePerDateAndNoneWhenReviewed`의 다시 실행 0건 |
| 3 | PASS(자동, MySQL) | `dismissedOnesStayAwayForGood`, MySQL 지운 뒤 0건 |
| 4 | PASS(자동) / 누르기 NOT_RUN | `overdueStartsWhereTheDueReminderEnds`, MySQL 알림의 `/tasks/{id}` 링크 |
| 5 | PASS(자동) / 누르기 NOT_RUN | `reviewIsOnePerDateAndNoneWhenReviewed`의 링크 단언 |
| 6 | PASS(자동) / 화면 NOT_RUN | `support-bug-report`, `admin-ticket-screenshots`, `TicketInputTest` |
| 7 | PASS(자동) | `support-last-screen`, `TicketInputTest.screenIsAnAddressPatternWithoutRealIds` |
| 8 | 관리자 열람·감사: PASS(자동). 파일 목록·백업: NOT_RUN | `adminListsAndOpensAndLeavesAnAuditRow`, `membersAndOtherAdminRolesAreForbidden`. 파일 목록과 백업에 없음을 직접 단언하는 시험은 없다(전용 표를 쓴다) |
| 9 | NOT_RUN | 브라우저 |
| 10 | PASS(자동, MySQL) / 화면 NOT_RUN | `memoMatchesFlagOrTag`(링크 포함), `automation-settings`의 후보 판정, MySQL 메모 알림. '메모 내용이 바뀌지 않는다'를 직접 단언하는 시험은 없다 |
| 11 | PASS(자동) | `overdueIgnoresDoneCanceledAndUndated`, `streakIgnoresMutedPausedDoneTodayAndOldRoutines` |
| 12 | PASS(자동) | `tenImagesPerDayIncludingRemovedOnes` |

처리방침 새 시행본은 아직 없다. 스크린샷 화면의 배포 조건이다.
