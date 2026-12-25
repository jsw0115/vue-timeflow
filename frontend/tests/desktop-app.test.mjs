// 데스크톱 앱이 자기 출처(timebar://app)에서 dist 안의 파일만 주고, 없는 자산은 404, 그 밖의 주소는 index.html을 주는지와 포장 설정을 검사한다(데스크톱 설계 3-1·3-5).
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const text = (rel) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8')
// 포장한 앱의 모양: dist와 electron이 나란히 있고, 그 바깥에는 내주면 안 되는 파일이 있다
const root = mkdtempSync(path.join(tmpdir(), 'timebar desktop '))
for (const dir of ['electron', 'dist/assets', 'dist-secret']) mkdirSync(path.join(root, dir), { recursive: true })
for (const [file, body] of [['dist/index.html', 'index'], ['dist/assets/app.js', 'script'], ['dist/favicon.svg', 'icon'], ['package.json', 'SECRET'], ['dist-secret/key.txt', 'SECRET']]) writeFileSync(path.join(root, file), body)
after(() => rmSync(root, { recursive: true, force: true }))

/** main.cjs를 가짜 electron으로 돌린다. node 모듈은 따로 주지 않으면 진짜를 쓴다 */
function launch({ isPackaged = true, dir = path.join(root, 'electron'), modules = {}, fetch = async (url) => new Response(readFileSync(fileURLToPath(url))) } = {}) {
  const calls = { loaded: [], handlers: {}, privileges: [], order: [] }
  const window = { webContents: { on() {}, setWindowOpenHandler() {}, ipc: { on() {} } }, loadURL: (url) => { calls.order.push('load'); calls.loaded.push(url) }, loadFile: (file) => calls.loaded.push(file) }
  const electron = {
    app: { isPackaged, whenReady: () => ({ then: (fn) => { calls.order.push('ready'); fn() } }), on() {} },
    BrowserWindow: Object.assign(function () { return window }, { getAllWindows: () => [window] }),
    dialog: {}, shell: {},
    net: { fetch },
    protocol: {
      registerSchemesAsPrivileged: (list) => { calls.order.push('register'); calls.privileges.push(...list) },
      handle: (scheme, handler) => { calls.order.push('handle'); calls.handlers[scheme] = handler },
    },
  }
  const load = createRequire(import.meta.url)
  new Function('require', '__dirname', text('electron/main.cjs'))((name) => (name === 'electron' ? electron : modules[name] ?? load(name)), dir)
  return calls
}
const get = async (url, app = launch()) => {
  const response = await app.handlers.timebar({ url })
  return [response.status, await response.text()]
}

test('포장한 앱은 timebar://app/을 열고, 스킴은 준비되기 전에 standard·secure로 등록한다', () => {
  const app = launch()
  assert.deepEqual(app.loaded, ['timebar://app/'])
  assert.deepEqual(app.privileges, [{ scheme: 'timebar', privileges: { standard: true, secure: true, supportFetchAPI: true } }])
  assert.deepEqual(app.order, ['register', 'ready', 'handle', 'load'])
  assert.deepEqual(launch({ isPackaged: false }).loaded, ['http://localhost:5173'])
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
  const app = launch({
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

test('포장에는 node_modules를 넣지 않고, macOS는 임시 서명하며, Windows·Linux 대상은 남긴다', () => {
  const yml = text('electron-builder.yml')
  assert.match(yml, /^ {2}- ['"]!\*\*\/node_modules\/\*\*['"]$/m)
  assert.match(yml, /^mac:\n(?: {2}.*\n)*? {2}identity: ['"]-['"]$/m)
  assert.match(yml, /^mac:\n(?: {2}.*\n)*? {2}hardenedRuntime: false$/m)
  assert.match(yml, /^win:\n {2}target: nsis$/m)
  assert.match(yml, /^linux:\n {2}target: AppImage$/m)
})
