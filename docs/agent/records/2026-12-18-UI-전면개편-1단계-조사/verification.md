# 검증 기록

- 실행 일시/환경: 2026-12-18, macOS(Darwin 27.2), 브랜치 `docs/ui-redesign-audit`(main `9638897`에서 만듦). 화면 확인은 Vite 개발 서버(로그아웃 시연 상태, 백엔드 미기동)와 chrome-headless-shell 158 + puppeteer-core(scratchpad, 프로젝트 의존성 아님).
- 명령/버전/종료코드:

| 명령 | 종료 코드 | 결과 | 상태 |
| --- | --- | --- | --- |
| 소스 읽기(라우터·셸·뷰·컴포넌트·CSS·store·Capacitor/Electron 설정) | - | 문서의 파일:줄 근거. 핵심 주장 5건(할 일 행 키보드 불가, 760px 이하 헤더 아이콘 숨김, 서랍 `inert`·Esc 없음, `viewport-fit` 없음, DESIGN.md 부록 B 없음)은 다시 열어 확인 | PASS |
| headless Chrome 22개 경로 × 1440·1024·768·390px 캡처와 DOM 측정 | 0 | 문서 수준 가로 넘침 0, 문서 높이 = 뷰포트(셸 내부 스크롤), 접근 이름 없는 버튼 0, 390px 헤더 아이콘 사라짐, 768px에서 LNB 248px 유지 | PASS(측정 범위 안) |
| `python3 scripts/docs/verify_documentation.py` | 0 | errors 없음. 이 검사는 `docs/ui-redesign/`을 대상 목록에 두지 않아 새 문서의 링크·앵커·코드 울타리는 같은 규칙으로 따로 확인했다 | PASS |
| `python3 -B scripts/verify_agent_kit.py` | 0 | PASS | PASS |

- 실제 테스트 결과: 이번 단계는 코드 변경이 없어 단위 시험·빌드는 실행하지 않았다(N/A).
- 보안: 새 입력·권한·저장 없음(N/A). 문서에 비밀 값·개인정보를 쓰지 않았다.
- 웹 접근성: 분석 대상으로 다뤘다(UI_AUDIT 3·4·5절). 화면 낭독기(VoiceOver·TalkBack)는 NOT_RUN.
- 오탐 제외: 없음.
- NOT_RUN: 로그인 상태의 실제 데이터 화면, 서랍 메뉴를 연 상태, `main` 내부 가로 넘침, 320px, 200% 확대, 다크·세피아·고대비 테마, 실제 iOS·Android 기기와 시뮬레이터, Electron 패키지 앱 실행.
- 조사 중 바로잡은 사실: [UI_AUDIT 6절](../../../ui-redesign/UI_AUDIT.md) 참고(셸 높이는 `typography.css`가 `100dvh`로 덮어씀, 설정 구역 15개, LNB 항목 높이 40px 등).
- 남은 위험과 승인 필요: 네이티브 빌드 프로필(API 주소·라우터 모드), safe-area, Android 뒤로가기는 설정 근거만 있고 재현하지 않았다(REDESIGN_REQUIREMENTS 7절 0단계). 결정이 필요한 질문 Q1~Q13은 사용자 결정 대기. 커밋·푸시는 요청되지 않아 하지 않았다.
- 다음 명령: 결정 질문 Q1(모바일 내비게이션)·Q3(준비 중 화면)·Q7(P0 선수정 여부)부터 정한 뒤 0단계 검증(`cd frontend && npm run build:web` 뒤 Capacitor·Electron 패키지에서 첫 화면·로그인·하위 경로 새로고침 확인).
