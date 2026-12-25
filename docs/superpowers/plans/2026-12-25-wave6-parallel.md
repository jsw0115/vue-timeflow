# 2차 병렬 작업 계획 (2026-12-25)

기준: `origin/main` `b19f0f02`. 요청: 사용자가 2026-12-25에 준 "2차 작업을 서브에이전트로 동시에" 지시.

워크트리(모두 원본 폴더와 같은 곳의 `../` 아래):

| 갈래 | 워크트리 | 브랜치 |
|---|---|---|
| A 데스크톱 | `vue-timeflow-wt-desktop` | `feat/desktop-app` |
| B 관리자 2단계 인증 | `vue-timeflow-wt-2fa` | `feat/admin-2fa` |
| C 일정·할 일·D-Day | `vue-timeflow-wt-schedule` | `fix/wave6-schedule` |
| D 업무일지 | `vue-timeflow-wt-worklog` | `fix/wave6-worklog` |
| E 다이어리·설정 | `vue-timeflow-wt-input` | `fix/wave6-input` |
| F 휴대폰 출시 준비 | `vue-timeflow-wt-mobile` | `fix/wave6-mobile` |
| 문서·조율 | `vue-timeflow-wt-docs` | `docs/wave6-records` |

## Global Constraints

- 원본 폴더 `vue-timeflow`는 읽지도 고치지도 않는다. 자동으로 불러온 `CLAUDE.md`·`AGENTS.md`·`DESIGN.md`는 383커밋 낡은 것이니 **자기 워크트리의 것**을 읽는다. UI를 고치면 `DESIGN.md`를 전부 읽는다.
- 경로에 공백이 있다. 모든 명령은 따옴표로 감싼 절대 경로나 `git -C`를 쓴다. `cd`는 다음 호출로 이어지지 않는다.
- 훅(Fact-Forcing Gate)이 막으면 요구한 사실을 확인해 글로 밝히고 같은 호출을 다시 한다. 다른 명령으로 우회하지 않는다.
- 맡은 파일(아래 각 Task와 자기 시험 파일)만 고친다. 다른 파일이 필요하면 고치지 말고 보고한다. 착수 전에 분담이 맞는지 코드로 확인한다.
- 의존성 추가는 A만. 라이선스를 확인한다.
- 번역 사전(`frontend/src/features/i18n/`)은 함께 쓴다. 파일 끝에 몰아 붙이지 말고 관련 화면 항목 옆에 더한다.
- `docs/dev-docs/07`·`10`, `docs/design/12`, `docs/releases/backlog.md`는 고치지 않는다. RUN·IMP·DEC 번호는 메인만 정한다.
- 작업 기록: 자기 워크트리에서 `python3 scripts/start_task.py --task "<갈래-주제>"`를 실행하고 그 폴더만 채운다. 진행 상황은 `<워크트리>/.superpowers/sdd/2026-12-25-wave6/progress.md`에 남긴다.
- 실패하는 시험을 먼저 만들고 실패를 확인한 뒤 고친다. 관련 시험만 돌린다(전체 시험은 메인이 돌린다).
- 서버·브라우저·시뮬레이터·에뮬레이터·앱 실행과 개발 DB 접속을 하지 않는다. 메인이 차례로 확인한다.
- 자기 브랜치에 의미 단위로 커밋한다. 푸시·PR·병합 금지. 커밋 메시지 끝에는 `Co-Authored-By: Claude Sonnet 5.6` 서명 줄을 붙인다.
- 새 소스 파일 첫 줄에 한국어 한 줄 주석. 새 라이브러리·추상화·옵션을 요청 없이 더하지 않는다.
- 결과는 PASS/FAIL/REVIEW/NOT_RUN/N/A로 적고, 실행 증빙 없는 PASS를 쓰지 않는다.
- 하위 에이전트를 만들지 않는다.
- backlog 항목은 `docs/releases/backlog.md`에서 읽는다. 한 줄이 길다. 같은 번호가 두 줄이면 "2026-12-25" 진행 글이 있는 줄을 읽는다. 줄 번호·파일 인용은 오래됐을 수 있으니 소스에서 다시 확인한다.

