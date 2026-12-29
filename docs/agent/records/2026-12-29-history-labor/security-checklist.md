# 보안·접근성 검토 (루틴 히스토리·업무 히스토리·공수 계산)

양식: [PR_SECURITY_CHECKLIST](../../../../security/templates/PR_SECURITY_CHECKLIST.md). 2026-12-29 작성.

- 범위: `7ae63f4b`부터 `feat/history-labor`까지의 변경. 새 API 동작 7개와 화면 3개, 처리방침 문구.
- 판정: 코드를 읽었거나 시험이 보이는 것만 PASS. 전체 진단, 외부 스캔, 침투 시험이 아니다.
- 시험 위치: `backend/src/test/java/kr/timebar/diary/work/`, `frontend/tests/`.

| 항목 | 판정 | 근거 |
| --- | --- | --- |
| 입력 검증(형식·범위·크기·허용 칸) | PASS | `FeatureInput.validateLabor`·`validateHandover`. 모르는 칸, 범위 밖, 길이 초과, 달 형식을 400으로 거절한다(`WorkLaborHttpTest`, `WorkHandoverHttpTest`) |
| SQL 삽입 | PASS | 새 SQL이 없다. 저장은 기존 `FeatureStore`의 바인딩을 쓴다 |
| 소유자 확인 | PASS | 사용자는 로그인 주체에서 정하고 요청에서 받지 않는다. 다른 계정의 공수는 보이지 않고 다른 계정 문서 삭제는 404다(두 시험 클래스) |
| 인증 | PASS | 새 경로는 `/api/work` 아래라 기존 규칙을 따른다. 실제 서버에서 토큰 없이 부른 `GET /api/work/labor/{month}`가 401이었다. 자동 시험은 만들지 않았다 |
| 동시 수정 | PASS | 저장·확정·해제는 version을 확인하고 어긋나면 409. 확정한 달의 저장은 409 |
| 중복 생성 | PASS | 인계 문서 생성은 `Idempotency-Key`를 쓴다 |
| 오류 응답 | PASS | 기존 `ApiException`만 쓴다. 내부 정보를 더하지 않는다 |
| DOM 출력·XSS | PASS | 새 컴포넌트에 `v-html`이 없다. 내보내는 본문은 `sectionsToHtml`이 모든 값을 이스케이프한다(`work-history.test.mjs`의 내보내기 시험) |
| 개인정보 최소화 | PASS | 접근 기록에 제목·인수자·내용을 적지 않는다. 브라우저에는 기간 날짜 둘과 계정 ID만 둔다. 담당자 칸에 필요한 것만 적으라는 안내가 있다 |
| 비밀번호로 보이는 줄 | PASS | 저장 전에 수를 알리고 묻는다. 내보낸 파일에서는 뺀다 |
| 자료 삭제·내려받기 | PASS | 계정 삭제는 `feature_record`를 소유자로 지우고, 내려받기는 모든 종류를 담는다(코드 확인, 인계 문서는 `WorkHandoverHttpTest`) |
| 처리방침 | PASS | 다루는 자료를 v2.6 본문에 적었다. 배포 조건은 [context-notes.md](context-notes.md) |
| 비밀값·의존성 | PASS | 새 의존성이 없다. 시험 자료는 모두 가짜 값이다 |
| 관리자 코드 분리 | PASS | `user-build-no-admin.test.mjs`(새 빌드 기준) |
| 파일 올리기, SSRF, 역직렬화, XML | N/A | 이번 변경에 해당 기능이 없다 |
| JSP 오탐 | N/A | JSP가 없다 |
| 접근성(KWCAG 2.2) | REVIEW | 이름·`aria-invalid`·`role`·포커스 이동은 시험으로, 키보드·명암비·200% 확대는 브라우저에서 확인. 화면 낭독기는 NOT_RUN |
