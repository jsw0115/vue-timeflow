# 계정 복구 구현 계획: 재설정 코드, 임시 비밀번호, 비밀번호 변경과 로그인

- 설계: [`2026-12-29-account-recovery-design.md`](../specs/2026-12-29-account-recovery-design.md). 이하 "§"는 설계의 절이다. 이 계획에 적지 않은 동작과 문구는 설계 그대로다.
- 브랜치 `feat/account-recovery`(origin/main `8fec90e9`). PR 하나. 덩어리 A → B → C → D를 순서대로 한다(작업 폴더가 하나라 동시에 하지 않는다).
- 경로 줄임: `BE` = `backend/src/main/java/kr/timebar/diary`, `BT` = `backend/src/test/java/kr/timebar/diary`, `FE` = `frontend/src`, `FT` = `frontend/tests`
- 상태: 계획. 구현 안 함.

## Global Constraints

- Flyway는 `db/workspace/V26__account_recovery.sql`이다. V24·V25는 `feat/admin-moderation`이 쓰고 **먼저 병합한다**. 그 전에는 개발 DB에 V26을 적용하지 않고 버릴 DB로만 확인한다.
- 번호: RUN-455~459, IMP-165~169, 구현 중 새 결정 DEC-465~469. 설계의 DEC-344~349는 그대로 쓴다.
- 재설정 코드·임시 비밀번호: 무작위 80비트, base32 16자, `XXXX-XXXX-XXXX-XXXX`. 비교 전에 공백·하이픈을 없애고 대문자로 바꾼다. SHA-256 해시만 저장한다.
- 임시 비밀번호 24시간, 확인표 10분, 2단계 초기화와의 간격 72시간, 재설정 요청은 접속 주소별 10분 20회.
- 이름: 화면·API·표에서 '복구 코드'는 2단계 인증의 것만 가리킨다. 이 기능은 '재설정 코드'다.
- 코드·임시 비밀번호·비밀번호·해시를 로그, 감사, 알림, 오류 문구, 주소, 브라우저 저장소에 남기지 않는다.
- 잠금 순서: 이메일 제한 행 → `users` → 계정별 제한 행 → `account_recovery`와 2단계 인증 표. 제한 행은 `AuthService.login`처럼 본 트랜잭션 **전에** 만든다. 관리자 발급은 이메일 제한 행을 건드리지 않는다.
- 트랜잭션은 `READ_COMMITTED`, `noRollbackFor = ApiException.class`. 거절해도 커밋되므로 **첫 쓰기 뒤에는 `ApiException`을 던지지 않고**, `TwoFactorCodes.check`는 다른 거절을 모두 끝낸 뒤 마지막에 부른다.
- 관리자 API 호출·발급 화면은 `FE/features/admin/`, `FE/views/admin/`에만 둔다. 사용자 앱이 가져오지 않는다.
- 처리방침은 `docs/policy/privacy-v2.7-draft.md`만 고친다. 화면·서버의 v2.6 본문과 판 상수는 그대로다.
- 새 의존성 없음. 새 색·radius·간격 없음. 새 문구는 한국어와 영어 사전에 함께 넣는다.
- 공개 저장소다. 문서·주석·시험 이름·커밋에는 목표 동작만 쓴다.

## 설계와 다른 점