## 이미 정한 것 (다시 묻지 않는다)

- DEC-178 데스크톱 앱 이름은 Timebar Diary (DEC-97을 바꿈)
- DEC-179 데스크톱 로그인 유지는 safeStorage
- DEC-180 파일 기능 네 가지(고른 위치에 저장, 폴더 연결, 폴더에서 첨부, txt·md 고치기)는 PR 두 개로
- DEC-181 서버 주소는 만들 때 정함, 기본 `http://localhost:8080`
- DEC-182 관리자 2단계 인증 구현 승인
- DEC-183 관리자 계정도 앱에 로그인 저장
- DEC-184 파일 연결 대상은 할 일·업무일지·일정 (메모 제외, 3차)

## Task 1: C 일정·할 일·D-Day의 입력 유실

backlog IMP-076의 (1)(2)(6)(13)(14).

맡는 파일: `frontend/src/views/events/EventListView.vue`, `views/tasks/TaskDetailView.vue`, `views/home/DdayDetailView.vue`, `components/FailedSaves.vue`, `features/records/failedSaves.mjs`, `features/records/scheduleStore.mjs`.

나가기 확인((2)):
- `DiaryEntryView.vue`의 `mayLeave`를 베끼지 않는다. 그 코드는 `sessionNotice.ended`를 로그아웃 표시로 읽는데 이것이 IMP-075 (1)의 결함이다. 로그아웃·계정 전환은 `ownSignOut.active` 신호로 가른다(`store/canvas.js`의 사용 방식 참고).
- `onBeforeRouteLeave`, 같은 화면에서 다른 기록으로 바뀔 때의 `onBeforeRouteUpdate`, 새로 고침·닫기의 `beforeunload`를 모두 막는다. 확인 창은 `tbConfirm`.
- 새 공용 헬퍼는 만들지 않는다. `features/auth/session.js`는 읽기만 한다.

## Task 2: D 업무일지

backlog IMP-076의 (4)(22)(23), IMP-075의 (33).

맡는 파일: `frontend/src/components/worklog/`, `views/work/WorkLogView.vue`.

(33)은 iOS에서만 관찰했다(`add()`가 새 항목의 `select`에 초점을 준다). 웹의 키보드 조작은 바뀌지 않아야 한다. 앱 여부는 `features/auth/session.js`의 `inApp`을 읽는다.

## Task 3: E 다이어리·설정의 입력 유실

backlog IMP-075의 (1)(2)(4)(5).

맡는 파일: `frontend/src/views/diary/DiaryEntryView.vue`, `views/settings/`의 `SettingsNotificationsView.vue`, `SettingsSecurityView.vue`, `SettingsFormStyleView.vue`, `SettingsThemeView.vue`, `SettingsProfileView.vue`.

- `features/auth/session.js`는 읽기만 한다.
- backlog의 "문서 양식"이 `SettingsFormStyleView`인지 먼저 확인한다. 아니면 보고한다.
- 로그아웃·계정 전환 구분은 `sessionNotice.ended`가 아니라 `ownSignOut.active` 신호로 한다(`store/canvas.js` 참고). 계정이 바뀌는 순간의 값을 적어 둔다.
- 나가기 확인은 `onBeforeRouteLeave`·`onBeforeRouteUpdate`·`beforeunload`와 `tbConfirm`. 새 공용 헬퍼는 만들지 않고 문구는 기존 다이어리 확인 문구와 같은 형식으로 한다.
- 테마처럼 미리보기가 있는 화면은 나가기를 고르면 저장 전 값으로 돌아가야 한다.

## Task 4: F 휴대폰 출시 준비

backlog IMP-075의 (6), IMP-074의 (12).

맡는 파일: `frontend/ios/`, `frontend/scripts/run-android.mjs`와 그 시험, `BUILD_GUIDE.md`, `PROJECT_CONTEXT.md`, `docs/development/environments.md`, `MOBILE_DEVELOPMENT.md`.

