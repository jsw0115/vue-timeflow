-- 비밀번호 재설정 코드와 임시 비밀번호의 SHA-256 해시, 그 시각을 계정마다 한 행으로 둔다(DEC-344·346). 시각은 UTC다.
-- 쓰거나 지울 때는 해시 칸만 비우고 행은 남긴다. ID 형식·정렬 규칙이 위치마다 달라 FK는 두지 않는다(db/workspace/README.md).
CREATE TABLE account_recovery (
    user_id              VARCHAR(36) NOT NULL PRIMARY KEY,
    code_hash            CHAR(64)    NULL,
    code_changed_utc     DATETIME(6) NULL,
    temp_hash            CHAR(64)    NULL,
    temp_expires_utc     DATETIME(6) NULL,
    temp_issued_utc      DATETIME(6) NULL,
    two_factor_reset_utc DATETIME(6) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
