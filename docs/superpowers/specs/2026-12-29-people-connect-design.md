# 사람 연결 설계: @멘션 후보, 프로필 창, 일정 참석자
- 작성일 2026-12-29
- 상태: 설계, 사용자 검토 전(참석자 방식만 사용자 결정), 구현 안 함
- 기준 커밋 8ee9cd46
- 결정 번호 DEC-285~289
- Flyway: **V26** `db/workspace/V26__event_invite.sql`
- 관련 설계: 휴지통(`2026-12-29-photo-trash-design.md`, DEC-295·297. 이 설계를 먼저 구현한다), 알림 받기 분류(`2026-12-29-settings-persistence-design.md`, DEC-294), V24·V25(묶음 1)가 V26보다 먼저 적용. 프로필 사진은 묶음 4 몫이며 그 전까지 첫 글자 아바타를 쓴다.

줄 번호는 따로 적지 않으면 `frontend/src` 또는 `backend/src/main/java/kr/timebar/diary`(이하 `BE`) 기준이다.

## 1. 의도·목표·제외 범위
**의도.** 로그인한 사람에게는 예시 인물이 아니라 자기가 실제로 연결한 사람이 보여야 한다.

**목표**
1. 로그인 상태의 `@` 후보와 멘션 강조가 내 계정 주소록과 친구로 동작한다.
2. 이름 옆 ⓘ의 프로필 창이 실제 계정을 보이고, 메시지 보내기·차단이 서버에 반영된다.
3. 로그인 상태에서 일정 참석자를 초대하고, 상대가 수락하면 상대 달력에 보인다.
4. 로그아웃 예시 화면은 지금 그대로다.

**제외**
- 닉네임이나 일부 글자로 계정 찾기. 새 사람은 지금처럼 이메일 정확 일치로만 찾는다(`BE/social/PeopleFinder.java:30`).
- 참석자의 일정 편집, 참석자끼리 서로 보기, 회차별 응답, 계정 없는 사람 초대.
- 초대받은 일정의 미리 알림, 시간대 변환, 통계·다이어리·검색 반영.
- 멘션 알림(개인 기록·커뮤니티). 채팅 멘션은 지금의 흐름 그대로 둔다.
- 커뮤니티 글·댓글·소개 입력의 `@` 후보. 그룹·커뮤니티 구성원을 후보에 넣기.
- 남의 소개·연속 기록·가입 월 공개, 프로필 사진, 프로필 창의 신고 단추(친구 화면에 있다).
- 로그인 상태의 체크리스트 담당자 후보 변경(`components/ChecklistEditor.vue`).
- AI·메일·푸시.

**하지 말 것**
- 로그인 상태에서 불러오는 중, 실패, 계정 전환 때 예시 인물로 대신 채우지 않는다.
- 다른 사람의 이메일을 새 응답에 넣지 않는다.
- 불러오기에 실패했다고 저장된 참석자를 지우지 않는다.

## 2. 지금 상태
| 항목 | 내용 | 근거 |
|---|---|---|
| 멘션 후보·강조 | 로그인 여부와 상관없이 예시 주소록을 쓴다 | `store/tagging.js:26,35,143` |
| 멘션 판정 | `@` 뒤 한글·영문·숫자 2~10자를 이름 목록과 대조한다 | `store/tagging.js:18` |
| 프로필 창 | 이름으로 찾고, 예시 소개·연속 기록·가입 월과 예시 주소록의 차단 상태를 쓴다 | `store/people.js:23,35,60`, `components/ProfileModal.vue:13,26,35` |
| 일정 참석자 | 로그아웃 상태에서만 고를 수 있고, 로그인 상태에는 안내 문구만 있다 | `views/events/EventListView.vue:99,642,705`, `components/PostComposer.vue:65,150` |
| 참석자 저장 | 서버 일정은 `attendeeIds`(계정 ID 문자열 배열)를 저장한다. 참석자를 넣어도 공유 권한은 생기지 않는다 | `BE/feature/FeatureInput.java:89`, `docs/dev-docs/08-사용자-기능-및-테스트-케이스.md` UF-13·UT-24 |
| 계정 주소록 | 연락처를 이메일로 가입 계정과 연결하면 `accountId`가 생긴다(Q-21) | `store/accountContacts.js`, `BE/records/ContactAccounts.java` |
| 친구·차단 API | `/api/share/friends`(수락 전 포함), `/api/share/blocks`(내가 한 차단) | `BE/contract/ShareController.java:25,37`, `BE/social/SocialService.java:25,54` |
| 일정 회차 조회 | 그룹 캘린더·재배치가 `ScheduleService.occurrences`를 함께 쓴다. 마감 알림(`DueReminders`)은 일정을 대상으로 하지 않는다 | `BE/records/ScheduleService.java:20`, `BE/social/ShareCalendar.java` |
| 채팅 | 대화 참여자 안에서 멘션을 고르고 계정 ID로 보낸다. 바꿀 것 없다 | `features/chat/components/ChatComposer.vue` |

## 3. 검토한 방식
| 방식 | 내용 | 판단 |
|---|---|---|
| A. 화면에서 합치기 | 주소록·친구·차단 API를 화면이 합친다. 서버 변경 없음 | 상대가 한 차단과 닫힌 계정을 화면이 알 수 없다. 참석자 검사에 다시 만들어야 한다 |
| **B. 연결된 사람 조회 하나** | 서버가 "내가 연결한 사람" 목록 하나를 만든다. 후보·프로필·참석자 검사가 같이 쓴다 | **선택.** 조회에 새 표가 필요 없고 규칙이 한 곳이다 |
| C. 인물 디렉터리 | 닉네임 검색 API와 공개 프로필 | 남의 존재와 정보가 새로 드러난다. 공개 범위 설정까지 필요해 범위를 넘는다 |

**참석자 방식**

| 방식 | 내용 | 판단 |
|---|---|---|
| 기록만 | 참석자를 내 일정에 적기만 한다 | 사용자 결정으로 제외 |
| 수락 때 사본 | 상대 계정에 일정을 복사한다 | 주최자의 수정·삭제가 따라가지 않는다 |
| **초대 행 + 원본 읽기** | 응답만 새 표에 두고 일정은 주최자의 원본을 읽는다 | **선택.** 수정·삭제가 바로 반영된다 |
| 그룹 캘린더 재사용 | 공유 그룹으로 보여 준다 | 그룹에 들어야 하고 일정 하나만 고를 수 없다. 필드 선별 방식만 따른다 |

