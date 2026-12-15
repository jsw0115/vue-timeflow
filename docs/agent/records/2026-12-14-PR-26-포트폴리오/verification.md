# 검증 기록

- 실행 일시/환경: 2026-12-14, macOS(Darwin 27.2), Node v26.13.1(프로젝트 요구 >=22.12), JDK 17. 자동 시험은 H2, 브라우저는 격리 MySQL 8.4·Redis 7.4.

## 자동 검증

| 명령 | 종료 코드 | 결과 | 상태 |
| --- | --- | --- | --- |
| `./gradlew test --console=plain`(작업 2, `e6306b8`을 만드는 동안 5번. 최종 내용으로는 마지막 2번) | 0(3번)·1(2번) | 409개. 실패한 2번은 `TimerRecordingTest.serverInstantsAreMillisecondsSoTargetEndIsExact` 1개뿐. 백엔드는 그 뒤 바뀌지 않았고 작업 5에서는 다시 돌리지 않음 | REVIEW(기존 간헐 실패) |
| `node scripts/frontend-api-contract.mjs --check`·`node scripts/api-inventory.mjs --check`(`e6306b8`) | 0 | 342개 작업·경로 확인 | PASS |
| `node --test --test-concurrency=1 tests/*.test.mjs`(`2f83631`의 내용) | 0 | 498개 통과 | PASS |
| `npm run build:web`(`2f83631`의 내용) | 0 | 500 kB 초과 청크 경고만 | PASS |
| 44px 시험(수정 전, `portfolio-bundles.test.mjs`) | 1 | 22개 중 새 시험 1개 실패 | 실패 확인 |
| BUG-019 시험(수정 전) | 1 | `'이직용· 3개 …'` ≠ `'이직용 · 3개 …'` | 실패 확인 |
| 최종 검토 수정 시험(수정 전, `node --test tests/portfolio-bundles.test.mjs`) | 1 | 25개 중 새 시험 3개 실패. 지운 `b`가 남음(`['a','b','c']` ≠ `['a','c']`, 다시 연 입력·열린 창 2개), 빈 내보내기 안내가 `<!---->`라 `role="status"` 없음 | 실패 확인 |
| `node --test --test-concurrency=1 tests/*.test.mjs`(`ba89979`의 내용) | 0 | 501개 통과 | PASS |
| `npm run build:web`(`ba89979`의 내용) | 0 | 500 kB 초과 청크 경고 | PASS |
| `./gradlew test --console=plain`(`ba89979`의 내용, 1번째) | 1 | 409개 중 1개 실패: `TimerRecordingTest.serverInstantsAreMillisecondsSoTargetEndIsExact` | REVIEW(기존 간헐 실패) |
| 같은 명령(2번째) | 0 | 409개, 실패 0 | PASS |
| `python3 scripts/docs/verify_documentation.py` | 0 | 문서 구조 | PASS |
| `python3 -B scripts/verify_agent_kit.py` | 0 | 지침 구조 | PASS |
| `bash .claude/skills/timeflow-dev-cycle/scripts/verify.sh`(PR 직전, `611f821`) | 0 | 백엔드 `--rerun-tasks` 409개, 프런트 501개, `build:web`, 계약 `--check`, 문서·지침 구조 | PASS |
| `node scripts/api-inventory.mjs --check`(`611f821`) | 0 | verify.sh에 없어 따로 실행 | PASS |

이 뒤의 커밋은 문서만 바꾸며 문서 검사 2개만 다시 돌린다.

## 브라우저(Playwright, headless Chromium, 로그인한 실제 앱)

시험 계정과 자료는 격리 개발 DB에만 만들었다. 실패 상황은 요청 가로채기로 만들었다. 화면 캡처는 저장소에 넣지 않았다. 자동 단언 169건: PASS 157, REVIEW 8, FAIL 4(FAIL 4건은 모두 아래 21번, 폭 4가지). 이 169건에는 `layout.js`의 `390-dark`·`1440-dark` 14건이 없다. 그 14건은 `colorScheme: 'dark'`만 주고 돌려 앱 테마가 라이트(`data-theme=light`)였으므로 다크 확인이 아니어서 뺐다. 이 수는 누르는 높이를 고치기 전 첫 확인의 값이다. 고친 뒤(`2f83631`)에는 누르는 높이 확인(1440·390, 16건 PASS), 긴 이름의 목록·편집 320·390·1440 넘침·높이(모두 PASS), 409·실패 줄 390(2건 PASS)만 다시 돌렸고 나머지 흐름은 다시 돌리지 않았다.