1. **Flyway V33 → V26.** 표 모양은 §7 그대로다.
2. **파일 나누기.** `TwoFactorCodes`가 `operations`의 패키지 범위라 §8.2의 `auth/PasswordRecoveryService` 하나로는 되지 않는다. `BE/auth/AccountRecoveryStore.java`(`JdbcTemplate`만)와 `BE/operations/PasswordRecoveryService.java`(흐름)로 나눈다. `AuthService`·`SettingsService`·`AdminService`·`AdminTwoFactorService`는 저장소를 받고 `PasswordRecoveryService`는 받지 않는다(순환 의존 방지).
3. **비밀번호 바꾸기 한 곳.** "새 해시 저장 + refresh 토큰 모두 폐기 + 재설정 코드·임시 비밀번호 비우기"를 `AuthService`의 메서드 하나로 두고 설정의 변경, 재설정 두 길, 기존 비밀번호 폐기가 함께 쓴다.
4. **임시 비밀번호 삭제 자리.** 로그인이 끝나는 두 곳이 모두 `AuthService.startSession`을 지나므로 거기서 지운다. 비밀번호만 맞은 단계는 지나지 않는다.
5. **코드 1회 사용.** §6의 "`DELETE` 한 행"은 행을 남기는 §7과 맞지 않는다. 계정을 잠근 뒤 해시가 같은 행만 비우는 조건부 `UPDATE`가 1행인지로 본다. 행이 없을 수 있는 쓰기는 먼저 읽는다(IMP-057 방식).
6. **로그인한 상태의 2단계 코드.** `POST /api/user/password-reset-code`는 이미 병합된 `SettingsService.confirmCode`를 쓴다. 코드가 없으면 §6 표의 428이 아니라 비밀번호 변경·탈퇴와 같은 400이고 `CODE_CHECK`로 센다. 공개 경로 두 개는 설계대로 428과 `ADMIN_2FA`다.
7. **503 추가.** 앱 코드를 확인할 수 없는 서버에서는 `TwoFactorCodes.check`가 503을 준다. 세 경로의 거절 목록에 더한다. 복구 코드는 그때도 통한다.
8. **72시간.** 2단계 초기화와 임시 비밀번호 발급 **사이에만** 적용한다. 임시 비밀번호 재발급은 바로 된다(§5.4 "응답을 못 받았으면 다시 발급한다"). `blockedUntil`은 `two_factor_reset_utc + 72시간`이고 지났거나 없으면 `null`이다.
9. **초기화 409의 시각.** 오류 응답에는 문구만 있어, `2fa-reset`의 409는 요청한 관리자의 시간대로 쓴 시각을 문구에 넣는다. 이 한 문장은 영어 화면에서도 한국어다. 발급 창은 `blockedUntil`로 한·영을 모두 만든다.
10. **확인 자료.** `SettingsService.sessions`는 살아 있는 로그인만 주므로 `LoginSessionStore.byFamily`를 쓴다(끝난 로그인 포함, 최근 이용 순). DEC-273이 구현돼 "표가 없는 동안 빈 목록"은 해당 없다. `UserEntity.recordLogin`은 서버 시간대의 `LocalDateTime.now()`를 쓰고 `login_session`은 UTC를 쓴다. 마지막 로그인은 엔티티의 값을 서버 시간대로 읽어 바꾸고(이 칸을 `JdbcTemplate`으로 읽지 않는다, `jdbc.time_zone: UTC`), 둘 다 `Z`가 붙은 값으로 준다.
11. **주소별 제한.** `SignupLimiter`에 문구를 받는 생성자를 더하고 재설정 컨트롤러가 자기 인스턴스를 갖는다. 가입 횟수와 섞이지 않는다.
12. **답을 기다리는 한도.** `replaceTokens`의 기다림을 30초에서 갱신과 같은 60초(`REFRESH_LIMIT_MS`)로 올린다(DEC-348 (8)). '결과를 알 수 없어요'도 60초 뒤에 나온다. 같은 함수를 쓰는 2단계 인증 등록(`accountTwoFactor.mjs`)과 관리자 인증 앱 바꾸기(`admin.js`)도 같은 한도가 된다.
13. **204 읽기.** `session.js`의 `publicRequest`는 본문의 `success`를 요구한다. 204를 성공으로 읽게 한다.
14. **옛 화면의 `newPassword`**(§9 확인 항목). 지금 `LoginView`에는 이 단계가 없어 이어 갈 수 없다. 로그인으로 저장하지는 않는다. 그래서 배포 조건에 "웹·앱을 새 판으로 올린 뒤 발급을 시작한다"를 더한다.
15. **알림 영어.** 알림 제목은 번역을 거치지 않고 보인다. 종류가 '보안'인 것만 사전을 거친다. 알림함은 새 종류를 그대로 보이고 거르기에도 넣는다(§9 확인 항목, 코드로 확인).
16. **정지 사유.** 계정에 정지 사유 칸이 없다. "이용 규칙 위반으로 정지한 계정"인지는 발급 창 안내와 운영 매뉴얼에 따라 운영자가 판단한다. 커뮤니티 제재(DEC-278)는 계정 정지와 별개라 발급을 막지 않는다.
17. **입력 보관.** input-safety(DEC-338~343)가 병합돼 로그인 종료 때 적던 내용은 이미 보관된다. 새로 만들지 않고, 종료를 미루는 동안 `collectKept`가 먼저 돌지 않는지만 시험한다.
18. **갱신.** 갱신은 `rotateOrRevoke`로 나뉘었고 재사용된 옛 토큰은 그 묶음을 폐기한다. 갱신 쪽 서버 코드는 바꾸지 않는다.

