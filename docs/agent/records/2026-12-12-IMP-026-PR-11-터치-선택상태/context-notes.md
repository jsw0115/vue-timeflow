# 결정·근거·인수인계 메모

- 현재 확인된 구현/설정: 브랜치 `feat/imp026-pr11-touch-selection`(base `c427817`)에 구현 커밋 6개가 있다. 터치 대상 3곳(공수 숫자 칸, 할 일 완료 체크, 캔버스 열 이동 버튼)과 선택 상태 통일(`styles.css`·`interaction.css`·`RepeatSettings.vue`·`chat.css`)을 고쳤고, 새 테스트 `touch-targets-imp026.test.mjs`·`selection-state-q33.test.mjs`를 더했다. `DESIGN.md`는 수정하지 않았다.
- 선택한 대안/이유:
  - 완료 체크 색과 내비게이션 현재 위치는 Q-33 선택 상태 통일에서 뺐다. 완료 체크는 7a의 "완료·개수는 foreground" 결정 영역이고, 내비게이션은 위치 표시이지 선택 컨트롤이 아니다.
  - 개수 배지는 foreground를 유지했다(07a 결정 그대로). 선택된 태그 칩 안의 개수 글자만 accent로 두고 `opacity:.75`를 없앴다. 불투명도가 있으면 accent-soft 위에서 4.5:1이 안 나왔다(`b3a49c9`).
  - 공수 숫자 칸의 근본 원인: `.row input`(17px 완료 원: 폭·높이·1.5px 테두리·50% 모서리)이 `.labor-input`을 모든 너비에서 17px 원으로 덮고 있었다. 휴대폰만 키우면 데스크톱의 같은 문제가 남으므로 `.row .labor-input`으로 되돌리는 규칙을 데스크톱까지 적용했다(`18c9ae9`). 그 위에 휴대폰(600px 이하) `min-height:44px`와 폭 72px(`29c098d`).
  - 할 일 완료 체크는 `.check-hit` 감싸개로 누르는 영역만 44×44로 넓히고 음수 여백으로 줄 높이를 늘리지 않았다. 감싸개 안의 점은 `label @click.stop`이라 상세가 열리지 않는다.
  - 루틴 목록(`/routines`) 완료 체크(`69a7f8f`): 줄에 "상세로 가는 누름"이 없고 label 전체가 체크라서 `.check-hit` 대신 label 높이를 키웠다. `.routine-grid > label{min-height:44px;margin-block:-11px}`로 22.4→44px(390·320·1440), 음수 위아래 여백으로 줄 높이를 유지(390 128.2→127.8, 1440 48→48), 가로 넘침 없음. 홈·플래너 위젯 줄은 이미 51px·73px라 두었다.
  - 캔버스 이동 버튼은 `(hover: none), (pointer: coarse)`에서 항상 보이고 44px, 마우스에서는 평소 숨김·hover·`:focus-within`에서 보임.
- 오탐/예외와 근거·승인 상태: 보안 점검 N/A(입력·인증·권한·쿼리 변경 없음). `design-tokens.test.mjs`의 `ACCENT_FILL_ALLOWED`에 `.switch.on`을 추가했다(켜짐 표시를 accent로 되돌린 것이 Q-33 결정 범위, 승인: 2026-12-12 사용자 결정).
- 다음 작업·미확인(10 7-2절 후속): `chat.css`의 `.chat-tag-cloud button[aria-pressed=true]`(foreground 테두리)·`.chat-filters button[aria-pressed=true]`(surface 배경) 통일 여부. aria 상태가 없는 선택 컨트롤 5개(`domain-tabs`·`density-picker`·`policy-row`·`cat-compare`·`tag-chip`). 할 일 줄의 제목 누름이 완료를 바꾸는 것(DEC-42와 다름)과 휴대폰에서 빈 곳 누름이 상세를 열지 않는 것(둘 다 기존 동작). `i18n-dictionary.test.mjs` 경로 공백 문제. `.omd/preferences.md` pending 18건(`/omd-learn`).
- 마지막 실행 명령·종료 코드·증거 경로: verification.md. 브라우저 측정 스크립트는 작업 폴더 밖 임시 파일이라 저장소에 증거 파일이 없다.
- 완료한 체크리스트 항목과 남은 작업: checklist.md 전부 완료. 남은 작업은 위 후속과 `main` 병합(사용자 확인 필요).
- 중단 원인과 재개 시 첫 명령: 중단 없음. 재개한다면 `cd frontend && node --test --test-concurrency=1 tests/touch-targets-imp026.test.mjs tests/selection-state-q33.test.mjs`.
- 사용자 변경과 자체 변경 구분: 작업 시작 시 미추적 파일은 `screenshots/` 하나였고 건드리지 않았다. 나머지는 모두 이 작업의 변경이다.
