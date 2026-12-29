# 콘텐츠·알림·조회 운영 보완 설계

## 1. 상태

- 상태: 설계(구현 전)
- 작성일: 2026-12-29
- 기준 커밋: `7c2e353f`
- 결정 번호: DEC-356~DEC-362. Flyway: V34(FAQ 첫 자료). 실제 번호는 구현 때의 다음 빈 번호다.
- 경로 약어: `BE` = `backend/src/main/java/kr/timebar/diary`, `FE` = `frontend/src`

## 2. 의도·목표·제외 범위

| 대상 | 목표 |
|---|---|
| IMP-034 (4) | 관리자가 FAQ를 고치고, 문의 답변을 FAQ 초안으로 옮긴다(DEC-32) |
| IMP-035 (12) | 영어 화면에서 서버 알림 제목이 영어로 보인다 |
| IMP-036 (6) | 더는 처리할 수 없는 알림이 새로고침·다른 기기에서도 그렇게 보인다 |
| IMP-040 (6) | 루틴 이력을 한 번의 요청으로 읽는다 |
| IMP-040 (11) | 공지 노출 기준을 정한다(결과: 지금 그대로, DEC-361) |
| IMP-041 (a-1) | 계정의 오늘을 모를 때 로컬 루틴 이전이 다른 날짜를 저장하지 않는다 |
| IMP-061 (7) | 휴가를 찾으려고 업무 기록을 모두 읽지 않는다 |
| IMP-125 일부 | 검색어·비슷한 질문의 입력 기준, 채택·댓글 알림 기준, 작성자 이름 링크 |

제외: FAQ 효과 측정, FAQ 분류, IMP-034의 나머지 항목, IMP-040의 (6)(11) 밖, IMP-041의 (c)(e), IMP-125의 나머지(글자 수 세기, 결합 이모지, 연락처 안내, 닫힌 계정 조건, 신고 색인·정리, 채택 답변 표시, 쓰던 글 보존, 포커스, 도움됐어요 취소, 오류 코드, 시험 보강), 메일·푸시, 새 의존성.

## 3. 지금 상태(코드 확인)

- FAQ는 코드의 정적 6개다(`FE/features/support/faq.mjs:2`, 화면 `FE/views/settings/SettingsSupportView.vue:59`). 로그인하지 않아도 보인다.
- 콘텐츠는 `FeatureType.CONTENT`(`BE/feature/FeatureType.java:63`)이고 관리 권한은 `ADMIN_CONTENT`(`BE/operations/AdminService.java:328`), 문의는 `ADMIN_OPS`(`:221`)다. 콘텐츠 조회는 `GET /api/content`다(`BE/operations/SupportController.java:38`). FAQ 공개 조회는 정한 칸만 준다.
- 서버 알림은 한국어 `title`만 저장한다. 값이 끼는 제목은 `BE/records/DueReminders.java:80,83,99,109,132`, `BE/mentor/MentorExpiryReminders.java:41`, `BE/social/TeamResultService.java:110`에 있다. 화면 번역은 한국어 원문이 키다(`FE/store/locale.js:66`, `FE/features/i18n/translate.mjs`).
- 알림 처리의 409 표시는 탭 메모리다(`FE/features/notifications/notificationClient.mjs:61-72`, `FE/store/people.js:126-139`). 처리 검사는 `BE/records/NotificationActions.java:41`이다.
- 루틴 화면의 이력은 `FE/features/records/routineStore.mjs`와 `BE/records/ScheduleService.java`가 다룬다. 요청당 계정·루틴·완료 기록을 한 번씩만 읽어야 한다.
- 공지 노출은 요청 계정의 오늘로 가른다(`BE/operations/SupportController.java:33`, DEC-91). 관리자 화면의 상태 표시는 서울 날짜다(`FE/views/admin/AdminNoticesView.vue:17`).
- 로컬 루틴 이전(`routineStore.mjs:200-215`)은 계정 정보를 확인한 뒤의 오늘 날짜를 써야 한다.
- 휴가 조회는 `BE/work/WorkLogService.java`다. 휴가 후보만 서버로 옮겨 해석해야 한다.
- 선배 2편은 `BE/mentor/MentorContentService.java`와 `FE/components/mentor/MentorAuthor.vue`다. 검색어·비슷한 질문 제목은 서버가 길이를 제한하고, 답글·채택 알림은 겹치지 않게 만들며, 작성자 링크는 공개 프로필이 있을 때만 만든다.

