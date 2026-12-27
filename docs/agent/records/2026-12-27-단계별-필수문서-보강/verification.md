# 검증 기록

- 실행: 2026-12-27, Linux, Java 17, Node 22.24.0, 대상 커밋 `3991f833`

| 검사 | 결과 |
| --- | --- |
| 서버 자동 시험 882건 | PASS |
| 화면 자동 시험 2,643건 | PASS. 처음 실패한 2건은 실행 조건을 맞춰 다시 실행해 통과 |
| 보안 점검 77항목 | FAIL 1, REVIEW 20, NOT_RUN 1, 나머지 PASS·N/A |
| 접근성 점검 33항목 | FAIL 1, REVIEW 21, 나머지 PASS·N/A |
| 성능 | 기준선만 측정(REVIEW) |
| 배포 리허설 | PASS(로컬) |
| `verify_documentation.py`, `verify_agent_kit.py` | PASS(종료 코드 0) |
| `build_third_party_notices.py --check` | PASS |
| API·DB·화면 생성물 `--check` | PASS |
| 바꾼 문서의 내부 링크와 앵커 | PASS |
| `git diff --check` | PASS |
| `verify_handbook.py` | FAIL. 이 작업 전부터 API 수 277개 고정 때문에 실패 |

- 근거: [테스트 결과서](../../../quality/test-report-2026-12-27.md), [07 결과서](../../../dev-docs/07-테스트-시나리오-및-결과서.md) RUN-375~RUN-379
- 오탐 제외 승인: 없음. 판정하지 않은 정적 분석 지적은 REVIEW로 남겼다.
- 실행하지 못한 것: 실제 서버와 HTTPS, 실제 기기, 스크린리더, 서버 라이브러리 취약점, GitLab Runner.
