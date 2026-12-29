# 빈 곳 보강 설계: 일정 시작 알림, 정지 계정의 같이 하기, 프로필 사진 공개, 하위 카테고리, 휴지통 추가 대상

- 상태: 설계(구현 전). 작업자 판단은 사용자 검토 전이다.
- 작성일: 2026-12-29
- 기준 커밋: `7c2e353f`
- 결정 번호: DEC-369~DEC-375
- Flyway: V36 `db/workspace/V36__task_subcategory_photo_scope.sql`(실제 번호는 구현 때 다음 빈 번호)
- 앞 설계: `settings-persistence`, `people-connect`, `admin-moderation`, `focus-together`, `photo-trash`(모두 `2026-12-29-*-design.md`). 먼저 구현한 뒤 이 설계를 얹는다.

경로 줄임: `FE/` = `frontend/src/`, `J/` = `backend/src/main/java/kr/timebar/diary/`.

## 1. 의도·목표·제외 범위

앞 설계 사이에 남은 다섯 곳을 채운다.

1. 일정이 시작하기 전에 앱 안 알림을 준다.
2. 커뮤니티 이용이 정지된 계정은 커뮤니티 방의 '같이 하기'에 참여하지 못한다.
3. 프로필 사진을 닉네임이 보이는 곳에 함께 보인다. 차단한 사이에는 보이지 않는다.
4. 설정에 저장만 되는 하위 카테고리를 기록에서 고르고 통계에 보인다.
5. 휴지통에 일정·플래너 템플릿과 연락처를 더한다.

제외: 푸시·메일 알림, 앱이 꺼진 동안의 기기 알림, 하위 카테고리 검색·필터, 메모·다이어리의 분류 신설, 사진 여러 장·자르기 화면, 로그인하지 않은 시연 화면의 변화.

## 2. 지금 상태(코드 확인)

| 항목 | 내용 | 위치 |
|---|---|---|
| 알림 생성 | 앱·알림함을 열 때 그 사용자의 마감·루틴 알림을 만든다. 같은 사용자는 5분에 한 번 계산한다. 일정은 대상이 아니다 | `J/records/DueReminders.java`, `J/contract/NotificationRefreshController.java`, `FE/store/people.js:92-101` |
| 중복·삭제 | 알림 ID가 같으면 한 번만 만든다. 사용자가 지운 `due:`·`routine:` 알림은 표지를 남긴다 | `DueReminders.java:159-173` |
| 일정 | 시작 날짜·시각이 필수다. 반복·회차 변경을 펼치는 조회가 있다 | `J/feature/FeatureType.java:10`, `J/records/ScheduleService.java`(`occurrences`) |
| 알림 표시 | `showAfter` 전 알림은 숨긴다 | `FE/features/notifications/notificationClient.mjs:54` |
| 채팅방 | 방 응답에 `communityId`가 있다 | `J/chat/domain/ChatModels.java` |
| 아바타 | 닉네임 첫 글자다 | `FE/features/chat/views/ChatWorkspace.vue:222,233,256`, `FE/components/ProfileModal.vue:45` |
| 로그인 없이 여는 API | 인증 흐름·상태 확인·API 문서·공개 포트폴리오 | `J/security/SecurityConfig.java:30-38` |
| 하위 카테고리 | 설정에서 20개까지 저장한다. 기록 선택 칸은 상위만 고른다 | `J/operations/SettingsService.java:29,102`, `FE/components/CategorySelect.vue` |
| 분류 통계 | 실제 기록의 분류는 원본(할 일·일정)에서 가져온다. 분류 화면은 `sources.actual` 행을 쓴다 | `J/records/InsightService.java`, `FE/views/stats/StatsCategoryView.vue` |
| 할 일 분류 | `task` 표의 `cat_name`에 이름을 저장한다 | `J/task/TaskEntity.java:63` |
| 템플릿·연락처 삭제 | 화면에 삭제 단추가 있고 바로 지운다 | `FE/views/events/EventTemplatesView.vue:182`, `FE/views/planner/PlannerTemplatesView.vue:198`, `FE/components/AccountAddressBook.vue:61` |

## 3. 검토한 방식

### 3.1 일정 알림 생성