## 4. 결정
### 사용자 결정
- (2026-12-29) 일정 참석자는 **초대·수락**이다. 수락하면 상대 달력에 보인다.
- (2026-12-29) 일정 초대는 **친구 요청을 서로 수락한 사람만** 할 수 있다. 계정만 연결한 주소록 연락처는 초대할 수 없다. 멘션·프로필 창의 범위(DEC-285)는 그대로다.
- 같은 날의 다른 결정 세 건(범위 제외 기능 흔적, 경력 스위치, 백업 범위)은 이 묶음에 닿지 않는다.

### 작업자 판단(사용자 검토 전)
**DEC-285 후보로 보이는 사람.** "연결된 사람"은 다음 합집합을 계정 ID로 중복 없앤 것이다.
- 내 주소록에서 계정과 연결한 연락처
- 수락까지 끝난 친구

여기서 나 자신, 정지·탈퇴로 닫힌 계정, **어느 쪽이든** 차단한 사이를 뺀다. 계정이 없는 연락처(이메일 미연결)는 글자일 뿐이라 멘션 후보에는 남고, 참석자·프로필 동작 대상에서는 빠진다. 일정 초대는 이 가운데 친구만이다(288-b). 그룹·커뮤니티에 같이 있다는 것만으로는 후보가 되지 않는다.

**DEC-286 멘션.** 멘션은 지금처럼 본문의 글자 `@이름`이다. 저장 형식은 바꾸지 않는다.
- 로그인 상태의 이름 목록: 내 계정 이름, 계정 미연결 연락처 이름, 연결된 사람 이름. 연결한 연락처가 있으면 연락처 이름, 없으면 닉네임을 쓴다. 계정과 연결했는데 조회 결과에 없는 연락처(차단·닫힌 계정)는 넣지 않는다.
- 연결 목록은 연락처 연결·해제, 친구 수락·삭제, 차단·해제가 성공한 뒤와 선택창(참석자)·프로필 창을 열 때 다시 읽는다. 연락처(`accountContactStore`) 불러오기 실패는 연결 목록 실패와 같은 오류 상태로 보이고, "다시 불러오기"는 둘 다 다시 읽는다.
- 연락처를 이메일로 계정과 연결하기만 해도(상대의 수락 없이) 상대의 **현재** 닉네임이 보인다. 받아들인다.
- 판정: 각 `@` 위치에서, 그 자리에서 시작하면서 이름 뒤가 글 끝이거나 한글·영문·숫자·`_`가 아닌 이름들 중 **가장 긴 것**이 멘션이다. 이름은 정규식이 아니라 평범한 문자열로 비교한다. 닉네임에 맞춰 2~10자·공백 없음 제한(`store/tagging.js:18`)을 없앤다. 조사가 붙은 `@박민준에게`는 지금처럼 멘션이 아니다. 이 판정은 로그아웃 상태에도 같이 쓴다.
- 같은 이름이 둘 이상이면 후보 줄의 보조 글(관계, 없으면 '친구')로 가른다. 저장되는 글자는 같다. 누르면 프로필 창이 고를 목록을 먼저 보인다.
- **다른 사람이 쓴 글**(커뮤니티 글 `views/community/CommunityBoardView.vue:134`, 커뮤니티 소개 `views/community/CommunityHomeView.vue:72`)은 로그인 상태에서 `@이름`을 평범한 글자로 둔다. 내 주소록 이름으로 풀면 다른 사람을 가리킬 수 있다. 태그 링크는 그대로다.
- **커뮤니티 소개 입력**(`components/CommunityCreateModal.vue:77`)은 남이 읽는 글이라, 로그인 상태에서는 `#` 태그만 추천한다. `@` 후보와 멘션 도움말을 띄우지 않고, 항목 이름과 안내 글은 "소개 · 태그", "함께할 활동을 소개해주세요. #태그"로 바꾼다. 전역 작성 창에는 커뮤니티 종류가 없어 해당 없다(`components/PostComposer.vue:14`).
- **알림은 만들지 않는다.** 개인 기록은 언급된 사람이 읽을 수 없다. 채팅 멘션은 지금의 멘션함이 처리한다. 화면은 "알렸다"는 인상을 주지 않게 도움말을 둔다.
- 멘션함(`features/inbox/model/localEntries.js:8`)은 바꾸지 않는다.
- 로그인 상태의 업무 위키에서 작성자 `나`(`store/wiki.js:104`)는 본인이다. `PersonTag`는 이 이름을 글자로만 보이고 ⓘ를 붙이지 않는다.
- 로그인 상태의 `views/planner/ProjectCanvasView.vue` 담당자는 자유 입력 글자라서 ⓘ를 붙이지 않는다. 이름만 보인다.

**DEC-287 프로필 창.** 로그인 상태에서 보이는 것은 첫 글자 아바타, 이름(내가 부르는 이름), 닉네임(다를 때), 관계, 메일(**내 연락처에 내가 적은 것만**), 친구 여부다. 소개·연속 기록·가입 월은 보이지 않는다.
- 동작은 계정이 있는 사람에게만 있다: **메시지 보내기**(개인 대화를 열거나 이미 있는 방으로 이동), **차단·차단 해제**. 메시지 보내기는 연결 목록에 있는 사람에게만 보인다.
- 차단 확인 문구는 친구 화면과 같다(`views/share/FriendsView.vue:100`). 친구 관계와 내가 만든 그룹의 구성원 자격이 함께 없어지기 때문이다.
- `accountId`가 있고 **내** 차단 목록에 없는 연락처에는 "차단"을 보인다. 상대가 나를 차단해 연결 목록에 없어도 같다. 화면 문구는 중립이라 그 사실을 알리지 않는다. 닫힌 계정에 누르면 일반 요청 오류를 보인다.
- 자기 자신에게는 동작이 없다. 계정 없는 연락처는 내가 적은 값만 보인다.

**DEC-288 일정 참석자 초대.** `attendeeIds`는 지금처럼 주최자가 고른 사람의 계정 ID 목록이고, 응답은 새 표 `event_invite`에 둔다. 일정을 저장할 때 서버가 예전 목록과 새 목록의 차이로 초대를 만들고 취소한다. 참석자에게 편집 권한은 없다. 응답은 일정의 `version`을 올리지 않는다.

**288-a 상태와 전이**

| 상태 | 뜻 | 초대받은 사람 | 주최자 표시 |
|---|---|---|---|
| (행 없음) | V26 전부터 적혀 있거나 분할에서 이어받지 않은 참석자 | 아무것도 없다 | 친구면 "초대 안 함" |
| `PENDING` | 초대함 | "받은 초대" | 응답 대기 |
| `ACCEPTED` | 수락 | 달력에 보임 | 수락 |
| `DECLINED` | 거절 | 사라짐 | 거절 |
| `LEFT` | 수락 뒤 나감 | 사라짐 | 나감 |
| `CANCELLED` | 주최자가 뺐거나 차단·친구 삭제, 분할 되돌리기 | 사라짐 | ID가 남아 있고 친구면 "초대 안 함" |

