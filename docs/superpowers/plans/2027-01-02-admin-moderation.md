# 관리자 검토·제재 구현 계획

- 설계: [관리자 검토·제재 설계](../specs/2026-12-29-admin-moderation-design.md)(아래 `§`는 이 문서의 절)
- 기준: origin/main `8fec90e9`, 브랜치 `feat/admin-moderation`, PR 하나. 설계 8-5의 PR 4개는 덩어리 1~4의 순서다.
- 경로 줄임: `BE/`=`backend/src/main/java/kr/timebar/diary/`, `BT/`=`backend/src/test/java/kr/timebar/diary/`, `FE/`=`frontend/src/`, `FT/`=`frontend/tests/`, `WS/`=`backend/src/main/resources/db/workspace/`

## Global Constraints

**번호.** 결정 DEC-275~284(설계 12에 이미 있음), 구현 중 결정 DEC-455~459, 시험 기록 RUN-445~449, 남은 일 IMP-155~159, Flyway V24·V25. 이 밖의 번호는 쓰지 않는다. 적용된 마이그레이션은 고치지 않는다.

**정확한 값**

| 항목 | 값 |
|---|---|
| 목록 | `{items, page, size, total}`, `size` 1~100, 기본 20 |
| 새 글 알림 | 5분마다, `until`=지금-1분(초 단위로 자름), 제한 시간 10초, https만, 리다이렉트 안 따름 |
| 알림 문구 | `[Timebar Diary] 새 글 {n}건(커뮤니티 {a}, 선배 {b}). 관리자 화면에서 확인해 주세요.` |
| 알림 시각 | SYSTEM `SETTING` `new-post-alert`의 `since` |
| 환경변수 | `ALERT_DISCORD_WEBHOOK_URL`. 비면 꺼짐. 예시 파일은 빈칸 |
| 임시 가리기 | 30일, `hidden_at DATETIME(6) NULL` |
| 제재 | `WARN`, `SUSPEND`(1·7·30일), `BAN`. 사유·해제 사유 1~200자 |
| 제재 오류 | `COMMUNITY_RESTRICTED`, 403 |
| 신고 한도 | 계정마다 최근 24시간 20건, 21번째는 429 `RATE_LIMITED` |
| 문의 단계 | BUG `REPRODUCED\|FIXING\|RELEASED`, IMPROVEMENT `REVIEWING\|PLANNED\|APPLIED` |
| 심각도·번호 | BUG만 `BLOCKER\|ERROR\|ANNOYANCE\|TEXT`. `ref`는 `^[A-Z]{2,5}-\d{1,6}$` |
| 감사 | `POST_REMOVE {kind, id}`, `MENTOR_REPORT {action: TEMP_HIDE}`, `SANCTION_CREATE {kind, replaceId?}`, `SANCTION_LIFT {kind}` |

**권한·트랜잭션**
- 관리자 읽기는 `require(역할)`을 거친다. 관리자 행만 잠그는 쓰기는 `requireLiveActor`, 다른 계정 행도 잠그는 쓰기(선배 글 지우기·신고 처리, 제재 만들기·해제)는 `lockedWithActor`로 한 번에 ID 순으로 잠그고, 그 뒤 `require(역할)`을 한다. 새 글·신고·제재·문의는 `ADMIN_OPS`.
- 세거나 상태를 확인하고 쓰는 트랜잭션은 `READ_COMMITTED`이고 잠금을 먼저 잡는다.
- 잠금 순서는 계정 행(ID 순) → 신고 행(ID 순) → 글·답글 행이다. 새 글 지우기와 신고 처리가 같은 순서와 같은 '신고 닫기' 함수를 쓴다.
- 외부 전송은 DB 트랜잭션 밖에서 한다. 웹훅 주소는 로그·오류 문구에 남기지 않는다.

**관리자 앱과 사용자 앱의 분리**
- `/api/admin` 호출과 관리자 코드는 `FE/admin`, `FE/features/admin`, `FE/views/admin`, `FE/AdminApp.vue`에만 둔다. 이미 있는 `FE/features/mentor/mentorReportAdmin.mjs`와 `mentorReviewClient.mjs`는 예외이며 관리자 화면만 가져온다.
- 사용자 앱도 쓰는 `FE/features/support/tickets.mjs`에는 사용자에게 보이는 단계 이름만 둔다. 심각도·묶기·처리 번호는 `FE/features/admin/ticketAdmin.mjs`에 둔다.
- **덩어리마다** `frontend/`에서 아래를 실행하고 모두 통과해야 한다.

