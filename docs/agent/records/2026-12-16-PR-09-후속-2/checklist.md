# 작업 체크리스트

- [x] 실제 소스·변경 상태 확인(시작 시 main `f68c8d4`, 추적 안 되는 `graphify-out/`·`screenshots/`만 있음)
- [x] 작업 1 서버(`a8ffb0f`·`045c43a`): DEC-80 READ_COMMITTED, DEC-81 되살리기, 쉬는 날 검사 조회 묶기(7개 이하 날짜별·8개 이상 한 번), 경합 스크립트. 검토 APPROVED(수정 1회차 뒤 재검토 APPROVED)
- [x] 작업 2 API 문서·한도 문구(`0a362f8`): `operationNotes`, 루틴 저장 400, 알림 삭제 설명, `actionErrorText`의 400 문구. 검토 APPROVED
- [x] 작업 3 화면(`52796ad`): `readOne`·`needsRoutineLookup`, 옛 안내 지우기, 낡은 행 배지 정렬. 검토 APPROVED
- [x] 실제 MySQL·브라우저 확인 M1~M8(경합 스크립트는 수정본 틈 0, 한 줄을 지운 판은 30/30 틈)
- [x] 문서 갱신: 설계 12 DEC-80~DEC-82(v2.9), dev-docs 01(v1.92)·07(v1.132, RUN-313)·09(v1.79)·10(v1.96)·README(v1.125), backlog IMP-036·IMP-035 고침 표시와 IMP-037 등록, 최종 리뷰 뒤 07 v1.133·10 v1.97·12 v2.10·README v1.126과 계획 문서의 정정 한 줄
- [x] `python3 scripts/docs/verify_documentation.py`·`python3 -B scripts/verify_agent_kit.py` 종료 코드 0(verification.md)
- [x] 최종 전체 리뷰(`f68c8d4..bec1e76`, opus, 2026-12-16): Critical 0, Important 2, Minor 여러 건, 판정 "수정 후 병합 가능"
- [x] 최종 리뷰 수정: `b31d88d`(되살리기 직전 재조회, 경합 스크립트 보강), `7036f29`(틀린 "첫 100개" 주석·시험 제목, 생성기 공백)
- [x] 최종 리뷰 수정의 범위 재검토: APPROVED(Critical·Important 없음)
- [x] 수정 뒤 전체 검증 스크립트(`verify.sh`) 재실행: 종료 코드 0(백엔드 471개 PASS, 프런트 662/662, 빌드·API 계약·문서·지침 검사 종료 코드 0)
- [ ] 푸시·PR·병합(요청 없음, 하지 않음)
- [ ] backlog IMP-037 항목 처리(남음)
