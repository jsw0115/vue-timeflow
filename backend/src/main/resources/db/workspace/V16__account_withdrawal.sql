-- 회원 탈퇴 신청 시각(UTC)을 더한다(DEC-140, 2026-12-23 사용자 승인). NULL이면 신청하지 않은 계정이고, 신청 뒤 30일이 지나면 서버가 계정을 닫힌 것으로 본다. 기존 계정은 NULL로 그대로 둔다.
ALTER TABLE users ADD COLUMN wd_req_utc DATETIME(6) NULL;
