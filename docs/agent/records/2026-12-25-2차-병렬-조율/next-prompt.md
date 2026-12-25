# 다음 작업 프롬프트 (2026-12-25 작성)

아래 코드 블록을 그대로 붙여 넣는다.

```
/superpowers:subagent-driven-development
데스크톱 1차와 관리자 2단계 인증의 남은 구현을 마치고, 실행 확인까지 한 뒤 PR 2개를 만들어줘. 병합은 내가 해. 답은 한국어로.

[지금 상태]
- C~F: PR #65 (fix/next-wave-6). 실행 확인만 NOT_RUN.
- 데스크톱: 폴더 ../vue-timeflow-wt-desktop, 브랜치 feat/desktop-app (푸시 안 함). 설계의 작업 1·2 구현·검토 완료.
- 2단계 인증: 폴더 ../vue-timeflow-wt-2fa, 브랜치 feat/admin-2fa (푸시 안 함). 계획 Task 1·2 검토 완료.
  Task 3은 이 글을 쓸 때 구현 중이었다(커밋·report-b1-3.md 없이 작업 폴더에 미커밋 변경). 그 변경을 버리지 마.
- 두 폴더를 새로 만들거나 지우지 마. 원본 폴더 vue-timeflow는 건드리지 마.
- git fetch 뒤 main이 앞서 있으면 두 브랜치에 origin/main을 합쳐.

[먼저 읽을 것]
- 문서 PR(docs/wave6-records) 병합 전이면 아래 docs/ 경로는 ../vue-timeflow-wt-docs 에 있다.
- 루트 DESIGN.md, CLAUDE.md, AGENTS.md
- docs/agent/records/2026-12-25-2차-병렬-조율/ 의 context-notes.md, plan.md
- docs/superpowers/plans/2026-12-25-wave6-parallel.md 의 Global Constraints
- 데스크톱 폴더의 docs/superpowers/specs/2026-12-25-desktop-app-design.md
- 2단계 인증 폴더의 docs/superpowers/plans/2026-12-25-admin-2fa.md
- 각 폴더의 .superpowers/sdd/2026-12-25-wave6/ (갈래 보고·검토, git에 없음)
  폴더를 지우면 사라진다. ../vue-timeflow-wt-docs/.superpowers/sdd/ 의 합본 검토(review-next6-final.md)에는 backlog에 안 옮긴 작은 지적도 있다.

[1. 먼저: 실행 확인 - PR #65 분]
- 브라우저(Vite 5173): 320·390·1280, 키보드·포커스
  · 일정 나누기 중 삭제, 할 일·D-Day 상세의 나가기 확인, 삭제 중 다른 메뉴 이동, D-Day 삭제 확인 창
  · 업무일지 삭제 중·삭제 실패 띠
  · 다이어리·설정 5화면·프로필의 나가기 확인(뒤로 가기, 새로 고침, 탭 닫기)
- iOS 시뮬레이터 빌드: 업무일지에서 선택 창이 저절로 안 열리는지(IMP-075 (33)), .app 안 PrivacyInfo.xcprivacy
- 실제 adb 서버로 npm run mobile:android (에뮬레이터 없을 때 바로 끝나는지)

[2. 데스크톱]
- 시작 전에 앱을 띄워 확인: 관리자 창에 window.timeflowDesktop이 있는가.
- 설계 작업 3(safeStorage 로그인), 작업 4. 작업마다 검토, 끝에 전체 브랜치 검토.
  · 관리자 창에 다리가 있든 없든 동작하고, 데스크톱에서는 토큰을 sessionStorage에 남기지 않는다.
  · 로그인 IPC 처리기는 senderFrame을 확인한다.
  · 주 창을 닫으면 관리자 창도 닫힌다. 관리자 창에서 새로 받은 토큰은 주 창이 저장한다.
- 검토에 남은 작은 지적: review-a1.md, review-a2.md

[3. 2단계 인증]
- 먼저 git log·git status와 report-b1-3.md를 확인해. 보고와 커밋이 있으면 Task 3 검토부터, 없으면 미커밋 변경을 이어 구현을 마친 뒤 검토해.
  지적을 고치고 Task 4(화면), Task 5(계약·문서).
  · 검토에 넣을 자동 보안 검토 지적(2026-12-25, 아직 고치지 않음):
    ① SettingsService.password: 로그아웃한 뒤에도 만료 전 access 토큰으로 비밀번호를 바꾸면 옛 a2를 가진 새 로그인이 생긴다. 로그인 묶음이 살아 있는지 확인.
    ② AdminTwoFactorService.reset: 초기화하는 관리자 자신의 세션(authVersion, 로그인 묶음)을 다시 확인하지 않는다.
    ③ recoveryCodes: 비밀번호·코드를 다시 묻지 않는다. 지금은 10분 안의 2단계 확인(SecurityConfig의 /api/admin/2fa/**)만 막는다. 그것으로 충분한지 판단.
  · Task 5에 docs/handbook/source/01-로컬-실행-가이드.md 를 더한다(ADMIN_2FA_ENABLED·ADMIN_2FA_KEY).
  · frontend-api-contract.mjs --check 는 Task 5까지 실패하는 것이 정상.
  · Task 5 전에는 병합하면 안 된다(관리자가 로그인을 못 마친다).
  · session.js의 replaceTokens는 서명을 유지하고, 새 토큰 알림을 받는 조건 한 줄은 B가 고친다.

[4. 실행 확인 - 데스크톱과 2단계 인증]
- 2단계 인증: MySQL 8.4의 별도 데이터베이스에서 V17 적용, 같은 코드 동시 요청은 하나만 성공, 등록 UPDATE의 대입 순서,
  두 관리자 동시 첫 등록에 교착 없음. compose를 하나 더 띄우지 마(포트 고정). 키는 임시 값을 쓰고 기록·커밋하지 마.
- 브라우저: 2단계 인증 화면 320·390·1280, 키보드·포커스
- 데스크톱(macOS만): 로그인→종료→재실행, 로그아웃→재실행, 저장, PDF(새 CSP에서 막히는 것), 관리자 창, 인쇄 창에 다리 없음,
  나가기 확인과 닫기 창, 2단계를 켠 뒤 옛 관리자 로그인이 로그인 화면으로 가는지, 관리자 창에서 다시 확인한 뒤 재실행해도 유지,
  설계 6절의 남은 항목(1~3은 2026-12-25에 PASS)
- 이전에 만든 확인 전용 DB timebar_wave6이 남아 있다. 2단계 인증 확인은 새 데이터베이스로 해.

[5. 마무리]
- 모든 브랜치를 임시 사본에 합쳐 전체 시험:
  frontend: npm run build:web 뒤 node --test --test-concurrency=1 tests/*.test.mjs, npm run desktop:build
  backend: ./gradlew test --console=plain
  루트: python3 scripts/docs/verify_documentation.py, python3 -B scripts/verify_agent_kit.py
- verify.sh는 git에 없고 원본 폴더를 검사하니, scratchpad에 사본을 만들어 cd 줄을 바꿔 써.
- PR: ② 데스크톱 ③ 2단계 인증. ②를 병합하면 ③에 main을 합치고, 데스크톱이 코드 확인 뒤에만 토큰을 저장하는지 다시 확인해.
  합칠 때: infra/deploy의 CORS에 timebar://app, LoginView 안내 문구, docs/handbook/source/02-배포-가이드.md.
- 데스크톱 PR에서 고칠 문서: DESIGN.md 7·9장과 PLATFORM_DESIGN_GUIDE.md 6절의 앱 이름, BUILD_GUIDE·environments·PROJECT_CONTEXT의 데스크톱 빌드 설명.
- 문서: 07 RUN-341·342, backlog IMP-077·078 갱신(RUN-343·IMP-079는 데스크톱 3차 몫).

[이미 정한 것 - 다시 묻지 마]
- DEC-178~186 (설계 12)
- 데스크톱 1차는 macOS만 확인(임시 서명). 나중에 맥·윈도우 모두 쓴다: Windows 대상 설정과 경로 처리를 깨지 마.
  Apple 서명·공증과 Windows 서명·확인은 backlog.
- 앱에서 복사한 공개 포트폴리오 링크는 등록만. localhost가 아닌 http 서버 주소는 데스크톱 빌드를 멈춘다.
- 2단계 인증 다시 설정의 입구는 관리자 창 사이드바의 계정 칸. 교체된 옛 토큰은 유예로 새 확인 시각을 받지 않는다.
- 일반 사용자의 2단계 인증 저장은 503 유지. 허용 IP는 하지 않는다.

결과는 PASS/FAIL/REVIEW/NOT_RUN/N/A로 적고, 실행 증빙 없는 PASS는 쓰지 마.
```
