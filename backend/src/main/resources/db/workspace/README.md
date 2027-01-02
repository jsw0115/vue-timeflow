# Workspace API additive migrations

`V4__task_checklist_and_planner_preferences.sql` creates three new tables for the
checklist, task assignee candidates and planner default-view APIs. Both the main
Flyway configuration and the isolated `chat-local` profile include this directory.
Chat migrations still use their own Flyway history; workspace V4 uses core history.

This is an upgrade for a JPA-compatible database with `task` and `users` already
present. It does not resolve the legacy V1 `tbl_` naming/FK inconsistencies. Existing
V1/V2 migrations and checksums are preserved. Do not replay the old V1 against data.
The initial source-only implementation did not apply migrations. The subsequent
startup recovery was verified on actual MySQL and applied to local `timeflow` on
2026-10-03/04, preserving existing data and accounts; see the recovery record below.
Safe core V3 prepares missing parent tables before this V4. Core V5 widens account
references to accept both UUID 36 and ULID 26 without changing their values.

Existing ID types and collations differ across legacy schemas, so external foreign
keys are deliberately deferred. Services validate the parent and active users and
serialize all child writes on the task row. Table access outside these services
requires equivalent checks. A future physical FK migration needs a real schema audit.

The new entity timestamps use UTC `DATETIME(6)`. Stored optimistic versions start at
zero; the public API exposes stored version plus one. Unstored planner preferences
are the only response with public version zero.

See [API design](../../../../../../docs/api/implementation-plan-2026-10-03.md) and
[contracts](../../../../../../docs/api/task-planner-contract.md).
See [actual recovery verification](../../../../../../docs/development/database-recovery-2026-10-03.md).

## 플래너 버전 추가 V7

`V7__planner_item_version.sql`은 기존 행을 유지하고 `planner_item.version BIGINT NOT NULL DEFAULT 0`을 추가한다. 기본·chat-local 모두 같은 workspace 경로를 사용한다. 기존 migration과 체크섬은 수정하지 않는다. 공개 버전은 내부 값+1이며 수정·상태 변경·삭제에 조회한 버전이 필요하다.

운영 적용 전 백업·별도 복원을 확인하고 구버전 쓰기를 중지한 뒤 V7과 새 서버·클라이언트를 함께 적용한다. 구버전 서버는 version을 검사하지 않으므로 혼합 배포 중에는 충돌 보호를 보장할 수 없다. 롤백 시 추가 열과 사용자 데이터를 보존하고 쓰기를 중지한 상태에서 이전 코드의 덮어쓰기 정책을 검토한다. 이 작업에서 운영 DB에는 적용하지 않았다. H2 검증과 실제 MySQL 검증을 구분한다.

## 할 일 버전 추가 V8

`V8__task_version.sql`은 기존 행을 유지하고 `task.version BIGINT NOT NULL DEFAULT 0`을 추가한다(PR-07 1단계). 기본·chat-local 모두 같은 workspace 경로를 사용한다. 공개 버전은 내부 값+1이며, 할 일의 수정(본문 `version`)·상태 변경·삭제(쿼리 `version`)에 조회한 버전이 필요하다. 체크리스트 변경은 할 일 행을 잠그지만 할 일 버전은 바꾸지 않는다.

운영 적용 조건은 V7과 같다. 백업·별도 복원을 확인하고 구버전 쓰기를 중지한 뒤 V8과 새 서버·클라이언트를 함께 적용한다. 구버전 서버는 version을 검사하지 않는다. 이 작업에서 운영 DB와 격리 MySQL에는 적용하지 않았고, H2 테스트(`TaskVersionTest`)로만 확인했다.

## 멱등 키 추가 V9

`V9__idempotency_key.sql`은 새 표 `idempotency_key(owner_id, idem_key, request_hash, status_code, resource_id, created_at)`를 만든다(PR-07 3단계, Q-13). 기본 키 `(owner_id, idem_key)`가 같은 계정의 같은 키를 하나로 묶고, `created_at` 색인으로 7일 지난 키를 매일 04:30 지운다. 기존 표는 바꾸지 않는다.

