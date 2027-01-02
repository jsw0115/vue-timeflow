# 같이 집중(같이 하기) 상세 설계

- 작성일: 2026-12-29
- 상태: 설계. 작업자 판단은 2026-12-29 사용자 확정, 구현 안 함
- 기준 커밋: 8ee9cd46
- 결정 번호: DEC-266(범위·저장), DEC-267(참여·끊김·나가기), DEC-268(보이는 정보·차단·신고), DEC-269(화면 위치·기존 화면 정리)
- 상위 결정: DEC-247, DEC-249

## 1. 의도·목표·제외·금지

의도: 같은 채팅방 사람들이 각자 타이머로 집중하면서, 누가 지금 집중하는지 서로 본다.

목표
1. 지금 시연인 `/focus/together`를 서버에 저장되는 실제 기능으로 바꾼다.
2. 참여자는 닉네임, 집중/쉼, 기록한 시간만 서로 본다.
3. 내 시간은 기존 실제 기록(`/api/planner/recordings`)에 그대로 저장한다.
4. 가짜 방과 가짜 참여자를 없앤다.

제외: 영상·화면·음성 전송, WebRTC, TURN/SFU, 방 공통 타이머, 방장 시작, 초대 링크, 공개 방 목록, 새 방 만들기(채팅에서 만든다), 방장 내보내기, 참여 이력·랭킹, 참여 알림.

하지 말 것
- `POST /api/cofocus/rooms`의 503 경계(`integration/IntegrationController.java:47`)를 바꾸지 않는다. 영상 제공자 몫이다.
- 타이머 제목, 모드, 목표 시간, 기록 번호를 다른 사람에게 보내지 않는다.
- 참여를 끝낼 때 타이머를 멈추거나 지우지 않는다.
- 참여 상태를 DB에 쌓지 않는다.

## 2. 지금 상태

| 항목 | 내용 | 근거 |
|---|---|---|
| 화면 | 고정 방 3개, 가짜 참여자 2명, 메모리에만 만드는 방, 화면 공유·녹화 | `views/focus/CoFocusView.vue:11`, `:19`, `:53`, `:75` |
| 미디어 | 이 기기 미리 보기와 녹화만 한다. 음성 없음. 보내는 코드 없음 | `store/mediaShare.js:68-69`, `:95` |
| 메뉴 | 플래너 묶음에 있고 '준비 중'으로 숨김 | `router/index.js:139`, `features/start/personas.mjs:27` |
| 혼자 타이머 | 포모도로·카운트다운·스톱워치, 서버 시각, 목표 도달 시 화면이 자동 종료 | `views/focus/FocusView.vue:41`, `:46` |
| 기록 규칙 | 계정당 진행 중 기록 하나 | `records/ActualRecordingService.java:51`, `:61-62` |
| 방 | 1:1(`DM`), 그룹(20명), 커뮤니티마다 하나(정원 2~500) | `chat/application/ChatService.java:44-45`, `:146-158`, `feature/FeatureInput.java:130` |
| 실시간 | 방 구성원에게만 보내는 SSE. 연결은 최대 60초마다 다시 연다 | `chat/infrastructure/redis/ChatEventHub.java:72`, `:118` |
| 채팅 끄기 | `app.chat.enabled` 기본 false, 배포 compose는 true | `backend/src/main/resources/application.yml:97`, `infra/deploy/compose.yml:54` |
| 차단 | 양방향 판정 함수가 있다 | `social/SocialService.java:302-304` |

(프런트 경로는 `frontend/src/`, 백엔드 경로는 `backend/src/main/java/kr/timebar/diary/` 아래다.)

## 3. 검토한 방식

| 방식 | 장단점 |
|---|---|
| A. 참여만 Redis에 두고, 상태·시간은 읽을 때 실제 기록에서 계산 | 상태의 원본이 하나다. 생존 신호가 필요 없다. 휴대폰이 꺼져도 맞다. 읽기마다 참여자 수만큼 DB를 읽는다 |
| B. 30초 생존 신호와 상태 사본을 Redis에 둔다 | 읽기가 싸다. 백그라운드 탭·잠긴 휴대폰은 신호가 끊겨 집중 중에 사라지고, 사본과 기록이 어긋난다 |
| C. 참여 표(새 Flyway 번호)를 만든다 | 이력이 남는다. 이력을 쓸 곳이 없고 삭제·개인정보 부담만 늘어난다 |

A를 고른다. 집중 중에는 화면을 끄는 것이 정상이라 연결 여부로 참여를 판단하면 안 된다.

## 4. 결정

