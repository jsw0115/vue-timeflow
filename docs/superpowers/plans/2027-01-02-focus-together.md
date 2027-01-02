# 같이 하기(focus-together) 구현 계획

- 설계: [2026-12-29-focus-together-design.md](../specs/2026-12-29-focus-together-design.md) (아래 "설계 N"은 그 문서의 절)
- 브랜치: `feat/focus-together` (origin/main `8fec90e9`), PR 하나
- 백엔드 경로는 `backend/src/main/java/kr/timebar/diary/`, 프런트 경로는 `frontend/src/` 아래다.
- 과제마다 시험을 먼저 쓰고 실패를 확인한 뒤 고친다.

## Global Constraints

- 새 표·Flyway·새 라이브러리 없음. `POST /api/cofocus/rooms`의 503 경계는 그대로 둔다.
- `app.chat.enabled=true`일 때만 서비스 빈을 만든다. 컨트롤러는 늘 등록하고 빈이 없으면 503 `이 서버에서는 같이 하기를 쓸 수 없어요.` Redis를 쓸 수 없으면 503 `같이 하기를 잠시 쓸 수 없어요.`(빈 목록으로 답하지 않는다).
- Redis 키: `timeflow:focus:user:{userId}` = `{roomId, recordingId, memberSince}`, `join:true`부터 43,200초(갱신은 TTL 유지). `timeflow:focus:room:{roomId}` = userId 집합, 마지막 참여부터 43,200초.
- API: `GET /api/focus/room` → `{roomId|null}`, `GET /api/focus/rooms/{roomId}` → `FocusRoom`, `PUT` 같은 경로 `{recordingId, join}`(둘 다 필수, 다른 키 400) → `FocusRoom`, `DELETE` → 204(참여 중이 아니어도).
- `FocusRoom = {joined, total, participants:[{userId, nickname, state:"FOCUSING"|"RESTING", elapsedSeconds}]}`. 다른 필드 없음. 순서는 나, 집중, 쉼, 같으면 닉네임. 최대 100명.
- `recordingId`는 `[a-zA-Z0-9_-]{16,80}`. 404 = 방 없음·구성원 아님. 409 `진행 중인 타이머가 없어요.`(기록 없음·남의 것·숨김), `참여 중이 아니에요.`(`join:false`인데 참여 없음·방이나 `memberSince` 다름).
- 계정당 분당 한도: 읽기 60(`focus-read`), `PUT` 30(`focus-put`), `DELETE` 30(`focus-delete`), `ChatEphemeral.limit`.
- 쉼 표시 유지 900초(경계 포함). 화면 주기 읽기 30초(문서가 보일 때만), 신호 읽기는 5초에 한 번까지.
- 신호: `Signal(roomId, "FOCUS", null)`을 `ChatConfiguration.CHANNEL`로. outbox를 쓰지 않고 보내기 실패는 삼킨다.
- 문구는 설계 6 '문구' 표와 '녹화 문구' 표 그대로. 영문 사전에 함께 넣고, 같은 키가 이미 있으면 다시 만들지 않는다.
- 처리방침 화면 본문(`LegalDocument.vue`)과 판 상수는 바꾸지 않는다.
- 번호: 설계의 DEC-266~269는 그대로. 새 번호는 RUN-450~454, IMP-160~164, DEC-460~464만.
- 새 소스 파일에는 한국어 한 줄 머리말.

## 설계와 다른 점

