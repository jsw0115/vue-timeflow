# 검증 기록
| 명령 | 결과 | 상태 |
|---|---|---|
| `node --test tests/app-display-name.test.mjs` (구현 전) | 5개 중 표시 이름 3개 실패, 앱 ID·Electron 2개 통과 | RED 확인 |
| 같은 명령 (구현 후) | 5/5 | PASS |
| `verify.sh` (backend 501, frontend 986/986, build, API 계약, 문서, 에이전트 키트) | 종료 0, 6/6 | PASS |
- NOT_RUN: iOS·Android 빌드, 실기기 홈 화면 이름, Electron 패키징.
- 확인 불가: 스토어 표기, 기존 설치본에서의 이름 반영.
