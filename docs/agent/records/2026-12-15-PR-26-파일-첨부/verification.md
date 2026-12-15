# 검증 기록

- 실행 일시/환경: 2026-12-15, macOS(Darwin 27.2), JDK 17, Node(프로젝트 요구 >=22.12). 자동 시험은 H2, 실서버·브라우저는 격리 MySQL 8.4(`timeflow_chat_dev`, 포트 13316)·Redis, `bootRun`(chat-local), `vite`(127.0.0.1:5173), Playwright 번들 Chromium(headless)에 시험 계정 2개(가짜 주소)와 시험 파일. 아래 값은 작업 보고서(`.superpowers/sdd/2026-12-15-pr26-portfolio-attachments/`)와 통제 담당이 직접 실행한 `browser-results.md`에서 옮겼고, 내가 직접 다시 돌린 것은 "이 기록에서 실행" 표시가 있는 것뿐이다.
- 범위: 브랜치 `feat/pr-26-attachments`, 커밋 `0652ae6`~`a0113f5`.

## 자동 검증

| 명령 | 종료 코드·결과 | 상태 |
| --- | --- | --- |
| `cd backend && ./gradlew test --console=plain`(작업 1, `3c700f8`) | 1차 419개 중 1개 실패(`TimerRecordingTest.serverInstantsAreMillisecondsSoTargetEndIsExact`), 2차 `BUILD SUCCESSFUL` 419개 실패 0 | REVIEW(기존 간헐 실패)·재실행 PASS |
| 같은 명령(작업 2, `ac3e2d0`) | 1차 427개 중 같은 시험 1개 실패, 재실행 `BUILD SUCCESSFUL` 427개 실패 0 | REVIEW(기존 간헐 실패)·재실행 PASS |
| 같은 명령(수정 묶음, `0bf265f`·`a0113f5`) | 1차 430개 중 같은 시험 1개 실패, 2차 `BUILD SUCCESSFUL` 430개 실패 0 | REVIEW(기존 간헐 실패)·재실행 PASS |
| `./gradlew test --tests 'kr.timebar.diary.feature.PortfolioAttachmentTest'`(작업 1 처음, 구현 전) | `BUILD FAILED`(`PortfolioAttachmentService`·`PortfolioAttachmentController` 없음) | 실패 확인 |
| 같은 명령(구현 뒤) | `BUILD SUCCESSFUL`, `tests="10" failures="0" errors="0"` | PASS |
| `./gradlew test --tests '*PortfolioAttachment*' --tests '*PortfolioUnlock*' --tests '*FeatureHttpTest*'`(작업 2) | `BUILD SUCCESSFUL`. FeatureHttpTest 30, PortfolioUnlockConcurrencyTest 1, PortfolioAttachmentTest 10, PortfolioAttachmentPublicTest 8, 실패 0 | PASS |
| `./gradlew test --tests '*BackupTest*' --tests '*PortfolioAttachment*'`(작업 3) | `BUILD SUCCESSFUL` | PASS |
| 이름 서식 문자 시험(수정 묶음, 수정 전) | `expected:<photo_gnp.pdf> but was:<photo(U+202E)gnp.pdf>`로 실패 → 수정 뒤 통과 | 실패 확인 |
| `PortfolioAttachmentPasswordProxyTest`(수정 묶음, `noRollbackFor`를 임시로 뺌) | `1번째 틀림 expected:<1> but was:<0>`로 실패 → 되돌린 뒤 통과 | 실패 확인 |
| `cd frontend && node --test --test-concurrency=1 tests/*.test.mjs`(작업 4, `ed18124`) | tests 516, pass 516, fail 0 | PASS |
| 같은 명령(작업 5, `3f46e91`) | tests 533, pass 533, fail 0 | PASS |
| 같은 명령(작업 6, `979fab7`) | tests 542, pass 542, fail 0 | PASS |
| 같은 명령(수정 묶음, `a0113f5`) | 543건 통과·실패 0. 수정 전 시험만 적용했을 때 4건 실패 확인 | PASS |
| `npm run build:web`(작업 4·5·6·수정 묶음) | 성공(500 kB 초과 청크 경고만, 기존과 같음) | PASS |
| `node scripts/frontend-api-contract.mjs --check`(작업 3, 고친 뒤) | `Verified 349 operations and 229 schemas`(고치기 전에는 `Map request lacks a contract: POST /api/public/portfolios/{token}/attachments/{id}`로 종료 코드 1) | PASS |
| `node scripts/api-inventory.mjs --check`(작업 3, 고친 뒤) | `API inventory verified: 349 routes`(고치기 전에는 `API inventory differs from source`로 종료 코드 1) | PASS |
| `node --test --test-concurrency=1 tests/frontend-api-contract.test.mjs tests/backup.test.mjs`(작업 3) | 9개 통과. 프런트 전체 시험은 이 작업에서 돌리지 않음 | PASS(범위 한정) |
| `python3 scripts/docs/verify_documentation.py`(작업 3, `d481edc` 수정 뒤) | 종료 코드 0, `"errors": []` | PASS |
| `python3 scripts/docs/verify_documentation.py`(이 기록에서 실행, 문서 수정 뒤) | 종료 코드 0, `"errors": []`, markdownFiles 69, localLinks 1073, fragmentLinks 491 | PASS |
| `python3 -B scripts/verify_agent_kit.py`(작업 3) | `PASS: Codex 스킬 11종, 필수 문서·로컬 링크·Python 구문 및 고유 49/28/33 항목 확인` | PASS |
| `python3 -B scripts/verify_agent_kit.py`(이 기록에서 실행, 문서 수정 뒤) | 종료 코드 0, 같은 PASS 문구 | PASS |
| `python3 scripts/docs/build_current_database.py --check`(이 기록에서 실행) | `a0113f5` 위 작업 트리와 병합 직후 `9f18100`의 작업 트리 모두 종료 코드 1, "DB 마이그레이션 소스가 달라졌습니다. 격리 DB 갱신 후 다시 캡처하세요." 이 PR 이전부터 있던 실패이고 `current-database.md`는 손으로 고침 | REVIEW |
| `bash .claude/skills/timeflow-dev-cycle/scripts/verify.sh`(HEAD `fc76bd9`, 통제 담당 실행) | backend `./gradlew test --console=plain --rerun-tasks` 종료 코드 1, 430개 중 1개 실패 = `TimerRecordingTest.serverInstantsAreMillisecondsSoTargetEndIsExact`. 같은 시험이 main(`9f18100`, 임시 워크트리, `--rerun-tasks`)에서도 409개 중 1개 실패로 재현되어 이 PR과 무관한 기존 실패다. frontend `node --test --test-concurrency=1 tests/*.test.mjs` 543/543(종료 0), `npm run build:web`, `node scripts/frontend-api-contract.mjs --check`, `python3 scripts/docs/verify_documentation.py`, `python3 -B scripts/verify_agent_kit.py` 모두 통과 | FAIL(`verify.sh` 전체 종료 코드는 기존 간헐 실패 때문. REVIEW: 이 PR과 무관, 고쳐진 것이 아님)·나머지 PASS |
| `cd frontend && node scripts/api-inventory.mjs --check`(`fc76bd9`, 통제 담당 실행) | `API inventory verified: 349 routes` | PASS |
| 전체 브랜치 최종 검토(opus, 12커밋) | 판정 "고친 뒤 병합", Critical 0, Important 1(서버 400 문구 두 개의 영어 번역 누락)·Minor 5 → 최종 검토 수정 커밋에서 반영. 수정분의 범위 재검토 결과는 PR 본문에 적는다 | REVIEW |
| 최종 검토 수정 후: `node --test --test-concurrency=1 tests/*.test.mjs`·`npm run build:web`·`./gradlew compileJava`(주석만 바꿈)·`verify_documentation.py`·`verify_agent_kit.py` | 543/543 통과(번역 시험 목록에 두 문구를 먼저 넣어 `portfolio-attachments.test.mjs` 1건 실패를 확인한 뒤 사전을 더해 통과), 빌드 성공, `BUILD SUCCESSFUL`, 문서 검사 `"errors": []`·종료 코드 0, 에이전트 키트 종료 코드 0. 백엔드 전체 시험은 로직을 바꾸지 않아 다시 돌리지 않음 | PASS |
| 전체 diff 최종 검토 | 실행하지 않음(작업별 검토만 함, 수정 묶음의 재검토는 최종 검토에 합치기로 함) | NOT_RUN |

