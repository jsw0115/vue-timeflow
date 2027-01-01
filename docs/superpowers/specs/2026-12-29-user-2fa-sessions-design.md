# 일반 사용자 2단계 인증과 로그인 목록 설계

- 작성일: 2026-12-29
- 상태: 구현함(브랜치 `feat/user-2fa-sessions`, 병합 전). 작업자 판단은 2026-12-29 사용자 확정. 처리방침 문구는 새 판에 넣을 때까지 반영하지 않았다.
- 구현 계획: [2026-12-29-user-2fa-sessions](../plans/2026-12-29-user-2fa-sessions.md)
- 기준 커밋: 8ee9cd46
- 결정 번호: DEC-270 ~ DEC-274
- 앞 설계: [관리자 2단계 인증](2026-12-23-admin-2fa-design.md). 그 문서의 비목표였던 일반 사용자 2단계 인증은 DEC-247(`docs/design/12-decisions-and-open-issues.md:1469-1481`)로 범위에 들어왔다.

경로 표기: `J/` = `backend/src/main/java/kr/timebar/diary/`, `F/` = `frontend/src/`.

## 1. 의도, 목표, 제외 범위, 하지 말 것

의도: 일반 사용자가 원하면 비밀번호 뒤에 인증 앱 코드를 한 번 더 확인하게 하고, 내 계정의 로그인을 보고 하나씩 끊을 수 있게 한다.

목표

1. 인증 앱(TOTP) 2단계 인증을 켜고, 앱을 바꾸고, 복구 코드를 다시 받고, 끌 수 있다. 선택 사항이고 기본은 꺼짐이다.
2. 등록 화면에 QR 코드를 보인다. 키 직접 입력과 링크도 남긴다.
3. 인증 앱과 복구 코드를 모두 잃으면 최고 관리자가 본인 확인 뒤 초기화한다.
4. 로그인 목록에 브라우저·운영체제 이름, 로그인 시각, 마지막 이용 시각, 지금 로그인 표시를 보인다.
5. 로그인 하나를 끊으면 그 로그인의 다음 요청부터 거절한다.
6. 보안 화면의 가짜 기기 목록, '새 기기 로그인 알림', '자동 로그아웃', 가짜 2단계 인증 체크를 없앤다.

제외: 문자·메일·푸시 코드와 알림, 패스키, '이 기기 기억하기', 새 기기 알림, 자동 로그아웃, 접속 위치, 비밀번호 찾기, 소셜 로그인 연동.

하지 말 것

- IP를 새 표나 화면에 저장·표시하지 않는다. User-Agent 원문도 저장하지 않는다.
- 비밀 값·코드·복구 코드를 로그, 감사 로그, 내려받기에 넣지 않는다. QR을 외부 서비스로 만들지 않는다.
- 등록한 일반 사용자의 확인을 설정값이나 키 상태 때문에 건너뛰지 않는다.
- 관리자 API 코드와 `/api/admin` 문자열을 사용자 빌드에 넣지 않는다.
- 목록을 '기기'라고 부르지 않는다. 한 줄은 로그인 하나이며 한 브라우저에 여러 개가 있을 수 있다.

## 2. 지금 상태

| 항목 | 상태 | 근거 |
| --- | --- | --- |
| 2단계 확인 대상 | 스위치가 켜진 서버의 관리자만 | `J/auth/AuthService.java:166-181` |
| 확인 없는 갱신·로그인 시작 거절 | 위 대상에 적용 | `J/auth/AuthService.java:191,249` |
| TOTP·암호화·복구 코드 | SHA1·6자리·30초, AES-256-GCM, 10개 | `J/auth/Totp.java`, `J/auth/TwoFactorSecrets.java` |
| 표 | `admin_totp`, `admin_recovery_code`(키는 `user_id`) | `backend/src/main/resources/db/workspace/V17__admin_two_factor.sql` |
| 확인표(challenge) | 10분. 공개 경로 `/api/auth/2fa/{setup,confirm,verify}` | `J/security/JwtTokenProvider.java:32`, `J/security/SecurityConfig.java:34` |
| 관리자 전용 조건 | 확인표, 본인 계정, 초기화 대상 | `J/operations/AdminTwoFactorService.java:172,185`, `J/operations/AdminService.java:187` |
| 키 | 스위치가 꺼지면 암호화기를 만들지 않음 | `J/operations/AdminTwoFactorService.java:63,151-153` |
| 로그인 묶음 | `refresh_token.device_id`는 기기가 아니라 로그인 묶음이며 access 토큰의 `sid`와 같다 | `J/auth/AuthService.java:206-207` |
| 목록·끊기 API | 있음. 화면은 '모두 로그아웃'만 씀 | `J/contract/UserProfileController.java:46-61`, `J/operations/SettingsService.java:191-204` |
| 로그인 성공 응답 | `twoFactor`가 있으면 토큰 대신 `challenge` | `F/features/auth/session.js:142-148` |
| 보안 화면 | 로그아웃·탈퇴만 실제. 기기 목록·보안 옵션은 시연 예시 | `F/views/settings/SettingsSecurityView.vue:19-24,85` |
| 비밀번호 재설정 | 메일이 없어 만들지 않음 | `F/views/auth/PasswordResetView.vue:8-9` |

## 3. 검토한 방식

2단계 인증 저장

| 방식 | 내용 | 장점 | 단점 |
| --- | --- | --- | --- |
| 1. 공통 표로 이름 바꾸기 | V17 표를 `two_factor_*`로 옮김 | 이름이 정확함 | 동작 중인 관리자 보안을 옮기는 일이 생김 |
| 2. 사용자 표를 따로 | `user_totp` 등을 새로 만듦 | 서로 영향이 적음 | 저장·검사 코드가 두 벌, 승격 때 옮겨야 함 |
| 3. 관리자 표를 함께 씀(선택) | `admin_totp`의 `user_id`에 일반 사용자도 저장 | 스키마 변경 없음, 승격·강등에 옮길 것 없음, 탈퇴 정리가 이미 있음 | 표 이름이 내용과 다름 |

