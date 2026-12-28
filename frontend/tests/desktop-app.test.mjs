// 데스크톱 앱이 자기 출처(timebar://app)에서 dist 안의 파일만 주고, 없는 자산은 404, 그 밖의 주소는 index.html을 주는지, 창 규칙·앱 하나만 켜기·개발 실행 분리와 포장 설정을 검사한다(데스크톱 설계 3-1·3-3·3-5).
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { child, launch, root, text } from './helpers/electron.mjs'

const get = async (url, opened = launch()) => {
  const app = await opened
  const response = await app.handlers.timebar({ url })
  return [response.status, await response.text()]
}

test('포장한 앱은 timebar://app/을 열고, 스킴은 준비되기 전에 standard·secure로 등록한다', async () => {
  const app = await launch()
  assert.deepEqual(app.loaded, ['timebar://app/'])
  assert.deepEqual(app.privileges, [{ scheme: 'timebar', privileges: { standard: true, secure: true, supportFetchAPI: true } }])
  assert.deepEqual(app.order, ['register', 'lock', 'ready', 'handle', 'load'])
  assert.deepEqual((await launch({ isPackaged: false })).loaded, ['http://localhost:5173'])
})

test('dist의 파일은 그 파일을, 화면 주소는 index.html을 준다', async () => {
  assert.deepEqual(await get('timebar://app/assets/app.js'), [200, 'script'])
  assert.deepEqual(await get('timebar://app/favicon.svg?v=1'), [200, 'icon'])
  for (const route of ['', '/', '/auth/login', '/settings/security?tab=1#top', '/assets', '/diary/%ED%95%9C']) assert.deepEqual(await get('timebar://app' + route), [200, 'index'], route)
})

test('없는 자산·다른 호스트·깨진 인코딩은 404다', async () => {
  for (const url of ['timebar://app/assets/missing.js', 'timebar://other/', 'timebar://other/assets/app.js', 'timebar://app:80/', 'timebar://app/%E0%A4%A']) assert.equal((await get(url))[0], 404, url)
})

test('dist 밖의 파일은 어떤 주소로도 주지 않는다', async () => {
  const outside = [
    '/..%2fpackage.json', '/%2e%2e%2fpackage.json', '/%2E%2E%2Fpackage.json', '/../package.json',
    '/..%2fdist-secret%2fkey.txt', '/..%2f..%2f..%2f..%2fetc%2fhosts', '/%2fetc%2fhosts',
    '/assets/..%2f..%2fpackage.json', '/..%5cpackage.json', '/..%2fpackage.json%00',
  ]
  for (const route of outside) {
    const [status, body] = await get('timebar://app' + route)
    assert.ok(status === 404 || body === 'index', `${route} → ${status} ${body.slice(0, 40)}`)
  }
})

// Windows는 백슬래시도 구분자이고 드라이브·UNC 경로가 있다. Windows가 아닌 곳에서도 path.win32와 가짜 파일 목록으로 규칙을 본다
test('Windows 경로 규칙에서도 백슬래시·드라이브 문자·UNC로 dist 밖을 읽거나 들여다보지 않는다', async () => {
  const home = 'C:\\Program Files\\Timebar Diary\\resources\\app.asar'
  const dist = home + '\\dist\\'
  const files = new Set([dist + 'index.html', dist + 'assets\\app.js', home + '\\package.json', home + '\\dist-secret\\key.txt', 'C:\\Windows\\win.ini', 'D:\\secret.txt', '\\\\server\\share\\key.txt'])
  const looked = []
  const app = await launch({
    dir: home + '\\electron',
    modules: {
      'node:path': path.win32,
      'node:fs': { statSync: (file) => { looked.push(file); if (!files.has(file)) throw new Error('ENOENT'); return { isFile: () => true } } },
      'node:url': { pathToFileURL: (file) => file },
    },
    fetch: async (file) => new Response(file),
  })
  assert.deepEqual(await get('timebar://app/assets/app.js', app), [200, dist + 'assets\\app.js'])
  assert.deepEqual(await get('timebar://app/auth/login', app), [200, dist + 'index.html'])
  assert.equal((await get('timebar://app/assets/missing.js', app))[0], 404)
  const outside = [
    '/..%5cpackage.json', '/..%5Cdist-secret%5Ckey.txt', '/assets/..%5c..%5cpackage.json', '/assets%5c..%5c..%5cpackage.json', '/..%2f..%5cpackage.json',
    '/..%5c..%5c..%5c..%5c..%5cWindows%5cwin.ini', '/%5c..%5c..%5cpackage.json',
    '/C:%5cWindows%5cwin.ini', '/C:/Windows/win.ini', '/C%3a%2fWindows%2fwin.ini', '/D:%5csecret.txt', '/..%5cD:%5csecret.txt', '/..%5c..%5c..%5c..%5c..%5cD:%5csecret.txt',
    '/%5c%5cserver%5cshare%5ckey.txt', '/%2f%2fserver%2fshare%2fkey.txt', '/..%5c%5c%5cserver%5cshare%5ckey.txt',
  ]
  for (const route of outside) {
    const [status, served] = await get('timebar://app' + route, app)
    assert.ok(status === 404 || served === dist + 'index.html', `${route} → ${status} ${served}`)
  }
  // UNC 경로는 들여다보기만 해도 다른 컴퓨터에 접속한다
  assert.deepEqual(looked.filter((file) => !file.startsWith(dist)), [])
})

