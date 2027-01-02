// 관리자 2단계 인증: 확인 전에는 로그인도 저장도 하지 않는지, 다시 확인·앱 바꾸기가 준 토큰을 창끼리 나누는지, 화면이 쓰던 내용과 복구 코드를 잃지 않는지 검사한다.
import test, { after, afterEach, before, beforeEach, describe } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { compile, h, onScopeDispose, watch } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { drawn, load, startSsr, stopSsr } from './helpers/ssr.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'

const KEY = 'timeflow.session.v1', PASSWORD = 'fake-password-1', CODE = '123456', CHALLENGE = 'fake-challenge-1'
const CODES = Array.from({ length: 10 }, (_, n) => `FAKERECOVERYCOD${n}`)
const VERIFY = 'POST /api/admin/2fa/verify', CONFIRM = 'POST /api/admin/2fa/confirm', REFRESH = 'POST /api/auth/refresh', READ = 'GET /api/tasks'
const ME = 'admin1', SETUP = 'POST /api/admin/2fa/setup', RENEW = 'POST /api/admin/2fa/recovery-codes', STATUS = 'GET /api/admin/2fa', STATS = 'GET /api/admin/stats', ROLES = 'PUT /api/admin/users/u2/roles'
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
const row = (id, over) => ({ id, name: `이름-${id}`, email: `${id}@example.test`, role: 'ADMIN', roles: ['ADMIN_OPS'], status: 'ACTIVE', createdAt: '2026-12-01T00:00:00', twoFactor: true, ...over })
const PEOPLE = [row(ME, { roles: ['SUPER_ADMIN'] }), row('u2', { twoFactor: false }), row('u3', { role: 'USER', roles: [], twoFactor: undefined })]
const handle = {
  'POST /api/auth/login': ({ email }) => (email.startsWith('admin') ? reply(200, { twoFactor: 'code', challenge: CHALLENGE }) : reply(200, { ...person(email), ...issue(email, ++count) })),
  'POST /api/auth/logout': ({ refreshToken }) => { const row = live.get(refreshToken); end((each) => each.family === row?.family); return reply(200) },
  [REFRESH]: ({ refreshToken }) => { const row = live.get(refreshToken); live.delete(refreshToken); return row ? reply(200, issue(row.user, row.family)) : reply(401) },
  'POST /api/auth/2fa/setup': () => reply(200, { key: 'FAKESETUPKEY', otpauthUri: 'otpauth://totp/fake' }),
  'POST /api/auth/2fa/confirm': () => reply(200, { ...person('admin1'), ...issue('admin1', ++count), recoveryCodes: CODES }),
  'POST /api/auth/2fa/verify': () => reply(200, { ...person('admin1'), ...issue('admin1', ++count), failedBefore: 2, recoveryLeft: 3 }),
  [VERIFY]: (_, row) => { end((each) => each.family === row.family); return reply(200, { ...issue(row.user, row.family), failedBefore: 0, recoveryLeft: 9 }) },
  [SETUP]: ({ password }) => (password === PASSWORD ? reply(200, { key: 'NEWAPPKEY234', otpauthUri: 'otpauth://totp/fake-new' }) : reply(400, null, '비밀번호가 맞지 않아요.')),
  [RENEW]: ({ password }) => (password === PASSWORD ? reply(200, { recoveryCodes: CODES }) : reply(400, null, '비밀번호가 맞지 않아요.')),
  [STATUS]: () => reply(200, { enabled: true, locked: false, recoveryLeft: 9 }),
  [STATS]: () => reply(200, { users: 3 }),
  'GET /api/auth/me': () => reply(200, { role: 'ADMIN', roles: ['SUPER_ADMIN'] }),
  'GET /api/admin/users?page=0&size=100': () => reply(200, { items: PEOPLE, total: PEOPLE.length }),
  [ROLES]: () => reply(200, {}),
  'POST /api/admin/users/u2/2fa-reset': () => reply(200, {}),
  [CONFIRM]: (_, row) => { end((each) => each.user === row.user); return reply(200, { ...issue(row.user, ++count), recoveryCodes: CODES }) },
}
const server = async (url, { method = 'GET', body, headers, signal } = {}) => {
  const call = `${method} ${url}`, given = body ? JSON.parse(body) : {}, access = headers?.Authorization?.slice(7), gate = gates[call]?.shift(), row = live.get(access)
  sent.push({ call, given, access })
  if (!url.startsWith('/api/auth/') && !row) return reply(401, null, '로그인이 필요합니다.')
  if (gate?.instead) return gate.instead()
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
/** 다음 그 요청을 서버가 처리하지 않고 거절한다. */
const refuse = (call, status, message) => (gates[call] ??= []).push({ instead: () => reply(status, null, message) })
const calls = (...only) => sent.map((each) => each.call).filter((call) => !only.length || only.includes(call))
const flush = async () => { for (let n = 0; n < 30; n++) await new Promise(setImmediate) }
async function until(ready) { const stop = Date.now() + 5000; while (!ready() && Date.now() < stop) await new Promise(setImmediate); assert.ok(ready(), '기다리던 일이 일어나지 않았다') }
/** 서버가 갱신을 받을 때까지 기다린다. 갱신은 다른 창에 묻고 200ms 뒤에 보낸다. */
async function refreshSent(t) { await flush(); t.mock.timers.tick(200); await until(() => calls(REFRESH).length); await flush() }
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
  refuse('POST /api/auth/2fa/verify', 403, '잠시 막았어요.')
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
  const r3 = admin.session.refreshToken, told = parked.filter(({ data }) => data.type === 'tokens'), held = first === '주 창' ? told : told.toReversed()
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
  await refreshSent(t)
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
  await refreshSent(t)
  t.mock.timers.tick(900); await flush()
  assert.deepEqual([reading.state, main.session.userId], ['pending', 'admin1'])
  gate.release()
  assert.deepEqual((await changing).data.recoveryCodes, CODES)
  await until(() => live.has(main.session.refreshToken))
  await flush(); t.mock.timers.tick(200)
  await until(() => reading.state !== 'pending' && main.session.refreshToken === admin.session.refreshToken)
  assert.deepEqual([reading.value, alive(main), alive(admin)], [200, SIGNED_IN, SIGNED_IN])
})

test('a late app change keeps the main window signed in', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const [main, admin] = await pair(), gate = hold(CONFIRM), changing = changeApp(admin)
  await until(() => calls(CONFIRM).length); await flush()
  const reading = follow(read(main))
  await refreshSent(t)
  t.mock.timers.tick(59000); await flush()
  // 다른 요청을 부른 쪽은 30초까지만 기다리지만 로그인은 끝나지 않는다
  assert.deepEqual([reading.error?.status, main.session.userId], [504, 'admin1'])
  gate.release()
  assert.deepEqual((await changing).data, { recoveryCodes: CODES })
  await until(() => main.session.refreshToken === admin.session.refreshToken)
  assert.deepEqual([alive(admin), alive(main)], [SIGNED_IN, SIGNED_IN])
})

test('답을 기다리다 로그인이 끝나도 토큰만 버리고 복구 코드는 준다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const [, admin] = await pair(), gate = hold(CONFIRM), changing = follow(changeApp(admin))
  await until(() => calls(CONFIRM).length); await flush()
  t.mock.timers.tick(59000); await flush()
  assert.equal(changing.state, 'pending')
  await admin.logout()
  gate.release(); await flush()
  assert.deepEqual(changing.value, { status: 200, data: { recoveryCodes: CODES } })
  assert.deepEqual({ ...admin.session }, {})
})

// ── 화면: 진짜 template을 흉내 낸 DOM에 그리고, 입력하고 누른다 ──
const none = { render: () => null }
/** 안쪽 컴포넌트도 진짜 template으로 그린다(conflict-save-delete.test.mjs의 whole과 같다). */
async function whole(file, components = {}) {
  const sfc = (await load(file)).default, source = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
  const setup = (own, context) => { const { __isScriptSetup, ...state } = Object.getOwnPropertyDescriptors(sfc.setup(own, context)); return Object.defineProperties({}, state) }
  return { ...sfc, ssrRender: undefined, setup, render: compile(source.slice(source.indexOf('<template>') + 10, source.lastIndexOf('</template>'))), components }
}
/** 진짜 창(useOverlayFocus)처럼 닫힐 때 열 때의 포커스를 돌려준다. 그사이 화면에서 사라졌거나 막힌 요소는 포커스를 받지 못한다. */
function returnFocus() {
  const opener = document.activeElement
  onScopeDispose(() => { let top = opener; while (top?.up) top = top.up; if (top?.tag === 'root' && !opener.disabled) opener.focus() })
}
const TbModal = { props: ['title', 'size', 'dirty'], emits: ['close'], setup: (props, { slots, emit }) => (returnFocus(), () => h('dialog', { title: props.title, onClose: () => emit('close') }, [h('h2', props.title), slots.default?.(), slots.footer?.()])) }
const inside = (el) => [el, ...el.kids.flatMap(inside)]
const textOf = (el) => inside(el).map((each) => each.text).join('')
const button = (view, label) => view.find('button').find((el) => textOf(el).includes(label))
async function press(view, label) {
  const el = button(view, label)
  assert.ok(el, `단추가 없다: ${label}`)
  const event = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true } }
  el.on.click?.(event)
  if (el.type === 'submit' && !event.defaultPrevented) { let form = el; while (form.tag !== 'form') form = form.up; form.on.submit(event) }
  await flush()
}
async function type(el, value) { el.value = value; el.on.input({ target: el }); await flush() }
async function check(view) { const el = view.inputs().find((each) => each.type === 'checkbox'); el.checked = true; el.on.change({ target: el }); await flush() }
const pathOf = (view) => view.router.currentRoute.value.path
const dialog = (view, title) => view.find('dialog').find((el) => el.title === title)
const within = (el) => ({ find: (tag) => inside(el).filter((each) => each.tag === tag) })
const grouped = (code) => code.match(/.{1,4}/g).join(' ')
const VERIFY_TITLE = '코드를 한 번 더 확인해 주세요', DONE = '확인했어요. 하던 일을 다시 눌러 주세요.', UNKNOWN = '앱을 바꿨는지 확인하지 못했어요. 새 앱이 이미 등록됐을 수 있으니 새 앱의 코드로 다시 로그인한 뒤 복구 코드를 새로 받아 두세요. 로그인되지 않으면 예전 앱의 코드를 써 주세요.'

