// 비밀번호를 바꿔도 이 창과 같은 브라우저의 다른 창이 로그인된 채로 있는지, 겹친 갱신·늦은 답·모르는 결과를 어떻게 다루는지 검사한다(DEC-174). 앱의 보안 저장소는 session-app.test.mjs가 맡는다.
import test, { after, afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { watch } from 'vue'

const KEY = 'timeflow.session.v1', CHANGE = 'PUT /api/user/password', REFRESH = 'POST /api/auth/refresh', READ = 'GET /api/tasks'
const NOW = 'fake-now-1', NEXT = 'fake-next-2'
let tab = new Map()
globalThis.sessionStorage = { getItem: (key) => tab.get(key) ?? null, setItem: (key, value) => tab.set(key, String(value)) }

// ── 가짜 서버: 토큰을 먼저 확인하고(보안 필터), 계정 잠금을 얻은 뒤 처리한다. 변경은 모두 폐기하고 새 한 쌍을 준다(SettingsService.password) ──
let live, count, password, sent, gates
const issue = (user) => { const pair = { accessToken: `${user}-access-${++count}`, refreshToken: `${user}-refresh-${count}` }; live.add(pair.accessToken).add(pair.refreshToken); return pair }
const reply = (status, data = null, message = null) => new Response(JSON.stringify({ success: status < 400, data, message }), { status })
const handle = {
  'POST /api/auth/login': (given) => reply(200, { userId: given.email, email: given.email, nickname: '홍길동', role: 'USER', ...issue(given.email) }),
  'POST /api/auth/logout': (given) => { live.delete(given.refreshToken); return reply(200) },
  [REFRESH]: (given) => (live.delete(given.refreshToken) ? reply(200, issue(given.refreshToken.split('-')[0])) : reply(401)),
  [CHANGE]: (given, user) => {
    if (given.currentPassword !== password) return reply(400, null, '비밀번호가 맞지 않아요.')
    password = given.newPassword
    for (const token of live) if (token.startsWith(`${user}-`)) live.delete(token)
    return reply(200, issue(user))
  },
}
globalThis.fetch = async (url, { method = 'GET', body, headers, signal } = {}) => {
  const call = `${method} ${url}`, given = body ? JSON.parse(body) : {}, access = headers?.Authorization?.slice(7), gate = gates[call]?.shift()
  sent.push({ call, given, access, signal })
  if (!url.startsWith('/api/auth/') && !live.has(access)) return reply(401, null, '로그인이 필요합니다.')
  await gate?.lock
  const answer = (handle[call] ?? (() => reply(200, [])))(given, access?.split('-')[0])
  // 브라우저의 fetch처럼 signal이 끊기면 AbortError로 끝난다
  return gate ? Promise.race([gate.answer.then((change) => (change ? change() : answer)), new Promise((_, stop) => signal?.addEventListener('abort', () => stop(new DOMException('aborted', 'AbortError'))))]) : answer
}
/** 다음 그 요청을 붙잡는다. unlock은 서버가 처리하게, release는 답이 오게 한다. release에 함수를 주면 그 결과가 답 대신 온다. locked가 아니면 처리는 바로 한다. */
function hold(call, { locked = false } = {}) {
  let unlock, release
  const lock = locked ? new Promise((done) => { unlock = done }) : null, answer = new Promise((done) => { release = done })
  ;(gates[call] ??= []).push({ lock, answer })
  return { unlock, release }
}
const dropped = () => { throw new TypeError('Failed to fetch') }
const calls = (...only) => sent.map((each) => each.call).filter((call) => !only.length || only.includes(call))
const flush = async () => { for (let n = 0; n < 30; n++) await new Promise(setImmediate) }
async function until(ready) { const end = Date.now() + 5000; while (!ready() && Date.now() < end) await new Promise(setImmediate); assert.ok(ready(), '기다리던 일이 일어나지 않았다') }
/** 서버가 갱신을 받을 때까지 기다린다. 갱신은 다른 창에 묻고 200ms 뒤에 보낸다. */
async function refreshSent(t) { await flush(); t.mock.timers.tick(200); await until(() => calls(REFRESH).length); await flush() }
/** 끝났는지 기다리지 않고 볼 수 있게 한다. */
function follow(promise) { const seen = { state: 'pending' }; promise.then((value) => Object.assign(seen, { state: 'done', value }), (error) => Object.assign(seen, { state: 'failed', error })); return seen }

// 창마다 session.js가 따로다. passwordChange.mjs가 그 창의 session.js를 부르게 폴더째 복사해 불러온다. node_modules 안이라 vue는 같은 것을 쓴다
const box = mkdtempSync(fileURLToPath(new URL('../node_modules/.password-change-', import.meta.url)))
writeFileSync(path.join(box, 'package.json'), '{"type":"module"}')
after(() => rmSync(box, { recursive: true, force: true }))
let opened = [], windows = 0
/** 새 창. from은 window.open으로 sessionStorage를 복사해 준 창이다. */
async function open(from) {
  tab = new Map(from ? [[KEY, JSON.stringify(from.session)]] : [])
  const copy = path.join(box, String(++windows)), load = (file) => import(pathToFileURL(path.join(copy, file)))
  cpSync(fileURLToPath(new URL('../src/features/auth', import.meta.url)), copy, { recursive: true })
  const w = { ...await load('session.js'), ...await load('passwordChange.mjs') }
  opened.push(w)
  return w
}
/** 새 탭에서 따로 로그인한 창. 토큰은 서버가 새로 준 것이라 다른 창과 이어지지 않는다. */
async function signedIn(user = 'u1') { const w = await open(); await w.login(user, password); sent = []; return w }
const change = (w, over = {}) => w.changePassword({ currentPassword: NOW, newPassword: NEXT, ...over })
const read = async (w) => (await w.authorizedFetch('/api/tasks')).status
const tokens = (w) => [w.session.accessToken, w.session.refreshToken]
const alive = (w) => [w.session.userId, ...tokens(w).map((token) => live.has(token)), w.sessionNotice.ended]
const SIGNED_IN = ['u1', true, true, false]
const stored = () => JSON.parse(tab.get(KEY))
beforeEach(() => { live = new Set(); count = 0; password = NOW; sent = []; gates = {} })
afterEach(() => { for (const w of opened) w.clearSession(); opened = [] })

test('바꾸면 새 토큰이 앞의 토큰을 대신하고, 계정은 한순간도 바뀌지 않는다', async () => {
  const w = await signedIn(), old = tokens(w), seen = []
  const stop = watch(() => w.session.userId, (id) => seen.push(id), { flush: 'sync' })
  assert.deepEqual(await change(w), { status: 'changed' })
  stop()
  assert.deepEqual(sent.map(({ call, given }) => [call, given]), [[CHANGE, { currentPassword: NOW, newPassword: NEXT }]])
  assert.ok(tokens(w).every((token) => !old.includes(token)))
  assert.deepEqual([alive(w), seen, w.session.nickname], [SIGNED_IN, [], '홍길동'])
  assert.deepEqual([stored().userId, stored().accessToken, stored().refreshToken], ['u1', ...tokens(w)], '새로 고쳐도 이어진다')
  assert.equal(await read(w), 200)
  assert.deepEqual(calls(REFRESH), [])
})

test('같은 브라우저의 다른 창은 옛 토큰을 들고 있다가 새 토큰을 받는다', async () => {
  const w = await signedIn(), other = await open(w)
  await change(w)
  await until(() => other.session.refreshToken === w.session.refreshToken)
  assert.deepEqual([alive(other), await read(other), calls(REFRESH)], [SIGNED_IN, 200, []])
})

test('다른 창이 변경보다 먼저 갱신한 토큰도 끊기므로, 두 창 모두 변경이 준 토큰으로 옮긴다', async () => {
  const w = await signedIn(), other = await open(w), gate = hold(CHANGE, { locked: true })
  const changing = change(w)
  await until(() => calls(CHANGE).length)
  live.delete(w.session.accessToken)
  assert.equal(await read(other), 200)
  await until(() => w.session.refreshToken === other.session.refreshToken)
  gate.unlock(); gate.release()
  assert.deepEqual(await changing, { status: 'changed' })
  await until(() => w.session.refreshToken === other.session.refreshToken)
  assert.deepEqual([alive(w), alive(other)], [SIGNED_IN, SIGNED_IN])
})

test('같은 계정으로 따로 로그인한 탭도 새 토큰으로 이어지고, 로그인이 끝났다고 알리지 않는다', async () => {
  const other = await signedIn(), seen = [], w = await signedIn()
  assert.notEqual(other.session.refreshToken, w.session.refreshToken)
  const stop = watch(() => other.session.userId, (id) => seen.push(id), { flush: 'sync' })
  await change(w); await flush()
  assert.equal(await read(other), 200)
  stop()
  assert.deepEqual([alive(other), seen, alive(w), calls(REFRESH)], [SIGNED_IN, [], SIGNED_IN, []])
  // 그 뒤에는 한 로그인이다. 한쪽이 갱신하면 다른 쪽도 옮긴다
  live.delete(other.session.accessToken)
  assert.equal(await read(other), 200)
  await until(() => w.session.refreshToken === other.session.refreshToken)
  assert.deepEqual([await read(w), alive(w)], [200, SIGNED_IN])
})

for (const own of [true, false]) test(`바꾼 창의 답이 900ms 늦는 동안 다른 창의 갱신이 거절돼도 두 창 모두 유지된다: ${own ? '따로 로그인한 탭' : '이 창에서 연 창'}`, async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const first = own && await signedIn(), w = await signedIn(), other = first || await open(w)
  const gate = hold(CHANGE), changing = change(w)
  await until(() => calls(CHANGE).length); await flush()
  const reading = follow(read(other))
  await refreshSent(t)
  t.mock.timers.tick(900); await flush()
  assert.deepEqual([reading.state, other.session.userId], ['pending', 'u1'])
  gate.release()
  assert.deepEqual(await changing, { status: 'changed' })
  await until(() => live.has(other.session.refreshToken))
  await flush(); t.mock.timers.tick(200)
  await until(() => reading.state !== 'pending' && w.session.refreshToken === other.session.refreshToken)
  assert.deepEqual([reading.value, alive(other), alive(w)], [200, SIGNED_IN, SIGNED_IN])
})