| 전이 | 누가, 언제 |
|---|---|
| 없음·`CANCELLED` → `PENDING` | 주최자가 참석자를 새로 넣고 저장 |
| `PENDING` → `ACCEPTED`·`DECLINED` | 초대받은 사람 |
| `ACCEPTED` → `LEFT` | 초대받은 사람 |
| 모든 상태 → `CANCELLED` | 주최자가 빼고 저장, 어느 쪽이든 차단·친구 삭제, 분할 되돌리기 |

- 거절·나감 뒤에 다시 부르려면 주최자가 뺐다가 다시 넣는다.
- 저장된 참석자 가운데 **지금 친구가 아닌 사람**(친구 아님·친구 삭제·차단·탈퇴·정지)은 주최자에게 모두 같은 "초대할 수 없는 참석자"다. 이름·상태가 없고, 그 사람의 응답 알림도 보내지 않는다. 사유를 가려낼 수 없어야 한다.
- V26 전의 참석자는 **자동으로 초대하지 않는다.** 초대하려면 뺐다가 다시 넣는다.

**288-b 초대할 수 있는 사람과 한도**
- 새로 넣는 ID는 **서로 수락한 친구**(차단·닫힌 계정 제외)여야 한다. 예외는 **같은 일정**에 이미 저장된 ID와 분할 원본의 ID(288-d)뿐이고, 예외로 받은 ID에는 초대를 만들지 않는다.
- 계정만 연결한 연락처(친구 아님)는 초대할 수 없다. 친구 화면에서 요청해 상대가 수락하면 초대할 수 있다.
- 차단하면 두 사람 사이의 초대를 양쪽 방향 모두 `CANCELLED`로 바꾼다. 알림은 없고, 차단을 풀어도 되살리지 않는다. 주최자에게는 사유를 말하지 않는다.
- 친구를 삭제하면 차단처럼 두 사람 사이의 초대를 양쪽 방향 모두 `CANCELLED`로 바꾼다(`BE/social/SocialService.java:47`). 알림은 없고, 다시 친구가 돼도 되살리지 않는다. 주최자가 뺐다가 다시 넣어야 한다.
- 일정당 참석자 20명(20명이 넘는 옛 일정은 더 넣지 않으면 저장된다).
- 주최자당 24시간에 새 초대 50건. 기간은 `invited_at` 기준이고 이어받은 행은 세지 않는다. 같은 일정의 같은 사람을 24시간 안에 다시 넣으면 `PENDING`으로만 돌리고 `invited_at`을 두며 알림도 건수도 없다.
- 친구만 초대해도 한도는 둔다. 친구 삭제·재수락으로 초기화되지 않는다.
- **한도에 세는 행은 지우지 않는다.** 취소는 `CANCELLED`로 남긴다. 일정 완전 삭제·만료 때도 `invited_at`이 24시간 안인 행은 `CANCELLED`로 남기고 24시간이 지난 뒤의 하루 정리에서 지운다(계정 삭제는 예외).

**288-c 초대받은 사람에게 보이는 것**
- 보인다: 제목, 시작·종료 날짜와 시간, 반복(회차별 제목·시간 변경과 건너뛰기 포함), 주최자 닉네임, 내 상태. `PENDING`에서도 같다.
- 안 보인다: 설명(`body`), 분류, 색, 다른 참석자, 연결한 할 일·기록. `SCHEDULE`에는 장소·첨부·메모·공개 범위 칸이 없다(`BE/feature/FeatureType.java:10`).
- 시간은 주최자가 적은 시각 그대로다. 시간대를 바꾸지 않는다(그룹 캘린더와 같다).
- 보이는 조건: 원본 일정이 있고, 그 `attendeeIds`에 내가 있고, 주최자 계정이 열려 있고, 두 사람이 친구이고, 양쪽 차단이 없다. 하나라도 아니면 목록에 없다.
- 그룹 캘린더 응답은 지금처럼 참석자를 싣지 않고, 초대받은 일정은 초대받은 사람의 그룹 캘린더에 실리지 않는다.

**288-d 반복 일정**
- "이 회차만"·"전체" 수정과 삭제는 원본을 읽으므로 따로 할 일이 없다. 응답은 일정 전체에 한 번이다.
- "이 회차부터"는 새 일정(꼬리)이 생긴다. `POST /api/schedules/{id}/split` 안에서 서버가 원본 ID·나누는 회차 날짜를 알고 초대를 이어받으며, 앞뒤 자르기는 한 트랜잭션이다(입력 안전 설계, DEC-338~343으로 바뀜). 서버는 원본이 내 반복 일정이고, `splitDate`가 원본의 첫 회차 **뒤의 실제 회차 날짜**인지 확인한다. 꼬리의 시작 날짜는 사용자가 옮길 수 있어 기준으로 쓰지 않는다(`EventListView.vue:236`).
- 원본+`splitDate`마다 이어받기는 한 번이다(되돌려 `CANCELLED`가 된 것은 빼고 센다). 주최자당 24시간에 이어받은 **서로 다른 꼬리 일정** 10개까지.
- 꼬리의 `attendeeIds` 중 **지금 친구이고** 원본 행이 `CANCELLED`가 아닌 사람만 상태를 이어받고 `invited_at`은 이어받은 시각이다. 초대 알림은 없다. 새로 넣은 친구는 보통 초대다. 친구가 아니거나 원본에 행이 없는 ID는 저장만 하고 초대하지 않는다.
- 이어받은 회차의 날짜·시간·반복이 원본과 다르면 변경 알림을, 꼬리에서 빠진 사람에게는 취소 알림을 보낸다. 곧이어 오는 원본(머리) 자르기는 꼬리를 이어받은 사람에게 다시 알리지 않는다.
- 머리에 오늘(주최자 기준) 이후 회차가 남지 않으면 머리의 `PENDING`은 알림 없이 취소한다. 남으면 머리와 꼬리의 초대가 둘 다 남는다.
- (DEC-338~343으로 바뀜: 분할이 한 요청이라 화면은 꼬리를 되돌려 지우지 않고, `splitFrom` 질의와 `trash=false`를 만들지 않으며 `split_from` 열은 split API가 채운다. 아래 6·8·9절의 `splitFrom`·`trash=false`·오프라인 분할 항목과 그 시험은 split API와 그 시험으로 읽는다. 일정은 오프라인 보관함을 쓰지 않는다. 이 설계가 먼저 구현됐다면 서버의 `trash=false`는 남기고 새 화면은 보내지 않는다.) 분할 실패로 화면이 꼬리를 되돌려 지울 때는 `trash=false`를 붙인다. `trash=false`는 본인 일정이면 언제나 휴지통에 넣지 않는다. **만든 지 24시간 안의 `splitFrom` 꼬리** 조건은 알림 생략에만 쓴다: 그 조건이면 알림 없이 초대 행을 `CANCELLED`로 두고 `source_deleted_at`을 적고, 아니면 초대 쪽은 보통 삭제처럼 처리한다. 초대 행이 하나도 없는 일정은 초대 쪽에 할 일이 없다. 이미 보낸 알림은 남는다(받아들임).

