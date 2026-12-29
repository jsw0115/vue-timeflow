# 기기 연동 설계: 앱 딥링크, 데스크톱 파일 기능·자동 업데이트, 일본어·중국어 화면

- 작성일: 2026-12-29
- 상태: 설계. 작업자 판단은 사용자 검토 전. 구현 안 함.
- 기준 커밋: 7c2e353f
- 결정 번호: DEC-363~DEC-368
- Flyway: V35 `db/workspace/V35__record_file_link.sql`. 실제 번호는 구현 때의 다음 빈 번호다(V22~V34보다 먼저 병합하면 번호를 다시 매긴다).
- 조건 필요: Universal/App Link(도메인·서명 키), 자동 업데이트(배포처·서명), 일본어·중국어 공개(번역 검수자).
- 줄 번호의 `FE/`는 `frontend/src/`, `J/`는 `backend/src/main/java/kr/timebar/diary/`다.

## 1. 의도·목표·제외 범위

### 의도
링크로 앱의 그 화면을 열고, 데스크톱에서 내 폴더의 파일을 기록에 붙여 쓰고, 데스크톱 앱이 새 버전을 스스로 받고, 화면을 일본어·중국어로 볼 수 있게 한다.

### 목표
1. 휴대폰 앱 딥링크: 커스텀 스킴, Universal Link(iOS), App Link(Android). IMP-069 (2).
2. 데스크톱 3차 파일 기능: 폴더 연결, 폴더에서 첨부, txt·md 고치기. IMP-079.
3. 데스크톱 자동 업데이트.
4. 일본어·중국어 화면.

### 제외 범위
- 데스크톱의 OS 링크 연결. `timebar://app`은 데스크톱 앱 안에서만 쓰는 출처다(`frontend/electron/main.cjs:22`). OS에 등록하지 않는다.
- 푸시 알림, 메일 링크, 링크를 만들어 주는 "공유" 단추, 앱 설치 안내 배너, 지연 딥링크.
- 메모 첨부(DEC-184), 하위 폴더, 파일 새로 만들기·이름 바꾸기·지우기, 마크다운 미리보기, 폴더 동기화.
- Linux 자동 업데이트.
- 경력 문서 버전의 언어(`ko`·`en`), 약관·처리방침의 일본어·중국어 본문, 사용자가 적은 내용의 번역, 관리자가 적은 콘텐츠의 번역.
- 지금 한국어만 나오는 본문을 새로 옮기는 일. 일본어·중국어는 영어가 있는 범위를 그대로 따른다.

## 2. 근거 결정

- DEC-12(5): "우선 영어만 유지하고, 필요하면 나중에 일본어·중국어를 추가한다"(`docs/design/12-decisions-and-open-issues.md:104`). 2026-12-29 사용자가 남은 묶음 전체를 설계하라고 정해 이번에 설계한다.
- DEC-180(파일 기능 네 가지), DEC-184(할 일·업무일지·일정에 연결, 메모 제외), DEC-185(데스크톱은 맥·윈도우).
- 2026-12-29 사용자 결정: 로그인이 만료되면 쓰던 글을 탭에 보관했다가 같은 계정에 복원한다.

## 3. 지금 상태

### 딥링크
- iOS `SceneDelegate`는 `willConnectTo`만 있고 URL·userActivity를 넘기지 않는다(`frontend/ios/App/App/AppDelegate.swift:53-70`). `AppDelegate`에는 `continue userActivity` 처리가 있다(`:42`). `Info.plist`에 `CFBundleURLTypes`가 없다.
- Android `MainActivity`는 `singleTask`이고(`frontend/android/app/src/main/AndroidManifest.xml:18`) intent-filter는 런처 하나다.
- `@capacitor/app`은 의존성에 있고 뒤로 가기에 쓴다(`FE/shell/backButton.js:47`).
- 로그인 전 상태는 각 화면이 처리한다. 로그인 화면은 `redirect` 쿼리가 `/`로 시작하는 한 겹 경로면 거기로 간다(`FE/views/auth/LoginView.vue:47`).
- 앱은 저장된 로그인을 되살린 뒤 화면을 그린다(`FE/features/auth/session.js:110`, `FE/main.js:29`).
- 배포 Nginx의 `location /`(`infra/deploy/nginx.conf:181`)에 `/.well-known/` 전용 규칙이 없다. 웹 이미지는 만들어 둔 `frontend/dist/`를 그대로 담는다(`infra/deploy/Dockerfile.web:3`).

