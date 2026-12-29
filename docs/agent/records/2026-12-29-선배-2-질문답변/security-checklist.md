# 보안·접근성 검토 (선배 2편)

양식: [PR_SECURITY_CHECKLIST](../../../../security/templates/PR_SECURITY_CHECKLIST.md). 2026-12-29 작성.

- 범위: `a42a16ac`(`feat/admin-app`과의 분기점)부터 `feat/mentor-content`까지의 선배 2편 변경. 관리자 앱 분리와 선배 1편은 범위 밖이다.
- 판정: 코드를 읽었거나 시험이 보이는 것만 PASS. 나머지는 REVIEW·NOT_RUN·N/A. 전체 진단, 외부 스캔, 침투 시험이 아니다.
- 시험 위치: `backend/src/test/java/kr/timebar/diary/mentor/`, `frontend/tests/`.

## 점검 항목

- [x] 변경 목적·파일·코드 확인. 팁·질문·답변·익명·신고·공개 프로필(`mentor/*.java`, `V21__mentor_content.sql`, `views/mentor/`, `AdminMentorReports.vue`).
- [x] 외부 입력·인증·인가·소유권·SQL·XSS·CSRF·파일·SSRF 점검(아래 표).
- [x] SW 49, 웹 28, OWASP Top 10:2025, KWCAG 2.2의 해당 항목(아래 표).
- [x] JSP 태그 오탐 판정: N/A(JSP 없음).
- [x] 의존성·비밀값·오류 메시지·로그 점검(아래).
- [x] 실행한 시험과 종료 코드: [verification.md](verification.md).
- [x] 승인 필요 사항과 롤백(아래).

## SW 개발보안 49

| ID | 판정 | 근거 |
| --- | --- | --- |
| SC-01 SQL 삽입 | PASS | `MentorContentService`·`MentorReportService`의 입력값은 `?` 바인딩. `sort`는 두 값만 받는다. `MentorTipTest.searchTreatsWildcardsLiterally` |
| SC-04 XSS | PASS | 선배 2편 화면 변경에 `v-html`·`innerHTML`이 없고 Vue 보간만 쓴다(diff 검색) |
| SC-11 CSRF | REVIEW | Bearer 토큰 인증이고 서버의 CSRF 보호는 꺼져 있다. 그 사실만으로 안전 판정을 하지 않는다(`PROJECT_CONTEXT.md`) |
| SC-15 권한 결정 입력 | PASS | 작성자·소유자는 로그인 주체(`CurrentUser`)에서 정한다. `MentorQuestionTest.anonymousFlagCannotChange` |
| SC-18 인증 | PASS | `/api/mentor/**`는 `PUBLIC_PATHS`에 없어 `anyRequest().authenticated()`가 적용된다(`SecurityConfig.java`). 선배 2편 경로만의 401 시험은 없다 |
| SC-19 인가 | PASS | `MentorTipTest.onlyActiveMentorWritesOrEditsTip`·`ownerEditsAndDeletes`, `MentorQuestionTest.onlyOwnerEditsReplyWithTheCurrentVersion`·`onlyAskerAcceptsAndCanChange`, `MentorReportTest.onlyOpsAndNotOwnContent`, `/api/admin/**` 규칙 |
| SC-23 하드코드된 비밀 | PASS | 추가 줄에서 비밀번호·키·토큰 대입 검색 0건. 전용 비밀 검사 도구는 NOT_RUN |
| SC-33 반복 시도 제한 | REVIEW | 하루 질문 수는 `MentorQuestionTest.eleventhQuestionInADayIsRefusedEvenAfterDeleting`. 그 밖은 운영 기준 정리(IMP-124) |
| SC-34 경쟁조건 | REVIEW | 계정 행 잠금과 격리 MySQL 8.4 병렬 요청(verification.md RUN-415)은 확인. 부르지 않은 API는 확인하지 않았고 동시 처리 뒤 정리 항목이 남아 있다(IMP-125) |
| SC-36 오류 정보 노출 | PASS | 새 코드는 `ApiException`의 코드와 한국어 안내만 돌려준다(`mentor/*.java`) |
| SC-44 사용자 분리 | PASS | 보는 사람 기준의 가림: `MentorLeakTest`, `MentorBlockTest`, `MentorQuestionTest.anonymousQuestionHasNoAuthorIdentity` |
| SC-02·03·05~10·12·13·16·17 | N/A | 선배 2편에는 코드 실행, 파일 경로·업로드, 명령, XML, LDAP, 외부 URL 요청, 사용자 값 헤더, 네이티브 코드가 없다. 증빙 업로드는 선배 1편 범위다 |
| 그 밖의 ID | NOT_RUN | 이번에 항목별로 확인하지 않았다 |

