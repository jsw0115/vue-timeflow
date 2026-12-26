# 선배 기능 PR 1 — 인증·심사·프로필 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 사용자가 증빙을 올려 선배 인증을 신청하고, 심사 관리자가 승인·반려·해제하며, 인증 선배가 자기 프로필을 저장한다.

**Architecture:** 새 패키지 `kr.timebar.diary.mentor`와 새 표 3개를 둔다. 낮은 층의 `MentorStore`(`JdbcTemplate`·`UserRoleStore`만 의존)가 표와 자격 판정·정리를 맡아 `AdminService`·`WithdrawalService`가 순환 의존 없이 부른다. 그 위의 `MentorApplicationService`·`MentorReviewService`·`MentorProfileService`가 규칙을 맡는다.

**Tech Stack:** Java 17, Spring Boot 3.5, Spring JDBC(`JdbcTemplate`), Flyway, H2(MySQL 모드) 시험, MySQL 8.4 확인, Vue 3, `node:test`.

**Spec:** [선배 기능 1차 설계](../specs/2026-12-26-mentor-design.md). 두 문서를 함께 읽는다. 다음 계획: [PR 2](2026-12-26-mentor-2-content.md).

## Global Constraints

- "보안 마무리+배포 전" PR이 병합된 뒤 최신 `origin/main`에서 새 브랜치(`feat/mentor`를 main에 맞춘 것)로 시작한다. 아래 줄 번호 대신 메서드 이름으로 찾는다. 병합·푸시는 사용자가 말할 때만.
- 원본 폴더 `vue-timeflow`는 건드리지 않는다.
- 마이그레이션은 **시작할 때 main의 최댓값 다음 번호**를 쓴다. 아래 `V{A}`가 그 번호다(지금 main 기준 18). 적용된 파일은 고치지 않는다. 새 표에 FK를 두지 않는다(`db/workspace/README.md`).
- 선배 자격은 요청마다 DB에서 확인한다. 토큰의 역할을 믿지 않는다.
- 신청 상태: `PENDING`·`APPROVED`·`REJECTED`·`CANCELLED`·`EXPIRED`·`REVOKED`. `EXPIRED`는 심사 없이 30일이 지난 것이다. 인증 만료는 `APPROVED`이고 `expires_at <= now`다.
- 만료 = 결정 시각 + 1년. 만료 배치는 두지 않고 읽을 때 판단한다. 알림은 30일 전·7일 전.
- 증빙: PDF·PNG·JPG·WEBP, 1~3개, 한 개 5 MiB, 합계 10 MiB. 확장자와 파일 앞부분을 모두 본다. `feature_file`과 백업 내보내기에 넣지 않는다.
- 증빙 파기: 승인·반려·취소·탈퇴 신청·계정 정지·삭제와 **같은 트랜잭션**, 30일 지난 `PENDING`은 하루 한 번.
- 대기 신청은 계정당 하나. 새 신청이 심사 중이거나 반려·취소되면 기존 승인과 만료일은 그대로다.
- **잠금 순서:** 신청 제출, 취소, 승인, 해제, 30일 정리, 계정 정지·삭제, 탈퇴 신청은 계정 행을 ID 순서로 먼저 잠그고 그다음 신청 행을 읽는다. 이 트랜잭션들은 `Isolation.READ_COMMITTED`.
- 현재 승인 = 그 계정의 `APPROVED` 행 중 `decided_at`이 가장 늦은 것. 해제는 `APPROVED` 행을 **모두** `REVOKED`로 바꾼다.
- `MENTOR` 역할은 승인 때만 더하고 해제 때 뺀다. `AccountRole.MENTOR`의 `grantable=false`는 그대로다. 승인·해제로 대상의 로그인을 끊지 않는다.
- 직무 대분류: `개발·기획·디자인·마케팅·영업·경영지원·연구·기타`. 소분류는 40자 이하.
- 화면: `DESIGN.md`를 먼저 끝까지 읽는다. `Tb*` 컴포넌트와 토큰만, 신호색 없음, 문구는 `tr()`과 영어 사전, 불러오기·빈·오류·로그인 필요 상태, 320px 가로 넘침 없음.
- 이 PR은 사용자 메뉴(LNB)에 선배를 **넣지 않는다**. PR 1만 배포하지 않는다.
- 새 소스 파일 첫 줄에 한국어 한 줄 설명. 커밋은 `Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>`으로 끝낸다.
- 시험 명령(backend): `./gradlew test --tests '<클래스>' --console=plain`. frontend: `node --test tests/<파일>`.