## 4. 검토한 방식

| 주제 | 방식 | 고른 것과 이유 |
|---|---|---|
| FAQ 첫 자료 | (가) 관리자 '기본 질문 가져오기' 단추 (나) Flyway로 6개를 넣음 | (나). (가)는 관리자가 새 질문 하나를 먼저 공개하면 기본 6개가 사라진다 |
| 알림 언어 | (가) 만들 때 계정 언어로 저장 (나) 한국어 제목 + 키·값 저장, 화면이 번역 (다) 화면이 제목 글을 해석 | (나). 언어를 바꿔도 맞고 기존 사전을 그대로 쓴다 |
| 낡은 알림 | (가) 409 뒤 따로 저장 (나) 목록을 읽을 때 계산 | (나). 저장이 없어 되돌리기(쉬는 날 해제, 완료 취소)가 저절로 맞는다 |
| 휴가 조회 | (가) 별도 표 (나) JSON 생성 열 (다) `payload LIKE`로 종류를 추림 | (다). 표·마이그레이션이 없고, 쓰기·휴지통·탈퇴 정리와 맞출 것이 없다 |

## 5. 결정

사용자 결정(이전에 정한 것을 따름): DEC-32(콘텐츠 관리에 FAQ 종류), DEC-95·DEC-96(계정 정보 실패 때 루틴 처리). 이번 문서의 새 사용자 결정은 DEC-361 하나다. 나머지는 모두 **작업자 판단(사용자 검토 전)**이다.

### DEC-356 FAQ를 서버가 관리한다

- `CONTENT`의 종류에 `FAQ`를 더한다. `title`=질문, `body`=답, `live`=공개. 칸 `titleEn`, `bodyEn`, `order`(정수 0~999, 기본 100)를 더하고 서버가 형식을 검사한다. `where`는 FAQ에서 쓰지 않는다. `contentBody`(`FE/features/admin/contentClient.mjs`)는 `titleEn`·`bodyEn`·`order`를 함께 보낸다(`order` 0 포함). 편집 창의 초기값에도 세 값을 담는다.
- V34가 지금의 6개를 고정 ID(`faq-storage`, `faq-integrations`, `faq-plan`, `faq-delete-account`, `faq-reply`, `faq-private-info`), 순서 10~60, 영어 문구(지금 사전)와 함께 공개 상태로 넣는다. 문구는 구현 시점의 `faq.mjs`를 옮긴다.
- 사용자 화면은 새 공개 조회 `GET /api/faq`를 읽는다. 로그인 전에도 읽는다. 응답 칸은 정한 것만 준다. `GET /api/content`는 FAQ를 빼고 준다.
- 서버가 빈 목록을 주면 "등록된 질문이 없어요"를 보인다. 읽기에 실패하면 `faq.mjs`의 정적 목록을 보이고 "기본 안내를 보여 드려요"를 적는다.
- 영어 화면은 `titleEn`·`bodyEn`을 쓰고 비었으면 한국어를 `lang="ko"`로 보인다.
- 게시 규칙: 근거가 확인되지 않은 약속(삭제 기간, 환불 기한, 답변 시한)은 올리지 않는다. 자동 판정하지 않고 편집 창에 안내한다.
- 공개 확인: FAQ를 공개 상태로 만드는 모든 경로(목록의 '공개로 바꾸기', 편집 창의 공개 저장, 공개 중인 글의 수정 저장)는 질문·답 전문(영어가 있으면 함께)을 보이는 확인 창(`TbModal`, 긴 글은 창 안에서 스크롤)을 거친다. 취소하면 저장하지 않고 입력을 유지한다.

### DEC-357 문의에서 FAQ 초안 만들기

- 관리자 1:1 문의의 답변이 저장된 문의에 'FAQ 초안 만들기'를 둔다. 콘텐츠 관리 권한이 있는 관리자에게만 보인다. 권한은 넓히지 않는다. 서버는 기존 `require(CONTENT)`로 막는다.
- 창에서 **질문은 빈칸**(관리자가 새로 씀), 답은 저장된 답변으로 채운다. 문의 제목·본문·문의자·문의 ID는 옮기지 않는다.
- 저장은 항상 비공개(`live:false`)다. 공개는 콘텐츠 관리에서 따로 켠다. 초안을 저장하기 전에 "답에서 이름·이메일 등 개인 정보를 지웠어요"를 확인받는다. 확인하지 않으면 저장 단추를 쓸 수 없다.