3을 고른다. 표와 저장 클래스 첫 줄에 "일반 사용자도 씀"을 적는다.

로그인 목록

| 방식 | 내용 | 판단 |
| --- | --- | --- |
| 1. `refresh_token`에 칸 추가 | 갱신마다 값을 복사 | 행이 갱신마다 바뀌고 지워지므로 로그인 시각 유지가 약함 |
| 2. `login_session` 표(선택) | 로그인 묶음마다 한 줄 | 로그인 시각이 유지되고 갱신 때 마지막 이용 시각만 고침 |
| 3. 지금 API만 화면에 연결 | 스키마 없음 | 어느 로그인인지 알아볼 수 없음 |

## 4. 결정

### 사용자 결정

- 일반 사용자 2단계 인증과 로그인 기기를 만든다(DEC-247).
- 인증 앱 분실은 복구 코드, 그리고 본인 확인 뒤 최고 관리자 초기화로 푼다(DEC-271).
- 등록 화면에 QR 코드를 더한다. DEC-157의 "QR 라이브러리는 더하지 않는다"를 바꾼다(DEC-272).
- 초기화의 본인 확인은 가입 이메일 주소의 요청에 답장해 회신을 받고 가입 시기·닉네임을 맞춰 보는 방식이다(DEC-271).
- 보안 화면의 소셜 로그인 연동 시연 구역은 지운다.

### 작업자 기본값(2026-12-29 사용자 확정)

- 2단계 인증은 선택이며 기본은 꺼짐이다.
- IP는 저장·표시하지 않는다. "Chrome · macOS" 정도의 이름만 둔다(DEC-273).
- 로그인 하나를 끊으면 그 로그인의 다음 요청부터 거절한다(DEC-274).
- 가짜 '새 기기 로그인 알림', '자동 로그아웃', 가짜 기기 목록을 없앤다.

### 작업자 판단

DEC-270 적용 조건과 저장

- 관리자 표를 함께 쓴다(3절 방식 3).
- 확인이 필요한 계정(`needsTwoFactor`): `users.role`이 `ADMIN`이면 스위치 값, 아니면 등록 여부(`secret_enc`가 있음).
- 2단계 인증 판단은 모두 `users.role`을 기준으로 한다(역할 표가 아니다). 적용 조건, `/api/user/2fa`의 관리자 거절, 초기화의 대상 구분(`J/operations/AdminService.java:187`), 사용자 목록의 `twoFactor`(`:339`)와 단추가 모두 같다.
- `ADMIN_2FA_ENABLED=false`는 관리자 계정만 면제한다(관리자 복구용 운영 절차). 등록한 일반 사용자는 그대로 확인한다.
- 암호화 키는 `ADMIN_2FA_KEY`와 고정 SALT를 그대로 쓴다. 이름이나 값을 바꾸면 저장한 암호문을 못 푼다.

| 스위치 | 키(32바이트 이상) | 서버 기동 | 관리자 | 등록한 일반 사용자 | 새 등록 |
| --- | --- | --- | --- | --- | --- |
| 켬 | 있음 | 정상 | 확인 | 확인 | 가능 |
| 켬 | 없음·짧음 | 기동 실패(지금과 같음) | - | - | - |
| 끔 | 있음 | 정상, 경고 | 면제 | 확인 | 일반 사용자 가능 |
| 끔 | 없음·짧음 | 정상, 경고 | 면제 | 확인. 앱 코드는 503, 복구 코드는 통함 | 503 |

- 복구 코드는 해시 비교라 키 없이 확인한다. 확인표 처리에서 "암호화기가 있어야 한다"는 조건(`AdminTwoFactorService.java:161`)을 복구 코드 경로에 걸지 않는다.
- 스위치가 꺼진 동안에는 등록한 계정의 `users.role`을 `USER`에서 `ADMIN`으로 바꾸는 요청만 409로 거절한다. 허용하면 그 계정의 확인이 면제되기 때문이다. 이미 `ADMIN`인 계정의 역할 저장은 막지 않는다. DB를 직접 고치는 경우는 운영 매뉴얼에 적는다.
- 승격: 이미 등록한 인증 앱을 그대로 쓴다. 역할 변경이 로그인을 끊으므로 다음 로그인에서 코드를 받는다.
- 강등: 등록을 지우지 않는다(`J/operations/AdminService.java:171`의 삭제를 없앤다).
- 계정 상태를 `DELETED`로 바꿀 때(`:133`): 관리자 계정은 지금처럼 등록을 지운다. 일반 계정은 등록 행을 남기고 `AccountPurge`가 정리한다.
- 이에 따라 `docs/design/17-admin-console.md:117`의 초기화 절차를 8.1의 운영 매뉴얼 항목과 같게 고친다.
- 틀린 코드 제한(계정별, 5번이면 15분)은 둘로 센다. 로그인의 코드 단계는 `ThrottleKeyType.ADMIN_2FA`, 로그인한 상태의 코드 확인(비밀번호 변경, 탈퇴, 끄기, 앱 바꾸기, 복구 코드 재발급, 관리자 화면의 확인)은 새 값 `CODE_CHECK`(10자, 스키마 변경 없음)다.
- 유효한 복구 코드는 잠겨 있어도 받고 그 제한의 횟수를 푼다. 잠긴 동안의 앱 코드와 틀린 복구 코드는 403이며 횟수를 더하지 않는다. 잠김 감사 `TWO_FACTOR_LOCK`은 두 제한 모두 남긴다. 두 제한으로 나누는 것과 잠긴 동안의 복구 코드 허용은 **지금의 관리자 동작도 바꾼다.**

- 스위치와 키는 따로 본다. 기동 경고, `GET /api/admin/2fa`의 `enabled`(`J/operations/AdminTwoFactorService.java:92-93`), 관리자 설정·확인·복구 코드 경로의 거절(`requireEnabled`, `:151-153`)과 관리자 확인표는 `properties.isEnabled()`를 본다. 비밀 값의 암호화·복호화만 키 유무를 본다. 키를 남기고 스위치를 끈 서버에서도 기동 경고가 남고 관리자 경로는 거절되어야 한다.

