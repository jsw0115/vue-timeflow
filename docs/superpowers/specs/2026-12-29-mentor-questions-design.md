# 선배 2차 설계: 1:1 질문, 질문 받기, 공개 질문 시간, 답변·팁 도구

## 1. 상태

- 상태: 설계. 구현하지 않았다. 작업자 판단은 사용자 검토 전이다.
- 작성일: 2026-12-29. 기준 커밋: `7c2e353f`
- 결정 번호: DEC-380~386. Flyway: V37(실제 번호는 구현할 때 다음 빈 번호)
- 근거: [설계 16](../../design/16-mentor-feature-details.md) ④⑧⑨⑬⑮⑰⑱⑲, [선배 1차 설계](2026-12-26-mentor-design.md), 설계 12의 DEC-26·DEC-27
- 위에 얹는 설계: [관리자 검토·제재](2026-12-29-admin-moderation-design.md)(V24 임시 가리기, V25 제재), [설정 저장](2026-12-29-settings-persistence-design.md)(알림 설정 `mentorNotices`)
- 선행 조건: 위 두 설계의 구현. 선배 메뉴 배포 조건(DEC-257: 관리자 접속 확인)은 그대로다.

## 2. 의도·목표·제외

**의도.** 공개하기 어려운 질문은 한 선배에게 비공개로 묻고, 선배는 감당할 만큼만 받는다. 여러 사람의 질문은 정한 시간에 몰아서 답한다. 선배는 답을 다시 쓰지 않고, 팁을 모아 두었다가 올린다.

**목표.** 1:1 질문, 질문 받기 설정, 공개 질문 시간, 답변 템플릿, 팁 임시 저장·예약 발행, 팁 나중에 보기.

**제외.** 첨삭·모의 면접·스터디·경력 연결, 면접 후기·선배의 하루·신뢰 지표·대시보드·감사 표시·이직 알림·숨김 풀기(다른 설계). 1:1의 첨부파일·익명·수정·삭제·실시간 푸시, 질문 시간의 달력 연동·시작 전 알림, 화상·음성, 메일, 유료, AI.

## 3. 지금 상태(확인한 것만)

`BE/` = `backend/src/main/java/kr/timebar/diary/`, `FE/` = `frontend/src/`.

- 선배 글 API는 팁·질문, 답변·댓글, 채택, 도움됐어요, 규칙 동의다(`BE/mentor/MentorContentController.java:20-66`).
- 질문은 계정 행을 잠근 뒤 하루 10개를 센다(`BE/mentor/MentorContentService.java:37`, `:206`).
- 글이 보이는 조건과 차단 조건은 한곳에 있다(`MentorContentService.java:330`, `:394`). 익명 판단은 `:438`이다.
- 선배 자격은 저장된 역할과 만료 시각으로 그때 판정한다(`BE/mentor/MentorStore.java:85`). 해제는 `:99`다.
- 선배 신고는 `POST`·`REPLY`·`PROFILE`을 받는다(`BE/mentor/MentorReportService.java:79`). 표의 `target_kind`는 10자, `target_id`는 36자다(`backend/src/main/resources/db/workspace/V21__mentor_content.sql`).
- 차단은 `feature_block` 표다(`backend/src/main/resources/db/workspace/V6__frontend_feature_records.sql:35`).
- 개인 채팅은 두 사람에 방 하나이고(`BE/chat/application/ChatService.java:52-54`), 채팅은 설정으로 켜는 모듈이다(`backend/src/main/resources/application.yml:72`의 `app.chat.enabled`).
- 앱 안 알림은 `POST /api/notifications/due-refresh`(`BE/contract/NotificationRefreshController.java:23`)에서 늦게 만드는 것이 있다.
- 화면 경로는 `/mentors`, `/mentors/me`, `/mentors/write`, 글·프로필 상세다(`FE/router/index.js:315-319`). `/mentors/:userId`가 마지막이다.
- 개인정보 안내는 채팅에 대해 "신고한 메시지만 본다"고 적는다(`FE/components/LegalDocument.vue:159`).

## 4. 검토한 방식(1:1 대화를 어디에 두나)

| 방식 | 좋은 점 | 문제 |
|---|---|---|
| A. 채팅의 개인 대화(DM)를 연다 | 실시간·안 읽음을 그대로 씀 | 이미 있는 사적 대화와 섞인다. 끝내기가 없다. 채팅을 끈 설치에서 못 쓴다 |
| B. 채팅에 `MENTOR` 방 종류를 더한다 | 실시간을 씀 | 방 종류를 보는 모든 곳(목록, 검색, 멘션, 신고, 제재, 파기)을 고쳐야 하고 선택 모듈에 묶인다 |
| C. 선배 모듈의 전용 대화 표 | 수락·끝내기·신고·보관을 규칙대로 둠 | 글 목록과 새 알림을 따로 만든다. 실시간이 아니다 |