## 실서버(MySQL 8.4, 통제 담당 실행)

| 확인 | 관찰 | 상태 |
| --- | --- | --- |
| Flyway V15 | `DbMigrate - Current version of schema timeflow_chat_dev: 15`, `flyway_schema_history` V15 `portfolio attachment` success=1, 표 `portfolio_attachment`(mediumblob) | PASS |
| 크기 한도 | 5 242 880 B 업로드 201, 같은 바이트로 내려받기(`cmp` 동일), `length(content)`=5242880. 5 MiB+1과 6 MiB 400, 12 MiB 413 | PASS |
| 소유권 | 타 계정 목록 `[]`, 내려받기·PUT·DELETE·업로드 404이고 없는 id와 응답 같음. 토큰 없이 내 API 401 | PASS |
| 익명 공개 GET(보안 필터 통과) | 공유 파일 200, 5개 헤더(`application/octet-stream`, `attachment`, `nosniff`, CSP `default-src 'none'; sandbox`, `no-store`). 비공개·없는 id 404(401 아님) | PASS |
| 공개 응답 모양 | 항목 키에 `attachments`만 추가, 공유한 파일만 포함, `PUBLIC_FIELDS` 그대로 | PASS |
| 비밀번호 링크 | 비밀번호 없는 GET 404·첫 응답 `protected:true`·빈 items, POST 틀림·본문 없음 401, 맞음 200, 비공개 파일 404, `?password=` 무시, 누적 10번째 실패부터 403 | PASS |
| `Content-Disposition` 해석 | `filename="=?UTF-8?Q?ok.pdf?="; filename*=UTF-8''ok.pdf`(Spring 기본). Chromium은 `filename*`을 우선해 `ok.pdf`로 저장. 다른 브라우저 미확인 | REVIEW |

