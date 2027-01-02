# 프런트엔드 기능 기준 API와 백엔드 구현.

기준일은 2026-10-10이다. 현재 Vue 라우트, `frontend/src/store/`, 통합 작성 폼과 기존 Spring 컨트롤러를 대조했다. 기존 Java 17 / Spring Boot / Gradle / MySQL 구조를 유지하면서 개인 기록, 업무, 소셜, 설정, 관리자 기능을 구현했다. 기존 계약의 빈 응답 stub 52개와 공유 메모리 플래너를 실제 처리 소스로 교체했다.

컨트롤러에 선언된 HTTP 매핑은 **277개**다. 이 중 **13개는 외부 제공자 경계**이며 실행 요청은 503을 반환한다. 채팅 경로는 `CHAT_ENABLED=true`에서 등록된다. 설정 `{section}` 경로는 허용된 섹션으로만 사용한다. 매핑 개수는 전체 화면 연결 또는 모든 API의 운영 DB 검증 완료를 의미하지 않는다.

- [전체 API 목록](catalog.md).
- [각 API의 요청 필드·파라미터·권한·HTTP 상태](specification.md).
- [OpenAPI 3.1 JSON](openapi.json). Swagger Editor 등에서 불러올 수 있다.
- [소스 대조용 operations JSON](operations.json).
- [테스트 명령·결과·검증 범위](verification.md).
- [외부 제공자 연동 규약](integrations.md).
- [계획](plan.md), [체크리스트](checklist.md), [작업 맥락](context-notes.md).

기존 `docs/api-info/current-contract.md`의 2026-10-03 목록 및 `/api/v1` 목표 설계는 과거 자료다. 이번 구현은 실제 `/api` 경로를 사용한다. 프런트엔드 store를 서버 요청으로 전환하는 작업은 이번 변경에 포함하지 않았다.

## 화면·기능과 API 매핑.