**C를 고른다.** 1:1 질문은 채팅보다 "길게 쓰고 답하는 비공개 질문"에 가깝다. 설계 16 ⑧의 "채팅방이 열린다"와 다르므로 11절에 고칠 문장을 적는다.

공개 질문 시간은 새 글 종류를 만들지 않고 기존 질문(`mentor_post`)에 `session_id`를 붙인다. 익명, 신고, 숨김, 임시 가리기, 파기가 그대로 적용된다.

## 5. 결정

### 5-1. 사용자 결정

- DEC-26: 1:1 질문은 1차 다음에 만든다. DEC-27: 익명 질문 허용, 관리자는 신고 처리 때만 작성자를 확인한다.
- 2026-12-29: 선배 2차 이후 기능은 모두 설계한다.
- 2026-12-29: 쓰던 중 로그인이 만료되면 이 탭에 보관했다가 같은 계정에 복원하고, 다른 계정이면 버린다.
- 2026-12-29: 차단 관계인 사람의 질문은 익명이어도 **공개 질문 시간에서만** 거절한다. 일반 질문은 DEC-201(5) 그대로다.

### 5-2. 작업자 판단(사용자 검토 전)

#### DEC-380 1:1 질문의 흐름

- 선배 공개 프로필에서 신청한다. 받는 쪽은 유효한 자격, 공개 프로필, 받기 켬인 선배다. 자기 자신에게는 못 보낸다.
- 신청은 주제, 제목 100자, 요약 1,000자다. **익명 없음**: 서로 닉네임이 보인다(DEC-27은 공개 질문에 적용).
- 신청·수락 전에 1차의 규칙 동의가 필요하다.
- 신청·수락·메시지는 **두 사람의 탈퇴 유예를 각각** 확인한다. 한쪽이라도 유예 중이면 만들지 않는다.
- 상태: `PENDING` → `ACCEPTED`·`REJECTED`(사유: 주제가 안 맞음, 지금 바빠요)·`CANCELLED`. `ACCEPTED` → `CLOSED`(양쪽 누구나).
- 3일 안에 응답이 없으면 만료다. 저장 상태를 바꾸지 않고 `expires_at`으로 판정한다(선배 만료와 같은 방식).
- 수락한 대화의 끝난 시각은 `closed_at`이고, 없으면 `COALESCE(last_message_at, decided_at)` + 30일이다. 지난 대화는 보낼 수 없고, 열린 대화 수에서 빼며, 1년 삭제 대상이다.
- 대화는 글자만, 한 번에 2,000자, 고치기·지우기 없음, 한 계정 하루 100개.
- 같은 `clientId`를 다시 보내면 기존 메시지를 돌려주고 알림을 더 만들지 않는다. 하루 100개에도 다시 세지 않는다.
- 1:1·질문 시간·선반(템플릿·임시 글·저장)의 쓰기 트랜잭션은 모두 `READ_COMMITTED`다. 잠금 순서는 계정 행(ID 순) → 신고 → 대화 행이다.
- 상태 전이와 메시지는 대화 행을 잠근 **뒤** 상태·만료·차단·자격·제재·탈퇴 유예를 다시 확인한다.
- 개수 상한(메시지 하루 100, 끝나지 않은 질문 시간 1, 템플릿 20, 임시 글 10, 저장 500)은 계정 행을 잠근 뒤 센다.
- 새 글은 화면을 열 때, 30초마다(탭이 보일 때만), 새로고침 단추로 읽는다. 연락처로 보이는 내용은 1차의 확인 창을 쓴다.
- 끝난 뒤 질문자만 "도움됐어요"를 한 번 남기고 되돌릴 수 있다. 끝난 대화는 다시 열지 않는다.
- 모든 선배 글 아래 1차의 "개인 경험" 안내를, 법률·세무 주제에는 전문가 안내를 붙인다.

#### DEC-381 신고·차단·자격·제재·탈퇴

**신고.** 대화의 두 사람만 신고한다. 대상은 `DIRECT`(신청 내용, 선배가 신고)와 `DIRECT_MSG`(상대 메시지 하나). 사유는 1차의 다섯 가지이고 하루 20건 한도(관리자 설계 6-5)에 함께 센다.

**관리자 열람 범위.** 신고된 신청 내용 또는 메시지 한 건과 작성자 닉네임만 본다. 대화 전체, 앞뒤 메시지, 다른 대화의 목록·조회 API는 두지 않는다.

