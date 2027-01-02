# API 상세 명세

공통 응답·동시성·시간·기능별 동작은 [기능 규약](README.md)을 따른다. 아래 요청 필드는 실제 컨트롤러·FeatureInput·Java DTO에서 생성하며 조건부 검증은 각 schema 설명과 규약을 함께 적용한다. 예전 /api/v1 목표 계약과 혼용하지 않는다.

## GET /api/admin/2fa

인증은 JWT + ADMIN이며 소스는 AdminTwoFactorController.java다. 성공 HTTP는 200다.

확인한 지 오래돼도 부른다(428 없음). locked는 관리자 화면의 코드 확인 제한이다(로그인의 코드 단계 제한은 넣지 않는다). 끈 서버는 enabled=false, locked=false, recoveryLeft=0이다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/admin/2fa/confirm

인증은 JWT + ADMIN이며 소스는 AdminTwoFactorController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| code | string | 예 | 길이 ≤ 200 |

인증 앱 바꾸기의 끝. 이 계정의 모든 로그인을 끊고 이 응답의 토큰 한 쌍과 tb_device 쿠키, 새 복구 코드 10개를 준다(예전 복구 코드는 무효). 코드가 틀리면 400, 시작한 등록이 없으면 409다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/admin/2fa/recovery-codes

인증은 JWT + ADMIN이며 소스는 AdminTwoFactorController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| password | string | 예 | 길이 ≤ 200 |

복구 코드 10개를 새로 만든다(예전 것은 모두 무효). 10분 안에 코드를 확인했고 현재 비밀번호가 맞아야 한다(DEC-187). 비밀번호가 틀리면 400, 5번이면 15분 403이며 횟수는 앱 바꾸기와 같다. 등록 전이면 409다. 토큰과 쿠키는 주지 않는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/admin/2fa/setup

인증은 JWT + ADMIN이며 소스는 AdminTwoFactorController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| password | string | 예 | 길이 ≤ 200 |

인증 앱 바꾸기의 시작. 10분 안에 코드를 확인했고 현재 비밀번호가 맞아야 한다. 비밀번호가 틀리면 400, 5번이면 15분 403이며 비밀번호 변경·탈퇴 신청·복구 코드 재발급·계정 만들기·역할 바꾸기·계정 삭제·관리자 계정 복구·2단계 인증 초기화·임시 비밀번호 발급과 횟수를 함께 센다. 새 앱의 코드를 확인할 때까지 예전 앱이 통한다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/admin/2fa/verify

인증은 JWT + ADMIN이며 소스는 AdminTwoFactorController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| code | string | 아니오 | 길이 ≤ 200 |
| recoveryCode | string | 아니오 | 길이 ≤ 200 |

code(인증 앱의 6자리)와 recoveryCode(복구 코드) 중 하나만 보낸다. 둘 다 있거나 없으면 400이다.

코드를 다시 확인한다. 같은 로그인의 앞 토큰을 끝내고 새 확인 시각의 한 쌍을 준다(교체된 토큰에 120초 유예는 없다). 틀리면 400, 5번 틀리면 15분 403이다(그동안에도 맞는 복구 코드는 통하고 제한을 푼다). 횟수는 로그인의 코드 단계와 따로 세고 POST /api/admin/2fa/confirm과 함께 센다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/admin/audit

인증은 JWT + ADMIN이며 소스는 AdminController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |
| query | q | String | 아니오 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/admin/billing/{id}/refund

인증은 JWT + ADMIN이며 소스는 IntegrationController.java다. 제공자 연동 경계. 실행 요청은 503이며 조회는 미연결 상태를 반환한다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/admin/billing/{id}/retry

인증은 JWT + ADMIN이며 소스는 IntegrationController.java다. 제공자 연동 경계. 실행 요청은 503이며 조회는 미연결 상태를 반환한다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/admin/content

인증은 JWT + ADMIN이며 소스는 AdminController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |
| query | q | String | 아니오 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/admin/content

인증은 JWT + ADMIN이며 소스는 AdminController.java다. 성공 HTTP는 201다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| body | string | 예 | 길이 ≤ 20000 |
| kind | string | 예 | 길이 ≤ 200 |
| where | string 또는 null | 아니오 | 기능 규약 참조 |
| live | boolean 또는 null | 아니오 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/admin/content/{id}

인증은 JWT + ADMIN이며 소스는 AdminController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/admin/content/{id}

인증은 JWT + ADMIN이며 소스는 AdminController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| body | string | 예 | 길이 ≤ 20000 |
| kind | string | 예 | 길이 ≤ 200 |
| where | string 또는 null | 아니오 | 기능 규약 참조 |
| live | boolean 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 예 | 최소 1 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/admin/home

인증은 JWT + ADMIN이며 소스는 AdminHomeController.java다. 성공 HTTP는 200다.

관리자 첫 화면의 수. 관리자 역할이면 누구나 부르고, 역할에 없는 칸은 응답에 없다. mentorApplications는 ADMIN_MENTOR_REVIEW, reports·overdueTickets·openBugs·newPosts와 weekly(7일)는 ADMIN_OPS, recentAudit(최근 5건, 본인이 한 RESET_CODE_ISSUE·PASSWORD_RESET 제외)는 ADMIN_SYSTEM이고 SUPER_ADMIN은 모두 받는다. reports는 커뮤니티·채팅·이용자 신고와 선배 신고의 대기 합, overdueTickets는 답변 완료가 아닌 48시간 넘은 문의다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/admin/mentor/applications

인증은 JWT + ADMIN이며 소스는 MentorReviewController.java다. 성공 HTTP는 200다.

대기 중인 선배 인증 신청(오래된 순). 선배 심사 관리자와 최고 관리자만. revokedBefore는 그 계정의 지난 자격 해제 횟수다. 증빙은 이름과 크기만 준다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/admin/mentor/applications/{id}

인증은 JWT + ADMIN이며 소스는 MentorReviewController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| action | string | 예 | APPROVE/REJECT |
| reason | string | 아니오 | 길이 ≤ 500 · REJECT에서 필수. 앞뒤 공백은 잘라 낸다. 줄바꿈·제어·서식 문자가 있거나 보이는 글자가 없으면 400. |
| version | integer | 예 | 최소 0 |

승인·반려. 반려에는 reason이 필요하고 승인에서는 쓰지 않는다. 승인하면 선배 역할과 결정 1년 뒤의 만료일을 주고, 두 경우 모두 증빙을 지우고 신청자에게 알린다. 대상의 로그인은 끊지 않는다. 자기 신청, 이미 결정·취소된 신청, 다른 version, 정지·삭제·탈퇴 신청 계정의 승인은 409다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/admin/mentor/applications/{id}/evidence/{fileId}

인증은 JWT + ADMIN이며 소스는 MentorReviewController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | fileId | String | 예 | 없음 |

선배 심사 증빙. 열 때마다 감사 로그(MENTOR_EVIDENCE_VIEW)에 남는다. 결정·취소로 지운 파일은 404다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/admin/mentor/mentors

인증은 JWT + ADMIN이며 소스는 MentorReviewController.java다. 성공 HTTP는 200다.

승인이 있는 계정의 현재 승인(만료 포함). reportCount는 신고 기능이 생기기 전까지 0이다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/admin/mentor/mentors/{userId}

인증은 JWT + ADMIN이며 소스는 MentorReviewController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | userId | String | 예 | 없음 |

선배 자격 해제. 모든 승인을 해제하고 대기 신청을 취소해 증빙을 지우며 선배 역할을 뺀다. 대상의 로그인은 끊지 않는다. 승인이 없으면 404이고 아무것도 바꾸지 않는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/admin/mentor/reports

인증은 JWT + ADMIN이며 소스는 MentorReportController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

대기 중인 선배 신고 한 쪽(오래된 순). ADMIN_OPS만. size는 1~100, 기본 20. total은 대기 신고 전체 수다. 신고자는 주지 않고 익명 글의 작성자도 주지 않는다. authorChecked는 요청한 관리자가 작성자를 확인했는지다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/admin/mentor/reports/{id}

인증은 JWT + ADMIN이며 소스는 MentorReportController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| action | string | 예 | TEMP_HIDE/HIDE/IGNORE/WARN/REVOKE |

신고 처리. ADMIN_OPS만. TEMP_HIDE(글·답변·댓글을 30일 동안 작성자에게만 보이고 신고는 대기로 둔다. 작성자에게 알린다. 프로필은 400, 이미 가린 적이 있거나 숨기거나 지운 대상은 409)·HIDE(채택한 답변이면 채택을 푼다. 작성자가 지운 글도 숨겨 답변·댓글까지 안 보인다. 지운 답글은 그대로)·IGNORE·WARN(작성자에게 알림. 둘 다 30일 가리기를 푼다)·REVOKE(숨기고 선배 자격 해제). HIDE로 숨겼거나 REVOKE하면 작성자에게 알린다. 같은 대상의 대기 신고를 함께 닫고 신고자에게 알린다(대상이 지워졌으면 이미 지워졌다고 알린다). 내 글, 확인 전의 익명 글 REVOKE, 선배가 아닌 작성자의 REVOKE, 작성자 자료가 없는 WARN·REVOKE, 처리한 신고는 409.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/admin/mentor/reports/{id}/author

인증은 JWT + ADMIN이며 소스는 MentorReportController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

익명 글의 작성자 확인. ADMIN_OPS만. 감사 로그 MENTOR_ANON_AUTHOR_VIEW(대상은 글·답글 ID)를 남긴다. 익명이 아니거나 처리한 신고, 자료를 지운 글은 409.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/admin/moderation

인증은 JWT + ADMIN이며 소스는 ModerationController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | state | String | 아니오 | pending |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

커뮤니티 글·댓글, 이용자, 채팅 신고 한 쪽. ADMIN_OPS만. state는 pending(처리 대기, 오래된 순, 기본)·done(처리함, 새것부터), 다른 값은 400. size는 1~100, 기본 20. total은 그 상태의 전체 수다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/admin/moderation/{id}

인증은 JWT + ADMIN이며 소스는 ModerationController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| userId | string | 예 | 길이 ≤ 36 |
| version | integer | 예 | 최소 1 |
| action | string | 예 | REMOVE/HIDE/RESOLVE/IGNORE |

REMOVE·HIDE는 글·댓글 신고, RESOLVE는 채팅·이용자 신고에만 쓴다. HIDE는 글을 30일까지 쓴 사람에게만 보이게 하고 신고는 대기로 둔다. 가린 적이 있으면 IGNORE로 풀기 전에는 409다. 나머지는 신고를 끝내고 신고한 사람에게 알린다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/admin/monitoring

인증은 JWT + ADMIN이며 소스는 AdminController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/admin/notices

인증은 JWT + ADMIN이며 소스는 AdminController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |
| query | q | String | 아니오 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/admin/notices

인증은 JWT + ADMIN이며 소스는 AdminController.java다. 성공 HTTP는 201다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| body | string | 예 | 길이 ≤ 20000 |
| from | string 또는 null | 아니오 | 기능 규약 참조 |
| to | string 또는 null | 아니오 | 기능 규약 참조 |
| published | boolean 또는 null | 아니오 | 기능 규약 참조 |
| popup | boolean 또는 null | 아니오 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/admin/notices/{id}

인증은 JWT + ADMIN이며 소스는 AdminController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/admin/notices/{id}

인증은 JWT + ADMIN이며 소스는 AdminController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| body | string | 예 | 길이 ≤ 20000 |
| from | string 또는 null | 아니오 | 기능 규약 참조 |
| to | string 또는 null | 아니오 | 기능 규약 참조 |
| published | boolean 또는 null | 아니오 | 기능 규약 참조 |
| popup | boolean 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 예 | 최소 1 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/admin/policy

인증은 JWT + ADMIN이며 소스는 AdminPolicyController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/admin/posts/community

인증은 JWT + ADMIN이며 소스는 AdminPostController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

새 커뮤니티 글(비공개 포함, 새것부터). ADMIN_OPS만. size는 1~100, 기본 20.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/admin/posts/community/{communityId}/{postId}

인증은 JWT + ADMIN이며 소스는 AdminPostController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | communityId | String | 예 | 없음 |
| path | postId | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

글과 댓글·좋아요를 지운다. ADMIN_OPS만. 그 글의 대기 신고(댓글 신고 포함)를 함께 닫고 신고자, 글 작성자, 신고된 댓글의 작성자에게 알린다. 되돌릴 수 없다. 이미 지운 글은 404, 그 사이 바뀐 글은 409. 감사 로그 POST_REMOVE를 남긴다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/admin/posts/mentor

인증은 JWT + ADMIN이며 소스는 AdminPostController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

새 선배 팁·질문(새것부터, 작성자가 지운 글 제외). ADMIN_OPS만. 익명 글에는 작성자 칸이 없다. size는 1~100, 기본 20.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/admin/posts/mentor/{id}

인증은 JWT + ADMIN이며 소스는 AdminPostController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

선배 글을 숨긴다. ADMIN_OPS만. 글의 대기 신고를 함께 닫고 작성자와 신고자에게 알린다. 없으면 404, 이미 숨긴 글·그 사이 바뀐 글·신고된 내 글은 409. 감사 로그 POST_REMOVE를 남긴다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/admin/sanctions

인증은 JWT + ADMIN이며 소스는 SanctionController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | state | String | 아니오 | active |
| query | userId | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

커뮤니티 제재 한 쪽(새것부터). ADMIN_OPS만. state는 active(적용 중인 정지와 영구 정지, 기본)·all(경고와 끝난 것까지), userId로 한 계정만 거른다. size는 1~100, 기본 20. 누가 처리했는지는 넣지 않는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/admin/sanctions

인증은 JWT + ADMIN이며 소스는 SanctionController.java다. 성공 HTTP는 201다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| userId | string | 예 | 길이 ≤ 36 |
| kind | string | 예 | WARN/SUSPEND/BAN |
| days | integer | 아니오 | 1/7/30 · SUSPEND에만 쓰고 그때는 필수다. |
| reason | string | 예 | 길이 ≤ 200 · 대상에게 그대로 보인다. |
| replaceId | string | 아니오 | 길이 ≤ 26 · 끝내고 바꿀 적용 중 제재. WARN에는 쓰지 않는다. |

커뮤니티 이용을 경고하거나 제한한다. ADMIN_OPS만, 관리자 역할이 있는 계정은 최고 관리자만. 자기 자신은 400, 없는 계정과 자료를 지운 계정은 404다. 적용 중인 정지나 영구 정지가 있으면 replaceId로 그것을 가리켜야 하고(아니면 409), 영구 정지이거나 더 늦게 끝나는 것으로만 바꾼다(아니면 400). 바꾸면 지금 제재는 끝난다. 경고는 제한 중에도 된다. 대상에게 사유나 끝나는 날을 한 번 알리고 감사 로그 SANCTION_CREATE를 남긴다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/admin/sanctions/{id}/lift

인증은 JWT + ADMIN이며 소스는 SanctionController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| reason | string | 예 | 길이 ≤ 200 |

적용 중인 정지나 영구 정지를 해제한다. ADMIN_OPS만, 관리자 역할이 있는 계정은 최고 관리자만. 경고와 이미 끝난 것은 409다. 대상에게 알리고 감사 로그 SANCTION_LIFT를 남긴다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/admin/settings

인증은 JWT + ADMIN이며 소스는 AdminController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/admin/settings

인증은 JWT + ADMIN이며 소스는 AdminController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| value | object 또는 array | 예 | 기능 규약 참조 |
| version | integer | 아니오 | 최소 1 |

JSON 최대 깊이 8, 객체 100필드, 배열 500항목, 저장 크기 128 KiB. apiKey/password/secret/cardNumber/accessToken/refreshToken은 중첩 위치에서도 거부한다. AI 설정 저장은 실행을 의미하지 않는다. 자동화 설정은 켠 규칙만 POST /api/notifications/due-refresh 때 알림을 만들고 사용자의 기록은 바꾸지 않는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/admin/stats

인증은 JWT + ADMIN이며 소스는 AdminController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/admin/tickets

인증은 JWT + ADMIN이며 소스는 AdminController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/admin/tickets/{id}

인증은 JWT + ADMIN이며 소스는 AdminController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| userId | string | 예 | 길이 ≤ 36 |
| version | integer | 예 | 최소 1 |
| reply | string | 아니오 | 길이 ≤ 20000 |
| status | string | 예 | OPEN/IN_PROGRESS/ANSWERED/HOLD |
| stage | string | 아니오 | /REPRODUCED/FIXING/RELEASED/REVIEWING/PLANNED/APPLIED · BUG는 REPRODUCED·FIXING·RELEASED, IMPROVEMENT는 REVIEWING·PLANNED·APPLIED만 받는다. |
| severity | string | 아니오 | /BLOCKER/ERROR/ANNOYANCE/TEXT · BUG만 받는다. |
| duplicateOf | string | 아니오 | 길이 ≤ 26 · 같은 건의 대표 문의 ID. |
| ref | string | 아니오 | 처리 번호. |
| applyToDuplicates | boolean | 아니오 | 묶인 문의에도 상태·단계·답변을 함께 적용한다. 이미 답변 완료인 문의는 단계만 바꾸고, 빈 답변은 적용하지 않는다. |

문의 답변과 상태 변경. stage·severity·duplicateOf·ref는 보낸 것만 바꾸고 빈 글자면 지운다. 단계와 묶기는 버그 제보와 개선 요청에만, 심각도는 버그 제보에만 쓴다. 대표는 같은 유형이고 다른 문의에 묶이지 않아야 하며, 묶인 문의가 있는 문의는 다른 문의에 묶을 수 없다(400). applyToDuplicates면 묶인 문의에도 상태·단계·답변을 한 번에 적용하고, 이미 답변 완료인 문의는 상태와 답변을 그대로 두고 단계만 바꾼다. reply가 비어 있으면 묶인 문의의 답변은 그대로 둔다. 새로 답변 완료가 되거나 단계가 RELEASED·APPLIED가 되면 문의한 사람에게 알림을 한 번 보낸다. 낡은 version은 409이고 아무것도 바뀌지 않는다. ANSWERED로 바꾸면 남은 스크린샷의 지우는 날을 90일 뒤로 앞당기고(원래 날이 더 빠르면 그대로), 다시 열면 올린 때부터 180일로 되돌린다. 지웠거나 만료된 그림은 되살아나지 않는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/admin/tickets/screenshots/{fileId}

인증은 JWT + ADMIN이며 소스는 AdminController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | fileId | String | 예 | 없음 |

제보에 붙은 스크린샷 파일(운영 관리자). 열 때마다 감사 로그에 TICKET_SCREENSHOT_VIEW를 남긴다. 첨부 파일로 내려주고 저장하지 않게 한다(no-store). 없거나 지웠거나 만료된 그림은 404다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/admin/users

인증은 JWT + ADMIN이며 소스는 AdminController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | q | String | 아니오 | 없음 |
| query | role | String | 아니오 | 없음 |
| query | status | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

회원마다 closed(본인이 탈퇴해 닫힌 계정인지)를 준다. status는 저장된 값 그대로라 닫힌 계정도 ACTIVE일 수 있다. status=ACTIVE로 거른 목록에도 나온다. 관리자 역할이 있는 행에만 twoFactor(인증 앱 등록 여부)가 있다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/admin/users

인증은 JWT + ADMIN이며 소스는 AdminController.java다. 성공 HTTP는 201다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| email | string | 예 | email · 길이 ≤ 200 |
| nickname | string | 예 | 길이 ≤ 80 |
| password | string | 예 | 길이 ≤ 72 · 공백 없이 영문·숫자·특수문자 중 2종 이상. 앞뒤 공백도 잘라 내지 않고 400으로 거절한다. UTF-8로 72바이트까지다(한글은 한 글자가 3바이트). |
| currentPassword | string | 예 | 길이 ≤ 72 |