### §8.1 '앞 설계에서 고칠 문장'

| 항목 | 설계 문서 | 코드 |
| --- | --- | --- |
| 비밀번호 찾기 링크 | 반영돼 있음(설정 저장 설계 `:348`) | 링크가 지금 보인다. 숨기지 않고 `user-build-no-admin.test.mjs`의 단언을 지킨다. 소셜 단추·구분선은 건드리지 않는다 |
| `DELETE /api/user/sessions`의 기기 표시 | 반영돼 있음(2단계 설계 `:288`) | 과제 3 |
| 2단계 초기화와 72시간 | 반영돼 있음(`:310`) | 과제 6 |
| `login_session`을 최고 관리자가 보는 때 | 반영돼 있음(`:140`, 관리자 보안 설계 `:11`) | 과제 5 |
| 민감 작업에 재설정 코드·재설정 더하기 | 반영돼 있음(`:119`) | 과제 2·4 |

설계 12의 DEC-270·273·322 '바뀜' 줄과 DEC-344~349의 상태는 과제 11에서 구현함으로 고친다.

## 과제

서버 과제는 API를 바꿀 때마다 `frontend/scripts/frontend-api-contract.mjs`와 `docs/api/`를 같은 커밋에서 맞춘다.

### 1. 표와 저장소 (§7)

- 파일: 새 `V26__account_recovery.sql`, 새 `BE/auth/AccountRecoveryStore.java`, `AdminTwoFactorStore.java`(정규화·해시 함수를 같은 패키지에서 함께 씀), `TwoFactorSecrets.java`(코드 하나 만들기를 꺼내 함께 씀), `AccountPurge.java`(`OWNED`), `docs/database/current-database.md`.
- 동작: 코드 저장·조건부 사용, 임시 비밀번호 저장·확인(만료 포함)·삭제, 두 해시 비우기, 발급·초기화 시각. `code_changed_utc`는 코드가 실제로 생기거나 지워질 때만 바꾼다(홈 안내 띠가 이 값으로 다시 보인다). 시각은 UTC.
- 시험: 새 `BT/auth/AccountRecoveryStoreTest.java` — 공백·하이픈·대소문자, 두 번째 사용 거절, 만료 경계, 코드가 없을 때 비워도 시각 그대로, 행이 없는 계정. 계정 삭제 뒤 0행(`WithdrawalHttpTest`).
- 시험 준비: V23을 적는 스키마 목록 6곳(`AdminTwoFactorHttpTest`, `UserTwoFactorHttpTest`, `LoginSessionStoreTest`, `LoginSessionHttpTest`, `FeatureTestConfig`, `WithdrawalHttpTest`)에서 필요한 곳에 V26을 더한다.
- 완료: 새 시험과 `WithdrawalHttpTest` 통과, MySQL 8.4 빈 DB에 전체 마이그레이션 적용.

### 2. 재설정 코드 받기와 공개 재설정 (DEC-346·347, §6)

