# 작업 계획

- 요청: 2차 병렬 작업 Task 4(갈래 F). backlog IMP-075 (6)(iOS 개인정보 매니페스트)과 IMP-074 (12)(`run-android.mjs`의 3초 지연, serial 대기 시험, 문서의 Java 버전).
- 현재 확인한 사실: `@capacitor/filesystem` 7.1.9의 README는 파일 시각 API 사유 `C617.1`을 요구한다. IONFilesystemLib 1.1.4는 매니페스트가 없고 `NSFileCreationDate`·`NSFileModificationDate`를 참조한다. Android 빌드 설정은 `VERSION_21`, 백엔드 toolchain은 17이다.
- 범위/제외: `frontend/ios/`, `run-android.mjs`, 두 시험 파일, 문서 넷. 수집 자료 신고(`NSPrivacyCollectedDataTypes`), backlog·07·10·12, README는 제외.
- 성공 기준: 매니페스트가 App 대상 리소스로 등록되고 `plutil -lint` 통과. 떠 있던 adb 서버에 에뮬레이터가 없으면 한 번만 보고 끝남. 새 서버·offline 대기는 유지. 문서가 Android 빌드 JDK 21을 말함.
- 보안 관련 ID/검증: N/A. 입력·인증·저장 데이터 변경 없음.
- 접근성 대상/검증: N/A. 화면 변경 없음.
- 사용자 요청으로 이미 허용된 작업과 추가 확인이 필요한 작업: 자기 브랜치 커밋만 허용. 푸시·PR·병합, 앱 빌드·실행은 메인 담당.
