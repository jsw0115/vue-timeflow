# 선배 기능 PR 2 — 팁·질문답변·익명·신고 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 인증 선배가 팁을 쓰고, 로그인한 사용자가 (익명으로도) 질문해 답을 받고, 신고와 차단·제재가 함께 동작한 상태로 선배 메뉴를 연다.

**Architecture:** PR 1의 `kr.timebar.diary.mentor`에 글·답글·도움·신고 표를 더한다. 목록은 SQL에서 거르고 쪽을 나눈다. 작성자 표시는 `MentorView` 한 곳만 만든다. 서버는 이름 대신 `author.kind`를 주고 "익명"·"질문자" 글자는 화면이 붙인다.

**Tech Stack:** PR 1과 같다.

**Spec:** [선배 기능 1차 설계](../specs/2026-12-26-mentor-design.md). 앞 계획: [PR 1](2026-12-26-mentor-1-verification.md).

## Global Constraints

- (2026-12-29 갱신) `origin/feat/admin-app` a42a16ac에서 만든 `feat/mentor-content`에서 작업한다. #81·#82는 구현 중에 `main`에 병합돼 PR 대상은 `main`이다(2026-12-29). PR 1 계획의 Global Constraints(원본 폴더, FK 없음, `tr()`·`DESIGN.md`, 시험 명령, 커밋 꼬리말, 잠금 순서)가 그대로 적용된다.
- 마이그레이션은 `V21__mentor_content.sql`이다(지금 최댓값 V20).
- `AdminService`는 `kr.timebar.diary.operations` 패키지에 있다. 선택지는 `MentorValues`를 그대로 쓴다(`법률·세무`는 한 값이다).
- **금칙어·보이지 않는 문자(DEC-235):** 팁·질문·답변·댓글의 쓰기와 고치기는 모두 `BlockedWords.check`를 거치고, `MentorProfileService`와 같은 보이지 않는 문자 검사를 함께 쓴다(그 검사를 패키지 공용으로 옮겨 재사용한다. 제목은 한 줄, 본문은 여러 줄).
- **가시성 조건은 한 곳:** 상태·닫힌 계정·익명 예외(뒤에 차단)를 거르는 SQL 조건은 Task 1에서 한 곳에 만들고, 목록·검색·개수·상세·비슷한 질문·도움·신고 대상·공개 프로필 활동이 모두 그것을 쓴다.
- **계정 자료 삭제(DEC-234):** `AccountPurge`가 새 표를 함께 지운다(Task 3). 지워진 작성자의 행이 남아 있어도 `MentorView`는 실패하지 않는다.
- 한 쪽 20개. 제목 100자, 본문 5,000자, 답변 5,000자, 댓글 1,000자. 질문은 계정당 지난 24시간에 10개(지운 것도 센다).
- 주제 `면접·포트폴리오·이력서·연봉 협상·회사 생활·직무 소개·법률·세무·기타`, 직무 대분류는 PR 1의 `MentorValues`.
- 팁·답변의 쓰기와 고치기는 `MentorStore.active`. 읽기·질문·댓글·도움됐어요·신고는 로그인한 사용자.
- 모든 글 쓰기 트랜잭션은 작성자 계정 행을 먼저 잠근다(`users.findByIdForUpdate`), `Isolation.READ_COMMITTED`.
- **잠금 순서: 계정 → 신고 → 글 → 답글.** 답글 쓰기·삭제·숨김, 채택, 질문 삭제는 모두 글 행을 먼저 `SELECT … FOR UPDATE`로 잠근다.
- **`users`와 SQL로 조인하지 않는다.** `users`는 `utf8mb4_unicode_ci`, workspace 표는 DB 기본(`utf8mb4_0900_ai_ci`)이라 MySQL에서 `Illegal mix of collations`가 난다(H2 시험은 통과한다). 닫힌 계정 ID(`st <> 'ACTIVE' OR wd_req_utc IS NOT NULL`)를 먼저 읽어 바인딩 값으로 `NOT IN`에 넣고, 닉네임은 `UserRepository`로 읽는다. `feature_block`은 새 표와 collation이 같아 조건으로 써도 된다.
- 처음 쓰기 전에 동의: 개인 연락처 요구, 유료 상담 유도, 회사 기밀 공유, 차별 발언 금지. 동의 전 쓰기는 409.
- **익명:** `QUESTION`만 가능하고 쓴 뒤 바꿀 수 없다. 작성자 ID·닉네임을 어떤 응답·검색·알림·신고 목록·감사 로그에도 넣지 않는다(예외는 작성자 확인 응답 하나).
- **차단:** 이름이 보이는 글은 양쪽 모두 숨기고 답글을 거절한다. 익명 질문은 차단으로 숨기거나 거절하지 않고, 질문자 화면에서만 차단한 사람의 답글을 숨기고 알림을 보내지 않는다.
- 정지·삭제·탈퇴 신청(`st <> 'ACTIVE' OR wd_req_utc IS NOT NULL`)인 작성자: 팁·프로필은 숨기고, 질문·답변·댓글은 `closed`로 남긴다. 익명·"질문자"는 상태와 상관없이 그대로다.
- 신고 사유: `광고·영업·개인정보 요구·부적절한 조언·회사 기밀·욕설`. 처리: `HIDE·IGNORE·WARN·REVOKE`. 숨김 풀기는 없다.
- 고정 문구: "개인 경험이며 회사의 공식 입장이 아니에요", 법률·세무 주제에는 "전문가 상담을 권해요", 지운 질문 "작성자가 지운 질문", 닫힌 계정 "(이용하지 않는 계정)".
- 백업 내보내기에 새 표를 넣지 않는다.

