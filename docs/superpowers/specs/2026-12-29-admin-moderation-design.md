# 관리자 검토·제재 설계

- 작성일: 2026-12-29
- 상태: 설계, 작업자 판단은 2026-12-29 사용자 확정, 구현 안 함
- 기준 커밋: 8ee9cd46
- 결정 번호: DEC-275~284. Flyway: V24(선배 임시 가리기), V25(커뮤니티 제재)
- 앞 설계와의 의존: [버그 제보 자동 첨부](2026-12-29-automation-bugreport-design.md)(V22, `support_screenshot`, 관리자 CS 화면) 위에 문의 단계를 얹는다. [2단계 인증](2026-12-29-user-2fa-sessions-design.md)(V23)과는 겹치지 않는다. [선배](2026-12-26-mentor-design.md), [모니터링](2026-12-26-monitoring-design.md)(Discord 웹훅)
- 대상: backlog IMP-113, 116, 117, 123, 124, 126, IMP-034의 상태 흐름 항목

아래에서 `BE`는 `backend/src/main/java/kr/timebar/diary`, `FE`는 `frontend/src`다.

## 1. 의도·목표·제외 범위·하지 말 것

**의도.** 운영자 한 명이 새 글을 확인해 지우고, 분쟁 글은 잠시 가리고, 문제 계정의 커뮤니티 이용을 제한하고, 문의와 버그를 끝까지 따라갈 수 있게 한다.

**목표**
1. 커뮤니티와 선배의 새 글 목록에서 보고 지운다. 새 글이 있으면 Discord로 알린다.
2. 선배 글·답글을 최대 30일 가릴 수 있다.
3. 커뮤니티 제재(경고, 기간 정지, 영구 정지), 해제, 이의 경로.
4. 신고 접수 한도와 관리자 신고 목록의 쪽 나누기.
5. 버그·개선 요청의 단계, 심각도, 묶기, 유형별 수치, 관리자 첫 화면.
6. 내 자료 내려받기에 선배 자료를 넣는다.

**제외.** 메일·푸시, 자동 판정(AI), 새 글의 승인 뒤 공개, 댓글·답글의 새 글 목록(신고로 다룬다), 수정 알림, 선배 프로필의 임시 가리기, 관리자가 편집하는 FAQ, 채팅 메시지 삭제. 제재는 계정 단위로 적용한다.

**하지 말 것**
- Discord 알림에 제목·본문·작성자·계정 ID를 넣지 않는다.
- 익명 질문의 작성자를 새 글 목록·제재 기록·감사 상세에서 드러내지 않는다. 확인은 지금처럼 신고 처리의 '작성자 확인'으로만 한다.
- 관리자 API 호출 코드를 사용자 앱이 가져오는 모듈에 두지 않는다(`frontend/tests/user-build-no-admin.test.mjs`).
- 문의의 기존 상태 4종을 바꾸거나 늘리지 않는다.

## 2. 지금 상태

- 커뮤니티 글·댓글은 `feature_record`의 `POST`·`COMMENT`이고 소유자 칸이 커뮤니티 ID다(`BE/social/SocialService.java:209-214`, `:287-291`). `(kind, created_at)` 색인이 있다(`backend/src/main/resources/db/workspace/V6__frontend_feature_records.sql:11`).
- 관리자 화면은 신고된 것만 보인다(`BE/operations/AdminService.java:253-267`). 커뮤니티 신고 처리는 `:269-293`, 30일 가리기는 `BE/social/SocialService.java:185-186`, `:244-253`이다. 작성자에게는 가린 글도 보인다(`:192`).
- 선배 신고 처리는 `HIDE`·`IGNORE`·`WARN`·`REVOKE`다(`BE/mentor/MentorReportService.java:145-151`). 숨김은 되돌리지 않는다(`:218-227`). 보이는 조건은 `BE/mentor/MentorContentService.java:47`(답글), `:330`(글), `:376`(답글 쓰기 대상)에 모여 있다.
- 알림 웹훅은 `ALERT_DISCORD_WEBHOOK_URL`이고 지금은 셸 스크립트가 보낸다(`scripts/deploy/alert.sh:5`).
- 문의 상태는 `OPEN`·`IN_PROGRESS`·`ANSWERED`·`HOLD`다(`BE/operations/AdminService.java:223-233`, `FE/features/support/tickets.mjs:4-9`).
- 내려받기는 계정이 소유한 `feature_record`와 프로필을 담는다(`BE/operations/SettingsService.java:182-190`). 선배 표와 커뮤니티가 소유한 내 글은 여기에 해당하지 않는다.
- 관리자 앱의 첫 주소 `/admin`은 사용자 관리다(`FE/admin/menu.js:24`).

## 3. 검토한 방식

| 주제 | 방식 | 판단 |
|---|---|---|
| 새 글 알림 | A. API 서버가 5분마다 새 글 수를 세어 웹훅으로 보낸다 | **선택.** 글 저장과 분리되고 몰려도 한 번이다 |
| | B. 글을 저장할 때 바로 보낸다 | 글마다 알림이 가고 저장이 외부 응답에 묶인다 |
| | C. 셸 스크립트가 DB를 읽는다 | 감시 컨테이너에 DB 접속 값을 넣어야 한다 |
| 새 글 화면 | A. 한 화면에 '커뮤니티'·'선배' 탭 | **선택.** 신고 화면과 같은 모양이고 저장소별로 쪽을 나눌 수 있다 |
| | B. 두 저장소를 합친 한 목록 | 합친 쪽 나누기 코드가 따로 든다 |
| 제재 저장 | A. 새 표 `community_sanction` | **선택.** 쓰기마다 조회하고 처리자 칸을 분명히 거를 수 있다 |
| | B. `feature_record` 종류 추가 | 사용자 소유 기록의 내려받기·복원 흐름에 섞인다 |
| 버그 흐름 | A. 상태 4종은 두고 유형별 '단계'를 더한다 | **선택.** 옛 문의, 48시간 계산, 스크린샷 만료 규칙이 그대로다 |
| | B. 상태 값을 유형별로 바꾼다 | 옛 값 변환과 만료 규칙 재정의가 필요하다 |

