// 관리자 2단계 인증: 확인 전에는 로그인도 저장도 하지 않는지, 다시 확인·앱 바꾸기가 준 토큰을 창끼리 나누는지, 화면이 쓰던 내용과 복구 코드를 잃지 않는지 검사한다.
import test, { after, afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { watch } from 'vue'

const KEY = 'timeflow.session.v1', PASSWORD = 'fake-password-1', CODE = '123456', CHALLENGE = 'fake-challenge-1'
const CODES = Array.from({ length: 10 }, (_, n) => `FAKERECOVERYCOD${n}`)
const VERIFY = 'POST /api/admin/2fa/verify', CONFIRM = 'POST /api/admin/2fa/confirm', REFRESH = 'POST /api/auth/refresh', READ = 'GET /api/tasks'
const FIELDS = ['accessToken', 'email', 'nickname', 'refreshToken', 'role', 'userId']

// ── 저장소: 쓴 것을 모두 적어 둔다. 창마다 따로지만 시험에서는 하나라, 어느 창이 썼는지는 쓴 내용으로 가린다 ──
let tab = new Map(), disk = new Map(), writes = []
const storage = (map) => ({ getItem: (key) => map().get(key) ?? null, setItem: (key, value) => { writes.push(String(value)); map().set(key, String(value)) }, removeItem: (key) => { map().delete(key) } })
globalThis.sessionStorage = storage(() => tab)
Object.defineProperty(globalThis, 'localStorage', { value: storage(() => disk), configurable: true, writable: true })

// ── 창끼리의 알림: parked가 배열이면 붙잡아 두었다가 정한 순서로 보낸다 ──
let parked = null
const Channel = globalThis.BroadcastChannel
globalThis.BroadcastChannel = class extends Channel {
  postMessage(data) { if (parked) parked.push({ data, send: () => super.postMessage(data) }); else super.postMessage(data) }
}

// ── 가짜 서버: 로그인 한 번의 토큰은 한 묶음이다. 다시 확인은 그 묶음을 끊고 같은 묶음으로, 앱 바꾸기는 모두 끊고 새 묶음으로 준다. 끊긴 토큰에 유예는 없다 ──
let live, count, sent, gates
const issue = (user, family) => {
  const pair = { accessToken: `${user}-access-${++count}`, refreshToken: `${user}-refresh-${count}` }
  for (const token of Object.values(pair)) live.set(token, { user, family })
  return pair
}
const end = (same) => { for (const [token, row] of live) if (same(row)) live.delete(token) }
const reply = (status, data = null, message = null) => new Response(JSON.stringify({ success: status < 400, data, message }), { status })
const person = (user) => ({ userId: user, email: `${user}@example.test`, nickname: '홍길동', role: user.startsWith('admin') ? 'ADMIN' : 'USER' })
const handle = {
  'POST /api/auth/login': ({ email }) => (email.startsWith('admin') ? reply(200, { twoFactor: 'code', challenge: CHALLENGE }) : reply(200, { ...person(email), ...issue(email, ++count) })),
  'POST /api/auth/logout': ({ refreshToken }) => { const row = live.get(refreshToken); end((each) => each.family === row?.family); return reply(200) },
  [REFRESH]: ({ refreshToken }) => { const row = live.get(refreshToken); live.delete(refreshToken); return row ? reply(200, issue(row.user, row.family)) : reply(401) },
  'POST /api/auth/2fa/setup': () => reply(200, { key: 'FAKESETUPKEY', otpauthUri: 'otpauth://totp/fake' }),
  'POST /api/auth/2fa/confirm': () => reply(200, { ...person('admin1'), ...issue('admin1', ++count), recoveryCodes: CODES }),
  'POST /api/auth/2fa/verify': () => reply(200, { ...person('admin1'), ...issue('admin1', ++count), failedBefore: 2, recoveryLeft: 3 }),
  [VERIFY]: (_, row) => { end((each) => each.family === row.family); return reply(200, { ...issue(row.user, row.family), failedBefore: 0, recoveryLeft: 9 }) },
  [CONFIRM]: (_, row) => { end((each) => each.user === row.user); return reply(200, { ...issue(row.user, ++count), recoveryCodes: CODES }) },
}
const server = async (url, { method = 'GET', body, headers, signal } = {}) => {
  const call = `${method} ${url}`, given = body ? JSON.parse(body) : {}, access = headers?.Authorization?.slice(7), gate = gates[call]?.shift(), row = live.get(access)
  sent.push({ call, given, access })
  if (!url.startsWith('/api/auth/') && !row) return reply(401, null, '로그인이 필요합니다.')
  await gate?.lock
  const answer = (handle[call] ?? (() => reply(200, [])))(given, row)
  return gate ? Promise.race([gate.answer.then((change) => (change ? change() : answer)), new Promise((_, stop) => signal?.addEventListener('abort', () => stop(new DOMException('aborted', 'AbortError'))))]) : answer
}
globalThis.fetch = server
/** 다음 그 요청을 붙잡는다. unlock은 서버가 처리하게, release는 답이 오게 한다. release에 함수를 주면 그 결과가 답 대신 온다. locked가 아니면 처리는 바로 한다. */
function hold(call, { locked = false } = {}) {
  let unlock, release
  const lock = locked ? new Promise((done) => { unlock = done }) : null, answer = new Promise((done) => { release = done })
  ;(gates[call] ??= []).push({ lock, answer })
  return { unlock, release }
}
const calls = (...only) => sent.map((each) => each.call).filter((call) => !only.length || only.includes(call))
const flush = async () => { for (let n = 0; n < 30; n++) await new Promise(setImmediate) }
async function until(ready) { const stop = Date.now() + 5000; while (!ready() && Date.now() < stop) await new Promise(setImmediate); assert.ok(ready(), '기다리던 일이 일어나지 않았다') }
function follow(promise) { const seen = { state: 'pending' }; promise.then((value) => Object.assign(seen, { state: 'done', value }), (error) => Object.assign(seen, { state: 'failed', error })); return seen }

// 창마다 session.js가 따로다(password-change.test.mjs와 같은 방식)
const box = mkdtempSync(fileURLToPath(new URL('../node_modules/.admin-two-factor-', import.meta.url)))
writeFileSync(path.join(box, 'package.json'), '{"type":"module"}')
after(() => rmSync(box, { recursive: true, force: true }))
let opened = [], windows = 0
/** 새 창. from은 window.open으로 sessionStorage를 복사해 준 창이다. */
async function open(from) {
  tab = new Map(from ? [[KEY, JSON.stringify(from.session)]] : [])
  const copy = path.join(box, String(++windows))
  cpSync(fileURLToPath(new URL('../src/features/auth', import.meta.url)), copy, { recursive: true })
  const w = await import(pathToFileURL(path.join(copy, 'session.js')))
  opened.push(w)
  return w
}
/** 관리자가 코드까지 확인해 로그인한 창. */
async function signedIn() {
  const w = await open()
  await (await w.checkTwoFactor('verify', { challenge: CHALLENGE, code: CODE })).finish()
  return w
}
/** 로그인한 주 창과, 거기서 연 관리자 창. */
async function pair() { const main = await signedIn(), admin = await open(main); sent = []; writes = []; return [main, admin] }
const post = (body = { code: CODE }) => ({ method: 'POST', body: JSON.stringify(body) })
const reverify = (w) => w.renewTokens('/api/admin/2fa/verify', post())
const changeApp = (w) => w.replaceTokens('/api/admin/2fa/confirm', post())
const read = async (w) => (await w.authorizedFetch('/api/tasks')).status
const alive = (w) => [w.session.userId, live.has(w.session.accessToken), live.has(w.session.refreshToken), w.sessionNotice.ended]
const SIGNED_IN = ['admin1', true, true, false]
beforeEach(() => { live = new Map(); count = 0; sent = []; gates = {}; writes = []; parked = null; disk = new Map() })
afterEach(() => { for (const w of opened) w.clearSession(); opened = [] })

test('a challenge is not a login: 확인표를 받으면 로그인하지 않고 아무것도 쓰지 않는다', async () => {
  const w = await open()
  assert.deepEqual(await w.login('admin1', PASSWORD), { twoFactor: 'code', challenge: CHALLENGE })
  assert.deepEqual([{ ...w.session }, writes, tab.size, disk.size], [{}, [], 0, 0])
  // 일반 사용자의 로그인은 전과 같다: 받은 그대로 저장하고 돌려주는 것이 없다
  assert.equal(await w.login('u1', PASSWORD), undefined)
  assert.deepEqual([w.session.userId, writes.length, Object.keys(JSON.parse(tab.get(KEY))).sort()], ['u1', 1, FIELDS])
  assert.deepEqual(sent.map((each) => each.given), [{ email: 'admin1', password: PASSWORD }, { email: 'u1', password: PASSWORD }])
})

for (const [step, over] of [['confirm', { recoveryCodes: CODES }], ['verify', { failedBefore: 2, recoveryLeft: 3 }]]) test(`only session fields are stored: ${step}`, async () => {
  const w = await open(), { challenge } = await w.login('admin1', PASSWORD)
  assert.deepEqual(await w.startTwoFactor(challenge), { key: 'FAKESETUPKEY', otpauthUri: 'otpauth://totp/fake' })
  const { finish, ...answer } = await w.checkTwoFactor(step, { challenge, code: CODE })
  assert.deepEqual(JSON.parse(JSON.stringify(answer)), over)
  assert.deepEqual([{ ...w.session }, writes, tab.size, disk.size], [{}, [], 0, 0], '마치기 전에는 로그인도 저장도 없다')
  await finish()
  assert.deepEqual([w.session.userId, writes.length, Object.keys(JSON.parse(tab.get(KEY))).sort(), Object.keys(w.session).sort()], ['admin1', 1, FIELDS, FIELDS])
  const kept = [...tab.values(), ...disk.values()].join('\n')
  for (const secret of [CHALLENGE, CODE, 'FAKESETUPKEY', 'otpauth', ...CODES]) assert.ok(!kept.includes(secret))
  assert.equal(await read(w), 200)
})

test('확인에 실패하면 서버의 상태와 문구를 던지고 로그인하지 않는다', async () => {
  const w = await open()
  hold('POST /api/auth/2fa/verify').release(() => reply(403, null, '잠시 막았어요.'))
  await assert.rejects(w.checkTwoFactor('verify', { challenge: CHALLENGE, code: CODE }), { status: 403, message: '잠시 막았어요.' })
  assert.deepEqual([{ ...w.session }, writes], [{}, []])
})

test('마치기는 진행 중인 로그아웃이 끝난 뒤에 저장한다', async () => {
  const w = await signedIn(), { finish } = await w.checkTwoFactor('verify', { challenge: CHALLENGE, code: CODE })
  const gate = hold('POST /api/auth/logout'), leaving = w.logout(), finishing = finish()
  await until(() => calls('POST /api/auth/logout').length); await flush()
  gate.release(); await leaving; await finishing
  assert.deepEqual([alive(w), JSON.parse(tab.get(KEY)).refreshToken], [SIGNED_IN, w.session.refreshToken])
})

for (const first of ['주 창', '관리자 창']) test(`re-verify reaches the main window even when its refresh crossed: ${first}의 알림이 먼저`, async () => {
  const [main, admin] = await pair(), r1 = main.session.refreshToken, seen = []
  const stop = watch(() => main.session.userId, (id) => seen.push(id), { flush: 'sync' })
  const gate = hold(VERIFY, { locked: true }), checking = reverify(admin)
  await until(() => calls(VERIFY).length)
  live.delete(main.session.accessToken)
  parked = []
  assert.equal(await read(main), 200)
  const r2 = main.session.refreshToken
  gate.unlock(); gate.release()
  assert.deepEqual(await checking, { status: 200, data: { failedBefore: 0, recoveryLeft: 9 } })
  const r3 = admin.session.refreshToken, held = first === '주 창' ? parked : parked.toReversed()
  parked = null
  assert.deepEqual(held.map(({ data }) => [data.from, data.refreshToken]).toSorted(), [[r1, r2], [r1, r3]].toSorted(), '두 알림은 모두 R1에서 나온다')
  assert.deepEqual([live.has(r2), live.has(r3)], [false, true])
  for (const { send } of held) { send(); await flush(); await new Promise((done) => setTimeout(done, 20)) }
  stop()
  assert.deepEqual([main.session.refreshToken, admin.session.refreshToken, seen, alive(main), alive(admin)], [r3, r3, [], SIGNED_IN, SIGNED_IN])
  assert.deepEqual(JSON.parse(writes.findLast((text) => JSON.parse(text).prior.length === 2)), { ...main.session }, '주 창이 새 토큰을 저장한다')
})

test('the main window survives losing its refresh to a re-verify', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const [main, admin] = await pair(), gate = hold(VERIFY), checking = reverify(admin)
  await until(() => calls(VERIFY).length); await flush()
  live.delete(main.session.accessToken)
  const reading = follow(read(main))
  await until(() => calls(REFRESH).length); await flush()
  t.mock.timers.tick(500); await flush()
  assert.deepEqual([reading.state, main.session.userId], ['pending', 'admin1'])
  gate.release()
  assert.equal((await checking).status, 200)
  await until(() => live.has(main.session.refreshToken))
  t.mock.timers.tick(500)
  await until(() => reading.state !== 'pending' && main.session.refreshToken === admin.session.refreshToken)
  assert.deepEqual([reading.value, alive(main), alive(admin)], [200, SIGNED_IN, SIGNED_IN])
})

