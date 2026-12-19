# 계획

- 작업: 웹 파비콘·홈 화면 아이콘을 잉크 심볼로 교체한다(앱 아이콘 신호색은 쓰지 않기로 결정, 2026-12-19).
- 범위: `frontend/public/favicon.svg`, `favicon.ico`(16·32·48), `apple-touch-icon.png`(180), `frontend/tests/brand-icons.test.mjs`, `DESIGN.md`(7장 현재 구현·Known gaps·변경 이력).
- 범위 밖: iOS·Android·Electron 네이티브 아이콘·스플래시(별도 작업), 서버·API·DB, 새 라이브러리.
- 수락 기준: (1) favicon.svg 기하가 BrandMark.vue와 같다 (2) 색은 라이트 ink·canvas뿐이고 신호색·녹색이 없다 (3) 16·32·48·180px 래스터가 ink 심볼로 읽히고 가장 어두운 픽셀이 canvas와 3:1 이상 (4) 전체 테스트·문서 검증·빌드 통과.