| 방식 | 장단점 | 판단 |
|---|---|---|
| A. 서버 예약 작업이 매분 모든 계정을 확인 | 앱을 늦게 열어도 행이 있다. 지금의 "예약 작업 없음" 방식과 다르고 계정 수에 비례해 비싸다 | 버림 |
| B. 새로고침 때 앞날 알림을 `showAfter`로 미리 생성 | 조회가 적다. 일정 수정·삭제 때 미리 만든 행을 따라 고쳐야 한다 | 버림 |
| C. 화면이 열려 있는 동안 1분마다 새로고침하고, 시각이 된 것만 생성 | 낡은 행이 없고 기존 생성기를 그대로 쓴다. 앱이 꺼져 있으면 알림이 없다 | **선택** |

### 3.2 프로필 사진 전달

| 방식 | 장단점 | 판단 |
|---|---|---|
| A. 계정 ID 주소(`/users/{id}/photo`) | 응답을 안 고친다. 사진 없는 사람마다 404 요청이 나가고 교체 뒤 캐시가 낡는다 | 버림 |
| B. 사람이 담긴 응답에 `photoId`를 넣고 사진 ID로 받음 | 교체하면 주소가 바뀐다. 서버가 `photoId`를 빼서 차단·탈퇴를 반영한다. 응답을 고칠 곳이 많다 | **선택** |
| C. 로그인 없는 서명 주소 | `<img>`에 바로 쓴다. 로그인 밖으로 사진이 나간다 | 버림 |

## 4. 결정

### 사용자 결정(2026-12-29)

- 일정 시작 전 알림을 앱 안에 만든다.
- 커뮤니티 이용 정지 중인 계정은 커뮤니티 방의 '같이 하기'에 참여할 수 없다.
- 프로필 사진은 닉네임이 보이는 곳 모두에 보이고, 차단한 사이에는 보이지 않는다.

하위 카테고리와 휴지통 추가 대상은 따로 받은 사용자 결정이 없다.

### 작업자 판단(사용자 검토 전)

| 번호 | 내용 |
|---|---|
| DEC-369 | 일정 알림은 화면이 열려 있는 동안 1분마다 확인해 만든다. 지난 알림은 몰아서 만들지 않는다 |
| DEC-370 | 기본 켬·10분 전. 일정마다 바꿀 수 있다. 초대를 수락한 일정도 알린다 |
| DEC-371 | 제한 계정은 참여자 목록에서도 빠진다. 목록 읽기는 된다 |
| DEC-372 | 로그인한 사람에게만 보인다. 닫힌 계정·익명·작성자 가림은 첫 글자다. 친구 조건(DEC-300)은 없앤다. 새 범위를 확인하지 않은 옛 사진만 친구에게 보인다 |
| DEC-373 | 모르는 사람에게도 보이므로 프로필 창의 신고와 관리자 '프로필 사진 지우기'를 둔다 |
| DEC-374 | 하위 카테고리는 이름 문자열로 저장한다. 분류 화면에서만 나눠 보인다 |
| DEC-375 | 휴지통에 일정 템플릿·플래너 템플릿·연락처를 더한다. 나머지는 지금대로다 |

## 5. 일정 시작 알림(DEC-369·370)

### 5.1 대상과 시각

- 대상: 내 일정(`SCHEDULE`)의 회차, 그리고 내가 수락했고 지금 보이는 초대 일정(`people-connect` 288-c 조건).
- 반복 일정은 `occurrences`로 펼친다. 쉬는 날은 빠지고, 회차 하나만 바꾼 제목·시각을 따른다.
- 대상 아님: 수락 전 초대, 그룹 캘린더의 남의 일정, 플래너 블록. 루틴·할 일 마감·D-Day는 기존 알림이 맡는다.
- 시작 시각은 회차의 시작 날짜와 시각을 사용자 시간대로 읽는다. 여러 날 일정은 시작에만 알린다.
- 알림 시점: `0·10·30·60·180·1440`분 전(기존 `DueReminders.LEAD_MINUTES`). 0은 '시작 시각'이다.
- 생성 조건: `시작 − 시점 ≤ 지금 < 시작 + 5분`. 이 구간이 지나면 만들지 않는다.
- 회차는 시작이 `[지금 − 5분, 지금 + 1440분]`에 드는 달력 날짜로 펼친다. 하루 시작 시각은 적용하지 않는다.
- 일정 본문의 새 칸 `reminderMinutes`: 없으면 내 기본값, `-1`이면 알림 없음, 그 밖은 위 값. 회차별 값은 두지 않는다. 초대받은 사람은 자기 기본값을 쓴다.
- 일정 수정 요청에 `reminderMinutes` 칸이 없으면 저장 값을 유지한다. 새 화면은 항상 보내고, 기본값으로 되돌릴 때 `null`을 보낸다.