test('a separately signed-in window does not take re-verify tokens', async () => {
  const other = await signedIn(), [, admin] = await pair(), kept = { ...other.session }
  assert.equal((await reverify(admin)).status, 200)
  await flush(); await new Promise((done) => setTimeout(done, 20))
  assert.deepEqual([{ ...other.session }, alive(other), await read(other)], [kept, SIGNED_IN, 200])
})

test('replacing the app moves every window: 복구 코드는 보낸 창만 받고 어디에도 저장하지 않는다', async () => {
  const other = await signedIn(), [main, admin] = await pair()
  assert.deepEqual(await changeApp(admin), { status: 200, data: { recoveryCodes: CODES } })
  await until(() => [main, other].every((w) => w.session.refreshToken === admin.session.refreshToken))
  assert.deepEqual([alive(main), alive(other), alive(admin)], [SIGNED_IN, SIGNED_IN, SIGNED_IN])
  assert.equal(writes.length, 3, '세 창이 한 번씩 저장한다')
  for (const text of writes) assert.deepEqual([JSON.parse(text).refreshToken, Object.keys(JSON.parse(text)).sort()], [admin.session.refreshToken, [...FIELDS, 'prior'].sort()])
  assert.deepEqual([await read(main), await read(other), calls(REFRESH)], [200, 200, []])
})