1. **DEC-371(커뮤니티 이용 제한)은 이 PR에 없다.** 제한 자체(admin-moderation)가 이 기준 커밋에 없고, `2026-12-29-gap-followups-design.md` 머리말·6절이 focus-together와 admin-moderation 뒤에 얹도록 정했다. 자리 표시 코드도 만들지 않는다. IMP-160으로 남긴다.
2. **처리방침:** 설계 8의 두 문장은 `docs/policy/privacy-v2.7-draft.md`에 넣는다(작게 맞춤).
3. **기록 종료 되돌리기(DEC-313)** 가 설계 뒤에 생겼다. 같은 기록 id가 다시 진행 중이 되므로 갱신 규칙(id·state·version 변화)을 그대로 적용하고 시험을 더한다.
4. **`menu-model.test.mjs`** 는 설계의 27행 외에 42, 59~91, 94~97행 부근도 `/focus/together`를 숨긴 화면의 예로 쓴다. `demo` 상태를 쓰는 화면이 없어지지만 `MENU_STATUS_LABEL.demo`와 준비 중 안내 코드는 남기고, 시험은 `/insight`·`/sync`(연결 전)로 바꾼다.
5. **고정 메뉴:** `store/navFavorites.js`의 `ALIASES`에 `'/focus/together': '/focus'`를 더한다(`/events/dday` 선례). 이미 `/focus`가 있으면 하나만 남는지 시험한다.
6. **녹화 문구:** 설계 표에 없는 남은 '공유' 문구도 미리 보기 말로 맞춘다. `공유 종료`→`미리 보기 끝내기`, `동의하고 공유 시작`→`동의하고 미리 보기 시작`, `공유할 소스`→`미리 볼 대상`, `화면 공유`/`캠 공유`→`화면`/`캠`, `공유되는 범위를 확인해주세요`→`녹화되는 범위를 확인해 주세요`, 녹화 꺼짐 안내의 "다시 공유를 시작하면"→"미리 보기를 다시 시작하면", 녹화 동의의 "세션 녹화"→"녹화". `store/mediaShare.js`의 오류 문구는 그대로.
7. **설계 목록에 없는 파일:** `ChatEphemeral`(FOCUS 신호 메서드), `DESIGN.md`(숨긴 화면 목록·변경 이력), `INFORMATION_ARCHITECTURE.md:543`, `personal-data-inventory.md`, `store/navFavorites.js`.
8. **기록 시간 계산:** 설계 5.1은 열린 일시정지를 끝 시각에서 닫으라고 하지만 길이 0인 구간은 `pauses()` 검사를 통과하지 못한다. PAUSED는 열린 구간을 빼고 그 시작 시각까지 계산한다. 목표를 지난 RUNNING은 `seconds()` 없이 `targetMinutes * 60`을 쓴다.
9. **닉네임 출처:** 설계 8·9의 구성원 조회는 닉네임도 읽지만, 이 계획은 구성원 조회에서 `userId`·`joined_at`만 읽고 닉네임은 `requireActive`의 현재 값을 쓴다.

## 과제

### 1. 기록 상태 계산 (설계 5.1)
- 파일: `records/RecordingTime.java`, 새 시험 `backend/src/test/java/kr/timebar/diary/records/RecordingTimeFocusTest.java`
- 동작: 기록 하나와 지금 시각으로 `(FOCUSING|RESTING, 초)` 또는 숨김을 돌려주는 순수 함수. 표를 위에서부터 적용한다. 목표 시각 = 시작 + 목표 + 닫힌 일시정지. PAUSED와 목표 경과의 시간 계산은 '다른 점' 8.
- 시험: RUNNING(목표 없음, 목표 전), PAUSED(앞선 일시정지가 있는 경우 포함), 일시정지·재개가 있는 RUNNING, 목표 시각 뒤에 일시정지·재개한 RUNNING, COMPLETED 900초와 901초, 목표 경과 900초와 901초(시간은 목표 시간).
- 완료: 새 시험과 기존 `records` 시험 통과.

