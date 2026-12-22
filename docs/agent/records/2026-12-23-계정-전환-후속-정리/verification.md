# 검증 기록

코드 기준 `cf2265b`, 2026-12-23, macOS.

| 확인 | 명령·방법 | 결과 |
| --- | --- | --- |
| 새 시험의 실패 확인 | 고치기 전에 관련 시험 파일 실행 | PASS(처음 23개 중 17개 실패, 보호용 6개는 처음부터 통과. 리뷰 지적의 시험도 고치기 전에 실패) |
| 프런트 전체 | `node --test --test-concurrency=1`, `tests/*.test.mjs`를 여섯 묶음으로 나눠 동시에 | PASS 1338/1338 |
| 빌드 | `npm run build:web` | PASS(종료 코드 0) |
| API 계약 | `node scripts/api-inventory.mjs --check`, `node scripts/frontend-api-contract.mjs --check` | PASS(종료 코드 0) |
| 백엔드 | 바꾸지 않음 | N/A |
| 문서·지침 구조 | `python3 scripts/docs/verify_documentation.py`, `python3 -B scripts/verify_agent_kit.py`, `git diff --check` | PASS(종료 코드 0) |
| 브라우저 | Playwright Chromium, 격리 개발 DB, Vite를 다시 켠 뒤 | PASS 164/164 |
| 화면 낭독기, 200% 확대, Electron, iOS·Android·Safari | - | NOT_RUN |
| 정식 보안·접근성 진단 | - | NOT_RUN |

## 리뷰

- 첫 리뷰: Critical 0, Important 2, Minor 7.
- 재검토: Critical 0, Important 3(첫 수정에서 생긴 것), Minor 3.
- 세 번째 검토: Critical 0, Important 0, Minor 6. 병합 가능 판단. 5건을 고치고 1건은 IMP-048로 남겼다. 그 수정분은 리뷰어가 다시 보지 않았다.

## 브라우저 범위

- 늦은 응답과 500은 요청을 가로채 만들었다. 나머지는 실제 서버 응답이다.
- 새 탭에서 계정 응답을 기다리는 동안 로그인 전 화면이 잠깐 보이는 것은 남은 한계다.