| 프런트엔드 근거 | 필요한 서버 처리 | API 경로 | 기능별 백엔드 소스 |
|---|---|---|---|
| `store/postComposer.js`, `components/PostComposer.vue`, `EventDateFields.vue`, `RepeatSettings.vue` | 다일 일정·요일/월/연 반복 | `/schedules`, `/schedules/occurrences` | `records/ScheduleController`, `ScheduleService`, `feature/RecurrenceRule` |
| 통합 작성의 할 일·루틴, `store/postIndex.js` | 할 일·체크리스트·담당자, 목표가 있는 루틴·완료 이력 | `/tasks`, `/tasks/{taskId}/checklist-items`, `/tasks/{taskId}/assignees`, `/routine-records`, `/routine-records/{id}/history` | 기존 `task/`, `records/ScheduleController` |
| `store/writing.js`, `views/diary/` | 메모·일기 CRUD, 월별 일기 수, 메모를 할 일로 전환 | `/memos`, `/memos/{id}/convert-to-task`, `/diaries`, `/diary/calendar` | `records/RecordsController`, `RecordActionsController`, `contract/EventDiaryMemoController` |
| `store/ddays.js`, `store/money.js`, `views/focus/FocusView.vue` | D-Day, 수입·지출, 집중 세션 | `/ddays`, `/money/entries`, `/money/summary`, `/focus/sessions` | `records/RecordsController`, `RecordService` |
| `store/plannerReviews.js`, `plannerPreferences.js`, `canvas.js`, `views/planner/` | 개인 플래너, 기본 뷰, 회고, 캔버스, 템플릿 적용 | `/planner/items`, `/planner/preferences`, `/planner/reviews`, `/planner/reviews/{date}`, `/planner/canvas`, `/planner/templates`, `/events/templates` | `planner/`, `records/RecordActionsController` |
| `store/workRecords.js`, `wiki.js`, `views/work/WbsView.vue` | 업무 유형별 기록, 계층형 WBS와 가중 진행률, 위키 이력 | `/work/records`, `/work/wbs`, `/work/wbs/nodes`, `/work/wiki`, `/work/wiki/{id}/history` | `work/WorkController`, `WorkService` |
| `views/work/CareerDocsView.vue`, `store/workPrivacy.js` | 경력 프로젝트·이력서·포트폴리오, 선택 항목 공개 링크 | `/work/career/projects`, `/work/resume`, `/work/portfolio`, `/work/portfolio-bundles`, `/work/portfolio-links`, `/work/portfolio-attachments`, `/public/portfolios/{token}`, `/public/portfolios/{token}/attachments/{id}` | `work/WorkController`, `PortfolioAttachmentController`, `PortfolioLinkController` |
| `views/career/CareerActivitiesView.vue`, `views/career/JobApplicationsView.vue`, `views/career/CareerDashboardView.vue`, `store/careerLedger.js`, `store/careerGoal.js` | 커리어 활동 원장, 취업·이직 지원 관리, 커리어 목표 | `/career/activities`, `/career/applications`, `/settings/career` | `career/CareerController`, `contract/SettingsController` |
| `views/work/WorkReportView.vue`, `LaborReportView.vue` | 시간 블록 조회, 규칙 기반 초안, 리포트 저장 | `/reports/time-blocks`, `/reports/draft`, `/reports/{reportKey}`, `/reports/{reportKey}/sub-reports` | `contract/ReportController`, `records/InsightService` |
| `store/people.js`, `sharePermissions.js`, `views/share/` | 친구 요청·수락·거절, 차단, 공유 그룹·초대 수락 | `/share/friends`, `/share/blocks`, `/share/groups` | `contract/ShareController`, `social/SocialService` |
| `store/communities.js`, `communityPosts.js`, `views/community/` | 공개/비공개 커뮤니티, 가입 승인·정원, 게시글·댓글·좋아요·신고, 챌린지·인증·랭킹 | `/communities` 및 하위 경로, `/admin/moderation` | `social/CommunityController`, `ModerationController`, `SocialService` |
| `store/attachments.js`, `mediaShare.js`, `views/share/SharedFilesView.vue` | 파일 바이트 저장·권한 검사·다운로드·보관 기간 | `/attachments` 및 하위 경로 | `records/AttachmentController` |
| `store/dashboard.js`, `statsPortlets.js`, 검색 모달·워커 | 실제 기록 통계·홈 요약·개인 검색·태그 | `/home/summary`, `/stat/dashboard`, `/stat/category`, `/stat/plan-actual`, `/stat/focus`, `/search`, `/search/tags` | `contract/InsightController`, `records/InsightService`, `SearchController` |
| `store/contacts.js`, 알림 화면 | 연락처·알림 읽음·삭제 | `/contacts`, `/notifications` | `records/ContactsController`, `RecordActionsController` |
| `store/appearance.js`, `modeProfiles.js`, `automations.js`, `aiSettings.js`, `views/settings/` | 설정 JSON 저장, 실제 계정 프로필·비밀번호·세션·내보내기 | `/settings/{section}`, `/user/profile`, `/user/password`, `/user/sessions`, `/user/data/export` | `contract/SettingsController`, `UserProfileController`, `operations/SettingsService` |
| `store/adminOps.js`, `views/admin/`, 고객 지원 | 관리자 사용자·콘텐츠·공지·문의 답변·감사·신고 처리·시스템 지표 | `/admin/users`, `/admin/content`, `/admin/notices`, `/admin/tickets`, `/admin/audit`, `/admin/moderation`, `/support/tickets`, `/notices`, `/content` | `contract/AdminController`, `operations/AdminService`, `SupportController` |
| `features/chat/` | 방·메시지·검색·읽음·실시간 이벤트 | `/chat` 하위 경로 | 기존 `chat/`. [기존 채팅 계약](../../chat/api/catalog.md) |
| AI·음성·외부 캘린더·결제·소셜 로그인·알림톡·공동 집중 영상 | 제공자 상태 조회·연동 실행 경계 | `/integrations/capabilities`, `/insight/generate`, `/memos/stt`, `/sync`, `/billing`, `/user/social-accounts`, `/cofocus/rooms` | `integration/IntegrationController`. [연동 규약](integrations.md) |

위 경로에는 `/api` 접두사가 붙는다. 기존 `/events`, `/routines`, `/planner/daily|weekly|monthly|yearly|upcoming` 등도 유지한다. **새 `/schedules`, `/routine-records`와 기존 `/events`, `/routines`는 다른 저장 모델이며 자동 동기화하지 않는다.** 새 작성 흐름은 새 모델을 사용해야 한다. 홈·통계·개인 검색은 두 모델을 함께 조회하므로 같은 기록을 양쪽에 중복 저장하면 중복 집계될 수 있다.

테마 렌더링, 폼 스타일, 검색 UI, 드래그, 로컬 프리뷰, 문서/PDF 렌더링처럼 브라우저에서 수행하는 기능은 별도 서버 실행 API가 필요하지 않다. 서버에는 필요한 설정·원본 데이터를 저장한다. 설정 저장만으로 자동화 실행·예약 알림 발송·외부 동기화를 수행하지 않는다.

## 공통 계약.