DEC-270 민감 작업

- `needsTwoFactor`인 계정은 비밀번호 변경과 탈퇴 신청에 코드(또는 복구 코드)도 필요하다. 재설정 코드 받기와 비밀번호 재설정(두 길)에도 필요하다(계정 복구 설계, DEC-344~349로 더함).
- 2단계 인증 끄기와 앱 바꾸기는 현재 비밀번호와 코드(또는 복구 코드), 복구 코드 재발급은 현재 비밀번호와 앱 코드가 필요하다.
- '이 기기 기억하기'는 만들지 않는다.

DEC-272 QR 라이브러리: `lean-qr` 2.7.4

`npm view`로 본 값(2026-12-29). 압축 뒤 번들 크기는 확인 안 함.

| 후보 | 라이선스 | 푼 크기(바이트) | 런타임 의존성 |
| --- | --- | ---: | --- |
| `lean-qr` 2.7.4 | MIT | 68,780 | 없음 |
| `uqr` 0.1.3 | MIT | 79,278 | 없음 |
| `qrcode` 1.5.4 | MIT | 135,364 | pngjs, yargs, dijkstrajs |
| `qr` 0.7.2 | MIT 또는 Apache-2.0 | 539,239 | 없음 |
| `qrcode-generator` 2.0.4 | MIT | 555,539 | 없음 |
| `@nuintun/qrcode` 5.1.0 | MIT | 511,675 | tslib |

의존성이 없고 가장 작으며 canvas 출력을 기본으로 지원해 `lean-qr`을 고른다. 버전은 lockfile로 고정한다.

DEC-273 로그인 목록 저장

- 로그인 묶음마다 한 줄인 `login_session` 표를 둔다(3절 방식 2, 7.1). 본인이 보는 목록이며, 최고 관리자는 계정 복구의 본인 확인 때만 본다(사용자 결정 2026-12-29, DEC-344~349). 주소는 저장하지 않는다.

## 5. 화면

공통: `TbButton`, `TbField`, `TbModal`, `TbDialog`/`tbConfirm()`, `TbListRow`, `TbBadge`, `TbBanner`, `TbStateView`를 쓴다. 새 색·radius·간격을 만들지 않는다. 터치 영역은 `--hit-min` 이상이고 320px에서 가로 넘침이 없어야 한다.

### 5.1 설정 > 보안·계정

순서: 2단계 인증, 로그인 목록, 로그아웃(`SignOutSection`), 회원 탈퇴(`WithdrawalSection`). 소셜 연동 시연 구역과 그 시연 안내 문구는 지운다(사용자 결정). 지우는 구역을 단언하는 기존 시험이 있으면 함께 고친다.

```text
넓은 화면
2단계 인증                                    [꺼짐]
로그인할 때 인증 앱의 코드를 한 번 더 확인해요.        [켜기]

로그인 목록
Chrome · macOS   [지금 로그인]   로그인 12월 20일 · 마지막 이용 방금
앱 · iOS                         로그인 12월 1일 · 마지막 이용 3일 전     [로그아웃]
알 수 없는 로그인                로그인 시각을 확인할 수 없어요           [로그아웃]
```

```text
390px / 320px                  켜진 상태
2단계 인증        [켜짐]        2단계 인증        [켜짐]
설명(두 줄)                     남은 복구 코드 7개
[켜기]  (폭 100%)               [인증 앱 바꾸기]     (세로로 쌓음)
                                [복구 코드 다시 받기]
로그인 목록                     [2단계 인증 끄기]
Chrome · macOS
[지금 로그인]
마지막 이용 방금
--------------------
앱 · iOS
마지막 이용 3일 전
[로그아웃]
```

상태

| 상태 | 2단계 인증 | 로그인 목록 |
| --- | --- | --- |
| 비로그인 | 구역을 그리지 않음(`SignOutSection`과 같은 방식) | 같음 |
| 로딩 | 400ms 뒤 자리 막대 + 화면 낭독용 문구 | 같음 |
| 오류 | 원인과 "다시 시도". 꺼짐으로 보이지 않음 | "로그인 목록을 불러오지 못했어요" + "다시 시도" |
| 빈 목록 | 해당 없음 | 지금 로그인이 항상 있으므로 빈 목록은 오류로 처리 |
| 잠김 | "코드를 여러 번 틀려 15분 동안 막았어요. 복구 코드는 쓸 수 있어요" | 해당 없음 |
| 비활성 | `available=false`: 켜기 비활성 + 이유 글자 | 끊는 중인 줄만 loading |
| 관리자 계정 | "관리자 계정은 관리자 화면에서 관리해요" (동작 없음) | 일반 계정과 같음 |

- 다른 로그인의 로그아웃은 `tbConfirm()` 뒤에 실행한다. 지금 로그인 줄에는 단추가 없다(아래 `SignOutSection`을 씀).
- 끊은 뒤 줄이 사라지고 `role="status"`로 결과를 알린다. 포커스는 다음 줄의 단추, 없으면 구역 제목으로 옮긴다.

### 5.2 켜기·바꾸기·끄기 (`TbModal`, 좁은 화면은 전체 화면)

```text
1 확인   현재 비밀번호 [        ]  (바꾸기면 코드도)                [다음]
2 등록   [QR]   키: ABCD EFGH ...  [복사]   [인증 앱에서 열기]
         앱에 표시된 6자리 [      ]                               [켜기]
3 보관   복구 코드 10개  [복사]   [ ] 복구 코드를 저장했어요        [완료]
```