**288-e 삭제·휴지통·계정**
- 일정을 지우면 행에 `source_deleted_at`을 적는다(상태는 그대로). 원본이 없으니 상대에게 바로 안 보인다.
- 휴지통에서 복원하면(같은 ID) `source_deleted_at`을 비우고 `PENDING`·`ACCEPTED`에게 알림을 한 번 보낸다.
- 휴지통 완전 삭제·비우기·만료는 초대 행도 지운다(288-b의 24시간 예외).
- 하루 정리는 파기된 계정(`users.purged_utc`가 있는 계정)이 주최자이거나 초대받은 사람인 행을 지운다. 옛 서버로 되돌린 동안 파기된 계정의 행이 남지 않게 한다.
- 그 밖의 하루 정리는 **원본 일정이 없는** 것을 확인한 뒤 `source_deleted_at`이 30일 지난 행과, 완전 삭제 뒤 남긴 행(288-b)만 지운다.
- 계정을 지우면 주최자·초대받은 사람 어느 쪽이든 그 행을 지운다. 탈퇴 유예·정지 중에는 숨고, 되돌리면 다시 보인다.

**288-f 어디에 나타나는가** (`ACCEPTED`만)

| 곳 | 처리 |
|---|---|
| 달력(`views/home/CalendarView.vue:64`), 오늘(`views/home/HomeView.vue:129`), 플래너 일·주(`features/planner/dayData.js:87`), 일정 목록 | 읽기 전용으로 합쳐 보이고 "초대" 표시 |
| 계획 시간 합계(`dayData.js:54`) | 세지 않는다 |
| 재배치(`BE/planner/Rescheduler.java`) | 비켜 갈 시간으로 센다 |
| 다이어리, 그날 기록, 검색, 통계·실행률, 경력, 기록 연결, 기록 시작 | 넣지 않는다 |
| 마감·루틴 알림 | 대상 아님(일정은 지금도 대상이 아니다) |

- 서버의 `ScheduleService.occurrences`에는 섞지 않는다. 그룹 캘린더와 통계가 함께 쓰기 때문이다.
- 화면의 `eventStore`에도 섞지 않는다. 수정·삭제·분할·오프라인 보관함이 그 목록을 쓴다.

**288-g 알림** (앱 안 알림, 링크 `/events`, 저장하는 문구에 **닉네임과 일정 제목을 넣지 않는다**)

| 때 | 받는 사람 | 문구 |
|---|---|---|
| 새 초대 | 초대받은 사람 | 일정 초대가 왔어요. |
| 수락·거절·나가기 | 주최자 | 보낸 일정 초대가 수락됐어요. / 거절됐어요. / 초대한 일정에서 나간 사람이 있어요. |
| 회차가 달라지는 변경(날짜·시간, 반복 규칙, 종료 조건, 건너뛰기·회차 변경) | `PENDING`·`ACCEPTED` | 초대받은 일정의 시간이 바뀌었어요. |
| 주최자가 뺐거나 일정 삭제 | `PENDING`·`ACCEPTED` | 초대받은 일정이 취소됐어요. |
| 휴지통에서 복원 | `PENDING`·`ACCEPTED` | 취소됐던 일정 초대가 다시 살아났어요. |

- 제목만 바꾸면 알림이 없다. "이 회차부터 삭제"도 회차가 달라지므로 알린다. 반복이 아니고 바꾸기 전과 뒤가 모두 끝난 일정은 변경 알림을, 이미 끝난 일정은 취소 알림을 보내지 않는다(DEC-376~379로 바뀜).
- 주최자가 만드는 알림(초대·변경·취소·복원)은 같은 받는 사람에게 **24시간에 5건**까지고, 한 초대의 같은 종류는 **1시간에 한 번**이다(넣고 빼기를 되풀이한 취소 알림 포함). 넘으면 알림만 버리고 목록·달력에는 반영한다.
- 모두 DEC-294의 `shareNotices`(공유·초대)를 따른다. 꺼도 초대 자체는 목록에 온다.

**DEC-289 로그아웃 예시는 유지.** 멘션 판정 규칙(DEC-286)만 함께 바뀌고, 예시 주소록, 예시 프로필(`ProfileCardView`의 '이서연' 포함), 로컬 일정의 예시 참석자는 그대로다. 로그인 상태에서는 어느 것도 쓰지 않는다. 로그아웃 상태에는 초대가 없다.

## 5. 화면
새 색·radius·간격은 없다. 기존 `TbModal`, `TbButton`, `tbConfirm`, `picker-list`, `tag-suggest`, `badge`를 쓴다.

### 5.1 `@` 후보 (`TagMentionInput`)
```
넓은 화면                          390 / 320px
[ 회의는 @박|                 ]     [ 회의는 @박|       ]
 ┌ @박민준            동료 ┐        ┌ @박민준      동료 ┐
 └ @박서준            친구 ┘        └ @박서준      친구 ┘
 언급해도 상대에게 알림은 가지 않아요.   긴 이름은 말줄임, 보조 글은 유지
```
- 키보드는 지금과 같다(↑↓ 선택, Enter 넣기, Esc 닫기).
- 불러오는 중·실패: 계정 미연결 연락처만 후보가 된다. 실패하면 입력란 아래 `data-state="error"` 도움말과 "다시 불러오기"를 보인다. 입력은 막지 않는다.
- 후보가 없으면 지금처럼 목록을 띄우지 않는다.
- 도움말은 `@` 토큰을 입력하는 동안에만 보인다.

### 5.2 프로필 창
```
넓은 화면(size="sm")                390 / 320px
┌ 프로필                    × ┐     같은 내용, 단추는 세로로 쌓기
│ (박) 박민준  [차단됨]        │
│      닉네임 minjun           │
│ 관계   동료                  │
│ 메일   minjun@…              │
│ 친구   예                    │
│      [취소] [차단] [메시지 보내기] │
└──────────────────────────────┘
```