## 계획에서 정한 것(설계에 없던 값)

1. 질문의 "도움순"은 그 질문의 답변이 받은 "도움됐어요" 합이다.
2. 댓글은 글(팁·질문)에 단다. 답변마다 따로 달지 않는다.
3. 신고 처리의 `REVOKE`는 자격 해제와 함께 신고된 항목도 숨긴다.
4. 관리자 신고 목록에는 신고자를 넣지 않는다(익명 질문자가 자기 글의 답변을 신고하면 드러나기 때문).
5. 자기 글에는 "도움됐어요"와 신고를 할 수 없다.
6. 숨긴 글은 작성자에게도 보이지 않는다.
7. 지운 글은 행을 남기고 제목·본문을 비운다(하루 한도를 지키기 위해서다).

## Review Focus

1. 익명 질문자가 정지·탈퇴 신청·차단 상태가 돼도 "익명"·"질문자"가 바뀌거나 사라지지 않는다 → Task 2·4.
2. 익명 질문자가 자기 글의 답변을 신고해도 신고 목록·감사 로그에서 드러나지 않는다 → Task 6.
3. 질문을 지우고 다시 쓰는 방법으로 하루 10개를 넘을 수 없다 → Task 2.
4. 숨김·차단 항목이 있어도 한 쪽은 20개로 차고 `hasNext`가 맞다 → Task 4.
5. 검색어의 `%`·`_`는 글자 그대로 찾는다 → Task 1.

---

### Task 1: 표, 규칙 동의, 팁과 목록·검색

**Files:**
- Create: `backend/src/main/resources/db/workspace/V21__mentor_content.sql`, `mentor/MentorContentService.java`, `mentor/MentorView.java`, `mentor/MentorContentController.java`
- Modify: `feature/FeatureTestConfig.java` — 새 SQL·빈, 시험용 `users` 표를 `(id, role, nick VARCHAR(80) DEFAULT 'u', st VARCHAR(20) DEFAULT 'ACTIVE', wd_req_utc TIMESTAMP(6) NULL)`로 넓힌다(기본값이 있어 기존 `INSERT`는 그대로 돈다)
- Create: `backend/src/test/java/kr/timebar/diary/mentor/MentorTestAccounts.java` — `users` 표의 행과 저장소 mock을 함께 만든다. `mentor(id, nick)`는 승인 행과 `MENTOR` 역할까지
- Modify: 계약 생성기, DB 문서
- Test: `mentor/MentorTipTest.java`

