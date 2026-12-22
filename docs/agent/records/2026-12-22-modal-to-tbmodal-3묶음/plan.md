# 작업 계획

- 요청: `Modal.vue` → `TbModal` 묶음 3(짧은 폼·결정 17곳). 커밋까지, 푸시·PR 없음.
- 현재 확인한 사실: 시작할 때 묶음 2(`feat/modal-to-tbdialog-2`, 404c07d)가 `origin/main`에 병합되지 않아 그 브랜치 위에 `feat/modal-to-tbdialog-3`을 만듦. 작업 중 사용자 요청으로 묶음 2는 PR #38을 만듦(병합 전).
- 대상 17곳(소스를 보고 다시 분류, 기록에는 개수만 있었음):
  - 설정 카테고리 추가·수정, 프로젝트 캔버스 카드, 플래너 템플릿, 일정 템플릿, 공수 항목 추가
  - 관리자 환불 거절, 역할, 문의 답변
  - 메모 "할 일로 변환", 루틴 "쉬는 날"
  - 챌린지 만들기·기록 공개 동의·인증, 가입 거절
  - 파일 올리기, 다운로드 기간 설정, 그룹 만들기
- 남는 `Modal.vue` 26곳:
  - 묶음 4(15): PortfolioBundlePanel, CareerActivities, JobApplications, CareerDocs 2, AdminContent, AdminNotices, 메모 수정, 루틴 수정, EventList, WorkWiki, Wbs, WorkRecords, AccountAddressBook, RescheduleDialog
  - 묶음 5(11): LocalMigrationPrompt, NoticeBanner, SidePanel, OutboxLogoutDialog, ProfileModal, PostComposer, MemberManage, Friends, GroupDetail, NewConversationDialog, CommunityCreateModal
- 범위/제외: 17곳 이전과 그에 딸린 모양·동작. 남은 26곳, 백엔드, API는 제외.
- 성공 기준: 호출 수 TbModal 36·Modal 26, 닫기 3종·Tab·복귀, 작성 중 닫기 확인, 320/768/1440 넘침 0, 누를 곳 44px, 저장 중 닫기·중복 제출 차단, 늦은 응답이 다른 대상에 적용되지 않음.
- 보안 관련 ID/검증: 해당 없음(권한·API·서버 입력 처리 변경 없음).
- 접근성 대상/검증: 키보드, 초점 순서·복귀, 대상 크기. 브라우저로 확인.
- 허용된 작업: 격리 개발 DB·백엔드·Vite 실행, 커밋.