/* ---------------- 창 규칙(설계 3-3) ---------------- */

const BASES = [[true, 'timebar://app'], [false, 'http://localhost:5173']]
const deny = { action: 'deny' }
/** window가 url로 옮겨 가려는 것을 막는가 */
const stopped = (window, url) => { let prevented = false; window.on['will-navigate']({ url, preventDefault: () => { prevented = true } }); return prevented }

test('새 창: 인쇄 창과 앱의 관리자 주소만 열고, 웹 링크는 기본 브라우저로 보내며, 그 밖은 막는다', async () => {
  for (const [isPackaged, base] of BASES) {
    const app = await launch({ isPackaged })
    const [main] = app.windows
    // 인쇄 창은 window.open('')이다. 창 옵션을 주지 않는다
    for (const url of ['about:blank', '']) assert.deepEqual(main.open(url), { action: 'allow' }, url)
    // 관리자 창은 주 창과 같은 크기·보안 설정·preload를 받는다. outlivesOpener를 켜지 않아 주 창을 닫으면 함께 닫힌다(Electron 기본 동작)
    for (const route of ['/admin', '/admin/', '/admin/stats', '/admin?tab=1', '/admin#top']) assert.deepEqual(main.open(base + route), { action: 'allow', overrideBrowserWindowOptions: main.options }, base + route)
    assert.deepEqual(main.options.webPreferences, { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(root, 'electron', 'preload.cjs') })
    assert.deepEqual(app.external, [])
    const web = ['https://example.com/a?b=1', 'http://example.com/']
    for (const url of web) assert.deepEqual(main.open(url), deny, url)
    assert.deepEqual(app.external, web)
    for (const url of ['file:///etc/hosts', 'mailto:a@example.com', 'javascript:alert(1)', 'data:text/html,x', `blob:${base}/1`, 'about:srcdoc', 'timebar://other/admin', 'timebar://app.example.com/admin', 'smb://host/share']) assert.deepEqual(main.open(url), deny, url)
    assert.deepEqual(app.external, web)
  }
})

test('새 창: 앱의 다른 화면은 열지 않는다. 개발 실행에서는 http라서 기본 브라우저로 간다', async () => {
  const others = ['/', '/settings', '/p/token', '/administrator', '/admin-tools', '/admin/../settings']
  const packaged = await launch()
  for (const route of others) assert.deepEqual(packaged.windows[0].open('timebar://app' + route), deny, route)
  assert.deepEqual(packaged.external, [])
  const dev = await launch({ isPackaged: false })
  const urls = [...others.map((route) => 'http://localhost:5173' + route), 'http://localhost:51730/admin', 'http://localhost:5173.example.com/admin']
  for (const url of urls) assert.deepEqual(dev.windows[0].open(url), deny, url)
  assert.deepEqual(dev.external, urls)
})