| 상태 | 화면 |
|---|---|
| 불러오는 중 | 이름만 보이고 "불러오는 중이에요". 동작 단추 비활성 |
| 실패 | 안내와 "다시 불러오기". 동작 단추 없음 |
| 차단한 사람 | `차단됨` 배지, "차단 해제"만. 메시지 보내기 없음 |
| 연결되지 않음(상대가 차단, 닫힌 계정, 모르는 이름 포함) | 이름과 "연결된 사람이 아니에요". 사유를 구분해 말하지 않는다. 동작 없음 |
| 같은 이름 여럿 | 사람 고르기 목록(관계·친구 보조 글). 고르면 그 사람 |
| 나 | 관계 '나', 내 메일. 동작 없음 |
| 차단·메시지 요청 중 | 누른 단추 `loading`, 나머지 비활성 |
| 요청 실패 | 창 안 오류 도움말. 창을 닫지 않는다. 채팅이 꺼져 있거나 거절되면 "대화를 시작할 수 없어요" |

- 여는 값: 참석자 줄·칩·주소록 줄은 **계정 ID**(계정 없는 연락처는 연락처 ID), 본문 멘션과 `PersonTag`의 작성자 이름만 이름으로 연다.
- "차단됨" 판정: 연결된 사람에 없으면 내 차단 목록(`/api/share/blocks`)에서 찾는다.
- 경로가 바뀌면 닫히는 동작과 ⓘ로 포커스를 돌리는 동작을 유지한다(`ProfileModal.vue`).
- `/address/profile`은 로그인 상태면 `/address`로 옮기기만 하고 창을 열지 않는다.
- 로그인 상태 계정 주소록의 연결된 연락처 줄(`components/AccountAddressBook.vue:74`)에 ⓘ를 더한다.

### 5.3 일정 참석자: 주최자 (일정 상세 창, 새 글 작성 창)
```
참석자 (3명)
저장하면 새로 고른 친구에게 초대가 가요.
[ 이름 검색                         ]
[x] (박) 박민준    동료    수락     ⓘ
[x] (최) 최지우    친구    응답 대기 ⓘ
[ ] (이) 이서연    친구             ⓘ
[x] 초대할 수 없는 참석자
─ 친구 요청을 수락한 사람만 초대할 수 있어요. [친구 화면]
[-] (정) 정하늘    동료    친구 아님 ⓘ
```
- 상태는 색이 아니라 글자 배지다. 저장 전에 새로 고른 줄과 "초대할 수 없는 참석자" 줄에는 배지가 없다.
- **친구가 아닌 연결 연락처**(6.1의 `friend: false`)는 안내 줄 아래에 둔다. 체크박스는 비활성, 배지는 "친구 아님", ⓘ는 된다. 링크는 `/share`다. 이미 저장된 ID는 여기 두지 않고 "초대할 수 없는 참석자" 줄로만 보인다. 작성 창(`PostComposer.vue:151`)도 같은 안내를 쓴다.
- 390·320px: 같은 한 열, 배지는 이름 아래 줄. 줄 높이 44px 이상, 목록만 안에서 스크롤. 가로 스크롤 없음.
- 빈 상태(친구가 없음): "초대할 수 있는 친구가 없어요. 친구를 추가해 주세요." + `/share` 링크. 친구가 아닌 연결 연락처는 그 아래에 그대로 보인다.
- 불러오는 중: "불러오는 중이에요"와 고른 인원 수. 이미 고른 값은 유지한다.
- 연결 목록 실패: 안내와 "다시 불러오기". 저장은 되고 참석자 값은 바뀌지 않는다. 응답 상태 조회만 실패하면 배지 자리를 비운다.
- 조회에 **성공한 뒤** 친구가 아닌 ID만 "초대할 수 없는 참석자"로 보인다(상세 카드 칩도 같다). 상태는 보이지 않는다.
- 참석자가 있는 일정의 삭제 확인 창에 "초대받은 사람의 달력에서도 사라져요."를 더한다.
- 잠김(`locked`)·막힘(`blocked`)은 지금 규칙을 따른다. "이 회차만" 범위에는 지금처럼 참석자 칸이 없다(`EventListView.vue:662,675`).
- 상세 카드의 참석자 칩(`EventListView.vue:642`)은 로그인 상태에도 보인다. 검색 칸에는 `aria-label`, 체크박스 줄은 `label`로 이름을 준다. 작성 창(`PostComposer.vue:151`)은 ⓘ·배지 없이 같은 후보를 쓴다.
- 로그인하지 않은 상태의 화면은 바뀌지 않는다.

### 5.3-1 초대받은 사람

```
/events 위쪽 (넓은 화면)                      390 / 320px
┌ 받은 초대 (1) ───────────────────────┐     제목·시간·주최자를 세 줄로,
│ 팀 회식  1월 5일 19:00–21:00  박민준   │     [거절][수락]은 아래 한 줄
│                       [거절] [수락]    │
└──────────────────────────────────────┘
읽기 전용 상세(TbModal): 제목 / 날짜·시간 / 반복 / 초대한 사람 / 내 상태
                       [닫기] [나가기]   (응답 전이면 [거절] [수락])
```
- `PENDING`이 없으면 구역을 그리지 않는다. 불러오는 중은 "불러오는 중이에요", 실패는 안내와 "다시 불러오기"다. 내 일정 목록은 그대로 쓴다.
- 달력·오늘·플래너에서 일정을 누를 수 있는 곳은, 초대 일정이면 `/events?invite={id}`로 읽기 전용 상세가 열린다. 수정·삭제·완료·기록 시작 단추가 없다.
- 응답 중에는 누른 단추 `loading`, 나머지 비활성. 404면 "초대를 찾을 수 없어요."를 보이고 목록을 다시 읽는다.
- "나가기"는 `tbConfirm`으로 확인한다. 단추의 접근 이름에 일정 제목을 넣는다("팀 회식 초대 수락"). 응답 뒤 포커스는 다음 초대, 없으면 화면 제목으로 간다.
- 로그아웃·계정 전환 때 바로 비운다. 오프라인 보관함에는 넣지 않는다.

### 5.4 문구