## 4. 결정

### 사용자 결정
- 새 글 확인(목록·삭제·Discord 알림)은 커뮤니티와 선배를 한 번에 만든다(2026-12-26 선택, DEC-257).
- 새 글 확인이 병합되기 전에는 `main`을 배포하지 않는다. 실제 서버의 관리자 접속 확인(IMP-121)도 배포 조건이다(DEC-257).
- 범위에서 뺀 기능의 흔적은 숨기고 코드·경로는 남긴다(2026-12-29). 관리자 메뉴에서는 '구독/결제 관리'를 숨긴다(IMP-118). `/admin/billing` 경로와 화면 파일은 둔다.
- 관리자 새 글 목록에는 비공개 커뮤니티의 글도 보이고, 처리방침에 적는다(2026-12-29).

### 작업자 판단(2026-12-29 사용자 확정)

| DEC | 내용 |
|---|---|
| 275 | 새 글 목록은 게시글만 다룬다(커뮤니티 글, 선배 팁·질문·면접 후기·선배의 하루 — 선배 2차 설계에서 넓힘). 질문 시간 공지와 1:1 글은 넣지 않고 신고로 다룬다. 커뮤니티 글은 지우면 댓글·좋아요까지 없어지고, 선배 글은 '숨김'(관리자가 풀 수 있음, DEC-400으로 바뀜)으로 처리한다. 권한은 `ADMIN_OPS` |
| 276 | Discord 알림은 API 서버가 5분마다 모아 개수만 보낸다. 같은 웹훅을 쓰고 비어 있으면 아무것도 하지 않는다 |
| 277 | 선배 임시 가리기는 글·답글에만, 신고 처리에서 한 번, 30일. 작성자에게는 보인다. 채택은 지우지 않고 가린 동안만 표시에서 뺀다. 커뮤니티도 30일이 지난 뒤의 재가리기는 409로 알린다 |
| 278 | 제재는 `WARN`·`SUSPEND`(1·7·30일)·`BAN`. 계정 정지와 별개이고 커뮤니티에만 적용한다(그룹 제외). 커뮤니티·선배·커뮤니티 채팅에서 남이 보는 글을 쓰는 요청을 막고, 6-4의 소유자 관리와 비공개 전환은 허용한다. 매니저 권한(DEC-418~423으로 더함), 커뮤니티 방의 '같이 하기' 참여(DEC-371로 더함), DEC-393의 선배 첨삭·면접 글쓰기도 막는다. 방장의 소유자 관리는 그대로 허용한다. 더 센 제재로는 한 번에 바꾼다. 적용 중에도 경고할 수 있다 |
| 279 | 이의는 1:1 문의로 받고 관리자가 사유를 적어 해제한다. 제재 기록에는 근거 글을 연결하지 않는다. 선배 신고의 기존 '경고'는 알림만 그대로 두고 제재 기록을 자동으로 만들지 않는다 |
| 280 | 신고는 계정마다 최근 24시간 20건(커뮤니티·채팅·이용자·선배 합계). 로그인 신고에만 적용하며, 공개 포트폴리오 신고는 접속 주소 제한(DEC-418)을 쓴다. 관리자 신고 목록은 20건씩 |
| 281 | 버그·개선 요청에 단계, 버그에 심각도, 같은 건 묶기(한 단계 깊이), 처리 번호. 심각도·묶기·번호는 사용자에게 보내지 않는다 |
| 282 | 유형별 수치는 미처리, 48시간 초과, 이번 주 접수, 이번 주 처리 |
| 283 | `/admin`은 새 첫 화면, 사용자 관리는 `/admin/users`로 옮긴다 |
| 284 | 내려받기에 선배 자료, 내가 쓴 커뮤니티 글·댓글, 내 제재 기록을 넣고 다른 사람의 글과 식별자는 뺀다 |

## 5. 화면

공통: `Tb*` 컴포넌트와 관리자 화면의 기존 `.card.list`·`.badge`·`.filter`를 쓴다. 로딩·오류(다시 시도)·빈 목록은 `TbStateView`. 390·320px에서 행은 한 열로 쌓고 버튼은 44px 이상이다. 처리 뒤 포커스는 다음 행의 첫 버튼, 없으면 목록 제목으로 옮긴다. 상태는 색만이 아니라 글자 이름표로 보인다. 관리자 앱은 비로그인이면 로그인으로 가고(`FE/admin/router.js`), 역할이 없으면 지금의 권한 안내를 보인다.

### 5-1. 새 글 (`/admin/posts`, 메뉴 '새 글 확인')

```
넓은 화면
새 글 확인                                        [새로고침]
[커뮤니티] [선배]
| 글                          | 곳 · 작성자        | 올린 때   | 처리            |
| 제목 / 본문 앞 3줄 [전체 보기] | 아침 모임(비공개)·민 | 12-29 14:02 | [지우기] [작성자 제재] |
| 제목  [가림] [신고 2]        | 선배 질문 · 익명    | 12-29 13:40 | [지우기]          |
                         [이전] 1 / 4 [다음]

390·320px
[커뮤니티][선배]
+ 제목 [신고 2] -------------+
| 본문 앞 3줄 [전체 보기]     |
| 곳 · 작성자 · 올린 때        |
| [지우기]     [작성자 제재]   |
+---------------------------+
```

- 최신순, 20건씩. 익명 질문은 작성자 자리에 '익명', '작성자 제재' 버튼 없음. 숨긴 선배 글은 '숨김' 이름표만 있고 '지우기' 없음. 작성자가 지운 글은 나오지 않는다.
- '지우기'는 `tbConfirm`으로 확인한다. 처리 중에는 그 행의 버튼을 비활성화한다. 404는 '이미 지워진 글이에요', 409는 '내용이 바뀌었어요'로 알리고 목록을 다시 읽는다.