- 파일: 새 `BE/operations/PasswordRecoveryService.java`, 새 `BE/contract/PasswordRecoveryController.java`, `AuthService.java`(다른 점 3), `SettingsService.java`(`password`가 그 메서드를 씀), `SignupLimiter.java`, `SecurityConfig.java`(`PUBLIC_PATHS`에 `/api/auth/password-reset`, `/api/auth/password-reset/temporary`를 하나씩).
- 조회 `GET /api/user/password-reset-code`: `issued, changedAt`. 코드 값이나 해시는 주지 않는다.
- 받기 순서: 로그인 확인 → 관리자 409 → 현재 비밀번호 → 2단계 코드 → 저장 → 알림 → 감사 `RESET_CODE_ISSUE`.
- 재설정 순서: 주소 제한 → 본문 칸·이메일 형식·255자·새 비밀번호 규칙(계정을 보기 전) → 이메일 제한 행 → 계정 잠금 → 코드·`isActive()`·역할을 한 번에 판단해 같은 400 "이메일 또는 재설정 코드가 맞지 않아요." → 2단계 계정은 428 또는 코드 확인 → 사용 처리·비밀번호 변경·로그인 제한 풀기·알림·감사 `PASSWORD_RESET {method: CODE}` → 204.
- 계정이 없어도 같은 조회를 같은 횟수로 한다. 거절하는 길에서는 어느 경우에도 BCrypt를 돌리지 않는다.
- 시험: 새 `BT/auth/PasswordResetHttpTest.java`
  - 성공 뒤 옛 비밀번호·옛 access·refresh 토큰 거절, 새 비밀번호 로그인, 같은 코드 재사용 거절, 다시 받으면 옛 코드 거절.
  - 계정 없음·코드 없음·틀림·정지·탈퇴로 닫힘·삭제·관리자의 상태와 본문이 같음. 탈퇴 유예 중은 성공하고 신청은 그대로.
  - 2단계 계정: 코드 없으면 428, 틀리면 400, 5번이면 403, 그동안 복구 코드는 통함. 거절 뒤 재설정 코드가 남음. 재설정 코드가 틀리면 428·403이 나오지 않음.
  - 21번째 요청 429, 가입 횟수와 따로 셈(시험마다 요청 주소를 다르게 준다). 같은 코드로 겹친 두 요청 중 하나만 성공.
  - 조회: 받기 전, 받은 뒤, 비밀번호를 바꿔 지워진 뒤(`changedAt`이 바뀜). 설정의 비밀번호 변경 뒤 코드가 지워짐. 이메일 로그인 제한이 잠긴 상태에서 재설정하면 바로 로그인. 알림 1건. 감사·알림에 원문과 해시 없음. 코드를 주는 응답에 `no-store`.
- 고칠 기존 시험: `AuthService`·`SettingsService`를 손으로 만드는 `RefreshRotationTest`, `LoginUnknownEmailTest`, `SignupConcurrencyTest`, `LoginThrottleConcurrencyTest`, `PasswordChangeThrottleTest`, `AccountRowConcurrencyTest`, `MentorReviewConcurrencyTest`, `FeatureTestConfig`, `FeatureHttpTest`, `SignupLimiterTest` 가운데 컴파일이 깨지는 곳.
- 완료: 새 시험, `LoginSessionHttpTest`, `UserTwoFactorHttpTest` 통과. API 계약 `--check` 통과.

### 3. 모든 기기 로그아웃 뒤의 기기 표시 (DEC-349 첫 항목)

- 파일: `SettingsService.revokeSessions`(새 표시를 돌려줌), `AuthService.java`, `UserProfileController.java`(`AuthController.deviceCookie`). 응답은 204 그대로다.
- 시험: `LoginSessionHttpTest` — 이메일 제한이 잠긴 상태에서 모두 로그아웃한 뒤, 받은 표시로는 맞는 비밀번호가 통하고 표시가 없으면 잠김 그대로. 앞의 표시는 통하지 않음. 잠김 횟수·시간은 그대로.
- 완료: 위 시험 통과.

### 4. 임시 비밀번호로 로그인하고 새 비밀번호 정하기 (DEC-344·347·349, §6)

- 파일: `AuthService.java`(`authenticate`, `startSession`), `JwtTokenProvider.java`(새 `typ` 확인표), `LoginResponse.java`(설명), `PasswordRecoveryService.java`, `PasswordRecoveryController.java`.
- 로그인: 비밀번호가 다르거나 제한이 잠겨 있으면 임시 비밀번호인지 본다(계정이 없어도 같은 조회). 맞으면 제한을 풀고 `twoFactor:"newPassword"`와 확인표만 준다. 토큰·기기 표시·`recordLogin`은 없다. 비활성 계정은 지금의 비활성 응답. 잠긴 동안의 다른 값은 잠김 응답이고 횟수를 더하지 않는다.
- 잠금: 확인표에는 계정 ID만 있다. 본 트랜잭션 전에 잠그지 않고 이메일을 읽어 제한 행을 만들고, 이메일 제한 행 → `users` 순서로 잠근 뒤 아래를 모두 다시 확인한다.
- 저장: 확인표 `typ`·계정 버전 → 임시 비밀번호가 남아 있고 만료 전인지 → 상태·역할 → 새 비밀번호가 임시 비밀번호와 다른지 → 2단계 코드 → 과제 2와 같은 저장. 감사 `method: TEMP`. 확인표·임시 비밀번호가 통하지 않으면 401.
- 시험: 새 `BT/auth/TemporaryPasswordHttpTest.java` — 만료, 재발급 뒤 앞의 값과 앞의 확인표 거절, 화면을 닫았다가 다시 쓰기, 확인표를 2단계 경로·일반 API·갱신에 쓰면 거절하고 2단계 확인표는 이 경로에서 거절, 잠긴 동안 허용과 횟수, 원래 비밀번호 로그인이 끝나면 삭제, 2단계 계정은 비밀번호만 맞은 단계에서 남고 코드 통과 뒤 삭제, 저장 직전에 정지·승격·재발급된 요청 거절, 2단계 계정의 428.
- 완료: 위 시험과 과제 2의 시험 통과.