### 2. 저장과 참여 서비스 (설계 5.2, 5.3, 7, 8)
- 파일: 새 `focus/FocusStore.java`, `focus/RedisFocusStore.java`, `focus/FocusRoomService.java`, `chat/infrastructure/jdbc/ChatRepository.java`, `chat/infrastructure/redis/ChatEphemeral.java`, 새 시험 `focus/FocusRoomServiceTest.java`(메모리 `FocusStore`는 시험 소스에 둔다)
- 구성원 조회: `userId`·`joined_at`만 담은 별도 레코드와 조회를 만든다. 채팅 응답의 `Member`는 바꾸지 않는다. `memberSince`는 읽은 값을 마이크로초까지 그대로 저장하고 비교한다.
- 닉네임은 `ChatIdentity.requireActive`의 값을 쓴다. 보는 사람의 실패는 403으로 전달하고, 참여자의 실패는 그 사람만 숨긴다.
- Redis 원자 처리(Lua): 참여(옛 방 집합에서 빼기, 값 저장, 새 집합에 넣기, 만료), 갱신(방·`memberSince` 비교 뒤 `KEEPTTL` 저장), 나가기(방 비교 뒤 삭제), 읽을 때 집합 정리(그때도 값이 없거나 다른 방일 때만 `SREM`).
- Redis 예외는 `RedisFocusStore`에서 503으로 바꾼다.
- 신호는 `PUT`·`DELETE` 성공 뒤 보낸다. 방을 옮기면 두 방.
- 읽기 비용 자리에 `shortcut:` 주석(참여자마다 계정·차단·기록 조회, 100명 넘는 방이 생기면 묶음 조회).
- 시험: 비구성원 404, 남의 기록·숨김 기록 409, 구성원에서 빠짐·재가입(`joinedAt` 바뀜), 방 옮기기와 신호 두 방, 나간 뒤·옮긴 뒤·재가입 뒤 `join:false` 409이고 상태 불변, 갱신이 만료를 늘리지 않음, `join:true` 재전송은 만료를 새로 셈, 숨겨진 참여의 `joined:true`, 만료·재가입 뒤 `joined:false`와 내 방 `null`, 비활성 참여자만 제외, `DELETE` 두 번, 구성원에서 빠진 뒤의 `DELETE` 204, 신호 실패에도 성공.
- 완료: 시험 통과. Lua와 TTL은 과제 11에서 확인한다.

### 3. 차단 판정: 명단과 `total` (설계 5.1-4, DEC-268)
- 파일: `focus/FocusRoomService.java`, `focus/FocusRoomServiceTest.java`
- 동작: 5.1의 조건을 거르는 곳을 하나만 두고 `GET`, `PUT join:true`, `PUT join:false` 응답이 모두 거친다. 순서는 **거르기(`ChatIdentity.blocked`, 본인 제외) → `total` = 걸러진 전체 수 → 정렬 → 100명 자르기**.
- 시험 (A, B 차단 관계, C는 무관)
  - A가 B를 차단: A 화면에 B 없음·`total` 2, B 화면에 A 없음·`total` 2, C는 3명·`total` 3
  - B가 A를 차단한 경우도 같음
  - `PUT` 두 종류의 응답에서도 같음
  - 참여자 102명 중 차단 상대 1명: `participants` 100, `total` 101, 차단 상대 없음
- 완료: 위 시험 통과. 화면 쪽 시험은 과제 6.

### 4. 컨트롤러 (설계 7)
- 파일: 새 `focus/FocusRoomController.java`, 새 시험 `focus/FocusRoomControllerTest.java`
- 동작: 경로 4개, 본문 검사(`FeatureInput.keys`), 한도, `ObjectProvider`로 서비스가 없으면 503. 모두 JWT, `ApiResponse`.
- 시험: 채팅 꺼짐 503(네 경로), 추가 키·누락·형식 오류 400, 인증 없음 401, 한도 429(`PUT` 한도가 `DELETE`를 막지 않음), 응답에 제목·모드·목표·기록 번호 없음.
- 완료: `backend`에서 `./gradlew test` 전체 통과.

### 5. 대화 상태 나누기와 신호 구독 (설계 5.3)
- 파일: `features/chat/model/chatStore.js`, 새 시험 `frontend/tests/focus-signal.test.mjs`
- 동작: `startChat`·`stopChat`에 `screen`(기본값 `live`)을 더한다. `viewers`는 SSE, `screens`는 대화 화면 수. `reconcile`의 방·메시지 단계는 `screens`, `syncStream`·`listen`은 `viewers`로 판단한다. 다시 맞춤 조건은 `screen && screens === 0 && streaming`. `FOCUS`는 구독자에게만, `ROOM`·`connected`는 기존 동작에 더해 구독자에게 알린다. 구독 함수는 해제 함수를 돌려준다.
- 시험: `FOCUS`는 `reconcile` 없음, `screen:false`만 있으면 선택한 방·메시지를 읽지 않음, 카드가 연결 중일 때 대화 화면을 열면 한 번 맞춤, 기존 호출의 동작 불변.
- 완료: 새 시험과 `chat*.test.mjs`, `kept-chat.test.mjs` 통과.

