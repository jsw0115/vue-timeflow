# 현재 데이터베이스 ERD와 테이블 정의서

작성일 2026-11-22. 수정일 2027-01-02. 상태는 빈 격리 DB에 V26까지 전체 마이그레이션을 적용한 물리 스키마입니다.

수정 이력: 2027-01-02(`account_recovery` 추가, V26. V24·V25를 합친 소스로 빈 격리 DB에 전체 마이그레이션을 적용해 다시 캡처). 이전: 2027-01-02(`community_sanction` 추가, `mentor_post`·`mentor_reply`의 `hidden_at`과 `mentor_report`의 `reported_title`·`reported_body` 추가, V24·V25. `feature_record` 종류 `TICKET_TRIAGE` 설명. 빈 격리 DB에 전체 마이그레이션을 적용해 다시 캡처). 이전: 2027-01-02(V22·V23을 합친 소스로 빈 격리 DB에서 다시 캡처). 이전: 2027-01-01(`support_screenshot`·`login_session` 추가, V22·V23. 일반 사용자도 쓰게 된 `admin_totp`·`admin_recovery_code`의 뜻과 `login_throttle`의 `CODE_CHECK` 반영. 빈 격리 DB에 전체 마이그레이션을 적용해 다시 캡처). 이전: 2026-12-29(`mentor_post`·`mentor_reply`·`mentor_helpful`·`mentor_report`·`mentor_rules_agreement` 추가, V21. 빈 격리 DB에 전체 마이그레이션을 적용해 다시 캡처). 이전: 2026-12-27(`users`의 `terms_ver`·`privacy_ver`·`agreed_utc`·`purged_utc` 추가, V20. 전체 마이그레이션을 적용한 격리 DB에서 다시 캡처). 이전: 2026-12-27(`feature_record`의 목록 색인 추가, V19. 빈 격리 DB에 전체 마이그레이션을 적용해 다시 캡처). 이전: 2026-12-26(V17·V18까지 다시 캡처). 이전: 2026-12-26(`mentor_application`·`mentor_evidence`·`mentor_profile` 추가, V18. 일회용 MySQL 8.4 컨테이너에서 SQL만 실행해 열·형식·키를 확인했고 개발·운영 DB에는 적용하지 않았습니다). 이전: 2026-12-26(`login_throttle`의 `PASSWORD`로 함께 세는 요청에 관리자의 계정 만들기·역할 바꾸기·관리자 계정 복구·2단계 인증 초기화를 더함, 스키마 변경 없음). 이전: 2026-12-25(`admin_totp`·`admin_recovery_code` 추가, V17. 2026-12-26에 로컬 검증 DB(MySQL 8.4)에 적용해 확인했고 운영 DB에는 적용하지 않았습니다). 이전: 2026-12-24(스키마 변경 없이 `login_throttle.key_type`의 `DEVICE` 값과 `refresh_token.device_id`의 뜻을 반영). 이전: 2026-12-23(`users.wd_req_utc` 추가, V16. `feature_record` 종류 `TEAM_RESULT`·`TEAM_RESULT_APPROVAL`·`WORK_LOG` 계열 설명). 이전: 2026-12-15(`portfolio_attachment` 추가, V15), 2026-12-14(`feature_record` 종류 `CAREER_HISTORY`·`PORTFOLIO_BUNDLE` 설명, 스키마 변경 없음), 2026-11-28(`user_role` 추가, V14).

MySQL 8.4.13에서 메타데이터만 읽었습니다. 사용자 데이터와 비밀값은 포함하지 않습니다. 총 47개 테이블 중 Flyway 이력 2개를 제외한 애플리케이션 테이블은 45개이며, 컬럼 367개와 물리 FK 15개를 확인했습니다. 원본은 2027-01-02에 새로 만든 격리 MySQL 8.4 DB입니다. 개발·운영 DB는 읽지 않았고 V22~V26도 적용하지 않았습니다.

운영 DB가 동일하다는 보장은 아닙니다. 기존 DB는 실제 Flyway 이력과 별도 비교합니다. 과거 V1의 37개 `tbl_*`와 40개 목표 설계는 이 문서의 현재 설치와 다릅니다. 현재 앱은 신규 기록 다수를 `feature_record`의 종류별 JSON으로 저장합니다.

## 목차