test('the main window racing an app change stays signed in', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const [main, admin] = await pair(), gate = hold(CONFIRM), changing = changeApp(admin)
  await until(() => calls(CONFIRM).length); await flush()
  const reading = follow(read(main))
  await until(() => calls(REFRESH).length); await flush()
  t.mock.timers.tick(900); await flush()
  assert.deepEqual([reading.state, main.session.userId], ['pending', 'admin1'])
  gate.release()
  assert.deepEqual((await changing).data.recoveryCodes, CODES)
  await until(() => live.has(main.session.refreshToken))
  t.mock.timers.tick(100)
  await until(() => reading.state !== 'pending' && main.session.refreshToken === admin.session.refreshToken)
  assert.deepEqual([reading.value, alive(main), alive(admin)], [200, SIGNED_IN, SIGNED_IN])
})

test('a late app change signs out only the main window', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const [main, admin] = await pair(), gate = hold(CONFIRM), changing = changeApp(admin)
  await until(() => calls(CONFIRM).length); await flush()
  const reading = follow(read(main))
  await until(() => calls(REFRESH).length); await flush()
  t.mock.timers.tick(1000); await flush()
  assert.deepEqual([reading.state, main.session.userId, main.sessionNotice.ended], ['done', undefined, true])
  gate.release()
  assert.deepEqual((await changing).data, { recoveryCodes: CODES })
  await flush()
  assert.deepEqual([alive(admin), main.session.userId], [SIGNED_IN, undefined])
})

test('답을 기다리다 로그인이 끝났거나 답이 늦어도 토큰만 버리고 복구 코드는 준다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const [, admin] = await pair(), gate = hold(CONFIRM), changing = follow(changeApp(admin))
  await until(() => calls(CONFIRM).length); await flush()
  t.mock.timers.tick(30000); await flush()
  assert.equal(changing.value.status, 0)
  await admin.logout()
  gate.release()
  assert.deepEqual(await changing.value.late, { status: 200, data: { recoveryCodes: CODES } })
  assert.deepEqual({ ...admin.session }, {})
})