생성 API(할 일·일정·루틴·다이어리·메모·D-Day·머니로그·경력)는 `Idempotency-Key` 헤더가 있으면 생성과 키 기록을 같은 트랜잭션에서 한다. 같은 키·같은 본문이면 처음 만든 기록을 돌려주고, 본문이 다르면 409, 처음 기록을 지웠으면 404다. 같은 키가 동시에 오면 늦은 요청은 기본 키 충돌로 409가 되고 그 생성도 되돌린다. 로컬 자료 이전은 `local:{kind}:{id}`, PR-12 재전송은 UUID v4를 쓴다. 격리 MySQL에 2026-11-19 적용했고 운영에는 적용하지 않았다. 운영 적용 조건은 V7과 같다.

## 기록 연결 추가 V10

`V10__record_link.sql`은 새 표 `record_link(owner_id, source_kind, source_id, target_kind, target_id, created_at)`를 만든다(PR-08 1단계, Q-12). 기본 키 다섯 열이 같은 연결을 하나로 묶고, `(owner_id, target_kind, target_id)` 색인으로 대상 쪽에서도 연결을 찾는다. 기존 표는 바꾸지 않는다.

연결 종류는 `task`, `schedule`, `actual`이다. 할 일(`task` 표)과 일정·실제 기록(`feature_record`)이 다른 저장소라 FK를 두지 않는다. `RecordLinks`가 쓰기 전에 양쪽이 같은 계정의 기록인지 확인하고, 일정·할 일을 지울 때 그 기록의 연결 행을 같은 트랜잭션에서 지운다. 표를 직접 다루는 코드도 같은 검사를 해야 한다. 기존 `task.event_id`는 구형 `events`용 열이라 연결에 쓰지 않는다.

2026-11-19 이 작업 환경에서 새로 만든 격리 MySQL 8.4에 적용했고 운영에는 적용하지 않았다. 운영 적용 조건은 V7과 같다.

## 계정 역할 추가 V14

`V14__user_roles.sql`은 새 표 `user_role(user_id, role, granted_by, granted_at)`를 만들고, `users.role = 'ADMIN'`인 계정마다 `SUPER_ADMIN` 행을 넣는다(S1, 설계 12 DEC-50). 기본 키 `(user_id, role)`이 같은 역할을 하나로 묶고, `role` 색인으로 역할별 계정을 찾는다. `users` 표는 바꾸지 않는다.

`users.role`은 남겨서 맞춘다. 관리자 역할이 하나라도 있으면 ADMIN, 없으면 USER다. 그래서 JWT의 role과 `/api/admin/**` 1차 차단은 예전 방식을 그대로 쓰고, 세부 역할 검사는 `AdminService.require`가 한다. 관리자 역할 행이 없는데 `users.role = 'ADMIN'`인 계정은 최고 관리자로 본다. V14 뒤에 처음 최고 관리자를 정할 때는 예전처럼 DB에서 `users.role`을 ADMIN으로 바꾼다.

ID 형식·비교 규칙이 위치마다 달라 FK를 두지 않는다. 격리 MySQL에서는 새 표가 DB 기본 비교 규칙(`utf8mb4_0900_ai_ci`)을 받아 `users`(`utf8mb4_unicode_ci`)와 다르다. 앱 코드는 두 표를 조인하지 않는다. 2026-11-28 격리 MySQL 8.4에 적용해 ADMIN 5개가 SUPER_ADMIN 5행으로 옮겨진 것을 확인했고 운영에는 적용하지 않았다. 운영 적용 조건은 V7과 같다(백업, 새 서버와 함께 배포).

## 탈퇴 신청 시각 추가 V16

`V16__account_withdrawal.sql`은 `users.wd_req_utc DATETIME(6) NULL`을 추가한다(DEC-140). 기존 행은 NULL(신청하지 않음)로 남는다. 신청 뒤 30일이 지나면 서버가 `UserEntity.isActive()`에서 계정을 닫힌 것으로 보며, 계정 상태(`st`)와 자료는 바꾸지 않는다. 이 열을 모르는 구버전 서버는 닫힌 계정을 막지 않으므로 새 서버와 함께 배포한다.

H2 테스트(`WithdrawalHttpTest`)와 격리 MySQL 8.4(2026-12-23 적용)에서 확인했다. 운영에는 적용하지 않았다. 운영 적용 조건은 V7과 같다.

## 관리자 2단계 인증 V17