### 5-2. 신고 화면 (`/admin/moderation`)

- 탭 `커뮤니티 | 선배 | 제재 | 금칙어`(금칙어는 DEC-418~423으로 더함). `커뮤니티` 탭에는 공개 포트폴리오 신고도 함께 보인다. 두 신고 탭에 [처리 대기|처리함](선배는 대기만), 20건씩, 배지의 대기 수는 전체 대기 수다.
- 선배 행에 [30일 가리기](글·답글만)를 더한다. 가린 행에는 '{date}부터 가렸어요. 30일이 지나면 다시 보여요.'와 나머지 처리 버튼을 남긴다.
- 커뮤니티 행과 선배의 이름 있는 행(익명은 작성자 확인 뒤)에 [작성자 제재].

### 5-3. 제재 탭과 제재 창

```
[적용 중 | 전체]                         [제재하기]
| 계정 | 종류     | 끝나는 때 | 사유 | 처리           |
| 민   | 7일 정지 | 01-05     | 광고 | [해제]          |

제재 창 (TbDialog)
대상: 민
( ) 경고  ( ) 기간 정지 [1일|7일|30일]  ( ) 영구 정지
사유 [___________________] 0/200
'사유는 대상에게 그대로 보여요. 글 제목이나 신고자를 적지 마세요.'
                                  [취소] [제재하기]
```

적용 중 제재가 있는 계정은 현재 제재를 위에 보이고 '바꾸면 지금 제재는 끝나요'를 안내한다. 더 센 종류·기간과 경고만 고를 수 있다. [제재하기]만 있는 진입(제재 탭)에서는 계정 검색 칸을 둔다(`adminClient.allUsers`). 영구 정지는 한 번 더 확인한다. 해제 창은 해제 사유(1~200자)를 받는다. Esc로 닫고 열었던 버튼으로 포커스를 돌린다.

### 5-4. 제한된 사용자

커뮤니티·선배 화면(`FE/views/community/CommunityHomeView.vue`, `CommunityFeedView.vue`, `CommunityBoardView.vue`, `CommunityCreateView.vue`, `FE/views/mentor/*`) 위에 `TbBanner`를 둔다.

```
(!) 커뮤니티 이용이 제한됐어요. 1월 5일까지 글과 댓글을 쓸 수 없어요.
    이유: 광고 글 반복   [문의하기]
```

6-4에서 막는 쓰기·고치기 버튼은 비활성이고 `aria-describedby`로 배너를 가리킨다. 허용하는 동작(가입 메시지 칸을 숨긴 바로 가입, 소유자의 승인·공개 범위 좁히기, 프로필 비공개 전환)의 버튼은 켜 둔다. 읽기·지우기·신고·차단·나가기는 그대로다. 제한 상태를 읽지 못하면 배너 없이 두고 서버의 403 문구를 보인다. 비로그인·시연 계정은 해당 없음.

### 5-5. 문의 처리 (`/admin/cs`)

문의 창에 버그 설계의 '함께 온 정보' 아래로 더한다.

```
유형 [버그 제보]   상태 [접수|처리 중|답변 완료|보류]
단계 [없음|재현 확인|수정 중|배포 완료]     (개선 요청: 없음|검토 중|계획됨|반영함)
심각도 [미정|서비스 중단|기능 오류|불편|문구]  (버그만)
같은 건의 대표 [문의 선택 v]   처리 번호 [BUG-12]
답변 [__________]  [ ] 묶인 문의 3건에도 같은 상태·단계·답변 적용
                   (!) 답변이 묶인 모두에게 가요. 개인 내용은 적지 마세요.
```

- 목록 위에 유형별 수치 3행(일반·버그·개선). 대표 문의에는 '묶음 {n}건', 묶인 문의에는 '중복' 이름표. 일반 문의에는 단계·심각도·묶기를 보이지 않는다.
- 창에도 유형 이름표를 보이고, 유형·상태 이름표 앞에 화면에 보이지 않는 '유형'·'상태' 접두사를 둔다.
- 사용자 `/settings/support`의 내 문의에는 단계가 있으면 상태 옆에 단계 이름을 보인다.

### 5-6. 관리자 첫 화면 (`/admin`)

```
지금 처리할 것
[선배 심사 대기 2] [신고 대기 5] [48시간 넘은 문의 1] [버그 미처리 3] [24시간 새 글 12]
운영 지표   계정 120(이용 중 118) · 7일 새 글: 커뮤니티 14, 선배 3 · 선배 답변 6
최근 관리자 조치 5건                                            [감사 로그]
```

'새 글'과 '선배' 글 수에는 선배 2차 설계 뒤 면접 후기·선배의 하루도 든다. 390·320px에서는 2열, 1열. 각 칸은 해당 목록으로 가는 링크다. 역할에 없는 칸은 서버가 보내지 않아 그리지 않는다. 0은 '0'으로 보인다. 서버 상태는 넣지 않는다(DEC-31).

### 5-7. 문구 (`dictionary.mjs`)

