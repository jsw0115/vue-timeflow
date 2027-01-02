-- 커뮤니티 이용 제재(경고·기간 정지·영구 정지). 시각은 UTC이고 만료는 읽을 때 정한다.
CREATE TABLE IF NOT EXISTS community_sanction (
    id          VARCHAR(26)  NOT NULL PRIMARY KEY,
    user_id     VARCHAR(36)  NOT NULL,
    kind        VARCHAR(10)  NOT NULL,
    reason      VARCHAR(200) NOT NULL,
    starts_at   DATETIME(6)  NOT NULL,
    ends_at     DATETIME(6)  NULL,
    created_by  VARCHAR(36)  NOT NULL,
    lifted_at   DATETIME(6)  NULL,
    lifted_by   VARCHAR(36)  NULL,
    lift_reason VARCHAR(200) NULL,
    INDEX ix_community_sanction_user (user_id, lifted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
