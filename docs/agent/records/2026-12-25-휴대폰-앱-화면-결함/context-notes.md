# 결정·근거·인수인계 메모

## 고치기 전 두 기기의 상태 (2026-12-25)

`f115f882`(앱 코드는 main `3ffeadce`와 같음)로 만든 debug 앱이다. Android는 에뮬레이터(Android 15, 360×780 CSS px), iOS는 시뮬레이터(iPhone 17, iOS 27.3, 402×874 CSS px)에서 봤다. 실제 기기는 NOT_RUN이다.

- `있음 / 없음 / 확인 못 함`은 결함이 있는지를 뜻한다. `해당 없음`은 그 기능이 없는 경우다.
- 사진은 저장소 밖 `~/Movies/timebar-diary/timebar-app-shell-20261225/before/`에 있다. `기존:`이 붙은 것은 `~/Movies/timebar-diary/timebar-android-defects-20261224/`의 사진이고 이번에 다시 찍지 않았다(목표 번호를 붙인 사본이 `before/`에도 있다). 고친 뒤의 사진은 `after/`에 있다.

| 목표 | 항목 | Android | iOS | 사진 |
| --- | --- | --- | --- | --- |
| 1 | `/auth/login`·`/settings/security`·`/p/abc`·`/records/daily` 전체 새로 고침 | 있음. 네 곳 모두 글자 0 | 있음. 네 곳 모두 글자 0 | `{android,ios}-g1-reload-*.png` |
| 1 | 웹 화면 프로세스가 끝난 뒤(메모리 부족 등) 다시 열기 | 확인 못 함 | 있음. 25초 뒤에도 글자 0 | `ios-g1-webcontent-killed.png` |
| 2 | 공유 프리뷰 `이미지 저장` | 있음. `이미지를 저장했어요.` | 있음. 같은 문구, 파일 없음 | 기존: `share-preview-save.png`, `ios-g2-image-notice.png` |
| 2 | 데이터 관리 `JSON 백업 다운로드` | 있음. `다운로드를 요청했습니다…` | 있음. 같은 문구, 파일 없음 | 기존: `backup-download.png`, `ios-g2-backup.png` |
| 2 | 공유 첨부 `받기` | 있음. `내려받았어요` | 있음. 같은 문구, 파일 없음 | 기존: `shared-file-download.png`, `ios-g2-shared.png` |
| 2 | 경력 `Word 내보내기` | 있음. `내보냈어요. 열람 기록에 남았습니다.` | 있음. 같은 문구, 파일 없음 | 기존: `career-word.png`, `ios-g2-word-notice.png` |
| 2 | 업무 히스토리 `Word로 내보내기` | 있음. 문서 목록에 기록만 늘고 파일 없음 | 있음. 같음 | `{android,ios}-g2-word-history.png` |
| 2 | 포트폴리오 첨부 `내려받기` | 있음. 아무 안내 없이 파일 없음 | 있음. 같음 | `{android,ios}-g2-attach.png` |
| 2 | 녹화본 내려받기(집중 모드, 같이 집중) | 해당 없음. 화면 공유는 `공유를 시작하지 못했어요.`, 캠은 `공유 권한이 거부됐어요.` | 해당 없음. 둘 다 `이 브라우저에서는 화면 공유를 지원하지 않아요.` | `{android,ios}-g2-recording-{screen,cam}.png` |
| 2 | 공개 포트폴리오 첨부, 관리자 감사 로그 CSV | 확인 못 함 | 확인 못 함 | 없음 |
| 3 | 경력 PDF | 있음. Chrome이 열리고 앱은 인쇄용 문서로 바뀜 | 있음(증상이 다름). 화면은 남지만 `팝업이 차단됐어요…`가 뜨고 저장할 길이 없음 | 기존: `career-pdf*.png`, `ios-g3-pdf-career.png` |
| 3 | 업무 히스토리 PDF | 있음. 경력과 같음(앱 화면이 사라짐) | 있음. 같은 안내가 열린 창 뒤에 떠서 보이지 않음 | `android-g3-pdf-history*.png`, `ios-g3-pdf-history.png` |
| 4 | 상세·열린 창에서 뒤로 가기가 앱을 닫음 | 있음 | 해당 없음(시스템 뒤로 가기가 없음) | 기존: `back-59.png`~`back-61.png` |
| 5 | 채팅 입력칸 | 있음. 입력칸과 보내기 단추를 모두 가림 | 있음. 입력칸이 반쯤 잘리고 보내기 단추가 안 보임(탭 줄이 자리를 차지) | `android-g5-kb-chat.png`, `ios-g5-kb-chat*.png` |
| 5 | 새 글 창의 취소·저장 단추 | 있음. 가려짐 | 없음. 키보드 위에 보임 | 기존: `kb-dialog.png`, `ios-g5-kb-money.png` |
| 5 | 머니로그 금액 칸 | 있음. 일부 가려짐 | 있음. 칸이 안 보이고 글자를 넣어도 안 보임 | `android-g5-kb-money.png`, `ios-g5-kb-money*.png` |
| 5 | 활동 기록 성과 칸 | 있음. 거의 가려짐 | 있음. 칸이 안 보이고 글자를 넣어도 안 보임 | `android-g5-kb-activity.png`, `ios-g5-kb-activity*.png` |
| 5 | 가입 비밀번호·확인 칸 | 있음. 가려짐(확인 칸은 찍지 않음) | 없음 | 기존: `kb-signup-password.png`, `ios-g5-kb-signup-*.png` |
| 5 | 로그인 비밀번호 칸 | 있음. 가려짐 | 없음 | `{android,ios}-g5-kb-login.png` |
| 6 | 위쪽 상태 표시줄과 본문 겹침 | 있음. `env(safe-area-inset-*)`가 0 | 없음(위 62px, 아래 34px). 로그인 화면은 아래 줄 참고 | `{android,ios}-g6-applight-syslight.png` |
| 6 | 아래 제스처 줄과 탭 이름 겹침 | 있음 | 없음 | 같음 |
| 6 | 로그인 화면 로고와 상태 표시줄 겹침 | 있음. 내리면 겹침 | 있음. 내리지 않아도 겹침 | `{android,ios}-g6-login-{top,scrolled}.png` |
| 6 | 표시줄 글자: 앱 라이트 + 시스템 라이트 | 있음. 흰 바탕에 흰 글자 | 없음 | `{android,ios}-g6-applight-syslight.png` |
| 6 | 표시줄 글자: 앱 라이트 + 시스템 다크 | 있음. 흰 바탕에 흰 글자 | 있음. 흰 글자이고 위쪽에 회색 그늘이 생김 | `{android,ios}-g6-applight-sysdark.png` |
| 6 | 표시줄 글자: 앱 다크 + 시스템 라이트·다크 | 없음(글자는 읽히지만 겹침은 있음) | 없음 | `{android,ios}-g6-appdark-*.png` |
| 6 | 가로에서 첫 아이콘과 표시줄 겹침 | 있음 | 없음 | 기존: `landscape-overlap.png`, `ios-g6-landscape-*.png` |
| 6 | 휴대폰이 가로로 돌아감(D14는 세로 고정) | 있음 | 있음 | 같음 |
| 7 | 가입 중 `약관 전문 보기(새 창)` | 있음. 가입 화면을 대신해 열리고 입력이 사라짐 | 있음(증상이 다름). 눌러도 아무 일이 없어 약관을 읽을 수 없음. 입력은 남음 | 기존: `signup-terms.png`, `ios-g7-terms-*.png` |
| 8 | 문서가 길어짐: 환경 설정 | 있음. 532px | 있음. 369px | `{android,ios}-g8-env-bottom.png` |
| 8 | 문서가 길어짐: 경력(프로젝트 6개) | 있음. 2694px | 있음. 2525px | `{android,ios}-g8-career-bottom.png` |
| 8 | 문서가 길어짐: 업무일지(항목 3개) | 있음. 1172px | 있음. 1081px | `{android,ios}-g8-worklog-bottom.png` |
| 8 | 문서가 길어짐: 약관 | 있음. 228px | 있음. 68px | `{android,ios}-g8-legal-bottom.png` |
| 8 | 가로로 밀림 | 있음. 일간 31px, 루틴·업무 위키·내 글·머니로그·캔버스·공유 첨부 12px, 일정·할 일·알림·메모 4px, 경력 1px | 없음. 같은 12곳 모두 0px | 기존: `overflow-daily.png`, 값은 `{android,ios}-overflow.txt` |
| 8 | 근무 기록 `처리할 것만` 테두리 | 있음 | 없음(402 폭에서는 한 줄이라 깨지지 않음) | `{android,ios}-g8-checkbox.png` |