### 사용자 결정
- 영상·화면은 보내지 않고 상태·시간만 보인다.
- 타이머는 각자 돌린다. 방 공통 타이머와 방장 시작은 없다.
- 기존 채팅방·커뮤니티 방 구성원만 참여한다. 커뮤니티 방은 커뮤니티 제한 중인 계정은 참여할 수 없다(DEC-371로 바뀜).
- 참여하지 않은 방 구성원도 참여자 목록을 본다(DEC-268, 268-a). 참여 전 안내에 이 사실을 적는다.

### 작업자 판단
| 번호 | 판단 |
|---|---|
| 266 | 참여 상태는 Redis에만 둔다(참여한 때부터 12시간, 갱신으로 늘지 않는다). 새 표·마이그레이션 없음. 채팅이 꺼지면 이 기능도 꺼지고 503으로 답한다 |
| 267-a | 탭 닫기, 화면 끄기, SSE 끊김, 로그아웃은 나가기가 아니다. 참여는 '참여 끝내기', 방 구성원 자격 상실, 12시간 만료로만 끝난다 |
| 267-b | 연결한 타이머가 끝나면 15분 동안 '쉼'으로 보이고 그 뒤 목록에서 숨긴다. 참여는 남아 있어 집중 화면에서 다음 타이머를 시작하면 다시 보인다 |
| 267-c | 참여하려면 타이머가 있어야 한다. 돌고 있으면 그것을 붙이고, 없으면 지금 고른 타이머를 시작한 뒤 참여한다 |
| 267-d | 계정당 참여 방은 하나다. 다른 방에 참여하면 옮겨진다 |
| 268-a | 사용자 결정 절 참조 |
| 268-b | 서로 차단한 사람은 목록과 인원 수에서 서로 빠진다. 차단·신고는 목록에서 바로 한다 |
| 269 | 집중 화면 안의 '같이 하기' 카드로 둔다. `/focus/together` 주소는 같은 화면을 열고 그 카드로 이동한다. 별도 메뉴는 없앤다. `CoFocusView.vue`를 지운다 |

## 5. 동작 규칙

### 5.1 누가 보이는가
보는 사람 V, 참여자 P, 방 R. 아래를 모두 만족해야 P가 보인다. 읽을 때마다 확인한다.

1. P의 참여 값이 있고 방이 R이다.
2. P가 지금 R의 구성원이고, `chat_member.joined_at`이 참여할 때 저장한 값과 같다. 나갔다가 다시 들어온 사람은 다시 참여해야 한다.
3. P의 계정이 사용 가능하다(`ChatIdentity.requireActive`).
4. V가 P 본인이거나 서로 차단하지 않았다(`ChatIdentity.blocked`).
5. 연결한 기록이 P의 것이고 아래 표에서 상태가 나온다.

| 기록 상태(위에서부터 먼저 맞는 것) | 보이는 상태 | 기록한 시간 |
|---|---|---|
| RUNNING, 목표 없음 또는 목표 도달 전 | 집중 | 지금까지(일시정지 제외) |
| PAUSED | 쉼 | 일시정지 시각까지 |
| COMPLETED, 끝난 지 15분 이내 | 쉼 | 최종 시간 |
| RUNNING인데 목표 시각을 지난 지 15분 이내 | 쉼 | 목표 시간 |
| 그 밖(15분 지남, 취소로 삭제됨) | 숨김 | - |

자동 종료는 화면이 하므로(`FocusView.vue:41`) 서버는 목표를 지난 RUNNING 기록을 목표 시각에 끝난 것으로 계산한다. 목표 시각은 `features/recording/recordingClient.mjs`의 `targetEndAt`과 같게 시작 + 목표 + 닫힌 일시정지다.

계산은 `records/RecordingTime`에 순수 함수로 더한다. 기존 `seconds()`는 `endedAt`이 있어야 하므로(`RecordingTime.java:74-79`), 진행 중 기록은 끝 시각을 정해(지금, 열린 일시정지 시작, 목표 시각 중 맞는 것) 열린 일시정지를 그 시각에서 닫고 계산한다.