### 첨부와 데스크톱
- `POST /api/attachments`의 보관 기간 기본값은 30일이다(`J/records/AttachmentController.java:36`). 기록과 잇는 열이 `feature_file`에 없다(`db/workspace/V6__frontend_feature_records.sql:46-53`).
- 포트폴리오 첨부는 별도 표이고 PDF·이미지 전용이다(`db/workspace/V15__portfolio_attachment.sql`). 임의 형식 파일에는 쓰지 않는다.
- 직접 백업은 만료되지 않은 개인 파일을 담는다(`J/operations/BackupService.java:51`). 계정 삭제는 `feature_file`을 지운다(`J/operations/AccountPurge.java:49`).
- 할 일은 `task`, 일정은 `events` 표이고 업무일지는 날짜가 ID인 `WORK_LOG` 기록이다(`J/task/TaskEntity.java:23`, `J/event/EventEntity.java:26`, `J/work/WorkLogService.java:68`).
- 데스크톱 포장은 `node_modules`를 모두 뺀다(`frontend/electron-builder.yml:9`). macOS는 임시 서명(`identity: '-'`)이고 배포처 설정이 없다.

### 언어
- 표시 언어는 `ko`·`en`이다(`FE/features/i18n/locale.mjs:4-7`, `J/operations/SettingsService.java:19`).
- 영어 사전은 한국어 원문이 키다(`FE/features/i18n/dictionary.mjs`, 약 4,800줄). 메뉴·설정·경력 문구는 `messages.mjs`·`careerMessages.mjs`에 따로 있다.
- `=== 'en'`으로 가르는 곳: `features/i18n/locale.mjs:17,20-25`, `translate.mjs:8`, `translatedRoutes.mjs:7`, `components/ApplicationDocumentsPanel.vue:52`, `views/settings/SettingsEnvView.vue:79`, `views/career/CareerDashboardView.vue:66`. 검색 창은 `ko`가 아니면 항목의 `en` 문구를 쓴다(`components/SearchPanel.vue:30,33`)(모두 `FE/` 아래). 데스크톱 이탈 확인 창은 `ko`·`en` 두 벌이다(`frontend/electron/main.cjs:11-14,64`).
- DESIGN.md D5는 글꼴을 Pretendard 하나로 정했다.

## 4. 검토한 방식

| 항목 | 검토한 방식 | 고른 것과 이유 |
|---|---|---|
| 링크 처리 | 네이티브에서 웹뷰 주소 바꾸기 / JS가 경로를 검사해 `router.push` / 외부 딥링크 서비스 | JS 검사. 허용 목록이 한 곳이고 저장 전 이탈 확인이 그대로 돈다. 외부 서비스는 필요 없다 |
| 폴더 경로 보관 | 서버에 저장 / 화면의 `localStorage` / 데스크톱 주 프로세스 파일 | 주 프로세스. 경로는 그 기기에서만 뜻이 있고 사용자 이름이 들어 있다. 화면 코드도 경로를 몰라야 한다 |
| 첨부 연결 | 연결 표 / `feature_file`에 열 2개 / 기록 본문에 ID 목록 | 열 2개. 파일 하나는 기록 하나에만 붙고 계정 삭제·내려받기·권한이 그대로 적용된다. 할 일·일정은 JSON 본문이 아니다 |
| 업데이트 | Electron 내장 `autoUpdater` / `electron-updater` / 새 버전 알림만 | `electron-updater`. Windows NSIS와 정적 HTTPS 저장소를 함께 쓸 수 있다 |
| 번역 구조 | 키를 ID로 바꾸고 i18n 라이브러리 / 지금 구조에 언어별 사전 추가 | 사전 추가. 4,800줄의 키를 바꾸지 않고 새 의존성이 없다 |

## 5. 결정

### 사용자 결정
- DEC-180, DEC-184, DEC-185, DEC-12(이번에 일본어·중국어를 설계 범위에 넣음), 로그인 만료 시 보관·복원(2026-12-29).

### 작업자 판단(사용자 검토 전)

**DEC-363 링크 모양과 네이티브 받기**
- 커스텀 스킴은 `timeflow://app/<경로>`로 고정한다. 다른 앱도 같은 스킴을 등록할 수 있으므로 토큰·비밀 값을 담지 않는다.
- 웹 링크는 `https://<도메인>/<경로>`다. 도메인은 환경값이며 비어 있으면 Universal/App Link만 꺼지고 커스텀 스킴은 동작한다. 도메인 루트에 올린 배포만 지원한다(GitLab Pages의 하위 경로는 제외).

| 값 | 쓰는 곳 |
|---|---|
| `VITE_PUBLIC_WEB_URL`(DEC-198, 이미 있음) | 화면 코드가 받아들일 호스트 |
| `APP_LINK_HOST` | Android `manifestPlaceholders`(없으면 `applink.invalid`), iOS `applinks:$(APP_LINK_HOST)` |
| `APPLE_TEAM_ID` | `apple-app-site-association` |
| `ANDROID_CERT_SHA256`(쉼표로 여러 개) | `assetlinks.json` |

