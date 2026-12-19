// 앱 표시 이름이 Capacitor(iOS·Android)에서 Timebar Diary로 통일되고, 앱 ID와 Electron 이름은 그대로인지 검사한다(DESIGN.md D7, 7장).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const frontend = fileURLToPath(new URL('../', import.meta.url))
const text = rel => readFileSync(path.join(frontend, rel), 'utf8')
const NAME = 'Timebar Diary'

test('Capacitor appName이 Timebar Diary다', () => {
  assert.match(text('capacitor.config.ts'), new RegExp(`appName:\\s*'${NAME}'`))
})

test('iOS CFBundleDisplayName이 Timebar Diary다', () => {
  assert.match(text('ios/App/App/Info.plist'), new RegExp(`<key>CFBundleDisplayName</key>\\s*<string>${NAME}</string>`))
})

test('Android app_name과 title_activity_main이 Timebar Diary다', () => {
  const strings = text('android/app/src/main/res/values/strings.xml')
  assert.match(strings, new RegExp(`<string name="app_name">${NAME}</string>`))
  assert.match(strings, new RegExp(`<string name="title_activity_main">${NAME}</string>`))
})

test('앱 ID는 바꾸지 않는다(설치본이 이어서 업데이트되게)', () => {
  assert.match(text('capacitor.config.ts'), /appId:\s*'kr\.timeflow\.app'/)
  assert.match(text('android/app/build.gradle'), /applicationId "kr\.timeflow\.app"/)
  assert.match(text('ios/App/App.xcodeproj/project.pbxproj'), /PRODUCT_BUNDLE_IDENTIFIER = kr\.timeflow\.app;/)
  assert.match(text('electron-builder.yml'), /^appId: kr\.timeflow\.desktop$/m)
})

test('Electron productName은 설치 경로가 바뀌므로 이번에는 유지한다(DESIGN.md 7장)', () => {
  assert.match(text('electron-builder.yml'), /^productName: Timeflow$/m)
})