### 5.2 참여, 끊김, 나가기
- 참여(`join: true`, 버튼을 눌렀을 때만): 화면이 타이머를 확보한 뒤 `PUT`을 보낸다. 방·기록 번호·`memberSince`를 저장하고 12시간을 새로 센다. 참여가 실패해도 타이머는 계속 돌고 화면은 다시 시도를 보인다.
- 갱신(`join: false`, 자동): 보고 있는 방이 아니라 참여 방에 보낸다. 집중 화면이 열려 있고 참여 중이면, 진행 중 기록의 id·state·version이 바뀔 때 보낸다(일시정지, 재개, 종료, 새 타이머). 종료 직후에는 방금 끝낸 기록 번호를 보낸다. 취소 뒤에는 보낼 것이 없다.
- 갱신은 기록 번호만 바꾼다. 저장된 방이 같고 `memberSince`가 지금 `joined_at`과 같을 때만 성공하고 만료는 그대로 둔다. 아니면 409다. 화면은 `GET /api/focus/room`을 다시 읽고, 절대 `join: true`로 다시 보내지 않는다. 그래서 다른 기기에 열려 있던 화면이 나간 사람을 다시 넣거나 옮긴 방을 되돌리지 못한다.
- 갱신의 비교·저장과 `DELETE`의 비교·삭제는 Redis에서 한 번에(Lua 스크립트) 한다.
- 다른 기기·화면에서 일시정지·종료하면 읽을 때 기록에서 계산하므로 30초 안에 맞는다. 다른 곳에서 새로 시작한 타이머는 집중 화면을 열면 붙는다.
- 끊김: 서버는 아무것도 하지 않는다. 다시 열면 `GET /api/focus/room`으로 참여 방을 되찾는다.
- 나가기: `DELETE`. 타이머는 그대로다. 구성원이 아니게 된 뒤에도 성공한다.
- 방에서 빠짐(커뮤니티 탈퇴·강퇴, 그룹 나가기): 별도 이벤트 처리 없이 5.1의 2번으로 즉시 안 보인다. 빠진 사람의 화면은 다음 읽기(30초 이내)에서 404를 받고 방 고르기로 돌아간다.

### 5.3 신호
- 새 신호 종류 `FOCUS`: `Signal(roomId, "FOCUS", null)`을 `ChatEphemeral.typing`처럼 `ChatConfiguration.CHANNEL`에 바로 보낸다. outbox를 쓰지 않는다. 누가 바뀌었는지는 싣지 않는다.
- 보내는 때: `PUT`(참여·갱신), `DELETE` 성공 뒤(방을 옮기면 두 방). 보내기 실패는 삼키고 요청은 성공시킨다.
- 기록 컨트롤러는 고치지 않는다. 타이머 명령은 이 기능의 실패에 영향받지 않는다.
- 화면: `features/chat/model/chatStore.js:166-169`는 TYPING이 아닌 신호마다 `reconcile()`을 돌린다. `FOCUS` 분기를 그 앞에 두고 구독자에게만 알린다. `ROOM` 신호와 `connected`도 구독자에게 알린다.
- 카드는 `startChat({ live: true })`를 그냥 부르지 않는다. 지금 `viewers`는 실시간 연결과 '대화 화면이 열림'(`reconcile()`의 방·메시지 읽기, `chatStore.js:81-95`, 다시 올 때의 맞춤 `:206-209`)을 함께 뜻한다. `startChat`·`stopChat`에 `screen`(기본값은 `live`) 인자를 더해 나눈다. `viewers`는 SSE 연결 수, `screens`는 대화 화면 수다. 방·메시지 읽기와 다시 올 때의 맞춤은 `screens`로 판단한다. 기존 호출(`ChatWorkspace.vue:194`, `:199`, 셸)은 바뀌지 않는다.
- 카드는 `startChat({ live: true, screen: false })`를 방을 고르고 그 방의 `GET /api/focus/rooms/{id}`가 성공한 뒤 한 번만 부른다. 그 읽기가 404·503이 되거나 카드가 사라지면 같은 인자의 `stopChat`으로 놓는다. 채팅을 끈 서버에서는 첫 읽기가 503이라 연결을 시작하지 않으므로 `/api/chat/events`를 반복해서 부르지 않는다.
- 신호가 없어도 되게 문서가 보이는 동안 30초마다 다시 읽는다. 신호로 읽는 것은 5초에 한 번까지다. 문서가 다시 보이면 바로 읽는다.

## 6. 화면

위치: `FocusView` 오른쪽 열의 맨 위. 순서는 같이 하기, 오늘 집중 기록, 내 화면 녹화. 좁은 화면은 타이머 아래에 같은 순서로 쌓인다.

넓은 화면(1200 이상)
```
+-----------------------------+  +--------------------------------------+
|  [타이머 종류]              |  | 같이 하기                            |
|        ( 18:42 )            |  | 방  [ 스터디 그룹            v ]     |
|   [일시정지] [끝내고 저장]  |  | 3명 참여 중          [참여 끝내기]   |
|   기록하지 않고 취소        |  | 나            집중   18분            |
|                             |  | 민준          집중   42분      [관리]|
|                             |  | 서연          쉼     25분      [관리]|
+-----------------------------+  | 앱을 닫아도 타이머가 있으면 ...      |
                                 +--------------------------------------+
                                  오늘 집중 기록 ...  /  내 화면 녹화 ...
```
390px
```
| (타이머)                          |
| 같이 하기                         |
| 방 [ 스터디 그룹               v] |
| 3명 참여 중                       |
| 나            집중 · 18분         |
| 민준          집중 · 42분  [관리] |
| [참여 끝내기] (폭 전체)           |
```
320px: 닉네임과 상태·시간을 두 줄로 쌓고 `관리` 버튼은 오른쪽에 둔다. 닉네임은 `overflow-wrap: anywhere`. 가로 넘침 없음.