알아둘 것:

- 경력과 업무일지의 높이는 기록이 많을수록 커진다. 기록이 없는 계정에서는 0이라 결함이 없는 것처럼 보인다.
- iOS의 `없음` 중 가로 밀림과 체크 테두리는 폭 402에서만 봤다. 더 좁은 iPhone(375)은 확인하지 않았다.
- 가로 밀림의 값은 기록에 따라 조금 다르다. 일정은 IMP-074에 12px로 적혀 있지만 이번에는 4px였다.
- 약관 화면은 앱 틀(탭 줄) 없이 열린다. 아래 탭이 없는 화면의 글 길이라 결함으로 보지 않기로 했다.
- iOS는 키보드가 뜨면 웹뷰가 이미 줄어든다(`innerHeight` 874→478). 남은 문제는 탭 줄과, 창 안에서 고른 칸이 보이는 자리로 옮겨지지 않는 것이다. Android는 줄지 않는다(780 그대로).
- iOS에서 파일이 없는 것은 앱 자료 폴더와 공유 폴더에서 누른 뒤 앱이 만든 png·json·doc·pdf가 0개인 것으로 확인했다.

## 확인한 방법

- iOS 시뮬레이터는 하드웨어 키보드가 연결된 것으로 여겨 화면 키보드를 숨긴다. 이 시뮬레이터에서만 `com.apple.keyboard.preferences`의 `AutomaticMinimizationEnabled`를 끄고 봤으며, 끝난 뒤 되돌렸다. 이것을 켠 채로 보면 키보드가 아무것도 가리지 않는 것처럼 보인다.
- iOS의 값은 시뮬레이터에 설치된 앱 사본의 `index.html`에만 측정용 스크립트를 넣어 읽었다. 저장소와 빌드 결과에는 넣지 않았고, 끝난 뒤 원래 앱을 다시 설치했다. 누르기는 Maestro의 실제 터치다.
- 시험 계정은 격리 개발 DB에만 있는 `example.com` 계정 둘이다. 하나에는 대화, 할 일, 경력 6개, 첨부가 있다. 시연 그룹 `아침 6시 기상 모임`에 참여했다가 나왔다.