## Review Focus

1. 첫 관리자(역할 행 없이 `role=ADMIN`)가 선배가 된 뒤에도 최고 관리자다 → Task 1·4.
2. 신청 제출이 탈퇴 신청·계정 정지와 겹쳐도 증빙 행이 남지 않는다 → Task 3·5·10.
3. 재승인 뒤 해제했을 때 옛 승인이 되살아나지 않는다 → Task 2·4.
4. 파일 3개 중 하나만 잘못돼도 신청·증빙이 하나도 저장되지 않는다 → Task 3.
5. 승인 직후 같은 로그인으로 바로 프로필을 저장할 수 있다(다시 로그인 불필요) → Task 7.

---

### Task 1: 첫 관리자가 선배가 돼도 최고 관리자로 남게 한다

**Files:**
- Modify: `backend/src/main/java/kr/timebar/diary/auth/UserRoleStore.java` (`effective(UserEntity, Set<AccountRole>)`)
- Test: `backend/src/test/java/kr/timebar/diary/operations/AdminRolesTest.java`

**Interfaces:**
- Produces: `static Set<AccountRole> effective(UserEntity account, Set<AccountRole> stored)` — 서명 그대로, 의미만 바뀐다.

- [ ] **Step 1: 실패하는 시험** (시험 준비는 그 클래스의 방식을 따른다)

```java
@Test void firstAdminKeepsSuperAdminWhenOnlyMentorRowExists() {
    assertEquals(EnumSet.of(MENTOR, SUPER_ADMIN), UserRoleStore.effective(admin, EnumSet.of(MENTOR)));
}
@Test void storedAdminRoleIsNotWidened() {
    assertEquals(EnumSet.of(ADMIN_OPS, MENTOR), UserRoleStore.effective(admin, EnumSet.of(ADMIN_OPS, MENTOR)));
}
@Test void demotedMentorAdminHasOnlyMentor() {
    // MENTOR 행이 있는 관리자에게 updateRoles(roles=[]) 뒤
    assertEquals(UserRole.USER, mentorAdmin.getRole());
    assertEquals(EnumSet.of(MENTOR), roles.effective(mentorAdmin));
}
```

- [ ] **Step 2:** `./gradlew test --tests 'kr.timebar.diary.operations.AdminRolesTest' --console=plain` → 첫 시험 FAIL
- [ ] **Step 3:** `effective`를 "저장된 역할에, `role == ADMIN`이고 `!AccountRole.hasAdmin(stored)`이면 `SUPER_ADMIN`을 더한다"로 바꾸고 주석을 맞춘다.
- [ ] **Step 4:** `--tests 'kr.timebar.diary.operations.*'` → PASS
- [ ] **Step 5:** `git commit -m "fix: 관리자 역할 행이 없는 첫 관리자가 다른 역할을 받아도 권한을 유지한다"`

### Task 2: 표 3개와 `MentorStore`

**Files:**
- Create: `backend/src/main/resources/db/workspace/V{A}__mentor_verification.sql`
- Create: `backend/src/main/java/kr/timebar/diary/mentor/MentorStore.java`, `mentor/MentorValues.java`
- Modify: `backend/src/test/java/kr/timebar/diary/feature/FeatureTestConfig.java` (새 SQL 적재, `mentorStore` 빈)
- Modify: `docs/database/current-database.md`, `current-schema.json` (`scripts/docs/build_current_database.py`, 절차는 그 파일 머리말)
- Test: `backend/src/test/java/kr/timebar/diary/mentor/MentorStoreTest.java`