### DEC-358 알림 제목의 언어

- 값이 끼는 알림은 `title`(한국어, 지금 그대로)에 `i18n: {key, args}`를 더해 저장한다. `key`는 자리표시가 든 한국어 원문이다. 선배 2차 설계의 `7일 넘게 답을 기다리는 질문이 {n}개 있어요`도 여기에 든다.

| 키 | 만드는 곳 |
|---|---|
| `‘{name}’ 마감이 {time}이에요` | DueReminders(할 일 시각) |
| `‘{name}’ 오늘 마감이에요` | DueReminders(할 일) |
| `‘{name}’ 지원 마감이 {date}이에요` / `‘{name}’ 면접이 {date}이에요` | DueReminders(지원) |
| `‘{name}’ D-Day가 {date}이에요` | DueReminders(D-Day) |
| `오늘 ‘{name}’ 루틴 {time}` | DueReminders(루틴) |
| `선배 인증이 {date}에 만료돼요.` | MentorExpiryReminders |
| `'{group}'의 팀 결과물 '{title}' …`(승인·승인 취소 두 문장) | TeamResultService |

- `args`의 날짜는 ISO(`yyyy-MM-dd`), 시각은 `HH:mm` 글자로 저장한다. 영어 화면은 `tr` 전에 언어에 맞게 날짜를 꾸민다. 한국어 화면은 저장된 `title`을 그대로 보인다. 읽음 처리(`RecordService.setRead`)는 `payload`를 복사해 `i18n`을 지키고, `fromServer`에는 `i18n`·`closed`를 더한다.
- 서버는 키를 한 클래스(`BE/records/NotificationText.java`)에 모은다. 프런트 시험이 그 파일의 키가 영어 사전에 있는지 확인한다.
- 고정 문장 알림(SocialService, AdminService, MentorContentService, MentorReviewService, MentorReportService의 조합 문장, MentorEvidenceSweep)은 서버를 바꾸지 않고 `tr(title)`이 찾도록 사전에 빠진 문장을 더한다.
- 영어 화면은 `i18n`이 있으면 `tr(key, args)`, 없으면 `tr(title)`을 쓴다. 검색·접근 가능한 이름도 같은 값을 쓴다. 이미 저장된 값이 끼는 알림은 한국어로 남는다.
- 앞으로 더하는 알림(일정 시작 전 알림, 일정 초대 등)도 값이 끼면 `i18n`을 넣는다.

### DEC-359 처리할 수 없는 알림은 읽을 때 계산한다

- `GET /api/notifications`가 처리 대상이 있고, `handled`가 없고, 기간이 남은 행에 `closed`를 붙인다. 저장하지 않는다.

| `closed` | 조건 | 화면 문구 |
|---|---|---|
| `done` | 할 일이 완료, 또는 루틴의 오늘 완료 | 이미 완료했어요 |
| `skipped` | 루틴의 오늘이 쉬는 날 | 오늘 건너뛰었어요 |
| `gone` | 할 일·루틴이 지워짐 | 지워져서 처리할 수 없어요 |
| `otherDay` | **루틴만.** 알림 날짜가 계정의 오늘이 아니거나 오늘 회차가 아님 | 오늘 회차가 아니에요 |

- 이 표가 `NotificationActions`·`completeFromReminder`의 계속되는 거부 이유를 덮는다. 버전 충돌은 일시적이라 표시하지 않고 다시 누를 수 있다.
- 처리 대상이 있고 미처리·기간 안인 행만 계산한다. 계정의 오늘은 한 번, 할 일·루틴·완료 기록은 모아서 읽는다.
- 읽음·처리 응답에는 `closed`가 없으므로 화면은 행을 바꿀 때 이전 값을 유지한다.
- `closed`가 있으면 처리 버튼 대신 문구를 보인다. 완료 취소·쉬는 날 해제·휴지통 복원 뒤에는 다음 읽기에서 버튼이 돌아온다(DEC-81 유지).
- 409를 받으면 안내를 남기고 목록을 다시 읽는다. 탭 메모리의 `staleIds`는 없앤다. 쉬는 날 366개 한도의 400은 지금 그대로다.
- `actOnNotification`의 처리 순서를 `notificationClient.mjs`의 함수로 옮겨 `node --test`로 시험한다. `people.js`는 상태만 넘긴다.