`V17__admin_two_factor.sql`은 새 표 `admin_totp(user_id, secret_enc, pending_enc, last_step, registered_at)`와 `admin_recovery_code(user_id, code_hash)`를 만든다(DEC-156). 기존 표는 바꾸지 않고, V14와 같은 이유로 FK를 두지 않는다. `secret_enc`가 있으면 등록한 계정이다. 비밀 값은 `ADMIN_2FA_KEY`로 암호화하고 복구 코드는 SHA-256 해시만 둔다. `AdminTwoFactorStore`가 `JdbcTemplate`으로 다룬다.

H2 테스트(`AdminTwoFactorStoreTest`)로만 확인했고 격리 MySQL과 운영에는 적용하지 않았다. 운영 DB 적용은 따로 승인받는다. 운영 적용 조건은 V7과 같다.

## 선배 인증 V18

`V18__mentor_verification.sql`은 새 표 `mentor_application`, `mentor_evidence`, `mentor_profile`을 만든다. 기존 표는 바꾸지 않고 V14와 같은 이유로 FK를 두지 않는다. 시각은 UTC `DATETIME(6)`이다. 증빙 본문은 `mentor_evidence`에만 두어 첨부 목록과 백업 내보내기에 섞이지 않는다. `MentorStore`가 `JdbcTemplate`으로 다룬다.

H2 테스트(`MentorStoreTest`)와 격리 MySQL 8.4.13에서 확인했다(07 RUN-353. 빈 DB에 전체 마이그레이션, v16 스키마 사본에 V17·V18 적용, 동시 실행·30일 정리·계정 직접 정지 SQL). 개발·운영 DB에는 적용하지 않았다. 운영 DB 적용은 따로 승인받는다. 운영 적용 조건은 V7과 같다.

## 기록 목록 색인 V19

`V19__feature_list_index.sql`은 `feature_record`에 색인 `ix_feature_owner_created(owner_id, kind, created_at DESC, record_id)`를 더한다(IMP-099). 표의 열과 행은 바꾸지 않는다. 조건 없이 최신순으로 한 쪽씩 읽는 목록이 이 색인을 쓴다. 앞 판의 서버도 이 색인이 있는 DB에서 그대로 동작한다.

2026-12-27에 빈 격리 MySQL 8.4와 V18까지 적용된 로컬 배포 DB에서 확인했다(07 RUN-385). 운영에는 적용하지 않았다. 자료가 많은 DB에서는 색인을 만드는 시간을 먼저 재고, 운영 적용 조건은 V7과 같다.

## 선배 글 V21

`V21__mentor_content.sql`은 새 표 `mentor_post`, `mentor_reply`, `mentor_helpful`, `mentor_report`, `mentor_rules_agreement`를 만든다. 기존 표는 바꾸지 않고 FK를 두지 않는다. 시각은 UTC `DATETIME(6)`이다. `users`와는 collation이 달라 SQL로 조인하지 않고 계정 ID를 먼저 읽어 바인딩한다.

H2 테스트(`MentorTipTest`)와 2026-12-29 빈 격리 MySQL 8.4의 전체 마이그레이션·`bootRun`으로 확인했다. 개발·운영 DB에는 적용하지 않았다. 운영 적용 조건은 V7과 같다.

## 버그 제보 스크린샷 V22

`V22__support_screenshot.sql`은 새 표 `support_screenshot`을 만든다(DEC-264·DEC-265). 기존 표는 바꾸지 않고 FK를 두지 않는다. 시각은 UTC `DATETIME(6)`이다. 계정을 지울 때 `AccountPurge`가 그 계정의 행을 함께 지운다.

2027-01-02 빈 격리 MySQL 8.4에서 V21까지 적용한 뒤 V22를 적용해 확인했다. 개발·운영 DB에는 적용하지 않았다. 운영 적용 조건은 V7과 같다.

## 로그인 목록 V23

`V23__login_session.sql`은 새 표 `login_session(user_id, family_id, client, platform, created_utc, last_seen_utc)`를 만든다(DEC-273). 기존 표는 바꾸지 않고 FK와 보조 색인을 두지 않는다. `family_id`는 `refresh_token.device_id`이고, 정리 작업이 두 표를 함께 읽으므로 정렬 규칙을 `refresh_token`과 같은 `utf8mb4_unicode_ci`로 적는다. 시각은 UTC `DATETIME(6)`이다. 주소와 User-Agent 원문은 저장하지 않는다. `LoginSessionStore`가 `JdbcTemplate`으로 다룬다.

