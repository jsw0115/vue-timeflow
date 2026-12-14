# 결정·근거·인수인계 메모

- 현재 확인된 구현/설정: 브랜치 `fix/pr11-imp026-followup`(base `cb0676e`). 구현 커밋 `eaf1d57`(선택 상태 속성), `5836c8b`(루틴 label), `7bcb565`(i18n 테스트 경로), `90db0fd`(리뷰 수정: compact 밀도·눌림 높이).
- 선택한 대안/이유:
  - 보기를 바꾸는 `.domain-tabs`·`.cat-compare`는 `aria-pressed`. 값 하나를 고르는 `.density-picker`·`.policy-row`는 `radiogroup`/`radio`/`aria-checked`. `role="radio"`는 화살표 키 동작을 약속하므로 `utils/radioKeys.mjs`와 roving `tabindex`를 함께 넣었다. 되돌리려면 역할 속성만 바꾸면 된다.
  - 루틴 label은 "좁은 화면에서만 음수 margin"만으로는 1440의 짧은 제목이 22.4px이 돼 40px에 못 미친다. 그래서 `align-self:stretch`로 줄 높이를 채우고, 여러 단으로 쌓이는 1000px 이하에만 11px 여백·음수 margin을 남겼다.
  - 문서의 "2줄 제목"은 68.2px 줄뿐 아니라 "2줄 이상이면 줄이 줄었다"는 문장도 3줄로 고쳤다. 이전 `min-height` 규칙을 브라우저에 주입해 재 보니 1440에서 2줄 제목은 48px 그대로, 3줄만 70.6→48.6px였다.
  - 작업 리뷰가 600px 이하 compact의 2px 겹침을 찾았다. 계획의 11px 고정값이 원인이라 compact만 9/13으로 바꿨다(기본 밀도 수치는 그대로). 같은 리뷰의 눌림 높이 지적은 label과 버튼 묶음의 `position:relative`로 고쳤다. 버튼이 DOM에서 뒤라 label 위에 남는다.
  - 동작 변화: 1000px 이하에서는 label이 메타 글자 위에 놓여, 제목 아래 태그·숫자 글자의 윗부분 몇 px(기본 약 4px)를 누르면 완료가 바뀐다(전에는 아무 일도 없었다). 버튼은 label 위에 남아 영향이 없다.
- 오탐/예외와 근거·승인 상태: 보안 점검 N/A.
- 다음 작업·미확인: 540~600px에서 버튼 위 label 높이 40.5px(compact 36.5px, 10 7-2절). `.selected`만 쓰고 aria 상태가 없는 버튼 21파일 30개(`:class="{ selected: … }"` 객체 꼴만 센 값이라 다른 꼴까지 세면 더 늘어난다, 10 7-2절). REVIEW: 글자 크기 "작게"(`sm`)의 800·390px 루틴 label 상자 43px(기본 44.4px, 크게 47.2px. 1440은 작게·기본 47px). 이전 규칙도 같은 11px 여백이라 이 브랜치에서 생긴 것은 아니며, 줄 높이를 바꾸지 않으려고 남겼다. `i18n-dictionary.test.mjs`의 `/features/(career|planner|stats)/` 정규식은 `/`만 받아 Windows에서는 해당 폴더의 `t()` 문구가 검사에서 빠질 것으로 보인다(실행 확인 안 함). 할 일 줄 제목·빈 곳 누름 동작은 그대로다.
- 마지막 실행 명령·종료 코드·증거 경로: verification.md.
- 완료한 체크리스트 항목과 남은 작업: checklist.md 전부. `main` 병합은 하지 않는다.
- 중단 원인과 재개 시 첫 명령: 중단 없음. `cd frontend && node --test --test-concurrency=1 tests/*.test.mjs`.
- 사용자 변경과 자체 변경 구분: 시작 시 미추적 `graphify-out/`·`screenshots/`는 건드리지 않았다.