### 5.2 중복·변경·삭제

- ID: 내 일정 `event:{일정ID}:{yyyyMMddHHmm}`, 초대 `event:{초대ID}:{yyyyMMddHHmm}`(100자 이하). 여러 기기·탭이 동시에 불러도 한 건이다.
- 시작 시각을 바꾸면 새 ID라 새 시각에 다시 알린다. 알림 시점만 바꾸면 다시 알리지 않는다.
- 사용자가 지운 `event:` 알림은 다시 만들지 않는다(기존 표지 규칙에 접두어를 더한다).
- 이미 만든 알림은 일정을 지우거나 옮겨도 기록으로 남는다. 링크 대상이 없으면 일정 목록만 열린다.
- '이 회차부터' 분할은 새 일정 ID가 생기므로, 분할 전에 알린 회차를 한 번 더 알릴 수 있다. 이를 받아들이고 옛 알림 표시는 옮기지 않는다.
- 내용: 분류 `일정`, 내 일정 제목 `‘{제목}’ {M월 d일} {HH:mm} 시작`, 초대 일정 제목 `초대받은 일정 {M월 d일} {HH:mm} 시작`(일정 제목·닉네임을 저장하지 않는다), 링크는 내 일정 `/events?id={ID}&occurrence={회차키}`, 초대 `/events`. 알림에서 바로 처리하는 단추는 없다.
- 방해 금지는 DEC-294대로 헤더 종 배지만 숨긴다. 알림은 만들어진다.

### 5.3 확인 주기

- `POST /api/notifications/due-refresh`(기존 경로): 일정 알림은 부를 때마다 확인한다. 마감·루틴 계산의 5분 간격은 그대로다.
- 화면: 로그인 상태이고 문서가 보이는 동안 60초마다, 다시 보일 때 한 번 새로고침하고 목록을 읽는다. 이 자동 읽기는 로딩 표시를 켜지 않고, 실패해도 보이던 목록을 남기고 안내하지 않는다.
- shortcut: 부를 때마다 내 일정을 모두 읽는다. 느려지면 시작 날짜로 거르는 열이나 서버 예약 작업으로 바꾼다.

### 5.4 설정과 화면

`notifications` 구역에 `scheduleReminders`(boolean, 기본 true)와 `scheduleLeadMinutes`(기본 10)를 더한다. 서버가 허용값을 검사한다.

```
알림 설정                               390/320px: 한 열. 설명은 줄바꿈, 선택 칸은 다음 줄
  일정 시작 알림                 [켬]
  알림 시점            [10분 전 ▼]      (끄면 비활성)
  앱이나 웹 화면이 열려 있을 때만 알려요.

일정 편집
  알림  [기본(10분 전) ▼]  기본 · 없음 · 시작 시각 · 10분 · 30분 · 1시간 · 3시간 · 하루 전
```

- 상태: 설정을 읽는 중에는 비활성, 읽기 실패는 기존 다시 불러오기, 저장 실패는 값을 되돌리고 `role="alert"`. 로그아웃 시연 화면의 일정 편집에는 알림 칸을 숨긴다.
- 키보드: 스위치·선택 칸은 기본 요소와 보이는 라벨을 쓴다. 자동 읽기는 포커스를 옮기지 않는다.
- 문구(한/영): 일정 시작 알림/Event reminders, 알림 시점/Remind me, 기본({time})/Default ({time}), 없음/None, 시작 시각/At start time, 하루 전/1 day before, 앱이나 웹 화면이 열려 있을 때만 알려요/Reminders appear only while the app or web page is open.
- 저장한 알림 제목은 다른 서버 알림처럼 한국어다. 운영 콘텐츠 설계 뒤에는 한국어 `title`에 DEC-358의 `i18n`을 더한다(그 제목의 키는 내 일정 `‘{name}’ {date} {time} 시작`, 초대 일정 `초대받은 일정 {date} {time} 시작`). 일정 시작 알림에는 처리 버튼이 없어 `closed` 대상이 아니다.
- `reminderMinutes`는 일정 저장·"이후" 나누기·복사·시간 재배치·오프라인 보관함에서 유지한다.

