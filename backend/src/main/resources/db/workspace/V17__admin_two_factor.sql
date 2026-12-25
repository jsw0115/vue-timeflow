-- 관리자 2단계 인증(설계 8절, DEC-156): 인증 앱의 비밀 값(암호문)과 복구 코드(해시)를 전용 표에 둔다. 기존 표는 바꾸지 않는다.
-- secret_enc가 있으면 등록한 계정이고, pending_enc는 새 앱의 코드를 확인하기 전 값이다. last_step은 마지막으로 통한 30초 칸이다.
-- ID 형식·정렬 규칙이 위치마다 달라 FK는 두지 않는다(db/workspace/README.md).
CREATE TABLE IF NOT EXISTS admin_totp (
    user_id VARCHAR(36) NOT NULL,
    secret_enc VARBINARY(255) NULL,
    pending_enc VARBINARY(255) NULL,
    last_step BIGINT NOT NULL DEFAULT 0,
    registered_at DATETIME(6) NULL,
    PRIMARY KEY (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS admin_recovery_code (
    user_id VARCHAR(36) NOT NULL,
    code_hash CHAR(64) NOT NULL,
    PRIMARY KEY (user_id, code_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