/** 바꾼 창이 보낸 알림을 받아 두었다가 늦게 다시 보낸다. */
async function lateNotice(w, before) {
  const channel = new BroadcastChannel('timeflow.auth.v1')
  try {
    const got = new Promise((done) => { channel.onmessage = ({ data }) => { if (data.type === 'tokens') done(data) } })
    await change(w)
    const notice = await got
    channel.onmessage = null
    await before()
    channel.postMessage(notice); await flush(); await new Promise((done) => setTimeout(done, 20))
  } finally { channel.close() }
}
test('다른 계정으로 로그인한 탭은 비밀번호 변경의 새 토큰을 받지 않는다. 막 계정을 바꾼 뒤 알림이 늦게 와도 같다', async () => {
  const always = await signedIn('u2'), switched = await signedIn(), w = await signedIn()
  let kept
  await lateNotice(w, async () => { await switched.login('u3', 'fake-other-3'); kept = [always, switched].map((each) => ({ ...each.session })) })
  assert.deepEqual([always, switched].map((each) => ({ ...each.session })), kept)
  assert.deepEqual([always, switched].map((each) => [each.session.userId, each.sessionNotice.ended]), [['u2', false], ['u3', false]])
  assert.deepEqual([await read(always), await read(switched)], [200, 200])
})

