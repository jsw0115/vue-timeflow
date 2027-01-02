# 검증 기록

- 환경: 2027-01-02, macOS, Node 26. 워크트리 `vue-timeflow-wt-timeline-editing`, 브랜치 `feat/timeline-editing`, 기준 `8fec90e9`.
- 백엔드 시험: N/A(백엔드 변경 없음).

## 전체 검사

| 명령 | 커밋 | 종료 코드 | 결과 |
| --- | --- | --- | --- |
| `node --test --test-concurrency=3 tests/*.test.mjs`(문서 작성 전) | `ea31c7c9` | 0 | PASS 3639/3639 |
| `npm run build:web`, `npm run build:admin` | `f39567ce` | 0 | PASS |
| `node --test --test-concurrency=3 tests/*.test.mjs` | `f39567ce` | 0 | PASS 3639/3639, 건너뜀 0 |
| `node --test tests/user-build-no-admin.test.mjs` | `f39567ce` | 0 | PASS 5/5 |
| `node scripts/frontend-api-contract.mjs --check` | `f39567ce` | 0 | PASS(430 operations) |
| `node scripts/api-inventory.mjs --check` | `f39567ce` | 0 | PASS(430 routes) |
| `node scripts/audit-api-docs.mjs --check` | `f39567ce` | 1 | FAIL `Current operations JSON is stale`. 기준 `8fec90e9`에서도 같은 실패(덩어리 A·B에서 확인) |
| `python3 -B scripts/verify_agent_kit.py` | `f39567ce` | 0 | PASS |
| `python3 -B scripts/docs/verify_documentation.py` | `f39567ce` | 1 | FAIL. 이 파일이 아직 없어 backlog 링크 1건. 아래에서 다시 실행 |
| 같은 명령, 이 파일을 더한 뒤 | 문서 커밋 | 0 | PASS(errors 없음) |

## 화면 확인

덩어리 C에서 `ea31c7c9`의 `dist`, 모의 API, headless Chromium(CDP)으로 확인했다. 실제 백엔드가 아니다. 이 뒤로 제품 코드는 바뀌지 않았다. 콘솔 오류·경고 0.

- 1280: 끌기 09:00→10:15–11:15와 되돌리기, 반복은 그 회차만, 끝 손잡이, 미리보기, Esc(요청 0), 누르기=시트, 아래 가장자리 자동 스크롤, 빈 칸 03:15, 확대 버튼·Ctrl+휠, Tab 순서(축소→확대→계획 추가→타임라인).
- 390·320(터치 에뮬레이션): 쓸어 올리면 스크롤(요청 0), 길게 눌러 옮기기, 탭=시트, 핀치, 가로 넘침 0, 긴 겹침 제목 시트 320px에서 저장 버튼 보임.
- 하루 시작 4시: 22:00→다음 날 01:00, 토스트 날짜와 블록 포커스.
- 고대비·다크 화면 캡처, 움직임 줄이기에서 블록 전환 0s.
- 빈 칸에서 저장하면 같은 화면에 블록이 보임. 저장 응답 500(모의 서버는 값을 반영): 다시 읽은 값과 타임라인 위 안내.

NOT_RUN: 키보드만으로 시트 열기·시각 수정·저장·닫기(브라우저. 자동 시험만), 실제 백엔드 연동, 플래너 일간 화면의 브라우저 확인(같은 컴포넌트), iOS 실기기, Android WebView, Safari·Firefox, 화면 읽기 프로그램, Windows 강제 색. 저장이 실패하고 서버도 반영하지 않은 경우의 원래 자리 유지는 저장 함수 시험만 있고 브라우저에서 보지 않았다.

## 사용자가 확인할 화면

| 화면 | 조작 | 기대 결과 |
| --- | --- | --- |
| 오늘 `/`(로그인, 실제 서버) | 09:00–10:00 일정을 10:15로 끌고 되돌리기 | 10:15–11:15 저장, 되돌리면 원래 시각. 새로 고쳐도 같음 |
| `/planner/daily` | 같은 조작 | 오늘 화면과 같음 |
| 오늘 | 반복 일정 끌기 | 그 회차만 바뀜 |
| 오늘 | Tab·Enter·시각 입력·저장·Esc | 끌지 않고 같은 변경, 닫으면 블록으로 포커스 |
| 오늘 | 참석자가 있는 앞으로의 일정 끌기 | 확인 창. 취소면 원래 자리, 바꾸면 되돌리기 없음 |
| 휴대폰 실기기 | 쓸어 올리기, 길게 눌러 옮기기, 두 손가락, 15분 블록 누르기 | 스크롤, 옮김(화면은 따라 움직이지 않음), 확대, 누를 수 있음 |
| 오늘 | 네트워크를 끊고 블록 끌기 | 원래 자리에 남고 저장 알림 없이 오류 안내 |
| 320px, 다크·고대비 | 타임라인과 시트 | 가로 넘침 없음, 분류 막대·미리보기 보임 |

## 보안 점검(PR_SECURITY_CHECKLIST)

| 항목 | 결과 | 근거 |
| --- | --- | --- |
| 변경 목적·관련 파일·실제 코드 | PASS | 계획의 '고치는 파일'. 저장은 기존 일정·계획 블록 수정 API |
| 입력·권한·소유권·SQL·XSS/CSRF·파일/SSRF | PASS | 새 서버 진입점 없음, 소유·`version` 검사는 서버 그대로, `v-html`·`innerHTML`·`eval` 없음, 파일·외부 요청 없음 |
| SW 49개 항목 ID | NOT_RUN | 항목별 ID를 적지 않았다 |
| 웹 28개·OWASP Top 10:2025 | NOT_RUN | 항목별 기록 없음 |
| KWCAG 2.2·키보드 | REVIEW | 대체 조작과 자동 시험, headless Tab 순서. 전체 항목·화면 낭독기 NOT_RUN |
| JSP 태그 오탐 | N/A | JSP 없음 |
| 의존성·비밀값·오류 메시지·로그 | PASS | 새 의존성·로그 출력 없음 |
| 실행한 시험·미실행 이유 | PASS | 위 표 |
| 미해결 고위험·롤백 | PASS | 알려진 고위험 없음. 이전 프런트 빌드로 되돌림. 롤백 실행 NOT_RUN |