### 5. 관리자: 확인 자료와 발급 (DEC-344·345, §6)

- 파일: `AdminService.java`, `AdminController.java`.
- `GET /api/admin/users/{id}/recovery-check`: 최고 관리자만. 다른 점 8·10의 값. 대상이 아니면 409. 감사 `RECOVERY_CHECK`.
- `POST /api/admin/users/{id}/temporary-password`: `lockedWithActor` → 최고 관리자 → 본문 조합(정지 계정이 아닌데 `unsuspend`, 또는 `discardPassword` 없는 `unsuspend`는 400) → 대상 409(자기, 관리자 역할, 삭제·닫힘·자료 삭제, `unsuspend` 없는 정지 계정, 72시간) → 현재 비밀번호 → 정지 해제·기존 비밀번호 폐기·로그인 모두 끊기·저장·알림·감사를 한 트랜잭션으로.
- 2단계 확인이 켜진 서버의 10분 재확인은 `SecurityConfig`의 `/api/admin/users/**` 규칙이 이미 맡는다. 시험으로 고정한다.
- 시험: 새 `BT/operations/AdminRecoveryHttpTest.java` — 최고 관리자가 아니면 403, 비밀번호 틀림 400과 횟수, 대상별 409, 본문 조합 400, 발급 뒤 모든 토큰 거절, 원래 비밀번호 유지, 폐기 뒤 옛 비밀번호·재설정 코드 거절, 정지 해제 발급, `no-store`, 감사·알림에 원문 없음, 서버 기본 시간대를 UTC가 아닌 값으로 정해 두고(시험 안에서 바꾸고 되돌린다) `lastLoginAt`과 방금 로그인의 `signedInAt`이 같은 때를 가리킴, 끝난 로그인도 목록에 있음.
- 고칠 기존 시험(`AdminService` 생성자): `AdminRolesTest`, `AdminCreateUserConcurrencyTest`, `MentorReviewConcurrencyTest`, `AccountRowConcurrencyTest`, `FeatureTestConfig` 가운데 컴파일이 깨지는 곳.
- 완료: 위 시험과 `AdminTwoFactorHttpTest` 통과. 두 관리자가 겹쳐 발급해도 교착하지 않음(MySQL).

### 6. 72시간 간격과 관리자 역할 (DEC-347)

- 파일: `AdminTwoFactorService.reset`(초기화 시각 저장), `AdminService.lockForTwoFactorReset`(409), `AdminService.updateRoles`.
- 역할: 임시 비밀번호 해시가 남은 계정(만료 포함)에 관리자 역할을 주면 409. `roles.replace`보다 먼저 본다. 관리자 역할을 주면 재설정 코드를 지운다.
- 시험: 초기화 → 발급, 발급 → 초기화가 72시간 안에 409이고 뒤에는 됨, 재발급은 바로 됨, 만료된 임시 비밀번호가 남은 계정의 승격 409, 승격 뒤 코드 없음, 일반 역할 변경은 그대로(`AdminRolesTest`, `UserTwoFactorHttpTest`에 더함).
- 완료: 백엔드 전체 시험 통과.

### 7. 비밀번호 변경의 늦은 답 (DEC-348)

