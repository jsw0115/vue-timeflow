# 검증 기록

- 실행 일시/환경: 2026-12-14, macOS(Darwin 27.2), Node v26.13.1(프로젝트 요구 >=22.12), JDK 17. 자동 시험은 H2, 브라우저는 격리 MySQL 8.4·Redis 7.4.

## 자동 검증

| 명령 | 종료 코드 | 결과 | 상태 |
| --- | --- | --- | --- |
| `./gradlew test --console=plain`(작업 2, `e6306b8`을 만드는 동안 5번. 최종 내용으로는 마지막 2번) | 0(3번)·1(2번) | 409개. 실패한 2번은 `TimerRecordingTest.serverInstantsAreMillisecondsSoTargetEndIsExact` 1개뿐. 백엔드는 그 뒤 바뀌지 않았고 작업 5에서는 다시 돌리지 않음 | REVIEW(기존 간헐 실패) |
| `node scripts/frontend-api-contract.mjs --check`·`node scripts/api-inventory.mjs --check`(`e6306b8`) | 0 | 342개 작업·경로 확인 | PASS |
| `node --test --test-concurrency=1 tests/*.test.mjs`(`b3b9b1e`의 내용) | 0 | 497개 통과 | PASS |
| `npm run build:web`(`b3b9b1e`의 내용) | 0 | 500 kB 초과 청크 경고만 | PASS |
| BUG-019 시험(수정 전) | 1 | `'이직용· 3개 …'` ≠ `'이직용 · 3개 …'` | 실패 확인 |
| `python3 scripts/docs/verify_documentation.py` | 0 | 문서 구조 | PASS |
| `python3 -B scripts/verify_agent_kit.py` | 0 | 지침 구조 | PASS |

## 브라우저(Playwright, headless Chromium, 로그인한 실제 앱)

시험 계정과 자료는 격리 개발 DB에만 만들었다. 실패 상황은 요청 가로채기로 만들었다. 화면 캡처는 저장소에 넣지 않았다. 자동 단언 169건: PASS 157, REVIEW 8, FAIL 4(FAIL 4건은 모두 아래 21번, 폭 4가지).