- Base URL은 기본 `http://localhost:8080/api`다. `Content-Type: application/json`을 사용하고 multipart·파일·SSE는 예외다.
- 공개 회원가입·로그인·로그인의 2단계(`/api/auth/2fa/setup`·`confirm`·`verify`, 본문의 확인표가 증명)·비밀번호 재설정(`/api/auth/password-reset`은 재설정 코드, `/temporary`는 확인표가 증명)·refresh·로그아웃·포트폴리오 링크 조회 외에는 `Authorization: Bearer <accessToken>`이 필요하다. 사용자 ID는 JWT에서 결정하며 개인 데이터의 owner를 본문으로 지정할 수 없다.
- `/admin/**`는 Spring Security와 서비스에서 현재 DB 계정의 ACTIVE·ADMIN 권한을 검사한다. 개인 ID를 타인이 조회/변경하면 404, 회원/역할 부족은 403이다.
- 2단계 인증을 켠 서버(`ADMIN_2FA_ENABLED`, 기본 켬)의 관리자는 비밀번호만으로 토큰을 받지 못하고 로그인 응답의 `twoFactor`·`challenge`로 `/api/auth/2fa/*`를 이어 부른다. `/api/admin/**`는 코드를 확인한 지 8시간(`/api/admin/users/**`의 변경과 앱 바꾸기·복구 코드 다시 받기는 10분)이 지나면 428이며, 토큰을 갱신해도 확인 시각은 늘지 않는다. `GET /api/admin/2fa`와 `POST /api/admin/2fa/verify`만 428이 없다. 끈 서버는 `GET /api/admin/2fa` 말고 2단계 인증 요청이 503이다.
- 일반 성공은 `{ "success": true, "data": ..., "message": null }`, 오류는 `{ "success": false, "data": null, "message": "설명" }`이다. 오류 JSON에 ErrorCode 이름은 없다. 삭제 204는 본문이 없다. 파일 다운로드는 바이트, 채팅 SSE는 `text/event-stream`이다.
- 일반 생성은 201, 조회/수정은 200, 삭제는 204다. 날짜별 저장·설정 등 개별 API의 실제 성공 상태는 상세 명세를 따른다.
- 400은 입력 오류, 401은 인증 없음·만료·폐기, 403은 권한 부족, 404는 없음·타인 데이터·만료 링크, 409는 버전/상태/정원 충돌, 503은 제공자 미설정(2단계 인증 요청은 기능을 끈 서버)이다. 428은 관리자 2단계 코드를 다시 확인해야 한다는 뜻이다. 서버의 예상하지 못한 오류는 500이다. 업로드 크기 초과는 multipart 처리에서 413으로 거부될 수 있다.
- 2026-12-23부터 로그아웃은 access 토큰 없이 본문의 refresh 토큰만 받고, 그 로그인에서 갱신으로 나온 토큰까지 모두 폐기한다. 이미 교체된 옛 토큰을 보내도 같고, 모르는 토큰·빈 본문도 200이다. refresh는 교체된 토큰을 120초 안에 한 번만 더 받고, 그때는 새 토큰을 만들지 않고 처음 교체할 때 낸 것과 같은 refresh 토큰을 돌려준다(access 토큰은 새로 낸다). 그 토큰이 이미 교체·폐기됐으면(다시 갱신·로그아웃·비밀번호 변경·정지·세션 폐기 뒤) 거절한다.
- 2026-12-23부터 로그인 성공 응답은 `tb_device` 쿠키(HttpOnly, SameSite=Strict, 로그인 경로 전용, 90일)를 준다. 이 쿠키를 보낸 브라우저의 로그인 실패는 이메일 제한과 따로 센다(DEC-161). 비밀번호 변경에 성공한 응답도 새 `tb_device`를 내려 이 브라우저가 계속 알아보이게 한다. 쿠키가 실리지 않는 다른 출처의 앱 구성은 이메일 제한을 그대로 쓴다.
- 2026-12-23부터 컨트롤러에 닿기 전에 거절된 요청(예: 경로에 `;`)은 401이 아니라 원래 상태 코드로 응답한다. 이때 본문은 `{timestamp,status,error,path}`이고 `success`·`message`가 없다. 토큰 문제만 401이며, 토큰 확인 중의 DB 장애 같은 서버 실패는 500이다. 화면은 401에서만 토큰을 갱신하고, 갱신에 실패하면 로그아웃한다.
- 새로운 목록 응답은 `{items,page,size,total}`이며 page는 0부터, size는 1~100, 기본 20이다. 명시된 API만 `from/to/q/category` 필터를 받는다. 기존 API의 배열·커서 페이지 응답은 그대로 유지한다.
- 날짜는 유효한 `YYYY-MM-DD`, 시간은 `HH:mm`, 실제 순간은 offset이 있는 ISO timestamp다. 자동 기본 날짜·가입 마감·체크인 제한은 Asia/Seoul 기준이다. 개인 기록의 벽시계 시간은 UTC 순간으로 자동 변환하지 않는다.
- 새로운 개인/업무 CRUD 응답은 payload와 `id/version/createdAt/updatedAt`을 포함한다. 생성 버전은 1이다. PUT은 부분 patch가 아니라 본문 교체이므로 필수 필드를 모두 보내야 한다. PUT 본문의 `version`, DELETE query의 `version`은 현재 값이 필요하다. 성공 수정 시 증가하며 오래된 버전은 409다.
- 날짜별 일기/회고·설정·캔버스·이력서 최초 저장에는 version을 생략할 수 있다. 기존 행 변경에는 현재 버전이 필요하다. 미저장 설정·캔버스·이력서 조회는 version 0이며, 회고 미저장 조회는 404다.
- 일반 문자열은 200자, 본문·인수인계는 20,000자, 배열은 500개, feature payload는 128 KiB까지다. 허용되지 않은 입력 필드는 400으로 거부한다. 중첩 JSON은 깊이 8·객체 100필드 제한이다. 조건별 제약은 FeatureInput과 아래 규약을 적용한다.

