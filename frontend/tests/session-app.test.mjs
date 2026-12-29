// 앱(Capacitor)은 로그인 토큰을 기기 보안 저장소에 둬 껐다 켜도 로그인이 유지되고, 웹은 지금처럼 sessionStorage만 쓰는지 검사한다(IMP-069 (1)).
import test, { after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { watch } from 'vue'

const KEY = 'timeflow.session.v1', MARK = 'timeflow.app.installed.v1', SLOT = 'capacitor-storage_' + KEY
const text = (rel) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8')

const memory = (map) => ({ getItem: (key) => map().get(key) ?? null, setItem: (key, value) => { map().set(key, String(value)) }, removeItem: (key) => { map().delete(key) } })
let tab, disk
const stub = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
stub('sessionStorage', memory(() => tab))
stub('localStorage', memory(() => disk))
// 앞서 끈 앱이 같은 프로세스에 남아 로그아웃 알림을 받지 않게 한다
stub('BroadcastChannel', undefined)

/** 네이티브 쪽만 가짜다. 플러그인의 JS는 진짜를 쓴다. 지울 것이 없으면 거절하지 않고 success: false를 준다(iOS·Android 소스와 같다). */
let vault, calls, before
const native = {
  internalSetItem: ({ prefixedKey, data }) => { vault.set(prefixedKey, data) },
  internalGetItem: ({ prefixedKey }) => ({ data: vault.get(prefixedKey) ?? null }),
  internalRemoveItem: ({ prefixedKey }) => ({ success: vault.delete(prefixedKey) }),
}
// @capacitor/core는 처음 불러올 때 이 객체를 붙들므로 하나만 만들어 계속 쓴다
const bridge = {
  isNativePlatform: () => true,
  PluginHeaders: [{ name: 'SecureStorage', methods: Object.keys(native).map((name) => ({ name, rtype: 'promise' })) }],
  nativePromise: async (_plugin, method, options) => {
    calls.push({ method, ...options })
    await before[method]?.()
    return native[method](options)
  },
}
const did = (method) => calls.filter((call) => call.method === method)
const fail = () => Promise.reject(new Error('osError'))
/** 네이티브의 답을 붙잡는다. 돌려준 함수를 부르면 그제서야 처리한다. */
function hold(method) {
  let open
  const gate = new Promise((resolve) => { open = resolve })
  before[method] = () => gate
  return open
}

/** 갱신하면 이름 뒤 번호가 오르는 서버. */
let server
const reply = (status, data) => ({ ok: status < 400, status, json: async () => ({ success: status < 400, data }) })
globalThis.fetch = async (url, options = {}) => {
  if (server.offline) throw new TypeError('Failed to fetch')
  const body = options.body ? JSON.parse(options.body) : {}
  const issue = (user) => ({ accessToken: `${user}-access-${++server.count}`, refreshToken: `${user}-refresh-${server.count}` })
  if (url.endsWith('/auth/login') && body.email.startsWith('admin')) return reply(200, { twoFactor: 'setup', challenge: 'fake-challenge-1' })
  if (url.endsWith('/auth/2fa/confirm')) return reply(200, { userId: 'admin1', email: 'admin1', nickname: 'admin1', role: 'ADMIN', ...issue('admin1'), recoveryCodes: ['FAKERECOVERYCODE'] })
  if (url.endsWith('/auth/login')) return reply(200, { userId: body.email, email: body.email, nickname: body.email, role: 'USER', ...issue(body.email) })
  if (url.endsWith('/auth/refresh')) return server.revoked ? reply(401) : reply(200, issue(body.refreshToken.split('-')[0]))
  if (url.endsWith('/user/sessions')) { if (server.refusing) return reply(409); server.revoked = true; return reply(204) }
  if (url.endsWith('/user/password')) { server.expired = options.headers.Authorization.slice(7); return reply(200, issue('u1')) }
  if (url.endsWith('/auth/logout')) { server.revokes.push(body.refreshToken); await server.revoking; return reply(200, null) }
  return reply(options.headers?.Authorization === `Bearer ${server.expired}` || server.revoked ? 401 : 200, [])
}

beforeEach(() => {
  tab = new Map(); disk = new Map([[MARK, '1']]); vault = new Map(); calls = []; before = {}
  server = { count: 0, offline: false, revoked: false, expired: null, revokes: [], revoking: null }
})
const turn = () => new Promise(setImmediate)
/** 조건이 맞을 때까지 기다린다. 가짜 시계를 쓰는 시험에서도 돈다. */
async function until(ready) {
  const end = Date.now() + 5000
  while (!ready() && Date.now() < end) await turn()
  assert.ok(ready(), '기다리던 일이 일어나지 않았다')
}
// 앱을 다시 켜면 appSession.js에서 기다리던 쓰기도 사라진다. 켤 때마다 모듈을 새 폴더에 복사해 함께 새로 불러온다. node_modules 안이라 vue와 플러그인은 같은 것을 쓴다
const box = mkdtempSync(fileURLToPath(new URL('../node_modules/.session-app-', import.meta.url)))
writeFileSync(path.join(box, 'package.json'), '{"type":"module"}')
after(() => rmSync(box, { recursive: true, force: true }))
let launches = 0
/** 앱(web이면 브라우저)을 켠다. 메모리와 sessionStorage는 비고 기기의 저장소만 남는다. drawn은 화면을 그리는 순간의 로그인이다. */
async function open({ web = false } = {}) {
  tab = new Map()
  globalThis.Capacitor = web ? undefined : bridge
  globalThis.webkit = web ? undefined : { messageHandlers: { bridge: {} } }
  const copy = path.join(box, String(++launches))
  cpSync(fileURLToPath(new URL('../src/features/auth', import.meta.url)), copy, { recursive: true })
  const from = (file) => import(pathToFileURL(path.join(copy, file)))
  const app = { ...await from('session.js'), ...await from('logoutEverywhere.js'), ...await from('passwordChange.mjs'), drawn: null }
  app.kicked = 0
  app.drawSignedIn(() => { app.drawn = { ...app.session } }, () => { app.kicked++ })
  return app
}
async function launch() {
  const app = await open()
  await until(() => app.drawn)
  return app
}
const stored = () => JSON.parse(vault.get(SLOT) ?? 'null')
const login = async (app, user) => { await app.login(user, 'password-1'); await until(() => stored()?.userId === user) }

test('웹: sessionStorage만 쓰고 바로 그리며, 플러그인과 Capacitor를 불러오지 않는다', async () => {
  disk = new Map()
  const web = await open({ web: true })
  assert.ok(web.drawn, '기다리지 않고 그 자리에서 그린다')
  await web.login('u1', 'password-1')
  assert.equal(JSON.parse(tab.get(KEY)).refreshToken, 'u1-refresh-1')
  await web.logout()
  assert.equal(tab.get(KEY), '{}')
  await turn()
  assert.deepEqual([disk.size, calls.length], [0, 0])
  // @capacitor/core는 불러오기만 해도 전역 Capacitor를 만든다
  assert.equal(globalThis.Capacitor, undefined)
})

test('only session fields are stored: 관리자 확인을 마치기 전에는 기기에 아무것도 쓰지 않고, 마친 뒤에도 로그인 값만 쓴다', async () => {
  const app = await launch(), { challenge } = await app.login('admin1', 'password-1')
  const { finish, recoveryCodes } = await app.checkTwoFactor('confirm', { challenge, code: '123456' })
  await turn()
  assert.deepEqual([recoveryCodes, { ...app.session }, did('internalSetItem'), vault.size, tab.size, [...disk.keys()]], [['FAKERECOVERYCODE'], {}, [], 0, 0, [MARK]])
  await finish()
  await until(stored)
  assert.deepEqual([Object.keys(stored()).sort(), did('internalSetItem').length, tab.size], [['accessToken', 'email', 'nickname', 'refreshToken', 'role', 'userId'], 1, 0])
  assert.ok(![...vault.values(), ...disk.values()].join('\n').match(/FAKERECOVERYCODE|fake-challenge|123456/))
})

test('앱: 로그인하면 웹과 같은 JSON을 이 기기에서만 읽히게 저장하고, 껐다 켜면 되살린 뒤 그린다', async () => {
  const web = await open({ web: true })
  await web.login('u1', 'password-1')
  const webJson = tab.get(KEY)
  server.count = 0
  const app = await launch()
  assert.equal(app.drawn.userId, undefined)
  await login(app, 'u1')
  assert.equal(vault.get(SLOT), webJson)
  assert.equal(tab.size, 0, 'sessionStorage에는 쓰지 않는다')
  const [{ sync, access }] = did('internalSetItem')
  assert.deepEqual({ sync, access }, { sync: false, access: 1 }, '1은 whenUnlockedThisDeviceOnly다')

  calls = []
  const again = await launch()
  assert.deepEqual(again.drawn, JSON.parse(webJson))
  assert.deepEqual(calls.map(({ method, sync }) => [method, sync]), [['internalGetItem', false]], '읽은 값을 다시 쓰지 않는다')
  assert.equal(tab.size, 0)
})

test('앱: 켤 때 거절된 저장 로그인은 로그인 화면으로 보내지 않는다(DEC-192는 데스크톱만)', async () => {
  await login(await launch(), 'u1')
  const app = await launch()
  server.revoked = true
  assert.equal((await app.authorizedFetch('/api/tasks')).status, 401)
  assert.deepEqual([app.kicked, app.sessionNotice.ended, app.session.userId], [0, true, undefined])
})

test('앱: 되살릴 때도 userId가 바뀌는 순간 토큰이 이미 있다(BUG-003)', async () => {
  await login(await launch(), 'u1')
  const app = await open(), seen = []
  watch(() => app.session.userId, () => seen.push(app.session.accessToken), { flush: 'sync' })
  await until(() => app.drawn)
  assert.deepEqual(seen, ['u1-access-1'])
})

test('앱: 토큰을 갱신하면 새 값으로 덮는다', async () => {
  const app = await launch()
  await login(app, 'u1')
  server.expired = 'u1-access-1'
  assert.equal((await app.authorizedFetch('/api/tasks')).status, 200)
  await until(() => stored().refreshToken === 'u1-refresh-2')
  assert.equal((await launch()).drawn.accessToken, 'u1-access-2')
})

test('앱: 창이 하나라 다른 창에 묻지 않고 바로 갱신한다', async () => {
  const posted = []
  stub('BroadcastChannel', class { postMessage({ type }) { posted.push(type) } })
  try {
    const app = await launch()
    await login(app, 'u1')
    server.expired = 'u1-access-1'
    assert.equal((await app.authorizedFetch('/api/tasks')).status, 200)
  } finally { stub('BroadcastChannel', undefined) }
  assert.deepEqual(posted, ['tokens'])
})

const change = (app) => app.changePassword({ currentPassword: 'fake-now-1', newPassword: 'fake-next-2' })
test('앱: 비밀번호를 바꾸면 새 토큰을 보안 저장소에 다 쓴 뒤에 바뀌었다고 알리고, 껐다 켜도 로그인되어 있다', async () => {
  const app = await launch()
  await login(app, 'u1')
  const release = hold('internalSetItem')
  let result
  const changing = change(app).then((value) => { result = value })
  await until(() => did('internalSetItem').length === 2)
  await turn()
  assert.deepEqual([result, app.session.refreshToken], [undefined, 'u1-refresh-2'], '화면의 요청은 기다리지 않고 새 토큰을 쓴다')
  release(); await changing
  assert.deepEqual([result, stored().refreshToken], [{ status: 'changed' }, 'u1-refresh-2'])
  assert.equal(tab.size, 0, 'sessionStorage에는 쓰지 않는다')
  const again = await launch()
  assert.deepEqual([again.drawn.userId, again.drawn.accessToken, (await again.authorizedFetch('/api/tasks')).status], ['u1', 'u1-access-2', 200])
})

test('앱: 보안 저장소가 막혀도 비밀번호를 바꿨다는 답을 3초 넘게 붙잡지 않는다', async (t) => {
  const app = await launch()
  await login(app, 'u1')
  const release = hold('internalSetItem')
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let result
  void change(app).then((value) => { result = value })
  await until(() => did('internalSetItem').length === 2)
  t.mock.timers.tick(2999); await turn()
  assert.equal(result, undefined)
  t.mock.timers.tick(1)
  await until(() => result)
  assert.deepEqual(result, { status: 'changed' })
  release()
  await until(() => stored().refreshToken === 'u1-refresh-2')
})

test('앱: 로그아웃한 뒤에 온 비밀번호 변경의 토큰은 보안 저장소에 쓰지 않는다', async () => {
  const app = await launch(), real = globalThis.fetch
  await login(app, 'u1')
  let answer
  globalThis.fetch = async (url, options) => { if (url.endsWith('/user/password')) await new Promise((done) => { answer = done }); return real(url, options) }
  try {
    const changing = change(app)
    await until(() => answer)
    await app.logout()
    answer(); await changing; await turn()
  } finally { globalThis.fetch = real }
  assert.deepEqual([vault.size, app.session.userId, (await launch()).drawn.userId], [0, undefined, undefined])
})

test('앱: 로그아웃은 저장된 토큰을 지운 뒤에 끝나고, 다시 켜면 로그인 전이다', async () => {
  const app = await launch()
  await login(app, 'u1')
  const release = hold('internalRemoveItem')
  let left = false
  const leaving = app.logout().then(() => { left = true })
  await until(() => app.session.userId === undefined && did('internalRemoveItem').length)
  await turn()
  assert.equal(left, false)
  release()
  await leaving
  assert.equal(vault.size, 0)
  assert.equal((await launch()).drawn.userId, undefined)
})

test('앱: 모든 기기에서 로그아웃하면 서버가 끊은 뒤 저장된 토큰까지 지우고, 다시 켜면 로그인 전이다', async () => {
  const app = await launch()
  await login(app, 'u1')
  // 이미 끊긴 토큰으로 마지막 저장을 해도 만료로 알리지 않는다. 앱에는 물어볼 다른 창이 없어 거절이 바로 판정된다
  let last
  app.onSignOut(async () => { last = (await app.authorizedFetch('/api/settings/start')).status })
  assert.equal(await app.logoutEverywhere(), true)
  assert.deepEqual([last, server.revokes.length, app.session.userId, app.sessionNotice.ended], [401, 1, undefined, false])
  assert.equal(vault.has(SLOT), false)
  const again = await launch()
  assert.equal(again.drawn.userId, undefined)
})

test('앱: 모든 기기에서 로그아웃하지 못했으면 저장된 토큰을 남기고, 다시 켜도 로그인되어 있다', async () => {
  const app = await launch()
  await login(app, 'u1')
  const kept = vault.get(SLOT)
  server.refusing = true
  assert.equal(await app.logoutEverywhere(), false)
  assert.match(app.everywhere.failure, /하지 못했어요/)
  assert.deepEqual([app.session.userId, vault.get(SLOT) === kept, server.revokes], ['u1', true, []])
  assert.equal((await launch()).drawn.userId, 'u1')
})

test('앱: 지우기가 막혀도 로그아웃을 3초 넘게 붙잡지 않는다', async (t) => {
  const app = await launch()
  await login(app, 'u1')
  const release = hold('internalRemoveItem')
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let left = false
  void app.logout().then(() => { left = true })
  await until(() => app.session.userId === undefined && did('internalRemoveItem').length)
  t.mock.timers.tick(2999); await turn()
  assert.equal(left, false)
  t.mock.timers.tick(1)
  await until(() => left)
  release()
  await until(() => !vault.size)
})

test('앱: 로그아웃 때 지우지 못했으면 다시 켤 때 읽지 않고 지운다', async () => {
  const app = await launch()
  await login(app, 'u1')
  before.internalRemoveItem = fail
  await app.logout()
  assert.equal(vault.size, 1)
  before = {}
  assert.equal((await launch()).drawn.userId, undefined)
  assert.equal(vault.size, 0)
})

test('앱: 쓰기가 끝나기 전에 로그아웃하거나 다시 로그인해도 마지막 상태가 남는다', async () => {
  const app = await launch()
  let release = hold('internalSetItem')
  await app.login('u1', 'password-1')
  const leaving = app.logout()
  await until(() => did('internalSetItem').length)
  release()
  await leaving
  assert.equal(vault.size, 0)

  release = hold('internalSetItem')
  await app.login('u1', 'password-1')
  const turnedOff = app.logout()
  release()
  await turnedOff
  await app.login('u2', 'password-1')
  await until(() => stored())
  await turn()
  assert.equal(stored().userId, 'u2')
})

test('앱: 토큰을 지우기 시작하면 그 자리에서 설치 표시를 없애고, 다 지운 뒤에 다시 쓴다', async () => {
  const app = await launch()
  await login(app, 'u1')
  const release = hold('internalRemoveItem')
  const erased = app.clearSession()
  const marks = [disk.has(MARK)]
  await until(() => did('internalRemoveItem').length)
  marks.push(disk.has(MARK))
  release()
  await erased
  assert.deepEqual([...marks, disk.has(MARK)], [false, false, true], '부른 즉시, 지우는 동안, 다 지운 뒤')
})

test('앱: 연결 없이 로그아웃하고 지우기가 끝나지 않은 채 꺼져도, 다시 켜면 지우고 로그인 전으로 연다', async (t) => {
  const app = await launch()
  await login(app, 'u1')
  server.offline = true
  hold('internalRemoveItem')
  t.mock.timers.enable({ apis: ['setTimeout'] })
  void app.logout().catch(() => {})
  await until(() => did('internalRemoveItem').length)
  assert.equal(stored().userId, 'u1')
  before = {}
  assert.equal((await launch()).drawn.userId, undefined)
  assert.equal(vault.size, 0)
  assert.ok(disk.has(MARK))
})

test('앱: 토큰을 쓰는 중에 로그아웃하고 쓰기만 끝난 채 꺼져도, 다시 켜면 지우고 로그인 전으로 연다', async (t) => {
  const app = await launch()
  const release = hold('internalSetItem')
  hold('internalRemoveItem')
  await app.login('u1', 'password-1')
  await until(() => did('internalSetItem').length)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  void app.logout().catch(() => {})
  await until(() => app.session.userId === undefined)
  release()
  await until(() => did('internalRemoveItem').length)
  assert.equal(stored().userId, 'u1')
  assert.equal(disk.has(MARK), false, '뒤에 지우기가 기다리면 표시를 되살리지 않는다')
  before = {}
  assert.equal((await launch()).drawn.userId, undefined)
  assert.equal(vault.size, 0)
})

test('앱: 로그아웃을 누르고 서버의 폐기 답을 기다리다 꺼져도, 다시 켜면 로그인 전이다', async (t) => {
  const app = await launch()
  await login(app, 'u1')
  server.revoking = new Promise(() => {})
  t.mock.timers.enable({ apis: ['setTimeout'] })
  void app.logout().catch(() => {})
  await until(() => server.revokes.length)
  t.mock.timers.tick(2900); await turn()
  assert.equal(app.session.userId, 'u1', '아직 기다리는 중이다')
  assert.deepEqual(server.revokes, ['u1-refresh-1'], '메모리의 토큰으로 폐기를 요청한다')
  assert.equal((await launch()).drawn.userId, undefined)
  assert.equal(vault.size, 0)
})

test('앱: 로그아웃을 기다리는 사이 마지막 저장이 토큰을 갱신한 뒤 꺼져도, 새 토큰을 저장하지 않아 로그인 전이다', async (t) => {
  const app = await launch()
  await login(app, 'u1')
  server.expired = 'u1-access-1'
  server.revoking = new Promise(() => {})
  let saved
  app.onSignOut(async () => { saved = (await app.authorizedFetch('/api/settings/start')).status })
  t.mock.timers.enable({ apis: ['setTimeout'] })
  void app.logout().catch(() => {})
  await until(() => server.revokes.length)
  t.mock.timers.tick(2900); await turn()
  assert.equal(saved, 200, '마지막 저장은 갱신한 토큰으로 끝난다')
  assert.deepEqual(server.revokes, ['u1-refresh-2'], '갱신한 토큰을 폐기한다')
  assert.equal((await launch()).drawn.userId, undefined)
  assert.equal(vault.size, 0)
})

test('앱: 로그아웃하지 않고 다른 계정으로 로그인하다 다 쓰기 전에 꺼지면, 앞 계정으로 열지 않고 지운다', async () => {
  const app = await launch()
  await login(app, 'u1')
  // 앞 계정의 토큰 갱신을 쓰는 동안 로그인해, 그 쓰기만 끝난 뒤 새 계정의 쓰기가 멈춘다
  const release = hold('internalSetItem')
  server.expired = 'u1-access-1'
  await app.authorizedFetch('/api/tasks')
  await until(() => did('internalSetItem').length === 2)
  await app.login('u2', 'password-1')
  hold('internalSetItem')
  release()
  await until(() => did('internalSetItem').length === 3)
  assert.equal(stored().refreshToken, 'u1-refresh-2')
  before = {}
  assert.equal((await launch()).drawn.userId, undefined)
  assert.equal(vault.size, 0)
})

test('앱: 로그아웃한 뒤 다시 로그인하면, 앞의 지우기가 실패했어도 껐다 켤 때 로그인이 유지된다', async () => {
  for (const broken of [{}, { internalRemoveItem: fail }]) {
    const app = await launch()
    await login(app, 'u1')
    before = broken
    await app.logout()
    await login(app, 'u2')
    await turn()
    before = {}
    assert.equal((await launch()).drawn.userId, 'u2')
  }
})

test('앱: 토큰을 갱신하다 꺼져도 로그인이 풀리지 않는다', async () => {
  const first = await launch()
  await login(first, 'u1')
  hold('internalSetItem')
  server.expired = 'u1-access-1'
  await first.authorizedFetch('/api/tasks')
  await until(() => did('internalSetItem').length === 2)
  before = {}; calls = []
  assert.equal((await launch()).drawn.refreshToken, 'u1-refresh-1')

  const app = await launch()
  await login(app, 'u1')
  await app.logout()
  // 다시 로그인하자마자 갱신해, 로그인 값을 쓰는 동안 갱신한 값이 뒤에서 기다린다
  const release = hold('internalSetItem')
  await app.login('u1', 'password-1')
  server.expired = app.session.accessToken
  await app.authorizedFetch('/api/tasks')
  release()
  await until(() => stored())
  before.internalSetItem = () => new Promise(() => {})
  await until(() => did('internalSetItem').length === 3)
  before = {}
  assert.equal((await launch()).drawn.userId, 'u1')
})

test('앱: 다른 계정으로 로그인하면 앞 계정의 값을 덮는다', async () => {
  const app = await launch()
  await login(app, 'u1')
  await login(app, 'u2')
  assert.equal(vault.size, 1)
  assert.doesNotMatch(vault.get(SLOT), /u1/)
  assert.equal((await launch()).drawn.userId, 'u2')
})

test('앱: 서버가 갱신을 거절하면(비밀번호 변경·모든 기기에서 로그아웃·만료) 지우고 만료를 알린다', async () => {
  await login(await launch(), 'u1')
  server.revoked = true
  const app = await launch()
  assert.equal(app.drawn.userId, 'u1')
  assert.equal((await app.authorizedFetch('/api/tasks')).status, 401)
  assert.equal(app.session.userId, undefined)
  assert.equal(app.sessionNotice.ended, true)
  await until(() => !vault.size)
})

test('앱: 연결 없이 켜면 로그인을 유지하고 저장된 토큰을 지우지 않는다', async () => {
  await login(await launch(), 'u1')
  server.offline = true
  const app = await launch()
  await assert.rejects(app.authorizedFetch('/api/tasks'))
  await turn()
  assert.equal(app.session.userId, 'u1')
  assert.equal(stored().userId, 'u1')
})

test('앱: 새 값을 쓰지 못하면 앞 계정의 토큰을 지우고, 지금 화면의 로그인은 유지한다', async () => {
  const app = await launch()
  await login(app, 'u1')
  before.internalSetItem = fail
  await app.login('u2', 'password-1')
  await until(() => !vault.size)
  assert.equal(app.session.userId, 'u2')
  assert.equal((await launch()).drawn.userId, undefined)
})

test('앱: 새 값을 쓰지도 앞 계정의 토큰을 지우지도 못했으면, 다시 켤 때 앞 계정으로 열지 않고 지운다', async () => {
  const app = await launch()
  await login(app, 'u1')
  before = { internalSetItem: fail, internalRemoveItem: fail }
  await app.login('u2', 'password-1')
  await until(() => did('internalRemoveItem').length)
  await turn()
  assert.equal(stored().userId, 'u1')
  before = {}
  assert.equal((await launch()).drawn.userId, undefined)
  assert.equal(vault.size, 0)
})

test('앱: refresh 토큰이 없는 값은 쓰지 않고 지운다', async () => {
  const app = await launch()
  await login(app, 'u1')
  const real = globalThis.fetch
  globalThis.fetch = async () => reply(200, { userId: 'u2', accessToken: 'u2-access' })
  try { await app.login('u2', 'password-1') } finally { globalThis.fetch = real }
  await until(() => !vault.size)
  assert.equal(did('internalSetItem').length, 1)
})

test('앱: 읽지 못하면 로그인 전으로 열고, 저장된 것은 지우지 않는다', async () => {
  await login(await launch(), 'u1')
  before.internalGetItem = fail
  assert.equal((await launch()).drawn.userId, undefined)
  await turn()
  assert.equal(stored().userId, 'u1')
})

test('앱: 읽기의 답이 3초 동안 없으면 로그인 전으로 열고, 늦게 온 값은 버리되 지우지 않는다', async (t) => {
  await login(await launch(), 'u1')
  const release = hold('internalGetItem')
  calls = []
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const app = await open()
  await until(() => did('internalGetItem').length)
  t.mock.timers.tick(2999); await turn()
  assert.equal(app.drawn, null)
  t.mock.timers.tick(1)
  await until(() => app.drawn)
  assert.equal(app.drawn.userId, undefined)
  release()
  await turn(); await turn()
  assert.equal(app.session.userId, undefined)
  assert.equal(stored().userId, 'u1')
  assert.equal(did('internalRemoveItem').length, 0)
})

test('앱: 읽은 값이 깨졌으면 지우고 로그인 전으로 연다', async () => {
  for (const broken of ['{', 'null', '"text"', '{}', '{"userId":"u1","accessToken":"a"}', '{"userId":"u1","refreshToken":"r"}', '{"accessToken":"a","refreshToken":"r"}']) {
    vault.set(SLOT, broken)
    assert.deepEqual((await launch()).drawn, {}, broken)
    await until(() => !vault.size)
  }
})

test('앱: 설치 표시가 없으면(지웠다 다시 깐 iOS) 남은 토큰을 읽지 않고 지운 뒤 표시를 쓴다', async () => {
  await login(await launch(), 'u1')
  disk = new Map(); calls = []
  const app = await launch()
  assert.equal(app.drawn.userId, undefined)
  assert.equal(vault.size, 0)
  assert.equal(did('internalGetItem').length, 0)
  assert.ok(disk.has(MARK))
  await login(app, 'u2')
  assert.equal((await launch()).drawn.userId, 'u2')
})

test('앱: 지울 것이 없는 새 설치도 표시를 쓴다', async () => {
  disk = new Map()
  await launch()
  assert.ok(disk.has(MARK))
})

test('앱: 첫 실행에서 지우지 못하면 로그인 전으로 열고 표시를 쓰지 않아, 다음에 켤 때 다시 지운다', async () => {
  await login(await launch(), 'u1')
  disk = new Map()
  before.internalRemoveItem = fail
  assert.equal((await launch()).drawn.userId, undefined)
  assert.equal(disk.has(MARK), false)
  before = {}
  assert.equal((await launch()).drawn.userId, undefined)
  assert.equal(vault.size, 0)
  assert.ok(disk.has(MARK))
})

test('앱: 첫 실행의 지우기가 막혀도 3초 뒤에 열리고, 그 뒤 로그인한 값은 늦은 지우기에 지워지지 않는다', async (t) => {
  disk = new Map(); vault.set(SLOT, '{"userId":"u1","accessToken":"a","refreshToken":"r"}')
  const release = hold('internalRemoveItem')
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const app = await open()
  await until(() => did('internalRemoveItem').length)
  t.mock.timers.tick(3000)
  await until(() => app.drawn)
  assert.equal(app.drawn.userId, undefined)
  await app.login('u2', 'password-1')
  release()
  await until(() => stored()?.userId === 'u2')
  assert.equal((await launch()).drawn.userId, 'u2')
})

test('main.js는 저장된 로그인을 되살린 뒤에 화면을 그린다', () => {
  assert.match(text('src/main.js'), /^drawSignedIn\(\(\) => createApp\(RootApp\)\.use\(router\)\.mount\('#app'\), /m)
})

test('Android는 백업과 기기 간 옮기기에서 모든 영역을 뺀다', () => {
  const manifest = text('android/app/src/main/AndroidManifest.xml')
  assert.match(manifest, /android:allowBackup="false"/)
  assert.match(manifest, /android:dataExtractionRules="@xml\/data_extraction_rules"/)
  const rules = text('android/app/src/main/res/xml/data_extraction_rules.xml')
  for (const section of ['cloud-backup', 'device-transfer']) {
    const body = rules.match(new RegExp(`<${section}>([\\s\\S]*?)</${section}>`))[1]
    assert.deepEqual([...body.matchAll(/<exclude domain="(\w+)" path="\." \/>/g)].map((m) => m[1]).sort(),
      ['database', 'device_database', 'device_file', 'device_root', 'device_sharedpref', 'external', 'file', 'root', 'sharedpref'])
    assert.doesNotMatch(body, /<include/)
  }
})

test('네이티브에는 승인한 플러그인만 넣는다: 보안 저장소와 앱 화면용 다섯 개(D12, IMP-074)', () => {
  const { dependencies } = JSON.parse(text('package.json'))
  assert.equal(dependencies['@aparajita/capacitor-secure-storage'], '^8.0.1')
  // 앞의 넷은 Capacitor 자체다
  assert.deepEqual(Object.keys(dependencies).filter((name) => name.startsWith('@capacitor/')).sort(), ['android', 'cli', 'core', 'ios', 'app', 'filesystem', 'keyboard', 'share', 'status-bar'].map((name) => '@capacitor/' + name).sort())
  assert.match(text('ios/App/Podfile'), /pod 'AparajitaCapacitorSecureStorage'/)
  assert.match(text('android/capacitor.settings.gradle'), /aparajita-capacitor-secure-storage/)
})

test('Capacitor 브리지 로그를 끈다. 켜 두면 디버그 빌드가 플러그인과 주고받는 값(토큰)을 logcat과 Xcode 콘솔에 찍는다', () => {
  assert.match(text('capacitor.config.ts'), /loggingBehavior: 'none'/)
})