**Interfaces:**
- Consumes: `MentorStore.active`, `MentorStore.approval`, `MentorValues`
- Produces:
  - 표 `mentor_post(id PK, kind VARCHAR(10), author_id VARCHAR(36), anonymous BOOLEAN, title VARCHAR(100), body VARCHAR(5000), topic VARCHAR(20), job_group VARCHAR(10), status VARCHAR(10), accepted_reply_id VARCHAR(26) NULL, created_at, edited_at NULL, version BIGINT)`, `mentor_reply(id PK, post_id, author_id, kind VARCHAR(10), body VARCHAR(5000), status VARCHAR(10), created_at, edited_at NULL, version)`, `mentor_helpful(target_kind, target_id, user_id, PK 셋)`, `mentor_report(id PK, target_kind, target_id, reporter_id, reason VARCHAR(20), status VARCHAR(10), handler_id NULL, action VARCHAR(10) NULL, author_checked_by NULL, author_checked_at NULL, created_at, handled_at NULL, UNIQUE(target_kind,target_id,reporter_id))`, `mentor_rules_agreement(user_id PK, agreed_at)`. 상태 `VISIBLE·HIDDEN·DELETED`
  - `MentorView.author(String authorId, boolean masked, String maskedKind, Instant now)` → `{kind:'anonymous'|'asker'|'member'|'closed', userId?, nickname?, badge?}`. `badge = {state:'verified'|'expired', jobGroup, yearsBand, company?}`(company는 프로필의 `showCompany`일 때만, 해제면 badge 없음). **작성자를 응답에 넣는 유일한 함수**
  - 목록 `{items, page, hasNext}`, 항목 `{id, kind, title, topic, jobGroup, author, createdAt, edited, mine, answerCount, helpfulCount, solved}`. 상세는 `body, version, helped, replies[]`를 더한다
  - HTTP: `GET /api/mentor/posts?kind&topic&jobGroup&q&sort=latest|helpful&page`, `GET·PUT·DELETE /api/mentor/posts/{id}`, `POST /api/mentor/posts` `{kind,title,body,topic,jobGroup,anonymous}`, `POST /api/mentor/rules/agreement`. `GET /api/mentor/me`에 `rulesAgreed` 추가

- [ ] **Step 1: 실패하는 시험**

```java
@Test void activeMentorWritesTipAndEveryoneLoggedInReadsIt()
@Test void onlyActiveMentorWritesOrEditsTip()      // 일반·만료·해제·정지·탈퇴 신청 → 403
@Test void writingNeedsRulesAgreement()            // 409
@Test void limitsAndUnknownValues()                // 제목 101자, 본문 5001자, 모르는 topic, TIP에 anonymous=true → 400
@Test void listFiltersSortsAndPages()              // 21개 → 첫 쪽 20, hasNext=true. topic·jobGroup·q, sort=helpful
@Test void searchTreatsWildcardsLiterally()        // q="100%" 는 "100%" 만, "_"는 밑줄만
@Test void closedAuthorsTipIsHidden()              // 목록에서 빠지고 상세 404
@Test void blockedWordsAndHiddenCharactersAreRejected() // 쓰기·고치기 모두 400, 제목에 줄바꿈 400
```

- [ ] **Step 2:** `./gradlew test --tests 'kr.timebar.diary.mentor.MentorTipTest' --console=plain` → FAIL
- [ ] **Step 3:** 구현. 검색은 `LIKE ? ESCAPE '!'`, 거르기·정렬·`LIMIT 21 OFFSET`은 SQL에서 한다.
- [ ] **Step 4:** 전체 `./gradlew test` → PASS
- [ ] **Step 5:** 격리 MySQL 8.4에서 `bootRun`해 팁을 하나 쓰고 목록·검색·상세를 한 번씩 부른다. 200이고 로그에 SQL 오류가 없어야 한다
- [ ] **Step 6:** 계약 생성·`--check`, DB 문서, 커밋 `feat: 선배 팁과 목록·검색`

### Task 2: 질문·답변·댓글·채택과 익명

**Files:**
- Modify: `mentor/MentorContentService.java`, `MentorContentController.java`, `MentorView.java`, 계약 생성기
- Test: `mentor/MentorQuestionTest.java`

**Interfaces:**
- Produces: `POST /api/mentor/posts/{id}/replies` `{kind:'ANSWER'|'COMMENT', body}`, `PUT·DELETE /api/mentor/replies/{id}`, `PUT /api/mentor/posts/{id}/accepted` `{replyId}`(`null`이면 해제). `replies[]`는 `{id, kind, body, author, createdAt, edited, mine, accepted, helpfulCount, helped, version}`, 채택 답변이 맨 앞

- [ ] **Step 1: 실패하는 시험**

