# 외부 라이브러리와 자료의 라이선스 고지

`scripts/docs/build_third_party_notices.py`가 만든 파일이다. 직접 고치지 않는다. 이름·버전·라이선스 이름은 각 패키지가 스스로 적은 값(`package-lock.json`, Maven POM)을 옮긴 것이며 법률 검토 결과가 아니다.

원본 해시: package-lock.json `38453b6ed61b5ab3f5163dcb950e040a34b2b4d18af94043dd1f899b53977165`, build.gradle `f78bd2a0f493ba0417ffddad89ea7f6ae40ec79e71714f98778cde8b91f0fe05`

## 글꼴과 자료

| 이름 | 쓰는 곳 | 라이선스 |
| --- | --- | --- |
| Pretendard 1.3.9 | 화면 글꼴. 원본 파일을 `frontend/src/assets/fonts/pretendard`에 넣어 함께 배포한다 | [SIL Open Font License 1.1](frontend/src/assets/fonts/pretendard/LICENSE.txt) |
| 공휴일 자료 | 서버에 넣은 2025~2027년 목록 | [고지 원문](backend/src/main/resources/holidays/NOTICE.txt) |

## 웹·앱 라이브러리 129개

운영 의존성 전체와 데스크톱 앱에 넣는 Electron이다. Capacitor 명령줄 도구가 쓰는 라이브러리도 들어 있어 실제 화면 파일에 포함하는 것보다 많다. 화면과 앱에 들어가는 것의 라이선스 원문은 `frontend/public/licenses.txt`에 모아 함께 배포한다.

