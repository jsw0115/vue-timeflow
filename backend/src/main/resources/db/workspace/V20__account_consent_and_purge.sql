-- 가입할 때 동의한 약관·처리방침의 판과 시각(UTC), 탈퇴한 계정의 자료를 지운 시각(UTC)을 더한다(IMP-101·IMP-102). 기존 계정은 모두 NULL로 남는다.
ALTER TABLE users ADD COLUMN terms_ver VARCHAR(20) NULL;
ALTER TABLE users ADD COLUMN privacy_ver VARCHAR(20) NULL;
ALTER TABLE users ADD COLUMN agreed_utc DATETIME(6) NULL;
ALTER TABLE users ADD COLUMN purged_utc DATETIME(6) NULL;