| 한국어 | 영어 |
|---|---|
| 새 글 확인 | New posts |
| 지우기 / 작성자 제재 | Delete / Restrict author |
| 이 글을 지울까요? 댓글과 좋아요도 함께 없어지고 되돌릴 수 없어요. | Delete this post? Comments and likes go too. This can't be undone. |
| 이 선배 글을 숨길까요? 답변도 안 보여요. 숨긴 글에서 다시 보이게 할 수 있어요. | Hide this mentor post? Answers are hidden too. You can restore it from Hidden items. |
| 30일 가리기 / 가림 | Hide for 30 days / Hidden for now |
| 운영자가 확인하는 동안 다른 사람에게 보이지 않아요. | Others can't see this while the operator reviews it. |
| 이미 30일 동안 가렸어요. 삭제하거나 문제없음으로 마쳐 주세요. | Already hidden for 30 days. Remove it or mark it as fine. |
| 제재 / 제재하기 / 해제 | Restrictions / Restrict / Lift |
| 경고 / 기간 정지 / 영구 정지 | Warning / Temporary ban / Permanent ban |
| 커뮤니티 이용이 제한됐어요. {date}까지 글과 댓글을 쓸 수 없어요. | Community use is restricted. You can't post or comment until {date}. |
| 커뮤니티 이용이 제한됐어요. 글과 댓글을 쓸 수 없어요. | Community use is restricted. You can't post or comment. |
| 운영 기준에 따라 경고를 받았어요. 이유: {reason} | You received a warning. Reason: {reason} |
| 커뮤니티 이용 제한이 해제됐어요. | Your community restriction was lifted. |
| 신고는 하루 20건까지 할 수 있어요. 급하면 문의로 알려 주세요. | You can report up to 20 times a day. Contact us if it's urgent. |
| 재현 확인 / 수정 중 / 배포 완료 | Reproduced / Fixing / Released |
| 검토 중 / 계획됨 / 반영함 | Reviewing / Planned / Shipped |
| 서비스 중단 / 기능 오류 / 불편 / 문구 | Outage / Broken feature / Inconvenience / Wording |
| 같은 건의 대표 / 묶음 {n}건 / 중복 | Main ticket / {n} grouped / Duplicate |
| 답변이 묶인 모두에게 가요. 개인 내용은 적지 마세요. | Your reply goes to everyone grouped here. Leave out personal details. |
| 바꾸면 지금 제재는 끝나요 | Saving this ends the current restriction |
| 지금 처리할 것 / 운영 지표 / 최근 관리자 조치 | To do / Metrics / Recent admin actions |

## 6. API

모든 `/api/admin/**`은 관리자 2단계 인증과 역할 검사를 거치고, 쓰기는 `requireLiveActor`를 먼저 한다(`BE/operations/AdminService.java:314-318`). 목록 응답은 `{items, page, size, total}`(`size` 1~100, 기본 20).

### 6-1. 새 글

| 요청 | 내용 |
|---|---|
| `GET /api/admin/posts/community?page` | `id, communityId, communityTitle, visibility, authorId, authorName, title, body, createdAt, hiddenAt, commentCount, pendingReports, version` |
| `DELETE /api/admin/posts/community/{communityId}/{postId}?version` | 204. 404 없음, 409 버전 |
| `GET /api/admin/posts/mentor?page` | `id, kind, title, body, anonymous, authorId?, authorName?, createdAt, status, hiddenAt, pendingReports, version`. 익명이면 작성자 두 필드를 **넣지 않는다**. 지운 글 제외. 선배 2차 설계 뒤에는 면접 후기·선배의 하루도 넣고, `EXPERIENCE`는 `company, stage, questionTypes, prep`, `DAY`는 `blocks`도 보인다(신고 상세도 같다) |
| `DELETE /api/admin/posts/mentor/{id}?version` | 204. 상태를 `HIDDEN`으로. 이미 숨김·삭제면 409 |

- 지우면 같은 트랜잭션에서 그 글(커뮤니티는 댓글 포함)의 대기 신고를 '삭제'(`REMOVE`/`HIDE`)로 닫고, 신고자와 작성자에게 지금의 문구로 알린다(`AdminService.java:287`, `:291`). 감사 `POST_REMOVE {kind, id}`.
- 역할은 `ADMIN_OPS`. 응답·감사에 본문을 복사해 저장하지 않는다.

### 6-2. Discord 알림

- 새 서비스 `BE/operations/NewPostAlert`. `@Scheduled(fixedDelay = 5분)`.
- 지난번에 센 시각(`since`)부터 1분 전(`until`, 초 단위로 자름. 저장 중인 글을 놓치지 않는 여유)까지 새 커뮤니티 글과 선배 팁·질문 수를 센다(선배 2차 설계 뒤에는 면접 후기·선배의 하루도 센다). 합이 0이면 `since`만 옮긴다. 아니면 `[Timebar Diary] 새 글 {n}건(커뮤니티 {a}, 선배 {b}). 관리자 화면에서 확인해 주세요.`를 보낸다.
- `since`는 `feature_record`(SYSTEM, `SETTING`, `new-post-alert`)에 둔다. 없으면 `until`로 만들고 보내지 않는다. 2xx일 때만 옮기므로 실패하면 다음 번에 합쳐 보낸다.
- 커뮤니티 글의 `created_at`은 글자 칸이라 `Z`를 뺀 `yyyy-MM-ddTHH:mm:ss`로 `>= since`, `< until`을 비교한다.
- 주소는 환경변수 `ALERT_DISCORD_WEBHOOK_URL`(https만, 리다이렉트를 따르지 않음, 제한 시간 10초). 비었거나 형식이 다르면 아무것도 하지 않는다. 주소는 로그·오류 문구에 남기지 않고 실패는 상태 코드만 기록한다.
- 전송은 DB 트랜잭션 밖에서 한다. 글 저장은 이 전송과 무관하게 성공한다. 서버가 여러 대면 같은 알림이 겹칠 수 있다(허용).
- `infra/deploy/compose.yml`의 `api.environment`에 이 변수를 더하고 `.env.example` 설명에 '새 글 알림'을 더한다.

### 6-3. 선배 임시 가리기