- 파일: `FE/features/auth/session.js`, `passwordChange.mjs`, `FE/components/account/AccountProfile.vue`, `FE/App.vue`, `FE/views/auth/LoginView.vue`.
- (8) 바꾼 창의 결과와 로그인 종료 판단이 모두 그 요청의 답을 60초까지 기다린다(다른 점 12). `replaceTokens`는 시작과 끝(거절·알 수 없음 포함)을 `BroadcastChannel`로 알리고, 같은 계정의 창은 끝을 듣거나 60초가 지날 때까지 종료를 확정하지 않는다.
- 답을 모른 채 로그인이 끝나면 `sessionNotice`에 표시를 남겨 세션 안내 줄과 로그인 화면에 "결과를 알 수 없어요. 새 비밀번호로 먼저…"를 보인다. 보관 안내와 함께 보일 수 있게 줄을 따로 둔다. 스스로 로그아웃했거나 다시 로그인하면 지운다.
- (9) access 토큰의 `av`를 읽어, 지금보다 낮으면 다른 창의 알림도 자기 늦은 답도 저장하지 않는다. `av`를 읽을 수 없으면 지금과 같이 한다.
- (10) `sendForTokens`가 답의 새 토큰을 버릴 때만 그 refresh 토큰으로 `POST /api/auth/logout`을 보낸다. 실패해도 화면에 알리지 않는다. 버린 `refresh()` 답에는 보내지 않는다(같은 묶음을 쓰는 창까지 끝난다).
- (11) 기다리는 답에 계정을 붙여, 다른 계정의 요청은 기다리지 않는다.
- 시험: `password-change`, `session-shared-tokens`, `session-logout-broadcast`에 더함 — 31~59초에 온 성공으로 로그인 유지, 60초 뒤 종료와 안내, 시작을 들은 창의 대기·성공·거절, 알림 없이 끝난 창의 60초 한도, 옛 `av` 무시(알림·늦은 답), 로그아웃·계정 전환 뒤 버린 토큰의 로그아웃 요청 1건, 다른 계정은 바로 진행, 종료를 미루는 동안 보관하지 않음. `password-change.test.mjs`에서 30초를 단언하는 시험(191·247·253·326·346·360행 부근)은 60초에 맞게 고친다.
- 완료: 세션 관련 시험 전체 통과. 실제 브라우저 두 창에서 (8)·(9) 확인.

### 8. 관리자 화면과 번들 분리 (§5.4)

- 파일: 새 `FE/features/admin/TemporaryPassword.vue`, `adminClient.mjs`(호출 두 개), `auditLog.mjs`(동작 4개, `discardPassword`·`unsuspend`·`method` 이름), `FE/views/admin/AdminUsersView.vue`(단추), 영어 사전.
- 동작: 최고 관리자에게만, 관리자가 아닌 활성 계정은 [임시 비밀번호], 정지 계정은 [정지 해제하고 임시 비밀번호]. 닫힘·삭제 계정과 자기 계정에는 없다. 정지 계정의 폐기 칸은 켠 채 고정하고 "이용 규칙 위반으로 정지한 계정이면 발급하지 마세요." 안내를 더한다. 확인 자료를 읽지 못하면 발급 단추를 막고 다시 시도를 보인다. 428이면 기존 코드 확인 창을 연다. 값은 창의 변수에만 둔다.
- 시험: 새 `FT/admin-temporary-password.test.mjs`(단추 조건, `blockedUntil`, 오류 자리, 닫으면 값 없음, 포커스 복귀), `admin-users-closed`·감사 로그 시험.
- 번들 분리: `user-build-no-admin.test.mjs`의 금지 글자에 `recovery-check`, `temporary-password`를 더한다. 이어서 실제 산출물을 본다: `npm run build:web` 뒤 `dist`에 `/api/admin`, `recovery-check`, `temporary-password`가 **없고**, `npm run build:admin` 뒤 `dist-admin`에는 **있어야** 한다(검사가 헛돌지 않는지 확인). 화면 문구는 사전을 함께 쓰므로 검사하지 않는다.
- 완료: 위 시험과 두 산출물 검사 통과.

### 9. 재설정 화면과 로그인의 새 비밀번호 단계 (§5.1·5.2·5.5·5.6)

