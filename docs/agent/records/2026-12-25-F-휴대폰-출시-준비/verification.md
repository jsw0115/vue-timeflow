# 검증 기록

- 실행 일시/환경: 2026-12-25, macOS(Darwin 27.2.0), Node v26.13.1.
- 명령/버전/종료코드:
  - `node --test tests/ios-app-run.test.mjs` 수정 전 3 PASS·1 FAIL(매니페스트 없음, ENOENT), 수정 후 4/4.
  - `node --test tests/android-app-run.test.mjs` 수정 전 16 PASS·1 FAIL(`adb devices` 11회, 기대 1회), 수정 후 17/17.
  - 변형 확인: serial 갈래를 항상 참으로 바꾸면 serial 대기 시험 FAIL(1 !== 2), 새 서버 대기를 빼면 새 서버 시험 FAIL. 원래대로 되돌림.
  - `node --test` 네이티브 관련 9파일: 119/119.
  - `plutil -lint PrivacyInfo.xcprivacy project.pbxproj`: 둘 다 OK, 종료 0.
  - `python3 -B scripts/verify_agent_kit.py` 종료 0, `python3 -B scripts/docs/verify_documentation.py` errors 0·종료 0, `git diff --check` 종료 0.
- 실제 테스트 결과: 위 자동 시험 PASS. 빌드한 `.app`의 매니페스트, 실제 에뮬레이터·실제 adb 새 서버, App Store 제출 검사는 NOT_RUN. 프런트 전체 시험·웹 빌드는 NOT_RUN(메인 담당, `src/` 변경 없음).
- 보안: N/A.
- 웹 접근성: N/A.
- 오탐 제외: 없음.
- 남은 위험과 승인 필요: 수집 자료·추적 신고는 사용자 결정. 다른 프로그램이 방금 띄운 adb 서버에서는 에뮬레이터가 아직 안 보이면 바로 끝날 수 있다(스크립트의 `shortcut:` 주석).
