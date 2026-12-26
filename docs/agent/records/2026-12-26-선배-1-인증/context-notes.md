# 결정·근거·인수인계 메모

- 결정: DEC-200~DEC-203(설계 12). 실행 기록: RUN-352~RUN-354(dev-docs 07). 남은 일: IMP-093·IMP-094(backlog).
- DB: 이미 떠 있던 개발 컨테이너는 다시 만들거나 멈추지 않았다. 같은 MySQL에 확인 전용 DB와 계정을 만들어 쓰고 확인 뒤 지웠다. Redis는 다른 DB 번호를 썼다.
- DB 문서: 개발 DB에는 V17·V18이 없어, 스키마와 Flyway 이력만 복사한 임시 컨테이너(사용자 자료 없음)를 최신으로 올려 다시 캡처했다. 다시 생성해도 손으로 쓴 설명이 남도록 `docs/database/current-database-notes.json`을 생성기가 합친다.
- API 목록: `api-inventory.mjs --check`가 선배 경로가 빠져 FAIL이라 `docs/api/current-api-inventory.md`를 다시 만들었다.
- backlog의 중복 IMP-078·080·081을 하나씩으로 합쳤다(080은 ④⑫⑬⑯ 완료가 있는 쪽, 078은 두 사본의 내용을 모두 남김). 설계 17의 낡은 '병합 전' 표기를 고쳤다.
- 다음 작업: 전체 검토 → 푸시 → main PR(병합은 사용자).