`관리`는 `TbModal size="sm"`을 열고 `차단`, `신고`를 둔다. 차단은 `shareClient.block`과 `tbConfirm`, 신고는 기존 `ReportModal`과 `shareClient.reportUser`(`features/share/shareClient.mjs:62-66`, 쓰는 예 `views/share/GroupDetailView.vue:112`). `ProfileModal`은 시연 데이터라 쓰지 않는다. 컴포넌트는 `TbButton`, `TbField`(안에 `select`), `TbModal`, `TbStateView`, `TbBadge`를 쓴다. 상태는 색 말고 글자로 구분한다.

### 상태
| 상태 | 모양과 행동 |
|---|---|
| 비로그인 | 타이머 자리의 기존 로그인 안내만 쓴다. 카드는 그리지 않는다 |
| 잠김 | 해당 없음. 등급·결제·승인 조건으로 잠그는 부분이 없다 |
| 불러오는 중 | `TbStateView loading` |
| 쓸 수 없음(503) | `TbStateView error`, 서버 문구, '다시 시도'. 혼자 타이머는 그대로 동작 |
| 방 없음 | `empty`, '대화 만들기' → `/chat`. "커뮤니티 방은 채팅을 한 번 열면 여기에 나와요" |
| 방 고름, 참여 전 | 지금 참여자 목록, 안내, '참여하기'(다른 방에 참여 중이면 '이 방으로 옮기기', 타이머 없으면 어느 쪽이든 '타이머 시작하고 참여') |
| 참여자 0명 | "아직 집중하는 사람이 없어요" |
| 참여 중 | 목록, '참여 끝내기' |
| 참여 중, 내가 숨김(`joined` true, 내 줄 없음) | "타이머를 시작하면 다시 보여요", '참여 끝내기' |
| 참여가 끝남(참여 중이던 방의 읽기가 `joined` false: 12시간 만료, 다른 기기에서 나감·옮김) | 알림 "참여가 끝났어요", 참여 전 모양, 자동 갱신 중지. 내가 '참여 끝내기'를 누른 경우는 알림 없음 |
| 방에서 빠짐(404) | 알림 "이 방의 구성원이 아니에요" 뒤 방 고르기 |
| 처리 중 | 버튼 `loading`/비활성 |
| 타이머 입력 오류 | 참여 버튼 비활성(`FocusView`의 `inputError`) |
| 갱신 실패 | 마지막 목록 유지, "목록을 새로 읽지 못했어요"와 '다시 시도' |

카드는 먼저 `GET /api/focus/room`을 부르고, 성공한 뒤에만 방 목록을 그린다(503이면 '쓸 수 없음'). 방 목록은 `chatStore`의 `chat.rooms`를 쓰고 `roomCursor`가 있으면 '방 더 보기'(`loadRooms(true)`)를 둔다. 참여 중이면 그 방을, 아니면 아무것도 고르지 않은 상태로 시작한다. 참여 중에 다른 방을 고르면 참여 버튼이 '이 방으로 옮기기'가 된다. 진행 중 타이머가 없으면 타이머를 시작한다고 알리는 '타이머 시작하고 참여'를 보인다.

### 키보드·포커스
- 모든 조작은 Tab과 Enter/Space로 된다. `관리` 버튼 접근 이름은 보이는 글자로 시작하는 "관리, {name}님 차단·신고"다.
- 참여하면 '참여 끝내기'로, 끝내면 '참여하기'로 포커스를 옮긴다.
- 주기 갱신은 포커스를 옮기지 않는다. 초점 있던 줄이 사라지면 카드 제목으로 옮긴다.
- 낭독(`aria-live="polite"`)은 인원 수가 바뀔 때만 한다. 시간 갱신은 읽지 않는다.
- `/focus/together`로 들어오면 카드 제목에 초점을 두고 스크롤한다. 두 주소가 같은 화면이라 다시 만들지 않을 수 있으므로, 처음 열 때와 `route.path`가 바뀔 때 모두 한다.
- 메뉴에는 없지만 통합 검색에는 '같이 집중'이 나온다(`meta.label`이 있고 숨김이 아니면 `components/SearchPanel.vue:34`가 넣는다). 카드를 찾는 길이라 그대로 둔다.
- 모달은 닫으면 연 버튼으로 돌아간다. 눌림 영역 `--hit-min` 이상.

