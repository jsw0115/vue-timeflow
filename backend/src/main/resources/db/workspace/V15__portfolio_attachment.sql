-- 포트폴리오 항목에 붙이는 PDF·이미지 파일을 저장한다(PR-26 ②). 본문은 이 표에만 두고 feature_file과 섞지 않는다.
-- portfolio_id는 feature_record의 포트폴리오 항목 ID다. ID 형식이 위치마다 달라 FK는 두지 않고, 항목을 지울 때 서비스가 함께 지운다.
CREATE TABLE IF NOT EXISTS portfolio_attachment (
    id VARCHAR(26) NOT NULL PRIMARY KEY,
    owner_id VARCHAR(36) NOT NULL,
    portfolio_id VARCHAR(26) NOT NULL,
    name VARCHAR(200) NOT NULL,
    media_type VARCHAR(20) NOT NULL,
    size_bytes INT NOT NULL,
    sha256 CHAR(64) NOT NULL,
    content MEDIUMBLOB NOT NULL,
    shared TINYINT(1) NOT NULL DEFAULT 0,
    created_at VARCHAR(40) NOT NULL,
    INDEX ix_portfolio_attachment_owner_item (owner_id, portfolio_id),
    INDEX ix_portfolio_attachment_item (portfolio_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