| 처리 | `DIRECT`·`DIRECT_MSG` | `SESSION`(질문 시간 공지) |
|---|---|---|
| `IGNORE` | 그대로 | 그대로 |
| `WARN` | 작성자에게 알림 | 진행자에게 알림 |
| `HIDE` | 두 사람에게 "운영자가 가린 글"로 보인다. 신청을 가리면 대화도 끝낸다 | 목록·상세에서 숨긴다. 질문은 일반 질문으로 남는다 |
| `REVOKE` | 작성자가 선배일 때만. 질문자 글이면 400 | 가능 |
| `TEMP_HIDE` | 400 | 400 |

**차단.** 기존 차단을 그대로 쓴다. 상대에게 차단 사실을 알리지 않는다.

| 상황 | 요구 동작 |
|---|---|
| 차단 관계에서 새 신청 | 받기 꺼짐과 같은 답(409 "지금 질문을 받지 않아요") |
| 대기 중 질문자가 차단 | 선배의 목록에서 사라지고 상세도 404. 질문자에게는 만료까지 대기로 보이고 취소할 수 있다 |
| 대기 중 선배가 차단 | 수락할 수 없다. 선배는 신고할 수 있게 상세를 계속 본다. 질문자에게는 만료까지 대기로 보인다 |
| 대화 중 어느 쪽이 차단 | 양쪽 읽기 전용("지금은 메시지를 보낼 수 없어요"). 끝내기와 신고는 된다 |

**자격·계정·제재.** 모두 요청할 때 판정한다. 1:1·질문 시간의 요청은 토큰의 역할이 아니라 저장된 자격을 본다.

| 상황 | 새 신청 받기 | 대기 신청 | 열린 대화 |
|---|---|---|---|
| 선배 인증 만료 | 닫힘 | 수락 불가, 3일 뒤 만료 | 읽기 전용. 재인증하면 다시 쓴다 |
| 자격 해제(`REVOKE`), 선배 계정의 관리자 정지·삭제 | 닫힘 | `CANCELLED` | `CLOSED`(재인증하거나 계정을 되살려도 열지 않음) |
| 커뮤니티 제재(정지·영구) | 선배면 닫힘, 질문자면 신청 403 | 수락 403. 거절·취소는 가능 | 제재된 쪽 보내기 403 `COMMUNITY_RESTRICTED`, 상대는 읽기 전용 문구 |
| 질문자 계정 정지 | — | 수락 불가 | 양쪽 읽기 전용. 되살리면 다시 쓴다 |
| 어느 쪽이든 탈퇴 유예 | 닫힘 | 수락 불가 | 양쪽 읽기 전용. 철회하면 다시 쓴다 |
| 계정 자료 파기 | — | 삭제 | 아래 참고 |

- `SanctionGate.requireWritable`을 지나는 것: 1:1 신청·수락·메시지, 질문 시간 만들기·고치기, 질문 시간 질문, 예약 글 발행. 거절·취소·끝내기·신고·받기 끄기·본인만 보는 저장(템플릿, 임시 저장, 나중에 보기)은 막지 않는다. 임시 저장을 발행하는 순간에는 검사한다.
- 선배 계정의 관리자 정지·삭제를 자격 해제와 같이 다루는 것은 DEC-201(10)을 따른다. 지금도 그때 `revokeAll`을 부른다(`BE/operations/AdminService.java:134`). `revokeAll`은 **그 사람이 선배인 1:1만** 끝내고, 질문자로 연 대화는 건드리지 않는다. 본인의 탈퇴 신청은 `revokeAll`을 부르지 않는다.
- 수락된 적 없는 신청(대기·거절·취소·만료)의 제목·요약은 지금 자격이 없는 선배에게 주지 않는다(목록·상세 모두).
- **파기.** 탈퇴한 사람이 쓴 신청·메시지는 제목·본문을 비우고 작성자를 없애며 대화를 끝낸다. 상대의 글은 상대에게 남는다(이름 "탈퇴한 사용자"). 두 사람 모두 파기되면 대화·메시지 행을 지운다.
- **파기와 신고(작업자 판단).** 채팅 신고의 선례(`BE/operations/AccountPurge.java:123-131`, `clearReportedMessages`)처럼 신고된 본문만 비우고 `DIRECT`·`DIRECT_MSG`·`SESSION` 신고의 사유·상태·처리 결과는 남긴다. 처리 대기 신고가 있어도 파기는 미루지 않는다. 그 신고는 "자료가 없는 신고"로 보이고 `IGNORE`로 닫는다. 1차의 글·답글 신고 행을 지우는 방식과 다르다.
- **보관 기간.** 90일: 거절·취소는 `decided_at`부터, 만료는 `PENDING`이면서 `expires_at`이 지난 행을 `expires_at`부터. 1년: 위의 끝난 시각부터. 처리 대기 신고가 있으면 **이 보관 기간 삭제만** 처리 뒤로 미룬다. 날마다 도는 선배 정리 작업(`MentorEvidenceSweep`)에 더한다.

