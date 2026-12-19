# 맥락 메모
- 표시 이름만 바꾼다. 앱 ID(`kr.timeflow.app`, `kr.timeflow.desktop`)는 설치본 업데이트 경로라 테스트로 고정했다.
- Electron `productName`을 유지한 이유: 바꾸면 설치 경로와 NSIS·dmg 파일명이 바뀐다. 자동 업데이트 구성(`publish`, `electron-updater`)은 저장소에 없어 영향은 설치 경로 쪽이다.
- iOS `CFBundleName`은 `$(PRODUCT_NAME)`이라 건드리지 않았다(홈 화면 이름은 DisplayName).
- 스토어 표기, 기존 설치본 동작은 저장소만으로 확인 불가.
