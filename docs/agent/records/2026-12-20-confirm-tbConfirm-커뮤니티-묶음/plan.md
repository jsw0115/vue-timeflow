# 작업 계획

- 요청: confirm() → tbConfirm 이전의 묶음 B(커뮤니티, `views/community/*` 8곳 / 6파일). 서버 동작을 확인해 질문형 제목·사라지는 것·되돌릴 수 있는지를 쓴다.
- 현재 확인한 사실: 8곳은 ChallengeView 1, CommunityBoardView 1, CommunityFeedView 2, CommunityHomeView 2, JoinRequestView 1, MemberManageView 1. 서버는 `ChallengeService.leave`, `SocialService.removeMember`·`deletePost`, `FeatureStore.delete`를 읽어 확인했다(context-notes 표).
- 범위/제외: 6화면, 영어 사전, 시험, DESIGN.md 개수. 백엔드·API·DB 변경 없음. 업무·경력·일정·개인 묶음은 제외.
- 성공 기준: 6화면에 `confirm()` 없음, 8곳이 `tbConfirm`, 함수 async, 취소하면 서버 호출 없음, 영어 사전 포함, 320·768·1440px에서 Esc 닫기·포커스 복귀·Tab 가두기.
- 보안 관련 ID/검증: 입력·인증·소유권·쿼리 변경 없음 → N/A(서버 권한 검사는 그대로).
- 접근성 대상/검증: `TbDialog`의 alertdialog/dialog 역할, 처음 포커스, 포커스 가두기, Esc, 포커스 복귀, 버튼 44px.
- 사용자 요청으로 이미 허용된 작업과 추가 확인이 필요한 작업: 로컬 커밋까지 허용. 푸시·병합·배포·PR은 사용자가 말할 때만.