#### DEC-382 질문 받기 설정과 한도

| 설정 | 기본 | 범위 |
|---|---|---|
| 질문 받기 | **끔** | 켬·끔. 선배만 켤 수 있다 |
| 잠시 쉬기 | 없음 | 끝 날짜(오늘~90일). 그날까지 닫히고 다음 날 자동으로 열린다. 첨삭 요청에도 적용한다(DEC-387~393으로 더함) |
| 첨삭 받기 | 끔 | 선배 첨삭·스터디 설계에서 더함(DEC-387~393) |
| 하루 신청 상한 | 3 | 1~10 |
| 주 신청 상한 | 10 | 1~50 |
| 받는 주제 | 전체 | 1차 주제 목록에서 고름 |
| 알림 | 바로 | 바로·하루에 한 번 모아서 |

- 상한은 최근 24시간·7일에 받은 신청 수다. 취소·거절·만료도 센다(반복 신청으로 알림이 쌓이지 않게).
- 질문자 한도: 한 선배에게 열린 신청·대화 1개, 계정당 24시간 신청 3개, 거절한 선배에게는 7일 뒤 다시.
- 동시 신청에도 한도를 넘지 않아야 한다. 두 계정 행을 ID 순으로 잠근 뒤 센다(1차 신고의 잠금 순서와 같다).
- 끔·쉼·선배 상한·차단·선배 제재·선배 자격 만료(해제·계정 정지·탈퇴 유예 포함)의 신청은 **상태 코드·오류 코드·문구가 같은 409**("지금 질문을 받지 않아요")다. 화면도 구분해 알려 주지 않는다. 받지 않는 주제는 신청 화면에서 고를 수 없게만 보인다.
- 429는 질문자 본인 한도(24시간 3개, 거절 뒤 7일)에만 쓴다. 열린 신청·대화가 이미 있으면 409 "이미 열린 질문이 있어요"다.
- "하루에 한 번"은 `due-refresh`에서 서울 날짜마다 한 건("답을 기다리는 1:1 질문 N건")을 만든다. 질문자의 만료 알림도 같은 곳에서 한 번 만든다. 앱을 열지 않으면 늦게 온다.
- 알림: 새 신청, 수락, 거절, 만료, 새 메시지, 끝냄, 질문 시간 취소는 `mentorNotices`를 따른다. 신고 처리·경고·예약 발행 실패는 늘 받는다. 알림 문구에 글 내용과 이름을 넣지 않는다. 새 메시지 알림은 안 읽은 것이 있는 동안 대화당 하나다.

#### DEC-383 공개 질문 시간

- 유효한 선배가 만든다: 제목 100자, 설명 500자, 주제, 직무, 시작(1시간 뒤~30일 안), 길이 30분~3시간. 끝나지 않은 것은 한 사람에 하나.
- 누구나 끝나는 시각까지 질문한다(익명 가능, 세션당 3개, 하루 10개에 포함). 진행자는 자기 시간에 질문하지 않는다. 주제·직무는 공지를 따른다.
- "나도 궁금해요"로 순서를 정한다(자기 질문 제외, 되돌리기 가능). 많은 순, 같으면 먼저 쓴 순.
- 시작부터 끝까지 답변은 진행자만 쓴다. 댓글은 누구나. 끝나면 일반 질문과 같아진다.
- 세션 질문은 전체 질문 목록에도 "질문 시간" 표시와 함께 나온다. 채택은 지금 규칙 그대로다.
- 시작 뒤에는 제목·설명만 고친다. 취소하면 새 질문을 받지 않고, 쓴 질문은 일반 질문으로 남으며 질문자에게 알린다.
- 진행자의 자격이 없어지거나 제재되면 "열리지 않아요"로 보이고 질문을 받지 않는다. 쓴 질문은 일반 질문이 된다.
- 차단 관계면 공지가 보이지 않는다. 공지는 신고 대상(`SESSION`)이고 금지어 검사를 받는다.
- `sessionId`를 직접 넣은 요청도 같다. 차단 관계이거나 숨긴 세션이면 익명 질문이어도 404다. 진행자 본인은 400, 자격이 없거나 제재·탈퇴 유예 중인 진행자의 세션은 409로 거절한다.
- DEC-201(5) "익명 질문은 차단으로 거절하지 않는다"는 **일반 질문에만** 적용한다. 세션 질문은 진행자 한 사람에게 가는 글이라 거절한다(사용자 결정, 5-1).