test('로그아웃한 탭은 비밀번호 변경의 새 토큰을 받지 않는다. 막 로그아웃한 뒤 알림이 늦게 와도 같다', async () => {
  const never = await open(), left = await signedIn(), w = await signedIn()
  await lateNotice(w, () => left.logout())
  assert.deepEqual([{ ...never.session }, { ...left.session }], [{}, {}])
})

test('변경의 답을 기다리는 동안 다른 요청이 401을 받고 갱신도 거절돼도 로그인이 끝나지 않고, 새 토큰으로 다시 보낸다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const w = await signedIn(), gate = hold(CHANGE), changing = change(w)
  await until(() => calls(CHANGE).length)
  const other = follow(read(w))
  await refreshSent(t)
  // 다른 창에 묻고 기다리는 1초를 훌쩍 넘긴다
  t.mock.timers.tick(20000); await flush()
  assert.deepEqual([w.session.userId, w.sessionNotice.ended, other.state], ['u1', false, 'pending'])
  gate.release()
  assert.deepEqual(await changing, { status: 'changed' })
  await flush()
  assert.deepEqual([other.state, other.value, alive(w)], ['done', 200, SIGNED_IN])
  assert.deepEqual(calls(READ, REFRESH), [READ, REFRESH, READ])
  assert.equal(sent.at(-1).access, w.session.accessToken)
})