| # | 확인 | 관찰 | 상태 |
| --- | --- | --- | --- |
| 1 | 빈 상태(1440·390) | "아직 묶음이 없어요…" 문구, 고르기·내보낼 범위 상자 없음 | PASS |
| 2 | 키보드만으로 만들기·순서·수정·Esc·삭제(1440·390) | 옮긴 항목의 같은 버튼(끝이면 반대 버튼)에 포커스, 낭독 영역 문구, 새로고침 뒤 순서 유지, 삭제 뒤 제목 포커스. 삭제 확인 창은 자동 승인 | PASS |
| 3 | 목록 불러오기 실패·다시 시도 | 만들기 비활성, 고르기·범위 없음, "지운 항목" 없음, 다시 시도로 복구 | PASS |
| 4 | "다시 시도" 뒤 포커스 | `body` | REVIEW |
| 5 | RF1 항목 불러오기 실패·불러오는 중 | 항목 수·이름·"지운 항목" 없음, 만들기·수정 비활성, 고르기·범위 없음 | PASS |
| 6 | RF2 지운 항목·모두 지워진 묶음 | "지운 항목 1건", 편집 창 체크 0개·저장 비활성, 고르기는 안내 후 기존 체크 유지, 내보내기는 안내 후 다운로드·새 창·열람 기록 없음 | PASS |
| 7 | RF3 계정 전환(새로고침 없이 로그아웃→다른 계정) | 이전 묶음·범위·체크 없음, 새 계정 범위는 "전체 항목" | PASS |
| 8 | RF4 긴 이름·메모·제목(320·390·1440, 목록·편집·409·실패 줄) | 가로 넘침 0 | PASS |
| 9 | RF5 두 창 409(1440·390) | 입력 유지, 비교 화면, "내 내용으로 다시 저장"·"서버 내용 쓰기" | PASS |
| 10 | 저장 500·연결 끊김 | 문구, 입력 유지, "다시 시도"로 1건만 저장 | PASS |
| 11 | 삭제 실패·삭제 409 | 누른 줄 아래 문구, 묶음 남음 | PASS |
| 12 | 21번째 만들기 | "묶음은 20개까지 만들 수 있어요…", 충돌 문구 아님 | PASS |
| 13 | 저장 중 Esc → 탭 이동·화면 이동 | 요청 1건, 실패 줄과 "다시 열기", 입력 유지, 다시 저장 성공 | PASS |
| 14 | "묶음에서 고르기" | 체크를 묶음 항목으로 바꿈, 상자를 떠나면 "선택 안 함". 키보드는 글자 입력으로 고름 | PASS |
| 15 | 링크 만들기 → 공개 화면 | 묶음 순서, 응답 항목 키 title·kind·body·role·links, 묶음 이름·메모·근거 없음 | PASS |
| 16 | 비밀번호 링크 | 입력 전 항목 없음, 틀리면 안내, 맞으면 묶음 순서 | PASS |
| 17 | 묶음·전체 Word·PDF 문서 내용(1440·390) | 묶음 순서 2건/전체 3건, 제목·파일 이름 "{이름} 포트폴리오", 묶음 이름·메모 없음, 열람 기록에도 없음 | PASS |
| 18 | 워터마크 켬·끔, 회사명 가리기 | 켬이면 묶음 문서에 있음, 끄면 없음. 회사명 가리기는 경력 문서에 적용(포트폴리오 문서에는 회사명 칸이 없음) | PASS |
| 19 | 새 버튼·선택 상자·체크 줄의 누르는 높이 | 모두 44px 이상 | PASS |
| 20 | 다크 테마(390·1440) | 목록·편집 창을 눈으로 확인 | PASS |
| 21 | 편집 창의 닫기 ×·글 입력 높이 | ×는 40×40px, 글 입력은 1440에서 41px. 기존 항목 편집 창도 같은 값. 고치지 않음 | FAIL |
| 22 | 체크박스 크기 비교 | 편집 창 18×18px, 링크 패널 13×13px(기존), 보안 설정 17×17px | REVIEW |
| 23 | 긴 묶음 이름의 "내보낼 범위" 상자(1440) | 한 줄을 다 써 PDF·Word 버튼이 다음 줄로 감. 넘침은 없음 | REVIEW |
| 24 | 묶음 줄의 항목 수 앞 빈칸 | "이직용· 3개"(BUG-019) → 고친 뒤 "이직용 · 1개" | PASS(수정 후) |
| 25 | Windows 브라우저의 방향키 선택 | 실행하지 않음 | NOT_RUN |
| 26 | Safari·Firefox | 실행하지 않음 | NOT_RUN |
| 27 | 화면 낭독기 | 실행하지 않음 | NOT_RUN |
| 28 | 200% 확대 | 실행하지 않음 | NOT_RUN |
| 29 | 실기기 | 에뮬레이션만 | NOT_RUN |
| 30 | 인쇄 대화상자·실제 PDF 저장, MS Word에서 열기 | `window.print`를 막고 문서 내용만 확인 | NOT_RUN |
| 31 | 영어 화면 육안 | 사전 시험만 | NOT_RUN |
| 32 | 세피아·고대비·다른 색상 테마 | 실행하지 않음 | NOT_RUN |
| 33 | 768·1280 폭 | 실행하지 않음 | NOT_RUN |
| 34 | 삭제 확인 창의 키보드 조작 | 자동 승인 | NOT_RUN |

표 합계: PASS 20, FAIL 1, REVIEW 3, NOT_RUN 10.

## 보안

- 소유권: `PortfolioBundleTest.otherAccountCannotReadOrChange`, `FeatureHttpTest.portfolioBundlesArePrivate`(타 계정 GET·PUT·DELETE 404, 남의 항목 ID로 만들기 400).
- 입력 검사: `PortfolioBundleTest.keepsOrderAndDropsForeignMissingDuplicateItems`·`rejectsInvalidBundles`·`limitsTwentyBundlesPerAccount`·`staleVersionConflictsAndDeletedItemDropsOnSave`.
- 누출: 위 15~17번. SW 49·웹 28·OWASP의 나머지 항목은 이번에 점검하지 않았다(N/A 판정이 아니라 NOT_RUN).

## 남은 위험

- 공용 편집 창의 누르는 높이 미달(21번), 20개 상한의 동시 생성 초과, backlog IMP-031의 화면 후속, 백엔드 간헐 실패 1건, 운영 MySQL·배포 미확인.
