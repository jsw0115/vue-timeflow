# 검증 기록

- 실행 일시/환경: 2027-01-01, macOS, JDK 17, H2(백엔드 시험), Node 26. 백엔드와 `npm ci`는 `c9d1a483`, 프런트엔드 빌드와 시험은 `edb5ba2a`에서 했다. 두 커밋 사이에 백엔드와 잠금 파일의 변경은 없다.

## 자동 검사

| 명령(위치) | 종료 코드 | 결과 | 내용 |
| --- | --- | --- | --- |
| `./gradlew test --rerun --console=plain`(`backend`) | 0 | PASS | 126개 클래스 1164개, 실패 0, 건너뜀 0 |
| `npm ci --before=2026-12-28T00:00:00Z`(`frontend`) | 0 | PASS | 잠금 파일은 바뀌지 않음 |
| `npm run build:web`, `npm run build:admin`(`frontend`) | 0 | PASS | |
| `node --test --test-concurrency=1 tests/*.test.mjs`(`frontend`) | 1 | FAIL | 3247개 중 3246개 통과, 건너뜀 0. 실패는 `category-select`의 D-Day 시험 1건. 날짜가 고정돼 있어 오늘 날짜에서 실패하며, 이 변경과 무관하고 다른 브랜치에서 고쳤다 |
| `node scripts/frontend-api-contract.mjs --check`(`frontend`) | 0 | PASS | 422 operations, 279 schemas |
| `node scripts/api-inventory.mjs --check`(`frontend`) | 0 | PASS | |
| `npm run docs:api` 뒤 변경 확인(`frontend`) | 0 | PASS | 생성 결과의 변경 없음 |
| `python3 -B scripts/verify_agent_kit.py` | 0 | PASS | 구조 검사다. 보안·접근성 통과를 뜻하지 않는다 |
| `python3 scripts/docs/verify_documentation.py` | 0 | PASS | |

## 보안과 개인정보

| 항목 | 결과 | 근거 |
| --- | --- | --- |
| 담는 칸은 허용 목록뿐 | PASS(자동) | `kept-fields`·`kept-drafts` 시험. 비밀번호·인증 코드·토큰·전화번호·이메일·파일 칸이 없다 |
| 비밀번호로 보이는 줄 | PASS(자동) | 인계 문서·업무일지·업무 보고의 보관분 전체에 그 줄이 없고, 뺐으면 알린다(`kept-labor-handover`, `kept-work-report`). 완전한 감지는 아니다 |
| 지우는 때 | PASS(자동) | 로그아웃, 다른 창의 로그아웃, 탈퇴 신청, 다른 계정 로그인, 1시간, 저장·버리기 |
| 관리자 코드가 사용자 앱에 없음 | PASS(자동) | `user-build-no-admin` 시험(새 빌드) |

## 화면 확인(모두 NOT_RUN, backlog IMP-135)

공통 순서: 로그인 → 글을 적음 → 서버에서 그 세션을 끝냄(또는 access·refresh를 모두 무효로 함) → 화면이 요청을 보내 만료 → 안내 줄 확인 → 같은 계정으로 다시 로그인 → 채움 안내와 초점 확인 → 저장.
화면마다 1440·390·320px, 라이트·다크·고대비, 한국어·영어, 키보드로 본다. 자료와 계정은 가짜로 만든다.