```bash
npm run build:web
npm run build:admin
node --test tests/user-build-no-admin.test.mjs tests/admin-app.test.mjs
if grep -rq "/api/admin" dist; then echo "사용자 빌드에 관리자 주소가 있음"; exit 1; fi
test -d dist-admin
```

**그 밖**
- API를 더하거나 바꾼 덩어리가 `frontend/scripts/frontend-api-contract.mjs`, `docs/api/`, 계약 시험을 함께 고친다. 과제 14는 마지막 확인만 한다.
- 사용자에게 보이는 문구는 §5-7의 한국어·영어를 `dictionary.mjs`에 함께 넣는다. UI를 고치기 전에 `DESIGN.md`를 끝까지 읽는다. 새 색·간격 값은 만들지 않는다.
- 처리방침·약관 화면과 판 상수는 바꾸지 않는다. 문구는 `docs/policy/privacy-v2.7-draft.md`에만 쓴다.
- 시험을 먼저 쓰고 실패를 확인한 뒤 고친다. 실행하지 않은 검사는 NOT_RUN으로 적는다.
- 새 소스 파일은 한국어 한 줄 머리말로 시작한다. 새 의존성은 없다.
- 임시 컨테이너는 `tf2-moderation-*`과 다른 포트를 쓰고 끝나면 지운다. `timeflow-chat-*`은 건드리지 않는다.

## 설계와 다른 점

1. 설계의 줄 번호는 병합 전 기준이다. 지금 위치는 `AdminService`의 `tickets()` :236, `reply()` :253, `moderation()` :285, `moderate()` :301, `lockedWithActor()` :335, `requireLiveActor()` :346이다.
2. 문의 답변은 이미 `SupportScreenshots.statusChanged`를 부른다. 단계·묶기를 그 위에 얹고, 묶인 문의마다 같은 함수를 부른다.
3. 처리방침·약관 문구(§7, §8-5)는 `LegalDocument.vue` 대신 `privacy-v2.7-draft.md`에 둔다. 약관 제8조는 같은 초안의 별도 절로 쓴다.
4. 선배 2차, 금칙어 화면, 매니저, 팀 프로젝트, 공개 포트폴리오 신고는 아직 없다. 신고 화면 탭은 `커뮤니티 | 선배 | 제재`, 선배 글은 팁·질문만, 임시 가리기가 400인 대상은 `PROFILE`만이다. DEC-371('같이 하기'의 제재 검사)은 이 묶음에서 하지 않는다.
5. 숨김 풀기(DEC-400)가 없으므로 선배 글 확인 문구는 '이 선배 글을 숨길까요? 답변도 안 보이고 되돌릴 수 없어요.' / 'Hide this mentor post? Answers are hidden too. This can't be undone.'로 쓴다.
6. `/admin`을 모든 관리자가 볼 수 있게 되므로 `AdminApp.vue:94-96`의 첫 메뉴 이동은 지운다. 설계 목록에 없는 `AdminSettingsView.vue:53`의 링크도 `/admin/users`로 바꾼다.
7. 커뮤니티 만들기 폼의 실제 파일은 `FE/components/CommunityCreateModal.vue`다. `CommunityCreateView.vue`는 그 창을 여는 경로일 뿐이다. 제한된 쓰기 버튼은 `JoinRequestView`, `MemberManageView`, `ChallengeView`에도 있어 함께 고친다.
8. 오류 응답에는 코드 이름이 없고 상태와 문구만 있다. 화면은 DEC-445와 같은 방식으로 서버 문구의 고정된 앞부분('커뮤니티 이용이 제한됐어요')을 알아보고, 시험이 서버 소스와 맞춰 본다.
9. 신고 접수는 계정 행 잠금 → 중복 확인(409) → 24시간 개수(429) → 저장 순서다.
10. `RATE_LIMITED`는 이미 있다. 웹훅 변수는 `watch`에 이미 있어 `api`에만 더한다.
11. 시험 스키마 목록은 설계의 2곳보다 많다(과제 4).

