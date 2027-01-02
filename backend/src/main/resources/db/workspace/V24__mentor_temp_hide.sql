-- 선배 신고를 받은 때의 제목과 본문이다. 처리를 마치거나 쓴 사람의 자료를 지울 때 비운다.
ALTER TABLE mentor_report ADD COLUMN reported_title VARCHAR(100) NULL;
ALTER TABLE mentor_report ADD COLUMN reported_body VARCHAR(5000) NULL;