| 이름 | 버전 | 라이선스 |
| --- | --- | --- |
| @aparajita/capacitor-secure-storage | 8.0.1 | MIT |
| @babel/helper-string-parser | 7.29.20 | MIT |
| @babel/helper-validator-identifier | 7.29.20 | MIT |
| @babel/parser | 7.29.21 | MIT |
| @babel/types | 7.29.20 | MIT |
| @capacitor/android | 8.7.2 | MIT |
| @capacitor/app | 8.1.3 | MIT |
| @capacitor/cli | 8.7.2 | MIT |
| @capacitor/core | 8.7.2 | MIT |
| @capacitor/filesystem | 8.1.7 | MIT |
| @capacitor/ios | 8.7.2 | MIT |
| @capacitor/keyboard | 8.0.7 | MIT |
| @capacitor/share | 8.0.4 | MIT |
| @capacitor/status-bar | 8.0.5 | MIT |
| @capacitor/synapse | 1.0.4 | ISC |
| @ionic/cli-framework-output | 2.2.8 | MIT |
| @ionic/utils-array | 2.1.6 | MIT |
| @ionic/utils-fs | 3.1.7 | MIT |
| @ionic/utils-object | 2.1.6 | MIT |
| @ionic/utils-process | 2.1.12 | MIT |
| @ionic/utils-stream | 3.1.7 | MIT |
| @ionic/utils-subprocess | 3.0.1 | MIT |
| @ionic/utils-terminal | 2.3.5 | MIT |
| @isaacs/nonrecursive-glob-match | 1.1.13 | BlueOak-1.0.0 |
| @jridgewell/sourcemap-codec | 1.6.0 | MIT |
| @types/fs-extra | 8.1.5 | MIT |
| @types/node | 26.6.12 | MIT |
| @types/slice-ansi | 4.0.0 | MIT |
| @vue/compiler-core | 3.5.48 | MIT |
| @vue/compiler-dom | 3.5.48 | MIT |
| @vue/compiler-sfc | 3.5.48 | MIT |
| @vue/compiler-ssr | 3.5.48 | MIT |
| @vue/devtools-api | 6.6.4 | MIT |
| @vue/reactivity | 3.5.48 | MIT |
| @vue/runtime-core | 3.5.48 | MIT |
| @vue/runtime-dom | 3.5.48 | MIT |
| @vue/server-renderer | 3.5.48 | MIT |
| @vue/shared | 3.5.48 | MIT |
| @xmldom/xmldom | 0.9.12 | MIT |
| ansi-regex | 5.0.1 | MIT |
| ansi-styles | 4.3.0 | MIT |
| astral-regex | 2.0.0 | MIT |
| at-least-node | 1.0.0 | ISC |
| balanced-match | 4.0.4 | MIT |
| base64-js | 1.5.1 | MIT |
| big-integer | 1.6.52 | Unlicense |
| bplist-creator | 0.1.0 | MIT |
| bplist-parser | 0.3.1 | MIT |
| bplist-parser | 0.3.2 | MIT |
| brace-expansion | 5.1.6 | MIT |
| buffer-crc32 | 0.2.13 | MIT |
| color-convert | 2.0.1 | MIT |
| color-name | 1.1.4 | MIT |
| commander | 12.1.0 | MIT |
| cross-spawn | 7.1.2 | MIT |
| csstype | 3.2.4 | MIT |
| debug | 4.4.3 | MIT |
| define-lazy-prop | 2.0.0 | MIT |
| electron | 45.8.2 | MIT |
| elementtree | 0.1.7 | Apache-2.0 |
| emoji-regex | 8.0.0 | MIT |
| entities | 7.0.1 | BSD-2-Clause |
| env-paths | 2.2.1 | MIT |
| estree-walker | 2.0.2 | MIT |
| fd-slicer | 1.1.0 | MIT |
| fs-extra | 11.4.1 | MIT |
| fs-extra | 9.1.0 | MIT |
| glob | 15.0.16 | BlueOak-1.0.0 |
| graceful-fs | 4.2.12 | BlueOak-1.0.0 |
| inherits | 2.0.4 | ISC |
| ini | 4.1.3 | ISC |
| is-docker | 2.2.1 | MIT |
| is-fullwidth-code-point | 3.0.0 | MIT |
| is-wsl | 2.2.0 | MIT |
| isexe | 2.0.0 | ISC |
| jsonfile | 6.2.1 | MIT |
| kleur | 3.0.3 | MIT |
| kleur | 4.1.5 | MIT |
| lean-qr | 2.7.4 | MIT |
| magic-string | 0.30.21 | MIT |
| minimatch | 11.0.28 | BlueOak-1.0.0 |
| ms | 2.1.3 | MIT |
| nanoid | 3.3.20 | MIT |
| native-run | 2.1.0 | MIT |
| open | 8.4.2 | MIT |
| package-json-from-dist | 1.0.1 | BlueOak-1.0.0 |
| path-key | 3.1.1 | MIT |
| path-scurry | 4.1.6 | BlueOak-1.0.0 |
| pend | 1.2.0 | MIT |
| picocolors | 1.1.1 | ISC |
| plist | 3.1.1 | MIT |
| postcss | 8.5.35 | MIT |
| prompts | 2.4.2 | MIT |
| readable-stream | 3.6.2 | MIT |
| rimraf | 6.1.6 | BlueOak-1.0.0 |
| safe-buffer | 5.2.1 | MIT |
| sax | 1.1.4 | ISC |
| sax | 1.8.1 | BlueOak-1.0.0 |
| semver | 7.8.6 | ISC |
| shebang-command | 2.0.0 | MIT |
| shebang-regex | 3.0.0 | MIT |
| signal-exit | 3.0.7 | ISC |
| simple-plist | 1.3.1 | MIT |
| sisteransi | 1.0.5 | MIT |
| slice-ansi | 4.0.0 | MIT |
| source-map-js | 1.3.0 | BSD-3-Clause |
| split2 | 4.2.0 | ISC |
| stream-buffers | 2.2.0 | Unlicense |
| string-width | 4.2.3 | MIT |
| string_decoder | 1.4.0 | MIT |
| strip-ansi | 6.0.1 | MIT |
| tar | 8.2.2 | BlueOak-1.0.0 |
| through2 | 4.0.2 | MIT |
| tree-kill | 1.2.2 | MIT |
| tslib | 2.9.1 | 0BSD |
| typescript | 5.9.3 | Apache-2.0 |
| undici-types | 8.9.0 | MIT |
| universalify | 2.0.1 | MIT |
| untildify | 4.0.0 | MIT |
| util-deprecate | 1.0.2 | MIT |
| vue | 3.5.48 | MIT |
| vue-router | 4.6.5 | MIT |
| which | 2.0.2 | ISC |
| wrap-ansi | 7.0.0 | MIT |
| xcode | 4.0.0 | Apache-2.0 |
| xml2js | 0.6.2 | MIT |
| xmlbuilder | 11.0.1 | MIT |
| xmlbuilder | 15.1.1 | MIT |
| yauzl | 2.10.0 | MIT |

