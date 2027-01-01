# 일반 사용자 2단계 인증과 로그인 목록 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 일반 사용자가 인증 앱(TOTP) 2단계 인증을 스스로 켜고, 앱을 바꾸고, 복구 코드를 다시 받고, 끌 수 있다. 보안 화면에서 내 계정의 로그인을 보고 하나씩 끊으며, 끊은 로그인은 다음 요청부터 거절된다. 보안 화면의 시연 구역은 없어진다.

**Architecture:** 비밀 값과 복구 코드는 기존 `admin_totp`·`admin_recovery_code`를 함께 쓴다. 코드 확인·등록·횟수 제한은 새 컴포넌트 `TwoFactorCodes` 한 곳에 두고 관리자·일반 사용자·비밀번호 변경·탈퇴가 함께 쓴다. 로그인 하나마다 `login_session` 한 줄을 두고, 살아 있는 `refresh_token` 묶음에 붙여 목록을 만든다. JWT 필터는 access 토큰의 `sid` 묶음이 살아 있는지 본다. QR은 브라우저에서 `lean-qr`로 canvas에 그린다.

**Tech Stack:** Java 17, Spring Boot 4.2.1, Spring Security, JPA·JdbcTemplate, Flyway, H2 시험 / Vue 3, Vite 6, node:test. 새 의존성은 `lean-qr` 2.7.4(MIT, 런타임 의존성 없음) 하나다.

**Spec:** `docs/superpowers/specs/2026-12-29-user-2fa-sessions-design.md` (DEC-270~274). 화면 문구는 5.4절, API 칸은 6절, 수용 기준은 8.4절이 원문이다. 이 계획과 다르면 아래 "계획에서 맞춘 것"에 적힌 항목만 계획을 따른다.

경로 줄임: `BE/` = `backend/src/main/java/kr/timebar/diary/`, `BT/` = `backend/src/test/java/kr/timebar/diary/`, `FE/` = `frontend/src/`, `FT/` = `frontend/tests/`.

기록 번호 구간: 시험 기록 RUN-435~439, 남은 일 IMP-145~149, 구현 중 결정 DEC-445~449. 이 구간 밖의 번호는 쓰지 않는다.

## Global Constraints

- 저장소는 공개다. 코드 주석·커밋·문서·PR에는 목표 동작만 적는다. 시험 자료에 실제 이름·주소·키·코드를 넣지 않는다.
- 비밀 값·앱 코드·복구 코드·비밀번호를 로그, 감사 로그, 내려받기, 브라우저 저장소, 주소에 넣지 않는다. 로그인이 끝날 때 입력을 보관하는 기능(input-safety)에도 등록하지 않는다.
- IP와 User-Agent 원문은 새 표와 응답에 넣지 않는다. QR은 외부 서비스로 만들지 않는다.
- 등록한 일반 사용자의 확인은 `ADMIN_2FA_ENABLED`와 키 상태에 상관없이 언제나 한다. 2단계 인증 판단은 모두 `users.role`을 본다.
- 관리자 API 주소와 관리자 코드는 사용자 앱 묶음에 들어가지 않는다. 사용자 쪽 파일은 `FE/features/admin`을 가져오지 않고 `/api/admin` 문자열을 담지 않는다. `FT/user-build-no-admin.test.mjs`가 그대로 통과해야 한다.
- 잠그는 순서는 `users → login_throttle(PASSWORD → 코드 제한) → admin_totp → refresh_token → login_session`이다. `AdminTwoFactorStore`를 읽는 트랜잭션은 `READ_COMMITTED`다. 횟수를 세는 트랜잭션은 `noRollbackFor = ApiException.class`다.
- 비밀번호나 코드가 틀리면 400이다. 401은 로그인이 끝났을 때만 준다.
- Flyway 번호는 **병합할 때의 다음 빈 번호**다. main의 마지막은 V21, automation-bugreport가 V22라 이 문서는 임시로 V23을 쓴다. 병합 직전에 Task 14의 번호 확인을 한다. 이미 적용된 마이그레이션 파일은 고치지 않는다.
- 화면 글자는 `tr()`와 `FE/features/i18n/dictionary.mjs`를 쓴다. 색·radius·간격은 기존 토큰만 쓴다. 터치 영역은 `--hit-min` 이상, 320px에서 가로 넘침이 없어야 한다. 목록을 '기기'라고 부르지 않는다. 이모지는 쓰지 않는다.
- iOS 14에서 돌아야 한다(`FT/ios14-compat.test.mjs`).
- 새 소스 파일 첫 줄에 한국어 설명 한 줄을 둔다.
- API를 바꾸는 작업은 같은 작업 안에서 `node frontend/scripts/frontend-api-contract.mjs`와 `node frontend/scripts/api-inventory.mjs`로 문서를 다시 만들고 두 명령의 `--check`까지 통과시킨다. 생성 파일은 손으로 고치지 않는다.
- 각 작업은 시험이 모두 통과한 상태로 끝내고 의미 단위로 커밋한다. 병합·배포·운영 DB 변경은 하지 않는다.
- 실행하지 않은 확인은 `NOT_RUN`으로 적는다.

## 계획에서 맞춘 것 (설계와 코드를 대조한 결과)

1. **갱신.** `fix/refresh-reuse`에서 갱신은 `refresh()` → `rotateOrRevoke()`로 나뉜다. `login_session`의 마지막 이용 시각은 `rotateOrRevoke()`가 계정 상태와 버전을 확인하고 새 토큰을 돌려주기 직전에만 적는다.
2. **관리자 계정 상태.** `fix/admin-account-state`에서 삭제는 `updateUser`의 `DELETED` 하나이고, 되살린 계정은 일반 계정이다. 설계의 줄 번호 대신 메서드 이름을 따른다.
3. **User-Agent 읽기.** `AuthController`가 이미 `RequestContextHolder`로 요청을 읽는다. 같은 방식을 `LoginClient.current()` 한 곳에 두고 `startSession`·`refresh`의 인자는 늘리지 않는다. 요청 밖(시험, 예약 작업)에서는 `OTHER`다.
4. **목록 읽기.** 두 표를 조인하지 않고 살아 있는 토큰과 `login_session`을 각각 읽어 합친다. 살아 있는지는 기존 `RefreshTokenEntity.isActive()`로 본다. 두 표를 함께 보는 SQL은 정리 작업의 후보 조회 하나뿐이다.
5. **정리.** 후보를 먼저 읽고 기본 키로 지운다. 후보 조건에 `last_seen_utc`가 30일보다 오래된 것을 더해, 방금 시작한 로그인은 후보가 되지 않는다.
6. **채팅.** 채팅 연결의 수명 상한은 60초이고 다시 열 때 같은 필터를 지난다. 설계 6.5의 두 번째 항목은 코드 변경 없이 시험으로 고정한다.
7. **스위치를 끈 서버의 응답.** `/api/auth/2fa/verify`는 등록한 일반 사용자도 쓰므로 503이 아니라 확인표를 검사한다(틀린 확인표는 401). `/api/admin/users/{id}/2fa-reset`도 동작한다. `/api/auth/2fa/setup`·`confirm`과 `/api/admin/2fa/*`는 503 그대로다. `LoginSessionHttpTest.disabledServerBehavesAsBefore`와 API 명세의 503 표를 이에 맞춘다.
8. **`GET /api/admin/2fa`의 `locked`** 는 `CODE_CHECK` 제한을 본다. 관리자 화면의 확인이 그 제한으로 세어지기 때문이다.
9. **`POST /api/user/2fa/confirm`의 거절**에 403(잠김)과 503(키 없음)을 더한다. 설계 표에는 400·401·409만 있다.
10. **`TbListRow`** 는 링크 한 줄이라 로그인 목록에 쓸 수 없다. `<ul>`·`<li>`와 기존 토큰으로 그린다.
11. **코드 칸.** `TwoFactorCode.vue`는 그 자체가 `<form>`이라 다른 폼 안에 넣을 수 없다. 칸과 '복구 코드 쓰기' 전환만 `TwoFactorField.vue`로 뽑고, `TwoFactorCode.vue`와 새 폼들이 함께 쓴다.
12. **`TwoFactorSetup.vue`** 에 복구 코드 복사 단추와 저장 표시를 부모에게 알리는 `saved` 이벤트를 더한다(설계 5.2의 3단계).
13. **`tb_device` 쿠키 안내**는 처리방침 v2.6의 6절에 이미 있다. 다시 넣지 않고 IMP-068 (1)을 닫는다. 7절의 '관리자 인증 앱'은 '인증 앱'으로 넓힌다.
14. **개인정보 목록** `docs/policy/personal-data-inventory.md`를 고칠 파일에 더한다(설계 8.1에 없음).
15. **탈퇴 신청**은 이미 `READ_COMMITTED`다. 이미 신청한 계정의 반복 요청은 상태가 바뀌지 않으므로 코드를 쓰지 않고 처음 시각을 돌려준다.
16. **계정 복구 설계와의 경계.** `DELETE /api/user/sessions` 뒤의 새 기기 표시, 임시 비밀번호와의 72시간 간격, 초기화 시각 기록(`account_recovery`), 최고 관리자의 로그인 목록 조회는 [계정 복구 설계](../specs/2026-12-29-account-recovery-design.md)의 파일 목록에 있으므로 그 묶음이 한다. 이 묶음은 `DELETE /api/user/sessions`를 바꾸지 않는다.
17. **설계 9절의 확인 항목.** V23 문법은 H2 2.5.252(MySQL 모드)에서 돌았다(2026-12-29, 메모리 DB). `lean-qr`의 canvas 옵션은 `on`·`off`(RGBA 배열)·`pad`이고 압축한 `index.mjs`는 약 3.6 kB다. canvas 그리기는 데스크톱 CSP의 지시어에 걸리는 자원을 부르지 않는다. `refresh_token`의 정렬 규칙은 `db/core/V3`와 `db/chat-local-core/V1` 모두 `utf8mb4_unicode_ci`다. 로그아웃은 기다리던 저장을 먼저 끝낸 뒤 서버에 알린다. MySQL 8.4 적용과 실제 앱의 User-Agent는 Task 14에서 확인한다.