### 문구(`features/i18n/dictionary.mjs`)
| 한국어 | English |
|---|---|
| 같이 하기 | Focus together |
| 방 | Room |
| 방을 골라 주세요 | Choose a room |
| 방 더 보기 | Show more rooms |
| 참여하기 | Join |
| 타이머 시작하고 참여 | Start timer and join |
| 이 방으로 옮기기 | Move to this room |
| 참여 끝내기 | Leave |
| {n}명 참여 중 | {n} here |
| 집중 | Focusing |
| 쉼 | Resting |
| 1분 미만 | Under 1 min |
| 관리 | Actions |
| {name}님 차단·신고 | Block or report {name} |
| 관리, {name}님 차단·신고 | Actions, block or report {name} |
| 아직 집중하는 사람이 없어요 | No one is focusing yet |
| 참여가 끝났어요 | You are no longer in this focus session |
| 타이머를 시작하면 다시 보여요 | Start a timer to appear again |
| 이 방의 구성원이 아니에요 | You are no longer in this room |
| 함께할 채팅방이 없어요 | You have no chat rooms yet |
| 커뮤니티 방은 채팅을 한 번 열면 여기에 나와요 | A community room shows up after you open its chat once |
| 목록을 새로 읽지 못했어요 | Could not refresh the list |
| 이 방 구성원에게 닉네임, 집중·쉼, 기록한 시간이 보여요. 참여하지 않은 구성원도 볼 수 있어요. 타이머 제목은 보이지 않아요. | People in this room, including those who have not joined, can see your nickname, focusing or resting, and recorded time. Your timer title stays private. |
| 앱을 닫거나 로그아웃해도, 타이머가 돌거나 멈춰 있는 동안과 끝낸 뒤 15분 동안 보여요(참여한 지 12시간까지). 끝낸 지 15분이 지나면 숨겨지지만 참여는 남아 있어요. 참여한 지 12시간 안에 집중 화면에서 타이머를 시작하거나, 다른 화면에서 시작한 타이머가 있는 채로 집중 화면을 열거나 돌아오면 다시 보여요. 바로 사라지려면 '참여 끝내기'를 누르세요. 타이머는 계속 돌아요. | Even if you close the app or sign out, you stay visible while your timer runs or is paused and for 15 minutes after it ends, up to 12 hours after joining. Once those 15 minutes pass, you are hidden but still joined. Within 12 hours of joining, you appear again if you start a timer on the Focus screen, or open or return to the Focus screen while a timer started elsewhere is active. Choose Leave to disappear now. Your timer keeps running. |
| 대화 만들기 | Start a chat |
| 이 서버에서는 같이 하기를 쓸 수 없어요. | Focus together is not available on this server. |
| 같이 하기를 잠시 쓸 수 없어요. | Focus together is temporarily unavailable. |
| 진행 중인 타이머가 없어요. | There is no active timer. |
| 참여 중이 아니에요. | You have not joined this room. |
| 차단하면 여기에서 서로 보이지 않아요. 친구 관계가 끊기고, 내가 만든 공유 그룹에서 상대가 빠지고, 1:1 대화를 보낼 수 없게 돼요. | Blocking hides you from each other here. It also removes the friendship, removes them from groups you own, and stops direct messages. |

참여한 사람의 닉네임과 방 이름은 번역하지 않는다. 시간은 `formatMinutes`를 쓴다.

### 혼자 타이머의 녹화 문구 바꾸기
'같이 하기' 옆에 있으면 영상이 방에 보인다고 읽힐 수 있다. 영문 사전도 같이 바꾼다.

| 곳 | 한국어 | English |
|---|---|---|
| `FocusView.vue:138` 제목 | 내 화면 녹화 | Record my screen |
| 같은 줄 설명 | 이 기기에서만 미리 보고 녹화해요. 다른 사람에게는 보이지 않아요. | Preview and record on this device only. No one else can see it. |
| 같은 카드 버튼·배지 | 화면 미리 보기 시작 / 미리 보는 중 | Start preview / Previewing |
| `ShareConsentModal.vue` 제목 | 내 화면 녹화 동의 | Consent to record my screen |
| `:28` 안내 | 내 화면이나 캠을 이 기기에서 미리 보고 녹화할 수 있어요. 동의한 뒤 브라우저 권한 창에서 대상을 직접 고릅니다. | You can preview and record your screen or camera on this device. After agreeing, choose the source in the browser prompt. |
| 주의 상자 | 영상은 이 기기 밖으로 보내지 않아요. 녹화에 알림 팝업이나 다른 창이 담길 수 있으니 민감한 창을 닫아 주세요. | Video never leaves this device. Notifications or other windows may be recorded, so close anything sensitive. |
| 필수 동의 항목 | 화면·캠 사용에 동의합니다 / 동의해야 미리 보기를 시작해요(필수) | I agree to use my screen or camera / Required to start the preview |

## 7. API

새 컨트롤러 `focus/FocusRoomController`. 채팅이 꺼져도 주소는 있어야 하므로 조건 없이 등록하고, 서비스 빈이 없으면 503을 돌려준다. 모두 JWT, 응답은 `ApiResponse`.