## 빈 화면

- 원인: 빌드의 `base`가 `./`라 `/auth/login`을 새로 고치면 자산을 `/auth/assets/`에서 찾는다.
- 사용자가 그 상태에 이르는 길(IMP-074 (10)에서 확인하지 못한 것)을 iOS에서 찾았다. iOS가 메모리를 되찾으려고 웹 화면 프로세스를 끝내면 Capacitor가 지금 주소를 다시 읽는다(`WebViewDelegationHandler.swift`의 `webViewWebContentProcessDidTerminate`). 그때 하위 주소에 있었으면 빈 화면만 남는다.
- 고침: `vite.config.js`의 `base`를 `/`로, `desktop:build`는 `vite build --base=./`로. 데스크톱용 결과는 파일 전체가 전과 같다(`diff -r` 차이 0).
- 배포 이미지는 원래 비지 않았다. `.gitlab/ci/linux.yml`이 `VITE_ROUTER_MODE: history`와 `npm run build:web -- --base=/`로 만들고, `infra/deploy/nginx.conf`가 없는 주소에 `index.html`로 답한다. GitLab Pages는 `scripts/build-pages.mjs`가 자기 `--base`(기본 `./`)와 해시 주소를 써서 영향이 없다. 비던 것은 옵션 없는 `npm run build:web` 결과와 앱뿐이다.
- 고친 앱에서 iOS 웹 화면 프로세스를 처음 끝냈을 때 한 번, 4초 뒤에 비어 있었다. 그 뒤 18번(`ac4fe57e` 10번, `0cdaac89` 8번)은 0.5~2초에 스스로 돌아왔다. 처음 한 번의 까닭은 모른다(REVIEW).
- `/records/daily`는 라우터에 없는 주소다. 고친 뒤에는 `찾는 화면이 없어요.` 안내가 나온다.

## 고치면서 정한 것

- 사용자가 정한 것은 설계 12의 DEC-171~DEC-173이고, 구현하면서 정한 것도 같은 곳에 있다.
- Android는 공유와 인쇄의 결과를 알려 주지 않는다. 받는 앱이 파일을 끝까지 똑같이 읽는 것까지만 확인할 수 있었다.
- Android 14까지와 15부터는 키보드와 상태 표시줄의 처리가 다른 코드다. 그래서 두 버전을 따로 봤다.
- iOS의 공유 결과 판정과 PDF 여백은 27.3에서만 쟀다. 옛 iOS에서 한 번 봐야 한다.
- 앱을 다시 만들 때는 `VITE_API_BASE_URL`을 넣어야 로그인이 된다. release 확인용 빌드는 주소 없이 만들었다.

## 다음 작업

- 남은 것은 backlog IMP-075에 있다. (1)~(4)를 먼저 본다.
- 실제 기기와 서명한 release 앱은 확인하지 않았다.