- `PUT /api/admin/mentor/reports/{id}` `{action}`에 `TEMP_HIDE`를 더한다. 응답 `{id, action, hiddenAt}`. 신고는 `PENDING`으로 남는다. `PROFILE`·`DIRECT`·`DIRECT_MSG`·`SESSION`·`REVIEW`·`RCOMMENT`·`IVREQUEST`·`IVMENTOR` 대상은 400(선배 2차 설계들에서 넓힘), 이미 가렸거나 30일이 지난 대상은 409.
- `IGNORE`·`WARN`은 `hidden_at`을 비운다. `HIDE`·`REVOKE`는 지금처럼 숨긴다. 이렇게 풀린 대상은 새 신고가 오면 다시 가릴 수 있다(커뮤니티와 같다).
- 작성자에게 커뮤니티와 같은 문구로 알린다(`AdminService.java:282`). 감사 `MENTOR_REPORT {action: TEMP_HIDE}`.
- 조회 조건: `hidden_at IS NULL OR hidden_at <= (지금 - 30일) OR 작성자 = 보는 사람`. 글 조건, 답글 조건, 답글 쓰기 대상에 모두 넣는다(2절의 세 곳). 바인딩이 늘어 호출부를 함께 고친다. 만료는 조회 시각으로 판정하고 정리 작업은 없다.
- 효과: 목록·검색·상세·비슷한 질문·개수·프로필 활동·도움됐어요·신고·답글 쓰기에서 남에게 없는 글이 된다. 가린 채택 답변은 채택·해결 표시에서 빠지고 풀리면 돌아온다.
- 응답에는 작성자 본인에게만 `hiddenAt`을 넣는다.
- 커뮤니티 `HIDE`도 30일이 지난 대상이면 409로 알린다.

### 6-4. 커뮤니티 제재

| 요청 | 본문·응답 | 오류 |
|---|---|---|
| `GET /api/admin/sanctions?state=active\|all&userId&page` | `id, userId, nickname, kind, reason, startsAt, endsAt, liftedAt, liftReason` | 403 |
| `POST /api/admin/sanctions` | `{userId, kind, days?, reason, replaceId?}`. 201 | 400(종류, `SUSPEND`의 days 1·7·30, 사유 1~200자, 자기 자신, 더 세지 않은 교체), 403, 404, 409(적용 중 정지·영구 정지가 있는데 `replaceId` 없이 `SUSPEND`·`BAN`, `replaceId`가 적용 중이 아님) |
| `PUT /api/admin/sanctions/{id}/lift` | `{reason}` 1~200자 | 404, 409(이미 해제·만료, 경고) |
| `GET /api/user/community-restriction` | `{kind, endsAt, reason}` 또는 `null`. 내 것만 | 401 |

- 적용 중 = `lifted_at IS NULL AND (kind='BAN' OR (kind='SUSPEND' AND ends_at > 지금))`. 만료 처리 작업은 없다.
- 관리자 역할 계정은 최고 관리자만 제재·해제한다(`AdminService.guardAdminTarget`, `:199-201`). 만들 때는 대상 계정 행을 잠근다(`lockedWithActor`). 겹친 요청은 뒤의 것이 409, 경고는 버튼 비활성으로 겹침을 줄인다.
- 제재 올리기: `replaceId`를 주면 한 트랜잭션에서 기존 것을 해제(해제 사유 '더 센 제재로 바꿈')하고 새 제재를 만든다. 둘 다 되거나 둘 다 안 되고, 알림은 새 제재 1건이다. 더 세다는 것은 `BAN`이거나 끝나는 때가 더 늦은 것이다. 낮추려면 해제한 뒤 다시 만든다.
- `WARN`은 정지·영구 정지 중에도 만들 수 있고 `replaceId`를 받지 않는다.
- 만들기·해제는 감사 `SANCTION_CREATE {kind, replaceId?}`·`SANCTION_LIFT {kind}`, 대상 알림(분류 `커뮤니티`, 이동 `/settings/support`).
- 서비스를 둘로 나눈다. `SanctionGate`(`requireWritable`, 내 제한 조회)는 `JdbcTemplate`만 의존하고 사회·선배·채팅 서비스가 부른다. `SanctionAdminService`(만들기·해제·목록)만 `AdminService`에 의존한다. `AdminService`가 `SocialService`를 받으므로 한 클래스로 만들면 순환 의존으로 서버가 뜨지 않는다. `guardAdminTarget`은 `private`에서 패키지 범위로 넓힌다.
- 요구: 커뮤니티·선배·커뮤니티 채팅에서 남이 보는 글을 쓰는 모든 요청은 제재 검사를 지난다. 서비스 계층의 `SanctionGate.requireWritable(userId)` 한 함수를 아래에서 부른다. 선배 2차 설계가 구현되면 `MentorDirectService`, `MentorSessionService`, `MentorPublishJob`과 DEC-393의 요청도 이 함수를 부른다. 매 요청 DB를 읽어 토큰 갱신과 상관없이 바로 적용한다. 새 오류 코드 `COMMUNITY_RESTRICTED`(403, 문구에 끝나는 날).
  - 커뮤니티(`COMMUNITY`만. 같은 함수를 쓰는 `GROUP` 요청은 검사하지 않는다): 만들기·고치기, 가입 메시지가 있거나 승인이 필요한 가입 신청, 회원 초대, 글 쓰기·고치기, 댓글, 챌린지 만들기
  - 챌린지 기록 인증: `openRecords` 챌린지만 막는다. 그 챌린지에서만 동의한 참여자의 기록 제목·시각이 남에게 보인다(`BE/social/ChallengeService.java:125-129`). 그 밖의 챌린지 인증과 직접 체크는 허용한다
  - 선배: 팁·질문(2차 설계 뒤에는 면접 후기·선배의 하루 포함) 쓰기·고치기, 답변·댓글 쓰기·고치기, 프로필 저장(아래 예외)
  - 채팅: `community_id`가 있는 방의 메시지 보내기(`BE/chat/application/ChatService.java:90`, 방 행은 `BE/chat/infrastructure/jdbc/ChatRepository.java:43-50`이 모든 열을 준다). 메시지 고치기 API는 없다
- 제한 중에도 허용한다.
  - 커뮤니티 소유자: 가입 신청 승인·반려(사유 글은 비움), 커뮤니티 삭제, 공개 범위 좁히기(`public`→`private`만 바뀌고 다른 값은 저장된 것과 같은 고치기)
  - 승인 없이 바로 들어가는 가입(초대 수락 포함), 메시지 없이
  - 선배 프로필: 본문 값은 저장된 것과 같고 `status`만 `DRAFT`·`RESTING`인 저장. 본문 수정과 `PUBLIC` 전환은 막는다(`BE/mentor/MentorProfileService.java:52-84`)