| 메서드·경로 | 요청 | 성공 |
|---|---|---|
| `GET /api/focus/room` | 없음 | `{ roomId: string \| null }` 내 참여 방. 5.1의 2번 전체(지금 구성원이고 `memberSince`가 `joined_at`과 같음)를 만족하지 않으면 null |
| `GET /api/focus/rooms/{roomId}` | 없음 | `FocusRoom` |
| `PUT /api/focus/rooms/{roomId}` | `{ recordingId, join: boolean }` 둘 다 필수 | `FocusRoom` |
| `DELETE /api/focus/rooms/{roomId}` | 없음 | 204. 그 방에 참여 중이 아니어도 204 |

```
FocusRoom = { joined: boolean, total: number, participants: [ { userId, nickname, state: "FOCUSING" | "RESTING", elapsedSeconds: number } ] }
```
- `joined`: 요청한 사람의 참여 값이 이 방이고 `memberSince`가 지금 `joined_at`과 같으면 true. 내 줄이 숨겨졌는지와 무관하다. 카드는 `joined`가 true인데 내 줄이 없으면 숨겨진 참여 중, false면 참여 안 함으로 본다.
- 순서: 나, 집중, 쉼. 같으면 닉네임. 최대 100명, `total`은 보이는 전체 수.
- `userId`는 차단·신고에 쓴다. 다른 필드는 넣지 않는다.

검사(`GET` 목록·`PUT`): 계정 사용 가능, 방 구성원. `PUT` 추가: `recordingId` 형식 `[a-zA-Z0-9_-]{16,80}`, 본인 기록, 5.1의 표에서 숨김이 아님, 본문에 다른 키 없음(`FeatureInput.keys`).

| 코드 | 경우 |
|---|---|
| 400 `VALIDATION_FAILED` | 형식·키 오류 |
| 401, 403 | 인증 없음, 비활성 계정 |
| 404 `NOT_FOUND` | 방이 없거나 구성원이 아님(구분하지 않는다) |
| 409 `CONFLICT` | 기록이 없거나 남의 것이거나 이미 숨김 상태: "진행 중인 타이머가 없어요." `join: false`인데 참여가 없거나 방·`memberSince`가 다름: "참여 중이 아니에요." |
| 429 `RATE_LIMITED` | 계정당 읽기 분당 60회, `PUT` 분당 30회, `DELETE` 분당 30회. 따로 센다(`ChatEphemeral.limit`). 잦은 갱신이 나가기를 막지 않는다 |
| 503 `SERVICE_UNAVAILABLE` | 채팅 꺼짐 "이 서버에서는 같이 하기를 쓸 수 없어요." / Redis 불가 "같이 하기를 잠시 쓸 수 없어요." 빈 목록으로 바꿔 답하지 않는다 |

동시 수정·중복: `join: false`는 같은 값이면 아무것도 바뀌지 않는다. `join: true`를 같은 방에 다시 보내면 12시간만 새로 센다. 두 기기가 동시에 다른 방에 참여하면 마지막 것이 남는다. 참여 값의 방이 다르면 목록에서 빼므로 한 사람이 두 방에 보이지 않는다.

`FOCUS` 신호를 모르는 옛 앱은 대화를 한 번 다시 읽을 뿐이다.

## 8. 저장·보관·삭제·개인정보

| Redis 키 | 값 | 만료 |
|---|---|---|
| `timeflow:focus:user:{userId}` | JSON `{roomId, recordingId, memberSince}` | 참여(`join: true`)부터 12시간. 갱신은 TTL 유지 |
| `timeflow:focus:room:{roomId}` | userId 집합 | 그 방의 마지막 참여부터 12시간 |

- 집합에 남았는데 참여 값이 없거나 다른 방이면 읽을 때 집합에서 뺀다.
- 저장은 `FocusStore` 인터페이스 뒤에 두고 운영은 Redis, 시험은 메모리 구현을 쓴다.
- 표·FeatureType 추가 없음. Flyway 마이그레이션은 없다. 채팅 마이그레이션도 없다.
- 읽기 비용: 방 구성원(닉네임·`joined_at`)은 한 번에, 계정·차단·기록은 참여자마다 읽는다. 참여자가 100명을 넘는 방이 생기면 묶음 조회로 바꾼다(코드에 `shortcut:` 주석).
- `AccountPurge`: 고치지 않는다. 키는 12시간이면 사라지고 자료 삭제는 탈퇴 30일 뒤다. 탈퇴 신청·정지 계정은 5.1의 3번으로 바로 안 보인다.
- 내려받기·백업: 참여 상태는 사용자 자료로 내려받지 않고 DB 백업에도 없다. 집중 시간은 기존 실제 기록으로 내려받는다.