```java
@Test void anonymousQuestionHasNoAuthorIdentity()     // 목록·상세·검색 응답 원문에 작성자 ID·닉네임 없음, author.kind=="anonymous", 본인만 mine
@Test void askersCommentOnOwnAnonymousQuestionIsAsker() // author.kind=="asker"
@Test void anonymitySurvivesSuspensionAndWithdrawal()   // 계정 상태를 바꿔도 "anonymous"·"asker"
@Test void anonymousFlagCannotChange()                  // PUT에 anonymous → 400
@Test void cannotAnswerOwnQuestion()                    // 403, 댓글은 201
@Test void onlyActiveMentorAnswers()                    // 일반 403, 댓글은 201
@Test void eleventhQuestionInADayIsRefusedEvenAfterDeleting() // 429
@Test void onlyAskerAcceptsAndCanChange()               // 남 403, 다른 글의 답변·댓글 ID 400, 바꾸면 하나만 accepted
@Test void blockedWordsAndHiddenCharactersAreRejected() // 질문·답변·댓글의 쓰기·고치기 모두 400
```

- [ ] **Step 2:** `--tests 'kr.timebar.diary.mentor.MentorQuestionTest'` → FAIL
- [ ] **Step 3:** 구현. 채택은 글 행을 `SELECT … FOR UPDATE`로 잠근 뒤 바꾼다. 하루 한도는 작성자 계정을 잠근 뒤 센다.
- [ ] **Step 4:** 같은 명령 → PASS
- [ ] **Step 5:** 계약 생성·`--check`, 커밋 `feat: 선배 질문·답변·채택과 익명`

### Task 3: 지우기와 자격 변화

**Files:**
- Modify: `mentor/MentorContentService.java`, `operations/AccountPurge.java`
- Test: `mentor/MentorDeletionTest.java`, `AccountPurge`를 시험하는 기존 시험(`grep -rl AccountPurge backend/src/test`)

**계정 자료 삭제 규칙(DEC-234를 새 표에 적용, 설계의 "지우기"와 같게).** `AccountPurge`는 계정 행을 잠근 채 부른다. 잠금 순서(계정 → 신고 → 글 → 답글)를 지킨다.
- 지우는 계정의 팁과 답변(`ANSWER`)이 없는 질문: 글, 그 답글, 그 글·답글의 도움·신고를 지운다.
- 답변이 있는 질문: 제목·본문을 비우고 `DELETED`로 남기며 `author_id`를 빈 문자열로 바꾼다.
- 남의 글에 단 답변·댓글: 지운다. 채택돼 있었으면 채택을 푼다. 그 답글의 도움·신고도 지운다.
- 본인이 누른 도움, 본인이 낸 신고, 규칙 동의를 지운다.

**Interfaces:**
- Consumes: Task 2의 삭제 경로. 상세의 지운 질문은 `deleted: true`, `title`·`body` 없음

- [ ] **Step 1: 실패하는 시험**

```java
@Test void deletingUnansweredQuestionRemovesIt()     // 목록·상세 404, 저장된 title·body 빈 값
@Test void deletingAnsweredQuestionKeepsAnswers()    // deleted=true, 답변 남음, 새 답변 409
@Test void editedAcceptedAnswerIsMarked()            // edited=true
@Test void deletingAcceptedAnswerClearsAcceptance()
@Test void expiredMentorCanOnlyDelete()              // 팁·답변 PUT 403, DELETE 204, badge.state=="expired"
@Test void revokedMentorPostsHaveNoBadge()           // 남아 있음, author.badge 없음, DELETE 204
@Test void suspendedAuthorsReplyIsClosed()           // author.kind=="closed"
@Test void purgedAccountLeavesNoContentOrLink()      // 새 표 전체에서 계정 ID 0건, 답변 있는 질문은 deleted=true, 채택 풀림, 남의 답변 남음, 상세 200
```

- [ ] **Step 2:** `--tests 'kr.timebar.diary.mentor.MentorDeletionTest'` → FAIL
- [ ] **Step 3:** 설계 "지우기와 자격 변화" 표대로 구현
- [ ] **Step 4:** `--tests 'kr.timebar.diary.mentor.*'` → PASS
- [ ] **Step 5:** 커밋 `feat: 선배 글 지우기와 자격 변화 처리`

### Task 4: 차단