## 과제

### 덩어리 1. 문구·새 글·알림

**과제 1. 정책 문구 초안** (§7)
- 파일: `docs/policy/privacy-v2.7-draft.md`
- 동작: 운영자가 커뮤니티(비공개 포함)와 선배 글을 볼 수 있다는 문장, 수집 항목 '커뮤니티 이용 제한 기록(종류·사유·기간)', 보관(계정 삭제까지), 약관 제8조 문구를 한국어·영어로 쓴다. 배포 조건에 문구 게시와 약관 변경 30일 전 공지를 적는다.
- 완료 조건: `LegalDocument.vue`와 판 상수에 변경이 없고 `legal` 관련 시험이 그대로 통과한다.

**과제 2. 새 글 목록·지우기 API와 화면** (§5-1, §6-1)
- 파일: `BE/operations/AdminPostController.java`·`AdminPostService.java`(새), `AdminService.java`, `BE/mentor/MentorReportService.java`, `BE/social/SocialService.java`, `BE/feature/FeatureStore.java`, `FE/views/admin/AdminPostsView.vue`·`FE/features/admin/postsClient.mjs`(새), `FE/admin/menu.js`·`router.js`, `FE/AdminApp.vue`(`SERVER_PATHS`), `auditLog.mjs`, `iconPaths.mjs`
- 동작: `FeatureStore`에 종류별 전체 소유자 최신순 쪽과 개수를 더한다. 지우기는 글의 대기 신고를 닫고 신고자·작성자에게 지금의 문구로 알린다. `AdminService`의 `guardAdminTarget`·`requireLiveActor`는 새 서비스가 쓸 만큼만 패키지 범위로 넓힌다. 결제 메뉴는 `hidden: true`로 두고 라우트는 남긴다. [작성자 제재] 버튼은 아직 넣지 않는다.
- 시험: 역할 403, 쪽 경계, 비공개 커뮤니티 표시, 익명이면 작성자 칸 자체가 없음, 지운 선배 글 제외, 댓글 신고까지 닫힘, 알림·감사 한 번, 404·409, 응답 외에 본문 저장 없음. 화면은 로딩·오류·빈 목록, 처리 뒤 포커스, 메뉴 숨김.
- 완료 조건: 수용 기준 1(목록)·2. 분리 검사 통과.

**과제 3. Discord 개수 알림** (§6-2)
- 파일: `BE/operations/NewPostAlert.java`(새), `application.yml`, `infra/deploy/compose.yml`(`api.environment`), `infra/deploy/.env.example`, `FT/deploy-monitoring.test.mjs`, `docs/operations/runbook.md`, `docs/development/environments.md`
- 동작: §6-2 그대로. `HolidayCalendar`처럼 전송 함수를 바꿔 끼울 수 있게 해 시험이 실제 주소를 부르지 않는다.
- 시험: 빈 값·http 주소면 전송 없음, 첫 실행은 저장만, 0건이면 시각만 이동, 2xx에서만 이동, 실패 뒤 합산, 경계 초의 글이 한 번만 세어짐, 본문은 개수뿐, 로그에 주소 없음.
- 완료 조건: 시험 통과. 실제 Discord 전달은 NOT_RUN.

### 덩어리 2. 가리기·신고