**Interfaces:**
- Produces:
  - 표 `mentor_application(id VARCHAR(26) PK, user_id VARCHAR(36), status VARCHAR(10), method VARCHAR(10), company VARCHAR(80), job_group VARCHAR(10), years_band VARCHAR(10), reject_reason VARCHAR(500) NULL, reviewer_id VARCHAR(36) NULL, created_at DATETIME(6), decided_at NULL, expires_at NULL, purged_at NULL, version BIGINT)`, 색인 `(user_id, status)`, `(status, created_at)`
  - 표 `mentor_evidence(id VARCHAR(26) PK, application_id VARCHAR(26), name VARCHAR(200), media_type VARCHAR(20), size_bytes INT, content MEDIUMBLOB)`, 색인 `(application_id)`
  - 표 `mentor_profile(user_id VARCHAR(36) PK, employment VARCHAR(10), job_sub VARCHAR(40), industry VARCHAR(40), company_size VARCHAR(10), intro VARCHAR(1000), topics VARCHAR(200), show_company BOOLEAN, show_employment BOOLEAN, status VARCHAR(10), version BIGINT, updated_at DATETIME(6))`
  - 값: `years_band` `1~3년·4~6년·7~9년·10년+`, `employment` `재직 중·퇴사`, `company_size` `1~9·10~99·100~999·1000+`, 프로필 `status` `DRAFT·PUBLIC·RESTING·HIDDEN`
  - `public final class MentorValues` — `List<String> JOB_GROUPS, YEARS_BANDS, TOPICS`(Global Constraints와 Task 7의 값). PR 2도 쓴다
  - `enum ApplicationStatus { PENDING, APPROVED, REJECTED, CANCELLED, EXPIRED, REVOKED }`
  - `record Application(String id, String userId, ApplicationStatus status, String company, String jobGroup, String yearsBand, String rejectReason, Instant createdAt, Instant decidedAt, Instant expiresAt, long version)`
  - `@Component class MentorStore(JdbcTemplate jdbc, UserRoleStore roles)` — 시각은 인자로 받는다
    - `Optional<Application> latest(String userId)` / `approval(String userId)`(현재 승인) / `pending(String userId)`
    - `boolean activeApproval(String userId, Instant now)` — 승인이 있고 `expiresAt > now`
    - `boolean active(UserEntity account, Instant now)` — `account.isActive() && account.getWithdrawalRequestedUtc() == null && roles.stored(id).contains(MENTOR) && activeApproval(id, now)`
    - `void cancelPending(String userId, Instant now)` — 대기 신청 `CANCELLED`, 증빙 삭제, `purged_at`
    - `void revokeAll(String userId, String reviewerId, Instant now)` — `cancelPending` + 모든 `APPROVED` → `REVOKED` + `MENTOR` 역할 제거(`roles.replace`)
    - `void purge(String applicationId, Instant now)`

- [ ] **Step 1: 실패하는 시험**

```java
@Test void approvalIsTheLatestDecidedApprovedRow()        // 옛 승인·새 승인 두 행 → 새 값
@Test void expiredApprovalIsNotActive()                   // expires_at == now → false
@Test void revokeAllLeavesNoApprovedRowAndRemovesRole()   // APPROVED 0행, stored에 MENTOR 없음, ADMIN_OPS는 남음, 증빙 0행
@Test void withdrawalOrSuspendedAccountIsNotActive()      // active(account, now) == false
```

- [ ] **Step 2:** `--tests 'kr.timebar.diary.mentor.MentorStoreTest'` → 컴파일 FAIL
- [ ] **Step 3:** SQL과 `MentorStore`를 만든다. `FeatureTestConfig`에 더한다. `CurrentUser`를 쓰지 않는다(정리는 배치에서도 부른다).
- [ ] **Step 4:** 전체 `./gradlew test --console=plain` → PASS
- [ ] **Step 5:** DB 문서 갱신 뒤 `git commit -m "feat: 선배 인증 표와 저장소를 더한다"`

### Task 3: 신청·내 상태·취소

**Files:**
- Create: `mentor/MentorApplicationService.java`, `mentor/MentorController.java`
- Modify: `work/PortfolioAttachmentService.java` (`mediaType(String, byte[])`를 `public`으로)
- Modify: `frontend/scripts/frontend-api-contract.mjs`, `docs/api/frontend-backend-2026-10-10/`(생성), `FeatureTestConfig`
- Test: `mentor/MentorApplicationTest.java`

