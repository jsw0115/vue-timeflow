-- 선배 팁·질문의 글, 답변·댓글, 도움됐어요, 신고, 규칙 동의를 담는다. 시각은 UTC다.
-- 기존 표는 바꾸지 않고 FK도 두지 않는다(db/workspace/README.md).
CREATE TABLE IF NOT EXISTS mentor_post (
    id VARCHAR(26) NOT NULL PRIMARY KEY,
    kind VARCHAR(10) NOT NULL,
    author_id VARCHAR(36) NOT NULL,
    anonymous BOOLEAN NOT NULL DEFAULT FALSE,
    title VARCHAR(100) NOT NULL,
    body VARCHAR(5000) NOT NULL,
    topic VARCHAR(20) NOT NULL,
    job_group VARCHAR(10) NOT NULL,
    status VARCHAR(10) NOT NULL,
    accepted_reply_id VARCHAR(26) NULL,
    created_at DATETIME(6) NOT NULL,
    edited_at DATETIME(6) NULL,
    version BIGINT NOT NULL DEFAULT 1,
    INDEX ix_mentor_post_list (status, kind, created_at),
    INDEX ix_mentor_post_author (author_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS mentor_reply (
    id VARCHAR(26) NOT NULL PRIMARY KEY,
    post_id VARCHAR(26) NOT NULL,
    author_id VARCHAR(36) NOT NULL,
    kind VARCHAR(10) NOT NULL,
    body VARCHAR(5000) NOT NULL,
    status VARCHAR(10) NOT NULL,
    created_at DATETIME(6) NOT NULL,
    edited_at DATETIME(6) NULL,
    version BIGINT NOT NULL DEFAULT 1,
    INDEX ix_mentor_reply_post (post_id, created_at),
    INDEX ix_mentor_reply_author (author_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS mentor_helpful (
    target_kind VARCHAR(10) NOT NULL,
    target_id VARCHAR(26) NOT NULL,
    user_id VARCHAR(36) NOT NULL,
    PRIMARY KEY (target_kind, target_id, user_id),
    INDEX ix_mentor_helpful_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 프로필 신고의 대상 ID는 계정 ID라 36자다
CREATE TABLE IF NOT EXISTS mentor_report (
    id VARCHAR(26) NOT NULL PRIMARY KEY,
    target_kind VARCHAR(10) NOT NULL,
    target_id VARCHAR(36) NOT NULL,
    reporter_id VARCHAR(36) NOT NULL,
    reason VARCHAR(20) NOT NULL,
    status VARCHAR(10) NOT NULL,
    handler_id VARCHAR(36) NULL,
    action VARCHAR(10) NULL,
    author_checked_by VARCHAR(36) NULL,
    author_checked_at DATETIME(6) NULL,
    created_at DATETIME(6) NOT NULL,
    handled_at DATETIME(6) NULL,
    CONSTRAINT uq_mentor_report UNIQUE (target_kind, target_id, reporter_id),
    INDEX ix_mentor_report_status (status, created_at),
    INDEX ix_mentor_report_reporter (reporter_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS mentor_rules_agreement (
    user_id VARCHAR(36) NOT NULL PRIMARY KEY,
    agreed_at DATETIME(6) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
