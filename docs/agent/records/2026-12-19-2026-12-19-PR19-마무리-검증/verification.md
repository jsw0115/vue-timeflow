# 검증 기록

- 실행 일시/환경: 2026-12-19, macOS(Darwin), 브랜치 fix/ui-redesign-final-review(origin/main `57b6768`에서 분기). PR #19는 2026-12-18T16:51Z에 이미 병합됐고 `HEAD`와 `origin/main`의 트리는 같았다. 백엔드(:8080, chat-local)·Vite(:5173)·격리 DB(compose)는 이 작업에서 직접 띄웠고 끝나서 내렸다. 브라우저는 Playwright core 1.66 + 캐시된 chrome-headless-shell(1234), 로그인 계정은 `demo@timebar.local`.
- 재리뷰: `git diff 2fa7bcf..HEAD`(46개 파일, 커밋 10개)를 새 리뷰어(fable)가 읽기 전용으로 봤다. Critical 0, Important 1(강제 색 모드 사이드바 현재 위치가 포커스 링과 같은 2px Highlight 윤곽). 코드로 직접 확인한 뒤 수정했다(커밋 `2ed612e`). 리뷰어가 보고한 테스트 품질·문서 지적은 Critical·Important가 아니라 고치지 않았다.

## verify.sh 전체

`bash .claude/skills/timeflow-dev-cycle/scripts/verify.sh` (수정 커밋 뒤, 종료 코드 1)

| 항목 | 종료 코드 | 결과 | 상태 |
|---|---|---|---|
| backend `./gradlew test --rerun-tasks` | 1 | 499개 중 1건 실패: `TimerRecordingTest.serverInstantsAreMillisecondsSoTargetEndIsExact`(일시정지 구간 순서 검증 예외) | FAIL(간헐). 같은 명령을 다시 3번 돌려 2번 통과·1번 실패. 그 테스트만 4번 돌리면 모두 통과 |
| frontend `node --test --test-concurrency=1 tests/*.test.mjs` | 0 | 949/949 통과(i18n-dictionary 실패 없음) | PASS |
| frontend `npm run build:web` | 0 | - | PASS |
| frontend `node scripts/frontend-api-contract.mjs --check` | 0 | - | PASS |
| `python3 scripts/docs/verify_documentation.py` | 0 | - | PASS |
| `python3 -B scripts/verify_agent_kit.py` | 0 | - | PASS |

- 백엔드 실패는 이번 diff와 무관하다(diff에 백엔드 파일 없음). 추정 원인: 테스트가 `pause`·`resume`을 연달아 불러 같은 밀리초에 끝나면 길이 0 구간이 되고 서버 검증(`RecordingTime.pauses`)에 걸린다. 원인 확정은 아니고 고치지 않았다 → REVIEW.

## 브라우저(격리 개발 DB, 스크립트 `redesign-check.mjs`는 저장소 밖에서 다시 만듦)

시험 데이터: 시연 계정에 알림·대화방이 없어 `T최종 확인` 계열을 만들었다(할 일 1건→알림 1건, 시험 계정 `tfinal-partner@timebar.local`, DM 방 1개와 메시지 5건 이상). 삭제 API가 없어 남아 있다.

| 시나리오 | 범위 | 결과 | 상태 |
|---|---|---|---|
| 어두운 테마 전 경로 | 정적 라우트 76개 × 폭 390·1440 | 152건 중 150 PASS, 2 FAIL: `/sitemap`이 `GET /api/admin/stats` 403(시연 계정은 관리자가 아님, 이번 diff 밖의 기존 동작) | REVIEW |
| 고대비 테마 | `/`·`/tasks`·`/settings/env`·`/settings/theme`·`/more` × 390·768·1440 | 15/15 PASS(상태 200, data-theme, 가로 넘침 없음, 콘솔·API 오류 없음, 글자 대비 4.5 미만 0건) | PASS |
| overlay | 1440·390 | 16/16 PASS(검색 열기·포커스 가둠·Esc 복귀, 알림 링크 이동 뒤 aria-hidden 해제, 입력칸에서 `n`, 떠 있는 채팅 버튼 0개) | PASS |
| chat-badge | 1440(전체), 390(유예 만료 제외) | 1440: 8/8 PASS. 390: 7 PASS, 유예 만료 단계는 NOT_RUN | PASS / NOT_RUN |
| 강제 색 모드 에뮬레이션 | 1440, 사이드바 | 현재 메뉴=왼쪽 막대(outline 없음), 포커스된 다른 메뉴=윤곽만 | PASS(에뮬레이션) |

- 첫 chat-badge 실행의 F(배지 증가) 실패는 상대 계정 토큰 만료(401)로 전송이 안 된 시험 오류였다. 새로 로그인하도록 고친 뒤 통과했다.
- 어두운 테마 실행 중 `/share@390`이 멈추고 `/settings/automation@390`에서 페이지가 충돌한 적이 있다(같은 페이지로 수십 번 이동한 긴 실행). 두 경로를 단독으로 2번씩 돌리면 통과했고, 8개 경로마다 브라우저 컨텍스트를 새로 만들자 재발하지 않았다. 앱 결함인지 확정하지 않았다 → REVIEW.
- 시연 계정의 계정 테마를 시험마다 바꿨고 끝나서 처음 값(`contrast`)으로 되돌렸다.
- 글자 대비 검사는 근사 계산이다(배경 이미지·그라디언트 위 글자와 비활성 요소는 제외). 낮은 대비 요소를 일부러 넣어 검사기가 잡는 것을 확인했다.

## 확인하지 못한 것

- NOT_RUN: iOS 14 실기기, VoiceOver·TalkBack, 해시 라우터 모드, 200% 확대, 관리자 계정 화면, 두 계정 사이 실제 전환, 실제 Windows 고대비, 밝은 테마 전 경로 재점검, 390폭 chat-badge 유예 만료 단계.
- 보안: N/A(보안 관련 변경 없음. 리뷰어는 `v-html`·토큰 저장·권한 변경이 diff에 없다고 보고했고 직접 전수 확인하지는 않았다).
- 웹 접근성: 강제 색 사이드바 수정만 에뮬레이션으로 확인(위 표). 나머지 KWCAG 항목은 NOT_RUN.
- DESIGN.md는 강제 색·고대비 관련 절만 확인했고 1096줄 전체를 읽지 않았다. 1051행의 서술은 수정 뒤에도 사실이다.
- 오탐 제외: 없음. 남은 위험: 간헐 실패 백엔드 테스트, `/sitemap` 403 콘솔 오류, 리뷰어가 짚은 문자열 일치형 테스트(today-view·touch-targets·forced-colors).