**Interfaces:**
- Consumes: `MentorStore`, `UserRepository.findByIdForUpdate`, `PortfolioAttachmentService.mediaType`
- Produces:
  - `record Upload(String name, byte[] bytes)`
  - `Map<String,Object> apply(String userId, String company, String jobGroup, String yearsBand, boolean consent, List<Upload> files)`
  - `Map<String,Object> mine(String userId)` → `{ state, rejectReason?, approval?: {company, jobGroup, yearsBand, expiresAt}, pending?: {createdAt} }`. `state`: 승인이 있으면 `verified` 또는 `expired`(대기 신청은 `pending`에 함께). 없으면 **`CANCELLED`를 뺀** 마지막 신청에 따라 `none`(남는 신청 없음)·`pending`·`rejected`·`revoked`·`timedOut`
  - `void cancel(String userId)`
  - HTTP: `GET /api/mentor/me`, `POST /api/mentor/applications`(multipart `files` 1~3개, `company`, `jobGroup`, `yearsBand`, `consent`) → 201, `DELETE /api/mentor/applications/pending` → 204

`CANCELLED`를 뺀 마지막 신청이 승인 뒤의 `REJECTED`면 `verified`/`expired`에도 `rejectReason`을 준다.

- [ ] **Step 1: 실패하는 시험**

```java
@Test void revokedMentorStaysRevokedAfterCancelledReapply() // 해제 뒤(대기 취소 포함) state=="revoked"
@Test void applyStoresPendingAndEvidence()                 // 201, PENDING, 증빙 행 = 파일 수
@Test void oneBadFileStoresNothing()                       // 3개 중 확장자≠내용 1개 → 400, 신청 0행, 증빙 0행
@Test void limits()                                        // 0개, 4개, 5MiB+1, 합계 10MiB+1, consent=false, 모르는 jobGroup, 회사 81자 → 400
@Test void secondPendingIsConflict()                       // 409
@Test void suspendedOrWithdrawingAccountCannotApply()      // 403, 행 0
@Test void reapplyKeepsOldApproval()                       // 승인 상태에서 새 신청 → state=="verified", pending 있음
@Test void cancelPurgesEvidence()                          // 증빙 0행, purged_at 있음. 대기 없는 취소는 404
```

- [ ] **Step 2:** `--tests 'kr.timebar.diary.mentor.MentorApplicationTest'` → FAIL
- [ ] **Step 3:** 구현. `apply`·`cancel`은 `@Transactional(isolation = Isolation.READ_COMMITTED)`, 첫 줄에서 `users.findByIdForUpdate(userId)`, 상태와 탈퇴 신청을 확인한 뒤 신청 행을 읽는다. 파일은 **모두 검사한 뒤** 저장한다.
- [ ] **Step 4:** 같은 명령 → PASS
- [ ] **Step 5:** 계약 생성기의 요청·응답·설명 표에 새 조작을 더한다(빠지면 `Map request lacks a contract` 등으로 멈춘다. multipart 설명은 `file` 하나로 고정돼 있어 `MentorController` 갈래를 더한다). `node scripts/frontend-api-contract.mjs` → `--check`, `node --test tests/frontend-api-contract.test.mjs` PASS. 커밋 `feat: 선배 인증 신청·취소 API`

### Task 4: 심사·증빙 내려받기·자격 해제

**Files:**
- Create: `mentor/MentorReviewService.java`, `mentor/MentorReviewController.java`
- Modify: `operations/AdminService.java` (두 메서드를 `public`으로), 계약 생성기, `FeatureTestConfig`
- Test: `mentor/MentorReviewTest.java`

**Interfaces:**
- Consumes: `MentorStore`
- Produces(`AdminService`, 지금 `private`인 것을 연다):
  - `public Map<String,UserEntity> lockedWithActor(String targetId, boolean dropsSuperAdmin)` — 동작 그대로(ID 순 잠금 + 관리자 로그인 재확인)
  - `public void audit(String action, String target, Map<String,Object> detail)`