describe('화면', () => {
  let S, A, R, confirmState, parts, views
  before(async () => {
    await startSsr()
    S = await load('features/auth/session.js'); A = await load('features/admin/admin.js'); confirmState = (await load('design-system/components/tbConfirm.js')).confirmState
    const base = { AppIcon: none, BrandMark: none, TbIconButton: none, RouterLink: none, ListFilterBar: none, TbModal }
    for (const name of ['TbButton', 'TbField', 'TbBanner', 'TbStateView']) base[name] = await whole(`design-system/components/${name}.vue`, { ...base })
    for (const file of ['auth/TwoFactorField', 'auth/TwoFactorCode', 'auth/TwoFactorQr', 'auth/TwoFactorSetup', 'admin/MyTwoFactor']) base[file.split('/')[1]] = await whole(`features/${file}.vue`, { ...base })
    base.OperatorContact = await whole('components/OperatorContact.vue')
    parts = base
    await load('views/auth/LoginView.vue'); await load('views/admin/AdminUsersView.vue'); await load('AdminApp.vue')
    // 가짜 window를 두기 전에 불러온다. 뒤에 부르면 브라우저 기록을 만들려 한다
    R = (await load('admin/router.js')).router
  })
  after(stopSsr)
  beforeEach(() => {
    views = []
    const body = {}
    Object.assign(globalThis, { document: { body, activeElement: body, documentElement: {}, title: '', getElementById: () => null, querySelectorAll: () => [], querySelector: () => null }, Document: class {}, ShadowRoot: class {}, window: {} })
  })
  afterEach(() => {
    for (const view of views) view.app.unmount()
    S.clearSession(); S.sessionNotice.ended = false
    A.finishCodes(() => {}); A.adminVerify.open = false
    delete globalThis.window; delete globalThis.document
  })
  async function draw(file, props = {}, over = {}, own) {
    const router = own ?? createRouter({ history: createMemoryHistory(), routes: [{ path: '/admin', name: '사용자 관리', component: none, meta: { admin: true, title: '사용자 관리' } }, { path: '/:p(.*)*', component: none }] })
    if (!own) await router.push(file === 'AdminApp.vue' ? '/admin' : '/auth/login')
    const view = Object.assign(await drawn(file, props, { ...parts, ...over }, [router]), { router })
    views.push(view); await flush()
    return view
  }
  const signIn = async () => { await (await S.checkTwoFactor('verify', { challenge: CHALLENGE, code: CODE })).finish(); sent = []; writes = [] }
  /** 관리자 셸. mounts는 화면(router-view)이 새로 그려진 횟수다. */
  async function shell() {
    const seen = { mounts: 0 }
    await signIn()
    const view = await draw('AdminApp.vue', {}, { RouterView: { setup() { seen.mounts++; return () => h('article', '화면') } } })
    return Object.assign(view, { seen })
  }
  /** 서버가 로그인을 끝낸다. 다른 창에 묻는 1초가 지나야 알린다. */
  async function serverEnds() { live.clear(); await assert.rejects(A.adminRequest('/api/admin/stats'), { status: 401 }); await flush(); assert.equal(S.sessionNotice.ended, true) }
  /** 앱 바꾸기의 마지막 단추를 누른 때까지. */
  async function changing(view, gate) {
    await press(view, '2단계 인증'); await press(view, '인증 앱 바꾸기')
    await type(view.inputs()[0], PASSWORD); await press(view, '계속')
    await type(view.inputs()[0], CODE); await press(view, '등록하기')
    if (gate) assert.equal(calls(CONFIRM).length, 1)
  }

  test('코드 칸: 이름표·숫자 키보드·한 번 쓰는 코드·이어진 오류, 붙여 넣은 공백은 지우고 저절로 보내지 않는다', async () => {
    const got = [], view = await draw('features/auth/TwoFactorCode.vue', { onSubmit: (body) => got.push(body), error: '코드가 맞지 않아요.' })
    const field = () => view.inputs()[0], label = () => view.find('label')[0]
    assert.deepEqual([label().for, textOf(label()), field().inputmode, field().autocomplete], [field().id, '인증 앱 코드를 입력해 주세요', 'numeric', 'one-time-code'])
    const described = field()['aria-describedby'].split(' ').map((id) => textOf(view.find('p').find((el) => el.id === id)))
    assert.deepEqual([described, field()['aria-invalid']], [['등록한 인증 앱에 보이는 6자리 숫자예요.', '코드가 맞지 않아요.'], 'true'])
    assert.equal(document.activeElement, field(), '오류가 나면 포커스는 코드 칸에 있다')
    await type(field(), '123 456')
    assert.deepEqual(got, [])
    await press(view, '확인')
    assert.deepEqual(got, [{ code: '123456' }])
    // 복구 코드로 바꾸면 글자 키보드이고, 앞의 오류와 쓴 값이 남지 않는다
    await press(view, '복구 코드 쓰기')
    assert.deepEqual([textOf(label()), field().inputmode, field().autocomplete, field().value, field()['aria-invalid']], ['복구 코드', 'text', 'off', '', undefined])
    await press(view, '확인')
    assert.deepEqual([got.length, field()['aria-invalid']], [1, 'true'], '빈 칸은 보내지 않는다')
    await type(field(), ' abcd efgh '); await press(view, '확인')
    assert.deepEqual(got.at(-1), { recoveryCode: 'abcdefgh' })
  })

  test('등록 화면: 키는 4자씩 보이고 붙은 채로 복사하며, 복구 코드는 저장했다고 표시해야 마친다', async (t) => {
    const copied = [], got = []
    Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: async (text) => { copied.push(text) } } }, configurable: true, writable: true })
    t.after(() => { delete globalThis.navigator })
    const on = { onConfirm: (code) => got.push(code), onDone: () => got.push('마침'), onSaved: (saved) => got.push(saved) }
    const first = await draw('features/auth/TwoFactorSetup.vue', { setup: { key: 'ABCDEFGHIJ', otpauthUri: 'otpauth://totp/fake' }, recoveryCodes: [], doneLabel: '로그인 마치기', ...on })
    assert.match(first.text(), /ABCD EFGH IJ/)
    assert.equal(first.find('a')[0].href, 'otpauth://totp/fake')
    assert.equal(first.find('canvas')[0]['aria-label'], '인증 앱에 등록할 QR 코드')
    await press(first, '키 복사')
    assert.deepEqual([copied, first.text().includes('복사했어요')], [['ABCDEFGHIJ'], true])
    await type(first.inputs()[0], '123 456'); await press(first, '등록하기')
    assert.deepEqual([got, textOf(first.find('label')[0]), first.inputs()[0].inputmode, first.inputs()[0].autocomplete], [['123456'], '인증 앱에 보이는 6자리 코드', 'numeric', 'one-time-code'])
    const last = await draw('features/auth/TwoFactorSetup.vue', { recoveryCodes: CODES, doneLabel: '로그인 마치기', ...on })
    for (const code of CODES) assert.ok(last.text().includes(grouped(code)))
    await press(last, '복구 코드 복사')
    assert.deepEqual([copied.at(-1), last.text().includes('복사했어요')], [CODES.join('\n'), true])
    navigator.clipboard.writeText = async () => { throw new Error('막힘') }
    await press(last, '복구 코드 복사')
    assert.match(last.text(), /복사하지 못했어요. 글을 직접 골라 복사해 주세요./)
    await press(last, '로그인 마치기')
    assert.deepEqual(got, ['123456'])
    await check(last); await press(last, '로그인 마치기')
    assert.deepEqual(got, ['123456', true, '마침'])
  })

  const { 'POST /api/auth/login': LOGIN } = handle
  async function passwordStep(twoFactor) {
    handle['POST /api/auth/login'] = () => reply(200, { twoFactor, challenge: CHALLENGE })
    const view = await draw('views/auth/LoginView.vue')
    await type(view.inputs()[0], 'admin1@example.test'); await type(view.inputs()[1], PASSWORD); await press(view, '로그인')
    handle['POST /api/auth/login'] = LOGIN
    return view
  }
  const nothingKept = () => assert.deepEqual([{ ...S.session }, writes], [{}, []])

  test('등록은 복구 코드를 저장했다고 표시하고 [로그인 마치기]를 눌러야 끝난다', async () => {
    const view = await passwordStep('setup')
    assert.match(view.text(), /관리자 계정은 인증 앱을 등록해야 로그인할 수 있어요/)
    await press(view, '계속'); await type(view.inputs()[0], CODE); await press(view, '등록하기')
    assert.ok(view.text().includes(grouped(CODES[9])))
    nothingKept()
    await check(view); await press(view, '로그인 마치기')
    assert.deepEqual([S.session.userId, view.router.currentRoute.value.path], [ME, '/'])
    assert.ok(writes.length && ![CHALLENGE, 'FAKESETUPKEY', ...CODES].some((secret) => writes.join('\n').includes(secret)))
  })

  test('lost registration answer moves to the code step', async () => {
    const view = await passwordStep('setup'), CONFIRMED = 'POST /api/auth/2fa/confirm'
    await press(view, '계속'); await type(view.inputs()[0], CODE)
    hold(CONFIRMED).release(() => { throw new TypeError('Failed to fetch') })
    await press(view, '등록하기')
    assert.match(view.text(), /코드를 확인하지 못했어요. 연결을 확인하고 다시 시도해 주세요./)
    refuse(CONFIRMED, 409, '이미 인증 앱을 등록했어요. 앱에 보이는 코드로 로그인해 주세요.')
    await press(view, '등록하기')
    assert.match(view.text(), /인증 앱은 등록됐어요. 앱의 새 코드로 로그인한 뒤, 관리자 화면에서 복구 코드를 새로 받아 두세요./)
    assert.equal(view.inputs()[0].value, '', '이미 쓴 코드를 다시 보내지 않게 비운다')
    nothingKept()
    await type(view.inputs()[0], '654321'); await press(view, '확인')
    assert.deepEqual([sent.findLast((each) => each.call === 'POST /api/auth/2fa/verify').given, S.session.userId], [{ challenge: CHALLENGE, code: '654321' }, ME], '같은 확인표로 이어 간다')
  })

  test('등록 확인의 409가 "처음부터 다시"면 등록 첫 단계로 돌아가 다시 시작할 수 있다', async () => {
    const view = await passwordStep('setup')
    await press(view, '계속'); await type(view.inputs()[0], CODE)
    refuse('POST /api/auth/2fa/confirm', 409, '등록을 처음부터 다시 시작해 주세요.')
    await press(view, '등록하기')
    assert.match(view.text(), /등록을 처음부터 다시 시작해 주세요./)
    await press(view, '계속')
    assert.deepEqual([calls('POST /api/auth/2fa/setup').length, Boolean(button(view, '등록하기'))], [2, true])
  })

  test('등록 전이라는 409는 등록 단계로, 등록을 시작할 때의 409는 코드 단계로 옮긴다', async () => {
    const reset = await passwordStep('code')
    refuse('POST /api/auth/2fa/verify', 409, '아직 인증 앱을 등록하지 않았어요. 인증 앱을 먼저 등록해 주세요.')
    await type(reset.inputs()[0], CODE); await press(reset, '확인')
    assert.deepEqual([/아직 인증 앱을 등록하지 않았어요/.test(reset.text()), Boolean(button(reset, '계속'))], [true, true])
    const done = await passwordStep('setup')
    refuse('POST /api/auth/2fa/setup', 409, '이미 인증 앱을 등록했어요. 앱에 보이는 코드로 로그인해 주세요.')
    await press(done, '계속')
    assert.deepEqual([/이미 인증 앱을 등록했어요/.test(done.text()), done.inputs()[0].autocomplete], [true, 'one-time-code'])
  })

  test('코드·등록 단계에서 비밀번호부터 다시 할 수 있다. 보내는 동안, 복구 코드를 보이는 동안, 로그인한 뒤에는 할 수 없다', async () => {
    const AGAIN = '비밀번호 다시 입력', VERIFIED = 'POST /api/auth/2fa/verify'
    for (const [twoFactor, ...reach] of [['code'], ['setup'], ['setup', '계속']]) {
      const view = await passwordStep(twoFactor)
      for (const label of reach) await press(view, label)
      await press(view, AGAIN)
      const [email, password] = view.inputs()
      assert.deepEqual([email.value, password.type, password.value, view.text().includes('2단계 인증'), view.find('p').some((el) => el.role === 'alert')], ['admin1@example.test', 'password', '', false, false])
      nothingKept()
      handle['POST /api/auth/login'] = () => reply(200, { twoFactor: 'code', challenge: 'fake-challenge-2' })
      await type(password, PASSWORD); await press(view, '로그인')
      handle['POST /api/auth/login'] = LOGIN
      const gate = hold(VERIFIED)
      await type(view.inputs()[0], CODE); await press(view, '확인'); await press(view, AGAIN)
      assert.equal(view.inputs()[0].autocomplete, 'one-time-code', '보내는 동안에는 돌아가지 않는다')
      gate.release(); await flush()
      assert.deepEqual([sent.findLast((each) => each.call === VERIFIED).given.challenge, S.session.userId, Boolean(button(view, AGAIN))], ['fake-challenge-2', ME, false])
      S.clearSession(); await flush(); writes = []
    }
    const view = await passwordStep('setup')
    await press(view, '계속'); await type(view.inputs()[0], CODE); await press(view, '등록하기')
    assert.deepEqual([view.text().includes(grouped(CODES[0])), Boolean(button(view, AGAIN))], [true, false])
  })

  test('등록을 시작하지 못했으면 코드 이야기를 하지 않는다', async () => {
    const view = await passwordStep('setup')
    hold('POST /api/auth/2fa/setup').release(() => { throw new TypeError('Failed to fetch') })
    await press(view, '계속')
    assert.deepEqual([view.text().includes('등록을 시작하지 못했어요. 연결을 확인하고 다시 시도해 주세요.'), view.text().includes('코드를 확인하지 못했어요')], [true, false])
    await press(view, '계속')
    assert.ok(button(view, '등록하기'))
  })

  test('an expired challenge returns to the password step', async () => {
    const view = await passwordStep('code'), ENDED = '로그인을 이어갈 수 없어요. 비밀번호부터 다시 입력해 주세요.'
    refuse('POST /api/auth/2fa/verify', 401, ENDED)
    await type(view.inputs()[0], CODE); await press(view, '확인')
    const [email, password] = view.inputs()
    assert.deepEqual([email.value, password.type, password.value, view.text().includes(ENDED)], ['admin1@example.test', 'password', '', true])
    assert.ok(!view.text().includes('비밀번호는 8자 이상이에요.'), '비운 칸을 틀렸다고 하지 않는다')
    nothingKept()
  })

  test('틀린 기록이 있거나 복구 코드가 적으면 알린 뒤에 옮겨 간다. 로그인은 코드가 맞은 즉시다', async () => {
    const view = await passwordStep('code')
    await type(view.inputs()[0], CODE); await press(view, '확인')
    assert.deepEqual([S.session.userId, view.router.currentRoute.value.path], [ME, '/auth/login'])
    assert.match(view.text(), /지난 확인 뒤 틀린 코드가 2번 있었어요[^]*복구 코드가 3개 남았어요/)
    await press(view, '계속')
    assert.equal(view.router.currentRoute.value.path, '/')
  })

  test('코드 단계에서만, 로그인하지 않은 채로 앱과 복구 코드를 모두 잃었을 때의 안내와 운영자 연락처가 보인다', async () => {
    const { operator } = await load('features/legal/operator.mjs'), unset = { ...operator }, LOST = '인증 앱과 복구 코드를 모두 잃었어요'
    try {
      for (const [values, shown] of [[{}, /운영자 이름과 연락처를 아직 정하지 않았어요/], [{ name: '운영자', email: 'operator@example.test', ready: true }, /operator@example\.test/]]) {
        Object.assign(operator, unset, values)
        const view = await passwordStep('code'), details = view.find('details')
        assert.equal(details.length, 1)
        assert.equal(textOf(view.find('summary')[0]), LOST)
        assert.match(textOf(details[0]), /가입한 이메일 주소로 운영자에게 알려 주세요\. 본인 확인 뒤 초기화해요\./); assert.match(textOf(details[0]), shown)
        nothingKept()
        await press(view, '비밀번호 다시 입력')
        assert.ok(!view.text().includes(LOST))
      }
    } finally { Object.assign(operator, unset) }
  })

  test('일반 사용자의 로그인은 전과 같이 바로 들어간다', async () => {
    const view = await draw('views/auth/LoginView.vue')
    await type(view.inputs()[0], 'u1@example.test'); await type(view.inputs()[1], PASSWORD); await press(view, '로그인')
    assert.deepEqual([S.session.userId, view.router.currentRoute.value.path, calls().filter((call) => call.startsWith('POST /api/auth/'))], ['u1@example.test', '/', ['POST /api/auth/login']])
  })

  test('entering with an old check asks for a code', async () => {
    const { checkAdminAccess } = await load('features/admin/adminClient.mjs')
    assert.deepEqual(await checkAdminAccess(async () => { throw Object.assign(new Error('x'), { status: 428 }) }, true), { state: 'code' })
    refuse(STATS, 428, VERIFY_TITLE)
    const view = await shell()
    assert.deepEqual([A.adminAccess.state, view.find('nav').length, view.seen.mounts, A.adminVerify.open, view.inputs()[0].autocomplete], ['code', 0, 0, false, 'one-time-code'])
    await type(view.inputs()[0], '000000')
    refuse(VERIFY, 400, '코드가 맞지 않아요.'); await press(view, '확인')
    assert.deepEqual([A.adminAccess.state, view.text().includes('코드가 맞지 않아요.')], ['code', true])
    await type(view.inputs()[0], CODE); await press(view, '확인')
    assert.deepEqual([A.adminAccess.state, view.find('nav').length, view.seen.mounts], ['allowed', 1, 1])
  })

  test('a 428 keeps the page and opens the verify window: 역할 창에 고른 값이 확인한 뒤에도 남고, 다시 누르면 저장된다', async () => {
    const view = await shell(), users = await draw('views/admin/AdminUsersView.vue'), token = S.session.accessToken
    const edit = users.find('button').filter((el) => textOf(el).includes('역할 관리'))[1]
    edit.on.click(); await flush()
    const box = () => users.inputs().filter((el) => el.type === 'checkbox')
    box()[3].on.change(); await flush()
    const chosen = box().map((el) => Boolean(el.checked))
    await type(rolePassword(users), PASSWORD)
    refuse(ROLES, 428, VERIFY_TITLE)
    await press(users, '역할 저장')
    assert.deepEqual([A.adminVerify.open, A.adminAccess.state, calls(ROLES).length, view.seen.mounts], [true, 'allowed', 1, 1], '저절로 다시 보내지 않는다')
    assert.deepEqual([box().map((el) => Boolean(el.checked)), Boolean(dialog(view, VERIFY_TITLE))], [chosen, true])
    await type(view.inputs()[0], CODE); await press(view, '확인')
    assert.ok(view.text().includes(DONE))
    assert.deepEqual([A.adminAccess.state, view.seen.mounts, calls(ROLES).length, S.session.accessToken === token], ['allowed', 1, 1, false])
    await press(within(dialog(view, VERIFY_TITLE)), '닫기')
    assert.deepEqual([A.adminVerify.open, box().map((el) => Boolean(el.checked))], [false, chosen])
    await press(users, '역할 저장')
    assert.deepEqual(sent.filter((each) => each.call === ROLES).map((each) => each.given), [{ roles: ['ADMIN_OPS', 'ADMIN_CONTENT'], currentPassword: PASSWORD }, { roles: ['ADMIN_OPS', 'ADMIN_CONTENT'], currentPassword: PASSWORD }])
    // 다음에 열면 처음부터 묻는다
    A.adminVerify.open = true; await flush()
    assert.ok(!view.text().includes(DONE))
  })

  const rolePassword = (users) => users.inputs().find((el) => el.type === 'password')
  const RESET_TITLE = '‘이름-u2’의 2단계 인증을 초기화할까요?', UNBLOCK_TITLE = '이름-u2님을 활성 상태로 바꿀까요?'
  const passwordIn = (view, title) => within(dialog(view, title)).find('input')[0]
  async function sendPassword(view, title, label) { await type(passwordIn(view, title), PASSWORD); await press(within(dialog(view, title)), label) }
  /** u2(관리자)와 u3(일반)이 정지된 목록으로 바꾼다. */
  function suspended(t) {
    const LIST = 'GET /api/admin/users?page=0&size=100', { [LIST]: list } = handle
    handle[LIST] = () => reply(200, { items: [PEOPLE[0], row('u2', { status: 'SUSPENDED' }), row('u3', { role: 'USER', roles: [], status: 'SUSPENDED' }), row('u4')], total: 4 })
    t.after(() => { handle[LIST] = list })
  }
  const exact = (view, label) => view.find('button').filter((el) => textOf(el).trim() === label)

  test('관리자 계정의 정지 해제만 현재 비밀번호를 묻는다. 정지와 일반 계정의 해제는 확인 창 그대로다', async (t) => {
    suspended(t)
    await shell()
    const view = await draw('views/admin/AdminUsersView.vue')
    exact(view, '정지 해제')[0].on.click(); await flush()
    assert.deepEqual([confirmState.open, button(within(dialog(view, UNBLOCK_TITLE)), '상태 바꾸기')['data-variant']], [false, 'primary'])
    assert.match(textOf(dialog(view, UNBLOCK_TITLE)), /그 계정은 모든 기기에서 다시 로그인해야 해요./)
    await sendPassword(view, UNBLOCK_TITLE, '상태 바꾸기')
    assert.deepEqual([dialog(view, UNBLOCK_TITLE), sent.find((each) => each.call === 'PUT /api/admin/users/u2').given], [undefined, { status: 'ACTIVE', currentPassword: PASSWORD }])
    assert.ok(view.text().includes('이름-u2님을 활성 상태로 바꿨어요.'))
    for (const [label, id, status] of [['정지 해제', 'u3', 'ACTIVE'], ['정지', 'u4', 'SUSPENDED']]) {
      exact(view, label).at(-1).on.click(); await flush()
      assert.deepEqual([confirmState.open, view.find('dialog').length], [true, 0], label)
      confirmState.resolve(true); await flush()
      assert.deepEqual(sent.find((each) => each.call === `PUT /api/admin/users/${id}`).given, { status }, label)
    }
  })

  test('일반 계정의 2단계 인증을 초기화해 단추가 사라지면 같은 행의 단추가 포커스를 받는다', async (t) => {
    const LIST = 'GET /api/admin/users?page=0&size=100', RESET = 'POST /api/admin/users/u3/2fa-reset', { [LIST]: list, [RESET]: reset } = handle
    const rows = (u3) => reply(200, { items: [PEOPLE[0], row('u3', { role: 'USER', roles: [], twoFactor: u3 }), row('u5', { role: 'USER', roles: [], twoFactor: true })], total: 3 })
    let enrolled = true
    handle[LIST] = () => rows(enrolled)
    handle[RESET] = () => { enrolled = false; return reply(200, {}) }
    t.after(() => { Object.assign(handle, { [LIST]: list, [RESET]: reset }) })
    await shell()
    const view = await draw('views/admin/AdminUsersView.vue')
    // `.class`와 `.class[data-user="id"]`만 아는 querySelectorAll
    document.querySelectorAll = (selector) => { const [, name, id] = selector.match(/^\.([\w-]+)(?:\[data-user="(.+)"\])?$/) ?? []; return view.find('button').filter((el) => name && String(el.class).split(' ').includes(name) && (!id || el['data-user'] === id)) }
    const opener = exact(view, '2단계 인증 초기화')[0]
    opener.focus(); opener.on.click(); await flush()
    const title = '‘이름-u3’의 2단계 인증을 초기화할까요?'
    await sendPassword(view, title, '초기화')
    assert.deepEqual([dialog(view, title), exact(view, '2단계 인증 초기화').length], [undefined, 1])
    assert.deepEqual([textOf(document.activeElement).trim(), document.activeElement['data-user']], ['정지', 'u3'])
  })

  for (const [name, open, title, label, call, action, note] of [
    ['정지 해제', '정지 해제', UNBLOCK_TITLE, '상태 바꾸기', 'PUT /api/admin/users/u2', '상태 변경', '그 계정은 모든 기기에서 다시 로그인해야 해요.'],
    ['2단계 인증 초기화', '2단계 인증 초기화', RESET_TITLE, '초기화', 'POST /api/admin/users/u2/2fa-reset', '2단계 인증 초기화 작업', '비밀번호가 새었을 수 있으면 초기화하지 마세요.'],
  ]) test(`비밀번호 창(${name}): 거절은 창 안에 보이고, 실패하거나 닫으면 입력을 비운다. 두 번 보내지 않는다`, async (t) => {
    suspended(t)
    await shell()
    const view = await draw('views/admin/AdminUsersView.vue')
    const box = () => dialog(view, title), field = () => passwordIn(view, title), inWindow = () => within(box())
    const alerts = () => inWindow().find('p').filter((el) => el.role === 'alert').map(textOf).join(' ')
    const start = async () => { exact(view, open)[0].on.click(); await flush() }
    await start()
    assert.deepEqual([field().type, field().autocomplete, field().value], ['password', 'current-password', ''])
    // 안내는 처음 포커스를 받는 칸의 설명이다. 빈 항목 없이 모든 id가 창 안의 글을 가리킨다
    const described = () => field()['aria-describedby'].split(' ').map((id) => inWindow().find('p').find((el) => el.id === id))
    assert.ok('data-initial-focus' in field(), '처음 포커스는 비밀번호 칸')
    assert.deepEqual([described().every(Boolean), textOf(described()[0]).includes(note), described()[0].class], [true, true, 'ask-note'], '안내가 칸에 이어지고 본문 글자다')
    assert.match(readFileSync(new URL('../src/views/admin/AdminUsersView.vue', import.meta.url), 'utf8'), /\.ask-note \{[^}]*font-size: var\(--t-body-size\)/, '전역 p는 14px이라 본문 크기를 정해 둔다')
    for (const empty of ['', '   ']) {
      await type(field(), empty); await press(inWindow(), label)
      assert.deepEqual([calls(call), field()['aria-invalid'], textOf(box()).includes('현재 비밀번호를 입력해주세요.')], [[], 'true', true], '빈칸·공백만 있으면 보내지 않는다')
    }
    for (const [status, message] of [[400, '비밀번호가 맞지 않아요.'], [403, `현재 비밀번호를 여러 번 틀려 ${action}을 잠시 막았어요. 15분 뒤에 다시 시도해 주세요.`]]) {
      refuse(call, status, message); await type(field(), ` ${PASSWORD} `); await press(inWindow(), label)
      assert.deepEqual([textOf(box()).includes(message), field().value, field()['aria-invalid'], alerts()], [true, '', 'true', ''], message)
      assert.equal(sent.at(-1).given.currentPassword, ` ${PASSWORD} `, '앞뒤 공백을 자르지 않는다')
      assert.deepEqual([described().length, described().every(Boolean)], [3, true], '안내·도움말·오류가 모두 이어진다')
    }
    refuse(call, 409, '인증 앱을 등록하지 않은 계정이에요.'); await sendPassword(view, title, label)
    assert.deepEqual([alerts().includes('인증 앱을 등록하지 않은 계정이에요.'), field().value, field()['aria-invalid']], [true, '', undefined])
    await type(field(), PASSWORD); await press(inWindow(), '취소')
    assert.equal(box(), undefined)
    await start()
    assert.deepEqual([field().value, field()['aria-invalid'], alerts()], ['', undefined, ''], '닫으면 지운다')
    const before = calls(call).length, gate = hold(call), form = inWindow().find('form')[0], submit = async () => { form.on.submit({ preventDefault() {} }); await flush() }
    await type(field(), PASSWORD); await submit(); await submit(); await press(inWindow(), '는 중'); await press(inWindow(), '취소')
    box().on.close(); await flush()
    assert.deepEqual([calls(call).length - before, Boolean(box()), Boolean(field().readonly)], [1, true, true], '보내는 동안에는 한 번만 보내고 닫히지 않는다')
    gate.release(); await flush()
    assert.equal(box(), undefined)
  })

  test('역할 창은 현재 비밀번호를 묻고 보낸다(DEC-191). 성공하거나 닫으면 지우고, 잠긴 403은 서버의 까닭을 보인다', async () => {
    await shell()
    const users = await draw('views/admin/AdminUsersView.vue')
    const open = async () => { users.find('button').filter((el) => textOf(el).includes('역할 관리'))[1].on.click(); await flush() }
    const field = () => rolePassword(users)
    await open()
    assert.deepEqual([field().autocomplete, textOf(users.find('label').find((el) => el.for === field().id)), field().value], ['current-password', '현재 비밀번호', ''])
    const help = users.find('p').find((el) => textOf(el) === '내 계정의 비밀번호를 입력해 주세요.')
    assert.ok(help?.id && field()['aria-describedby'].split(' ').includes(help.id), '누구의 비밀번호인지 칸에 잇는다')
    const alerts = () => users.find('p').filter((el) => el.role === 'alert').map(textOf).join(' ')
    for (const empty of ['', '   ']) {
      await type(field(), empty); await press(users, '역할 저장')
      assert.deepEqual([calls(ROLES), field()['aria-invalid'], users.text().includes('현재 비밀번호를 입력해주세요.'), alerts()], [[], 'true', true, ''], '빈칸·공백만 있으면 보내지 않는다')
    }
    const LOCKED = '현재 비밀번호를 여러 번 틀려 역할 변경을 잠시 막았어요. 15분 뒤에 다시 시도해 주세요.'
    await type(field(), ` ${PASSWORD} `)
    for (const [status, message] of [[400, '비밀번호가 맞지 않아요.'], [403, LOCKED]]) {
      refuse(ROLES, status, message); await press(users, '역할 저장')
      assert.deepEqual([users.text().includes(message), field().value, field()['aria-invalid'], alerts()], [true, ` ${PASSWORD} `, 'true', ''])
    }
    assert.equal(sent.at(-1).given.currentPassword, ` ${PASSWORD} `, '앞뒤 공백을 자르지 않는다')
    // 비밀번호가 까닭이 아닌 실패는 칸의 오류로 두지 않는다
    const offline = () => (gates[ROLES] ??= []).push({ instead: () => { throw new TypeError('Failed to fetch') } })
    for (const [fail, message] of [
      [() => refuse(ROLES, 409, '활성 최고 관리자가 한 명은 남아야 합니다.'), '활성 최고 관리자가 한 명은 남아야 합니다.'],
      [() => refuse(ROLES, 403, '접근 권한이 없습니다.'), '이 계정에는 관리자 권한이 없어요.'],
      [() => refuse(ROLES, 428, VERIFY_TITLE), VERIFY_TITLE],
      [offline, '서버에 연결하지 못했어요.'],
    ]) {
      fail(); await press(users, '역할 저장')
      assert.deepEqual([alerts().includes(message), field()['aria-invalid'], field().value], [true, undefined, ` ${PASSWORD} `], message)
    }
    A.adminVerify.open = false; await flush()

    await press(users, '취소'); await open()
    assert.deepEqual([field().value, field()['aria-invalid'], alerts()], ['', undefined, ''], '닫으면 지운다')
    await type(field(), PASSWORD)
    const form = users.find('form')[0], event = { preventDefault() {} }
    form.on.submit(event); await flush()
    assert.deepEqual([sent.filter((each) => each.call === ROLES).at(-1).given.currentPassword, rolePassword(users)], [PASSWORD, undefined], 'Enter로도 저장한다')
    await open()
    assert.equal(field().value, '', '보낸 뒤에 지운다')
  })

  test('비밀번호 때문인 오류가 나면 칸과 오류를 보이는 곳까지 옮긴다. 다른 실패는 옮기지 않는다', async () => {
    await shell()
    const users = await draw('views/admin/AdminUsersView.vue')
    users.find('button').filter((el) => textOf(el).includes('역할 관리'))[1].on.click(); await flush()
    const field = rolePassword(users), scrolled = []
    for (let el = field.up; el; el = el.up) { const at = el; at.scrollIntoView = (options) => scrolled.push([at, options]) }
    /** 마지막으로 옮긴 것이 칸과 그 오류를 함께 담는가 */
    const shown = (message) => scrolled.splice(0).map(([at, options]) => [at.contains(field), textOf(at).includes(message), options?.block])
    await press(users, '역할 저장')
    assert.deepEqual(shown('현재 비밀번호를 입력해주세요.'), [[true, true, 'nearest']], '빈칸')
    await type(field, PASSWORD)
    for (const [status, message] of [[400, '비밀번호가 맞지 않아요.'], [403, '현재 비밀번호를 여러 번 틀려 역할 변경을 잠시 막았어요. 15분 뒤에 다시 시도해 주세요.']]) {
      refuse(ROLES, status, message); await press(users, '역할 저장')
      assert.deepEqual(shown(message), [[true, true, 'nearest']], message)
    }
    refuse(ROLES, 409, '활성 최고 관리자가 한 명은 남아야 합니다.'); await press(users, '역할 저장')
    assert.deepEqual(scrolled, [], '비밀번호가 까닭이 아니면 옮기지 않는다')
  })

  test('역할 저장의 409는 서버의 까닭을 역할 창 안에 보인다', async () => {
    const message = '2단계 인증을 켠 계정이에요. 서버의 2단계 인증을 켠 뒤에 관리자로 바꿔 주세요.'
    await shell()
    const users = await draw('views/admin/AdminUsersView.vue')
    users.find('button').filter((el) => textOf(el).includes('역할 관리'))[1].on.click(); await flush()
    await type(rolePassword(users), PASSWORD)
    refuse(ROLES, 409, message); await press(users, '역할 저장')
    let box = rolePassword(users); while (box.up && box.tag !== 'dialog') box = box.up
    assert.ok(textOf(box).includes(message)); assert.ok(EN[message])
  })

  test('일반 사용자는 등록했을 때만 초기화할 수 있고, 관리자용 스위치가 꺼져 있어도 된다. 안내와 완료 문구가 관리자와 다르다', async (t) => {
    const LIST = 'GET /api/admin/users?page=0&size=100', { [LIST]: list } = handle, USER_RESET = 'POST /api/admin/users/u5/2fa-reset'
    t.after(() => { handle[LIST] = list; delete handle[USER_RESET] })
    // u6은 역할이 아직 없는 관리자다. 역할 목록이 아니라 계정의 종류로 가른다
    handle[LIST] = () => reply(200, { items: [PEOPLE[0], row('u5', { role: 'USER', roles: [], twoFactor: true }), row('u3', { role: 'USER', roles: [], twoFactor: undefined }), row('u6', { roles: [], twoFactor: false })], total: 4 })
    handle[USER_RESET] = () => reply(200, {})
    await shell(); A.adminAccess.roles = ['SUPER_ADMIN']
    const view = await draw('views/admin/AdminUsersView.vue'), resets = () => view.find('button').filter((el) => textOf(el).includes('2단계 인증 초기화'))
    const marks = () => view.text().split('2단계 인증 등록 전').length - 1
    assert.deepEqual([resets().length, marks()], [2, 1], 'u5와 u6, 등록 전 표시는 관리자에게만')
    A.adminAccess.roles = ['ADMIN_OPS']; await flush()
    assert.equal(resets().length, 0, '최고 관리자가 아니면 초기화 단추가 없다')
    A.adminAccess.roles = ['SUPER_ADMIN']; await flush()
    A.twoFactorStatus.enabled = false; await flush()
    assert.deepEqual([resets().length, marks()], [1, 0], '스위치가 꺼지면 u5만')
    resets()[0].on.click(); await flush()
    const TITLE = '‘이름-u5’의 2단계 인증을 초기화할까요?', asked = textOf(dialog(view, TITLE))
    assert.match(asked, /가입한 이메일 주소에서 온 요청인지, 감사 로그에 이 계정의 2단계 인증 잠김이 있는지 먼저 확인해 주세요\./)
    assert.match(asked, /비밀번호가 새었을 수 있으면 초기화하지 말고 계정을 정지해 주세요\./)
    assert.doesNotMatch(asked, /먼저 등록한 사람이/)
    await sendPassword(view, TITLE, '초기화')
    assert.match(view.text(), /2단계 인증을 초기화했어요\. 비밀번호만으로 로그인돼요\. 비밀번호를 바꾸고 다시 켜도록 안내해 주세요\./)
  })

  test('every admin screen uses adminRequest', () => {
    const dir = new URL('../src/views/admin/', import.meta.url), files = readdirSync(dir).filter((file) => file.endsWith('.vue'))
    const sources = files.map((file) => [file, readFileSync(new URL(file, dir), 'utf8')])
    assert.deepEqual(sources.filter(([, text]) => /\bapiRequest\b/.test(text)).map(([file]) => file), [])
    assert.ok(sources.filter(([, text]) => /\badminRequest\b/.test(text)).length >= 7)
  })

  test('2단계 인증 단추는 기능이 켜졌거나 상태를 모를 때만 있고, 모르면 창에서 다시 부른다', async () => {
    const { [STATUS]: status } = handle
    handle[STATUS] = () => reply(200, { enabled: false, locked: false, recoveryLeft: 0 })
    const off = await shell()
    assert.deepEqual([Boolean(button(off, '2단계 인증')), off.text().includes('복구 코드가')], [false, false])
    handle[STATUS] = () => reply(500)
    const broken = await shell()
    await press(broken, '2단계 인증')
    assert.match(broken.text(), /관리자 확인 상태를 불러오지 못했어요/)
    handle[STATUS] = status
    await press(broken, '다시 시도')
    assert.ok(button(broken, '인증 앱 바꾸기'))
  })

  test('복구 코드가 적으면 알리고, 새로 받기 전에 현재 비밀번호를 묻는다(DEC-187). 잠긴 403은 서버의 까닭을 보인다', async () => {
    hold(STATUS).release(() => reply(200, { enabled: true, locked: false, recoveryLeft: 2 }))
    const view = await shell()
    assert.match(view.text(), /복구 코드가 2개 남았어요. 새로 받아 두세요./)
    await press(view, '새로 받기')
    const [password] = view.inputs()
    assert.deepEqual([password.type, password.autocomplete, textOf(view.find('label').find((el) => el.for === password.id)), calls(RENEW)], ['password', 'current-password', '현재 비밀번호', []])
    const inWindow = () => within(dialog(view, '2단계 인증'))
    await press(inWindow(), '새로 받기')
    assert.deepEqual([calls(RENEW), view.inputs()[0]['aria-invalid']], [[], 'true'], '빈 비밀번호는 보내지 않는다')
    const LOCKED = '현재 비밀번호를 여러 번 틀려 복구 코드 재발급을 잠시 막았어요. 15분 뒤에 다시 시도해 주세요.'
    await type(view.inputs()[0], PASSWORD)
    for (const [status, message] of [[403, LOCKED], [400, '비밀번호가 맞지 않아요.'], [428, VERIFY_TITLE]]) {
      hold(RENEW).release(() => reply(status, null, message)); await press(inWindow(), '새로 받기')
      assert.deepEqual([view.text().includes(message), view.inputs()[0].value, A.adminVerify.open], [true, PASSWORD, status === 428])
    }
    A.adminVerify.open = false; await flush()
    await press(inWindow(), '새로 받기')
    assert.deepEqual([A.myTwoFactor.codes, sent.at(-1).given], [CODES, { password: PASSWORD }])
    assert.ok(!view.text().includes('개 남았어요. 새로 받아 두세요.'), '새로 받았으면 안내를 거둔다')
  })

  test('복구 코드를 새로 받는 답을 잃으면 예전 코드를 쓸 수 없을 수 있다고 알리고, 다시 받을 수 있다', async () => {
    const LOST = '복구 코드를 새로 받았는지 확인하지 못했어요. 예전 코드는 이미 쓸 수 없을 수 있으니 [새로 받기]를 다시 눌러 주세요.', OFF = '이 서버에서는 2단계 인증을 쓰지 않아요.'
    const view = await shell()
    await press(view, '2단계 인증'); await press(view, '복구 코드 새로 받기'); await type(view.inputs()[0], PASSWORD)
    for (const [answer, message] of [[() => { throw new TypeError('Failed to fetch') }, LOST], [() => reply(502), LOST], [() => reply(503, null, OFF), OFF]]) {
      hold(RENEW).release(answer); await press(view, '새로 받기')
      assert.deepEqual([view.text().includes(message), view.text().includes(LOST)], [true, message === LOST])
    }
    await press(view, '새로 받기')
    assert.deepEqual(A.myTwoFactor.codes, CODES)
  })

  test('다시 확인하면 428의 까닭이 칸의 오류로 남지 않는다', async () => {
    const view = await shell(), users = await draw('views/admin/AdminUsersView.vue'), inWindow = () => within(dialog(view, '2단계 인증'))
    const recheck = async () => {
      const box = within(dialog(view, VERIFY_TITLE))
      await type(box.find('input')[0], CODE); await press(box, '확인'); await press(box, '닫기')
    }
    refuse(ROLES, 428, VERIFY_TITLE)
    users.find('button').filter((el) => textOf(el).includes('역할 관리'))[1].on.click(); await flush(); await type(rolePassword(users), PASSWORD); await press(users, '역할 저장')
    assert.ok(users.text().includes(VERIFY_TITLE))
    await recheck()
    assert.ok(!users.text().includes(VERIFY_TITLE), '역할 창')
    await press(within(dialog(users, '이름-u2님의 역할')), '취소')
    refuse('POST /api/admin/users/u2/2fa-reset', 428, VERIFY_TITLE)
    await press(users, '2단계 인증 초기화'); await sendPassword(users, RESET_TITLE, '초기화')
    assert.ok(users.text().includes(VERIFY_TITLE))
    await recheck()
    assert.ok(!users.text().includes(VERIFY_TITLE), '비밀번호 창')
    await press(within(dialog(users, RESET_TITLE)), '취소')
    await press(view, '2단계 인증'); await press(view, '인증 앱 바꾸기'); await type(view.inputs()[0], PASSWORD)
    for (const [call, label, value] of [[SETUP, '계속', PASSWORD], [CONFIRM, '등록하기', CODE]]) {
      refuse(call, 428, VERIFY_TITLE); await press(inWindow(), label)
      const field = () => inWindow().find('input')[0]
      assert.equal(field()['aria-invalid'], 'true')
      await recheck()
      assert.deepEqual([field()['aria-invalid'], field().value, inWindow().find('p').some((el) => textOf(el).includes(VERIFY_TITLE))], [undefined, value, false])
      await press(inWindow(), label)
      if (call === SETUP) await type(field(), CODE)
    }
    assert.deepEqual(A.myTwoFactor.codes, CODES)
  })

  test('[다시 시도]와 [취소]를 눌러 단추가 사라져도 포커스는 창 안에 남는다', async () => {
    const { [STATUS]: status } = handle
    handle[STATUS] = () => reply(500)
    const view = await shell()
    await press(view, '2단계 인증')
    handle[STATUS] = status
    const box = view.find('div').find((el) => el.class === 'my-two-factor'), at = () => document.activeElement
    box.querySelector = (selector) => inside(box).find((el) => selector.slice(1, -1) in el) ?? null
    const pressFocused = async (label) => { button(within(box), label).focus(); await press(within(box), label) }
    const gate = hold(STATUS)
    await pressFocused('다시 시도')
    assert.ok(box.contains(at()), '불러오는 동안')
    gate.release(); await flush()
    assert.equal(textOf(at()), '인증 앱 바꾸기')
    for (const label of ['인증 앱 바꾸기', '복구 코드 새로 받기']) {
      await pressFocused(label)
      assert.equal(at().type, 'password')
      await pressFocused('취소')
      assert.equal(textOf(at()), '인증 앱 바꾸기')
    }
  })

  test('unsaved recovery codes cannot be dismissed', async () => {
    const view = await shell()
    await changing(view)
    assert.deepEqual([A.myTwoFactor.codes, S.session.userId], [CODES, ME])
    dialog(view, '2단계 인증').on.close(); await flush()
    await press(view, '관리자 화면으로')
    assert.deepEqual([A.myTwoFactor.open, A.myTwoFactor.codes.length], [true, 10])
    await check(view); await press(view, '관리자 화면으로')
    assert.deepEqual([A.myTwoFactor.open, A.myTwoFactor.codes, pathOf(view), view.seen.mounts], [false, [], '/admin', 1])
    assert.ok(writes.every((text) => !CODES.some((code) => text.includes(code)) && !text.includes('NEWAPPKEY234')))
  })

  test('앱 바꾸기의 확인이 거절되면 까닭을 보이고 다시 할 수 있다. 428은 다시 확인하는 창을 연다', async () => {
    const view = await shell(), gate = hold(CONFIRM), kept = new Map(live)
    await changing(view, gate)
    dialog(view, '2단계 인증').on.close(); await flush()
    assert.deepEqual([A.myTwoFactor.open, A.myTwoFactor.pending], [true, true], '답을 기다리는 동안 닫히지 않는다')
    gate.release(() => { live = kept; return reply(400, null, '코드가 맞지 않아요.') }); await flush()
    assert.deepEqual([A.myTwoFactor.pending, view.text().includes('코드가 맞지 않아요.')], [false, true])
    refuse(CONFIRM, 428, VERIFY_TITLE); await press(view, '등록하기')
    assert.deepEqual([A.adminVerify.open, A.myTwoFactor.open, A.myTwoFactor.pending], [true, true, false])
    A.adminVerify.open = false
    refuse(CONFIRM, 409, '등록을 처음부터 다시 시작해 주세요.'); await press(view, '등록하기')
    assert.deepEqual([view.inputs()[0].type, view.text().includes('등록을 처음부터 다시 시작해 주세요.')], ['password', true])
    dialog(view, '2단계 인증').on.close(); await flush()
    assert.equal(A.myTwoFactor.open, false)
  })

  test('세션이 끝나면 로그인 화면으로 간다. 적지 못한 복구 코드가 있으면 그대로 있다', async () => {
    const plain = await shell()
    await serverEnds()
    assert.deepEqual([S.session.userId, S.sessionNotice.ended, pathOf(plain)], [undefined, true, '/auth/login'])
    assert.equal(plain.router.currentRoute.value.query.redirect, '/admin', '다시 로그인하면 보던 화면으로 간다')
    plain.app.unmount(); views.splice(views.indexOf(plain), 1); S.sessionNotice.ended = false
    const view = await shell()
    await changing(view); await serverEnds()
    assert.deepEqual([A.adminAccess.state, pathOf(view), view.text().includes(grouped(CODES[0]))], ['signedOut', '/admin', true])
  })

  test('복구 코드를 확인하면 그때 로그인 화면으로 간다', async () => {
    const view = await shell()
    await changing(view); await serverEnds()
    assert.equal(pathOf(view), '/admin')
    await check(view); await press(view, '관리자 화면으로')
    assert.deepEqual([pathOf(view), A.myTwoFactor.codes, view.text().includes(grouped(CODES[0]))], ['/auth/login', [], false])
  })

  test('로그인하지 않고 /admin/cs를 열면 로그인 화면이고, 로그인하면 /admin/cs로 간다', async () => {
    const signInThrough = async (from) => {
      await R.push(from)
      const view = await draw('views/auth/LoginView.vue', {}, {}, R)
      await type(view.inputs()[0], 'admin1@example.test'); await type(view.inputs()[1], PASSWORD); await press(view, '로그인')
      await type(view.inputs()[0], CODE); await press(view, '확인'); await press(view, '계속')
      // 앱을 내리면 라우터가 처음 위치로 돌아가므로 먼저 읽는다
      // redirectedFrom은 로그인 화면이 실제로 보낸 주소다('/'는 /admin으로 돌려진다)
      const arrived = R.currentRoute.value.path, pushed = R.currentRoute.value.redirectedFrom?.fullPath
      view.app.unmount(); views.splice(views.indexOf(view), 1)
      S.clearSession(); await flush()
      return { arrived, pushed }
    }
    await R.push('/admin/cs')
    assert.deepEqual([R.currentRoute.value.path, R.currentRoute.value.query.redirect], ['/auth/login', '/admin/cs'])
    assert.equal((await signInThrough(R.currentRoute.value.fullPath)).arrived, '/admin/cs')
    // 다른 곳으로 내보내는 redirect는 따르지 않는다
    for (const query of ['redirect=//evil.example', 'redirect=https://evil.example', 'redirect=/admin/cs&redirect=//evil.example']) {
      assert.deepEqual(await signInThrough(`/auth/login?${query}`), { arrived: '/admin', pushed: '/' }, query)
    }
  })

  test('사이드바의 단추는 로그아웃이고, 누르면 로그아웃한 뒤 로그인 화면으로 간다', async () => {
    const view = await shell()
    assert.doesNotMatch(view.text(), /사용자 화면으로|관리자 창/)
    const side = within(view.find('aside')[0])
    await press(side, '로그아웃')
    assert.deepEqual([calls('POST /api/auth/logout').length, S.session.userId, S.sessionNotice.ended, pathOf(view)], [1, undefined, false, '/auth/login'])
  })

  test('관리자가 로그아웃한 탭에서 역할 없는 계정이 로그인해도 앞 계정의 관리자 화면이 보이지 않는다', async (t) => {
    const first = await shell()
    assert.equal(first.seen.mounts, 1)
    await S.logout(); await flush()
    first.app.unmount(); views.splice(views.indexOf(first), 1)
    const stats = handle[STATS]
    handle[STATS] = () => reply(403)
    t.after(() => { handle[STATS] = stats })
    await S.login('u1', PASSWORD)
    let mounts = 0
    const gate = hold(STATS), view = await draw('AdminApp.vue', {}, { RouterView: { setup() { mounts++; return () => h('article', '화면') } } })
    assert.deepEqual([A.adminAccess.state, mounts, /사용자 관리/.test(textOf(view.find('aside')[0]))], ['checking', 0, false])
    gate.release(); await flush()
    assert.deepEqual([A.adminAccess.state, mounts, /이 계정에는 관리자 권한이 없어요/.test(view.text())], ['forbidden', 0, true])
  })

  test('관리자 역할이 없는 계정의 안내에도 로그아웃 단추가 있다', async (t) => {
    const stats = handle[STATS]
    handle[STATS] = () => reply(403)
    t.after(() => { handle[STATS] = stats })
    await S.login('u1', PASSWORD)
    const view = await draw('AdminApp.vue'), notice = view.find('section').find((el) => el.class === 'card')
    assert.match(textOf(notice), /이 계정에는 관리자 권한이 없어요/)
    await press(within(notice), '로그아웃')
    assert.deepEqual([S.session.userId, pathOf(view)], [undefined, '/auth/login'])
  })

  test('an unanswered app change keeps the window and says what to do', async (t) => {
    const view = await shell()
    hold(CONFIRM).release(() => { throw new TypeError('Failed to fetch') })
    await changing(view); await serverEnds()
    assert.deepEqual([pathOf(view), A.myTwoFactor.pending, view.text().includes(UNKNOWN), Boolean(button(view, '다시 시도'))], ['/admin', true, true, false])
    dialog(view, '2단계 인증').on.close(); await flush()
    assert.equal(A.myTwoFactor.open, true)
    await press(view, '확인했어요')
    assert.deepEqual([pathOf(view), A.myTwoFactor.open, A.myTwoFactor.pending], ['/auth/login', false, false])
    assert.equal(view.router.currentRoute.value.query.redirect, '/admin', '코드를 적은 뒤에 옮겨도 보던 화면을 기억한다')
  })

  for (const [name, back, shown] of [['다시 로그인하지 않았으면 보인다', null, true], ['다른 계정으로 로그인했으면 보이지 않는다', 'u9', false]]) test(`로그인이 끝난 뒤 늦게 온 복구 코드: ${name}`, async () => {
    const view = await shell(), gate = hold(CONFIRM)
    await changing(view, gate)
    // 답을 기다리는 동안은 갱신이 거절돼도 로그인을 끝내지 않으므로, 끝난 상태를 바로 만든다
    S.clearSession(); S.sessionNotice.ended = true; await flush()
    assert.deepEqual([S.session.userId, S.sessionNotice.ended, pathOf(view), A.myTwoFactor.pending], [undefined, true, '/admin', true])
    if (back) { await S.login(back, PASSWORD); await flush() }
    gate.release(); await flush()
    assert.deepEqual([A.myTwoFactor.codes, view.text().includes(grouped(CODES[0])), S.session.userId], [shown ? CODES : [], shown, back ?? undefined])
  })

  test('직접 로그아웃하면 복구 코드를 지우고 로그인 화면으로 간다', async () => {
    const view = await shell()
    await changing(view)
    assert.equal(A.myTwoFactor.codes.length, 10)
    await S.logout(); await flush()
    assert.deepEqual([pathOf(view), A.myTwoFactor.codes, A.myTwoFactor.open, view.text().includes(grouped(CODES[0]))], ['/auth/login', [], false, false])
    assert.equal(view.router.currentRoute.value.query.redirect, undefined, '직접 로그아웃하면 주소를 남기지 않는다')
  })

  for (const [name, shown] of [['직접 로그아웃하면 지운다', false], ['서버가 끝냈으면 남는다', true]]) test(`관리자 셸이 없는 동안 로그인이 끝난 복구 코드: ${name}`, async () => {
    // 진짜 관리자 라우터를 쓴다. 뒤로 가기에는 window.history.state를 읽는 막음(holdWhileAsking)이 낀다
    window.history = { state: { position: 0 } }
    const screen = { RouterView: { setup: () => () => h('article', '화면') } }
    const shellAt = () => draw('AdminApp.vue', {}, screen, R)
    await R.push('/auth/login')
    await signIn()
    await R.push('/admin')
    const view = await shellAt()
    await changing(view)
    await new Promise((resolve) => { const off = R.afterEach(() => { off(); resolve() }); R.back() })
    assert.equal(R.currentRoute.value.path, '/auth/login')
    // 로그인 화면에 가면 RootAdmin이 관리자 셸을 내린다
    views.splice(views.indexOf(view), 1)[0].app.unmount()
    if (shown) await serverEnds(); else { await S.logout(); await flush() }
    // 로그인하지 않은 채로는 관리자 화면이 그려지지 않는다
    await R.push('/admin')
    assert.deepEqual([R.currentRoute.value.path, R.currentRoute.value.query.redirect], ['/auth/login', '/admin'])
    const login = await draw('views/auth/LoginView.vue', {}, {}, R)
    await type(login.inputs()[0], 'admin1@example.test'); await type(login.inputs()[1], PASSWORD); await press(login, '로그인')
    await type(login.inputs()[0], CODE); await press(login, '확인'); await press(login, '계속')
    assert.deepEqual([S.session.userId, R.currentRoute.value.path], ['admin1', '/admin'])
    views.splice(views.indexOf(login), 1)[0].app.unmount()
    const back = await shellAt()
    assert.deepEqual([A.myTwoFactor.codes, back.text().includes(grouped(CODES[0]))], [shown ? CODES : [], shown])
  })

  for (const [label, sending, call] of [['정지', '바꾸는 중', 'PUT /api/admin/users/u2'], ['강제 로그아웃', '처리하는 중', 'POST /api/admin/users/u2/force-logout'], ['2단계 인증 초기화', '처리하는 중', 'POST /api/admin/users/u2/2fa-reset']]) test(`사용자 관리의 [${label}]: 보내는 동안에도 누른 단추는 포커스를 받을 수 있고, 다시 눌러도 또 묻지 않는다`, async () => {
    await shell()
    const view = await draw('views/admin/AdminUsersView.vue'), gate = hold(call), pressed = view.find('button').find((el) => textOf(el).includes(label))
    pressed.on.click(); await flush()
    if (label === '2단계 인증 초기화') await sendPassword(view, RESET_TITLE, '초기화')
    else { confirmState.resolve(true); await flush() }
    // 막힌(disabled) 단추는 브라우저가 포커스를 빼앗아, 다시 확인하는 창을 닫아도 돌아올 곳이 없다
    const others = view.find('button').filter((el) => el !== pressed && el.class.includes('review'))
    assert.deepEqual([textOf(pressed), Boolean(pressed.disabled), pressed['aria-disabled'], pressed['aria-busy'], others.length > 4, others.every((el) => el.disabled)], [sending, false, 'true', 'true', true, true])
    pressed.on.click(); await flush()
    assert.equal(confirmState.open, false)
    gate.release(); await flush()
    assert.deepEqual([calls(call).length, textOf(pressed), Boolean(pressed['aria-disabled']), Boolean(pressed['aria-busy']), others.some((el) => el.disabled)], [1, label, false, false, false])
  })

  test('[2단계 인증] 창을 닫으면 연 단추로, 그 단추가 사라졌으면 본문으로 포커스가 간다', async () => {
    const { [STATUS]: status } = handle, at = () => document.activeElement
    const open = async (view, label) => { document.getElementById = (id) => inside(view.root).find((el) => el.id === id) ?? null; button(view, label).focus(); await press(view, label) }
    const close = async (view) => { dialog(view, '2단계 인증').on.close(); await flush() }
    handle[STATUS] = () => reply(500)
    const view = await shell(), gate = hold(STATUS)
    await open(view, '2단계 인증')
    handle[STATUS] = status
    await press(view, '다시 시도'); gate.release(); await flush()
    await close(view)
    assert.deepEqual([at().tag, textOf(at())], ['button', '2단계 인증'], '다시 불러오는 동안에도 연 단추는 그대로 있다')
    handle[STATUS] = () => reply(200, { enabled: true, locked: false, recoveryLeft: 2 })
    const low = await shell()
    await open(low, '새로 받기'); await close(low)
    assert.equal(textOf(at()), '새로 받기')
    await open(low, '새로 받기')
    await type(low.inputs()[0], PASSWORD); await press(within(dialog(low, '2단계 인증')), '새로 받기')
    await check(low); await press(low, '관리자 화면으로')
    handle[STATUS] = status
    assert.deepEqual([A.myTwoFactor.open, at().id], [false, 'main-content'], '배너와 함께 연 단추가 사라졌다')
    // 다시 확인한 답에 틀린 기록이 있으면 나오는 배너도, 닫으면 단추까지 사라진다
    hold(VERIFY).release(() => reply(200, { accessToken: 'a', refreshToken: 'r', failedBefore: 1, recoveryLeft: 9 }))
    A.adminVerify.open = true; await flush()
    await type(low.inputs()[0], CODE); await press(low, '확인'); A.adminVerify.open = false; await flush()
    const banner = within(low.find('div').find((el) => el.class === 'admin-banners'))
    button(banner, '닫기').focus(); await press(banner, '닫기')
    assert.equal(at().id, 'main-content')
  })

  test('사용자 관리: 최고 관리자는 다른 관리자만 초기화하고, 등록 전을 보인다. 기능이 꺼졌으면 둘 다 없다', async () => {
    const RESET = '2단계 인증 초기화', BEFORE = '2단계 인증 등록 전', POST_RESET = 'POST /api/admin/users/u2/2fa-reset'
    await shell()
    const view = await draw('views/admin/AdminUsersView.vue'), resets = () => view.find('button').filter((el) => textOf(el).includes(RESET))
    assert.deepEqual([resets().length, view.text().split(BEFORE).length - 1], [1, 1], '내 계정과 일반 계정에는 없다')
    const box = () => dialog(view, RESET_TITLE)
    await press(view, RESET)
    assert.deepEqual([confirmState.open, button(within(box()), '초기화')['data-variant']], [false, 'destructive'])
    assert.match(textOf(box()), /비밀번호가 새었을 수 있으면 초기화하지 마세요. 먼저 등록한 사람이 계정을 갖게 돼요./, '비밀번호가 샌 계정은 초기화하지 않게 알린다')
    await press(within(box()), '취소')
    assert.deepEqual([box(), calls(POST_RESET)], [undefined, []])
    await press(view, RESET)
    hold(POST_RESET).release(() => { throw new TypeError('Failed to fetch') })
    await sendPassword(view, RESET_TITLE, '초기화')
    assert.match(textOf(box()), /초기화하지 못했어요. 연결을 확인하고 다시 시도해 주세요./)
    await sendPassword(view, RESET_TITLE, '초기화')
    assert.deepEqual([box(), sent.filter((each) => each.call === POST_RESET).at(-1).given], [undefined, { currentPassword: PASSWORD }])
    assert.match(view.text(), /2단계 인증을 초기화했어요. 다음에 로그인할 때 다시 등록해요./)
    A.adminAccess.roles = ['ADMIN_OPS']; await flush()
    assert.equal(resets().length, 0)
    A.adminAccess.roles = ['SUPER_ADMIN']; A.twoFactorStatus.enabled = false; await flush()
    assert.deepEqual([resets().length, view.text().includes(BEFORE)], [0, false])
  })

  test('코드·키·복구 코드의 도우미와 오류 문구', async () => {
    const { LOW_RECOVERY, cleanCode, groupKey, twoFactorErrorText } = await load('features/auth/twoFactor.mjs')
    assert.deepEqual([LOW_RECOVERY, cleanCode(' 12 3\t456\n'), groupKey('ABCDEFGHIJ')], [3, '123456', 'ABCD EFGH IJ'])
    const LOST = '코드를 확인하지 못했어요. 연결을 확인하고 다시 시도해 주세요.'
    assert.deepEqual([new Error('Failed to fetch'), { status: 0 }, { status: 504, message: '30초' }, { status: 400, message: '코드가 맞지 않아요.' }].map((error) => twoFactorErrorText(error)), [LOST, LOST, LOST, '코드가 맞지 않아요.'])
  })

  test('코드 칸의 숫자는 폭이 같다. .num은 input의 font: inherit에 져서 칸의 규칙에 직접 둔다', () => {
    for (const name of ['TwoFactorField', 'TwoFactorSetup']) {
      const source = readFileSync(new URL(`../src/features/auth/${name}.vue`, import.meta.url), 'utf8')
      assert.match(source, /\n\.two-factor-(field \.tb-field|setup) input\[type='text'\] \{[^}]*font-variant-numeric: tabular-nums;/, name)
    }
  })

  test('서버가 화면에 보이는 문구는 모두 사전에 있고, 화면이 가르는 409 문구는 서버와 같다', async () => {
    const java = ['AdminTwoFactorService', 'TwoFactorCodes', 'UserTwoFactorService'].map((name) => readFileSync(new URL(`../../backend/src/main/java/kr/timebar/diary/operations/${name}.java`, import.meta.url), 'utf8')).join('\n')
    const messages = [...java.matchAll(/"([^"]*[가-힣][^"]*[.요])"/g)].map((m) => m[1]).filter((text) => !text.includes('ADMIN_2FA_'))
    const actions = [...java.matchAll(/confirmPassword\((?:account|actor), body, "\w+", "([^"]+)"\)/g)].map((m) => `현재 비밀번호를 여러 번 틀려 ${m[1]}을 잠시 막았어요. 15분 뒤에 다시 시도해 주세요.`)
    // 초기화의 거절 문구는 AdminService에 있다
    const admin = readFileSync(new URL('../../backend/src/main/java/kr/timebar/diary/operations/AdminService.java', import.meta.url), 'utf8')
    const refusals = [...admin.match(/UserEntity lockForTwoFactorReset[\s\S]*?return account;/)[0].matchAll(/"([^"]*[가-힣][^"]*)"/g)].map((m) => m[1])
    actions.push(...[...java.matchAll(/confirmPassword\(account, body, "([^"]+)"\)/g)].map((m) => `현재 비밀번호를 여러 번 틀려 ${m[1]}을 잠시 막았어요. 15분 뒤에 다시 시도해 주세요.`))
    assert.ok(messages.length >= 14 && actions.length === 6 && refusals.length === 2)
    assert.deepEqual([...messages, ...actions, ...refusals, VERIFY_TITLE, UNKNOWN].filter((text) => !EN[text]), [])
    // 새 화면의 한국어 글자는 변수에 담아 tr에 넘기는 것까지 사전에 있다
    for (const file of ['features/auth/TwoFactorField.vue', 'features/auth/TwoFactorCode.vue', 'features/auth/TwoFactorQr.vue', 'features/auth/TwoFactorSetup.vue', 'features/admin/MyTwoFactor.vue', 'features/auth/twoFactor.mjs', 'views/auth/LoginView.vue', 'views/admin/AdminUsersView.vue', 'AdminApp.vue']) {
      const source = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8').replace(/^\s*(\/\/|\/?\*|<!--).*$/gm, '')
      assert.deepEqual([...source.matchAll(/'([^'\n]*[가-힣][^'\n]*)'/g)].map((m) => m[1]).filter((text) => !EN[text]), [], file)
    }
    const { START_OVER } = await load('features/auth/twoFactor.mjs')
    assert.ok(messages.includes(START_OVER))
  })
})