## Android 앱의 네이티브 라이브러리 53개

모두 Apache-2.0이다. 이 밖에 Android의 `ionfilesystem-android` 2.0.0과 iOS의 `IONFilesystemLib` 2.0.1은 [MIT](frontend/licenses/ionic-filesystem.txt)다. iOS의 `KeychainSwift` 21.0.0도 [MIT](frontend/licenses/keychain-swift.txt)다.

- androidx.activity:activity:1.11.0
- androidx.activity:activity-ktx:1.11.0
- androidx.annotation:annotation:1.8.1
- androidx.annotation:annotation-experimental:1.4.1
- androidx.annotation:annotation-jvm:1.8.1
- androidx.appcompat:appcompat:1.7.1
- androidx.appcompat:appcompat-resources:1.7.1
- androidx.arch.core:core-common:2.2.0
- androidx.arch.core:core-runtime:2.2.0
- androidx.collection:collection:1.4.2
- androidx.collection:collection-jvm:1.4.2
- androidx.concurrent:concurrent-futures:1.1.0
- androidx.coordinatorlayout:coordinatorlayout:1.3.0
- androidx.core:core:1.17.0
- androidx.core:core-ktx:1.17.0
- androidx.core:core-splashscreen:1.2.0
- androidx.core:core-viewtree:1.0.0
- androidx.cursoradapter:cursoradapter:1.0.0
- androidx.customview:customview:1.0.0
- androidx.drawerlayout:drawerlayout:1.0.0
- androidx.emoji2:emoji2:1.3.0
- androidx.emoji2:emoji2-views-helper:1.3.0
- androidx.fragment:fragment:1.8.9
- androidx.interpolator:interpolator:1.0.0
- androidx.lifecycle:lifecycle-common:2.6.2
- androidx.lifecycle:lifecycle-livedata:2.6.2
- androidx.lifecycle:lifecycle-livedata-core:2.6.2
- androidx.lifecycle:lifecycle-process:2.6.2
- androidx.lifecycle:lifecycle-runtime:2.6.2
- androidx.lifecycle:lifecycle-runtime-ktx:2.6.2
- androidx.lifecycle:lifecycle-viewmodel:2.6.2
- androidx.lifecycle:lifecycle-viewmodel-ktx:2.6.2
- androidx.lifecycle:lifecycle-viewmodel-savedstate:2.6.2
- androidx.loader:loader:1.0.0
- androidx.profileinstaller:profileinstaller:1.4.0
- androidx.resourceinspection:resourceinspection-annotation:1.0.1
- androidx.savedstate:savedstate:1.2.1
- androidx.savedstate:savedstate-ktx:1.2.1
- androidx.startup:startup-runtime:1.1.1
- androidx.tracing:tracing:1.2.0
- androidx.vectordrawable:vectordrawable:1.1.0
- androidx.vectordrawable:vectordrawable-animated:1.1.0
- androidx.versionedparcelable:versionedparcelable:1.1.1
- androidx.viewpager:viewpager:1.0.0
- androidx.webkit:webkit:1.14.0
- com.google.guava:listenablefuture:1.0
- org.apache.cordova:framework:14.0.1
- org.jetbrains:annotations:23.0.0
- org.jetbrains.kotlin:kotlin-stdlib:2.2.20
- org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2
- org.jetbrains.kotlinx:kotlinx-coroutines-core:1.10.2
- org.jetbrains.kotlinx:kotlinx-coroutines-core-jvm:1.10.2
- org.jspecify:jspecify:1.0.0