- Produces(HTTP, 모두 `admin.require(ADMIN_MENTOR_REVIEW)`):
  - `GET /api/admin/mentor/applications` → 대기 목록(오래된 순) `[{id, userId, nickname, company, jobGroup, yearsBand, createdAt, files:[{id,name,sizeBytes}], revokedBefore, version}]`
  - `PUT /api/admin/mentor/applications/{id}` `{action:'APPROVE'|'REJECT', reason?, version}`
  - `GET /api/admin/mentor/applications/{id}/evidence/{fileId}` → `PortfolioAttachmentController.fileResponse`
  - `GET /api/admin/mentor/mentors` → `[{userId, nickname, company, expiresAt, reportCount}]` (`reportCount`는 PR 2 전까지 0)
  - `DELETE /api/admin/mentor/mentors/{userId}` → 204
  - `void MentorReviewService.revoke(String userId, String auditTarget)` — PR 2의 신고 처리가 부른다. 감사 로그의 대상은 `auditTarget`. 안에서 `lockedWithActor`로 잠그며, 역할 확인은 부르는 쪽이 한다

- [ ] **Step 1: 실패하는 시험**

```java
@Test void approveAddsRoleSetsOneYearAndPurges()     // stored ∋ MENTOR, expiresAt == decidedAt+1년, 증빙 0행, 대상 authVersion 그대로, 알림 1건
@Test void approveKeepsFirstAdminSuperAdmin()        // 대상이 역할 행 없는 관리자 → 승인 뒤 effective ∋ SUPER_ADMIN
@Test void rejectNeedsReasonAndPurges()              // 사유 없음 400. 반려 뒤 증빙 0행, 역할 없음, 알림
@Test void rejectingReapplicationKeepsOldApproval()
@Test void onlyMentorReviewOrSuper()                 // USER·ADMIN_OPS → 403
@Test void cannotReviewOwnApplication()              // 409
@Test void staleVersionOrDecidedTwiceIsConflict()    // 409
@Test void closedOrWithdrawingApplicantCannotBeApproved()
@Test void evidenceDownloadIsAttachmentAndAudited()  // application/octet-stream, 감사 "MENTOR_EVIDENCE_VIEW"
@Test void revokeRemovesEveryApproval()              // 두 번 승인한 뒤 해제 → activeApproval false, 감사 "MENTOR_REVOKE"
@Test void staleAdminTokenIsRejected()               // authVersion이 다른 토큰 → 401
```

- [ ] **Step 2:** `--tests 'kr.timebar.diary.mentor.MentorReviewTest'` → FAIL
- [ ] **Step 3:** 구현. 결정과 해제는 `@Transactional(isolation = READ_COMMITTED)`. 신청 행은 `lockedWithActor` **뒤에** 다시 읽고 `UPDATE … WHERE id=? AND status='PENDING' AND version=?`가 0행이면 409. 알림은 `store.create(userId, FeatureType.NOTIFICATION, …)`에 `kind:"선배"`, `link:"/mentors/me"`, `read:false`. 감사 `MENTOR_APPROVE`·`MENTOR_REJECT`.
- [ ] **Step 4:** 같은 명령과 `--tests 'kr.timebar.diary.operations.*'` → PASS
- [ ] **Step 5:** 계약 생성(내려받기는 binary 목록에도 더한다), `--check` PASS, 커밋 `feat: 선배 심사·증빙 내려받기·자격 해제`

### Task 5: 계정 정지·삭제·탈퇴 신청과 잇는다

**Files:**
- Modify: `operations/AdminService.java` (생성자에 `MentorStore`, `updateUser`), `operations/WithdrawalService.java` (생성자에 `MentorStore`, `request`)
- Modify: `FeatureTestConfig`, `operations/AccountRowConcurrencyTest`(생성자)
- Modify: `account/WithdrawalHttpTest`, `security/AdminTwoFactorHttpTest`, `auth/LoginSessionHttpTest` — 마이그레이션을 직접 나열하므로, 위 흐름이 도는 시험에는 `V{A}`와 빈을 더한다
- Test: `mentor/MentorAccountLifecycleTest.java`

**Interfaces:**
- Consumes: `MentorStore.revokeAll`, `MentorStore.cancelPending`

- [ ] **Step 1: 실패하는 시험**