## 6. 정지 계정의 같이 하기(DEC-371)

대상은 `admin-moderation` 6-4의 적용 중인 `SUSPEND`·`BAN`이고, 방에 `communityId`가 있을 때다. `WARN`, 그룹 방, 1:1 방은 바뀌지 않는다.

| 요청 | 동작 |
|---|---|
| `PUT /api/focus/rooms/{id}`(`join` true·false) | 403. 그 방의 내 참여 값이 있으면 지운다 |
| `GET /api/focus/rooms/{id}` | 읽기는 된다. `joined: false`. 읽다가 걸러낸 제한 계정의 참여 값은 지운다 |
| 다른 회원의 `GET` | 제한 계정은 `participants`·`total`에서 빠진다(읽을 때 한 번에 조회) |
| `GET /api/focus/room` | 참여 방이 커뮤니티 방이면 그 참여 값을 지우고 `roomId: null` |
| `DELETE` | 지금대로 204 |

- 채팅방 구성원 자격과 개인 타이머는 그대로다. 해제·만료 뒤에는 참여 버튼으로 다시 들어온다.
- 화면: 커뮤니티 방을 고르면 참여 버튼을 비활성으로 두고 `aria-describedby`로 안내를 잇는다. 제한 조회(`GET /api/user/community-restriction`)가 실패하면 버튼을 켜 두고 403 문구를 보인다. 390·320px에서 안내는 버튼 아래 줄바꿈.
- 문구: `커뮤니티 이용이 정지된 동안에는 커뮤니티 방에 참여할 수 없어요. ({date}까지)` / `You can't join community rooms while your community access is suspended. (Until {date})`. 영구 정지는 괄호를 뺀다.

## 7. 프로필 사진(DEC-372·373)

### 7.1 누구에게 보이나

`photoId`는 다음을 모두 만족할 때만 응답에 담고, 사진 요청도 같은 조건을 다시 검사한다.

- 요청자가 로그인했다.
- 새 범위를 확인하지 않은 사진이면 요청자가 수락한 친구다.
- 어느 쪽도 상대를 차단하지 않았다.
- 대상 계정이 활성이고 탈퇴 신청 중이 아니다.
- 선배 영역의 익명·작성자 가림(`anonymous`·`asker`·`closed`)이 아니다. 이때는 `userId`와 `photoId`를 모두 싣지 않는다.

사진 기능은 이 공개 범위·올리기 안내와 같은 배포로 낸다. 그 전에 올린 사진이 있으면 올린 사람이 새 범위를 확인할 때까지 친구에게만 보인다. V36에서 `user_photo.open_to_all BOOLEAN NOT NULL DEFAULT FALSE`를 더하고, 새 화면이 올릴 때 `openToAll=true`를 보낸 사진만 TRUE다. 없으면 FALSE다. 기존 사진의 주인에게는 프로필 화면에 새 범위 안내와 '확인/OK'를 보이고, 누르면 `PUT /api/user/photo/scope`(204)로 TRUE가 된다.

`GET /api/user/profile` 응답에 `photoScopeConfirmRequired`(프로필 사진이 있고 `open_to_all`이 거짓)를 더한다. `PUT /api/user/photo/scope`는 본인의 프로필 사진(`diary_id IS NULL`)만 바꾸고 사진이 없어도 204다.

본인 사진은 늘 보인다. 차단 목록 화면과 공개 포트폴리오 링크는 첫 글자 또는 지금 모양이다.

### 7.2 API

- `GET /api/user-photos/{photoId}` → `image/jpeg`(256×256). 없음·차단·닫힌 계정은 구분 없이 404. **다이어리 사진은 이 경로로 절대 주지 않는다.** 사진 ID는 추측할 수 없어야 한다.
- 헤더: `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`. 요청마다 로그인·차단·계정 상태·공개 범위를 다시 검사한다. 화면의 메모리 캐시는 7.4대로다.
- `photo-trash`의 `GET /api/share/people/{userId}/photo`는 만들지 않는다. 올리기·지우기 API는 그 설계 그대로다.

