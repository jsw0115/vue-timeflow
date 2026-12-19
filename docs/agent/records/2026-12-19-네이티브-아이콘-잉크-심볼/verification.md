# 검증 기록

- 일시: 2026-12-19, macOS. Xcode·Android SDK가 없어 네이티브 빌드는 실행하지 못했다.

| 명령 | 결과 | 상태 |
|---|---|---|
| `node --test tests/native-icons.test.mjs` (구현 전) | 9개 전부 실패(`build/icon.png` 없음, 옛 `#FFFFFF`·`#51AFFF` 픽셀, monochrome 없음, 템플릿 잔존) | RED 확인 |
| 같은 명령 + `brand-icons.test.mjs` (구현 후) | 14/14 | PASS |
| `verify.sh` backend / frontend 969/969 / build / API 계약 / 문서 / 에이전트 키트 | 종료 0, 6/6 | PASS |
| 눈으로 확인 | 앱 아이콘, 스플래시, 안전 원 겹침, 옛·둥근 런처, Electron, 48px, 16px 상자 평균 | PASS |

- 테스트가 확인하는 것: 파일 31개 크기, ink–canvas 선분 밖 색 0개, 가장 어두운 불투명 픽셀 대비 3:1 이상, 심볼 폭·중심, 16px(상자 평균)·실제 48px 식별, 전경 66dp 안전 원, 적응형 XML의 monochrome·배경 색, 템플릿 삭제, iOS 아이콘 알파 없음, Electron 기본 경로.
- NOT_RUN: Xcode·Android 빌드, 시뮬레이터·실기기 표시, Android 13 테마 아이콘 실제 렌더, electron-builder 패키징.
- 확인 불가: 서명, 스토어 검수, 홈 화면에서의 실제 모양. 건드리지 않았다.
