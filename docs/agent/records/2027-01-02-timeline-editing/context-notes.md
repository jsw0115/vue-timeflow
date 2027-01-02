# 결정과 근거

- 계획과 설계가 다른 점은 [구현 계획](../../../superpowers/plans/2027-01-02-timeline-editing.md)의 '설계와 다른 점' 표를 따른다.
- 사용자가 겪는 결정은 [설계 12](../../../design/12-decisions-and-open-issues.md)의 DEC-475~DEC-477에 적었다.
- 몸짓 처리는 `DayTimeline.vue`가 아니라 `features/planner/timelineGestures.mjs`에 뒀다. 포인터 캡처 대신 `window` 리스너(캡처 단계)를 쓴다.
- 저장 함수 입력에서 날짜를 빼면 보내기 직전 원본의 날짜를 쓴다(시트는 날짜를 바꾸지 않는다).
- 저장 중 시각 입력은 `disabled` 대신 `readonly`, 확대 끝 단계 버튼은 `aria-disabled`다(포커스를 잃지 않게).
- 확대·"계획 추가" 줄은 "계획/실제" 머리 위에 뒀다.
- 앞 설계에서 고칠 문장 5건은 모두 이미 반영돼 있다(2027-01-02 확인): 기록 보강 설계 94·95·166·169행, 사람 연결 설계 177행, `docs/ui-redesign/COMPONENT_SPECIFICATION.md` 411·417행.
