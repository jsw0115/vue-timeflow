# 검증 기록

- 실행 일시/환경: 2026-12-25, macOS(Darwin 27.2).
- 대상: `fix/next-wave-6`(C~F를 합친 코드 `48874eb9`, 기준 `b19f0f02`, PR #65). 데스크톱·관리자 2단계 인증 브랜치는 합쳐 시험하지 않았다.

| 검사 | 결과 | 비고 |
| --- | --- | --- |
| 프런트 전체 시험 `node --test` | 2331 PASS / 1 FAIL(빌드 전) | 2332개. 실패 1개는 `device-preview`로, `dist`가 필요한 시험을 빌드 전에 돌렸다 |
| 빌드 뒤 `device-preview` 시험 파일 | PASS | 3/3 |
| `npm run build:web` | PASS | |
| `verify_documentation.py` | PASS | |
| `verify_agent_kit.py` | PASS | |
| 백엔드 시험 | N/A | 변경 없음 |
| 브라우저·iOS·Android 실행 확인 | NOT_RUN | 다음 작업 |
| 포장한 데스크톱 앱(작업 1 뒤): 첫 화면, 로그인, 요청 차단 여부, 하위 화면 새로 고침 | PASS | 확인 전용 DB `timebar_wave6` |
| 그 밖의 데스크톱 실행 확인, Windows·Linux | NOT_RUN | |
| 문서 PR(`docs/wave6-records`)의 `verify_documentation.py` | PASS | 종료 0 |

- 보안: 정식 점검(SW 49 / 웹 28 / OWASP)은 NOT_RUN.
- 웹 접근성: KWCAG 점검은 NOT_RUN.
- 오탐 제외: 없음.
- 남은 위험과 승인 필요: backlog IMP-077·078·080. 첫 TestFlight 업로드 전의 개인정보 신고는 사용자 결정.
