# 검증 기록

- 일시/환경: 2026-12-23, macOS(Darwin 27.2). 브라우저는 격리 개발 DB, `chat-local` 백엔드, Vite, Playwright Chromium(headless), 시간대 Asia/Seoul. 코드는 `5232972`다.

| 명령 | 종료 코드 | 결과 |
| --- | --- | --- |
| `node --test --test-concurrency=1 tests/*.test.mjs` (첫 실행) | 1 | 1340/1341. `dist/index.html`이 없어 1건 실패(ENOENT). 빌드 전이었다 |
| `npm run build:web` | 0 | PASS |
| `node --test --test-concurrency=1 tests/*.test.mjs` (빌드 뒤) | 0 | PASS 1341/1341 |
| `node scripts/api-inventory.mjs --check` | 0 | PASS 350개 경로 |
| `node scripts/frontend-api-contract.mjs --check` | 0 | PASS 350개 요청·229개 스키마 |
| `python3 scripts/docs/verify_documentation.py` | 0 | PASS |
| `python3 -B scripts/verify_agent_kit.py` | 0 | PASS(구조 확인이며 SAST·접근성 검사가 아님) |
| `git diff --check 4916e94` | 0 | PASS |
| `./gradlew test` | - | N/A. 백엔드를 바꾸지 않았다 |

- RED: 고치기 전에 관련 시험 5개 파일의 77개 중 25개가 실패했다. 위젯·합계 함수·새 ID가 없어서였다.
- 브라우저 1차 PASS 17/17: 로그아웃 시연, 새 계정, 계획만, 자정을 넘는 일정, 실제 타이머로 기록 중·종료(1분, 서버 `actualMinutes`와 같음), 많음·적음, 실제 기록·일정·계획 블록의 불러오기 실패, 불러오는 중, 설정 저장 요청 없음.
- 브라우저 2차 PASS 26/26: 배치를 저장한 브라우저와 계정(꺼짐, 저장 요청 없음), 다섯 유형 적용(실제 서버 200), 키보드로 순서·크기·숨기기·다시 켜기, 하루 시작 4시, 320·768·1440 넘침(보기·편집), 영어.
- 긴 실제 기록, 겹치거나 자정을 넘는 실제 기록, 실패, 불러오는 중은 응답을 가로채 만들었다. 서버가 지난 시각의 기록을 받지 않기 때문이다.
- 2차의 앞선 실행에서 FAIL: 옮긴 뒤 포커스 유지 기대는 기존 위젯도 같아 확인 대상에서 뺐다(REVIEW). 하루 시작 4시의 서버 비교는 서버가 다음 날 새벽 일정을 빠뜨려 기대값을 시간표로 바꿨다(REVIEW).
- 스크린샷으로 라이트·다크·고대비·파스텔·강제 색의 점선과 채움 구분을 확인했다.
- NOT_RUN: 화면 낭독기, 200% 확대, 끌어 놓기로 순서 바꾸기, 브라우저와 계정의 시간대가 다른 경우, iOS·Android·Safari.
- 보안: 정식 SW 49·웹 28·OWASP 진단은 NOT_RUN. 새 입력·API·DB 조회가 없다.
- 오탐 제외: 없음.
- 남은 위험: context-notes의 "남은 것".

## 리뷰 반영 뒤(`92cb918`)

| 명령 | 종료 코드 | 결과 |
| --- | --- | --- |
| `npm run build:web` | 0 | PASS |
| `node --test --test-concurrency=1 tests/*.test.mjs` | 0 | PASS 1345/1345 |
| `node scripts/api-inventory.mjs --check` | 0 | PASS |
| `node scripts/frontend-api-contract.mjs --check` | 0 | PASS |
| `python3 scripts/docs/verify_documentation.py` | 0 | PASS |
| `python3 -B scripts/verify_agent_kit.py` | 0 | PASS |

- RED: 새 시험을 넣고 고치기 전에 관련 2개 파일의 35개 중 4개가 실패했다. 늦은 응답과 loading 시험은 이미 맞게 동작하던 것을 지키는 시험이라 처음부터 통과했다.
- 일부러 망가뜨리기: 늦은 응답을 버리는 조건 제거, 블록 실패를 ready로, planState의 loading 처리 제거, actualState를 항상 ready로, 계정 정보 실패 무시. 다섯 모두 시험이 실패했고 되돌린 뒤 차이가 없음을 확인했다.
- 브라우저 PASS 31/31: 계획 블록·일정·실제 기록·계정 정보의 실패, 다시 실패, 늦은 성공(포커스, 낭독 영역의 글자 변화), 하루 시작 4시와 02:00–06:00 일정(실패 때 합계 없음, 다시 시도 뒤 120분), 날짜가 바뀌는 다시 시도, 320·768·1440 오류 상태(넘침 없음, 단추 44px, 보기·편집), Enter와 Space. 실패와 지연은 요청을 가로채 만들었고 성공은 실제 서버 응답이다.
- 낭독은 role=status·alert 영역의 글자 변화로만 확인했다. 실제 화면 낭독기는 NOT_RUN이다.

## 재검토 뒤 다시 확인(코드 `d686aae`와 앞의 세 브랜치)

- 재검토: Critical 0, Important 0, Minor 3. 다시 시도 중 날짜를 옮기면 '불러오는 중'이 남던 것을 브라우저로 재현하고(2/5) 고쳤다(5/5). 저장소의 자동 시험은 없고, 이 수정은 리뷰어가 제안한 것과 같다.
- 프런트 전체 PASS 1377/1377, 빌드·API 계약 종료 코드 0.
- 위젯 브라우저 PASS 79/79, 네 작업을 합친 회귀 PASS(계정 전환 164, 목록 33, 채팅 13, 동시 로그인 23). 계정 전환 시나리오 3건은 처음에 고정 대기 시간 탓에 실패했고, 값이 나올 때까지 기다리게 고친 뒤 같은 부하에서 통과했다.
