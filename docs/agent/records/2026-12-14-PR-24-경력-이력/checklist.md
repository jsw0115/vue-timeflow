# 작업 체크리스트

- [x] 실제 소스·변경 상태 확인(브랜치 feat/pr-24-career-history, 사용자의 graphify-out·screenshots는 그대로)
- [x] 구현 계획·영향 분석(설계·계획 문서)
- [x] 최소 변경 구현(3d8cad8, cdd5fdb, 607ea76, cfd1dfe)
- [x] 관련 보안 점검(소유권·입력 거부: CareerHistoryTest, FeatureHttpTest)
- [ ] UI라면 KWCAG 2.2 확인(키보드·누르는 높이·지우기 뒤 포커스만 확인. 200% 확대·화면 낭독기 NOT_RUN)
- [x] 테스트/실제 증빙 기록(verification.md, 07 RUN-304)
- [x] 기존 사용자 변경 보존 확인, 자체 검증 변경만 의미 단위 커밋
- [x] 중단·재개를 위한 마지막 결과와 다음 작업 기록(context-notes.md)
- [x] 새 리뷰어의 전체 diff 검토, 지적 수정(4e3c49b·FD-85·증빙 출처), verify.sh(백엔드 간헐 실패는 verification.md)
- [ ] 푸시·PR
