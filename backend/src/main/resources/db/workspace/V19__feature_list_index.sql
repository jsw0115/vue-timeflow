-- 기록 목록을 최근에 만든 순서로 한 쪽씩 읽을 때 계정의 기록 전체를 정렬하지 않게 색인을 더한다(IMP-099). 기록은 바꾸지 않는다.
CREATE INDEX ix_feature_owner_created ON feature_record (owner_id, kind, created_at DESC, record_id);