H2 테스트(`LoginSessionStoreTest`, `LoginSessionHttpTest`)와 2027-01-01 일회용 격리 MySQL 8.4.13에서 확인했다(V22까지 적용하고 계정과 토큰을 넣은 뒤 V23 적용, 로그인·갱신·2단계 인증 등록과 확인, 로그인·갱신과 등록이 겹칠 때, 정리 작업의 조회). 개발·운영 DB에는 적용하지 않았다. 운영 DB 적용은 따로 승인받는다. 운영 적용 조건은 V7과 같다.

## 선배 신고 V24

`V24__mentor_temp_hide.sql`은 `mentor_post`·`mentor_reply`에 `hidden_at DATETIME(6) NULL`을 더한다. 신고된 글·답글을 운영자가 가린 때(UTC)다. 30일 동안 쓴 사람에게만 보이고, 만료는 읽을 때 정해 따로 푸는 작업이 없다. 30일이 지나도 값은 남아 다시 가릴 수 없고, 문제없음이나 경고로 마치면 비운다.

같은 파일이 `mentor_report`에 `reported_title VARCHAR(100) NULL`, `reported_body VARCHAR(5000) NULL`을 더한다. 글·답글 신고를 받은 때의 제목(글만)과 본문이다. 프로필 신고와 V24 전에 받은 신고는 비어 있다. 신고 처리를 마칠 때와 글쓴이의 계정 자료를 지울 때 비운다. 커뮤니티 신고는 같은 내용을 `feature_record`의 `MODERATION` 기록(`reportedTitle`, `reportedBody`, `reportedAuthorId`)에 둔다.

H2 테스트(`MentorTempHideTest`, `MentorReportTest`, `MentorDeletionTest`)에서 확인했다. 2027-01-02에 임시 MySQL 8.4.13에서도 이 SQL을 적용해 같은 시험을 돌렸다(H2의 대소문자 구분에 기대는 3개는 대상이 아니다). Flyway로 적용하는 것은 아직 확인하지 않았다. 운영 DB 적용은 따로 승인받는다. 운영 적용 조건은 V7과 같다.

## 커뮤니티 제재 V25

`V25__community_sanction.sql`은 새 표 `community_sanction`을 만든다(DEC-278). 경고(`WARN`), 기간 정지(`SUSPEND`, `ends_at` 있음), 영구 정지(`BAN`)를 계정마다 쌓고, 해제하면 `lifted_at`과 사유를 적는다. 적용 중인지는 읽을 때 정하며 만료를 처리하는 작업은 없다. 기존 표는 바꾸지 않고 FK를 두지 않는다. 시각은 UTC `DATETIME(6)`이다. `users`와는 정렬 규칙이 달라 조인하지 않는다. 계정을 지울 때 `AccountPurge`가 그 계정의 행을 함께 지운다.

H2 테스트(`SanctionFlowTest`, `AccountRowConcurrencyTest`, `WithdrawalHttpTest`)에서 확인했다. 개발·운영 DB에는 적용하지 않았다. 운영 적용 조건은 V7과 같다.

## 계정 복구 V26

`V26__account_recovery.sql`은 새 표 `account_recovery(user_id, code_hash, code_changed_utc, temp_hash, temp_expires_utc, temp_issued_utc, two_factor_reset_utc)`를 만든다(DEC-344·346·347). 계정마다 한 행이고 기존 표는 바꾸지 않으며 FK를 두지 않는다. 재설정 코드와 임시 비밀번호는 SHA-256 해시만 저장한다. 쓰거나 지우면 해시 칸만 비우고 행은 남긴다. 시각은 UTC `DATETIME(6)`이다. `AccountRecoveryStore`가 `JdbcTemplate`으로 다룬다. 표마다 ID의 정렬 규칙이 다를 수 있어 `users`와 JOIN하지 않는다.

V24·V25를 먼저 적용한 DB에 적용한다. 백업을 복원하거나 옛 서버로 되돌렸다가 다시 올릴 때는 `code_hash`와 `temp_hash`를 비운다.

H2 테스트(`AccountRecoveryStoreTest`, `WithdrawalHttpTest`)와 2027-01-02 일회용 격리 MySQL 8.4.13(빈 DB에 전체 적용)에서 확인했다. 개발·운영 DB에는 적용하지 않았다. 운영 DB 적용은 따로 승인받는다. 운영 적용 조건은 V7과 같다.