**과제 4. 선배 임시 가리기** (§6-3)
- 파일: `WS/V24__mentor_temp_hide.sql`(새), `WS/README.md`, `BE/mentor/MentorContentService.java`, `MentorReportService.java`, `MentorProfileService.java`, `BE/social/SocialService.java`, `BE/operations/AdminService.java`, `FE/views/admin/AdminMentorReports.vue`, `FE/features/mentor/mentorReportAdmin.mjs`, `auditLog.mjs`
- 동작: 글·답글·답글 쓰기 대상·글 쓰기 잠금(`openPost`)·지운 질문에 남은 답변에 같은 가시성 조건을 쓴다. 조건과 바인딩은 한곳에서 만든다. 가린 채택은 표시에서만 빠진다. `mentor_report.action`에는 `TEMP_HIDE`를 저장하지 않는다(신고는 `PENDING`).
- 시험: 남에게 목록·검색·상세·비슷한 질문·개수·프로필 활동·도움됐어요·신고·답글에서 없음(404), 작성자에게는 보이고 `hiddenAt`도 작성자만, 30일 뒤 다시 보임, 재가리기 409(커뮤니티 포함), `PROFILE` 400, `IGNORE`·`WARN`으로 풀림, 채택·해결 표시가 빠졌다 돌아옴.
- 시험 스키마: V21~V23을 나열한 `FeatureTestConfig`, `WithdrawalHttpTest`, `AdminTwoFactorHttpTest`, `UserTwoFactorHttpTest`, `LoginSessionHttpTest`, `LoginSessionStoreTest`, `MentorApplicationConcurrencyTest`, `MentorReviewConcurrencyTest`를 확인하고 필요한 곳에 V24(덩어리 3에서 V25)를 더한다.
- 완료 조건: 수용 기준 3.

**과제 5. 신고 접수 한 함수와 한도** (§6-5)
- 파일: `BE/operations/ReportIntake.java`(새), `ModerationController.java`, `BE/chat/api/ChatReportController.java`, `BE/mentor/MentorReportService.java`, `FeatureTestConfig`
- 동작: 커뮤니티 글·댓글, 이용자, 채팅, 선배 신고가 모두 이 함수를 지난다. 24시간 기준은 저장소마다 형식에 맞춰 따로 만든다(`feature_record.created_at`은 글자, `mentor_report.created_at`은 `DATETIME`). 채팅의 분당 제한은 그대로 둔다. 순환 의존을 피하려고 `FeatureStore`·`JdbcTemplate`만 받는다.
- 시험: 경로를 섞은 21번째 429, 20건인 계정의 중복 신고는 409, 24시간이 지난 신고 제외, 20건 직전의 동시 요청에서 하나만 성공(`RepeatableReadDataSource` 사용).
- 완료 조건: 수용 기준 5.

**과제 6. 신고 목록 쪽 나누기** (§5-2, §6-5)
- 파일: `AdminService.java`, `ModerationController.java`, `MentorReportService.java`와 컨트롤러, `FeatureStore.java`, `FE/views/admin/AdminModerationView.vue`, `AdminMentorReports.vue`, `FE/features/admin/moderation.mjs`, `mentorReportAdmin.mjs`, `BT/operations/ModerationFlowTest`, `BT/mentor/MentorReportTest`, `FT/moderation.test.mjs`, `FT/mentor-report-admin.test.mjs`
- 동작: 커뮤니티는 대기(오래된 순)·처리함(최신 순), 선배는 대기만. `decision` 유무는 DB에서 거른다. 배지는 전체 대기 수다.
- 시험: 20·21건 경계, 신고 사유에 `"decision":` 글자가 있어도 대기로 셈, 마지막 행 처리 뒤 앞쪽으로 이동, 포커스.
- 완료 조건: 두 탭이 서버 쪽 응답만 쓴다.

### 덩어리 3. 제재

**과제 7. 제재 저장·관리 API** (§6-4, §7)
- 파일: `WS/V25__community_sanction.sql`(새), `WS/README.md`, `BE/operations/SanctionGate.java`·`SanctionAdminService.java`·`SanctionController.java`(새), `BE/common/ErrorCode.java`, `AdminService.java`, `AccountPurge.java`
- 동작: §6-4의 표와 규칙 그대로. `SanctionGate`는 `JdbcTemplate`만, `SanctionAdminService`만 `AdminService`에 의존한다. `GET /api/user/community-restriction`은 내 것만 준다.
- 시험: 400·403·404·409 각각, 관리자 대상은 최고 관리자만, 교체의 원자성과 알림 1건, 더 세지 않은 교체 400, 정지 중 경고, 겹친 만들기에서 하나만 성공, 만료 경계, 계정 삭제 뒤 0행, 서버 기동(순환 의존 없음).
- 완료 조건: `ApplicationStartupTest`와 새 시험 통과.