const ends = {
  '거절됐으면': [(gate) => gate.release(() => reply(400, null, '비밀번호가 맞지 않아요.')), false],
  '연결이 끊겼으면': [(gate) => gate.release(dropped), true],
  '60초 동안 답이 없으면': [(gate, tick) => tick(60000), true],
}
for (const [name, [end, unknown]] of Object.entries(ends)) test(`변경이 ${name} 그동안 거절된 갱신을 그대로 따라 로그인을 끝낸다`, async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const w = await signedIn(), gate = hold(CHANGE), changing = follow(change(w))
  await until(() => calls(CHANGE).length)
  const other = follow(read(w))
  await refreshSent(t)
  assert.equal(w.session.userId, 'u1')
  end(gate, (ms) => t.mock.timers.tick(ms)); await flush()
  assert.notEqual(changing.state, 'pending')
  // 다른 창에 묻고 1초 기다린다
  t.mock.timers.tick(1000); await flush()
  assert.deepEqual([w.session.userId, w.sessionNotice.ended, w.sessionNotice.changeUnknown, stored()], [undefined, true, unknown, {}])
  assert.notEqual(other.state, 'pending')
  // 그 뒤에 온 성공 답은 계정 없는 토큰을 남기지 않는다
  gate.release(); await flush()
  assert.deepEqual([{ ...w.session }, stored()], [{}, {}])
  // 다시 로그인하면 안내를 끈다
  await w.login('u1', password)
  assert.equal(w.sessionNotice.changeUnknown, false)
})

for (const first of ['갱신', '변경']) test(`겹친 갱신이 200을 받아도 변경이 준 토큰이 이긴다: ${first}의 답이 먼저`, async () => {
  const w = await signedIn(), gate = hold(CHANGE, { locked: true }), refreshed = hold(REFRESH)
  const changing = change(w)
  await until(() => calls(CHANGE).length)
  live.delete(w.session.accessToken)
  const other = follow(read(w))
  await until(() => calls(REFRESH).length); await flush()
  gate.unlock(); await flush()
  assert.equal(live.size, 2, '서버는 갱신이 준 토큰까지 끊고 새 한 쌍만 남겼다')
  for (const answer of first === '갱신' ? [refreshed, gate] : [gate, refreshed]) { answer.release(); await flush() }
  assert.deepEqual(await changing, { status: 'changed' })
  await until(() => other.state === 'done')
  assert.deepEqual([other.value, alive(w), stored().refreshToken], [200, SIGNED_IN, w.session.refreshToken])
})

test('access 토큰이 만료됐으면 한 번 갱신하고 이어서 바꾼다. 다른 요청과 겹쳐도 서로 기다리다 멈추지 않는다', async () => {
  const w = await signedIn()
  live.delete(w.session.accessToken)
  const [changed, other] = await Promise.all([change(w), read(w)])
  assert.deepEqual([changed, other, alive(w)], [{ status: 'changed' }, 200, SIGNED_IN])
  assert.equal(calls(CHANGE).length, 2)
})

test('로그인이 이미 끝나 있으면 바꾸지 않고, 멈추지 않고 이유를 던진다', async () => {
  const w = await signedIn()
  live.clear()
  const [changed, other] = await Promise.allSettled([change(w), read(w)])
  assert.deepEqual([changed.reason?.status, other.value, w.session.userId, w.sessionNotice.ended, password], [401, 401, undefined, true, NOW])
})