**Files:**
- Modify: `mentor/MentorContentService.java`
- Test: `mentor/MentorBlockTest.java`

**Interfaces:**
- Consumes: 표 `feature_block(user_id, target_id)`. 목록·개수의 SQL 조건으로 넣는다

- [ ] **Step 1: 실패하는 시험**

```java
@Test void namedContentIsHiddenBothWays()            // 목록·상세 404, 답글·answerCount에서 빠짐
@Test void cannotReplyToBlockedNamedPost()           // 403
@Test void anonymousQuestionIsNeverHiddenOrRefused() // 질문자를 차단한 선배: 보이고 답변 201, "asker" 댓글도 보임
@Test void askerDoesNotSeeBlockedRepliesOnOwnAnonymousQuestion() // 제3자에게는 보임
@Test void pageStaysFullWithBlockedItems()           // 차단 작성자 글 5 + 다른 글 21 → 20, hasNext=true
```

- [ ] **Step 2:** `--tests 'kr.timebar.diary.mentor.MentorBlockTest'` → FAIL
- [ ] **Step 3:** 구현
- [ ] **Step 4:** `--tests 'kr.timebar.diary.mentor.*'` → PASS
- [ ] **Step 5:** 커밋 `feat: 선배 글에 차단 규칙 적용`

### Task 5: 도움됐어요와 비슷한 질문

**Files:**
- Modify: `mentor/MentorContentService.java`, `MentorContentController.java`, 계약 생성기
- Test: `mentor/MentorHelpfulTest.java`

**Interfaces:**
- Produces: `PUT·DELETE /api/mentor/helpful/{TIP|ANSWER}/{id}` → `{helpfulCount, helped}`. `GET /api/mentor/questions/similar?title=` → 최대 5건 `[{id, title, answerCount}]`

- [ ] **Step 1: 실패하는 시험**

```java
@Test void helpfulCountsOncePerPersonAndCanBeUndone()
@Test void cannotMarkOwnOrInvisibleTarget()          // 자기 글 400, 숨김·차단 대상 404
@Test void questionHelpfulSortUsesAnswerTotals()
@Test void similarReturnsAtMostFiveByMatchedWords()  // 2자 이상 낱말 최대 5개, 많이 맞는 순. 지운 질문 제외
```

- [ ] **Step 2:** `--tests 'kr.timebar.diary.mentor.MentorHelpfulTest'` → FAIL
- [ ] **Step 3:** 구현
- [ ] **Step 4:** 같은 명령 → PASS
- [ ] **Step 5:** 계약 생성·`--check`, 커밋 `feat: 선배 도움됐어요와 비슷한 질문`

### Task 6: 신고·제재와 관리자 "선배" 탭

> 2026-12-29 관리자 앱 분리(DEC-251): 관리자 화면 파일은 `frontend/src/views/admin/` 그대로이고, 관리자 메뉴와 라우트는 `frontend/src/admin/menu.js`·`router.js`다. 관리자 API를 부르는 모듈을 사용자 앱에서 import하지 않는다(`frontend/tests/user-build-no-admin.test.mjs`).

**Files:**
- Create: `mentor/MentorReportService.java`, `mentor/MentorReportController.java`, `frontend/src/features/mentor/mentorReportAdmin.mjs`
- Modify: `frontend/src/views/admin/AdminModerationView.vue`(탭 "커뮤니티 | 선배", `TbTabs`), `mentor/MentorReviewService.java`(`reportCount`, IMP-093 ④의 `withdrawing`), `frontend/src/views/admin/AdminMentorReviewView.vue`("탈퇴 신청 중" 표시), 계약 생성기, 영어 사전
- Test: `mentor/MentorReportTest.java`, `frontend/tests/mentor-report-admin.test.mjs`