### 7.3 `photoId`를 더하는 응답과 화면

| 영역 | 응답 | 화면 |
|---|---|---|
| 연결·친구 | 연결된 사람, 친구 요청·목록, 이메일로 찾기 | `FriendsView`, `PersonFinder`, 주소록, 프로필 창 |
| 그룹·일정 | 그룹 구성원, 참석자 후보·초대 주최자, 그룹 캘린더 주인, 할 일 담당자 | `GroupDetailView`, 참석자 선택, 받은 초대, 팀 프로젝트·내 기여 기록(DEC-401~406으로 더함) |
| 멘션 | 연결된 사람 응답 재사용 | `TagMentionInput` 후보 |
| 커뮤니티 | 글·댓글(`authorPhotoId`), 가입 승인, 회원 관리, 랭킹, 챌린지 | `CommunityBoardView`, `JoinApprovalsView`, `MemberManageView`, `RankingView`, `ChallengeView` |
| 선배 | 작성자 `kind: member`, 선배 목록·프로필과 선배 2차 이후의 사람 응답 | `MentorAuthor`, `MentorProfileView` |
| 채팅 | `Person`, `Member`, `Presence` | 대화 목록(1:1만 상대 사진), 말풍선, 구성원, 새 대화, 검색 |
| 같이 하기 | `participants` | 참여자 목록 |

- 커뮤니티 글의 이름은 작성 때 저장한 값이고 사진은 읽을 때의 현재 사진이다. 본문에 `photoId`를 저장하지 않는다.
- 채팅 메시지와 실시간 신호에는 `photoId`를 넣지 않는다. 화면이 방 구성원 목록에서 찾고, 없으면(나간 사람) 첫 글자다.
- 그룹·커뮤니티 방 아이콘은 방 이름 첫 글자 그대로다.
- 사진을 넣지 않는 곳: 글 속 `@이름`, 알림 제목, 기본 선택 상자의 항목, 내려받기·보고서·인쇄, 관리자 목록.
- 새로 생기는 사람 목록도 같은 조건과 컴포넌트를 쓴다.

### 7.4 캐시·성능

- 서버는 목록 한 번에 `photoId`를 한 번에 조회한다(사진·차단·계정 상태). 사람 수만큼 조회하지 않는다. 사진 색인은 `ix_photo_owner_diary`를 쓴다.
- 화면: 새 `FE/components/PersonAvatar.vue`(`name`, `photoId`, `size`)와 `FE/features/photos/photoCache.mjs`. 인증 요청으로 받아 객체 URL로 보이고, `photoId`별로 한 번만 받는다. 200개를 넘으면 오래된 것부터 해제하고, 계정이 바뀌면 모두 해제한다. 화면에 들어온 아바타만 받는다(`IntersectionObserver`).
- 차단하면 다음 응답부터 `photoId`가 없다. 이미 열린 화면은 목록을 다시 읽을 때 반영한다.

### 7.5 화면 상태·문구

- 읽는 중·실패·404는 모두 첫 글자다. 크기는 자리마다 지금 아바타와 같아 배치가 밀리지 않는다. 320·390px의 배치는 바꾸지 않는다.
- 이름이 옆에 있으면 `alt=""`, 사진만 있으면 `{name} 프로필 사진`/`{name}'s profile photo`. 아바타는 새 포커스 대상이 아니다.
- 올리기 안내: `프로필 사진은 커뮤니티·선배·채팅처럼 닉네임이 보이는 곳에 함께 보여요. 차단한 사이에는 보이지 않아요.` / `Your photo appears wherever your nickname does, including communities, mentors and chat. It's hidden between blocked users.`
- `components/LegalDocument.vue`의 개인정보 문구에 같은 공개 범위를 적는다.

### 7.6 신고와 지우기(DEC-373)

- 프로필 창에 '신고/Report'를 두고 기존 이용자 신고 경로와 하루 한도를 쓴다.
- 관리자 앱 사용자 상세: 사진 보기, '프로필 사진 지우기'(사유 1~200자, 확인 창).
- `GET /api/admin/users/{id}/photo`, `DELETE /api/admin/users/{id}/photo` `{reason}`. 403(권한 없음), 404. 관리자 대상은 기존 `guardAdminTarget` 규칙. 감사 `USER_PHOTO_REMOVE`, 당사자 알림.
- 이 호출 코드는 `FE/admin/` 묶음에만 둔다.

