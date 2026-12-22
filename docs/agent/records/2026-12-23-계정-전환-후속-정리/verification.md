# 검증 기록

코드 기준 `cf2265b`, 2026-12-23, macOS.

| 확인 | 명령·방법 | 결과 |
| --- | --- | --- |
| 새 시험의 실패 확인 | 고치기 전에 관련 시험 파일 실행 | PASS(처음 23개 중 17개 실패, 보호용 6개는 처음부터 통과. 리뷰 지적의 시험도 고치기 전에 실패) |
| 프런트 전체 | `node --test --test-concurrency=1`, `tests/*.test.mjs`를 여섯 묶음으로 나눠 동시에 | PASS 1340/1340 |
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
- 세 번째 검토: Critical 0, Important 0, Minor 6. 병합 가능 판단. 5건을 고치고 1건은 IMP-048로 남겼다.
- 네 번째 검토(그 수정분 `cf2265b`): Critical 0, Important 1, Minor 3. 로그인 중에 고르던 값이 올리기가 끝날 때 되돌아가는 회귀(Important)와 Minor 1건을 실패 시험부터 고쳤다(`df711fc`). 고친 두 경로를 하나씩 되돌리면 시험이 실패한다. 마지막 확인: 새 지적 없음, 병합 가능 판단. 나머지 Minor 2건은 IMP-048.
- 수정 뒤 계정 전환 브라우저 시나리오를 네 작업을 합친 코드에서 다시 돌려 PASS 164/164. 앞선 두 실행에서는 다른 시험·프로그램의 부하로 고정 대기 시간을 넘겨 2건과 여러 건이 실패했다. 시험이 조건을 기다리게 고치고 부하를 낮춰 통과했다.

## 브라우저 범위

- 늦은 응답과 500은 요청을 가로채 만들었다. 나머지는 실제 서버 응답이다.
- 새 탭에서 계정 응답을 기다리는 동안 로그인 전 화면이 잠깐 보이는 것은 남은 한계다.