## 계획에서 정한 것 (설계에 없던 값)

- 새 파일 이름: 서버 `BE/operations/TwoFactorCodes.java`, `BE/operations/UserTwoFactorService.java`, `BE/contract/UserTwoFactorController.java`, `BE/auth/LoginSessionStore.java`, `BE/auth/LoginClient.java`. 화면 `FE/features/auth/{TwoFactorField.vue,TwoFactorQr.vue,qr.mjs}`, `FE/features/account/{accountTwoFactor.mjs,loginSessions.mjs}`, `FE/components/account/{TwoFactorSection.vue,TwoFactorDialog.vue,LoginSessionList.vue}`.
- 거절 순서는 관리자 409 → 키 없음 503 → 등록 상태 409 → 비밀번호 → 코드다. 거절될 요청에 코드를 쓰지 않는다.
- 비밀번호 변경은 요청한 토큰의 확인 시각(`a2`)을 그대로 옮긴다. 코드를 넣었어도 지금 시각으로 바꾸지 않아 관리자의 10분 재확인을 대신하지 않는다.
- 로그인한 화면의 잠김 문구는 설계 5.4의 "코드를 여러 번 틀려 15분 동안 막았어요. 복구 코드는 쓸 수 있어요"다. 새 앱의 코드를 확인하는 단계(`confirm`)는 복구 코드를 받지 않으므로 "코드를 여러 번 틀려 잠시 막았어요. 15분 뒤에 다시 시도해 주세요."를 그대로 쓴다.
- 비밀번호 잠금 문구에 들어가는 일의 이름은 "인증 앱 등록", "복구 코드 재발급", "2단계 인증 끄는 일"이다. 끝의 하나만 새 문구다.
- `login_session`의 시각은 `LocalDateTime.now(ZoneOffset.UTC)`로 쓰고 응답은 `Z`가 붙은 ISO 글자다. 줄이 없는 로그인은 `client`·`platform`이 `OTHER`, `signedInAt`·`lastSeenAt`이 `null`이며 목록의 맨 뒤다.
- 복구 코드를 저장했다고 표시하기 전에 창을 닫으면 `tbConfirm()`으로 묻는다. 제목 "복구 코드를 저장하지 않고 닫을까요?", 설명 "2단계 인증은 켜져 있어요. 이 코드는 다시 볼 수 없고, 필요하면 새로 받을 수 있어요.", 단추 "닫기". `TbModal`의 `dirty` 문구는 이 단계에 맞지 않아 쓰지 않는다.
- 켜기·끄기의 답을 받지 못하면 "켜졌는지 알 수 없어요. 로그아웃되면 인증 앱 코드로 로그인한 뒤 복구 코드를 새로 받아 주세요." / "꺼졌는지 알 수 없어요. 로그아웃되면 다시 로그인해 확인해 주세요."를 보인다. 늦게 온 답은 `passwordChange.mjs`처럼 반영한다.
- 개인정보처리방침 문구를 v2.6에 넣는 것은 **추천안 적용이며 사용자 확인 전**이다(Task 13).

## Review Focus

- 네 조합(스위치 켬·끔 × 키 있음·없음)에서 등록한 일반 사용자가 비밀번호만으로 토큰을 받는 길이 없는가.
- 로그인·갱신·비밀번호 변경·등록이 겹쳐도 확인 시각 없는 토큰이 등록한 계정에 나가지 않는가.
- 두 제한이 따로 세어지고, 잠긴 동안 유효한 복구 코드만 통하며 횟수가 더해지지 않는가.
- 거절되는 요청(새 비밀번호 규칙, 남은 최고 관리자 없음)이 코드를 써 버리지 않는가.
- 끊거나 로그아웃한 로그인의 다음 요청이 401이고, 갱신 중인 정상 로그인은 401을 받지 않는가.
- `login_session`과 응답·로그·감사에 IP, User-Agent 원문, 비밀 값, 코드가 없는가.
- 사용자 묶음에 관리자 주소가 없는가. `TwoFactorSetup.vue`를 고친 것이 관리자 화면에서도 맞는가.

---

### Task 1: 코드 확인을 한 곳으로 모으고 스위치·키·제한을 나눈다

관리자 동작만 바뀐다. 일반 사용자 경로는 뒤의 작업에서 연다.

**Files:**
- Create: `BE/operations/TwoFactorCodes.java`
- Modify: `BE/operations/AdminTwoFactorService.java`, `BE/auth/ThrottleKeyType.java`(`CODE_CHECK`), `BE/auth/LoginThrottleEntity.java`(주석), `BE/auth/AdminTwoFactorStore.java`(첫 줄과 클래스 주석에 "일반 사용자도 씀"), `BE/auth/UserRowLock.java`(잠금 순서 주석)
- Modify: `FE/features/i18n/dictionary.mjs`(잠김 문구), `frontend/scripts/frontend-api-contract.mjs`(설명)와 생성 문서
- Test: `BT/security/AdminTwoFactorHttpTest.java`, `BT/auth/LoginSessionHttpTest.java`, `BT/config/ApplicationStartupTest.java`, `FT/admin-two-factor.test.mjs`

**Interfaces:**
- Consumes: `AdminTwoFactorProperties`, `AdminTwoFactorStore`, `LoginThrottleRepository`, `FeatureStore`. `AuthService`·`SettingsService`·`AdminService`에는 기대지 않는다(순환을 만들지 않는다).
- Produces:

```java
@Component
public class TwoFactorCodes {
    boolean available();                       // 비밀 값을 암호화·복호화할 수 있는가
    void requireAvailable();                   // 아니면 503
    /** 앱 코드나 복구 코드 하나. 돌려주는 값은 그 제한에서 지난 확인 뒤에 틀린 횟수다. */
    int check(UserEntity account, ThrottleKeyType type, String code, String recoveryCode);
    TwoFactorSetup begin(UserEntity account);
    List<String> register(UserEntity account, ThrottleKeyType type, String code);
    List<String> renewRecoveryCodes(UserEntity account);
    boolean locked(String userId, ThrottleKeyType type);
    void deleteAndUnlock(String userId);       // 비밀 값·복구 코드를 지우고 두 제한을 푼다
    void audit(String action, String actor, String target, Map<String, Object> detail);
}
```

규칙

- 생성자: 스위치가 켜져 있으면 `new TwoFactorSecrets(key)`의 예외가 그대로 나 서버가 시작하지 않는다. 꺼져 있으면 키가 없거나 짧을 때 `null`로 둔다.
- `AdminTwoFactorService`의 기동 경고, `status().enabled`, `requireEnabled()`는 `properties.isEnabled()`를 본다. 꺼진 서버의 경고는 키가 없으면 "등록한 일반 사용자는 복구 코드로만 들어옵니다"를 덧붙인다. 값은 적지 않는다.
- 제한: `loginConfirm`·`loginVerify`는 `ADMIN_2FA`, 관리자 화면의 `verify`·`confirm`과 `status().locked`는 `CODE_CHECK`.
- `check`에서 잠겨 있을 때: 복구 코드가 맞으면 통과하고 그 제한을 푼다. 앱 코드와 틀린 복구 코드는 403이고 횟수를 더하지 않는다. 잠김 문구는 '복구 코드는 쓸 수 있어요'다.
- `check`에서 앱 코드인데 키가 없으면 503(기존 "인증 앱 코드를 확인할 수 없는 상태예요…" 문구). 복구 코드 경로는 키를 보지 않는다.
- `begin`·`register`는 `requireAvailable()`을 먼저 부른다.
- 감사 `TWO_FACTOR_VERIFY`는 `users.role`이 `ADMIN`일 때만 남긴다. `TWO_FACTOR_LOCK`은 두 제한 모두, 횟수가 5가 되는 순간에만 남긴다.
- `FT/admin-two-factor.test.mjs`는 `AdminTwoFactorService.java`에서 `confirmPassword(account|actor, body, "…", "…")` 꼴을 읽는다. 그 메서드와 호출 모양은 남긴다.

- [ ] **Step 1: 실패하는 시험을 쓴다.**
  - `AdminTwoFactorHttpTest`: 로그인 단계에서 5번 틀려도 관리자 화면의 확인은 통한다. 거꾸로도 같다. 잠긴 동안 앱 코드 403, 틀린 복구 코드 403이고 `fail_cnt`가 그대로다. 맞는 복구 코드는 200이고 그 제한만 풀린다. `GET /api/admin/2fa`의 `locked`는 화면 쪽 제한만 따른다.
  - `LoginSessionHttpTest`(스위치를 끈 서버): `enabled=false`, 관리자 경로 503이 그대로다.
  - `ApplicationStartupTest`: 스위치 끔 + 키 있음, 스위치 끔 + 키 없음이 모두 뜬다. 켬 + 키 없음·짧음은 지금처럼 시작하지 않는다.