최고 관리자만 만든다. 역할은 만든 뒤 PUT /api/admin/users/{id}/roles로 준다(S1). password는 새 계정의 비밀번호다. currentPassword(요청하는 관리자의 현재 비밀번호)가 필수다(DEC-191, 2단계 인증 설정과 무관). 받은 그대로(앞뒤 공백도 자르지 않고) 비교하고, 틀리면 400이며 아무것도 바뀌지 않는다. 확인 실패는 비밀번호 변경·탈퇴 신청·인증 앱 바꾸기·복구 코드 재발급·역할 바꾸기·계정 삭제·관리자 계정 복구·2단계 인증 초기화·임시 비밀번호 발급과 함께 계정별로 세어 5번이면 15분 403(잠김)이다. 로그아웃한 로그인의 토큰은 401이다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/admin/users/{id}

인증은 JWT + ADMIN이며 소스는 AdminController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

회원마다 closed(본인이 탈퇴해 닫힌 계정인지)를 준다. status는 저장된 값 그대로라 닫힌 계정도 ACTIVE일 수 있다. 관리자 역할이 있으면 twoFactor(인증 앱 등록 여부)가 있다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/admin/users/{id}

인증은 JWT + ADMIN이며 소스는 AdminController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| nickname | string | 아니오 | 길이 ≤ 80 |
| status | string | 아니오 | ACTIVE/SUSPENDED/DELETED |
| currentPassword | string | 아니오 | 길이 ≤ 72 |

정지·복구(ACTIVE·SUSPENDED)는 운영·CS도, 삭제(DELETED)와 닉네임 변경은 최고 관리자만 한다. 관리자 역할이 있는 계정은 최고 관리자만 바꾼다(S1). 관리자 역할이 있는 계정의 상태를 ACTIVE가 아닌 것에서 ACTIVE로 바꿀 때와 계정을 삭제할 때는 currentPassword(요청하는 관리자의 현재 비밀번호)가 필수이고(DEC-194, DEC-420, 2단계 인증 설정과 무관) 다른 때는 보지 않는다. 삭제한 계정은 최고 관리자가 자료를 지우기 전에 ACTIVE로만 바꾼다. 닉네임 변경·재삭제·정지는 409다. 탈퇴로 닫힌 계정은 저장된 상태와 상관없이 ACTIVE로 바꿀 수 없다(409). 되살린 계정은 일반 계정이며 역할은 다시 준다. 관리자 계정을 삭제하면 2단계 인증 등록과 재설정 코드를 지운다. status 없이 nickname만 보내면 상태와 로그인은 그대로다. 받은 그대로 비교하고, 틀리면 400이며 아무것도 바뀌지 않는다. 확인 실패는 계정 만들기 등 다른 비밀번호 확인과 함께 세어 5번이면 15분 403(잠김)이다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/admin/users/{id}/2fa-reset

인증은 JWT + ADMIN이며 소스는 AdminTwoFactorController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| currentPassword | string | 예 | 길이 ≤ 72 |

최고 관리자가 다른 관리자나 인증 앱을 등록한 일반 사용자의 인증 앱과 복구 코드를 지우고 모든 로그인을 끊는다. 로그인 단계와 로그인한 뒤의 코드 제한도 모두 푼다. 자기 계정과 등록하지 않은 일반 사용자, 임시 비밀번호를 발급한 지 72시간이 지나지 않은 계정은 409다. 초기화한 뒤 72시간 동안은 임시 비밀번호를 발급할 수 없다. 2단계 인증을 끈 서버에서도 되고, 켠 서버면 확인은 10분 안의 것이어야 한다. 초기화한 일반 사용자는 비밀번호만으로 로그인한다. currentPassword(요청하는 관리자의 현재 비밀번호)가 필수다(DEC-195). 받은 그대로 비교하고, 틀리면 400이며 아무것도 바뀌지 않는다. 확인 실패는 다른 비밀번호 확인과 함께 세어 5번이면 15분 403(잠김)이다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/admin/users/{id}/force-logout

인증은 JWT + ADMIN이며 소스는 AdminController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/admin/users/{id}/recovery-check

인증은 JWT + ADMIN이며 소스는 AdminController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

비밀번호를 잃은 사람이 본인인지 견줄 자료다. 최고 관리자만 보고, 볼 때마다 감사 로그(RECOVERY_CHECK)에 남는다. 마지막 로그인(lastLoginAt)과 로그인 목록(sessions, 끝난 로그인도 정리 전까지 있음, 최근에 쓴 순서)이며 접속 주소는 없다. 2단계 인증을 초기화한 지 72시간이 지나지 않았으면 blockedUntil에 발급할 수 있는 시각이 있고, 아니면 null이다. 자기 계정, 관리자, 삭제했거나 탈퇴로 닫힌 계정은 409다. 정지한 계정은 볼 수 있다. 2단계 인증을 켠 서버면 확인은 8시간 안의 것이어야 한다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/admin/users/{id}/roles

인증은 JWT + ADMIN이며 소스는 AdminController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| roles | array | 예 | 기능 규약 참조 |
| currentPassword | string | 예 | 길이 ≤ 72 |

최고 관리자만 바꾼다. 바꾼 뒤의 관리자 역할 전체를 보낸다. 선배·채용 파트너(MENTOR·RECRUITER)는 아직 줄 수 없다. 자기 최고 관리자는 뺄 수 없다. 바꾸면 그 계정의 로그인을 모두 끊는다(S1). 관리자 역할을 모두 빼도 인증 앱 등록은 남는다. 2단계 인증을 끈 서버에서는 인증 앱을 등록한 일반 사용자에게 관리자 역할을 줄 수 없다(409). 임시 비밀번호가 남아 있는 계정에도 만료와 관계없이 관리자 역할을 줄 수 없다(409). 관리자 역할이 있었거나 생기는 계정의 재설정 코드를 지운다. 역할을 더하든 빼든 currentPassword(요청하는 관리자의 현재 비밀번호)가 필수다(DEC-191, 2단계 인증 설정과 무관). 받은 그대로(앞뒤 공백도 자르지 않고) 비교하고, 틀리면 400이며 아무것도 바뀌지 않는다. 확인 실패는 비밀번호 변경·탈퇴 신청·인증 앱 바꾸기·복구 코드 재발급·계정 만들기·계정 삭제·관리자 계정 복구·2단계 인증 초기화·임시 비밀번호 발급과 함께 계정별로 세어 5번이면 15분 403(잠김)이다. 로그아웃한 로그인의 토큰은 401이다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/admin/users/{id}/temporary-password

인증은 JWT + ADMIN이며 소스는 AdminController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| currentPassword | string | 예 | 길이 ≤ 72 |
| discardPassword | boolean | 아니오 | 기존 비밀번호와 재설정 코드를 못 쓰게 한다. 기본은 false다. |
| unsuspend | boolean | 아니오 | 정지한 계정에만, discardPassword와 함께만 true로 보낸다. |

최고 관리자가 한 번 쓰는 임시 비밀번호를 발급한다. 원문은 이 응답에만 있고 Cache-Control은 no-store다. 24시간 동안 쓸 수 있고(expiresAt), 다시 발급하면 앞의 것은 통하지 않는다. 그 계정의 모든 로그인을 끊고 알림함에 알린다. 원래 비밀번호는 그대로 통하고, 원래 비밀번호로 로그인하면 임시 비밀번호가 지워진다. discardPassword가 true면 기존 비밀번호와 재설정 코드를 못 쓰게 한다. 정지한 계정은 unsuspend와 discardPassword를 함께 true로 보내야 하고, 다른 조합은 400이다. 자기 계정, 관리자, 삭제했거나 탈퇴로 닫힌 계정, unsuspend 없는 정지 계정, 2단계 인증을 초기화한 지 72시간이 지나지 않은 계정은 409다. 2단계 인증을 켠 서버면 확인은 10분 안의 것이어야 한다. currentPassword는 요청하는 관리자의 현재 비밀번호다. 틀리면 400이고 다른 비밀번호 확인과 함께 세어 5번이면 15분 403(잠김)이다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/attachments

인증은 JWT이며 소스는 AttachmentController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | groupId | String | 아니오 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/attachments

인증은 JWT이며 소스는 AttachmentController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | retentionDays | int | 아니오 | 30 |
| query | groupId | String | 아니오 | 없음 |
| query | domain | String | 아니오 | memo |

file을 multipart/form-data로 전달한다. boundary는 HTTP 클라이언트가 지정한다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/attachments/{id}

인증은 JWT이며 소스는 AttachmentController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/attachments/{id}/download

인증은 JWT이며 소스는 AttachmentController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/attachments/{id}/retention

인증은 JWT이며 소스는 AttachmentController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| days | integer | 예 | 최소 0 · 최대 365 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/attachments/purge-expired

인증은 JWT이며 소스는 AttachmentController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/auth/2fa/confirm

인증은 공개이며 소스는 AdminTwoFactorController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| challenge | string | 예 | 기능 규약 참조 |
| code | string | 예 | 길이 ≤ 200 |

첫 등록을 마치고 로그인한다. 복구 코드 10개는 이 응답에서만 보인다. tb_device 쿠키를 준다. 코드가 틀리면 400(횟수를 셈), 5번 틀리면 15분 403, 이미 등록했거나 시작한 등록이 없으면 409, 일반 사용자의 확인표면 401이다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/auth/2fa/setup

인증은 공개이며 소스는 AdminTwoFactorController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| challenge | string | 예 | 기능 규약 참조 |

등록 전 관리자가 확인표로 인증 앱의 키(Base32)와 otpauth 주소를 받는다. 이미 등록했으면 409다. 확인표가 끝났거나 틀리거나 일반 사용자의 것이면 401이다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/auth/2fa/verify

인증은 공개이며 소스는 AdminTwoFactorController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| challenge | string | 예 | 기능 규약 참조 |
| code | string | 아니오 | 길이 ≤ 200 |
| recoveryCode | string | 아니오 | 길이 ≤ 200 |

code(인증 앱의 6자리)와 recoveryCode(복구 코드) 중 하나만 보낸다. 둘 다 있거나 없으면 400이다.

등록한 일반 사용자도 쓴다. 코드나 복구 코드로 로그인을 마친다. tb_device 쿠키를 준다. 틀리면 400(횟수를 셈. 401이 아니다), 이미 쓴 앱 코드도 400(세지 않음), 5번 틀리면 15분 403(그동안에도 맞는 복구 코드는 통하고 제한을 푼다), 등록 전이면 409, 저장한 비밀 값을 풀 수 없거나 서버에 키가 없으면 앱 코드만 503이다(복구 코드는 통한다). 2단계 인증을 끈 서버에서도 등록한 일반 사용자는 확인하고, 관리자의 확인표는 401이다. failedBefore는 지난 확인 뒤에 틀린 횟수다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/auth/login

인증은 공개이며 소스는 AuthController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| email | string | 예 | email |
| password | string | 예 | 기능 규약 참조 |

