-- 선배 인증 신청·증빙과 선배 프로필을 전용 표에 둔다. 증빙 본문은 feature_file과 섞지 않는다(첨부 목록·백업 내보내기가 그 표를 읽는다).
-- 기존 표는 바꾸지 않는다. ID 형식·정렬 규칙이 위치마다 달라 FK는 두지 않는다(db/workspace/README.md). 시각은 UTC다.
CREATE TABLE IF NOT EXISTS mentor_application (
    id VARCHAR(26) NOT NULL PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL,
    status VARCHAR(10) NOT NULL,
    method VARCHAR(10) NOT NULL,
    company VARCHAR(80) NOT NULL,
    job_group VARCHAR(10) NOT NULL,
    years_band VARCHAR(10) NOT NULL,
    reject_reason VARCHAR(500) NULL,
    reviewer_id VARCHAR(36) NULL,
    created_at DATETIME(6) NOT NULL,
    decided_at DATETIME(6) NULL,
    expires_at DATETIME(6) NULL,
    revoked_at DATETIME(6) NULL,
    purged_at DATETIME(6) NULL,
    version BIGINT NOT NULL DEFAULT 0,
    INDEX ix_mentor_application_user (user_id, status),
    INDEX ix_mentor_application_status (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS mentor_evidence (
    id VARCHAR(26) NOT NULL PRIMARY KEY,
    application_id VARCHAR(26) NOT NULL,
    name VARCHAR(200) NOT NULL,
    media_type VARCHAR(20) NOT NULL,
    size_bytes INT NOT NULL,
    content MEDIUMBLOB NOT NULL,
    INDEX ix_mentor_evidence_application (application_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 작성 중(DRAFT)에는 소개 같은 값이 비어 있을 수 있다
CREATE TABLE IF NOT EXISTS mentor_profile (
    user_id VARCHAR(36) NOT NULL PRIMARY KEY,
    employment VARCHAR(10) NULL,
    job_sub VARCHAR(40) NULL,
    industry VARCHAR(40) NULL,
    company_size VARCHAR(10) NULL,
    intro VARCHAR(1000) NULL,
    topics VARCHAR(200) NULL,
    show_company BOOLEAN NOT NULL DEFAULT FALSE,
    show_employment BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(10) NOT NULL DEFAULT 'DRAFT',
    version BIGINT NOT NULL DEFAULT 0,
    updated_at DATETIME(6) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
