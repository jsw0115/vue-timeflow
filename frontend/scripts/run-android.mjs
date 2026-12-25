// 동기화한 Android 앱을 켜져 있는 에뮬레이터에 빌드·설치·실행한다. 대상 없이 `cap run android`를 부르면 선택 창이 떠서, 입력 없는 셸에서는 빌드 없이 성공으로 끝난다.
// 실제 기기는 serial을 지정할 때만 쓴다. 서명이 다른 같은 앱은 지우고 다시 설치해 앱 자료가 사라지므로 자동으로 고르지 않는다.
// 필요: JAVA_HOME은 JDK 21(Capacitor 7), ANDROID_HOME은 Android SDK. 로컬 API를 쓰려면 VITE_API_BASE_URL을 함께 준다.
// 사용: VITE_API_BASE_URL=http://localhost:8080 npm run mobile:android              (켜져 있는 에뮬레이터가 하나일 때)
//       VITE_API_BASE_URL=http://localhost:8080 npm run mobile:android -- <serial>  (지정한 대상)
import { execFileSync, spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT
const adb = sdk ? join(sdk, 'platform-tools', 'adb') : 'adb'
function listDevices() {
  let output
  try {
    output = execFileSync(adb, ['devices'], { encoding: 'utf8' })
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    fail(`adb를 찾지 못했습니다(${adb}). ANDROID_HOME을 Android SDK 경로로 지정하세요.`)
  }
  return output
    .split('\n')
    .map((line) => line.trim().split('\t'))
    .filter(([, state]) => state)
}
function fail(...lines) {
  console.error(lines.join('\n'))
  process.exit(1)
}
// adb와 cap은 실패 이유를 직접 출력하므로 Node 스택 없이 그 종료 코드로 끝낸다
function run(file, args, options) {
  const { status } = spawnSync(file, args, { stdio: 'inherit', ...options })
  if (status !== 0) process.exit(status ?? 1)
}
const isEmulator = (serial) => serial.startsWith('emulator-')
const requested = process.argv[2]
// 이번에 adb 서버를 띄웠으면 에뮬레이터가 아직 목록에 없을 수 있다. 원래 떠 있던 서버의 빈 목록은 켜진 것이 없다는 뜻이라 기다리지 않는다
// shortcut: 다른 프로그램이 방금 띄운 서버는 원래 떠 있던 것으로 보여 한 번만 본다. 그때는 다시 실행하면 된다
const { stdout, stderr } = spawnSync(adb, ['start-server'], { encoding: 'utf8' })
if (stderr) process.stderr.write(stderr)
const startedServer = `${stdout}${stderr}`.includes('daemon started')
// offline인 에뮬레이터는 몇 초 다시 본다. 그 뒤에는 준비된 것만 보고 고른다
function settled(devices) {
  if (requested) return devices.some(([serial, state]) => serial === requested && state === 'device')
  const emulators = devices.filter(([serial]) => isEmulator(serial))
  return (emulators.length > 0 || !startedServer) && emulators.every(([, state]) => state === 'device')
}
let devices = listDevices()
for (let i = 0; i < 10 && !settled(devices); i++) {
  await sleep(300)
  devices = listDevices()
}
const ready = devices.filter(([, state]) => state === 'device').map(([serial]) => serial)
const emulators = ready.filter(isEmulator)
const howToPick = 'npm run mobile:android -- <serial>'
if (!requested && emulators.length > 1) {
  fail(`에뮬레이터가 여럿이라 고르지 않습니다: ${emulators.join(', ')}`, `대상을 지정하세요: ${howToPick}`)
}
if (!requested && !emulators.length) {
  const others = ready.filter((serial) => !isEmulator(serial))
  fail(
    '켜져 있는 에뮬레이터가 없습니다. `$ANDROID_HOME/emulator/emulator -avd <이름>`으로 켠 뒤 다시 실행하세요.',
    `실제 기기에 설치하려면 serial을 지정하세요: ${howToPick}${others.length ? ` (연결된 기기: ${others.join(', ')})` : ''}`,
  )
}
const target = requested || emulators[0]
// debug 빌드가 부르는 http://localhost:8080을 이 PC로 잇는다. 에뮬레이터나 adb 서버가 다시 뜨면 사라진다.
run(adb, ['-s', target, 'reverse', 'tcp:8080', 'tcp:8080'])
const cap = fileURLToPath(new URL('../node_modules/@capacitor/cli/bin/capacitor', import.meta.url))
run(process.execPath, [cap, 'run', 'android', '--target', target], { cwd: fileURLToPath(new URL('..', import.meta.url)) })
