# 결정·근거·인수인계 메모

- `Podfile.lock`: 커밋한다. `ios/.gitignore`가 제외하는 것은 `App/Pods`뿐이고, Capacitor 7.6.9를 고정해 다른 컴퓨터에서도 같은 버전을 설치한다. 경로는 모두 상대 경로다.
- `App.xcworkspace/contents.xcworkspacedata`: 커밋한다. 같은 workspace의 `xcshareddata`는 이미 추적 중이고 `run-ios.sh`가 `-workspace`로 빌드한다. 프로젝트 참조 두 개뿐이고 개인 설정(`xcuserdata`)은 계속 제외된다.
- `run-ios.sh`는 시뮬레이터 빌드에만 `IPHONEOS_DEPLOYMENT_TARGET=15.0`을 덮는다. 프로젝트 값 14.0(D13)은 그대로다(IMP-069).
- `SceneDelegate`는 창만 만든다. URL·Universal Link 전달은 딥링크를 쓸 때 더한다(IMP-069).
- `ChatConnectionTest`의 실패는 이 변경과 무관하다. 수정 없는 main(`ef007a32`) 사본에서도 같은 시험이 429로 실패했다(IMP-070).
- 다음 작업: 화면 결함 수정(`fix/mobile-screen-bugs`, 이 브랜치 위에 쌓음)
- 재개 시 첫 명령: `cd frontend && VITE_API_BASE_URL=http://localhost:8080 npm run mobile:ios`