**과제 8. 쓰기 검사** (§6-4)
- 파일: `SocialService.java`, `ChallengeService.java`, `MentorContentService.java`, `MentorProfileService.java`, `BE/chat/application/ChatService.java`
- 동작: §6-4의 막는 목록·허용 목록 그대로 `SanctionGate.requireWritable`을 부른다. 채팅은 같은 키의 재전송 응답 뒤, 개인 대화 차단 확인 옆에서 `lockRoom` 행에 `community_id`가 있을 때만 부른다. `createPost`를 함께 쓰는 다른 종류와 `GROUP`은 검사하지 않는다.
- 시험: 막는 곳마다 403과 해제·만료 뒤 성공, 허용 목록 전부 성공, `public→private`에 다른 값이 섞이면 403, 승인·반려의 사유 비움, 프로필 본문 같음 + `DRAFT`·`RESTING`만 성공, `openRecords`가 아닌 인증 성공.
- 생성자가 바뀌어 고칠 시험: `UserTodayTest`, `CommunityScreenServerTest`, `ChatSearchAccessTest`, `ChatBlockTest`, `ChatCommunityRoomTest`, `FeatureTestConfig`, 그리고 `AdminService`·`AccountPurge`를 직접 만드는 시험.
- 완료 조건: 수용 기준 4(서버).

**과제 9. 관리자 제재 화면** (§5-2, §5-3)
- 파일: `FE/views/admin/AdminSanctions.vue`·`FE/features/admin/sanctionClient.mjs`(새), `AdminModerationView.vue`, `AdminMentorReports.vue`, `AdminPostsView.vue`, `auditLog.mjs`
- 동작: 제재 탭과 `TbDialog`, 계정 검색(`adminClient.allUsers`), 영구 정지의 두 번째 확인, 해제 사유. 새 글·신고 행에 [작성자 제재]를 더한다. 익명 글은 새 글 화면에 버튼이 없고 신고 화면은 작성자 확인 뒤에만 있다.
- 시험: 고를 수 있는 종류·기간, 글자 수, 처리 중 비활성, Esc와 포커스 복귀, 익명 행에 버튼 없음.

**과제 10. 제한된 사용자 화면** (§5-4)
- 파일: `FE/features/community/restriction.mjs`(새), `communityClient.mjs`, `challengeClient.mjs`, `FE/features/mentor/mentorClient.mjs`, `FE/components/CommunityCreateModal.vue`, `FE/views/community/{CommunityHomeView,CommunityFeedView,CommunityBoardView,CommunityCreateView,JoinRequestView,MemberManageView,ChallengeView}.vue`, `FE/views/mentor/*.vue`
- 동작: `TbBanner`와 [문의하기]. 막힌 버튼은 포커스를 받을 수 있게 `aria-disabled`와 클릭 막기(또는 `TbButton`의 같은 기능)를 쓰고 `aria-describedby`로 배너를 가리킨다. 403의 제한 문구는 회원 안내 문구로 바꾸지 않고 그대로 보인다. 채팅은 서버 문구를 이미 그대로 보이므로 확인만 한다. 허용된 동작의 버튼은 켜 둔다.
- 시험: 정지·영구 정지 문구, 허용·막힘 버튼, 조회 실패 때 배너 없음, 비로그인은 조회 안 함, 403 문구, 서버 소스와 문구 앞부분 일치.
- 완료 조건: 수용 기준 4(화면). 사용자 쪽 새 파일이 관리자 모듈을 가져오지 않는다.

### 덩어리 4. 문의·첫 화면·내려받기·마무리

**과제 11. 문의 단계·묶기·수치** (§5-5, §6-6)
- 파일: `BE/feature/FeatureType.java`(`TICKET_TRIAGE`), `AdminService.java`, `SupportController.java`, `AccountPurge.java`, `BE/contract/AdminController.java`, `FE/views/admin/AdminCsView.vue`, `FE/features/admin/ticketAdmin.mjs`, `FE/features/support/tickets.mjs`, `FE/views/settings/SettingsSupportView.vue`, `FE/features/notifications/*`(분류 `문의`를 받는지 확인하고 필요할 때만)
- 동작: §6-6 그대로. `stage`·`answeredAt`을 사용자 등록이 받는 `TICKET` 입력 칸에 더하지 않는다. 계정 삭제는 문의를 지우기 전에 그 문의의 `TICKET_TRIAGE`를 지운다.
- 시험: 유형별 허용 값, 빈 문자열로 지우기, 묶기 규칙 400, 일괄 적용의 원자성, 답변 완료된 묶음은 답변 유지·단계 적용·알림 한 번, 그림 만료일이 문의마다 갱신, 낡은 버전 409, 사용자 응답에 `severity`·`duplicateOf`·`ref` 없음, 사용자가 단계를 보내면 400, 서울 월요일 0시 경계, 유형 없는 옛 문의.
- 완료 조건: 수용 기준 6.

