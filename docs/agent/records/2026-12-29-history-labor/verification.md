# 검증 기록

- 실행 일시/환경: 2026-12-29, macOS, JDK 17, H2(백엔드 시험). 대상 커밋 `4a80c243`과 이 문서 변경.
- 실제 서버·MySQL·브라우저는 쓰지 않았다.

## 자동 검사

| 명령(위치) | 종료 코드 | 결과 | 내용 |
| --- | --- | --- | --- |
| `./gradlew test --rerun --console=plain`(`backend`) | 0 | PASS | 1130개, 실패 0, 건너뜀 0. 캐시를 쓰지 않은 실행 |
| `npm run build:web`(`frontend`) | 0 | PASS | |
| `npm run build:admin`(`frontend`) | 0 | PASS | |
| `node --test --test-concurrency=1 tests/*.test.mjs`(`frontend`) | 0 | PASS | 2993개, 실패 0, 건너뜀 0 |
| `node --test tests/user-build-no-admin.test.mjs`(`frontend`, 새 빌드) | 0 | PASS | 5개 |
| `node scripts/frontend-api-contract.mjs --check`(`frontend`) | 0 | PASS | 421 operations, 279 schemas |
| `node scripts/api-inventory.mjs --check`(`frontend`) | 0 | PASS | 421 routes |
| `python3 scripts/docs/build_current_database.py --check` | 0 | PASS | |
| `python3 -B scripts/verify_agent_kit.py` | 0 | PASS | 구조 검사다. 보안·접근성 통과를 뜻하지 않는다 |
| `python3 scripts/docs/verify_documentation.py` | 0 | PASS | errors 0 |
| `git diff --check` | 0 | PASS | |
| `docs/design/figma/generate-figma-data.mjs` | - | NOT_RUN | 기준 커밋에서도 생성기가 멈춘다(backlog IMP-120) |

`8888cee5`의 전체 실행에서 시험 2건이 실패했고 `96f12f18`에서 고쳤다. `back-button`은 `/routines/history`의 목적지가 더보기에서 기록(첫 화면 `/tasks`)으로 바뀐 것을, `selection-aria-pressed-filters`는 기간 고르기의 `options`를 반영했다. 코드 검토에서 나온 5건은 시험 8건을 먼저 써서 실패를 확인한 뒤 `4a80c243`에서 고쳤다. 위 표는 모두 고친 뒤의 결과다.

- 보안: [security-checklist.md](security-checklist.md). 변경 범위만 보았다.
- 웹 접근성: REVIEW. 이름·포커스·`aria-invalid`는 시험으로 확인했다. 대비·확대·화면 낭독기는 NOT_RUN.
- 오탐 제외: 없음.

## 화면 확인 목록 (모두 NOT_RUN)

공통: 1440·1024·768·390·320px, 한국어·영어, 라이트·다크·고대비, 200% 확대, 키보드만, 가로 넘침 없음.

| 경로 | 볼 상태 | 필요한 자료(가짜 값) |
| --- | --- | --- |
| `/routines/history` | 로그아웃 안내, 루틴 없음, 이력 있음, 쉬는 날·쉬는 기간, 멈춘 루틴, 회차 0, 불러오기 실패, 루틴을 빨리 바꿀 때 | 반복이 다른 루틴 3개와 몇 달치 기록 |
| `/work/history` | 로그아웃 안내, 업무일지 없음, 기간 3종과 400일 초과 오류, 나누지 않은 날 안내, `/work` 공수 탭과 같은 MD | 두 해에 걸친 업무일지 |
| `/work/history`의 인계 창 | 칸 오류, 기간 바꾸기, 비밀번호로 보이는 줄 안내, 저장 실패 뒤 입력 유지, 닫기 확인, 저장 뒤 포커스, 100건 초과, 삭제, PDF·Word | 인계 문서 0건·여러 건·100건 |
| `/work/labor` | 로그아웃 안내, 빈 달, 저장, 달 이동과 미저장 확인, 금액 켬·끔, 불러오기, 확정·해제, 두 창의 저장 충돌, 다른 창에서 확정한 뒤 저장, 확정을 보내는 동안의 잠금, 확정 실패, 프로젝트 목록 실패, 연결이 끊긴 저장 | 프로젝트 2개 이상, 단가, 두 달치 업무일지 |
| 메뉴·검색 | 세 화면이 나오고 '준비 중' 안내가 없음 | 없음 |

- Android·iOS·데스크톱의 문서 내보내기: NOT_RUN.
- 남은 위험과 승인 필요: 화면 확인(backlog IMP-130)과 처리방침의 배포 조건([context-notes.md](context-notes.md)).
