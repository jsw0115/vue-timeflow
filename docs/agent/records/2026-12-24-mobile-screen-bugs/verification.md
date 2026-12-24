# 검증 기록

- 실행 일시/환경: 2026-12-24, macOS(Darwin 27.2), Xcode 27.3, iPhone 17 시뮬레이터(iOS 27.3), Chromium(Playwright), JDK 17, 격리 개발 DB(Docker MySQL 8.4·Redis 7.4), `chat-local`. 기준 `e4a4e032`, 확인한 코드 `48ed5818`.

| 확인 | 명령·방법 | 결과 |
| --- | --- | --- |
| 고치기 전 실패 | 새 시험 `ios-date-input`, `route-scroll-top`, `post-author`, `friend-sent-home-copy`를 고치기 전 코드에서 실행 | 모두 실패. `route-scroll-top`은 모듈이 없어 난 오류라, 브라우저에서 고치기 전 300→300, 고친 뒤 300→0으로 따로 확인 |
| 프런트 전체 | `node --test --test-concurrency=1`(`--test-shard`로 넷으로 나눔) | PASS, 1833/1833 |
| 웹 빌드 | `npm run build:web` | PASS, 종료 0 |
| 백엔드 전체 | `./gradlew test --rerun --console=plain` | PASS, 664/664(종료 0). IMP-070의 불안정 시험은 이번 실행에서 나타나지 않음 |
| 문서·지침 | `verify_documentation.py`, `verify_agent_kit.py` | PASS, 종료 0 |
| (a) 앱 | `VITE_API_BASE_URL=http://localhost:8080 npm run mobile:ios -- <UDID>` 뒤 Maestro 2.14.0 | PASS. 할 일 마감일·마감 시각이 다른 칸과 같은 폭, 업무일지 출근·퇴근이 겹치지 않음, 모집 마감이 화면 안. 신고에는 없던 새 일정 창에서도 같은 겹침을 재현해 함께 고침. `.input-field` 밖의 칸도 봄: 알림 방해 금지·다이어리 작성·기록 월(값 있음), 반복 마지막 날짜(빈 칸, 높이 그대로). 모집 마감은 빈 칸만 봄 |
| (b) 앱 | 더보기를 내린 뒤 내 글 → 태그 모아보기 → 오늘 | PASS. 세 화면 모두 맨 위에서 열림(고치기 전에는 내려간 채 열림) |
| (c) 앱 | 시험 계정으로 로그인 | PASS. 작성자가 계정 닉네임, 예시 글·예시 태그 없음 |
| 브라우저 390·1280 | 저장소 밖 임시 스크립트, 폭마다 새 계정 3개 | PASS, 42/42. 고치기 전에는 b·c·d·e 항목이 실패 |
| (a) 데스크톱 모양 | 390·1280 Chromium에서 `appearance`·`min-width` 계산값 | PASS. `auto`·`0px`로 규칙이 적용되지 않음 |
| (c) 로그인 전 시연 | 내 글, 캘린더 2026-08-24 | PASS. 김지수와 예시 글이 그대로 |
| (d) 포커스 | 요청 직후 `document.activeElement`가 대화상자 안인지 | PASS |

- 보안: 인증·권한·API는 바꾸지 않았다. 정식 SW 49·웹 28·OWASP 진단 NOT_RUN.
- 웹 접근성: "요청 보냄"의 `aria-disabled`와 포커스만 확인. 정식 KWCAG 진단 NOT_RUN.
- NOT_RUN: 실기기, iOS 14·15, 320px 폭의 업무일지, macOS Safari, Android.
- 오탐 제외: 없음.
- 남은 위험: backlog IMP-071.