- `APP_LINK_HOST`와 `VITE_PUBLIC_WEB_URL`의 호스트가 다르면 빌드를 멈춘다.
- iOS의 associated domains 권한은 git에 올리지 않는 로컬 xcconfig가 있을 때만 `CODE_SIGN_ENTITLEMENTS`로 건다. 설정이 없는 개발자의 빌드는 지금과 같다.
- iOS `SceneDelegate`는 켜진 상태의 `openURLContexts`·`continue userActivity`와, 꺼진 상태의 `connectionOptions`를 모두 `ApplicationDelegateProxy`로 넘긴다.
- Android는 `VIEW`+`BROWSABLE` intent-filter 두 개(스킴, `autoVerify` https)를 더한다. https 필터는 허용 경로만 `path`·`pathPrefix`로 적는다.
- `apple-app-site-association`·`assetlinks.json`은 `build:web` 뒤 스크립트가 `dist/.well-known/`에 만든다. 값이 없으면 만들지 않는다. Nginx는 `/.well-known/`에서 없는 파일에 404를 주고 `application/json`으로 답한다. 화면 HTML로 대신 답하지 않는다.

**DEC-364 열 수 있는 경로와 로그인 전 처리**
- 허용 목록에 있는 것만 연다. `FE/shell/deepLink.mjs` 한 곳에 두고 AASA도 여기서 만든다. Android 매니페스트는 손으로 적고 시험이 목록과 대조한다.

| 경로 | 받는 쿼리 |
|---|---|
| `/`, `/calendar`, `/notifications`, `/dday`, `/dday/:id` | 없음 |
| `/planner`, `/planner/daily`·`weekly`·`monthly` | 없음 |
| `/tasks`, `/tasks/:id`, `/events`, `/routines`, `/diary`, `/memos`, `/work/log` | 없음 |
| `/chat` | `room` |
| `/community` | 없음 |
| `/community/home`, `/community/board`, `/community/join` | `id` |
| `/mentors`, `/mentors/me`, `/mentors/write`, `/mentors/:userId`, `/mentors/tips/:id`, `/mentors/questions/:id` | 없음 |

- ID와 쿼리 값은 `[A-Za-z0-9_-]{1,64}`만 받는다.
- 빼는 것: `/auth/*`, `/settings/*`, `/system/*`, `/sync`, `/admin*`, `/legal*`, `/p/:token`(링크 토큰을 앱 기록에 남기지 않고 지금처럼 브라우저에서 연다), 그 밖 전부.
- 스킴·호스트가 다르거나, 사용자 정보·포트가 있거나, 목록 밖이면 옮기지 않고 "앱에서 열 수 없는 링크예요"를 알린다. 목록 밖 쿼리(작성 창을 여는 `new` 포함)와 해시는 버리고 경로만 연다. 받은 URL은 로그에 적지 않는다.
- 커스텀 스킴은 `timeflow://app` 접두사를 떼고 고정 https 기준 주소로 해석한다. 오래된 웹뷰의 비표준 스킴 해석에 기대지 않는다. `.`·`..`가 정리된 뒤의 경로를 검사한다.
- 로그인한 상태면 `router.push(경로)`, 아니면 `router.push({ path: '/auth/login', query: { redirect: 경로 } })`다. 로그인 뒤 그 경로로 간다. 가입으로 넘어가면 대상은 버린다.
- 남의 기록 ID 링크는 지금 화면의 "없음·권한 없음" 상태를 따른다. 링크가 권한을 주지 않는다.
- 꺼진 상태에서 열면 첫 화면을 그린 뒤 `getLaunchUrl`을 한 번 읽고, 켜진 상태는 `appUrlOpen`을 듣는다. 같은 URL이 두 번 오면 한 번만 처리한다.
- 열려 있는 확인 창·시트가 있으면 먼저 닫고 옮긴다. 저장 전 이탈 확인에서 취소하면 링크를 버린다.

