# 검증 기록

- 실행 일시/환경: 2026-12-23, macOS(Darwin 27.2). 대상은 워크트리 `vue-timeflow-wt-login`의 `feat/pr-26-joint-portfolio` `f116b91`
- 명령: 아래 표. 팬 소음을 줄이려 `taskpolicy -b`와 Gradle 워커 2개로 실행

| 명령 | 종료 코드 | 결과 | 상태 |
| --- | --- | --- | --- |
| `backend`: `./gradlew test --console=plain --rerun-tasks` | 0 | 543개 | PASS |
| `frontend`: `node --test --test-concurrency=1 tests/*.test.mjs` | 0 | 1403/1403 통과 | PASS |
| `frontend`: `npm run build:web` | 0 | - | PASS |
| `frontend`: `node scripts/frontend-api-contract.mjs --check` | 0 | - | PASS |
| `frontend`: `node scripts/api-inventory.mjs --check` | 0 | - | PASS |
| `.`: `git diff --check origin/main` | 0 | - | PASS |
| `.`: `python3 scripts/docs/verify_documentation.py` | 0 | - | PASS |
| `.`: `python3 -B scripts/verify_agent_kit.py` | 0 | - | PASS |
| 실제 MySQL 겹침(`mysql-overlap.mjs`, 출력 `mysql-overlap.txt`) | 0 | 6/6. 백엔드는 `e51e7b9` 이후 바뀌지 않음 | PASS |
| 브라우저(`ui-flow.cjs`, 출력 `ui-flow.txt`) | 0 | 22/22, 390·1440px | PASS |

## 잘못 돌린 실행 (결과에 넣지 않음)
원본 폴더의 `verify.sh`를 워크트리에서 불렀는데, 스크립트가 자기 저장소로 이동해 원본 `vue-timeflow`(브랜치 `feat/confirm-to-tbconfirm-admin`)를 검증했다(501·986). 원본의 `git status`는 그대로였고, git이 무시하는 `backend/build`·`frontend/dist`가 다시 빌드됐다. 위 표는 이동 경로를 워크트리로 바꾼 사본으로 다시 돌린 것이다.

## 보안·접근성
- 확인: 방장·멤버·외부인 권한, 다른 그룹 ID 404, 서버 전용 필드 위조 400, 승인 안 된 항목의 공개·첨부 차단, 링크는 http·https만, 화면에 `v-html` 없음. SW 49·웹 28 항목 번호 대조는 NOT_RUN
- 확인: 키보드로 내용 펼치기, 승인 뒤 포커스, 상태를 글자와 아이콘으로 표시, 누르는 높이 44px, 가로 넘침. 화면낭독기·200% 확대·다크·고대비는 NOT_RUN
- 오탐 제외: 없음
- 남은 위험: IMP-055(기존 문제, 링크 토큰 원문 저장), IMP-056. 푸시·PR·병합은 요청 대기
