# 계획

- 작업: iOS·Android·Electron 네이티브 앱 아이콘·스플래시를 Capacitor 기본 템플릿에서 BrandMark 기하의 ink 심볼로 바꾼다(DESIGN.md 7장, 신호색 없음).
- 승인된 결정: 스플래시는 라이트 canvas만, Android monochrome 추가, 참조 없는 drawable 템플릿 XML 2개 삭제, Electron은 `build/icon.png` 1개 신규. 앱 표시 이름은 건드리지 않는다. 새 라이브러리 설치 없음.
- 수락 기준: 크기, ink/canvas 두 색만 사용(신호색·청록·파란 마크 없음), 심볼/바탕 대비 3:1 이상, 16·48px 식별, Android 안전 영역 66dp 원 안.
- 범위: PNG 30개 교체, `build/icon.png` 신규, Android XML 3개 수정·2개 삭제, `.gitignore` 1줄(build/ 예외), 테스트 2개 신규, DESIGN.md 3곳.