**과제 12. 첫 화면과 주소 이동** (§5-6, §6-7, §8-1)
- 파일: `BE/operations/AdminHomeController.java`·`AdminHomeService.java`(새), `FE/views/admin/AdminHomeView.vue`·`FE/features/admin/homeClient.mjs`(새), `FE/admin/menu.js`·`router.js`, `FE/AdminApp.vue`, `AdminSettingsView.vue`, `FE/components/icons/iconPaths.mjs`, `FE/data/screens.js`, `FT/admin-app.test.mjs`, `FT/admin-two-factor.test.mjs`, `FT/desktop-app.test.mjs`, `BT/operations/AdminRolesTest`
- 동작: 수는 각 목록이 쓰는 개수 조회를 다시 쓴다. 역할에 없는 칸은 응답에 넣지 않는다.
- 시험: 역할별 필드, 목록 수와 같음, 0 표시, `/admin/users` 직접 접근, `/admin/billing` 라우트 유지. `AdminRolesTest`에 새 관리자 주소를 모두 더한다.
- 완료 조건: 수용 기준 7.

**과제 13. 내려받기** (§6-7)
- 파일: `BE/mentor/MentorExport.java`(새), `BE/operations/SettingsService.java`, 내려받기 시험
- 동작: §6-7의 키만 더한다. `moderation`은 허용 목록으로 만들고 문의는 `repliedBy`를 뺀다. 직접 백업의 범위는 그대로다.
- 시험: 내 익명 글·숨긴 글 포함, 지운 글 제외, 남의 글 제목·본문과 처리자·심사자·상대 ID·메시지 없음, 제재 기록은 종류·사유·시각·해제 사유만.
- 완료 조건: 수용 기준 8.

**과제 14. 문서와 전체 검증** (§8-4, §10)
- 파일: `frontend/scripts/frontend-api-contract.mjs`, `docs/api/*`, `scripts/docs/build_current_database.py`(`PURPOSES`), `docs/database/*`, `docs/design/12-decisions-and-open-issues.md`, `17-admin-console.md`, `docs/releases/backlog.md`, `docs/dev-docs/07-테스트-시나리오-및-결과서.md`
- 검증:
  - `backend`: `./gradlew test --console=plain`
  - `frontend`: `node --test --test-concurrency=1 tests/*.test.mjs`, 위의 빌드·분리 검사, API 계약·목록 검사
  - 루트: `python3 -B scripts/verify_agent_kit.py`, `python3 scripts/docs/verify_documentation.py`
  - 임시 MySQL 8.4·Redis 7.4: V1~V25와 채팅 마이그레이션, `decision` 거르기, 21번째 신고와 제재 만들기의 동시 요청
  - 브라우저: 1440·390·320px의 새 화면, 키보드만으로 지우기·제재·해제·답변, 가로 넘침
  - `security/templates/PR_SECURITY_CHECKLIST.md` 확인
- DB 문서 캡처 스크립트는 `timeflow-manual-<날짜 8자리>-mysql-1` 또는 `timeflow-chat-mysql-1` 이름만 받는다. 사용자 컨테이너를 쓰지 않는다. 직접 띄운 임시 컨테이너에 앞의 이름을 쓰는 것을 조정자가 허용하면 캡처하고, 아니면 NOT_RUN으로 적는다. 스크립트의 이름 검사는 바꾸지 않는다.
- 완료 조건: 수용 기준 1~9의 결과가 RUN-445~449에 있다. 실제 Discord 전달은 NOT_RUN.

## 구현 덩어리