성공 응답은 세 모양이고 null인 칸은 보내지 않는다. 토큰을 받는 답은 userId·email·nickname·role·accessToken·refreshToken과 tb_device 쿠키다. 2단계 인증을 켠 서버의 관리자와, 서버 설정에 상관없이 인증 앱을 등록한 일반 사용자는 비밀번호가 맞아도 토큰과 쿠키가 없고 twoFactor(code는 등록한 계정, setup은 등록 전 관리자)와 challenge(10분 확인표)만 받는다. 이어서 /api/auth/2fa/* 를 부른다. 관리자가 발급한 임시 비밀번호가 맞으면 twoFactor가 newPassword이고 challenge(10분 확인표)만 받아 /api/auth/password-reset/temporary를 부른다. 임시 비밀번호는 로그인 시도 제한이 잠긴 동안에도 받고 그 제한을 푼다. 확인표는 access·refresh 토큰이 아니며 다른 API를 열지 못한다. 같은 접속 주소에서 10분에 50번 실패하면 429이고, 성공한 로그인과 서버 오류는 세지 않는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/auth/logout

인증은 공개이며 소스는 AuthController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| refreshToken | string | 예 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/auth/me

인증은 JWT이며 소스는 AuthController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/auth/password-reset

인증은 공개이며 소스는 PasswordRecoveryController.java다. 성공 HTTP는 204다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| email | string | 예 | email · 길이 ≤ 255 |
| resetCode | string | 예 | 길이 ≤ 200 · 공백·하이픈·대소문자는 무시한다. |
| newPassword | string | 예 | 길이 ≤ 72 · 공백 없이 영문·숫자·특수문자 중 2종 이상. 앞뒤 공백도 잘라 내지 않고 400으로 거절한다. UTF-8로 72바이트까지다(한글은 한 글자가 3바이트). |
| code | string | 아니오 | 길이 ≤ 200 |
| recoveryCode | string | 아니오 | 길이 ≤ 200 |

2단계 인증을 쓰는 계정만 code(인증 앱의 6자리)와 recoveryCode(복구 코드) 중 하나를 함께 보낸다.

로그인하지 않은 사람이 재설정 코드로 새 비밀번호를 정한다. 성공하면 204이고 모든 로그인이 끊기며 코드는 지워진다. 로그인 시도 제한도 풀린다. 토큰과 쿠키는 주지 않으므로 이어서 로그인한다. 계정이 없거나 코드가 다르거나 쓸 수 없는 계정이면 모두 같은 400이다. 재설정 코드까지 맞은 2단계 인증 계정만 코드가 없을 때 428, 틀리면 400(횟수는 로그인의 코드 단계와 함께 셈), 5번 틀리면 15분 403이다(그동안에도 맞는 복구 코드는 통한다). 거절하면 재설정 코드는 남는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/auth/password-reset/temporary

인증은 공개이며 소스는 PasswordRecoveryController.java다. 성공 HTTP는 204다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| challenge | string | 예 | 길이 ≤ 200 |
| newPassword | string | 예 | 길이 ≤ 72 · 공백 없이 영문·숫자·특수문자 중 2종 이상. 앞뒤 공백도 잘라 내지 않고 400으로 거절한다. UTF-8로 72바이트까지다(한글은 한 글자가 3바이트). |
| code | string | 아니오 | 길이 ≤ 200 |
| recoveryCode | string | 아니오 | 길이 ≤ 200 |

2단계 인증을 쓰는 계정만 code(인증 앱의 6자리)와 recoveryCode(복구 코드) 중 하나를 함께 보낸다.

임시 비밀번호로 로그인해 받은 확인표(twoFactor가 newPassword인 답의 challenge, 10분)로 새 비밀번호를 정한다. 성공하면 204이고 임시 비밀번호와 재설정 코드가 지워지며 로그인 시도 제한도 풀린다. 토큰과 쿠키는 주지 않으므로 이어서 로그인한다. 확인표나 임시 비밀번호가 통하지 않으면 401이라 비밀번호부터 다시 한다. 임시 비밀번호와 같은 값은 400이다. 확인표까지 맞은 2단계 인증 계정만 코드가 없을 때 428, 틀리면 400(횟수는 로그인의 코드 단계와 함께 셈), 5번 틀리면 15분 403이다(그동안에도 맞는 복구 코드는 통한다). 거절하면 임시 비밀번호는 남는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/auth/refresh

인증은 공개이며 소스는 AuthController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| refreshToken | string | 예 | 기능 규약 참조 |

토큰에 실린 2단계 확인 시각은 그대로 옮긴다(시간이 늘지 않는다). 2단계 인증을 켠 서버에서 관리자 계정의 refresh 토큰에 확인 시각이 없으면 401이고 토큰은 소비되지 않는다. 이미 교체된 토큰은 교체 뒤 120초 안에 한 번만 같은 후속 토큰을 다시 받는다. 120초가 지나 다시 오면 401이고 그 로그인에서 나온 토큰을 모두 폐기한다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/auth/signup

인증은 공개이며 소스는 AuthController.java다. 성공 HTTP는 201다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| email | string | 예 | email |
| nickname | string | 예 | 기능 규약 참조 |
| password | string | 예 | 길이 ≤ 72 · 공백 없이 영문·숫자·특수문자 중 2종 이상. 앞뒤 공백도 잘라 내지 않고 400으로 거절한다. UTF-8로 72바이트까지다(한글은 한 글자가 3바이트). |
| agreeTerms | boolean | 예 | 기능 규약 참조 |
| agreePrivacy | boolean | 예 | 기능 규약 참조 |
| over14 | boolean | 예 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/billing/cancel

인증은 JWT이며 소스는 IntegrationController.java다. 제공자 연동 경계. 실행 요청은 503이며 조회는 미연결 상태를 반환한다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| reason | string | 아니오 | 길이 ≤ 200 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/billing/checkout

인증은 JWT이며 소스는 IntegrationController.java다. 제공자 연동 경계. 실행 요청은 503이며 조회는 미연결 상태를 반환한다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| planId | string | 아니오 | 길이 ≤ 200 |
| returnUrl | string | 아니오 | 길이 ≤ 200 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/career/activities

인증은 JWT이며 소스는 CareerController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/career/activities

인증은 JWT이며 소스는 CareerController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| body | string 또는 null | 아니오 | 기능 규약 참조 |
| activityType | string | 예 | work/intern/part-time/freelance/project/study/community |
| date | string | 예 | date |
| endDate | string 또는 null | 아니오 | 기능 규약 참조 |
| experienceId | string 또는 null | 아니오 | 기능 규약 참조 |
| role | string 또는 null | 아니오 | 기능 규약 참조 |
| skillTags | array 또는 null | 아니오 | 기능 규약 참조 |
| achievements | array 또는 null | 아니오 | 기능 규약 참조 |
| links | array 또는 null | 아니오 | 기능 규약 참조 |
| visibility | string 또는 null | 아니오 | 기능 규약 참조 |
| tags | array 또는 null | 아니오 | 기능 규약 참조 |

activityType은 회사 업무(work)·인턴(intern)·아르바이트(part-time)·프리랜서(freelance)·개인 프로젝트(project)·학습(study)·커뮤니티 활동(community). endDate는 date 이후. experienceId는 본인 경력(/api/work/career/projects)의 ID만 받고, 없거나 다른 계정 경력이면 400. links는 http/https 절대 주소 최대 10개이며 서버가 호출하지 않는다. visibility는 private만 받고 빼면 private로 저장한다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/career/activities/{id}

인증은 JWT이며 소스는 CareerController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/career/activities/{id}

인증은 JWT이며 소스는 CareerController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/career/activities/{id}

인증은 JWT이며 소스는 CareerController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| body | string 또는 null | 아니오 | 기능 규약 참조 |
| activityType | string | 예 | work/intern/part-time/freelance/project/study/community |
| date | string | 예 | date |
| endDate | string 또는 null | 아니오 | 기능 규약 참조 |
| experienceId | string 또는 null | 아니오 | 기능 규약 참조 |
| role | string 또는 null | 아니오 | 기능 규약 참조 |
| skillTags | array 또는 null | 아니오 | 기능 규약 참조 |
| achievements | array 또는 null | 아니오 | 기능 규약 참조 |
| links | array 또는 null | 아니오 | 기능 규약 참조 |
| visibility | string 또는 null | 아니오 | 기능 규약 참조 |
| tags | array 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 예 | 최소 1 |

activityType은 회사 업무(work)·인턴(intern)·아르바이트(part-time)·프리랜서(freelance)·개인 프로젝트(project)·학습(study)·커뮤니티 활동(community). endDate는 date 이후. experienceId는 본인 경력(/api/work/career/projects)의 ID만 받고, 없거나 다른 계정 경력이면 400. links는 http/https 절대 주소 최대 10개이며 서버가 호출하지 않는다. visibility는 private만 받고 빼면 private로 저장한다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/career/activities/{id}/sources

인증은 JWT이며 소스는 ActivitySourceController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/career/activities/{id}/sources

인증은 JWT이며 소스는 ActivitySourceController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| kind | string | 예 | schedule/actual/wbs |
| id | string | 예 | 길이 ≤ 100 |

커리어 활동에 근거 원본(일정·실제 기록·WBS 작업)을 잇는다(PR-24). 같은 계정의 기록만, 활동마다 50개까지(넘으면 409). 실제 기록은 끝낸 것만(아니면 400). 없는 원본·다른 계정 원본은 같은 404. 응답은 근거 목록이고, 지워진 원본은 title 없이 broken=true로 보인다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/career/activities/{id}/sources/{kind}/{sourceId}

인증은 JWT이며 소스는 ActivitySourceController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | kind | String | 예 | 없음 |
| path | sourceId | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/career/applications

인증은 JWT이며 소스는 CareerController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/career/applications

인증은 JWT이며 소스는 CareerController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| company | string | 예 | 길이 ≤ 200 |
| postingUrl | string 또는 null | 아니오 | 기능 규약 참조 |
| employmentType | string 또는 null | 아니오 | 기능 규약 참조 |
| workType | string 또는 null | 아니오 | 기능 규약 참조 |
| salaryRange | string 또는 null | 아니오 | 기능 규약 참조 |
| deadline | string 또는 null | 아니오 | 기능 규약 참조 |
| appliedDate | string 또는 null | 아니오 | 기능 규약 참조 |
| interviewDate | string 또는 null | 아니오 | 기능 규약 참조 |
| status | string | 예 | interested/preparing/applied/screening-passed/interview/accepted/rejected/on-hold/withdrawn |
| body | string 또는 null | 아니오 | 기능 규약 참조 |

status는 관심(interested)·준비 중(preparing)·지원 완료(applied)·서류 통과(screening-passed)·면접 예정(interview)·최종 합격(accepted)·불합격(rejected)·보류(on-hold)·철회(withdrawn). 상태 전이 제한은 없다. postingUrl은 http/https 절대 주소(최대 2000자)이며 서버가 공고를 가져오지 않는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/career/applications/{id}

인증은 JWT이며 소스는 CareerController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/career/applications/{id}

인증은 JWT이며 소스는 CareerController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/career/applications/{id}

인증은 JWT이며 소스는 CareerController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| company | string | 예 | 길이 ≤ 200 |
| postingUrl | string 또는 null | 아니오 | 기능 규약 참조 |
| employmentType | string 또는 null | 아니오 | 기능 규약 참조 |
| workType | string 또는 null | 아니오 | 기능 규약 참조 |
| salaryRange | string 또는 null | 아니오 | 기능 규약 참조 |
| deadline | string 또는 null | 아니오 | 기능 규약 참조 |
| appliedDate | string 또는 null | 아니오 | 기능 규약 참조 |
| interviewDate | string 또는 null | 아니오 | 기능 규약 참조 |
| status | string | 예 | interested/preparing/applied/screening-passed/interview/accepted/rejected/on-hold/withdrawn |
| body | string 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 예 | 최소 1 |

status는 관심(interested)·준비 중(preparing)·지원 완료(applied)·서류 통과(screening-passed)·면접 예정(interview)·최종 합격(accepted)·불합격(rejected)·보류(on-hold)·철회(withdrawn). 상태 전이 제한은 없다. postingUrl은 http/https 절대 주소(최대 2000자)이며 서버가 공고를 가져오지 않는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/career/applications/{id}/documents

인증은 JWT이며 소스는 DocumentVersionController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/career/applications/{id}/documents

인증은 JWT이며 소스는 DocumentVersionController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| versionId | string | 예 | 길이 ≤ 100 |

지원 건에 문서 버전을 제출본으로 잇는다(PR-25). 지원마다 문서 종류별 하나이며 같은 종류의 다른 버전이 있으면 이 버전으로 바꾼다. 없거나 다른 계정의 지원·버전은 같은 404.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/career/applications/{id}/documents/{versionId}

인증은 JWT이며 소스는 DocumentVersionController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | versionId | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/career/document-versions

인증은 JWT이며 소스는 DocumentVersionController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | document | String | 아니오 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/career/document-versions

인증은 JWT이며 소스는 DocumentVersionController.java다. 성공 HTTP는 201다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| document | string | 예 | resume/career/portfolio/cover-letter |
| label | string | 아니오 | 길이 ≤ 100 |
| note | string | 아니오 | 길이 ≤ 500 |
| language | string | 아니오 | ko/en |

language는 버전 언어 표시다(PR-32, 09 Q-38 (3)). 빼면 ko다. 번역문이 원문을 덮어쓰지 않도록 언어별 내용을 새 버전으로 남긴다. 지금 저장된 이력서(resume)·경력기술서 항목(career)·포트폴리오 항목(portfolio)·자기소개서(cover-letter)를 서버가 복사해 고정 버전을 만든다(PR-25). 내용은 요청으로 받지 않는다. 번호는 문서마다 1부터 늘고 ID는 "문서-번호"다. 저장된 내용이 없거나 문서마다 100개를 넘으면 409. 이력서 버전이 128 KiB를 넘으면 409("고른 항목이 너무 많아 버전을 만들 수 없어요. 넣을 항목을 줄여 주세요."). 버전은 고치는 경로가 없다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/career/document-versions/{id}

인증은 JWT이며 소스는 DocumentVersionController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/career/document-versions/{id}

인증은 JWT이며 소스는 DocumentVersionController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/chat/communities/{communityId}/room

인증은 JWT이며 소스는 ChatController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | communityId | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/chat/events

인증은 JWT이며 소스는 ChatController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Authorization | String | 예 | 없음 |

열린 채팅 창이 사용자당 5개를 넘으면 429다. 한도에 닿으면 서버가 먼저 이미 닫힌 창을 정리하고 다시 센다. 정지되거나 탈퇴로 닫힌 계정의 연결은 다음 신호나 하트비트에서 끊는다. Accept가 text/event-stream이어도 오류 본문은 JSON이다. 화면은 429에 토큰을 갱신하지 않고 간격을 두고 다시 연결한다. 토큰이 없거나 만료되면 401이다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/chat/mentions

인증은 JWT이며 소스는 ChatController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | before | String | 아니오 | 없음 |
| query | unread | boolean | 아니오 | false |
| query | limit | int | 아니오 | 50 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/chat/mentions/{messageId}/read

인증은 JWT이며 소스는 ChatController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | messageId | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/chat/people

인증은 JWT이며 소스는 ChatController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | email | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/chat/presence

인증은 JWT이며 소스는 ChatController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | userIds | List<String> | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/chat/presence

인증은 JWT이며 소스는 ChatController.java다. 성공 HTTP는 204다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| clientId | string | 예 | 기능 규약 참조 |
| active | boolean | 아니오 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/chat/rooms

인증은 JWT이며 소스는 ChatController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | before | String | 아니오 | 없음 |
| query | limit | int | 아니오 | 50 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/chat/rooms

인증은 JWT이며 소스는 ChatController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| kind | string | 예 | 기능 규약 참조 |
| name | string 또는 null | 아니오 | 기능 규약 참조 |
| memberIds | array | 예 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/chat/rooms/{id}

인증은 JWT이며 소스는 ChatController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/chat/rooms/{id}/members/me

인증은 JWT이며 소스는 ChatController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/chat/rooms/{id}/messages

인증은 JWT이며 소스는 ChatController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | before | Long | 아니오 | 없음 |
| query | after | Long | 아니오 | 없음 |
| query | tag | String | 아니오 | 없음 |
| query | limit | int | 아니오 | 50 |

커뮤니티 채팅방에서는 어느 쪽이든 차단한 사이의 메시지를 서로에게 주지 않는다. 방의 마지막 메시지와 읽지 않음 수, 검색, 나를 부른 메시지, 태그도 같다. 구성원 목록은 그대로이고 sequence는 건너뛸 수 있다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/chat/rooms/{id}/messages

인증은 JWT이며 소스는 ChatController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| clientMessageId | string | 예 | 기능 규약 참조 |
| body | string | 예 | 길이 ≤ 4000 |
| mentionUserIds | array | 예 | 기능 규약 참조 |

커뮤니티 이용이 제한된 동안에는 커뮤니티 채팅방만 403이다. 같은 clientMessageId의 재전송은 처음 결과를 준다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/chat/rooms/{id}/messages/{messageId}/report

인증은 JWT이며 소스는 ChatReportController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | messageId | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| reason | string | 예 | 길이 ≤ 200 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/chat/rooms/{id}/owner

인증은 JWT이며 소스는 ChatController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| userId | string | 예 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/chat/rooms/{id}/read

인증은 JWT이며 소스는 ChatController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| sequence | integer | 예 | 최소 0 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/chat/rooms/{id}/typing

인증은 JWT이며 소스는 ChatController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/chat/search

인증은 JWT이며 소스는 ChatController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | q | String | 예 | 없음 |
| query | roomId | String | 아니오 | 없음 |
| query | before | String | 아니오 | 없음 |
| query | limit | int | 아니오 | 50 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/chat/tagged-messages

인증은 JWT이며 소스는 ChatController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | tag | String | 예 | 없음 |
| query | before | String | 아니오 | 없음 |
| query | limit | int | 아니오 | 50 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/chat/tags

인증은 JWT이며 소스는 ChatController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | after | String | 아니오 | 없음 |
| query | limit | int | 아니오 | 50 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/cofocus/rooms

인증은 JWT이며 소스는 IntegrationController.java다. 제공자 연동 경계. 실행 요청은 503이며 조회는 미연결 상태를 반환한다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 아니오 | 길이 ≤ 200 |
| recordingConsent | boolean | 아니오 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/communities

인증은 JWT이며 소스는 CommunityController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | q | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/communities

인증은 JWT이며 소스는 CommunityController.java다. 성공 HTTP는 201다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| desc | string 또는 null | 아니오 | 기능 규약 참조 |
| emoji | string 또는 null | 아니오 | 기능 규약 참조 |
| category | string 또는 null | 아니오 | 기능 규약 참조 |
| joinPolicy | string | 예 | open/approval |
| visibility | string | 예 | public/private |
| capacity | integer | 예 | 최소 2 · 최대 500 |
| deadline | string 또는 null | 아니오 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/communities/{id}

인증은 JWT이며 소스는 CommunityController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/communities/{id}

인증은 JWT이며 소스는 CommunityController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/communities/{id}

인증은 JWT이며 소스는 CommunityController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| desc | string 또는 null | 아니오 | 기능 규약 참조 |
| emoji | string 또는 null | 아니오 | 기능 규약 참조 |
| category | string 또는 null | 아니오 | 기능 규약 참조 |
| joinPolicy | string | 예 | open/approval |
| visibility | string | 예 | public/private |
| capacity | integer | 예 | 최소 2 · 최대 500 |
| deadline | string 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 예 | 최소 1 |

커뮤니티 이용이 제한된 방장은 공개를 비공개로만 바꿀 수 있다. 다른 값은 저장된 것과 같아야 하고 아니면 403이다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/communities/{id}/challenges

인증은 JWT이며 소스는 CommunityController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/communities/{id}/challenges

인증은 JWT이며 소스는 CommunityController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| desc | string 또는 null | 아니오 | 기능 규약 참조 |
| startDate | string | 예 | date |
| days | integer | 예 | 최소 3 · 최대 100 |
| verify | string 또는 null | 아니오 | 기능 규약 참조 |
| minMinutes | integer 또는 null | 아니오 | 기능 규약 참조 |
| windowStart | string 또는 null | 아니오 | 기능 규약 참조 |
| windowEnd | string 또는 null | 아니오 | 기능 규약 참조 |
| openRecords | boolean 또는 null | 아니오 | 기능 규약 참조 |

verify는 self(직접 인증, 기본) 또는 record(실시간 실제 기록으로 확인). record이면 minMinutes(1~600) 필수. windowStart·windowEnd(HH:mm)는 record에서만 함께 정하며 끝이 시작보다 늦어야 한다(자정을 넘지 않음). openRecords=true(기록 공개 챌린지)는 record여야 한다. 만든 뒤에는 규칙을 바꾸지 않는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/communities/{id}/challenges/{challengeId}/checkins

인증은 JWT이며 소스는 CommunityController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | challengeId | String | 예 | 없음 |
| query | userId | String | 아니오 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/communities/{id}/challenges/{challengeId}/checkins/{date}

인증은 JWT이며 소스는 CommunityController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | challengeId | String | 예 | 없음 |
| path | date | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| sessionId | string | 아니오 | 길이 ≤ 100 |

본문 없이 보내면 직접 인증. sessionId는 내 실제 기록 중 실시간으로 시작·종료한 완료 기록(다른 계정·없는 기록은 404). 시간대가 없으면 기록 시작 날짜(사용자 하루 기준)가 인증 날짜와 같아야 하고, 시간대가 있으면 그 날짜의 시간대와 겹친 분이 minMinutes 이상이어야 한다. record 챌린지는 sessionId 필수. 같은 기록은 한 챌린지에서 한 번만 쓴다(409).

커뮤니티 이용이 제한된 동안에는 기록 공개 챌린지(openRecords)만 403이다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/communities/{id}/challenges/{challengeId}/join

인증은 JWT이며 소스는 CommunityController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | challengeId | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| consent | boolean | 아니오 | 기능 규약 참조 |

기록 공개 챌린지(openRecords)는 consent=true여야 참여한다. 끝난 챌린지는 409.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/communities/{id}/challenges/{challengeId}/members/me

인증은 JWT이며 소스는 CommunityController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | challengeId | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/communities/{id}/challenges/{challengeId}/ranking

인증은 JWT이며 소스는 CommunityController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | challengeId | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/communities/{id}/join

인증은 JWT이며 소스는 CommunityController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| message | string | 아니오 | 길이 ≤ 2000 |

커뮤니티 이용이 제한된 동안에는 승인 없이 바로 들어가는 가입과 초대 수락만, 메시지 없이 된다. 아니면 403이다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/communities/{id}/join-requests

인증은 JWT이며 소스는 CommunityController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/communities/{id}/join-requests/{userId}

인증은 JWT이며 소스는 CommunityController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | userId | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| approved | boolean | 예 | 기능 규약 참조 |
| reason | string | 아니오 | 길이 ≤ 2000 |

커뮤니티 이용이 제한된 방장의 처리에는 reason을 저장하지 않는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/communities/{id}/members

인증은 JWT이며 소스는 CommunityController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/communities/{id}/members

인증은 JWT이며 소스는 CommunityController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| userId | string | 예 | 길이 ≤ 36 |
| role | string | 아니오 | viewer/editor |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/communities/{id}/members/{userId}

인증은 JWT이며 소스는 CommunityController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | userId | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/communities/{id}/posts

인증은 JWT이며 소스는 CommunityController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/communities/{id}/posts

인증은 JWT이며 소스는 CommunityController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string 또는 null | 아니오 | 기능 규약 참조 |
| body | string | 예 | 길이 ≤ 20000 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/communities/{id}/posts/{postId}

인증은 JWT이며 소스는 CommunityController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | postId | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/communities/{id}/posts/{postId}

인증은 JWT이며 소스는 CommunityController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | postId | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string 또는 null | 아니오 | 기능 규약 참조 |
| body | string | 예 | 길이 ≤ 20000 |
| version | integer | 예 | 최소 1 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/communities/{id}/posts/{postId}/comments

인증은 JWT이며 소스는 CommunityController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | postId | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/communities/{id}/posts/{postId}/comments

인증은 JWT이며 소스는 CommunityController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | postId | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| body | string | 예 | 길이 ≤ 20000 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/communities/{id}/posts/{postId}/comments/{commentId}/report

인증은 JWT이며 소스는 ModerationController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | postId | String | 예 | 없음 |
| path | commentId | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| reason | string | 예 | 길이 ≤ 200 |

댓글 신고. 신고한 댓글은 신고한 사람의 목록에서 빠지고, 같은 댓글을 다시 신고하면 409.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/communities/{id}/posts/{postId}/like

인증은 JWT이며 소스는 CommunityController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | postId | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| liked | boolean | 예 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/communities/{id}/posts/{postId}/report

인증은 JWT이며 소스는 ModerationController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | postId | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| reason | string | 예 | 길이 ≤ 200 |

신고한 글은 신고한 사람의 목록에서 빠진다. 같은 글을 다시 신고하면 409.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/contacts

인증은 JWT이며 소스는 ContactsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/contacts

인증은 JWT이며 소스는 ContactsController.java다. 성공 HTTP는 201다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| name | string | 예 | 길이 ≤ 200 |
| relation | string 또는 null | 아니오 | 기능 규약 참조 |
| email | string 또는 null | 아니오 | 기능 규약 참조 |
| favorite | boolean 또는 null | 아니오 | 기능 규약 참조 |
| accountId | string 또는 null | 아니오 | 기능 규약 참조 |
| accountNickname | string 또는 null | 아니오 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/contacts/{id}

인증은 JWT이며 소스는 ContactsController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/contacts/{id}

인증은 JWT이며 소스는 ContactsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/contacts/{id}

인증은 JWT이며 소스는 ContactsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| name | string | 예 | 길이 ≤ 200 |
| relation | string 또는 null | 아니오 | 기능 규약 참조 |
| email | string 또는 null | 아니오 | 기능 규약 참조 |
| favorite | boolean 또는 null | 아니오 | 기능 규약 참조 |
| accountId | string 또는 null | 아니오 | 기능 규약 참조 |
| accountNickname | string 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 예 | 최소 1 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/contacts/{id}/account

인증은 JWT이며 소스는 ContactAccountController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/contacts/{id}/account

인증은 JWT이며 소스는 ContactAccountController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| version | integer | 예 | 최소 1 |

연락처 이메일과 정확히 같은 활성 계정을 찾아 accountId·accountNickname을 넣는다(Q-21). 이메일이 없으면 400, 없는 계정·자기 자신·차단은 같은 404, 사람 찾기와 같은 1분 20번 제한(429). 일반 저장에서는 이 두 값을 받지 않고, 이메일이 바뀌면 연결을 끊는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/content

인증은 JWT이며 소스는 SupportController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/ddays

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/ddays

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| body | string 또는 null | 아니오 | 기능 규약 참조 |
| date | string | 예 | date |
| category | string 또는 null | 아니오 | 기능 규약 참조 |
| pinned | boolean 또는 null | 아니오 | 기능 규약 참조 |
| notifyDays | array 또는 null | 아니오 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/ddays/{id}

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/ddays/{id}

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/ddays/{id}

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| body | string 또는 null | 아니오 | 기능 규약 참조 |
| date | string | 예 | date |
| category | string 또는 null | 아니오 | 기능 규약 참조 |
| pinned | boolean 또는 null | 아니오 | 기능 규약 참조 |
| notifyDays | array 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 예 | 최소 1 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/diaries

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/diaries

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| body | string 또는 null | 아니오 | 기능 규약 참조 |
| date | string | 예 | date |
| mood | string 또는 null | 아니오 | 기능 규약 참조 |
| tags | array 또는 null | 아니오 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/diaries/{id}

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/diaries/{id}

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/diaries/{id}

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| body | string 또는 null | 아니오 | 기능 규약 참조 |
| date | string | 예 | date |
| mood | string 또는 null | 아니오 | 기능 규약 참조 |
| tags | array 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 예 | 최소 1 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/diary/{date}

인증은 JWT이며 소스는 EventDiaryMemoController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | date | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/diary/{date}

인증은 JWT이며 소스는 EventDiaryMemoController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | date | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/diary/{date}

인증은 JWT이며 소스는 EventDiaryMemoController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | date | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| body | string 또는 null | 아니오 | 기능 규약 참조 |
| date | string | 아니오 | date |
| mood | string 또는 null | 아니오 | 기능 규약 참조 |
| tags | array 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 아니오 | 최소 1 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/diary/calendar

인증은 JWT이며 소스는 EventDiaryMemoController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | year | int | 예 | 없음 |
| query | month | int | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/events

인증은 JWT이며 소스는 EventController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | LocalDate | 아니오 | 없음 |
| query | to | LocalDate | 아니오 | 없음 |
| query | keyword | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/events

인증은 JWT이며 소스는 EventController.java다. 성공 HTTP는 201다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 기능 규약 참조 |
| category | string 또는 null | 아니오 | 기능 규약 참조 |
| date | string | 예 | date |
| startTime | string 또는 null | 아니오 | 기능 규약 참조 |
| endTime | string 또는 null | 아니오 | 기능 규약 참조 |
| location | string 또는 null | 아니오 | 기능 규약 참조 |
| visibility | string 또는 null | 아니오 | 기능 규약 참조 |
| note | string 또는 null | 아니오 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/events/{eventId}

인증은 JWT이며 소스는 EventController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | eventId | Long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/events/{eventId}

인증은 JWT이며 소스는 EventController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | eventId | Long | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 기능 규약 참조 |
| category | string 또는 null | 아니오 | 기능 규약 참조 |
| date | string | 예 | date |
| startTime | string 또는 null | 아니오 | 기능 규약 참조 |
| endTime | string 또는 null | 아니오 | 기능 규약 참조 |
| location | string 또는 null | 아니오 | 기능 규약 참조 |
| visibility | string 또는 null | 아니오 | 기능 규약 참조 |
| note | string 또는 null | 아니오 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/events/{eventId}/following

인증은 JWT이며 소스는 EventController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | eventId | Long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/events/{eventId}/following

인증은 JWT이며 소스는 EventController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | eventId | Long | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 기능 규약 참조 |
| category | string 또는 null | 아니오 | 기능 규약 참조 |
| date | string | 예 | date |
| startTime | string 또는 null | 아니오 | 기능 규약 참조 |
| endTime | string 또는 null | 아니오 | 기능 규약 참조 |
| location | string 또는 null | 아니오 | 기능 규약 참조 |
| visibility | string 또는 null | 아니오 | 기능 규약 참조 |
| note | string 또는 null | 아니오 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/events/recurring

인증은 JWT이며 소스는 EventController.java다. 성공 HTTP는 201다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 기능 규약 참조 |
| category | string 또는 null | 아니오 | 기능 규약 참조 |
| startDate | string | 예 | date |
| until | string | 예 | date |
| freq | string | 예 | DAILY/WEEKLY/MONTHLY/YEARLY |
| startTime | string 또는 null | 아니오 | 기능 규약 참조 |
| endTime | string 또는 null | 아니오 | 기능 규약 참조 |
| location | string 또는 null | 아니오 | 기능 규약 참조 |
| visibility | string 또는 null | 아니오 | 기능 규약 참조 |
| note | string 또는 null | 아니오 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/events/templates

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/events/templates

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| color | string 또는 null | 아니오 | 기능 규약 참조 |
| category | string 또는 null | 아니오 | 기능 규약 참조 |
| duration | integer | 예 | 최소 1 · 최대 1440 |
| repeat | string 또는 null | 아니오 | 기능 규약 참조 |
| alarm | integer 또는 null | 아니오 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/events/templates/{id}

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/events/templates/{id}

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/events/templates/{id}

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| color | string 또는 null | 아니오 | 기능 규약 참조 |
| category | string 또는 null | 아니오 | 기능 규약 참조 |
| duration | integer | 예 | 최소 1 · 최대 1440 |
| repeat | string 또는 null | 아니오 | 기능 규약 참조 |
| alarm | integer 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 예 | 최소 1 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/events/templates/{id}/apply

인증은 JWT이며 소스는 RecordActionsController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| date | string | 예 | date |
| startTime | string | 예 | 길이 ≤ 5 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/focus/room

인증은 JWT이며 소스는 FocusRoomController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/focus/rooms/{roomId}

인증은 JWT이며 소스는 FocusRoomController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | roomId | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/focus/rooms/{roomId}

인증은 JWT이며 소스는 FocusRoomController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | roomId | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/focus/rooms/{roomId}

인증은 JWT이며 소스는 FocusRoomController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | roomId | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| recordingId | string | 예 | 기능 규약 참조 |
| join | boolean | 예 | 기능 규약 참조 |

join true는 참여(12시간을 새로 센다). false는 자동 갱신으로, 같은 방에 참여 중일 때만 기록 번호를 바꾸고 만료는 그대로다. 다른 칸이 있으면 400이다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/focus/sessions

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/focus/sessions

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 201다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| date | string | 예 | date |
| category | string 또는 null | 아니오 | 기능 규약 참조 |
| mode | string | 예 | pomodoro/stopwatch/free |
| duration | integer | 예 | 최소 1 · 최대 1440 |
| startedAt | string | 예 | date-time |
| endedAt | string 또는 null | 아니오 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/focus/sessions/{id}

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/focus/sessions/{id}

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/focus/sessions/{id}

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| date | string | 예 | date |
| category | string 또는 null | 아니오 | 기능 규약 참조 |
| mode | string | 예 | pomodoro/stopwatch/free |
| duration | integer | 예 | 최소 1 · 최대 1440 |
| startedAt | string | 예 | date-time |
| endedAt | string 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 예 | 최소 1 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/home/summary

인증은 JWT이며 소스는 InsightController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | date | String | 아니오 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/insight/generate

인증은 JWT이며 소스는 IntegrationController.java다. 제공자 연동 경계. 실행 요청은 503이며 조회는 미연결 상태를 반환한다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| from | string | 아니오 | date |
| to | string | 아니오 | date |
| features | array | 아니오 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/integrations/capabilities

인증은 JWT이며 소스는 IntegrationController.java다. 제공자 연동 경계. 실행 요청은 503이며 조회는 미연결 상태를 반환한다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/memos

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/memos

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| body | string 또는 null | 아니오 | 기능 규약 참조 |
| date | string 또는 null | 아니오 | 기능 규약 참조 |
| color | string 또는 null | 아니오 | 기능 규약 참조 |
| actionable | boolean 또는 null | 아니오 | 기능 규약 참조 |
| tags | array 또는 null | 아니오 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/memos/{id}

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/memos/{id}

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/memos/{id}

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| header | Idempotency-Key | String | 아니오 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| body | string 또는 null | 아니오 | 기능 규약 참조 |
| date | string 또는 null | 아니오 | 기능 규약 참조 |
| color | string 또는 null | 아니오 | 기능 규약 참조 |
| actionable | boolean 또는 null | 아니오 | 기능 규약 참조 |
| tags | array 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 예 | 최소 1 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/memos/{id}/convert-to-task

인증은 JWT이며 소스는 RecordActionsController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| version | integer | 예 | 최소 1 |
| due | string | 아니오 | date |
| category | string | 아니오 | 길이 ≤ 200 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/memos/stt

인증은 JWT이며 소스는 IntegrationController.java다. 제공자 연동 경계. 실행 요청은 503이며 조회는 미연결 상태를 반환한다.

file을 multipart/form-data로 전달한다. boundary는 HTTP 클라이언트가 지정한다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/mentor/applications

인증은 JWT이며 소스는 MentorController.java다. 성공 HTTP는 201다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| files | array | 예 | PDF·PNG·JPEG·WebP 1~3개. 한 개 1바이트~5 MiB, 합계 10 MiB. 확장자와 파일 내용의 형식이 모두 맞아야 한다. |
| company | string | 예 | 길이 ≤ 80 · 앞뒤 공백은 잘라 낸다. 제어·서식 문자(폭 없는 문자, 글자 방향 문자)나 줄 구분 문자가 있거나 보이는 글자가 없으면(공백·채움 문자·결합 표시뿐) 400. |
| jobGroup | string | 예 | 개발/기획/디자인/마케팅/영업/경영지원/연구/기타 |
| yearsBand | string | 예 | 1~3년/4~6년/7~9년/10년+ |
| consent | boolean | 예 | 증빙 파일 수집·이용 동의. |

선배 인증 신청. 모두 검사한 뒤 저장하며 하나라도 틀리면 400이고 아무것도 남지 않는다. 대기 신청이 있으면 409, 정지·탈퇴 신청 계정은 403. 요청 11 MiB·파일 하나 10 MiB의 서버 상한을 넘으면 검사 전에 413이다. 본문이 더 크면 서버가 연결을 끊어 413 응답을 읽지 못할 수 있다. 기존 승인은 새 신청과 상관없이 그대로다.

모든 칸을 multipart/form-data로 전달한다(files는 파일마다 반복). boundary는 HTTP 클라이언트가 지정한다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/mentor/applications/pending

인증은 JWT이며 소스는 MentorController.java다. 성공 HTTP는 204다.

대기 신청을 취소하고 증빙 파일을 지운다. 기존 승인은 그대로다. 대기 신청이 없으면 404, 정지·탈퇴 신청 계정은 403.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/mentor/helpful/{kind}/{id}

인증은 JWT이며 소스는 MentorContentController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | kind | String | 예 | 없음 |
| path | id | String | 예 | 없음 |

내 도움됐어요를 되돌린다. 남긴 적이 없어도 200이고 대상 검사는 PUT과 같다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/mentor/helpful/{kind}/{id}

인증은 JWT이며 소스는 MentorContentController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | kind | String | 예 | 없음 |
| path | id | String | 예 | 없음 |

남의 팁·답변에 도움됐어요를 남긴다. kind는 TIP·ANSWER이고 다른 값은 400. 다시 보내도 한 사람은 한 번만 센다. 내 글은 400, 없거나 보이지 않는(숨김·지움·차단·닫힌 계정의 팁) 대상은 404, 정지 계정은 403. 지운 질문의 답변은 상세에서 보이므로 된다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/mentor/me

인증은 JWT이며 소스는 MentorController.java다. 성공 HTTP는 200다.

내 선배 인증 상태. 승인이 있으면 verified 또는 expired이고 대기 신청은 pending에 함께 담는다. 없으면 none·pending·rejected·revoked·timedOut(30일 동안 심사 없음). rejectReason은 마지막 신청이 반려일 때(승인이 있으면 그 승인 뒤의 반려일 때)만 준다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/mentor/posts

인증은 JWT이며 소스는 MentorContentController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | kind | String | 아니오 | 없음 |
| query | topic | String | 아니오 | 없음 |
| query | jobGroup | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | sort | String | 아니오 | latest |
| query | page | int | 아니오 | 0 |

보이는 팁·질문을 20개씩 준다. kind는 TIP·QUESTION, sort는 latest(기본)·helpful이고 모르는 값이나 음수 page는 400. q는 제목·본문의 부분 일치이며 %와 _도 글자로 찾는다. 정지·삭제·탈퇴 신청 작성자의 팁은 나오지 않는다. helpfulCount는 팁은 받은 수, 질문은 답변들이 받은 수의 합이다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/mentor/posts

인증은 JWT이며 소스는 MentorContentController.java다. 성공 HTTP는 201다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| kind | string | 예 | TIP/QUESTION |
| title | string | 예 | 길이 ≤ 100 · 앞뒤 공백은 잘라 낸다. 제어·서식 문자나 줄 구분 문자가 있거나 보이는 글자가 없으면 400. |
| body | string | 예 | 길이 ≤ 5000 · 줄바꿈·탭·U+200D(이모지 잇기)는 남기고 CRLF는 LF로 바꾼다. 그 밖의 검사는 title과 같다. |
| topic | string | 예 | 면접/포트폴리오/이력서/연봉 협상/회사 생활/직무 소개/법률·세무/기타 |
| jobGroup | string | 예 | 개발/기획/디자인/마케팅/영업/경영지원/연구/기타 |
| anonymous | boolean | 아니오 | 질문만 익명으로 쓸 수 있고 쓴 뒤 바꾸지 못한다. 팁에 true, 참·거짓이 아닌 값은 400. |

팁·질문 쓰기. 팁은 선배 인증이 만료 전인 계정만 되고 아니면 403. 질문은 로그인한 사용자(탈퇴 신청 중 포함)가 쓰며 지난 24시간에 10개까지(지우거나 숨긴 것도 센다, 넘으면 429). 글쓰기 규칙에 동의하지 않았으면 409. 정지 계정은 403. 모르는 칸·금칙어는 400.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/mentor/posts/{id}

인증은 JWT이며 소스는 MentorContentController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

내 글 지우기. 행은 남기고 제목·본문을 비운다. 선배 인증이 끝났거나 탈퇴 신청 중이어도 된다. 남의 글은 403, 이미 지웠거나 숨긴 글은 404.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/mentor/posts/{id}

인증은 JWT이며 소스는 MentorContentController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

글 하나와 답변·댓글. 지웠거나 숨겼거나 작성자 계정이 닫힌 팁은 404. 신고로 가린 글·답변·댓글은 30일 동안 작성자에게만 보이고, 가린 채택 답변은 채택·해결 표시에서 빠진다. 익명 질문의 작성자는 author.kind=anonymous, 그가 단 답글은 asker이고 둘 다 userId·nickname이 없다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/mentor/posts/{id}

인증은 JWT이며 소스는 MentorContentController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 100 · 앞뒤 공백은 잘라 낸다. 제어·서식 문자나 줄 구분 문자가 있거나 보이는 글자가 없으면 400. |
| body | string | 예 | 길이 ≤ 5000 · 줄바꿈·탭·U+200D(이모지 잇기)는 남기고 CRLF는 LF로 바꾼다. 그 밖의 검사는 title과 같다. |
| topic | string | 예 | 면접/포트폴리오/이력서/연봉 협상/회사 생활/직무 소개/법률·세무/기타 |
| jobGroup | string | 예 | 개발/기획/디자인/마케팅/영업/경영지원/연구/기타 |
| version | integer | 예 | 최소 1 |

내 글 고치기. 남의 글은 403, 없거나 보이지 않는 글은 404, version이 다르면 409. 팁은 선배 인증이 만료 전이고 탈퇴 신청 중이 아닐 때만 고친다. kind·anonymous는 바꿀 수 없고 보내면 400. 정지 계정은 403.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/mentor/posts/{id}/accepted

인증은 JWT이며 소스는 MentorContentController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| replyId | string,null | 예 | 길이 ≤ 26 · 이 질문의 답변 ID. null이면 채택을 푼다. 칸을 빼면 400. |

질문자가 답변 하나를 채택하거나 바꾸거나(replyId) 푼다(null). 질문자가 아니면 403, 팁이거나 이 질문의 보이는 답변이 아니면 400.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/mentor/posts/{id}/replies

인증은 JWT이며 소스는 MentorContentController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| kind | string | 예 | ANSWER/COMMENT |
| body | string | 예 | 길이 ≤ 5000 · 답변 5000자, 댓글 1000자. 검사는 글 본문과 같다. |

답변·댓글 달기. 답변은 질문에만(팁이면 400) 선배 인증이 만료 전인 계정이 달고, 자기 질문에는 403. 댓글은 팁·질문에 로그인한 사용자(탈퇴 신청 중 포함)가 단다. 규칙에 동의하지 않았으면 409, 없거나 보이지 않는 글은 404.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/mentor/profile

인증은 JWT이며 소스는 MentorController.java다. 성공 HTTP는 200다.

내 선배 프로필. 저장 전에는 DRAFT·version 0이다. 승인받은 적이 없으면 403. badge는 현재 승인의 값이고(만료 포함) 해제돼 승인이 없으면 빠진다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/mentor/profile

인증은 JWT이며 소스는 MentorController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| employment | string,null | 아니오 | 재직 중/퇴사/ |
| jobSub | string,null | 아니오 | 길이 ≤ 40 |
| industry | string,null | 아니오 | 길이 ≤ 40 |
| companySize | string,null | 아니오 | 1~9/10~99/100~999/1000+/ |
| intro | string,null | 아니오 | 길이 ≤ 1000 |
| topics | array | 아니오 | 기능 규약 참조 |
| showCompany | boolean | 아니오 | 기능 규약 참조 |
| showEmployment | boolean | 아니오 | 기능 규약 참조 |
| version | integer | 예 | 최소 0 |
| status | string | 예 | DRAFT/PUBLIC/RESTING |

프로필 전체를 바꾼다. 보내지 않거나 빈 값인 칸은 비우고 showCompany·showEmployment는 false가 된다. 글 칸은 앞뒤 공백을 자르며 제어·서식 문자나 줄 구분 문자가 있거나 보이는 글자가 없으면 400. intro만 줄바꿈·탭·U+200D(이모지 잇기)를 남기며, 이 문자만 있거나 채움 문자와 섞인 값은 400이다. PUBLIC 저장에는 intro와 topics 1개 이상이 있어야 하고, 빠지면 빠진 항목을 알리는 400이다. version은 조회에서 받은 값이다(저장 전에는 0).

내 선배 프로필 저장. 승인받은 적이 없거나, 관리자가 숨긴(HIDDEN) 프로필이거나, 이용이 중지된 계정이면 403. PUBLIC은 선배 역할이 있고 인증이 만료 전이며 탈퇴 신청 중이 아닐 때만 되고 아니면 403(DRAFT·RESTING은 된다). version이 다르면 409. 모르는 칸(회사 이름 등 badge 값 포함)과 HIDDEN은 400. 커뮤니티 이용이 제한된 동안에는 본문이 저장된 것과 같고 status가 DRAFT·RESTING인 저장만 된다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/mentor/questions/similar

인증은 JWT이며 소스는 MentorContentController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | title | String | 예 | 없음 |

title에 든 2자 이상 낱말(서로 다른 앞의 다섯 개)이 제목에 많이 들어간 순, 같으면 최신순으로 다섯 건까지. 보이는 질문만 나오고 지운 질문은 빠진다. 맞는 낱말이 없으면 빈 목록이다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/mentor/replies/{id}

인증은 JWT이며 소스는 MentorContentController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

내 답변·댓글 지우기. 행은 남기고 본문을 비우며 채택한 답변이면 채택을 푼다. 선배 인증이 끝났거나 탈퇴 신청 중이거나 글이 지워졌어도 된다. 남의 것은 403, 이미 지웠거나 숨긴 것은 404.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/mentor/replies/{id}

인증은 JWT이며 소스는 MentorContentController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| body | string | 예 | 길이 ≤ 5000 · 답변 5000자, 댓글 1000자. 종류는 바꿀 수 없다. |
| version | integer | 예 | 최소 1 |

내 답변·댓글 고치기. 남의 것은 403, 지웠거나 숨겼거나 글이 보이지 않으면 404, version이 다르면 409. 답변은 선배 인증이 만료 전일 때만 고친다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/mentor/reports

인증은 JWT이며 소스는 MentorReportController.java다. 성공 HTTP는 201다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| targetKind | string | 예 | POST/REPLY/PROFILE |
| targetId | string | 예 | 길이 ≤ 36 · POST·REPLY는 글·답글 ID, PROFILE은 계정 ID. |
| reason | string | 예 | 광고·영업/개인정보 요구/부적절한 조언/회사 기밀/욕설 |

선배 팁·질문(POST)·답변·댓글(REPLY)·프로필(PROFILE) 신고. 보이지 않는 대상은 404, 내 글은 400, 같은 대상을 다시 신고하면 409, 다른 신고와 합쳐 24시간에 20건을 넘으면 429, 모르는 사유·종류는 400, 정지 계정은 403.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/mentor/rules/agreement

인증은 JWT이며 소스는 MentorContentController.java다. 성공 HTTP는 204다.

선배 글쓰기 규칙에 동의한다. 이미 동의했어도 204다. 정지 계정은 403이고, 탈퇴 신청 중에도 질문·댓글을 쓰려면 동의할 수 있다. 동의 여부는 GET /api/mentor/me의 rulesAgreed다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/mentor/users/{userId}

인증은 JWT이며 소스는 MentorController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | userId | String | 예 | 없음 |

남이 보는 선배 프로필. 승인이 있고(만료면 badge.state=expired) 계정이 열려 있으며 소개·답변 주제가 있는 PUBLIC 프로필만 준다. 작성 중·쉬는 중·숨김·해제·닫힌 계정·차단 관계는 404. tips·answers는 보이는 것만 최신순 20개씩이고, 익명 질문과 댓글은 넣지 않는다(남의 익명 질문에 단 답변은 넣는다).

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/money/entries

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/money/entries

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| body | string 또는 null | 아니오 | 기능 규약 참조 |
| date | string | 예 | date |
| amount | integer | 예 | 최소 -1000000000000 · 최대 1000000000000 |
| type | string | 예 | in/out |
| category | string 또는 null | 아니오 | 기능 규약 참조 |

KRW 정수. type=in은 양수, out은 음수. 0은 거부한다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/money/entries/{id}

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/money/entries/{id}

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/money/entries/{id}

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| body | string 또는 null | 아니오 | 기능 규약 참조 |
| date | string | 예 | date |
| amount | integer | 예 | 최소 -1000000000000 · 최대 1000000000000 |
| type | string | 예 | in/out |
| category | string 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 예 | 최소 1 |

KRW 정수. type=in은 양수, out은 음수. 0은 거부한다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/money/summary

인증은 JWT이며 소스는 RecordActionsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/notices

인증은 JWT이며 소스는 SupportController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/notifications

인증은 JWT이며 소스는 RecordActionsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |
| query | q | String | 아니오 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/notifications/{id}

인증은 JWT이며 소스는 RecordActionsController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

사용자가 지운 마감(due:)·루틴(routine:) 알림은 그 알림이 유효한 동안(루틴은 그날, 지원 마감은 최대 8일 안) 다시 만들지 않는다(DEC-79). 지운 자동화(auto:) 알림은 같은 ID로 다시 만들지 않는다(DEC-263).

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/notifications/{id}/actions/{action}

인증은 JWT이며 소스는 NotificationRefreshController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | action | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/notifications/{id}/read

인증은 JWT이며 소스는 RecordActionsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/notifications/due-refresh

인증은 JWT이며 소스는 NotificationRefreshController.java다. 성공 HTTP는 200다.

마감·루틴 알림, 선배 인증 만료 알림, 켜 둔 자동화 규칙의 알림(kind 자동화, id 머리말 auto:)을 만들고 새로 만든 수를 created로 준다. 마감·루틴과 자동화는 같은 사용자에게 각각 5분에 한 번만 계산한다. 자동화는 규칙마다 최근 5개까지만 본다(DEC-262).

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/notifications/read-all

인증은 JWT이며 소스는 RecordActionsController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/planner/canvas

인증은 JWT이며 소스는 RecordActionsController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/planner/canvas

인증은 JWT이며 소스는 RecordActionsController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| columns | array | 예 | 기능 규약 참조 |
| cards | array | 예 | 기능 규약 참조 |
| version | integer | 아니오 | 최소 1 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/planner/daily

인증은 JWT이며 소스는 PlannerViewController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | date | LocalDate | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/planner/items

인증은 JWT이며 소스는 PlannerController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | date | LocalDate | 아니오 | 없음 |
| query | type | PlannerItem.ItemType | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | status | PlannerItem.ItemStatus | 아니오 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/planner/items

인증은 JWT이며 소스는 PlannerController.java다. 성공 HTTP는 201다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| id | integer 또는 null | 아니오 | 기능 규약 참조 |
| type | string | 예 | EVENT/TASK/ROUTINE/DIARY/MEMO/ACTUAL |
| title | string | 예 | 기능 규약 참조 |
| category | string 또는 null | 아니오 | 기능 규약 참조 |
| date | string 또는 null | 아니오 | 기능 규약 참조 |
| startTime | string 또는 null | 아니오 | 기능 규약 참조 |
| endTime | string 또는 null | 아니오 | 기능 규약 참조 |
| status | string 또는 null | 아니오 | 기능 규약 참조 |
| dday | boolean | 아니오 | 기능 규약 참조 |
| note | string 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 아니오 | 최소 0 · 최대 0 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/planner/items/{id}

인증은 JWT이며 소스는 PlannerController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | long | 예 | 없음 |
| query | version | Long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/planner/items/{id}

인증은 JWT이며 소스는 PlannerController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | long | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| id | integer 또는 null | 아니오 | 기능 규약 참조 |
| type | string | 예 | EVENT/TASK/ROUTINE/DIARY/MEMO/ACTUAL |
| title | string | 예 | 기능 규약 참조 |
| category | string 또는 null | 아니오 | 기능 규약 참조 |
| date | string 또는 null | 아니오 | 기능 규약 참조 |
| startTime | string 또는 null | 아니오 | 기능 규약 참조 |
| endTime | string 또는 null | 아니오 | 기능 규약 참조 |
| status | string 또는 null | 아니오 | 기능 규약 참조 |
| dday | boolean | 아니오 | 기능 규약 참조 |
| note | string 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 예 | 최소 1 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PATCH /api/planner/items/{id}/status

인증은 JWT이며 소스는 PlannerController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | long | 예 | 없음 |
| query | status | PlannerItem.ItemStatus | 예 | 없음 |
| query | version | Long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/planner/monthly

인증은 JWT이며 소스는 PlannerViewController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | year | int | 예 | 없음 |
| query | month | int | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/planner/preferences

인증은 JWT이며 소스는 PlannerPreferenceController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/planner/preferences

인증은 JWT이며 소스는 PlannerPreferenceController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| defaultView | string | 예 | DAILY/WEEKLY/MONTHLY/YEARLY |
| version | integer | 예 | 최소 0 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/planner/recordings

인증은 JWT이며 소스는 ActualRecordingController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/planner/recordings/{id}

인증은 JWT이며 소스는 ActualRecordingController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/planner/recordings/{id}/cancel

인증은 JWT이며 소스는 ActualRecordingController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| version | integer | 예 | 최소 1 |

끝내지 않은 기록을 지우고 원본 연결도 지운다. 끝낸 기록은 409, 다른 계정 기록은 404.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/planner/recordings/{id}/finish

인증은 JWT이며 소스는 ActualRecordingController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| requestId | string | 예 | 길이 ≤ 80 |
| version | integer | 예 | 최소 1 |
| endedAt | string | 예 | date-time · 시작 이후·마지막 일시정지·재개 이후·서버 현재 시각+5초 이내. 일시정지 중이면 그 일시정지를 이 시각에서 닫는다(그 일시정지 시작과 같은 시각이면 길이 0이라 구간을 버리고 끝낸다). 응답 유실 시 같은 식별자와 시각으로 재전송. |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/planner/recordings/{id}/pause

인증은 JWT이며 소스는 ActualRecordingController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| version | integer | 예 | 최소 1 |

진행 중(RUNNING) 기록을 서버 현재 시각으로 일시정지한다. 기록 하나에 100번까지. 상태나 version이 다르면 409.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/planner/recordings/{id}/reopen

인증은 JWT이며 소스는 ActualRecordingController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| version | integer | 예 | 최소 1 |

끝낸 기록을 60초 안에 다시 진행 중(또는 일시정지)으로 돌린다. 시간이 지났거나, 다른 기록이 진행 중이거나, 뒤에 끝낸 기록이 있거나, 다른 항목에 넣은 기록이면 409. 상태나 version이 달라도 409, 다른 계정 기록은 404.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/planner/recordings/{id}/resume

인증은 JWT이며 소스는 ActualRecordingController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| version | integer | 예 | 최소 1 |

일시정지(PAUSED) 기록의 마지막 일시정지를 서버 현재 시각으로 닫고 다시 시작한다. 상태나 version이 다르면 409.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/planner/recordings/current

인증은 JWT이며 소스는 ActualRecordingController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/planner/recordings/start

인증은 JWT이며 소스는 ActualRecordingController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| requestId | string | 예 | 길이 ≤ 80 |
| title | string | 예 | 길이 ≤ 200 |
| timeZone | string | 예 | 길이 ≤ 200 |
| sourceKind | string | 아니오 | task/schedule · 할 일·일정에서 시작할 때 원본 종류. sourceId와 함께 보낸다. 다른 계정의 원본이면 404. |
| sourceId | string | 아니오 | 길이 ≤ 100 |
| mode | string | 아니오 | pomodoro/countdown/stopwatch · 집중 타이머 종류. 빼면 플래너의 실제 기록이다. |
| targetMinutes | integer | 아니오 | 최소 1 · 최대 1440 · 포모도로·카운트다운에만 필수. 스톱워치·모드 없는 기록에 보내면 400. |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/planner/reschedule/apply

인증은 JWT이며 소스는 RescheduleController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| moves | array | 예 | 기능 규약 참조 |

고른 항목만 옮긴다. 항목마다 version이 지금 값과 다르면 옮기지 않고 conflicts(reason changed·missing)에 넣고, 나머지는 옮긴다. 되돌리기도 같은 경로로 원래 시각과 옮긴 뒤 version을 보낸다. 같은 순간의 동시 쓰기는 요청 전체가 409일 수 있다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/planner/reschedule/preview

인증은 JWT이며 소스는 RescheduleController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| date | string | 예 | date |
| from | string | 예 | 이 시각 이후 시작하는 계획 블록과 이후 마감인 할 일만 옮긴다 |
| delayMinutes | integer | 예 | 최소 5 · 최대 480 |

재배치안(PR-19 UF-137, Q-36). 아무것도 바꾸지 않는다. 계획 블록은 (원래 시작+밀린 분)과 앞 블록 끝 중 늦은 때에 놓고, 일정·그 전에 시작한 블록과 겹치면 그 뒤로 민다. 마감 시각 있는 할 일은 마감을 밀린 분만큼 늦춘다. 자정을 넘으면 unplaced. 일정(SCHEDULE)은 옮기지 않는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/planner/reviews

인증은 JWT이며 소스는 RecordActionsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

내 플래너 회고를 최근에 만든 순서로 준다. id는 날짜다. 검색·내 글처럼 지난 회고를 모아 보일 때 쓴다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/planner/reviews/{date}

인증은 JWT이며 소스는 RecordActionsController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | date | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/planner/reviews/{date}

인증은 JWT이며 소스는 RecordActionsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | date | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/planner/reviews/{date}

인증은 JWT이며 소스는 RecordActionsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | date | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| body | string | 예 | 길이 ≤ 20000 |
| date | string | 아니오 | date |
| version | integer | 아니오 | 최소 1 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/planner/templates

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/planner/templates

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 201다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| color | string 또는 null | 아니오 | 기능 규약 참조 |
| blocks | array | 예 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/planner/templates/{id}

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/planner/templates/{id}

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/planner/templates/{id}

인증은 JWT이며 소스는 RecordsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| color | string 또는 null | 아니오 | 기능 규약 참조 |
| blocks | array | 예 | 기능 규약 참조 |
| version | integer | 예 | 최소 1 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/planner/templates/{id}/apply

인증은 JWT이며 소스는 RecordActionsController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| date | string | 예 | date |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/planner/upcoming

인증은 JWT이며 소스는 PlannerViewController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | days | int | 아니오 | 7 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/planner/weekly

인증은 JWT이며 소스는 PlannerViewController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | start | LocalDate | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/planner/yearly

인증은 JWT이며 소스는 PlannerViewController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | year | int | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/public/portfolios/{token}

인증은 공개이며 소스는 PortfolioLinkController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | token | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/public/portfolios/{token}/attachments/{id}

인증은 공개이며 소스는 PortfolioLinkController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | token | String | 예 | 없음 |
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/public/portfolios/{token}/attachments/{id}

인증은 공개이며 소스는 PortfolioLinkController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | token | String | 예 | 없음 |
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| password | string | 아니오 | 길이 ≤ 100 |

공개 첨부 내려받기. 비밀번호 링크는 unlock과 같은 확인·같은 틀린 횟수 세기(틀리면 401, 10번이면 403 잠김)이고, 비밀번호 없는 링크는 본문 없이 받는다. 링크가 열려 있고 파일이 링크 소유자의 공개로 켠 파일이며 링크 항목에 붙은 것일 때만 주고, 하나라도 어긋나면 같은 404다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/public/portfolios/{token}/unlock

인증은 공개이며 소스는 PortfolioLinkController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | token | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| password | string | 예 | 길이 ≤ 100 |

비밀번호가 걸린 링크 열기(Q-39). 맞으면 공개 항목, 틀리면 401, 틀린 횟수가 10번이 되면 403(잠김). 비밀번호가 없는 링크는 바로 내용을 준다. 만료·닫힘은 404.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/record-links

인증은 JWT이며 소스는 RecordLinkController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | kind | String | 예 | 없음 |
| query | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/reports/{reportKey}

인증은 JWT이며 소스는 ReportController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | reportKey | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/reports/{reportKey}

인증은 JWT이며 소스는 ReportController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | reportKey | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| body | string 또는 null | 아니오 | 기능 규약 참조 |
| date | string | 예 | date |
| category | string 또는 null | 아니오 | 기능 규약 참조 |
| parentId | string 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 아니오 | 최소 1 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/reports/{reportKey}/sub-reports

인증은 JWT이며 소스는 ReportController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | reportKey | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/reports/draft

인증은 JWT이며 소스는 ReportController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| date | string | 예 | date |
| category | string | 아니오 | 길이 ≤ 200 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/reports/time-blocks

인증은 JWT이며 소스는 ReportController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | date | String | 예 | 없음 |
| query | categoryName | String | 아니오 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/routine-records

인증은 JWT이며 소스는 ScheduleController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |
| query | q | String | 아니오 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/routine-records

인증은 JWT이며 소스는 ScheduleController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| body | string 또는 null | 아니오 | 기능 규약 참조 |
| category | string 또는 null | 아니오 | 기능 규약 참조 |
| startDate | string | 예 | date |
| time | string | 예 | 길이 ≤ 200 |
| duration | integer | 예 | 최소 1 · 최대 1440 |
| days | array | 예 | 기능 규약 참조 |
| goal | Goal | 예 | 기능 규약 참조 |
| notify | boolean 또는 null | 아니오 | 기능 규약 참조 |
| reminderMinutes | integer 또는 null | 아니오 | 기능 규약 참조 |
| paused | boolean 또는 null | 아니오 | 기능 규약 참조 |
| pausedFrom | string 또는 null | 아니오 | 기능 규약 참조 |
| pausedRanges | string 또는 null | 아니오 | 기능 규약 참조 |
| recurrence | Recurrence 또는 null | 아니오 | 기능 규약 참조 |

저장할 때 recurrence.exceptions에 새로 더한 쉬는 날(skip)이 이미 완료한 날이면 400 "이미 완료한 날은 쉬는 날로 정할 수 없어요."다. 이미 있던 쉬는 날은 다시 검사하지 않는다. 예외는 반복마다 최대 366개이며 넘으면 400 "쉬는 날·회차 변경은 반복마다 최대 366개입니다."다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/routine-records/{id}

인증은 JWT이며 소스는 ScheduleController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/routine-records/{id}

인증은 JWT이며 소스는 ScheduleController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/routine-records/{id}

인증은 JWT이며 소스는 ScheduleController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| body | string 또는 null | 아니오 | 기능 규약 참조 |
| category | string 또는 null | 아니오 | 기능 규약 참조 |
| startDate | string | 예 | date |
| time | string | 예 | 길이 ≤ 200 |
| duration | integer | 예 | 최소 1 · 최대 1440 |
| days | array | 예 | 기능 규약 참조 |
| goal | Goal | 예 | 기능 규약 참조 |
| notify | boolean 또는 null | 아니오 | 기능 규약 참조 |
| reminderMinutes | integer 또는 null | 아니오 | 기능 규약 참조 |
| paused | boolean 또는 null | 아니오 | 기능 규약 참조 |
| pausedFrom | string 또는 null | 아니오 | 기능 규약 참조 |
| pausedRanges | string 또는 null | 아니오 | 기능 규약 참조 |
| recurrence | Recurrence 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 예 | 최소 1 |

저장할 때 recurrence.exceptions에 새로 더한 쉬는 날(skip)이 이미 완료한 날이면 400 "이미 완료한 날은 쉬는 날로 정할 수 없어요."다. 이미 있던 쉬는 날은 다시 검사하지 않는다. 예외는 반복마다 최대 366개이며 넘으면 400 "쉬는 날·회차 변경은 반복마다 최대 366개입니다."다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/routine-records/{id}/history

인증은 JWT이며 소스는 ScheduleController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | from | String | 예 | 없음 |
| query | to | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/routine-records/{id}/history/{date}

인증은 JWT이며 소스는 ScheduleController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | date | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| completed | boolean | 예 | 기능 규약 참조 |
| version | integer | 아니오 | 최소 1 |

그날 기록이 없으면 version 없이 만든다. 이미 같은 값이면 그 기록을 그대로 준다. 다른 값인데 version이 없거나 지금 version과 다르면 409이고, 화면은 이력을 다시 읽는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/routines

인증은 JWT이며 소스는 RoutineController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/routines

인증은 JWT이며 소스는 RoutineController.java다. 성공 HTTP는 201다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| name | string | 예 | 기능 규약 참조 |
| atTime | string | 예 | 기능 규약 참조 |
| days | string 또는 null | 아니오 | 기능 규약 참조 |
| icon | string 또는 null | 아니오 | 기능 규약 참조 |
| categoryId | string 또는 null | 아니오 | 기능 규약 참조 |
| categoryName | string 또는 null | 아니오 | 기능 규약 참조 |
| categoryColor | string 또는 null | 아니오 | 기능 규약 참조 |
| categoryIcon | string 또는 null | 아니오 | 기능 규약 참조 |
| onoff | boolean | 아니오 | 기능 규약 참조 |
| notifyEnabled | boolean | 아니오 | 기능 규약 참조 |
| notifyMinutesBefore | integer 또는 null | 아니오 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/routines/{routineId}

인증은 JWT이며 소스는 RoutineController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | routineId | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/routines/{routineId}

인증은 JWT이며 소스는 RoutineController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | routineId | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| name | string | 예 | 기능 규약 참조 |
| atTime | string | 예 | 기능 규약 참조 |
| days | string 또는 null | 아니오 | 기능 규약 참조 |
| icon | string 또는 null | 아니오 | 기능 규약 참조 |
| categoryId | string 또는 null | 아니오 | 기능 규약 참조 |
| categoryName | string 또는 null | 아니오 | 기능 규약 참조 |
| categoryColor | string 또는 null | 아니오 | 기능 규약 참조 |
| categoryIcon | string 또는 null | 아니오 | 기능 규약 참조 |
| onoff | boolean | 아니오 | 기능 규약 참조 |
| notifyEnabled | boolean | 아니오 | 기능 규약 참조 |
| notifyMinutesBefore | integer 또는 null | 아니오 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/routines/{routineId}/history

인증은 JWT이며 소스는 RoutineController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | routineId | String | 예 | 없음 |
| query | days | int | 아니오 | 30 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/routines/{routineId}/history/{date}

인증은 JWT이며 소스는 RoutineController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | routineId | String | 예 | 없음 |
| path | date | LocalDate | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PATCH /api/routines/{routineId}/history/{date}/toggle

인증은 JWT이며 소스는 RoutineController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | routineId | String | 예 | 없음 |
| path | date | LocalDate | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| status | string 또는 null | 아니오 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/routines/quick

인증은 JWT이며 소스는 RoutineController.java다. 성공 HTTP는 201다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| name | string | 예 | 기능 규약 참조 |
| atTime | string | 예 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/schedules

인증은 JWT이며 소스는 ScheduleController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |
| query | q | String | 아니오 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/schedules

인증은 JWT이며 소스는 ScheduleController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| body | string 또는 null | 아니오 | 기능 규약 참조 |
| category | string 또는 null | 아니오 | 기능 규약 참조 |
| startDate | string | 예 | date |
| endDate | string | 예 | date |
| startTime | string | 예 | 길이 ≤ 200 |
| endTime | string | 예 | 길이 ≤ 200 |
| color | string 또는 null | 아니오 | 기능 규약 참조 |
| attendeeIds | array 또는 null | 아니오 | 기능 규약 참조 |
| recurrence | Recurrence 또는 null | 아니오 | 기능 규약 참조 |

종료 일시는 시작 이후, 최대 366일. 참석자 ID는 메타데이터이며 공유 권한을 만들지 않는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/schedules/{id}

인증은 JWT이며 소스는 ScheduleController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/schedules/{id}

인증은 JWT이며 소스는 ScheduleController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/schedules/{id}

인증은 JWT이며 소스는 ScheduleController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| body | string 또는 null | 아니오 | 기능 규약 참조 |
| category | string 또는 null | 아니오 | 기능 규약 참조 |
| startDate | string | 예 | date |
| endDate | string | 예 | date |
| startTime | string | 예 | 길이 ≤ 200 |
| endTime | string | 예 | 길이 ≤ 200 |
| color | string 또는 null | 아니오 | 기능 규약 참조 |
| attendeeIds | array 또는 null | 아니오 | 기능 규약 참조 |
| recurrence | Recurrence 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 예 | 최소 1 |

종료 일시는 시작 이후, 최대 366일. 참석자 ID는 메타데이터이며 공유 권한을 만들지 않는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/schedules/{id}/split

인증은 JWT이며 소스는 ScheduleController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| header | Idempotency-Key | String | 아니오 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| version | integer | 예 | 최소 1 |
| date | string | 예 | date · 나눌 회차의 날짜. 첫 회차 뒤의 회차여야 한다. |
| tail | SCHEDULECreate | 예 | 이 회차부터의 새 일정. 일정 생성과 같게 검사한다. |

원본 반복을 date 전날에서 끝내고 tail을 새 일정으로 만든다. 한 트랜잭션이라 거절되면 아무것도 바뀌지 않는다. 원본은 앞부분의 예외만 남긴다. version이 다르면 409, 반복이 아니거나 date가 첫 회차 뒤의 회차가 아니면 400이다. 같은 Idempotency-Key와 같은 본문으로 다시 보내면 version을 보지 않고 처음 결과를 지금 값으로 준다. 그 뒤에 지운 쪽은 null이다. 같은 키의 다른 본문이나 다른 일정은 409다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/schedules/occurrences

인증은 JWT이며 소스는 ScheduleController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 예 | 없음 |
| query | to | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/search

인증은 JWT이며 소스는 SearchController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | q | String | 아니오 | 없음 |
| query | tag | String | 아니오 | 없음 |
| query | types | List<String> | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/search/tags

인증은 JWT이며 소스는 SearchController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/settings

인증은 JWT이며 소스는 SettingsController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/settings

인증은 JWT이며 소스는 SettingsController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| value | object 또는 array | 예 | 기능 규약 참조 |
| version | integer | 아니오 | 최소 1 |

JSON 최대 깊이 8, 객체 100필드, 배열 500항목, 저장 크기 128 KiB. apiKey/password/secret/cardNumber/accessToken/refreshToken은 중첩 위치에서도 거부한다. AI 설정 저장은 실행을 의미하지 않는다. 자동화 설정은 켠 규칙만 POST /api/notifications/due-refresh 때 알림을 만들고 사용자의 기록은 바꾸지 않는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/settings/{section}

인증은 JWT이며 소스는 SettingsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | section | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/settings/{section}

인증은 JWT이며 소스는 SettingsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | section | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| value | object 또는 array | 예 | 기능 규약 참조 |
| version | integer | 아니오 | 최소 1 |

JSON 최대 깊이 8, 객체 100필드, 배열 500항목, 저장 크기 128 KiB. apiKey/password/secret/cardNumber/accessToken/refreshToken은 중첩 위치에서도 거부한다. AI 설정 저장은 실행을 의미하지 않는다. 자동화 설정은 켠 규칙만 POST /api/notifications/due-refresh 때 알림을 만들고 사용자의 기록은 바꾸지 않는다.

automation 구역의 value는 객체이고 routineStreakAlert·overdueTaskAlert·eventReviewAlert·memoTodoAlert(true·false)와 routineStreakDays(1~14 정수)만 받는다. 모두 생략할 수 있고 다른 키나 형식은 400이다(DEC-262). 두 번째 저장부터 version이 필요하고 다르면 409다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/settings/notifications/kakao/verify

인증은 JWT이며 소스는 IntegrationController.java다. 제공자 연동 경계. 실행 요청은 503이며 조회는 미연결 상태를 반환한다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| phone | string | 아니오 | 길이 ≤ 200 |
| code | string | 아니오 | 길이 ≤ 200 |
| consent | boolean | 아니오 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/share/blocks

인증은 JWT이며 소스는 ShareController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/share/blocks/{userId}

인증은 JWT이며 소스는 ShareController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | userId | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/share/blocks/{userId}

인증은 JWT이며 소스는 ShareController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | userId | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/share/friends

인증은 JWT이며 소스는 ShareController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/share/friends/{id}

인증은 JWT이며 소스는 ShareController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/share/friends/{id}/accept

인증은 JWT이며 소스는 ShareController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/share/friends/{id}/reject

인증은 JWT이며 소스는 ShareController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/share/friends/invite

인증은 JWT이며 소스는 ShareController.java다. 성공 HTTP는 201다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| userId | string | 예 | 길이 ≤ 36 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/share/groups

인증은 JWT이며 소스는 ShareController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/share/groups

인증은 JWT이며 소스는 ShareController.java다. 성공 HTTP는 201다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| description | string 또는 null | 아니오 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/share/groups/{id}

인증은 JWT이며 소스는 ShareController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/share/groups/{id}

인증은 JWT이며 소스는 ShareController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/share/groups/{id}

인증은 JWT이며 소스는 ShareController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| description | string 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 예 | 최소 1 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/share/groups/{id}/join

인증은 JWT이며 소스는 ShareController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/share/groups/{id}/members

인증은 JWT이며 소스는 ShareController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | status | String | 아니오 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/share/groups/{id}/members

인증은 JWT이며 소스는 ShareController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| userId | string | 예 | 길이 ≤ 36 |
| role | string | 아니오 | viewer/editor |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/share/groups/{id}/members/{memberId}

인증은 JWT이며 소스는 ShareController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | memberId | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/share/groups/{id}/preview

인증은 JWT이며 소스는 ShareController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | viewerId | String | 예 | 없음 |
| query | from | String | 예 | 없음 |
| query | to | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/share/groups/{id}/schedules

인증은 JWT이며 소스는 ShareController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | from | String | 예 | 없음 |
| query | to | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/share/groups/{id}/share-level

인증은 JWT이며 소스는 ShareController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| level | string | 예 | none/busy/title/detail |

이 그룹에 내 일정을 보이는 범위. none 공유 안 함(철회), busy 바쁜 시간만, title 제목 포함, detail 상세 포함(내용·분류·색). 활성 멤버만 바꾼다. 처음 값은 none이다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/share/groups/{id}/team-results

인증은 JWT이며 소스는 TeamResultController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/share/groups/{id}/team-results

인증은 JWT이며 소스는 TeamResultController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| kind | string | 예 | 길이 ≤ 200 |
| body | string 또는 null | 아니오 | 기능 규약 참조 |
| stack | string 또는 null | 아니오 | 기능 규약 참조 |
| problem | string 또는 null | 아니오 | 기능 규약 참조 |
| process | string 또는 null | 아니오 | 기능 규약 참조 |
| outcome | string 또는 null | 아니오 | 기능 규약 참조 |
| links | array 또는 null | 아니오 | 기능 규약 참조 |

캘린더 그룹의 팀 결과물(PR-26 ③). 그룹의 ACTIVE 멤버가 만든다. links는 http·https 최대 10개, 그룹당 20개까지(넘으면 409). 승인한 뒤에는 방장만 고친다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/share/groups/{id}/team-results/{resultId}

인증은 JWT이며 소스는 TeamResultController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | resultId | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

방장만. 승인 기록은 남아 가져간 항목의 공개가 유지된다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/share/groups/{id}/team-results/{resultId}

인증은 JWT이며 소스는 TeamResultController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | resultId | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| kind | string | 예 | 길이 ≤ 200 |
| body | string 또는 null | 아니오 | 기능 규약 참조 |
| stack | string 또는 null | 아니오 | 기능 규약 참조 |
| problem | string 또는 null | 아니오 | 기능 규약 참조 |
| process | string 또는 null | 아니오 | 기능 규약 참조 |
| outcome | string 또는 null | 아니오 | 기능 규약 참조 |
| links | array 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 예 | 최소 1 |

캘린더 그룹의 팀 결과물(PR-26 ③). 그룹의 ACTIVE 멤버가 만든다. links는 http·https 최대 10개, 그룹당 20개까지(넘으면 409). 승인한 뒤에는 방장만 고친다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/share/groups/{id}/team-results/{resultId}/approval

인증은 JWT이며 소스는 TeamResultController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | resultId | String | 예 | 없음 |

방장만. 가져간 항목이 공개 링크에서 바로 빠진다. 승인이 없어도 204다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/share/groups/{id}/team-results/{resultId}/approval

인증은 JWT이며 소스는 TeamResultController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | resultId | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| version | integer | 예 | 최소 1 |

방장이 본 version을 승인한다. 그 사이 바뀌었으면 409, 이미 승인된 것은 알림 없이 200이다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/share/groups/{id}/team-results/{resultId}/copy

인증은 JWT이며 소스는 TeamResultController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | resultId | String | 예 | 없음 |

팀 결과물을 내 포트폴리오로 복사한다. 역할·개인 기여는 옮기지 않고, 원본을 고쳐도 복사본은 그대로다. 이미 가져갔으면 409다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/share/people

인증은 JWT이며 소스는 ShareController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | email | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/stat/category

인증은 JWT이며 소스는 InsightController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/stat/dashboard

인증은 JWT이며 소스는 InsightController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | range | String | 아니오 | month |
| query | date | String | 아니오 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/stat/execution

인증은 JWT이며 소스는 ExecutionRateController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 예 | 없음 |
| query | to | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/stat/focus

인증은 JWT이며 소스는 InsightController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/stat/plan-actual

인증은 JWT이며 소스는 InsightController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/support/tickets

인증은 JWT이며 소스는 SupportController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/support/tickets

인증은 JWT이며 소스는 SupportController.java다. 성공 HTTP는 201다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| body | string | 예 | 길이 ≤ 20000 |
| category | string 또는 null | 아니오 | 기능 규약 참조 |
| screen | string 또는 null | 아니오 | 기능 규약 참조 |
| appVersion | string 또는 null | 아니오 | 기능 규약 참조 |
| platform | string 또는 null | 아니오 | 기능 규약 참조 |
| viewport | string 또는 null | 아니오 | 기능 규약 참조 |
| userAgent | string 또는 null | 아니오 | 기능 규약 참조 |

1:1 문의 유형 category는 일반 문의(GENERAL)·버그 제보(BUG)·개선 요청(IMPROVEMENT). 빼거나 null이면 서버가 GENERAL로 저장하고, 목록 밖 값(소문자·공백 포함)은 400이다. 예전 문의의 자유 글자는 그대로 두며 화면이 일반 문의로 읽는다. 관리자 답변 뒤에도 유형은 유지된다. screen(실제 ID가 없는 화면 주소 형태, 예 /tasks/:id)·appVersion·platform·viewport(가로x세로, 예 390x844)·userAgent(제어 문자 없음)는 BUG에만 보내는 선택 정보다. 다른 유형에 보내거나 형식이 다르면 400이고, 관리자 답변 뒤에도 남는다.

문의 접수. 그림이 있든 없든 계정마다 24시간에 20건까지 받고 넘으면 429다. 버그 제보(BUG)는 스크린샷 1~3장을 multipart/form-data로 함께 보낼 수 있다(ticket은 application/json, files는 파일마다 반복). 모두 검사한 뒤 문의와 그림을 함께 저장하며 하나라도 틀리면 400이고 아무것도 남지 않는다. PNG·JPEG만, 한 장 3 MiB, 한 변 10000px, 2000만 화소까지다. 펼친 크기가 80 MB를 넘는 그림(색마다 16비트인 큰 PNG)과 여러 스캔으로 나눈 JPEG(progressive)도 400이다. 이름과 보낸 형식은 보지 않고 내용으로 판단한다. 서버가 그림을 다시 만들어 촬영 정보를 지운다. 24시간에 10장을 넘으면 429이고 지운 그림도 센다. 거절된 것까지(503은 빼고) 10분에 20번을 넘게 보내도, 같은 계정이 앞서 보낸 그림을 처리하는 중이어도 429다. 로그인·문의 내용·한도를 먼저 본 뒤 그림을 읽으며, 서버가 다른 그림을 처리하느라 5초 넘게 기다리면 503이다. 그림은 올린 뒤 180일 안에 지운다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/support/tickets/{id}/screenshots

인증은 JWT이며 소스는 SupportController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

내 문의에 붙인 스크린샷을 모두 지운다. 문의는 남는다. 이미 지웠어도 204이고, 없거나 다른 계정의 문의는 404다. 지운 그림도 24시간 10장 한도에 센다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/sync/{provider}/run

인증은 JWT이며 소스는 IntegrationController.java다. 제공자 연동 경계. 실행 요청은 503이며 조회는 미연결 상태를 반환한다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | provider | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/sync/status

인증은 JWT이며 소스는 IntegrationController.java다. 제공자 연동 경계. 실행 요청은 503이며 조회는 미연결 상태를 반환한다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/tasks

인증은 JWT이며 소스는 TaskController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/tasks

인증은 JWT이며 소스는 TaskController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 기능 규약 참조 |
| note | string 또는 null | 아니오 | 기능 규약 참조 |
| priority | string 또는 null | 아니오 | 기능 규약 참조 |
| energyLevel | string 또는 null | 아니오 | 기능 규약 참조 |
| durationMin | integer 또는 null | 아니오 | 기능 규약 참조 |
| due | string 또는 null | 아니오 | 기능 규약 참조 |
| categoryId | string 또는 null | 아니오 | 기능 규약 참조 |
| categoryName | string 또는 null | 아니오 | 기능 규약 참조 |
| categoryColor | string 또는 null | 아니오 | 기능 규약 참조 |
| categoryIcon | string 또는 null | 아니오 | 기능 규약 참조 |
| version | integer 또는 null | 아니오 | 기능 규약 참조 |
| dueTime | string 또는 null | 아니오 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/tasks/{taskId}

인증은 JWT이며 소스는 TaskController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | taskId | String | 예 | 없음 |
| query | version | Long | 아니오 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/tasks/{taskId}

인증은 JWT이며 소스는 TaskController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | taskId | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/tasks/{taskId}

인증은 JWT이며 소스는 TaskController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | taskId | String | 예 | 없음 |
| header | Idempotency-Key | String | 아니오 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 기능 규약 참조 |
| note | string 또는 null | 아니오 | 기능 규약 참조 |
| priority | string 또는 null | 아니오 | 기능 규약 참조 |
| energyLevel | string 또는 null | 아니오 | 기능 규약 참조 |
| durationMin | integer 또는 null | 아니오 | 기능 규약 참조 |
| due | string 또는 null | 아니오 | 기능 규약 참조 |
| categoryId | string 또는 null | 아니오 | 기능 규약 참조 |
| categoryName | string 또는 null | 아니오 | 기능 규약 참조 |
| categoryColor | string 또는 null | 아니오 | 기능 규약 참조 |
| categoryIcon | string 또는 null | 아니오 | 기능 규약 참조 |
| version | integer 또는 null | 아니오 | 기능 규약 참조 |
| dueTime | string 또는 null | 아니오 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/tasks/{taskId}/assignees

인증은 JWT이며 소스는 TaskAssigneeController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | taskId | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/tasks/{taskId}/assignees/{userId}

인증은 JWT이며 소스는 TaskAssigneeController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | taskId | String | 예 | 없음 |
| path | userId | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/tasks/{taskId}/assignees/{userId}

인증은 JWT이며 소스는 TaskAssigneeController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | taskId | String | 예 | 없음 |
| path | userId | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/tasks/{taskId}/checklist-items

인증은 JWT이며 소스는 TaskChecklistController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | taskId | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/tasks/{taskId}/checklist-items

인증은 JWT이며 소스는 TaskChecklistController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | taskId | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| assigneeId | string 또는 null | 아니오 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/tasks/{taskId}/checklist-items/{itemId}

인증은 JWT이며 소스는 TaskChecklistController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | taskId | String | 예 | 없음 |
| path | itemId | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/tasks/{taskId}/checklist-items/{itemId}

인증은 JWT이며 소스는 TaskChecklistController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | taskId | String | 예 | 없음 |
| path | itemId | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| assigneeId | string 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 예 | 최소 1 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/tasks/{taskId}/checklist-items/{itemId}/completion

인증은 JWT이며 소스는 TaskChecklistController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | taskId | String | 예 | 없음 |
| path | itemId | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| completed | boolean | 예 | 기능 규약 참조 |
| version | integer | 예 | 최소 1 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/tasks/{taskId}/duplicate

인증은 JWT이며 소스는 TaskController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | taskId | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/tasks/{taskId}/schedules

인증은 JWT이며 소스는 RecordLinkController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | taskId | String | 예 | 없음 |
| header | key | String | 아니오 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 아니오 | 길이 ≤ 200 |
| body | string 또는 null | 아니오 | 기능 규약 참조 |
| category | string 또는 null | 아니오 | 기능 규약 참조 |
| startDate | string | 예 | date |
| endDate | string | 예 | date |
| startTime | string | 예 | 길이 ≤ 200 |
| endTime | string | 예 | 길이 ≤ 200 |
| color | string 또는 null | 아니오 | 기능 규약 참조 |
| attendeeIds | array 또는 null | 아니오 | 기능 규약 참조 |
| recurrence | Recurrence 또는 null | 아니오 | 기능 규약 참조 |

할 일을 일정으로 배치하고 할 일→일정 연결을 같은 트랜잭션에서 남긴다. title을 비우면 할 일 제목을 복사하며, 그 뒤 할 일 제목을 바꿔도 일정 제목은 바뀌지 않는다. Idempotency-Key를 받는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PATCH /api/tasks/{taskId}/status

인증은 JWT이며 소스는 TaskController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | taskId | String | 예 | 없음 |
| query | version | Long | 아니오 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/user/2fa

인증은 JWT이며 소스는 UserTwoFactorController.java다. 성공 HTTP는 200다.

enrolled는 인증 앱을 등록했는지, required는 로그인·비밀번호 변경·탈퇴 신청에 코드가 필요한지, available은 서버가 새 앱을 등록할 수 있는지다. managedByAdmin이면 이 경로로 바꿀 수 없다. locked는 로그인한 뒤의 코드 확인 제한이다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/user/2fa/confirm

인증은 JWT이며 소스는 UserTwoFactorController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| code | string | 예 | 길이 ≤ 200 |

켜기나 앱 바꾸기의 끝. 이 계정의 모든 로그인을 끊고 이 응답의 토큰 한 쌍과 tb_device 쿠키, 새 복구 코드 10개를 준다(예전 복구 코드는 무효). 코드가 틀리면 400, 5번이면 15분 403, 시작한 등록이 없거나 관리자 계정이면 409, 서버에 키가 없으면 503이다. 같은 요청을 다시 보내면 앞의 토큰이 끝나 401이다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/user/2fa/disable

인증은 JWT이며 소스는 UserTwoFactorController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| currentPassword | string | 예 | 길이 ≤ 72 |
| code | string | 아니오 | 길이 ≤ 200 |
| recoveryCode | string | 아니오 | 길이 ≤ 200 |

code(인증 앱의 6자리)와 recoveryCode(복구 코드) 중 하나만 보낸다. 둘 다 있거나 없으면 400이다.

인증 앱과 복구 코드를 지우고 이 계정의 모든 로그인을 끊은 뒤 이 응답의 토큰 한 쌍과 tb_device 쿠키를 준다. 현재 비밀번호와 앱 코드(또는 복구 코드)가 필요하다. 등록 전이거나 관리자 계정이면 409, 서버에 키가 없으면 앱 코드만 503이다(복구 코드는 통한다).

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/user/2fa/recovery-codes

인증은 JWT이며 소스는 UserTwoFactorController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| currentPassword | string | 예 | 길이 ≤ 72 |
| code | string | 예 | 길이 ≤ 200 |

복구 코드 10개를 새로 만든다(예전 것은 모두 무효). 현재 비밀번호와 앱 코드가 필요하고 복구 코드는 받지 않는다. 등록 전이거나 관리자 계정이면 409, 앱 코드를 확인할 수 없는 서버면 503이다. 토큰과 쿠키는 주지 않는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/user/2fa/setup

인증은 JWT이며 소스는 UserTwoFactorController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| currentPassword | string | 예 | 길이 ≤ 72 |
| code | string | 아니오 | 길이 ≤ 200 |
| recoveryCode | string | 아니오 | 길이 ≤ 200 |

등록 전이면 currentPassword만 보낸다. 등록한 앱을 바꿀 때는 code와 recoveryCode 가운데 하나를 함께 보낸다.

켜기나 앱 바꾸기의 시작. 새 앱의 코드를 확인할 때까지 예전 앱이 통하고, 다시 부르면 앞의 키는 통하지 않는다. 비밀번호나 코드가 틀리면 400이고 각각 따로 세어 5번 틀리면 15분 403이다. 코드가 잠긴 동안에도 맞는 복구 코드는 통한다. 관리자 계정은 409, 서버에 키가 없으면 503이다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/user/community-restriction

인증은 JWT이며 소스는 SanctionController.java다. 성공 HTTP는 200다.

지금 내 커뮤니티 이용 제한. 없으면 null이다. 경고는 제한이 아니라 넣지 않는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/user/data/backup

인증은 JWT이며 소스는 BackupController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/user/data/backup/{jobId}/restore

인증은 JWT이며 소스는 BackupController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | jobId | String | 예 | 없음 |

file을 multipart/form-data로 전달한다. boundary는 HTTP 클라이언트가 지정한다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/user/data/backup/preview

인증은 JWT이며 소스는 BackupController.java다. 성공 HTTP는 200다.

file을 multipart/form-data로 전달한다. boundary는 HTTP 클라이언트가 지정한다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/user/data/backup/status

인증은 JWT이며 소스는 BackupController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/user/data/export

인증은 JWT이며 소스는 UserProfileController.java다. 성공 HTTP는 200다.

내 자료 전체(JSON). 기록이 있는 항목만 담는다. mentor는 프로필·신청(증빙 파일 제외)·글(익명·숨김 포함, 지운 글 제외)·답변·도움이 돼요·신고·운영 규칙 동의 시각, communityPosts·communityComments는 내가 쓴 것, communitySanctions는 종류·사유·시각·해제 사유다. moderation은 id·reason·createdAt·decision과 신고한 글·메시지의 번호만 담는다. 다른 사람의 번호와 글, 처리한 운영자는 담지 않는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/user/password

인증은 JWT이며 소스는 UserProfileController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| currentPassword | string | 예 | 길이 ≤ 72 |
| newPassword | string | 예 | 길이 ≤ 72 · 공백 없이 영문·숫자·특수문자 중 2종 이상. 앞뒤 공백도 잘라 내지 않고 400으로 거절한다. UTF-8로 72바이트까지다(한글은 한 글자가 3바이트). |
| code | string | 아니오 | 길이 ≤ 200 |
| recoveryCode | string | 아니오 | 길이 ≤ 200 |

GET /api/user/2fa의 required가 true인 계정은 code(인증 앱의 6자리)나 recoveryCode(복구 코드) 중 하나를 함께 보낸다(DEC-270). 아니면 보내지 않아도 된다. 코드는 다른 확인이 모두 끝난 뒤에 보므로 그 앞에서 거절된 요청은 코드를 쓰지 않는다. 없거나 틀리면 400이고, 5번 틀리면 15분 403이다(맞는 복구 코드는 그동안에도 통한다). 앱 코드를 확인할 수 없는 서버면 503이다. 현재 비밀번호를 확인한 뒤 바꾸고 앞서 준 access·refresh 토큰을 모두 무효로 한다. 바꾼 기기에는 새 토큰 한 쌍을 돌려주고(DEC-174) tb_device 쿠키도 새로 준다. 다른 기기는 다음 요청부터 401이고 다시 로그인해야 한다. 오류 응답에는 토큰이 없고 앞의 로그인이 그대로 남는다. 현재 비밀번호는 로그인처럼 받은 그대로(앞뒤 공백도 자르지 않고) 비교하고, 틀리면 400이다(401이면 화면이 로그인을 다시 시도한다). 확인 실패는 로그인과 따로 계정별로 세어 5번 틀리면 15분 동안 403(잠김)이며, 이 잠금은 로그인을 막지 않는다. 앞 요청을 기다리는 사이 정지되거나 닫힌 계정도 403(비활성화된 계정)이고 바뀌지 않는다. 로그아웃한 로그인의 토큰은 401이며, 새 토큰은 앞의 2단계 확인 시각을 그대로 옮긴다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/user/password-reset-code

인증은 JWT이며 소스는 PasswordRecoveryController.java다. 성공 HTTP는 200다.

재설정 코드를 받아 두었는지(issued)와 마지막으로 받거나 지운 때(changedAt, UTC)다. 받은 적이 없으면 changedAt은 null이다. 코드 값은 주지 않는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/user/password-reset-code

인증은 JWT이며 소스는 PasswordRecoveryController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| currentPassword | string | 예 | 길이 ≤ 72 |
| code | string | 아니오 | 길이 ≤ 200 |
| recoveryCode | string | 아니오 | 길이 ≤ 200 |

GET /api/user/2fa의 required가 true인 계정은 code(인증 앱의 6자리)나 recoveryCode(복구 코드) 중 하나를 함께 보낸다(DEC-270). 아니면 보내지 않아도 된다. 코드는 다른 확인이 모두 끝난 뒤에 보므로 그 앞에서 거절된 요청은 코드를 쓰지 않는다. 없거나 틀리면 400이고, 5번 틀리면 15분 403이다(맞는 복구 코드는 그동안에도 통한다). 앱 코드를 확인할 수 없는 서버면 503이다.

비밀번호를 잊었을 때 쓸 재설정 코드를 새로 만든다(앞의 코드는 무효). 원문은 이 응답에만 있고 Cache-Control은 no-store다. 계정마다 하나이고 기한이 없으며, 재설정에 쓰거나 비밀번호를 바꾸면 지워진다. 비밀번호가 틀리면 400이고 5번이면 15분 403이다. 관리자 계정은 409다. 로그인은 그대로 둔다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/user/profile

인증은 JWT이며 소스는 UserProfileController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PATCH /api/user/profile

인증은 JWT이며 소스는 UserProfileController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| changes | object | 예 | 바꾼 항목만 넣는다. |
| base | object | 예 | 바꾸기 시작할 때의 값. changes에 있는 항목은 여기에도 있어야 한다. |

바꾼 항목만 저장한다. 항목마다 지금 값이 새 값과 같으면 통과, 기준값(base)과 같으면 적용한다. 그 밖의 항목이 하나라도 있으면 409이고 아무것도 바뀌지 않는다. 저장값이 없는 dayStartHour는 0으로 비교한다. 바뀌는 항목만 PUT과 같은 규칙으로 검사하고, 소개 같은 다른 추가 정보는 그대로 둔다. 응답은 GET과 같다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/user/profile

인증은 JWT이며 소스는 UserProfileController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| nickname | string | 예 | 길이 ≤ 80 |
| timeZone | string | 아니오 | 길이 ≤ 64 |
| intro | string | 아니오 | 길이 ≤ 200 |
| mode | string | 아니오 | 없앤 하루 모드 값(설계 12 DEC-01). 예전 앱이 보내도 실패하지 않게 받지만 검사·저장하지 않는다. |
| dayStartHour | integer | 아니오 | 최소 0 · 최대 6 · 하루 경계 시각(정시). 기본 0. 통계·오늘의 날짜 배정에만 쓰고 저장된 시각은 바꾸지 않는다. intro·mode처럼 보내지 않으면 저장값에서 빠진다. |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/user/sessions

인증은 JWT이며 소스는 UserProfileController.java다. 성공 HTTP는 204다.

지금 기기를 포함해 이 계정의 모든 로그인을 끝낸다. 앞서 준 access·refresh 토큰이 모두 무효가 되어, 어느 기기든 다음 요청부터 401이고 다시 로그인해야 한다. 이 브라우저에는 새 tb_device 쿠키를 준다. 로그인 제한의 횟수와 시간은 바꾸지 않는다. 화면은 204를 받은 뒤에만 이 기기를 로그아웃한다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/user/sessions

인증은 JWT이며 소스는 UserProfileController.java다. 성공 HTTP는 200다.

살아 있는 로그인마다 한 줄이다(한 브라우저에 여러 줄이 있을 수 있다). 지금 로그인, 최근에 쓴 순서, 시각을 모르는 것 순이다. client와 platform은 로그인할 때의 User-Agent에서 고른 이름이고 모르면 OTHER다. 접속 주소와 User-Agent 원문은 저장하지도 주지도 않는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/user/sessions/{id}

인증은 JWT이며 소스는 UserProfileController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

로그인 하나를 끝낸다. 그 로그인의 access 토큰은 다음 요청부터 401이고 다른 로그인은 그대로다. 갱신으로 바뀐 옛 id도 받는다. 남의 것과 없는 것은 404다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/user/social-accounts

인증은 JWT이며 소스는 IntegrationController.java다. 제공자 연동 경계. 실행 요청은 503이며 조회는 미연결 상태를 반환한다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/user/social-accounts/{provider}/connect

인증은 JWT이며 소스는 IntegrationController.java다. 제공자 연동 경계. 실행 요청은 503이며 조회는 미연결 상태를 반환한다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | provider | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/user/withdrawal

인증은 JWT이며 소스는 UserProfileController.java다. 성공 HTTP는 200다.

유예 기간에만 취소할 수 있다. 신청하지 않은 계정에도 200이다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/user/withdrawal

인증은 JWT이며 소스는 UserProfileController.java다. 성공 HTTP는 200다.

신청하지 않았으면 두 값이 null이다. closesAt은 신청 30일 뒤다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/user/withdrawal

인증은 JWT이며 소스는 UserProfileController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| password | string | 예 | 길이 ≤ 200 |
| code | string | 아니오 | 길이 ≤ 200 |
| recoveryCode | string | 아니오 | 길이 ≤ 200 |

GET /api/user/2fa의 required가 true인 계정은 code(인증 앱의 6자리)나 recoveryCode(복구 코드) 중 하나를 함께 보낸다(DEC-270). 아니면 보내지 않아도 된다. 코드는 다른 확인이 모두 끝난 뒤에 보므로 그 앞에서 거절된 요청은 코드를 쓰지 않는다. 없거나 틀리면 400이고, 5번 틀리면 15분 403이다(맞는 복구 코드는 그동안에도 통한다). 앱 코드를 확인할 수 없는 서버면 503이다.

비밀번호는 로그인처럼 받은 그대로(앞뒤 공백도 자르지 않고) 비교하고, 틀리면 400이고 실패 횟수를 센다. 이미 신청했으면 코드를 보지 않고 처음 시각을 그대로 돌려준다. 남는 최고 관리자가 없으면 409다. 30일이 지나면 로그인과 토큰을 막고 공개 링크를 닫지만 자료는 지우지 않는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/users/{userId}/report

인증은 JWT이며 소스는 ModerationController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | userId | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| reason | string | 예 | 길이 ≤ 200 |

이용자 신고. 운영자가 앞 신고를 처리하기 전에는 409, 자신을 신고하면 400.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/career/history

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/work/career/history/{careerId}

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | careerId | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/career/projects

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/work/career/projects

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| period | string 또는 null | 아니오 | 기능 규약 참조 |
| role | string | 예 | 길이 ≤ 200 |
| company | string 또는 null | 아니오 | 기능 규약 참조 |
| stack | string 또는 null | 아니오 | 기능 규약 참조 |
| achievements | array 또는 null | 아니오 | 기능 규약 참조 |
| employmentType | string 또는 null | 아니오 | 기능 규약 참조 |
| department | string 또는 null | 아니오 | 기능 규약 참조 |
| startDate | string 또는 null | 아니오 | 기능 규약 참조 |
| endDate | string 또는 null | 아니오 | 기능 규약 참조 |
| employmentStatus | string 또는 null | 아니오 | 기능 규약 참조 |
| duties | string 또는 null | 아니오 | 기능 규약 참조 |

고용 형태 employmentType은 정규직(full-time)·계약직(contract)·인턴(intern)·아르바이트(part-time)·프리랜서(freelance)·기타(other). 재직 상태 employmentStatus는 재직 중(current)·종료(ended). endDate는 startDate 이후. current이면 endDate를 비우고, ended이면 endDate가 필요하다. 상세 필드는 모두 선택이며 예전 자유 기간(period)도 받는다. 담당 업무 duties는 20000자까지다(REQ-F25). 기간 겹침·공백은 서버가 막지 않는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/work/career/projects/{id}

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/career/projects/{id}

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/work/career/projects/{id}

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| period | string 또는 null | 아니오 | 기능 규약 참조 |
| role | string | 예 | 길이 ≤ 200 |
| company | string 또는 null | 아니오 | 기능 규약 참조 |
| stack | string 또는 null | 아니오 | 기능 규약 참조 |
| achievements | array 또는 null | 아니오 | 기능 규약 참조 |
| employmentType | string 또는 null | 아니오 | 기능 규약 참조 |
| department | string 또는 null | 아니오 | 기능 규약 참조 |
| startDate | string 또는 null | 아니오 | 기능 규약 참조 |
| endDate | string 또는 null | 아니오 | 기능 규약 참조 |
| employmentStatus | string 또는 null | 아니오 | 기능 규약 참조 |
| duties | string 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 예 | 최소 1 |

고용 형태 employmentType은 정규직(full-time)·계약직(contract)·인턴(intern)·아르바이트(part-time)·프리랜서(freelance)·기타(other). 재직 상태 employmentStatus는 재직 중(current)·종료(ended). endDate는 startDate 이후. current이면 endDate를 비우고, ended이면 endDate가 필요하다. 상세 필드는 모두 선택이며 예전 자유 기간(period)도 받는다. 담당 업무 duties는 20000자까지다(REQ-F25). 기간 겹침·공백은 서버가 막지 않는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/classify/{kind}

인증은 JWT이며 소스는 WorkLogController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | kind | String | 예 | 없음 |

kind는 categories(실적 분류와 옮긴 작업) 또는 defects(결함·개선 유형)다. 다른 값은 404다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/work/classify/{kind}

인증은 JWT이며 소스는 WorkLogController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | kind | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| categories | array 또는 null | 아니오 | 기능 규약 참조 |
| moves | array 또는 null | 아니오 | 기능 규약 참조 |
| items | array 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 아니오 | 최소 1 |

{kind}가 categories면 categories·moves를, defects면 items를 함께 보낸다. 다른 쪽 칸을 보내면 400이다. 결함 번호는 앞자리 0이 있을 수 있어 문자열이다.

version은 처음 저장할 때만 생략한다. 이미 저장된 문서가 있는데 생략하면 다른 기기가 먼저 만든 것으로 보고 409를 준다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/cover-letter

인증은 JWT이며 소스는 RecordActionsController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/work/cover-letter

인증은 JWT이며 소스는 RecordActionsController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| motivation | string 또는 null | 아니오 | 기능 규약 참조 |
| competency | string 또는 null | 아니오 | 기능 규약 참조 |
| problemSolving | string 또는 null | 아니오 | 기능 규약 참조 |
| collaboration | string 또는 null | 아니오 | 기능 규약 참조 |
| growth | string 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 아니오 | 최소 1 |

version은 처음 저장할 때만 생략한다. 이미 저장된 문서가 있는데 생략하면 다른 기기가 먼저 만든 것으로 보고 409를 준다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/work/daily-template

인증은 JWT이며 소스는 WorkLogController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | version | Long | 아니오 | 없음 |

기본 양식으로 돌린다. version을 빼면 지금 있는 것을 지우고, 없어도 204다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/daily-template

인증은 JWT이며 소스는 WorkLogController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/work/daily-template

인증은 JWT이며 소스는 WorkLogController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| body | string | 예 | 길이 ≤ 20000 |
| project | string 또는 null | 아니오 | 기능 규약 참조 |
| sub | string 또는 null | 아니오 | 기능 규약 참조 |
| item | string 또는 null | 아니오 | 기능 규약 참조 |
| detail | string 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 아니오 | 최소 1 |

주간보고 양식. project·sub·item·detail은 빈 값도 되고 앞 공백에 뜻이 있어 다듬지 않는다.

일일 보고 양식(계정당 하나). version은 처음 저장할 때만 생략한다. 이미 저장된 문서가 있는데 생략하면 다른 기기가 먼저 만든 것으로 보고 409를 준다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/days

인증은 JWT이며 소스는 WorkLogController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 예 | 없음 |
| query | to | String | 예 | 없음 |

from~to는 최대 400일. leaves는 기간과 겹치는 연차·반차·휴무 업무 기록이며 취소·다른 담당자 것도 준다(화면이 거른다). holidayYears는 서버가 공휴일 목록을 가진 연도 전부다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/handovers

인증은 JWT이며 소스는 WorkLogController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

최신이 먼저다. 목록이 문서 전체를 주며 단건 조회와 수정은 없다. size는 1~100(기본 20)이다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/work/handovers

인증은 JWT이며 소스는 WorkLogController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| receiver | string | 예 | 길이 ≤ 100 |
| author | string 또는 null | 아니오 | 기능 규약 참조 |
| from | string | 예 | date |
| to | string | 예 | date |
| items | array | 예 | 기능 규약 참조 |
| pending | string 또는 null | 아니오 | 기능 규약 참조 |
| contacts | string 또는 null | 아니오 | 기능 규약 참조 |
| cautions | string 또는 null | 아니오 | 기능 규약 참조 |

저장한 때의 프로젝트 이름·MD·작업 제목을 그대로 담는다. from~to는 최대 400일이다. 저장 크기는 최대 1 MiB다. 비밀번호로 보이는 줄은 화면이 저장 전에 묻고 내보낼 때 빼며 서버는 막지 않는다.

같은 Idempotency-Key로 다시 보내면 처음 만든 문서를 준다. 같은 키의 다른 본문과 101번째 문서는 409, 같은 키로 만든 문서를 지웠으면 404다. 재전송은 100건에 세지 않는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/work/handovers/{id}

인증은 JWT이며 소스는 WorkLogController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/work/imports

인증은 JWT이며 소스는 WorkLogController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| days | array | 예 | 기능 규약 참조 |

날짜별 일지를 한 번에 저장한다. log는 PUT /api/work/logs/{date} 본문에서 date·version을 뺀 것이고, 그 날 일지가 있으면 version을 보낸다. 일지가 있는데 version이 없거나 다르면, 일지가 없는데 version을 보내면 409이고 어느 날도 바뀌지 않는다. 날짜 중복·801일 이상·모르는 칸·일지 검증 실패는 400이다. 같은 Idempotency-Key와 같은 본문으로 다시 보내면 다시 쓰지 않고 지금의 가져오기 요약을 준다(되돌리기 자료가 없으면 404).

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/imports/last

인증은 JWT이며 소스는 WorkLogController.java다. 성공 HTTP는 200다.

되돌릴 수 있는 마지막 가져오기의 시각과 남은 날 수. 없으면 null이다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/work/imports/last/undo

인증은 JWT이며 소스는 WorkLogController.java다. 성공 HTTP는 200다.

마지막 가져오기를 되돌린다. 새로 생긴 날은 지우고 겹친 날은 앞 내용으로 저장한다. 가져온 뒤 고친 날은 두고 kept에 날짜를 준다. 되돌릴 것이 없으면 404다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/labor/{month}

인증은 JWT이며 소스는 WorkLogController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | month | String | 예 | 없음 |

month는 YYYY-MM이다. 저장한 적이 없으면 null이다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/work/labor/{month}

인증은 JWT이며 소스는 WorkLogController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | month | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| items | array | 예 | 기능 규약 참조 |
| version | integer | 아니오 | 최소 1 |

한 달의 공수 계산표. items는 문서 전체를 바꾸며 빈 배열이면 비운 달이다. id는 문서 안에서 겹치지 않아야 한다. actualMd는 직접 적은 값이고 업무일지가 바뀌어도 따라가지 않는다. rate는 빈 값이면 보내지 않는다. 저장 크기는 최대 128 KiB다.

version은 처음 저장할 때만 생략한다. 이미 저장된 문서가 있는데 생략하면 다른 기기가 먼저 만든 것으로 보고 409를 준다. 확정한 달이면 409다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/work/labor/{month}/confirm

인증은 JWT이며 소스는 WorkLogController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | month | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| version | integer | 예 | 최소 1 |

저장한 계산표를 확정해 저장을 막는다. 항목이 없으면 400, 문서가 없으면 404, version이 다르면 409. 이미 확정했으면 version과 관계없이 지금 문서를 200으로 준다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/work/labor/{month}/unlock

인증은 JWT이며 소스는 WorkLogController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | month | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| version | integer | 예 | 최소 1 |

확정을 풀어 다시 저장할 수 있게 한다. 문서가 없으면 404, version이 다르면 409. 이미 풀려 있으면 version과 관계없이 지금 문서를 200으로 준다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/work/logs/{date}

인증은 JWT이며 소스는 WorkLogController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | date | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

그 날의 이력과 가져오기 되돌리기 자료도 함께 지운다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/work/logs/{date}

인증은 JWT이며 소스는 WorkLogController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | date | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| date | string | 예 | date |
| startTime | string 또는 null | 아니오 | 기능 규약 참조 |
| endTime | string 또는 null | 아니오 | 기능 규약 참조 |
| items | array | 예 | 기능 규약 참조 |
| shares | array 또는 null | 아니오 | 기능 규약 참조 |
| features | array 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 아니오 | 최소 1 |

하루 1건의 업무일지. items는 작업(상태 done·doing·planned, excluded면 보고에서 뺀다), shares는 직접 나눈 공수다. 덮어쓰면 바로 전 내용이 이력에 남고 날짜마다 최근 20개를 둔다. 비밀번호로 보이는 줄은 화면이 저장 전에 묻고 서버는 막지 않는다.

version은 처음 저장할 때만 생략한다. 이미 저장된 문서가 있는데 생략하면 다른 기기가 먼저 만든 것으로 보고 409를 준다. 내용이 같으면 이력을 남기지 않는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/work/logs/{date}/history

인증은 JWT이며 소스는 WorkLogController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | date | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/logs/{date}/history

인증은 JWT이며 소스는 WorkLogController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | date | String | 예 | 없음 |

최신이 먼저다. savedAt은 그 내용을 저장했던 시각이다. 되돌리기는 log를 지금 version으로 다시 PUT한다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/portfolio

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/work/portfolio

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 201다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| body | string 또는 null | 아니오 | 기능 규약 참조 |
| kind | string | 예 | 길이 ≤ 200 |
| role | string 또는 null | 아니오 | 기능 규약 참조 |
| stack | string 또는 null | 아니오 | 기능 규약 참조 |
| problem | string 또는 null | 아니오 | 기능 규약 참조 |
| process | string 또는 null | 아니오 | 기능 규약 참조 |
| outcome | string 또는 null | 아니오 | 기능 규약 참조 |
| contribution | string 또는 null | 아니오 | 기능 규약 참조 |
| links | array 또는 null | 아니오 | 기능 규약 참조 |
| activityIds | array 또는 null | 아니오 | 기능 규약 참조 |
| experienceId | string 또는 null | 아니오 | 기능 규약 참조 |

포트폴리오 항목(PR-26). body는 프로젝트 소개, problem·process·outcome·contribution은 문제·과정·성과·개인 기여(각 20000자), role·stack은 역할·기술(200자). links는 결과물 http/https 주소 최대 10개. activityIds(최대 20)와 experienceId는 본인 커리어 활동·경력만 남고, 지워졌거나 다른 계정의 ID는 오류 없이 저장에서 빠진다. 공개 링크에는 activityIds·experienceId가 나가지 않는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/portfolio-attachments

인증은 JWT이며 소스는 PortfolioAttachmentController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | itemId | String | 아니오 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/work/portfolio-attachments

인증은 JWT이며 소스는 PortfolioAttachmentController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | itemId | String | 예 | 없음 |

file을 multipart/form-data로 전달한다. boundary는 HTTP 클라이언트가 지정한다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/work/portfolio-attachments/{id}

인증은 JWT이며 소스는 PortfolioAttachmentController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/work/portfolio-attachments/{id}

인증은 JWT이며 소스는 PortfolioAttachmentController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| shared | boolean | 예 | 기능 규약 참조 |

내 첨부를 공개 링크에 포함할지 바꾼다(PR-26 ②). 기본값은 false(공개 링크에 포함 안 함). 켠 파일만 링크로 내려받을 수 있고, 링크를 만든 뒤에 바꿔도 읽는 때 바로 반영된다. 모르는 필드와 불리언이 아닌 값은 400, 내 첨부가 아니면 404.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/portfolio-attachments/{id}/download

인증은 JWT이며 소스는 PortfolioAttachmentController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/portfolio-bundles

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/work/portfolio-bundles

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 201다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| purpose | string 또는 null | 아니오 | 기능 규약 참조 |
| itemIds | array | 예 | 기능 규약 참조 |

목적별 포트폴리오 묶음(PR-26). title은 묶음 이름, purpose는 메모, itemIds는 담을 본인 포트폴리오 항목 1~50개를 보일 순서대로 보낸다. 지워졌거나 다른 계정의 항목 ID는 오류 없이 저장에서 빠지고, 남는 항목이 없으면 400. 계정마다 20개까지(넘으면 409). 묶음 이름과 메모는 공개 화면에 나가지 않는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/work/portfolio-bundles/{id}

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/portfolio-bundles/{id}

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/work/portfolio-bundles/{id}

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| purpose | string 또는 null | 아니오 | 기능 규약 참조 |
| itemIds | array | 예 | 기능 규약 참조 |
| version | integer | 예 | 최소 1 |

목적별 포트폴리오 묶음(PR-26). title은 묶음 이름, purpose는 메모, itemIds는 담을 본인 포트폴리오 항목 1~50개를 보일 순서대로 보낸다. 지워졌거나 다른 계정의 항목 ID는 오류 없이 저장에서 빠지고, 남는 항목이 없으면 400. 계정마다 20개까지(넘으면 409). 묶음 이름과 메모는 공개 화면에 나가지 않는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/portfolio-links

인증은 JWT이며 소스는 PortfolioLinkController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/work/portfolio-links

인증은 JWT이며 소스는 PortfolioLinkController.java다. 성공 HTTP는 201다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| itemIds | array | 예 | 기능 규약 참조 |
| scope | string | 아니오 | public/link |
| expiresInDays | integer | 아니오 | 1/7/30/90 |
| password | string | 아니오 | 길이 ≤ 100 |

고른 포트폴리오 항목만 여는 링크(Q-22). scope 기본 link: 1·7·30·90일(기본 90, DEC-61) 뒤 만료, 검색 차단, 주소는 이 응답에서 한 번만 보인다. public: 만료 없음, 목록에서 주소를 다시 보인다. 열린 링크는 20개까지(넘으면 409). password(Q-39)는 link에만 선택으로 받고 해시만 저장한다. public에 보내면 400.

방장이 승인하지 않은 팀 결과물에서 가져온 항목이 있으면 그 제목을 담아 409다(PR-26 ③).

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/work/portfolio-links/{id}

인증은 JWT이며 소스는 PortfolioLinkController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/work/portfolio/{id}

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/portfolio/{id}

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/work/portfolio/{id}

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| body | string 또는 null | 아니오 | 기능 규약 참조 |
| kind | string | 예 | 길이 ≤ 200 |
| role | string 또는 null | 아니오 | 기능 규약 참조 |
| stack | string 또는 null | 아니오 | 기능 규약 참조 |
| problem | string 또는 null | 아니오 | 기능 규약 참조 |
| process | string 또는 null | 아니오 | 기능 규약 참조 |
| outcome | string 또는 null | 아니오 | 기능 규약 참조 |
| contribution | string 또는 null | 아니오 | 기능 규약 참조 |
| links | array 또는 null | 아니오 | 기능 규약 참조 |
| activityIds | array 또는 null | 아니오 | 기능 규약 참조 |
| experienceId | string 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 예 | 최소 1 |

포트폴리오 항목(PR-26). body는 프로젝트 소개, problem·process·outcome·contribution은 문제·과정·성과·개인 기여(각 20000자), role·stack은 역할·기술(200자). links는 결과물 http/https 주소 최대 10개. activityIds(최대 20)와 experienceId는 본인 커리어 활동·경력만 남고, 지워졌거나 다른 계정의 ID는 오류 없이 저장에서 빠진다. 공개 링크에는 activityIds·experienceId가 나가지 않는다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/projects/{projectId}/actuals

인증은 JWT이며 소스는 ProjectReportController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | projectId | String | 예 | 없음 |
| query | from | String | 예 | 없음 |
| query | to | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/work/projects/{projectId}/actuals

인증은 JWT이며 소스는 ProjectReportController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | projectId | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| actualId | string | 예 | 길이 ≤ 100 |

끝낸 실제 기록을 프로젝트(최상위 WBS 작업)에 잇는다(PR-19 UF-138, Q-35). 실제 기록 하나는 프로젝트 하나에만 속해, 다른 프로젝트에 이어져 있었으면 옮긴다. 하위 작업·진행 중 기록은 400, 없거나 다른 계정의 프로젝트·기록은 404.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/work/projects/{projectId}/actuals/{actualId}

인증은 JWT이며 소스는 ProjectReportController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | projectId | String | 예 | 없음 |
| path | actualId | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/projects/{projectId}/report-draft

인증은 JWT이며 소스는 ProjectReportController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | projectId | String | 예 | 없음 |
| query | from | String | 예 | 없음 |
| query | to | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/rates

인증은 JWT이며 소스는 WorkLogController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/work/rates

인증은 JWT이며 소스는 WorkLogController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| enabled | boolean | 예 | 기능 규약 참조 |
| rates | array | 예 | 기능 규약 참조 |
| version | integer | 아니오 | 최소 1 |

프로젝트 단가. enabled가 false면 화면이 금액을 셈하지 않는다(기본). 금액 계산은 화면이 한다.

version은 처음 저장할 때만 생략한다. 이미 저장된 문서가 있는데 생략하면 다른 기기가 먼저 만든 것으로 보고 409를 준다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/records

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/work/records

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| body | string 또는 null | 아니오 | 기능 규약 참조 |
| type | string | 예 | 연차/반차/외근/출장/이직/휴무 |
| owner | string | 예 | 길이 ≤ 200 |
| projectId | string 또는 null | 아니오 | 기능 규약 참조 |
| status | string 또는 null | 아니오 | 기능 규약 참조 |
| startDate | string | 예 | date |
| endDate | string | 예 | date |
| startTime | string | 예 | 길이 ≤ 200 |
| endTime | string | 예 | 길이 ≤ 200 |
| half | string 또는 null | 아니오 | 기능 규약 참조 |
| leaveDays | number 또는 null | 아니오 | 기능 규약 참조 |
| location | string 또는 null | 아니오 | 기능 규약 참조 |
| partner | string 또는 null | 아니오 | 기능 규약 참조 |
| transport | string 또는 null | 아니오 | 기능 규약 참조 |
| expense | number 또는 null | 아니오 | 기능 규약 참조 |
| booking | string 또는 null | 아니오 | 기능 규약 참조 |
| approval | string 또는 null | 아니오 | 기능 규약 참조 |
| claim | string 또는 null | 아니오 | 기능 규약 참조 |
| fromCompany | string 또는 null | 아니오 | 기능 규약 참조 |
| toCompany | string 또는 null | 아니오 | 기능 규약 참조 |
| role | string 또는 null | 아니오 | 기능 규약 참조 |
| handover | string 또는 null | 아니오 | 기능 규약 참조 |

종료 일시는 시작 이후. 반차는 같은 날짜와 half 필수. 연차는 leaveDays 0.5일 단위. 외근·출장은 location, 출장은 expense, 외근의 transport·expense는 선택. booking·approval·claim(교통 예약·비용 결재·청구)은 외근·출장만 todo·done이고 빈 값이면 해당 없음. 이직은 toCompany/role 필수.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/work/records/{id}

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/records/{id}

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/work/records/{id}

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| body | string 또는 null | 아니오 | 기능 규약 참조 |
| type | string | 예 | 연차/반차/외근/출장/이직/휴무 |
| owner | string | 예 | 길이 ≤ 200 |
| projectId | string 또는 null | 아니오 | 기능 규약 참조 |
| status | string 또는 null | 아니오 | 기능 규약 참조 |
| startDate | string | 예 | date |
| endDate | string | 예 | date |
| startTime | string | 예 | 길이 ≤ 200 |
| endTime | string | 예 | 길이 ≤ 200 |
| half | string 또는 null | 아니오 | 기능 규약 참조 |
| leaveDays | number 또는 null | 아니오 | 기능 규약 참조 |
| location | string 또는 null | 아니오 | 기능 규약 참조 |
| partner | string 또는 null | 아니오 | 기능 규약 참조 |
| transport | string 또는 null | 아니오 | 기능 규약 참조 |
| expense | number 또는 null | 아니오 | 기능 규약 참조 |
| booking | string 또는 null | 아니오 | 기능 규약 참조 |
| approval | string 또는 null | 아니오 | 기능 규약 참조 |
| claim | string 또는 null | 아니오 | 기능 규약 참조 |
| fromCompany | string 또는 null | 아니오 | 기능 규약 참조 |
| toCompany | string 또는 null | 아니오 | 기능 규약 참조 |
| role | string 또는 null | 아니오 | 기능 규약 참조 |
| handover | string 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 예 | 최소 1 |

종료 일시는 시작 이후. 반차는 같은 날짜와 half 필수. 연차는 leaveDays 0.5일 단위. 외근·출장은 location, 출장은 expense, 외근의 transport·expense는 선택. booking·approval·claim(교통 예약·비용 결재·청구)은 외근·출장만 todo·done이고 빈 값이면 해당 없음. 이직은 toCompany/role 필수.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/work/report-template

인증은 JWT이며 소스는 WorkLogController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | version | Long | 아니오 | 없음 |

기본 양식으로 돌린다. version을 빼면 지금 있는 것을 지우고, 없어도 204다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/report-template

인증은 JWT이며 소스는 WorkLogController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/work/report-template

인증은 JWT이며 소스는 WorkLogController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| body | string | 예 | 길이 ≤ 20000 |
| project | string 또는 null | 아니오 | 기능 규약 참조 |
| sub | string 또는 null | 아니오 | 기능 규약 참조 |
| item | string 또는 null | 아니오 | 기능 규약 참조 |
| detail | string 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 아니오 | 최소 1 |

주간보고 양식. project·sub·item·detail은 빈 값도 되고 앞 공백에 뜻이 있어 다듬지 않는다.

version은 처음 저장할 때만 생략한다. 이미 저장된 문서가 있는데 생략하면 다른 기기가 먼저 만든 것으로 보고 409를 준다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/resume

인증은 JWT이며 소스는 RecordActionsController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/work/resume

인증은 JWT이며 소스는 RecordActionsController.java다. 성공 HTTP는 200다.

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| name | string | 예 | 길이 ≤ 200 |
| headline | string 또는 null | 아니오 | 기능 규약 참조 |
| years | integer 또는 null | 아니오 | 기능 규약 참조 |
| skills | string 또는 null | 아니오 | 기능 규약 참조 |
| education | string 또는 null | 아니오 | 기능 규약 참조 |
| template | string 또는 null | 아니오 | 기능 규약 참조 |
| hiddenSections | array 또는 null | 아니오 | 기능 규약 참조 |
| careerIds | array 또는 null | 아니오 | 기능 규약 참조 |
| activityIds | array 또는 null | 아니오 | 기능 규약 참조 |
| portfolioIds | array 또는 null | 아니오 | 기능 규약 참조 |
| certificates | array 또는 null | 아니오 | 기능 규약 참조 |
| languages | array 또는 null | 아니오 | 기능 규약 참조 |
| awards | array 또는 null | 아니오 | 기능 규약 참조 |
| email | string 또는 null | 아니오 | 기능 규약 참조 |
| phone | string 또는 null | 아니오 | 기능 규약 참조 |
| links | array 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 아니오 | 최소 1 |

이력서 템플릿(PR-25). template은 신입(entry)·경력(experienced)·기술 중심(skills), 없으면 화면이 경력으로 본다. careerIds·activityIds·portfolioIds는 이력서에 넣을 본인 경력·커리어 활동·포트폴리오 ID이며 없으면(예전 이력서) 경력 전체·활동 없음·포트폴리오 없음으로 본다. 저장 때 소유를 확인하지 않고, 버전·화면이 본인 기록에서만 찾는다. 자격증·어학·수상은 각 30건, 날짜는 빈 값·YYYY-MM·YYYY-MM-DD. 연락처(email·phone·links)는 이력서 화면·내보내기·버전에만 쓴다.

version은 처음 저장할 때만 생략한다. 이미 저장된 문서가 있는데 생략하면 다른 기기가 먼저 만든 것으로 보고 409를 준다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/wbs

인증은 JWT이며 소스는 RecordActionsController.java다. 성공 HTTP는 200다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/wbs/nodes

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/work/wbs/nodes

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| body | string 또는 null | 아니오 | 기능 규약 참조 |
| parentId | string 또는 null | 아니오 | 기능 규약 참조 |
| md | number | 예 | 최소 0 · 최대 100000 |
| progress | number | 예 | 최소 0 · 최대 100 |
| owner | string 또는 null | 아니오 | 기능 규약 참조 |
| open | boolean 또는 null | 아니오 | 기능 규약 참조 |
| startDate | string 또는 null | 아니오 | 기능 규약 참조 |
| endDate | string 또는 null | 아니오 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/work/wbs/nodes/{id}

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/wbs/nodes/{id}

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/work/wbs/nodes/{id}

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| body | string 또는 null | 아니오 | 기능 규약 참조 |
| parentId | string 또는 null | 아니오 | 기능 규약 참조 |
| md | number | 예 | 최소 0 · 최대 100000 |
| progress | number | 예 | 최소 0 · 최대 100 |
| owner | string 또는 null | 아니오 | 기능 규약 참조 |
| open | boolean 또는 null | 아니오 | 기능 규약 참조 |
| startDate | string 또는 null | 아니오 | 기능 규약 참조 |
| endDate | string 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 예 | 최소 1 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/weeks/{monday}

인증은 JWT이며 소스는 WorkLogController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | monday | String | 예 | 없음 |

plan은 그 주에 저장한 계획, previous는 그 앞 주들 가운데 마지막으로 저장한 계획이다. 월요일이 아니면 400이다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/work/weeks/{monday}

인증은 JWT이며 소스는 WorkLogController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | monday | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| date | string | 예 | date |
| items | array | 예 | 기능 규약 참조 |
| version | integer | 아니오 | 최소 1 |

그 주 월요일을 키로 하는 차주 계획. carried는 넘어온 주 수다.

version은 처음 저장할 때만 생략한다. 이미 저장된 문서가 있는데 생략하면 다른 기기가 먼저 만든 것으로 보고 409를 준다.

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/wiki

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## POST /api/work/wiki

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 201다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| body | string 또는 null | 아니오 | 기능 규약 참조 |
| space | string | 예 | 길이 ≤ 200 |
| parentId | string 또는 null | 아니오 | 기능 규약 참조 |
| pinned | boolean 또는 null | 아니오 | 기능 규약 참조 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## DELETE /api/work/wiki/{id}

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 204다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/wiki/{id}

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## PUT /api/work/wiki/{id}

인증은 JWT이며 소스는 WorkController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

| 본문 필드 | 타입 | 필수 | 제약 |
|---|---|---|---|
| title | string | 예 | 길이 ≤ 200 |
| body | string 또는 null | 아니오 | 기능 규약 참조 |
| space | string | 예 | 길이 ≤ 200 |
| parentId | string 또는 null | 아니오 | 기능 규약 참조 |
| pinned | boolean 또는 null | 아니오 | 기능 규약 참조 |
| version | integer | 예 | 최소 1 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.

## GET /api/work/wiki/{id}/history

인증은 JWT이며 소스는 RecordActionsController.java다. 성공 HTTP는 200다.

| 위치 | 이름 | 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.