#### DEC-384 답변 템플릿

- 본인만 본다. 이름 30자, 본문 5,000자, 20개까지. 만들기·고치기는 유효한 선배, 보기·지우기는 자격이 끝나도 된다.
- 답변 칸과 1:1 입력칸에서 "템플릿 넣기". **커서 위치에 끼워 넣고 적던 글을 덮어쓰지 않는다.** 길이를 넘으면 넣지 않고 알린다. 자동으로 보내지 않는다.

#### DEC-385 팁 임시 저장·예약 발행

- 새 팁에만 쓴다(올린 글의 수정, 질문은 제외). "임시 저장"을 누를 때만 저장하고 10개까지다. 자동 저장은 하지 않는다. 탭 보관·복원(사용자 결정)과는 별개다.
- 예약은 10분 뒤~30일 안. 서버가 1분마다 때가 된 것을 평소 글쓰기와 같은 검사(자격, 계정 상태, 규칙 동의, 제재, 금지어, 길이)로 올린다. 올린 시각이 작성 시각이다.
- 발행 작업은 `READ_COMMITTED`에서 계정 행 → 임시 글 행 순으로 잠그고 `SCHEDULED`와 `publish_at`을 다시 확인한다. 발행과 임시 글 삭제는 한 트랜잭션이라 같은 글이 두 번 올라가지 않는다.
- 검사에 실패하면 올리지 않고 `FAILED`로 남기며 이유를 알린다. 서버가 멈춰 24시간 넘게 늦으면 올리지 않고 `FAILED`(`MISSED`)다.
- 연락처 확인 창은 예약할 때 묻는다.

#### DEC-386 나중에 보기

- 팁에만 둔다(설계 16 ④). 본인만 보고, 작성자에게 수나 사람을 보여 주지 않는다. 500개까지.
- 목록은 평소 읽기와 같은 조건을 쓴다. 지운·숨긴·임시 가린·차단 관계의 글은 나오지 않는다. 저장 행은 남아 다시 보이게 되면 나온다.

## 6. 화면

새 색·radius·간격은 만들지 않는다. `TbPageHeader`, `TbTabs`, `TbSegmented`, `TbField`, `TbButton`, `TbDialog`, `TbStateView`, `TbBanner`를 쓴다.

### 6-1. 경로

`/mentors/:userId`보다 앞에 둔다.

| 경로 | 내용 |
|---|---|
| `/mentors` | 탭: 질문 · 팁 · 질문 시간 · 나중에 보기. 머리에 "1:1 질문함"(안 읽은 수) |
| `/mentors/:userId` | "1:1 질문하기" 단추 또는 "지금 질문을 받지 않아요" |
| `/mentors/direct/new?to=` | 신청 화면 |
| `/mentors/direct` | 질문함: 받은 것(선배만)·보낸 것 |
| `/mentors/direct/:id` | 신청 내용과 대화 |
| `/mentors/sessions/new`, `/mentors/sessions/:id` | 질문 시간 만들기·고치기(`?edit=1`), 상세 |
| `/mentors/me` | 구역 추가: 질문 받기, 답변 템플릿 |
| `/mentors/write?kind=tip` | 임시 저장, 예약 발행, 내 임시 글 목록 |

```
[질문함]                                  [1:1 대화]
(받은 질문 | 보낸 질문)                    제목 · 주제 · 상태         [⋯ 끝내기·차단·신고]
● 면접 준비 순서   대기 · 2일 남음          신청 요약
  포트폴리오 방향  대화 중                  [수락] [거절 ▾]        ← 선배, 대기일 때
  이직 시기        끝남                     ── 상대·내 메시지 ──
                                           [템플릿 넣기] [입력칸      ] [보내기]
```

### 6-2. 상태와 접근성

| 상태 | 요구 |
|---|---|
| 로딩·오류 | `TbStateView`. 오류는 다시 시도. 보내기 실패 때 입력은 그대로 둔다 |
| 빈 | 질문함, 질문 시간, 나중에 보기, 임시 글, 템플릿마다 문구와 다음 행동 하나 |
| 권한 | 당사자가 아닌 대화·없는 대화는 같은 "볼 수 없는 글"(404). 선배가 아니면 받은 질문·받기 설정·템플릿 만들기를 보이지 않는다 |
| 읽기 전용 | 입력칸 대신 배너 한 줄. 색만으로 알리지 않는다 |
| 선택·보냄 | 상태 이름을 글자로 쓴다. 새 메시지는 `aria-live="polite"`로 알리고 포커스를 옮기지 않는다 |