test('이동: 주 창과 관리자 창은 앱 주소 안에서만 움직인다', async () => {
  for (const [isPackaged, base] of BASES) {
    const [main] = (await launch({ isPackaged })).windows
    const admin = child(main, base + '/admin')
    assert.equal(stopped(main, base + '/admin?tab=1'), false)
    for (const window of [main, admin]) {
      for (const route of ['/', '/auth/login']) assert.equal(stopped(window, base + route), false, route)
      for (const url of ['https://example.com/', 'file:///tmp/dropped.txt', 'timebar://other/', 'timebar://app.example.com/', 'http://localhost:51730/', `blob:${base}/1`, 'about:blank', 'mailto:a@example.com']) assert.equal(stopped(window, url), true, url)
    }
  }
})

// 관리자 창 안의 이동은 라우터가 해서 will-navigate가 없다. 관리자 화면에 온 관리자 주소는 다른 창에서 다시 연 것이다
test('관리자 창: 이미 관리자 화면이면 다시 열어도 새로 읽지 않고, 창만 앞으로 가져온다', async () => {
  for (const [isPackaged, base] of BASES) {
    const [main] = (await launch({ isPackaged })).windows
    const admin = child(main, base + '/admin')
    const at = (url) => { admin.webContents.mainFrame.url = url; admin.did.length = 0 }
    for (const current of ['/admin', '/admin/stats']) {
      at(base + current)
      assert.equal(stopped(admin, base + '/admin'), true, current)
      assert.deepEqual(admin.did, ['focus'], current)
    }
    at(base + '/admin')
    admin.minimized = true
    assert.equal(stopped(admin, base + '/admin'), true)
    assert.deepEqual(admin.did, ['restore', 'focus'])
    admin.minimized = false
    // 새 창의 첫 읽기와, 로그인 화면으로 옮겨 간 뒤 다시 여는 것은 막지 않는다
    for (const current of ['', 'about:blank', base + '/auth/login']) {
      at(current)
      assert.equal(stopped(admin, base + '/admin'), false, current)
    }
    assert.deepEqual(admin.did, ['focus'])
    // 주 창의 이동은 그대로다
    main.webContents.mainFrame.url = base + '/admin'
    assert.equal(stopped(main, base + '/admin'), false)
    assert.deepEqual(main.did, [])
  }
})

test('otpauth: 주소는 앱 창의 링크와 새 창에서 바깥 인증 앱으로 넘기고, 인쇄 창에서는 열지 않는다', async () => {
  const url = 'otpauth://totp/Timebar:a%40example.com?secret=FAKEKEY'
  for (const [isPackaged, base] of BASES) {
    const app = await launch({ isPackaged })
    const [main] = app.windows
    for (const window of [main, child(main, base + '/admin')]) {
      app.external.length = 0
      assert.equal(stopped(window, url), true)
      assert.deepEqual(window.open(url), deny)
      assert.deepEqual(app.external, [url, url])
    }
    app.external.length = 0
    for (const other of ['otpauth-migration://offline?data=x', 'mailto:a@example.com']) {
      assert.equal(stopped(main, other), true, other)
      assert.deepEqual(main.open(other), deny, other)
    }
    const pdf = child(main, 'about:blank')
    assert.equal(stopped(pdf, url), true)
    assert.deepEqual(pdf.open(url), deny)
    assert.deepEqual(app.external, [])
  }
})

test('관리자 창에도 같은 창 규칙을 건다. 이탈 확인 창과 표시 언어는 창마다 따로다', async () => {
  const app = await launch()
  const [main] = app.windows
  const admin = child(main, 'timebar://app/admin')
  assert.deepEqual(admin.open('timebar://app/admin/stats'), { action: 'allow', overrideBrowserWindowOptions: main.options })
  assert.deepEqual(admin.open('https://example.com/'), deny)
  assert.deepEqual(admin.open('timebar://app/settings'), deny)
  admin.ipc['timeflow:language']({}, 'en')
  for (const window of [admin, main]) window.on['will-prevent-unload']({ preventDefault() {} })
  assert.deepEqual(app.boxes.map(({ window, box }) => [window === admin ? 'admin' : window === main ? 'main' : '?', box.buttons[0]]), [['admin', 'Leave'], ['main', '나가기']])
  // 관리자 창에서 연 창도 규칙을 받는다
  assert.equal(stopped(child(admin, 'about:blank'), 'timebar://app/'), true)
})