## 브라우저(Chromium 하나, 1440·390, 통제 담당 실행)

| # | 확인 | 관찰 | 상태 |
| --- | --- | --- | --- |
| 1 | 새 항목 창·저장한 항목 수정 창 | 새 항목은 "항목을 저장하면 파일을 올릴 수 있어요."만, 저장한 항목은 "첨부 파일 0/5"·안내·"파일 올리기"·빈 상태 | PASS |
| 2 | 위장·큰 파일·형식 밖 | 위장(PNG+.pdf) 서버 400·"파일 이름의 확장자와 내용의 형식이 달라요.", 6 MiB·.txt 요청 0건과 각 안내 | PASS |
| 3 | 업로드·공개 스위치 | PDF·PNG 201, "첨부 파일 2/5", `role="switch"`·aria-label "{이름} 공개 링크에 포함", Space로 켜짐·PUT 200·"공개" 글자, 라벨 글자 누름도 켜짐 | PASS |
| 4 | 내려받기·삭제 | 모달이 열린 채 download 이벤트·15바이트 `ok.pdf`. 삭제 확인 문구 "공개 링크에서도 사라져요", DELETE 204, 삭제 뒤 포커스는 "첨부 파일 N/5" 제목 | PASS |
| 5 | 키보드 | "파일 올리기" Enter로 선택 창, 탭 순서 스위치 → 내려받기 → 삭제, 포커스 링 outline solid 2px | PASS |
| 6 | 목록 불러오기 실패 | "첨부 파일을 불러오지 못했어요…"·다시 시도, 복구 뒤 목록 | PASS |
| 7 | 누르는 높이·넘침 | 파일 올리기·내려받기·삭제·`label.attach-share` 44px(스위치는 40×24이고 누름 영역은 라벨 줄), 가로 넘침 없음(패널·모달, 390 포함) | PASS |
| 8 | 항목 줄 건수·레이아웃 | "첨부 N건 · …"(캡처에서 "첨부 4건"), 1440·390 눈으로 확인 | PASS |
| 9 | 공개 화면(비밀번호 없는 링크) | 공유한 파일만 "첨부 파일" 구역에, 버튼 98×44px, 클릭 → GET, `ok.pdf` 15바이트, 가로 넘침 없음 | PASS |
| 10 | 공개 화면(비밀번호 링크) | 잠금 → 틀린 비밀번호 alert "비밀번호가 맞지 않아요. 다시 넣어 주세요." → 맞는 비밀번호로 열림 → POST로 내려받아 15바이트. 비밀번호는 요청 URL·localStorage·sessionStorage·DOM 문자열 어디에도 없음 | PASS |
| 11 | 공개 화면 오류 | 받는 사이 비공개로 바뀜 → "파일을 받을 수 없어요…", 링크가 잠김 → 서버 문구, 페이지 나머지는 그대로 | PASS |
| 12 | Safari·iOS·Firefox·Electron·Capacitor 실기기 | 실행하지 않음(라벨 글자 누름 전달과 모달 안 내려받기는 Chromium에서만) | NOT_RUN |
| 13 | 화면 낭독기 | 실행하지 않음(`role="status"` 낭독, 올리는 중 안내 중복 여부) | NOT_RUN |
| 14 | 키보드만으로 삭제까지 | 실행하지 않음 | NOT_RUN |
| 15 | 파일 5개 가득·50 MiB 합계의 화면 안내 | 실행하지 않음(서버 규칙은 백엔드 시험이 다룸) | NOT_RUN |
| 16 | 공개 화면 키보드 포커스 이동 실측 | 실행하지 않음(버튼은 기본 `<button>`) | NOT_RUN |
| 17 | 200% 확대, 다크·세피아·고대비·다른 색상 테마, 영어 화면 육안, 768·1280 | 실행하지 않음 | NOT_RUN |