### 6. 클라이언트와 카드 (설계 6)
- 파일: 새 `features/focus/focusRoomClient.mjs`, 새 `components/focus/FocusTogether.vue`, `features/i18n/dictionary.mjs`, `frontend/scripts/frontend-api-contract.mjs`(API 4개, PUT 본문 `recordingId`·`join`), 새 시험 `frontend/tests/focus-together.test.mjs`
- 동작: 설계 6의 상태 표·키보드·포커스·낭독 전부. `GET /api/focus/room` 성공 뒤에만 방 목록, 방을 고르고 읽기가 성공한 뒤에만 `startChat({live:true, screen:false})` 한 번, 404·503·해제 때 `stopChat`. 인원 수는 서버의 `total`. 차단 성공 뒤 바로 다시 읽고 줄이 사라지면 카드 제목으로 포커스. 관리 창은 `TbModal size="sm"` + `tbConfirm` + `ReportModal`. 토큰만 쓴다.
- 카드 입력: 진행 중 기록, 방금 끝낸 기록(`useRecording`의 `active`·`saved`), 타이머 확보 함수, 입력 오류 여부.
- 자동 갱신: 참여 중이고 `id:state:version`이 바뀌면 참여 방에 `join:false`. 화면을 열어 참여 방과 기록을 모두 읽었을 때 참여 중이고 진행 중 기록이 있으면 `join:false`를 한 번 보낸다(다른 곳에서 시작한 타이머 붙이기). 409면 `GET /api/focus/room`만 다시 읽고 같은 값을 다시 보내지 않으며 `join:true`를 보내지 않는다. 계정이 바뀌면 카드 상태를 비우고 이전 계정의 늦은 응답은 버린다.
- 시험: 상태별 화면, 숨겨진 참여 중과 참여 끝남, 인원 수가 `participants.length`가 아닌 `total`, 차단 뒤 다시 읽어 줄과 수가 함께 줄어듦, 열 때 첫 `join:false` 한 번, 409 뒤 재전송 없음, 계정 전환 뒤 늦은 응답 무시, 일시정지 뒤 `PUT`, 종료 → 되돌리기에 각각 `PUT`, 취소에는 `PUT` 없음, 타이머 없이 참여하면 시작 뒤 참여(시작 실패면 `PUT` 없음), 카드가 사라져도 `DELETE` 없음, 503·방 고르기 전에는 `/api/chat/events` 호출 없음.
- 완료: 새 시험과 `i18n-dictionary.test.mjs` 통과.

### 7. 집중 화면에 배치 (설계 6, 9)
- 파일: `views/focus/FocusView.vue`
- 동작: 오른쪽 열 맨 위에 카드(비로그인이면 그리지 않음), 타이머 확보 함수 전달(`startTimer`가 돌려주는 기록 사용). `route.path`가 `/focus/together`면 처음과 경로 변경 때 카드 제목에 초점·스크롤.
- 시험: 과제 6 시험 파일에 SSR로 카드 위치(같이 하기 → 오늘 집중 기록 → 내 화면 녹화)와 비로그인 확인.
- 완료: 위 시험과 `recording*.test.mjs` 통과.