test('바꾸기 전의 갱신이 답이 없으면 바뀌지 않은 것이 확실하므로 던지고, 갱신이 늦게 끝나도 바꾸지 않는다', async (t) => {
  const w = await signedIn(), gate = hold(REFRESH)
  live.delete(w.session.accessToken)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const changing = follow(change(w))
  await refreshSent(t)
  t.mock.timers.tick(30000); await flush()
  assert.deepEqual([changing.state, changing.error?.notApplied], ['failed', true])
  gate.release(); await flush()
  assert.deepEqual([calls(CHANGE).length, password, alive(w)[1]], [1, NOW, true])
})

for (const seconds of [31, 59]) test(`${seconds}초에 온 성공도 받아 로그인을 잇는다`, async (t) => {
  const w = await signedIn(), gate = hold(CHANGE), old = tokens(w)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const changing = follow(change(w))
  await until(() => calls(CHANGE).length); await flush()
  t.mock.timers.tick(seconds * 1000); await flush()
  assert.deepEqual([changing.state, tokens(w), sent[0].signal.aborted], ['pending', old, false])
  gate.release(); await flush()
  assert.deepEqual([changing.value, alive(w), await read(w)], [{ status: 'changed' }, SIGNED_IN, 200])
})

test('60초가 지나면 요청을 끊고 unknown이다. 로그인은 그대로다', async (t) => {
  const w = await signedIn()
  hold(CHANGE)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const changing = follow(change(w))
  await until(() => calls(CHANGE).length); await flush()
  t.mock.timers.tick(60000); await flush()
  assert.deepEqual([sent[0].signal.aborted, changing.value, w.session.userId], [true, { status: 'unknown' }, 'u1'])
})

const unclear = {
  '연결 끊김': dropped,
  '서버 오류(500)': () => reply(500),
  '중간 서버의 시간 초과(504)': () => new Response('<html>', { status: 504 }),
  '읽을 수 없는 200': () => new Response('<html>'),
  '토큰이 없는 200': () => reply(200),
}
for (const [name, answer] of Object.entries(unclear)) test(`${name}이면 unknown이고 지금 토큰을 그대로 둔다`, async () => {
  const w = await signedIn(), old = tokens(w)
  hold(CHANGE).release(answer)
  assert.deepEqual(await change(w), { status: 'unknown' })
  assert.deepEqual([w.session.userId, tokens(w), stored().refreshToken], ['u1', old, old[1]])
})

test('서버가 거절하면 그 이유와 상태를 던지고 로그인은 그대로다', async () => {
  const w = await signedIn(), old = tokens(w)
  const refused = () => change(w, { currentPassword: 'fake-wrong-9' })
  await assert.rejects(refused(), { status: 400, message: '비밀번호가 맞지 않아요.' })
  hold(CHANGE).release(() => reply(403, null, '잠시 막았어요.'))
  await assert.rejects(refused(), { status: 403, message: '잠시 막았어요.' })
  hold(CHANGE).release(() => new Response('<html>', { status: 403 }))
  await assert.rejects(refused(), (error) => error.status === 403 && /서버 응답을 확인하지 못했습니다/.test(error.message))
  assert.deepEqual([tokens(w), await read(w), calls(REFRESH)], [old, 200, []])
})

test('2단계 인증을 쓰면 코드를 함께 보낸다. 서버가 코드를 확인할 수 없다고 한 503은 바꾸지 않은 것이 확실하다', async () => {
  const NO_KEY = '인증 앱 코드를 확인할 수 없는 상태예요. 복구 코드로 들어와 인증 앱을 다시 등록해 주세요.'
  const w = await signedIn(), other = await signedIn('u2')
  hold(CHANGE).release(() => reply(503, null, NO_KEY))
  await assert.rejects(change(w, { code: '123456' }), { status: 503, message: NO_KEY })
  hold(CHANGE).release(() => reply(503, null, '잠시 후 다시 시도해 주세요.'))
  password = NOW
  assert.deepEqual(await change(other, { recoveryCode: 'abcdefghjkmn' }), { status: 'unknown' })
  assert.deepEqual(sent.map((each) => each.given), [{ currentPassword: NOW, newPassword: NEXT, code: '123456' }, { currentPassword: NOW, newPassword: NEXT, recoveryCode: 'abcdefghjkmn' }])
})