**DEC-365 폴더 연결과 경로 경계**
- 데스크톱 앱에서 기록 하나(할 일·일정·업무일지)에 폴더 하나를 연결한다.
- 연결 정보는 주 프로세스가 `userData/folders.json`에 `계정 ID/종류/기록 ID → 절대 경로`로 둔다. 서버로 보내지 않고 화면에도 경로를 주지 않는다. 화면이 받는 것은 폴더 이름과 파일 이름·크기·수정 시각뿐이다.
- 폴더를 고를 때 그 실제 경로(realpath)를 저장한다. 요청할 때의 실제 경로가 저장한 값과 다르면 거절하고 다시 연결하게 한다.
- 계정 구분은 화면 코드가 넘기는 계정 ID를 따른다. 같은 OS 사용자 안의 보안 경계가 아니다.
- 폴더는 주 프로세스가 연 폴더 고르기 창으로만 정한다. 화면이 경로를 넘기는 IPC는 만들지 않는다.
- 업무일지의 연결은 날짜별이다. 같은 날짜의 일지를 지우고 새로 써도 그 기기의 폴더 연결은 남는다.
- 다루는 파일은 연결 폴더 바로 아래의 일반 파일이다. 하위 폴더, `.`으로 시작하는 이름, 심볼릭 링크는 목록에 넣지 않는다. `.`으로 시작하는 이름은 읽기와 쓰기(`write`·`writeNew`) 모두 거절한다. 최대 200개를 이름순으로 보이고 넘으면 알린다.
- 읽기·쓰기 요청마다 (1) 보낸 화면이 앱 주소인지, (2) 파일 이름에 경로 구분자가 없는지, (3) 실제 경로(`realpath`)의 부모가 연결 폴더의 실제 경로와 같은지, (4) 일반 파일인지 확인한다. 새 파일(`writeNew`)은 (1)(2)와 폴더의 실제 경로를 확인하고, 이미 있으면 실패하는 방식(`wx`)으로 만든다. 확장자(`.txt`·`.md`)와 크기 한도는 주 프로세스가 검사한다.
- 이 기기에서 탈퇴를 신청하면 삭제 예정일(`closesAt`)을 `folders.json`에 적는다. 그 날짜가 지난 뒤 앱을 켜면 그 계정의 연결을 지운다. 취소하면 예정일을 지운다. 다른 기기에서 취소한 것은 이 기기가 탈퇴 상태를 다시 읽을 때 반영하고, 그 전에 날짜가 지나면 연결만 지워진다(파일은 남는다).
- 탈퇴를 신청하지 않은 다른 기기의 연결은 앱 데이터를 지울 때까지 남는다. 로그아웃은 연결을 남기고, 다른 계정에는 보이지 않는다.
- 폴더를 옮기거나 지웠거나 권한이 없으면 "폴더를 열 수 없어요"와 '다시 고르기'·'연결 끊기'를 보인다. 연결은 자동으로 지우지 않는다. 다른 기기, 웹, 휴대폰에는 폴더 영역이 없다.

**DEC-366 폴더에서 첨부와 txt·md 고치기**
- 첨부는 고른 파일의 **사본**을 `POST /api/attachments`로 올린다. 원본이 바뀌어도 사본은 그대로다.
- 크기 10MB(지금 한도), 기록 하나에 5개, 계정의 기록 첨부 합계 100MB(연결이 풀린 파일 포함), 보관 기간은 서버가 무기한으로 저장한다. `recordKind`가 있는데 0이 아닌 `retentionDays`가 오면 400이다(지금 기본값 30일이 적용되면 기록 첨부가 지워진다. 안 보내면 무기한). 올린 뒤의 보관 기간 변경(`PUT /{id}/retention`)에도 같은 규칙을 적용하고 '공유 첨부'에서는 그 조절을 숨긴다. DEC-310의 형식 검사(관리자 보안 설계)를 그대로 받는다.
- 첨부는 올린 사람만 본다. 일정·할 일을 다른 사람과 나눠도 첨부는 나누지 않는다.
- 웹·휴대폰에서도 목록·내려받기·삭제가 된다. 올리기는 데스크톱의 연결 폴더에서만 한다(이번 범위).
- 첨부는 파일 화면 '공유 첨부'(`/share/files`)에도 보이고 거기서 지우거나 보관 기간을 바꿀 수 있다.
- 기록을 지워도 파일은 지우지 않는다. 연결을 풀 때는 `record_id`만 비우고 `record_kind`는 남긴다(어디서 온 파일인지 남아 백업 제외와 합계가 유지된다).
- 할 일·일정은 휴지통에 있는 동안 연결을 두어 복원하면 다시 보이고, 완전히 지울 때(휴지통 전에는 삭제할 때) 푼다.
- 업무일지는 날짜가 ID라 **삭제하는 즉시** 푼다. 같은 날짜의 새 일지에 옛 첨부가 붙지 않는다. 휴지통에서 일지를 복원해도 첨부는 다시 잇지 않는다.
- 기록 첨부는 직접 백업에 넣지 않는다. 지금 직접 백업은 개인 파일 50개·합계 5MiB를 넘으면 만들지 않으므로(`J/operations/BackupService.java:52-53`), 넣으면 첨부를 쓰는 사용자의 백업이 막힌다. 백업 화면의 제외 안내에 '기록 첨부'를 더한다.
- 고치기는 `.txt`·`.md`, 1MB 이하, UTF-8만이다. UTF-8이 아니면 고치지 않고 알린다. BOM과 줄 끝(CRLF/LF)은 원본대로 둔다. 로컬 파일만 고치며 첨부 사본은 바꾸지 않는다.
- 저장할 때 읽은 때의 내용 해시와 다르면 덮어쓰지 않고 '다시 읽기'·'다른 이름으로 저장'을 준다. '다른 이름'은 같은 폴더에 `이름 (2).확장자`처럼 없는 이름을 쓴다.
- 쓰기는 같은 폴더에 무작위 이름의 임시 파일을 `wx`(이미 있으면 실패)로 만들어 쓴 뒤 `rename`한다. 원본의 권한을 유지한다. 실패하면 원본이 남고 입력은 창에 남는다.
- 저장하지 않은 입력이 있으면 창 닫기·화면 이동·앱 끄기 전에 묻는다. 로그인이 만료되면 보관·복원 사용자 결정을 따른다.

