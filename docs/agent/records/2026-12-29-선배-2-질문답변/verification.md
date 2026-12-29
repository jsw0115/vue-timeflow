# 검증 기록

- 실행 일시/환경: 2026-12-29, macOS. JDK 17, Node, Docker의 `mysql:8.4`·`redis:7.4-alpine`(이 작업에서 만든 컨테이너, 끝나고 지움).

| 명령 | 종료 코드 | 결과 |
| --- | --- | --- |
| `cd backend && ./gradlew test --console=plain` | 0 | 1015건, 실패·오류·건너뜀 0 |
| `cd frontend && npm run build:web` | 0 | 빌드 성공 |
| `cd frontend && npm run build:admin` | 0 | 빌드 성공 |
| `cd frontend && node --test --test-concurrency=1 tests/*.test.mjs` | 0 | 2906건 통과. 앞서 한 번은 `today-view`의 소스 모양 검사 1건이 메뉴 추가 때문에 실패해 고침 |
| `cd frontend && node scripts/frontend-api-contract.mjs --check` | 0 | 작업 414개, 스키마 271개 |
| `python3 -B scripts/verify_agent_kit.py` | 0 | 구조 검사 PASS(앱의 보안·접근성 검사는 아님) |
| `python3 scripts/docs/verify_documentation.py` | 0 | errors 없음 |

- MySQL 8.4(RUN-415): PASS. 앱을 `--spring.profiles.active=chat-local`로 격리 DB에 연결. `--spring.flyway.target=20`으로 V20까지 올려 자료를 넣은 뒤 다시 띄워 V21 적용. HTTP 병렬 요청으로 확인.
  - 동시 채택 30회×4: 모두 200, 채택은 두 답변 중 하나.
  - 채택과 그 답변 삭제 동시 30회(순서를 번갈아 늦춤): 지운 답변이 채택으로 남지 않음.
  - 하루 질문 병렬 30건: 201 10건, 429 20건.
  - 두 관리자가 같은 대상 처리 12회: 200·409, 처리자와 처리 내용 하나.
  - 처리와 글쓴이 삭제 동시 20회: 200/204, 200/404. 남은 대기 신고와 보이는 글 없음.
  - 처리와 계정 파기: 파기 뒤 계정 ID 0건, 500 없음. 실제로 겹친 것은 한 계정(200 20, 409 3, 404 17).
  - 앱 로그의 ERROR·SQL 예외·collation 혼합·교착 0건. 부르지 않은 API의 SQL은 확인하지 않았다.
- 누출 시험(RUN-413): PASS. 가림을 끈 상태에서는 2건 모두 FAIL.
- 브라우저 320·390·1280px·키보드(RUN-416): FAIL(포커스 2건). 배치와 흐름은 PASS. 아래 "브라우저 확인" 참고.

## 브라우저 확인 뒤 고친 것(2026-12-29)

아래 RUN-416 표는 고치기 전의 관찰이다. 여기 고친 것은 자동 시험으로만 확인했고 브라우저 재확인은 NOT_RUN이다.

| 고친 것 | 자동 시험 |
| --- | --- |
| 빈 결과의 `필터 지우기` 뒤 포커스를 검색어 칸으로 | `mentor-content.test.mjs` |
| 신고 처리 뒤 포커스를 다음 행의 버튼이 아니라 행(없으면 제목)으로 | `mentor-report-admin.test.mjs` |
| 연락처 확인 창의 첫 포커스를 `고치기`로 | `mentor-content.test.mjs`(`tone`) |
| 탈퇴 화면·계정 삭제 안내에 유예 중·삭제 때의 선배 글 처리 | `mentor-me.test.mjs` |
| 작성자 확인이 404·409로 행이 사라지면 다른 행의 버튼이 아니라 행(없으면 제목)으로 | `mentor-report-admin.test.mjs` |
| 답글에 경로의 글 ID가 아니라 읽은 글의 ID 저장 | `MentorDeletionTest.replyStoresTheIdOfThePostRow` |
| 누설 시험이 거절 응답을 건너뛰지 않게 | `MentorLeakTest` |

화면 이동 뒤 포커스(IMP-127), `disabledReason` 표시(IMP-128), 알림 `×` 크기(IMP-129)는 고치지 않았다.

고친 뒤 전체를 다시 실행했다.