- 키보드: 모든 행동은 Tab으로 닿고, 메시지는 `Ctrl/⌘+Enter`로도 보낸다(Enter는 줄바꿈). 끝내기·차단·템플릿 삭제는 `TbDialog`로 확인하고 닫으면 부른 단추로 돌아온다. 경로를 옮기면 본문 제목으로 포커스가 간다(IMP-127과 함께).
- 390·320px: 가로 스크롤 없음. 탭 4개는 넘치면 탭 줄만 스크롤한다. 대화 입력칸은 아래에 두고 하단 탭·키보드에 가리지 않는다. 터치 대상은 `DESIGN.md` 크기를 따른다.
- 신청·메시지·질문 시간 입력은 사용자 결정 '보관 뒤 복원'을 따른다.

### 6-3. 문구

| 위치 | 한국어 | English |
|---|---|---|
| 단추 | 1:1 질문하기 | Ask privately |
| 닫힘 | 지금 질문을 받지 않아요 | Not taking questions right now |
| 신청 안내 | 3일 안에 답이 없으면 신청이 끝나요. 신고한 글은 운영자가 봐요. | Requests end after 3 days without a reply. Moderators can read what you report. |
| 대기 | 대기 · {n}일 남음 | Waiting · {n} days left |
| 거절 사유 | 주제가 안 맞음 / 지금 바빠요 | Not my topic / Busy right now |
| 읽기 전용 | 지금은 메시지를 보낼 수 없어요 | You can't send messages right now |
| 끝내기 확인 | 끝내면 다시 열 수 없어요 | This conversation can't be reopened |
| 가린 글 | 운영자가 가린 글이에요 | Hidden by a moderator |
| 파기 | 탈퇴한 사용자 | Deleted user |
| 탭 | 질문 시간 / 나중에 보기 | Q&A hours / Saved |
| 정렬 단추 | 나도 궁금해요 | I wonder too |
| 템플릿 | 템플릿 넣기 | Insert template |
| 임시·예약 | 임시 저장 / 예약 발행 | Save draft / Schedule |
| 실패 | 예약한 글을 올리지 못했어요 | Your scheduled tip wasn't published |

## 7. API

모두 `/api/mentor`, 로그인 필요. 목록은 20개씩 `page`. 남의 대화·임시 글·템플릿은 404다.

| 요청 | 본문·응답 | 주요 오류 |
|---|---|---|
| `GET /users/{userId}` | 기존 응답에 `direct: {available, topics}` | 404 |
| `GET·PUT /direct-settings` | 5-2 DEC-382의 값, `version` | 403(선배 아님), 400, 409 |
| `GET /directs?box=sent\|received&page` | `id, title, topic, state, peer, expiresAt, unread, helped` | 403(받은 함, 선배 이력 없음) |
| `POST /directs` | `{mentorId, topic, title, summary}` 201 | 400, 403 본인 제재, 409 받지 않음·이미 열림, 429 본인 한도 |
| `GET /directs/{id}?after=` | 신청, `messages[]`, `canSend`, `state`. 읽음 시각 갱신 | 404 |
| `PUT /directs/{id}` | `{action: ACCEPT\|REJECT\|CANCEL\|CLOSE, reason?}` | 403, 404, 409 상태 불일치 |
| `POST /directs/{id}/messages` | `{body, clientId}` 201. 같은 `clientId`는 기존 메시지 반환 | 403 제재, 409 보낼 수 없음, 429 |
| `PUT·DELETE /directs/{id}/helpful` | `{helped}` | 409(끝나기 전) |
| `GET /sessions?state=upcoming\|past&page`, `GET /sessions/{id}` | 공지, `phase`, 진행자, 질문(궁금한 순) | 404 |
| `POST /sessions`, `PUT /sessions/{id}`, `DELETE /sessions/{id}`(취소) | 201·200·204 | 400, 403, 409 이미 있음·시작 뒤 변경 |
| `POST /posts` | 기존에 선택 `sessionId` | 400 본인 세션, 404 차단·숨김, 409 끝남·취소·진행자 사용 불가, 429 |
| `PUT·DELETE /helpful/WONDER/{postId}` | 기존 모양 | 400(자기 글), 404 |
| `GET·POST /templates`, `PUT·DELETE /templates/{id}` | `{name, body, version}` | 400, 403, 409(20개) |
| `GET·POST /drafts`, `PUT·DELETE /drafts/{id}` | `{title, body, topic, jobGroup, publishAt?, version}`. `publishAt`이 있으면 예약 | 400, 403, 409(10개·버전) |
| `GET /saved?page`, `PUT·DELETE /saved/{postId}` | 팁 목록 항목. 팁 상세에 `saved` | 404, 409(500개) |
| `POST /reports` | `targetKind`에 `DIRECT`, `DIRECT_MSG`, `SESSION` 추가 | 400, 404, 409, 429 |