**Interfaces:**
- Consumes: `MentorReviewService.revoke(userId, auditTarget)`(권한 확인은 부르는 쪽), `AdminService.require`·`lockedWithActor`·`audit`
- Produces:
  - `POST /api/mentor/reports` `{targetKind, targetId, reason}` → 201
  - 알림(`FeatureType.NOTIFICATION`, `kind:"선배"`): 신고자에게 처리 결과(`link:"/mentors"`), `WARN`이면 작성자에게 경고
  - `GET /api/admin/mentor/reports` → 대기 `[{id, targetKind, targetId, reason, title?, body, anonymous, authorChecked, author?, createdAt}]`(`author`는 익명이 아닐 때만, 신고자 없음)
  - `POST /api/admin/mentor/reports/{id}/author` → `{userId, nickname}`, 감사 `MENTOR_ANON_AUTHOR_VIEW`(대상 = 글·답글 ID)
  - `PUT /api/admin/mentor/reports/{id}` `{action}` → 감사 `MENTOR_REPORT`(대상 = 신고 ID)
  - 모두 `require(ADMIN_OPS)`
  - `anonymous`는 글이 익명이고 대상이 그 질문이거나 **답글 작성자가 질문자**("질문자" 댓글)일 때 true다. `mentor_reply`에는 익명 열이 없으므로 글에서 판단한다. 신고 목록, 감사 로그, 해제 전 작성자 확인, 심사 화면의 신고 수에 모두 같은 판단을 쓴다

- [ ] **Step 1: 실패하는 시험**

```java
@Test void reportOncePerPersonAndNotOwn()              // 두 번째 409, 자기 것 400, 안 보이는 대상 404, 모르는 사유 400
@Test void listHidesReporterAndAnonymousAuthor()       // 익명 질문자가 신고한 경우를 포함해 응답 원문에 ID·닉네임 없음
@Test void authorCheckIsAuditedWithoutAuthorId()
@Test void revokeOnAnonymousNeedsAuthorCheck()         // 확인 전 409, 확인 뒤 200, 감사 로그 원문에 작성자 ID 없음
@Test void hideAcceptedAnswerClearsAcceptanceAndClosesOthers() // 같은 대상의 대기 신고 모두 DONE, 신고자 알림
@Test void hideProfileCannotBeUndoneByOwner()
@Test void warnNotifiesAuthor()
@Test void revokeHidesItemAndRevokes()                 // 선배가 아닌 작성자면 409
@Test void onlyOpsAndNotOwnContent()                   // ADMIN_MENTOR_REVIEW만 → 403, 자기 글 409
@Test void reviewCountExcludesAnonymous()     // 이름이 보이는 글·답글·프로필이 받은 신고를 상태와 상관없이 센다
@Test void reviewListMarksWithdrawingAccounts() // 탈퇴 신청 중인 선배는 withdrawing=true
@Test void hideProfileBumpsVersion()           // 숨김 뒤 옛 version 저장은 403/409, 상태는 HIDDEN 그대로(IMP-093 ②)
@Test void askerCommentOnAnonymousQuestionIsTreatedAsAnonymous() // 그 댓글 신고: 목록·감사 로그에 작성자 없음, 확인 전 REVOKE 409, 신고 수에서 제외
```

- [ ] **Step 2:** `--tests 'kr.timebar.diary.mentor.MentorReportTest'` → FAIL
- [ ] **Step 3:** 구현. 처리 트랜잭션은 잠그지 않고 작성자를 찾은 뒤 `lockedWithActor(authorId, false)` → 신고 행 `FOR UPDATE`와 재확인 순서다.
- [ ] **Step 4:** 같은 명령 → PASS
- [ ] **Step 5:** 관리자 탭의 실패 시험(경로·본문, `REVOKE`·`HIDE` 전 `tbConfirm`, 익명이면 확인 전 해제 비활성, 커뮤니티 탭 동작 그대로, 선배 심사 화면의 "탈퇴 신청 중") → 구현. 화면을 고치기 전에 `DESIGN.md`를 끝까지 읽는다. 관리자 API 호출 모듈은 사용자 앱에서 닿지 않아야 한다(`node --test tests/user-build-no-admin.test.mjs`, `npm run build:admin`) → `node --test tests/mentor-report-admin.test.mjs tests/moderation.test.mjs tests/i18n-dictionary.test.mjs` PASS
- [ ] **Step 6:** 계약 생성·`--check`, 커밋 `feat: 선배 신고·제재와 관리자 선배 탭`

### Task 7: 알림

**Files:**
- Modify: `mentor/MentorContentService.java`
- Test: `mentor/MentorNotificationTest.java`

**Interfaces:**
- Produces: `FeatureType.NOTIFICATION` 행 `{title, kind:"선배", link, read:false}`. 내 질문의 새 답변·댓글(`/mentors/questions/{id}`), 내 답변 채택. 신고 결과와 경고는 Task 6에서 만든다

