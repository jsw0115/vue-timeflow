// 앱(Capacitor)에서 상태 표시줄이 화면 테마를 따르고, 키보드가 열리면 하단 탭이 숨고 고른 칸이 보이며, 휴대폰만 세로로 고정되는지 검사한다(IMP-074).
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ref } from 'vue'
import postcss from 'postcss'
import { startSsr, stopSsr, load } from './helpers/ssr.mjs'

const text = (rel) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8')
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
const CANVAS = { light: '#F7F7F6', dark: '#111211', contrast: '#FFFFFF', pastel: '#F5F2FC' }

/** 앱(web이면 브라우저)을 새로 켠다. 플러그인과 화면만 가짜고, 테마 저장소는 진짜다. */
async function open({ platform = 'android', web = false, install = {} } = {}) {
  await stopSsr()
  await startSsr()
  localStorage.clear(); sessionStorage.clear()
  globalThis.Capacitor = web ? undefined : { isNativePlatform: () => true }
  const calls = [], heard = {}, media = {}, view = {}, page = {}
  const system = { dark: false }
  globalThis.window = { matchMedia: (query) => ({ get matches() { return query.includes('dark') && system.dark }, addEventListener: (_type, fn) => { media[query] = fn } }) }
  const root = { dataset: {} }
  const doc = globalThis.document = {
    documentElement: root,
    activeElement: null,
    addEventListener: (type, fn) => { page[type] = fn },
    defaultView: {
      addEventListener: (type, fn) => { view[type] = fn },
      getComputedStyle: () => ({ getPropertyValue: (name) => (name === '--c-canvas' ? ' ' + (CANVAS[root.dataset.theme] ?? '') : '') }),
    },
  }
  const record = (name) => async (options) => { calls.push([name, options]) }
  const plugins = {
    platform,
    Keyboard: { addListener: (event, fn) => { heard[event] = fn }, setAccessoryBarVisible: record('setAccessoryBarVisible') },
    StatusBar: { setStyle: record('setStyle'), setBackgroundColor: record('setBackgroundColor'), setOverlaysWebView: record('setOverlaysWebView') },
    WindowBackground: { setColor: record('setColor') },
  }
  const store = await load('store/theme.js')
  store.applyTheme(); store.watchSystemTheme()
  const { installNativeShell } = await load('shell/nativeShell.js')
  await installNativeShell({ plugins, doc, ...install })
  await settle()
  const last = (name) => calls.findLast(([called]) => called === name)?.[1]
  return { calls, last, heard, root, doc, view, page, store, system, media }
}
after(stopSsr)

test('web does nothing: 브라우저에서는 플러그인을 부르거나 표시를 남기지 않는다', async () => {
  const web = await open({ web: true })
  assert.deepEqual([web.calls, web.heard, web.view, web.page], [[], {}, {}, {}])
  web.store.themeState.theme = 'dark'
  await settle()
  assert.deepEqual([web.calls, web.root.dataset], [[], { theme: 'dark' }])
  // 전역 Capacitor는 @capacitor/core를 불러오기만 해도 생긴다. 플러그인은 앱에서만 불러온다
  assert.equal(globalThis.Capacitor, undefined)
  assert.doesNotMatch(text('src/shell/nativeShell.js'), /^import .*@capacitor/m)
})

test('keyboard hides the tab bar: 열리면 표시를 달고 닫히면 지운다', async () => {
  const app = await open()
  app.heard.keyboardWillShow({ keyboardHeight: 300 })
  assert.equal(app.root.dataset.keyboard, 'open')
  app.heard.keyboardWillHide()
  assert.equal(app.root.dataset.keyboard, undefined)
  const hidden = []
  postcss.parse(text('src/design-system/layout.css')).walkRules(':root[data-keyboard="open"] .app-tabbar', (rule) => rule.walkDecls((d) => hidden.push(`${d.prop}: ${d.value}`)))
  assert.deepEqual(hidden, ['display: none'])
})

