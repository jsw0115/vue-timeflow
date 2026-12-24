# 검증 기록

- 실행 일시/환경: 2026-12-24~25, macOS(Darwin 27.2), Android 15 에뮬레이터 `timebar-galaxy`(1080×2340, 480dpi, arm64, WebView 124, 제스처 탐색), OpenJDK 21(앱 빌드)·17(백엔드), 격리 개발 DB, `chat-local`. 기준 `ae356fbb`, 확인한 코드 `bb8e5e21`(전체 메뉴 시험은 `c4aa7b13`. 그 뒤에는 실행 스크립트와 그 시험만 바뀌었다).

## 자동

| 확인 | 명령 | 결과 |
| --- | --- | --- |
| 고치기 전 실패 | 새 시험(`WebConfigTest`, `android-app-run.test.mjs`)을 고치기 전 코드에서 실행 | 실패를 확인(구현 에이전트 보고) |
| 프런트 전체 | `node --test`(`--test-shard`로 여섯으로 나눔) | PASS, 1847/1847(실패 0, 건너뜀 0) |
| 웹 빌드 | `npm run build:web` | PASS, 종료 0 |
| 백엔드 전체 | `./gradlew test --rerun --console=plain`(세 프로세스로 나눔) | REVIEW, `bb8e5e21`에서 664/665. 실패 1은 `ChatConnectionTest.windowsClosedBehindALateProxyDoNotCountTowardTheLimit`(기대 200, 실제 429)로 main에서도 때때로 실패하는 시험이다(IMP-070). 이 브랜치는 채팅 코드를 바꾸지 않았고, 백엔드 파일이 같은 `c4aa7b13`에서는 665/665였다. 고침은 PR #60에 있다 |
| main과 합친 뒤 전체 | 위의 빌드·프런트·백엔드·문서 검사를 main(#60 포함)과 합친 `e8e184ee`에서 다시 실행(2026-12-25) | PASS. 빌드 0, 프런트 1937/1937, 백엔드 666개 실패 0, 문서·지침 0. Android 앱은 다시 실행하지 않음(NOT_RUN) |
| 문서·지침 | `verify_documentation.py`, `verify_agent_kit.py` | PASS, 둘 다 종료 0 |
| debug 빌드·설치·실행 | `VITE_API_BASE_URL=http://localhost:8080 npm run mobile:android` | PASS, 종료 0. 고친 스크립트로 2026-12-25에 다시 설치·실행했다 |
| release 빌드(서명 없음) | `./gradlew assembleRelease`(`feat/app-keep-login`과 합친 임시 사본) | PASS, 종료 0. 설치·실행은 하지 않음 |
| 평문 허용 범위 | debug·release의 병합 매니페스트 비교 | PASS. `networkSecurityConfig`는 debug에만 있고 `localhost`만 허용. release에는 평문 허용이 없음 |

## Android 앱

| 확인 | 결과 |
| --- | --- |
| 가입·로그인·메모 저장 | PASS. 서버 응답 201·200과 화면(영상 0:00, 3:01). 이때 서버는 `https://localhost`를 실행 인자로 허용했다 |
| 병합될 설정 파일만으로 로그인 | PASS. 실행 인자 없이 띄운 서버에 앱에서 가입 201, 로그인 200(2026-12-25, 코드 `bb8e5e21`) |
| 메뉴 59개(00~58, iOS 표와 같은 순서) | REVIEW. 통과 49, 확인 필요 10: 시연 화면 7(30·31·43·45·48·53·55), 적용하지 않고 살펴봄 1(47), 파일이 저장되지 않음 2(35·54) |
| 뒤로 가기: 상세 / 열린 창 / 첫 화면 | FAIL / FAIL / PASS. 상세와 창에서도 앱이 닫힘 |
| 화면 키보드 | FAIL. 채팅 입력칸, 창의 취소·저장 단추, 가입 비밀번호 칸을 가림 |
| 상태 표시줄·탐색 줄 | FAIL. 겹침 |
| 가로 넘침 | FAIL. 일정 12px, 일간 플래너 31px |
| 회전 | REVIEW. 전환과 로그인 유지는 정상, 가로에서 첫 아이콘이 상태 표시줄에 겹침 |
| PDF 내보내기 | FAIL. 앱 화면이 인쇄용 문서로 바뀜 |

FAIL은 요청에 따라 고치지 않고 backlog IMP-074에 등록했다. 결과표에서는 iOS 표와 맞추려고 "확인 필요"로 적었다.

- 녹화와 결과표(저장소 밖): `~/Movies/timebar-diary/timebar-android-final-20261224.mp4`(9분 4초), 같은 이름의 `.md`, 결함 사진 `timebar-android-defects-20261224/`(20장). 영상 8곳을 결과표의 시각과 견주어 맞는 것을 조정자가 확인했다.
- 조작: WebView DevTools로 화면을 읽고 `adb shell input`으로 눌렀다. 글자는 터치로 칸을 잡은 뒤 DevTools로 넣었고, 09번의 날짜만 값을 직접 넣었다.

## 웹·iOS

- 웹: 빌드와 자동 시험만 다시 했다. 결함 일부(PDF, 내려받기, 약관, 탭 줄)는 휴대폰 크기의 Chrome과 비교했다. 가로 넘침은 스크롤 막대의 조건이 달라 비교하지 않았다. 전체 메뉴는 NOT_RUN.
- iOS: 이번에 다시 하지 않았다(NOT_RUN). 앞선 결과는 07 RUN-334·335.

- 보안: 평문 HTTP와 새 허용 출처의 범위만 확인했다. 정식 SW 49·웹 28·OWASP 진단 NOT_RUN.
- 웹 접근성: 화면을 바꾸지 않아 진단하지 않음(NOT_RUN).
- NOT_RUN: 실제 기기, 서명한 release 앱, 화면 가장자리를 미는 뒤로 가기, 큰 글자, 화면 낭독, 관리자 화면, 업무 이력의 PDF, JSON 복원.
- 오탐 제외: 없음.
- 남은 위험: backlog IMP-074.