- [ ] **Step 2: 실패를 확인한다.** `cd backend && ./gradlew test --tests '*AdminTwoFactorHttpTest' --tests '*LoginSessionHttpTest' --tests '*ApplicationStartupTest' --console=plain`
- [ ] **Step 3: `check`·`begin`·`register`·`newRecoveryCodes`·`throttle`·`wrong`·`succeeded`·`audit`와 문구를 `TwoFactorCodes`로 옮긴다.** `AdminTwoFactorService`에는 누구인지 확인하는 일(`challenge`·`challenged`·`me`), 비밀번호 확인, 로그인 발급, 초기화만 남긴다.
- [ ] **Step 4:** 기존 시험 가운데 한 제한을 전제로 한 것(`wrongCodeFiveTimesLocks`, `resetAlsoUnlocks` 등)을 새 규칙에 맞춘다. 사전에 새 잠김 문구를 더하고 계약 설명을 고친 뒤 문서를 다시 만든다.
- [ ] **Step 5:** Step 2의 명령, `cd frontend && node --test tests/admin-two-factor.test.mjs tests/i18n-dictionary.test.mjs tests/frontend-api-contract.test.mjs`, 두 생성기의 `--check` → PASS
- [ ] **Step 6: Commit** — `refactor(auth): 2단계 코드 확인을 한 곳에 모으고 로그인과 로그인 뒤의 제한을 나눔`

---

### Task 2: `login_session` 표와 기록

**Files:**
- Create: `backend/src/main/resources/db/workspace/V23__login_session.sql`, `BE/auth/LoginSessionStore.java`, `BE/auth/LoginClient.java`
- Modify: `BE/auth/AuthService.java`(`startSession`, `renewSession`, `rotateOrRevoke`, 생성자), `BE/operations/AccountPurge.java`(`OWNED`, `scheduled`), `BE/auth/UserRowLock.java`(순서에 `login_session`), `backend/src/main/resources/db/workspace/README.md`
- Modify(시험): `AuthService` 생성자를 쓰는 `BT/auth/{RefreshRotationTest,LoginUnknownEmailTest,SignupConcurrencyTest,LoginThrottleConcurrencyTest}.java`, `BT/operations/AccountRowConcurrencyTest.java`. 시험 스키마 목록 `BT/feature/FeatureTestConfig.java`, `BT/account/WithdrawalHttpTest.java`, `BT/auth/LoginSessionHttpTest.java`, `BT/security/AdminTwoFactorHttpTest.java`(`clean()`의 표 목록도)
- Test: `BT/auth/LoginClientTest.java`(새 파일), `BT/auth/LoginSessionStoreTest.java`(새 파일), `BT/auth/LoginSessionHttpTest.java`, `BT/account/WithdrawalHttpTest.java`

**Interfaces:**
- Produces:

```java
public record LoginClient(String client, String platform) {
    static LoginClient of(String userAgent);   // null·빈 값은 OTHER/OTHER
    static LoginClient current();              // 요청이 없으면 of(null)
}
@Component
public class LoginSessionStore {               // JdbcTemplate
    void started(String userId, String familyId);
    void seen(String userId, String familyId); // 줄이 있으면 last_seen_utc만, 없으면 created_utc를 비워 만든다
    Map<String, Row> byFamily(String userId);  // Row(client, platform, createdUtc, lastSeenUtc)
    int deleteEnded(LocalDateTime before);     // 토큰이 모두 지워진 묶음
}
```

표는 설계 7.1의 SQL 그대로다(정렬 규칙 `utf8mb4_unicode_ci` 포함). FK와 보조 색인은 두지 않는다.

- [ ] **Step 1: 시험 스키마를 찾는다.** `grep -rln "schema-locations\|V17__admin_two_factor" backend/src/test`로 나온 파일을 위 목록과 견준다. `AdminTwoFactorStoreTest`는 로그인을 부르지 않아 빼도 된다. `AuthService`를 직접 만드는 다섯 시험은 이 검색에 나오지 않으며 `mock(LoginSessionStore.class)`를 넘긴다. 로그인·갱신을 부르는 모든 곳에 `V23__login_session.sql`을 더한다. 시험 DB는 스크립트 오류를 넘기므로 `LoginSessionStoreTest`에서 표가 있는지 먼저 단언한다.
- [ ] **Step 2: 실패하는 시험을 쓴다.**
  - `LoginClientTest`: 아래 표의 실제 모양 User-Agent를 한 줄씩 검사한다. macOS Chrome, Windows Edge, Linux Firefox, macOS Safari, Android Chrome, Android Samsung Internet, Android WebView(`; wv`), iPhone Safari, iPhone Chrome(`CriOS`), iPhone WKWebView(`Safari/` 없음), iPad, ChromeOS, Opera(`OPR/`), Electron, 빈 값, 모르는 값.
  - `LoginSessionStoreTest`: `started` 뒤 `seen`은 `created_utc`를 바꾸지 않는다. 줄이 없는 `seen`은 `created_utc`가 비어 있다. `deleteEnded`는 토큰이 남은 묶음과 최근 이용한 묶음을 지우지 않고, 토큰이 없고 30일이 지난 묶음만 지운다.
  - `LoginSessionHttpTest`: 로그인하면 한 줄이 생기고, 갱신하면 마지막 이용만 바뀌며, 거절된 갱신은 바꾸지 않는다. 표의 어느 칸에도 User-Agent 원문과 IP가 없다. 관리자 재확인(`renewSession`)은 로그인 시각을 바꾸지 않는다.
  - `WithdrawalHttpTest`: 계정 삭제 뒤 `login_session`에 그 계정의 줄이 없다.
- [ ] **Step 3: `LoginClient`.** 판별 순서는 플랫폼 iPad → iPhone·iPod → Android → CrOS → Windows → Macintosh → Linux, 브라우저 `Electron/` → WebView(Android `; wv`, iOS·iPadOS에서 `Safari/` 없음) → `Edg`·`EdgA`·`EdgiOS` → `OPR`·`OPiOS`·`OPT` → `SamsungBrowser` → `Firefox`·`FxiOS` → `Chrome`·`CriOS` → `Version/`+`Safari/` → `OTHER`다. 정규식 대신 `contains`를 쓴다.
- [ ] **Step 4: 쓰기를 잇는다.** `startSession`은 `newTokens` 뒤 `started`, `renewSession`은 `seen`, `rotateOrRevoke`는 성공해 돌려주기 직전 `seen`이다. 모두 `users` 행을 잠근 트랜잭션 안이다.
- [ ] **Step 5: 정리.** `AccountPurge.OWNED`에 `DELETE FROM login_session WHERE user_id = ?`를 `refresh_token` 다음에 더한다. `scheduled()`는 `tokens.deleteByExpiresAtBefore(before)` 다음에 `sessions.deleteEnded(before)`를 부른다. 후보를 `SELECT`한 뒤 기본 키로 지운다.
- [ ] **Step 6:** `cd backend && ./gradlew test --tests '*LoginClientTest' --tests '*LoginSessionStoreTest' --tests '*LoginSessionHttpTest' --tests '*WithdrawalHttpTest' --tests '*RefreshRotationTest' --console=plain` → PASS, 그다음 전체 `./gradlew test --console=plain` → PASS
- [ ] **Step 7: Commit** — `feat(auth): 로그인마다 브라우저·운영체제 이름과 로그인·마지막 이용 시각을 남김(V23)`

---

### Task 3: 로그인 목록 API와 끊은 로그인의 거절

**Files:**
- Modify: `BE/operations/SettingsService.java`(`sessions`), `BE/contract/UserProfileController.java`, `BE/auth/RefreshTokenRepository.java`(살아 있는 행 조회), `BE/security/JwtAuthenticationFilter.java`, `BE/security/SecurityConfig.java`
- Modify: `frontend/scripts/frontend-api-contract.mjs`와 생성 문서
- Modify(시험): `SettingsService` 생성자를 쓰는 `BT/auth/LoginThrottleConcurrencyTest.java`, `BT/feature/FeatureTestConfig.java`, `BT/operations/{AccountRowConcurrencyTest,AdminCreateUserConcurrencyTest,PasswordChangeThrottleTest}.java`. 필터를 직접 만드는 `BT/operations/AccountSecurityTest.java`, `SecurityConfig`를 불러오는 `BT/chat/infrastructure/ChatConnectionTest.java`·`BT/security/ErrorDispatchTest.java`(`RefreshTokenRepository` 빈)
- Test: `BT/auth/LoginSessionHttpTest.java`, `BT/operations/AccountSecurityTest.java`, `BT/chat/infrastructure/ChatConnectionTest.java`, `FT/frontend-api-contract.test.mjs`

**Interfaces:**
- Consumes: `LoginSessionStore.byFamily`
- Produces: `SettingsService.sessions(String user, String sid)` → `[{ id, client, platform, signedInAt, lastSeenAt, current }]`. `JwtAuthenticationFilter(JwtTokenProvider, UserRepository, RefreshTokenRepository, boolean)`.

규칙

- 살아 있는 토큰만 `user_id`·`rev_utc` 색인으로 읽는다(`findByUserIdAndRevokedAtIsNull`). 묶음마다 한 줄, 묶음이 없는 옛 행은 행마다 한 줄이다. `id`는 토큰 행 ID다.
- 정렬은 지금 로그인 → 마지막 이용이 최근인 순 → 값이 없는 것.
- 필터는 계정·버전·역할 확인 뒤, `sid`가 있는 토큰이면 `existsLiveFamily(userId, sid)`를 요구한다. 아니면 인증하지 않은 요청으로 다룬다(보호된 경로는 401).
- 응답의 `deviceId, createdAt, expiresAt, lastUsedAt`은 없앤다.