**DEC-367 자동 업데이트(조건 필요)**
- `DESKTOP_UPDATE_URL`(https만)과 서명 설정이 있는 빌드에서만 켠다. 없으면 `app-update.yml`이 포장되지 않고, 앱은 확인 요청도 화면도 만들지 않는다.
- 대상은 macOS(Developer ID 서명·공증, dmg에 더해 zip)와 Windows(코드 서명한 NSIS)다. 서명 없는 빌드에서는 켜지 않는다.
- 업데이트 빌드(`electron-builder.update.cjs`)는 `forceCodeSigning: true`로 서명을 강제하고, mac의 임시 서명(`identity: '-'`, `hardenedRuntime: false`)을 덮어쓴다.
- 다음이면 빌드를 중단한다: 서명 실패, 공증 실패, 임시 서명(ad-hoc) 결과, Windows의 `app-update.yml`에 `publisherName`이 없음.
- 앱을 켤 때 한 번 확인하고 뒤에서 받는다. 받으면 "새 버전을 받았어요. 앱을 끄면 설치해요." 창을 한 번 띄운다. 스스로 다시 시작하지 않는다(`autoInstallOnAppQuit`). 확인·받기 실패는 로그만 남기고 다음 실행에 다시 한다.
- `electron-updater`(MIT, 넣을 때 버전의 라이선스를 다시 확인하고 고지에 더함)를 새로 쓴다. 포장이 `node_modules`를 빼므로 esbuild로 `electron/updater.bundle.cjs` 한 파일로 묶는다. esbuild는 직접 개발 의존성으로 적는다.
- 배포할 때마다 `frontend/package.json`의 버전(지금 0.1.0)을 올린다. 낮은 버전으로 내리지 않는다.

**DEC-368 일본어·중국어 화면**
- 언어 값은 `ja`(`ja-JP`)와 `zh-CN`(간체)이다. 번체는 넣지 않는다.
- `dictionary.ja.mjs`·`dictionary.zh-CN.mjs`는 영어 사전과 같은 내보내기·같은 키를 갖는다. `messages.mjs`·`careerMessages.mjs`의 `en` 짝도 언어별 파일에 둔다. 고른 언어의 사전만 동적 `import`로 읽고, 읽기 전이나 실패하면 영어, 영어도 없으면 한국어다.
- `=== 'en'` 분기는 "언어별 사전 찾기"로 바꾼다. `ko`가 아니면 영어를 고르는 곳은 고치지 않아도 되는지 시험으로 확인한다. `documentLang`은 옮긴 경로에서 고른 언어를, 나머지에서 `ko`를 돌려준다.
- 복수형 처리(`UNITS_EN_ONE`)는 영어에만 쓴다. 날짜·숫자는 `Intl`, 통화는 지금처럼 KRW다.
- 약관·처리방침은 영어본을 보이고 "이 문서는 한국어·영어만 있어요"를 그 언어로 적는다. 정본 표기는 지금과 같다.
- 글꼴: `:lang(ja)`·`:lang(zh-CN)`에서만 `--font-sans`를 시스템 글꼴(Hiragino Sans, Yu Gothic UI, Noto Sans CJK JP / PingFang SC, Microsoft YaHei, Noto Sans CJK SC) 우선으로 바꾼다. 글꼴 파일은 더하지 않는다.
- 번역 초안은 구현 때 만들고, **검수를 마친 언어만** `LOCALES`에 넣는다. 사전 시험은 빠진 키, 빈 값, 자리표시(`{n}` 등) 불일치를 실패로 본다.

## 6. 화면

`design-system`의 `TbButton`·`TbModal`·`tbConfirm`을 쓰고 새 색·반경을 만들지 않는다.