### 8. 주소·메뉴 정리와 시연 화면 삭제 (DEC-269)
- 파일: `router/index.js`(`navGroups`에서 빼고 `routes`에 `{ path: '/focus/together', component: FocusView, meta: { label: '같이 집중', title: '함께라서 더 잘 되는 집중' } }`), `features/start/personas.mjs`, `store/navFavorites.js`, `styles.css`(`cofocus-*`만), 삭제 `views/focus/CoFocusView.vue`
- 시험 수정: `menu-model.test.mjs`(목적지 `more`→`today`, 위 '다른 점' 4·5), `desktop-save.test.mjs`(CoFocus 항목과 단정 삭제), `tb-modal-batch1.test.mjs`(세 곳 삭제), `i18n-dictionary.test.mjs:210-212`(주석·안 쓰는 이름)
- 완료: `CoFocusView`·`cofocus-` 참조 0(백엔드와 API 계약의 `/api/cofocus/rooms`는 남는다).

### 9. 녹화 문구 (설계 6)
- 파일: `views/focus/FocusView.vue`, `components/ShareConsentModal.vue`, `store/mediaShare.js`(머리 주석), `features/i18n/dictionary.mjs`, `tests/tb-modal-batch2.test.mjs`(제목)
- 동작: 설계 6 '녹화 문구' 표 + '다른 점' 6. 더는 안 쓰는 사전 항목은 지운다.
- 완료: `build:web`과 `node --test --test-concurrency=1 tests/*.test.mjs` 전체 통과.

### 10. 계약과 문서 (설계 8, 9)
- 계약 스크립트는 과제 6에서 고친다. `docs/api/`는 `api-inventory.mjs`로 다시 만들고 catalog·openapi에 추가. `integrations.md`는 그대로. `audit-api-docs.mjs --check`는 기준에서도 실패한다(IMP-120). 기준과 비교해 적는다.
- `docs/policy/privacy-v2.7-draft.md`
  - 1절 더함: "같이 하기에 참여할 때: 참여한 채팅방과 화면에 보일 타이머 기록 번호. 참여를 끝내거나 참여한 지 12시간이 지나면 지웁니다." / "When you join Focus together: the chat room you joined and the ID of the timer record to show. Deleted when you leave, or 12 hours after joining."
  - 5절 더함: "채팅방에서 '같이 하기'에 참여하면 그 방 구성원에게 닉네임, 집중·쉼 상태, 기록한 시간이 보입니다. 타이머 제목과 기록 내용, 화면과 영상은 보이지 않고, 서로 차단한 사람에게는 보이지 않습니다. 앱을 닫아도 타이머가 돌거나 멈춰 있는 동안과 끝낸 뒤 15분 동안 계속 보이고, 그 사이 다음 타이머를 시작하면 다시 보입니다. 참여한 지 12시간이 지나거나 '참여 끝내기'를 누르면 사라집니다." / "When you join Focus together in a chat room, its members can see your nickname, whether you are focusing or resting, and recorded time. Your timer title, record contents, screen and video are not shown, and people who have blocked each other do not see each other. Even if you close the app, you stay visible while your timer runs or is paused and for 15 minutes after it ends, and starting another timer in that time shows you again. You disappear 12 hours after joining or when you choose Leave."
  - 배포 조건의 기능 목록에 "같이 하기", 10절 개정 이력 두 줄에 "같이 하기에서 다루는 정보와 보이는 범위" / "information handled and shown in Focus together"
- `docs/policy/personal-data-inventory.md`: Redis의 참여 값 한 항목
- `docs/dev-docs/` 03(FD-16, `:172` 준비 중 목록), 04(`:55`, MN-14), 07(RUN-450~454), 11(MN-14), 13(사용 안내), 15(`:52`)
- `docs/ui-redesign/INFORMATION_ARCHITECTURE.md`(`:370`, `:398`, `:543`), `DESIGN.md`(`:741` 부근 숨긴 화면 목록, 변경 이력)
- `docs/releases/backlog.md`: IMP-160(DEC-371, gap-followups에서), IMP-161(앱에서 SSE가 끊긴 뒤 30초 읽기 확인)
- `docs/design/12-decisions-and-open-issues.md`: DEC-460(이 계획의 '다른 점' 5·6)
- 완료: 계약 검사, `python scripts/docs/verify_documentation.py`, `python -B scripts/verify_agent_kit.py` 통과.