- [ ] **Step 1: 실패하는 시험을 쓴다.**
  - 목록: 두 곳에서 로그인하면 두 줄이고 `current`는 하나다. 갱신한 뒤에도 묶음마다 한 줄이다. `login_session` 줄이 없는 로그인은 `OTHER/OTHER`, 두 시각 `null`, 맨 뒤다. 갱신하면 이름과 마지막 이용이 채워지고 로그인 시각은 비어 있다. 응답 키가 정확히 여섯이다.
  - 끊기: 하나를 끊으면 그 access 토큰의 다음 요청이 401, 다른 로그인은 200이다. 갱신으로 바뀐 옛 ID로 끊어도 같다. 남의 ID와 없는 ID는 404다. 로그아웃한 access 토큰도 401이다.
  - 갱신과 겹쳐도 정상 로그인은 200이다(갱신 직후 앞 access 토큰으로 요청).
  - `ChatConnectionTest`: 끊은 로그인으로 `/api/chat/events`를 열면 401이고, 열린 연결의 수명은 60초를 넘지 않는다.
- [ ] **Step 2: 구현한다.** `SecurityConfig.securityFilterChain`은 `RefreshTokenRepository`를 받아 필터에 넘긴다. 공개 경로 목록은 바꾸지 않는다.
- [ ] **Step 3:** 계약에 응답 스키마(`client`·`platform` 열거, 시각은 `null` 가능)와 설명을 적고 문서를 다시 만든다.
- [ ] **Step 4:** `cd backend && ./gradlew test --console=plain`, `cd frontend && node --test tests/frontend-api-contract.test.mjs`, 두 `--check` → PASS
- [ ] **Step 5: Commit** — `feat(auth): 로그인 목록에 이름과 시각을 싣고 끊은 로그인을 다음 요청부터 거절`

---

### Task 4: 등록한 일반 사용자의 로그인과 갱신

`needsTwoFactor`의 확장, `verify`의 대상, `authenticate`의 격리 수준은 **한 커밋**에 넣는다.

**Files:**
- Modify: `BE/auth/AuthService.java`, `BE/operations/AdminTwoFactorService.java`(`challenge`, `challenged`, `loginVerify`, `loginSetup`, `loginConfirm`), `BE/security/JwtAuthenticationFilter.java`(권한은 `ADMIN`에만), `BE/auth/dto/LoginResponse.java`(주석)
- Modify: `frontend/scripts/frontend-api-contract.mjs`와 생성 문서
- Test: `BT/security/UserTwoFactorHttpTest.java`(새 파일. 스위치를 켠 서버), `BT/auth/LoginSessionHttpTest.java`(스위치를 끈 서버), `BT/security/AdminTwoFactorHttpTest.java`

**Interfaces:**
- Produces: `public boolean AuthService.needsTwoFactor(UserEntity user)`

```java
/** users.role이 ADMIN이면 스위치 값, 아니면 인증 앱을 등록했는지. 계정을 잠근 READ_COMMITTED 트랜잭션에서 부른다. */
public boolean needsTwoFactor(UserEntity user) {
    return user.getRole() == UserRole.ADMIN ? twoFactor.isEnabled() : twoFactorStore.registered(user.getId());
}
```

- `authenticate`는 `@Transactional(isolation = READ_COMMITTED, noRollbackFor = ApiException.class)`다. 등록 여부는 계정을 잠근 뒤에 읽는다.
- 로그인 응답의 `twoFactor`는 관리자면 `code` 또는 `setup`, 등록한 일반 사용자면 언제나 `code`다. 등록하지 않은 일반 사용자의 응답은 바뀌지 않는다.
- `verify`의 확인표는 관리자이면 스위치가 켜져 있을 때, 일반 사용자이면 등록했을 때 받는다. 그 밖에는 401(처음부터 다시 로그인)이다. `setup`·`confirm`은 스위치가 꺼져 있으면 503, 켜져 있으면 관리자 확인표만 받는다.
- `startSession`과 `rotateOrRevoke`는 `needsTwoFactor`이고 `a2`가 없으면 토큰을 주지 않는다(기존 규칙이 넓어진 `needsTwoFactor`를 따른다).

- [ ] **Step 1: 실패하는 시험을 쓴다.** 시험용 등록은 `AdminTwoFactorStore`와 `TwoFactorSecrets`로 직접 넣는다(`AdminTwoFactorHttpTest.enrolled()` 방식).
  - 등록하지 않은 사용자의 로그인 응답 키와 쿠키가 그대로다.
  - 등록한 사용자: 비밀번호만으로는 토큰·쿠키가 없고 `code`와 확인표만 받는다. 앱 코드와 복구 코드로 각각 들어온다. 같은 복구 코드는 다시 쓸 수 없다.
  - 일반 사용자의 확인표로 `setup`·`confirm`을 부르면 401이다.
  - `a2`가 없는 refresh 토큰을 등록한 계정이 내밀면 401이다.
  - 일반 사용자의 토큰으로는 `/api/admin/**`이 403이다. 감사에 `TWO_FACTOR_VERIFY`가 없다.
  - 스위치를 끈 서버: 키가 있으면 앱 코드와 복구 코드로 들어온다. 키가 없으면 앱 코드 503, 복구 코드 200이고 비밀번호만으로는 토큰이 없다.
- [ ] **Step 2: 구현한다.** `AuthService`를 직접 만드는 다섯 시험(Task 2의 목록)은 `AdminTwoFactorStore`가 mock이라 `registered`가 거짓이고 일반 사용자의 기대값이 그대로다. `LoginSessionHttpTest.disabledServerBehavesAsBefore`의 `verify` 기대값을 401로 고친다.
- [ ] **Step 3:** 계약의 로그인·`verify` 설명과 503 표를 고치고 문서를 다시 만든다.
- [ ] **Step 4:** `cd backend && ./gradlew test --console=plain`, 계약 시험, 두 `--check` → PASS
- [ ] **Step 5: Commit** — `feat(auth): 인증 앱을 등록한 일반 사용자는 로그인할 때 코드를 확인`

---

### Task 5: `/api/user/2fa`

**Files:**
- Create: `BE/operations/UserTwoFactorService.java`, `BE/contract/UserTwoFactorController.java`
- Modify: `BE/operations/SettingsService.java`(비밀번호 확인을 함께 쓰는 곳의 주석), `FE/features/i18n/dictionary.mjs`(새 서버 문구), `frontend/scripts/frontend-api-contract.mjs`와 생성 문서
- Test: `BT/security/UserTwoFactorHttpTest.java`, `BT/auth/LoginSessionHttpTest.java`(스위치 끔), `FT/frontend-api-contract.test.mjs`

**Interfaces:**
- Consumes: `TwoFactorCodes`, `AuthService.needsTwoFactor`·`startSession`, `SettingsService.passwordMatches`·`requireLiveLogin`, `AuthController.deviceCookie`
- Produces: 설계 6.1의 다섯 경로. 응답은 기존 `TwoFactorSetup`·`TwoFactorResponse`를 쓴다.

규칙

- 클래스 전체가 `@Transactional(isolation = READ_COMMITTED, noRollbackFor = ApiException.class)`이고 첫 문장은 `users` 행 잠금이다. 잠근 뒤 계정이 활성이고 로그인이 살아 있는지 본다.
- `GET`: `enrolled`(등록), `required`(`needsTwoFactor`), `available`(키), `managedByAdmin`(`users.role=ADMIN`), `recoveryLeft`, `locked`(`CODE_CHECK`). 관리자 계정도 200이다.
- `setup`: 409 관리자 → 503 → 비밀번호 → 등록돼 있으면 `check(CODE_CHECK)` → `begin`. 등록 전에 `code`나 `recoveryCode`를 보내면 400이다.
- `confirm`: 409 관리자 → 503 → `register(CODE_CHECK)` → 계정 버전 올림과 모든 토큰 폐기 → `startSession(account, 새 표시, 지금)`.
- `recovery-codes`: 409 관리자 → 409 등록 전 → 비밀번호 → 앱 코드 → 새 코드 10개.
- `disable`: 409 관리자 → 409 등록 전 → 비밀번호 → 앱 코드나 복구 코드 → 비밀 값·복구 코드 삭제 → 감사 `TWO_FACTOR_DISABLE` → 계정 버전 올림과 모든 토큰 폐기 → `startSession(account, 새 표시, null)`. 삭제가 `startSession`보다 앞이다.
- `currentPassword`가 72자를 넘으면 비교하지 않고 400이다. 비교는 받은 그대로 한다.

