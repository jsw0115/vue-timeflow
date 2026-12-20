# 작업 계획

- 요청: confirm() → tbConfirm 이전의 다음 묶음 A(공유·소셜, `views/share/*` 12곳). 확인 문구는 질문형 제목·무엇이 사라지는지·되돌릴 수 있는지를 서버 동작을 확인해 쓴다.
- 현재 확인한 사실: 12곳은 FriendsView 4, GroupDetailView 5, ShareGroupsView 1, SharedFilesView 2. 서버 동작은 `SocialService`·`ShareController`·`AttachmentController`를 읽어 호출별로 확인했다(context-notes 표).
- 범위/제외: 4개 화면과 영어 사전, DESIGN.md의 남은 개수. 서버·API·DB는 바꾸지 않았다. 커뮤니티·업무·경력·일정·개인 묶음, `ProfileModal`의 차단 문구는 제외.
- 성공 기준: 4화면에 `confirm()` 없음, 호출 12곳이 `tbConfirm`, 함수 async, 취소하면 서버 호출 없음, 영어 사전 포함, 320·768·1440px에서 Esc 닫기·포커스 복귀.
- 보안 관련 ID/검증: 입력·인증·소유권·쿼리 변경 없음. 확인 방식만 바뀌어 N/A(서버 권한 검사는 그대로).
- 접근성 대상/검증: `TbDialog`의 alertdialog 역할, 처음 포커스, 포커스 가두기, Esc, 포커스 복귀, 버튼 44px.
- 사용자 요청으로 이미 허용된 작업과 추가 확인이 필요한 작업: 로컬 커밋까지 허용. 푸시·병합·배포는 사용자가 말할 때만.