- [ ] **Step 1: 실패하는 시험**

```java
@Test void askerIsNotifiedOfAnswersAndComments()       // 자기 댓글은 알리지 않음
@Test void noNotificationFromBlockedUser()
@Test void acceptNotifiesAnswererWithoutAskerIdentity() // 알림 원문에 작성자 ID·닉네임 없음
@Test void sameAcceptDoesNotNotifyTwice()
```

- [ ] **Step 2:** `--tests 'kr.timebar.diary.mentor.MentorNotificationTest'` → FAIL
- [ ] **Step 3:** 구현. 알림 제목에 상대의 닉네임을 넣지 않는다.
- [ ] **Step 4:** 같은 명령 → PASS
- [ ] **Step 5:** 커밋 `feat: 선배 알림`

### Task 8: 남이 보는 프로필

**Files:**
- Modify: `mentor/MentorProfileService.java`, `MentorController.java`, `frontend/src/views/mentor/MentorMeView.vue`, `features/mentor/mentorClient.mjs`, 영어 사전, 계약 생성기
- Test: `mentor/MentorPublicProfileTest.java`, `mentor/MentorProfileTest.java`, `frontend/tests/mentor-me-view.test.mjs`(없으면 기존 선배 화면 시험 파일)

**공개 조건(DEC-248, 2026-12-28 사용자 결정):** `PUBLIC` 저장에는 소개와 답변 주제 1개 이상이 있어야 한다. 빠지면 400으로 빠진 항목을 알려 주고 저장하지 않는다. `DRAFT`·`RESTING`은 비어 있어도 저장한다. 남이 보는 조회도 두 값이 없는 프로필은 404다. 본인 화면은 공개 저장 전에 무엇이 필요한지 보인다.

**Interfaces:**
- Produces: `GET /api/mentor/users/{userId}` → `{userId, nickname, badge, intro, jobSub, industry, companySize, topics, employment?(showEmployment), tips[], answers[]}`

- [ ] **Step 1: 실패하는 시험**

```java
@Test void onlyPublicProfilesAreVisible()      // DRAFT·RESTING·HIDDEN·해제·닫힌 계정·차단 → 404, 만료는 badge.state=="expired"
@Test void companyAndEmploymentFollowSwitches()
@Test void activityNeverIncludesAnonymousContentOrComments()
@Test void publishingNeedsIntroAndOneTopic()   // PUBLIC에서 하나라도 없으면 400(빠진 항목 안내), DRAFT·RESTING은 저장됨
```

- [ ] **Step 2:** `--tests 'kr.timebar.diary.mentor.MentorPublicProfileTest'` → FAIL
- [ ] **Step 3:** 구현
- [ ] **Step 4:** 같은 명령 → PASS
- [ ] **Step 5:** 계약 생성·`--check`, 커밋 `feat: 선배 공개 프로필`

### Task 9: 사용자 화면

**Files:**
- Create: `frontend/src/features/mentor/mentorContent.mjs`, `views/mentor/MentorListView.vue`, `MentorPostView.vue`(질문·팁 상세), `MentorWriteView.vue`, `MentorProfileView.vue`
- Modify: `features/mentor/mentorClient.mjs`, `router/index.js`(`/mentors`, `/mentors/questions/:id`, `/mentors/tips/:id`, `/mentors/write`, `/mentors/:userId` — `me`·`write`를 `:userId`보다 먼저), 영어 사전
- Test: `frontend/tests/mentor-content.test.mjs`

**Interfaces:**
- Consumes: Task 1~8의 HTTP
- Produces: `authorLabel(author, tr): string`, `looksLikeContact(text): boolean`(휴대폰 번호·이메일·계좌번호 모양), 클라이언트 메서드 `list(filters)`, `post(id)`, `write(draft)`, `edit`, `remove`, `reply`, `accept`, `helpful(kind,id,on)`, `similar(title)`, `report`, `publicProfile(userId)`, `agreeRules()`
- 화면은 설계의 글자 그림을 따른다. 목록: 탭 `질문 | 팁`, 검색, 주제·직무·정렬, `선배 되기`. 상세: 채택 답변 먼저, 답변 아래 고정 문구. 배지 `TbBadge` status, 아이콘+"인증 선배"