- [ ] **Step 1: 실패하는 시험을 쓴다.**
  - 켜기: `setup` → `confirm`이면 응답의 토큰이 통하고, 다른 로그인은 다음 요청부터 401이며, 다음 로그인은 코드를 요구한다. 복구 코드는 10개이고 `tb_device` 쿠키를 받는다.
  - `setup`을 두 번 부르면 앞 키의 코드는 400이다. `confirm`을 같은 토큰으로 한 번 더 보내면 401이다.
  - 앱 바꾸기: `confirm` 전까지 예전 앱의 코드가 통하고, 뒤에는 새 앱만 통한다. 복구 코드로도 시작할 수 있다.
  - 끄기: 다른 로그인 401, 받은 토큰 200, 다음 로그인은 코드 없이 된다. 두 표에 행이 없다.
  - 거절: 관리자 계정은 `GET` 말고 모두 409, 비밀번호 틀림 400과 5번째의 403, 코드 틀림 400과 잠김 403, 잠긴 동안 복구 코드로 끄기 200, 모르는 칸 400, 코드와 복구 코드를 함께 보내면 400, 로그인하지 않으면 401.
  - 스위치 끔 + 키 있음: 켤 수 있다. 스위치 끔 + 키 없음: `available=false`, `setup` 503, 등록한 계정은 복구 코드로 끌 수 있다.
  - 감사와 내려받기(`/api/user/data/export`) 본문에 비밀 값·코드·해시가 없다.
- [ ] **Step 2: 구현한다.** `/api/user/**`는 이미 로그인을 요구하므로 `SecurityConfig`는 바꾸지 않는다.
- [ ] **Step 3:** 계약에 다섯 경로의 요청·응답·상태(400·401·403·409·503)와 설명을 넣고 문서를 다시 만든다.
- [ ] **Step 4:** `cd backend && ./gradlew test --console=plain`, 계약·사전 시험, 두 `--check` → PASS
- [ ] **Step 5: Commit** — `feat(auth): 일반 사용자가 2단계 인증을 켜고 바꾸고 끄는 API를 더함`

---

### Task 6: 비밀번호 변경과 탈퇴의 코드 확인

**Files:**
- Modify: `BE/operations/SettingsService.java`(`password`, 새 `confirmCode`, 생성자에 `TwoFactorCodes`), `BE/operations/WithdrawalService.java`(`request`), `frontend/scripts/frontend-api-contract.mjs`와 생성 문서
- Modify(시험): Task 3에 적은 `SettingsService` 생성자 호출 다섯 곳
- Test: `BT/security/UserTwoFactorHttpTest.java`, `BT/account/WithdrawalHttpTest.java`, `BT/operations/PasswordChangeThrottleTest.java`

**Interfaces:**
- Produces: `SettingsService.confirmCode(UserEntity account, Map<String, Object> body)`. `needsTwoFactor`가 아니면 아무것도 하지 않는다. 둘 다 없으면 400 "인증 앱 코드를 입력해 주세요". 있으면 `check(account, CODE_CHECK, …)`. `WithdrawalService`는 이미 가진 `SettingsService`로 부르므로 생성자가 바뀌지 않는다.

순서

- `password`: 받는 칸에 `code`·`recoveryCode`를 더한다. 현재 비밀번호 → 새 비밀번호 규칙 → `confirmCode` → 저장. 격리 수준은 `READ_COMMITTED`다. `a2`는 요청한 토큰의 값이다.
- `request`: 받는 칸을 더한다. 비밀번호 → (아직 신청하지 않았으면) 남는 최고 관리자 확인 → `confirmCode` → 신청.

- [ ] **Step 1: 실패하는 시험을 쓴다.** 등록하지 않은 사용자의 요청과 응답은 그대로다. 등록한 사용자는 코드가 없으면 400이고 비밀번호·신청 시각이 그대로다. 새 비밀번호가 규칙에 맞지 않아 거절된 요청의 코드는 이어서 다시 쓸 수 있다. 복구 코드로도 되고 한 번만 통한다. 변경 뒤 받은 토큰의 `a2`가 앞 토큰과 같다. 스위치를 켠 서버의 관리자도 코드가 필요하고 끈 서버의 관리자는 필요 없다. 이미 탈퇴를 신청한 계정의 반복 요청은 코드 없이 처음 시각을 준다.
- [ ] **Step 2: 구현한다.**
- [ ] **Step 3:** 계약의 두 요청 스키마와 설명을 고치고 문서를 다시 만든다.
- [ ] **Step 4:** `cd backend && ./gradlew test --console=plain`, 계약 시험, 두 `--check` → PASS
- [ ] **Step 5: Commit** — `feat(auth): 2단계 인증을 쓰는 계정은 비밀번호 변경과 탈퇴 신청에 코드도 확인`

---

### Task 7: 최고 관리자 초기화와 역할·상태 규칙

**Files:**
- Modify: `BE/operations/AdminTwoFactorService.java`(`reset`), `BE/operations/AdminService.java`(`users`, `updateUser`, `updateRoles`, `lockForTwoFactorReset`, `userResponse`, 생성자에 `AdminTwoFactorProperties`), `BE/auth/AdminTwoFactorStore.java`(`registeredIds(Collection<String> ids)`), `frontend/scripts/frontend-api-contract.mjs`와 생성 문서
- Modify(시험): `AdminService` 생성자를 쓰는 `BT/feature/FeatureTestConfig.java`, `BT/mentor/MentorReviewConcurrencyTest.java`, `BT/operations/{AccountRowConcurrencyTest,AdminCreateUserConcurrencyTest}.java`
- Test: `BT/security/AdminTwoFactorHttpTest.java`, `BT/auth/AdminTwoFactorStoreTest.java`, `BT/auth/LoginSessionHttpTest.java`, `BT/operations/AdminRolesTest.java`, `BT/account/WithdrawalHttpTest.java`

규칙

- 초기화: 최고 관리자, 남의 계정, 요청자의 현재 비밀번호. 대상이 `users.role=ADMIN`이면 지금 규칙 그대로, 일반 사용자는 등록이 있을 때만(없으면 409 "인증 앱을 등록하지 않은 계정이에요."). `deleteAndUnlock` → 계정 버전 올림과 토큰 폐기 → 감사 `TWO_FACTOR_RESET`. 스위치와 키를 보지 않는다. 요청자가 관리자이고 로그인이 살아 있는지는 스위치와 상관없이 확인한다.
- 역할: 관리자 역할을 모두 빼도 등록을 지우지 않는다. 스위치가 꺼져 있고, 대상의 `users.role`이 `USER`이며 등록이 있고, 바꾼 뒤 관리자 역할이 있으면 409 "2단계 인증을 켠 계정이에요. 서버의 2단계 인증을 켠 뒤에 관리자로 바꿔 주세요." 확인은 `roles.replace`보다 앞이다.
- 상태: `DELETED`로 바꿀 때 `users.role=ADMIN`이면 등록을 지우고, 일반 계정이면 남긴다(`AccountPurge`가 지운다).
- 목록: `twoFactor`는 `users.role=ADMIN`이면 참·거짓, 일반 사용자면 등록했을 때만 `true`로 있다. 등록 ID는 쪽을 나눈 뒤 그 쪽의 계정만 조회한다. 거르기를 쓴 목록은 거른 뒤 자른 행에만 채운다. `ids`가 비면 조회하지 않는다.

- [ ] **Step 1: 실패하는 시험을 쓴다.** 등록한 일반 사용자의 초기화(다른 로그인 401, 두 제한 풀림, 다음 로그인은 비밀번호만, 감사 한 줄), 등록 없는 일반 사용자 409, 자기 계정 409, 최고 관리자가 아니면 403, 비밀번호 틀림 400, 스위치를 끈 서버에서도 동작. 강등 뒤 등록이 남고 로그인할 때 코드를 묻는다. 승격 뒤 같은 앱으로 로그인한다. 스위치 끔에서 `USER`→`ADMIN` 409이고 역할 표가 그대로이며, 이미 `ADMIN`인 계정의 역할 저장은 된다. `DELETED`에서 일반 계정의 등록이 남고 `AccountPurge` 뒤 없다. 목록 두 갈래(거르기 있음·없음)의 `twoFactor`.
- [ ] **Step 2: 구현한다.** 기존 `losingAdminRolesDeletesTheRows`를 새 규칙(남는다)으로, `AdminTwoFactorStoreTest`의 `registeredIds`를 새 인자로 고친다. `LoginSessionHttpTest`의 끈 서버 초기화 기대값을 고친다.
- [ ] **Step 3:** 계약의 `AdminUser.twoFactor`, 초기화·역할 설명, 503 표를 고치고 문서를 다시 만든다.
- [ ] **Step 4:** `cd backend && ./gradlew test --console=plain`, 계약 시험, 두 `--check` → PASS
- [ ] **Step 5: Commit** — `feat(admin): 최고 관리자가 일반 사용자의 2단계 인증도 초기화하고 역할이 바뀌어도 등록을 유지`

---

### Task 8: QR 코드와 복구 코드 복사

**Files:**
- Create: `FE/features/auth/qr.mjs`, `FE/features/auth/TwoFactorQr.vue`
- Modify: `frontend/package.json`, `frontend/package-lock.json`, `FE/features/auth/TwoFactorSetup.vue`, `FE/features/i18n/dictionary.mjs`, `THIRD_PARTY_NOTICES.md`, `frontend/public/licenses.txt`, `docs/policy/open-source-licenses.md`
- Test: `FT/two-factor-qr.test.mjs`(새 파일), `FT/admin-two-factor.test.mjs`, `FT/ios14-compat.test.mjs`

**Interfaces:**
- Produces: `drawQr(canvas, text)`, `<TwoFactorQr :uri="…" />`, `TwoFactorSetup`의 `saved` 이벤트(체크 상태)와 선택 slot `note`(2단계의 안내 한 줄)

```js
// 인증 앱에 등록할 QR을 canvas에 그린다. 네트워크를 쓰지 않는다. 테마와 상관없이 흰 바탕에 검은 점이고 둘레 네 칸을 비운다.
import { generate } from 'lean-qr'
export function drawQr(canvas, text) {
  generate(text).toCanvas(canvas, { on: [0, 0, 0, 255], off: [255, 255, 255, 255], pad: 4 })
}
```