- `PrivacyInfo.xcprivacy`는 `frontend/node_modules/@capacitor/filesystem`의 안내를 확인해 필요한 항목만 적는다. `project.pbxproj`에 앱 리소스로 등록한다. `plutil -lint`로 두 파일을 확인한다. 빌드한 `.app`에 들어가는지는 메인이 본다.
- Java 버전 문서는 `docs/design/12-decisions-and-open-issues.md`의 DEC-169를 따른다.

## Task 5: A 데스크톱 1차 설계 (설치·로그인·저장)

결과: `docs/superpowers/specs/2026-12-25-desktop-app-design.md`(작성일, `상태: 사용자 승인 대기`, 목표·비목표·실패 조건, 작업 순서)를 커밋한다. 코드는 고치지 않는다.

A가 구현 때 맡는 파일: `frontend/electron/`, `electron-builder.yml`, `package.json`·lock, `vite.config.js`, `.env.example`, `router/index.js`의 history 선택 줄, `features/auth/appSession.js`, `features/auth/session.js`의 토큰 보관·복원·삭제 분기, `store/docExport.js`, `features/attachments/saveBlob.mjs`, 서버의 CORS 허용 출처(`WebConfig.java`와 `application*.yml`의 `allowed-origins` 줄).

설계가 답해야 하는 것:
- 출처: 사용자 지정 standard·secure 스킴과 `index.html` 폴백. `null`을 CORS에 허용하지 않는다. PR #64가 `base: './'`의 하위 주소 빈 화면을 어떻게 고쳤는지 확인한다(같은 문제가 있다). CORS 목록에 `capacitor://localhost`가 이미 있다.
- 토큰 위치: 앱은 Android가 sessionStorage를 디스크에 남겨서 보안 저장소만 쓴다. Electron도 같은지 확인한다. safeStorage만 쓰면 관리자 창의 로그인과 토큰 회전 동기화를 어떻게 하는지 정한다.
- safeStorage를 쓸 수 없으면 평문으로 대신하지 않는다.
- `inApp`은 켜지 않는다(PDF·뒤로 가기 같은 Capacitor 전용 동작을 가른다). 데스크톱 판단을 따로 둔다.
- 새 창: 빈 PDF 창과 앱 자신의 관리자 주소만 허용한다. 자식 창에도 이동·팝업 제한을 적용하고 IPC 처리기는 보낸 창을 확인한다.
- 저장은 "고른 위치에 저장"으로 해석한다. Electron 기본 다운로드 동작으로 이미 되는지 먼저 확인한다. 폴더 연결 등 나머지는 3차.
- `productName` → Timebar Diary.
- 2단계 인증(B)이 더해지면 관리자의 로그인 응답에는 토큰이 없고 `{twoFactor, challenge}`만 온다. 토큰은 코드 확인 뒤에만 저장돼야 한다.
- 맡지 않은 곳에 필요한 것(`infra/deploy`의 CORS, `LoginView` 문구, `BUILD_GUIDE.md` 등)은 목록으로 보고한다.
- DEC-171~184로 정해지지 않아 사용자가 정해야 하는 것은 권장안과 함께 목록으로 보고한다. 없으면 없다고 한다.

## Task 6: B 관리자 2단계 인증 구현 계획

결과: `docs/superpowers/plans/2026-12-25-admin-2fa.md`를 커밋한다. 코드는 고치지 않는다. 설계: `docs/superpowers/specs/2026-12-23-admin-2fa-design.md`.

두 부분으로 순서대로 나눈다: B1 서버(설계 11절 1~3), B2 화면·계약·문서(4~5). 0번은 IMP-065 (2)로 끝났다고 하니 코드로 확인한다. 6번(허용 IP)은 하지 않는다.

B가 맡는 파일: `backend/` 전체(CORS 허용 출처 줄과 `WebConfig.java` 제외), `session.js`의 로그인·2단계 확인 함수, `views/auth/LoginView.vue`, `AdminApp.vue`, `views/admin/`, `features/admin/`, `frontend/scripts/frontend-api-contract.mjs`, `docs/api/`, `docs/database/current-database.md`, `infra/deploy/`.

