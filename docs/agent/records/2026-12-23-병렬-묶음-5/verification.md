# 검증 기록

- 실행 일시/환경: 2026-12-23~24, macOS(Darwin 27.2), JDK 17, 격리 개발 DB(Docker MySQL 8.4·Redis 7.4, 스키마 `timeflow_imp053_20261223`), `chat-local`, Vite, Playwright Chromium. 운영 코드의 마지막 커밋 `f7eec69`, 그 뒤 `2fc8f599`는 채팅 시험 한 파일만 바꿨다.

| 확인 | 명령 | 결과 |
| --- | --- | --- |
| 백엔드 전체 | `taskpolicy -b ./gradlew test --rerun --console=plain --no-daemon --max-workers=2` | PASS, 종료 0, 91개 클래스 662개, 실패·오류·건너뜀 0 |
| 프런트 전체 | `git archive HEAD` 복사본에서 `node --test --test-concurrency=1`, 160개 파일을 셋으로 나눔 | PASS, 1812/1812. 기본 시간대와 `TZ=UTC` 모두 |
| 빌드 | `npm run build:web` | PASS, 종료 0(청크 크기 경고만). `f7eec69`는 프런트를 바꾸지 않음 |
| API 목록·계약 | `api-inventory.mjs --check`, `frontend-api-contract.mjs --check` | PASS, 374 |
| MySQL 8.4 겹침 | `node mysql-wave5.mjs` | PASS, 전부 통과(`mysql-wave5-result.txt`) |
| 프록시 뒤 채팅 창 | `node proxy-check.mjs`, Nginx 1.28·Caddy 2.10 | 한 창씩 다시 붙기 PASS(5/5). 탭 3개 함께는 REVIEW(15회 중 2회 429). `proxy-check-after.txt` |
| 프록시의 관리자 경로 차단 | `nginx -t`, 관리자·actuator 경로 7개 | PASS, 모두 404 |
| 브라우저 320·390·768·1440 | `ui-flow-wave5.cjs` | PASS. 첫 실행 49 통과·2 실패(스크립트 잘못), 고친 두 묶음 34/34. 확인 뒤 바뀐 것은 채팅 서버와 Nginx 설정뿐 |
| 문서·지침·공백 | `verify_documentation.py`, `verify_agent_kit.py`, `git diff --check` | PASS(문서 커밋 직전 결과) |

- `2fc8f599`(재리뷰 Minor: 프록시 시험이 드물게 헛통과할 여지): 옛 서버 코드에서 그 시험만 실패, 새 코드에서 `ChatConnectionTest` 16개 3회 통과. 백엔드 전체는 다시 돌리지 않았고 이 시험 수정은 재리뷰하지 않았다.
- 실패를 먼저 본 시험: 구현 에이전트 보고와 리뷰어 확인. 배포 Nginx 시험과 프록시 뒤 채팅 시험은 조정자가 실패를 확인했다.
- 보안: 로그인 세션 변경은 새 리뷰어의 보안 중심 검토와 재검토. 커밋 때의 자동 보안 검토 지적(유예 재사용이 토큰 줄을 둘로 만들 수 있음, 중간)은 `ed7d270`에서 고쳤다. 정식 SW 49·웹 28 진단 NOT_RUN.
- 웹 접근성: 키보드·포커스·입력 글자 크기 확인. KWCAG 2.2 정식 점검·화면낭독기·200% 확대 NOT_RUN.
- NOT_RUN: Safari·실기기, 운영 DB, Linux 컨테이너 묶음, 비밀번호 변경 뒤 기기 표시의 브라우저 확인(화면 없음).
- REVIEW: `ErrorDispatchTest`의 지난 실패(이번 전체 실행에서는 나지 않음).
- 오탐 제외: 없음.
- 남은 위험: backlog IMP-068.