- 파일: `PasswordResetView.vue`(다시 씀), `LoginView.vue`, 새 `FE/features/auth/NewPasswordFields.vue`(새 비밀번호·확인·2단계 코드 칸. 두 화면이 함께 씀), `session.js`(요청 두 개, 204 읽기), 영어 사전, `FE/data/screens.js`.
- 동작: 2단계 코드 칸(`TwoFactorField`)은 428을 받은 뒤에만 나타나 포커스를 받는다. 성공하면 로그인 화면에 완료 문구. 답을 못 받으면 "결과를 알 수 없어요…". 로그인의 단계 제목은 이 단계에서 "새 비밀번호를 정해 주세요."다. 401이면 비밀번호부터 다시. 확인표·코드·비밀번호는 화면 변수에만 둔다. 적던 내용의 보관분은 건드리지 않는다.
- 시험: 새 `FT/password-reset.test.mjs`(상태 여섯 가지, 입력 유지, 연락처 없는 빌드, `aria-invalid`·포커스), `newPassword` 응답을 로그인으로 저장하지 않음. 고칠 기존 시험: `browser-check-fixes`의 재설정 화면 이름표 단언(50행). 제목 단언(197행)은 그대로 통과해야 한다. `user-build-no-admin`, `admin-app`의 링크 단언은 그대로 통과해야 한다.
- 완료: 위 시험 통과. 1280·390·320px과 키보드만으로 확인.

### 10. 코드 받기: 설정, 가입, 홈, 알림 (§5.3)

- 파일: 새 `FE/features/account/resetCode.mjs`, 새 `FE/components/account/{ResetCodeSection,ResetCodeDialog,ResetCodeBanner}.vue`, `SettingsSecurityView.vue`(로그인 목록 아래), `SignupView.vue`(코드 단계, 이메일 안내), `App.vue`(홈에서만 띠), `NotificationsView.vue`(다른 점 15), `AccountProfile.vue`(완료 문구), 영어 사전.
- 동작: 관리자 계정에는 구역과 띠를 보이지 않는다. 조회 실패는 오류로 보이고 '받지 않음'이라고 하지 않으며 띠도 보이지 않는다. 띠를 닫은 기억은 계정과 `changedAt`으로 이 브라우저에 둔다. 탈퇴·테마 이관·고대비 안내가 있으면 띠를 미룬다(배너는 한 번에 하나). 받기의 답을 모르면 다시 받으라고 안내한다. 저장 표시 전에 닫으면 묻는다(2단계 복구 코드 창과 같은 방식).
- 시험: 새 `FT/reset-code.test.mjs` — 상태별 표시, 2단계 계정의 코드 칸, 계정 전환 때 비움, 브라우저 저장소에 코드 없음, 띠 닫기와 다시 보임, 가입 직후 받기 실패해도 온보딩으로 감.
- 완료: 위 시험 통과. 1280·390·320px과 키보드만으로 확인.

### 11. 문서와 전체 확인 (§8.4~8.6)

- `docs/policy/privacy-v2.7-draft.md`: §8.6의 두 문장과 영어를 더한다(앞 문장은 '사용자 승인 전' 표시). `docs/policy/personal-data-inventory.md`에 `account_recovery` 행과 재설정 요청의 주소 제한(메모리)을 더한다.
- `docs/operations/runbook.md`: 본인 확인, 발급, 메일로 보내기, 두 기록을 대상별로 함께 보기, 관리자 계정 복구(다른 최고 관리자가 있을 때와 혼자일 때의 DB 절차. **버릴 MySQL에서 실행해 확인한 것만** 적는다), 복원·되돌리기·다시 올리기 때 두 해시 칸 비우기.
- `docs/design/17-admin-console.md`, `docs/design/12-decisions-and-open-issues.md`(DEC-344~349 상태, 새 결정), `docs/dev-docs/13-사용자-매뉴얼.md`(재설정 안내), `docs/product/screen-catalog.md`(재설정 화면), `docs/dev-docs/07-테스트-시나리오-및-결과서.md`(RUN-455~), `docs/releases/backlog.md`(IMP-073 (10), IMP-076 (8)~(11) 닫기, 남은 것 IMP-165~).
- 전체 확인: `./gradlew test`, `node --test --test-concurrency=1 tests/*.test.mjs`, `npm run build:web`, `npm run build:admin`, 과제 8의 산출물 검사, `node scripts/frontend-api-contract.mjs --check`, `python3 scripts/docs/verify_documentation.py`, `python3 -B scripts/verify_agent_kit.py`. MySQL 8.4(컨테이너 `tf2-account-recovery-*`, 다른 포트, 끝나면 삭제)와 실제 브라우저로 §8.4 수용 기준 1~7.
- `admin-moderation`이 병합되면 main을 합치고 다시 돌린다. 실기기의 쿠키, 프록시 뒤 주소는 돌리지 않았으면 NOT_RUN으로 남긴다.
- 완료: `security/templates/PR_SECURITY_CHECKLIST.md` 확인, 결과를 PASS/FAIL/NOT_RUN으로 기록.