계획이 반드시 담을 것:
- 설계는 PR #63·#64보다 먼저 쓰였다. 특히 DEC-174로 `PUT /api/user/password`가 새 토큰을 돌려준다. **토큰을 발급하는 모든 곳**(로그인, 갱신, 갱신의 120초 유예 후속 토큰, 비밀번호 변경, 관리자 확인·등록 확인)을 나열하고 곳마다 `a2` 규칙과 시험을 적는다. 비밀번호 변경은 `a2`를 그대로 옮긴다(비밀번호만으로 2단계 확인이 새로 시작되면 안 된다). 그 밖에 낡은 가정을 찾으면 함께 적는다.
- V17, 428, `UNSUPPORTED`에서 `adminTwoFactor`만 제거, 일반 사용자의 2단계 인증 저장은 503 유지, 기능 스위치·키, DEC-154~160·183.
- 비밀 값·코드·키를 로그·문서·저장소에 남기지 않는다.
- DEC로 정해지지 않아 사용자가 정해야 하는 것은 권장안과 함께 목록으로 보고한다.

## 사전 점검 (preflight)

| 짝·갈래 | 한쪽이 만드는 것 / 다른 쪽이 쓰는 것 | 결과와 판정 |
|---|---|---|
| A×B `session.js` | B의 로그인이 토큰 없이 확인표를 받음 / A의 저장 분기 | A는 저장·복원·삭제 분기, B는 로그인·확인 함수. 합친 뒤 "코드 확인 뒤에만 저장"을 확인 |
| A×B `application*.yml` | A의 CORS 줄 / B의 2단계 설정 | 줄을 나눠 소유. 합칠 때 양쪽 유지 |
| A×B `infra/deploy` | A의 새 출처 / B 소유 파일 | A는 보고, 메인이 합칠 때 적용 |
| A×E | E의 `beforeunload` / `main.cjs`의 `will-prevent-unload` 확인 창 | 공유 파일 없음. 합친 데스크톱 앱에서 확인 |
| A×F, B×F | 빌드·환경 문서 | F 소유. A·B는 필요한 문장을 보고 |
| C×E | 같은 나가기 확인 방식 | 공유 파일 없음. 둘 다 `ownSignOut.active` |
| B×E `SettingsSecurityView` | B는 일반 사용자 화면을 바꾸지 않음 | 충돌 없음 |
| 전 갈래×i18n | 사전 항목 추가 | 항목 옆에 추가, 합칠 때 양쪽 유지 |
| D | 다른 갈래와 공유 파일 없음 | 충돌 없음 |
| Task 1·2·4 | 자체 모순 | 없음(D (33)은 iOS 한정, F의 번들 확인은 메인) |
| Task 3 | "문서 양식" 화면 이름이 확인 전 | 착수 때 확인 |
| Task 5 | 기본 서버 주소와 CORS | 모순 없음 |
| Task 6 | 설계의 "비밀번호 변경은 토큰을 모두 끊음"과 DEC-174 | 계획에서 `a2` 규칙을 먼저 정함 |

판정:
- Ruling: 구현 에이전트를 병렬로 돌린다 — 사용자 지시가 스킬의 금지보다 앞서고 워크트리와 파일을 나눴다 — 틀리면 병합 충돌을 손으로 풀어야 한다.
- Ruling: C~F는 브랜치마다 한 번, A 구현·B1·B2는 작업마다 검토한다. 설계·계획은 사용자가 본다 — 틀리면 결함이 늦게 드러난다.
- Ruling: B의 서버 범위를 `backend/` 전체(CORS 제외)로 넓힌다(`ErrorCode` 등이 필요) — 틀리면 A와 충돌.
- Ruling: A의 범위에 `vite.config.js`, `.env.example`, router history 줄을 더한다 — 틀리면 E·B와 충돌(현재 소유자 없음).