### DEC-360 루틴 이력 일괄 조회와 휴가 조회

- `GET /api/routine-records/history?from&to`가 모든 루틴의 수치와 **`to`까지 최근 28일** 항목을 준다. 화면이 쓰는 것은 최근 4주·7일·오늘과 서버가 계산한 연속 기록이다. 기간 제한은 단건과 같다(최대 367일).
- 서버는 요청당 계정·하루 기준 1번, 루틴 1번, 완료 기록 1번을 읽는다. 계산은 단건과 같은 함수를 쓴다.
- 화면은 이력을 읽어야 하는 루틴(없거나 날짜가 바뀐 루틴)이 둘 이상이면 일괄, 하나면 단건을 부른다. 일괄 응답에 없는 루틴은 단건으로 읽는다. 일괄이 404면(옛 서버) 루틴마다 단건 API로 읽는다. 그 밖의 실패면 요청한 루틴 모두를 읽기 실패로 두고 '다시 불러오기'가 일괄을 다시 부른다.
- 단건 API는 그대로 둔다. `2026-12-29-history-labor-design.md`의 이력 화면이 쓴다.
- 휴가: `store.candidates(user, WORK_RECORD, "연차"|"반차"|"휴무", null)` 세 번으로 추린 뒤 지금처럼 `type`(각 검색어와 같은 것)·기간으로 거른다. 새 저장소 코드가 없다. DB는 여전히 그 계정의 업무 기록 행을 훑지만 서버로 옮겨 해석하는 행은 휴가 후보뿐이다. `shortcut:` 주석을 이 한계로 고친다.

### DEC-361 공지 노출 기간은 지금 그대로

- **사용자 결정(2026-12-29):** 공지의 노출 시작·종료일은 보는 사람의 날짜로 판단한다. DEC-91 그대로이며 서울 날짜로 통일하는 안은 채택하지 않는다.
- 코드·API·저장 변경은 없다. 같은 공지가 시간대에 따라 다른 순간에 열리고 닫히는 것을 받아들이고, backlog IMP-040 (11)은 이 결정으로 닫는다.

### DEC-362 로컬 루틴 이전과 선배 2편의 운영 기준

**로컬 루틴 이전(IMP-041 (a-1)).** 계정 정보를 기다린 뒤 상태가 실패이면, 오늘 날짜가 필요한 루틴(`done`이거나 `startDate`가 없음)은 만들지 않고 브라우저에 남긴다. 나머지는 옮긴다. `startDate`가 없는 항목은 처음 만들기 요청 전에 정한 날짜를 로컬 항목에 저장해, 재시도에도 같은 값을 보낸다(같은 멱등 키에 다른 본문은 409, `BE/common/IdempotencyKeys.java:62`). 오류 `kind`를 `invalid`로 해 이전 안내(`FE/features/records/localMigration.mjs:81`)에 "계정 정보를 불러오지 못해 일부 루틴을 옮기지 않았어요. 다시 불러온 뒤 옮겨 주세요."를 보인다. backlog가 사용자 결정을 요구하므로 검토 대상이다. 다른 선택: 루틴 전체를 보류 / 지금 그대로.

**검색어·비슷한 질문(IMP-125).**

- 검색어 `q`: 앞뒤 공백을 빼고 100자(코드 포인트)까지. 넘으면 400.
- 비슷한 질문 `title`: 제목 한도(100자)까지. 낱말은 2자 이상, 대소문자를 구분하지 않고 중복을 뺀 앞의 5개. 넘으면 400(화면은 추천만 비운다).
- 검색어는 저장하지 않는다. 배포 Nginx 접근 기록은 질의 문자열을 남기지 않는다(`infra/deploy/nginx.conf:7-11`).

**알림.**

- 답변·댓글: 같은 질문 링크와 같은 제목의 **읽지 않은** 알림이 있으면 새로 만들지 않는다(`store.candidates`를 링크로 추린 뒤 링크·제목·`read` 확인). 읽은 뒤의 새 답글은 다시 알린다.
- 채택: 알림 ID를 `mentor:accepted:{replyId}`로 정해 있으면 만들지 않는다. A→B→A로 바꿔도 A는 한 번만 받는다. 사용자가 그 알림을 지운 뒤 다시 채택하면 다시 온다.
- 만들기 전에 조회한다. 중복 키 오류를 잡는 방식은 쓰지 않는다. 같은 질문의 답글은 글 행 잠금(`MentorContentService.java:240`)으로 순서대로 처리된다.

