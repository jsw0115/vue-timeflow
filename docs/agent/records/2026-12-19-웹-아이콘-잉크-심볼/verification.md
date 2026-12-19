# 검증 기록

- 실행 일시/환경: 2026-12-19, macOS, Node 26, headless Chromium(chrome-headless-shell)
- 명령/종료코드/결과:
  - `node --test tests/brand-icons.test.mjs` 구현 전: FAIL 3건(apple-touch 이전 녹색, ico 16px 녹색, svg 색) = RED. 구현 후: 5/5 PASS.
  - `node --test --test-concurrency=1 tests/*.test.mjs`: 960 tests, 960 pass, 0 fail — PASS
  - `python3 scripts/docs/verify_documentation.py`: errors [] — PASS
  - `python3 -B scripts/verify_agent_kit.py`: PASS
  - `npm run build:web`: built, `dist/` 아이콘 3종이 `public/`과 바이트 동일(cmp) — PASS
- 식별성·대비(측정값, 라이트 canvas 합성 기준):
  - ink/canvas 대비 16.42:1 (기준 3:1) — PASS
  - 잉크로 읽히는(≥3:1) 픽셀 비율: 16px 10.9%, 32px 14.7%, 48px 13.9%, 180px 12.7% (심볼 기하 면적 약 10%) — PASS
  - 눈 확인(확대·흰/어두운 막대 합성 이미지): 세로 축·점선·실선·끝 점 구성이 읽힘. 16px은 점선 틈이 뭉개져 파선이 가는 면처럼 보임(구성은 구분됨) — 참고(REVIEW)
- 보안: 정적 이미지 교체, 입력·인증·DB 변경 없음 — N/A
- 웹 접근성: 파비콘은 장식 자산이며 `<title>Timebar Diary</title>` 유지. 대비 3:1 확인(위). 화면 읽기 프로그램 해당 없음 — N/A
- 오탐 제외: 없음
- NOT_RUN: 실제 브라우저 탭(Chrome·Safari·Firefox)의 표시, iOS 홈 화면 추가 후 아이콘, 브라우저 파비콘 캐시 갱신. 네이티브 아이콘(iOS·Android·Electron) 교체와 서명·스토어 검수 상태는 저장소만으로 확인 불가.
- 남은 위험: 이미 방문한 브라우저는 파비콘 캐시 때문에 이전 녹색 아이콘이 한동안 보일 수 있다. 웹 아이콘(잉크)과 네이티브 앱 아이콘(이전 판)이 다른 상태로 남는다.
