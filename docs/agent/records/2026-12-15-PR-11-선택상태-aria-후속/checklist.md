# 작업 체크리스트

- [x] 실제 소스·변경 상태 확인 — 대상을 소스에서 다시 세어 분류했다(context-notes.md Task 1: 21개 파일·30개 태그 재현, 37개 파일·46묶음 재집계). 시작 `git status`의 사용자 변경(`graphify-out/`·`screenshots/`)은 건드리지 않음
- [x] 구현 계획·영향 분석 — context-notes.md의 분류 표(a·b·c·e·d)와 묶음 A~D 나눔
- [ ] 최소 변경 구현 — 26묶음은 끝났고 일부는 의도적으로 열어 둠(아래 `[ ]`). 커밋 `05c6c8b`(A), `edf53e7`(B·C), `9be262b`(D)
  - [x] 묶음 A `.filter` 8곳 `aria-pressed` — 수정 전 시험 8개 실패 확인, 수정 뒤 통과
  - [x] 묶음 B `aria-current` 2곳, 묶음 C 나머지 보기·필터 7곳·탭 3곳 — 수정 전 시험 12개 실패 확인, 수정 뒤 통과
  - [x] 묶음 D `radiogroup` 5곳과 공개 범위 `role="group"`+`aria-pressed` — 수정 전 시험 12개 실패 확인, 수정 뒤 통과(32개)
  - [ ] 색 견본 3곳·정식 `tablist`·네이티브 radio `<label>` 8곳·`Pattern*` 4곳·`.row.picked` 4곳·`SettingsMenu.vue`·글자 `✓`만으로 알리는 버튼·그룹 이름 없는 묶음 — 고치지 않음, 이유는 backlog IMP-033과 context-notes.md
- [ ] 브라우저 확인 — 확인한 것은 끝났으나 NOT_RUN이 남음(화면 낭독기, Safari·iOS·Firefox·실기기, 200% 확대, 호버 비교)이고 REVIEW 4행(main도 같은 3행 + 기대를 고친 `/community/ranking` 행, 재실행 없음)이 있음. Chromium(playwright-core + Chrome for Testing) 1440·390, main과 계산 스타일 비교. 표는 verification.md
- [ ] 관련 SW 49·웹 28·OWASP 체크 — 이번 변경은 속성·시험이라 입력·인증·소유권·SQL을 바꾸지 않았다. 전체 점검은 하지 않음(N/A 판정이 아니라 NOT_RUN)
- [ ] UI KWCAG 2.2 확인 — 선택 상태 속성·키보드 이동·포커스 링을 Chromium에서 확인. 화면 낭독기·200% 확대·다른 브라우저 NOT_RUN, `.filter` 버튼 높이 36px는 REVIEW(backlog IMP-033)
- [x] 테스트/실제 증빙 기록 — verification.md, 07 RUN-309, backlog IMP-033, 10 7-2절
- [x] 기존 사용자 변경 보존, 자체 변경만 커밋 — `graphify-out/`·`screenshots/`는 건드리지 않음
- [x] 중단·재개를 위한 마지막 결과와 다음 작업 기록 — context-notes.md 마지막 절
- [ ] 푸시·PR 생성 — 요청 범위 밖(NOT_RUN)
