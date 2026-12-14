# 검증 기록

- 실행 일시/환경: 2026-12-14, macOS(Darwin 27.2), Node v26.13.1(프로젝트 요구 Node >=22.12), Vite 개발 서버 127.0.0.1:4179, Playwright Chromium(headless). 백엔드 없음.
- 명령/버전/종료코드:
  - `cd frontend && node --test --test-concurrency=1 tests/*.test.mjs`(`ec449a0` 이후 `1d4e946`에서 다시 실행): 465개 통과, 0 실패, 종료 코드 0.
  - `cd frontend && npm run build:web`: 종료 코드 0(청크 크기 안내 있음).
  - `python3 scripts/docs/verify_documentation.py`: 종료 코드 0, `errors` 빈 목록.
  - `python3 -B scripts/verify_agent_kit.py`: 종료 코드 0, PASS.
- 실제 테스트 결과:
  - PASS(브라우저 37/37, 1440): 4종 컨트롤의 aria 값이 클릭·Enter·Space에 선택을 따라 바뀜. 라디오 묶음 3개는 화살표 4방향·양 끝 순환, Tab 진입은 선택 항목, 다음 Tab은 묶음 밖. 페이지 오류 0. 커뮤니티 창은 브라우저에서 세션 `userId`를 넣어 열었다(실제 로그인 아님).
  - PASS(브라우저, 수정 전후 비교): 아래 표. 다섯 화면에서 줄 높이·제목과 체크의 위치 같음, 가로 넘침 0. 목록 캡처 같음(390·800은 촬영마다 픽셀이 달라질 때가 있어 재촬영본이 수정 전과 일치함을 확인).

    | 화면 | 제목 | 줄 높이 | label 전 → 후 | 줄 밖으로(전 → 후) |
    |---|---|---:|---:|---|
    | 1440 마우스·터치 | 1줄 | 48 | 44.4 → 47 | 없음 → 없음 |
    | 1440 마우스·터치 | 3줄 | 70.6 | 91.6 → 69.6 | 위 11·아래 10 → 없음 |
    | 390 터치 | 1줄 | 128.2 | 44.4 → 44.4 | 없음 → 없음 |
    | 390 터치 | 같은 긴 제목 | 205 | 121.2 → 121.2 | 없음 → 없음 |

  - PASS(브라우저, 리뷰 수정 `90db0fd`, 6개 폭×3개 밀도, `elementFromPoint`): label이 윗줄로 넘지 않음. 390·320·800·1000에서 눌림 높이 44.5px(수정 전 390·320 compact 38.5px, 기본 40.5px). 버튼 눌림 영역은 수정 전과 같음.
  - REVIEW: 버튼이 제목 바로 아래 줄에 붙는 540~600px의 버튼 위 구간 40.5px(compact 36.5px). 줄 높이를 유지하면 44px 불가.
  - REVIEW(Chromium 측정): 글자 크기 "작게"(`sm`)에서 800·390px 루틴 label 상자 43px(기본 44.4px, 크게 47.2px. 1440은 작게·기본 47px)로 44px에 1px 모자람. 이전 규칙도 같은 11px 여백이라 이 브랜치에서 생긴 것은 아니며, 줄 높이를 바꾸지 않으려고 남김.
  - NOT_RUN: 화면 낭독기, 실제 휴대폰 기기, 200% 확대, 백엔드 테스트(변경 없음).
  - 기록: 07 RUN-303. 측정 스크립트는 저장소 밖 임시 파일이다.
- 보안: N/A — 입력·인증·권한·소유권·업로드·DB 쿼리 변경이 없다.
- 웹 접근성: 바꾼 4종 컨트롤의 상태·키보드와 루틴 label 크기만 위 측정으로 REVIEW. KWCAG 전체 점검 아님.
- 오탐 제외: 없음.
- 남은 위험과 승인 필요: context-notes.md의 다음 작업. `main` 병합은 사용자가 정한다.
- 다음 유용한 명령: `cd frontend && node --test --test-concurrency=1 tests/selection-state-q33.test.mjs tests/touch-targets-imp026.test.mjs`