| 한국어 | 영어 |
|---|---|
| 언급해도 상대에게 알림은 가지 않아요. | Mentioning someone doesn't notify them. |
| 저장하면 새로 고른 친구에게 초대가 가요. | Saving invites the friends you just added. |
| 초대 안 함 / 응답 대기 / 수락 / 거절 / 나감 | Not invited / Waiting / Accepted / Declined / Left |
| 받은 초대 | Invitations |
| 수락 / 거절 / 나가기 | Accept / Decline / Leave |
| 초대 | Invited |
| 초대한 사람 | Invited by |
| 초대를 찾을 수 없어요. | Invitation not found. |
| 이 일정에서 나갈까요? | Leave this event? |
| 초대받은 사람의 달력에서도 사라져요. | It will also disappear from invitees' calendars. |
| 초대받은 일정을 불러오지 못했어요. | Couldn't load invited events. |
| 참석자는 20명까지 넣을 수 있어요. | You can add up to 20 attendees. |
| 초대를 너무 많이 보냈어요. 내일 다시 해 주세요. | Too many invitations. Try again tomorrow. |
| 초대할 수 있는 친구가 없어요. 친구를 추가해 주세요. | No friends to invite yet. Add a friend. |
| 친구 요청을 수락한 사람만 초대할 수 있어요. | You can only invite people who accepted a friend request. |
| 친구 아님 / 친구 화면 | Not a friend / Friends |
| 서로의 일정 초대도 취소돼요. | Event invitations between you are cancelled too. |
| 초대할 수 없는 참석자 | Attendee you can't invite |
| 연결된 사람을 불러오지 못했어요. | Couldn't load your connections. |
| 다시 불러오기 | Reload |
| 연결된 사람이 아니에요 | Not one of your connections |
| 누구의 프로필을 볼까요? | Whose profile do you want to see? |
| 대화를 시작할 수 없어요. | Couldn't start a conversation. |
| 참석자는 친구만 넣을 수 있어요. | You can only add friends as attendees. |
| 소개 · 태그 | Intro · tags |
| 함께할 활동을 소개해주세요. #태그 | Describe what you'll do together. #tag |

영어는 `features/i18n/dictionary.mjs`에 넣는다. 쓰이지 않게 되는 "로그인 상태에서는 아직 주소록 연락처를 참석자로 고를 수 없어요."(`:695`)는 지운다.

## 6. API

### 6.1 `GET /api/share/people/connected` (새로)

- 권한: 로그인한 본인. 요청 인자 없음. 남의 목록은 볼 수 없다.
- 응답 `data`: `[{ "id": "계정 ID", "nickname": "…", "friend": true }]`, 닉네임·ID 순. 이메일·상태·연락처 내용은 싣지 않는다. 연락처 이름·관계는 화면이 가진 주소록에서 `accountId`로 잇는다.
- 한도: 입력이 없고 결과가 내 연락처·친구 수를 넘지 않는다. 쪽 나눔은 두지 않는다. 연결이 수천 명이 되면 다시 본다.
- 오류: 401만. 빈 목록은 200 `[]`.
- 구현: `BE/social/ConnectedPeople`(새 서비스) 하나. 친구는 `status='ACCEPTED'`만 쓴다. 열린 계정의 기준은 채팅과 같게 하고(`BE/chat/infrastructure/CoreChatIdentity.java`의 `active`), 차단은 `SocialService.blocked`(양방향, `BE/social/SocialService.java:302`)를 쓴다. 이 기준이 같아야 프로필의 메시지 보내기가 후보와 어긋나지 않는다.

### 6.2 일정 저장의 참석자 검사와 초대 반영 (기존 경로)

- 대상: `POST`·`PUT` 일정(`BE/records/ScheduleController.java:22,24`가 부르는 `BE/records/RecordService.java:34,46`)과 할 일을 일정에 배치하기(`BE/records/RecordLinks.java:82,91`), 일정 삭제(`RecordLinks.deleteSchedule`, `:77`). 템플릿 적용(`BE/records/RecordActionsController.java:67`)은 참석자를 넣지 않아 그대로다.
- 같은 트랜잭션에서 예전 `attendeeIds`(수정은 행을 잠그고 읽는다)와 새 목록을 비교해 `EventInvites`가 초대를 만들고 취소한다. `PUT`은 본문 전체를 바꾸므로 목록에서 빠진 ID는 취소다.
- 검사: 새로 들어간 ID만. 서로 수락한 친구가 아니면 400 `VALIDATION_FAILED` "참석자는 친구만 넣을 수 있어요." 친구 아님, 없는 계정, 차단한 사이, 모르는 계정은 같은 응답이다. 본인 ID도 거절한다. 같은 ID는 하나로 합친다.
- 인원 초과는 400 "참석자는 20명까지 넣을 수 있어요.", 24시간 초대·이어받기 한도는 429 `RATE_LIMITED`. 어느 오류든 일정도 저장하지 않는다. 건수는 주최자 사용자 행을 잠그고 센다.
- 화면은 이 오류들에서 입력과 고른 참석자를 유지하고, 400이면 연결 목록을 다시 읽는다.
- `POST ...?splitFrom={id}&splitDate={date}`: 288-d. 원본이 내 것이 아니면 404. 반복이 아님, 첫 회차이거나 실제 회차가 아닌 날짜, 이미 이어받은 날짜는 400.
- `DELETE ...?trash=false`: 288-d의 되돌리기 조건에서만 알림을 생략한다.
- 동시 수정은 지금의 `version`, 중복 요청은 지금의 `Idempotency-Key`를 따른다. 같은 키 재시도는 처음 결과를 돌려주고 초대를 다시 만들지 않는다(`BE/records/RecordService.java:42-44`).

### 6.3 다시 쓰는 것

친구 여부·후보는 6.1, 차단·해제·목록은 `/api/share/blocks`(`features/share/shareClient.mjs`)를 쓴다. 개인 대화는 `chatApi.create({ kind: 'DM', name: null, memberIds: [id] })` 뒤 `/chat?room={roomId}`로 가며, 이미 있는 방은 그 방을 돌려준다(`BE/chat/application/ChatService.java:40`의 `create`).

### 6.4 초대 조회와 응답 (새로)

| 경로 | 권한 | 응답 |
|---|---|---|
| `GET /api/event-invites` | 본인이 받은 것 | `[{ id, status, organizerName, event: { title, startDate, endDate, startTime, endTime, recurrence } }]`. `PENDING`·`ACCEPTED`만 |
| `POST /api/event-invites/{id}/accept`·`decline`·`leave` | 초대받은 본인 | `{ id, status }` |
| `GET /api/schedules/{id}/invites` | 일정 주인 | `[{ inviteeId, status }]`. 친구가 아닌 사람은 `status: null` |

- `event`와 `recurrence`는 허용 목록으로 만든다. `recurrence`는 `frequency interval weekdays endMode until count exceptions[date, action, title, startTime, endTime]`만 싣는다(`BE/feature/RecurrenceRule.java:12,20`).
- 같은 응답을 다시 보내면 200과 같은 상태다. 남의 초대, 취소된 초대, 보이는 조건이 깨진 초대, 허용하지 않는 전이는 모두 404 "초대를 찾을 수 없어요."다. 응답은 행을 잠그고 바꿔 동시 요청 중 하나만 반영한다.
- `GET /api/schedules/{id}`는 초대받은 사람에게도 지금처럼 404다.
- shortcut: 받은 초대는 쪽 나눔 없이 모두 보낸다. 반복 펼치기는 화면이 한다. 수백 건이 되면 기간 인자를 더한다.

## 7. 저장