```java
@Test void suspendRevokesAndPurges()           // updateUser(status=SUSPENDED) → REVOKED, MENTOR 없음, 대기 CANCELLED, 증빙 0행
@Test void deleteRevokesAndPurges()
@Test void reactivationDoesNotRestoreMentor()  // 다시 ACTIVE → activeApproval false
@Test void nicknameOnlyUpdateKeepsMentor()
@Test void withdrawalCancelsPendingOnly()      // 탈퇴 신청 → 대기 취소·증빙 0행, 승인 행은 남고 active(account)==false
@Test void cancellingWithdrawalRestoresMentor()
```

- [ ] **Step 2:** `--tests 'kr.timebar.diary.mentor.MentorAccountLifecycleTest'` → FAIL
- [ ] **Step 3:** `updateUser`에서 상태를 `ACTIVE`가 아닌 것으로 바꿀 때 `revokeAll`, `request`에서 탈퇴를 새로 기록할 때 `cancelPending`. 둘 다 이미 계정 행을 잠근 트랜잭션 안이다. `WithdrawalService.request`에는 `@Transactional(isolation = Isolation.READ_COMMITTED)`를 붙인다(지금은 클래스의 기본값이라, MySQL에서 잠금을 기다리는 사이에 커밋된 신청을 못 보고 증빙이 남는다).
- [ ] **Step 4:** 전체 `./gradlew test --console=plain` → PASS
- [ ] **Step 5:** 커밋 `feat: 계정 정지·삭제·탈퇴 신청 때 선배 자격과 증빙을 정리한다`

### Task 6: 30일 정리와 만료 알림

**Files:**
- Create: `mentor/MentorEvidenceSweep.java`, `mentor/MentorExpiryReminders.java`
- Modify: `contract/NotificationRefreshController.java` (`refresh`가 두 알림 수를 더해 돌려준다)
- Test: `mentor/MentorSweepTest.java`

**Interfaces:**
- Produces: `int MentorEvidenceSweep.sweep(Instant now)` + `@Scheduled(cron = "${app.mentor.sweep-cron:0 20 4 * * *}")`(`SchedulingConfig`가 이미 켠다). `int MentorExpiryReminders.refresh(String userId, Instant now)`

- [ ] **Step 1: 실패하는 시험**

```java
@Test void thirtyDayOldPendingBecomesExpiredAndPurged()  // 29일째 그대로, 30일 지나면 EXPIRED, 증빙 0행, 알림 1건, state=="timedOut"
@Test void sweepSkipsDecidedRows()
@Test void expiryNoticeAt30And7DaysOnce()                // 31일 전 0, 30일 전 1, 다시 불러도 0, 7일 전 1, 지난 뒤 0
@Test void noNoticeForSupersededApproval()               // 새 승인이 있으면 옛 만료로 알리지 않는다
```

- [ ] **Step 2:** `--tests 'kr.timebar.diary.mentor.MentorSweepTest'` → FAIL
- [ ] **Step 3:** 구현. 정리는 신청마다 `TransactionTemplate`(`READ_COMMITTED`)으로 한 트랜잭션이다(계정 잠금 → `PENDING` 재확인). 같은 빈의 `@Transactional` 메서드를 부르는 방식은 트랜잭션이 걸리지 않는데 mock 시험은 통과한다. 알림 ID는 `due:mentor-expiry:{applicationId}:{30|7}`이고, `DISMISSED_REMINDER`가 있으면 만들지 않는다(`DueReminders.create`와 같은 규칙).
- [ ] **Step 4:** 같은 명령과 `--tests 'kr.timebar.diary.records.DueRemindersTest'` → PASS
- [ ] **Step 5:** 커밋 `feat: 30일 지난 선배 신청을 정리하고 만료 30·7일 전에 알린다`

### Task 7: 본인 프로필

**Files:**
- Create: `mentor/MentorProfileService.java`
- Modify: `mentor/MentorController.java`, 계약 생성기, `FeatureTestConfig`
- Test: `mentor/MentorProfileTest.java`