## 작성·기록 규약.

새 일정은 `title/startDate/endDate/startTime/endTime`이 필수이며 종료가 시작 이후여야 한다. 최대 기간은 366일이다. `attendeeIds`는 메타데이터로만 저장하고 공유 권한을 부여하지 않는다. `/schedules/occurrences?from=...&to=...`는 반복 규칙을 적용하고 다일 일정의 겹치는 회차도 반환한다. `sourceId`는 원본 ID, `occurrenceKey`는 `<id>:<시작일>`이다. 회차 하나를 쉬려면 원본의 `recurrence.exceptions`에 `{date, action:'skip'}`을 넣어 원본을 수정한다. 회차 하나의 제목·시각만 바꾸려면 `{date, action:'override', title?, startTime?, endTime?}`를 넣는다. 응답의 그 회차 행에는 바뀐 값과 `overridden: true`가 들어가고, 통계의 계획 시간도 바뀐 시각으로 센다. "이 회차부터" 수정은 별도 API 없이 원본 반복을 `endMode:'until'`, `until=회차 전날`로 수정하고 그 회차부터 시작하는 새 일정을 만든다. 횟수 종료면 새 일정은 남은 횟수를 쓰고, 회차 날짜 이후의 예외는 새 일정으로 옮긴다.

`recurrence`는 `{frequency,interval,weekdays,endMode,until,count,exceptions}`다. frequency는 `none/daily/weekly/monthly/yearly`, interval은 1~99, 요일은 일요일 0~토요일 6이다. none 외에는 interval/endMode가 필요하다. weekly는 weekdays가 필요하고 endMode는 `never/until/count`다. until은 시작일 이상, count는 1~999다. 존재하지 않는 월말·윤년 날짜는 다음 유효 회차로 건너뛰며 count는 유효 회차 수다. `exceptions`는 회차 예외 목록이고 frequency와 관계없이 쓸 수 있다. 쉬는 날은 `{date:'YYYY-MM-DD',action:'skip'}`, 회차 변경은 `{date,action:'override',title?,startTime?,endTime?}`다. 회차 변경은 일정에서만 받고 루틴은 400이다. 바꿀 필드가 하나 이상 있어야 하고 title은 공백 제외 1~200자, 시각은 HH:mm, 바뀐 시각을 합친 종료는 시작 이후여야 한다(종료 시각은 회차 종료일 기준). 반복마다 최대 366개, 한 날짜에는 예외 하나만 둘 수 있다. 쉬는 날은 회차에서 빠지지만 count 종료의 회차 수에는 포함되어 반복이 뒤로 늘어나지 않는다. 최대 조회 구간은 양 끝 포함 367일이다.

새 루틴은 `title/startDate/time/duration/days/goal`이 필수다. goal은 `{count:1~9999,unit}`이고 duration은 1~1440분, days는 요일 숫자 배열이다. 유효 recurrence가 있으면 그 규칙을 적용하고 없거나 none이면 days로 반복한다. paused면 예정 회차가 없다. `/history/{date}`의 `{completed:true|false}`는 같은 값의 반복 요청에 대해 같은 결과를 반환한다. 이미 저장한 값을 변경할 때는 version이 필요하다. 2026-11-19(PR-07 5단계)부터 history 항목마다 그날 수행 기록의 `version`이 있다(기록이 없으면 0). 새로고침한 화면도 이 값을 보내 완료를 바꿀 수 있다. 미래 또는 예정되지 않은 날짜, 쉬는 날로 정한 날짜는 400이다. 미래 날짜를 쉬는 날로 정하는 것은 허용한다. history의 rate/streak/best는 **요청한 구간 안의 예정 회차**를 기준으로 한다. 항목마다 `status`가 있다. `done`은 완료, `missed`는 지난 미완료, `skipped`는 쉬는 날, `pending`은 오늘·미래의 미완료다. `total`은 done과 missed 수이고 rate 분모다. skipped·pending은 분모에 넣지 않고 연속 기록을 끊지 않는다. 오늘 기준은 `Asia/Seoul`이다. 쉬는 날에 이미 완료 로그가 있으면 `completed`는 로그 값을 그대로 보이되 status는 `skipped`로 계산한다. 과거 로그는 루틴 원본 변경 뒤에도 저장되어 있지만 현재 회차 규칙 밖의 로그는 집계하지 않는다.