### 11. 실제 확인 (설계 9 수용 기준 1~14)
- 컨테이너 `tf2-focus-together-mysql`·`tf2-focus-together-redis`(13316·16389와 다른 포트), 서버는 자기가 띄운 PID만 끄고 컨테이너는 지운다. 기존 `timeflow-chat-*`는 건드리지 않는다.
- API: 계정 3개로 수용 기준 1~10, 14. 차단 뒤 양쪽 목록과 `total`. Redis에서 TTL이 갱신으로 늘지 않음, 나간 뒤 키 없음. Redis를 멈추면 503. 채팅 끄면 503이고 타이머는 저장됨(11).
- 브라우저: 320·390·1200px 가로 넘침 없음, 키보드만으로 참여·끝내기·차단·신고, 응답·화면에 남의 타이머 제목 없음, Light/Dark/High Contrast.
- `security/templates/PR_SECURITY_CHECKLIST.md` 확인(PR 본문용).
- 결과는 07에 적고 못 한 것은 NOT_RUN(Android·iOS·Electron 실기).
- 완료: 수용 기준 1~14마다 PASS/FAIL/NOT_RUN이 07에 있고 `tf2-focus-together-*` 컨테이너를 지움.

## 구현 덩어리 (순서대로 A → B → C → D)

| 덩어리 | 과제 | 비고 |
|---|---|---|
| A 백엔드 | 1~4 | 차단 과제 3 포함 |
| B 프런트 기반 | 5, 6 | chatStore, 클라이언트, 카드, API 계약 |
| C 화면 통합 | 7~9 | 배치, 주소·메뉴, 삭제, 문구 |
| D 문서·확인 | 10, 11 | A~C 뒤 |

## 고치는 파일 전체 목록

- 백엔드: `records/RecordingTime.java`, `focus/{FocusRoomController,FocusRoomService,FocusStore,RedisFocusStore}.java`(새), `chat/infrastructure/jdbc/ChatRepository.java`, `chat/infrastructure/redis/ChatEphemeral.java`
- 백엔드 시험(새): `records/RecordingTimeFocusTest.java`, `focus/FocusRoomServiceTest.java`(메모리 저장소 포함), `focus/FocusRoomControllerTest.java`
- 프런트: `features/chat/model/chatStore.js`, `features/focus/focusRoomClient.mjs`(새), `components/focus/FocusTogether.vue`(새), `views/focus/FocusView.vue`, `views/focus/CoFocusView.vue`(삭제), `router/index.js`, `features/start/personas.mjs`, `store/navFavorites.js`, `store/mediaShare.js`, `components/ShareConsentModal.vue`, `features/i18n/dictionary.mjs`, `styles.css`, `frontend/scripts/frontend-api-contract.mjs`
- 프런트 시험: `focus-signal`·`focus-together`(새), `menu-model`, `desktop-save`, `tb-modal-batch1`, `tb-modal-batch2`, `i18n-dictionary`
- 문서: `DESIGN.md`, `docs/api/*`, `docs/policy/{privacy-v2.7-draft,personal-data-inventory}.md`, `docs/dev-docs/{03,04,07,11,13,15}`, `docs/ui-redesign/INFORMATION_ARCHITECTURE.md`, `docs/releases/backlog.md`, `docs/design/12-decisions-and-open-issues.md`
- 다른 묶음과 겹칠 수 있음(병합 때 맞춤): `dictionary.mjs`, `frontend-api-contract.mjs`, `docs/api`, `privacy-v2.7-draft.md`, `personal-data-inventory.md`, dev-docs, backlog, design 12, `ChatRepository.java`, `RecordingTime.java`

## 사용자에게 물을 것

1. 커뮤니티 이용이 정지된 계정의 커뮤니티 방 '같이 하기' 참여 제한(DEC-371)을 어느 PR에서 만들까요? **추천: gap-followups 설계대로, focus-together와 admin-moderation 병합 뒤에 만든다.** 다른 선택은 admin-moderation 병합 뒤 이 브랜치에 과제를 더하는 것이며, 그러면 이 PR의 병합이 admin-moderation 뒤로 밀립니다.
