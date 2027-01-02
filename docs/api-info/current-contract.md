# 현재 /api 소스 계약 상세

생성할 때의 Java 소스에서 만든 정적 계약이며 DB 실행 결과가 아닙니다. 목표 /api/v1과 구분합니다.

총 455개: 이번 구현 완료 10, 기존 서비스 연결 432, 외부 제공자 경계 13, 미구현 stub 0, 공용 메모리 시연 0.

[전체 구현 상태 목록](../api/current-api-inventory.md) · [사전 구현 설계](../api/implementation-plan-2026-10-03.md) · [체크리스트·플래너 상세 계약](../api/task-planner-contract.md). 구현 완료는 이번 신규 모듈의 소스·단위·MockMvc HTTP 계약 검증 범위이며 별도의 [MySQL·Redis 복구 검증](../development/database-recovery-2026-10-03.md)과 함께 확인합니다. 프런트엔드 연결 완료를 뜻하지 않습니다.

## 공통 주의사항

- 응답은 success/data/message 3필드입니다. 내부 ErrorCode는 JSON에 노출되지 않으므로 아래 코드명을 클라이언트가 받는다고 가정하지 마세요.
- SecurityConfig는 공개 인증 경로 외 JWT를 요구하고, /api/admin/**은 ADMIN 역할과 2단계 확인(켠 서버)까지 요구합니다.
- JSON Content-Type: application/json, Accept: application/json. 파일을 올리는 요청은 multipart/form-data; boundary는 HTTP 클라이언트가 지정합니다.
- 현재 CORS 허용 헤더는 Authorization/Content-Type/X-Request-Id/Idempotency-Key뿐입니다. 목표 If-Match/CSRF/ETag 사용에는 서버 설정 변경이 필요합니다.
- JSON 형식·enum·경로/쿼리 자료형·필수 쿼리 누락·Bean Validation 오류는400입니다. IllegalArgumentException/NoSuchElementException은400, ApiException은 지정 상태를 따릅니다.
- 낙관적 잠금·DB 동시 변경 충돌은409입니다. 예상하지 못한 실패는 상세 정보를 숨긴500이며 서버 로그에는 예외 유형·스택 위치만 기록합니다.
- 지금 DB 구조는 [현재 DB 문서](../database/current-database.md)를 따릅니다.
- 예시는 DTO 자료형으로 생성한 합성 데이터입니다. 서비스 기본값·실제 응답 값은 DB/시간에 따라 달라집니다. 본문을 Map으로 받는 요청의 필드는 [연동 명세](../api/frontend-backend-2026-10-10/specification.md)를 봅니다.

## 공통 오류

| 내부 코드 | HTTP | 원인 | 대응 |
|---|---|---|---|
| VALIDATION_FAILED | 400 | 입력값이 올바르지 않습니다. | 입력·enum·날짜 확인 |
| DUPLICATE_EMAIL | 409 | 이미 가입된 이메일입니다. | 중복 여부·현재 상태 확인 |
| INVALID_CREDENTIALS | 401 | 이메일 또는 비밀번호가 올바르지 않습니다. | 재발급/재로그인 |
| ACCOUNT_DISABLED | 403 | 비활성화된 계정입니다. | 계정 상태/잠금/권한 확인 후 대기 |
| ACCOUNT_LOCKED | 403 | 로그인 시도가 너무 많아 잠시 후 다시 시도해주세요. | 계정 상태/잠금/권한 확인 후 대기 |
| TOKEN_INVALID | 401 | 인증 토큰이 유효하지 않습니다. | 재발급/재로그인 |
| TOKEN_EXPIRED | 401 | 인증 토큰이 만료되었습니다. | 재발급/재로그인 |
| FORBIDDEN | 403 | 접근 권한이 없습니다. | 계정 상태/잠금/권한 확인 후 대기 |
| COMMUNITY_RESTRICTED | 403 | 커뮤니티 이용이 제한됐어요. | 계정 상태/잠금/권한 확인 후 대기 |
| NOT_FOUND | 404 | 요청한 리소스를 찾을 수 없습니다. | requestId 또는 요청 시각으로 서버 로그 확인 |
| CONFLICT | 409 | 요청이 현재 상태와 충돌합니다. | 중복 여부·현재 상태 확인 |
| TWO_FACTOR_REQUIRED | 428 | 코드를 한 번 더 확인해 주세요 | 2단계 확인 뒤 다시 요청 |
| RATE_LIMITED | 429 | 요청이 많습니다. 잠시 후 다시 시도해주세요. | requestId 또는 요청 시각으로 서버 로그 확인 |
| SERVICE_UNAVAILABLE | 503 | 외부 서비스 연동 설정이 필요합니다. | 연동 설정 확인 |
| INTERNAL_ERROR | 500 | 서버 오류가 발생했습니다. | requestId 또는 요청 시각으로 서버 로그 확인 |

```json
{"success":false,"data":null,"message":"인증 토큰이 유효하지 않습니다."}
```

## 엔드포인트별 요청·응답

### POST /api/auth/signup

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AuthController.java
- 요청 URL: http://localhost:8080/api/auth/signup (로컬 예시)
- 헤더: Authorization 없음, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<SignupResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | request | SignupRequest | 예 | 없음 |

요청 본문 예시:

```json
{
  "email": "demo@example.test",
  "nickname": "김지수",
  "password": "Example-Password-2026!",
  "agreeTerms": true,
  "agreePrivacy": true,
  "over14": false
}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "email": "demo@example.test",
    "nickname": "김지수",
    "role": "example"
  },
  "message": null
}
```

오류 처리: 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/auth/login

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AuthController.java
- 요청 URL: http://localhost:8080/api/auth/login (로컬 예시)
- 헤더: Authorization 없음, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<LoginResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | request | LoginRequest | 예 | 없음 |

요청 본문 예시:

```json
{
  "email": "demo@example.test",
  "password": "Example-Password-2026!"
}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "userId": "01J00000000000000000000001",
    "email": "demo@example.test",
    "nickname": "김지수",
    "role": "example",
    "accessToken": "example-token-not-valid",
    "refreshToken": "example-token-not-valid",
    "twoFactor": "example",
    "challenge": "example"
  },
  "message": null
}
```

오류 처리: 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/auth/logout

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AuthController.java
- 요청 URL: http://localhost:8080/api/auth/logout (로컬 예시)
- 헤더: Authorization 없음, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<Void>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | request | RefreshRequest | 아니오 | 없음 |

요청 본문 예시:

```json
{
  "refreshToken": "example-token-not-valid"
}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": null,
  "message": null
}
```

오류 처리: 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/auth/refresh

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AuthController.java
- 요청 URL: http://localhost:8080/api/auth/refresh (로컬 예시)
- 헤더: Authorization 없음, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<TokenPairResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | request | RefreshRequest | 예 | 없음 |

요청 본문 예시:

```json
{
  "refreshToken": "example-token-not-valid"
}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "accessToken": "example-token-not-valid",
    "refreshToken": "example-token-not-valid"
  },
  "message": null
}
```

오류 처리: 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/auth/me

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AuthController.java
- 요청 URL: http://localhost:8080/api/auth/me (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<MeResponse>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "userId": "01J00000000000000000000001",
    "email": "demo@example.test",
    "nickname": "김지수",
    "role": "example",
    "roles": [
      "example"
    ]
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/career/activities/{id}/sources

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ActivitySourceController.java
- 요청 URL: http://localhost:8080/api/career/activities/{id}/sources (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/career/activities/{id}/sources

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ActivitySourceController.java
- 요청 URL: http://localhost:8080/api/career/activities/{id}/sources (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/career/activities/{id}/sources/{kind}/{sourceId}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ActivitySourceController.java
- 요청 URL: http://localhost:8080/api/career/activities/{id}/sources/{kind}/{sourceId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | kind | String | 예 | 없음 |
| path | sourceId | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/career/activities

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CareerController.java
- 요청 URL: http://localhost:8080/api/career/activities (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/career/activities/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CareerController.java
- 요청 URL: http://localhost:8080/api/career/activities/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/career/activities

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CareerController.java
- 요청 URL: http://localhost:8080/api/career/activities (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/career/activities/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CareerController.java
- 요청 URL: http://localhost:8080/api/career/activities/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/career/activities/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CareerController.java
- 요청 URL: http://localhost:8080/api/career/activities/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/career/applications

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CareerController.java
- 요청 URL: http://localhost:8080/api/career/applications (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/career/applications/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CareerController.java
- 요청 URL: http://localhost:8080/api/career/applications/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/career/applications

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CareerController.java
- 요청 URL: http://localhost:8080/api/career/applications (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/career/applications/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CareerController.java
- 요청 URL: http://localhost:8080/api/career/applications/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/career/applications/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CareerController.java
- 요청 URL: http://localhost:8080/api/career/applications/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/career/document-versions

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: DocumentVersionController.java
- 요청 URL: http://localhost:8080/api/career/document-versions (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | document | String | 아니오 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/career/document-versions

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: DocumentVersionController.java
- 요청 URL: http://localhost:8080/api/career/document-versions (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String, Object> | 아니오 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/career/document-versions/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: DocumentVersionController.java
- 요청 URL: http://localhost:8080/api/career/document-versions/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/career/document-versions/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: DocumentVersionController.java
- 요청 URL: http://localhost:8080/api/career/document-versions/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/career/applications/{id}/documents

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: DocumentVersionController.java
- 요청 URL: http://localhost:8080/api/career/applications/{id}/documents (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/career/applications/{id}/documents

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: DocumentVersionController.java
- 요청 URL: http://localhost:8080/api/career/applications/{id}/documents (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String, Object> | 아니오 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/career/applications/{id}/documents/{versionId}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: DocumentVersionController.java
- 요청 URL: http://localhost:8080/api/career/applications/{id}/documents/{versionId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | versionId | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/chat/people

- 상태: **서비스 연결 · 검증 범위 별도 · CHAT_ENABLED=true 조건부 활성화**
- 소스: ChatController.java
- 인증: JWT + 활성 계정/방 참여 권한. 미리보기 데이터는 브라우저 전용이며 API 인증을 우회하지 않습니다.
- 성공 HTTP: 200; ApiResponse<Person>
- 요청·응답·커서·오류: [채팅 API 상세 설계](../chat/api/design.md), [전체 19개 채팅 목록](../chat/api/catalog.md).

### PUT /api/chat/communities/{communityId}/room

- 상태: **서비스 연결 · 검증 범위 별도 · CHAT_ENABLED=true 조건부 활성화**
- 소스: ChatController.java
- 인증: JWT + 활성 계정/방 참여 권한. 미리보기 데이터는 브라우저 전용이며 API 인증을 우회하지 않습니다.
- 성공 HTTP: 200; ApiResponse<Room>
- 요청·응답·커서·오류: [채팅 API 상세 설계](../chat/api/design.md), [전체 19개 채팅 목록](../chat/api/catalog.md).

### GET /api/chat/rooms

- 상태: **서비스 연결 · 검증 범위 별도 · CHAT_ENABLED=true 조건부 활성화**
- 소스: ChatController.java
- 인증: JWT + 활성 계정/방 참여 권한. 미리보기 데이터는 브라우저 전용이며 API 인증을 우회하지 않습니다.
- 성공 HTTP: 200; ApiResponse<Page<Room>>
- 요청·응답·커서·오류: [채팅 API 상세 설계](../chat/api/design.md), [전체 19개 채팅 목록](../chat/api/catalog.md).

### POST /api/chat/rooms

- 상태: **서비스 연결 · 검증 범위 별도 · CHAT_ENABLED=true 조건부 활성화**
- 소스: ChatController.java
- 인증: JWT + 활성 계정/방 참여 권한. 미리보기 데이터는 브라우저 전용이며 API 인증을 우회하지 않습니다.
- 성공 HTTP: 200; ApiResponse<Room>
- 요청·응답·커서·오류: [채팅 API 상세 설계](../chat/api/design.md), [전체 19개 채팅 목록](../chat/api/catalog.md).

### GET /api/chat/rooms/{id}

- 상태: **서비스 연결 · 검증 범위 별도 · CHAT_ENABLED=true 조건부 활성화**
- 소스: ChatController.java
- 인증: JWT + 활성 계정/방 참여 권한. 미리보기 데이터는 브라우저 전용이며 API 인증을 우회하지 않습니다.
- 성공 HTTP: 200; ApiResponse<Room>
- 요청·응답·커서·오류: [채팅 API 상세 설계](../chat/api/design.md), [전체 19개 채팅 목록](../chat/api/catalog.md).

### GET /api/chat/search

- 상태: **서비스 연결 · 검증 범위 별도 · CHAT_ENABLED=true 조건부 활성화**
- 소스: ChatController.java
- 인증: JWT + 활성 계정/방 참여 권한. 미리보기 데이터는 브라우저 전용이며 API 인증을 우회하지 않습니다.
- 성공 HTTP: 200; ApiResponse<SearchPage<InboxItem>>
- 요청·응답·커서·오류: [채팅 API 상세 설계](../chat/api/design.md), [전체 19개 채팅 목록](../chat/api/catalog.md).

### PUT /api/chat/presence

- 상태: **서비스 연결 · 검증 범위 별도 · CHAT_ENABLED=true 조건부 활성화**
- 소스: ChatController.java
- 인증: JWT + 활성 계정/방 참여 권한. 미리보기 데이터는 브라우저 전용이며 API 인증을 우회하지 않습니다.
- 성공 HTTP: 204; 본문 없음
- 요청·응답·커서·오류: [채팅 API 상세 설계](../chat/api/design.md), [전체 19개 채팅 목록](../chat/api/catalog.md).

### GET /api/chat/presence

- 상태: **서비스 연결 · 검증 범위 별도 · CHAT_ENABLED=true 조건부 활성화**
- 소스: ChatController.java
- 인증: JWT + 활성 계정/방 참여 권한. 미리보기 데이터는 브라우저 전용이며 API 인증을 우회하지 않습니다.
- 성공 HTTP: 200; ApiResponse<List<Presence>>
- 요청·응답·커서·오류: [채팅 API 상세 설계](../chat/api/design.md), [전체 19개 채팅 목록](../chat/api/catalog.md).

### GET /api/chat/rooms/{id}/messages

- 상태: **서비스 연결 · 검증 범위 별도 · CHAT_ENABLED=true 조건부 활성화**
- 소스: ChatController.java
- 인증: JWT + 활성 계정/방 참여 권한. 미리보기 데이터는 브라우저 전용이며 API 인증을 우회하지 않습니다.
- 성공 HTTP: 200; ApiResponse<Page<Message>>
- 요청·응답·커서·오류: [채팅 API 상세 설계](../chat/api/design.md), [전체 19개 채팅 목록](../chat/api/catalog.md).

### POST /api/chat/rooms/{id}/messages

- 상태: **서비스 연결 · 검증 범위 별도 · CHAT_ENABLED=true 조건부 활성화**
- 소스: ChatController.java
- 인증: JWT + 활성 계정/방 참여 권한. 미리보기 데이터는 브라우저 전용이며 API 인증을 우회하지 않습니다.
- 성공 HTTP: 200; ApiResponse<Message>
- 요청·응답·커서·오류: [채팅 API 상세 설계](../chat/api/design.md), [전체 19개 채팅 목록](../chat/api/catalog.md).

### PUT /api/chat/rooms/{id}/read

- 상태: **서비스 연결 · 검증 범위 별도 · CHAT_ENABLED=true 조건부 활성화**
- 소스: ChatController.java
- 인증: JWT + 활성 계정/방 참여 권한. 미리보기 데이터는 브라우저 전용이며 API 인증을 우회하지 않습니다.
- 성공 HTTP: 200; ApiResponse<ReadState>
- 요청·응답·커서·오류: [채팅 API 상세 설계](../chat/api/design.md), [전체 19개 채팅 목록](../chat/api/catalog.md).

### PUT /api/chat/rooms/{id}/owner

- 상태: **서비스 연결 · 검증 범위 별도 · CHAT_ENABLED=true 조건부 활성화**
- 소스: ChatController.java
- 인증: JWT + 활성 계정/방 참여 권한. 미리보기 데이터는 브라우저 전용이며 API 인증을 우회하지 않습니다.
- 성공 HTTP: 200; ApiResponse<Void>
- 요청·응답·커서·오류: [채팅 API 상세 설계](../chat/api/design.md), [전체 19개 채팅 목록](../chat/api/catalog.md).

### DELETE /api/chat/rooms/{id}/members/me

- 상태: **서비스 연결 · 검증 범위 별도 · CHAT_ENABLED=true 조건부 활성화**
- 소스: ChatController.java
- 인증: JWT + 활성 계정/방 참여 권한. 미리보기 데이터는 브라우저 전용이며 API 인증을 우회하지 않습니다.
- 성공 HTTP: 204; 본문 없음
- 요청·응답·커서·오류: [채팅 API 상세 설계](../chat/api/design.md), [전체 19개 채팅 목록](../chat/api/catalog.md).

### POST /api/chat/rooms/{id}/typing

- 상태: **서비스 연결 · 검증 범위 별도 · CHAT_ENABLED=true 조건부 활성화**
- 소스: ChatController.java
- 인증: JWT + 활성 계정/방 참여 권한. 미리보기 데이터는 브라우저 전용이며 API 인증을 우회하지 않습니다.
- 성공 HTTP: 204; 본문 없음
- 요청·응답·커서·오류: [채팅 API 상세 설계](../chat/api/design.md), [전체 19개 채팅 목록](../chat/api/catalog.md).

### GET /api/chat/events

- 상태: **서비스 연결 · 검증 범위 별도 · CHAT_ENABLED=true 조건부 활성화**
- 소스: ChatController.java
- 인증: JWT + 활성 계정/방 참여 권한. 미리보기 데이터는 브라우저 전용이며 API 인증을 우회하지 않습니다.
- 성공 HTTP: 200; text/event-stream (JSON envelope 없음)
- 요청·응답·커서·오류: [채팅 API 상세 설계](../chat/api/design.md), [전체 19개 채팅 목록](../chat/api/catalog.md).

### GET /api/chat/mentions

- 상태: **서비스 연결 · 검증 범위 별도 · CHAT_ENABLED=true 조건부 활성화**
- 소스: ChatController.java
- 인증: JWT + 활성 계정/방 참여 권한. 미리보기 데이터는 브라우저 전용이며 API 인증을 우회하지 않습니다.
- 성공 HTTP: 200; ApiResponse<Page<InboxItem>>
- 요청·응답·커서·오류: [채팅 API 상세 설계](../chat/api/design.md), [전체 19개 채팅 목록](../chat/api/catalog.md).

### PUT /api/chat/mentions/{messageId}/read

- 상태: **서비스 연결 · 검증 범위 별도 · CHAT_ENABLED=true 조건부 활성화**
- 소스: ChatController.java
- 인증: JWT + 활성 계정/방 참여 권한. 미리보기 데이터는 브라우저 전용이며 API 인증을 우회하지 않습니다.
- 성공 HTTP: 200; ApiResponse<Void>
- 요청·응답·커서·오류: [채팅 API 상세 설계](../chat/api/design.md), [전체 19개 채팅 목록](../chat/api/catalog.md).

### GET /api/chat/tags

- 상태: **서비스 연결 · 검증 범위 별도 · CHAT_ENABLED=true 조건부 활성화**
- 소스: ChatController.java
- 인증: JWT + 활성 계정/방 참여 권한. 미리보기 데이터는 브라우저 전용이며 API 인증을 우회하지 않습니다.
- 성공 HTTP: 200; ApiResponse<Page<TagCount>>
- 요청·응답·커서·오류: [채팅 API 상세 설계](../chat/api/design.md), [전체 19개 채팅 목록](../chat/api/catalog.md).

### GET /api/chat/tagged-messages

- 상태: **서비스 연결 · 검증 범위 별도 · CHAT_ENABLED=true 조건부 활성화**
- 소스: ChatController.java
- 인증: JWT + 활성 계정/방 참여 권한. 미리보기 데이터는 브라우저 전용이며 API 인증을 우회하지 않습니다.
- 성공 HTTP: 200; ApiResponse<Page<InboxItem>>
- 요청·응답·커서·오류: [채팅 API 상세 설계](../chat/api/design.md), [전체 19개 채팅 목록](../chat/api/catalog.md).

### POST /api/chat/rooms/{id}/messages/{messageId}/report

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ChatReportController.java
- 요청 URL: http://localhost:8080/api/chat/rooms/{id}/messages/{messageId}/report (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<Void>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | messageId | String | 예 | 없음 |
| body | body | Report | 예 | 없음 |

요청 본문 예시:

```json
{
  "reason": "example"
}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": null,
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/admin/users

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminController.java
- 요청 URL: http://localhost:8080/api/admin/users (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | q | String | 아니오 | 없음 |
| query | role | String | 아니오 | 없음 |
| query | status | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/admin/users/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminController.java
- 요청 URL: http://localhost:8080/api/admin/users/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/admin/users

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminController.java
- 요청 URL: http://localhost:8080/api/admin/users (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/admin/users/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminController.java
- 요청 URL: http://localhost:8080/api/admin/users/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/admin/users/{id}/roles

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminController.java
- 요청 URL: http://localhost:8080/api/admin/users/{id}/roles (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/admin/users/{id}/force-logout

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminController.java
- 요청 URL: http://localhost:8080/api/admin/users/{id}/force-logout (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/admin/users/{id}/recovery-check

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminController.java
- 요청 URL: http://localhost:8080/api/admin/users/{id}/recovery-check (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/admin/users/{id}/temporary-password

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminController.java
- 요청 URL: http://localhost:8080/api/admin/users/{id}/temporary-password (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<void>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": null,
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/admin/tickets

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminController.java
- 요청 URL: http://localhost:8080/api/admin/tickets (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/admin/tickets/screenshots/{fileId}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminController.java
- 요청 URL: http://localhost:8080/api/admin/tickets/screenshots/{fileId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<void>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | fileId | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": null,
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/admin/tickets/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminController.java
- 요청 URL: http://localhost:8080/api/admin/tickets/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/admin/stats

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminController.java
- 요청 URL: http://localhost:8080/api/admin/stats (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/admin/monitoring

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminController.java
- 요청 URL: http://localhost:8080/api/admin/monitoring (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/admin/settings

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminController.java
- 요청 URL: http://localhost:8080/api/admin/settings (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/admin/settings

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminController.java
- 요청 URL: http://localhost:8080/api/admin/settings (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/admin/audit

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminController.java
- 요청 URL: http://localhost:8080/api/admin/audit (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |
| query | q | String | 아니오 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/admin/content

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminController.java
- 요청 URL: http://localhost:8080/api/admin/content (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |
| query | q | String | 아니오 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/admin/content

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminController.java
- 요청 URL: http://localhost:8080/api/admin/content (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/admin/content/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminController.java
- 요청 URL: http://localhost:8080/api/admin/content/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/admin/content/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminController.java
- 요청 URL: http://localhost:8080/api/admin/content/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/admin/notices

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminController.java
- 요청 URL: http://localhost:8080/api/admin/notices (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |
| query | q | String | 아니오 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/admin/notices

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminController.java
- 요청 URL: http://localhost:8080/api/admin/notices (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/admin/notices/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminController.java
- 요청 URL: http://localhost:8080/api/admin/notices/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/admin/notices/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminController.java
- 요청 URL: http://localhost:8080/api/admin/notices/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/admin/policy

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminPolicyController.java
- 요청 URL: http://localhost:8080/api/admin/policy (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/auth/2fa/setup

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminTwoFactorController.java
- 요청 URL: http://localhost:8080/api/auth/2fa/setup (로컬 예시)
- 헤더: Authorization 없음, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<TwoFactorSetup>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | request | TwoFactorRequest | 예 | 없음 |

요청 본문 예시:

```json
{
  "challenge": "example",
  "code": "example",
  "recoveryCode": "example"
}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "key": "example",
    "otpauthUri": "example"
  },
  "message": null
}
```

오류 처리: 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/auth/2fa/confirm

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminTwoFactorController.java
- 요청 URL: http://localhost:8080/api/auth/2fa/confirm (로컬 예시)
- 헤더: Authorization 없음, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<TwoFactorResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | request | TwoFactorRequest | 예 | 없음 |

요청 본문 예시:

```json
{
  "challenge": "example",
  "code": "example",
  "recoveryCode": "example"
}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "userId": "01J00000000000000000000001",
    "email": "demo@example.test",
    "nickname": "김지수",
    "role": "example",
    "accessToken": "example-token-not-valid",
    "refreshToken": "example-token-not-valid",
    "recoveryCodes": [
      "example"
    ],
    "failedBefore": 1,
    "recoveryLeft": 1
  },
  "message": null
}
```

오류 처리: 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/auth/2fa/verify

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminTwoFactorController.java
- 요청 URL: http://localhost:8080/api/auth/2fa/verify (로컬 예시)
- 헤더: Authorization 없음, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<TwoFactorResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | request | TwoFactorRequest | 예 | 없음 |

요청 본문 예시:

```json
{
  "challenge": "example",
  "code": "example",
  "recoveryCode": "example"
}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "userId": "01J00000000000000000000001",
    "email": "demo@example.test",
    "nickname": "김지수",
    "role": "example",
    "accessToken": "example-token-not-valid",
    "refreshToken": "example-token-not-valid",
    "recoveryCodes": [
      "example"
    ],
    "failedBefore": 1,
    "recoveryLeft": 1
  },
  "message": null
}
```

오류 처리: 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/admin/2fa

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminTwoFactorController.java
- 요청 URL: http://localhost:8080/api/admin/2fa (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/admin/2fa/verify

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminTwoFactorController.java
- 요청 URL: http://localhost:8080/api/admin/2fa/verify (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<TwoFactorResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "userId": "01J00000000000000000000001",
    "email": "demo@example.test",
    "nickname": "김지수",
    "role": "example",
    "accessToken": "example-token-not-valid",
    "refreshToken": "example-token-not-valid",
    "recoveryCodes": [
      "example"
    ],
    "failedBefore": 1,
    "recoveryLeft": 1
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/admin/2fa/setup

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminTwoFactorController.java
- 요청 URL: http://localhost:8080/api/admin/2fa/setup (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<TwoFactorSetup>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "key": "example",
    "otpauthUri": "example"
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/admin/2fa/confirm

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminTwoFactorController.java
- 요청 URL: http://localhost:8080/api/admin/2fa/confirm (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<TwoFactorResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "userId": "01J00000000000000000000001",
    "email": "demo@example.test",
    "nickname": "김지수",
    "role": "example",
    "accessToken": "example-token-not-valid",
    "refreshToken": "example-token-not-valid",
    "recoveryCodes": [
      "example"
    ],
    "failedBefore": 1,
    "recoveryLeft": 1
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/admin/2fa/recovery-codes

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminTwoFactorController.java
- 요청 URL: http://localhost:8080/api/admin/2fa/recovery-codes (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<TwoFactorResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "userId": "01J00000000000000000000001",
    "email": "demo@example.test",
    "nickname": "김지수",
    "role": "example",
    "accessToken": "example-token-not-valid",
    "refreshToken": "example-token-not-valid",
    "recoveryCodes": [
      "example"
    ],
    "failedBefore": 1,
    "recoveryLeft": 1
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/admin/users/{id}/2fa-reset

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminTwoFactorController.java
- 요청 URL: http://localhost:8080/api/admin/users/{id}/2fa-reset (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/contacts/{id}/account

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ContactAccountController.java
- 요청 URL: http://localhost:8080/api/contacts/{id}/account (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/contacts/{id}/account

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ContactAccountController.java
- 요청 URL: http://localhost:8080/api/contacts/{id}/account (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/diary/calendar

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: EventDiaryMemoController.java
- 요청 URL: http://localhost:8080/api/diary/calendar (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | year | int | 예 | 없음 |
| query | month | int | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/diary/{date}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: EventDiaryMemoController.java
- 요청 URL: http://localhost:8080/api/diary/{date} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | date | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/diary/{date}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: EventDiaryMemoController.java
- 요청 URL: http://localhost:8080/api/diary/{date} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | date | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/diary/{date}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: EventDiaryMemoController.java
- 요청 URL: http://localhost:8080/api/diary/{date} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | date | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/stat/execution

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ExecutionRateController.java
- 요청 URL: http://localhost:8080/api/stat/execution (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 예 | 없음 |
| query | to | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/home/summary

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: InsightController.java
- 요청 URL: http://localhost:8080/api/home/summary (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | date | String | 아니오 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/stat/dashboard

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: InsightController.java
- 요청 URL: http://localhost:8080/api/stat/dashboard (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | range | String | 아니오 | month |
| query | date | String | 아니오 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/stat/category

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: InsightController.java
- 요청 URL: http://localhost:8080/api/stat/category (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/stat/plan-actual

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: InsightController.java
- 요청 URL: http://localhost:8080/api/stat/plan-actual (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/stat/focus

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: InsightController.java
- 요청 URL: http://localhost:8080/api/stat/focus (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/notifications/due-refresh

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: NotificationRefreshController.java
- 요청 URL: http://localhost:8080/api/notifications/due-refresh (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/notifications/{id}/actions/{action}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: NotificationRefreshController.java
- 요청 URL: http://localhost:8080/api/notifications/{id}/actions/{action} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | action | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/user/password-reset-code

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: PasswordRecoveryController.java
- 요청 URL: http://localhost:8080/api/user/password-reset-code (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/user/password-reset-code

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: PasswordRecoveryController.java
- 요청 URL: http://localhost:8080/api/user/password-reset-code (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<void>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": null,
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/auth/password-reset

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: PasswordRecoveryController.java
- 요청 URL: http://localhost:8080/api/auth/password-reset (로컬 예시)
- 헤더: Authorization 없음, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

오류 처리: 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/auth/password-reset/temporary

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: PasswordRecoveryController.java
- 요청 URL: http://localhost:8080/api/auth/password-reset/temporary (로컬 예시)
- 헤더: Authorization 없음, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

오류 처리: 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/projects/{projectId}/actuals

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ProjectReportController.java
- 요청 URL: http://localhost:8080/api/work/projects/{projectId}/actuals (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | projectId | String | 예 | 없음 |
| query | from | String | 예 | 없음 |
| query | to | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/work/projects/{projectId}/actuals

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ProjectReportController.java
- 요청 URL: http://localhost:8080/api/work/projects/{projectId}/actuals (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | projectId | String | 예 | 없음 |
| body | body | Map<String, Object> | 아니오 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/work/projects/{projectId}/actuals/{actualId}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ProjectReportController.java
- 요청 URL: http://localhost:8080/api/work/projects/{projectId}/actuals/{actualId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | projectId | String | 예 | 없음 |
| path | actualId | String | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/projects/{projectId}/report-draft

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ProjectReportController.java
- 요청 URL: http://localhost:8080/api/work/projects/{projectId}/report-draft (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | projectId | String | 예 | 없음 |
| query | from | String | 예 | 없음 |
| query | to | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/reports/time-blocks

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ReportController.java
- 요청 URL: http://localhost:8080/api/reports/time-blocks (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | date | String | 예 | 없음 |
| query | categoryName | String | 아니오 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/reports/draft

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ReportController.java
- 요청 URL: http://localhost:8080/api/reports/draft (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/reports/{reportKey}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ReportController.java
- 요청 URL: http://localhost:8080/api/reports/{reportKey} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | reportKey | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/reports/{reportKey}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ReportController.java
- 요청 URL: http://localhost:8080/api/reports/{reportKey} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | reportKey | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/reports/{reportKey}/sub-reports

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ReportController.java
- 요청 URL: http://localhost:8080/api/reports/{reportKey}/sub-reports (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | reportKey | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/settings

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: SettingsController.java
- 요청 URL: http://localhost:8080/api/settings (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/settings

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: SettingsController.java
- 요청 URL: http://localhost:8080/api/settings (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/settings/{section}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: SettingsController.java
- 요청 URL: http://localhost:8080/api/settings/{section} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | section | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/settings/{section}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: SettingsController.java
- 요청 URL: http://localhost:8080/api/settings/{section} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | section | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/share/people

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ShareController.java
- 요청 URL: http://localhost:8080/api/share/people (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | email | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/share/groups/{id}/share-level

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ShareController.java
- 요청 URL: http://localhost:8080/api/share/groups/{id}/share-level (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/share/groups/{id}/schedules

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ShareController.java
- 요청 URL: http://localhost:8080/api/share/groups/{id}/schedules (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | from | String | 예 | 없음 |
| query | to | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/share/groups/{id}/preview

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ShareController.java
- 요청 URL: http://localhost:8080/api/share/groups/{id}/preview (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | viewerId | String | 예 | 없음 |
| query | from | String | 예 | 없음 |
| query | to | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/share/friends

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ShareController.java
- 요청 URL: http://localhost:8080/api/share/friends (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/share/friends/invite

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ShareController.java
- 요청 URL: http://localhost:8080/api/share/friends/invite (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/share/friends/{id}/accept

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ShareController.java
- 요청 URL: http://localhost:8080/api/share/friends/{id}/accept (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/share/friends/{id}/reject

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ShareController.java
- 요청 URL: http://localhost:8080/api/share/friends/{id}/reject (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/share/friends/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ShareController.java
- 요청 URL: http://localhost:8080/api/share/friends/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/share/blocks

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ShareController.java
- 요청 URL: http://localhost:8080/api/share/blocks (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/share/blocks/{userId}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ShareController.java
- 요청 URL: http://localhost:8080/api/share/blocks/{userId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | userId | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/share/blocks/{userId}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ShareController.java
- 요청 URL: http://localhost:8080/api/share/blocks/{userId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | userId | String | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/share/groups

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ShareController.java
- 요청 URL: http://localhost:8080/api/share/groups (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/share/groups

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ShareController.java
- 요청 URL: http://localhost:8080/api/share/groups (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/share/groups/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ShareController.java
- 요청 URL: http://localhost:8080/api/share/groups/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/share/groups/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ShareController.java
- 요청 URL: http://localhost:8080/api/share/groups/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/share/groups/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ShareController.java
- 요청 URL: http://localhost:8080/api/share/groups/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/share/groups/{id}/members

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ShareController.java
- 요청 URL: http://localhost:8080/api/share/groups/{id}/members (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | status | String | 아니오 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/share/groups/{id}/members

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ShareController.java
- 요청 URL: http://localhost:8080/api/share/groups/{id}/members (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/share/groups/{id}/members/{memberId}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ShareController.java
- 요청 URL: http://localhost:8080/api/share/groups/{id}/members/{memberId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | memberId | String | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/share/groups/{id}/join

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ShareController.java
- 요청 URL: http://localhost:8080/api/share/groups/{id}/join (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/share/groups/{id}/team-results

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: TeamResultController.java
- 요청 URL: http://localhost:8080/api/share/groups/{id}/team-results (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/share/groups/{id}/team-results

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: TeamResultController.java
- 요청 URL: http://localhost:8080/api/share/groups/{id}/team-results (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/share/groups/{id}/team-results/{resultId}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: TeamResultController.java
- 요청 URL: http://localhost:8080/api/share/groups/{id}/team-results/{resultId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | resultId | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/share/groups/{id}/team-results/{resultId}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: TeamResultController.java
- 요청 URL: http://localhost:8080/api/share/groups/{id}/team-results/{resultId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | resultId | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/share/groups/{id}/team-results/{resultId}/approval

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: TeamResultController.java
- 요청 URL: http://localhost:8080/api/share/groups/{id}/team-results/{resultId}/approval (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | resultId | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/share/groups/{id}/team-results/{resultId}/approval

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: TeamResultController.java
- 요청 URL: http://localhost:8080/api/share/groups/{id}/team-results/{resultId}/approval (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | resultId | String | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/share/groups/{id}/team-results/{resultId}/copy

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: TeamResultController.java
- 요청 URL: http://localhost:8080/api/share/groups/{id}/team-results/{resultId}/copy (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | resultId | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/user/profile

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: UserProfileController.java
- 요청 URL: http://localhost:8080/api/user/profile (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/user/profile

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: UserProfileController.java
- 요청 URL: http://localhost:8080/api/user/profile (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PATCH /api/user/profile

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: UserProfileController.java
- 요청 URL: http://localhost:8080/api/user/profile (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/user/password

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: UserProfileController.java
- 요청 URL: http://localhost:8080/api/user/password (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<TokenPairResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "accessToken": "example-token-not-valid",
    "refreshToken": "example-token-not-valid"
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/user/withdrawal

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: UserProfileController.java
- 요청 URL: http://localhost:8080/api/user/withdrawal (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/user/withdrawal

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: UserProfileController.java
- 요청 URL: http://localhost:8080/api/user/withdrawal (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/user/withdrawal

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: UserProfileController.java
- 요청 URL: http://localhost:8080/api/user/withdrawal (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/user/data/export

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: UserProfileController.java
- 요청 URL: http://localhost:8080/api/user/data/export (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/user/sessions

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: UserProfileController.java
- 요청 URL: http://localhost:8080/api/user/sessions (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/user/sessions/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: UserProfileController.java
- 요청 URL: http://localhost:8080/api/user/sessions/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/user/sessions

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: UserProfileController.java
- 요청 URL: http://localhost:8080/api/user/sessions (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

요청 파라미터 없음.

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/user/2fa

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: UserTwoFactorController.java
- 요청 URL: http://localhost:8080/api/user/2fa (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/user/2fa/setup

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: UserTwoFactorController.java
- 요청 URL: http://localhost:8080/api/user/2fa/setup (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<TwoFactorSetup>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "key": "example",
    "otpauthUri": "example"
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/user/2fa/confirm

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: UserTwoFactorController.java
- 요청 URL: http://localhost:8080/api/user/2fa/confirm (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<TwoFactorResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "userId": "01J00000000000000000000001",
    "email": "demo@example.test",
    "nickname": "김지수",
    "role": "example",
    "accessToken": "example-token-not-valid",
    "refreshToken": "example-token-not-valid",
    "recoveryCodes": [
      "example"
    ],
    "failedBefore": 1,
    "recoveryLeft": 1
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/user/2fa/recovery-codes

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: UserTwoFactorController.java
- 요청 URL: http://localhost:8080/api/user/2fa/recovery-codes (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<TwoFactorResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "userId": "01J00000000000000000000001",
    "email": "demo@example.test",
    "nickname": "김지수",
    "role": "example",
    "accessToken": "example-token-not-valid",
    "refreshToken": "example-token-not-valid",
    "recoveryCodes": [
      "example"
    ],
    "failedBefore": 1,
    "recoveryLeft": 1
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/user/2fa/disable

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: UserTwoFactorController.java
- 요청 URL: http://localhost:8080/api/user/2fa/disable (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<TwoFactorResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "userId": "01J00000000000000000000001",
    "email": "demo@example.test",
    "nickname": "김지수",
    "role": "example",
    "accessToken": "example-token-not-valid",
    "refreshToken": "example-token-not-valid",
    "recoveryCodes": [
      "example"
    ],
    "failedBefore": 1,
    "recoveryLeft": 1
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/events

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: EventController.java
- 요청 URL: http://localhost:8080/api/events (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<List<EventResponse>>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | LocalDate | 아니오 | 없음 |
| query | to | LocalDate | 아니오 | 없음 |
| query | keyword | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "title": "설계 검토",
      "category": "example",
      "date": "2026-09-26",
      "startTime": "09:00:00",
      "endTime": "10:00:00",
      "location": "example",
      "visibility": "PRIVATE",
      "note": "example",
      "seriesId": 1,
      "recurring": false
    }
  ],
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/events

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: EventController.java
- 요청 URL: http://localhost:8080/api/events (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<EventResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | request | EventRequest | 예 | 없음 |

요청 본문 예시:

```json
{
  "title": "설계 검토",
  "category": "example",
  "date": "2026-09-26",
  "startTime": "09:00:00",
  "endTime": "10:00:00",
  "location": "example",
  "visibility": "PRIVATE",
  "note": "example"
}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "id": 1,
    "title": "설계 검토",
    "category": "example",
    "date": "2026-09-26",
    "startTime": "09:00:00",
    "endTime": "10:00:00",
    "location": "example",
    "visibility": "PRIVATE",
    "note": "example",
    "seriesId": 1,
    "recurring": false
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/events/{eventId}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: EventController.java
- 요청 URL: http://localhost:8080/api/events/{eventId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<EventResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | eventId | Long | 예 | 없음 |
| body | request | EventRequest | 예 | 없음 |

요청 본문 예시:

```json
{
  "title": "설계 검토",
  "category": "example",
  "date": "2026-09-26",
  "startTime": "09:00:00",
  "endTime": "10:00:00",
  "location": "example",
  "visibility": "PRIVATE",
  "note": "example"
}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "id": 1,
    "title": "설계 검토",
    "category": "example",
    "date": "2026-09-26",
    "startTime": "09:00:00",
    "endTime": "10:00:00",
    "location": "example",
    "visibility": "PRIVATE",
    "note": "example",
    "seriesId": 1,
    "recurring": false
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/events/{eventId}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: EventController.java
- 요청 URL: http://localhost:8080/api/events/{eventId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<Void>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | eventId | Long | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": null,
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/events/recurring

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: EventController.java
- 요청 URL: http://localhost:8080/api/events/recurring (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<List<EventResponse>>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | request | RecurringEventRequest | 예 | 없음 |

요청 본문 예시:

```json
{
  "title": "설계 검토",
  "category": "example",
  "startDate": "2026-09-26",
  "until": "2026-09-26",
  "freq": "DAILY",
  "startTime": "09:00:00",
  "endTime": "10:00:00",
  "location": "example",
  "visibility": "PRIVATE",
  "note": "example"
}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "title": "설계 검토",
      "category": "example",
      "date": "2026-09-26",
      "startTime": "09:00:00",
      "endTime": "10:00:00",
      "location": "example",
      "visibility": "PRIVATE",
      "note": "example",
      "seriesId": 1,
      "recurring": false
    }
  ],
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/events/{eventId}/following

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: EventController.java
- 요청 URL: http://localhost:8080/api/events/{eventId}/following (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<List<EventResponse>>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | eventId | Long | 예 | 없음 |
| body | request | EventRequest | 예 | 없음 |

요청 본문 예시:

```json
{
  "title": "설계 검토",
  "category": "example",
  "date": "2026-09-26",
  "startTime": "09:00:00",
  "endTime": "10:00:00",
  "location": "example",
  "visibility": "PRIVATE",
  "note": "example"
}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "title": "설계 검토",
      "category": "example",
      "date": "2026-09-26",
      "startTime": "09:00:00",
      "endTime": "10:00:00",
      "location": "example",
      "visibility": "PRIVATE",
      "note": "example",
      "seriesId": 1,
      "recurring": false
    }
  ],
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/events/{eventId}/following

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: EventController.java
- 요청 URL: http://localhost:8080/api/events/{eventId}/following (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<Void>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | eventId | Long | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": null,
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/focus/room

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: FocusRoomController.java
- 요청 URL: http://localhost:8080/api/focus/room (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<Map<String,String>>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": {},
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/focus/rooms/{roomId}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: FocusRoomController.java
- 요청 URL: http://localhost:8080/api/focus/rooms/{roomId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<FocusRoomService.FocusRoom>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | roomId | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/focus/rooms/{roomId}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: FocusRoomController.java
- 요청 URL: http://localhost:8080/api/focus/rooms/{roomId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<FocusRoomService.FocusRoom>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | roomId | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/focus/rooms/{roomId}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: FocusRoomController.java
- 요청 URL: http://localhost:8080/api/focus/rooms/{roomId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | roomId | String | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/integrations/capabilities

- 상태: **외부 제공자 경계 · 연동 대기**
- 소스: IntegrationController.java
- 요청 URL: http://localhost:8080/api/integrations/capabilities (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/insight/generate

- 상태: **외부 제공자 경계 · 연동 대기**
- 소스: IntegrationController.java
- 요청 URL: http://localhost:8080/api/insight/generate (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/memos/stt

- 상태: **외부 제공자 경계 · 연동 대기**
- 소스: IntegrationController.java
- 요청 URL: http://localhost:8080/api/memos/stt (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: multipart/form-data; boundary=...
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| multipart | file | MultipartFile | 예 | 없음 |

외부 제공자가 연결되지 않아 파일을 처리하지 않고 503을 돌려줍니다.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/sync/status

- 상태: **외부 제공자 경계 · 연동 대기**
- 소스: IntegrationController.java
- 요청 URL: http://localhost:8080/api/sync/status (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/sync/{provider}/run

- 상태: **외부 제공자 경계 · 연동 대기**
- 소스: IntegrationController.java
- 요청 URL: http://localhost:8080/api/sync/{provider}/run (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | provider | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/billing/checkout

- 상태: **외부 제공자 경계 · 연동 대기**
- 소스: IntegrationController.java
- 요청 URL: http://localhost:8080/api/billing/checkout (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/billing/cancel

- 상태: **외부 제공자 경계 · 연동 대기**
- 소스: IntegrationController.java
- 요청 URL: http://localhost:8080/api/billing/cancel (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/admin/billing/{id}/refund

- 상태: **외부 제공자 경계 · 연동 대기**
- 소스: IntegrationController.java
- 요청 URL: http://localhost:8080/api/admin/billing/{id}/refund (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/admin/billing/{id}/retry

- 상태: **외부 제공자 경계 · 연동 대기**
- 소스: IntegrationController.java
- 요청 URL: http://localhost:8080/api/admin/billing/{id}/retry (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/user/social-accounts

- 상태: **외부 제공자 경계 · 연동 대기**
- 소스: IntegrationController.java
- 요청 URL: http://localhost:8080/api/user/social-accounts (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/user/social-accounts/{provider}/connect

- 상태: **외부 제공자 경계 · 연동 대기**
- 소스: IntegrationController.java
- 요청 URL: http://localhost:8080/api/user/social-accounts/{provider}/connect (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | provider | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/settings/notifications/kakao/verify

- 상태: **외부 제공자 경계 · 연동 대기**
- 소스: IntegrationController.java
- 요청 URL: http://localhost:8080/api/settings/notifications/kakao/verify (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/cofocus/rooms

- 상태: **외부 제공자 경계 · 연동 대기**
- 소스: IntegrationController.java
- 요청 URL: http://localhost:8080/api/cofocus/rooms (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/mentor/rules/agreement

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: MentorContentController.java
- 요청 URL: http://localhost:8080/api/mentor/rules/agreement (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

요청 파라미터 없음.

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/mentor/posts

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: MentorContentController.java
- 요청 URL: http://localhost:8080/api/mentor/posts (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | kind | String | 아니오 | 없음 |
| query | topic | String | 아니오 | 없음 |
| query | jobGroup | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | sort | String | 아니오 | latest |
| query | page | int | 아니오 | 0 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/mentor/posts/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: MentorContentController.java
- 요청 URL: http://localhost:8080/api/mentor/posts/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/mentor/posts

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: MentorContentController.java
- 요청 URL: http://localhost:8080/api/mentor/posts (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String, Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/mentor/posts/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: MentorContentController.java
- 요청 URL: http://localhost:8080/api/mentor/posts/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String, Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/mentor/posts/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: MentorContentController.java
- 요청 URL: http://localhost:8080/api/mentor/posts/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/mentor/posts/{id}/replies

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: MentorContentController.java
- 요청 URL: http://localhost:8080/api/mentor/posts/{id}/replies (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String, Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/mentor/replies/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: MentorContentController.java
- 요청 URL: http://localhost:8080/api/mentor/replies/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String, Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/mentor/replies/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: MentorContentController.java
- 요청 URL: http://localhost:8080/api/mentor/replies/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/mentor/posts/{id}/accepted

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: MentorContentController.java
- 요청 URL: http://localhost:8080/api/mentor/posts/{id}/accepted (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String, Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/mentor/helpful/{kind}/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: MentorContentController.java
- 요청 URL: http://localhost:8080/api/mentor/helpful/{kind}/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | kind | String | 예 | 없음 |
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/mentor/helpful/{kind}/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: MentorContentController.java
- 요청 URL: http://localhost:8080/api/mentor/helpful/{kind}/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | kind | String | 예 | 없음 |
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/mentor/questions/similar

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: MentorContentController.java
- 요청 URL: http://localhost:8080/api/mentor/questions/similar (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | title | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/mentor/me

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: MentorController.java
- 요청 URL: http://localhost:8080/api/mentor/me (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/mentor/applications

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: MentorController.java
- 요청 URL: http://localhost:8080/api/mentor/applications (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: multipart/form-data; boundary=...
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| multipart | files | List<MultipartFile> | 아니오 | 없음 |
| query | company | String | 아니오 | 없음 |
| query | jobGroup | String | 아니오 | 없음 |
| query | yearsBand | String | 아니오 | 없음 |
| query | consent | boolean | 아니오 | false |

파일의 크기·형식 조건은 [연동 명세](../api/frontend-backend-2026-10-10/specification.md)와 서비스 소스를 봅니다.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/mentor/applications/pending

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: MentorController.java
- 요청 URL: http://localhost:8080/api/mentor/applications/pending (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

요청 파라미터 없음.

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/mentor/profile

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: MentorController.java
- 요청 URL: http://localhost:8080/api/mentor/profile (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/mentor/profile

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: MentorController.java
- 요청 URL: http://localhost:8080/api/mentor/profile (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String, Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/mentor/users/{userId}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: MentorController.java
- 요청 URL: http://localhost:8080/api/mentor/users/{userId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | userId | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/mentor/reports

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: MentorReportController.java
- 요청 URL: http://localhost:8080/api/mentor/reports (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String, Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/admin/mentor/reports

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: MentorReportController.java
- 요청 URL: http://localhost:8080/api/admin/mentor/reports (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/admin/mentor/reports/{id}/author

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: MentorReportController.java
- 요청 URL: http://localhost:8080/api/admin/mentor/reports/{id}/author (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/admin/mentor/reports/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: MentorReportController.java
- 요청 URL: http://localhost:8080/api/admin/mentor/reports/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String, Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/admin/mentor/applications

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: MentorReviewController.java
- 요청 URL: http://localhost:8080/api/admin/mentor/applications (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/admin/mentor/applications/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: MentorReviewController.java
- 요청 URL: http://localhost:8080/api/admin/mentor/applications/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String, Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/admin/mentor/applications/{id}/evidence/{fileId}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: MentorReviewController.java
- 요청 URL: http://localhost:8080/api/admin/mentor/applications/{id}/evidence/{fileId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<void>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | fileId | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": null,
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/admin/mentor/mentors

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: MentorReviewController.java
- 요청 URL: http://localhost:8080/api/admin/mentor/mentors (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/admin/mentor/mentors/{userId}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: MentorReviewController.java
- 요청 URL: http://localhost:8080/api/admin/mentor/mentors/{userId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | userId | String | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/admin/home

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminHomeController.java
- 요청 URL: http://localhost:8080/api/admin/home (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/admin/posts/community

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminPostController.java
- 요청 URL: http://localhost:8080/api/admin/posts/community (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/admin/posts/community/{communityId}/{postId}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminPostController.java
- 요청 URL: http://localhost:8080/api/admin/posts/community/{communityId}/{postId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | communityId | String | 예 | 없음 |
| path | postId | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/admin/posts/mentor

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminPostController.java
- 요청 URL: http://localhost:8080/api/admin/posts/mentor (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/admin/posts/mentor/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AdminPostController.java
- 요청 URL: http://localhost:8080/api/admin/posts/mentor/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/user/data/backup

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: BackupController.java
- 요청 URL: http://localhost:8080/api/user/data/backup (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<void>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": null,
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/user/data/backup/status

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: BackupController.java
- 요청 URL: http://localhost:8080/api/user/data/backup/status (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/user/data/backup/preview

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: BackupController.java
- 요청 URL: http://localhost:8080/api/user/data/backup/preview (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: multipart/form-data; boundary=...
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| multipart | file | MultipartFile | 예 | 없음 |

파일의 크기·형식 조건은 [연동 명세](../api/frontend-backend-2026-10-10/specification.md)와 서비스 소스를 봅니다.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/user/data/backup/{jobId}/restore

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: BackupController.java
- 요청 URL: http://localhost:8080/api/user/data/backup/{jobId}/restore (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: multipart/form-data; boundary=...
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | jobId | String | 예 | 없음 |
| multipart | file | MultipartFile | 예 | 없음 |

파일의 크기·형식 조건은 [연동 명세](../api/frontend-backend-2026-10-10/specification.md)와 서비스 소스를 봅니다.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/communities/{id}/posts/{postId}/report

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ModerationController.java
- 요청 URL: http://localhost:8080/api/communities/{id}/posts/{postId}/report (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | postId | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/communities/{id}/posts/{postId}/comments/{commentId}/report

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ModerationController.java
- 요청 URL: http://localhost:8080/api/communities/{id}/posts/{postId}/comments/{commentId}/report (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | postId | String | 예 | 없음 |
| path | commentId | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/users/{userId}/report

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ModerationController.java
- 요청 URL: http://localhost:8080/api/users/{userId}/report (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | userId | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/admin/moderation

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ModerationController.java
- 요청 URL: http://localhost:8080/api/admin/moderation (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | state | String | 아니오 | pending |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/admin/moderation/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ModerationController.java
- 요청 URL: http://localhost:8080/api/admin/moderation/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/admin/sanctions

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: SanctionController.java
- 요청 URL: http://localhost:8080/api/admin/sanctions (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | state | String | 아니오 | active |
| query | userId | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/admin/sanctions

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: SanctionController.java
- 요청 URL: http://localhost:8080/api/admin/sanctions (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String, Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/admin/sanctions/{id}/lift

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: SanctionController.java
- 요청 URL: http://localhost:8080/api/admin/sanctions/{id}/lift (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String, Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/user/community-restriction

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: SanctionController.java
- 요청 URL: http://localhost:8080/api/user/community-restriction (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/support/tickets

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: SupportController.java
- 요청 URL: http://localhost:8080/api/support/tickets (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/support/tickets

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: SupportController.java
- 요청 URL: http://localhost:8080/api/support/tickets (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/support/tickets/{id}/screenshots

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: SupportController.java
- 요청 URL: http://localhost:8080/api/support/tickets/{id}/screenshots (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/notices

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: SupportController.java
- 요청 URL: http://localhost:8080/api/notices (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/content

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: SupportController.java
- 요청 URL: http://localhost:8080/api/content (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/planner/items

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: PlannerController.java
- 요청 URL: http://localhost:8080/api/planner/items (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<List<PlannerItem>>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | date | LocalDate | 아니오 | 없음 |
| query | type | PlannerItem.ItemType | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | status | PlannerItem.ItemStatus | 아니오 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "type": "EVENT",
      "title": "설계 검토",
      "category": "example",
      "date": "2026-09-26",
      "startTime": "09:00:00",
      "endTime": "10:00:00",
      "status": "TODO",
      "dday": false,
      "note": "example",
      "version": 1
    }
  ],
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/planner/items

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: PlannerController.java
- 요청 URL: http://localhost:8080/api/planner/items (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<PlannerItem>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | item | PlannerItem | 예 | 없음 |

요청 본문 예시:

```json
{
  "id": 1,
  "type": "EVENT",
  "title": "설계 검토",
  "category": "example",
  "date": "2026-09-26",
  "startTime": "09:00:00",
  "endTime": "10:00:00",
  "status": "TODO",
  "dday": false,
  "note": "example",
  "version": 1
}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "id": 1,
    "type": "EVENT",
    "title": "설계 검토",
    "category": "example",
    "date": "2026-09-26",
    "startTime": "09:00:00",
    "endTime": "10:00:00",
    "status": "TODO",
    "dday": false,
    "note": "example",
    "version": 1
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/planner/items/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: PlannerController.java
- 요청 URL: http://localhost:8080/api/planner/items/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<PlannerItem>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | long | 예 | 없음 |
| body | item | PlannerItem | 예 | 없음 |

요청 본문 예시:

```json
{
  "id": 1,
  "type": "EVENT",
  "title": "설계 검토",
  "category": "example",
  "date": "2026-09-26",
  "startTime": "09:00:00",
  "endTime": "10:00:00",
  "status": "TODO",
  "dday": false,
  "note": "example",
  "version": 1
}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "id": 1,
    "type": "EVENT",
    "title": "설계 검토",
    "category": "example",
    "date": "2026-09-26",
    "startTime": "09:00:00",
    "endTime": "10:00:00",
    "status": "TODO",
    "dday": false,
    "note": "example",
    "version": 1
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PATCH /api/planner/items/{id}/status

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: PlannerController.java
- 요청 URL: http://localhost:8080/api/planner/items/{id}/status (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<PlannerItem>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | long | 예 | 없음 |
| query | status | PlannerItem.ItemStatus | 예 | 없음 |
| query | version | Long | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "id": 1,
    "type": "EVENT",
    "title": "설계 검토",
    "category": "example",
    "date": "2026-09-26",
    "startTime": "09:00:00",
    "endTime": "10:00:00",
    "status": "TODO",
    "dday": false,
    "note": "example",
    "version": 1
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/planner/items/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: PlannerController.java
- 요청 URL: http://localhost:8080/api/planner/items/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | long | 예 | 없음 |
| query | version | Long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/planner/daily

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: PlannerViewController.java
- 요청 URL: http://localhost:8080/api/planner/daily (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<PlannerViewResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | date | LocalDate | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "events": [
      {
        "id": 1,
        "title": "설계 검토",
        "category": "example",
        "date": "2026-09-26",
        "startTime": "09:00:00",
        "endTime": "10:00:00",
        "location": "example",
        "visibility": "PRIVATE",
        "note": "example",
        "seriesId": 1,
        "recurring": false
      }
    ],
    "tasks": [
      {
        "id": "01J00000000000000000000001",
        "title": "설계 검토",
        "note": "example",
        "status": "TODO",
        "priority": "LOW",
        "energyLevel": "LOW",
        "durationMin": 30,
        "due": "2026-09-26",
        "dueTime": "example",
        "categoryId": "01J00000000000000000000001",
        "categoryName": "example",
        "categoryColor": "#2f5d46",
        "categoryIcon": "example",
        "version": 1
      }
    ],
    "routines": [
      {
        "id": "01J00000000000000000000001",
        "name": "설계 검토",
        "atTime": "09:00",
        "days": "mon,tue,wed,thu,fri",
        "icon": "example",
        "categoryId": "01J00000000000000000000001",
        "categoryName": "example",
        "categoryColor": "#2f5d46",
        "categoryIcon": "example",
        "onoff": true,
        "notifyEnabled": true,
        "notifyMinutesBefore": 1
      }
    ]
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/planner/weekly

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: PlannerViewController.java
- 요청 URL: http://localhost:8080/api/planner/weekly (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<PlannerViewResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | start | LocalDate | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "events": [
      {
        "id": 1,
        "title": "설계 검토",
        "category": "example",
        "date": "2026-09-26",
        "startTime": "09:00:00",
        "endTime": "10:00:00",
        "location": "example",
        "visibility": "PRIVATE",
        "note": "example",
        "seriesId": 1,
        "recurring": false
      }
    ],
    "tasks": [
      {
        "id": "01J00000000000000000000001",
        "title": "설계 검토",
        "note": "example",
        "status": "TODO",
        "priority": "LOW",
        "energyLevel": "LOW",
        "durationMin": 30,
        "due": "2026-09-26",
        "dueTime": "example",
        "categoryId": "01J00000000000000000000001",
        "categoryName": "example",
        "categoryColor": "#2f5d46",
        "categoryIcon": "example",
        "version": 1
      }
    ],
    "routines": [
      {
        "id": "01J00000000000000000000001",
        "name": "설계 검토",
        "atTime": "09:00",
        "days": "mon,tue,wed,thu,fri",
        "icon": "example",
        "categoryId": "01J00000000000000000000001",
        "categoryName": "example",
        "categoryColor": "#2f5d46",
        "categoryIcon": "example",
        "onoff": true,
        "notifyEnabled": true,
        "notifyMinutesBefore": 1
      }
    ]
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/planner/monthly

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: PlannerViewController.java
- 요청 URL: http://localhost:8080/api/planner/monthly (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<PlannerViewResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | year | int | 예 | 없음 |
| query | month | int | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "events": [
      {
        "id": 1,
        "title": "설계 검토",
        "category": "example",
        "date": "2026-09-26",
        "startTime": "09:00:00",
        "endTime": "10:00:00",
        "location": "example",
        "visibility": "PRIVATE",
        "note": "example",
        "seriesId": 1,
        "recurring": false
      }
    ],
    "tasks": [
      {
        "id": "01J00000000000000000000001",
        "title": "설계 검토",
        "note": "example",
        "status": "TODO",
        "priority": "LOW",
        "energyLevel": "LOW",
        "durationMin": 30,
        "due": "2026-09-26",
        "dueTime": "example",
        "categoryId": "01J00000000000000000000001",
        "categoryName": "example",
        "categoryColor": "#2f5d46",
        "categoryIcon": "example",
        "version": 1
      }
    ],
    "routines": [
      {
        "id": "01J00000000000000000000001",
        "name": "설계 검토",
        "atTime": "09:00",
        "days": "mon,tue,wed,thu,fri",
        "icon": "example",
        "categoryId": "01J00000000000000000000001",
        "categoryName": "example",
        "categoryColor": "#2f5d46",
        "categoryIcon": "example",
        "onoff": true,
        "notifyEnabled": true,
        "notifyMinutesBefore": 1
      }
    ]
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/planner/yearly

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: PlannerViewController.java
- 요청 URL: http://localhost:8080/api/planner/yearly (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<PlannerViewResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | year | int | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "events": [
      {
        "id": 1,
        "title": "설계 검토",
        "category": "example",
        "date": "2026-09-26",
        "startTime": "09:00:00",
        "endTime": "10:00:00",
        "location": "example",
        "visibility": "PRIVATE",
        "note": "example",
        "seriesId": 1,
        "recurring": false
      }
    ],
    "tasks": [
      {
        "id": "01J00000000000000000000001",
        "title": "설계 검토",
        "note": "example",
        "status": "TODO",
        "priority": "LOW",
        "energyLevel": "LOW",
        "durationMin": 30,
        "due": "2026-09-26",
        "dueTime": "example",
        "categoryId": "01J00000000000000000000001",
        "categoryName": "example",
        "categoryColor": "#2f5d46",
        "categoryIcon": "example",
        "version": 1
      }
    ],
    "routines": [
      {
        "id": "01J00000000000000000000001",
        "name": "설계 검토",
        "atTime": "09:00",
        "days": "mon,tue,wed,thu,fri",
        "icon": "example",
        "categoryId": "01J00000000000000000000001",
        "categoryName": "example",
        "categoryColor": "#2f5d46",
        "categoryIcon": "example",
        "onoff": true,
        "notifyEnabled": true,
        "notifyMinutesBefore": 1
      }
    ]
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/planner/upcoming

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: PlannerViewController.java
- 요청 URL: http://localhost:8080/api/planner/upcoming (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<List<EventResponse>>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | days | int | 아니오 | 7 |

성공 응답 예시:

```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "title": "설계 검토",
      "category": "example",
      "date": "2026-09-26",
      "startTime": "09:00:00",
      "endTime": "10:00:00",
      "location": "example",
      "visibility": "PRIVATE",
      "note": "example",
      "seriesId": 1,
      "recurring": false
    }
  ],
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/planner/reschedule/preview

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RescheduleController.java
- 요청 URL: http://localhost:8080/api/planner/reschedule/preview (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String, Object> | 아니오 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/planner/reschedule/apply

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RescheduleController.java
- 요청 URL: http://localhost:8080/api/planner/reschedule/apply (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String, Object> | 아니오 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/planner/preferences

- 상태: **구현 완료 · 단위/HTTP 계약 검증**
- 소스: PlannerPreferenceController.java
- 요청 URL: http://localhost:8080/api/planner/preferences (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<PlannerPreferenceResponse>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "defaultView": "DAILY",
    "version": 1
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/planner/preferences

- 상태: **구현 완료 · 단위/HTTP 계약 검증**
- 소스: PlannerPreferenceController.java
- 요청 URL: http://localhost:8080/api/planner/preferences (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<PlannerPreferenceResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | request | PlannerPreferenceRequest | 예 | 없음 |

요청 본문 예시:

```json
{
  "defaultView": "DAILY",
  "version": 1
}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "defaultView": "DAILY",
    "version": 1
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/planner/recordings

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ActualRecordingController.java
- 요청 URL: http://localhost:8080/api/planner/recordings (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/planner/recordings/current

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ActualRecordingController.java
- 요청 URL: http://localhost:8080/api/planner/recordings/current (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/planner/recordings/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ActualRecordingController.java
- 요청 URL: http://localhost:8080/api/planner/recordings/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/planner/recordings/start

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ActualRecordingController.java
- 요청 URL: http://localhost:8080/api/planner/recordings/start (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/planner/recordings/{id}/finish

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ActualRecordingController.java
- 요청 URL: http://localhost:8080/api/planner/recordings/{id}/finish (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/planner/recordings/{id}/pause

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ActualRecordingController.java
- 요청 URL: http://localhost:8080/api/planner/recordings/{id}/pause (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/planner/recordings/{id}/resume

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ActualRecordingController.java
- 요청 URL: http://localhost:8080/api/planner/recordings/{id}/resume (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/planner/recordings/{id}/reopen

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ActualRecordingController.java
- 요청 URL: http://localhost:8080/api/planner/recordings/{id}/reopen (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/planner/recordings/{id}/cancel

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ActualRecordingController.java
- 요청 URL: http://localhost:8080/api/planner/recordings/{id}/cancel (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/attachments

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AttachmentController.java
- 요청 URL: http://localhost:8080/api/attachments (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | groupId | String | 아니오 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/attachments

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AttachmentController.java
- 요청 URL: http://localhost:8080/api/attachments (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: multipart/form-data; boundary=...
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| multipart | file | MultipartFile | 예 | 없음 |
| query | retentionDays | int | 아니오 | 30 |
| query | groupId | String | 아니오 | 없음 |
| query | domain | String | 아니오 | memo |

파일의 크기·형식 조건은 [연동 명세](../api/frontend-backend-2026-10-10/specification.md)와 서비스 소스를 봅니다.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/attachments/{id}/download

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AttachmentController.java
- 요청 URL: http://localhost:8080/api/attachments/{id}/download (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<void>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": null,
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/attachments/{id}/retention

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AttachmentController.java
- 요청 URL: http://localhost:8080/api/attachments/{id}/retention (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/attachments/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AttachmentController.java
- 요청 URL: http://localhost:8080/api/attachments/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/attachments/purge-expired

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: AttachmentController.java
- 요청 URL: http://localhost:8080/api/attachments/purge-expired (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/contacts

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ContactsController.java
- 요청 URL: http://localhost:8080/api/contacts (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/contacts/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ContactsController.java
- 요청 URL: http://localhost:8080/api/contacts/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/contacts

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ContactsController.java
- 요청 URL: http://localhost:8080/api/contacts (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/contacts/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ContactsController.java
- 요청 URL: http://localhost:8080/api/contacts/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/contacts/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ContactsController.java
- 요청 URL: http://localhost:8080/api/contacts/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/planner/reviews

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordActionsController.java
- 요청 URL: http://localhost:8080/api/planner/reviews (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/planner/reviews/{date}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordActionsController.java
- 요청 URL: http://localhost:8080/api/planner/reviews/{date} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | date | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/planner/reviews/{date}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordActionsController.java
- 요청 URL: http://localhost:8080/api/planner/reviews/{date} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | date | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/planner/reviews/{date}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordActionsController.java
- 요청 URL: http://localhost:8080/api/planner/reviews/{date} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | date | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/money/summary

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordActionsController.java
- 요청 URL: http://localhost:8080/api/money/summary (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/notifications

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordActionsController.java
- 요청 URL: http://localhost:8080/api/notifications (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |
| query | q | String | 아니오 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/notifications/{id}/read

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordActionsController.java
- 요청 URL: http://localhost:8080/api/notifications/{id}/read (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/notifications/read-all

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordActionsController.java
- 요청 URL: http://localhost:8080/api/notifications/read-all (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/notifications/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordActionsController.java
- 요청 URL: http://localhost:8080/api/notifications/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/memos/{id}/convert-to-task

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordActionsController.java
- 요청 URL: http://localhost:8080/api/memos/{id}/convert-to-task (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/events/templates/{id}/apply

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordActionsController.java
- 요청 URL: http://localhost:8080/api/events/templates/{id}/apply (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/planner/templates/{id}/apply

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordActionsController.java
- 요청 URL: http://localhost:8080/api/planner/templates/{id}/apply (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/planner/canvas

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordActionsController.java
- 요청 URL: http://localhost:8080/api/planner/canvas (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/planner/canvas

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordActionsController.java
- 요청 URL: http://localhost:8080/api/planner/canvas (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/wbs

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordActionsController.java
- 요청 URL: http://localhost:8080/api/work/wbs (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/wiki/{id}/history

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordActionsController.java
- 요청 URL: http://localhost:8080/api/work/wiki/{id}/history (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/cover-letter

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordActionsController.java
- 요청 URL: http://localhost:8080/api/work/cover-letter (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/work/cover-letter

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordActionsController.java
- 요청 URL: http://localhost:8080/api/work/cover-letter (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/resume

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordActionsController.java
- 요청 URL: http://localhost:8080/api/work/resume (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/work/resume

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordActionsController.java
- 요청 URL: http://localhost:8080/api/work/resume (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/record-links

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordLinkController.java
- 요청 URL: http://localhost:8080/api/record-links (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | kind | String | 예 | 없음 |
| query | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/tasks/{taskId}/schedules

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordLinkController.java
- 요청 URL: http://localhost:8080/api/tasks/{taskId}/schedules (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | taskId | String | 예 | 없음 |
| header | key | String | 아니오 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/diaries

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/diaries (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/diaries/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/diaries/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/diaries

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/diaries (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/diaries/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/diaries/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/diaries/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/diaries/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/memos

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/memos (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/memos/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/memos/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/memos

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/memos (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/memos/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/memos/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| header | Idempotency-Key | String | 아니오 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/memos/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/memos/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/ddays

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/ddays (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/ddays/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/ddays/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/ddays

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/ddays (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/ddays/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/ddays/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/ddays/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/ddays/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/money/entries

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/money/entries (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/money/entries/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/money/entries/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/money/entries

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/money/entries (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/money/entries/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/money/entries/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/money/entries/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/money/entries/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/focus/sessions

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/focus/sessions (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/focus/sessions/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/focus/sessions/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/focus/sessions

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/focus/sessions (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/focus/sessions/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/focus/sessions/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/focus/sessions/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/focus/sessions/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/events/templates

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/events/templates (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/events/templates/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/events/templates/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/events/templates

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/events/templates (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/events/templates/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/events/templates/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/events/templates/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/events/templates/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/planner/templates

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/planner/templates (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/planner/templates/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/planner/templates/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/planner/templates

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/planner/templates (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/planner/templates/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/planner/templates/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/planner/templates/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RecordsController.java
- 요청 URL: http://localhost:8080/api/planner/templates/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/schedules

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ScheduleController.java
- 요청 URL: http://localhost:8080/api/schedules (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |
| query | q | String | 아니오 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/schedules/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ScheduleController.java
- 요청 URL: http://localhost:8080/api/schedules/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/schedules

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ScheduleController.java
- 요청 URL: http://localhost:8080/api/schedules (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/schedules/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ScheduleController.java
- 요청 URL: http://localhost:8080/api/schedules/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/schedules/{id}/split

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ScheduleController.java
- 요청 URL: http://localhost:8080/api/schedules/{id}/split (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| header | Idempotency-Key | String | 아니오 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/schedules/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ScheduleController.java
- 요청 URL: http://localhost:8080/api/schedules/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/routine-records

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ScheduleController.java
- 요청 URL: http://localhost:8080/api/routine-records (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |
| query | q | String | 아니오 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/routine-records/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ScheduleController.java
- 요청 URL: http://localhost:8080/api/routine-records/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/routine-records

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ScheduleController.java
- 요청 URL: http://localhost:8080/api/routine-records (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/routine-records/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ScheduleController.java
- 요청 URL: http://localhost:8080/api/routine-records/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/routine-records/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ScheduleController.java
- 요청 URL: http://localhost:8080/api/routine-records/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/schedules/occurrences

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ScheduleController.java
- 요청 URL: http://localhost:8080/api/schedules/occurrences (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 예 | 없음 |
| query | to | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/routine-records/{id}/history

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ScheduleController.java
- 요청 URL: http://localhost:8080/api/routine-records/{id}/history (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | from | String | 예 | 없음 |
| query | to | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/routine-records/{id}/history/{date}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: ScheduleController.java
- 요청 URL: http://localhost:8080/api/routine-records/{id}/history/{date} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | date | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/search

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: SearchController.java
- 요청 URL: http://localhost:8080/api/search (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | q | String | 아니오 | 없음 |
| query | tag | String | 아니오 | 없음 |
| query | types | List<String> | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/search/tags

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: SearchController.java
- 요청 URL: http://localhost:8080/api/search/tags (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/routines

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RoutineController.java
- 요청 URL: http://localhost:8080/api/routines (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<List<RoutineResponse>>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": [
    {
      "id": "01J00000000000000000000001",
      "name": "설계 검토",
      "atTime": "09:00",
      "days": "mon,tue,wed,thu,fri",
      "icon": "example",
      "categoryId": "01J00000000000000000000001",
      "categoryName": "example",
      "categoryColor": "#2f5d46",
      "categoryIcon": "example",
      "onoff": true,
      "notifyEnabled": true,
      "notifyMinutesBefore": 1
    }
  ],
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/routines/quick

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RoutineController.java
- 요청 URL: http://localhost:8080/api/routines/quick (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<RoutineResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | request | RoutineQuickCreateRequest | 예 | 없음 |

요청 본문 예시:

```json
{
  "name": "설계 검토",
  "atTime": "09:00"
}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "id": "01J00000000000000000000001",
    "name": "설계 검토",
    "atTime": "09:00",
    "days": "mon,tue,wed,thu,fri",
    "icon": "example",
    "categoryId": "01J00000000000000000000001",
    "categoryName": "example",
    "categoryColor": "#2f5d46",
    "categoryIcon": "example",
    "onoff": true,
    "notifyEnabled": true,
    "notifyMinutesBefore": 1
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/routines

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RoutineController.java
- 요청 URL: http://localhost:8080/api/routines (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<RoutineResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | request | RoutineRequest | 예 | 없음 |

요청 본문 예시:

```json
{
  "name": "설계 검토",
  "atTime": "09:00",
  "days": "mon,tue,wed,thu,fri",
  "icon": "example",
  "categoryId": "01J00000000000000000000001",
  "categoryName": "example",
  "categoryColor": "#2f5d46",
  "categoryIcon": "example",
  "onoff": true,
  "notifyEnabled": true,
  "notifyMinutesBefore": 1
}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "id": "01J00000000000000000000001",
    "name": "설계 검토",
    "atTime": "09:00",
    "days": "mon,tue,wed,thu,fri",
    "icon": "example",
    "categoryId": "01J00000000000000000000001",
    "categoryName": "example",
    "categoryColor": "#2f5d46",
    "categoryIcon": "example",
    "onoff": true,
    "notifyEnabled": true,
    "notifyMinutesBefore": 1
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/routines/{routineId}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RoutineController.java
- 요청 URL: http://localhost:8080/api/routines/{routineId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<RoutineResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | routineId | String | 예 | 없음 |
| body | request | RoutineRequest | 예 | 없음 |

요청 본문 예시:

```json
{
  "name": "설계 검토",
  "atTime": "09:00",
  "days": "mon,tue,wed,thu,fri",
  "icon": "example",
  "categoryId": "01J00000000000000000000001",
  "categoryName": "example",
  "categoryColor": "#2f5d46",
  "categoryIcon": "example",
  "onoff": true,
  "notifyEnabled": true,
  "notifyMinutesBefore": 1
}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "id": "01J00000000000000000000001",
    "name": "설계 검토",
    "atTime": "09:00",
    "days": "mon,tue,wed,thu,fri",
    "icon": "example",
    "categoryId": "01J00000000000000000000001",
    "categoryName": "example",
    "categoryColor": "#2f5d46",
    "categoryIcon": "example",
    "onoff": true,
    "notifyEnabled": true,
    "notifyMinutesBefore": 1
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/routines/{routineId}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RoutineController.java
- 요청 URL: http://localhost:8080/api/routines/{routineId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<Void>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | routineId | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": null,
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/routines/{routineId}/history

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RoutineController.java
- 요청 URL: http://localhost:8080/api/routines/{routineId}/history (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<RoutineHistoryGridResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | routineId | String | 예 | 없음 |
| query | days | int | 아니오 | 30 |

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "routineId": "01J00000000000000000000001",
    "entries": [
      {
        "date": "2026-09-26",
        "status": "example"
      }
    ],
    "doneCount": 1,
    "totalDays": 1,
    "completionRate": 50
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PATCH /api/routines/{routineId}/history/{date}/toggle

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RoutineController.java
- 요청 URL: http://localhost:8080/api/routines/{routineId}/history/{date}/toggle (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<RoutineLogEntryResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | routineId | String | 예 | 없음 |
| path | date | LocalDate | 예 | 없음 |
| body | request | ToggleRoutineLogRequest | 아니오 | 없음 |

요청 본문 예시:

```json
{
  "status": "example"
}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "date": "2026-09-26",
    "status": "example"
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/routines/{routineId}/history/{date}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: RoutineController.java
- 요청 URL: http://localhost:8080/api/routines/{routineId}/history/{date} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<Void>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | routineId | String | 예 | 없음 |
| path | date | LocalDate | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": null,
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/communities

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CommunityController.java
- 요청 URL: http://localhost:8080/api/communities (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | q | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/communities

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CommunityController.java
- 요청 URL: http://localhost:8080/api/communities (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/communities/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CommunityController.java
- 요청 URL: http://localhost:8080/api/communities/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/communities/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CommunityController.java
- 요청 URL: http://localhost:8080/api/communities/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/communities/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CommunityController.java
- 요청 URL: http://localhost:8080/api/communities/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/communities/{id}/join

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CommunityController.java
- 요청 URL: http://localhost:8080/api/communities/{id}/join (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/communities/{id}/members

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CommunityController.java
- 요청 URL: http://localhost:8080/api/communities/{id}/members (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/communities/{id}/members

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CommunityController.java
- 요청 URL: http://localhost:8080/api/communities/{id}/members (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/communities/{id}/members/{userId}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CommunityController.java
- 요청 URL: http://localhost:8080/api/communities/{id}/members/{userId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | userId | String | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/communities/{id}/join-requests

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CommunityController.java
- 요청 URL: http://localhost:8080/api/communities/{id}/join-requests (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/communities/{id}/join-requests/{userId}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CommunityController.java
- 요청 URL: http://localhost:8080/api/communities/{id}/join-requests/{userId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | userId | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/communities/{id}/posts

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CommunityController.java
- 요청 URL: http://localhost:8080/api/communities/{id}/posts (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/communities/{id}/posts

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CommunityController.java
- 요청 URL: http://localhost:8080/api/communities/{id}/posts (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/communities/{id}/posts/{postId}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CommunityController.java
- 요청 URL: http://localhost:8080/api/communities/{id}/posts/{postId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | postId | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/communities/{id}/posts/{postId}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CommunityController.java
- 요청 URL: http://localhost:8080/api/communities/{id}/posts/{postId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | postId | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/communities/{id}/posts/{postId}/comments

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CommunityController.java
- 요청 URL: http://localhost:8080/api/communities/{id}/posts/{postId}/comments (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | postId | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/communities/{id}/posts/{postId}/comments

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CommunityController.java
- 요청 URL: http://localhost:8080/api/communities/{id}/posts/{postId}/comments (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | postId | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/communities/{id}/posts/{postId}/like

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CommunityController.java
- 요청 URL: http://localhost:8080/api/communities/{id}/posts/{postId}/like (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | postId | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/communities/{id}/challenges

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CommunityController.java
- 요청 URL: http://localhost:8080/api/communities/{id}/challenges (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/communities/{id}/challenges

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CommunityController.java
- 요청 URL: http://localhost:8080/api/communities/{id}/challenges (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/communities/{id}/challenges/{challengeId}/join

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CommunityController.java
- 요청 URL: http://localhost:8080/api/communities/{id}/challenges/{challengeId}/join (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | challengeId | String | 예 | 없음 |
| body | body | Map<String,Object> | 아니오 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/communities/{id}/challenges/{challengeId}/members/me

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CommunityController.java
- 요청 URL: http://localhost:8080/api/communities/{id}/challenges/{challengeId}/members/me (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | challengeId | String | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/communities/{id}/challenges/{challengeId}/checkins/{date}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CommunityController.java
- 요청 URL: http://localhost:8080/api/communities/{id}/challenges/{challengeId}/checkins/{date} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | challengeId | String | 예 | 없음 |
| path | date | String | 예 | 없음 |
| body | body | Map<String,Object> | 아니오 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/communities/{id}/challenges/{challengeId}/checkins

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CommunityController.java
- 요청 URL: http://localhost:8080/api/communities/{id}/challenges/{challengeId}/checkins (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | challengeId | String | 예 | 없음 |
| query | userId | String | 아니오 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/communities/{id}/challenges/{challengeId}/ranking

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: CommunityController.java
- 요청 URL: http://localhost:8080/api/communities/{id}/challenges/{challengeId}/ranking (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| path | challengeId | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/tasks

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: TaskController.java
- 요청 URL: http://localhost:8080/api/tasks (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<List<TaskResponse>>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": [
    {
      "id": "01J00000000000000000000001",
      "title": "설계 검토",
      "note": "example",
      "status": "TODO",
      "priority": "LOW",
      "energyLevel": "LOW",
      "durationMin": 30,
      "due": "2026-09-26",
      "dueTime": "example",
      "categoryId": "01J00000000000000000000001",
      "categoryName": "example",
      "categoryColor": "#2f5d46",
      "categoryIcon": "example",
      "version": 1
    }
  ],
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/tasks/{taskId}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: TaskController.java
- 요청 URL: http://localhost:8080/api/tasks/{taskId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<TaskResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | taskId | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "id": "01J00000000000000000000001",
    "title": "설계 검토",
    "note": "example",
    "status": "TODO",
    "priority": "LOW",
    "energyLevel": "LOW",
    "durationMin": 30,
    "due": "2026-09-26",
    "dueTime": "example",
    "categoryId": "01J00000000000000000000001",
    "categoryName": "example",
    "categoryColor": "#2f5d46",
    "categoryIcon": "example",
    "version": 1
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/tasks

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: TaskController.java
- 요청 URL: http://localhost:8080/api/tasks (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<TaskResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |
| body | request | TaskRequest | 예 | 없음 |

요청 본문 예시:

```json
{
  "title": "설계 검토",
  "note": "example",
  "priority": "LOW",
  "energyLevel": "LOW",
  "durationMin": 30,
  "due": "2026-09-26",
  "categoryId": "01J00000000000000000000001",
  "categoryName": "example",
  "categoryColor": "#2f5d46",
  "categoryIcon": "example",
  "version": 1,
  "dueTime": "example"
}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "id": "01J00000000000000000000001",
    "title": "설계 검토",
    "note": "example",
    "status": "TODO",
    "priority": "LOW",
    "energyLevel": "LOW",
    "durationMin": 30,
    "due": "2026-09-26",
    "dueTime": "example",
    "categoryId": "01J00000000000000000000001",
    "categoryName": "example",
    "categoryColor": "#2f5d46",
    "categoryIcon": "example",
    "version": 1
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/tasks/{taskId}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: TaskController.java
- 요청 URL: http://localhost:8080/api/tasks/{taskId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<TaskResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | taskId | String | 예 | 없음 |
| header | Idempotency-Key | String | 아니오 | 없음 |
| body | request | TaskRequest | 예 | 없음 |

요청 본문 예시:

```json
{
  "title": "설계 검토",
  "note": "example",
  "priority": "LOW",
  "energyLevel": "LOW",
  "durationMin": 30,
  "due": "2026-09-26",
  "categoryId": "01J00000000000000000000001",
  "categoryName": "example",
  "categoryColor": "#2f5d46",
  "categoryIcon": "example",
  "version": 1,
  "dueTime": "example"
}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "id": "01J00000000000000000000001",
    "title": "설계 검토",
    "note": "example",
    "status": "TODO",
    "priority": "LOW",
    "energyLevel": "LOW",
    "durationMin": 30,
    "due": "2026-09-26",
    "dueTime": "example",
    "categoryId": "01J00000000000000000000001",
    "categoryName": "example",
    "categoryColor": "#2f5d46",
    "categoryIcon": "example",
    "version": 1
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/tasks/{taskId}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: TaskController.java
- 요청 URL: http://localhost:8080/api/tasks/{taskId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<Void>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | taskId | String | 예 | 없음 |
| query | version | Long | 아니오 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": null,
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PATCH /api/tasks/{taskId}/status

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: TaskController.java
- 요청 URL: http://localhost:8080/api/tasks/{taskId}/status (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<TaskResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | taskId | String | 예 | 없음 |
| query | version | Long | 아니오 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "id": "01J00000000000000000000001",
    "title": "설계 검토",
    "note": "example",
    "status": "TODO",
    "priority": "LOW",
    "energyLevel": "LOW",
    "durationMin": 30,
    "due": "2026-09-26",
    "dueTime": "example",
    "categoryId": "01J00000000000000000000001",
    "categoryName": "example",
    "categoryColor": "#2f5d46",
    "categoryIcon": "example",
    "version": 1
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/tasks/{taskId}/duplicate

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: TaskController.java
- 요청 URL: http://localhost:8080/api/tasks/{taskId}/duplicate (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 201; ApiResponse<TaskResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | taskId | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "id": "01J00000000000000000000001",
    "title": "설계 검토",
    "note": "example",
    "status": "TODO",
    "priority": "LOW",
    "energyLevel": "LOW",
    "durationMin": 30,
    "due": "2026-09-26",
    "dueTime": "example",
    "categoryId": "01J00000000000000000000001",
    "categoryName": "example",
    "categoryColor": "#2f5d46",
    "categoryIcon": "example",
    "version": 1
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/tasks/{taskId}/assignees

- 상태: **구현 완료 · 단위/HTTP 계약 검증**
- 소스: TaskAssigneeController.java
- 요청 URL: http://localhost:8080/api/tasks/{taskId}/assignees (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<List<TaskAssigneeResponse>>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | taskId | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": [
    {
      "userId": "01J00000000000000000000001",
      "nickname": "김지수"
    }
  ],
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/tasks/{taskId}/assignees/{userId}

- 상태: **구현 완료 · 단위/HTTP 계약 검증**
- 소스: TaskAssigneeController.java
- 요청 URL: http://localhost:8080/api/tasks/{taskId}/assignees/{userId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<TaskAssigneeResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | taskId | String | 예 | 없음 |
| path | userId | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "userId": "01J00000000000000000000001",
    "nickname": "김지수"
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/tasks/{taskId}/assignees/{userId}

- 상태: **구현 완료 · 단위/HTTP 계약 검증**
- 소스: TaskAssigneeController.java
- 요청 URL: http://localhost:8080/api/tasks/{taskId}/assignees/{userId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | taskId | String | 예 | 없음 |
| path | userId | String | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/tasks/{taskId}/checklist-items

- 상태: **구현 완료 · 단위/HTTP 계약 검증**
- 소스: TaskChecklistController.java
- 요청 URL: http://localhost:8080/api/tasks/{taskId}/checklist-items (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<List<ChecklistItemResponse>>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | taskId | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": [
    {
      "id": "01J00000000000000000000001",
      "title": "설계 검토",
      "completed": false,
      "assigneeId": "01J00000000000000000000001",
      "version": 1
    }
  ],
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/tasks/{taskId}/checklist-items

- 상태: **구현 완료 · 단위/HTTP 계약 검증**
- 소스: TaskChecklistController.java
- 요청 URL: http://localhost:8080/api/tasks/{taskId}/checklist-items (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<ChecklistItemResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | taskId | String | 예 | 없음 |
| body | request | CreateChecklistItemRequest | 예 | 없음 |

요청 본문 예시:

```json
{
  "title": "설계 검토",
  "assigneeId": "01J00000000000000000000001"
}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "id": "01J00000000000000000000001",
    "title": "설계 검토",
    "completed": false,
    "assigneeId": "01J00000000000000000000001",
    "version": 1
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/tasks/{taskId}/checklist-items/{itemId}

- 상태: **구현 완료 · 단위/HTTP 계약 검증**
- 소스: TaskChecklistController.java
- 요청 URL: http://localhost:8080/api/tasks/{taskId}/checklist-items/{itemId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<ChecklistItemResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | taskId | String | 예 | 없음 |
| path | itemId | String | 예 | 없음 |
| body | request | UpdateChecklistItemRequest | 예 | 없음 |

요청 본문 예시:

```json
{
  "title": "설계 검토",
  "assigneeId": "01J00000000000000000000001",
  "version": 1
}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "id": "01J00000000000000000000001",
    "title": "설계 검토",
    "completed": false,
    "assigneeId": "01J00000000000000000000001",
    "version": 1
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/tasks/{taskId}/checklist-items/{itemId}/completion

- 상태: **구현 완료 · 단위/HTTP 계약 검증**
- 소스: TaskChecklistController.java
- 요청 URL: http://localhost:8080/api/tasks/{taskId}/checklist-items/{itemId}/completion (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<ChecklistItemResponse>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | taskId | String | 예 | 없음 |
| path | itemId | String | 예 | 없음 |
| body | request | SetChecklistCompletionRequest | 예 | 없음 |

요청 본문 예시:

```json
{
  "completed": false,
  "version": 1
}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": {
    "id": "01J00000000000000000000001",
    "title": "설계 검토",
    "completed": false,
    "assigneeId": "01J00000000000000000000001",
    "version": 1
  },
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/tasks/{taskId}/checklist-items/{itemId}

- 상태: **구현 완료 · 단위/HTTP 계약 검증**
- 소스: TaskChecklistController.java
- 요청 URL: http://localhost:8080/api/tasks/{taskId}/checklist-items/{itemId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | taskId | String | 예 | 없음 |
| path | itemId | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/portfolio-attachments

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: PortfolioAttachmentController.java
- 요청 URL: http://localhost:8080/api/work/portfolio-attachments (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | itemId | String | 아니오 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/work/portfolio-attachments

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: PortfolioAttachmentController.java
- 요청 URL: http://localhost:8080/api/work/portfolio-attachments (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: multipart/form-data; boundary=...
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| multipart | file | MultipartFile | 예 | 없음 |
| query | itemId | String | 예 | 없음 |

파일의 크기·형식 조건은 [연동 명세](../api/frontend-backend-2026-10-10/specification.md)와 서비스 소스를 봅니다.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/work/portfolio-attachments/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: PortfolioAttachmentController.java
- 요청 URL: http://localhost:8080/api/work/portfolio-attachments/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String, Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/work/portfolio-attachments/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: PortfolioAttachmentController.java
- 요청 URL: http://localhost:8080/api/work/portfolio-attachments/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/portfolio-attachments/{id}/download

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: PortfolioAttachmentController.java
- 요청 URL: http://localhost:8080/api/work/portfolio-attachments/{id}/download (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<void>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": null,
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/work/portfolio-links

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: PortfolioLinkController.java
- 요청 URL: http://localhost:8080/api/work/portfolio-links (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/portfolio-links

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: PortfolioLinkController.java
- 요청 URL: http://localhost:8080/api/work/portfolio-links (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/work/portfolio-links/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: PortfolioLinkController.java
- 요청 URL: http://localhost:8080/api/work/portfolio-links/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/public/portfolios/{token}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: PortfolioLinkController.java
- 요청 URL: http://localhost:8080/api/public/portfolios/{token} (로컬 예시)
- 헤더: Authorization 없음, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | token | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/public/portfolios/{token}/unlock

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: PortfolioLinkController.java
- 요청 URL: http://localhost:8080/api/public/portfolios/{token}/unlock (로컬 예시)
- 헤더: Authorization 없음, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | token | String | 예 | 없음 |
| body | body | Map<String,Object> | 아니오 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/public/portfolios/{token}/attachments/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: PortfolioLinkController.java
- 요청 URL: http://localhost:8080/api/public/portfolios/{token}/attachments/{id} (로컬 예시)
- 헤더: Authorization 없음, Accept: application/json
- 성공 HTTP: 200; ApiResponse<void>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | token | String | 예 | 없음 |
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": null,
  "message": null
}
```

오류 처리: 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/public/portfolios/{token}/attachments/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: PortfolioLinkController.java
- 요청 URL: http://localhost:8080/api/public/portfolios/{token}/attachments/{id} (로컬 예시)
- 헤더: Authorization 없음, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<void>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | token | String | 예 | 없음 |
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 아니오 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": null,
  "message": null
}
```

오류 처리: 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/records

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/records (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/records/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/records/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/work/records

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/records (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/work/records/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/records/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/work/records/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/records/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/wiki

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/wiki (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/wiki/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/wiki/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/work/wiki

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/wiki (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/work/wiki/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/wiki/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/work/wiki/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/wiki/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/wbs/nodes

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/wbs/nodes (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/wbs/nodes/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/wbs/nodes/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/work/wbs/nodes

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/wbs/nodes (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/work/wbs/nodes/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/wbs/nodes/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/work/wbs/nodes/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/wbs/nodes/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/career/projects

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/career/projects (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/career/projects/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/career/projects/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/work/career/projects

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/career/projects (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/work/career/projects/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/career/projects/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/work/career/projects/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/career/projects/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/career/history

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/career/history (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/work/career/history/{careerId}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/career/history/{careerId} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | careerId | String | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/portfolio

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/portfolio (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/portfolio/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/portfolio/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/work/portfolio

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/portfolio (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/work/portfolio/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/portfolio/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/work/portfolio/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/portfolio/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/portfolio-bundles

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/portfolio-bundles (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 아니오 | 없음 |
| query | to | String | 아니오 | 없음 |
| query | q | String | 아니오 | 없음 |
| query | category | String | 아니오 | 없음 |
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/portfolio-bundles/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/portfolio-bundles/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/work/portfolio-bundles

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/portfolio-bundles (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/work/portfolio-bundles/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/portfolio-bundles/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| body | body | Map<String,Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/work/portfolio-bundles/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkController.java
- 요청 URL: http://localhost:8080/api/work/portfolio-bundles/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/days

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkLogController.java
- 요청 URL: http://localhost:8080/api/work/days (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | from | String | 예 | 없음 |
| query | to | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/work/logs/{date}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkLogController.java
- 요청 URL: http://localhost:8080/api/work/logs/{date} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | date | String | 예 | 없음 |
| body | body | Map<String, Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/work/logs/{date}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkLogController.java
- 요청 URL: http://localhost:8080/api/work/logs/{date} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | date | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/logs/{date}/history

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkLogController.java
- 요청 URL: http://localhost:8080/api/work/logs/{date}/history (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | date | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/work/logs/{date}/history

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkLogController.java
- 요청 URL: http://localhost:8080/api/work/logs/{date}/history (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | date | String | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/weeks/{monday}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkLogController.java
- 요청 URL: http://localhost:8080/api/work/weeks/{monday} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | monday | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/work/weeks/{monday}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkLogController.java
- 요청 URL: http://localhost:8080/api/work/weeks/{monday} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | monday | String | 예 | 없음 |
| body | body | Map<String, Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/report-template

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkLogController.java
- 요청 URL: http://localhost:8080/api/work/report-template (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/work/report-template

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkLogController.java
- 요청 URL: http://localhost:8080/api/work/report-template (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String, Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/work/report-template

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkLogController.java
- 요청 URL: http://localhost:8080/api/work/report-template (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | version | Long | 아니오 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/daily-template

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkLogController.java
- 요청 URL: http://localhost:8080/api/work/daily-template (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/work/daily-template

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkLogController.java
- 요청 URL: http://localhost:8080/api/work/daily-template (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String, Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/work/daily-template

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkLogController.java
- 요청 URL: http://localhost:8080/api/work/daily-template (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | version | Long | 아니오 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/work/imports

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkLogController.java
- 요청 URL: http://localhost:8080/api/work/imports (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |
| body | body | Map<String, Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/imports/last

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkLogController.java
- 요청 URL: http://localhost:8080/api/work/imports/last (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/work/imports/last/undo

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkLogController.java
- 요청 URL: http://localhost:8080/api/work/imports/last/undo (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/rates

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkLogController.java
- 요청 URL: http://localhost:8080/api/work/rates (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

요청 파라미터 없음.

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/work/rates

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkLogController.java
- 요청 URL: http://localhost:8080/api/work/rates (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| body | body | Map<String, Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/classify/{kind}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkLogController.java
- 요청 URL: http://localhost:8080/api/work/classify/{kind} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | kind | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/work/classify/{kind}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkLogController.java
- 요청 URL: http://localhost:8080/api/work/classify/{kind} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | kind | String | 예 | 없음 |
| body | body | Map<String, Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/labor/{month}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkLogController.java
- 요청 URL: http://localhost:8080/api/work/labor/{month} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | month | String | 예 | 없음 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### PUT /api/work/labor/{month}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkLogController.java
- 요청 URL: http://localhost:8080/api/work/labor/{month} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | month | String | 예 | 없음 |
| body | body | Map<String, Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/work/labor/{month}/confirm

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkLogController.java
- 요청 URL: http://localhost:8080/api/work/labor/{month}/confirm (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | month | String | 예 | 없음 |
| body | body | Map<String, Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/work/labor/{month}/unlock

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkLogController.java
- 요청 URL: http://localhost:8080/api/work/labor/{month}/unlock (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | month | String | 예 | 없음 |
| body | body | Map<String, Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### GET /api/work/handovers

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkLogController.java
- 요청 URL: http://localhost:8080/api/work/handovers (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 200; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| query | page | int | 아니오 | 0 |
| query | size | int | 아니오 | 20 |

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### POST /api/work/handovers

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkLogController.java
- 요청 URL: http://localhost:8080/api/work/handovers (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json, Content-Type: application/json
- 성공 HTTP: 201; ApiResponse<?>

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| header | Idempotency-Key | String | 아니오 | 없음 |
| body | body | Map<String, Object> | 예 | 없음 |

요청 본문 예시 (자료형은 Map, 필드는 연동 명세를 봅니다):

```json
{}
```

성공 응답 예시:

```json
{
  "success": true,
  "data": "example",
  "message": null
}
```

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

### DELETE /api/work/handovers/{id}

- 상태: **서비스 연결 · 검증 범위 별도**
- 소스: WorkLogController.java
- 요청 URL: http://localhost:8080/api/work/handovers/{id} (로컬 예시)
- 헤더: Authorization: Bearer <access-token>, Accept: application/json
- 성공 HTTP: 204; 본문 없음

| 위치 | 파라미터 | Java 타입 | 필수 | 기본값 |
|---|---|---|---|---|
| path | id | String | 예 | 없음 |
| query | version | long | 예 | 없음 |

오류 처리: JWT 누락/무효 401 → 로그인 확인. 본문 검증 위반 400 → DTO 필수값 확인; 서비스 충돌 시409 → 현재 상태 재조회; 미처리 예외500 → 로그 확인. 개별 에러코드 필드는 아직 없으며 공통 오류 표를 참고합니다.

## DTO 필드 사전

필수 표시는 Bean Validation annotation만 반영합니다. 응답 DTO의 선택 표시는 null 가능성 보장이 아니라 요청 검증 annotation이 없다는 의미입니다. Java primitive는 누락 시 기본값으로 역직렬화될 수 있으므로 required와 기본값을 혼동하지 마세요.

### Row

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| client | String | 미지정 | 없음 |
| platform | String | 미지정 | 없음 |
| createdUtc | LocalDateTime | 미지정 | 없음 |
| lastSeenUtc | LocalDateTime | 미지정 | 없음 |

### LoginClient

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| client | String | 미지정 | 없음 |
| platform | String | 미지정 | 없음 |

### LoginRequest

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| email | String | 예 | @NotBlank(message = "이메일을 입력해주세요."), @Email(message = "이메일 형식이 올바르지 않습니다.") |
| password | String | 예 | @NotBlank(message = "비밀번호를 입력해주세요.") |

### LoginResponse

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| userId | String | 미지정 | 없음 |
| email | String | 미지정 | 없음 |
| nickname | String | 미지정 | 없음 |
| role | String | 미지정 | 없음 |
| accessToken | String | 미지정 | 없음 |
| refreshToken | String | 미지정 | 없음 |
| twoFactor | String | 미지정 | 없음 |
| challenge | String | 미지정 | 없음 |

### MeResponse

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| userId | String | 미지정 | 없음 |
| email | String | 미지정 | 없음 |
| nickname | String | 미지정 | 없음 |
| role | String | 미지정 | 없음 |
| roles | List<String> | 미지정 | 없음 |

### RefreshRequest

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| refreshToken | String | 예 | @NotBlank(message = "리프레시 토큰이 필요합니다.") |

### SignupRequest

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| email | String | 예 | @NotBlank(message = "이메일을 입력해주세요."), @Email(message = "이메일 형식이 올바르지 않습니다.") |
| nickname | String | 예 | @NotBlank(message = "닉네임을 입력해주세요.") |
| password | String | 예 | @NotBlank(message = "비밀번호를 입력해주세요.") |
| agreeTerms | boolean | 예 | @AssertTrue(message = "이용약관에 동의해주세요.") |
| agreePrivacy | boolean | 예 | @AssertTrue(message = "개인정보 처리방침에 동의해주세요.") |
| over14 | boolean | 예 | @AssertTrue(message = "만 14세 이상만 가입할 수 있어요.") |

### SignupResponse

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| email | String | 미지정 | 없음 |
| nickname | String | 미지정 | 없음 |
| role | String | 미지정 | 없음 |

### TokenPairResponse

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| accessToken | String | 미지정 | 없음 |
| refreshToken | String | 미지정 | 없음 |

### TwoFactorRequest

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| challenge | String | 미지정 | 없음 |
| code | String | 미지정 | 없음 |
| recoveryCode | String | 미지정 | 없음 |

### TwoFactorResponse

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| userId | String | 미지정 | 없음 |
| email | String | 미지정 | 없음 |
| nickname | String | 미지정 | 없음 |
| role | String | 미지정 | 없음 |
| accessToken | String | 미지정 | 없음 |
| refreshToken | String | 미지정 | 없음 |
| recoveryCodes | List<String> | 미지정 | 없음 |
| failedBefore | Integer | 미지정 | 없음 |
| recoveryLeft | Integer | 미지정 | 없음 |

### TwoFactorSetup

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| key | String | 미지정 | 없음 |
| otpauthUri | String | 미지정 | 없음 |

### CreateRoom

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| kind | String | 예 | @NotBlank |
| name | String | 미지정 | @Size(max=80) |
| memberIds | List<String> | 예 | @NotEmpty, @Size(max=19), @NotNull, @Pattern(regexp=UserIdentifier.PATTERN) |

### SendMessage

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| clientMessageId | String | 예 | @NotBlank |
| body | String | 예 | @NotBlank, @Size(max=4000) |
| mentionUserIds | List<String> | 예 | @Size(max=19), @NotBlank |

### Read

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| sequence | Long | 예 | @NotNull, @Min(0) |

### Owner

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| userId | String | 예 | @NotBlank |

### ActiveClient

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| clientId | String | 예 | @NotBlank, @Pattern(regexp="[0-9a-fA-F-]{36}") |
| active | boolean | 미지정 | 없음 |

### Report

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| reason | String | 예 | @NotBlank, @Size(max = 200) |

### Person

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| id | String | 미지정 | 없음 |
| nickname | String | 미지정 | 없음 |

### Member

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| userId | String | 미지정 | 없음 |
| nickname | String | 미지정 | 없음 |
| lastReadSequence | String | 미지정 | 없음 |

### Message

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| id | String | 미지정 | 없음 |
| roomId | String | 미지정 | 없음 |
| sequence | String | 미지정 | 없음 |
| senderId | String | 미지정 | 없음 |
| senderName | String | 미지정 | 없음 |
| clientMessageId | String | 미지정 | 없음 |
| body | String | 미지정 | 없음 |
| createdAt | Instant | 미지정 | 없음 |
| tags | List<String> | 미지정 | 없음 |
| mentionUserIds | List<String> | 미지정 | 없음 |

### Room

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| id | String | 미지정 | 없음 |
| kind | String | 미지정 | 없음 |
| name | String | 미지정 | 없음 |
| ownerId | String | 미지정 | 없음 |
| lastSequence | String | 미지정 | 없음 |
| unreadCount | long | 미지정 | 없음 |
| lastMessage | Message | 미지정 | 없음 |
| members | List<Member> | 미지정 | 없음 |
| updatedAt | Instant | 미지정 | 없음 |
| communityId | String | 미지정 | 없음 |

### Page

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| items | List<T> | 미지정 | 없음 |
| nextCursor | String | 미지정 | 없음 |
| hasNext | boolean | 미지정 | 없음 |

### SearchPage

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| items | List<T> | 미지정 | 없음 |
| nextCursor | String | 미지정 | 없음 |
| hasNext | boolean | 미지정 | 없음 |
| indexing | boolean | 미지정 | 없음 |

### ReadState

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| roomId | String | 미지정 | 없음 |
| lastReadSequence | String | 미지정 | 없음 |

### Signal

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| roomId | String | 미지정 | 없음 |
| type | String | 미지정 | 없음 |
| userId | String | 미지정 | 없음 |

### Presence

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| userId | String | 미지정 | 없음 |
| nickname | String | 미지정 | 없음 |
| active | boolean | 미지정 | 없음 |

### InboxItem

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| message | Message | 미지정 | 없음 |
| roomName | String | 미지정 | 없음 |
| read | boolean | 미지정 | 없음 |

### TagCount

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| name | String | 미지정 | 없음 |
| messageCount | long | 미지정 | 없음 |

### Membership

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| userId | String | 미지정 | 없음 |
| joinedAt | Instant | 미지정 | 없음 |

### ApiResponse

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| success | boolean | 미지정 | 없음 |
| data | T | 미지정 | 없음 |
| message | String | 미지정 | 없음 |

### EventRequest

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| title | String | 예 | @NotBlank(message = "제목을 입력해주세요.") |
| category | String | 미지정 | 없음 |
| date | LocalDate | 예 | @NotNull(message = "날짜를 입력해주세요.") |
| startTime | LocalTime | 미지정 | 없음 |
| endTime | LocalTime | 미지정 | 없음 |
| location | String | 미지정 | 없음 |
| visibility | EventVisibility | 미지정 | 없음 |
| note | String | 미지정 | 없음 |

### EventResponse

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| id | Long | 미지정 | 없음 |
| title | String | 미지정 | 없음 |
| category | String | 미지정 | 없음 |
| date | LocalDate | 미지정 | 없음 |
| startTime | LocalTime | 미지정 | 없음 |
| endTime | LocalTime | 미지정 | 없음 |
| location | String | 미지정 | 없음 |
| visibility | EventVisibility | 미지정 | 없음 |
| note | String | 미지정 | 없음 |
| seriesId | Long | 미지정 | 없음 |
| recurring | boolean | 미지정 | 없음 |

### RecurringEventRequest

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| title | String | 예 | @NotBlank(message = "제목을 입력해주세요.") |
| category | String | 미지정 | 없음 |
| startDate | LocalDate | 예 | @NotNull(message = "시작 날짜를 입력해주세요.") |
| until | LocalDate | 예 | @NotNull(message = "반복 종료일을 입력해주세요.") |
| freq | RecurrenceFreq | 예 | @NotNull(message = "반복 주기를 선택해주세요.") |
| startTime | LocalTime | 미지정 | 없음 |
| endTime | LocalTime | 미지정 | 없음 |
| location | String | 미지정 | 없음 |
| visibility | EventVisibility | 미지정 | 없음 |
| note | String | 미지정 | 없음 |

### FeaturePage

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| items | List<Map<String, Object>> | 미지정 | 없음 |
| page | int | 미지정 | 없음 |
| size | int | 미지정 | 없음 |
| total | long | 미지정 | 없음 |

### Participant

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| userId | String | 미지정 | 없음 |
| nickname | String | 미지정 | 없음 |
| state | String | 미지정 | 없음 |
| elapsedSeconds | long | 미지정 | 없음 |

### FocusRoom

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| joined | boolean | 미지정 | 없음 |
| total | int | 미지정 | 없음 |
| participants | List<Participant> | 미지정 | 없음 |

### Application

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| id | String | 미지정 | 없음 |
| userId | String | 미지정 | 없음 |
| status | ApplicationStatus | 미지정 | 없음 |
| company | String | 미지정 | 없음 |
| jobGroup | String | 미지정 | 없음 |
| yearsBand | String | 미지정 | 없음 |
| rejectReason | String | 미지정 | 없음 |
| createdAt | Instant | 미지정 | 없음 |
| decidedAt | Instant | 미지정 | 없음 |
| expiresAt | Instant | 미지정 | 없음 |
| version | long | 미지정 | 없음 |

### AccountPurged

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| userId | String | 미지정 | 없음 |

### PlannerItem

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| id | Long | 미지정 | 없음 |
| type | ItemType | 예 | @NotNull |
| title | String | 예 | @NotBlank |
| category | String | 미지정 | 없음 |
| date | LocalDate | 미지정 | 없음 |
| startTime | LocalTime | 미지정 | 없음 |
| endTime | LocalTime | 미지정 | 없음 |
| status | ItemStatus | 미지정 | 없음 |
| dday | boolean | 미지정 | 없음 |
| note | String | 미지정 | 없음 |
| version | Long | 미지정 | @PositiveOrZero |

### PlannerViewResponse

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| events | List<EventResponse> | 미지정 | 없음 |
| tasks | List<TaskResponse> | 미지정 | 없음 |
| routines | List<RoutineResponse> | 미지정 | 없음 |

### PlannerPreferenceRequest

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| defaultView | PlannerDefaultView | 예 | @NotNull(message = "기본 보기를 선택해야 합니다.") |
| version | Long | 예 | @NotNull(message = "설정 버전이 필요합니다."), @PositiveOrZero(message = "설정 버전은 0 이상이어야 합니다.") |

### PlannerPreferenceResponse

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| defaultView | PlannerDefaultView | 미지정 | 없음 |
| version | long | 미지정 | 없음 |

### FocusTime

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| state | String | 미지정 | 없음 |
| elapsedSeconds | long | 미지정 | 없음 |

### RoutineHistoryGridResponse

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| routineId | String | 미지정 | 없음 |
| entries | List<RoutineLogEntryResponse> | 미지정 | 없음 |
| doneCount | int | 미지정 | 없음 |
| totalDays | int | 미지정 | 없음 |
| completionRate | double | 미지정 | 없음 |

### RoutineLogEntryResponse

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| date | LocalDate | 미지정 | 없음 |
| status | RoutineLogStatus | 미지정 | 없음 |

### RoutineQuickCreateRequest

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| name | String | 예 | @NotBlank(message = "루틴 이름을 입력해주세요.") |
| atTime | String | 예 | @NotBlank(message = "시간을 입력해주세요."), @Pattern(regexp = "^([01]\\d|2[0-3]) |

### RoutineRequest

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| name | String | 예 | @NotBlank(message = "루틴 이름을 입력해주세요.") |
| atTime | String | 예 | @NotBlank(message = "시간을 입력해주세요."), @Pattern(regexp = "^([01]\\d|2[0-3]) |
| days | String | 미지정 | 없음 |
| icon | String | 미지정 | 없음 |
| categoryId | String | 미지정 | 없음 |
| categoryName | String | 미지정 | 없음 |
| categoryColor | String | 미지정 | 없음 |
| categoryIcon | String | 미지정 | 없음 |
| onoff | boolean | 미지정 | 없음 |
| notifyEnabled | boolean | 미지정 | 없음 |
| notifyMinutesBefore | Integer | 미지정 | 없음 |

### RoutineResponse

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| id | String | 미지정 | 없음 |
| name | String | 미지정 | 없음 |
| atTime | String | 미지정 | 없음 |
| days | String | 미지정 | 없음 |
| icon | String | 미지정 | 없음 |
| categoryId | String | 미지정 | 없음 |
| categoryName | String | 미지정 | 없음 |
| categoryColor | String | 미지정 | 없음 |
| categoryIcon | String | 미지정 | 없음 |
| onoff | boolean | 미지정 | 없음 |
| notifyEnabled | boolean | 미지정 | 없음 |
| notifyMinutesBefore | Integer | 미지정 | 없음 |

### ToggleRoutineLogRequest

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| status | RoutineLogStatus | 미지정 | 없음 |

### AuthUserPrincipal

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| userId | String | 미지정 | 없음 |
| email | String | 미지정 | 없음 |
| role | String | 미지정 | 없음 |
| a2 | Long | 미지정 | 없음 |
| sid | String | 미지정 | 없음 |
| authVersion | long | 미지정 | 없음 |

### CommunityMembersChanged

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| communityId | String | 미지정 | 없음 |

### Hidden

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| author | String | 미지정 | 없음 |
| since | String | 미지정 | 없음 |

### ChecklistItemResponse

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| id | String | 미지정 | 없음 |
| title | String | 미지정 | 없음 |
| completed | boolean | 미지정 | 없음 |
| assigneeId | String | 미지정 | 없음 |
| version | long | 미지정 | 없음 |

### CreateChecklistItemRequest

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| title | String | 예 | @NotBlank, @Size(max = 200) |
| assigneeId | String | 미지정 | @Pattern(regexp = UserIdentifier.PATTERN) |

### SetChecklistCompletionRequest

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| completed | Boolean | 예 | @NotNull |
| version | Long | 예 | @NotNull, @Min(1) |

### TaskAssigneeResponse

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| userId | String | 미지정 | 없음 |
| nickname | String | 미지정 | 없음 |

### UpdateChecklistItemRequest

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| title | String | 예 | @NotBlank, @Size(max = 200) |
| assigneeId | String | 미지정 | @Pattern(regexp = UserIdentifier.PATTERN) |
| version | Long | 예 | @NotNull, @Min(1) |

### TaskRequest

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| title | String | 예 | @NotBlank(message = "제목을 입력해주세요.") |
| note | String | 미지정 | 없음 |
| priority | TaskPriority | 미지정 | 없음 |
| energyLevel | EnergyLevel | 미지정 | 없음 |
| durationMin | Integer | 미지정 | 없음 |
| due | LocalDate | 미지정 | 없음 |
| categoryId | String | 미지정 | 없음 |
| categoryName | String | 미지정 | 없음 |
| categoryColor | String | 미지정 | 없음 |
| categoryIcon | String | 미지정 | 없음 |
| version | Long | 미지정 | 없음 |
| dueTime | .fasterxml.jackson.annotation.JsonFormat(pattern = "HH:mm") java.time.LocalTime | 미지정 | 없음 |

### TaskResponse

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| id | String | 미지정 | 없음 |
| title | String | 미지정 | 없음 |
| note | String | 미지정 | 없음 |
| status | TaskStatus | 미지정 | 없음 |
| priority | TaskPriority | 미지정 | 없음 |
| energyLevel | EnergyLevel | 미지정 | 없음 |
| durationMin | int | 미지정 | 없음 |
| due | LocalDate | 미지정 | 없음 |
| dueTime | .fasterxml.jackson.annotation.JsonFormat(pattern = "HH:mm") java.time.LocalTime | 미지정 | 없음 |
| categoryId | String | 미지정 | 없음 |
| categoryName | String | 미지정 | 없음 |
| categoryColor | String | 미지정 | 없음 |
| categoryIcon | String | 미지정 | 없음 |
| version | long | 미지정 | 없음 |

### Holiday

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| date | String | 미지정 | 없음 |
| name | String | 미지정 | 없음 |

### Download

| 필드 | 자료형 | 검증 필수 | annotation |
|---|---|---|---|
| name | String | 미지정 | 없음 |
| content | byte[] | 미지정 | 없음 |

## Enum 사전

- ThrottleKeyType: EMAIL, IP
- UserRole: USER, ADMIN
- UserStatus: ACTIVE, SUSPENDED, DELETED
- EventVisibility: PRIVATE, FRIENDS, SHARED, PUBLIC
- RecurrenceFreq: DAILY, WEEKLY, MONTHLY, YEARLY
- ApplicationStatus: PENDING, APPROVED, REJECTED, CANCELLED, EXPIRED, REVOKED
- ItemType: EVENT, TASK, ROUTINE, DIARY, MEMO, ACTUAL
- ItemStatus: TODO, IN_PROGRESS, DONE, CANCELLED, SCHEDULED
- PlannerDefaultView: DAILY, WEEKLY, MONTHLY, YEARLY
- EnergyLevel: LOW, MEDIUM, HIGH
- TaskPriority: LOW, MEDIUM, HIGH
- TaskStatus: TODO, DOING, DONE, CANCELED
