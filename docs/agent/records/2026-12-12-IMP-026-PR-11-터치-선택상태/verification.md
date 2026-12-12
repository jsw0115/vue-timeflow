# 검증 기록

- 실행 일시/환경: 2026-12-12, macOS(Darwin 27.2), Node v26.13.1(프로젝트 요구 Node >=22.12와 다름), Vite 개발 서버 127.0.0.1:4179, Playwright Chromium(headless). 백엔드 없음.
- 명령/버전/종료코드:
  - `cd frontend && node --test --test-concurrency=1 tests/*.test.mjs`: 443개 중 442 통과, 1 실패(`tests/i18n-dictionary.test.mjs` ENOENT, 기존 문제). 종료 코드 1.
  - `cd frontend && npm run build:web`: 종료 코드 0.
  - 브라우저 측정(작업 폴더 밖 임시 스크립트, 18항목): 17 통과, 1 실패(기존 동작).
  - 문서 검사(루트): `python3 scripts/docs/verify_documentation.py`, `python3 -B scripts/verify_agent_kit.py` — `verify_documentation.py` 종료 코드 0(errors 빈 목록), `verify_agent_kit.py` 종료 코드 0(PASS 출력). 구조·링크 검사이며 앱의 접근성·보안 통과를 뜻하지 않는다.
- 실제 테스트 결과:
  - PASS: 새 테스트 `touch-targets-imp026.test.mjs`·`selection-state-q33.test.mjs`, `design-tokens.test.mjs`(`.switch.on` 허용 추가). 빌드.
  - PASS(브라우저): 390 터치 공수 숫자 칸 72×44, 완료 체크 누르는 영역 44×44(원 위 10px를 눌러도 완료만 바뀌고 상세로 가지 않음), 캔버스 이동 버튼 항상 보임·44×44·카드 8개 글자 가림 없음. 320 터치 숫자 칸 72×44·가로 넘침 없음. 1440 마우스 숫자 칸 72×31.5, 캔버스 이동 버튼 평소 숨김·hover·키보드 포커스로 보임. 라이트·다크 포레스트 선택 상태(태그 칩·카테고리 비교·화면 밀도) 계산값 일치, 대비 라이트 6.51:1·다크 4.69:1. 페이지 오류 없음.
  - FAIL(기존 동작, 이번 변경의 회귀 아님): 프런트 전체 중 `i18n-dictionary.test.mjs` 1개 — `new URL('../src/', import.meta.url).pathname`이 공백을 `%20`으로 남겨 저장소 경로 `000. project`에서 폴더를 못 찾는다(변경 전 커밋에서도 같은 실패). 브라우저 1건 — 390 터치에서 할 일 줄의 빈 오른쪽 끝을 누르면 상세가 열리지 않는다(배지를 누르면 열림, 변경 전 파일로도 같은 결과).
  - NOT_RUN: 실제 휴대폰 기기, 화면 낭독기, 잉크·플럼·클레이·모스 프리셋과 세피아·고대비 표면의 선택 상태 대비, WBS 화면(`WbsView`도 `.labor-input` 사용), 200% 확대, 백엔드 테스트(변경 없음).
  - 기록: 07 RUN-302.
- 보안: N/A — 입력·인증·권한·소유권·업로드·DB 쿼리 변경이 없다(CSS·템플릿 마크업·테스트).
- 웹 접근성: 터치 대상 44px와 선택 상태의 색 외 신호·대비는 위 측정으로 REVIEW 수준 확인(PASS 아님: KWCAG 전체 점검 아님). 화면 낭독기·실기기·다른 프리셋·표면은 NOT_RUN.
- 오탐 제외: 없음.
- 남은 위험과 승인 필요: 계획 표 밖 선택 상태 2곳(`chat.css`)과 aria 상태 없는 선택 컨트롤 5개, 할 일 줄 제목·빈 곳 누름 동작(10 7-2절). `main` 병합·푸시는 사용자 확인 후.
- 문서 검사: PASS(종료 코드 0, 위 명령). 문서 안 링크·구조만 확인했다.
- 다음 유용한 명령: `cd frontend && node --test --test-concurrency=1 tests/touch-targets-imp026.test.mjs tests/selection-state-q33.test.mjs`
