-- S1 역할 구조(설계 12 DEC-16·30·34·50): 한 계정이 여러 역할을 갖도록 계정-역할 표를 더한다.
-- '사용자'는 모든 계정의 기본이라 행으로 두지 않는다. users.role(USER·ADMIN)은 남겨 두고, 관리자 역할이 하나라도 있으면 ADMIN으로 맞춘다.
-- ID 형식·정렬 규칙이 위치마다 달라 FK는 두지 않는다(db/workspace/README.md).
CREATE TABLE IF NOT EXISTS user_role (
    user_id VARCHAR(36) NOT NULL,
    role VARCHAR(30) NOT NULL,
    granted_by VARCHAR(36) NULL,
    granted_at DATETIME(6) NOT NULL,
    PRIMARY KEY (user_id, role),
    INDEX ix_user_role_role (role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 지금 관리자(ADMIN)는 최고 관리자로 옮긴다(DEC-50). 지금 할 수 있는 일이 그대로 남는다.
INSERT INTO user_role (user_id, role, granted_by, granted_at)
SELECT id, 'SUPER_ADMIN', NULL, CURRENT_TIMESTAMP(6) FROM users WHERE role = 'ADMIN';
