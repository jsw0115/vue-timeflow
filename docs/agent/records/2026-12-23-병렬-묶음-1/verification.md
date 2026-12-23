# 검증 기록

- 실행 일시/환경: 2026-12-23, macOS(Darwin 27.2), JDK 17, Node, Docker MySQL 8.4·Redis 7.4, `chat-local`. 무거운 명령은 `taskpolicy -b`, 하나씩.
- 명령/버전/종료코드

| 명령 | 결과 |
| --- | --- |
| backend `./gradlew test --console=plain --rerun-tasks --no-daemon --max-workers=2` | PASS, 549건 실패·오류 0 (리뷰 반영 전에 실행. 뒤에 백엔드 변경 없음) |
| frontend `node --test --test-concurrency=1 tests/*.test.mjs` | PASS, 1479/1479 (리뷰 반영 뒤) |
| frontend `npm run build:web` | PASS, exit 0 |
| frontend `node scripts/api-inventory.mjs --check` | PASS, exit 0 (357 경로) |
| frontend `node scripts/frontend-api-contract.mjs --check` | PASS, exit 0 (357 작업, 234 스키마) |
| 루트 `python3 scripts/docs/verify_documentation.py` | PASS, exit 0 |
| 루트 `python3 -B scripts/verify_agent_kit.py` | PASS, exit 0 |
| 루트 `git diff --check 6172f50..HEAD` | PASS, exit 0 |
| 브라우저 `node ui-flow.cjs` (390·1440px, 키보드) | 136 PASS 0 FAIL, 페이지 오류 0, `ui-flow.txt` |

- 실제 테스트 결과
  - MySQL 최고 관리자 겹침: 수정 전 30~32/33에서 활성 0명, 수정 뒤 0/33 (`mysql-superadmin-before.txt`, `-after.txt`)
  - 자기 ID의 대소문자·끝 공백 변형: 200 → 404 (`mysql-selfid-*.txt`)
  - 겹침 회귀: `mysql-overlap-after.txt`. 섞은 요청의 교착은 기준 7/864·브랜치 9/864 (`mysql-mixed-compare.txt`, IMP-057, REVIEW)
  - 백업 대기 시간(보고만): `mysql-backup-wait.txt`, 대조 `mysql-backup-wait-control.txt`. 같은 계정 로그인이 기다리는 동안 다른 계정의 로그인도 함께 기다린다(IMP-057)
  - 인덱스 끝 잠금: `mysql-throttle-gap.txt`
- 보안: 바꾼 범위만 확인했다. 권한(자기 보호 우회, 마지막 최고 관리자), 비밀 값 저장(링크 토큰 원문), 동시성(계정 행 잠금 순서, 로그인 제한 잠금). SW 49·웹 28·OWASP의 나머지 항목은 NOT_RUN.
- 웹 접근성: 옮긴 창의 Esc·포커스 되돌림, 터치 화면의 44px 단추, 칩 간격을 확인했다. 화면낭독기·200% 확대·다크·고대비는 NOT_RUN.
- 오탐 제외: 없음
- 남은 위험과 승인 필요: IMP-057(다른 계정의 로그인이 기다림, 겹치면 409), 운영 DB의 토큰 원문 확인(배포 때). 푸시·PR은 하지 않았다.