### 6-1. 기록의 '파일' 영역(`RecordFiles.vue`)
할 일 상세(`/tasks/:id`), 일정 수정 창, 업무일지 화면에 같은 컴포넌트를 둔다. 순서는 첨부 목록, 데스크톱이면 '연결한 폴더'다. 메모에는 두지 않는다.

| 상태 | 표시 |
|---|---|
| 저장 전 새 기록 | "저장한 뒤에 파일을 붙일 수 있어요" |
| 로그인 전 | 영역을 숨긴다 |
| 로딩 | 영역 안에 불러오는 중 표시. 기록 편집은 막지 않는다 |
| 빈 목록 | 첨부가 없고 데스크톱이 아니면 영역을 숨긴다. 데스크톱은 '폴더 연결' 단추만 보인다 |
| 오류 | 이유와 '다시 시도'. 올리기 실패는 그 파일 줄에 남긴다 |
| 5개 참 | '첨부' 단추를 끄고 이유를 적는다 |

- 키보드: 파일 줄의 단추는 Tab 순서대로, 이름에 파일 이름을 넣는다(`aria-label`). 고치기 창은 초점을 가두고 Esc는 저장 전이면 확인을 거친다. `Cmd/Ctrl+S`는 저장이다. 저장·올리기 결과는 `role="status"`로 알린다.
- 390·320px: 파일 줄은 이름(줄바꿈) 아래에 단추를 둔다. 가로 스크롤이 없어야 한다. 데스크톱 앱 최소 폭은 1024px라 폴더 영역은 넓은 화면에서만 확인한다.
- 환경설정 언어 목록은 `日本語`, `简体中文`을 더한다. 고른 직후 사전을 읽는 동안 영어가 보일 수 있다.
- 링크 거절 안내는 지금 화면 위의 알림 한 줄이며 옮기지 않는다.

### 6-2. 문구

| 한국어 | English |
|---|---|
| 앱에서 열 수 없는 링크예요 | This link can't be opened in the app |
| 파일 | Files |
| 폴더 연결 / 연결 끊기 / 다시 고르기 | Connect folder / Disconnect / Choose again |
| 첨부 | Attach |
| 고치기 | Edit |
| 올린 사본이에요. 원본을 고쳐도 바뀌지 않아요 | This is an uploaded copy. Editing the original won't change it |
| 저장한 뒤에 파일을 붙일 수 있어요 | Save first to attach files |
| 폴더를 열 수 없어요 | Can't open the folder |
| UTF-8이 아닌 파일이라 여기서 고칠 수 없어요 | This file isn't UTF-8, so it can't be edited here |
| 파일이 다른 곳에서 바뀌었어요 | The file changed elsewhere |
| 다시 읽기 / 다른 이름으로 저장 | Reload / Save as a new file |
| 첨부한 파일은 '공유 첨부'에 남아요 | Attached files stay in Shared files |
| 새 버전을 받았어요. 앱을 끄면 설치해요. | A new version is ready. It installs when you quit. |

## 7. API

| 요청 | 동작 | 오류 |
|---|---|---|
| `POST /api/attachments?recordKind=&recordId=` | 두 값은 함께 있거나 함께 없다. 종류는 `TASK`·`EVENT`·`WORK_LOG`, ID는 `[A-Za-z0-9-]{1,64}`. `groupId`와 함께 쓰지 않는다. 보관은 무기한이며 0이 아닌 `retentionDays`는 거절한다. **본인이 가진 기록**이 있어야 한다(공유받은 일정·할 일에는 못 붙인다). 기록당 5개, 계정 합계 100MB | 400 `VALIDATION_FAILED`, 기록 없음·남의 기록 404 |
| `GET /api/attachments?recordKind=&recordId=` | **본인** 파일만 | 400 |
| 내려받기·삭제 | 지금 API 그대로 | 지금과 같다 |
| `PUT /api/attachments/{id}/retention` | 기록 첨부는 0만 받는다 | 400 `VALIDATION_FAILED` |
| `PUT /api/settings/general` | `locale`에 `ja`·`zh-CN` 허용 | 400, 안내 문구에 네 값 |

데스크톱 IPC(`window.timeflowDesktop.folders`): `pick(key)`, `unlink(key)`, `list(key)`, `readBytes(key, name)`(첨부용, 모든 형식, 10MB까지, 바이트), `readText(key, name)`(고치기용, `.txt`·`.md`, 1MB까지, `{ text, hash }`), `write(key, name, text, baseHash)`, `writeNew(key, name, text)`, `scheduleForget(userId, closesAt 또는 null)`. BOM과 줄 끝은 주 프로세스가 원본을 보고 맞춘다. `key`는 `{ userId, kind, recordId }`다. 응답에는 절대 경로를 넣지 않고 오류 문구에도 넣지 않는다.

