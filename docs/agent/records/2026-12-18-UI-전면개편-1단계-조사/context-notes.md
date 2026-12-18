# 결정·근거·인수인계 메모

- 현재 확인된 구현/설정: 웹·iOS·Android·Electron이 frontend/의 Vue 3 + Vite 코드 하나를 Capacitor·Electron으로 감싼다. React Native·Flutter 없음, Capacitor 플러그인 0개. 라우트 91개, 설정 구역 15개.
- 선택한 대안/이유: 조사를 아키텍처·화면 목록·UI 코드·플랫폼 네 갈래로 나눠 소스를 읽고, headless Chrome으로 22개 경로를 4개 폭(1440·1024·768·390)에서 로그아웃 상태로 렌더해 확인했다.
- 2026-12-18 사용자 재요청으로 폴더를 docs/redesign/에서 docs/ui-redesign/으로 옮겼다. 그 요청의 형식(9열 화면 표, Critical~Low 우선순위) 재정리는 사용자가 바로 2단계 설계로 넘어가 중단됐고, 문서의 우선순위 표기는 P0~P2로 남아 있다(2단계 문서는 Critical~Low 사용).
- 오탐/예외: 조사 메모의 틀린 주장(셸 100vh 등)은 UI_AUDIT 6절에 바로잡음.
- 다음 작업·미확인: 로그인 상태 화면, 실기기, VoiceOver·TalkBack, 다크·고대비, 200% 확대, 320px.
- 사용자 변경과 자체 변경 구분: 자체 변경은 docs/ui-redesign/ 문서 4종·docs/README.md 한 줄·이 기록. 사용자 항목 graphify-out/, screenshots/는 손대지 않음.