## 8. 하위 카테고리(DEC-374)

### 8.1 저장

- 대상: 할 일, 일정, 루틴, D-Day, 머니로그, 일정 템플릿. 분류 칸이 없는 메모·다이어리는 제외.
- 저장 값은 이름 문자열이다(상위 분류와 같은 방식). 60자 이하. 서버는 설정 목록에 있는지 검사하지 않는다. 상위가 비면 하위도 비운다.
- 기능 기록: 본문 칸 `subcategory`. 새 마이그레이션 없음. 수정 요청에 칸이 없으면 저장 값을 유지하고, `category`가 바뀌면 비운다. 새 화면은 항상 보내고 지울 때 `""`를 보낸다.
- 할 일: V36 `ALTER TABLE task ADD COLUMN cat_sub VARCHAR(60) NULL`, 요청·응답 `categorySub`. 요청에 칸이 없으면 기존 값을 유지하되 `categoryName`이 바뀌면 비운다. 새 화면은 항상 보내고 `""`는 지운다.
- V36 열은 `CoreSchemaInspector`의 baseline 필수 열에 더하지 않는다(관리 전 DB에는 이 열이 없다).
- 설정에서 이름을 바꾸거나 지워도 기록은 바꾸지 않는다. 기록에는 저장한 값이 그대로 보인다.
- 저장·복사·반복 나누기·템플릿 적용·재배치·빠른 등록·오프라인 보관함이 값을 잃지 않는다.

### 8.2 선택 칸

`CategorySelect`에 하위 값(`v-model:sub`)을 더한다.

```
넓은 화면:  카테고리 [업무 ▼]   하위 카테고리 [선택 안 함 ▼]
390/320px:  두 칸을 세로로
```

- 고른 상위에 하위가 있거나 저장된 하위 값이 있을 때만 두 번째 칸을 보인다. 목록에 없는 저장 값도 선택지에 남긴다.
- 상위를 바꾸면 하위를 비운다. 저장된 상위로 되돌리면 저장된 하위도 되돌린다.
- 읽는 중·실패는 지금 상위 칸의 규칙을 따른다(저장 값 유지). 두 칸 모두 보이는 라벨이 있고 Tab 순서는 상위, 하위다.
- 적용 화면: 할 일 상세, 일정 편집, 루틴, D-Day 상세, 일정 템플릿, `PostComposer`.
- 문구: 하위 카테고리/Subcategory, 선택 안 함/None.

### 8.3 통계

- `sources`의 `planned`·`actual`·`tasks` 행에 `subcategory`(없으면 `""`)를 더한다. 실제 기록은 분류와 같이 원본 할 일·일정에서 가져온다.
- 통계 '카테고리' 화면: 고른 분류 아래에 '하위 카테고리별 실제 시간' 표(하위, 8주 합계, 앞 기간 대비)를 둔다. 값 없는 시간은 '하위 없음/No subcategory'. 하위 값이 하나도 없으면 표를 숨긴다.
- 표의 합은 그 분류의 합계와 같다. 로딩·빈·오류는 화면의 기존 상태를 쓴다. 320px에서는 `ReportTable`의 기존 좁은 모양이다.
- 다른 통계 화면은 바꾸지 않는다.

## 9. 휴지통 추가 대상(DEC-375)

| 삭제 경로 | 판단 |
|---|---|
| `DELETE /api/events/templates/{id}` | **넣음**(`EVENT_TEMPLATE`). 직접 만든 자료다 |
| `DELETE /api/planner/templates/{id}` | **넣음**(`PLANNER_TEMPLATE`). 블록 구성을 다시 만들기 어렵다 |
| `DELETE /api/contacts/{id}` | **넣음**(`CONTACT`). 연결 계정 ID까지 그대로 되살린다 |
| 회고 `DELETE /api/planner/reviews/{date}` | 넣지 않음. 화면에서 부르는 곳이 없다. 삭제 단추를 만들면 그때 넣는다 |
| 집중 기록 `DELETE /api/focus/sessions/{id}` | 넣지 않음. 화면에서 부르는 곳이 없다 |
| 진행 중 타이머 취소, 체크리스트 항목, 알림 | 넣지 않음. 버리려는 동작이거나 편집의 일부다 |
| 연결 빼기(실적·근거·제출), 친구·그룹·차단 | 넣지 않음. 기록이 아니라 관계다 |
| 커뮤니티·선배·채팅, 첨부·사진 한 개 | 넣지 않음. 공개 글은 신고·운영 규칙이 맡고, 파일은 앞 설계대로다 |