- 2·3단계는 기존 `F/features/auth/TwoFactorSetup.vue`를 쓰고 QR을 더한다. 관리자 등록 화면에도 같이 보인다.
- QR은 브라우저에서 `otpauthUri`로 canvas에 그린다. 테마와 상관없이 흰 바탕에 검은 점, 둘레 4칸 여백(다크·고대비에서도 읽히게 하는 예외). canvas에는 `role="img"`와 접근 이름을 준다. 라이브러리 옵션 이름은 구현 때 확인한다.
- 같은 휴대폰에서는 QR을 찍을 수 없으므로 "인증 앱에서 열기" 링크와 키 복사를 QR과 같은 수준으로 보인다.
- 2단계에 안내: "이 계정은 최신 버전의 앱에서만 로그인할 수 있어요."
- 1단계(켜기)에는 계정 이메일을 보이고 그 아래에 "초기화 요청은 이 주소에서 온 것만 받아요"를 둔다.
- 3단계는 저장 표시 전에는 닫기 전에 확인한다. 닫혀도 2단계 인증은 켜진 상태이며 복구 코드를 다시 받을 수 있다.
- 끄기: `TbModal`에서 비밀번호와 코드를 받고 확인 단추는 destructive. 끄면 다른 로그인이 끊긴다는 안내를 확인 단추 위에 둔다. 화면 위의 끄기 단추는 ghost.

### 5.3 로그인, 비밀번호 변경, 탈퇴

- 로그인 코드 단계는 기존 `TwoFactorCode.vue`를 그대로 쓴다. 아래에 "인증 앱과 복구 코드를 모두 잃었어요"를 펼치면 안내와 `OperatorContact`를 보인다. 로그인하지 않고도 보여야 한다.
- 복구 코드가 적거나 틀린 코드가 있었다는 기존 경고(`F/views/auth/LoginView.vue:92-93,130-131`)를 함께 쓴다.
- 비밀번호 변경(`F/components/account/AccountProfile.vue`)과 탈퇴(`WithdrawalSection.vue`)는 `required=true`이면 코드 칸과 "복구 코드 쓰기" 전환을 보인다.

키보드: 모달은 포커스를 가두고 닫으면 연 단추로 돌린다. 코드 칸은 `inputmode="numeric"`, `autocomplete="one-time-code"`, 자동 제출 없음. 오류는 `aria-describedby`와 `aria-invalid`로 연결한다.

### 5.4 문구

| 한국어 | 영어 |
| --- | --- |
| 2단계 인증 | Two-step verification |
| 로그인할 때 인증 앱의 코드를 한 번 더 확인해요. | We ask for a code from your authenticator app when you sign in. |
| 켜기 / 꺼짐 / 켜짐 | Turn on / Off / On |
| 인증 앱 바꾸기 | Change authenticator app |
| 복구 코드 다시 받기 | Get new recovery codes |
| 2단계 인증 끄기 | Turn off two-step verification |
| 인증 앱으로 QR 코드를 찍어 주세요. | Scan this QR code with your authenticator app. |
| 인증 앱에 등록할 QR 코드 | QR code for your authenticator app |
| 이 계정은 최신 버전의 앱에서만 로그인할 수 있어요. | You can sign in to this account only with the latest app version. |
| 인증 앱과 복구 코드를 모두 잃었어요 | I lost my authenticator app and recovery codes |
| 가입한 이메일 주소로 운영자에게 알려 주세요. 본인 확인 뒤 초기화해요. | Contact the operator from your sign-up email. We reset it after verifying it is you. |
| 로그인 목록 | Where you're signed in |
| 지금 로그인 | This sign-in |
| 앱 / 데스크톱 앱 / 알 수 없는 로그인 | App / Desktop app / Unknown sign-in |
| 로그인 시각을 확인할 수 없어요 | Sign-in time unavailable |
| 마지막 이용 | Last used |
| 이 로그인을 끊을까요? | Sign out this session? |
| 다시 쓰려면 그곳에서 로그인해야 해요. | You'll need to sign in there again. |
| 2단계 인증을 켰어요. 다른 곳의 로그인은 모두 끊었어요. | Two-step verification is on. All other sessions were signed out. |
| 2단계 인증을 껐어요. 다른 곳의 로그인은 모두 끊었어요. | Two-step verification is off. All other sessions were signed out. |
| 초기화 요청은 이 주소에서 온 것만 받아요 | We only accept reset requests sent from this address. |
| 코드를 여러 번 틀려 15분 동안 막았어요. 복구 코드는 쓸 수 있어요 | Too many wrong codes. Try again in 15 minutes, or use a recovery code. |

## 6. API

모두 기존 `ApiResponse` 형식. `/api/user/**`는 로그인 필요, 본인 것만. 본문은 정해진 칸만 받는다(`FeatureInput.keys`). `currentPassword`는 72자 이하이고 받은 그대로 비교한다. `code`와 `recoveryCode`는 둘 중 하나만 보낸다.

### 6.1 2단계 인증(일반 사용자)

| 메서드·경로 | 요청 | 응답 | 거절 |
| --- | --- | --- | --- |
| `GET /api/user/2fa` | - | `enrolled, required, available, managedByAdmin, recoveryLeft, locked` | - |
| `POST /api/user/2fa/setup` | `currentPassword`, 등록돼 있으면 `code` 또는 `recoveryCode` | `key, otpauthUri`(기존 `TwoFactorSetup`) | 400, 403 잠김, 409 관리자, 503 키 없음 |
| `POST /api/user/2fa/confirm` | `code` | `accessToken, refreshToken, recoveryCodes` + `tb_device` 쿠키 | 400, 401, 409 |
| `POST /api/user/2fa/recovery-codes` | `currentPassword, code` | `recoveryCodes` | 400, 403, 409 |
| `POST /api/user/2fa/disable` | `currentPassword`, `code` 또는 `recoveryCode` | `accessToken, refreshToken` + `tb_device` 쿠키 | 400, 403, 409 |