## 서버 라이브러리 132개

실행 파일(`timeflow-api-*.jar`)에 들어 있는 JAR 전체다. "또는"은 받는 쪽이 하나를 고를 수 있거나 POM에 여러 라이선스를 적은 경우다. 원문과 고지는 `backend/licenses.txt`에 모아 API 이미지의 `/app/licenses`에 넣는다.

| 이름 | 버전 | 라이선스 |
| --- | --- | --- |
| com.fasterxml.jackson.core:jackson-annotations | 2.21 | The Apache Software License, Version 2.0 |
| com.fasterxml.jackson.core:jackson-core | 2.21.9 | The Apache Software License, Version 2.0 |
| com.fasterxml.jackson.core:jackson-databind | 2.21.9 | The Apache Software License, Version 2.0 |
| com.fasterxml:classmate | 1.8.0 | Apache License, Version 2.0 |
| com.mysql:mysql-connector-j | 26.10.0 | The GNU General Public License, v2 with Universal FOSS Exception, v1.0 |
| com.nimbusds:nimbus-jose-jwt | 10.9.1 | The Apache Software License, Version 2.0 |
| com.sun.istack:istack-commons-runtime | 4.1.2 | Eclipse Distribution License - v 1.0 |
| com.zaxxer:HikariCP | 7.1.0 | The Apache Software License, Version 2.0 |
| commons-logging:commons-logging | 1.4.0 | Apache-2.0 |
| io.github.openfeign.querydsl:querydsl-core | 7.9 | Apache License, Version 2.0 |
| io.github.openfeign.querydsl:querydsl-jpa | 7.9 | Apache License, Version 2.0 |
| io.jsonwebtoken:jjwt-api | 0.11.5 | Apache License, Version 2.0 |
| io.jsonwebtoken:jjwt-impl | 0.11.5 | Apache License, Version 2.0 |
| io.jsonwebtoken:jjwt-jackson | 0.11.5 | Apache License, Version 2.0 |
| io.lettuce:lettuce-core | 7.8.0.RELEASE | MIT |
| io.micrometer:micrometer-commons | 1.18.1 | The Apache Software License, Version 2.0 |
| io.micrometer:micrometer-core | 1.18.1 | The Apache Software License, Version 2.0 |
| io.micrometer:micrometer-jakarta9 | 1.18.1 | The Apache Software License, Version 2.0 |
| io.micrometer:micrometer-observation | 1.18.1 | The Apache Software License, Version 2.0 |
| io.netty:netty-buffer | 4.2.22.Final | Apache License, Version 2.0 |
| io.netty:netty-codec-base | 4.2.22.Final | Apache License, Version 2.0 |
| io.netty:netty-codec-dns | 4.2.22.Final | Apache License, Version 2.0 |
| io.netty:netty-common | 4.2.22.Final | Apache License, Version 2.0 |
| io.netty:netty-handler | 4.2.22.Final | Apache License, Version 2.0 |
| io.netty:netty-resolver | 4.2.22.Final | Apache License, Version 2.0 |
| io.netty:netty-resolver-dns | 4.2.22.Final | Apache License, Version 2.0 |
| io.netty:netty-transport | 4.2.22.Final | Apache License, Version 2.0 |
| io.netty:netty-transport-native-unix-common | 4.2.22.Final | Apache License, Version 2.0 |
| io.projectreactor:reactor-core | 3.9.1 | Apache License, Version 2.0 |
| io.swagger.core.v3:swagger-annotations | 3.0.0 | Apache License 2.0 |
| io.swagger.core.v3:swagger-core | 3.0.0 | Apache License 2.0 |
| io.swagger.core.v3:swagger-models | 3.0.0 | Apache License 2.0 |
| jakarta.activation:jakarta.activation-api | 2.1.4 | EDL 1.0 |
| jakarta.annotation:jakarta.annotation-api | 3.0.0 | EPL 2.0 또는 GPL2 w/ CPE |
| jakarta.inject:jakarta.inject-api | 2.0.1 | The Apache Software License, Version 2.0 |
| jakarta.mail:jakarta.mail-api | 2.1.5 | EPL 2.0 또는 GPL2 w/ CPE 또는 EDL 1.0 |
| jakarta.persistence:jakarta.persistence-api | 3.2.0 | Eclipse Public License v. 2.0 또는 Eclipse Distribution License v. 1.0 |
| jakarta.transaction:jakarta.transaction-api | 2.0.1 | EPL 2.0 또는 GPL2 w/ CPE |
| jakarta.validation:jakarta.validation-api | 3.1.1 | Apache License 2.0 |
| jakarta.xml.bind:jakarta.xml.bind-api | 4.0.5 | Eclipse Distribution License - v 1.0 |
| net.bytebuddy:byte-buddy | 1.18.17 | Apache License, Version 2.0 |
| org.antlr:antlr4-runtime | 4.13.2 | BSD-3-Clause |
| org.apache.commons:commons-lang3 | 3.21.0 | Apache-2.0 |
| org.apache.logging.log4j:log4j-api | 2.26.1 | Apache-2.0 |
| org.apache.logging.log4j:log4j-core | 2.26.1 | Apache-2.0 |
| org.apache.logging.log4j:log4j-jul | 2.26.1 | Apache-2.0 |
| org.apache.logging.log4j:log4j-slf4j2-impl | 2.26.1 | Apache-2.0 |
| org.apache.tomcat.embed:tomcat-embed-core | 11.0.30 | Apache License, Version 2.0 |
| org.apache.tomcat.embed:tomcat-embed-el | 11.0.30 | Apache License, Version 2.0 |
| org.apache.tomcat.embed:tomcat-embed-websocket | 11.0.30 | Apache License, Version 2.0 |
| org.aspectj:aspectjweaver | 1.9.27 | Eclipse Public License - v 2.0 |
| org.eclipse.angus:angus-activation | 2.0.3 | EDL 1.0 |
| org.eclipse.angus:angus-mail | 2.0.5 | EPL 2.0 또는 GPL2 w/ CPE 또는 EDL 1.0 |
| org.flywaydb:flyway-core | 12.11.0 | Apache License, Version 2.0 |
| org.flywaydb:flyway-mysql | 12.11.0 | Apache License, Version 2.0 |
| org.glassfish.jaxb:jaxb-core | 4.0.9 | Eclipse Distribution License - v 1.0 |
| org.glassfish.jaxb:jaxb-runtime | 4.0.9 | Eclipse Distribution License - v 1.0 |
| org.glassfish.jaxb:txw2 | 4.0.9 | Eclipse Distribution License - v 1.0 |
| org.hdrhistogram:HdrHistogram | 2.2.2 | Public Domain, per Creative Commons CC0 또는 BSD-2-Clause |
| org.hibernate.models:hibernate-models | 1.1.2 | Apache License Version 2.0 |
| org.hibernate.orm:hibernate-core | 7.4.18.Final | Apache License, Version 2.0 |
| org.hibernate.validator:hibernate-validator | 9.1.6.Final | Apache License 2.0 |
| org.jboss.logging:jboss-logging | 3.6.3.Final | Apache License 2.0 |
| org.jspecify:jspecify | 1.0.1 | The Apache License, Version 2.0 |
| org.mariadb.jdbc:mariadb-java-client | 3.5.11 | LGPL-2.1-or-later |
| org.reactivestreams:reactive-streams | 1.0.4 | MIT-0 |
| org.slf4j:slf4j-api | 2.0.20 | MIT |
| org.snakeyaml:snakeyaml-engine | 3.0.1 | Apache License, Version 2.0 |
| org.springdoc:springdoc-openapi-starter-common | 3.3.1 | The Apache License, Version 2.0 |
| org.springdoc:springdoc-openapi-starter-webmvc-api | 3.3.1 | The Apache License, Version 2.0 |
| org.springdoc:springdoc-openapi-starter-webmvc-ui | 3.3.1 | The Apache License, Version 2.0 |
| org.springframework.boot:spring-boot | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.boot:spring-boot-actuator | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.boot:spring-boot-actuator-autoconfigure | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.boot:spring-boot-autoconfigure | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.boot:spring-boot-data-commons | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.boot:spring-boot-data-jpa | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.boot:spring-boot-data-redis | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.boot:spring-boot-flyway | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.boot:spring-boot-health | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.boot:spring-boot-hibernate | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.boot:spring-boot-http-converter | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.boot:spring-boot-jackson | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.boot:spring-boot-jarmode-tools | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.boot:spring-boot-jdbc | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.boot:spring-boot-jpa | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.boot:spring-boot-mail | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.boot:spring-boot-micrometer-metrics | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.boot:spring-boot-micrometer-observation | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.boot:spring-boot-netty | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.boot:spring-boot-persistence | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.boot:spring-boot-security | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.boot:spring-boot-security-oauth2-resource-server | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.boot:spring-boot-servlet | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.boot:spring-boot-sql | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.boot:spring-boot-tomcat | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.boot:spring-boot-transaction | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.boot:spring-boot-validation | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.boot:spring-boot-web-server | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.boot:spring-boot-webmvc | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.data:spring-data-commons | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.data:spring-data-jpa | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.data:spring-data-keyvalue | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.data:spring-data-redis | 4.2.1 | Apache License, Version 2.0 |
| org.springframework.security:spring-security-config | 7.2.1 | Apache License, Version 2.0 |
| org.springframework.security:spring-security-core | 7.2.1 | Apache License, Version 2.0 |
| org.springframework.security:spring-security-crypto | 7.2.1 | Apache License, Version 2.0 |
| org.springframework.security:spring-security-oauth2-core | 7.2.1 | Apache License, Version 2.0 |
| org.springframework.security:spring-security-oauth2-jose | 7.2.1 | Apache License, Version 2.0 |
| org.springframework.security:spring-security-oauth2-resource-server | 7.2.1 | Apache License, Version 2.0 |
| org.springframework.security:spring-security-web | 7.2.1 | Apache License, Version 2.0 |
| org.springframework:spring-aop | 7.1.1 | Apache License, Version 2.0 |
| org.springframework:spring-aspects | 7.1.1 | Apache License, Version 2.0 |
| org.springframework:spring-beans | 7.1.1 | Apache License, Version 2.0 |
| org.springframework:spring-context | 7.1.1 | Apache License, Version 2.0 |
| org.springframework:spring-context-support | 7.1.1 | Apache License, Version 2.0 |
| org.springframework:spring-core | 7.1.1 | Apache License, Version 2.0 |
| org.springframework:spring-expression | 7.1.1 | Apache License, Version 2.0 |
| org.springframework:spring-jdbc | 7.1.1 | Apache License, Version 2.0 |
| org.springframework:spring-messaging | 7.1.1 | Apache License, Version 2.0 |
| org.springframework:spring-orm | 7.1.1 | Apache License, Version 2.0 |
| org.springframework:spring-oxm | 7.1.1 | Apache License, Version 2.0 |
| org.springframework:spring-tx | 7.1.1 | Apache License, Version 2.0 |
| org.springframework:spring-web | 7.1.1 | Apache License, Version 2.0 |
| org.springframework:spring-webmvc | 7.1.1 | Apache License, Version 2.0 |
| org.webjars:swagger-ui | 5.36.0 | Apache-2.0 |
| org.webjars:webjars-locator-lite | 1.1.5 | MIT |
| org.yaml:snakeyaml | 2.7 | Apache License, Version 2.0 |
| redis.clients.authentication:redis-authx-core | 0.1.1-beta2 | MIT |
| tools.jackson.core:jackson-core | 3.1.9 | The Apache Software License, Version 2.0 |
| tools.jackson.core:jackson-databind | 3.1.9 | The Apache Software License, Version 2.0 |
| tools.jackson.dataformat:jackson-dataformat-yaml | 3.1.9 | The Apache Software License, Version 2.0 |