- [ ] **Step 1: 의존성을 더한다.** `cd frontend && npm install --save-exact lean-qr@2.7.4`. lockfile의 다른 줄이 바뀌지 않았는지 본다. `fix/npm-ci-lock`과 겹치면 lockfile을 손으로 합치지 말고 `npm install`로 다시 만든다.
- [ ] **Step 2: 실패하는 시험을 쓴다.**
  - `drawQr`에 가짜 canvas(`getContext('2d')`가 `createImageData`·`putImageData`를 가진 것)를 넘긴다. 너비와 높이가 같고, 둘레 네 칸이 모두 불투명한 흰색이며, (4,4)의 찾기 무늬가 검은색이다. 그리는 동안 `fetch`와 `Image`를 부르지 않는다.
  - `TwoFactorSetup`: 2단계에 QR·키·[키 복사]·[인증 앱 열기]가 함께 있다. canvas에 `role="img"`와 접근 이름 "인증 앱에 등록할 QR 코드"가 있다. 3단계에 [복구 코드 복사]가 있고 체크하면 `saved`가 나간다. 복사에 실패하면 안내가 보인다.
- [ ] **Step 3: 구현한다.** `TwoFactorQr.vue`는 마운트될 때와 `uri`가 바뀔 때 그린다. 폭은 `min(100%, calc(var(--sp-48) * 5))`(240px), 높이는 `auto`이고 `image-rendering: pixelated`로 키운다. canvas의 점 색은 CSS가 아니라 그림 값이므로 토큰을 새로 만들지 않는다. 그리기에 실패하면 canvas를 숨기고 키 입력 안내만 남긴다.
- [ ] **Step 4: 라이선스.** `python3 scripts/docs/build_third_party_notices.py`로 두 고지를 다시 만들고 `docs/policy/open-source-licenses.md`에 이름·판·MIT·쓰는 곳을 더한다.
- [ ] **Step 5:** `cd frontend && node --test tests/two-factor-qr.test.mjs tests/admin-two-factor.test.mjs tests/ios14-compat.test.mjs tests/i18n-dictionary.test.mjs && npm run build:web && npm run build:admin` → PASS. 빌드 뒤 묶음 크기의 변화를 기록한다.
- [ ] **Step 6: Commit** — `feat(auth): 인증 앱 등록 화면에 QR 코드와 복구 코드 복사를 더함`

---

### Task 9: 보안 화면의 로그인 목록과 시연 구역 정리

**Files:**
- Create: `FE/features/account/loginSessions.mjs`, `FE/components/account/LoginSessionList.vue`
- Modify: `FE/views/settings/SettingsSecurityView.vue`, `FE/features/i18n/dictionary.mjs`, `FE/data/screens.js`(SET-005의 설명)
- Modify(시험): `FT/settings-groups.test.mjs`(확인 창 목록, 시연 구역 시험 셋), `FT/unsaved-leave.test.mjs`(`security` 줄), `FT/withdrawal-view.test.mjs`, `FT/sign-out-everywhere.test.mjs`, `FT/i18n-dictionary.test.mjs`
- Test: `FT/login-sessions.test.mjs`(새 파일)

**Interfaces:**
- Produces: `loginSessions`(reactive `{ status, rows, ending }`), `loadLoginSessions()`, `endLoginSession(id)`, `sessionName(row, t)`

규칙

- 화면 순서는 2단계 인증(Task 10) → 로그인 목록 → `SignOutSection` → `WithdrawalSection`이다. 소셜 연동·기기 목록·보안 옵션·저장 단추·시연 안내와 이 화면의 떠나기 확인을 지운다. 지운 뒤 아무 데서도 쓰지 않는 사전 항목을 함께 지운다.
- 이름은 `Chrome · macOS` 꼴이다. `APP`은 "앱", `DESKTOP`은 "데스크톱 앱", 둘 다 `OTHER`면 "알 수 없는 로그인", 하나만 알면 아는 것만 쓴다.
- 시각은 `로그인 {날짜} · 마지막 이용 {상대 시각}`이다. 상대 시각은 `notificationClient.mjs`의 `relativeTimeIn`, 날짜는 `formatDate`와 계정 시간대를 쓴다. 로그인 시각이 없으면 "로그인 시각을 확인할 수 없어요", 마지막 이용이 있으면 이어서 보인다.
- 지금 로그인에는 `TbBadge` "지금 로그인"이 있고 단추가 없다. 다른 줄의 [로그아웃]은 `tbConfirm()`("이 로그인을 끊을까요?" / "다시 쓰려면 그곳에서 로그인해야 해요.") 뒤에 보낸다. 접근 이름에 그 줄의 이름을 넣는다.
- 404는 이미 끝난 로그인이므로 목록을 다시 읽는다. 그 밖의 실패는 그 줄 아래에 이유를 보이고 줄을 남긴다. 보내는 중에는 그 줄만 loading이다.
- 끊은 뒤 `role="status"`로 알리고, 포커스는 다음 줄의 단추, 없으면 구역 제목으로 옮긴다.
- 로딩·오류는 `TbStateView`다. 빈 목록은 오류로 다룬다. 계정이 바뀌면 앞 계정의 줄을 바로 비운다. 로그인하지 않았으면 그리지 않는다.

- [ ] **Step 1: 실패하는 시험을 쓴다.** 이름표의 모든 조합, 정렬 유지, 시각 없는 줄, 지금 로그인에 단추 없음, 확인 창을 취소하면 요청 없음, 성공·404·500·연결 끊김, 포커스 이동(`drawn` 도구), 계정 전환, 비로그인, 화면에 "새 기기 로그인 알림"·"자동 로그아웃"·"소셜"·"시연"이 없음.
- [ ] **Step 2: 구현한다.** 목록은 `<ul>`·`<li>`이고 좁은 화면에서는 단추가 아래로 내려간다.
- [ ] **Step 3:** 위에 적은 기존 시험을 새 화면에 맞춘다. 지운 시험이 보던 규칙(확인 창을 쓴다, 탈퇴는 로그아웃 아래)은 남은 화면으로 옮겨 단언한다.
- [ ] **Step 4:** `cd frontend && node --test --test-concurrency=1 tests/*.test.mjs && npm run build:web` → PASS
- [ ] **Step 5: Commit** — `feat(settings): 보안 화면에 실제 로그인 목록을 보이고 시연 구역을 지움`

---

### Task 10: 보안 화면의 2단계 인증

**Files:**
- Create: `FE/features/auth/TwoFactorField.vue`, `FE/features/account/accountTwoFactor.mjs`, `FE/components/account/TwoFactorSection.vue`, `FE/components/account/TwoFactorDialog.vue`
- Modify: `FE/features/auth/TwoFactorCode.vue`(칸을 `TwoFactorField`로), `FE/features/auth/twoFactor.mjs`(`codeBody`, 첫 줄 설명), `FE/views/settings/SettingsSecurityView.vue`, `FE/features/i18n/dictionary.mjs`
- Test: `FT/account-two-factor.test.mjs`(새 파일), `FT/admin-two-factor.test.mjs`, `FT/user-build-no-admin.test.mjs`(그대로 통과)

**Interfaces:**
- Produces:

```js
export const accountTwoFactor = reactive({ status: 'idle', enrolled: false, required: false, available: false, managedByAdmin: false, recoveryLeft: 0, locked: false })
export async function loadAccountTwoFactor()
export const startSetup = (body) => …            // { key, otpauthUri }
export async function confirmSetup(code)          // 토큰을 바꿔 끼우고 recoveryCodes를 준다. 모르면 { status: 'unknown' }
export async function renewCodes(body)            // recoveryCodes
export async function turnOff(body)               // 토큰을 바꿔 끼운다
// twoFactor.mjs
export const codeBody = ({ recovery, text }) => …  // { code } 또는 { recoveryCode }, 비었으면 null
```

- `<TwoFactorField v-model="{ recovery, text }" :error :busy :allow-recovery />`은 칸과 "복구 코드 쓰기"/"인증 앱 코드 쓰기" 전환만 그린다. `<form>`이 아니고 저절로 보내지 않는다. `inputmode="numeric"`, `autocomplete="one-time-code"`, 오류는 `aria-describedby`·`aria-invalid`로 잇는다. `focus()`를 내준다.

규칙

- `confirmSetup`과 `turnOff`는 `replaceTokens`를 쓴다. 답을 기다리는 동안 겹쳐 보내지 않고, 늦게 온 답도 반영하며, 계정이 바뀌면 버린다(`passwordChange.mjs`와 같은 방식). `FE/features/admin/admin.js`는 본보기로만 보고 가져오지 않는다.
- 키와 복구 코드는 컴포넌트 메모리에만 두고 창이 닫히거나 계정이 바뀌면 지운다.
- 구역의 상태는 설계 5.1의 표 그대로다. 읽지 못했을 때 "꺼짐"으로 보이지 않는다. `available=false`면 [켜기]를 막고 이유를 보인다. `managedByAdmin`이면 "관리자 계정은 관리자 화면에서 관리해요"만 보인다. `locked`면 잠김 문구를 보인다. 복구 코드가 3개 이하면 새로 받으라고 알린다.
- 창은 `TbModal` 하나이고 켜기·바꾸기·복구 코드·끄기 네 가지다.
  - 1단계: 현재 비밀번호(바꾸기면 코드 칸도). 켜기에는 계정 이메일과 "초기화 요청은 이 주소에서 온 것만 받아요".
  - 2·3단계: `TwoFactorSetup`. `note` slot에 "이 계정은 최신 버전의 앱에서만 로그인할 수 있어요."
  - 복구 코드 다시 받기: 비밀번호와 앱 코드 → 3단계. 복구 코드 전환은 없다(`allow-recovery=false`).
  - 끄기: 비밀번호와 코드, 확인 단추 위에 "끄면 다른 곳의 로그인은 모두 끊겨요."와 `destructive` 단추. 화면 위의 [2단계 인증 끄기]는 `ghost`다.
  - 서버의 400은 해당 칸 아래에 둔다(비밀번호 문구면 비밀번호 칸, 아니면 코드 칸). 409는 상태를 다시 읽고 창을 닫으며 이유를 구역에 남긴다.
