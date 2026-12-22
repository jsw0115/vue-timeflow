# 검증 기록

- 일시/환경: 2026-12-23, macOS(Darwin 27.2). 격리 개발 DB(Docker MySQL 8.4·Redis 7.4), `chat-local` 백엔드, Vite, Playwright Chromium(headless), Electron 41.10.7.

| 명령 | 종료 코드 | 결과 |
| --- | --- | --- |
| `node --test --test-concurrency=1 tests/*.test.mjs` (빌드 전) | 1 | 1333/1334. 실패 1건은 `dist/index.html`이 없어서 난 것(`device-preview.test.mjs`) |
| `npm run build:web` | 0 | PASS |
| `node --test --test-concurrency=1 tests/*.test.mjs` (빌드 뒤) | 0 | PASS 1334/1334 |
| `./gradlew test --console=plain` | 0 | PASS 515/515 |
| `node scripts/api-inventory.mjs --check` | 0 | PASS 350개 경로 |
| `node scripts/frontend-api-contract.mjs --check` | 0 | PASS 350개 요청·229개 스키마 |
| `python3 scripts/docs/verify_documentation.py` | 0 | PASS |
| `python3 -B scripts/verify_agent_kit.py` | 0 | PASS(구조 확인) |
| `git diff --check` | 0 | PASS |

- RED: 새 백엔드 시험 6건과 화면·Electron·CSS 시험 4건이 고치기 전에 예상한 이유로 실패했다. "한도 뒤에 다른 이유로 실패하면 보통 재연결" 시험은 처음부터 통과했다(기존 동작 보호용).
- H2에는 MySQL의 빈 구간 잠금이 없다. 서로 다른 계정의 교착은 아래 MySQL 스크립트로만 확인했고 저장소의 자동 시험에는 없다.

## MySQL 동시 로그인(같은 스크립트)

| 항목 | 전 | 후 |
| --- | --- | --- |
| 서로 다른 계정 10개의 동시 첫 로그인 × 6 | 200 7건, 409 53건 | 200 60건 |
| 한 계정의 동시 첫 로그인 10 × 3 | 200 3건, 409 27건 | 200 30건 |
| 제한 행이 있는 계정 6 + 없는 계정 6 동시 × 4 | 200 48건 | 200 48건 |
| 새 이메일에 동시 오답 4 → 이어서 오답 | 401 1건·409 3건 → 401 네 번(8번째까지 잠기지 않음) | 401 4건 → 401, 403, 403, 403 |
| 새 이메일에 동시 오답 12 | 401 3건, 409 9건 | 401 5건, 403 7건 |
| 전체 | 9/23 | 23/23(두 번 실행), 서버 로그의 교착 0건 |

있는 계정과 없는 이메일의 응답 코드·문구가 같다. 맞는 비밀번호는 횟수를 되돌린다.

## 채팅 창 한도
- API: 여섯 번째 연결이 401에서 429(JSON)로 바뀌었다. 토큰이 없거나 잘못되면 401 그대로다. 만료 토큰은 단위 시험으로만 확인했다. 60초 뒤 끝나는 스트림에 오류 본문이 섞이지 않는다.
- 브라우저 13/13 PASS: 창 6개, 여섯 번째의 안내, 13.5초·14.7초 간격의 재시도, 갱신·로그아웃 요청 0, 로그인 유지, 첫 창을 닫고 25.5초 뒤 자동 연결, 입력칸 포커스 유지. 320·768·1440에서 넘침과 문구 잘림 없음. 영어 문구는 320에서 확인.

## 터치 기기
- 화면 28개에서 조작 128개를 쟀다. 전에는 44px 미만(칩 36px, "사용법" 31.5px), 뒤에는 터치 흉내 320·768·1440에서 44px 이상, `data-platform="android"` 390에서 48px 이상이다. 겹침·가로 넘침 0.
- 마우스 화면 320·768·1440은 조작 384개의 크기가 전과 같다.
- 키보드: "사용법"을 Enter로 열고 Esc로 닫으면 포커스가 돌아오고, 칩은 Tab·Space로 고르며 2px 포커스 링이 보인다(768, 터치·마우스).

## Electron
- 실제 `main.cjs`·`preload.cjs`를 내 화면 서버 주소로 실행했다. 7/7 PASS: 한국어·영어·다시 한국어 문구, 취소하면 남음, 나가기는 창을 닫음, 화면에 Node·ipcRenderer가 드러나지 않음. 단추의 답은 확인 창 함수를 바꿔 정했다.
- 바꿔치기 없이 띄운 macOS 네이티브 창의 문구를 두 언어 모두 이미지로 확인했다. 그 창의 단추를 손으로 누르는 것은 NOT_RUN.

- NOT_RUN: 실제 터치 기기, iOS·Android·Safari, 화면 낭독기, 200% 확대, 포장한 Electron 앱과 Windows·Linux, 부하 시험, 정식 SW 49·웹 28·OWASP·KWCAG 진단.
- 오탐 제외: 없음.
- 남은 위험: context-notes의 "남은 것".

## 리뷰 뒤 다시 확인(2026-12-23, 코드 `210cf5e`와 앞의 두 브랜치)

- 리뷰: Critical 0, Important 0, Minor 7. 병합 가능 판단. 명세의 429 응답과 Electron 언어 전달 시험을 더했다(채널 이름을 바꾸면 시험이 실패하는 것을 확인). 나머지는 IMP-051.
- 백엔드를 처음부터 다시 돌려 PASS 515/515, 프런트 전체 PASS 1359/1359, 빌드·API 계약 종료 코드 0.
- 네 작업을 합친 코드에서 채팅 창 PASS 13/13, MySQL 동시 로그인 PASS 23/23, 교착 로그 0건. 터치와 Electron은 다시 돌리지 않았다.