표 합계(브라우저): PASS 11, FAIL 0, REVIEW 0, NOT_RUN 6.

## 보안(`security/SECURITY_POLICY.md` 2절·3절에서 골라 확인)

- 업로드: 확장자·시그니처 일치, 허용 목록, 크기 1B~5 MiB·항목당 5개·계정 50 MiB, 이름의 제어·서식 문자·경로 구분자 정리. 시험 `PortfolioAttachmentTest`(위장 9종과 `x.webp`·`%PD`·확장자만 맞고 내용 불명 사례 포함)와 실서버 400·413. 검사는 모두 저장 앞이라 오류 경로에서 아무것도 저장되지 않는다.
- 소유권: 사용자 대상 조회·변경 SQL에 `owner_id`를 걸었고 타 계정은 없는 id와 같은 404. 시험과 실서버로 확인.
- 공개 접근: 공유한 파일만, 링크가 열리는 조건(닫힘·만료·링크에 없는 항목은 404)과 같음. 시험 `PortfolioAttachmentPublicTest`(404 본문 동일 단언 포함), 실서버.
- 비밀번호 링크: GET 404, POST만, 틀린 횟수는 `unlock`과 합산되어 10번 뒤 403. `PortfolioAttachmentPasswordProxyTest`가 프록시에서 롤백되지 않고 커밋됨을 확인.
- 응답 헤더·콘텐츠 스니핑·저장 XSS: 5개 헤더를 실서버에서 확인. PDF 안의 스크립트는 해석하지 않고 열기는 사용자 기기의 뷰어가 맡는다(문서에 한계로 적음).
- 자원 고갈: 계정 합계는 세고 나서 넣는 방식이라 합계 50 MiB는 다른 항목에 동시에 올리면 최대 5 MiB × (동시 요청 수 − 1)까지 넘을 수 있다(항목당 5개 상한은 항목 행 잠금으로 동시 업로드에도 지켜진다)(코드의 `shortcut:` 주석). 시험하지 않음(NOT_RUN).
- SW 49·웹 28·OWASP의 나머지 항목은 이번에 점검하지 않았다(N/A 판정이 아니라 NOT_RUN).

## 남은 위험과 승인 필요

- 백엔드 간헐 실패 1건(`TimerRecordingTest.serverInstantsAreMillisecondsSoTargetEndIsExact`), 고쳐지지 않았다.
- `build_current_database.py --check` 기존 실패와 `current-database.md`의 손 편집.
- Chromium 밖의 브라우저·화면 낭독기·키보드만의 삭제·가득 찬 상태 안내 미확인, IMP-032의 Minor.
- 계정 합계 50 MiB는 다른 항목에 동시에 올리면 최대 5 MiB × (동시 요청 수 − 1)까지 넘을 수 있다(항목당 5개 상한은 항목 행 잠금으로 동시 업로드에도 지켜진다).
- 운영 MySQL·배포·병합 미확인. 푸시·PR은 승인된 범위 안에서 통제 담당이 한다.
