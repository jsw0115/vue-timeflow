# 계획

- 작업: DESIGN.md Theme modes의 "시스템이 prefers-contrast: more면 고대비를 제안하는 안내를 한 번 보인다(자동 전환하지 않음)"를 구현한다.
- 수락 기준: (1) 시스템이 높은 대비를 원할 때만 보임 (2) 이미 고대비를 쓰는 사용자·시스템 따르기를 켠 사용자에게는 안 보임 (3) 닫으면 다시 안 보임(기존 저장 구조 따름) (4) 모드를 자동으로 바꾸지 않음 (5) 문구는 DESIGN.md 용어, tr() 사전 동시 갱신 (6) 4개 모드 × 320·768·1440px, 키보드 확인.
- 서버·API·DB 계약: 변경 없음. 닫음은 브라우저 저장소(`timeflow.theme.contrastHint`)에만 둔다. 계정 appearance 구역은 건드리지 않는다.
- 범위: `features/settings/contrastHint.mjs`(판정), `store/theme.js`(상태·저장·감시), `shell/ContrastHint.vue`(안내), `App.vue`(배치), `dictionary.mjs`(영어), `tests/contrast-hint.test.mjs`, DESIGN.md·DESIGN_SYSTEM.md.