`GET /api/admin/mentor/reports`는 새 대상의 글 한 건을 같은 모양(`title?`, `body`, `author`)으로 준다. 관리자 화면 코드는 관리자 번들에만 둔다(`FE/features/mentor/mentorReportAdmin.mjs`가 사용자 번들에 들어가지 않는 지금 구조를 유지한다).

## 8. 저장

`db/workspace/V37__mentor_direct.sql`. FK 없음, 시각 UTC `DATETIME(6)`(1차 방식). `mentor_post.hidden_at`(V24) 뒤에 적용한다.

| 표 | 주요 열 |
|---|---|
| `mentor_direct` | id, asker_id, mentor_id, topic, title, summary, status, reject_reason, hidden, expires_at, created_at, decided_at, closed_at, last_message_at, asker_read_at, mentor_read_at, helped_at, version. 색인 (mentor_id, created_at), (asker_id, created_at) |
| `mentor_direct_message` | id, direct_id, sender_id, client_id, body, hidden, created_at. 고유 (direct_id, sender_id, client_id), 색인 (direct_id, id) |
| `mentor_direct_setting` | user_id(PK), receiving, paused_until, daily_limit, weekly_limit, topics, notify, version |
| `mentor_session` | id, host_id, title, description, topic, job_group, starts_at, ends_at, status(`SCHEDULED`·`CANCELLED`), `hidden`(DEC-400으로 바뀜: 숨김이 취소 여부를 덮지 않는다. 이 문서의 `HIDDEN` 상태는 `hidden`으로 읽는다), created_at, version |
| `mentor_post`(변경) | `session_id VARCHAR(26) NULL`, 색인 |
| `mentor_answer_template` | id, user_id, name, body, created_at, updated_at, version |
| `mentor_draft` | id, user_id, title, body, topic, job_group, publish_at, status(`DRAFT`·`SCHEDULED`·`FAILED`), fail_reason, updated_at, version. 색인 (status, publish_at) |
| `mentor_saved` | PK(user_id, post_id), created_at |

`mentor_helpful`의 `target_kind`에 `WONDER`를 더한다(표 변경 없음).

- **계정 삭제.** `MentorContentService.forget`에서 DEC-381의 파기를 하고(1:1·세션 신고 행은 남긴다), 설정·템플릿·임시 글·나중에 보기·진행한 세션 행과 `WONDER`를 지운다. 남의 질문은 `session_id`만 비운다. 지운 팁의 저장 행도 지운다. 정리 작업은 파기한 계정의 행이 남았으면 다시 지운다.
- **내려받기.** 관리자 설계 6-7의 `mentor` 키에 `directs`(내 역할, 상태, 날짜, 내가 쓴 신청·메시지, 도움됐어요), `directSettings`, `sessions`(내가 진행한 것), `templates`, `drafts`, `saved`(postId, 저장 시각)를 더하고 `posts`에 `sessionId`를 넣는다. 상대의 글·식별자는 넣지 않는다.
- **백업.** 직접 백업 범위를 바꾸지 않는다. **휴지통.** 대상이 아니다(템플릿·임시 글은 확인 뒤 바로 삭제).

## 9. 고칠 파일·시험·배포

| 영역 | 파일 |
|---|---|
| 새 서버 | `BE/mentor/MentorDirectService.java`, `MentorDirectSettings.java`, `MentorSessionService.java`, `MentorShelfService.java`(템플릿·임시 글·나중에 보기), `MentorPublishJob.java`, 컨트롤러, `V37__mentor_direct.sql` |
| 고침 서버 | `MentorContentService`(`sessionId`, 진행자만 답변, `WONDER`, 파기), `MentorReportService`, `MentorStore.revokeAll`, `MentorEvidenceSweep`, `contract/NotificationRefreshController`, `MentorExport`(관리자 설계), `auth/LegalEdition` |
| 화면 | `FE/views/mentor/*`(새 4개와 기존 5개), `FE/features/mentor/mentorClient.mjs`, `FE/router/index.js`, i18n, `LegalDocument.vue`, 관리자 신고 화면 |
| 시험 구성 | `FeatureTestConfig`, `account/WithdrawalHttpTest`에 V37과 새 표 |
| 문서 | `docs/api/`, `frontend/scripts/frontend-api-contract.mjs`, `docs/database/current-database.md`, 설계 12, backlog |