- 3단계에서 저장 표시 전 닫기는 위 "계획에서 정한 것"의 확인 창을 거친다. 끝나면 상태와 로그인 목록을 다시 읽고 `role="status"`로 설계 5.4의 완료 문구를 알린다. 포커스는 연 단추, 사라졌으면 구역 제목으로 간다.

- [ ] **Step 1: 실패하는 시험을 쓴다.** 상태별 표시(로딩, 오류, 꺼짐, 켜짐, 관리자 계정, 키 없음, 잠김), 네 창의 요청 본문, 틀린 비밀번호와 코드가 맞는 칸에 붙음, 409, 답을 받지 못함과 늦게 온 답, 저장 표시 전 닫기, 닫은 뒤 메모리에 코드가 없음, 계정 전환, 저장소(`localStorage`·`sessionStorage`)에 키와 코드가 없음, `TwoFactorCode`의 기존 동작.
- [ ] **Step 2: 구현한다.**
- [ ] **Step 3:** 사전에 설계 5.4의 문구와 이 계획의 새 문구를 영어와 함께 넣는다.
- [ ] **Step 4:** `cd frontend && node --test --test-concurrency=1 tests/*.test.mjs && npm run build:web && npm run build:admin` → PASS
- [ ] **Step 5: Commit** — `feat(settings): 보안 화면에서 2단계 인증을 켜고 바꾸고 끔`

---

### Task 11: 로그인의 분실 안내와 비밀번호 변경·탈퇴의 코드 칸

**Files:**
- Modify: `FE/views/auth/LoginView.vue`, `FE/components/account/AccountProfile.vue`, `FE/components/account/WithdrawalSection.vue`, `FE/features/auth/passwordChange.mjs`, `FE/features/account/withdrawal.mjs`, `FE/features/i18n/dictionary.mjs`
- Test: `FT/password-change.test.mjs`, `FT/account-profile.test.mjs`, `FT/withdrawal-view.test.mjs`, `FT/admin-two-factor.test.mjs`(로그인 단계), `FT/desktop-login.test.mjs`

**Interfaces:**
- Consumes: `TwoFactorField`, `codeBody`, `accountTwoFactor`
- Produces: `changePassword({ currentPassword, newPassword, ...codeBody })`, `requestWithdrawal(password, codeBody)`

규칙

- 로그인 코드 단계의 아래에 `<details>` "인증 앱과 복구 코드를 모두 잃었어요"를 두고 "가입한 이메일 주소로 운영자에게 알려 주세요. 본인 확인 뒤 초기화해요."와 `OperatorContact`를 보인다. 로그인하지 않아도 보인다.
- `AccountProfile`과 `WithdrawalSection`은 마운트될 때 `loadAccountTwoFactor()`를 부른다(프로필은 보안 화면과 다른 주소라 스스로 읽어야 한다). 이미 읽는 중이면 겹쳐 보내지 않는다.
- 코드 칸은 `accountTwoFactor.required`일 때만 보인다. 상태를 읽지 못했으면 칸 없이 보내고, 서버가 "인증 앱 코드를 입력해 주세요"로 거절하면 칸을 열고 포커스를 옮긴다.
- 비밀번호 화면의 400 문구는 현재 비밀번호 / 코드 / 새 비밀번호 칸으로 나눈다. 코드 문구의 목록은 `twoFactor.mjs`에 둔다. 403은 폼 아래 안내에 둔다.
- 보낸 뒤 코드 칸을 비운다. 탈퇴는 확인 창에서 취소해도 비운다. 코드 칸만 채운 상태로는 떠나기 확인을 띄우지 않는다.
- input-safety가 고친 뒤의 파일에 얹는다. 비밀번호와 코드 칸은 보관 대상에 등록하지 않는다.

- [ ] **Step 1: 실패하는 시험을 쓴다.** `required`가 거짓이면 화면과 요청 본문이 지금과 같다. 참이면 칸과 전환이 보이고 본문에 `code`나 `recoveryCode` 하나만 실린다. 상태를 모를 때의 되돌아오는 길. 문구별 칸. 로그인 단계에서 비로그인 상태로 연락처가 보임. 연락처가 설정되지 않은 빌드의 안내.
- [ ] **Step 2: 구현한다.**
- [ ] **Step 3:** `cd frontend && node --test --test-concurrency=1 tests/*.test.mjs && npm run build:web` → PASS
- [ ] **Step 4: Commit** — `feat(auth): 코드 단계에 분실 안내를 두고 비밀번호 변경과 탈퇴에 코드 칸을 더함`

---

### Task 12: 관리자 사용자 관리와 감사 로그

**Files:**
- Modify: `FE/views/admin/AdminUsersView.vue`, `FE/features/admin/auditLog.mjs`, `FE/features/i18n/dictionary.mjs`
- Test: `FT/admin-two-factor.test.mjs`, `FT/audit-log.test.mjs`

규칙

- 초기화 단추: `u.role === 'ADMIN'`이면 스위치가 켜져 있을 때, 일반 사용자면 `u.twoFactor === true`일 때 보인다. `2단계 인증 등록 전` 표시는 관리자에게만 보인다.
- 확인 창의 설명을 대상에 따라 나눈다. 일반 사용자: "등록한 인증 앱과 복구 코드가 지워지고 모든 기기에서 로그아웃돼요. 가입한 이메일 주소에서 온 요청인지, 감사 로그에 이 계정의 2단계 인증 잠김이 있는지 먼저 확인해 주세요. 비밀번호가 새었을 수 있으면 초기화하지 말고 계정을 정지해 주세요."
- 완료 문구는 설계 6.6 그대로 나눈다.
- 스위치가 꺼진 서버에서 역할 저장이 409면 서버 문구를 역할 창에 보인다.
- `AUDIT_ACTIONS`에 `TWO_FACTOR_DISABLE: { category: '계정', label: '2단계 인증 끄기' }`를 더한다.

- [ ] **Step 1: 실패하는 시험을 쓴다.** 네 조합(관리자·일반 × 스위치 켬·끔)의 단추, 두 설명과 두 완료 문구, 감사 이름.
- [ ] **Step 2: 구현한다.**
- [ ] **Step 3:** `cd frontend && node --test tests/admin-two-factor.test.mjs tests/audit-log.test.mjs tests/i18n-dictionary.test.mjs tests/user-build-no-admin.test.mjs && npm run build:admin` → PASS
- [ ] **Step 4: Commit** — `feat(admin): 사용자 관리에서 일반 사용자의 2단계 인증도 초기화`

---

### Task 13: 개인정보처리방침 (단독 커밋)

이 작업만 따로 커밋한다. 다른 파일을 섞지 않아 문구를 바꾸거나 되돌리기 쉽게 한다.

**문구를 v2.6에 넣는 것은 추천안을 적용한 것이며 사용자 확인 전이다.** 다음 두 조건을 모두 만족할 때만 이 판으로 배포한다.

- 배포일이 v2.6 시행일(2027-01-01) 전이다.
- v2.6에 동의한 운영 계정이 없다. 배포하는 사람이 운영 DB의 `users.privacy_ver`로 확인한다.

이 계획을 쓴 날이 2026-12-29이고 먼저 병합할 묶음이 다섯이라 첫 조건은 지키기 어려울 수 있다. 하나라도 아니면 새 판 번호와 시행일을 사용자가 정하고, `LegalDocument.vue`의 `EDITIONS`, `BE/auth/LegalEdition.java`, 사전, 판 문자열을 고정한 시험을 함께 고친다. 판은 다른 묶음과 합쳐 한 번만 올린다.

**Files:**
- Modify: `FE/components/LegalDocument.vue`(본문은 한국어만 있어 사전은 바꾸지 않는다)
- Test: `BT/auth/LegalEditionTest.java`, `FT/withdrawal-view.test.mjs`, `FT/i18n-dictionary.test.mjs`(판이 그대로인지)

넣을 문구(사용자 확인 필요)

- 1절 자동으로 남는 정보: "로그인할 때의 브라우저와 운영체제 이름, 로그인 시각, 마지막 이용 시각"을 더한다.
- 1절 새 줄: "2단계 인증을 켤 때: 인증 앱 키(암호화해 저장), 복구 코드(되돌릴 수 없는 값으로 바꿔 저장)".
- 2절 목적에 "로그인 관리와 계정 보호"를 더한다.
- 3절: "로그인 목록의 정보는 로그인이 만료하고 30일이 지나면 지웁니다. 2단계 인증 정보는 2단계 인증을 끄거나 초기화하거나 계정이 지워질 때까지 보관합니다."
- 7절: "관리자 인증 앱의 비밀 값"을 "인증 앱의 비밀 값"으로 고친다.
- 10절 v2.6 줄에 "로그인 목록과 2단계 인증 정보"를 더한다.
- 6절의 `tb_device` 안내는 이미 있으므로 바꾸지 않는다.

