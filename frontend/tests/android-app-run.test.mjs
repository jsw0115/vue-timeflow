// Android 앱이 `npm run mobile:android`로 빌드·설치되고(실행 권한, 실행 스크립트) debug 빌드에서만 로컬 API를 평문으로 부르는지 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const url = (rel) => new URL('../' + rel, import.meta.url)
const text = (rel) => readFileSync(url(rel), 'utf8')

test('gradlew를 바로 실행할 수 있다', { skip: process.platform === 'win32' }, () => {
  assert.ok(statSync(url('android/gradlew')).mode & 0o100)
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
  const release = fileURLToPath(url('android/app/src/release'))
  const files = existsSync(release) ? readdirSync(release, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()) : []
  for (const entry of files) assert.doesNotMatch(readFileSync(join(entry.parentPath, entry.name), 'utf8'), /cleartext|networkSecurityConfig/i, entry.name)
})

test('mobile:android는 동기화한 뒤 실행 스크립트를 부른다', () => {
  assert.equal(JSON.parse(text('package.json')).scripts['mobile:android'], 'npm run mobile:sync && node scripts/run-android.mjs')
})

// 실행 스크립트를 임시 폴더에 복사해 가짜 adb와 가짜 Capacitor CLI로 끝까지 돌린다. later는 두 번째부터의 `adb devices` 결과다
// started는 `adb start-server`가 서버를 이번에 띄운 상황이다. 결과의 polls는 `adb devices`를 부른 횟수다
function runScript({ devices = [], later = devices, started = false, args = [], capExit = 0, reverseExit = 0, sdk } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'run-android-'))
  const put = (rel, body, mode) => {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), body, { mode })
  }
  const list = (lines) => ['List of devices attached', ...lines.map((line) => line.replace(' ', '\\t'))].join('\\n') + '\\n'
  put('scripts/run-android.mjs', text('scripts/run-android.mjs'))
  put('node_modules/@capacitor/cli/bin/capacitor', `console.log('cap ' + JSON.stringify(process.argv.slice(2)))\nprocess.exit(${capExit})\n`)
  put('sdk/platform-tools/adb', `#!/bin/sh
if [ "$1" = devices ]; then
  if [ -f "$0.calls" ]; then printf '${list(later)}'; else printf '${list(devices)}'; fi
  echo >> "$0.calls"
  exit 0
fi
if [ "$1" = start-server ]; then ${started ? "echo '* daemon started successfully' >&2; " : ''}exit 0; fi
echo "adb $*"; exit ${reverseExit}
`, 0o755)
  const result = spawnSync(process.execPath, [join(root, 'scripts/run-android.mjs'), ...args], { env: { ...process.env, ANDROID_HOME: sdk ?? join(root, 'sdk') }, encoding: 'utf8', timeout: 20000 })
  const calls = join(root, 'sdk/platform-tools/adb.calls')
  const polls = existsSync(calls) ? readFileSync(calls, 'utf8').length : 0
  rmSync(root, { recursive: true, force: true })
  return { ...result, polls }
}

const noStack = (result) => assert.doesNotMatch(result.stderr, /^\s+at /m)
function installed(result, serial) {
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(result.stdout.trim().split('\n'), [`adb -s ${serial} reverse tcp:8080 tcp:8080`, `cap ["run","android","--target","${serial}"]`])
}
// stdout이 비었다는 것은 reverse도 cap run도 부르지 않았다는 뜻이다
function refused(result, message) {
  assert.equal(result.stdout, '')
  assert.equal(result.status, 1)
  assert.match(result.stderr, message)
  noStack(result)
}
const posix = { skip: process.platform === 'win32' }

test('늦게 뜨는 에뮬레이터를 기다려 휴대폰이 아니라 에뮬레이터에 설치한다', posix, () => {
  installed(runScript({ devices: ['emulator-5554 offline', 'R3CN device'], later: ['emulator-5554 device', 'R3CN device'] }), 'emulator-5554')
})

test('에뮬레이터가 끝내 안 뜨면 연결된 휴대폰에 설치하지 않고 지정 방법을 알린다', posix, () => {
  refused(runScript({ devices: ['emulator-5554 offline', 'R3CN device'] }), /-- <serial>.*R3CN/)
})

test('아무것도 없으면 에뮬레이터를 켜는 방법을 알린다', posix, () => {
  refused(runScript(), /에뮬레이터[\s\S]*-avd[\s\S]*-- <serial>/)
})

test('adb 서버가 이미 떠 있고 에뮬레이터가 없으면 다시 보지 않고 바로 끝낸다', posix, () => {
  const result = runScript({ devices: ['R3CN device'] })
  refused(result, /-avd/)
  assert.equal(result.polls, 1)
})

test('이번에 뜬 adb 서버는 아직 목록에 없는 에뮬레이터를 기다린다', posix, () => {
  installed(runScript({ started: true, later: ['emulator-5554 device'] }), 'emulator-5554')
})

test('에뮬레이터가 둘이면 고르지 않는다', posix, () => {
  refused(runScript({ devices: ['emulator-5554 device', 'emulator-5556 device'] }), /emulator-5554, emulator-5556[\s\S]*-- <serial>/)
})

test('다른 에뮬레이터가 아직 offline이면 기다린 뒤 판단한다', posix, () => {
  refused(runScript({ devices: ['emulator-5554 offline', 'emulator-5556 device'], later: ['emulator-5554 device', 'emulator-5556 device'] }), /emulator-5554, emulator-5556/)
})

test('끝내 offline인 에뮬레이터는 건너뛴다', posix, () => {
  installed(runScript({ devices: ['emulator-5556 offline', 'R3CN device', 'emulator-5554 device'] }), 'emulator-5554')
})

test('serial을 지정하면 그 기기에 설치한다', posix, () => {
  installed(runScript({ devices: ['emulator-5554 device', 'R3CN device'], args: ['R3CN'] }), 'R3CN')
})

test('지정한 serial이 준비될 때까지 다시 본 뒤 설치한다', posix, () => {
  const result = runScript({ devices: ['R3CN offline', 'emulator-5554 device'], later: ['R3CN device', 'emulator-5554 device'], args: ['R3CN'] })
  installed(result, 'R3CN')
  assert.equal(result.polls, 2)
})

test('reverse가 실패하면 cap run 없이 그 종료 코드로 끝난다', posix, () => {
  const result = runScript({ args: ['NOPE'], reverseExit: 3 })
  assert.equal(result.status, 3)
  assert.doesNotMatch(result.stdout, /^cap /m)
  noStack(result)
})

test('cap run이 실패하면 그 종료 코드로 끝난다', posix, () => {
  const result = runScript({ devices: ['emulator-5554 device'], capExit: 7 })
  assert.equal(result.status, 7)
  noStack(result)
})

test('adb가 없으면 설정할 것을 한 줄로 알린다', () => {
  const result = runScript({ sdk: join(tmpdir(), 'no-such-sdk') })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /^adb를 찾지 못했습니다.*ANDROID_HOME.*\n$/)
})