- [물리 ERD](#물리-erd)
- [논리 관계와 JSON 기록](#논리-관계와-json-기록)
- [테이블 목록](#테이블-목록)
- [테이블 정의](#테이블-정의)
- [마이그레이션과 재생성](#마이그레이션과-재생성)

## 물리 ERD

선은 실제 FK입니다. FK가 없는 사용자 참조는 서비스 권한 검사에 의존하며 아래 논리 관계와 구분합니다.

```mermaid
erDiagram
    account_recovery {
        varchar user_id PK
    }
    admin_recovery_code {
        varchar user_id PK
        char code_hash PK
    }
    admin_totp {
        varchar user_id PK
    }
    challenge_checkin {
        varchar challenge_id PK
        varchar user_id PK
        date check_date PK
    }
    chat_member {
        char room_id PK
        varchar user_id PK
    }
    chat_mention {
        char message_id PK
        varchar user_id PK
    }
    chat_message {
        char id PK
    }
    chat_message_tag {
        char message_id PK
        bigint tag_id PK
    }
    chat_outbox {
        bigint id PK
    }
    chat_room {
        char id PK
    }
    chat_search_document {
        char message_id PK
    }
    chat_search_gram {
        varchar gram PK
        char message_id PK
    }
    chat_tag {
        bigint id PK
    }
    chat_user {
        varchar user_id PK
    }
    community_sanction {
        varchar id PK
    }
    events {
        bigint id PK
    }
    feature_block {
        varchar user_id PK
        varchar target_id PK
    }
    feature_file {
        varchar id PK
    }
    feature_friend {
        varchar id PK
    }
    feature_member {
        varchar space_type PK
        varchar space_id PK
        varchar user_id PK
    }
    feature_record {
        varchar owner_id PK
        varchar kind PK
        varchar record_id PK
    }
    idempotency_key {
        varchar owner_id PK
        varchar idem_key PK
    }
    login_session {
        varchar user_id PK
        varchar family_id PK
    }
    login_throttle {
        varchar id PK
    }
    mentor_application {
        varchar id PK
    }
    mentor_evidence {
        varchar id PK
    }
    mentor_helpful {
        varchar target_kind PK
        varchar target_id PK
        varchar user_id PK
    }
    mentor_post {
        varchar id PK
    }
    mentor_profile {
        varchar user_id PK
    }
    mentor_reply {
        varchar id PK
    }
    mentor_report {
        varchar id PK
    }
    mentor_rules_agreement {
        varchar user_id PK
    }
    planner_item {
        bigint id PK
    }
    planner_preference {
        varchar user_id PK
    }
    portfolio_attachment {
        varchar id PK
    }
    record_link {
        varchar owner_id PK
        varchar source_kind PK
        varchar source_id PK
        varchar target_kind PK
        varchar target_id PK
    }
    refresh_token {
        varchar id PK
    }
    routine {
        varchar id PK
    }
    routine_log {
        varchar id PK
    }
    support_screenshot {
        varchar id PK
    }
    task {
        varchar id PK
    }
    task_assignee {
        varchar id PK
    }
    task_checklist_item {
        varchar id PK
    }
    user_role {
        varchar user_id PK
        varchar role PK
    }
    users {
        varchar id PK
    }
    chat_room ||--o{ chat_member : fk_chat_member_room
    chat_user ||--o{ chat_member : fk_chat_member_user
    chat_member ||--o{ chat_mention : fk_chat_mention_member
    chat_message ||--o{ chat_mention : fk_chat_mention_message
    chat_member ||--o{ chat_message : fk_chat_message_member
    chat_message ||--o{ chat_message_tag : fk_chat_message_tag_message
    chat_tag ||--o{ chat_message_tag : fk_chat_message_tag_tag
    chat_room ||--o{ chat_outbox : fk_chat_outbox_room
    chat_user ||--o{ chat_room : fk_chat_room_owner
    chat_message ||--o| chat_search_document : chat_search_document_ibfk_1
    chat_search_document ||--o{ chat_search_gram : chat_search_gram_ibfk_1
    users ||--o{ refresh_token : fk_refresh_token_user
    users ||--o{ routine : fk_routine_user
    routine ||--o{ routine_log : fk_routine_log_routine
    users ||--o{ task : fk_task_user
```

## 논리 관계와 JSON 기록

- `feature_record`의 PK는 `(owner_id, kind, record_id)`이며 `version`으로 충돌을 검사합니다. `payload`는 LONGTEXT이지만 서비스에서 JSON·종류·허용 필드·크기를 검증합니다. DB JSON 타입이나 FK가 자동으로 내용의 무결성을 보장하는 구조가 아닙니다.
- 신규 일정·다이어리·메모·업무·WBS·위키·경력·커뮤니티 등의 계약은 [최신 API 상세 명세](../api/frontend-backend-2026-10-10/specification.md)와 `FeatureType`을 따릅니다. 별도의 동명 물리 테이블이 있다고 가정하지 않습니다.
- `feature_member`의 공간과 `feature_record` 부모, 파일의 그룹, WBS·위키 부모와 공유는 서비스에서 같은 소유자·공간·활성 상태를 확인합니다.
- `users`와 `chat_user`는 인증 어댑터로 연결됩니다. Core 계정 ID의 UUID·ULID 호환과 채팅 V4의 폭 확장을 반영하며, 모든 ID가 무조건 26자리라고 가정하지 않습니다.
- `task.event_id` 문자열과 `events.id` BIGINT의 차이는 남아 있습니다. 연결 FK를 새로 그리거나 데이터를 강제 변환하지 않습니다.
- 구형 `events/routine/planner_item`과 신규 `SCHEDULE/ROUTINE_RECORD`를 동시에 쓰면 중복될 수 있습니다. 새 화면 연결은 사용할 계약을 먼저 선택합니다.
- `kind`=`CAREER_HISTORY`는 경력 프로젝트를 고치거나 지우기 전 내용입니다(2026-12-14, 스키마 변경 없음). `record_id`는 `경력ID@버전(10자리)`, `payload`는 `careerId`·`action`(updated·deleted)·`sourceVersion`·`snapshot`이며 시각은 행의 `created_at`입니다. 경력마다 최근 20건만 남기고, 서버의 수정·삭제 처리만 만듭니다. 본인이 지울 수 있고, 내 자료 내보내기에는 들어가며 수동 백업에는 들어가지 않습니다. 문서 버전(`DOC_VERSION`)에 복사된 내용은 이력 지우기로 없어지지 않습니다.
- `kind`=`PORTFOLIO_BUNDLE`은 목적별 포트폴리오 묶음입니다(2026-12-14, 스키마 변경 없음). `payload`는 `title`·`purpose`·`itemIds`이며 `itemIds`의 배열 순서가 보이는 순서입니다. 저장할 때 내 `PORTFOLIO` 항목 ID만 남기고(1~50개), 계정당 20개까지입니다. 20개 상한은 세고 나서 넣는 방식이라 동시 생성이면 넘을 수 있습니다. 항목을 지워도 묶음은 고치지 않고 다음 저장 때 빠집니다. 내 자료 내보내기는 모든 종류를 돌아 함께 나가고, 수동 백업에는 들어가지 않습니다.
- `kind`=`TEAM_RESULT`는 캘린더 그룹의 팀 결과물입니다(2026-12-23, PR-26 ③, 스키마 변경 없음). `owner_id`가 사용자가 아니라 그룹 ID이고 `record_id`는 ULID입니다. `payload`는 `title`·`kind`·`body`·`stack`·`problem`·`process`·`outcome`·`links`이며 그룹당 20개까지입니다. 그룹을 지우면 함께 지웁니다. 개인 포트폴리오로 가져온 `PORTFOLIO` 행의 `payload`에는 서버만 쓰는 `teamResultId`·`teamGroupId`가 더 있습니다.
- `kind`=`TEAM_RESULT_APPROVAL`은 팀 결과물의 공개 승인입니다. `owner_id`는 `__system__`, `record_id`는 팀 결과물 ID이고 `payload`는 `groupId`·`approvedBy`·`approvedAt`입니다. 행이 있으면 승인이며, 결과물이나 그룹을 지워도 남기고 승인 취소 때만 지웁니다. 공개 링크는 `teamResultId`가 있는 항목을 이 행이 있을 때만 보여 줍니다. 계정 삭제(상태 변경)와 수동 백업은 두 종류를 다루지 않습니다.
- 업무일지 계열은 모두 소유자 본인의 행입니다(2026-12-23, 종류 추가에는 스키마 변경 없음). `WORK_LOG`는 하루 한 행이고 `record_id`가 날짜, `payload`는 작업·상태·프로젝트별 공수·기능별 공수·출퇴근 시각입니다. `WORK_LOG_HISTORY`는 덮어쓰기 전 내용으로 `record_id`가 `날짜@버전(10자리)`이며 날짜마다 최근 20개만 남기고, 업무일지를 지우면 함께 지웁니다. `WORK_WEEK`는 월요일 날짜가 `record_id`인 주 계획, `WORK_TEMPLATE`은 보고 양식(`record_id`가 `weekly`면 주간, `daily`면 일일), `WORK_RATE`는 프로젝트별 단가와 금액 표시 여부(기본 꺼짐), `WORK_CLASSIFY`는 실적 분류(`categories`)와 결함 유형(`defects`)입니다. `WORK_LABOR`(2026-12-29)는 달마다 한 행인 공수 계산표이고 `record_id`가 그 달 1일, `payload`는 항목(최대 100개)과 확정 시각(`confirmedAt`, 서버가 정함)입니다. 확정한 달은 서버가 항목 저장을 409로 거절합니다. `WORK_HANDOVER`(2026-12-29)는 인수인계 문서이고 계정마다 100건까지이며, 저장한 순간의 프로젝트별 MD와 작업 제목을 담아 나중에 업무일지를 고쳐도 바뀌지 않습니다. 이용자가 적은 인수자 이름과 다른 사람의 연락처가 들어갈 수 있습니다. `payload`는 1 MiB까지 받습니다(기본은 128 KiB). 비밀번호로 보이는 줄은 화면이 저장 전에 경고하지만 사용자가 그대로 저장할 수 있으므로 본문에 비밀번호가 있을 수 있습니다. 수동 백업에는 들어가지 않습니다.
- `WORK_IMPORT_UNDO`(2027-01-02, 스키마 변경 없음)는 마지막 업무일지 가져오기 한 번의 되돌리기 자료이고 `record_id`가 날짜입니다. `payload`는 `date`, 가져온 직후의 `importedVersion`·`importedUpdatedAt`, 가져오기 전 내용 `before`(새로 생긴 날은 없음)이며 행 하나의 한도는 128 KiB + 1 KiB, 계정당 최대 800행입니다. 다음 가져오기, 되돌리기, 그 날 업무일지 삭제, 계정 삭제 때 지워지고 기간 만료는 없습니다. 이전 내용 지우기는 이 행을 남기고, 자료 내려받기에는 담깁니다.
- `users.wd_req_utc`는 본인이 탈퇴를 신청한 UTC 시각입니다(V16). NULL이면 신청하지 않은 계정입니다. 신청 뒤 30일이 지나면 서버가 로그인과 토큰 갱신, 공개 링크를 막습니다. 그 뒤 날마다 도는 작업이 자료를 지우고 `purged_utc`를 남깁니다(V20). 이때 행은 두되 이메일·닉네임·비밀번호 값·동의 기록을 비웁니다. 관리자가 삭제한 계정도 30일 뒤 같은 방식으로 지웁니다.
- `kind`=`TICKET_TRIAGE`는 운영자만 보는 문의의 심각도·묶기·처리 번호입니다(2027-01-02, DEC-281, 스키마 변경 없음). `owner_id`는 `__system__`, `record_id`는 문의 ID이고 `payload`는 `severity`·`duplicateOf`(대표 문의 ID)·`ref`입니다. 사용자의 문의 응답과 내 자료 내보내기에는 나가지 않고, 문의한 계정의 자료를 지울 때 함께 지웁니다. 문의의 단계(`stage`)와 답한 시각(`answeredAt`)은 `TICKET` 행에 있습니다.
- `kind`=`MODERATION`의 글·댓글 신고에는 접수한 때의 `reportedTitle`·`reportedBody`와 글쓴이 번호 `reportedAuthorId`가 더 있습니다(2027-01-02, DEC-455). 처리를 마치거나 글쓴이의 계정 자료를 지울 때 비우고, 내 자료 내보내기에는 나가지 않습니다.

## 테이블 목록

| 테이블 | 역할 |
| --- | --- |
| [account_recovery](#account-recovery) | 비밀번호 재설정 코드와 임시 비밀번호의 해시 |
| [admin_recovery_code](#admin-recovery-code) | 2단계 인증의 복구 코드 해시 |
| [admin_totp](#admin-totp) | 2단계 인증 앱의 암호화한 비밀 값 |
| [challenge_checkin](#challenge-checkin) | 커뮤니티 챌린지의 날짜별 직접 인증과 실제 기록 인증 |
| [chat_member](#chat-member) | 대화방 참여·탈퇴와 읽음 위치 |
| [chat_mention](#chat-mention) | 메시지의 사용자 멘션과 읽음 상태 |
| [chat_message](#chat-message) | 영속 메시지와 재전송 중복 방지 |
| [chat_message_tag](#chat-message-tag) | 메시지와 태그의 연결 |
| [chat_outbox](#chat-outbox) | 커밋 후 실시간 이벤트 재전파 작업 |
| [chat_room](#chat-room) | DM·그룹 대화방과 방별 순번 |
| [chat_search_document](#chat-search-document) | 메시지 검색용 정규화 문서 |
| [chat_search_gram](#chat-search-gram) | 부분 검색용 검색 조각 색인 |
| [chat_tag](#chat-tag) | 채팅 해시태그 사전 |
| [chat_user](#chat-user) | 통합 계정과 연결되는 채팅 사용자 표시 정보 |
| [community_sanction](#community-sanction) | 커뮤니티 이용 제재(경고·정지)와 해제 |
| [events](#events) | 구형 일정과 물리화한 반복 회차 |
| [feature_block](#feature-block) | 사용자별 차단 관계 |
| [feature_file](#feature-file) | 첨부 파일의 실제 바이트·소유권·보관 기한 |
| [feature_friend](#feature-friend) | 친구 요청과 정규화한 사용자 쌍 |
| [feature_member](#feature-member) | 공유 그룹·커뮤니티 참여자와 권한·상태 |
| [feature_record](#feature-record) | 허용된 종류별 개인·공용 기능 JSON 기록 |
| [flyway_chat_history](#flyway-chat-history) | 채팅 전용 마이그레이션 이력 |
| [flyway_schema_history](#flyway-schema-history) | Core·workspace 마이그레이션 이력 |
| [idempotency_key](#idempotency-key) | 계정별 생성 요청 멱등 키와 처음 만든 기록 ID(7일 보관) |
| [login_session](#login-session) | 로그인 목록에 보일 로그인 하나의 정보 |
| [login_throttle](#login-throttle) | 로그인 시도 제한과 잠금 상태 |
| [mentor_application](#mentor-application) | 선배 인증 신청과 심사 결과 |
| [mentor_evidence](#mentor-evidence) | 선배 인증 증빙 파일. 심사·취소·30일 경과 때 지움 |
| [mentor_helpful](#mentor-helpful) | 팁·답변의 도움됐어요 |
| [mentor_post](#mentor-post) | 선배 팁과 질문 글 |
| [mentor_profile](#mentor-profile) | 선배 본인 프로필 |
| [mentor_reply](#mentor-reply) | 선배 글의 답변·댓글 |
| [mentor_report](#mentor-report) | 선배 글·답글·프로필 신고와 처리 |
| [mentor_rules_agreement](#mentor-rules-agreement) | 선배 글쓰기 규칙 동의 |
| [planner_item](#planner-item) | 사용자 소유의 구형 수동 플래너 항목 |
| [planner_preference](#planner-preference) | 사용자별 기본 플래너 보기 |
| [portfolio_attachment](#portfolio-attachment) | 포트폴리오 항목에 붙인 PDF·이미지 본문과 공개 링크 포함 여부(항목 ID에 FK 없음) |
| [record_link](#record-link) | 할 일·일정·실제 기록 사이의 계정별 연결 |
| [refresh_token](#refresh-token) | 해시된 갱신 토큰과 폐기·만료 이력 |
| [routine](#routine) | 구형 루틴 정의 |
| [routine_log](#routine-log) | 루틴의 날짜별 수행 상태 |
| [support_screenshot](#support-screenshot) | 버그 제보의 스크린샷 |
| [task](#task) | 구형 할 일과 분류 스냅샷 |
| [task_assignee](#task-assignee) | 할 일별 담당자 후보 |
| [task_checklist_item](#task-checklist-item) | 할 일 체크리스트와 담당자·낙관적 버전 |
| [user_role](#user-role) | 계정별 역할(한 계정 여러 역할, S1) |
| [users](#users) | 통합 사용자 계정과 인증 무효화 버전 |

## 테이블 정의

NULL 허용은 DB 정의이며 API의 필수 입력과 다를 수 있습니다. 기본값 NULL과 값 없음의 차이는 `SHOW CREATE TABLE` 및 실제 마이그레이션으로 최종 확인합니다. 시각의 문자열 저장과 구형 축약 필드는 현재 구조를 그대로 기록한 것이며 신규 표준을 뜻하지 않습니다.

<a id="account-recovery"></a>
### `account_recovery`

비밀번호를 잊은 계정을 되찾는 값과 시각(V26, DEC-344·346·347). 계정마다 한 행이고 원문은 저장하지 않습니다. 쓰거나 지우면 해시 칸만 비우고 행은 남깁니다. 시각은 UTC입니다. 백업을 복원하면 `code_hash`와 `temp_hash`를 비웁니다.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_unicode_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `user_id` | varchar(36) | NO | NULL | PRI | 계정 ID(`users.id`, FK 없음) |
| `code_hash` | char(64) | YES | NULL | 없음 | 재설정 코드의 SHA-256. 받지 않았거나 쓴 뒤에는 NULL |
| `code_changed_utc` | datetime(6) | YES | NULL | 없음 | 재설정 코드를 받거나 지운 시각 |
| `temp_hash` | char(64) | YES | NULL | 없음 | 임시 비밀번호의 SHA-256. 없거나 쓴 뒤에는 NULL |
| `temp_expires_utc` | datetime(6) | YES | NULL | 없음 | 임시 비밀번호가 끝나는 시각 |
| `temp_issued_utc` | datetime(6) | YES | NULL | 없음 | 임시 비밀번호를 마지막으로 발급한 시각. 쓴 뒤에도 남음 |
| `two_factor_reset_utc` | datetime(6) | YES | NULL | 없음 | 2단계 인증을 마지막으로 초기화한 시각 |

인덱스와 제약은 다음과 같습니다.

- `PRIMARY`. 고유 인덱스 `(user_id)`.

<a id="admin-recovery-code"></a>
### `admin_recovery_code`

관리자와 일반 사용자의 복구 코드(DEC-156·270). 코드 원문은 저장하지 않고 SHA-256 해시만 두며, 한 번 쓴 행은 지웁니다.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_0900_ai_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `user_id` | varchar(36) | NO | NULL | PRI | 계정 ID(`users.id`, FK 없음) |
| `code_hash` | char(64) | NO | NULL | PRI | 복구 코드의 SHA-256 해시 |

인덱스와 제약은 다음과 같습니다.

- `PRIMARY`. 고유 인덱스 `(user_id, code_hash)`.

<a id="admin-totp"></a>
### `admin_totp`

관리자와 일반 사용자의 인증 앱 비밀 값(DEC-156·270). 이름은 관리자만 쓰던 때의 것입니다. 비밀 값은 `ADMIN_2FA_KEY`로 AES-256-GCM 암호화해 둡니다.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_0900_ai_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `user_id` | varchar(36) | NO | NULL | PRI | 계정 ID(`users.id`, FK 없음) |
| `secret_enc` | varbinary(255) | YES | NULL | 없음 | 등록한 비밀 값의 암호문. 있으면 등록한 계정 |
| `pending_enc` | varbinary(255) | YES | NULL | 없음 | 새 앱의 코드를 확인하기 전 비밀 값의 암호문 |
| `last_step` | bigint | NO | 0 | 없음 | 마지막으로 통한 30초 칸. 이보다 큰 칸의 코드만 받음 |
| `registered_at` | datetime(6) | YES | NULL | 없음 | 등록을 마친 UTC 시각 |

인덱스와 제약은 다음과 같습니다.

- `PRIMARY`. 고유 인덱스 `(user_id)`.

<a id="challenge-checkin"></a>
### `challenge_checkin`

커뮤니티 챌린지의 날짜별 직접 인증과 실제 기록 인증.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_0900_ai_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `challenge_id` | varchar(100) | NO | NULL | PRI | 챌린지 식별자 |
| `user_id` | varchar(36) | NO | NULL | PRI | 사용자 식별자 |
| `check_date` | date | NO | NULL | PRI | 인증 날짜 |
| `method` | varchar(10) | NO | NULL | 없음 | 인증 방식(self 직접·record 실제 기록) |
| `session_id` | varchar(100) | YES | NULL | 없음 | 인증에 쓴 실제 기록 식별자 |
| `session_title` | varchar(200) | YES | NULL | 없음 | 인증에 쓴 실제 기록 제목 스냅샷 |
| `started_at` | datetime(6) | YES | NULL | 없음 | 실제 기록 서버 시작 시각 |
| `ended_at` | datetime(6) | YES | NULL | 없음 | 실제 기록 서버 종료 시각 |
| `minutes` | int | YES | NULL | 없음 | 실제 기록 분 |
| `created_at` | datetime(6) | NO | NULL | 없음 | 생성 시각. 실제 저장 타입·API 시간대 규칙 확인 |

인덱스와 제약은 다음과 같습니다.

- `PRIMARY`. 고유 인덱스 `(challenge_id, user_id, check_date)`.
- `uk_challenge_checkin_session`. 고유 인덱스 `(challenge_id, user_id, session_id)`.

<a id="chat-member"></a>
### `chat_member`

대화방 참여·탈퇴와 읽음 위치.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_unicode_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `room_id` | char(26) | NO | NULL | PRI | 대화방 식별자 |
| `user_id` | varchar(36) | NO | NULL | PRI | 사용자 식별자 |
| `last_read_sequence` | bigint | NO | 0 | 없음 | 사용자가 읽은 마지막 방 순번 |
| `joined_at` | datetime(6) | NO | CURRENT_TIMESTAMP(6) | DEFAULT_GENERATED | 입장 시각 |
| `left_at` | datetime(6) | YES | NULL | 없음 | 탈퇴 시각 |

인덱스와 제약은 다음과 같습니다.

- `ix_chat_member_user`. 일반 인덱스 `(user_id, left_at, room_id)`.
- `PRIMARY`. 고유 인덱스 `(room_id, user_id)`.
- `fk_chat_member_room`. `(room_id)` → `chat_room(id)`. DELETE `NO ACTION`, UPDATE `NO ACTION`.
- `fk_chat_member_user`. `(user_id)` → `chat_user(user_id)`. DELETE `NO ACTION`, UPDATE `NO ACTION`.
- `ck_chat_member_read`. CHECK `(`last_read_sequence` >= 0)`.

<a id="chat-mention"></a>
### `chat_mention`

메시지의 사용자 멘션과 읽음 상태.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_unicode_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `room_id` | char(26) | NO | NULL | MUL | 대화방 식별자 |
| `message_id` | char(26) | NO | NULL | PRI | 메시지 식별자 |
| `user_id` | varchar(36) | NO | NULL | PRI | 사용자 식별자 |
| `read_at` | datetime(6) | YES | NULL | 없음 | 멘션 읽음 시각 |
| `created_at` | datetime(6) | NO | CURRENT_TIMESTAMP(6) | DEFAULT_GENERATED | 생성 시각. 실제 저장 타입·API 시간대 규칙 확인 |

인덱스와 제약은 다음과 같습니다.

- `ix_chat_mention_inbox`. 일반 인덱스 `(user_id, read_at, message_id)`.
- `ix_chat_mention_member`. 일반 인덱스 `(room_id, user_id)`.
- `ix_chat_mention_message`. 일반 인덱스 `(room_id, message_id)`.
- `PRIMARY`. 고유 인덱스 `(message_id, user_id)`.
- `fk_chat_mention_member`. `(room_id, user_id)` → `chat_member(room_id, user_id)`. DELETE `NO ACTION`, UPDATE `NO ACTION`.
- `fk_chat_mention_message`. `(room_id, message_id)` → `chat_message(room_id, id)`. DELETE `NO ACTION`, UPDATE `NO ACTION`.

<a id="chat-message"></a>
### `chat_message`

영속 메시지와 재전송 중복 방지.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_unicode_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `id` | char(26) | NO | NULL | PRI | 행 식별자 |
| `room_id` | char(26) | NO | NULL | MUL | 대화방 식별자 |
| `sequence_no` | bigint | NO | NULL | 없음 | 방 안의 메시지 순번 |
| `sender_id` | varchar(36) | NO | NULL | 없음 | 보낸 사용자 식별자 |
| `client_message_id` | char(36) | NO | NULL | 없음 | 클라이언트 재전송 멱등 식별자 |
| `body` | varchar(4000) | NO | NULL | 없음 | 본문 |
| `created_at` | datetime(6) | NO | CURRENT_TIMESTAMP(6) | DEFAULT_GENERATED | 생성 시각. 실제 저장 타입·API 시간대 규칙 확인 |

인덱스와 제약은 다음과 같습니다.

- `PRIMARY`. 고유 인덱스 `(id)`.
- `uk_chat_message_retry`. 고유 인덱스 `(room_id, sender_id, client_message_id)`.
- `uk_chat_message_room_id`. 고유 인덱스 `(room_id, id)`.
- `uk_chat_message_sequence`. 고유 인덱스 `(room_id, sequence_no)`.
- `fk_chat_message_member`. `(room_id, sender_id)` → `chat_member(room_id, user_id)`. DELETE `NO ACTION`, UPDATE `NO ACTION`.
- `ck_chat_message_body`. CHECK `(char_length(trim(`body`)) between 1 and 4000)`.
- `ck_chat_message_sequence`. CHECK `(`sequence_no` > 0)`.

<a id="chat-message-tag"></a>
### `chat_message_tag`

메시지와 태그의 연결.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_unicode_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `message_id` | char(26) | NO | NULL | PRI | 메시지 식별자 |
| `tag_id` | bigint | NO | NULL | PRI | 태그 식별자 |

인덱스와 제약은 다음과 같습니다.

- `ix_chat_message_tag_filter`. 일반 인덱스 `(tag_id, message_id)`.
- `PRIMARY`. 고유 인덱스 `(message_id, tag_id)`.
- `fk_chat_message_tag_message`. `(message_id)` → `chat_message(id)`. DELETE `NO ACTION`, UPDATE `NO ACTION`.
- `fk_chat_message_tag_tag`. `(tag_id)` → `chat_tag(id)`. DELETE `NO ACTION`, UPDATE `NO ACTION`.

<a id="chat-outbox"></a>
### `chat_outbox`

커밋 후 실시간 이벤트 재전파 작업.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_unicode_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `id` | bigint | NO | NULL | PRI auto_increment | 행 식별자 |
| `room_id` | char(26) | NO | NULL | MUL | 대화방 식별자 |
| `event_type` | varchar(16) | NO | NULL | 없음 | 전파 이벤트 종류 |
| `attempts` | int | NO | 0 | 없음 | 전파 시도 횟수 |
| `available_at` | datetime(6) | NO | CURRENT_TIMESTAMP(6) | DEFAULT_GENERATED | 다음 실행 가능 시각 |
| `published_at` | datetime(6) | YES | NULL | MUL | 전파 완료 시각 |
| `created_at` | datetime(6) | NO | CURRENT_TIMESTAMP(6) | DEFAULT_GENERATED | 생성 시각. 실제 저장 타입·API 시간대 규칙 확인 |

인덱스와 제약은 다음과 같습니다.

- `ix_chat_outbox_pending`. 일반 인덱스 `(published_at, available_at, id)`.
- `ix_chat_outbox_room`. 일반 인덱스 `(room_id)`.
- `PRIMARY`. 고유 인덱스 `(id)`.
- `fk_chat_outbox_room`. `(room_id)` → `chat_room(id)`. DELETE `NO ACTION`, UPDATE `NO ACTION`.
- `ck_chat_outbox_attempts`. CHECK `(`attempts` >= 0)`.

<a id="chat-room"></a>
### `chat_room`

DM·그룹 대화방과 방별 순번.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_unicode_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `id` | char(26) | NO | NULL | PRI | 행 식별자 |
| `kind` | varchar(8) | NO | NULL | 없음 | 기능 기록 또는 방 종류 |
| `name` | varchar(80) | YES | NULL | 없음 | 표시 이름 |
| `owner_id` | varchar(36) | NO | NULL | MUL | 소유자 식별자 |
| `direct_key` | varchar(73) | YES | NULL | UNI | DM 사용자 쌍의 중복 방지 키 |
| `last_sequence` | bigint | NO | 0 | 없음 | 방의 마지막 메시지 순번 |
| `created_at` | datetime(6) | NO | CURRENT_TIMESTAMP(6) | DEFAULT_GENERATED | 생성 시각. 실제 저장 타입·API 시간대 규칙 확인 |
| `updated_at` | datetime(6) | NO | CURRENT_TIMESTAMP(6) | DEFAULT_GENERATED | 수정 시각. 실제 저장 타입·API 시간대 규칙 확인 |
| `community_id` | char(26) | YES | NULL | UNI | 커뮤니티 채팅방의 커뮤니티 식별자. 그룹 방만 가능 |

인덱스와 제약은 다음과 같습니다.

- `ix_chat_room_owner`. 일반 인덱스 `(owner_id)`.
- `PRIMARY`. 고유 인덱스 `(id)`.
- `uk_chat_direct`. 고유 인덱스 `(direct_key)`.
- `uk_chat_room_community`. 고유 인덱스 `(community_id)`.
- `fk_chat_room_owner`. `(owner_id)` → `chat_user(user_id)`. DELETE `NO ACTION`, UPDATE `NO ACTION`.
- `ck_chat_room_community`. CHECK `((`community_id` is null) or (`kind` = _utf8mb4\'GROUP\'))`.
- `ck_chat_room_kind`. CHECK `(((`kind` = _utf8mb4\'DM\') and (`direct_key` is not null)) or ((`kind` = _utf8mb4\'GROUP\') and (`direct_key` is null) and (`name` is not null)))`.
- `ck_chat_room_sequence`. CHECK `(`last_sequence` >= 0)`.

<a id="chat-search-document"></a>
### `chat_search_document`

메시지 검색용 정규화 문서.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_0900_ai_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `message_id` | char(26) | NO | NULL | PRI | 메시지 식별자 |
| `normalized_body` | mediumtext | NO | NULL | 없음 | 검색용 정규화 본문 |

인덱스와 제약은 다음과 같습니다.

- `PRIMARY`. 고유 인덱스 `(message_id)`.
- `chat_search_document_ibfk_1`. `(message_id)` → `chat_message(id)`. DELETE `CASCADE`, UPDATE `NO ACTION`.

<a id="chat-search-gram"></a>
### `chat_search_gram`

부분 검색용 검색 조각 색인.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_0900_ai_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `gram` | varchar(3) | NO | NULL | PRI | 부분 검색용 조각 |
| `message_id` | char(26) | NO | NULL | PRI | 메시지 식별자 |

인덱스와 제약은 다음과 같습니다.

- `idx_chat_search_message`. 일반 인덱스 `(message_id)`.
- `PRIMARY`. 고유 인덱스 `(gram, message_id)`.
- `chat_search_gram_ibfk_1`. `(message_id)` → `chat_search_document(message_id)`. DELETE `CASCADE`, UPDATE `NO ACTION`.

<a id="chat-tag"></a>
### `chat_tag`

채팅 해시태그 사전.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_unicode_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `id` | bigint | NO | NULL | PRI auto_increment | 행 식별자 |
| `name` | varchar(32) | NO | NULL | UNI | 표시 이름 |

인덱스와 제약은 다음과 같습니다.

- `PRIMARY`. 고유 인덱스 `(id)`.
- `uk_chat_tag_name`. 고유 인덱스 `(name)`.
- `ck_chat_tag_name`. CHECK `(char_length(`name`) between 1 and 32)`.

<a id="chat-user"></a>
### `chat_user`

통합 계정과 연결되는 채팅 사용자 표시 정보.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_unicode_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `user_id` | varchar(36) | NO | NULL | PRI | 사용자 식별자 |
| `nickname` | varchar(80) | NO | NULL | 없음 | 채팅 표시 닉네임 |
| `updated_at` | datetime(6) | NO | CURRENT_TIMESTAMP(6) | DEFAULT_GENERATED | 수정 시각. 실제 저장 타입·API 시간대 규칙 확인 |

인덱스와 제약은 다음과 같습니다.

- `PRIMARY`. 고유 인덱스 `(user_id)`.

<a id="community-sanction"></a>
### `community_sanction`

커뮤니티·선배·커뮤니티 채팅의 글쓰기 제재(V25, DEC-278). 계정 정지와 따로입니다. 시각은 UTC이고, 계정 자료를 지울 때 함께 지웁니다. 적용 중인 정지나 영구 정지는 계정마다 하나이며 서비스가 계정 행을 잠가 지킵니다.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_0900_ai_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `id` | varchar(26) | NO | NULL | PRI | 제재 ID |
| `user_id` | varchar(36) | NO | NULL | MUL | 제재받은 계정 ID(`users.id`, FK 없음) |
| `kind` | varchar(10) | NO | NULL | 없음 | `WARN`(경고)·`SUSPEND`(1·7·30일)·`BAN`(영구) |
| `reason` | varchar(200) | NO | NULL | 없음 | 본인에게 보이는 사유 |
| `starts_at` | datetime(6) | NO | NULL | 없음 | 시작 시각 |
| `ends_at` | datetime(6) | YES | NULL | 없음 | 기간 정지가 끝나는 시각. 경고와 영구 정지는 NULL |
| `created_by` | varchar(36) | NO | NULL | 없음 | 제재한 관리자 ID |
| `lifted_at` | datetime(6) | YES | NULL | 없음 | 해제한 시각 |
| `lifted_by` | varchar(36) | YES | NULL | 없음 | 해제한 관리자 ID |
| `lift_reason` | varchar(200) | YES | NULL | 없음 | 해제 사유. 본인의 내려받기에 나감 |

인덱스와 제약은 다음과 같습니다.

- `ix_community_sanction_user`. 일반 인덱스 `(user_id, lifted_at)`.
- `PRIMARY`. 고유 인덱스 `(id)`.

<a id="events"></a>
### `events`

구형 일정과 물리화한 반복 회차.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_unicode_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `id` | bigint | NO | NULL | PRI auto_increment | 행 식별자 |
| `user_id` | varchar(36) | NO | NULL | MUL | 사용자 식별자 |
| `title` | varchar(255) | NO | NULL | 없음 | 제목 |
| `category` | varchar(255) | YES | NULL | 없음 | 분류 표시값 |
| `date` | date | NO | NULL | 없음 | 업무 기준 날짜 |
| `start_time` | time | YES | NULL | 없음 | 현지 시작 시각 |
| `end_time` | time | YES | NULL | 없음 | 현지 종료 시각 |
| `location` | varchar(255) | YES | NULL | 없음 | 장소 |
| `visibility` | varchar(20) | YES | NULL | 없음 | 공개 범위 |
| `note` | varchar(1000) | YES | NULL | 없음 | 비고·설명 |
| `series_id` | bigint | YES | NULL | MUL | 구형 반복 시리즈 식별자 |
| `created_at` | datetime(6) | NO | NULL | 없음 | 생성 시각. 실제 저장 타입·API 시간대 규칙 확인 |
| `updated_at` | datetime(6) | NO | NULL | 없음 | 수정 시각. 실제 저장 타입·API 시간대 규칙 확인 |

인덱스와 제약은 다음과 같습니다.

- `ix_events_series_date`. 일반 인덱스 `(series_id, date)`.
- `ix_events_user_date`. 일반 인덱스 `(user_id, date)`.
- `PRIMARY`. 고유 인덱스 `(id)`.

<a id="feature-block"></a>
### `feature_block`

사용자별 차단 관계.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_0900_ai_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `user_id` | varchar(36) | NO | NULL | PRI | 사용자 식별자 |
| `target_id` | varchar(36) | NO | NULL | PRI | 차단 대상 사용자 식별자 |

인덱스와 제약은 다음과 같습니다.

- `PRIMARY`. 고유 인덱스 `(user_id, target_id)`.

<a id="feature-file"></a>
### `feature_file`

첨부 파일의 실제 바이트·소유권·보관 기한.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_0900_ai_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `id` | varchar(26) | NO | NULL | PRI | 행 식별자 |
| `owner_id` | varchar(36) | NO | NULL | MUL | 소유자 식별자 |
| `group_id` | varchar(26) | YES | NULL | MUL | 공유 그룹 식별자 |
| `name` | varchar(200) | NO | NULL | 없음 | 표시 이름 |
| `size_bytes` | int | NO | NULL | 없음 | 파일 바이트 크기 |
| `content` | mediumblob | NO | NULL | 없음 | 첨부 파일 바이트 |
| `expires_at` | varchar(40) | YES | NULL | 없음 | 보관 만료 시각 |
| `created_at` | varchar(40) | NO | NULL | 없음 | 생성 시각. 실제 저장 타입·API 시간대 규칙 확인 |

인덱스와 제약은 다음과 같습니다.

- `ix_feature_file_group`. 일반 인덱스 `(group_id, created_at)`.
- `ix_feature_file_owner`. 일반 인덱스 `(owner_id, created_at)`.
- `PRIMARY`. 고유 인덱스 `(id)`.

<a id="feature-friend"></a>
### `feature_friend`

친구 요청과 정규화한 사용자 쌍.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_0900_ai_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `id` | varchar(26) | NO | NULL | PRI | 행 식별자 |
| `pair_key` | varchar(80) | NO | NULL | UNI | 중복 친구 쌍 방지 키 |
| `sender_id` | varchar(36) | NO | NULL | 없음 | 보낸 사용자 식별자 |
| `recipient_id` | varchar(36) | NO | NULL | 없음 | 받는 사용자 식별자 |
| `status` | varchar(20) | NO | NULL | 없음 | 처리·참여 상태 |
| `created_at` | varchar(40) | NO | NULL | 없음 | 생성 시각. 실제 저장 타입·API 시간대 규칙 확인 |

인덱스와 제약은 다음과 같습니다.

- `pair_key`. 고유 인덱스 `(pair_key)`.
- `PRIMARY`. 고유 인덱스 `(id)`.

<a id="feature-member"></a>
### `feature_member`

공유 그룹·커뮤니티 참여자와 권한·상태.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_0900_ai_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `space_type` | varchar(20) | NO | NULL | PRI | 그룹·커뮤니티 구분 |
| `space_id` | varchar(100) | NO | NULL | PRI | 참여 공간 식별자 |
| `user_id` | varchar(36) | NO | NULL | PRI | 사용자 식별자 |
| `role` | varchar(20) | NO | NULL | 없음 | 권한 또는 참여 역할 |
| `status` | varchar(20) | NO | NULL | 없음 | 처리·참여 상태 |
| `message` | varchar(2000) | NO |  | 없음 | 참여 요청 메시지 |
| `updated_at` | varchar(40) | NO | NULL | 없음 | 수정 시각. 실제 저장 타입·API 시간대 규칙 확인 |
| `share_level` | varchar(10) | NO | none | 없음 | 그룹에 내 일정을 보이는 범위(none·busy·title·detail) |

인덱스와 제약은 다음과 같습니다.

- `ix_feature_member_user`. 일반 인덱스 `(user_id, status)`.
- `PRIMARY`. 고유 인덱스 `(space_type, space_id, user_id)`.

<a id="feature-record"></a>
### `feature_record`

허용된 종류별 개인·공용 기능 JSON 기록.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_0900_ai_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `owner_id` | varchar(36) | NO | NULL | PRI | 소유자 식별자 |
| `kind` | varchar(40) | NO | NULL | PRI | 기능 기록 또는 방 종류 |
| `record_id` | varchar(100) | NO | NULL | PRI | 기능 종류 안의 기록 식별자 |
| `payload` | longtext | NO | NULL | 없음 | FeatureType 허용 필드를 검증한 JSON 본문 |
| `version` | bigint | NO | 1 | 없음 | 수정 충돌 검사 버전 |
| `created_at` | varchar(40) | NO | NULL | 없음 | 생성 시각. 실제 저장 타입·API 시간대 규칙 확인 |
| `updated_at` | varchar(40) | NO | NULL | 없음 | 수정 시각. 실제 저장 타입·API 시간대 규칙 확인 |

인덱스와 제약은 다음과 같습니다.

- `ix_feature_kind`. 일반 인덱스 `(kind, created_at)`.
- `ix_feature_owner_created`. 일반 인덱스 `(owner_id, kind, created_at, record_id)`.
- `PRIMARY`. 고유 인덱스 `(owner_id, kind, record_id)`.

<a id="flyway-chat-history"></a>
### `flyway_chat_history`

채팅 전용 마이그레이션 이력.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_0900_ai_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `installed_rank` | int | NO | NULL | PRI | Flyway 적용 순번 |
| `version` | varchar(50) | YES | NULL | 없음 | 수정 충돌 검사 버전 |
| `description` | varchar(200) | NO | NULL | 없음 | 마이그레이션 설명 |
| `type` | varchar(20) | NO | NULL | 없음 | 항목 종류 |
| `script` | varchar(1000) | NO | NULL | 없음 | 마이그레이션 스크립트 이름 |
| `checksum` | int | YES | NULL | 없음 | Flyway 체크섬 |
| `installed_by` | varchar(100) | NO | NULL | 없음 | 적용 DB 계정 |
| `installed_on` | timestamp | NO | CURRENT_TIMESTAMP | DEFAULT_GENERATED | 적용 시각 |
| `execution_time` | int | NO | NULL | 없음 | 적용 소요 밀리초 |
| `success` | tinyint(1) | NO | NULL | MUL | 적용 성공 여부 |

인덱스와 제약은 다음과 같습니다.

- `flyway_chat_history_s_idx`. 일반 인덱스 `(success)`.
- `PRIMARY`. 고유 인덱스 `(installed_rank)`.

<a id="flyway-schema-history"></a>
### `flyway_schema_history`

Core·workspace 마이그레이션 이력.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_0900_ai_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `installed_rank` | int | NO | NULL | PRI | Flyway 적용 순번 |
| `version` | varchar(50) | YES | NULL | 없음 | 수정 충돌 검사 버전 |
| `description` | varchar(200) | NO | NULL | 없음 | 마이그레이션 설명 |
| `type` | varchar(20) | NO | NULL | 없음 | 항목 종류 |
| `script` | varchar(1000) | NO | NULL | 없음 | 마이그레이션 스크립트 이름 |
| `checksum` | int | YES | NULL | 없음 | Flyway 체크섬 |
| `installed_by` | varchar(100) | NO | NULL | 없음 | 적용 DB 계정 |
| `installed_on` | timestamp | NO | CURRENT_TIMESTAMP | DEFAULT_GENERATED | 적용 시각 |
| `execution_time` | int | NO | NULL | 없음 | 적용 소요 밀리초 |
| `success` | tinyint(1) | NO | NULL | MUL | 적용 성공 여부 |

인덱스와 제약은 다음과 같습니다.

- `flyway_schema_history_s_idx`. 일반 인덱스 `(success)`.
- `PRIMARY`. 고유 인덱스 `(installed_rank)`.

<a id="idempotency-key"></a>
### `idempotency_key`

계정별 생성 요청 멱등 키와 처음 만든 기록 ID(7일 보관).

엔진 `InnoDB`, 비교 규칙 `utf8mb4_0900_ai_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `owner_id` | varchar(36) | NO | NULL | PRI | 소유자 식별자 |
| `idem_key` | varchar(100) | NO | NULL | PRI | 해당 도메인의 저장 필드. 아래 소스와 API 계약 참조 |
| `request_hash` | char(64) | NO | NULL | 없음 | 해당 도메인의 저장 필드. 아래 소스와 API 계약 참조 |
| `status_code` | int | NO | NULL | 없음 | 해당 도메인의 저장 필드. 아래 소스와 API 계약 참조 |
| `resource_id` | varchar(100) | NO | NULL | 없음 | 해당 도메인의 저장 필드. 아래 소스와 API 계약 참조 |
| `created_at` | datetime(6) | NO | NULL | MUL | 생성 시각. 실제 저장 타입·API 시간대 규칙 확인 |

인덱스와 제약은 다음과 같습니다.

- `ix_idempotency_key_created`. 일반 인덱스 `(created_at)`.
- `PRIMARY`. 고유 인덱스 `(owner_id, idem_key)`.

<a id="login-session"></a>
### `login_session`

로그인한 곳의 이름과 시각(V23, DEC-273). IP 주소와 User-Agent 원문은 저장하지 않습니다. 시각은 UTC입니다.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_unicode_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `user_id` | varchar(36) | NO | NULL | PRI | 계정 ID(`users.id`, FK 없음) |
| `family_id` | varchar(128) | NO | NULL | PRI | `refresh_token.device_id`와 같은 로그인 묶음 ID |
| `client` | varchar(20) | NO | NULL | 없음 | 브라우저나 앱의 종류(`CHROME`·`APP` 등) |
| `platform` | varchar(20) | NO | NULL | 없음 | 운영체제의 종류(`MACOS` 등) |
| `created_utc` | datetime(6) | YES | NULL | 없음 | 로그인 시각. 이 표가 생기기 전의 로그인은 NULL |
| `last_seen_utc` | datetime(6) | NO | NULL | 없음 | 마지막으로 토큰을 갱신한 시각 |

인덱스와 제약은 다음과 같습니다.

- `PRIMARY`. 고유 인덱스 `(user_id, family_id)`.

<a id="login-throttle"></a>
### `login_throttle`

로그인 시도 제한과 잠금 상태.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_unicode_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `id` | varchar(26) | NO | NULL | PRI | 행 식별자 |
| `key_type` | varchar(10) | NO | NULL | MUL | 제한 키의 종류. 로그인은 `EMAIL`·`IP`, 로그인한 뒤의 현재 비밀번호 확인(비밀번호 변경·탈퇴 신청·관리자의 인증 앱 바꾸기·복구 코드 재발급·계정 만들기·역할 바꾸기·관리자 계정 복구·2단계 인증 초기화)은 `PASSWORD`(키 값은 계정 ID)로 함께 센다. 로그인에 성공했던 브라우저는 `EMAIL` 대신 `DEVICE`(키 값은 서명한 기기 표시의 ID)로 센다(2026-12-23, DEC-161). 로그인할 때의 2단계 코드 확인은 `ADMIN_2FA`, 로그인한 뒤의 코드 확인(계정 설정과 관리자 화면)은 `CODE_CHECK`(둘 다 키 값은 계정 ID)로 센다(스키마 변경 없음). 일반 사용자의 인증 앱 등록·복구 코드 재발급·2단계 인증 끄기도 `PASSWORD`로 함께 센다. |
| `key_val` | varchar(255) | NO | NULL | 없음 | 로그인 제한 키 값 |
| `fail_cnt` | int | NO | 0 | 없음 | 실패 횟수 |
| `lock_utc` | datetime(6) | YES | NULL | 없음 | 잠금 종료 UTC 시각 |
| `last_fail_utc` | datetime(6) | YES | NULL | 없음 | 마지막 실패 UTC 시각 |
| `u_at` | datetime(6) | NO | NULL | 없음 | 수정 UTC 시각 |

인덱스와 제약은 다음과 같습니다.

- `PRIMARY`. 고유 인덱스 `(id)`.
- `uk_login_throttle_key`. 고유 인덱스 `(key_type, key_val)`.

<a id="mentor-application"></a>
### `mentor_application`

선배 인증 신청. 시각은 UTC입니다. 계정당 대기(`PENDING`) 신청은 하나이며 서비스가 계정 행을 잠가 지킵니다.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_0900_ai_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `id` | varchar(26) | NO | NULL | PRI | 신청 ID |
| `user_id` | varchar(36) | NO | NULL | MUL | 신청자 계정 ID(`users.id`, FK 없음) |
| `status` | varchar(10) | NO | NULL | MUL | `PENDING`·`APPROVED`·`REJECTED`·`CANCELLED`·`EXPIRED`·`REVOKED`. `EXPIRED`는 심사 없이 30일이 지난 신청 |
| `method` | varchar(10) | NO | NULL | 없음 | 인증 방법(`DOCUMENT`) |
| `company` | varchar(80) | NO | NULL | 없음 | 회사 이름 |
| `job_group` | varchar(10) | NO | NULL | 없음 | 직무 대분류 |
| `years_band` | varchar(10) | NO | NULL | 없음 | 연차 구간 |
| `reject_reason` | varchar(500) | YES | NULL | 없음 | 반려 사유 |
| `reviewer_id` | varchar(36) | YES | NULL | 없음 | 심사·해제한 관리자 ID |
| `created_at` | datetime(6) | NO | NULL | 없음 | 신청 시각 |
| `decided_at` | datetime(6) | YES | NULL | 없음 | 승인·반려 시각. 해제해도 바꾸지 않음 |
| `expires_at` | datetime(6) | YES | NULL | 없음 | 인증 만료 시각 |
| `revoked_at` | datetime(6) | YES | NULL | 없음 | 자격을 해제한 시각. `REVOKED` 행에만 있음 |
| `purged_at` | datetime(6) | YES | NULL | 없음 | 증빙을 지운 시각 |
| `version` | bigint | NO | 0 | 없음 | 수정 충돌 검사 버전 |

인덱스와 제약은 다음과 같습니다.

- `ix_mentor_application_status`. 일반 인덱스 `(status, created_at)`.
- `ix_mentor_application_user`. 일반 인덱스 `(user_id, status)`.
- `PRIMARY`. 고유 인덱스 `(id)`.

<a id="mentor-evidence"></a>
### `mentor_evidence`

선배 인증 증빙 파일. `feature_file`과 백업 내보내기에 넣지 않습니다.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_0900_ai_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `id` | varchar(26) | NO | NULL | PRI | 파일 ID |
| `application_id` | varchar(26) | NO | NULL | MUL | 신청 ID(`mentor_application.id`, FK 없음) |
| `name` | varchar(200) | NO | NULL | 없음 | 파일 이름 |
| `media_type` | varchar(20) | NO | NULL | 없음 | 파일 형식 |
| `size_bytes` | int | NO | NULL | 없음 | 파일 바이트 크기 |
| `content` | mediumblob | NO | NULL | 없음 | 파일 본문 |

인덱스와 제약은 다음과 같습니다.

- `ix_mentor_evidence_application`. 일반 인덱스 `(application_id)`.
- `PRIMARY`. 고유 인덱스 `(id)`.

<a id="mentor-helpful"></a>
### `mentor_helpful`

한 계정이 같은 대상에 한 번입니다.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_0900_ai_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `target_kind` | varchar(10) | NO | NULL | PRI | `TIP`·`ANSWER` |
| `target_id` | varchar(26) | NO | NULL | PRI | 글 또는 답글 ID |
| `user_id` | varchar(36) | NO | NULL | PRI | 누른 계정 ID(`users.id`, FK 없음) |

인덱스와 제약은 다음과 같습니다.

- `ix_mentor_helpful_user`. 일반 인덱스 `(user_id)`.
- `PRIMARY`. 고유 인덱스 `(target_kind, target_id, user_id)`.

<a id="mentor-post"></a>
### `mentor_post`

선배 팁(`TIP`)과 질문(`QUESTION`). 시각은 UTC입니다. 지운 글은 행을 남기고 제목·본문을 비웁니다.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_0900_ai_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `id` | varchar(26) | NO | NULL | PRI | 글 ID |
| `kind` | varchar(10) | NO | NULL | 없음 | `TIP`·`QUESTION` |
| `author_id` | varchar(36) | NO | NULL | MUL | 작성자 계정 ID(`users.id`, FK 없음) |
| `anonymous` | tinyint(1) | NO | 0 | 없음 | 익명 여부. 질문만 |
| `title` | varchar(100) | NO | NULL | 없음 | 제목 |
| `body` | varchar(5000) | NO | NULL | 없음 | 본문 |
| `topic` | varchar(20) | NO | NULL | 없음 | 주제 |
| `job_group` | varchar(10) | NO | NULL | 없음 | 직무 대분류 |
| `status` | varchar(10) | NO | NULL | MUL | `VISIBLE`·`HIDDEN`·`DELETED` |
| `accepted_reply_id` | varchar(26) | YES | NULL | 없음 | 채택한 답변 ID |
| `created_at` | datetime(6) | NO | NULL | 없음 | 작성 시각 |
| `edited_at` | datetime(6) | YES | NULL | 없음 | 마지막으로 고친 시각 |
| `version` | bigint | NO | 1 | 없음 | 낙관적 버전 |
| `hidden_at` | datetime(6) | YES | NULL | 없음 | 30일 가리기를 한 UTC 시각. 30일이 지나면 다시 보임(V24, DEC-277) |

인덱스와 제약은 다음과 같습니다.

- `ix_mentor_post_author`. 일반 인덱스 `(author_id, created_at)`.
- `ix_mentor_post_list`. 일반 인덱스 `(status, kind, created_at)`.
- `PRIMARY`. 고유 인덱스 `(id)`.

<a id="mentor-profile"></a>
### `mentor_profile`

선배 본인 프로필. 작성 중에는 선택 항목이 비어 있을 수 있습니다.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_0900_ai_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `user_id` | varchar(36) | NO | NULL | PRI | 계정 ID(`users.id`, FK 없음) |
| `employment` | varchar(10) | YES | NULL | 없음 | 재직 상태(재직 중·퇴사) |
| `job_sub` | varchar(40) | YES | NULL | 없음 | 직무 소분류 |
| `industry` | varchar(40) | YES | NULL | 없음 | 업종 |
| `company_size` | varchar(10) | YES | NULL | 없음 | 회사 규모 구간 |
| `intro` | varchar(1000) | YES | NULL | 없음 | 소개 |
| `topics` | varchar(200) | YES | NULL | 없음 | 답변 주제 |
| `show_company` | tinyint(1) | NO | 0 | 없음 | 회사 이름 공개 여부 |
| `show_employment` | tinyint(1) | NO | 0 | 없음 | 재직 상태 공개 여부 |
| `status` | varchar(10) | NO | DRAFT | 없음 | `DRAFT`·`PUBLIC`·`RESTING`·`HIDDEN` |
| `version` | bigint | NO | 0 | 없음 | 수정 충돌 검사 버전 |
| `updated_at` | datetime(6) | NO | NULL | 없음 | 마지막 저장 시각(UTC) |

인덱스와 제약은 다음과 같습니다.

- `PRIMARY`. 고유 인덱스 `(user_id)`.

<a id="mentor-reply"></a>
### `mentor_reply`

질문의 답변과 댓글. 시각은 UTC입니다.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_0900_ai_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `id` | varchar(26) | NO | NULL | PRI | 답글 ID |
| `post_id` | varchar(26) | NO | NULL | MUL | 글 ID(`mentor_post.id`, FK 없음) |
| `author_id` | varchar(36) | NO | NULL | MUL | 작성자 계정 ID(`users.id`, FK 없음) |
| `kind` | varchar(10) | NO | NULL | 없음 | `ANSWER`·`COMMENT` |
| `body` | varchar(5000) | NO | NULL | 없음 | 본문 |
| `status` | varchar(10) | NO | NULL | 없음 | `VISIBLE`·`HIDDEN`·`DELETED` |
| `created_at` | datetime(6) | NO | NULL | 없음 | 작성 시각 |
| `edited_at` | datetime(6) | YES | NULL | 없음 | 마지막으로 고친 시각 |
| `version` | bigint | NO | 1 | 없음 | 낙관적 버전 |
| `hidden_at` | datetime(6) | YES | NULL | 없음 | 30일 가리기를 한 UTC 시각. 30일이 지나면 다시 보임(V24, DEC-277) |

인덱스와 제약은 다음과 같습니다.

- `ix_mentor_reply_author`. 일반 인덱스 `(author_id)`.
- `ix_mentor_reply_post`. 일반 인덱스 `(post_id, created_at)`.
- `PRIMARY`. 고유 인덱스 `(id)`.

<a id="mentor-report"></a>
### `mentor_report`

신고와 관리자 처리. 시각은 UTC입니다. 한 계정이 같은 대상을 한 번 신고합니다.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_0900_ai_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `id` | varchar(26) | NO | NULL | PRI | 신고 ID |
| `target_kind` | varchar(10) | NO | NULL | MUL | `TIP`·`QUESTION`·`ANSWER`·`COMMENT`·`PROFILE` |
| `target_id` | varchar(36) | NO | NULL | 없음 | 대상 ID. 프로필은 계정 ID |
| `reporter_id` | varchar(36) | NO | NULL | MUL | 신고자 계정 ID(`users.id`, FK 없음) |
| `reason` | varchar(20) | NO | NULL | 없음 | 신고 사유 |
| `status` | varchar(10) | NO | NULL | MUL | 처리 상태 |
| `handler_id` | varchar(36) | YES | NULL | 없음 | 처리한 관리자 ID |
| `action` | varchar(10) | YES | NULL | 없음 | 처리 방법 |
| `author_checked_by` | varchar(36) | YES | NULL | 없음 | 익명 글의 작성자를 확인한 관리자 ID |
| `author_checked_at` | datetime(6) | YES | NULL | 없음 | 작성자를 확인한 시각 |
| `created_at` | datetime(6) | NO | NULL | 없음 | 신고 시각 |
| `handled_at` | datetime(6) | YES | NULL | 없음 | 처리 시각 |
| `reported_title` | varchar(100) | YES | NULL | 없음 | 신고한 때의 글 제목. 답글·프로필은 NULL(V24) |
| `reported_body` | varchar(5000) | YES | NULL | 없음 | 신고한 때의 본문. 처리를 마치거나 글쓴이의 계정 자료를 지울 때 비움(V24) |

인덱스와 제약은 다음과 같습니다.

- `ix_mentor_report_reporter`. 일반 인덱스 `(reporter_id)`.
- `ix_mentor_report_status`. 일반 인덱스 `(status, created_at)`.
- `PRIMARY`. 고유 인덱스 `(id)`.
- `uq_mentor_report`. 고유 인덱스 `(target_kind, target_id, reporter_id)`.

<a id="mentor-rules-agreement"></a>
### `mentor_rules_agreement`

선배 글을 쓰기 전에 계정마다 한 번 받는 동의. 시각은 UTC입니다.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_0900_ai_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `user_id` | varchar(36) | NO | NULL | PRI | 동의한 계정 ID(`users.id`, FK 없음) |
| `agreed_at` | datetime(6) | NO | NULL | 없음 | 동의 시각 |

인덱스와 제약은 다음과 같습니다.

- `PRIMARY`. 고유 인덱스 `(user_id)`.

<a id="planner-item"></a>
### `planner_item`

사용자 소유의 구형 수동 플래너 항목.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_unicode_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `id` | bigint | NO | NULL | PRI auto_increment | 행 식별자 |
| `type` | varchar(20) | NO | NULL | 없음 | 항목 종류 |
| `title` | varchar(255) | NO | NULL | 없음 | 제목 |
| `category` | varchar(255) | YES | NULL | 없음 | 분류 표시값 |
| `date` | date | YES | NULL | MUL | 업무 기준 날짜 |
| `start_time` | time | YES | NULL | 없음 | 현지 시작 시각 |
| `end_time` | time | YES | NULL | 없음 | 현지 종료 시각 |
| `status` | varchar(20) | YES | NULL | 없음 | 처리·참여 상태 |
| `dday` | tinyint(1) | NO | 0 | 없음 | D-Day 표시 여부 |
| `note` | varchar(255) | YES | NULL | 없음 | 비고·설명 |
| `created_at` | datetime(6) | NO | NULL | 없음 | 생성 시각. 실제 저장 타입·API 시간대 규칙 확인 |
| `updated_at` | datetime(6) | NO | NULL | 없음 | 수정 시각. 실제 저장 타입·API 시간대 규칙 확인 |
| `user_id` | varchar(36) | YES | NULL | MUL | 사용자 식별자 |
| `version` | bigint | NO | 0 | 없음 | 수정 충돌 검사 버전 |

인덱스와 제약은 다음과 같습니다.

- `ix_planner_item_date_type`. 일반 인덱스 `(date, type)`.
- `ix_planner_item_user_date`. 일반 인덱스 `(user_id, date)`.
- `PRIMARY`. 고유 인덱스 `(id)`.

<a id="planner-preference"></a>
### `planner_preference`

사용자별 기본 플래너 보기.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_unicode_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `user_id` | varchar(36) | NO | NULL | PRI | 사용자 식별자 |
| `default_view` | varchar(10) | NO | NULL | 없음 | 기본 플래너 보기 |
| `version` | bigint | NO | 0 | 없음 | 수정 충돌 검사 버전 |
| `created_at` | datetime(6) | NO | NULL | 없음 | 생성 시각. 실제 저장 타입·API 시간대 규칙 확인 |
| `updated_at` | datetime(6) | NO | NULL | 없음 | 수정 시각. 실제 저장 타입·API 시간대 규칙 확인 |

인덱스와 제약은 다음과 같습니다.

- `PRIMARY`. 고유 인덱스 `(user_id)`.

<a id="portfolio-attachment"></a>
### `portfolio_attachment`

포트폴리오 항목에 붙인 PDF·이미지 본문과 공개 링크 포함 여부(PR-26 ②). `portfolio_id`는 `feature_record`의 포트폴리오 항목 ID이지만 ID 형식이 위치마다 달라 FK를 두지 않고, 항목을 지울 때 서비스가 같은 트랜잭션에서 함께 지웁니다. 본문은 `feature_file`과 섞지 않고 이 표에만 둡니다. 수동 백업은 이 표를 담지 않습니다.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_0900_ai_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `id` | varchar(26) | NO | NULL | PRI | 행 식별자 |
| `owner_id` | varchar(36) | NO | NULL | MUL | 소유자 식별자 |
| `portfolio_id` | varchar(26) | NO | NULL | MUL | 붙은 포트폴리오 항목(feature_record)의 ID. FK 없이 서비스가 항목 삭제 때 함께 지움 |
| `name` | varchar(200) | NO | NULL | 없음 | 표시 이름 |
| `media_type` | varchar(20) | NO | NULL | 없음 | 파일 내용으로 정한 형식(PDF·PNG·JPEG·WebP). 요청의 Content-Type이 아님 |
| `size_bytes` | int | NO | NULL | 없음 | 파일 바이트 크기 |
| `sha256` | char(64) | NO | NULL | 없음 | 본문 SHA-256(소문자 16진수) |
| `content` | mediumblob | NO | NULL | 없음 | 첨부 파일 바이트 |
| `shared` | tinyint(1) | NO | 0 | 없음 | 공개 링크에 포함 여부(1이면 포함, 기본 0) |
| `created_at` | varchar(40) | NO | NULL | 없음 | 생성 시각. 실제 저장 타입·API 시간대 규칙 확인 |

인덱스와 제약은 다음과 같습니다.

- `ix_portfolio_attachment_item`. 일반 인덱스 `(portfolio_id)`.
- `ix_portfolio_attachment_owner_item`. 일반 인덱스 `(owner_id, portfolio_id)`.
- `PRIMARY`. 고유 인덱스 `(id)`.

<a id="record-link"></a>
### `record_link`

할 일·일정·실제 기록 사이의 계정별 연결.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_0900_ai_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `owner_id` | varchar(36) | NO | NULL | PRI | 소유자 식별자 |
| `source_kind` | varchar(20) | NO | NULL | PRI | 연결 출발 기록 종류(task·schedule·actual) |
| `source_id` | varchar(100) | NO | NULL | PRI | 연결 출발 기록 식별자 |
| `target_kind` | varchar(20) | NO | NULL | PRI | 연결 도착 기록 종류(task·schedule·actual) |
| `target_id` | varchar(100) | NO | NULL | PRI | 연결 도착 기록 식별자 |
| `created_at` | datetime(6) | NO | NULL | 없음 | 생성 시각. 실제 저장 타입·API 시간대 규칙 확인 |

인덱스와 제약은 다음과 같습니다.

- `ix_record_link_target`. 일반 인덱스 `(owner_id, target_kind, target_id)`.
- `PRIMARY`. 고유 인덱스 `(owner_id, source_kind, source_id, target_kind, target_id)`.

<a id="refresh-token"></a>
### `refresh_token`

해시된 갱신 토큰과 폐기·만료 이력.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_unicode_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `id` | varchar(26) | NO | NULL | PRI | 행 식별자 |
| `user_id` | varchar(36) | NO | NULL | MUL | 사용자 식별자 |
| `device_id` | varchar(128) | YES | NULL | 없음 | 로그인 한 번에서 이어 발급한 토큰의 묶음 ID. 로그아웃하면 같은 묶음을 모두 폐기한다. 2026-12-23 전의 행은 NULL이다. 로그인 기기 표시(`tb_device`)와는 다른 값이다 |
| `tok_hash` | varchar(255) | NO | NULL | UNI | 갱신 토큰 해시 |
| `jti` | varchar(36) | YES | NULL | 없음 | 토큰 고유 식별자 |
| `exp_utc` | datetime(6) | NO | NULL | 없음 | 만료 UTC 시각 |
| `rev_utc` | datetime(6) | YES | NULL | 없음 | 폐기 UTC 시각 |
| `last_used_utc` | datetime(6) | YES | NULL | 없음 | 마지막 사용 UTC 시각 |
| `c_at` | datetime(6) | NO | NULL | 없음 | 생성 UTC 시각 |

인덱스와 제약은 다음과 같습니다.

- `ix_refresh_token_user`. 일반 인덱스 `(user_id, rev_utc, exp_utc)`.
- `PRIMARY`. 고유 인덱스 `(id)`.
- `uk_refresh_token_hash`. 고유 인덱스 `(tok_hash)`.
- `fk_refresh_token_user`. `(user_id)` → `users(id)`. DELETE `NO ACTION`, UPDATE `NO ACTION`.

<a id="routine"></a>
### `routine`

구형 루틴 정의.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_unicode_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `id` | varchar(26) | NO | NULL | PRI | 행 식별자 |
| `user_id` | varchar(36) | NO | NULL | MUL | 사용자 식별자 |
| `name` | varchar(200) | NO | NULL | 없음 | 표시 이름 |
| `icon` | varchar(16) | YES | NULL | 없음 | 아이콘 표시값 |
| `cat_id` | varchar(26) | YES | NULL | 없음 | 분류 식별자 |
| `cat_name` | varchar(60) | YES | NULL | 없음 | 분류 이름 스냅샷 |
| `cat_color` | varchar(7) | YES | NULL | 없음 | 분류 색상 스냅샷 |
| `cat_icon` | varchar(16) | YES | NULL | 없음 | 분류 아이콘 스냅샷 |
| `at_time` | varchar(5) | NO | NULL | 없음 | 루틴 시각 문자열 |
| `days` | varchar(32) | NO | NULL | 없음 | 수행 요일 문자열 |
| `onoff` | tinyint(1) | NO | 1 | 없음 | 활성 여부 |
| `notify` | tinyint(1) | NO | 0 | 없음 | 알림 설정 여부. 실제 외부 발송과 구분 |
| `n_min` | int | YES | NULL | 없음 | 알림 선행 분 |
| `c_at` | datetime(6) | NO | NULL | 없음 | 생성 UTC 시각 |
| `u_at` | datetime(6) | NO | NULL | 없음 | 수정 UTC 시각 |
| `d_at` | datetime(6) | YES | NULL | 없음 | 소프트 삭제 UTC 시각 |

인덱스와 제약은 다음과 같습니다.

- `ix_routine_user_time`. 일반 인덱스 `(user_id, onoff, at_time)`.
- `PRIMARY`. 고유 인덱스 `(id)`.
- `fk_routine_user`. `(user_id)` → `users(id)`. DELETE `NO ACTION`, UPDATE `NO ACTION`.

<a id="routine-log"></a>
### `routine_log`

루틴의 날짜별 수행 상태.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_unicode_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `id` | varchar(26) | NO | NULL | PRI | 행 식별자 |
| `routine_id` | varchar(26) | NO | NULL | MUL | 루틴 식별자 |
| `dt` | date | NO | NULL | 없음 | 수행 날짜 |
| `st` | varchar(10) | NO | NULL | 없음 | 도메인 상태 |
| `u_at` | datetime(6) | NO | NULL | 없음 | 수정 UTC 시각 |

인덱스와 제약은 다음과 같습니다.

- `PRIMARY`. 고유 인덱스 `(id)`.
- `uk_routine_log_date`. 고유 인덱스 `(routine_id, dt)`.
- `fk_routine_log_routine`. `(routine_id)` → `routine(id)`. DELETE `NO ACTION`, UPDATE `NO ACTION`.

<a id="support-screenshot"></a>
### `support_screenshot`

버그 제보의 스크린샷(DEC-264·DEC-265). 사용자 첨부 표와 나누고 운영 관리자만 읽습니다.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_0900_ai_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `id` | varchar(36) | NO | NULL | PRI | 파일 ID |
| `owner_id` | varchar(36) | NO | NULL | MUL | 올린 계정 ID(`users.id`, FK 없음) |
| `ticket_id` | varchar(100) | NO | NULL | 없음 | 문의 ID(`feature_record`, FK 없음) |
| `content_type` | varchar(20) | NO | NULL | 없음 | 저장 형식(`image/png`·`image/jpeg`) |
| `width` | int | NO | NULL | 없음 | 가로 화소 |
| `height` | int | NO | NULL | 없음 | 세로 화소 |
| `size_bytes` | int | NO | NULL | 없음 | 저장한 바이트 수 |
| `content` | mediumblob | YES | NULL | 없음 | 다시 만든 그림. 지웠거나 만료되면 NULL |
| `created_at` | datetime(6) | NO | NULL | 없음 | 올린 UTC 시각(24시간 한도 계산) |
| `expires_at` | datetime(6) | NO | NULL | MUL | 지워지는 UTC 시각 |

인덱스와 제약은 다음과 같습니다.

- `ix_support_screenshot_expiry`. 일반 인덱스 `(expires_at)`.
- `ix_support_screenshot_quota`. 일반 인덱스 `(owner_id, created_at)`.
- `ix_support_screenshot_ticket`. 일반 인덱스 `(owner_id, ticket_id)`.
- `PRIMARY`. 고유 인덱스 `(id)`.

<a id="task"></a>
### `task`

구형 할 일과 분류 스냅샷.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_unicode_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `id` | varchar(26) | NO | NULL | PRI | 행 식별자 |
| `user_id` | varchar(36) | NO | NULL | MUL | 사용자 식별자 |
| `title` | varchar(200) | NO | NULL | 없음 | 제목 |
| `note` | text | YES | NULL | 없음 | 비고·설명 |
| `st` | varchar(20) | NO | NULL | 없음 | 도메인 상태 |
| `pri` | varchar(20) | NO | NULL | 없음 | 할 일 우선순위 |
| `energy_lvl` | varchar(20) | NO | NULL | 없음 | 필요 에너지 수준 |
| `duration_min` | int | NO | 30 | 없음 | 예상 소요 분 |
| `due` | date | YES | NULL | 없음 | 마감 날짜 |
| `cat_id` | varchar(26) | YES | NULL | 없음 | 분류 식별자 |
| `cat_name` | varchar(60) | YES | NULL | 없음 | 분류 이름 스냅샷 |
| `cat_color` | varchar(7) | YES | NULL | 없음 | 분류 색상 스냅샷 |
| `cat_icon` | varchar(16) | YES | NULL | 없음 | 분류 아이콘 스냅샷 |
| `event_id` | varchar(26) | YES | NULL | 없음 | 연결 일정 식별자. 구형 타입 불일치 주의 |
| `is_repeat` | tinyint(1) | NO | 0 | 없음 | 반복 여부 |
| `c_at` | datetime(6) | NO | NULL | 없음 | 생성 UTC 시각 |
| `u_at` | datetime(6) | NO | NULL | 없음 | 수정 UTC 시각 |
| `d_at` | datetime(6) | YES | NULL | 없음 | 소프트 삭제 UTC 시각 |
| `version` | bigint | NO | 0 | 없음 | 수정 충돌 검사 버전 |
| `due_time` | time | YES | NULL | 없음 | 마감 시각(선택). NULL이면 시각 없음 |

인덱스와 제약은 다음과 같습니다.

- `ix_task_user_due`. 일반 인덱스 `(user_id, due, c_at)`.
- `ix_task_user_status`. 일반 인덱스 `(user_id, st, d_at)`.
- `PRIMARY`. 고유 인덱스 `(id)`.
- `fk_task_user`. `(user_id)` → `users(id)`. DELETE `NO ACTION`, UPDATE `NO ACTION`.

<a id="task-assignee"></a>
### `task_assignee`

할 일별 담당자 후보.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_unicode_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `id` | varchar(26) | NO | NULL | PRI | 행 식별자 |
| `task_id` | varchar(26) | NO | NULL | MUL | 할 일 식별자 |
| `user_id` | varchar(36) | NO | NULL | 없음 | 사용자 식별자 |

인덱스와 제약은 다음과 같습니다.

- `PRIMARY`. 고유 인덱스 `(id)`.
- `uk_task_assignee`. 고유 인덱스 `(task_id, user_id)`.

<a id="task-checklist-item"></a>
### `task_checklist_item`

할 일 체크리스트와 담당자·낙관적 버전.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_unicode_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `id` | varchar(26) | NO | NULL | PRI | 행 식별자 |
| `task_id` | varchar(26) | NO | NULL | MUL | 할 일 식별자 |
| `title` | varchar(200) | NO | NULL | 없음 | 제목 |
| `completed` | tinyint(1) | NO | 0 | 없음 | 완료 여부 |
| `assignee_id` | varchar(36) | YES | NULL | 없음 | 해당 할 일의 담당자 후보 식별자 |
| `version` | bigint | NO | 0 | 없음 | 수정 충돌 검사 버전 |
| `created_at` | datetime(6) | NO | NULL | 없음 | 생성 시각. 실제 저장 타입·API 시간대 규칙 확인 |
| `updated_at` | datetime(6) | NO | NULL | 없음 | 수정 시각. 실제 저장 타입·API 시간대 규칙 확인 |

인덱스와 제약은 다음과 같습니다.

- `ix_checklist_task_assignee`. 일반 인덱스 `(task_id, assignee_id)`.
- `ix_checklist_task_created`. 일반 인덱스 `(task_id, created_at, id)`.
- `PRIMARY`. 고유 인덱스 `(id)`.

<a id="user-role"></a>
### `user_role`

계정별 역할. 한 계정이 여러 역할을 가진다(S1, 설계 12 DEC-16·30·34). 모든 계정의 기본인 '사용자'는 행으로 두지 않는다. 값은 `SUPER_ADMIN`, `ADMIN_OPS`, `ADMIN_MENTOR_REVIEW`, `ADMIN_CONTENT`, `ADMIN_SYSTEM`, `MENTOR`, `RECRUITER`이고 `MENTOR`는 선배 인증을 승인할 때 더하고 해제·계정 정지·삭제 때 빼며 역할 화면에서는 줄 수 없다. `RECRUITER`는 아직 주지 않는다.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_0900_ai_ci`입니다. `users`(`utf8mb4_unicode_ci`)와 비교 규칙이 달라 두 표를 직접 조인하는 SQL은 비교 규칙을 맞춰야 합니다. 앱 코드는 조인하지 않습니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `user_id` | varchar(36) | NO | NULL | PRI | 계정 ID(`users.id`, FK 없음) |
| `role` | varchar(30) | NO | NULL | PRI | 역할 이름 |
| `granted_by` | varchar(36) | YES | NULL | 없음 | 역할을 준 최고 관리자 ID. V14가 옮긴 행은 NULL |
| `granted_at` | datetime(6) | NO | NULL | 없음 | 역할을 준 UTC 시각 |

인덱스와 제약은 다음과 같습니다.

- `ix_user_role_role`. 일반 인덱스 `(role)`.
- `PRIMARY`. 고유 인덱스 `(user_id, role)`.

<a id="users"></a>
### `users`

통합 사용자 계정과 인증 무효화 버전.

엔진 `InnoDB`, 비교 규칙 `utf8mb4_unicode_ci`입니다.

| 컬럼 | DB 타입 | NULL 허용 | 기본값 | 키·추가 속성 | 의미 |
| --- | --- | --- | --- | --- | --- |
| `id` | varchar(36) | NO | NULL | PRI | 행 식별자 |
| `email` | varchar(255) | NO | NULL | UNI | 로그인 이메일 |
| `pw_hash` | varchar(255) | NO | NULL | 없음 | 비밀번호 해시 |
| `nick` | varchar(80) | NO | NULL | 없음 | 닉네임 |
| `role` | varchar(20) | NO | NULL | 없음 | 예전 계정 역할(USER·ADMIN). S1부터는 관리자 역할(`user_role`)이 하나라도 있으면 ADMIN으로 맞춘다 |
| `st` | varchar(20) | NO | NULL | 없음 | 도메인 상태 |
| `tz` | varchar(64) | NO | Asia/Seoul | 없음 | 사용자 시간대 |
| `email_vfy` | tinyint(1) | NO | 0 | 없음 | 이메일 확인 상태 |
| `last_login_utc` | datetime(6) | YES | NULL | 없음 | 마지막 로그인 UTC 시각 |
| `pw_chg_utc` | datetime(6) | YES | NULL | 없음 | 비밀번호 변경 UTC 시각 |
| `c_at` | datetime(6) | NO | NULL | 없음 | 생성 UTC 시각 |
| `u_at` | datetime(6) | NO | NULL | 없음 | 수정 UTC 시각 |
| `d_at` | datetime(6) | YES | NULL | 없음 | 소프트 삭제 UTC 시각 |
| `is_enabled` | int | YES | 1 | 없음 | 계정 사용 여부 |
| `auth_version` | bigint | NO | 0 | 없음 | 계정 전체 인증 무효화 버전 |
| `wd_req_utc` | datetime(6) | YES | NULL | 없음 | 본인 탈퇴 신청 UTC 시각. NULL이면 신청 없음(V16) |
| `terms_ver` | varchar(20) | YES | NULL | 없음 | 가입할 때 동의한 이용약관의 판. V20 전에 가입했거나 자료를 지운 계정은 NULL |
| `privacy_ver` | varchar(20) | YES | NULL | 없음 | 가입할 때 동의한 개인정보처리방침의 판(V20) |
| `agreed_utc` | datetime(6) | YES | NULL | 없음 | 약관과 처리방침에 동의한 UTC 시각(V20) |
| `purged_utc` | datetime(6) | YES | NULL | 없음 | 탈퇴·삭제 계정의 자료를 지운 UTC 시각. NULL이면 지우지 않음(V20) |

인덱스와 제약은 다음과 같습니다.

- `PRIMARY`. 고유 인덱스 `(id)`.
- `uk_users_email`. 고유 인덱스 `(email)`.

## 마이그레이션과 재생성

| 이력 | 버전 | 설명 | 성공 |
| --- | --- | --- | --- |
| core | 2 | << Flyway Baseline >> | 1 |
| core | 3 | safe core schema | 1 |
| core | 4 | task checklist and planner preferences | 1 |
| core | 5 | account identifier width | 1 |
| core | 6 | frontend feature records | 1 |
| core | 7 | planner item version | 1 |
| core | 8 | task version | 1 |
| core | 9 | idempotency key | 1 |
| core | 10 | record link | 1 |
| core | 11 | group share level | 1 |
| core | 12 | challenge checkin | 1 |
| core | 13 | task due time | 1 |
| core | 14 | user roles | 1 |
| core | 15 | portfolio attachment | 1 |
| core | 16 | account withdrawal | 1 |
| core | 17 | admin two factor | 1 |
| core | 18 | mentor verification | 1 |
| core | 19 | feature list index | 1 |
| core | 20 | account consent and purge | 1 |
| core | 21 | mentor content | 1 |
| core | 22 | support screenshot | 1 |
| core | 23 | login session | 1 |
| core | 24 | mentor temp hide | 1 |
| core | 25 | community sanction | 1 |
| core | 26 | account recovery | 1 |
| chat | 0 | << Flyway Baseline >> | 1 |
| chat | 1 | chat schema | 1 |
| chat | 2 | mentions and tags | 1 |
| chat | 3 | message search | 1 |
| chat | 4 | legacy account ids | 1 |
| chat | 5 | community rooms | 1 |

기준은 Core V3, workspace V4·V6~V26, Java Core V5, Chat V1~V5입니다. V2 baseline은 과거 V1을 재실행하지 않기 위한 이력이며 마이그레이션 SQL을 수동 실행하라는 뜻이 아닙니다.

[스키마 메타데이터](current-schema.json)에 수집일·마이그레이션 소스의 UTF-8·LF 정규화 SHA-256을 함께 보관합니다. 운영체제 개행 차이는 해시 차이로 취급하지 않습니다. 생성기는 DB 사용자 행을 조회하거나 DDL을 실행하지 않습니다.

```powershell
python scripts/docs/build_current_database.py --check
# 격리 MySQL이 실행 중일 때만 메타데이터를 다시 캡처합니다.
python scripts/docs/build_current_database.py --capture-container timeflow-chat-mysql-1 --as-of 2027-01-02
```

기존 DB의 변경·복구는 [DB 환경과 마이그레이션 안내](environment.md)를 따릅니다. 운영 스키마와 자동 동기화하거나 과거 검토용 DDL을 적용하지 않습니다.