일기는 `/diaries`에서 날짜당 여러 건을 만들 수 있다. `/diary/{date}` POST는 날짜를 ID로 쓰는 호환 저장이며 URL 날짜가 본문보다 우선한다. 같은 날짜의 별도 ID 일기를 덮어쓰지 않는다. 해당 날짜 DELETE도 날짜 키 행 하나만 삭제한다. `/diary/calendar`는 날짜별 실제 일기 개수다. 2026-11-19(PR-07 6단계, 09 Q-07)부터 일기 `mood`는 `good`·`calm`·`tired`·`upset`·`proud` 중 하나이거나 생략해야 하며, 그 밖의 값은 400이다. 화면 문구는 좋음·평온·피곤·속상함·뿌듯함이고, 예전 이모지·한국어 값은 화면이 읽을 때 코드로 바꾼다. 메모 날짜를 생략하면 오늘이 저장되며 할 일 전환은 메모 버전 확인·Task 생성·메모 삭제가 하나의 트랜잭션이다.

머니로그는 KRW 정수다. `type=in`이면 양수, `out`이면 음수, 0은 거부한다. 요약의 expense는 양수, balance는 income-expense다. 페이지 크기와 관계없이 전체 필터 구간을 집계한다. 집중 기록은 mode `pomodoro/stopwatch/free`, duration 1~1440분, startedAt 필수, endedAt은 시작 이후다. 집중 통계는 완료 세션의 실제 timestamp 차이를 분으로 집계한다.

템플릿 적용은 실제 일정 또는 플래너 항목을 생성한다. 2026-11-18부터 일정 템플릿 적용(`/events/templates/{id}/apply`)은 구형 `/events`가 아니라 신형 일정(`/schedules`, `SCHEDULE`)을 만들고 그 레코드(문자열 `id`, `version` 1)를 돌려준다. 이벤트 템플릿은 같은 날짜 내에 끝나야 하고 반복/알람 필드는 저장 메타데이터이며 적용 시 반복 시리즈나 알람 작업을 만들지 않는다. 플래너 캔버스는 개인 singleton이며 컬럼/카드 ID 중복, 없는 컬럼 참조, 잘못된 우선순위·체크리스트를 거부한다. 카드의 assignee/plannerBlock은 참조 메타데이터이고 타인 기록을 변경하지 않는다.

2026-12-28부터 일정 템플릿 만들기(`POST /events/templates`)는 `Idempotency-Key`를 받는다. 같은 키와 같은 본문은 처음 만든 템플릿을 돌려주고, 같은 키와 다른 본문은 409다. 화면은 저장이 확인되지 않은 같은 내용을 같은 키로 다시 보낸다(IMP-109 ⑤).

플래너 회고는 날짜가 ID인 기록이며 `body`와 `version`만 보낸다(제목 필드는 없다). 2026-12-22부터 목록 `GET /planner/reviews?page=&size=`가 있다. 한 번에 최대 100건이고 최근에 만든 순서다. 회고와 캔버스의 PUT은 처음 저장할 때만 version을 생략한다. 이미 저장된 회고·보드가 있는데 version을 생략하면 다른 기기가 먼저 만든 것으로 보고 409를 준다(전에는 400). 카드·컬럼의 `id`는 빈 값이 아닌 문자열이다. 이력서(`/work/resume`)와 자기소개서(`/work/cover-letter`)의 PUT도 같은 규칙이다.

2026-11-16부터 기존 `/planner/items`도 version을 검사한다. 생성은 version 생략 또는 0을 허용하며 응답은 1부터 시작한다. PUT 본문과 PATCH `/{id}/status`·DELETE `/{id}`의 query에 조회한 version이 필요하다. 누락·0 이하 값은 400, 오래된 값과 DB 동시 쓰기 충돌은 409, 타인 항목은 404다. 실제 변경이 없는 동일 값 요청은 버전을 올리지 않을 수 있다. 충돌 후에는 최신 값을 다시 조회하고 사용자의 입력과 비교해야 하며 무조건 재전송하지 않는다. 화면 로컬 저장을 서버로 자동 연결하는 변경은 아니다.

홈/통계는 할 일, 신형 일정 회차(`/schedules`), 개인 플래너, 완료된 실제 기록(`/planner/recordings`)과 완료 집중 세션의 실데이터를 사용한다. 계획 시간은 신형 일정 회차와 ACTUAL이 아닌 플래너 항목의 합계, 실제 시간은 ACTUAL 플래너 항목과 완료된 실제 기록의 합계다. 2026-11-18부터 구형 `/events` 일정은 계획 시간에 더하지 않고, `/home/summary`의 `planner.events`·`planner.routines`는 항상 빈 배열이다(`planner.tasks`는 유지). 루틴은 `routineRecords`, 일정은 `schedules` 필드를 쓴다. 같은 시간 블록을 일정과 플래너에 이중 저장한 경우 자동 중복 제거하지 않는다. 루틴의 예정 시간과 업무 휴가 시간은 이 합계에 자동 가산하지 않는다. `/reports/draft`는 조회한 시간 블록을 텍스트로 조합하는 규칙 기반 초안이며 AI 호출은 아니다.