- 보관 30일, 복원·완전 삭제·비우기, 개수 규칙은 `photo-trash`를 따른다. 복원은 저장한 본문과 같은 ID를 넣는다. 같은 ID가 있으면 409.
- 연락처를 지워도 초대·친구 관계는 바뀌지 않는다(지금 DEC-285·288의 조건 그대로). 복원하면 멘션 후보에 다시 나타난다.
- 삭제 확인 문구: `휴지통에서 30일 안에 되살릴 수 있어요.` / `You can restore it from Trash within 30 days.`
- 휴지통 종류 칩에 '템플릿/Templates', '연락처/Contacts'를 더한다. 로딩·빈·오류·키보드·320px는 그 설계의 화면을 따른다.
- 연락처는 다른 사람의 정보이므로 개인정보 문구에 30일 보관과 완전 삭제를 적는다.

## 10. 저장·계정 삭제·내려받기·백업

| 자료 | 계정 삭제 | 내려받기·백업 | 휴지통 |
|---|---|---|---|
| 일정 알림, 지운 표지 | 기존 기능 기록 삭제에 포함 | 알림은 지금대로, 표지는 제외 | 없음 |
| 알림 설정 두 값, `reminderMinutes`, `subcategory` | 기존 기록과 함께 | 본문에 포함 | 본문과 함께 복원 |
| `task.cat_sub` | 할 일과 함께 | 할 일을 담는 곳이 있으면 함께(확인 안 함) | 할 일 행에 남는다. 휴지통 본문에는 없다 |
| 프로필 사진 | `photo-trash` 규칙 | 그 설계 규칙 | 없음 |
| 템플릿·연락처 휴지통 항목 | 휴지통 삭제 규칙 | 휴지통은 백업에 담지 않음 | 30일 |

## 11. 고칠 파일·시험·수용 기준

### 11.1 파일

- 알림: `J/records/DueReminders.java`(일정 생성, `event:` 표지), `J/records/ScheduleService.java`, `J/social/EventInvites.java`(보이는 수락 초대 조회), `J/operations/SettingsService.java`, `J/feature/FeatureType.java`·`FeatureInput.java`, `FE/store/people.js`, `FE/views/settings/SettingsNotificationsView.vue`, 일정 편집(`FE/views/events/EventListView.vue`), `FE/features/records/scheduleStore.mjs`.
- 같이 하기: `focus-together`가 만드는 서비스와 카드, `admin-moderation`의 제한 확인 재사용.
- 사진: `photo-trash`의 사진 서비스·컨트롤러, 7.3의 응답을 만드는 서비스(`J/social`, `J/mentor/MentorView.java`, `J/chat`, `J/task`, `J/contract`), 새 `PersonAvatar.vue`·`photoCache.mjs`, 7.3의 화면, 관리자 API와 `FE/admin/`.
- 하위 카테고리: V36, `J/records/RecordService.java`(빠진 칸 유지), `J/task`(엔티티·요청·응답·서비스), `J/feature`, `J/records/InsightService.java`, `CategorySelect.vue`와 8.2 화면, `taskRecords.mjs`, `StatsCategoryView.vue`, `docs/database/current-database.md`.
- 휴지통: `photo-trash`의 휴지통 종류 목록, 템플릿·연락처 삭제 경로와 확인 문구.
- 공통: `docs/api/`, `frontend/scripts/frontend-api-contract.mjs`, 사전(`FE/features/i18n/dictionary.mjs`).

### 11.2 새 시험

