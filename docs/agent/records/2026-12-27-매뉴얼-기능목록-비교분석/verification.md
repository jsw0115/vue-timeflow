# 검증 기록

- 실행 일시/환경: 2026-12-27, Linux 작업 컨테이너, chat-local(MySQL 8.4·Redis 7.4), Vite 개발 서버, Chromium

| 확인 | 결과 | 내용 |
| --- | --- | --- |
| 서버·웹 실행 | PASS | `/actuator/health` UP, 웹 200 |
| 사용자 화면 열기 | PASS | 가입부터 로그인까지 진행, 약 70개 화면. 1440×900, 한국어 |
| 관리자 화면 열기 | PASS | 최고 관리자 계정 하나로 11개 화면과 `/sitemap` |
| 관리자 역할별 메뉴, 2단계 인증 화면 | NOT_RUN | 소스로만 확인 |
| 휴대폰·태블릿 화면, 영어 화면 | NOT_RUN | 매뉴얼은 데스크톱 한국어 화면 기준 |
| API 수 | PASS | 소스 393 = 실행 서버 393 = 저장소 명세 393(경로 264) |
| `python3 scripts/docs/verify_documentation.py` | PASS | 종료 코드 0, 오류 0 |
| `python3 -B scripts/verify_agent_kit.py` | PASS | 종료 코드 0 |
| `node --test`(sign-out-everywhere, career-ledger, i18n-dictionary, frontend-api-contract) | PASS | 74개 통과, 실패 0 |
| `python3 -B scripts/docs/verify_handbook.py` | FAIL | 46행이 API 수를 277로 고정. 현재 393. 이번 변경 전부터 있던 불일치 |
| 매뉴얼(13·14·15) 소스 대조 | PASS | 주장 약 240개를 대조해 틀린 11건과 모호한 8건을 찾아 고침 |
| 유사 서비스 자료 | REVIEW | 공식 사이트 검색 발췌로 확인. 본문을 직접 열거나 앱을 써 보지 못함 |

- 보안·웹 접근성: 코드와 화면을 바꾸지 않아 N/A
- 남은 위험: 다른 서비스의 요금과 기능은 바뀔 수 있다. 17번 문서의 화면 문제는 고치지 않았다.