| 명령 | 종료 코드 | 결과 |
| --- | --- | --- |
| `cd backend && ./gradlew test --console=plain` | 0 | 1016건, 실패·오류·건너뜀 0 |
| `cd frontend && npm run build:web` | 0 | |
| `cd frontend && npm run build:admin` | 0 | |
| `cd frontend && node --test --test-concurrency=1 tests/*.test.mjs` | 0 | 2908건 통과(작성자 확인 거절 뒤 포커스 수정까지 다시 실행) |
| `cd frontend && node scripts/frontend-api-contract.mjs --check` | 0 | 작업 414개, 스키마 271개 |
| `python3 -B scripts/verify_agent_kit.py` | 0 | |
| `python3 scripts/docs/verify_documentation.py` | 0 | errors 없음 |

## 브라우저 확인(RUN-416)

- 환경: 2026-12-29, 격리 컨테이너 `mentor2-br-mysql`(mysql:8.4, tmpfs)·`mentor2-br-redis`(끝나고 지움), `chat-local` 백엔드 jar, 사용자 앱 5173·관리자 앱 5174 Vite 개발 서버. 설치된 Chrome을 `playwright-core`로 헤드리스 구동(390·320은 모바일·터치 에뮬레이션). 시험용 가짜 계정 4개.

| 항목 | 결과 | 관찰 |
| --- | --- | --- |
| 가로 넘침(1280·390·320) | PASS | 신청·프로필·규칙·질문/팁 쓰기·비슷한 질문·글·댓글 고치기·채택·신고 창·목록/검색/빈 결과·공개 프로필·관리자 심사/선배 목록/확인 창/선배 신고 탭에서 `scrollWidth`=`clientWidth`. 화면 밖 요소와 겹친 조작 요소 0건. 하단 고정 메뉴는 390·320에서 본문을 끝까지 내렸을 때 마지막 조작 요소를 가리지 않음(질문·팁 쓰기, `/mentors/me`, 질문 화면, 공개 프로필, 목록) |
| 흐름 | PASS | 신청→관리자 승인→프로필 공개→팁→규칙 동의→익명 질문→답변→댓글→채택→도움됐어요→신고 2건→작성자 확인→경고 1건·숨김 1건 |
| 익명 가림 | PASS | 답변자 화면과 `/api/mentor/posts` 응답 본문의 작성자는 `{"kind":"anonymous"}`. 질문자 이름·이메일·계정 ID 없음 |
| 알림과 링크 | PASS | 작성자 M 4건, A 3건을 눌러 확인. 숨김 알림은 `/settings/support`(1:1 문의 있음), 신고 결과·경고는 `/mentors`, 답변·채택은 질문, 승인은 `/mentors/me` |
| 경고·무시의 확인 창 | REVIEW | `경고`는 확인 창 없이 바로 보낸다(`mentor-report-admin.test.mjs`가 고정한 동작). 보낸 뒤 포커스가 다음 신고의 `경고`로 가서, Enter를 두 번 누르면 서로 다른 두 사람의 신고가 모두 `WARN`으로 끝난다(DB에서 확인) |
| 확인 창의 첫 포커스 | REVIEW | 삭제·숨김·해제 창은 `취소`, 연락처 확인 창은 `그대로 올리기`(`TbDialog`의 `tone` 규칙) |
| 빈 답변·댓글 올리기 | REVIEW | 버튼이 `aria-disabled`이고 이유 "내용을 써 주세요."는 `hidden` 요소라 `aria-describedby`로만 전달된다. 화면에는 보이지 않는다(`TbButton` 공통 동작). 질문 쓰기 폼은 항목별 오류를 화면에 보이고 첫 항목으로 포커스를 옮긴다 |
| 숨긴 팁 | PASS | 작성자와 타인 모두 "지워졌거나 볼 수 없는 글이에요". 이때 `GET /api/mentor/posts/{id}` 404는 예상한 응답 |
| 메뉴 | PASS | 1280 왼쪽 메뉴, 390·320 `더보기`에서 `/mentors` 진입. 관리자 390·320 메뉴에서 선배 심사·커뮤니티 관리 진입 |
| 콘솔·요청 | PASS | 주요 화면을 3폭으로 다시 순회해 콘솔 오류·경고와 실패 요청 0건. 흐름 중에는 위 404 외 0건. 백엔드 로그 ERROR·Exception 0건 |
| 다크 테마 | PASS | 질문 화면과 목록. 글자 대비 4.5:1 미만 0건(글자 요소 자동 계산) |
| 비슷한 질문 새 탭 | PASS | 키보드 Enter로 새 탭, 로그인 유지, 원래 탭의 입력 유지 |
| 키보드 순서·focus-visible | PASS | 질문 쓰기 폼과 팁 목록의 Tab 순서, 화살표 탭 전환, 윤곽선 2px 표시 |
| 창을 닫은 뒤 포커스 | PASS | 신고 창(Esc·취소는 신고 버튼, 보낸 뒤는 접수 문구), 반려·해제·삭제 창 Esc, 연락처 확인 창 Esc, 이탈 확인 창 Esc |
| 댓글 고치기·그만두기·삭제, 채택, 도움됐어요 뒤 포커스 | PASS | 해당 댓글, 댓글 제목, 누른 버튼에 남음 |
| 질문/팁 올리기, 글 `수정`, 고친 글 `저장` 뒤 포커스 | FAIL | 네 경우 모두 `document.activeElement`가 `body`. `App.vue`에 화면 이동 뒤 포커스 처리가 없음. `더보기`→`알림`도 같아 앱 공통 |
| 빈 결과의 `필터 지우기` 뒤 포커스 | FAIL | 누른 버튼이 사라지고 `body` |

