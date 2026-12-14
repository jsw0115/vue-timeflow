# 작업 체크리스트

- [x] 실제 소스·변경 상태 확인
- [x] 구현 계획·영향 분석 — 계획 문서
- [x] 최소 변경 구현 — 작업 1~4 커밋, BUG-019 수정
- [x] 관련 SW 49·웹 28·OWASP 체크 — 소유권·입력 검사만 골라 확인(verification.md). 전체 항목 점검은 하지 않음
- [x] UI KWCAG 2.2 확인 — 키보드·포커스·누르는 높이만. 누르는 높이는 묶음 화면 44px 확인(다른 편집 창의 40·41px는 IMP-031), 화면 낭독기·확대 NOT_RUN
- [x] 테스트/실제 증빙 기록 — verification.md, 07 RUN-305
- [x] 기존 사용자 변경 보존, 자체 변경만 커밋 — `graphify-out/`·`screenshots/`는 건드리지 않음
- [x] 중단·재개를 위한 마지막 결과와 다음 작업 기록 — context-notes.md
- [ ] 전체 diff 최종 검토, `verify.sh`, 푸시, PR 생성
