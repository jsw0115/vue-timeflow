# 검증 기록

- 실행 일시/환경: 2026-12-23, macOS(Darwin 27.2), JDK 17, 격리 개발 DB(Docker MySQL 8.4·Redis 7.4), Playwright Chromium headless. 무거운 명령은 `taskpolicy -b`.

| 검사 | 명령 | 결과 |
|---|---|---|
| 백엔드 전체 | `./gradlew test --console=plain --rerun-tasks --no-daemon --max-workers=2` | PASS, 종료 0, 596개(실패·오류·건너뜀 0) |
| 프런트 전체 | `node --test --test-concurrency=1 tests/*.test.mjs` | PASS, 종료 0, 1673/1673 |
| 빌드 | `npm run build:web` | PASS, 종료 0(500kB 초과 번들 경고 남음) |
| API 목록·계약 | `api-inventory.mjs --check`, `frontend-api-contract.mjs --check` | PASS, 종료 0(374개) |
| 문서·지침 | `verify_documentation.py`, `verify_agent_kit.py` | PASS, 종료 0(구조 검사) |
| 공백 검사 | `git diff --check origin/main...HEAD` | PASS, 종료 0 |
| 실제 MySQL 8.4 | V16 적용, 스키마 검사, `wd_req_utc`와 `utc_timestamp()` 비교 | PASS |
| 최고 관리자 둘이 동시에 탈퇴 신청 | 따로 띄운 MySQL 8.4에서 40회 | PASS, 40회 모두 한쪽만 200, 교착 0. 탈퇴 시각 수정(`beb3c9c`) 전에 실행했고 그 뒤에는 NOT_RUN |
| 공휴일 받기 | 서버가 실제로 받음(2026년 22건, 2027년 24건) | PASS |
| 업무일지·리포트 흐름 | 실제 서버와 브라우저, 저장·이력·409·네 탭·390px | PASS, 30/30 |
| 탈퇴 흐름 | 신청·취소·틀린 비밀번호·닫힌 뒤 로그인, 390·320px | PASS, 12/12 |
| 로그인이 끝날 때 안내 | 업무일지·주간보고에서 토큰과 갱신을 모두 거절 | PASS, 8/8 |
| 날짜 칸 키보드 입력 | 주 고르기, 기간 시작 | PASS(고치기 전 FAIL) |
| 그 밖의 바뀐 화면 | 외근·포트폴리오·경력 이력·홈·캘린더·채팅·일정·카테고리 1440·390px | PASS, 20/20 |
| 요청 제한·재전송 | 끊김·503·30초 무응답 뒤 다시 보내기 | PASS(연결 복구 48ms 뒤 저절로 저장, 30초에 끝나고 로그인 유지) |
| 루틴 완료 label 높이 | 글자 작게·보통, 1440·800·600·570·540·390·320px | PASS, 14/14, 44px 이상이고 단추와 겹치지 않음 |
| 불안정 시험 | `post-index-privacy`·`canvas-account`·`account-switch-start` 각 30회 | REVIEW, 실패 0/30씩이지만 원인이 될 방식은 남음 |

- 브라우저 확인은 모두 최종 코드(`ae55dcf`)에서 했거나 다시 했다. 탈퇴·안내·날짜 칸은 `7a57bce`에서 했고, 그 뒤 바뀐 것은 날짜 칸의 연도 제한뿐이다. 출력 원본은 저장소에 넣지 않았다.
- 리뷰: 새 리뷰어 둘(서버·화면). Critical 0, Important 2(비밀번호 줄의 숫자를 결함 번호로 셈, 로그인이 끝나면 적던 내용이 말없이 사라짐)는 실패 시험부터 고쳤다. 실제 MySQL 확인에서 찾은 탈퇴 시각 9시간 오차도 고쳤다. 고친 뒤 새 리뷰어의 재검토는 NOT_RUN. 나머지는 backlog IMP-061~IMP-064.
- 보안: 로그인 없는 요청, 남의 기록, 입력 한도, 비밀번호 확인과 횟수 제한을 시험으로 확인했다. SW 49·웹 28 정식 진단은 NOT_RUN.
- 웹 접근성: 키보드 이동, 포커스, 44px, 가로 넘침을 확인했다. 화면낭독기·200% 확대·Safari·실기기·KWCAG 전체 점검은 NOT_RUN.
- 오탐 제외: 없음.
- 남은 위험: 약관·개인정보 문구는 법률 검토를 받지 않았다. 운영 DB에는 V16을 적용하지 않았다.
