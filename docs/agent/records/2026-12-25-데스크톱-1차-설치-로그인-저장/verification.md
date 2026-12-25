# 검증 기록

- 실행 일시/환경: 2026-12-25, macOS(arm64), Electron 41.10.7, electron-builder 26.15.3, Vite 6.
- 앱 첫 화면(고치기 전): FAIL. 메인이 `vite build --base=./` 뒤 `loadFile`로 열어 "찾을 수 없음"을 봤다. 포장본, 서버 연결, `main.cjs`, preload는 NOT_RUN.
- 설계의 빌드 방식: PASS. 저장소 밖 임시 스크립트로 `desktop` 모드를 빌드해 서버 주소 기본값, CSP 메타 태그, `/assets/` 주소가 들어간 것을 봤다. 앱에서 열어 보지는 않았다.
- `dist` 밖 경로: Node의 `URL`이 `%2e%2e%2f`를 정리하지 않고, 디코딩하면 `../../`가 되는 것을 봤다. 설계는 디코딩한 뒤 검사한다.
- 새 창·자식 창 닫기·앱 이름: 설치된 Electron의 내장 코드와 형식 선언을 읽었다. 앱에서는 NOT_RUN.
- 설계 6절의 확인 10가지: NOT_RUN(구현 전).
- 보안·접근성 점검: NOT_RUN(코드 변경 없음).
- 남은 위험과 승인 필요: 설계 8절의 물음 3개, 9절의 한계.

## 작업 1 (2026-12-25, macOS arm64, Node 26.13.1, Electron 41.10.7, electron-builder 26.15.3)

| 확인 | 명령·방법 | 결과 |
| --- | --- | --- |
| 구현 전 실패 | `node --test tests/desktop-app.test.mjs tests/web-build-base.test.mjs tests/app-display-name.test.mjs`, `./gradlew test --tests kr.timebar.diary.config.WebConfigTest` | 프런트 16건 중 10건 실패, 백엔드 새 2건 실패 |
| 프런트 관련 시험 | `node --test --test-concurrency=1` desktop-app·web-build-base·app-display-name·canvas-account·native-icons·pages-deployment | PASS 72/72 |
| 백엔드 CORS | `./gradlew test --tests kr.timebar.diary.config.WebConfigTest` | PASS 5/5 |
| 경로 검사 제거 실험 | main.cjs에서 `path.relative` 조건을 지우고 desktop-app 시험 | 경로 시험 2건 실패(원복) |
| 포장 | `npx vite build --mode desktop` 뒤 `CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder --dir` | PASS |
| 산출물 | `asar list`·`extract`, `PlistBuddy`, `codesign -dv`·`--verify --deep --strict` | PASS: `node_modules` 0건, 이름 Timebar Diary, ID `kr.timeflow.desktop`, `Signature=adhoc`, CSP·`http://localhost:8080` 포함 |
| SC-03 경로 조작 | dist 밖 상위 경로·절대 경로·백슬래시·드라이브·UNC(`path.win32` 포함) | PASS(시험). 심볼릭 링크는 빌드 산출물에 없어 N/A |
| SC-22·SN 평문 전송 | `localhost` 밖의 `http` 주소 빌드 거절, CSP `connect-src` | PASS(시험) |
| 지침·문서 구조 | `python3 -B scripts/verify_agent_kit.py`, `python3 -B scripts/docs/verify_documentation.py` | PASS(종료 코드 0, 오류 0) |
| 앱 실행(설계 6절) | - | NOT_RUN |
| Windows·Linux 포장과 실행 | - | NOT_RUN |
| dmg 만들기(`npm run desktop:build` 전체) | - | NOT_RUN |
| 전체 시험 | - | NOT_RUN(메인) |
| 접근성 | 화면 변경 없음 | N/A |

## 작업 1 검토 1회차 (2026-12-25)

| 확인 | 명령·방법 | 결과 |
| --- | --- | --- |
| 예시 `.env`의 허용 출처 | `./gradlew test --rerun --tests kr.timebar.diary.config.WebConfigTest` | 고치기 전 새 시험 1건 실패, 고친 뒤 PASS 6/6 |
| 설치 파일 폴더 무시 | `git check-ignore -v frontend/release/...` | PASS(`.gitignore:98`) |

## 작업 2 (2026-12-25, macOS arm64, Node 26.13.1, Electron 41.10.7)

| 확인 | 명령·방법 | 결과 |
| --- | --- | --- |
| 구현 전 실패 | `node --test --test-concurrency=1` desktop-app·canvas-account·back-button | 85건 중 11건 실패(시험 추가 전 기준선 75/75) |
| 창 규칙·약관 | 같은 명령 | PASS 85/85. 마지막에 주석 한 줄을 지운 뒤 desktop-app PASS 15/15 |
| 관련 시험 | app-display-name·web-build-base·session-app·session-shared-tokens·session-order·session-logout-broadcast·i18n-dictionary·browser-check-fixes·native-shell·pages-deployment | PASS 122/122 |
| 문법·웹 빌드 | `node --check` main.cjs·preload.cjs, `npx vite build --outDir <임시 폴더>` | PASS(`frontend/dist`는 건드리지 않음) |
| SEC-1.7 밖으로 가는 이동 | 창 이동은 앱 주소만, 새 창은 관리자·인쇄만, 기본 브라우저는 `http(s)`만 | PASS(시험). 앱 실행 확인 NOT_RUN |
| 앱 실행, 다시 포장 | - | NOT_RUN(`release/`의 앱은 작업 1의 것) |
| Windows·Linux | - | NOT_RUN |
| 접근성 | 데스크톱 가입 화면은 앱과 같은 단추·창을 쓴다 | 키보드·화면 낭독 NOT_RUN |
| 전체 시험 | - | NOT_RUN(메인) |