**작성자 링크.** 작성자 정보에 `profile: true`를 더한다. 조건은 공개 프로필 조회(`MentorProfileService.java:86-92`)와 같다: 승인(만료 포함), 프로필 `PUBLIC`, 소개·주제 있음, 활성 계정(탈퇴 신청 중 제외). 익명·질문자·닫힌 계정에는 붙이지 않는다. 회사 이름 표시 조건은 바꾸지 않는다. 화면은 `profile`일 때만 링크를 만들고 배지는 지금처럼 보인다.

## 6. 화면

새 화면은 없다. 기존 부품과 토큰을 쓴다.

| 화면 | 변화와 상태 |
|---|---|
| 고객지원 FAQ | 로딩 "자주 묻는 질문을 불러오는 중이에요."(`role="status"`). 빈 목록·실패는 DEC-356. 접기 단추의 `aria-expanded`·키보드 동작 유지 |
| 콘텐츠 관리 | 종류에 FAQ. 공개 전 전문 확인 창(DEC-356, 초점 가두기·Esc 취소·닫은 뒤 누른 단추로 초점). 편집 창에 질문·답(필수), 영어 질문·답(선택), 순서(숫자). 위치 메모는 숨김. 저장 실패·409·권한은 지금 흐름 |
| 1:1 문의 | 답변 창의 'FAQ 초안 만들기' → 초안 창(질문 빈칸 필수, 답 채움, 개인 정보 확인 체크 필수). 저장 중 잠금, 실패하면 입력 유지, 성공 안내 뒤 포커스를 누른 단추로 |
| 알림함·헤더 패널 | 처리 버튼 자리에 `closed` 문구(글자 배지, 색만으로 구분하지 않음). 버튼이 사라져 포커스를 잃으면 그 행의 링크로 옮긴다 |
| 로컬 이전 안내 | 기존 실패 사유 줄 |
| 선배 글 | 링크 유무만 바뀜 |

390px·320px: FAQ 질문과 알림 문구는 줄바꿈하고 가로 넘침이 없어야 한다. 관리자 편집 창의 입력은 한 열로 쌓인다.

| 한국어 | English |
|---|---|
| 자주 묻는 질문을 불러오는 중이에요. | Loading frequently asked questions. |
| 등록된 질문이 없어요. | No questions yet. |
| 지금은 목록을 불러오지 못해 기본 안내를 보여 드려요. | We couldn't load the list, so here is the basic guide. |
| FAQ 초안 만들기 | Create FAQ draft |
| 답에서 이름·이메일 등 개인 정보를 지웠어요 | I removed names, emails and other personal details from the answer |
| 이 질문과 답을 누구나 볼 수 있게 공개할까요? | Publish this question and answer for everyone to see? |
| 근거가 확인되지 않은 기간·환불·답변 시한은 적지 마세요. | Don't promise unverified periods, refunds or reply times. |
| 이미 완료했어요 | Already completed |
| 오늘 건너뛰었어요 | Skipped today |
| 지워져서 처리할 수 없어요 | Deleted, so it can't be handled |
| 오늘 회차가 아니에요 | Not today's occurrence |
| 계정 정보를 불러오지 못해 일부 루틴을 옮기지 않았어요. 다시 불러온 뒤 옮겨 주세요. | We couldn't load your account, so some routines weren't moved. Reload it and try again. |
| 검색어는 100자까지 써 주세요. | Search terms can be up to 100 characters. |

## 7. API

| 방법·경로 | 권한 | 변화 |
|---|---|---|
| `GET /api/faq` | 없음(GET만 공개) | 새로. `[{id,title,body,titleEn,bodyEn,order}]`, `live`인 FAQ만, `order`→만든 순. `SecurityConfig`에 이 경로·방법 하나만 더한다 |
| `GET /api/content` | 로그인 | FAQ 종류를 뺀다 |
| `/api/admin/content` | `ADMIN_CONTENT` | `titleEn`,`bodyEn`,`order` 허용 |
| `GET /api/notifications` | 본인 | 행에 `i18n`(저장), `closed`(계산) |
| `GET /api/routine-records/history?from&to` | 본인 | 새로. `{items:[{routineId,items,done,total,skipped,rate,streak,best}]}` |
| `GET /api/mentor/posts`, `/questions/similar` | 기존 | 길이 초과 400 |
| 선배 글·답글 응답의 `author` | 기존 | `profile` 추가 |