const leave = {
  '로그아웃했으면': (w) => w.logout(),
  '다른 계정으로 로그인했으면': (w) => w.login('u2', password),
  '로그아웃하고 같은 계정으로 다시 로그인했으면': async (w) => { await w.logout(); await w.login('u1', password) },
  '같은 계정으로 바로 다시 로그인했으면': (w) => w.login('u1', password),
}
for (const [name, act] of Object.entries(leave)) for (const late of [false, true]) test(`답이 오기 전에 ${name} 새 토큰을 버리고 서버에서 끊는다${late ? '(59초에 온 답)' : ''}`, async (t) => {
  const w = await signedIn(), gate = hold(CHANGE)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const changing = follow(change(w))
  await until(() => calls(CHANGE).length); await flush()
  await act(w)
  const kept = { ...w.session }, saved = tab.get(KEY)
  if (late) { t.mock.timers.tick(59000); await flush() }
  const before = calls('POST /api/auth/logout').length
  gate.release(); await flush()
  assert.deepEqual([changing.value, { ...w.session }, tab.get(KEY)], [{ status: 'changed' }, kept, saved])
  const dropping = sent.filter(({ call }) => call === 'POST /api/auth/logout').slice(before)
  assert.equal(dropping.length, 1)
  assert.match(dropping[0].given.refreshToken, /^u1-refresh-/)
  assert.ok(!Object.values(kept).includes(dropping[0].given.refreshToken))
  assert.equal(dropping[0].access, undefined)
})

// ── 다른 창에서 바꾸는 중(DEC-348) ──
/** 바꾸는 창과, 그 시작을 들은 뒤 갱신을 거절당한 다른 창. */
async function peers(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const w = await signedIn(), other = await open(w), gate = hold(CHANGE), changing = follow(change(w))
  await until(() => calls(CHANGE).length); await flush()
  const reading = follow(read(other)), kept = []
  watch(() => other.sessionNotice.ended, () => kept.push('ended'), { flush: 'sync' })
  await refreshSent(t)
  return { w, other, gate, changing, reading, kept }
}
for (const seconds of [2, 59]) test(`다른 창은 바꾸는 창의 답이 ${seconds}초 늦어도 로그인을 끝내지 않고 새 토큰을 받는다`, async (t) => {
  const { w, other, gate, kept } = await peers(t)
  t.mock.timers.tick(seconds * 1000); await flush()
  assert.deepEqual([other.session.userId, kept], ['u1', []])
  gate.release()
  await until(() => other.session.refreshToken === w.session.refreshToken && live.has(other.session.refreshToken))
  await flush()
  assert.deepEqual([alive(other), alive(w)], [SIGNED_IN, SIGNED_IN])
})

for (const [name, answer, unknown] of [['거절', () => reply(400, null, '비밀번호가 맞지 않아요.'), false], ['연결 끊김', dropped, true]]) test(`바꾸는 창이 ${name}으로 끝나면 기다리던 창은 바로 정하고, 결과를 모를 때만 알린다`, async (t) => {
  const { other, gate, kept } = await peers(t)
  t.mock.timers.tick(2000); await flush()
  assert.deepEqual(kept, [])
  gate.release(answer); await flush()
  await new Promise((done) => { let n = 0; (function turn() { n++ < 200 ? setImmediate(turn) : done() })() })
  t.mock.timers.tick(1000); await flush()
  assert.deepEqual([other.session.userId, other.sessionNotice.ended, other.sessionNotice.changeUnknown], [undefined, true, unknown])
})

