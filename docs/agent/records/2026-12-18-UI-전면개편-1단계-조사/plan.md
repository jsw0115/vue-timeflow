# 작업 계획

- 요청(2026-12-18 사용자, 붙여 넣은 지시문): 웹과 iOS/Android 앱의 UI/UX 전면 재설계를 앞두고 기존 프로젝트를 조사·분석한다. 이번 단계는 코드를 수정하지 않고 `UI_AUDIT.md`, `CURRENT_ARCHITECTURE.md`, `SCREEN_INVENTORY.md`, `REDESIGN_REQUIREMENTS.md`를 작성하며, 마지막에 문제점·개편 영역과 다음 설계 방향을 제시한다. 규칙: 소스 변경 금지, 데이터·API·인증·비즈니스 로직 변경 금지, 사용자 변경 보존, Git 상태 확인, 기술 스택 확인 전 새 프레임워크 가정 금지, 문제를 파일·화면과 연결.
- 현재 확인한 사실: 시작 시 브랜치 `feat/pr-09-followup-6`(PR #17 열림), 추적 안 된 사용자 항목 `graphify-out/`·`screenshots/`만 있음. 조사 문서가 PR #17에 섞이지 않도록 main `9638897`에서 `docs/ui-redesign-audit` 브랜치를 만들었다. 웹·iOS·Android·Electron은 `frontend/`의 Vue 3 + Vite 코드 하나를 Capacitor·Electron으로 감싼다.
- 범위/제외: 문서만 만든다(`docs/ui-redesign/` 네 파일, `docs/README.md` 링크 한 줄, 이 작업 기록). 소스·DESIGN.md·기존 설계 문서는 바꾸지 않는다. 디자인 결정·채택은 다음 단계.
- 성공 기준: 네 문서가 실제 소스·화면 근거(파일:줄, 경로)로 문제를 설명하고, 확인한 사실·추정·제안·NOT_RUN을 구분하며, 문서 구조 검사가 통과한다.
- 보안 관련 ID/검증: 새 입력·권한·저장 없음(N/A). 문서에 비밀 값·개인정보를 쓰지 않는다.
- 접근성 대상/검증: 접근성은 분석 대상(코드 읽기와 headless Chrome 측정). 화면 낭독기·실기기는 NOT_RUN.
- 사용자 요청으로 이미 허용된 작업과 추가 확인이 필요한 작업: 조사와 문서 작성. 커밋·푸시·PR은 요청되지 않았다.