| 화면과 주소 | 볼 상태 | 준비 자료 |
| --- | --- | --- |
| 앱 위쪽 안내 줄, `/auth/login` | 만료 안내, `보관한 내용 지우기`, 채우지 않은 글의 `열기`·`버리기`, 지워진 기록의 읽기·`복사`, 1시간 뒤, 다른 계정으로 로그인 | 계정 2개 |
| 일정 `/events` | 이 회차부터 저장 중 끊김 → `다시 시도`, 창을 다시 열어 저장, 비교 화면, 만료 뒤 채움 | 매일 반복 일정 1건 |
| 프로필 `/settings/profile`, 하루의 기준 | 두 기기에서 서로 다른 값·같은 값 저장, 닉네임 채움 | 창 2개 |
| 다이어리 `/diary`, 할 일 `/tasks/:id`, D-Day `/dday/:id`, 메모 `/memos`, 루틴 `/routines`, 글쓰기·빠른 기록 창 | 새 글과 고치던 글의 채움, 그사이 바뀐 기록의 비교 | 종류마다 1건, 체크리스트가 있는 할 일 |
| 저장 실패 알림(앱 위쪽) | 할 일·D-Day·메모·일정을 저장하는 중에 다른 화면으로 옮기고 실패 → 만료 → 다시 로그인 → 그 화면에서 채움. 그 기록을 다른 기기에서 지운 경우 | 위와 같음, 저장 요청을 500으로 막기 |
| 업무일지 `/work/log`, 업무 보고 `/work` | 채움, 비교, 비밀번호로 보이는 줄을 적었을 때의 안내와 이미 저장된 그 줄의 복원 | 그런 줄이 있는 일지 1건, 주간 계획 1건(값은 가짜) |
| 업무 기록, WBS `/work/wbs`, 위키 `/work/wiki`, 플래너 템플릿, 이력서·자기소개서·활동·지원 | 창을 다시 열어 채움, 탭을 옮겼을 때 | 종류마다 1건 |
| 공수 계산 `/work/labor` | 고친 항목, 추가 창에 적던 항목, 지난달에서 만료, 그사이 확정된 달(추가하던 항목은 해제한 뒤 채움), 그사이 바뀐 달의 비교 | 이번 달과 지난달 공수, 확정한 달 1개 |
| 업무 히스토리 `/work/history`의 인계 창 | 창이 다시 열림, 기간과 고른 프로젝트, 연락처와 비밀번호로 보이는 줄이 빠진 안내, 저장 결과를 모른 경우 | 프로젝트 2개가 든 업무일지 |
| 커뮤니티 인증 게시판 `/community/board?id=`, 챌린지 `/community/challenge?id=`, 가입 신청 `/community/join?id=`, 만들기 창 | 글과 댓글을 함께 적던 경우, 강퇴·탈퇴 뒤, 신청 뒤 취소, 만들기 창이 다시 열림 | 회원인 커뮤니티 1개, 가입 승인 커뮤니티 1개, 글 1건 |
| 공유 그룹 `/share/groups`, 팀 결과물 `/share/groups/:id` | 그룹 만들기 창, 결과물 새로 쓰기·고치기, 그사이 바뀐 결과물, 그룹에서 빠진 경우 | 그룹 1개, 결과물 1건 |
| 1:1 문의 `/settings/support` | 분류·제목·본문의 채움, 저장 결과를 모른 경우의 안내 | 없음 |
| 선배 `/mentors/write`, `/mentors/write?kind=tip`, `/mentors/questions/:id`, `/mentors/tips/:id`, `/mentors/me` | 새 질문·팁, 고치기, 답글 둘(새 답글과 고치던 답글), 지워진 답글의 글, 프로필 | 선배 계정 1개, 질문 1건, 답글 1건 |
| 채팅 `/chat?room=` | 방마다 쓰던 글과 멘션, 보내는 중 만료된 메시지의 `실패` 표시와 다시 보내기, 나간 방의 글, 방을 옮길 때의 안내 | 방 2개, 상대 계정 1개 |
| iOS·Android·데스크톱 앱 | 실제 만료와 메모리 보관, 앱을 닫으면 없어짐 | 앱 빌드 |
| 모바일 웹 | 뒤에 둔 탭이 내려갔다 돌아온 뒤의 `sessionStorage` | 실기기 |

## 2027-01-02 검토 뒤 고친 것

고친 목표 동작마다 저장 본문이나 화면 상태를 보는 시험을 먼저 쓰고 실패를 확인한 뒤 고쳤다.

| 명령 | 결과 |
|---|---|
| `node --test --test-concurrency=1 --test-timeout=180000 tests/*.test.mjs` (frontend) | 종료 코드 1. 3266건 중 3265건 PASS, 1건 FAIL(알려진 `category-select`의 D-Day 항목). 시간 초과 0건 |
| `npm run build:web` · `npm run build:admin` | PASS |
| 빌드 뒤 `user-build-no-admin`·`kept-fields` 시험 | PASS |

전체 시험 뒤에 바꾼 것은 `keptDrafts.mjs`의 주석 한 줄과 문서뿐이다.

재검토 뒤(2027-01-02): 같은 전체 시험(3277건)은 3275건 PASS, 2건 FAIL이었다. 하나는 알려진 D-Day 항목이고, 하나는 이전 동작을 기대하던 `work-report` 시험이다. 기대값을 고친 뒤 `work-report`·`kept-secret-lines` 파일 41건 PASS. `build:web`·`build:admin`, `user-build-no-admin` PASS.

### 화면 확인(NOT_RUN)

| 화면 | 확인할 것 |
|---|---|
| 업무일지·업무 보고 | 다시 채운 글을 저장해도 계정에 저장돼 있던 줄이 남는다 |
| 글쓰기의 할 일 | 다시 저장해도 다른 기기에서 더하거나 완료한 체크리스트 항목이 남는다 |
| 설정의 로그아웃, 채팅의 로그아웃 | 확인 창을 고르는 사이 로그인이 끝나도 보관한 글이 남지 않는다 |
| 빠른 기록 | 자정을 넘겨 다시 채워도 처음 적은 날 기준으로 날짜를 읽는다 |
| 글쓰기의 업무 기록 | 다시 채운 뒤에도 연결 작업을 보고 바꾼다 |