test('끝을 알리지 않고 사라진 창은 60초까지만 기다린다', async (t) => {
  const other = await signedIn(), channel = new BroadcastChannel('timeflow.auth.v1')
  t.mock.timers.enable({ apis: ['setTimeout'] })
  try {
    channel.postMessage({ type: 'changing', userId: 'u1', id: 'gone', password: true }); await flush()
    live.clear()
    const reading = follow(read(other))
    await refreshSent(t)
    t.mock.timers.tick(59000); await flush()
    assert.deepEqual([other.session.userId, reading.state === 'done'], ['u1', false])
    t.mock.timers.tick(1000); await flush(); t.mock.timers.tick(1000); await flush()
    assert.deepEqual([other.session.userId, other.sessionNotice.changeUnknown], [undefined, true])
  } finally { channel.close() }
})

test('같은 시작 알림이 되풀이돼도 처음 것의 60초만 기다린다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const w = await signedIn(), channel = new BroadcastChannel('timeflow.auth.v1'), began = async () => { channel.postMessage({ type: 'changing', userId: 'u1', id: 'same', password: true }); await flush() }
  try {
    await began()
    live.clear()
    const reading = follow(read(w))
    await refreshSent(t)
    await began()
    for (const ms of [60000, 1000]) { t.mock.timers.tick(ms); await flush() }
    assert.notEqual(reading.state, 'pending')
    assert.deepEqual([w.session.userId, w.sessionNotice.ended], [undefined, true])
  } finally { channel.close() }
})

test('다른 계정으로 바꾼 창은 앞 계정의 변경을 기다리지 않는다', async () => {
  const w = await signedIn(), gate = hold(CHANGE), changing = change(w)
  await until(() => calls(CHANGE).length); await flush()
  await w.login('u2', password)
  live.delete(w.session.accessToken)
  assert.equal(await read(w), 200)
  live.clear()
  assert.equal(await read(w), 401)
  assert.deepEqual([w.session.userId, w.sessionNotice.ended, w.sessionNotice.changeUnknown], [undefined, true, false])
  gate.release(); await changing
})

test('결과를 모른 뒤에도 갱신이 되면, 나중에 로그인이 끝날 때 그 안내를 보이지 않는다', async () => {
  const w = await signedIn()
  hold(CHANGE).release(dropped)
  const before = new Set(live) // 서버에는 반영되지 않았다
  await change(w)
  live = before
  live.delete(w.session.accessToken)
  assert.equal(await read(w), 200)
  live.clear()
  await read(w)
  assert.deepEqual([w.sessionNotice.ended, w.sessionNotice.changeUnknown], [true, false])
})

/** 계정 버전이 든 토큰. 서버의 토큰처럼 가운데 칸이 base64url JSON이다. */
const versioned = (av, name) => ({ accessToken: `u1-${name}.${Buffer.from(JSON.stringify({ av, email: '홍길동@example.test' })).toString('base64url')}.s`, refreshToken: `u1-refresh-${name}` })
test('더 옛 계정 버전의 토큰은 다른 창의 알림이든 늦게 온 답이든 저장하지 않는다', async () => {
  const w = await signedIn(), gate = hold(CHANGE), changing = change(w), channel = new BroadcastChannel('timeflow.auth.v1'), heard = []
  channel.onmessage = ({ data }) => heard.push(data.type)
  const say = async (pair) => { channel.postMessage({ type: 'tokens', userId: 'u1', from: 'x', all: true, ...pair }); await flush(); await new Promise((done) => setTimeout(done, 20)) }
  try {
    await until(() => calls(CHANGE).length); await flush()
    await say(versioned(3, 'new'))
    assert.equal(w.session.refreshToken, 'u1-refresh-new')
    await say(versioned(2, 'old'))
    assert.equal(w.session.refreshToken, 'u1-refresh-new')
    gate.release(() => reply(200, versioned(2, 'late')))
    assert.deepEqual(await changing, { status: 'changed' })
    await flush()
    assert.deepEqual([w.session.refreshToken, sent.at(-1).call, sent.at(-1).given], ['u1-refresh-new', 'POST /api/auth/logout', { refreshToken: 'u1-refresh-late' }])
    assert.ok(!heard.includes('tokens'))
    await say(versioned(4, 'newer'))
    assert.equal(w.session.refreshToken, 'u1-refresh-newer')
  } finally { channel.close() }
})

