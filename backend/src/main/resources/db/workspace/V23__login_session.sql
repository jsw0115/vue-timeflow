-- 로그인 하나마다 한 줄. 본인이 보는 로그인 목록의 이름과 시각이다(DEC-273). 주소와 User-Agent 원문은 두지 않는다.
-- family_id는 refresh_token.device_id와 같은 값이고 정렬 규칙도 같아야 붙여 읽는다. FK는 두지 않는다. 시각은 UTC다.
-- created_utc가 NULL이면 이 표가 생기기 전부터 있던 로그인이다. 토큰이 모두 지워진 줄은 정리 작업(AccountPurge)이 지운다.
CREATE TABLE login_session (
    user_id       VARCHAR(36)  NOT NULL,
    family_id     VARCHAR(128) NOT NULL,
    client        VARCHAR(20)  NOT NULL,
    platform      VARCHAR(20)  NOT NULL,
    created_utc   DATETIME(6)  NULL,
    last_seen_utc DATETIME(6)  NOT NULL,
    PRIMARY KEY (user_id, family_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
