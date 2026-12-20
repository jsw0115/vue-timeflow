# 작업 계획

- 요청: `window.confirm()` → `tbConfirm()` 이전의 다음 묶음 E(일정·개인, 14곳/12파일). 대상은 ProfileModal, OutboxPanel, DiaryEntryView, DdayManageView, EventListView, EventTemplatesView, FocusView, MemoInboxView, MoneyLogView, PlannerTemplatesView, ProjectCanvasView(3), RoutineListView.
- 현재 확인한 사실: main(de97c83)에 #31·#32·#33이 병합돼 있고 남은 호출은 28곳/24파일이었다. DESIGN.md에 "확인 창" 행이 둘 남아 있었다(커뮤니티 기준·공유소셜 기준). 서버·저장 동작은 호출마다 소스로 확인했다(context-notes.md).
- 범위/제외: 12개 화면, 공통 문구 도우미 `features/records/deleteNotice.mjs`, EN 사전, 시험 `confirm-personal.test.mjs`, DESIGN.md. 백엔드·API 변경 없음. 업무·경력 묶음(14곳/12파일)은 제외.
- 성공 기준: 14곳이 tbConfirm, 시험 RED→GREEN, 전체 시험·빌드·문서 검사 통과, 브라우저에서 호출별 Esc·포커스 복귀·Tab 가두기·취소 시 서버 호출 없음·실행 결과 확인.
- 보안 관련 ID/검증: 입력·인증·소유권·쿼리 변경 없음(N/A).
- 접근성 대상/검증: 대화상자 역할, 포커스 가두기·복귀, 터치 높이 44px, 가로 넘침 없음(자동 측정).
- 사용자 요청으로 이미 허용된 작업과 추가 확인이 필요한 작업: 로컬 커밋까지 허용. 푸시·PR은 사용자가 말할 때만.
