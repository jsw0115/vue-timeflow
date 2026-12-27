# 오픈소스 라이선스 처리 기준

작성일 2026-12-27. 수정일 2026-12-27. 상태: 라이브러리의 라이선스 이름과 원문은 실제 배포 파일에서 확인한 사실이다. **해석과 처리 방법은 법률 자문이 아니다.** 돈을 받는 서비스를 열거나 설치본을 납품하기 전에는 전문가의 검토를 받는다.

## 목차

- [결론](#결론)
- [배포 방식마다 할 일](#배포-방식마다-할-일)
- [종류별 의무와 처리한 방법](#종류별-의무와-처리한-방법)
- [따로 봐야 하는 것](#따로-봐야-하는-것)
- [새 라이브러리를 넣거나 올릴 때](#새-라이브러리를-넣거나-올릴-때)
- [취약점 검사에 걸렸을 때](#취약점-검사에-걸렸을-때)
- [아직 확인하지 못한 것과 정할 일](#아직-확인하지-못한-것과-정할-일)

## 결론

- Timebar Diary의 소스는 [MIT 라이선스](../../LICENSE)로 공개돼 있다. **지금처럼 전체 소스를 MIT로 공개하는 동안에는** 쓰고 있는 라이브러리 때문에 우리 코드의 라이선스를 바꿀 필요가 없다.
- 꼭 할 일은 **저작권 표시와 라이선스 원문을 배포물에 함께 넣는 것**이다. 웹, 데스크톱 앱, API 이미지에는 넣었다. 휴대폰 앱의 네이티브 라이브러리도 넣었고, iOS의 `KeychainSwift`만 원문을 확인하지 못해 남았다(IMP-107).
- **소스를 비공개로 바꾸거나 API 설치본을 고객에게 납품하려면** 먼저 MySQL 드라이버를 바꾸거나 상용 라이선스를 산다. [MySQL 드라이버](#mysql-드라이버)를 본다.

## 배포 방식마다 할 일

| 방식 | 라이브러리를 남에게 주는가 | 할 일 |
| --- | --- | --- |
| 우리 서버에서 서비스만 운영 | API와 DB는 주지 않는다. 화면 파일과 글꼴은 이용자의 브라우저로 간다 | 화면의 **오픈소스** 탭(`licenses.txt`)을 유지한다 |
| 휴대폰·데스크톱 앱 배포 | 준다 | 앱 안의 오픈소스 탭을 유지한다. 휴대폰은 남은 네이티브 라이브러리 3개의 원문을 더한 뒤 제출한다 |
| API 이미지나 JAR을 공개하거나 납품 | 준다 | `/app/licenses`를 함께 주고, [MySQL 드라이버](#mysql-드라이버)와 [LGPL 라이브러리](#lgpl-라이브러리)의 조건을 지킨다 |
| MySQL·Redis 등의 이미지를 다시 배포 | 준다 | 되도록 다시 배포하지 않는다. 설치하는 쪽이 원래 저장소에서 직접 받게 한다(지금 Compose의 방식) |

GNU의 [GPLv2 질문과 답](https://www.gnu.org/licenses/old-licenses/gpl-2.0-faq.html)은 고친 프로그램을 자기 서버에서만 쓰면 소스를 공개할 의무가 없다고 설명한다. 이미지 저장소를 누구나 받을 수 있게 열면 "남에게 주는" 경우로 본다.

## 종류별 의무와 처리한 방법

이름과 버전은 [라이선스 고지](../../THIRD_PARTY_NOTICES.md)에 모두 있다.

| 라이선스 | 쓰는 곳(예) | 지킬 것 | 처리 |
| --- | --- | --- | --- |
| MIT, ISC, BSD, 0BSD, MIT-0, CC0 | Vue, Capacitor, SLF4J, ANTLR | 저작권 표시와 원문을 함께 배포한다(0BSD, MIT-0, CC0는 의무가 아니지만 함께 넣었다) | `licenses.txt`에 넣음 |
| MIT(Electron)와 Chromium의 여러 라이선스 | 데스크톱 앱 | 위와 같다 | 포장할 때 원문 파일이 함께 들어감 |
| BlueOak-1.0.0, Unlicense | Capacitor 명령줄 도구가 쓰는 라이브러리 | 배포물에 들어가지 않아 할 일이 없다 | 목록에만 적음 |
| Apache-2.0 | Spring, Jackson, Netty, Log4j, AndroidX | 원문과 `NOTICE`를 함께 배포하고, 고친 파일에는 고쳤다고 적는다 | 원문과 `NOTICE`를 넣음. 고쳐 쓰는 것 없음 |
| EPL-2.0, EDL-1.0 | AspectJ, Jakarta API, JAXB, Angus Mail | 원문을 넣고, EPL은 소스를 받을 곳도 알린다. 고친 부분은 EPL로 공개한다 | 원문과 `NOTICE`, 소스를 받을 곳(Maven Central)을 넣음. 고쳐 쓰는 것 없음 |
| LGPL-2.1 이상 | `mariadb-java-client` | [LGPL 라이브러리](#lgpl-라이브러리) | 원문을 넣음 |
| GPLv2 + Universal FOSS Exception 1.0 | `mysql-connector-j` | [MySQL 드라이버](#mysql-드라이버) | 원문을 넣음 |
| SIL OFL 1.1 | Pretendard 글꼴 | 원문을 함께 배포하고 글꼴만 따로 팔지 않는다 | 글꼴 폴더와 `licenses.txt`에 넣음 |

원문이 있는 곳은 세 군데다.

- **화면과 앱**: `frontend/public/licenses.txt`. 처리방침 화면의 오픈소스 탭에서 읽을 수 있다. 데스크톱 포장물에는 Electron과 Chromium의 원문 파일이 저절로 들어간다.
- **API 이미지**: `/app/licenses`의 `LICENSE`, `THIRD_PARTY_NOTICES.md`, `licenses.txt`(저장소의 `backend/licenses.txt`). 라이브러리 JAR 가운데 28개에는 원문이 없어 따로 모았다.
- **글꼴**: `frontend/src/assets/fonts/pretendard/LICENSE.txt`.

API를 이미지가 아니라 **JAR 파일로만 건넬 때는** `backend/licenses.txt`, `THIRD_PARTY_NOTICES.md`, `LICENSE`를 함께 넣는다.

## 따로 봐야 하는 것

### MySQL 드라이버

`mysql-connector-j` 26.10.0은 GPLv2이고, JAR 안의 `LICENSE`에 Universal FOSS Exception 1.0이 붙어 있다. 이 예외는 **OSI가 승인했거나 FSF가 자유 소프트웨어로 분류한 라이선스로, 해당하는 소스 전체와 함께 배포하는** 소프트웨어에 적용한다. MIT는 여기에 든다. 그래서 우리 코드는 MIT로 두어도 된다. 드라이버 자체는 계속 GPLv2다.

| 상황 | 할 일 |
| --- | --- |
| 서버에서만 쓴다 | 더 할 일이 없다 |
| 소스를 MIT로 공개한 채 이미지나 JAR을 남에게 준다 | GPLv2 원문을 넣고(넣었음), 같은 버전의 **드라이버 소스를 받을 방법**을 함께 준다. GPLv2 3조에 따라 소스를 같은 곳에 함께 두는 것이 가장 단순하다. 소스는 Maven Central의 `mysql-connector-j-26.10.0-sources.jar`다 |
| 소스를 공개하지 않고 이미지나 JAR을 남에게 준다 | 위 예외를 쓸 수 없다. Oracle의 상용 라이선스를 사거나 드라이버를 뺀다 |

드라이버를 바꿀 때는 이미 들어 있는 `mariadb-java-client`(LGPL)를 쓸 수 있다. `infra/deploy/compose.yml`의 접속 주소와 드라이버 이름(`DB_DRIVER`)을 바꾸고, `backend/build.gradle`에서 `mysql-connector-j`를 뺀 뒤 전체 시험과 MySQL 8.4 접속을 다시 확인해야 한다. **이 조합은 아직 시험하지 않았다.**

### LGPL 라이브러리

`mariadb-java-client`가 해당한다. `hibernate-core`는 7부터 Apache-2.0으로 바뀌어 빠졌다. 우리 코드를 공개할 의무는 생기지 않지만, 설치본을 남에게 줄 때 다음을 지킨다.

- LGPL 원문과 저작권 표시를 넣는다(넣었음).
- 받은 사람이 라이브러리를 고친 버전으로 바꿔 끼울 수 있게 둔다. 실행 JAR 안에 라이브러리가 별도 JAR로 들어 있어 바꿀 수 있다. 하나로 합치거나 이름을 바꾸는 빌드(shade, 난독화)를 쓰지 않는다.
- 라이브러리를 고치려고 역분석하는 것을 이용 조건으로 금지하지 않는다.
- 라이브러리의 소스를 받을 방법을 함께 준다. `licenses.txt` 첫머리에 Maven Central 주소를 적었다. 직접 고쳤다면 고친 소스도 준다.

### Redis와 다른 서버 프로그램

| 프로그램 | 라이선스 | 주의할 것 |
| --- | --- | --- |
| Redis 7.4 | RSALv2 또는 SSPLv1. 오픈소스 라이선스가 아니다([Redis 안내](https://redis.io/legal/licenses/)) | 우리 서비스의 캐시로 쓰는 것은 된다. **Redis 기능 자체를 남에게 관리형 서비스로 제공할 수 없다** |
| MySQL 8.4 서버 | GPLv2(커뮤니티 에디션) | 고치지 않고 별도 프로그램으로 접속한다 |

Redis를 오픈소스로만 쓰기로 정하면 [Valkey](https://github.com/valkey-io/valkey)(BSD-3-Clause)로 바꾸거나, AGPLv3를 고를 수 있는 Redis 8 이상으로 올린다. 둘 다 시험하지 않았다. `[결정 필요]`

Caddy, Nginx, Uptime Kuma, Java 실행 환경의 이미지도 원래 저장소에서 받아 쓴다. 다시 배포할 일이 생기면 각 이미지의 고지를 먼저 확인한다.

### 이름과 로고

라이선스는 코드를 쓸 권리를 준다. Vue, Spring, MySQL 같은 이름과 로고를 우리 제품의 것처럼 쓸 권리까지 주지는 않는다. "무엇으로 만들었다"는 설명에만 쓴다.

### 다른 사람의 기여

저장소의 라이선스가 MIT이므로 기여받은 코드도 MIT로 배포한다. 다른 곳에서 가져온 코드라면 출처와 라이선스를 PR에 적게 한다. 라이선스 표시가 없는 코드는 넣지 않는다.

## 새 라이브러리를 넣거나 올릴 때

1. 라이선스를 먼저 확인한다.
   - 바로 쓸 수 있음: MIT, ISC, BSD, Apache-2.0, 0BSD, BlueOak
   - 넣기 전에 이 문서의 조건을 확인: MPL, EPL, LGPL
   - 결정을 받은 뒤 사용: GPL, AGPL, SSPL, RSAL, 상업 이용을 막는 라이선스, 라이선스 표시가 없는 것
2. 버전을 바꾼 뒤 고지를 다시 만든다.

   ```sh
   cd frontend && npm ci && cd ..
   cd backend && ./gradlew bootJar && cd ..
   python scripts/docs/build_third_party_notices.py
   ```

3. `THIRD_PARTY_NOTICES.md`에 새 라이선스나 "확인 필요"가 생겼는지 본다. 새 서버 라이브러리의 JAR에 원문이 없고 Apache-2.0이나 EDL-1.0도 아니면 생성기가 멈춘다. 그때는 생성기의 `OWN_TEXTS`에 저작권 표시와 원문을 더한다.
4. Android 의존성을 바꿨으면 생성기의 `ANDROID_APACHE` 목록도 고친다. 이 목록은 저절로 바뀌지 않는다.
5. `python scripts/docs/build_third_party_notices.py --check`로 의존성 파일과 고지가 맞는지 확인한다.

## 취약점 검사에 걸렸을 때

GitLab CI의 `audit_web_dependencies`(npm audit)와 `audit_api_dependencies`(Trivy)는 실패해도 파이프라인을 멈추지 않고 노란 표시만 남긴다. 새 취약점 소식이 상관없는 변경을 막지 않게 하려는 것이다. 노란 표시가 뜨면 이렇게 한다.

1. 고친 버전이 있는지 본다. 있으면 올리고 시험한 뒤 위 순서로 고지를 다시 만든다.
2. 고친 버전이 없으면 우리가 그 기능을 쓰는지 확인하고 [작업 원장](../releases/backlog.md)에 적는다.
3. 검사를 끄거나 예외 목록에 넣으려면 개별 근거와 승인이 필요하다.

Trivy 이미지는 해시로 고정했다. 2026년 3월에 배포 과정이 뚫려 0.69.4~0.69.6에 악성 코드가 들어갔기 때문이다([공식 권고](https://github.com/aquasecurity/trivy/security/advisories/GHSA-69fq-xp46-6x23)). 버전을 바꿀 때는 권고를 다시 읽고 해시도 함께 바꾼다.

## 아직 확인하지 못한 것과 정할 일

| 항목 | 상태 |
| --- | --- |
| Android 네이티브 라이브러리 | androidx, Kotlin, Cordova 등은 Apache-2.0으로 확인해 `licenses.txt`에 원문을 넣었다. `ionfilesystem-android` 2.0.0은 POM에 라이선스 이름 없이 주소만 있어 [저장소](https://github.com/ionic-team/ion-android-filesystem)의 2.0.0 태그에서 MIT 원문을 확인해 넣었다 |
| iOS 네이티브 라이브러리 | `KeychainSwift`는 [CocoaPods 안내](https://cocoapods.org/pods/KeychainSwift)에 MIT로 나온다. 쓰는 버전(21.0.0)의 저작권 표시는 확인하지 못했다. 제출 전에 저장소의 LICENSE를 `frontend/licenses`에 옮기고 생성기에 더한다(IMP-107). `IONFilesystemLib` 2.0.1은 [저장소](https://github.com/ionic-team/ion-ios-filesystem)의 2.0.1 태그에서 MIT 원문을 확인해 넣었다 |
| `@vue/devtools-api`, `webjars-locator-lite` | 둘 다 MIT라고 적었지만 패키지에 저작권 표시가 없다. 고지에 그 사실을 적었다 |
| 소스를 계속 공개할지 | `[결정 필요]` 비공개로 바꾸면 MySQL 드라이버부터 바꾼다 |
| 설치본을 납품할지 | `[결정 필요]` 납품하면 드라이버 소스 제공 방법까지 준비한다 |
| 라이선스 검토 담당자 | `[결정 필요]` |
