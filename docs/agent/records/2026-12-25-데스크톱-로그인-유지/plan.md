# 작업 계획

- 요청: 데스크톱 1차의 작업 3. 앱을 껐다 켜도 로그인이 남게 한다(DEC-179·183). 요구의 원본은 [설계](../../../superpowers/specs/2026-12-25-desktop-app-design.md) 3-2·3-3이다.
- 확인한 사실: 전에는 데스크톱도 웹처럼 토큰을 `sessionStorage`에 뒀다. 포장본에서 관리자 창에는 `window.timeflowDesktop`이 있고 인쇄 창에는 없다(메인이 확인).
- 범위: `electron/login.cjs`(새 파일)·`main.cjs`·`preload.cjs`, `appSession.js`, `session.js`의 저장·복원·삭제 분기, 로그인 화면의 유지 안내, `compose.yml`의 허용 출처.
- 제외: 저장 결과(작업 4), 닫기 전 확인(작업 5), 2단계 인증, 설계 7절의 문서.
- 성공 기준: 3-2 표의 줄마다 시험 하나가 통과하고, `session-app`·`session-shared-tokens`는 고치지 않고 통과한다. 웹과 휴대폰의 동작은 그대로다.
- 보안 관련 ID: SC-22, SC-23, SC-36, SC-44.
- 접근성 대상: 로그인 화면의 안내 문구 하나. 구조와 `aria-describedby`는 그대로다.
- 허용된 작업: 이 브랜치의 커밋. 앱·서버·브라우저 실행, 포장, 푸시, PR은 하지 않는다.
