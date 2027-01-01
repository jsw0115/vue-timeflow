# 검증 기록

- 실행 일시/환경: 2026-12-29, macOS, JDK 17, H2(백엔드 시험). 대상 커밋 `d137ce1c`(`fix/refresh-reuse` 위로 옮긴 뒤)와 이 문서 변경.
- 화면 확인은 일회용 MySQL 8.4·Redis 7.4 컨테이너, 이 브랜치의 서버, 프런트 개발 서버와 설치된 Chrome 헤드리스로 했다. 자료와 계정은 모두 가짜이고 확인 뒤 서버와 컨테이너를 내렸다.

## 자동 검사

| 명령(위치) | 종료 코드 | 결과 | 내용 |
| --- | --- | --- | --- |
| `./gradlew test --rerun --console=plain`(`backend`) | 0 | PASS | 1144개, 실패 0, 건너뜀 0. 캐시를 쓰지 않은 실행 |
| `npm run build:web`(`frontend`) | 0 | PASS | |
| `npm run build:admin`(`frontend`) | 0 | PASS | |
| `node --test --test-concurrency=1 tests/*.test.mjs`(`frontend`) | 0 | PASS | 3017개, 실패 0, 건너뜀 0 |
| `node --test tests/user-build-no-admin.test.mjs`(`frontend`, 새 빌드) | 0 | PASS | 5개 |
| `node scripts/frontend-api-contract.mjs --check`(`frontend`) | 0 | PASS | 420 operations, 279 schemas |
| `node scripts/api-inventory.mjs --check`(`frontend`) | 0 | PASS | 420 routes |
| `python3 scripts/docs/build_current_database.py --check` | 0 | PASS | |
| `python3 -B scripts/verify_agent_kit.py` | 0 | PASS | 구조 검사다. 보안·접근성 통과를 뜻하지 않는다 |
| `python3 scripts/docs/verify_documentation.py` | 0 | PASS | errors 0 |
| `git diff --check` | 0 | PASS | |
| `docs/design/figma/generate-figma-data.mjs` | - | NOT_RUN | 기준 커밋에서도 생성기가 멈춘다(backlog IMP-120) |

옮기기 전의 전체 실행에서 시험 2건이 실패해 고쳤고, 코드 검토에서 나온 5건과 화면 확인에서 나온 1건은 시험을 먼저 써서 실패를 확인한 뒤 고쳤다. 위 표는 모두 고친 뒤의 결과다.

- 보안: [security-checklist.md](security-checklist.md). 변경 범위만 보았다.
- 웹 접근성: REVIEW. 이름·포커스·`aria-invalid`는 시험으로, Tab 순서·보이는 초점·창 안의 초점·명암비 4.5 이상·200% 확대는 브라우저에서 확인했다. 화면 낭독기는 NOT_RUN.
- 오탐 제외: 없음.

## 화면 확인(07 RUN-422)

| 대상 | 결과 | 확인한 것 |
| --- | --- | --- |
| 세 화면 공통 | PASS | 로그아웃 안내, 메뉴에 나옴, 빈 상태, 읽기 실패와 다시 시도(가짜 500), 프로젝트 목록 실패 |
| 폭 1440·1024·768·390·320px | PASS | 페이지 가로 넘침 없음. 루틴 이력의 칸만 자기 상자 안에서 옆으로 밀린다(의도한 모양) |
| 키보드 1440·390px | PASS | Tab 순서와 보이는 초점, 인계 창 안에 초점이 머물고 Esc 뒤 돌아옴 |
| 라이트·다크·고대비 | PASS | 본문 글자의 명암비 최솟값이 모두 4.5 이상, 720px 폭(200% 확대)에서 넘침 없음 |
| 영어 | PASS | 이용자가 적은 값 말고는 한국어가 남지 않음 |
| 루틴 히스토리 | PASS | 서버 이력과 같은 값, 루틴 바꾸기 |
| 업무 히스토리 | PASS | 누적 MD, 나누지 않은 날 안내, 400일 넘는 기간 오류 |
| 인수인계 | PASS | 저장 실패 뒤 입력 유지, 저장과 목록과 포커스, 다시 열어도 남음, 업무일지를 고쳐도 그대로, 삭제, Word 파일(태그는 글자로, 비밀번호로 보이는 줄은 빠짐), PDF 인쇄 창 |
| 공수 계산 | PASS | 추가·저장·새로고침, 업무일지 불러오기, 금액 켬·끔, 달 이동 확인, 연결이 끊긴 저장 |
| 공수 확정 | PASS | 요청 중에는 마우스·키보드·Tab으로 항목을 고칠 수 없음, 확정 뒤 새로고침, 해제, 확정 실패 안내 |
| 공수 두 창 | PASS | 다른 창이 먼저 저장하면 비교를 보이고 덮어쓰지 않음, 다른 창이 확정하면 안내하고 해제 뒤 저장 |
| 콘솔 | PASS | 일부러 만든 500·409·끊김 말고는 오류 없음. 서버 기록의 ERROR 0건 |

첫 실행에서 업무 리포트로 가는 본문 링크 2개가 브라우저 기본 색으로 나왔다. `d137ce1c`에서 고치고 다시 확인했다.

아래는 NOT_RUN이다.

- Android·iOS·데스크톱 앱의 문서 내보내기: 이 확인에서 앱을 빌드하지 않았다.
- 화면 낭독기, 실기기, Chrome 밖의 브라우저: 헤드리스 Chrome만 썼다.
- 쉬는 날·쉬는 기간·멈춘 루틴·회차 0, 루틴을 빨리 바꿀 때, 인수인계 문서 100건 초과, `/work` 공수 탭과 나란히 견주기: 시드 자료를 만들지 않았다. 자동 시험에서만 본다.
- 남은 위험과 승인 필요: 처리방침의 배포 조건([context-notes.md](context-notes.md)).
