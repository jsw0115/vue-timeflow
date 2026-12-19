# 맥락 메모

- 이전 아이콘은 모두 Capacitor 기본 템플릿(파란 X와 격자)이라 우리 브랜드가 아니었다. Android의 drawable 두 XML(청록 격자·로봇)은 어디서도 참조되지 않아 지웠다.
- 심볼 기하는 BrandMark/favicon.svg와 같다. 앱 아이콘은 전면 canvas(iOS가 모서리를 깎음), Android 적응형 전경은 심볼 폭 45dp(66dp 안전 원 반지름 33dp 안, 계산상 최대 31.8dp), 옛 방식 런처는 둥근 사각, 둥근 런처는 원.
- 생성: 헤드리스 Chrome으로 SVG를 PNG로 렌더. 모서리 모양과 반투명 픽셀 색 정리는 Node(zlib)로 직접 처리했다. 생성 스크립트는 저장소 밖(스크래치패드)에 있어 저장소에는 없다(웹 아이콘 PR과 같은 방식).
- 시행착오: (1) 첫 테스트가 픽셀 객체 때문에 메모리 부족으로 죽음 → 바이트 배열로 고침(RED로 치지 않음). (2) Chrome이 반투명 픽셀을 되돌릴 때 반올림해 #FFFFFF·#0D1A1A 같은 색 잡음이 생겨 색 테스트가 실패 → 기준을 풀지 않고 자산을 고침. (3) ImageMagick 합성은 형식 지정 방식에 따라 알파가 저장되지 않아 Node 방식으로 바꿈.
- `build/`가 루트 .gitignore에 걸려 있어 `!frontend/build/` 한 줄을 더했다(Electron 아이콘 추적용).
- 앱 표시 이름(Timeflow)은 이번 범위 밖. DESIGN.md D7은 Timebar Diary로 통일하되 Electron은 설치 경로가 바뀌어 유지한다고 적어 별도 승인이 필요하다.
