// 데스크톱 앱이 로그인을 암호화해 껐다 켜도 유지하는지, 주 창만 쓰고 앱 화면만 읽는지, 어느 창도 토큰을 웹 저장소에 남기지 않는지 검사한다(데스크톱 설계 3-2·3-3).
import test, { after, afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { bridge, child, fakeStorage, launch, launching, root } from './helpers/electron.mjs'

/* ---------------- 화면 쪽: 창마다 session.js를 따로 불러온다 ---------------- */

// sessionStorage와 localStorage에는 어느 시험에서도 아무것도 남지 않아야 한다(afterEach)
let web
for (const name of ['sessionStorage', 'localStorage']) Object.defineProperty(globalThis, name, { configurable: true, value: { getItem: (key) => web.get(key) ?? null, setItem: (key, value) => { web.set(key, String(value)) }, removeItem: (key) => { web.delete(key) } } })
// 앞서 끈 앱의 창이 같은 프로세스에 남아 알림을 받지 않게 닫는다
const channels = []
globalThis.BroadcastChannel = class extends BroadcastChannel { constructor(name) { super(name); channels.push(this) } }
const quit = () => { for (const channel of channels.splice(0)) channel.close() }

/** 갱신하면 토큰 뒤 번호가 오르는 서버. 토큰은 모두 가짜 글자다 */
let server
const reply = (status, data) => ({ ok: status < 400, status, json: async () => ({ success: status < 400, data }) })
globalThis.fetch = async (url, options = {}) => {
  const body = options.body ? JSON.parse(options.body) : {}
  const issue = (user) => ({ accessToken: `${user}-access-${++server.count}`, refreshToken: `${user}-refresh-${server.count}` })
  const account = (email) => ({ userId: email, email, nickname: email, role: 'ADMIN', ...issue(email) })
  if (url.endsWith('/auth/login')) return reply(200, server.twoFactor ? { twoFactor: server.twoFactor, challenge: 'fake' } : account(body.email))
  if (url.endsWith('/auth/2fa/verify') || url.endsWith('/auth/2fa/confirm')) return reply(200, account('u1'))
  if (server.down === 'offline') throw new TypeError('Failed to fetch')
  if (url.endsWith('/auth/refresh') && server.down) return reply(server.down)
  if (url.endsWith('/auth/refresh')) return server.revoked ? reply(401) : reply(200, issue(body.refreshToken.split('-')[0]))
  if (url.endsWith('/user/password')) return reply(200, issue('u1'))
  if (url.endsWith('/auth/logout')) { server.revokes++; await server.revoking; return reply(200, null) }
  return reply(server.revoked || options.headers.Authorization === `Bearer ${server.expired}` ? 401 : 200, [])
}

// 창마다 메모리가 따로라 모듈을 새 폴더에 복사해 불러온다(session-app 시험과 같은 방식)
const box = fs.mkdtempSync(fileURLToPath(new URL('../node_modules/.desktop-login-', import.meta.url)))
fs.writeFileSync(path.join(box, 'package.json'), '{"type":"module"}')
after(() => fs.rmSync(box, { recursive: true, force: true }))
let pages = 0
// 켤 때 거절돼 로그인 화면으로 보낸 창(main.js가 넘기는 함수를 부른 횟수만큼 담긴다)
let sent
const kicked = (page) => sent.filter((each) => each === page).length
// 창마다의 화면 사건. session.js가 여기에 듣는다
const screens = new WeakMap()
/** 창 하나(또는 새로 고친 창)의 화면. api는 preload의 다리, protocol은 화면 주소의 앞부분이다 */
async function open(api, protocol) {
  if (api) globalThis.timeflowDesktop = api
  if (protocol) globalThis.location = { protocol }
  const screen = new EventTarget()
  globalThis.addEventListener = screen.addEventListener.bind(screen)
  try {
    const copy = path.join(box, String(++pages))
    fs.cpSync(fileURLToPath(new URL('../src/features/auth', import.meta.url)), copy, { recursive: true })
    const page = await import(pathToFileURL(path.join(copy, 'session.js')))
    await new Promise((drawn) => page.drawSignedIn(drawn, () => sent.push(page)))
    screens.set(page, screen)
    return page
  } finally { delete globalThis.timeflowDesktop; delete globalThis.location; delete globalThis.addEventListener }
}

/* ---------------- 앱 쪽 ---------------- */

let data, logged, plainError
/** 앱을 켠다. 다시 부르면 껐다 켠 것이다. 자료 폴더만 남는다 */
async function start(options) {
  quit()
  const main = await launch({ data, ...options }), [window] = main.windows
  return { main, window, page: await open(bridge(window)) }
}
const admin = (app) => open(bridge(child(app.window, 'timebar://app/admin'), { url: 'timebar://app/admin' }))
const reload = (app) => open(bridge(app.window))
const user = (page) => page.session.userId
/** 로그인 값. 반응형을 벗겨 견준다. 칸의 순서는 보지 않는다 */
const login = (page) => JSON.parse(JSON.stringify(page.session))
const signIn = (page, id) => page.login(id, 'password-1')
const refresh = async (page) => { server.expired = page.session.accessToken; assert.equal((await page.authorizedFetch('/api/tasks')).status, 200) }
/** 자료 폴더에 남은 파일과 내용 */
const files = () => Object.fromEntries(fs.readdirSync(data).map((name) => [name, fs.readFileSync(path.join(data, name), 'latin1')]))
/** 쓰는 일을 did에 적고, broken에 든 일은 거절하는 fs */
const disk = (did = [], broken = []) => ({ 'node:fs': { ...fs, ...Object.fromEntries(['writeFileSync', 'renameSync', 'rmSync'].map((name) => [name, (...args) => {
  did.push([name, ...args])
  if (broken.includes(name)) throw Object.assign(new Error('operation not permitted'), { code: 'EPERM' })
  return fs[name](...args)
}])) } })
const fail = async () => { throw new Error('safeStorage') }
async function until(ready) {
  const end = Date.now() + 5000
  while (!ready() && Date.now() < end) await new Promise(setImmediate)
  assert.ok(ready(), '기다리던 일이 일어나지 않았다')
}

beforeEach(() => {
  web = new Map(); server = { count: 0, expired: null, revoked: false, revokes: 0, revoking: null, twoFactor: null, down: null }
  sent = []
  data = fs.mkdtempSync(path.join(root, 'data '))
  logged = []; plainError = console.error; console.error = (...args) => { logged.push(args.map(String).join(' ')) }
})
afterEach(() => {
  console.error = plainError; quit()
  assert.deepEqual([...web.keys()], [], 'sessionStorage와 localStorage에는 아무것도 쓰지 않는다')
  assert.doesNotMatch(logged.join('\n'), /-(access|refresh)-\d/, '로그에 토큰을 남기지 않는다')
})

/* ---------------- 설계 3-2 표의 줄마다 하나 ---------------- */

test('앱 켜기: 준비된 뒤 창을 만들기 전에 파일을 한 번만 풀어 두고, 화면은 로그인된 채 그려진다', async () => {
  await signIn((await start()).page, 'u1')
  const order = [], real = fakeStorage()
  const storage = fakeStorage({ isAsyncEncryptionAvailable: async () => { order.push('available'); return true }, decryptStringAsync: async (file) => { order.push('decrypt'); return real.decryptStringAsync(file) } })
  const app = await start({ order, storage })
  assert.equal(user(app.page), 'u1')
  assert.equal(user(await reload(app)), 'u1')
  assert.deepEqual(order.filter((step) => ['ready', 'available', 'decrypt', 'load'].includes(step)), ['ready', 'available', 'decrypt', 'load'])
})

test('화면이 읽기: 주 창과 관리자 창이 같은 값을 받고, 새로 고쳐도 같다', async () => {
  const app = await start()
  await signIn(app.page, 'u1')
  await refresh(app.page)
  const value = login(app.page)
  assert.deepEqual([value.refreshToken, value.prior], ['u1-refresh-2', ['u1-refresh-1']])
  for (const page of [await reload(app), await admin(app), await admin(app)]) assert.deepEqual(login(page), value)
})

test('로그인·토큰 갱신·비밀번호 변경·이름 바꾸기: 암호화한 값을 임시 파일에 쓴 뒤 이름을 바꾸고, 껐다 켜도 그 값이다', async () => {
  const steps = {
    로그인: (page) => signIn(page, 'u1'),
    '토큰 갱신': refresh,
    '비밀번호 변경': async (page) => assert.deepEqual(await page.replaceTokens('/api/user/password', { method: 'PUT', body: '{}' }), { status: 200, data: {} }),
    '이름 바꾸기': (page) => page.renameSession('새 이름'),
  }
  for (const [name, step] of Object.entries(steps)) {
    const did = [], { page } = await start({ modules: disk(did) })
    await step(page)
    assert.deepEqual(did.map(([what]) => what), ['writeFileSync', 'renameSync'], name)
    const [[, temp, , { flush }], [, from, to]] = did
    assert.equal(flush, true, '전원이 꺼져도 빈 파일로 바뀌지 않게 디스크에 다 쓴 뒤 이름을 바꾼다')
    assert.deepEqual([from, path.dirname(temp), path.dirname(to), temp === to], [temp, data, data, false], name)
    const left = files()
    assert.deepEqual(Object.keys(left), [path.basename(to)], name)
    assert.doesNotMatch(JSON.stringify(left), /access|refresh|userId/, '디스크에 원문이 없다')
    assert.deepEqual(login((await start()).page), login(page), name)
  }
})

test('쓰다 꺼져 반쪽 임시 파일이 남아도 앞의 로그인으로 열고, 로그아웃하면 그 파일도 지운다', async () => {
  const did = []
  await signIn((await start({ modules: disk(did) })).page, 'u1')
  fs.writeFileSync(did[0][1], 'v10half')
  const { page } = await start()
  assert.equal(user(page), 'u1')
  await page.logout()
  assert.deepEqual(files(), {})
})

test('로그아웃·로그인 만료: 메모리와 파일을 함께 지운다', async () => {
  const ends = { 로그아웃: (page) => page.logout(), 만료: async (page) => { server.revoked = true; assert.equal((await page.authorizedFetch('/api/tasks')).status, 401) } }
  for (const [name, end] of Object.entries(ends)) {
    server.revoked = false
    const app = await start()
    await signIn(app.page, 'u1')
    await end(app.page)
    assert.deepEqual([user(app.page), files()], [undefined, {}], name)
    assert.equal(user(await reload(app)), undefined, name)
    assert.equal(user((await start()).page), undefined, name)
  }
})

test('로그아웃은 서버의 답을 기다리기 전에 지운다. 기다리다 앱이 꺼져도 다시 켜면 로그인 전이다', async () => {
  const { page } = await start()
  await signIn(page, 'u1')
  let answer
  server.revoking = new Promise((resolve) => { answer = resolve })
  const leaving = page.logout()
  await until(() => server.revokes)
  assert.deepEqual([user(page), files()], ['u1', {}], '화면은 아직 마지막 저장과 폐기를 기다린다')
  answer()
  await leaving
  assert.equal(user(page), undefined)
})

test('2단계 인증 로그인: 확인 코드의 답을 받아도 finish() 전에는 저장하지 않고, finish() 뒤에 저장한다', async () => {
  for (const [twoFactor, step] of [['code', 'verify'], ['setup', 'confirm']]) {
    data = fs.mkdtempSync(path.join(root, 'data '))
    server.twoFactor = twoFactor
    const did = [], app = await start({ modules: disk(did) }), api = bridge(app.window)
    // 저장이 앞당겨지면 토큰 없는 값은 지우기(rmSync)로, 토큰 있는 값은 쓰기로 디스크에 닿는다
    const untouched = async (when) => assert.deepEqual([did, files(), (await api.readLogin()).value, user(app.page)], [[], {}, null, undefined], `${step} ${when}`)
    assert.deepEqual(await signIn(app.page, 'u1'), { twoFactor, challenge: 'fake' })
    await untouched('비밀번호만 맞은 때')
    const { finish } = await app.page.checkTwoFactor(step, { challenge: 'fake', code: '123456' })
    await untouched('finish() 전')
    await finish()
    assert.deepEqual([did.map(([what]) => what), user(app.page)], [['writeFileSync', 'renameSync'], 'u1'], step)
    assert.deepEqual(login((await start()).page), login(app.page), step)
  }
})

test('refresh 토큰이 없는 값(2단계 인증의 답, 깨진 값)은 저장하지 않고 지운다', async () => {
  for (const value of ['{"twoFactor":true,"challenge":"fake"}', '{"userId":"u1","accessToken":"a"}', '{"refreshToken":""}', '{', 'null', '', undefined, 1, { refreshToken: 'r' }]) {
    const app = await start(), api = bridge(app.window)
    await signIn(app.page, 'u1')
    await api.writeLogin(value)
    assert.deepEqual([files(), (await api.readLogin()).value], [{}, null], String(value))
  }
})

test('관리자 창의 쓰기는 무시한다. 따로 로그인하거나 끝나도 주 창의 로그인이 남는다', async () => {
  const app = await start()
  await signIn(app.page, 'u1')
  const kept = files(), other = await admin(app)
  await signIn(other, 'u2')
  assert.deepEqual([user(other), files(), user(await reload(app))], ['u2', kept, 'u1'])
  await other.clearSession()
  assert.deepEqual([files(), user(await reload(app)), user((await start()).page)], [kept, 'u1', 'u1'])
})

test('암호화나 쓰기에 실패: 지금 로그인은 메모리로 이어 가고, 앞 계정의 파일을 지운다', async () => {
  const broken = { 암호화: { storage: fakeStorage({ encryptStringAsync: fail }) }, 쓰기: { modules: disk([], ['writeFileSync']) }, '이름 바꾸기': { modules: disk([], ['renameSync']) } }
  for (const [name, options] of Object.entries(broken)) {
    await signIn((await start()).page, 'u1')
    const app = await start(options)
    assert.equal(user(app.page), 'u1', name)
    await signIn(app.page, 'u2')
    assert.deepEqual([user(app.page), user(await reload(app)), files()], ['u2', 'u2', {}], name)
    assert.equal(user((await start()).page), undefined, name)
  }
})

test('지우기에 실패: 파일을 빈 내용으로 덮고, 빈 파일은 로그인 전으로 연다', async () => {
  const blocked = { modules: disk([], ['rmSync']) }
  // 새 값을 쓰지 못한 뒤의 지우기도 같다. 앞 계정으로 열리지 않는다
  const ends = { 로그아웃: [blocked, (page) => page.logout()], '암호화 실패': [{ ...blocked, storage: fakeStorage({ encryptStringAsync: fail }) }, (page) => signIn(page, 'u2')] }
  for (const [name, [options, end]] of Object.entries(ends)) {
    await signIn((await start()).page, 'u1')
    await end((await start(options)).page)
    assert.deepEqual([...new Set(Object.values(files()))], [''], name)
    for (const storage of [fakeStorage(), fakeStorage({ decryptStringAsync: fail })]) assert.equal(user((await start({ storage })).page), undefined, name)
  }
})

test('지우지도 덮지도 못하면 토큰 없이 까닭만 로그에 남기고, 로그아웃은 끝난다', async () => {
  await signIn((await start()).page, 'u1')
  const app = await start({ modules: disk([], ['rmSync', 'writeFileSync']) })
  await app.page.logout()
  assert.deepEqual([user(app.page), user(await reload(app))], [undefined, undefined])
  assert.match(logged.join('\n'), /EPERM/)
})

test('파일을 풀지 못함: 로그인 전으로 열되 파일은 두고, 다음 로그인이 덮는다', async () => {
  await signIn((await start()).page, 'u1')
  const kept = files(), { page } = await start({ storage: fakeStorage({ decryptStringAsync: fail }) })
  assert.deepEqual([user(page), files()], [undefined, kept])
  await signIn(page, 'u2')
  assert.equal(user((await start()).page), 'u2')
})

/* ---------------- 암호화를 기다리는 사이 ---------------- */

/** 부를 때마다 멈추고, 풀어 주는 순서대로 끝나는 암호화 */
const slow = () => { const real = fakeStorage(), held = []; return { held, storage: fakeStorage({ encryptStringAsync: (value) => new Promise((resolve, reject) => { held.push({ done: () => resolve(real.encryptStringAsync(value)), fail: () => reject(new Error('safeStorage')) }) }) }) } }
const token = (id) => JSON.stringify({ userId: id, refreshToken: id })
const saved = async () => (await bridge((await launch({ data })).windows[0]).readLogin()).value

test('암호화를 기다리는 사이 로그아웃하면 늦게 끝난 암호화가 파일을 되살리지 않는다', async () => {
  const { held, storage } = slow(), [window] = (await launch({ data, storage })).windows, api = bridge(window)
  for (const end of ['done', 'fail']) {
    const writing = api.writeLogin(token('u1'))
    await until(() => held.length)
    await api.writeLogin('null')
    held.pop()[end]()
    await writing
    assert.deepEqual([files(), logged], [{}, []], end)
  }
})

test('두 저장이 겹치면 끝난 순서와 상관없이 나중 값이 남고, 앞 저장의 실패가 그것을 지우지 않는다', async () => {
  for (const first of ['done', 'fail']) {
    const { held, storage } = slow(), [window] = (await launch({ data, storage })).windows, api = bridge(window)
    const writing = [api.writeLogin(token('u1')), api.writeLogin(token('u2'))]
    await until(() => held.length === 2)
    held[1].done()
    await writing[1]
    held[0][first]()
    await writing[0]
    assert.equal(await saved(), token('u2'), first)
  }
})

test('저장하는 도중에 끝내면 다 쓴 뒤에 끝난다', async () => {
  const { held, storage } = slow(), app = await launch({ data, storage })
  const writing = bridge(app.windows[0]).writeLogin(token('u1'))
  await until(() => held.length)
  app.pressQuit()
  await until(() => app.windows[0].destroyed)
  assert.equal(app.exited, false)
  held[0].done()
  await writing
  await until(() => app.exited)
  assert.equal(await saved(), token('u1'))
})

test('키체인이 허락을 묻는 동안에는 창이 없고, 앱을 또 켜도 오류가 나지 않는다', async () => {
  let allow
  const app = launching({ data, storage: fakeStorage({ isAsyncEncryptionAvailable: () => new Promise((resolve) => { allow = resolve }) }) })
  await until(() => allow)
  app.events['second-instance']()
  assert.equal(app.windows.length, 0)
  allow(true)
  await app.ready
  assert.equal(app.windows.length, 1)
})

/* ---------------- 암호화를 쓸 수 없을 때와 keepsLogin ---------------- */

test('암호화를 쓸 수 없으면(Linux의 고정 열쇠 v10 포함) 남은 파일은 두고 로그인 전으로 열며, 새 로그인은 메모리에만 두고 그 파일을 지운다. 평문으로 대신하지 않는다', async () => {
  for (const [platform, changes] of [['darwin', { isAsyncEncryptionAvailable: async () => false, encryptStringAsync: fail }], ['darwin', { isAsyncEncryptionAvailable: fail, encryptStringAsync: fail }], ['linux', {}]]) {
    await signIn((await start()).page, 'u1')
    const kept = files(), did = [], app = await start({ platform, storage: fakeStorage({ ...changes, decryptStringAsync: fail }), modules: disk(did) })
    assert.deepEqual([user(app.page), app.page.keepsLogin, files()], [undefined, false, kept])
    await signIn(app.page, 'u2')
    assert.deepEqual([user(await reload(app)), user(await admin(app)), files()], ['u2', 'u2', {}])
    assert.ok(!did.some(([what]) => what === 'writeFileSync'))
    // macOS는 창을 모두 닫아도 앱이 남는다. 다시 연 주 창도 메모리의 로그인을 받고, 쓰기도 한다
    app.window.destroyed = true
    app.main.events.activate()
    const again = await open(bridge(app.main.windows[1]))
    assert.equal(user(again), 'u2')
    await again.logout()
    assert.equal(user(await open(bridge(app.main.windows[1]))), undefined)
    assert.equal(user((await start()).page), undefined)
  }
})

// macOS에서 키체인을 거절하거나 키체인이 잠겨 있으면 그 실행은 암호화를 쓸 수 없다고 답한다
const refused = async () => { await signIn((await start()).page, 'u1'); return (await start({ storage: fakeStorage({ isAsyncEncryptionAvailable: async () => false }) })).page }
test('키체인을 거절했다가 다음 실행에서 허락하면 앞의 로그인이 돌아온다', async () => {
  assert.equal(user(await refused()), undefined)
  assert.equal(user((await start()).page), 'u1')
})
test('키체인을 거절한 실행에서 다른 계정으로 로그인했으면, 다음에 허락해도 앞 계정으로 열지 않는다', async () => {
  await signIn(await refused(), 'u2')
  assert.equal(user((await start()).page), undefined)
})
test('키체인을 거절한 실행에서 로그아웃했으면, 다음에 허락해도 로그인 전이다', async () => {
  await (await refused()).logout()
  assert.equal(user((await start()).page), undefined)
})

test('keepsLogin: 주 창에서, 주 프로세스가 암호화를 쓸 수 있다고 답할 때만 참이다. 로그인 전에도 안다. 관리자 창의 로그인은 저장하지 않아 거짓이다', async () => {
  // Linux의 비밀 저장소 열쇠로 암호화한 값은 v11로 시작한다
  const v11 = { encryptStringAsync: async (value) => Buffer.from('v11' + Buffer.from(value).toString('base64')) }
  for (const [platform, changes] of [['darwin', {}], ['win32', {}], ['linux', v11]]) {
    const app = await start({ platform, storage: fakeStorage(changes) })
    assert.deepEqual([user(app.page), app.page.onDesktop, app.page.keepsLogin, (await admin(app)).keepsLogin], [undefined, true, true, false])
  }
  const browser = await open()
  assert.deepEqual([browser.onDesktop, browser.keepsLogin], [false, false], '웹')
})

/* ---------------- DEC-192: 켤 때 거절된 저장 로그인 ---------------- */

const call = async (page) => (await page.authorizedFetch('/api/tasks')).status
/** u1로 로그인해 두고 껐다 켠다 */
const restart = async () => { await signIn((await start()).page, 'u1'); return start() }

test('켤 때 서버가 저장 로그인을 거절하면 로그인 화면으로 한 번 보내고, 만료 안내를 켠 채 파일을 지운다', async () => {
  const { page } = await restart()
  assert.equal(kicked(page), 0, '답을 기다리지 않고 그린다')
  server.revoked = true
  assert.deepEqual(await Promise.all([call(page), call(page)]), [401, 401])
  assert.deepEqual([kicked(page), page.sessionNotice.ended, user(page), files()], [1, true, undefined, {}])
})

test('서버가 한 번 받아들인 뒤의 만료는 로그인 화면으로 보내지 않는다', async () => {
  const accepted = {
    '요청의 성공': async (page) => assert.equal(await call(page), 200),
    '토큰 갱신': refresh,
    '새 로그인': async (page) => { await page.logout(); await signIn(page, 'u2') },
  }
  for (const [name, accept] of Object.entries(accepted)) {
    server.revoked = false
    const { page } = await restart()
    await accept(page)
    server.revoked = true
    assert.equal(await call(page), 401, name)
    assert.deepEqual([kicked(page), page.sessionNotice.ended], [0, true], name)
  }
})

test('연결 끊김·5xx는 만료가 아니다. 저장 로그인을 두고 그대로 열며, 그 뒤 처음 거절되면 그때 보낸다', async () => {
  const { page } = await restart(), kept = files()
  server.expired = page.session.accessToken
  for (const down of ['offline', 503]) {
    server.down = down
    await assert.rejects(call(page), String(down))
    assert.deepEqual([kicked(page), page.sessionNotice.ended, user(page), files()], [0, false, 'u1', kept], String(down))
  }
  server.down = null; server.revoked = true
  assert.equal(await call(page), 401)
  assert.equal(kicked(page), 1)
})

/** 사용자가 화면에 한 일. within은 일이 난 곳을 감싼 것(closest에 걸리는 선택자), key는 누른 글쇠다 */
const act = (page, type, within, key) => {
  const screen = screens.get(page)
  screen.closest = (selector) => (selector.split(', ').includes(within) ? screen : null)
  screen.dispatchEvent(Object.assign(new Event(type), { key }))
}

test('적거나 넣은 것이 있으면 켤 때 거절돼도 옮기지 않고, 만료 안내는 남긴다', async () => {
  // 창 안과 #태그 입력기의 누르기·Enter는 input 없이 초안을 바꿀 수 있다(추천 고르기)
  const did = [['input'], ['change'], ['paste'], ['drop'], ['click', 'form'], ['click', '[role="dialog"]'], ['click', '.tag-input'], ['keydown', '[role="dialog"]', 'Enter'], ['keydown', '.tag-input', 'Enter']]
  for (const [type, within, key] of did) {
    server.revoked = false
    const { page } = await restart()
    act(page, type, within, key)
    server.revoked = true
    const name = [type, within, key].join(' ')
    assert.equal(await call(page), 401, name)
    assert.deepEqual([kicked(page), page.sessionNotice.ended, user(page)], [0, true, undefined], name)
  }
})

test('창·폼 밖을 누르거나 글쇠만 눌렀으면 켤 때 거절된 로그인은 전처럼 옮긴다', async () => {
  const { page } = await restart()
  act(page, 'click')
  act(page, 'keydown', undefined, 'Enter')
  act(page, 'keydown', '[role="dialog"]', 'Tab')
  server.revoked = true
  assert.equal(await call(page), 401)
  assert.equal(kicked(page), 1)
})

test('관리자 창과 웹의 만료는 지금처럼 두고 보내지 않는다', async () => {
  const other = await admin(await restart())
  web.set('timeflow.session.v1', JSON.stringify({ userId: 'u1', accessToken: 'u1-access-0', refreshToken: 'u1-refresh-0' }))
  const browser = await open()
  server.revoked = true
  for (const [name, page] of [['관리자 창', other], ['웹', browser]]) {
    assert.equal(user(page), 'u1', name)
    assert.equal(await call(page), 401, name)
    assert.deepEqual([kicked(page), page.sessionNotice.ended], [0, true], name)
  }
  web.clear()
})

test('앱 시작은 거절된 저장 로그인을 로그인 화면으로 보내고, 그 화면은 셸 밖이라 만료 안내가 한 번만 보인다', () => {
  const read = (rel) => fs.readFileSync(new URL('../src/' + rel, import.meta.url), 'utf8')
  assert.match(read('main.js'), /drawSignedIn\(\(\) => createApp\(RootApp\)\.use\(router\)\.mount\('#app'\), \(\) => \{ router\.push\('\/auth\/login'\) \}\)/)
  // bare 화면에는 App.vue의 세션 안내 줄이 없다. 로그인 화면의 안내(저장하지 못한 내용 포함)만 남는다
  assert.match(read('router/index.js'), /\.\.\.bareRoutes\.map\([\s\S]*?bare: true/)
  assert.match(read('router/index.js'), /const bareRoutes = \[[\s\S]*?'\/auth\/login'[\s\S]*?\n\]/)
  const app = read('App.vue')
  assert.ok(app.indexOf('<main v-if="isBare"') < app.indexOf('class="callout session-ended"'))
  const view = read('views/auth/LoginView.vue')
  for (const notice of ['ended', 'lostBoard', 'lostDraft']) assert.equal(view.split(`v-if="sessionNotice.${notice}`).length, 2, notice)
})

/* ---------------- 두 창 ---------------- */

test('관리자 창이 갱신한 토큰은 지금 있는 알림으로 주 창이 받아 저장하고, 껐다 켜도 로그인돼 있다', async () => {
  const app = await start()
  await signIn(app.page, 'u1')
  const other = await admin(app)
  await refresh(other)
  await until(() => app.page.session.refreshToken === 'u1-refresh-2')
  const { page } = await start()
  assert.equal(page.session.refreshToken, 'u1-refresh-2')
  await refresh(page)
})

test('관리자 창에서 로그아웃하면 주 창이 알림을 받아 저장된 로그인을 지운다', async () => {
  const app = await start()
  await signIn(app.page, 'u1')
  await (await admin(app)).logout()
  await until(() => !Object.keys(files()).length)
  assert.equal(user((await start()).page), undefined)
})

/* ---------------- 읽고 쓸 수 있는 곳(설계 3-3) ---------------- */

test('앱 화면이 아니거나 이미 사라진 화면의 읽기와 쓰기는 거절한다', async () => {
  for (const [options, mine, others] of [
    [{}, 'timebar://app/settings', ['http://localhost:5173/']],
    [{ isPackaged: false }, 'http://localhost:5173/settings', ['timebar://app/', 'http://localhost:51730/']],
  ]) {
    const [window] = (await launch({ data, ...options })).windows, api = bridge(window, { url: mine })
    const value = '{"userId":"u1","accessToken":"a","refreshToken":"r"}'
    await api.writeLogin(value)
    for (const url of [...others, '', 'about:blank', 'about:srcdoc', 'https://example.com/', 'timebar://other/', 'timebar://app.example.com/', 'file:///tmp/a.html', null]) {
      const stranger = bridge(window, url === null ? null : { url })
      await assert.rejects(stranger.readLogin(), String(url))
      await assert.rejects(stranger.writeLogin('{}'), String(url))
    }
    assert.deepEqual(await api.readLogin(), { value, keeps: true })
  }
})

test('다리가 없는 데스크톱 창은 토큰을 메모리에만 두고 오류 없이 동작한다', async () => {
  for (const [api, protocol] of [[undefined, 'timebar:'], [{ isDesktop: true }, 'timebar:'], [{ isDesktop: true }, 'http:']]) {
    const page = await open(api, protocol)
    assert.deepEqual([page.onDesktop, page.keepsLogin, user(page)], [true, false, undefined])
    await signIn(page, 'u1')
    await refresh(page)
    assert.equal(web.size, 0)
    await page.replaceTokens('/api/user/password', { method: 'PUT', body: '{}' })
    await page.logout()
    assert.equal(user(page), undefined)
  }
})

test('두 번째 실행은 저장된 로그인을 건드리지 않고, 개발 실행은 자기 자료 폴더에 둔다', async () => {
  await signIn((await start()).page, 'u1')
  const kept = files()
  await launch({ data, lock: false, storage: fakeStorage({ isAsyncEncryptionAvailable: fail }) })
  assert.deepEqual(files(), kept)
  const did = [], dev = await launch({ data, isPackaged: false, modules: disk(did) })
  await bridge(dev.windows[0], { url: 'http://localhost:5173/' }).writeLogin('{"refreshToken":"r"}')
  assert.deepEqual([files(), path.dirname(did.at(-1)[2])], [kept, path.join(root, 'appData', 'Timebar Diary Dev')])
})

test('Windows에서도 자료 폴더 바로 아래에 둔다', async () => {
  const home = 'C:\\Users\\me\\AppData\\Roaming\\Timebar Diary', touched = []
  const note = (name) => (...args) => { touched.push(...args.slice(0, name === 'renameSync' ? 2 : 1)); if (name === 'readFileSync') throw new Error('ENOENT') }
  const [window] = (await launch({ data: home, modules: { 'node:path': path.win32, 'node:fs': Object.fromEntries(['readFileSync', 'writeFileSync', 'renameSync', 'rmSync'].map((name) => [name, note(name)])) } })).windows
  const api = bridge(window)
  await api.writeLogin('{"refreshToken":"r"}')
  await api.writeLogin('{}')
  assert.ok(touched.length >= 5)
  for (const file of touched) assert.equal(path.win32.dirname(file), home)
})
