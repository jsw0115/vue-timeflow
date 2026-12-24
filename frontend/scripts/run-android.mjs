// 동기화한 Android 앱을 켜져 있는 에뮬레이터(없으면 연결된 기기)에 빌드·설치·실행한다. 대상 없이 `cap run android`를 부르면 선택 창이 떠서, 입력 없는 셸에서는 빌드 없이 성공으로 끝난다.
// 필요: JAVA_HOME은 JDK 21(Capacitor 7), ANDROID_HOME은 Android SDK. 로컬 API를 쓰려면 VITE_API_BASE_URL을 함께 준다.
// 사용: VITE_API_BASE_URL=http://localhost:8080 npm run mobile:android              (자동으로 고름)
//       VITE_API_BASE_URL=http://localhost:8080 npm run mobile:android -- <serial>  (지정한 대상)
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT
const adb = sdk ? join(sdk, 'platform-tools', 'adb') : 'adb'
function listReady() {
  let devices
  try {
    devices = execFileSync(adb, ['devices'], { encoding: 'utf8' })
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    console.error(`adb를 찾지 못했습니다(${adb}). ANDROID_HOME을 Android SDK 경로로 지정하세요.`)
    process.exit(1)
  }
  return devices
    .split('\n')
    .map((line) => line.trim().split('\t'))
    .filter(([, state]) => state === 'device')
    .map(([serial]) => serial)
}
const requested = process.argv[2]
let ready = listReady()
// adb 서버가 막 떴으면 에뮬레이터가 잠깐 offline이거나 목록에 없어 몇 초 다시 본다
for (let i = 0; i < 10 && !(requested ? ready.includes(requested) : ready.length); i++) {
  await sleep(300)
  ready = listReady()
}
const target = requested || ready.find((serial) => serial.startsWith('emulator-')) || ready[0]
if (!target) {
  console.error('켜져 있는 Android 에뮬레이터나 기기가 없습니다.')
  process.exit(1)
}
// debug 빌드가 부르는 http://localhost:8080을 이 PC로 잇는다. 에뮬레이터나 adb 서버가 다시 뜨면 사라진다.
execFileSync(adb, ['-s', target, 'reverse', 'tcp:8080', 'tcp:8080'], { stdio: 'inherit' })
const cap = fileURLToPath(new URL('../node_modules/@capacitor/cli/bin/capacitor', import.meta.url))
execFileSync(process.execPath, [cap, 'run', 'android', '--target', target], { cwd: fileURLToPath(new URL('..', import.meta.url)), stdio: 'inherit' })
