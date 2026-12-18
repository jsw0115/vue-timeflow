# 검증 기록

실행: 2026-12-18, macOS(Darwin 27.2). 아래 1~6행은 코드 `68a08b4`에서 컨트롤러가 `bash .claude/skills/timeflow-dev-cycle/scripts/verify.sh`로 실행한 결과를 옮긴 것이다. 종료 코드는 전달받은 것만 적는다.

| 명령 | 종료 코드 | 결과 | 상태 |
| --- | --- | --- | --- |
| `./gradlew test --rerun-tasks` | 1 | 499개 중 1개 실패(`TimerRecordingTest.serverInstantsAreMillisecondsSoTargetEndIsExact`, 알려진 간헐, IMP-035 (16)) | REVIEW |
| 같은 클래스 단독 `--rerun-tasks` | - | BUILD SUCCESSFUL | PASS |
| frontend `node --test` | - | 688/688 | PASS |
| `npm run build:web` | - | 성공 | PASS |
| `frontend-api-contract --check` | - | 통과 | PASS |
| `verify_documentation.py`·`verify_agent_kit.py`(코드 시점) | - | 통과 | PASS |
| `f6d91f3` 뒤 `verify.sh`: `./gradlew test` | 0 | 499개 모두 통과(앞의 간헐 실패는 재현되지 않음) | PASS |
| `f6d91f3` 뒤 `verify.sh`: frontend `node --test` | 0 | 691/691 | PASS |
| `f6d91f3` 뒤 `verify.sh`: `build:web`·계약·문서·에이전트 키트 | 0 | 통과 | PASS |
| 브라우저(`68a08b4`, chrome-headless-shell 158, 1280x900) 지연·무응답·복구·새 루틴·로그인 | - | 07 RUN-316 | PASS |
| 브라우저: 무응답 뒤 완료 클릭(400, 원인 안내 없음) | - | IMP-041 (a) | REVIEW |
| 브라우저: 복구 뒤 이전 실패 안내가 남음 | - | IMP-041 (c-5) | REVIEW |
| 브라우저: 오늘 이력 읽기 실패 때 PUT 미전송 | - | 단위 시험만 | NOT_RUN |
| 문서 반영 뒤 `python3 scripts/docs/verify_documentation.py` | 0 | `errors: []` | PASS |
| 문서 반영 뒤 `python3 -B scripts/verify_agent_kit.py` | 0 | PASS 출력 | PASS |
| 작업별 코드 리뷰 | - | Task 2 Important 1건 수정 뒤 재리뷰 | PASS |
| 최종 전체 브랜치 리뷰(opus) | - | With fixes: Important 1·Minor 1, `f6d91f3`에서 수정(RED → GREEN), 수정 범위 재검토 승인 | PASS |
| `f6d91f3` 두 수정의 브라우저 확인 | - | 하지 않음 | NOT_RUN |

- 보안: SW 49·웹 28·OWASP는 새 입력·권한·DB 조회가 없어 N/A.
- 웹 접근성: 화면 모양·문구 변경 없음. 화면 낭독기·키보드·320/390px NOT_RUN.
- 남은 위험: backlog IMP-041.