```sql
CREATE TABLE IF NOT EXISTS event_invite (
    id VARCHAR(26) NOT NULL PRIMARY KEY,
    organizer_id VARCHAR(36) NOT NULL,
    schedule_id VARCHAR(100) NOT NULL,
    invitee_id VARCHAR(36) NOT NULL,
    status VARCHAR(20) NOT NULL,
    invited_at VARCHAR(40) NOT NULL,
    split_from VARCHAR(100) NULL,        -- splitFrom으로 만든 꼬리의 원본 일정
    split_date VARCHAR(10) NULL,
    carried INT NOT NULL DEFAULT 0,       -- 상태를 이어받은 행
    notices VARCHAR(2000) NULL,           -- 24시간 안에 보낸 알림의 종류·시각(한도용)
    responded_at VARCHAR(40) NULL,
    source_deleted_at VARCHAR(40) NULL,
    UNIQUE KEY uk_event_invite (organizer_id, schedule_id, invitee_id),
    INDEX ix_event_invite_invitee (invitee_id, status),
    INDEX ix_event_invite_sent (organizer_id, invited_at),
    INDEX ix_event_invite_pair (organizer_id, invitee_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

- 일정 ID는 주인별이라 `organizer_id`와 함께 찾는다. 제목·시간은 복사하지 않는다.
- 보관: 원본 일정과 함께. 정리는 `AccountPurge`의 하루 작업(`BE/operations/AccountPurge.java:84`)에 더한다(288-e).
- 계정 삭제: `AccountPurge` 목록에 `organizer_id`, `invitee_id` 삭제를 더한다. 남의 일정 `attendeeIds`에는 계정 번호만 남고 "초대할 수 없는 참석자"로 보인다.
- 내려받기(`BE/operations/SettingsService.java:182`): `eventInvites`를 더한다. 보낸 것은 `scheduleId, inviteeId, status, invitedAt, respondedAt`, 받은 것은 `status, invitedAt, respondedAt`(남의 일정 내용은 싣지 않는다). 직접 백업은 그대로다.
- 화면 저장: 연결된 사람과 받은 초대는 메모리에만 둔다. `localStorage`에 쓰지 않고 계정이 바뀌면 바로 비운다.
- 개인정보 문구(`components/LegalDocument.vue`):
  - "1. 수집하는 개인정보 항목": "일정에 참석자를 초대할 때: 주최자와 참석자의 계정 번호, 응답, 초대·응답 시각"
  - 공개 범위(`:158`): "일정에 초대받은 사람은 초대한 사람의 닉네임과 일정의 제목·날짜·시간·반복을 봅니다. 초대한 사람은 응답을 봅니다."
  - "4. 지우는 절차": "다른 이용자가 자기 일정에 참석자로 적은 계정 번호는 그 이용자의 기록이라 남습니다."
  - 처리방침 판 규칙을 따른다: 배포일이 2027-01-01 전이고 v2.6 동의를 받은 운영 계정이 없으면 v2.6 본문에 넣고, 아니면 새 판·시행일을 사용자가 정한다.

## 8. 고칠 파일과 시험

### 8.1 파일

백엔드
- 새 `social/ConnectedPeople.java`(목록·검사), `social/EventInvites.java`(초대 표·상태·알림), `contract/EventInviteController.java`, `db/workspace/V26__event_invite.sql`.
- `social/SocialService.java`: 차단·친구 삭제 때 초대 취소. `planner/Rescheduler.java`: 수락한 초대를 고정 시간에 더한다. `operations/AccountPurge.java`, `operations/SettingsService.java`: 7절.
- `contract/ShareController.java`: 6.1 경로.
- `records/RecordService.java`: 일정 만들기·수정에 검사와 초대 반영. 기존 2·4인자 생성자는 남기고 검사기가 없으면 건너뛴다(`NotificationActionsTest`가 직접 만든다). `records/ScheduleController.java`: `splitFrom`·`splitDate`.
- `records/RecordLinks.java`: 배치 경로에 같은 처리, 삭제 때 `source_deleted_at`·취소 알림·`trash=false`.

프런트엔드
- 새 `store/connectedPeople.js`: 조회·상태·계정 전환 비우기, 로그인/로그아웃에 따른 "멘션 이름 목록"과 "참석자 후보"를 여기서 만든다.
- `store/tagging.js`: 이름 목록을 위에서 받고 가장 긴 이름 판정으로 바꾼다.
- `store/people.js`: `openProfile`이 ID나 이름을 받는다. 로그인 상태는 예시 표를 쓰지 않는다.
- `components/`: `ProfileModal.vue`, `TagMentionInput.vue`(후보 키를 ID로, 도움말·오류, 멘션을 끄는 속성), `CommunityCreateModal.vue`(로그인 상태에서 멘션 끄기), `RichText.vue`(남의 글용 속성), `PersonTag.vue`(ID 전달), `PostComposer.vue`, `AccountAddressBook.vue`, `LegalDocument.vue`.
- `views/events/EventListView.vue`(후보·칩·안내, 저장 오류 필드에 `attendeeIds: ['참석자']`), `views/address/ProfileCardView.vue`, `views/community/CommunityBoardView.vue`, `views/community/CommunityHomeView.vue`.
- 연결 목록 다시 읽기: `store/accountContacts.js`(연결·해제), `views/share/FriendsView.vue`(수락·삭제·차단, 삭제·차단 확인 창에 "서로의 일정 초대도 취소돼요." 추가. 프로필 창의 차단 확인도 같다), `views/share/BlockListView.vue`(해제), `ProfileModal.vue`(차단·해제, 열 때), 참석자 선택창(열 때, 저장 400).
- `views/planner/ProjectCanvasView.vue`(로그인 상태 담당자 ⓘ 없음). 업무 위키의 `나`는 `PersonTag.vue`에서 처리한다.
- 새 `store/eventInvites.js`(읽기 전용 목록·응답), `features/records/scheduleStore.mjs`(분할에 `splitFrom`·`splitDate`, 되돌려 지울 때 `trash=false`), `features/planner/dayData.js`(합치기, 합계 제외), `views/home/CalendarView.vue`, `views/home/HomeView.vue`.
- `features/i18n/dictionary.mjs`, `frontend/scripts/frontend-api-contract.mjs`(6.1·6.4 응답).

문서: `docs/api/current-api-inventory.md`, `docs/api/frontend-backend-2026-10-10/specification.md`(새 경로, 참석자 검사·초대), `docs/database/current-database.md`, `docs/dev-docs/08-사용자-기능-및-테스트-케이스.md`(UF-13의 "공유 권한은 생기지 않는다"를 고친다. UT-24의 404는 유지), `docs/dev-docs/13-사용자-매뉴얼.md:128`, `docs/dev-docs/04-메뉴기능-목록서.md`(MN-20·MN-66).

### 8.2 깨지거나 확인할 기존 시험

| 시험 | 이유 |
|---|---|
| `tests/self-profile.test.mjs` | `profileOf`·창 내용이 바뀐다. 로그인 상태의 관계 '나'와 메일은 유지 |
| `tests/post-author.test.mjs`, `tests/writing-flows.test.mjs` | 멘션 이름 목록과 판정 |
| `tests/browser-check-fixes.test.mjs:217-219` | `ProfileCardView`의 소스 문자열 검사. 로그인 분기를 넣으면 고친다 |
| `tests/tb-modal-batch6.test.mjs:173` | 참석자 줄 마크업 정규식. `attendeeCandidates` 이름을 유지하면 그대로 |
| `tests/tb-modal-batch4.test.mjs`, `tests/confirm-personal.test.mjs` | 참석자 작성 중 판정, `onBlock` 확인 창 |
| `tests/schedule-store.test.mjs` | 계정 ID만 보내는 규칙은 유지. 분할 요청에 `splitFrom`·`splitDate`, 되돌리기에 `trash=false` |
| `NotificationActionsTest`, 차단·계정 삭제·재배치·내려받기의 서버 시험 | 새 표를 만지는 경로. 시험용 스키마 구성은 확인 안 함 |

### 8.3 새 시험

- 서버: 연결된 사람 = 연결 연락처 ∪ 수락 친구. 보류 요청, 양방향 차단, 닫힌 계정, 나 자신 제외, 이메일 없음.
- 서버: 참석자 검사. 친구 초대, 친구 아닌 연결 연락처·남의 ID 400, 같은 일정의 옛 ID는 초대 없이 저장, 21명째 400, 51번째 초대 429, 배치 경로.
- 서버: 상태 전이 표의 허용·거절, 차단·친구 삭제 때 양방향 취소(해제·재수락 뒤에도 유지), 분할 이어받기(첫 회차·회차 아닌 날짜·중복·11번째 거절), 삭제·복원·완전 삭제, 계정 삭제.
- 서버: 하루 5건·1시간 간격, 알림 문구에 닉네임 없음, 친구가 아닌 사람의 `status: null`, 다른 일정의 `trash=false` 무시.
- 서버: 초대 응답에 `body`·`category`·`color`·다른 참석자가 없다. 그룹 캘린더·`/api/schedules/occurrences`에 초대 일정이 섞이지 않는다.
- 화면: 로그인 상태의 후보·강조에 예시 이름 없음. 조회 실패 때 참석자 값 유지. 계정 전환 때 비움. 긴 이름 우선·이름 뒤 경계·공백 있는 닉네임·같은 이름 둘. 초대 일정이 계획 합계에 안 들어가고 수정 단추가 없음.

### 8.4 수용 기준

1. 로그인하고 `@`를 치면 내 연락처와 친구만 보이고 예시 인물은 없다.
2. 어느 한쪽이 차단하면 두 사람의 멘션·참석자 후보에서 서로 사라진다. 이미 저장한 참석자는 "초대할 수 없는 참석자"로 남는다.
3. 수락되지 않은 친구 요청의 상대와 계정만 연결한 연락처는 참석자로 고를 수 없다. 연결 연락처는 선택창에 "친구 아님" 비활성 줄과 안내로 보인다. 보류 요청의 상대는 연결 연락처가 아니면 멘션 후보에도 없다.
4. A가 친구 B를 참석자로 저장하면 B에게 알림과 "받은 초대"가 생긴다. 수락 전에는 B의 달력에 없고, 수락하면 제목·시간이 보인다.
5. A가 시간이나 반복을 바꾸면 B의 달력도 바뀌고 알림이 온다. A가 B를 빼거나 일정을 지우면 사라지고, 휴지통에서 복원하면 다시 보이며 알림이 한 번 온다. "이 회차부터" 수정 뒤에도 B는 다시 수락하지 않는다.
6. 프로필 창의 차단이 친구 화면의 차단 목록에 나타난다. 메시지 보내기는 그 사람과의 대화방을 연다.
7. 상대 프로필에 소개·연속 기록·가입 월이 없고, 내가 적지 않은 메일이 없다.
8. 커뮤니티 글의 `@이름`은 로그인 상태에서 눌리지 않고, 커뮤니티 소개를 쓸 때 `@` 후보가 뜨지 않는다.
9. 로그아웃 상태의 주소록·프로필·참석자 화면은 이전과 같다.
10. 친구를 수락하거나 차단을 푼 뒤 새로 고치지 않아도 후보에 반영된다. 참석자 400이 나면 입력과 고른 값이 남는다.
11. 로그인 상태에서 업무 위키의 `나`와 프로젝트 캔버스 담당자에는 ⓘ가 없다.
12. 나를 차단한 사람의 연결된 연락처에도 "차단"이 보이고, 차단 사실을 알리는 문구는 없다.
13. 거절·나가기를 하면 B의 화면에서 사라지고 A는 연결된 동안 상태를 본다. 어느 쪽이든 차단하면 사라지고 해제해도 돌아오지 않는다.
14. B는 A의 일정 설명과 다른 참석자를 어느 화면·응답에서도 볼 수 없고, 고치거나 지울 수 없다.
15. A나 B가 친구를 삭제하면 B의 "받은 초대"·달력에서 사라지고, 다시 친구가 돼도 돌아오지 않는다. 분할 뒤의 새 일정에도 초대가 생기지 않는다.

### 8.5 배포·되돌리기

- V24·V25 다음에 V26. 서버를 먼저, 화면을 다음에 배포한다.
- 서버는 새 참석자로 친구의 계정 ID만 받는다. V26 전의 `attendeeIds`는 초대가 되지 않는다.
- 되돌리기: 화면을 먼저, 서버를 다음에. 표는 남기고 `attendeeIds`는 그대로다. 그사이 빠진 참석자는 다시 올렸을 때 "보이는 조건"(288-c) 때문에 보이지 않는다.

## 9. 남은 확인

- 오프라인에서 만든 일정이 나중에 전송될 때 참석자 400·429가 나면 보관함이 어떻게 보이는지(확인 안 함). 기존 입력 오류 처리와 같게 둔다.
- 오프라인 분할이 `splitFrom`·`splitDate`를 보관함에 함께 남기는지(확인 안 함). 안 남으면 남기도록 한다.
- 휴지통(V28)이 먼저 배포되지 않으므로 `trash=false`는 이 설계에서 먼저 받고, 휴지통 설계가 같은 인자를 "휴지통에 안 넣음"으로 함께 쓴다.
- `friend`와 연락처를 합친 이름이 긴 320px 후보 목록의 말줄임은 브라우저로 확인한다.