2026-11-18부터 구형 `/events`(일정 템플릿 `/events/templates` 제외)와 `/routines`는 폐지 예정이다. 일정·루틴의 기준 계약은 `/schedules`·`/schedules/occurrences`·`/routine-records`다. 구형 응답 본문과 동작은 그대로이고, 모든 응답(오류 포함)에 RFC 9745 `Deprecation: @1794960000` 헤더와 `Link: </api/schedules>; rel="successor-version"`(루틴은 `</api/routine-records>`) 헤더가 붙는다. 새 화면 코드는 구형 경로를 호출하지 않는다(`frontend/tests/legacy-schedule-api.test.mjs`). 제거 시점은 별도 작업에서 정한다.

## 업무·공개 범위.

업무 기록의 type은 `연차/반차/외근/출장/이직`이다. 공통 필수는 title/type/owner/startDate/endDate/startTime/endTime이며 시간 역전을 거부한다. owner는 화면의 담당 표시 문자열이고 데이터 소유자는 JWT 사용자다. 반차는 같은 날짜·오전/오후, 연차는 0.5일 단위 leaveDays, 외근/출장은 location, 출장은 expense, 이직은 toCompany/role이 필요하다.

WBS 부모는 같은 사용자의 노드여야 하며 순환·100단계 초과 계층은 거부한다. leaf의 md·progress로 상위 노드의 가중 진행률을 계산하며 부모 md는 별도로 합산하지 않는다. md 합계 0이면 가중 진행률도 0이다. 노드 삭제 시 하위 노드도 삭제한다. 위키 수정 시 이전 payload를 서버 이력으로 보관하고 이력 자체의 수정/삭제는 거부한다. 부모 문서 삭제 시 자식을 상위 부모로 올린다.

업무 기록·위키·WBS·경력·이력서·커리어 활동·지원 기록은 항상 사용자 범위다. 커리어 활동의 `experienceId`는 본인 경력 ID만 받고(없거나 다른 계정이면 400), `links`·지원의 `postingUrl`은 http·https 주소만 저장하며 서버가 호출하지 않는다. 활동 `visibility`는 `private`만 받는다. 친구·커뮤니티·첨부 권한으로 노출하지 않는다. 포트폴리오 공개는 `/work/portfolio-links`에 본인이 소유한 itemIds를 명시하는 방식이다. 32바이트 랜덤 토큰을 한 번 반환하고 DB에는 SHA-256 해시를 저장한다. 7일 후 만료하며 DELETE로 즉시 폐기할 수 있다. 공개 조회는 선택한 PORTFOLIO payload만 반환하며 경력·이력서·업무 기록은 포함하지 않는다. 선택 항목을 삭제하면 링크 응답에서 빠지고 계정이 정지/삭제되면 링크는 404다. `portfolioVisibility=link` 설정만으로 링크가 발급되지 않는다. 포트폴리오 항목에는 PDF·PNG·JPEG·WebP를 붙일 수 있다(`/work/portfolio-attachments`, 파일당 5 MiB·항목당 5개·계정 합계 50 MiB, 확장자와 파일 내용의 형식이 어긋나면 400). 파일은 기본으로 공개 링크에 포함하지 않으며 올린 사람이 파일마다 켠 것만 링크로 내려받을 수 있다. 비밀번호 없는 링크는 `GET /public/portfolios/{token}/attachments/{id}`, 비밀번호 링크는 같은 경로의 `POST`로 받고 이 POST의 틀린 횟수는 `unlock`과 하나로 센다(GET은 404). 내려받기는 항상 `application/octet-stream`·`attachment`로 줘 브라우저가 열어 실행하지 않는다. 알려진 한계: 서버는 PDF 안의 스크립트를 해석하지 않고 내려받기로만 주며, 받은 PDF를 여는 것은 사용자 기기의 뷰어다. 수동 백업(`/user/data/backup`)은 포트폴리오 첨부 파일을 담지 않는다.

## 소셜·관리자·파일 규약.

친구 초대는 서버가 발신자를 결정한다. 수신자만 accept/reject할 수 있고 같은 쌍의 중복 초대는 409다. 차단하면 친구 관계와 자신이 소유한 공유 그룹의 대상 회원 관계를 제거한다. 커뮤니티 차단은 게시글·댓글·랭킹 조회 필터이며 회원을 자동 추방하지 않는다.

그룹은 초대 수락 후 ACTIVE 회원만 상세·회원·파일을 조회한다. 커뮤니티 public은 인증 사용자에게 메타데이터를 제공하고 private은 회원/초대 정보가 없으면 숨긴다. 글·댓글·좋아요·챌린지는 ACTIVE 회원에게만 허용한다. 그룹/커뮤니티 생성자는 owner이며 관리·초대·승인·삭제 권한을 가진다. viewer/editor는 현재 모두 일반 회원 기능을 사용하며 owner 권한을 갖지 않는다. owner는 공간 삭제로만 탈퇴할 수 있다. 정원은 owner 포함 2~500명이며 승인 때도 검사한다.