| # | 확인 | 관찰 | 상태 |
| --- | --- | --- | --- |
| 1 | 빈 상태(1440·390) | "아직 묶음이 없어요…" 문구, 고르기·내보낼 범위 상자 없음 | PASS |
| 2 | 키보드만으로 만들기·순서·수정·Esc·삭제(1440·390) | 옮긴 항목의 같은 버튼(끝이면 반대 버튼)에 포커스, 낭독 영역 문구, 새로고침 뒤 순서 유지, 삭제 뒤 제목 포커스. 삭제 확인 창은 자동 승인 | PASS |
| 3 | 목록 불러오기 실패·다시 시도 | 만들기 비활성, 고르기·범위 없음, "지운 항목" 없음, 다시 시도로 복구 | PASS |
| 4 | "다시 시도" 뒤 포커스 | `body` | REVIEW |
| 5 | RF1 항목 불러오기 실패·불러오는 중 | 항목 수·이름·"지운 항목" 없음, 만들기·수정 비활성, 고르기·범위 없음 | PASS |
| 6 | RF2 지운 항목·모두 지워진 묶음 | "지운 항목 1건", 편집 창 체크 0개·저장 비활성, 고르기는 안내 후 기존 체크 유지, 내보내기는 안내 후 다운로드·새 창·열람 기록 없음 | PASS |
| 7 | RF3 계정 전환(새로고침 없이 로그아웃→다른 계정) | 이전 묶음·범위·체크 없음, 새 계정 범위는 "전체 항목" | PASS |
| 8 | RF4 긴 이름·메모·제목(목록·편집 320·390·1440, 409·실패 줄 390) | 가로 넘침 0 | PASS |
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
| 19 | 새 버튼·선택 상자·체크 줄의 누르는 높이, 패널의 "다시 시도"·"다시 열기"(1440·390) | 모두 44px 이상(두 버튼은 101.7×44px) | PASS |
| 20 | 다크 테마(390·1440) | 저장 테마를 다크로 지정해(`extra.js`, `data-theme=dark`, 페이지 예외 없음) 목록·편집 창 캡처를 눈으로 확인. 판정 근거는 이것뿐이다. 다크의 가로 넘침·누르는 높이 자동 단언은 없고(`layout.js`의 "dark" 14건은 라이트였다), 44px 수정(`2f83631`) 전 화면이다 | PASS |
| 21 | 묶음 편집 창의 닫기 ×·글 입력·저장 실패 "다시 시도"·409 비교 두 버튼 높이(1440·390) | 고치기 전: × 40×40px, 글 입력 1440에서 41px(390은 44px), "다시 시도"·비교 두 버튼 42px(이 셋은 첫 확인에서 재지 않았다). `2f83631` 뒤: × 44×44px, 글 입력·"다시 시도"·비교 두 버튼 높이 44px. 기존 항목 편집 창은 그대로(글 입력 1440에서 41px, × 40×40px) | PASS(수정 후) |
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

표 합계: PASS 21, FAIL 0, REVIEW 3, NOT_RUN 10.

## 보안

- 소유권: `PortfolioBundleTest.otherAccountCannotReadOrChange`, `FeatureHttpTest.portfolioBundlesArePrivate`(타 계정 GET·PUT·DELETE 404, 남의 항목 ID로 만들기 400).
- 입력 검사: `PortfolioBundleTest.keepsOrderAndDropsForeignMissingDuplicateItems`·`rejectsInvalidBundles`·`limitsTwentyBundlesPerAccount`·`staleVersionConflictsAndDeletedItemDropsOnSave`.
- 실패 확인(fail-first)의 강도: `PortfolioBundleTest`의 수정 전 실행은 컴파일 실패(`cannot find symbol`)뿐이라 소유권·입력 검사 단언이 실패하는 것은 보지 못했다. `FeatureHttpTest.portfolioBundlesArePrivate`의 수정 전 실행은 첫 POST에서 멈췄다(201 기대, 404). 그래서 타 계정 404 단언은 실패한 적이 없다(없는 경로도 404다). 이 단언이 뜻을 갖는 것은 같은 시험의 본인 GET 200·PUT 200·DELETE 204(경로를 만든 뒤 추가, 실패 실행 없음)가 경로가 있음을 보이기 때문이다.
- 최종 검토 수정에서 더한 단언(남는 항목이 없는 수정은 `VALIDATION_FAILED`, 저장값 그대로)은 기존 동작을 고정한 것이라 처음부터 통과했다.
- 누출: 위 15~17번. SW 49·웹 28·OWASP의 나머지 항목은 이번에 점검하지 않았다(N/A 판정이 아니라 NOT_RUN).

## 최종 검토 수정(`ba89979`)

- BUG-020: 지운 항목 ID가 다시 연 실패 입력·열려 있는 편집 창에 남던 것. `createBundleEditor`에서 창의 입력을 남은 항목으로 거른다. 시험: `portfolio-bundles.test.mjs`의 "실패로 남은 사이…"(모두 지워지면 저장 불가 포함)·"창이 열려 있는 동안…".
- IMP-031 (13): 내보내기 안내의 `role="status"` 요소를 늘 두고 안의 배지만 넣고 뺀다. 시험: 같은 파일의 "내보내기 안내의 낭독 영역은…".
- 브라우저·화면 낭독기 확인: NOT_RUN. 위 브라우저 표는 이 수정 전 화면이다.

## 남은 위험

- 묶음 편집 창 밖 공용 편집 창의 누르는 높이 미달(IMP-031), 20개 상한의 동시 생성 초과, backlog IMP-031의 화면 후속, 백엔드 간헐 실패 1건, 운영 MySQL·배포 미확인.