- 알림(고정 시계): 시점 직전·정각·시작+5분 경계, 반복·쉬는 날·회차 시각 변경, 1440분, `-1`, 끔, 두 번 호출 1건, 지운 뒤 재생성 없음, 시간 변경 뒤 1건, 수락 전·차단한 초대 없음, 마감 5분 간격 중에도 일정 알림 생성.
- 같이 하기: 정지·영구 정지의 참여·갱신 403, 다른 회원 목록에서 제외, 경고·그룹 방 성공, 해제 뒤 성공.
- 사진: 차단 양방향·탈퇴 신청·정지·익명 응답에 `photoId` 없음과 요청 404, 다이어리 사진 ID 404, 미로그인 401, 목록 조회 수가 사람 수에 비례하지 않음, 계정 전환 때 캐시 해제, 관리자 지우기 권한·감사.
- 하위: 저장·복사·반복 나누기 유지, 옛 요청 유지, `""` 지움, 60자 초과 400, 통계 표 합 일치, V36 적용.
- 휴지통: 세 종류의 삭제·복원·완전 삭제·만료, 같은 ID 409, 남의 항목 404.

기존 시험 중 삭제 확인 문구, `category-select.test.mjs`, 알림 새로고침·설정 저장 시험은 함께 확인한다.

### 11.3 수용 기준

1. 14:00 일정은 화면이 열려 있으면 13:50부터 1분 안에 알림이 한 건 생긴다. 14:05 뒤에 처음 열면 생기지 않는다.
2. 수락한 초대 일정도 알리고, 주최자가 시간을 바꾸면 새 시각에 알린다.
3. 7일 정지 계정은 커뮤니티 방에 참여할 수 없고 그룹 방에는 참여한다.
4. 사진을 올리면 7.3의 화면에 보이고, 차단하면 양쪽에서 첫 글자가 된다. 다이어리 사진은 남에게 어떤 경로로도 보이지 않는다.
5. 할 일에 하위 카테고리를 고르면 다시 열어도 남고 분류 화면의 표에 시간이 잡힌다.
6. 지운 템플릿·연락처를 30일 안에 되살린다.

### 11.4 배포·되돌리기

- 서버(V36 포함)를 먼저, 화면을 다음에 배포한다. 옛 서버는 새 본문 칸을 받지 않는다. 사진 기능은 7.1의 범위·안내와 같은 배포로 낸다.
- 되돌리기는 화면을 먼저 한다. 서버를 되돌려도 `cat_sub` 열과 본문의 새 칸은 지우지 않는다. 옛 서버에서 `subcategory`·`reminderMinutes`가 있는 기록의 읽기·저장은 구현 때 확인한다.
- 휴지통에 새 종류가 있는 채 서버를 되돌리면 옛 화면이 그 종류를 모를 수 있다. 되돌리기 전에 확인한다.

## 12. 앞 설계에서 고칠 문장

| 문서 | 지금 | 바꿀 내용 |
|---|---|---|
| `photo-trash` DEC-300 | 본인과 수락까지 끝난 친구가 본다 | 7.1의 조건(DEC-372) |
| `photo-trash` API 표·`connected`의 `photoId` 조건 | `/api/share/people/{userId}/photo`, `friend: true`일 때만 | 7.2의 경로, 7.1의 조건 |
| `photo-trash` 제외 범위 | 일정·플래너 템플릿, 연락처는 바로 지운다 | 휴지통 대상(DEC-375) |
| `settings-persistence` DEC-294 표 | 일정 시작 알림 줄 없음 | `일정 \| DueReminders \| scheduleReminders` 줄 추가 |
| `focus-together` DEC-267·268 | 방 구성원이면 참여 | 커뮤니티 제한 계정 제외(DEC-371) |
| `admin-moderation` DEC-278 | 남이 보는 글을 쓰는 요청을 막는다 | 커뮤니티 방 '같이 하기' 참여도 막는다 |

## 13. 남은 확인

- 1분 자동 읽기가 로그인 세션의 '마지막 사용' 표시와 만료 처리에 주는 영향.
- 반복 일정의 회차 조회가 1440분 알림의 다음 날 회차를 빠뜨리지 않는지(시간대 경계 포함).
- 계정 내려받기가 할 일 표를 담는지.
- 커뮤니티 제한 중 프로필 사진 교체는 막지 않는다. 운영에서 문제가 되면 제한 대상에 더한다.
- 320px의 말풍선·랭킹 줄에서 아바타를 더했을 때의 줄바꿈은 브라우저로 확인한다.