`docs/api/` 명세와 `frontend/scripts/frontend-api-contract.mjs`를 함께 고친다.

## 8. 저장

- V35: `feature_file`에 `record_kind VARCHAR(16) NULL`, `record_id VARCHAR(64) NULL`, 색인 `(owner_id, record_kind, record_id)`. 기존 행은 NULL로 남는다. `docs/database/current-database.md`를 갱신한다.
- 계정 삭제: `feature_file` 삭제에 포함된다.
- 내려받기·백업: 기록 첨부(`record_kind`가 있는 파일)는 직접 백업에서 뺀다. 파일은 기록이나 '공유 첨부'에서 하나씩 내려받는다. 백업의 제외 항목 문구가 바뀌므로 복원은 예전 문구도 계속 받는다.
- 화면: 합계가 차면 "첨부는 계정당 100MB까지예요. '공유 첨부'에서 지운 뒤 다시 시도해 주세요"(Attachments are limited to 100MB per account. Delete some in Shared files and try again).
- 휴지통: 파일은 휴지통 대상이 아니다(사진·휴지통 설계와 같다). 연결 처리는 DEC-366.
- 기기에만 두는 것: `userData/folders.json`. 백업·동기화 대상이 아니다. 파일이 깨졌으면 빈 목록으로 읽고 원본은 `.bak`으로 남긴다.

## 9. 고칠 파일·시험·수용 기준·배포

PR은 넷으로 나눈다. 서로 기다리지 않는다.

| PR | 고칠 파일 |
|---|---|
| A 딥링크 | 새 `FE/shell/deepLink.mjs`, `FE/main.js`, iOS `AppDelegate.swift`·`Info.plist`·entitlements·xcconfig, `AndroidManifest.xml`·`app/build.gradle`, 새 `frontend/scripts/app-links.mjs`, `frontend/package.json`, `infra/deploy/nginx.conf`(80·81 두 server 블록을 함께), `MOBILE_DEVELOPMENT.md`, `BUILD_GUIDE.md`, `.env.example` |
| B 파일 | V35, `AttachmentController.java`, `BackupService.java`(기록 첨부 제외), 할 일·일정·업무일지 삭제 서비스(연결 비우기), 새 `frontend/electron/folders.cjs`, `main.cjs`, `preload.cjs`, 새 `FE/components/RecordFiles.vue`, `attachmentClient.mjs`, `FE/features/account/withdrawal.mjs`(예정일 전달), 공유 첨부 화면(보관 기간 조절 숨김), `TaskDetailView.vue`·`EventListView.vue`·`WorkLogView.vue` |
| C 업데이트 | `electron-builder.yml`(`publish: null`), 새 `frontend/electron-builder.update.cjs`(yml을 `extends`하고 값이 있을 때만 `publish`·서명, `desktop:build`가 고름), `tests/desktop-app.test.mjs`·`app-display-name.test.mjs`, `main.cjs`, `package.json`, 라이선스 고지, `BUILD_GUIDE.md`, `RELEASE_GUIDE.md` |
| D 언어 | `locale.mjs`·`translate.mjs`·`translatedRoutes.mjs`, 새 사전 파일, `store/locale.js`, 3절의 분기(화면 3곳과 `SearchPanel.vue`), `electron/main.cjs`, `design-system/tokens.css`, `SettingsService.java`, `DESIGN.md` |

### 시험
- A: 허용·거절 표(다른 스킴·호스트, `..`, 인코딩, 긴 ID, `?new=`는 버려짐, `/auth/*`, `/p/*`), 허용 경로가 모두 라우터의 실제 화면인지, 로그인 전 `redirect`, AASA·assetlinks 생성(값 있음·없음), Android 매니페스트와 목록 대조, `nginx-config.test.mjs`.
- B: `folders.cjs`를 임시 폴더로(경로 구분자, 링크, 하위 폴더, 옮긴 폴더, 해시 충돌, BOM·CRLF, 비 UTF-8, 쓰기 실패 시 원본 유지, 다른 계정, `.` 이름 거절, 바뀐 실제 경로 거절, 지난 삭제 예정일의 연결 지우기와 취소), 업데이트 설정은 서명 강제·`publisherName` 검사, 서버는 본인만·남의 기록 404·5개·100MB·값 짝·0이 아닌 보관 기간 400(올리기·변경)·삭제 뒤 연결 해제·기록 첨부가 있어도 백업 성공.
- C: 값이 없는 빌드에 `app-update.yml`이 없고 확인 요청이 없는지. 있는 빌드는 낮은 버전에서 높은 버전으로 올리는 실제 실행.
- D: 사전 완전성, 분기 시험, 언어별 날짜 형식, 320·390px에서 넘침.