test('keyboard keeps the focused field visible: 웹뷰가 줄어든 뒤 고른 칸을 옮기고, 닫힌 동안에는 옮기지 않는다', async () => {
  const app = await open(), moved = []
  app.doc.activeElement = { scrollIntoView: (options) => moved.push(options) }
  app.view.resize()
  assert.deepEqual(moved, [], '키보드가 닫혀 있을 때의 크기 변화(회전)에는 옮기지 않는다')
  app.heard.keyboardWillShow({ keyboardHeight: 300 })
  app.view.resize()
  assert.deepEqual(moved, [{ block: 'nearest' }])
  // 크기 변화가 알림보다 먼저 온 때를 위해 다 열린 뒤에도 한 번 옮긴다
  app.heard.keyboardDidShow({ keyboardHeight: 300 })
  assert.equal(moved.length, 2)
  app.heard.keyboardWillHide()
  app.view.resize()
  assert.equal(moved.length, 2)
  app.doc.activeElement = null
  app.heard.keyboardWillShow({ keyboardHeight: 300 })
  assert.doesNotThrow(() => app.view.resize())
})

test('status bar follows the app theme: 라이트·고대비·파스텔은 어두운 글자, 다크는 밝은 글자이고 배경도 함께 바뀐다', async () => {
  const { Style } = await import('@capacitor/status-bar')
  const theme = ref('light')
  const app = await open({ install: { theme } })
  assert.deepEqual(app.last('setStyle'), { style: Style.Light })
  for (const [name, style] of [['dark', Style.Dark], ['contrast', Style.Light], ['dark', Style.Dark], ['pastel', Style.Light]]) {
    app.root.dataset.theme = theme.value = name
    await settle()
    assert.deepEqual(app.last('setStyle'), { style }, name)
    assert.deepEqual([app.last('setColor'), app.last('setBackgroundColor')], [{ color: CANVAS[name] }, { color: CANVAS[name] }], name)
  }
})

test('status bar follows the app theme: 고른 모드와 시스템 따르기 모두 화면에 적용된 테마를 따른다', async () => {
  const { Style } = await import('@capacitor/status-bar')
  const app = await open()
  app.system.dark = true
  app.media['(prefers-color-scheme: dark)']()
  await settle()
  assert.deepEqual(app.last('setStyle'), { style: Style.Light }, '따르기를 껐으면 시스템이 어두워져도 그대로다')
  app.store.themeState.followSystem = true
  await settle()
  assert.deepEqual([app.last('setStyle'), app.last('setColor')], [{ style: Style.Dark }, { color: CANVAS.dark }])
  // 시스템만 바뀌면 themeState는 그대로고 화면 테마만 바뀐다
  app.system.dark = false
  app.media['(prefers-color-scheme: dark)']()
  await settle()
  assert.deepEqual([app.last('setStyle'), app.last('setColor')], [{ style: Style.Light }, { color: CANVAS.light }])
})

test('status bar follows the app theme: iOS에서 화면을 덮은 창(카메라 등)이 닫혀 플러그인이 글자색을 되돌려도 앱 테마로 다시 맞춘다', async (t) => {
  const theme = ref('dark')
  const app = await open({ platform: 'ios', install: { theme } })
  t.mock.timers.enable({ apis: ['setTimeout'] })
  app.doc.visibilityState = 'hidden'
  app.page.visibilitychange()
  t.mock.timers.tick(5000)
  assert.equal(app.calls.filter(([name]) => name === 'setStyle').length, 1, '덮여 있는 동안에는 부르지 않는다')
  app.doc.visibilityState = 'visible'
  app.page.visibilitychange()
  // 되돌림은 화면이 다시 보인 뒤 창이 다 내려갔을 때 온다(iOS 27.3 실측 517ms)
  t.mock.timers.tick(520)
  app.calls.push(['setStyle', { style: 'DEFAULT' }])
  t.mock.timers.tick(1000)
  assert.deepEqual(app.last('setStyle'), { style: 'DARK' })
})

