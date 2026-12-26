# 결정·근거·인수인계 메모

## 이어하기

갱신: 2026-12-26 00:05. 첫 세션(36d07eff)은 23:56에 끝났고 두 번째 세션이 이어받았다. 예약: CronCreate `592ef5f8`(20분 간격, 이 Claude Code가 켜져 있을 때만 돈다). 일이 끝나면 지운다.

| 갈래 | 워크트리(`/Users/swjeong/Desktop/000. project/` 아래) | 브랜치 | 진행 장부 |
|---|---|---|---|
| 일정 입력 | `vue-timeflow-wt-event` | `fix/event-scope-input`(`origin/main` `5f58a237`에서) | `.superpowers/sdd/` |
| 데스크톱 | `vue-timeflow-wt-desktop` | `feat/desktop-app`(main 병합 `b473a61c`) | `.superpowers/sdd/2026-12-25-desktop-app-design/progress.md` |
| 2단계 인증 | `vue-timeflow-wt-2fa` | `feat/admin-2fa`(main 병합 `3c4a38df`) | `.superpowers/sdd/2026-12-25-admin-2fa/progress.md` |

이전 갈래 보고·검토는 각 워크트리의 `.superpowers/sdd/2026-12-25-wave6/`(git에 없음, 지우지 않는다). Task 1·2는 끝났으므로 다시 시키지 않는다.

남은 순서: ① 2FA Task 3 검토·수정 → Task 4 → Task 5 ② 일정 입력 수정 → 검토 → 확인 → PR ③ PR #65 실행 확인(브라우저·iOS·adb) ④ 데스크톱 작업 3 → 4 → 5 → 전체 검토 ⑤ 합친 사본에서 2FA(MySQL)·브라우저·데스크톱 확인 ⑥ 전체 시험, PR ②③ ⑦ 인증 앱 확인(사용자 휴대폰).

사용자가 있어야 하는 일: macOS 키체인 허락 창, computer-use 허용, 인증 앱 2종 확인.

## 이번에 메인이 정한 것

