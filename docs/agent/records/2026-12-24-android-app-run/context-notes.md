# 결정·근거·인수인계 메모

## 사용자 결정(2026-12-24, 선택창)

- Android 도구 설치와 Google 라이선스 2개(android-sdk-license, android-sdk-arm-dbt-license)에 동의.
- DEC-169 Android 빌드의 Java는 21. 백엔드는 17 그대로다.

## 실행을 막던 것과 고친 것

- 앱 출처: Android 앱은 `https://localhost`에서 열린다. `application-chat-local.yml`의 허용 출처에 더했다(기본·운영 프로파일은 그대로).
- API 주소: `10.0.2.2`는 평문을 허용해도 섞인 콘텐츠로 막힌다. `localhost`는 안전한 출처로 다뤄지므로 `adb reverse tcp:8080 tcp:8080`으로 잇고 `http://localhost:8080`을 쓴다.
- 평문 허용: `android/app/src/debug/`의 매니페스트와 `network_security_config.xml`에서 `localhost`만. release 병합 매니페스트에는 없다.
- 실행 스크립트: `scripts/run-android.mjs`가 켜져 있는 에뮬레이터를 고르고(실제 기기는 serial을 지정할 때만) `adb reverse`를 건 뒤 debug 앱을 설치·실행한다. `gradlew`에 실행 권한이 없어 755로 바꿨다.
- Java: Capacitor 7은 21로 컴파일한다. 17로 낮추는 설정은 release에도 걸려 "release 설정은 바꾸지 마"와 맞지 않으므로 넣지 않았다.

## 알아둘 것

- 이 PC에서는 다른 프로그램이 5037 포트의 adb 서버를 여러 번 껐다(누구인지는 확인하지 못했다. 같은 때 돌던 Unity로 추정). 그래서 시험은 `ANDROID_ADB_SERVER_PORT=5038`로 했다. 저장소에는 넣지 않았다.
- `feat/app-keep-login`과 코드는 충돌 없이 합쳐진다(임시 합본으로 확인). 문서는 같은 자리에 줄을 더해 충돌하므로 두 쪽 줄을 모두 남기면 된다.
- 사용자의 `vue-timeflow` 폴더에 있는 커밋 안 한 변경은 건드리지 않았다. 그 폴더의 `strings.xml`(앱 이름), `MOBILE_DEVELOPMENT.md` 변경과 이 PR의 문서가 겹칠 수 있다.
- 다시 시작할 때: `MOBILE_DEVELOPMENT.md`의 Android 명령