test('읽을 수 없는 색으로 앱이 꺼지지 않는다: 화면은 빈 색을 보내지 않고 네이티브는 거절한다', async () => {
  const theme = ref('light')
  const app = await open({ install: { theme } })
  const sent = () => app.calls.filter(([name]) => name === 'setColor' || name === 'setBackgroundColor').length
  assert.equal(sent(), 2)
  app.root.dataset.theme = theme.value = 'no-canvas'
  await settle()
  assert.deepEqual([sent(), app.last('setStyle')], [2, { style: 'LIGHT' }])
  // 플러그인 메서드에서 던진 예외는 Capacitor가 다시 던져 프로세스를 끝낸다
  const setColor = text('android/app/src/main/java/kr/timeflow/app/MainActivity.java').match(/public void setColor\([\s\S]*?runOnUiThread/)[0]
  assert.match(setColor, /if \(hex == null \|\| hex\.isEmpty\(\)\) \{\s*call\.reject\([^;]*;\s*return;/)
  assert.match(setColor, /try \{\s*color = WebColor\.parseColor\(hex\);\s*\} catch \(IllegalArgumentException \w+\) \{\s*call\.reject\([^;]*;\s*return;/)
})

test('플랫폼마다 필요한 것만 부른다: Android는 표시줄 자리의 배경, iOS는 키보드 위 도구 줄', async () => {
  const names = (app) => [...new Set(app.calls.map(([name]) => name))].sort()
  const android = await open({ platform: 'android' })
  assert.deepEqual(names(android), ['setBackgroundColor', 'setColor', 'setOverlaysWebView', 'setStyle'])
  assert.deepEqual(android.last('setOverlaysWebView'), { overlay: false })
  const ios = await open({ platform: 'ios' })
  assert.deepEqual(names(ios), ['setAccessoryBarVisible', 'setStyle'])
  assert.deepEqual(ios.last('setAccessoryBarVisible'), { isVisible: true })
})

test('앱을 켤 때 부르고, 창 배경은 라이트·다크의 --c-canvas와 같다', () => {
  assert.match(text('src/main.js'), /^installNativeShell\(\)\.catch\(console\.error\)$/m)
  const canvas = (rel) => text(rel).match(/<color name="canvas">(#[0-9A-F]{6})<\/color>/)?.[1]
  assert.deepEqual([canvas('android/app/src/main/res/values/colors.xml'), canvas('android/app/src/main/res/values-night/colors.xml')], [CANVAS.light, CANVAS.dark])
  assert.match(text('android/app/src/main/res/values/styles.xml'), /<style name="AppTheme\.NoActionBar"[\s\S]*?<item name="android:windowBackground">@color\/canvas<\/item>[\s\S]*?<\/style>/)
  const tokens = {}
  postcss.parse(text('src/design-system/tokens.css')).walkDecls('--c-canvas', (d) => { tokens[d.parent.selector.match(/data-theme="?(\w+)/)[1]] = d.value })
  assert.deepEqual(tokens, CANVAS)
})

test('앱을 켤 때와 계정이 바뀔 때 부른 것이 실패하면 콘솔에 남기고, 처리되지 않은 거절을 남기지 않는다', async () => {
  // main.js는 node에서 불러올 수 없어 그 줄들만 떼어 돌린다
  const lines = text('src/main.js').match(/^(?:installNativeShell|clearExports|watch)\(.*$/gm)
  assert.equal(lines.length, 3)
  const errors = [], refuse = (name) => async () => { throw new Error(name) }
  new Function('installNativeShell', 'clearExports', 'watch', 'session', 'console', lines.join('\n'))(refuse('shell'), refuse('exports'), (_source, changed) => changed(), {}, { error: (error) => errors.push(error.message) })
  await settle()
  assert.deepEqual(errors, ['shell', 'exports', 'exports'])
})

test('Android: 여백은 웹뷰가 시스템 줄을 피하고, 키보드가 뜨면 웹뷰가 줄어든다', () => {
  const config = text('capacitor.config.ts')
  // 켜 두면 화면을 돌리거나 접을 때 표시줄 색을 시스템 테마로 되돌린다
  assert.match(config, /SystemBars: \{ disabled: true \}/)
  // 이 설정은 키보드 높이가 바뀔 때 맞추지 않아 MainActivity가 창 inset으로 직접 맞춘다. 둘을 함께 쓰면 두 번 줄어든다
  assert.doesNotMatch(config, /resizeOnFullScreen/)
  // Android 14까지는 adjustResize가 혼자 줄인다. 버전 조건이 없으면 거기서도 두 번 줄어든다
  assert.match(text('android/app/src/main/java/kr/timeflow/app/MainActivity.java'), /if \(Build\.VERSION\.SDK_INT >= Build\.VERSION_CODES\.VANILLA_ICE_CREAM\) \{\s*ViewCompat\.setOnApplyWindowInsetsListener\([^}]*systemBars\(\) \| WindowInsetsCompat\.Type\.displayCutout\(\)[^}]*getInsets\(WindowInsetsCompat\.Type\.ime\(\)\)\.bottom;[^}]*Math\.max\(bars\.bottom, keyboard\)[^}]*return WindowInsetsCompat\.CONSUMED/)
  assert.match(config, /loggingBehavior: 'none'/)
  assert.match(text('android/app/src/main/AndroidManifest.xml'), /android:windowSoftInputMode="adjustResize"/)
})

test('로그인처럼 셸이 없는 화면은 상태 표시줄 자리를 비우고, 내려도 그 자리에 내용이 비치지 않는다', () => {
  const strip = {}
  postcss.parse(text('src/styles.css')).walkRules('main.bare-main::before', (rule) => rule.walkDecls((d) => { strip[d.prop] = d.value }))
  assert.deepEqual([strip.position, strip.top, strip.height, strip.background], ['sticky', '0', 'env(safe-area-inset-top)', 'var(--c-canvas)'])
  // 화면 높이만큼 채우는 면은 그 자리를 뺀다. 빼지 않으면 짧은 화면도 띠 높이만큼 스크롤된다
  const full = {}
  postcss.parse(text('src/styles.css')).walkDecls('min-height', (d) => { if (d.value.includes('100vh')) full[d.parent.selector] = d.value })
  const inset = 'env(safe-area-inset-top)'
  assert.deepEqual(full, {
    '.auth-split': `calc(100vh - ${inset})`, '.auth-page': `calc(100vh - ${inset})`,
    '.interstitial': `calc(100vh - 40px - ${inset})`, '.sheet-scrim': `calc(100vh - 40px - ${inset})`, '.confirm-scrim': `calc(100vh - 40px - ${inset})`,
  })
})

test('phones stay portrait, tablets rotate: 휴대폰은 세로 하나, 태블릿과 펼친 폴더블은 회전한다(D14)', () => {
  const plist = text('ios/App/App/Info.plist')
  const allowed = (key) => [...plist.match(new RegExp(`<key>${key}</key>\\s*<array>([\\s\\S]*?)</array>`))[1].matchAll(/<string>UIInterfaceOrientation(\w+)<\/string>/g)].map((m) => m[1])
  assert.deepEqual(allowed('UISupportedInterfaceOrientations'), ['Portrait'])
  assert.deepEqual(allowed('UISupportedInterfaceOrientations~ipad').sort(), ['LandscapeLeft', 'LandscapeRight', 'Portrait', 'PortraitUpsideDown'])
  const activity = text('android/app/src/main/java/kr/timeflow/app/MainActivity.java')
  assert.match(activity, /smallestScreenWidthDp < 600 \? ActivityInfo\.SCREEN_ORIENTATION_PORTRAIT : ActivityInfo\.SCREEN_ORIENTATION_UNSPECIFIED/)
  // 폴더블을 접고 펴면 Activity는 그대로고 설정만 바뀐다
  assert.match(activity, /void onConfigurationChanged\(/)
  assert.doesNotMatch(text('android/app/src/main/AndroidManifest.xml'), /screenOrientation/)
})
