# 작업 체크리스트

- [x] 실제 소스·변경 상태 확인: 고치기 전 두 플랫폼에서 목표 8가지를 재현했다(context-notes.md)
- [x] 구현 계획·영향 분석
- [x] 최소 변경 구현: `ac4fe57e` ~ `0cdaac89`
- [x] 관련 보안 점검: 임시 파일, 문서 출력, 파일 이름, 평문 통신(verification.md의 보안). 정식 진단은 NOT_RUN
- [x] 접근성: 가림, 대비, 낭독 영역만 봤다. KWCAG 2.2 전체 진단은 NOT_RUN
- [x] 테스트/실제 증빙 기록(07 RUN-339, verification.md)
- [x] 기존 사용자 변경 보존 확인, 자체 검증 변경만 의미 단위로 커밋
- [x] 마지막 결과와 다음 작업 기록(context-notes.md의 다음 작업, backlog IMP-075)