- Ruling: 워크트리가 다른 갈래의 구현·검토는 동시에 돌린다 — 파일이 겹치지 않고, 2차 작업 때도 같은 방식이었다 — 틀리면 시간 민감한 시험이 흔들려 다시 돌린다.
- Ruling: §1에서 찾은 결함은 일정 PR을 넓히지 않고 backlog에 적고 알린다(#65는 이미 병합) — 틀리면 따로 고치는 PR이 하나 는다.
- Ruling: DB는 나눠 쓴다. main·데스크톱 코드는 `timebar_wave6`, V17이 든 코드는 새 DB, `timeflow_chat_dev`는 쓰지 않는다 — 틀리면 Flyway 검증이 실패한다.
- Ruling: `infra/deploy`의 `timebar://app` 출처와 `LoginView`의 `keepsLogin` 문구는 데스크톱 PR에 넣는다 — 데스크톱만 병합해도 main이 맞다 — 틀리면 ③에 합칠 때 양쪽을 남긴다.

## 나머지 항목

- 현재 확인된 구현/설정: 위 표. #65·#66 병합됨(`5f58a237`). `fix/next-wave-6`의 `frontend`·`backend`는 main과 같다(`git diff --stat 48874eb9 origin/main -- frontend backend` 빈 출력).
- 다음 작업·미확인: 위 남은 순서.
- 사용자 변경과 자체 변경 구분: 원본 폴더 `vue-timeflow`의 파일은 건드리지 않았다(워크트리 추가만 했다).

## 2026-12-26 이어받은 때의 상태

- 일정 입력: 구현이 커밋 전에 끊겨 있었다(4개 파일). 새 구현자가 이어받는다.
- 데스크톱 작업 3: 코드 변경 없음. 다시 보낸다.
- 2단계 인증 Task 3 검토: 결과 파일 없음. 다시 보낸다.
- PR #65 실행 확인: adb PASS(2026-12-26, 새 adb 서버, 에뮬레이터 없음, 3.4초·종료 1), 빌드한 `.app`의 `PrivacyInfo.xcprivacy` PASS(48874eb9 트리, main과 frontend·backend 같음). 브라우저·iOS 업무일지는 진행 중.
- 5173(Vite)·8080(백엔드, `timebar_wave6`)은 `vue-timeflow-wt-next6`에서 첫 세션이 띄웠다. #65 확인에 다시 쓰고, 끝나면 끈다.

## 2026-12-26 00:40 현재

- 일정 입력: 구현·검토·수정·재검토 완료(5f58a237..772a7ff9). 실행 확인 중(Vite 15173, wt-event) → 통과하면 문서(07 RUN-345, backlog IMP-080)와 PR.
- 2단계 인증: Task 1~3 완료(~4342c784). Task 4 구현 중 → 검토 → Task 5 → 전체 브랜치 검토.
- 데스크톱: 작업 1~3 완료(~b9f1d7d8). 작업 4 검토 중(8ba07211) → 작업 5(브리프 task-5-brief.md) → 문서 → 전체 브랜치 검토.
- PR #65 브라우저 확인 중(결과: scratchpad 753251414643/verify-65/results.md).
- 장부: 각 워크트리 `.superpowers/sdd/*/progress.md`.
- 01:00 일정 PR #67 생성(846b99fe). PR #65 브라우저 확인 결과가 나오면 RUN-344 행을 #67 브랜치(wt-event)에 덧붙여 푸시한다.

## 2026-12-26 01:35 현재

- 일정 입력: PR #67(d5826ac4) 생성, 끝. PR #65 실행 확인 끝(결과 RUN-344·IMP-080 ⑯~⑲, #67에 포함).
- 데스크톱: 작업 1~5 + 문서 완료(~e68087a1). 전체 브랜치 검토 중 → 지적 수정 → 포장본 실행 확인 → 07 RUN-341·backlog IMP-077 → PR.
- 2단계 인증: Task 4 검토 지적 수정 중(FIX_BASE 94a93499) → 재검토 → Task 5 → 전체 검토 → MySQL·브라우저 확인 → 07 RUN-342·IMP-078 → PR.
- 확인 준비: DB `timebar_2fa_verify`(timeflow_chat 권한), 키 파일 scratchpad 753251414643/2fa.env(권한 600, 출력 금지). 2FA 서버는 8081, Vite 15173.
- 사용자 몫(끝에 한 번에): 키체인 허락 창, 인증 앱 2종 확인.
- 2026-12-26 01:40 사용자: 사용량이 바닥나면 리프레시까지 기다렸다가 이어서 한다. 끊긴 서브에이전트는 장부(progress.md)와 git 상태를 보고 다시 보낸다. 데스크톱 확인용 서버 8082(wt-desktop, timebar_wave6), 옛 앱 자료 폴더는 scratchpad 753251414643/old-desktop-userdata로 옮김.

## 2026-12-26 02:00 현재

- 데스크톱: 코드·문서·전체 검토 끝(~8afd2241). 포장본 실행 확인 중(scratchpad 753251414643/verify-desktop/results.md) → 07 RUN-341·backlog IMP-077·docs/design/12 → PR.
- 2단계 인증: Task 4 수정(ec9ec1d0) 재검토 중 → Task 5 → 전체 검토 → MySQL·브라우저 → RUN-342·IMP-078 → PR.

## 2026-12-26 02:00 이후

- 2FA: Task 4 끝(ec9ec1d0), Task 5 구현(d2d29386) 검토 중 → 전체 브랜치 검토. MySQL 확인 병행(서버 8081, DB timebar_2fa_verify, scratchpad verify-2fa-mysql/) → 브라우저(Vite 15173) → RUN-342·IMP-078 → PR. BUILD_GUIDE·PROJECT_CONTEXT·environments에 2FA 문장 추가 남음(task-5-report.md).
- 데스크톱: 앱 실행 확인 중(verify-desktop/results.md).

## 2026-12-26 02:30 무렵

- 2FA: Task 1~5 끝(0d23a413). 전체 브랜치 검토, MySQL 확인, 브라우저 확인(verify-2fa-ui/) 병행 → 지적 수정 → RUN-342·IMP-078 → PR.
- 데스크톱: 앱 확인 PASS 11 / FAIL 2 → 수정(Option+닫기, PDF 두 번) 중 → 재검토 → RUN-341·IMP-077·설계 12 → PR.
- wt-next6의 5173·8080 서버는 껐다. 떠 있는 것: 8081(wt-2fa, bharxet4t), 8082(wt-desktop, bq9j6vbtb). 끝나면 끈다.

## 2026-12-26 03:00 무렵

- 데스크톱: 결함 2건 수정(62af7565) 재검토 중 → 문서 커밋함(07 RUN-341 v1.165, IMP-077, 설계 12) → 푸시·PR.
- 2FA: 전체 검토 지적 수정(6d4deb8a) 재검토 중, 브라우저 확인 중 → RUN-342(v1.166)·IMP-078 → PR. MySQL 확인 PASS(verify-2fa-mysql/results.md).
- 사용자 몫: 화면의 키체인 암호 창 닫기, 인증 앱 2종 확인, 권한 창 두 개 확인.
- 2026-12-26 03:1x 데스크톱 PR #68 생성, 8082 서버 끔. 남은 것: 2FA 재검토·브라우저 확인 → RUN-342(v1.166)·IMP-078 → 2FA PR → 합친 사본 전체 시험 → 사용자 인증 앱 확인.

## 2026-12-26 04:30 무렵

- PR #67(일정), #68(데스크톱), #69(2FA) 생성 완료.
- 진행: 데스크톱+2FA 결합 확인(scratchpad verify-combo/). 사용자 인증 앱 확인용으로 8081(backend)·15173(vite, wt-2fa) 띄워 둠. 사용자가 가입하면 users.role='ADMIN'으로 올려 준다(timebar_2fa_verify).
- 결합 확인 뒤: 07 RUN-342에 결과 덧붙여 #69에 푸시, CronDelete, 최종 보고.

## 2026-12-26 마감

- PR #67·#68·#69 생성, 남은 것은 사용자 몫(병합, 인증 앱 2종, 키체인 거절 뒤 허락). 병합 순서: #68 다음 #69. #68 병합 뒤 #69에 main을 합치고 `desktop-login.test.mjs` 기대값, `LoginView.vue` import, 데스크톱 2단계 토큰 저장 시험을 손본다.
- 2026-12-26 마지막: 합친 전체 시험 재실행 중(merged/results.md). 끝나면 #69 본문·verification.md에 커밋 해시와 수를 적고 CronDelete 592ef5f8, 최종 보고.
