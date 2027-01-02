-- 신고된 선배 글과 답글을 가린 때(UTC). 30일 동안 쓴 사람에게만 보이고 만료는 읽을 때 정한다.
ALTER TABLE mentor_post ADD COLUMN hidden_at DATETIME(6) NULL;
ALTER TABLE mentor_reply ADD COLUMN hidden_at DATETIME(6) NULL;
-- 선배 신고를 받은 때의 제목과 본문이다. 처리를 마치거나 쓴 사람의 자료를 지울 때 비운다.
ALTER TABLE mentor_report ADD COLUMN reported_title VARCHAR(100) NULL;
ALTER TABLE mentor_report ADD COLUMN reported_body VARCHAR(5000) NULL;