- 그룹(커뮤니티가 아닌 공유), 개인 대화, 개인 기능, 로그인, 문의, 신고는 막지 않는다. 다만 팀 프로젝트의 모집 글·신청은 막는다(DEC-401~406으로 더함).

### 6-5. 신고 한도와 목록

- 요구: 모든 신고 경로(커뮤니티 글·댓글, 이용자, 채팅, 선배)는 한 트랜잭션 함수를 쓴다. 그 안에서 중복 확인(409), 신고자 계정 행 잠금, 최근 24시간 신고 수(`MODERATION` 기록 + `mentor_report`) 확인, 저장을 한다. 20건이면 429 `RATE_LIMITED`. 대상 경로는 `BE/operations/ModerationController.java:21-53`, `BE/chat/api/ChatReportController.java`, `MentorReportService.report`다.
- `GET /api/admin/moderation?state=pending|done&page`: 쪽 응답으로 바꾼다. 대기는 오래된 순, 처리함은 최신 순. 처리 여부는 `payload`의 `decision` 유무를 DB에서 거른다.
- `GET /api/admin/mentor/reports?page`: 대기 신고를 같은 모양으로, 행에 `hiddenAt` 추가.

### 6-6. 문의 처리

- `PUT /api/admin/tickets/{id}`: 기존 `{userId, version, reply, status}`에 선택 `stage, severity, duplicateOf, ref, applyToDuplicates`. 필드가 없으면 그대로, 빈 문자열이면 지운다.
  - `stage`: BUG는 `REPRODUCED|FIXING|RELEASED`, IMPROVEMENT는 `REVIEWING|PLANNED|APPLIED`. `severity`: BUG만 `BLOCKER|ERROR|ANNOYANCE|TEXT`. 일반 문의에 주면 400.
  - `duplicateOf`: 있는 문의, 같은 유형, 자기 아님, 대표가 다시 묶여 있지 않음, 이 문의에 묶인 것이 없음. 어기면 400. `ref`: `^[A-Z]{2,5}-\d{1,6}$`.
  - `applyToDuplicates`: 묶인 문의에도 상태·단계·답변을 한 트랜잭션에서 적용한다. 이미 `ANSWERED`인 문의는 상태와 답변을 그대로 두고 단계만 적용하며, 아래 규칙대로 알림도 간다. `reply`가 비어 있으면 묶인 문의의 답변은 그대로 둔다(DEC-457). 화면은 체크 옆에 답변이 묶인 모두에게 간다는 경고를 보인다. 스크린샷 만료일 갱신(버그 설계의 `ANSWERED` 규칙)도 문의마다 같은 함수를 거친다.
- 상태가 `ANSWERED`가 되면 `answeredAt`을 기록하고 벗어나면 지운다. `ANSWERED`가 되거나 단계가 `RELEASED`·`APPLIED`가 되면 주인에게 알림(분류 `문의`, `/settings/support`). 값이 바뀔 때 한 번이다.
- `GET /api/admin/tickets`: `stage, severity, duplicateOf, ref, duplicateCount, answeredAt` 추가.
- `GET /api/support/tickets`: `stage`, `answeredAt`만 더 나간다. 사용자 등록 요청은 이 필드들을 받지 않는다.
- 유형별 수치에서 '미처리'는 답변 완료가 아닌 모든 문의(보류 포함)다. 유형이 없거나 모르는 옛 문의는 일반 문의로 센다(`tickets.mjs`의 `categoryOf`).
- 낡은 version은 409(지금과 같다). 옛 문의는 단계·심각도 없음, `answeredAt`이 없는 답변 완료는 `updatedAt`으로 센다. '이번 주'는 서울 시간 월요일 0시부터.

### 6-7. 첫 화면과 내려받기

- `GET /api/admin/home`(관리자 역할 아무거나): `{todo, weekly, members, recentAudit}`. `ADMIN_OPS`: 신고·문의·버그·새 글·`weekly`. `ADMIN_MENTOR_REVIEW`: 심사 대기. `ADMIN_SYSTEM`: `recentAudit`(`action, actor, createdAt`). `members`는 모든 관리자. 최고 관리자는 전부.
- `GET /api/user/data/export`에 더하는 키:
  - `mentor`: `profile`, `applications`(증빙 파일·심사자 제외), `posts`(익명·숨김 포함, 지운 글 제외), `replies`(남의 글 제목·본문 없이 `postId`만), `helpful`, `reports`(대상 종류·사유·시각·상태·처리), `rulesAgreedAt`. 1:1 질문 설계 8절의 항목을 더한다
  - `communityPosts`, `communityComments`(작성자가 나인 것), `communitySanctions`(종류·사유·시각·해제 사유)
- 내려받기의 신고·문의·선배·제재 자료에는 처리자·심사자·신고 대상자 등 다른 사람의 식별자와 글을 넣지 않는다. 문의는 `repliedBy`를 뺀다. 신고 기록(`moderation`)은 `id, reason, createdAt, communityId, postId, commentId, roomId, messageId, decision`만 담고 `messageBody`, `senderId`, `targetUserId`, `decidedBy`는 담지 않는다.
- 선배 자료를 읽는 코드는 `JdbcTemplate`만 쓰는 `MentorExport`(새)에 둔다. `AdminService`가 `SettingsService`를 받으므로, `AdminService`에 의존하는 선배 서비스를 `SettingsService`에서 부르지 않는다.
- 직접 백업의 범위는 바꾸지 않는다.

## 7. 저장

`db/workspace/V24__mentor_temp_hide.sql`
```sql
ALTER TABLE mentor_post ADD COLUMN hidden_at DATETIME(6) NULL;
ALTER TABLE mentor_reply ADD COLUMN hidden_at DATETIME(6) NULL;
```