`docs/api`와 `frontend/scripts/frontend-api-contract.mjs`를 함께 고친다. 관리자 호출은 `FE/features/admin`에만 두고 사용자 앱 번들에 넣지 않는다.

## 8. 저장

- **V34** `db/workspace/V34__faq_seed.sql`: `feature_record`에 `owner_id='__system__'`, `kind='CONTENT'` 6행을 넣는다. 새 표·열은 없다. MySQL과 H2에서 같은 `INSERT`가 돌아야 한다. 작은따옴표는 겹쳐 쓰고 `payload`에 역슬래시를 쓰지 않는다(두 DB의 해석이 다르다). `docs/database/current-database.md`와 `db/workspace/README.md`에 적는다.
- 알림 `i18n`은 `payload` 칸이다. `args`에는 그 계정 알림에 이미 든 이름·날짜만 넣는다.
- 계정 삭제: 알림은 지금처럼 `feature_record`와 함께 지워진다. FAQ는 운영 자료라 남는다. 게시 규칙상 개인 정보를 담지 않는다.
- 내려받기·백업: 알림 내보내기에 `i18n`이 함께 나간다. `closed`는 저장하지 않는다. DB 백업에 FAQ가 든다.
- 휴지통: 대상이 아니다. FAQ 삭제는 기존 콘텐츠 삭제 확인을 쓴다.

## 9. 구현 범위

### 고칠 파일

| 영역 | 파일 |
|---|---|
| FAQ | `BE/feature/FeatureType.java`·`FeatureInput.java`, `BE/operations/SupportController.java`, `BE/security/SecurityConfig.java`, V34, `FE/features/support/faq.mjs`(대체용으로 남김), `FE/views/settings/SettingsSupportView.vue`, `FE/features/admin/contentClient.mjs`, `FE/views/admin/AdminContentView.vue`·`AdminCsView.vue` |
| 알림 | `BE/records/NotificationText.java`(새)·`DueReminders.java`·`NotificationActions.java`·`RecordActionsController.java`, `BE/task/TaskService.java`(읽기), `BE/mentor/MentorExpiryReminders.java`·`MentorNotices.java`·`MentorContentService.java`, `BE/social/TeamResultService.java`·`SocialService.java`(`notify` 값), `FE/features/notifications/notificationClient.mjs`, `FE/store/people.js`, `FE/views/home/NotificationsView.vue`, `FE/components/SidePanel.vue`, `FE/features/i18n/dictionary.mjs` |
| 루틴 | `BE/records/ScheduleController.java`·`ScheduleService.java`, `FE/features/records/routineStore.mjs` |
| 휴가 | `BE/work/WorkLogService.java` |
| 선배 | `BE/mentor/MentorContentService.java`·`MentorView.java`, `FE/components/mentor/MentorAuthor.vue` |
| 문서 | `docs/api`, `docs/database/current-database.md`, 설계 12(DEC-356~362)·17(3-2절 상태), backlog의 해당 항목 |

### 시험

- 서버: `GET /api/faq`가 비로그인에 정한 칸만 주고 비공개를 뺀다 / 다른 메서드는 막힌다 / `GET /api/content`에 FAQ가 없다 / V34를 H2에 적용해 6행을 읽는다(`FeatureTestConfig`의 스크립트 목록은 시험마다 필요한 때만) / `closed` 네 값과 다른 계정 자료 비노출 / 일괄 이력이 단건과 같은 수치이고 완료 기록을 1번 읽는다 / 본문에 '연차'가 든 일반 기록이 휴가에 섞이지 않는다 / 길이 400 / 답글 2건에 읽지 않은 알림 1건, A→B→A 채택 알림 / `profile` 조건(비공개·빈 프로필·익명).
- 프런트: 사전에 모든 알림 키가 있다 / `i18n` 유무의 제목 / `closed`면 버튼 없음, 409 뒤 다시 읽기 / 일괄·단건 선택과 실패 상태, 일괄 404면 단건으로 읽기 / FAQ 공개·숨기기 뒤 `titleEn`·`bodyEn`·`order` 유지 / 공개 확인 창에서 취소하면 요청 없음, 초안 개인 정보 확인 전에는 저장 불가 / 이전 재시도(날짜가 바뀐 뒤 포함)가 같은 `startDate`를 보냄 / 계정 정보 실패 때 `done`·시작일 없는 루틴은 `create`를 부르지 않음(LA·오클랜드 두 방향) / FAQ 로딩·빈·실패 대체.
- 브라우저: 1440·390·320px에서 한·영 FAQ, 알림 배지, 콘텐츠 관리 FAQ, 문의→초안.

