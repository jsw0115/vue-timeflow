// Android 앱이 `npm run mobile:android`로 빌드되고(실행 권한, Java 17) debug 빌드에서만 로컬 API를 평문으로 부르는지 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'

const url = (rel) => new URL('../' + rel, import.meta.url)
const text = (rel) => readFileSync(url(rel), 'utf8')

test('gradlew를 바로 실행할 수 있다', { skip: process.platform === 'win32' }, () => {
  assert.ok(statSync(url('android/gradlew')).mode & 0o100)
})

test('JDK 21 미만으로 빌드할 때만 Java 17을 대상으로 낮춘다', () => {
  const gradle = text('android/build.gradle')
  assert.match(gradle, /!JavaVersion\.current\(\)\.isCompatibleWith\(JavaVersion\.VERSION_21\)/)
  assert.match(gradle, /sourceCompatibility JavaVersion\.VERSION_17\s+targetCompatibility JavaVersion\.VERSION_17/)
})

test('debug 빌드는 평문을 localhost에만 허용한다', () => {
  assert.match(text('android/app/src/debug/AndroidManifest.xml'), /android:networkSecurityConfig="@xml\/network_security_config"/)
  const config = text('android/app/src/debug/res/xml/network_security_config.xml')
  assert.deepEqual([...config.matchAll(/<domain\b[^>]*>([^<]+)<\/domain>/g)].map((m) => m[1]), ['localhost'])
  assert.doesNotMatch(config, /base-config/)
})

test('release에 함께 들어가는 설정에는 평문·섞인 콘텐츠 허용이 없다', () => {
  assert.doesNotMatch(text('android/app/src/main/AndroidManifest.xml'), /usesCleartextTraffic|networkSecurityConfig/)
  assert.doesNotMatch(text('capacitor.config.ts'), /allowMixedContent|cleartext/)
})
