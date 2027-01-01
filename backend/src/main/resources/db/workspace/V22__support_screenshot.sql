-- 버그 제보에 붙인 스크린샷을 저장한다(DEC-264·265). 본문은 이 표에만 두고 사용자 첨부(feature_file)와 섞지 않는다.
-- ticket_id는 feature_record의 문의 ID다. FK는 두지 않고 계정을 지울 때 AccountPurge가 함께 지운다.
-- content가 NULL이면 지웠거나 만료된 그림이다. 행은 24시간 한도를 세려고 남기며 정리 작업이 지운다. 시각은 UTC다.
CREATE TABLE IF NOT EXISTS support_screenshot (
    id           VARCHAR(36)  NOT NULL PRIMARY KEY,
    owner_id     VARCHAR(36)  NOT NULL,
    ticket_id    VARCHAR(100) NOT NULL,
    content_type VARCHAR(20)  NOT NULL,
    width        INT          NOT NULL,
    height       INT          NOT NULL,
    size_bytes   INT          NOT NULL,
    content      MEDIUMBLOB   NULL,
    created_at   DATETIME(6)  NOT NULL,
    expires_at   DATETIME(6)  NOT NULL,
    INDEX ix_support_screenshot_ticket (owner_id, ticket_id),
    INDEX ix_support_screenshot_expiry (expires_at),
    INDEX ix_support_screenshot_quota (owner_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