- [ ] **Step 1: 실패하는 시험** — `authorLabel` 네 가지("익명"·"질문자"·"(이용하지 않는 계정)"·닉네임), `looksLikeContact` 참(`010-1234-5678`, `a@b.co`, `110-123-456789`)·거짓(`2026-12-26`, `연봉 4000-5000`), 클라이언트 경로·본문, 화면 소스: 고정 문구 둘, 동의 전 쓰기 폼 없음, 연락처 모양이면 `tbConfirm` 뒤 전송, `anonymous` 선택은 질문에만, 질문 제목을 적으면 비슷한 질문 최대 5개 표시
- [ ] **Step 2:** `node --test tests/mentor-content.test.mjs` → FAIL
- [ ] **Step 3:** `DESIGN.md`를 읽고 구현. 불러오기·빈·오류·로그인 필요 상태를 모든 화면에
- [ ] **Step 4:** `node --test tests/mentor-content.test.mjs tests/i18n-dictionary.test.mjs`, `npm run build:web` PASS
- [ ] **Step 5:** 커밋 `feat: 선배 목록·상세·쓰기·프로필 화면`

### Task 10: 메뉴 노출, 누출 시험, 최종 확인

**Files:**
- Modify: `frontend/src/router/index.js`(`navGroups` 소셜에 `{ path: '/mentors', name: '선배' }`), `messages.mjs`
- Create: `mentor/MentorLeakTest.java`, `docs/agent/records/<날짜>-선배-2-질문답변/`
- Modify: `docs/design/12-…`(DEC-253부터: 이 계획의 "계획에서 정한 것", 자료 삭제 규칙, 새 글 확인은 2편 뒤이고 그 전에는 `main`을 배포하지 않음. 2026-12-28 결정은 DEC-245~249에 이미 있으므로 다시 만들지 않는다), `docs/dev-docs/10-…`, `docs/releases/backlog.md`(IMP-093 상태, IMP-123: 선배 글에는 약관의 "최대 30일 가리기" 임시 조치 수단이 없음), `docs/database/current-database.md`, `docs/api/`

- [ ] **Step 1: 누출 시험**

```java
@Test void anonymousAuthorAppearsNowhere() {
    // 익명 질문 + 질문자 댓글 + 답변 + 채택 + 질문자의 신고 + 그 질문자 댓글의 신고 + 관리자의 숨김·경고 뒤,
    // 다른 사용자·선배·관리자로 모든 조회 API를 부르고, 남의 알림 전부와 감사 로그 전부를 모아
    // 질문자의 ID와 닉네임이 한 번도 없음을 확인한다. 질문자 계정 정지·차단 상태에서 한 번 더
}
```

- [ ] **Step 2:** `./gradlew test --tests 'kr.timebar.diary.mentor.MentorLeakTest'` → PASS. 실패하면 그 경로를 `MentorView`로 모은다. 확인용으로 `MentorView`의 가림을 잠깐 끄면 FAIL인지 보고 되돌린다
- [ ] **Step 3:** 메뉴를 더하고 `node --test --test-concurrency=1 tests/*.test.mjs`. 메뉴 개수·번역을 단언하는 기존 시험이 깨지면 함께 고친다
- [ ] **Step 4:** `./gradlew test --console=plain`, `npm run build:web`, `npm run build:admin`, `node --test --test-concurrency=1 tests/*.test.mjs`, `node scripts/frontend-api-contract.mjs --check`(`verify.sh`는 원본 폴더를 검증할 수 있어 쓰지 않는다), MySQL 8.4에서 동시 채택, 채택과 그 답변 삭제 동시(끝난 뒤 지운 답변이 채택돼 있지 않다), 하루 한도 경계(병렬 `curl`)와 교착·SQL 오류 0건, 브라우저 320·390·1280·키보드. 못 한 것은 `NOT_RUN`
- [ ] **Step 5:** 기록·문서, `verify_documentation.py`·`verify_agent_kit.py` PASS, 커밋. 내가 켠 서버만 끈다
- [ ] **Step 6:** PR 설명에 출시 전 조건을 적는다: 관리자 접속 길(SSH 터널, DEC-251)을 실제 서버에서 확인하기 전(IMP-121)에는 선배 메뉴를 배포하지 않는다, 개인정보처리방침·약관 확인