- 관리자 계정(`users.role=ADMIN`)은 `GET` 말고는 409다. 관리자 쪽의 10분 재확인 규칙을 이 경로로 대신할 수 없어야 한다.
- 비밀번호·코드가 틀리면 400이다. 401은 화면이 갱신 뒤 다시 보내 두 번 세므로 쓰지 않는다(`AdminTwoFactorService.java:295`와 같은 이유).
- 비밀번호 실패는 `PASSWORD`, 코드 실패는 `CODE_CHECK` 제한으로(`GET`의 `locked`도 이 값) 세고 오류에도 커밋한다(`noRollbackFor`).
- `confirm`은 한 트랜잭션에서 등록, 계정 버전 올림, 모든 로그인 폐기, 확인 시각(`a2`)이 있는 새 로그인 발급을 한다(`AdminTwoFactorService.java:114-121`과 같음). 화면은 `passwordChange.mjs`처럼 토큰을 바꿔 끼운다.
- `disable`은 한 트랜잭션에서 비밀 값·복구 코드 삭제, 계정 버전 올림, 모든 로그인 폐기, `a2` 없는 새 로그인 발급을 한다. 다른 로그인은 끊기고 지금 화면은 토큰을 바꿔 끼운다.
- 앱 바꾸기는 `setup`이 새 값을 `pending_enc`에만 두므로 `confirm` 전까지 예전 앱이 통한다.
- 중복 요청: `setup`을 다시 부르면 대기 값이 바뀌고 앞 QR은 통하지 않는다. `confirm`의 두 번째 요청은 앞 토큰이 무효라 401이다. 응답을 못 받았으면 다시 로그인해 앱 코드로 들어온 뒤 복구 코드를 다시 받는다.
- 동시 수정: 모든 변경은 `users` 행을 먼저 잠그고 `users → login_throttle → admin_totp → refresh_token → login_session` 순서를 지킨다(`J/auth/UserRowLock.java:7-13`). 로그인한 요청은 잠근 뒤 로그인이 살아 있는지 다시 본다.
- 감사 로그: 등록, 잠김, 복구 코드 재발급은 기존 동작 이름을 쓰고 `TWO_FACTOR_DISABLE`을 더한다. 일반 사용자의 코드 확인 성공(`TWO_FACTOR_VERIFY`, `AdminTwoFactorService.java:226`)은 남기지 않는다. 로그인마다 관리자 감사 로그에 쌓이지 않게 한다.

### 6.2 로그인 흐름

- 응답 모양은 바꾸지 않는다. 등록한 일반 사용자는 `twoFactor:"code"`와 `challenge`를 받는다. `"setup"`은 관리자에게만 준다.
- `/api/auth/2fa/verify`는 관리자(스위치 켬) 또는 등록한 일반 사용자를 받는다. `setup`·`confirm`은 관리자 확인표만 받는다.
- 로그인·확인표 트랜잭션은 `READ_COMMITTED`다. 코드를 물을지는 계정을 잠근 뒤에 읽은 등록 여부로 정해야 한다. `AdminTwoFactorStore`를 읽는 다른 트랜잭션도 같다.
- 권한: 필터가 붙이는 2단계 확인 권한은 `ADMIN` 역할에만 붙인다(`J/security/JwtAuthenticationFilter.java:59-66`).

### 6.3 비밀번호 변경과 탈퇴

- `PUT /api/user/password`, `POST /api/user/withdrawal`에 선택 칸 `code`, `recoveryCode`를 더한다.
- 확인 순서: 현재 비밀번호, 새 비밀번호 규칙 등 다른 조건, 마지막에 코드. 코드는 통하면 다시 쓸 수 없으므로 뒤에서 거절될 요청에 써 버리지 않는다.
- `needsTwoFactor`인데 둘 다 없으면 400 "인증 앱 코드를 입력해 주세요".
- 두 작업(`J/operations/SettingsService.java:148`)과 그 바깥 트랜잭션은 `READ_COMMITTED`로 지정한다.

### 6.4 로그인 목록

| 메서드·경로 | 응답 |
| --- | --- |
| `GET /api/user/sessions` | `[{ id, client, platform, signedInAt, lastSeenAt, current }]` |
| `DELETE /api/user/sessions/{id}` | 204. 남의 것·없는 것은 404 |
| `DELETE /api/user/sessions` | 모두 로그아웃하고 요청한 브라우저에 새 기기 표시를 준다(DEC-344~349로 바뀜) |

- 목록의 기준은 살아 있는 `refresh_token` 묶음(폐기 안 됨, 만료 안 됨)이고 `login_session`을 붙인다. 묶음마다 한 줄, 묶음이 없는 옛 행은 행마다 한 줄이다.
- `id`는 지금처럼 `refresh_token` 행 ID다. 갱신으로 바뀐 옛 ID로 끊어도 그 묶음이 끊긴다(`SettingsService.java:198-203`).
- `current`는 묶음이 요청 토큰의 `sid`와 같은지다. 정렬은 지금 로그인, 그다음 마지막 이용 순.
- 지금 응답의 `deviceId, createdAt, expiresAt, lastUsedAt`은 뺀다. 화면에서 쓰는 곳을 찾지 못했다.
- `client`: `CHROME, SAFARI, EDGE, FIREFOX, SAMSUNG, OPERA, APP, DESKTOP, OTHER`. `platform`: `MACOS, WINDOWS, LINUX, ANDROID, IOS, IPADOS, CHROMEOS, OTHER`. 화면이 이름으로 바꾼다.
- 서버가 User-Agent에서 위 값만 뽑는다. 새 요청 헤더는 만들지 않는다. `Electron/`은 데스크톱 앱, Android WebView(`; wv`)와 Safari 표시가 없는 iOS WebKit은 앱이다. iPadOS의 데스크톱 모드는 macOS로 보일 수 있다. 판별 못 하면 `OTHER`.

### 6.5 끊은 로그인의 거절

- 끊거나 로그아웃한 로그인의 access 토큰은 다음 요청부터 401이어야 한다.
- 이미 열린 채팅 연결도 60초 안에 닫혀야 하고, 다시 열 수 없어야 한다.

### 6.6 최고 관리자 초기화

`POST /api/admin/users/{id}/2fa-reset` `{ currentPassword }`를 일반 사용자에게도 연다.

