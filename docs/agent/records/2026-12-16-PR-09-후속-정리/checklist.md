# 작업 체크리스트

- [x] 실제 소스·변경 상태 확인(시작 시 main `ba8e233`, 추적 안 되는 `graphify-out/`·`screenshots/`만 있음)
- [x] 구현 계획·영향 분석(계획 문서, 사전 점검표는 작업 폴더 밖 SDD 장부에 있었고 저장소에 남지 않는다)
- [x] 최소 변경 구현: 서버 `3a19af7`·`668b195`, 프런트 모듈 `b7e37dc`, 화면 `5e80566`·헤더 패널 줄바꿈 수정 `3459728`. Flyway 없음, 새 의존성 없음
- [x] 관련 SW 49·웹 28·OWASP 체크: 이번 변경에 해당하는 항목만 점검(verification.md 보안). 나머지는 NOT_RUN
- [x] UI라면 KWCAG 2.2 확인: 해당 항목만(verification.md). 화면 낭독기는 NOT_RUN
- [x] 테스트/실제 증빙 기록: verification.md, 07 RUN-312
- [x] 문서 갱신: 설계 12 DEC-78·DEC-79(v2.7), dev-docs 10(v1.94)·07(v1.130)·09(v1.77)·README, backlog IMP-035 고침 표시와 IMP-036 등록
- [x] 기존 사용자 변경 보존 확인(추적 안 되는 `graphify-out/`·`screenshots/`는 건드리지 않음). 검증한 자체 변경만 의미 단위로 커밋, 푸시 안 함
- [x] 중단·재개를 위한 마지막 결과와 다음 작업 기록(context-notes.md)
- [x] 최종 전체 리뷰(`ba8e233..HEAD`, opus, 2026-12-16): Critical 0, Important 2(알림 건너뛰기 경로의 REPEATABLE READ 틈 → 이 브랜치의 수용 위험으로 판정, 증빙 없는 동시성 PASS 서술 → 이 수정에서 REVIEW로 정정), Minor 4(2건 문서에서 정정, 2건 backlog IMP-036 (10)(11)로 이동)
- [x] 최종 리뷰 반영 수정(96dcf7c)의 범위 재검토: APPROVED, Critical·Important 없음
- [x] `bash .claude/skills/timeflow-dev-cycle/scripts/verify.sh`를 HEAD `ccfae6f`에서 실행(결과는 verification.md 표, 백엔드는 간헐 실패 1건으로 REVIEW)
- [ ] 푸시·PR·병합(요청 없음, 하지 않음)
- [ ] backlog IMP-036 항목 처리(남음)