`components/LegalDocument.vue`
- 1항(`:135` 목록)에 추가: "같이 하기에 참여할 때: 참여한 채팅방, 화면에 보일 타이머 기록 번호, 그 방에 들어온 시각. 참여를 끝내거나 참여한 지 12시간이 지나면 지웁니다. 방별 참여자 목록의 계정 번호는 아무도 그 방의 목록을 읽지 않으면 최대 24시간 가까이 남을 수 있습니다."
- 5항(`:157` 아래)에 추가: "채팅방에서 '같이 하기'에 참여하면 그 방 구성원에게 닉네임, 집중·쉼 상태, 기록한 시간이 보입니다. 타이머 제목과 기록 내용, 화면과 영상은 보이지 않습니다. 어느 한쪽이라도 차단하면 서로 보이지 않습니다. 앱을 닫아도 타이머가 돌거나 멈춰 있는 동안과 끝낸 뒤 15분 동안 계속 보입니다. 그 뒤에는 숨겨지지만 참여는 남아 있습니다. 참여한 지 12시간 안에 집중 화면에서 타이머를 시작하거나, 다른 화면에서 시작한 타이머가 있는 채로 집중 화면을 열거나 돌아오면 다시 보입니다. 참여한 지 12시간이 지나거나 '참여 끝내기'를 누르면 사라집니다."
- 판은 병합일이 아니라 배포일로 정한다. 현재 판(v2.6)의 시행일 2027-01-01 전에 배포하고 v2.6 동의를 받은 운영 계정이 없으면 v2.6 본문에 넣는다. 시행일 뒤(당일 포함)에 배포하면 새 판 번호와 시행일을 사용자가 정하고, `LegalDocument.vue:17`, `backend/src/main/java/kr/timebar/diary/auth/LegalEdition.java:6`, 사전, 판 문자열을 고정한 시험을 함께 고친다.

## 9. 구현 범위

### 고칠 파일
백엔드
- 새: `focus/FocusRoomController`, `FocusRoomService`, `FocusStore`, `RedisFocusStore`(뒤 셋은 `app.chat.enabled=true` 조건)
- `records/RecordingTime`: 5.1 계산 함수
- `chat/infrastructure/jdbc/ChatRepository`: 방의 구성원 userId·닉네임·`joined_at` 조회

`ChatController`에 넣지 않는 것은 `ChatConnectionTest`가 컨트롤러와 빈을 골라 올리기 때문이다.

프런트
- 새: `features/focus/focusRoomClient.mjs`, `components/focus/FocusTogether.vue`
- `views/focus/FocusView.vue`: 카드 배치, 시작 함수 전달, 녹화 문구
- 삭제: `views/focus/CoFocusView.vue`
- `router/index.js`: `navGroups`(`:139`)에서 빼고 `routes`에 `{ path: '/focus/together', component: FocusView, meta: { label: '같이 집중', title: '함께라서 더 잘 되는 집중' } }`
- `features/start/personas.mjs:27` 줄 삭제, `features/chat/model/chatStore.js` 분기와 구독, `components/ShareConsentModal.vue` 문구, `store/mediaShare.js` 머리 주석(시그널링 계획 삭제), `features/i18n/dictionary.mjs`, `styles.css:264-273`의 `cofocus-*`, `components/LegalDocument.vue`

계약·문서
- `frontend/scripts/frontend-api-contract.mjs`에 새 4개(PUT 본문 `recordingId`)
- `docs/api/`(목록은 `frontend/scripts/api-inventory.mjs`로 다시 만들고 catalog·openapi에 추가. `integrations.md`는 그대로)
- `docs/dev-docs/` 03(FD-16, `:172` 준비 중 목록), 04(`:55` 준비 중 목록, MN-14), 11(MN-14, `:281`), 13(사용자 안내), 15(`:52` 화면 칸의 '숨김')
- `docs/ui-redesign/INFORMATION_ARCHITECTURE.md:370`, `:398`

### 깨질 기존 시험
| 시험 | 바꿀 것 |
|---|---|
| `frontend/tests/desktop-save.test.mjs:117-120` | `CoFocusView` 항목 삭제 |
| `frontend/tests/tb-modal-batch1.test.mjs:18`, `:80`, `:84` | `CoFocusView` 항목 삭제 |
| `frontend/tests/tb-modal-batch2.test.mjs:18` | 모달 제목 `화면 공유·녹화 동의` → `내 화면 녹화 동의` |
| `frontend/tests/menu-model.test.mjs:27` | `/focus/together` 목적지 `more` → `today` |
| `frontend/tests/i18n-dictionary.test.mjs:210-212` | 시연 이름 예외 주석·쓰지 않게 된 항목 정리 |

