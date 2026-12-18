# 작업 체크리스트

- [x] 실제 소스·변경 상태 확인 (기준 main `9638897`, PR #16 병합 확인)
- [x] 구현 계획·영향 분석 ([계획](../../../superpowers/plans/2026-12-18-pr09-followup-6.md))
- [x] 최소 변경 구현 (`c7b49c2`·`16b23f2`·`cf53068`, 서버·API·Flyway·의존성 변경 없음)
- [x] 관련 SW 49·웹 28·OWASP 체크: 새 입력·권한·DB 조회가 없어 N/A
- [ ] UI라면 KWCAG 2.2 확인: 1280·390px·키보드·포커스는 브라우저로 확인(PASS). 320px·200% 확대·화면 낭독기는 NOT_RUN. 버튼 높이 42px는 REVIEW
- [x] 테스트/실제 증빙 기록 (verification.md, 07 RUN-317)
- [x] 작업별 리뷰 (Task 1 승인, Task 2의 Important 1건 `cf53068`에서 수정 뒤 재검토 승인)
- [x] 최종 전체 브랜치 리뷰(opus, With fixes): Important 1(문서·verify 미완)은 이 기록으로 처리, Important 1(`migrationEntry().adopt`, 기존 결함)은 IMP-041 (a-1)로 기록, Minor는 IMP-041 (e)로 기록
- [ ] 이력 읽기 실패 때 PUT 미전송, 삭제 루틴의 이력 미읽음 404 경로, 실제 오클랜드 계정의 브라우저 확인: NOT_RUN
- [x] 기존 사용자 변경 보존 확인, 자체 검증 변경만 커밋 (`screenshots/`·`graphify-out/` 제외)
- [x] 중단·재개를 위한 마지막 결과와 다음 작업 기록 (context-notes.md)