test('인쇄 창은 어디로도 옮기지 못하고 아무것도 열지 못하며, IPC 처리기가 없다', async () => {
  const app = await launch()
  for (const url of ['about:blank', '']) {
    const pdf = child(app.windows[0], url)
    for (const target of ['timebar://app/', 'https://example.com/']) assert.equal(stopped(pdf, target), true, target)
    for (const target of ['about:blank', 'timebar://app/admin', 'https://example.com/']) assert.deepEqual(pdf.open(target), deny, target)
    assert.deepEqual(pdf.ipc, {})
  }
  assert.deepEqual(app.external, [])
})

// Electron은 about:blank 창에 부모의 webPreferences를 베끼고 창 옵션으로 바꿀 수 없다(window-open 문서). 그래서 preload가 스스로 빠진다
test('preload는 인쇄 창(about:)에는 다리를 놓지 않는다', () => {
  const touched = (protocol) => {
    const names = []
    const electron = { contextBridge: { exposeInMainWorld: (name) => names.push(name) }, ipcRenderer: { send() {} } }
    new Function('require', 'process', 'window', text('electron/preload.cjs'))(() => electron, { platform: 'test' }, { location: { protocol }, addEventListener: () => names.push('listener') })
    return names
  }
  assert.deepEqual(touched('about:'), [])
  assert.deepEqual(touched('timebar:'), ['timeflowDesktop', 'listener'])
})

/* ---------------- 앱 하나만 켜기와 개발 실행 분리(설계 3-2·3-3) ---------------- */

test('두 번째 실행은 창을 만들지 않고 끝난다', async () => {
  const second = await launch({ lock: false })
  assert.equal(second.quit, 1)
  assert.deepEqual([second.windows.length, second.order, Object.keys(second.handlers)], [0, ['register', 'lock'], []])
})

test('앱을 다시 켜면 열린 주 창이 앞으로 오고, 창을 모두 닫았으면 새로 만든다', async () => {
  const app = await launch()
  const [main] = app.windows
  app.events['second-instance']()
  assert.deepEqual(main.did, ['focus'])
  main.minimized = true
  app.events['second-instance']()
  assert.deepEqual(main.did, ['focus', 'restore', 'focus'])
  main.destroyed = true
  app.events['second-instance']()
  assert.deepEqual(app.loaded, ['timebar://app/', 'timebar://app/'])
  app.events['second-instance']()
  assert.deepEqual([app.windows.length, app.windows[1].did, app.quit], [2, ['focus'], 0])
})

test('개발 실행은 이름과 자료 폴더를 Timebar Diary Dev로 나누고, 그 뒤에 잠금을 건다', async () => {
  const dev = await launch({ isPackaged: false })
  const data = path.join(root, 'appData', 'Timebar Diary Dev')
  assert.deepEqual([dev.name, dev.paths], ['Timebar Diary Dev', { userData: data }])
  // setPath는 없는 폴더를 받지 않는다
  assert.ok(existsSync(data))
  assert.deepEqual(dev.order, ['register', 'name', 'path', 'lock', 'ready', 'handle', 'load'])
  const packaged = await launch()
  assert.deepEqual([packaged.name, packaged.paths], [undefined, {}])
})

test('포장에는 node_modules를 넣지 않고, macOS는 임시 서명하며, Windows·Linux 대상은 남긴다', () => {
  const yml = text('electron-builder.yml')
  assert.match(yml, /^ {2}- ['"]!\*\*\/node_modules\/\*\*['"]$/m)
  assert.match(yml, /^mac:\n(?: {2}.*\n)*? {2}identity: ['"]-['"]$/m)
  assert.match(yml, /^mac:\n(?: {2}.*\n)*? {2}hardenedRuntime: false$/m)
  assert.match(yml, /^win:\n {2}target: nsis$/m)
  assert.match(yml, /^linux:\n {2}target: AppImage$/m)
})

test('배포 서버도 데스크톱·휴대폰 앱의 출처를 받는다. null이나 와일드카드는 없다', () => {
  const [, origins] = text('../infra/deploy/compose.yml').match(/^ +APP_CORS_ALLOWED_ORIGINS: (.+)$/m)
  assert.equal(origins, '${APP_ORIGIN:-http://localhost:8088},timebar://app,capacitor://localhost,https://localhost')
})