- 최고 관리자만, 자기 계정은 409, 요청자의 현재 비밀번호 필수(DEC-195 방식), 감사 로그 `TWO_FACTOR_RESET`.
- 대상의 비밀 값·복구 코드를 지우고 코드 잠금(`ADMIN_2FA`, `CODE_CHECK`)을 풀고 계정 버전을 올려 모든 로그인을 폐기한다.
- 본인 확인: 요청은 가입 이메일 주소에서 온 것만 받는다. 일반 사용자는 처리 전에 대상의 `TWO_FACTOR_LOCK` 감사 행을 본다. 비밀번호 유출이 의심되면 초기화하지 않고 계정을 정지한다.
- 일반 사용자이고 등록이 없으면 409. 관리자 대상의 동작은 지금과 같다.
- 임시 비밀번호 발급과 72시간 간격을 두고, 초기화 시각을 `account_recovery`에 남긴다(계정 복구 설계).
- 스위치가 꺼져 있어도 동작해야 한다. 초기화와 그 안의 본인 확인에서 "암호화기 필요" 조건을 뺀다(`AdminTwoFactorService.java:138,182`).
- 일반 사용자는 초기화 뒤 비밀번호만으로 로그인한다. 관리자 화면의 완료 문구를 대상에 따라 나눈다: 관리자 "다음에 로그인할 때 다시 등록해요", 일반 "비밀번호만으로 로그인돼요. 비밀번호를 바꾸고 다시 켜도록 안내해 주세요."
- 사용자 목록 응답의 `twoFactor`(`AdminService.java:339`)는 일반 사용자에게는 등록했을 때만 `true`를 준다. `role`(`users.role`, `:338`에 이미 있음)로 판단하며 단추 조건은 "관리자이고 스위치 켬" 또는 "일반 사용자이고 `twoFactor===true`"다. 등록 ID는 보이는 쪽의 계정만 조회한다(`:66`).

본인 확인 절차(운영 매뉴얼에 적음): 가입 이메일 주소에서 온 요청을 받고, 운영자가 그 주소로 답장해 회신을 다시 받고, 가입 시기와 닉네임을 맞춰 본다. 메일은 운영자가 자기 메일 도구로 보낸다. 확신할 수 없으면 초기화하지 않는다.

## 7. 저장

### 7.1 새 표 (`db/workspace/V23__login_session.sql`)

