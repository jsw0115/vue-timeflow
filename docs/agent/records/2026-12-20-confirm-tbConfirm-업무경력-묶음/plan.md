# 작업 계획

- 요청: `window.confirm()` → `tbConfirm()` 이전의 마지막 묶음 D(업무·경력, 14곳/12파일). 대상은 WorkWikiView(2), CareerDocsView(2), WbsView, LaborReportView, JobApplicationsView, CareerActivitiesView, WorkRecords, ProjectReportPanel, PortfolioBundlePanel, PortfolioAttachmentPanel, DocumentVersionPanel, CareerHistoryPanel.
- 현재 확인한 사실: 일정·개인 묶음(E)이 아직 origin/main(de97c83)에 병합되지 않아, 이 브랜치(`feat/confirm-to-tbconfirm-work`)는 E 브랜치(14d189d) 위에 쌓았다. 남은 호출 14곳/12파일을 grep으로 확인했다. 서버·저장 동작은 호출마다 소스로 조사했다(context-notes.md).
- 범위/제외: 12개 파일, EN 사전, 시험 `confirm-work.test.mjs`, 옛 문자열을 단언하던 기존 시험 4개의 최소 수정, DESIGN.md. 백엔드·API 변경 없음. 공통 문구 도우미 `deleteNotice.mjs`는 앞 묶음 것을 재사용.
- 성공 기준: 14곳이 tbConfirm, 시험 RED→GREEN, 전체 시험·빌드·문서 검사 통과, 브라우저에서 호출별 Esc·포커스 복귀·Tab 가두기·취소 시 서버 호출 없음·실행 결과 확인, DESIGN.md "확인 창" 행을 "모든 confirm()이 tbConfirm()"으로 확정.
- 보안 관련 ID/검증: 입력·인증·소유권·쿼리 변경 없음(N/A).
- 접근성 대상/검증: 대화상자 역할, 포커스 가두기·복귀, 터치 높이 44px, 가로 넘침 없음(자동 측정).
- 사용자 요청으로 이미 허용된 작업과 추가 확인이 필요한 작업: 로컬 커밋까지 허용. 푸시·병합·PR은 사용자가 말할 때만.
