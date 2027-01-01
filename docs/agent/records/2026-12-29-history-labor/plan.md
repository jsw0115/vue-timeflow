# 작업 계획

- 요청: 시연 화면이던 루틴 히스토리(`/routines/history`), 업무 히스토리(`/work/history`), 공수 계산(`/work/labor`)을 계정 자료로 바꾸고 메뉴에 다시 올린다(DEC-258~DEC-261).
- 계획·설계 원문: [구현 계획](../../../superpowers/plans/2026-12-29-history-labor.md), [설계](../../../superpowers/specs/2026-12-29-history-labor-design.md).
- 현재 확인한 사실: 기준 `7ae63f4b`에서 세 화면은 고정 예시를 보이고 `MENU_STATUS`로 숨겨져 있었다. 루틴 이력 API와 업무일지 집계(`summarize`)는 이미 있었다.
- 범위/제외: 새 표와 마이그레이션 없음. `AccountPurge`, `SettingsService`, `BackupService`, `ScheduleService`, 라우터, `workPrivacy.js`, `workRecord.mjs`, `RecordSave.vue`는 바꾸지 않는다. 인수인계 문서 고치기, 팀 공수, 서버 집계 API는 제외.
- 성공 기준: 설계 9절의 수용 기준 11개.
- 보안 관련 ID/검증: 입력 검증, 소유자 확인, 오류 응답, 개인정보, DOM 출력, 파일 내보내기([보안 검토](security-checklist.md)).
- 접근성 대상/검증: 표·칸·창·저장 안내의 이름과 포커스. 자동 시험까지 했고 실제 화면은 따로 확인한다.
- 사용자 요청으로 이미 허용된 작업과 추가 확인이 필요한 작업: 작업 브랜치 커밋까지. 푸시·PR은 총괄 작업자, 병합·배포는 사용자 확인이 필요하다.