**Interfaces:**
- Consumes: `MentorStore.active`, `MentorStore.approval`
- Produces:
  - `GET /api/mentor/profile` → 저장값 + `badge: {company, jobGroup, yearsBand, expiresAt}`(승인값, 읽기 전용). 저장 전에는 `status:'DRAFT'`, `version:0`
  - `PUT /api/mentor/profile` `{employment, jobSub, industry, companySize, intro, topics[], showCompany, showEmployment, status, version}`
  - `topics`: `면접·포트폴리오·이력서·연봉 협상·회사 생활·직무 소개·법률·세무·기타`. `intro` 1,000자. `showCompany` 기본 false

- [ ] **Step 1: 실패하는 시험**

```java
@Test void approvedMentorSavesImmediatelyWithSameLogin()
@Test void cannotPublishWithoutActiveApproval()     // 만료·해제·승인 없음·탈퇴 신청 중·다른 역할만 → status=PUBLIC 403
@Test void expiredMentorMayRestOrDraft()            // RESTING·DRAFT는 200
@Test void cannotSetHiddenOrBadgeFields()           // status=HIDDEN, company 필드 → 400
@Test void hiddenProfileCannotBeChangedByOwner()    // 403
@Test void staleVersionIsConflict()
```

- [ ] **Step 2:** `--tests 'kr.timebar.diary.mentor.MentorProfileTest'` → FAIL
- [ ] **Step 3:** 구현. 승인 이력이 한 번도 없으면 `GET`·`PUT` 모두 403. `PUBLIC`은 `active(account, now)`일 때만.
- [ ] **Step 4:** 같은 명령 → PASS
- [ ] **Step 5:** 계약 생성·`--check`, 커밋 `feat: 선배 본인 프로필 저장`

### Task 8: `/mentors/me` 화면과 탈퇴 안내

**Files:**
- Create: `frontend/src/features/mentor/mentorClient.mjs`, `frontend/src/views/mentor/MentorMeView.vue`
- Modify: `frontend/src/router/index.js`(메뉴 없이 경로만), `features/i18n/messages.mjs`·`translatedRoutes.mjs`(`'/mentors/'` 접두사), `components/account/WithdrawalSection.vue`
- Test: `frontend/tests/mentor-me.test.mjs`

**Interfaces:**
- Consumes: Task 3·7의 HTTP, `apiRequest`
- Produces: `createMentorClient({ request })` → `me()`, `apply({company, jobGroup, yearsBand, consent, files})`, `cancel()`, `profile()`, `saveProfile(draft)`. `evidenceProblem(files): string` — Global Constraints의 개수·크기·확장자, 어기면 요청을 보내지 않는다(`attachmentProblem`의 방식)
- 화면 상태: 신청 전 / 심사 중(취소) / 반려(사유, 다시 신청) / 기한 지남 / 인증(만료일, 다시 신청) / 만료 / 해제, 프로필 폼은 인증·만료일 때. 인증 상태에서 재신청이 반려되면 그 사유도 보인다
- 고정 문구: "주민등록번호와 급여는 가리고 올리세요" · "증빙은 심사가 끝나면 지워요. 30일 안에 심사하지 못해도 지워요. 서버 백업에는 백업 보관 기간 동안 남을 수 있어요."
- 탈퇴 화면에 더하는 문장(승인·대기 신청이 있는 사람에게만): "심사 중인 선배 신청은 취소되고 증빙은 지워져요. 유예 동안에는 새 팁과 답변을 쓸 수 없고, 탈퇴를 취소하면 선배 자격이 돌아와요."

- [ ] **Step 1: 실패하는 시험** — `evidenceProblem` 경계(0개·4개·5 MiB+1·합계 10 MiB+1·`.gif`), `apply`가 보내는 `FormData`의 키(`files`·`company`·`jobGroup`·`yearsBand`·`consent`), 문제가 있으면 `request` 호출 0번, 화면 소스에 상태 7개의 문구, `consent` 없이는 비활성인 제출 버튼
- [ ] **Step 2:** `node --test tests/mentor-me.test.mjs` → FAIL
- [ ] **Step 3:** `DESIGN.md`를 읽고 구현
- [ ] **Step 4:** `node --test tests/mentor-me.test.mjs tests/i18n-dictionary.test.mjs`, `npm run build:web` PASS. `i18n-dictionary`가 저장소 경로의 공백 때문에 실패하면 `REVIEW`로 적고 공백 없는 사본에서 확인한다
- [ ] **Step 5:** 커밋 `feat: 선배 인증 신청·프로필 화면`