### 수용 기준

1. 관리자가 FAQ를 고치고 전문을 확인한 뒤 공개하면 로그인 전 화면에도 보이고, 비공개로 바꾸면 사라진다.
2. 문의에서 만든 초안은 개인 정보 확인 뒤에만 저장되고 비공개이며 문의자 글이 저절로 옮겨지지 않는다.
3. 영어 화면에서 새 알림 제목이 영어다(사용자가 쓴 이름은 그대로).
4. 다른 화면에서 끝낸 할 일·루틴의 알림은 처음 열 때부터 처리 버튼이 없다.
5. 루틴 N개 화면의 첫 이력 요청이 1번이다.
6. 계정 정보를 못 읽은 상태의 이전이 오늘 날짜가 필요한 루틴을 남긴다.
7. 공개 프로필이 없는 작성자 이름은 링크가 아니다.

### 배포와 되돌리기

- 서버를 먼저 배포한다(새 화면은 새 API와 `profile`이 필요하다). 옛 화면은 새 칸을 무시한다. 새 화면이 옛 서버를 만나면 루틴 이력은 단건으로 읽는다.
- 낮은 Flyway 번호가 나중에 병합되면 검증이 실패하므로 V22~V33을 쓰는 묶음 뒤에 병합하거나 구현 때 번호를 다시 매긴다.
- 되돌릴 때는 화면을 먼저 되돌린다. FAQ 행은 남겨 둔다. 옛 서버의 `GET /api/content`는 FAQ 행도 주지만 화면은 종류로 걸러 읽는다. 옛 관리자 화면에는 FAQ 탭이 없다.

### 앞 설계에서 고칠 문장

- `2026-12-29-automation-bugreport-design.md`의 파일 표는 `faq.mjs`의 근거 메모를 고친다고 적는다. 그 묶음이 먼저면 V34가 고친 문구를 옮긴다. 이 문서가 먼저면 `faq-private-info` 행을 그 묶음의 마이그레이션이나 관리자 편집으로 고친다("자동으로 보내지지 않아요"가 사실과 달라지기 때문).
- `2026-12-29-admin-moderation-design.md` 9절의 "(4) 편집 FAQ 제외"는 이 문서가 맡는다. `AdminCsView.vue`·`SettingsSupportView.vue`를 함께 고치므로 그 묶음과 `automation-bugreport` 뒤에 구현한다.
- `2026-12-29-gap-followups-design.md` 5절의 "저장한 알림 제목은 다른 서버 알림처럼 한국어다"는 이 문서 뒤에는 "한국어 `title`에 DEC-358의 `i18n`을 더한다"로 바꾼다. 그 제목의 키는 내 일정 `‘{name}’ {date} {time} 시작`, 초대 일정 `초대받은 일정 {date} {time} 시작`이다. 일정 시작 알림에는 처리 버튼이 없어 `closed` 대상이 아니다.

## 10. 남은 확인

- **사용자 확인:** DEC-362의 로컬 루틴 이전 방식.
- 로컬 루틴의 `done`은 날짜 없이 저장된다(`routineStore.mjs:104-106`). 며칠 전에 켠 값도 이전 때 오늘 완료가 될 수 있다. 날마다 되돌리는 곳은 찾지 못했다. 이번 범위에 넣지 않았고, 구현 때 재현해 backlog에 올린다.
- 확인 안 함: 관리자 화면에서 콘텐츠 관리 권한을 판별하는 방법(최고 관리자 포함), MySQL에서의 V34 적용.
- 루틴이 수백 개인 계정의 일괄 응답 크기는 재지 않았다.