### 수용 기준
1. 꺼진 앱과 켜진 앱에서 `timeflow://app/tasks/<id>`가 그 할 일을 연다. 로그인 전이면 로그인 뒤에 연다. iOS·Android를 따로 기록한다.
2. 도메인을 넣은 빌드에서 허용 경로의 https 링크가 앱으로 열리고, `/legal` 링크는 브라우저에서 열린다. 도메인·키가 없으면 NOT_RUN으로 적는다.
3. 데스크톱에서 폴더를 연결하고 첨부한 파일이 웹에서 내려받아진다. 화면·서버 요청 어디에도 폴더의 절대 경로가 없다.
4. 밖에서 바뀐 txt를 저장해도 덮어쓰지 않는다.
5. 업데이트 값이 없는 빌드는 지금과 같게 동작한다.
6. 일본어·중국어를 고르면 영어가 있던 화면에 그 언어가 나오고 새로고침 뒤에도 남는다.

### 배포와 되돌리기
- 순서: 서버(V35, `LOCALES`)를 먼저, 화면·앱을 뒤에 낸다. V35의 열은 되돌릴 때 남겨 둔다.
- 언어를 되돌릴 때는 화면의 `LOCALES`만 뺀다. 서버의 허용 값은 남긴다. 이미 `ja`를 저장한 계정은 한국어로 보이고 설정 저장이 막히지 않는다.
- 딥링크를 끄려면 `.well-known` 파일을 빼고 앱을 다시 낸다. OS가 AASA를 캐시해 바로 사라지지 않을 수 있다.
- 업데이트 문제는 더 높은 버전을 다시 올려 고친다. 배포처에서 파일을 내리면 새 확인이 멈춘다.

## 10. 남은 확인

### 사용자 준비물
| 준비물 | 쓰는 곳 |
|---|---|
| 배포 도메인과 HTTPS 서버 | Universal/App Link(`APP_LINK_HOST`, `VITE_PUBLIC_WEB_URL`) |
| Apple Developer 유료 계정, Team ID | associated domains, Developer ID 서명·공증 |
| Android 릴리스 서명 키의 SHA-256(Play 앱 서명을 쓰면 그 지문도) | `assetlinks.json` |
| Windows 코드 서명 인증서 | Windows 자동 업데이트 |
| 업데이트 파일을 둘 HTTPS 저장소 | `DESKTOP_UPDATE_URL` |
| 일본어·중국어 검수자 | 언어 공개 |

인증서·키·토큰은 문서와 저장소에 적지 않는다.

### 사용자만 정할 수 있는 것
- 검수자 없이 초안 번역을 "시험판" 표시로 먼저 낼지(지금 설계는 내지 않음).
- 위 준비물을 언제 갖출지. 갖추기 전에는 해당 항목이 NOT_RUN이다.

### 구현 때 확인
- `electron-builder`의 `extends`로 로컬 yml을 잇는 방식과, `publish: null`이면 CI 토큰이 있어도 배포 설정이 생기지 않는지(확인 안 함).
- Capacitor App 플러그인이 꺼진 상태의 링크를 `getLaunchUrl`·`appUrlOpen`으로 주는 방식(설계 때 `node_modules` 없이 확인 안 함).
- `electron-updater`와 `electron-builder` 26의 macOS·Windows 요구 조건(확인 안 함).
- 반복 일정의 회차를 나누는 수정에서 일정 ID가 바뀌는지. 바뀌면 첨부는 원래 ID에 남는다.
- 2단계 인증 설계의 코드 입력 단계 뒤에도 `redirect`가 유지되는지.
- macOS의 문서·다운로드 폴더를 연결할 때의 OS 권한 창, Windows 실제 실행.
- 로그인 만료 보관·복원의 구현이 고치기 창의 입력도 담는지.

### 앞 설계에서 고칠 문장
- [사진·휴지통 설계](2026-12-29-photo-trash-design.md): 업무·경력을 포함한 완전 삭제·비우기·만료에 "`TASK`·`EVENT`에 붙은 `feature_file`의 `record_id`를 비운다. `WORK_LOG`는 삭제해 휴지통으로 옮길 때 비운다"를 더한다. DEC-329의 업무일지 복원 규칙에는 "첨부는 다시 잇지 않는다"를 더한다. 대상 삭제 창에는 "첨부한 파일은 '공유 첨부'에 남아요"를 더한다.
- `DESIGN.md` D5: "글꼴은 Pretendard 하나" 뒤에 "`ja`·`zh-CN` 화면은 해당 언어의 시스템 글꼴을 먼저 쓴다"를 더한다(구현 PR에서).