```sql
CREATE TABLE login_session (
    user_id       VARCHAR(36)  NOT NULL,
    family_id     VARCHAR(128) NOT NULL,   -- refresh_token.device_id
    client        VARCHAR(20)  NOT NULL,
    platform      VARCHAR(20)  NOT NULL,
    created_utc   DATETIME(6)  NULL,       -- 배포 전부터 있던 로그인은 비움
    last_seen_utc DATETIME(6)  NOT NULL,
    PRIMARY KEY (user_id, family_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

- 정렬 규칙은 `refresh_token`(`db/core/V3__safe_core_schema.sql:13-20`)과 같아야 붙여 읽을 수 있다. H2 시험에서 이 문법이 도는지 확인한다.
- 2단계 인증은 새 표가 없다.
- 쓰는 곳: 새 로그인(`startSession`)은 한 줄 추가, 갱신(`refresh`)은 `last_seen_utc` 갱신. 관리자 재확인(`renewSession`)은 `created_utc`를 건드리지 않는다. `users` 잠금 안에서 먼저 읽고 INSERT 또는 UPDATE한다(IMP-057의 빈 구간 잠금을 피함).
- 마지막 이용 시각은 갱신할 때만 바뀌므로 최대 access 수명(기본 15분)만큼 늦다.

배포 전부터 있던 로그인: 표에 줄이 없으므로 "알 수 없는 로그인 / 로그인 시각을 확인할 수 없어요"로 보인다. 다음 갱신 때 줄이 생겨 이름과 마지막 이용이 채워지고 로그인 시각은 비워 둔다. `refresh_token`의 생성 시각은 마지막 갱신 시각이므로 로그인 시각으로 보이지 않는다.

### 7.2 보관, 삭제, 내려받기, 백업

- `login_session`: 그 묶음의 `refresh_token` 행이 모두 지워지면 함께 지운다. 지금 토큰 정리(만료 30일 뒤, `J/operations/AccountPurge.java:33,89`)와 같은 예약 작업에서 처리한다.
- 비밀 값·복구 코드: 끄기, 초기화, 계정 삭제까지 보관.
- 계정 삭제: `AccountPurge`의 `OWNED`(`:35-58`)에 `login_session` 추가. `admin_totp`, `admin_recovery_code`는 이미 있다.
- 내려받기: 비밀 값·해시는 넣지 않는다. 로그인 목록도 넣지 않는다(작업자 판단, 화면에서 볼 수 있음).
- 백업: DB 덤프에는 암호화한 비밀 값과 해시만 있고 키는 없다. 키를 바꾸거나 잃으면 일반 사용자의 앱 코드도 통하지 않는다(복구 코드 또는 초기화). 운영 매뉴얼에 적는다.

### 7.3 개인정보 문구 (`F/components/LegalDocument.vue`, 문구는 사용자 승인 필요)

- 수집: 로그인할 때 브라우저·운영체제 이름, 로그인 시각, 마지막 이용 시각. 2단계 인증을 켤 때 인증 앱 키(암호화)와 복구 코드(되돌릴 수 없는 값).
- 목적: 계정 보호와 로그인 관리.
- 보관: 로그인 기록은 만료 30일 뒤까지, 2단계 인증 정보는 끄거나 계정이 지워질 때까지.
- IMP-068 (1)의 `tb_device` 쿠키 안내를 함께 넣는다.
- 판은 네 설계 공통 규칙을 따른다: 배포일이 v2.6 시행일(2027-01-01) 전이고 v2.6 동의를 받은 운영 계정이 없으면 v2.6 본문에 넣는다. 그 밖에는 새 판 번호와 시행일을 사용자가 정하고 `LegalDocument.vue:17`, `J/auth/LegalEdition.java:6`, 사전, 판 문자열을 고정한 시험을 함께 고친다. 판은 한 번만 올린다.
- 처리방침 판을 올릴 때 기존 동의 처리 방식은 확인 안 함.

## 8. 파일, 시험, 수용 기준, 배포

### 8.1 고칠 파일

백엔드

- `J/auth/AuthService.java`: 적용 조건, 격리 수준, 목록 줄 쓰기.
- `J/auth/AdminTwoFactorStore.java`: 주석, 쪽 단위 등록 조회.
- `J/operations/AdminTwoFactorService.java`: 확인표 대상, 키 조건 분리, 초기화.
- 새 일반 사용자 2단계 인증 서비스·컨트롤러(`/api/user/2fa`). 코드 확인·횟수 로직은 관리자 것과 한 곳에서 함께 쓰게 뽑는다.
- `J/operations/SettingsService.java`, `WithdrawalService.java`, `AdminService.java`, `AccountPurge.java`.
- `J/auth/ThrottleKeyType.java`(`CODE_CHECK`).
- `J/security/JwtAuthenticationFilter.java`(6.5), `SecurityConfig.java`(사용자 경로는 로그인 필요, 공개 목록 변경 없음).
- 새 `login_session` 저장 클래스, `V23__login_session.sql`, `backend/licenses.txt`는 변화 없음.

프런트엔드

- `frontend/package.json`·lockfile: `lean-qr`.
- `F/features/auth/TwoFactorSetup.vue`(QR), `twoFactor.mjs`(관리자 전용 문구 확인), `passwordChange.mjs`.
- `F/views/settings/SettingsSecurityView.vue`: 가짜 목록·옵션 제거, 새 구역 둘(`F/components/account/`의 새 컴포넌트, API는 `F/features/account/`). `features/admin`을 가져오지 않는다.
- `F/views/auth/LoginView.vue`(분실 안내), `components/account/AccountProfile.vue`, `WithdrawalSection.vue`, `features/account/withdrawal.mjs`.
- `F/views/admin/AdminUsersView.vue`(단추 조건·문구), `F/features/admin/auditLog.mjs`(`TWO_FACTOR_DISABLE`).
- `F/features/i18n/dictionary.mjs`: 5.4 문구. `personas.mjs`: 해당 없음(새 화면 경로·메뉴 없음).
- `F/components/LegalDocument.vue`.

공통·문서

- `frontend/scripts/frontend-api-contract.mjs`(새 경로, 비밀번호·탈퇴 칸, 세션 응답, 초기화 설명)와 `docs/api/`.
- 라이선스: `python scripts/docs/build_third_party_notices.py`로 `THIRD_PARTY_NOTICES.md`와 `frontend/public/licenses.txt`를 다시 만든다. `docs/policy/open-source-licenses.md`도 맞춘다.
- `docs/database/current-database.md`, `docs/design/17-admin-console.md:114-117`, `docs/planning/requirements.md:36`, 결정 문서 12(구현 때).
- `docs/operations/runbook.md`(`:258` 절). 아래 SQL은 실행해 확인하지 않았다.
  - 스위치는 일반 사용자에게 적용되지 않는다. 로그인과 로그인한 상태의 잠금은 따로 세고, 유효한 복구 코드는 잠겨 있어도 통한다(`:304` 고침).
  - 첫 관리자 SQL(`:272`)에 `auth_version = auth_version + 1`을 더한다.
  - '삭제하면 등록은 지워지고'(`:314`)는 관리자 계정에만 해당한다고 고친다.
  - 키 교체(`:363-382`): 비상 조치로만 적는다. 두 `DELETE`는 `WHERE user_id COLLATE utf8mb4_unicode_ci IN (SELECT id FROM users WHERE role = 'ADMIN')`로 관리자에 한정한다. 일반 사용자는 복구 코드로 로그인해 앱을 바꾼다(로그인과 바꾸기에 하나씩 든다). 코드가 없거나 모자라면 개별 초기화한다.
  - '비밀번호가 샌 것 같을 때'(`:312-338`), 관리자: 역할을 뺀 뒤 휴대폰을 잃었거나 등록한 앱·복구 코드가 본인 것인지 확실하지 않으면 **비밀번호를 바꾸기 전에** 2단계 인증 행을 지운다(지금 4번을 2번 앞으로). 화면에서 뺀 경우도 같다. 역할을 다시 주기 전에 등록된 앱이 본인 것인지 확인한다.
  - 같은 절, 일반 사용자: 먼저 `TWO_FACTOR_LOCK` 감사 행을 본다. 유출이 의심되면 초기화하지 않고 정지한다.
  - 초기화의 본인 확인, 8.5의 배포 전 확인, 8.6의 배포·되돌리기 규칙.

### 8.2 깨질 수 있는 기존 시험

- `security/AdminTwoFactorHttpTest`: 강등 때 등록 삭제, 일반 계정 초기화 409, 초기화·확인표 조건, 코드 잠금과 잠긴 동안의 복구 코드.
- `auth/AdminTwoFactorStoreTest`: 등록 ID 조회 모양.
- `auth/LoginSessionHttpTest`와 세션 응답 칸을 보는 시험.
- `operations/AccountSecurityTest`, `PasswordChangeThrottleTest`
- 시험이 `createAccessToken`을 직접 부르는 곳(`ChatStreamErrorTest`, `ChatConnectionTest`, `AccountSecurityTest` 등)은 `sid`를 넘기지 않는다.
- 프런트: `admin-two-factor.test.mjs`, API 계약 검사. `user-build-no-admin.test.mjs`는 그대로 통과해야 한다.

### 8.3 새 시험

- 백엔드: 4절 키·스위치 표의 네 줄(키가 있고 스위치를 끈 때의 경고·`enabled=false`·관리자 경로 거절 포함), 등록·확인·끄기 뒤 다른 로그인 401, 끄기 뒤 `a2` 없는 새 로그인, 두 잠금이 따로 셈, 잠긴 동안 복구 코드 통과, 일반 계정 `DELETED` 뒤 등록 행 유지와 `AccountPurge` 정리, `USER`에서 `ADMIN`으로만 409, 등록과 로그인이 동시에 와도 확인 없는 토큰이 나오지 않음(MySQL), 복구 코드 1회용, 잠김, 관리자 계정의 사용자 경로 409, 스위치 끔에서 등록자 역할 부여 409, 끊은 로그인·로그아웃의 다음 요청 401, 남의 세션 404, 배포 전 로그인의 목록 모양, User-Agent 분류표, 정리와 탈퇴 삭제, 초기화 권한·감사·폐기, V23 적용과 붙여 읽기(MySQL 8.4).
- 프런트: 보안 화면의 상태별 표시, 코드 칸이 `required`일 때만 보임, QR이 네트워크 요청 없이 그려짐.

### 8.4 수용 기준

1. 2단계 인증을 켜지 않은 일반 사용자의 로그인 화면과 응답은 지금과 같다.
2. 켜면 지금 로그인은 유지되고 다른 로그인은 다음 요청부터 401이며, 다음 로그인은 코드를 요구한다.
3. `ADMIN_2FA_ENABLED=false`로 다시 띄워도 등록한 일반 사용자는 코드를 요구받는다.
4. 키 없이 띄우면 등록한 사용자는 복구 코드로만 들어오고, 비밀번호만으로는 토큰을 받지 못한다.
5. 등록 화면의 QR을 실제 인증 앱 한 개 이상으로 찍어 나온 코드가 통한다(다크·고대비 포함).
6. 로그인 하나를 끊으면 그 창의 다음 요청이 로그인 화면으로 간다. 다른 로그인은 그대로다.
7. `login_session`과 `GET /api/user/sessions` 응답에 IP와 User-Agent 원문이 없다.
8. 보안 화면에 가짜 기기 목록, 새 기기 알림, 자동 로그아웃이 없다.
9. 320·390·600·840·1200px와 키보드만으로 5절의 흐름이 끝난다.
10. 로그인하지 않은 상태의 코드 단계에서 운영자 연락처가 보인다.

### 8.5 배포 전 조건

- 빌드에 `VITE_OPERATOR_NAME`, `VITE_OPERATOR_EMAIL`이 있다. 로그인하지 못하는 사용자는 앱에서 문의할 수 없으므로 연락처가 없으면 이 기능을 운영 배포에 넣지 않는다. 코드가 막는 조건이 아니라 배포 조건이라 개발·시연에서는 켤 수 있다.
- `infra/deploy/.env`에 `ADMIN_2FA_KEY`가 있다(스위치를 꺼 둔 서버도).
- 관리자가 아닌데 등록이 남은 계정을 나열해 본인 것인지 확인하고 지운다(남겨 두면 배포 뒤 그 계정에 코드를 묻는다). `admin_totp`와 `admin_recovery_code` 두 표에서 지운다.

  ```sql
  SELECT u.id, u.email, u.st FROM users u
  JOIN admin_totp t ON t.user_id COLLATE utf8mb4_unicode_ci = u.id
  WHERE u.role <> 'ADMIN' AND t.secret_enc IS NOT NULL;
  ```

- 개인정보 문구를 사용자가 승인했다.
- 운영 DB에 V23 적용은 따로 요청받는다. 병합 순서는 V22(알림·버그 제보) → V23. 낮은 번호가 나중에 병합되면 Flyway 검증이 깨진다.

### 8.6 배포와 되돌리기

1. DB 백업, V23 적용, 서버와 웹을 함께 배포. 이번에는 `release.sh --rolling`을 쓰지 않는다(두 판이 함께 뜨면 안 된다).
2. 데스크톱·모바일 앱을 다시 만들어 배포.

옛 앱: 코드 단계가 없던 2026-12-26(`794e1e17`) 전의 `login()`은 응답을 그대로 세션에 저장한다(`session.js`의 `login` → `save(next)`). 등록 계정은 `userId`와 토큰이 비어 있어 로그인되지 않고, 화면이 어떻게 안내하는지는 확인 안 함. 그 뒤의 빌드는 `twoFactor` 분기가 있어 코드 단계로 간다(관리자용 문구가 섞이는지 확인 안 함). 영향은 2단계 인증을 켠 사용자와 스위치를 켠 서버의 관리자에게 있다. 코드 칸이 없는 옛 빌드에서는 이들의 비밀번호 변경과 탈퇴 신청이 400이 되므로 앱을 새 판으로 올려야 한다.

되돌리기: 등록한 사용자가 있으면 이전 판으로 되돌리지 않는다. `login_session` 표는 남겨 둔다. V23이 적용된 DB에서 이전 서버의 Flyway 검증이 통하는지는 확인 안 함.

그래도 되돌린 적이 있으면 다시 배포하기 전에 등록 사용자의 로그인을 끊는다.

```sql
UPDATE users u JOIN admin_totp t ON t.user_id COLLATE utf8mb4_unicode_ci = u.id
SET u.auth_version = u.auth_version + 1
WHERE u.role <> 'ADMIN' AND t.secret_enc IS NOT NULL;
```

## 9. 남은 확인(구현 때)

- `session.js:174` 부근의 "로그아웃과 함께 기다리는 작업"이 로그아웃 직후 401이 되지 않는지. 되면 그 작업을 로그아웃 앞에 끝낸다.
- 관리자 앱·채팅에서 access 토큰을 쓰는 다른 경로가 같은 필터를 지나는지.
- `TwoFactorSetup.vue`, `TwoFactorCode.vue`, `twoFactor.mjs`에 관리자 전용 문구가 있는지.
- Electron·WebView의 실제 User-Agent 값.
- `lean-qr`의 canvas 옵션과 번들 크기, `frontend` CSP에 걸리는 것이 없는지.
- `.omd/preferences.md`의 대기 항목과 화면 설계가 어긋나지 않는지.
- 로컬 개발 스키마(`db/chat-local-core/V1__isolated_local_core.sql:13-20`)의 `refresh_token`과 V23의 정렬 규칙이 같아 붙여 읽히는지.
- 소셜 연동 시연 구역을 지울 때 함께 쓰이지 않게 되는 코드·사전 항목.