게시글은 작성자만 수정하고 작성자 또는 공간 owner가 삭제할 수 있다. authorId/name은 서버가 설정한다. 목록의 likes/comments/liked는 실제 관계/댓글에서 조회한다. liked와 챌린지 날짜 인증은 값 설정·중복 인증에 대해 멱등이다. 인증은 챌린지 기간 내 비미래 날짜만 가능하며 랭킹은 인증 일수만 집계하고 개인 업무 정보를 포함하지 않는다. 신고 처리는 현재 ADMIN만 가능하고 REMOVE는 실제 게시글을 삭제하며 감사 기록을 남긴다.

첨부는 multipart로 실제 바이트를 저장한다. 파일당 1바이트~10 MiB, retentionDays는 0~365이고 0은 무기한이다. domain은 memo/diary/event/personal만 허용하며 업무 파일 공유는 거부한다. 개인 파일은 owner, 그룹 파일은 owner 또는 ACTIVE 그룹 회원이 다운로드할 수 있다. 차단 관계의 타인 파일은 숨긴다. 삭제·보관 기간 변경은 owner만 가능하고 만료 파일을 다시 활성화하지 않는다. purge-expired는 본인 소유의 만료 파일만 실제 삭제한다. 다운로드는 attachment/octet-stream/no-store로 응답한다. 파일 목록에는 만료 메타데이터가 남을 수 있지만 만료 파일 바이트는 404다.

관리자 사용자 정지/삭제·역할 변경·강제 로그아웃은 refresh와 이미 발급된 access token을 무효화한다. 자기 ADMIN 권한 제거·자기 삭제는 거부한다. `/api/admin`의 모든 쓰기(항상 503인 결제 환불·재시도 제외)는 관리자 자신의 계정을 잠그고 로그인을 다시 확인해, 로그아웃한 로그인의 남은 access token은 401이고 아무것도 바뀌지 않는다(DEC-193). 문의 접수, 백업 내려받기·미리보기·복원, 내 정보 내보내기, 세션 해지(하나·모두), 비밀번호 변경도 일반 사용자를 포함해 같은 방식으로 확인한다(DEC-199). 계정 만들기(`POST /admin/users`)와 역할 바꾸기(`PUT /admin/users/{id}/roles`)는 본문에 요청하는 관리자의 현재 비밀번호 `currentPassword`가 필수이고, 틀리면 400, 비밀번호 확인과 함께 세어 5번 틀리면 15분 403이다(DEC-191). 관리자 역할이 있는 계정을 다시 ACTIVE로 바꾸는 `PUT /admin/users/{id}`(DEC-194)와 다른 관리자의 2단계 인증 초기화 `POST /admin/users/{id}/2fa-reset`(DEC-195)도 같은 방식으로 확인한다. 비밀번호 변경도 앞서 준 토큰을 모두 무효로 하고, 바꾼 기기에만 새 access·refresh 토큰을 `data`로 돌려준다(DEC-174). 비밀번호는 기존 정책인 8~72자·공백 금지(앞뒤 공백도 잘라 내지 않고 거절)·영문/숫자/특수문자 중 2종 이상을 적용하고, UTF-8로 72바이트를 넘으면(한글은 한 글자가 3바이트) 400이다. 세션 하나 삭제는 그 로그인의 refresh token을 모두 폐기하며 access token은 TTL까지 유지될 수 있다(위의 로그인을 다시 확인하는 요청은 401). 전체 세션 삭제는 auth_version으로 즉시 무효화한다.

## 설정·검색·내보내기.

설정 section은 `general/categories/notifications/share-visibility/theme-sticker/appearance/mode-profiles/form-style/dashboard/stats-portlets/automation/ai/work-privacy/security/widgets/integrations/career`만 허용한다. `career.goal`은 커리어 목표 4종만, `share-visibility.rankingVisible`은 참·거짓만 받는다. `rankingVisible`이 false인 회원은 다른 회원의 챌린지 랭킹 응답에서 빠진다(PR-19 UF-136). 본문은 `{value:object|array,version?}`다. 중첩 위치에서도 apiKey/password/secret/cardNumber/accessToken/refreshToken 필드를 거부한다. 2FA 활성화는 제공자 미설정 상태에서 503이다. UI 설정과 관리자 설정 저장은 서버 작업 스케줄·인프라 제한을 적용하는 명령이 아니다.

`categories`의 `value`는 `{items:[{id,label,color,subs}]}`만 받는다(FD-72). 항목은 30개까지다. `id`는 영문·숫자·`-` 1~40자, `label`은 앞뒤 공백 없는 1~60자이고 둘 다 겹칠 수 없다. `color`는 `slate/sage/ochre/rose/violet/teal` 중 하나, `subs`는 겹치지 않는 하위 이름 20개까지(각 60자)다. 어긋나면 400이다. 다른 곳에서 먼저 저장했으면 version 없는 저장도 400이 아니라 409다. 기록은 분류를 이름으로 저장하므로 이름을 바꾸거나 지워도 기존 기록은 그대로다.