### Task 9: `/admin/mentor-review` 화면

**Files:**
- Create: `frontend/src/views/admin/AdminMentorReviewView.vue`, `frontend/src/features/mentor/mentorReviewClient.mjs`
- Modify: `router/index.js` (`adminGroups` 운영 묶음: `{ path: '/admin/mentor-review', name: '선배 심사', roles: ['ADMIN_MENTOR_REVIEW'] }`), `features/admin/adminClient.mjs`(`ADMIN_MENTOR_REVIEW` 설명 "선배 인증 심사", `MENTOR` 설명 "선배 인증을 통과하면 받아요"), 영어 사전
- Test: `frontend/tests/mentor-review.test.mjs`

**Interfaces:**
- Consumes: Task 4의 HTTP, `adminRequest`
- Produces: `createMentorReviewClient({ request, fetcher })` → `applications()`, `decide(id, {action, reason, version})`, `evidence(id, fileId): Promise<Blob>`, `mentors()`, `revoke(userId)`

- [ ] **Step 1: 실패하는 시험** — 클라이언트의 경로·메서드·본문, 반려 사유가 비면 요청하지 않음, 메뉴 역할이 `ADMIN_MENTOR_REVIEW`, 승인·해제 전에 `tbConfirm`, 대기 신청에 이전 해제 횟수(`revokedBefore`)와 선배 목록에 신고 수 표시, 설명에 "다음 단계" 없음
- [ ] **Step 2:** `node --test tests/mentor-review.test.mjs` → FAIL
- [ ] **Step 3:** 구현. 증빙은 `saveBlob`으로만 내려받고 화면에 띄우지 않는다
- [ ] **Step 4:** `node --test tests/mentor-review.test.mjs tests/admin-access.test.mjs tests/admin-users-closed.test.mjs tests/i18n-dictionary.test.mjs`(기존 문구·메뉴 단언이 깨지면 함께 고친다), `npm run build:web` PASS
- [ ] **Step 5:** 커밋 `feat: 선배 심사 관리자 화면`

### Task 10: MySQL 동시성·브라우저 확인·기록

**Files:**
- Create: `docs/agent/records/<날짜>-선배-1-인증/`(`python3 scripts/start_task.py --task 선배-1-인증`)
- Modify: `docs/design/12-decisions-and-open-issues.md`(설계의 선택 A와 "Claude가 정한 것"에 다음 DEC 번호), `docs/dev-docs/10-개발-우선순위-통합표.md`, `docs/releases/backlog.md`

- [ ] **Step 1:** `bash .claude/skills/timeflow-dev-cycle/scripts/verify.sh` — 결과를 `verification.md`에 그대로 붙인다
- [ ] **Step 2:** 격리 MySQL 8.4(`infra/chat/compose.yml`)에서 `bootRun`으로 마이그레이션 적용을 확인하고, 시험 계정으로 병렬 `curl`: ① 같은 신청을 두 관리자가 동시에 승인·반려 → 하나만 200 ② 신청 제출과 탈퇴 신청 동시(20회) → 끝난 뒤 그 계정의 증빙 0행 ③ 승인과 역할 변경 동시 → `MENTOR`가 남는다. ④ `--app.mentor.sweep-cron='*/30 * * * * *'`로 띄우고 `created_at`을 31일 전으로 바꾼 시험 신청이 `EXPIRED`가 되고 증빙이 0행인지 본다. 서버 로그의 교착·SQL 오류 0건
- [ ] **Step 3:** 브라우저 320·390·1280: `/mentors/me`의 상태들, `/admin/mentor-review` 승인·반려·해제, 키보드와 포커스. 못 한 것은 `NOT_RUN`
- [ ] **Step 4:** 기록·문서를 고치고 `python3 scripts/docs/verify_documentation.py`, `python3 -B scripts/verify_agent_kit.py` PASS
- [ ] **Step 5:** 커밋. 내가 켠 서버만 끄고 `docker compose -f infra/chat/compose.yml stop`
