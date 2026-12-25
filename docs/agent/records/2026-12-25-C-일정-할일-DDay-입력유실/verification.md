# 검증 기록

- 실행 일시/환경: 2026-12-25, macOS(Darwin 27.2.0), Node v26.13.1, 워크트리 `vue-timeflow-wt-schedule`.
- 명령(frontend): `node --test --test-concurrency=1 tests/{conflict-save-delete,failed-saves,tasks-list-detail,unread-conflict,request-timeout,imp065-timeout-wording,schedule-store,browser-check-fixes,critical-fixes,i18n-dictionary,inline-style-budget,account-wall-clock,task-due-time}.test.mjs`
  - 변경 전 298/298 PASS, 변경 후 331/331 PASS(종료 코드 0). 이 목록에는 `tb-modal-batch4`가 빠져 있었다.
- 검토 수정 1회차: 확인 창·삭제 중 이동 RED 15건 → GREEN. 관련 51개 파일 965/965 PASS(종료 코드 0), `npm run build:web` PASS.
- `npm run build:web` PASS(종료 코드 0, 청크 크기 경고만).
- `python3 -B scripts/verify_agent_kit.py`, `python3 -B scripts/docs/verify_documentation.py` PASS(종료 코드 0, 구조 검사일 뿐).
- RED 확인: (13)(14) 2건 FAIL, (6) 1건 FAIL, (2) 24건 중 17건 FAIL, (1) 4건 FAIL. 고친 뒤 모두 PASS.
- 전체 시험·백엔드 시험·서버·브라우저·앱 실행: NOT_RUN(메인 담당).
- 보안: 새 입력·출력·API·권한 변경이 없어 SW 49·웹 28 항목은 N/A. 계정이 바뀐 뒤 앞 계정 입력을 두고 묻지 않는 것은 시험 PASS.
- 웹 접근성: 막힌 삭제 단추의 `aria-disabled`·이유 연결 시험 PASS. 키보드·화면 낭독·대비의 실제 확인 NOT_RUN.
- 오탐 제외: 없음.
- 남은 위험과 승인 필요: 보고서의 "우려" 참고.