- 선배 밖 관찰(고치지 않음): 알림 목록의 `×` 버튼이 390·320에서 16×16px이고 글자 상자(30px)가 버튼보다 넓다. 알림 수 배지는 46>42px로 측정되나 화면에서 잘린 것은 없다.
- NOT_RUN: 화면 낭독기, 실기기·Safari·Firefox, 200% 확대, 고대비·파스텔 테마, 영어 화면, 답변·댓글·프로필 신고, `무시`·`자격 해제`·반려 실행, 증빙 내려받기, 신청 취소, 관리자 화면 전체 Tab 순서, 내 질문에 다른 사람이 단 댓글의 알림.
- 스크린샷: `.superpowers/sdd/2026-12-26-mentor-2-content/shots/`(커밋하지 않음).
- 보안: 관련 항목의 판정과 근거는 [security-checklist.md](security-checklist.md). 고른 항목 밖의 SW 49·웹 28 전체 점검은 NOT_RUN.
- 웹 접근성: 관련 KWCAG 항목의 판정은 [security-checklist.md](security-checklist.md). 33개 전체 점검은 NOT_RUN.
- 오탐 제외: 없음.
- 남은 위험과 승인 필요: DEC-253~DEC-256 사용자 확인, DEC-257의 배포 조건, IMP-123, IMP-126, IMP-127.

## 브라우저 재확인(RUN-417)

- 환경: 2026-12-29, `8f0db6ff`. RUN-416과 같은 방식의 격리 MySQL 8.4·Redis 7.4(끝나고 지움), `chat-local` 백엔드, 사용자 앱·관리자 앱 Vite 개발 서버, 설치된 Chrome 헤드리스(playwright-core). 시험용 가짜 계정.

| 항목 | 결과 | 관찰 |
| --- | --- | --- |
| 탈퇴 안내: 보안 · 계정의 회원 탈퇴, 계정 삭제 안내 화면, FAQ(1280·390·320) | PASS | 일반·인증 선배·심사 중 신청자의 신청 전 화면, 신청 확인 창, 유예 화면, 계정 삭제 안내(로그인·로그아웃), FAQ를 펼친 상태. 가로 넘침·잘린 글자·겹친 조작 요소 0건. 320 화면은 눈으로 확인 |
| `/mentors` 빈 결과의 `필터 지우기`(키보드) | PASS | 검색어로 비운 경우(3폭)와 주제로 비운 경우(1280) 모두 포커스가 검색어 입력에 있고 목록이 돌아옴 |
| 연락처 확인 창의 첫 포커스 | PASS | 질문 글과 댓글 모두 `고치기`. 바로 Enter를 누르면 창만 닫히고 올리지 않으며 입력이 남음 |
| 선배 신고의 `경고`·`무시` 뒤 Enter | PASS | 첫 행·가운데·마지막·한 건뿐인 경우, `무시`, Enter 3번 연타에서 `PUT` 1건. 포커스는 남은 행 자체(없으면 제목)이고 DB의 다른 신고는 `PENDING` |
| `작성자 확인` 실패 뒤 Enter | PASS | 다른 관리자 세션에서 처리(409), 신고 행 삭제(404) 뒤 누르면 포커스가 남은 행 자체로 가고 다시 눌러도 요청 없음. 작성자 확인 기록 0건, 작성자 이름 표시 0건 |
| `작성자 확인` 연결 실패 뒤 Enter | PASS | 같은 행의 버튼에 남아 같은 신고만 다시 요청. 다른 신고 영향 없음 |

- 콘솔 오류는 일부러 만든 409·404·연결 차단 때만 나옴.
- IMP-127(화면 이동 뒤 포커스)은 고치지 않았고 FAIL로 남는다. 이번에 다시 누르지 않았다.
- NOT_RUN: 화면 낭독기, 실기기·Safari·Firefox, 200% 확대, 다크·고대비·영어의 이번 변경 화면, 탈퇴 유예가 지난 뒤의 실제 삭제.
