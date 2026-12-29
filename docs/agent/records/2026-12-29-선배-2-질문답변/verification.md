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
- 브라우저 320·390·1280px·키보드(RUN-416): NOT_RUN. 다른 담당이 한다.
- 보안: 익명 작성자 노출과 차단 조건을 시험으로 확인. SW 49·웹 28·OWASP 전체 점검은 NOT_RUN.
- 웹 접근성: KWCAG 점검 NOT_RUN.
- 오탐 제외: 없음.
- 남은 위험과 승인 필요: DEC-253~DEC-256 사용자 확인, DEC-257의 배포 조건, IMP-123.