- [ ] **Step 1:** history-labor·input-safety·automation-bugreport가 고친 본문 위에 얹는다.
- [ ] **Step 2:** `cd backend && ./gradlew test --tests '*LegalEditionTest' --console=plain`, `cd frontend && node --test tests/withdrawal-view.test.mjs tests/i18n-dictionary.test.mjs tests/back-button.test.mjs` → PASS
- [ ] **Step 3: Commit** — `docs(legal): 처리방침에 로그인 목록과 2단계 인증 정보를 적음(사용자 확인 전)`

---

### Task 14: 문서와 전체 검증

**Files:**
- Modify: `docs/operations/runbook.md`, `docs/design/17-admin-console.md`, `docs/planning/requirements.md`(REQ-F15), `docs/design/12-decisions-and-open-issues.md`(DEC-270~274 상태, DEC-445~449), `docs/superpowers/specs/2026-12-29-user-2fa-sessions-design.md`(상태 줄과 이 계획 링크), `docs/database/current-database.md`와 그 원본(`current-database-notes.json`, 캡처, `scripts/docs/build_current_database.py`의 표 설명), `docs/policy/personal-data-inventory.md`('로그인'·'관리자 인증' 줄에 `login_session`과 일반 사용자), `docs/releases/backlog.md`(IMP-068 (1), IMP-145~149), `docs/dev-docs/07-테스트-시나리오-및-결과서.md`(RUN-435~439), `docs/dev-docs/13-사용자-매뉴얼.md`, `docs/dev-docs/14-관리자-매뉴얼.md`, `DESIGN.md`(QR의 흰 바탕 예외와 변경 이력 한 줄)
- Create: `docs/agent/records/2026-12-29-user-2fa-sessions/`(`python3 scripts/start_task.py --task user-2fa-sessions`)

- [ ] **Step 1: 번호를 확인한다.** `git fetch` 뒤 main의 `db/workspace` 마지막 번호를 보고 다음 빈 번호로 파일 이름을 맞춘다. 바뀌면 `grep -rn "V23__login_session\|V23" backend scripts docs/database docs/operations`로 찾은 이 묶음의 자리만 고친다. DEC·IMP·RUN은 받은 구간만 쓴다.
- [ ] **Step 2: 운영 매뉴얼.** 설계 8.1의 항목을 모두 반영한다. 절 이름을 "2단계 인증"으로 넓히면 기존 앵커를 쓰는 링크(`#관리자-2단계-인증`)를 함께 고치거나 앵커를 남긴다.
  - 스위치는 관리자에게만 적용된다. 두 제한과 잠긴 동안의 복구 코드.
  - 첫 관리자 SQL에 `auth_version = auth_version + 1`.
  - 삭제·역할 변경 뒤 등록이 남는 조건, 역할을 다시 주기 전의 확인, 비밀번호가 샌 것 같을 때의 순서(관리자와 일반 사용자).
  - 키 교체의 두 `DELETE`를 관리자에 한정하고, 일반 사용자는 복구 코드로 들어와 앱을 바꾸는 길을 적는다.
  - 초기화의 본인 확인 절차, 8.5의 배포 전 확인, 8.6의 배포·되돌리기.
  - 매뉴얼의 SQL은 Step 3의 격리 DB에서 실행해 보고, 실행하지 못한 것은 `NOT_RUN`으로 적는다.
- [ ] **Step 3: MySQL 8.4 확인.** `docker compose -f infra/chat/compose.yml up -d --wait`의 격리 DB에 새 스키마를 만들어 전체 마이그레이션을 적용한다. V23의 정렬 규칙, 정리 SQL의 두 표 조건, 서버 기동(JPA validate)을 본다. 두 클라이언트로 등록 확정과 로그인을 되풀이해 겹쳐 보내고, 등록이 끝난 뒤에 나간 토큰에 확인 시각이 없는 것이 하나도 없는지 센다. 교착과 500이 없는지 서버 로그를 본다. 끝나면 만든 스키마만 지운다.
- [ ] **Step 4: DB 문서.** Step 3의 스키마로 다시 캡처하고 `python3 scripts/docs/build_current_database.py --check`.
- [ ] **Step 5: 전체 자동 검증.**

```bash
# 저장소 루트에서 한 줄씩 실행하고 종료 코드를 기록한다
(cd backend && ./gradlew test --console=plain)
(cd frontend && node --test --test-concurrency=1 tests/*.test.mjs)
(cd frontend && npm run build:web)
test -d frontend/dist && ! grep -rq "/api/admin" frontend/dist   # 사용자 묶음. 관리자 묶음은 frontend/dist-admin이다
(cd frontend && npm run build:admin)
node frontend/scripts/frontend-api-contract.mjs --check
node frontend/scripts/api-inventory.mjs --check
python3 scripts/docs/build_third_party_notices.py && git diff --exit-code THIRD_PARTY_NOTICES.md frontend/public/licenses.txt
python3 scripts/docs/build_current_database.py --check
python3 scripts/docs/verify_documentation.py
python3 -B scripts/verify_agent_kit.py
git diff --check
```

- [ ] **Step 6: 화면 확인.** 격리 DB와 `ADMIN_2FA_KEY`를 넣은 로컬 서버에서 설계 8.4의 열 가지를 하나씩 본다.
  - 폭 320·390·600·840·1200px, 라이트·다크·고대비, 키보드만, 포커스 이동, 화면 낭독 이름.
  - 켜기 → 다른 창 401 → 코드 로그인 → 앱 바꾸기 → 복구 코드 다시 받기 → 끄기. 두 창에서 로그인 하나 끊기. 비밀번호 변경과 탈퇴 신청·취소.
  - `ADMIN_2FA_ENABLED=false`로 다시 띄운 서버, 키 없이 띄운 서버.
  - 실제 인증 앱으로 QR을 찍는 확인은 사람이 휴대폰으로 한다. 하지 못했으면 `NOT_RUN`이고, QR을 다른 해독기로 읽어 `otpauthUri`와 같은지 본 결과는 따로 적는다.
  - 데스크톱 앱과 iOS·Android WebView의 실제 User-Agent로 목록 이름이 "데스크톱 앱"·"앱"인지 본다. 하지 못한 플랫폼은 `NOT_RUN`이다.
- [ ] **Step 7: 보안 점검.** `security/SECURITY_POLICY.md`의 PR 점검표를 채운다. 응답·로그·감사·내려받기에서 비밀 값·코드·User-Agent 원문을 찾아 없음을 기록한다.
- [ ] **Step 8: Commit** — `docs: 일반 사용자 2단계 인증과 로그인 목록의 결과와 운영 절차를 기록`

---

## 배포와 되돌리기

이 계획은 배포를 하지 않는다. 배포하는 사람이 확인할 조건은 다음과 같다.

1. 빌드에 `VITE_OPERATOR_NAME`·`VITE_OPERATOR_EMAIL`이 있다. 없으면 이 기능을 운영에 넣지 않는다.
2. `infra/deploy/.env`에 `ADMIN_2FA_KEY`가 있다(스위치를 꺼 둔 서버도).
3. 관리자가 아닌데 등록이 남은 계정을 설계 8.5의 조회로 확인하고, 본인 것이 아니면 두 표에서 지운다.
4. 처리방침 문구를 사용자가 확인했고 Task 13의 두 조건을 만족한다.
5. DB를 백업한 뒤 V23과 서버·웹을 함께 배포한다. `release.sh --rolling`은 쓰지 않는다. 데스크톱·모바일 앱을 다시 만들어 배포한다.
6. 등록한 사용자가 생긴 뒤에는 앞 판으로 되돌리지 않는다. 되돌린 적이 있으면 다시 배포하기 전에 설계 8.6의 SQL로 등록 사용자의 로그인을 끊는다. `login_session`은 남겨 둔다.

## 다른 묶음과의 순서

- 먼저 병합: `fix/admin-account-state`, `fix/refresh-reuse`, history-labor, input-safety, automation-bugreport. Task 1을 시작하기 전에 main을 합치고, `AuthService.rotateOrRevoke`, `session.js`, `AdminService.updateUser`의 마지막 모양을 다시 읽는다.
- `fix/refresh-reuse`가 병합되기 전에 시작하면 Task 2·4의 갱신 쪽이 충돌한다. 기다리지 못하면 그 브랜치 위에서 시작한다.
- input-safety는 `AccountProfile.vue`, `LoginView.vue`, `withdrawal.mjs`, `session.js`, `SettingsService.java`, `UserProfileController.java`를 고친다. automation-bugreport는 `SettingsService`, `AdminService` 생성자, `AccountPurge.OWNED`, `FeatureTestConfig`, `WithdrawalHttpTest`, `auditLog.mjs`를 고친다. 생성자와 `OWNED`는 두 쪽의 줄을 모두 남긴다.
- 계정 복구 묶음은 이 묶음 뒤다. `login_session`, `needsTwoFactor`, `SettingsService.confirmCode`를 그대로 쓴다.
- 처리방침·사전·생성 문서(`docs/api/`, `docs/database/`, 라이선스 고지)·lockfile은 충돌을 손으로 풀지 말고 병합한 뒤 다시 만든다. 처리방침 본문만 줄 단위로 합친다.