## 구현 덩어리

| 덩어리 | 과제 | 끝났을 때 |
| --- | --- | --- |
| A. 서버: 코드와 재설정 | 1, 2, 3 | 재설정 코드로 비밀번호를 바꾸는 API가 동작 |
| B. 서버: 임시 비밀번호와 관리자 | 4, 5, 6 | 발급부터 새 비밀번호까지 API가 동작, 백엔드 전체 시험 |
| C. 화면: 세션과 관리자 | 7, 8 | DEC-348, 발급 창, 번들 분리 검사 |
| D. 화면: 사용자와 문서 | 9, 10, 11 | 전체 시험·빌드·브라우저 확인 |

## 배포 조건 (§8.5에 더함)

1. V24·V25가 먼저 적용돼 있다. 2. `VITE_OPERATOR_*`가 있다. 3. 웹·앱·데스크톱을 새 판으로 올린 뒤에 임시 비밀번호 발급을 시작한다. 4. 처리방침 v2.7을 시행한다.

## 고치는 파일

- 백엔드 새 파일: `V26__account_recovery.sql`, `auth/AccountRecoveryStore.java`, `operations/PasswordRecoveryService.java`, `contract/PasswordRecoveryController.java`
- 백엔드: `auth/{AuthService,AdminTwoFactorStore,TwoFactorSecrets,SignupLimiter}.java`, `auth/dto/LoginResponse.java`, `security/{JwtTokenProvider,SecurityConfig}.java`, `operations/{SettingsService,AdminService,AdminTwoFactorService,AccountPurge}.java`, `contract/{UserProfileController,AdminController}.java`
- 백엔드 시험: 새 `AccountRecoveryStoreTest`, `PasswordResetHttpTest`, `TemporaryPasswordHttpTest`, `AdminRecoveryHttpTest`. 과제 1·2·3·5·6에 적은 기존 시험
- 프런트엔드 새 파일: `features/admin/TemporaryPassword.vue`, `features/auth/NewPasswordFields.vue`, `features/account/resetCode.mjs`, `components/account/{ResetCodeSection,ResetCodeDialog,ResetCodeBanner}.vue`
- 프런트엔드: `features/auth/{session.js,passwordChange.mjs}`, `features/auth/views/SignupView.vue`, `features/admin/{adminClient,auditLog}.mjs`, `features/i18n/dictionary.mjs`, `data/screens.js`, `views/auth/{PasswordResetView,LoginView}.vue`, `views/admin/AdminUsersView.vue`, `views/settings/SettingsSecurityView.vue`, `views/home/NotificationsView.vue`, `components/account/AccountProfile.vue`, `App.vue`, `frontend/scripts/frontend-api-contract.mjs`
- 프런트엔드 시험: 새 `admin-temporary-password`, `password-reset`, `reset-code`. 기존 `password-change`, `session-shared-tokens`, `session-logout-broadcast`, `user-build-no-admin`, `browser-check-fixes`, `admin-users-closed`
- 문서: 과제 1·11의 파일과 `docs/api/`

다른 묶음과 겹치는 파일: `AdminService`, `SettingsService`, `AccountPurge`, `AdminController`, `FeatureTestConfig`, `WithdrawalHttpTest`, `auditLog.mjs`, `dictionary.mjs`(admin-moderation). 생성자와 목록은 두 쪽의 줄을 모두 남기고, 생성 문서는 병합한 뒤 다시 만든다.

## 사용자에게 물을 것

1. §9의 작업자 판단(24시간, 코드 하나, 발급 뒤 원래 비밀번호 유지, 관리자 제외, 2단계 계정은 코드 필요, 72시간, 본인 확인 자료, 정지 해제 발급)을 그대로 쓸까요? **추천: 그대로.**
2. 임시 비밀번호를 발급할 때 알림함 문구가 설계에 없습니다. **추천:** "운영자가 임시 비밀번호를 발급했어요. 요청한 적이 없으면 운영자에게 알려 주세요." / "The operator issued a temporary password. If you didn't ask for it, contact the operator."
3. 처리방침 초안의 "비밀번호 재설정 코드와 임시 비밀번호는 되돌릴 수 없는 값으로 저장하고, 본인 확인 요청의 메일은 운영자가 받는다"를 쓸까요? **추천: 쓰고, v2.7을 시행할 때 함께 확정.**