// ── 화면이 보이는 상태(passwordChange). 화면을 떠났다 돌아와도 남게 모듈에 있다 ──
const seen = (w) => [w.passwordChange.busy, w.passwordChange.result]
const WRONG = { status: 'refused', code: 400, message: '비밀번호가 맞지 않아요.' }

test('기다리는 동안 busy이고, 답이 오면 결과가 남으며, 다시 보내면 앞의 결과를 지운다', async () => {
  const w = await signedIn()
  assert.deepEqual(seen(w), [false, null])
  await change(w, { currentPassword: 'fake-wrong-9' }).catch(() => {}); await flush()
  assert.deepEqual(seen(w), [false, WRONG])
  const gate = hold(CHANGE), changing = change(w)
  assert.deepEqual(seen(w), [true, null])
  gate.release(); await changing; await flush()
  assert.deepEqual(seen(w), [false, { status: 'changed' }])
})

test('30초가 지나도 답이 올 때까지 busy이고 결과를 비워 둔다. 5xx나 60초에 끊긴 것은 unknown이다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const late = [
    [undefined, { status: 'changed' }],
    [() => reply(400, null, '비밀번호가 맞지 않아요.'), WRONG],
    [() => reply(403, null, '잠겼어요.'), { status: 'refused', code: 403, message: '잠겼어요.' }],
    [() => reply(500), { status: 'unknown' }],
    [dropped, { status: 'unknown' }],
    ['끊김', { status: 'unknown' }],
  ]
  for (const [answer, result] of late) {
    const w = await signedIn(), gate = hold(CHANGE)
    change(w, { currentPassword: password }).catch(() => {}) // 거절은 상태로 본다
    await until(() => calls(CHANGE).length); await flush()
    t.mock.timers.tick(30000); await flush()
    assert.deepEqual(seen(w), [true, null])
    if (answer !== '끊김') gate.release(answer)
    else { t.mock.timers.tick(29999); await flush(); assert.equal(w.passwordChange.busy, true); t.mock.timers.tick(1) }
    await flush()
    assert.deepEqual(seen(w), [false, result])
  }
})

for (const [name, act] of Object.entries(leave).slice(0, 3)) test(`답이 오기 전에 ${name} 상태를 바로 비우고, 늦게 온 답도 넣지 않는다`, async () => {
  const w = await signedIn(), gate = hold(CHANGE), changing = change(w)
  await until(() => calls(CHANGE).length); await flush()
  await act(w)
  assert.deepEqual(seen(w), [false, null])
  gate.release(); await changing; await flush()
  assert.deepEqual(seen(w), [false, null])
})

test('앞 계정의 늦은 답이 다음 계정이 보낸 변경의 busy를 풀지 않는다', async () => {
  const w = await signedIn(), first = hold(CHANGE), changing = change(w)
  await until(() => calls(CHANGE).length); await flush()
  await w.login('u2', password)
  const second = hold(CHANGE), next = change(w, { currentPassword: password })
  await until(() => calls(CHANGE).length === 2); await flush()
  first.release(); await changing; await flush()
  assert.deepEqual(seen(w), [true, null])
  second.release(); await next; await flush()
  assert.deepEqual(seen(w), [false, { status: 'changed' }])
})

test('토큰과 비밀번호를 콘솔·오류·저장소에 남기지 않는다', async (t) => {
  const printed = []
  for (const name of ['log', 'info', 'warn', 'error', 'debug']) t.mock.method(console, name, (...given) => { printed.push(...given.map(String)) })
  const w = await signedIn()
  await change(w, { currentPassword: 'fake-wrong-9' }).catch((error) => printed.push(error.stack, JSON.stringify(error)))
  await change(w)
  const used = tokens(w)
  hold(CHANGE).release(dropped)
  await change(w, { currentPassword: NEXT, newPassword: NOW })
  const secrets = [NOW, NEXT, 'fake-wrong-9'], all = [...secrets, ...sent.map((each) => each.access), ...used]
  assert.ok(all.every((secret) => !printed.join('\n').includes(secret)))
  assert.ok(secrets.every((secret) => ![...tab.values(), JSON.stringify(w.passwordChange)].join('\n').includes(secret)))
})