`GET /search`의 `types`는 선택이며 쉼표로 잇거나 여러 번 보낸다. 값은 소문자 `schedule, routine_record, diary, memo, dday, money, review, work_record, wiki, wbs, career, portfolio, report, career_activity, job_application, task, routine, event`다. 보내지 않으면 전부 찾고, 빈 값이나 모르는 값은 400이다. 고른 종류만 읽으며 `total`과 쪽 나누기는 거른 뒤에 계산한다. 검색은 제목·이름·본문을 본다. 지원 기록의 회사명과 경력의 역할, 경력 활동의 태그 칸은 찾지 않는다. `/search/tags`는 `types`를 받지 않는다.

`/stat/*`의 실제·집중 시간 분류는 읽을 때 원본 할 일·일정의 지금 분류에서 정한다. 원본이 없거나 지워졌거나 비어 있으면 `미분류`다. 원본 분류를 바꾸면 지난 통계도 바뀌고, 백업에서 복원한 실제 기록은 원본 연결이 없어 `미분류`다.

프로필은 실제 users의 nickname/timeZone을 수정하고 intro/mode는 개인 설정으로 저장한다. 개인 검색은 본인의 새로운 기록·업무·레거시 할 일·루틴과 현재 ±1년의 레거시 일정을 조회한다. 별도의 채팅 검색은 기존 채팅 API를 이용한다. 커뮤니티 전체 내용은 개인 검색에 포함하지 않는다. 태그는 본문/제목 해시태그와 일기·메모의 tags 배열에서 추출한다.

`/user/data/export`는 프로필과 본인 소유의 feature_record JSON을 반환한다. 기존 task/event/routine/planner 테이블과 파일 바이트, 시스템 소유 커뮤니티 데이터는 포함하지 않는다. 전체 계정 백업 또는 PDF/Excel 렌더링 API로 취급하지 않는다.

## 저장 구조·실행·검증 한계.

`db/workspace/V6__frontend_feature_records.sql`은 feature_record/member/friend/block/file 테이블, planner_item.user_id, users.auth_version을 추가한다. 이전 소유자 없는 planner 행은 숨기며 임의로 사용자에게 귀속하지 않는다. 실제 로컬 DB에는 이번 작업에서 migration을 실행하지 않았다. 기존 DB 백업·Flyway 이력 확인 뒤 정상 기동 과정에서 적용해야 한다. Flyway clean은 비활성화 상태를 유지한다.

`V7__planner_item_version.sql`은 기존 planner_item 행에 내부 version 0을 추가한다. 공개 응답은 내부 값+1이다. 적용 순서와 호환성은 [우선 구현 기록](../../agent/records/2026-11-16-검토보고서-우선구현/context-notes.md)을 따른다. 버전을 보내지 않는 이전 변경 클라이언트는 400을 받으므로 소비자도 함께 갱신해야 한다.

feature_record는 사용자·종류·ID 복합키와 검증된 JSON payload를 사용한다. 서비스가 트랜잭션과 버전 비교를 수행하며 타인 owner로 저장하지 않는다. 목록/집계는 현재 사용자의 기록을 읽은 뒤 메모리에서 필터링한다. 소규모 현재 기능을 위한 구현이며 대량 데이터에서는 전용 정규화 테이블·SQL 필터·페이지 처리로 전환해야 한다. 파일 바이트도 DB에 저장하므로 추후 스토리지 제공자가 결정되면 저장 어댑터를 교체한다. 별도 예약 purge·외부 알림 워커는 없다.

기존 backend `.env` 예시와 application.yml의 DB/JWT/CORS 구성을 사용한다. 비밀값은 커밋하지 않는다. Windows 실행은 다음과 같다.

```powershell
cd backend
.\gradlew.bat bootRun
```

실행용 JAR은 `backend/build/libs/`에 생성한다. Java 테스트는 H2와 mock 계정 저장소를 사용하는 범위 테스트, 기존 서비스 단위 테스트, MockMvc 계약 테스트다. 운영 MySQL·Redis·외부 제공자 E2E 검증 또는 모든 277개 route의 HTTP 검증을 주장하지 않는다. 정확한 통과 명령과 테스트 개수는 [검증 기록](verification.md)에 남긴다.

문서 재생성과 대조 명령은 다음과 같다.

```powershell
cd frontend
node scripts/frontend-api-contract.mjs
node scripts/frontend-api-contract.mjs --check
npm run docs:api
node scripts/api-inventory.mjs --check
node --test tests/frontend-api-contract.test.mjs
```

상세 문서와 OpenAPI는 소스에서 생성한다. 새 Map 본문이 계약 없이 추가되거나 OpenAPI 참조가 누락되면 생성기가 실패한다. 개별 필드의 조건부 정책은 이 규약과 FeatureInput을 함께 확인한다.