개인정보 안내에 더할 것: 1:1 질문 내용을 저장한다, 운영자는 신고한 글만 본다, 보관 기간(90일·1년), 탈퇴 뒤 상대의 글은 남는다. 판(`LegalEdition`)을 올린다.

**시험(실패하는 시험 먼저).**
- 권한: 제3자·관리자 계정의 대화 조회 404, DEC-381 두 표의 각 행. 자격 없는 선배의 응답에 미수락 신청의 제목·요약이 없다. 질문자가 차단한 대기 신청은 선배에게 404.
- 동시성: 상한 1에서 동시 신청 하나만 성공, 수락과 취소 동시, 끝내기와 메시지 동시, 같은 `clientId` 두 번에 메시지·알림 하나, 개수 상한 동시 요청, 발행 작업 두 번에 글 하나.
- 만료: 3일·30일·인증 만료 경계를 시각을 넣어 시험.
- 누출: 끔·쉼·상한·차단·제재·만료의 신청 응답(상태·코드·문구)이 같다. 신고 목록에 신고하지 않은 메시지가 없다. 알림에 내용·이름이 없다. 익명 세션 질문의 작성자가 어떤 응답에도 없다.
- 파기·보관: 한쪽 파기 뒤 상대 글 유지, 파기 뒤 신고의 사유·결과 유지와 본문 없음, 90일(만료 `PENDING` 포함)·1년 삭제와 신고 대기 예외. MySQL 8.4에 V37 적용.
- 화면: 1440·390·320px, 키보드, 읽기 전용·빈·오류 상태. 템플릿 넣기가 적던 글을 지우지 않는다. 사용자 번들에 관리자 API 경로가 없다.

**수용 기준.** 선배가 받기를 켠 뒤에만 신청이 오고, 수락 전에는 대화를 쓸 수 없다. 신고한 글 말고는 당사자만 본다. 정지·만료·차단 상태에서 새 글이 만들어지지 않는다. 예약한 팁은 한 번만, 자격이 있을 때만 올라간다.

**구현 순서.** PR 1: 1:1·받기 설정·신고·파기·안내문(신고와 함께 연다). PR 2: 질문 시간. PR 3: 템플릿·임시 저장·예약·나중에 보기.

**배포와 되돌리기.** V37은 더하기만 한다. 이전 판은 새 표를 읽지 않고 세션 질문은 일반 질문으로 보인다. 되돌리기 전에 새 대상의 대기 신고를 처리한다. 이전 판의 파기는 새 표를 비우지 않으므로, 다시 올린 뒤 정리 작업이 남은 행을 지운 것을 확인한다.

## 10. 남은 확인

- 사용자 검토: 받기 기본 끔, 상한 기본값(3·10), 3일·30일 끝남, 보관 90일·1년, 1:1 익명 없음, 진행 중에는 진행자만 답변, 전용 대화(채팅 아님), 파기 뒤 1:1·세션 신고의 사유·결과 유지.
- 확인 안 함: 처리방침 문구의 법률 검토, 운영 MySQL의 V37 적용 시간.
- 신뢰 지표·대시보드 설계는 `mentor_direct.helped_at`과 `GET /api/mentor/directs?box=received`를 읽어 쓰면 된다. (DEC-394~400으로 바뀜: 대시보드는 받은 신청만 읽고, 지표·등급은 1:1 반응을 쓰지 않는다.)

## 11. 앞 설계에서 고칠 문장

| 문서 | 지금 | 고칠 내용 |
|---|---|---|
| 설계 16 ⑧ | "선배가 수락해야 채팅방이 열린다", "기존: 채팅과 차단 확인" | "선배 모듈의 1:1 대화가 열린다. 차단만 기존 것을 쓴다" |
| 관리자 검토·제재 6-3 | `TEMP_HIDE`의 400 대상은 `PROFILE` | `PROFILE`·`DIRECT`·`DIRECT_MSG`·`SESSION` |
| 관리자 검토·제재 6-4·9절 | 제재 검사를 부르는 파일 | `MentorDirectService`, `MentorSessionService`, `MentorPublishJob` 추가 |
| 관리자 검토·제재 6-7 | `mentor` 키의 항목 | 이 문서 8절의 항목 추가 |
| 관리자 검토·제재 DEC-275 | 새 글 목록은 게시글만 | 질문 시간 공지와 1:1 글은 넣지 않고 신고로 다룬다고 명시 |
| 설정 저장 DEC-294 | `mentorNotices`는 "선배 활동(답변·댓글·채택)" | 1:1 질문·대화, 질문 시간 취소 추가. 예약 발행 실패는 "늘 받음" |
| 설계 15 | 공개 질문 시간의 연결 "커뮤니티, 일정" | 1차 범위는 달력에 연결하지 않는다 |
