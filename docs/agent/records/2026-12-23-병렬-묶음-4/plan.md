# 작업 계획

- 요청(사용자 말): "병렬 묶음 4를 서브에이전트로 진행해줘. 커밋까지만 하고 푸시·PR은 하지 마."
- 브랜치: `fix/next-wave-4`(origin/main `ac817d4`에서 시작)
- 기준: [backlog](../../../releases/backlog.md) IMP-060~IMP-064, [지난 기록](../2026-12-23-업무일지-보고-탈퇴/context-notes.md)
- 사용자 결정(2026-12-23, 시작 때): DEC-152 '예정' 작업의 번호는 결함·개선 건수에서 뺀다. DEC-153 개인정보처리방침은 v2.4, 2027.01.01 시행으로 올리고 개정 이력에 탈퇴 절차를 적는다.

| 묶음 | 항목 | 만지는 파일(소유) |
|---|---|---|
| A 백엔드 | IMP-060 (5), IMP-061 (6)(9), IMP-063 (2)(3)(4)(5), IMP-064 (3) | `backend/**` |
| B 업무일지·리포트 | IMP-061 (10) 먼저, (1)(2)(3)(4)(8) | `features/work`, `components/workreport`, `components/worklog`와 그 시험 |
| C 요청·설정 저장 | IMP-062 (6) 먼저, (1)~(5) | `features/auth/session.js`·`apiRequest.js`, `store/personaStart.js`, 실패 문구 모듈, `quickInput`, `SettingsEnvView`·`OnboardingView`·`SharedFilesView` |
| D 오늘·플래너·그 밖의 화면 | IMP-063 (6)(7), IMP-064 (1)(2)(4)(5)(6) | `store/plannerDate.js`, `views/planner`, `views/home/HomeView.vue`, `SettingsProfileView`, `store/adminOps.js`, `store/appState.js`, 채팅 화면, `PortfolioLinkPanel`·`PortfolioBundlePanel` |
| E 설계 문서 | 관리자 2단계 인증(DEC-36·DEC-141). 코드는 승인 뒤 | `docs/superpowers/specs` |
| 조정자 | 사전(`dictionary.mjs`), 약관 화면, 관리자 회원 화면, `docs/api`, 계약 검사, 기록, 커밋 | |

- 사용자 결정(2026-12-23, 진행 중): DEC-154~DEC-160(관리자 2단계 인증 7가지). 구현 시작은 승인받지 않았다.
- 제외: 자료 파기(IMP-063 (8)), IMP-061 (5)(7), 2단계 인증 코드
- 성공 기준: 항목마다 실패하는 시험을 먼저 확인하고, 마지막에 전체 시험·빌드·계약 검사와 브라우저 확인을 한다. 겹침 항목은 실제 MySQL 8.4로 확인하고 못 하면 REVIEW로 적는다.
- 보안: 로그인·토큰 갱신·비밀번호 확인·관리자 역할·탈퇴 계정 차단이 바뀐다. 인증·권한·소유권·입력 검증을 시험으로 확인한다.
- 스키마 변경·의존성 추가: 없음. 필요해지면 먼저 사용자에게 묻는다.
- 허용된 작업: 커밋까지. 푸시·PR·병합·배포는 하지 않는다.
