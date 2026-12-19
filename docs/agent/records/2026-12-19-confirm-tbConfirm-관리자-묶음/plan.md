# 계획
- 작업: `window.confirm()` 이전 첫 묶음 = 관리자 화면 4개(사용자·공지·콘텐츠·커뮤니티 관리) 5곳을 `tbConfirm()`으로 바꾼다. 문구는 질문형 제목 + 무엇이 사라지고 되돌릴 수 있는지 + 행동 이름. tr() 사전을 같은 변경에서 고친다.
- 묶음 선택 근거(사용자가 "추천대로"): 영향 범위가 가장 작고(4개 파일), 삭제가 DB의 영구 삭제(`FeatureStore.delete`)라 파괴적 확인의 효과가 가장 분명하다.
- 같이 고침: `portfolioAttachmentActions.remove`가 `!ask()`로 Promise를 참으로 읽어 tbConfirm으로 바꾸면 취소해도 지워지는 함정. `await`로 고침(이 화면은 아직 window.confirm이라 지금은 동작 변화 없음).