`db/workspace/V25__community_sanction.sql`
```sql
CREATE TABLE IF NOT EXISTS community_sanction (
    id          VARCHAR(26)  NOT NULL PRIMARY KEY,
    user_id     VARCHAR(36)  NOT NULL,
    kind        VARCHAR(10)  NOT NULL,
    reason      VARCHAR(200) NOT NULL,
    starts_at   DATETIME(6)  NOT NULL,
    ends_at     DATETIME(6)  NULL,
    created_by  VARCHAR(36)  NOT NULL,
    lifted_at   DATETIME(6)  NULL,
    lifted_by   VARCHAR(36)  NULL,
    lift_reason VARCHAR(200) NULL,
    INDEX ix_community_sanction_user (user_id, lifted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

- 문의: `stage`, `answeredAt`은 `TICKET` payload. `severity`, `duplicateOf`, `ref`는 `feature_record`(SYSTEM, 새 종류 `TICKET_TRIAGE`, ID는 문의 ID). 마이그레이션 없음.
- 알림 시각: SYSTEM `SETTING` 한 행.
- 보관: 제재 기록은 계정이 있는 동안. 임시 가리기 시각은 글과 함께.
- 계정 삭제(`BE/operations/AccountPurge.java`): `community_sanction`의 `user_id` 행 삭제, 그 계정 문의의 `TICKET_TRIAGE` 삭제. 대표가 없어진 `duplicateOf`는 묶이지 않은 것으로 본다. 처리자로만 남은 ID는 감사 기록처럼 둔다.
- 개인정보 문구(`FE/components/LegalDocument.vue`)
  - 처리방침: '운영자는 운영 기준을 확인하려고 커뮤니티(비공개 포함)와 선배 게시글을 볼 수 있다', 수집 항목에 '커뮤니티 이용 제한 기록(종류·사유·기간)', 보관은 계정 삭제까지.
  - 약관 제8조(`:101-105`): '커뮤니티 규칙을 어기면 경고, 1일·7일·30일 이용 정지, 영구 정지를 할 수 있다. 이 제한은 계정 정지와 다르며 개인 기록 기능은 계속 쓸 수 있다.' 제7조의 30일 가리기(`:98`)는 그대로.
  - 판: 배포일이 시행일(2027-01-01) 전이고 해당 판에 동의한 운영 계정이 없으면 지금 판 본문에 넣는다. 그 밖에는 새 판과 시행일을 사용자가 정한다. 판은 다른 2026-12-29 설계와 합쳐 한 번만 올린다. 약관의 불리한 변경은 30일 전 공지가 필요하다(`:60`).

## 8. 구현 범위

### 8-1. 고칠 파일

| 영역 | 파일 |
|---|---|
| 새 글·알림 | `BE/operations/AdminPostController.java`(새), `AdminPostService.java`(새), `NewPostAlert.java`(새), `AdminService.java`(신고 닫기 공유), `social/SocialService.java`, `feature/FeatureStore.java`(종류별 최신순 쪽·개수), `infra/deploy/compose.yml`, `.env.example` |
| 가리기 | `mentor/MentorContentService.java`, `MentorReportService.java`, `MentorProfileService.java`(조건 호출), `db/workspace/V24…` |
| 제재 | `operations/SanctionGate.java`·`SanctionAdminService.java`(새)·컨트롤러, `common/ErrorCode.java`, `social/SocialService.java`, `social/ChallengeService.java`, `mentor/MentorContentService.java`, `MentorProfileService.java`, `chat/application/ChatService.java`, `db/workspace/V25…`, 선배 2차 설계 뒤 `mentor/MentorDirectService.java`·`MentorSessionService.java`·`MentorPublishJob.java` |
| 신고 | `operations/ModerationController.java`, `chat/api/ChatReportController.java`, `mentor/MentorReportService.java` |
| 문의·첫 화면·내려받기 | `mentor/MentorExport.java`(새), `feature/FeatureType.java`, `operations/AdminService.java`, `SupportController.java`, `SettingsService.java`, `AccountPurge.java`, `contract/AdminController.java` |
| 관리자 화면 | `FE/admin/menu.js`·`router.js`(결제 메뉴 숨김 표시 포함), `FE/views/admin/AdminHomeView.vue`(새), `AdminPostsView.vue`(새), `AdminSanctions.vue`(새), `AdminModerationView.vue`, `AdminMentorReports.vue`, `AdminCsView.vue`, `FE/features/admin/postsClient.mjs`·`sanctionClient.mjs`·`homeClient.mjs`(새), `moderation.mjs`, `ticketAdmin.mjs`, `auditLog.mjs` |
| 사용자 화면 | `FE/features/community/restriction.mjs`(새), 5-4의 화면, `features/support/tickets.mjs`, `views/settings/SettingsSupportView.vue` |
| 함께 | `dictionary.mjs`, `frontend/scripts/frontend-api-contract.mjs`, `docs/api/`, `docs/database/current-database.md`, `db/workspace/README.md`, `LegalDocument.vue`, 설계 12·17, backlog |

메뉴 숨김은 `menu.js` 항목에 `hidden: true`를 두고 셸이 그리지 않게 한다. 라우트는 남긴다.

주소를 바꾸므로 함께 고친다. `FE/AdminApp.vue:95`(권한 없는 첫 화면의 이동)와 `:99`의 `SERVER_PATHS`(`/admin/users`·`/admin/posts`를 더해 시연 표시가 붙지 않게), `FE/components/icons/iconPaths.mjs:95`, `FE/data/screens.js:114`(사용자 관리의 `existingPath`).

### 8-2. 깨질 수 있는 기존 시험

- `ModerationFlowTest`, `frontend/tests/moderation.test.mjs`, `mentor-report-admin.test.mjs`, 서버의 선배 신고 시험: 목록이 배열에서 쪽 응답으로 바뀐다.
- 선배 목록·상세 시험: 조회 조건의 바인딩이 늘어난다.
- `admin-app.test.mjs`와 `/admin`을 사용자 관리로 여기는 시험: 주소가 바뀐다.
- 시험 스키마 목록(`backend/src/test/java/kr/timebar/diary/feature/FeatureTestConfig.java`, `WithdrawalHttpTest`)에 V24·V25를 더한다. `AccountPurge`를 실행하는 다른 시험은 전체 시험으로 찾는다.
- `ChatService`·`SocialService`·`MentorContentService` 생성자를 직접 쓰는 시험, `SupportTicketFlowTest`, 내려받기 시험, API 계약 검사, `i18n-dictionary.test.mjs`, 처리방침 문구·판 시험.

### 8-3. 새 시험

- 새 글: 역할 403, 익명 글 응답에 작성자 없음, 지우면 댓글·신고 정리와 알림, 409·404.
- 알림: 웹훅이 비면 요청 없음, 첫 실행은 보내지 않음, 실패하면 `since` 유지, 2xx면 이동, 경계 초의 글이 한 번만 세어짐, 본문에 글 내용 없음.
- 가리기: 남에게 안 보이고 작성자에게 보임, 30일 뒤 보임, 재가리기 409, 채택 표시 복귀, `IGNORE`로 해제.
- 제재: 6-4의 막는 곳마다 403과 해제·만료 뒤 성공, 허용 목록과 `GROUP`·개인 대화 성공, `openRecords`가 아닌 챌린지 인증 성공, 교체의 원자성과 알림 1건, 정지 중 경고, 권한, 409, 계정 삭제 뒤 0행.
- 신고 21번째 429(경로를 섞어도 같음, 동시 요청 포함), 중복은 409 유지. 목록 쪽 경계.
- 문의: 유형별 허용 값, 묶기 규칙, 일괄 적용(답변 완료 중복의 답변 유지·단계·알림), 사용자 응답에 내부 필드 없음, 알림 한 번.
- 첫 화면: 역할별 필드. 내려받기: 내 익명 글 포함, 남의 글·처리자 ID 없음, 채팅·이용자 신고에 상대의 메시지·ID 없음.
- `user-build-no-admin.test.mjs` 통과.

### 8-4. 수용 기준

1. 새 글을 올리면 새 글 탭 맨 위에 보이고, 웹훅이 있으면 5분 안팎에 개수 알림이 한 번 온다.
2. 관리자가 지운 글은 사용자 화면에 없고 작성자에게 알림이 간다.
3. 가린 선배 글은 다른 계정의 목록·검색·주소 직접 접근에서 안 보이고 30일 뒤 다시 보인다.
4. 7일 정지 계정은 글·댓글·답변을 쓸 수 없고 읽기·문의는 되며, 해제하면 새로 로그인하지 않아도 쓸 수 있다.
5. 24시간 안의 21번째 신고는 거절 문구를 보인다.
6. 버그를 묶고 대표를 '배포 완료·답변 완료'로 함께 적용하면 묶인 사용자 모두에게 알림이 한 번 가고 심각도는 보이지 않는다.
7. `/admin` 첫 화면의 심사·신고(커뮤니티와 선배의 합)·48시간 초과·버그 미처리 수가 각 목록의 수와 같다.
8. 내려받은 파일에 내 선배 글·답글·프로필이 있고 다른 사람의 글 본문은 없다.
9. 1440·390·320px에서 새 화면에 가로 넘침이 없고 키보드만으로 처리할 수 있다.

### 8-5. 배포·되돌리기

- 같이 집중 설계는 V24를 쓰지 않아 이 문서가 쓴다. Flyway 병합 순서는 V22 → V23 → V24 → V25 → 뒤 묶음. 낮은 번호가 나중에 병합되면 적용된 DB의 검증이 실패한다.
- 약관·처리방침 문구(7절)는 모두 첫 PR에 넣는다. 제재 PR(3)은 그 문구가 배포에 함께 들어가는 것이 배포 조건이다(약관의 30일 전 공지 포함).
- PR 순서: (1) 문구·새 글·알림 (2) 가리기·신고 한도·목록 (3) 제재 (4) 문의·첫 화면·내려받기. 문의 PR은 V22 병합 뒤.
- 서버와 관리자 화면은 함께 배포한다(신고 목록 모양과 `/admin` 주소가 바뀐다). 웹훅이 비어 있으면 알림 없이 배포된다.
- 되돌리기: 옛 서버는 `hidden_at`과 제재를 보지 않는다. 되돌리기 전에 적용 중인 임시 가리기는 숨김으로 바꿀지 정하고, 정지 중인 계정은 필요하면 계정 정지로 대신한다. 표와 열은 지우지 않는다.

## 9. IMP-034 항목 처분

| 항목 | 처분 |
|---|---|
| (1) 자동 첨부·스크린샷 | 버그 제보 설계의 몫 |
| (2) 상태 흐름·심각도·묶기, (3) 유형별 수치 | 이 설계 |
| (4) 편집 FAQ | 운영 콘텐츠 설계가 맡는다(DEC-356~362로 바뀜). `AdminCsView.vue`·`SettingsSupportView.vue`를 함께 고치므로 이 묶음과 버그 제보 설계 뒤에 구현한다 |
| (6)(7)(10)~(14)(16)~(19)(21) | 제외. 상태 흐름과 관계없는 화면·시험·문서 항목. backlog에 남긴다 |
| (5) 약관과 탈퇴 기간 | 약관에 30일 유예가 반영돼 있다(`LegalDocument.vue:54`, `:109`). FAQ 문구는 backlog에 남긴다 |
| (8)(20) 이름표 접두사, 창의 유형 이름표 | 이 설계(5-5) |
| (9) `.tag-type` 중복, (15) 버튼 높이 | 제외 |

## 10. 남은 확인(구현 때)

- 알림 목록·알림 설정이 새 분류 `문의`를 받는지(설정 저장 묶음과 함께 확인).
- MySQL 8.4에서 V24·V25 적용과 신고 `payload` 거르기, 실제 Discord 전달, 실제 브라우저 화면(모두 NOT_RUN).
- 운영자가 신고 없이 받은 외부 삭제 요청(약관 제7조 2항)은 임시 가리기 버튼이 없어 신고를 만들어 처리하거나 지운다. 충분한지 운영하며 확인한다.