`withdrawal-view.test.mjs:279`와 `i18n-dictionary.test.mjs:239`는 처리방침 판 문자열을 고정한다. 배포일 때문에 판을 올리면(8절) 함께 고친다. 메뉴 묶음을 읽는 다른 시험(persona-start, shell-layout, nav-favorites 등)은 전체 실행으로 확인한다.

### 새 시험
- 백엔드 계산: RUNNING, PAUSED, 완료, 목표 경과, 열린 일시정지, 15분 경계
- 백엔드 서비스(메모리 `FocusStore`): 비구성원 404, 남의 기록 409, 차단 양방향 제외와 `total`, 구성원에서 빠짐·재가입, 방 옮기기, 나간 뒤·옮긴 뒤·재가입 뒤의 `join: false`는 409이고 상태 불변, 갱신이 만료를 늘리지 않음, 숨겨진 참여의 `joined` true, 만료·재가입 뒤 `joined` false와 `GET /api/focus/room`의 null, 비활성 계정, `DELETE` 멱등
- 컨트롤러: 채팅 꺼짐 503, 본문의 추가 키 400, 응답에 제목·모드·목표·기록 번호 없음
- 프런트: `FOCUS` 신호가 `reconcile`을 부르지 않음, `screen: false` 연결만 있을 때 선택된 대화의 방·메시지를 읽지 않음, 방을 고르고 읽기가 성공하기 전과 503에서는 `/api/chat/events`를 부르지 않음, 숨겨진 참여 중(`joined` true)과 참여 끝남(`joined` false) 화면, 상태별 화면, 일시정지 뒤 `PUT` 재전송, 타이머 없이 참여하면 시작 뒤 참여, 카드를 벗어나도 `DELETE`를 보내지 않음

### 수용 기준
1. 같은 방의 두 계정 중 A가 참여하면 B 화면에 30초 안에 A의 닉네임, '집중', 시간이 보인다.
2. A가 일시정지하면 30초 안에 '쉼'이 된다. 다른 기기의 플래너에서 일시정지해도 같다.
3. A가 탭을 닫아도 타이머가 도는 동안 B에게 '집중'으로 남는다.
4. A가 '참여 끝내기'를 누르면 B 목록에서 30초 안에 사라지고, A의 타이머는 계속 돌아간다.
5. A가 타이머를 끝내면 실제 기록이 하나 남고, B에게 15분 동안 '쉼'이다가 사라진다.
6. 타이머를 취소하면 기록이 없고 B에게서 30초 안에 사라진다.
7. 진행 중 타이머가 있을 때 참여하면 새 기록이 생기지 않는다.
8. 한쪽이 차단하면 다음 갱신부터 서로의 줄과 인원 수에서 빠진다.
9. 방 구성원이 아닌 계정의 읽기·참여는 404다.
10. 커뮤니티에서 빠진 계정은 남은 사람 화면에서 다음 갱신에 사라진다.
11. 채팅을 끈 서버에서 카드는 안내를 보이고 혼자 타이머는 시작·저장된다.
12. 320·390·1200px에서 가로 넘침이 없고 키보드만으로 참여, 끝내기, 신고가 된다.
13. 네트워크 응답과 화면 어디에도 다른 사람의 타이머 제목과 영상이 없다.
14. 한 기기에서 참여를 끝낸 뒤, 열려 있던 다른 기기에서 일시정지해도 다시 보이지 않는다. 옮긴 방도 되돌아가지 않는다.

### 배포·되돌리기
- 순서: 백엔드 → 프런트. 옛 프런트는 새 주소를 부르지 않는다.
- 개발 순서는 2단계 인증 다음이다. 마이그레이션이 없어 V22·V23 병합 순서에 걸리지 않는다. 함께 고치는 `personas.mjs`, `dictionary.mjs`, 계약 스크립트, `docs/api`, `LegalDocument.vue`는 앞 작업 병합 뒤에 맞춘다.
- 되돌리기: 프런트 → 백엔드 순서로 커밋을 되돌린다. Redis 키는 12시간 안에 사라진다. DB 작업 없음.

## 10. 남은 확인

사용자에게 알릴 것(안 바꾸면 그대로 구현)
- 처리방침 판·시행일: 배포일이 2027-01-01 이후면 새 판 번호와 시행일을 사용자가 정해야 한다(DEC-249로 지금은 미정). 권장: 배포할 때 v2.7과 그 배포일.

구현 때 다시 확인
- 백엔드 시험 DB에서 채팅 표(`chat_member`)를 만드는 방법(확인 안 함). 기존 `chat/application` 시험 방식을 따른다.
- 휴대폰·데스크톱 앱에서 SSE가 끊긴 뒤 30초 읽기가 이어지는지(확인 안 함).
- 녹화 미리 보기가 앱(WebView·Electron)에서 실제로 되는지는 이 설계 밖이고 확인 안 함.
