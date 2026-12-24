// Android 앱이 `npm run mobile:android`로 빌드되고(실행 권한, Java 17) debug 빌드에서만 로컬 API를 평문으로 부르는지 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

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

test('mobile:android는 동기화한 뒤 실행 스크립트를 부른다', () => {
  assert.equal(JSON.parse(text('package.json')).scripts['mobile:android'], 'npm run mobile:sync && node scripts/run-android.mjs')
})

// 가짜 adb로 돌린다. reverse를 실패시켜 cap run까지 가지 않는다
function runWithDevices(devices) {
  const sdk = mkdtempSync(join(tmpdir(), 'fake-sdk-'))
  mkdirSync(join(sdk, 'platform-tools'))
  writeFileSync(join(sdk, 'platform-tools', 'adb'), `#!/bin/sh\nif [ "$1" = devices ]; then printf 'List of devices attached\\n${devices}'; exit 0; fi\necho "adb $*" >&2; exit 9\n`, { mode: 0o755 })
  const result = spawnSync(process.execPath, [fileURLToPath(url('scripts/run-android.mjs'))], { env: { ...process.env, ANDROID_HOME: sdk }, encoding: 'utf8', timeout: 20000 })
  rmSync(sdk, { recursive: true, force: true })
  return result
}

test('실행 스크립트는 켜져 있는 에뮬레이터를 골라 8080을 잇는다', { skip: process.platform === 'win32' }, () => {
  const result = runWithDevices('emulator-5556\\toffline\\nR3CN\\tdevice\\nemulator-5554\\tdevice\\n')
  assert.match(result.stderr, /adb -s emulator-5554 reverse tcp:8080 tcp:8080/)
})

test('실행 스크립트는 대상이 없으면 성공으로 끝나지 않는다', { skip: process.platform === 'win32' }, () => {
  const result = runWithDevices('emulator-5556\\toffline\\n')
  assert.equal(result.status, 1)
  assert.match(result.stderr, /에뮬레이터/)
})