## 웹 취약점 28

| 코드 | 판정 | 근거 |
| --- | --- | --- |
| SI, XS | PASS | SC-01, SC-04 |
| IN, AE | PASS | SC-19 |
| IA | PASS | SC-18 |
| IL | PASS | SC-36, SC-44. 브라우저 흐름의 백엔드 로그 ERROR·Exception 0건(RUN-416) |
| PV | PASS | 규칙 동의·선배 자격·글 상태를 서버에서 다시 확인: `writingNeedsRulesAgreement`, `repliesNeedAVisiblePostAndAgreement`, `onlyActiveMentorAnswers` |
| CF | REVIEW | SC-11 |
| AU | REVIEW | SC-33, 운영 기준 정리(IMP-124) |
| FU, FD, OC, LI, XI, SS, PT, BO, FS | N/A | 선배 2편에 해당 기능이 없다 |
| 그 밖 | NOT_RUN | 선배 2편이 바꾸지 않은 로그인·세션·전송 설정 |

## OWASP Top 10:2025

| ID | 판정 | 근거 |
| --- | --- | --- |
| A01 접근 통제 | PASS | SC-18, SC-19 |
| A02 설정 | NOT_RUN | 선배 2편은 보안 설정을 바꾸지 않았다. 배포 환경 점검은 하지 않았다 |
| A03 공급망 | PASS(변경 없음) | 분기점 대비 `build.gradle`·`package.json`·`package-lock.json` 변경 없음. 기존 의존성의 취약점 검사는 NOT_RUN |
| A05 삽입 | PASS | SC-01, SC-04 |
| A06 설계 | REVIEW | 익명·차단·삭제 규칙은 DEC-253~257과 시험. 운영 기준(IMP-123, IMP-124)이 남아 있다 |
| A09 기록 | PASS | 신고 처리와 작성자 확인의 감사 기록: `MentorReportTest.authorCheckIsAuditedWithoutAuthorId` |
| A10 예외 처리 | REVIEW | 오류는 성공으로 바뀌지 않는다(SC-36). 장애 주입 시험은 하지 않았다 |
| A04, A07, A08 | N/A | 암호·로그인·서명·업데이트를 바꾸지 않았다 |

## KWCAG 2.2

| 번호 | 판정 | 근거 |
| --- | --- | --- |
| 5.4.3 명도 대비 | REVIEW | 다크 테마의 질문 화면·목록만 자동 계산(RUN-416). 라이트·고대비는 확인하지 않았다 |
| 6.1.1 키보드 | REVIEW | 질문 쓰기 폼과 팁 목록의 Tab 순서, 화살표 탭 전환만 확인(RUN-416). 관리자 화면 전체는 NOT_RUN |
| 6.1.2 초점 이동·표시 | FAIL | 화면 이동 뒤 포커스가 `body`(IMP-127). 필터 지우기·신고 처리 뒤의 수정은 자동 시험과 브라우저로 확인(RUN-417) |
| 6.1.3 조작 가능 | NOT_RUN | 대상 크기를 재지 않았다. 선배 밖 알림 `×`는 IMP-129 |
| 7.3.1 오류 정정 | REVIEW | 질문 쓰기 폼은 항목별 오류와 포커스 이동을 확인. 답글의 비활성 이유는 화면에 안 보인다(IMP-128) |
| 7.3.2 레이블 | REVIEW | 검색·폼 칸에 `TbField`를 쓴다. 화면 낭독기 확인은 NOT_RUN |
| 8.2.1 동적 위젯 | NOT_RUN | 화면 낭독기 확인 없음 |
| 그 밖 | NOT_RUN | 33개 전체 점검을 하지 않았다 |

## 의존성·비밀값·로그

- 의존성 추가·변경 없음(분기점 대비).
- 새 코드에 로그 출력이 없다(`MentorEvidenceSweep`의 로그는 선배 1편).

## 승인 필요와 롤백

- 승인 필요: DEC-253~256 사용자 확인, DEC-257 배포 조건, IMP-123·IMP-126(배포 전 확인).
- 롤백: 병합 커밋을 `git revert`하고 다시 배포한다. `V21`은 새 표 5개만 만들며 고치지 않고 남겨 둔다. 되돌린 코드가 V21이 적용된 DB에서 뜨는지는 NOT_RUN. 표를 지우는 작업은 사용자 자료를 없애므로 따로 승인받는다.