| 덩어리 | 과제 | 넘겨주는 것 |
|---|---|---|
| 1 | 1~3 | 종류별 쪽 조회, 신고 닫기 함수, 새 글 화면, 메뉴 숨김 |
| 2 | 4~6 | V24, 신고 접수 함수, 쪽 나눈 신고 화면 |
| 3 | 7~10 | V25, `SanctionGate`, 제재 화면과 배너 |
| 4 | 11~14 | 문의 흐름, 첫 화면, 내려받기, 문서와 전체 검증 |

덩어리마다 에이전트 하나가 맡고 1→2→3→4로 차례대로 한다. `AdminService`, `MentorReportService`, `SocialService`, `AdminModerationView`, `menu.js`를 여러 덩어리가 고치므로 나란히 하지 않는다. 덩어리마다 관련 시험과 분리 검사를 통과한 뒤 커밋한다.

## 고치는 파일 전체 목록

- 백엔드 새 파일: `BE/operations/{AdminPostController,AdminPostService,NewPostAlert,ReportIntake,SanctionGate,SanctionAdminService,SanctionController,AdminHomeController,AdminHomeService}.java`, `BE/mentor/MentorExport.java`, `WS/V24__mentor_temp_hide.sql`, `WS/V25__community_sanction.sql`
- 백엔드 수정: `BE/operations/{AdminService,ModerationController,SupportController,SettingsService,AccountPurge}.java`, `BE/contract/AdminController.java`, `BE/feature/{FeatureStore,FeatureType}.java`, `BE/common/ErrorCode.java`, `BE/social/{SocialService,ChallengeService}.java`, `BE/mentor/{MentorContentService,MentorReportService,MentorProfileService}.java`와 선배 신고 컨트롤러, `BE/chat/application/ChatService.java`, `BE/chat/api/ChatReportController.java`, `application.yml`, `WS/README.md`
- 관리자 화면: `FE/AdminApp.vue`, `FE/admin/{menu,router}.js`, `FE/views/admin/{AdminHomeView,AdminPostsView,AdminSanctions}.vue`(새), `FE/views/admin/{AdminModerationView,AdminMentorReports,AdminCsView,AdminSettingsView}.vue`, `FE/features/admin/{postsClient,sanctionClient,homeClient}.mjs`(새), `FE/features/admin/{moderation,ticketAdmin,auditLog}.mjs`, `FE/features/mentor/mentorReportAdmin.mjs`
- 사용자 화면: `FE/features/community/restriction.mjs`(새), `FE/features/community/{communityClient,challengeClient}.mjs`, `FE/features/mentor/mentorClient.mjs`, `FE/features/support/tickets.mjs`, `FE/components/CommunityCreateModal.vue`, 과제 10의 커뮤니티·선배 화면, `FE/views/settings/SettingsSupportView.vue`, 필요하면 `FE/features/notifications/*`
- 함께 쓰는 프런트 파일: `dictionary.mjs`, `FE/components/icons/iconPaths.mjs`, `FE/data/screens.js`, `frontend/scripts/frontend-api-contract.mjs`
- 배포·문서: `infra/deploy/{compose.yml,.env.example}`, `scripts/docs/build_current_database.py`, `docs/policy/privacy-v2.7-draft.md`, `docs/{api,database}/*`, `docs/operations/runbook.md`, `docs/development/environments.md`, `docs/design/{12-decisions-and-open-issues,17-admin-console}.md`, `docs/releases/backlog.md`, `docs/dev-docs/07-테스트-시나리오-및-결과서.md`
- 시험: 과제에 적은 기존 시험과 기능별 새 시험

다른 묶음과 겹치기 쉬운 파일은 `dictionary.mjs`, `frontend-api-contract.mjs`, backlog, 설계 12, 문서 07, v2.7 초안이다. 계정 복구(V26)는 이 묶음 뒤에 병합한다.

## 사용자에게 물을 것

1. 약관 제8조(경고·이용 정지·영구 정지) 문구를 지금 화면의 약관에 싣지 않고 초안에만 두며, 이 PR이 들어간 `main`의 배포는 문구 게시와 30일 전 공지 뒤로 미룬다. PR이 하나이므로 함께 병합된 다른 기능의 배포도 같이 기다린다. **추천: 이대로 한다.** 다른 안은 제재 기능을 뺀 배포를 먼저 하도록 덩어리 3을 별도 PR로 나누는 것이다.
