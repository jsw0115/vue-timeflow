// 로그인이 만료될 때 적던 입력을 같은 계정에만 1시간 보관하고 다시 채우는지 검사한다(DEC-341~343). 만료·로그아웃은 실제 session.js로 일으킨다.
// 한계: 창(탭) 사이의 sessionStorage와 실제 새로 고침은 모듈을 다시 준비하는 것으로 흉내 낸다. 모바일 웹이 뒤에 둔 탭은 기기에서 확인한다.
import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { createRenderer, h, nextTick, reactive, ssrContextKey, watch } from 'vue'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { load, startSsr, stopSsr } from './helpers/ssr.mjs'

let K, auth, helper, resend, client, confirmState, peer
let store, late = 0, answers, apps = []
const now = () => Date.now() + late
const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))
const reply = (status, data) => ({ ok: status < 400, status, json: async () => ({ success: status < 400, data, message: '서버 안내' }) })
const memory = () => { const map = new Map(); return { map, getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, String(value)), removeItem: (key) => map.delete(key) } }
const saved = () => JSON.parse(store.getItem(K.KEPT_KEY) ?? 'null')
const keys = () => K.kept.entries.map((entry) => entry.key)
const offline = () => new TypeError('Failed to fetch')

before(async () => {
  await startSsr()
  K = await load('features/auth/keptDrafts.mjs')
  auth = await load('features/auth/session.js')
  helper = await load('features/records/useKeptDraft.mjs')
  resend = await load('features/records/resend.mjs')
  client = await load('features/records/recordClient.mjs')
  ;({ confirmState } = await load('design-system/components/tbConfirm.js'))
  Object.assign(K.KEPT_FIELDS, { note: ['title', 'body', 'tags'], other: ['body'] })
  peer = new BroadcastChannel('timeflow.auth.v1')
  peer.unref?.()
})
after(async () => { for (const app of apps) app.unmount(); peer.close(); await stopSsr() })
beforeEach(async () => {
  for (const app of apps.splice(0)) app.unmount()
  auth.clearSession()
  answers = {}
  globalThis.fetch = async (url, options = {}) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, '')
    const body = options.body && JSON.parse(options.body)
    if (answers[path]) return answers[path](body, options)
    if (path === '/api/auth/login') { const id = body.email.split('@')[0]; return reply(200, { userId: id, email: body.email, nickname: id, role: 'USER', accessToken: id + '-a', refreshToken: id + '-r' + Math.random() }) }
    if (path === '/api/auth/refresh') return reply(401)
    if (path === '/api/auth/logout') return reply(200, {})
    return reply(401)
  }
  store = memory(); late = 0
  K.setupKept({ storage: store, now })
  auth.sessionNotice.ended = false
})
const login = (id = 'u1') => auth.login(id + '@example.test', 'password-1')
/** 요청이 401을 받고 갱신도 거절돼 로그인이 끝난다. */
const expire = () => auth.authorizedFetch('/api/any')
/** 새로 고침. 화면은 사라지고 저장소만 남는다. */
function reload() { for (const app of apps.splice(0)) app.unmount(); K.setupKept({ storage: store, now }) }

/** 화면을 그리지 않는 앱. 라우터의 나가기 확인까지 실제로 돈다. */
function mountRoutes(router) {
  const node = () => ({})
  const { createApp } = createRenderer({ createElement: node, createText: node, createComment: node, setText() {}, setElementText() {}, insert() {}, remove() {}, parentNode: node, nextSibling: () => null, patchProp() {} })
  const app = createApp({ render: () => h(RouterView) }).use(router)
  app.config.warnHandler = () => {}
  app.provide(ssrContextKey, {})
  app.mount({})
  return app
}
/** 제목·본문을 적는 화면. 새 입력(id 없음)은 같은 키로 다시 보내고, 있는 기록은 version으로 고친다. */
async function screen({ closed = false, id = closed ? undefined : null, path = '/notes', name = 'note', guard = false, ready = true, plain = false, send = async () => ({ id: 'n1', version: 1 }), amend = async (row) => row, exists = () => true, classify = (error) => resend.saveResult(error, { keyed: !plain }) } = {}) {
  const state = reactive({ id, ready, title: '', body: '', extra: '', version: 3, sentTo: [], fills: 0 })
  const sender = resend.createResender((body) => body)
  let kept
  const slot = () => kept?.slot.value ?? 'slot'
  const body = () => ({ title: state.title, body: state.body })
  const draft = () => {
    kept = helper.useKeptDraft(name, {
      id: () => state.id, path: () => path, label: () => state.title || '제목 없음', ready: () => state.ready, guard,
      read: () => (state.title || state.body ? { data: { ...body(), password: '비밀', extra: state.extra }, base: { version: state.version, title: '원본', email: 'x@y.z' }, sent: plain ? null : sender.pending(slot(), body()) } : null),
      fill(entry) {
        if (!exists(entry)) return 'gone'
        if (state.id === undefined) state.id = entry.key.includes(':new:') ? null : entry.key.split(':')[1]
        Object.assign(state, { title: entry.data.title, body: entry.data.body, version: entry.base.version })
        if (entry.sent) sender.restore(slot(), entry.sent)
        state.fills++
        return true
      },
    })
    return () => null
  }
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path, component: { setup: draft } }, { path: '/:p(.*)*', component: { render: () => null } }] })
  await router.push(path)
  const real = mountRoutes(router)
  apps.push(real)
  async function save() {
    const finish = kept.begin(plain ? null : sender.pending(slot(), body()))
    try {
      const row = plain ? await send(body()) : await sender.run(slot(), body(), { send: async (sent, key) => { state.sentTo.push([key, sent.title]); return send(sent, key) }, amend })
      finish('saved')
      return row
    } catch (error) {
      finish(classify(error))
      return error
    }
  }
  return { state, router, app: real, save, get kept() { return kept }, leave: () => { apps.splice(apps.indexOf(real), 1); real.unmount() } }
}

test('만료에서만 모은다. 이 창의 로그아웃, 창을 닫으며 로그아웃, 다른 창의 로그아웃, 탈퇴 신청 뒤에는 남지 않는다', async () => {
  const withdrawal = await load('features/account/withdrawal.mjs')
  const ends = {
    만료: expire,
    로그아웃: () => auth.logout(),
    '창을 닫음': async () => {
      let hide
      globalThis.window = { addEventListener: (type, run) => { if (type === 'pagehide') hide = run }, removeEventListener() {} }
      const undo = auth.beforeSignOut?.(() => new Promise(() => {}))
      try { void auth.logout(); await settle(); hide() } finally { undo?.(); delete globalThis.window }
    },
    '다른 창의 로그아웃': async () => { peer.postMessage({ type: 'logout', userId: 'u1' }); await settle(50) },
    '탈퇴 신청': async () => { answers['/api/user/withdrawal'] = () => reply(200, { closesAt: '2027-01-10T00:00:00Z' }); assert.equal(await withdrawal.requestWithdrawal('password-1'), null) },
  }
  for (const [name, end] of Object.entries(ends)) {
    await login()
    const view = await screen()
    view.state.title = '적던 글'
    if (name === '탈퇴 신청') K.collectKept('u1') // 앞서 보관된 것이 있을 때
    await end()
    assert.deepEqual([keys().length, Boolean(saved())], name === '만료' ? [1, true] : [0, false], name)
    view.leave()
    K.setupKept({ storage: (store = memory()), now })
  }
})

test('로그인이 이미 끝난 창도 같은 계정의 로그아웃 알림을 받으면 지우고, 다른 계정의 알림이면 둔다', async () => {
  await login()
  const view = await screen()
  view.state.title = '적던 글'
  await expire()
  assert.equal(auth.session.userId, undefined)
  peer.postMessage({ type: 'logout', userId: 'u2' }); await settle(50)
  assert.equal(keys().length, 1)
  peer.postMessage({ type: 'logout', userId: 'u1' }); await settle(50)
  assert.deepEqual([keys(), saved()], [[], null])
})

test('다른 계정으로 로그인하면 userId를 동기로 보는 쪽도 앞 계정의 항목을 한 번도 보지 못한다', async () => {
  await login()
  const view = await screen()
  view.state.title = '적던 글'
  await expire()
  view.leave()
  const [key] = keys()
  assert.deepEqual([K.takeKept(key), K.keptEntries()], [null, []], '로그인 전에는 주지 않는다')
  const seen = []
  const stop = watch(() => auth.session.userId, () => seen.push([K.kept.entries.length, K.takeKept(key), saved()]), { flush: 'sync' })
  await login('u2')
  stop()
  assert.deepEqual([seen, K.kept.notices.otherAccount], [[[0, null, null]], true])
})

test('같은 계정으로 로그인하면 불러오기가 끝난 뒤 옛 version으로 채우고, 저장할 때까지 항목이 남는다', async () => {
  await login()
  let view = await screen({ id: 'r1' })
  view.state.title = '적던 글'
  await expire()
  assert.equal(view.kept.wasKept(), true)
  reload()
  view = await screen({ id: 'r1', ready: false })
  Object.assign(view.state, { version: 9 })
  await nextTick()
  assert.equal(view.state.title, '', '로그인 전에는 채우지 않는다')
  await login(); await nextTick()
  assert.equal(view.state.title, '', '불러오는 중이거나 불러오지 못했으면 채우지 않는다')
  assert.equal(keys().length, 1)
  view.state.ready = true; await nextTick()
  assert.deepEqual([view.state.title, view.state.version, view.state.fills, view.kept.restored.value, view.kept.wasKept()], ['적던 글', 3, 1, true, false])
  assert.deepEqual([keys(), [...K.kept.filled]], [['note:r1'], ['note:r1']])
  await view.save(); await nextTick()
  assert.deepEqual([keys(), saved(), view.kept.restored.value, view.state.fills], [[], null, false, 1])
})

test('화면을 다시 만들지 않고 로그인해도 채운다. 입력을 비우지 않은 화면은 그대로 두고 채운 것으로 본다', async () => {
  for (const cleared of [true, false]) {
    await login()
    const view = await screen()
    view.state.title = '적던 글'
    await expire()
    if (cleared) view.state.title = ''
    await login(); await nextTick()
    assert.deepEqual([view.state.title, view.kept.restored.value, view.state.fills], ['적던 글', true, cleared ? 1 : 0])
    view.kept.discard(); await nextTick()
    assert.deepEqual([keys(), view.kept.restored.value], [[], false])
    view.leave(); auth.clearSession()
  }
})

test('이미 다른 글을 적은 화면은 덮어 채우지 않는다', async () => {
  await login()
  const view = await screen()
  view.state.title = '적던 글'
  await expire()
  view.state.title = '로그인 전에 새로 적은 글'
  await login(); await nextTick()
  assert.deepEqual([view.state.title, view.kept.restored.value, keys().length], ['로그인 전에 새로 적은 글', false, 1])
})

test('1시간이 지나면 읽을 때, 열 때, 타이머로 지운다', async (t) => {
  const put = () => { store.setItem(K.KEPT_KEY, JSON.stringify({ userId: 'u1', entries: [{ key: 'note:r1', path: '/notes', label: '글', at: now(), data: { title: '글' } }] })); K.setupKept({ storage: store, now }) }
  put(); late += K.KEPT_MS - 5000; K.setupKept({ storage: store, now })
  assert.equal(keys().length, 1)
  late += 5000; K.setupKept({ storage: store, now })
  assert.deepEqual([keys(), saved(), K.kept.notices.expired], [[], null, true])
  put(); K.keptAccount('u1'); assert.ok(K.takeKept('note:r1'))
  late += K.KEPT_MS
  assert.deepEqual([K.takeKept('note:r1'), keys()], [null, []])
  t.mock.timers.enable({ apis: ['setTimeout'] })
  put(); late += K.KEPT_MS; t.mock.timers.tick(K.KEPT_MS)
  assert.deepEqual([keys(), saved()], [[], null])
})

test('합계 200,000자를 넘는 항목과 던진 화면만 빠지고, 나머지는 보관되며 로그인 종료가 끝난다', async () => {
  await login()
  const big = await screen({ id: 'big' }), broken = K.registerKept({ key: () => 'note:x', path: () => '/', label: () => '', read() { throw new Error('화면 오류') } })
  big.state.title = 'ㄱ'.repeat(K.KEPT_MAX)
  await expire()
  assert.deepEqual([keys(), K.kept.notices.missed, auth.session.userId, auth.sessionNotice.ended], [[], true, undefined, true])
  await login()
  const small = await screen({ id: 'small' })
  small.state.title = '작은 글'
  await expire(); broken()
  assert.deepEqual(keys(), ['note:small'])
})

test('손대지 않은 화면은 빠지고 있던 항목은 남는다. 새 입력 둘은 따로, 같은 기록은 하나로 남는다', async () => {
  await login()
  const one = await screen(), two = await screen(), record = await screen({ id: 'r1' })
  one.state.title = '하나'; two.state.title = '둘'; record.state.title = '셋'
  await expire()
  assert.deepEqual([keys().length, new Set(keys()).size], [3, 3])
  await login(); record.state.title = '셋 고침'
  await expire()
  assert.deepEqual([keys().length, K.kept.entries.find((entry) => entry.key === 'note:r1').data.title], [3, '셋 고침'])
  reload()
  await screen()
  await login(); await expire()
  assert.equal(keys().length, 3, '새로 모은 것이 없으면 남는다')
})

test('담는 칸은 허용 목록뿐이고 base도 같다. 보낸 본문은 그대로 두되, 담지 않는 칸이 있으면 항목을 빼고 알린다', async () => {
  await login()
  const view = await screen({ send: async () => { throw offline() } })
  Object.assign(view.state, { title: '글', extra: '목록에 없는 칸' })
  await view.save()
  await expire()
  const [entry] = saved().entries
  assert.deepEqual([entry.data, entry.base, entry.sent.body], [{ title: '글', body: '' }, { version: 3, title: '원본' }, { title: '글', body: '' }])
  assert.doesNotMatch(store.getItem(K.KEPT_KEY), /비밀|x@y\.z|목록에 없는 칸|-r0/)
  K.setupKept({ storage: store = memory(), now })
  const stop = K.registerKept({ key: () => 'note:r2', path: () => '/', label: () => '글', read: () => ({ data: { title: '글' }, sent: { key: 'k', body: { items: [{ phoneNumber: '010' }] } } }) })
  view.leave(); K.collectKept('u1'); stop()
  assert.deepEqual([keys(), K.kept.notices.missed], [[], true])
})

test('허용 목록에는 비밀번호·코드·토큰·전화번호·이메일·파일 칸이 없다', () => {
  for (const [name, fields] of Object.entries(K.KEPT_FIELDS)) assert.equal(K.hasBanned(Object.fromEntries(fields.map((field) => [field, 1]))), false, name)
  for (const field of ['password', 'newPassword', 'code', 'refreshToken', 'phone', 'phoneNumber', 'email', 'fileIds', 'files', 'newpassword', 'verificationcode', 'PHONE', 'otp', 'OTP', 'passwd', 'mobile', 'tel', 'secret']) assert.equal(K.hasBanned({ a: [{ [field]: 1 }] }), true, field)
  for (const field of ['profile', 'title', 'body', 'barcodeless']) assert.equal(K.hasBanned({ [field]: 1 }), false, field)
})

test('보내는 중 만료된 생성은 키와 본문을 보관하고, 다시 로그인해 저장하면 처음 키로 하나만 생긴다', async () => {
  const rows = new Map()
  const send = async (body, key) => { if (!rows.has(key)) rows.set(key, { id: 'n' + (rows.size + 1), ...body }); return rows.get(key) }
  await login()
  let view = await screen({ send: async (body, key) => { await send(body, key); await expire(); throw offline() } })
  view.state.title = '새 글'
  await view.save()
  const [[key]] = view.state.sentTo
  assert.deepEqual([saved().entries[0].sent.key, saved().entries[0].sent.body.title], [key, '새 글'])
  reload()
  view = await screen({ send })
  await login(); await nextTick()
  assert.equal(view.state.title, '새 글')
  assert.equal((await view.save()).id, 'n1')
  assert.deepEqual([view.state.sentTo[0][0], rows.size, keys()], [key, 1, []])
})

test('늦게 성공한 요청은 보관분을 지운다. 보낸 뒤 고친 글은 남고, 고친 내용까지 저장해야 지운다', async () => {
  for (const plain of [false, true]) for (const edited of [false, true]) {
    await login()
    let release
    const view = await screen({ plain, send: () => new Promise((resolve) => { release = () => resolve({ id: 'n1' }) }) })
    view.state.title = '새 글'
    const saving = view.save()
    await settle()
    if (edited) view.state.title = '더 고친 글'
    await expire()
    assert.deepEqual([K.kept.entries[0].maybeSaved, Boolean(K.kept.entries[0].sent)], [plain, !plain])
    release(); await saving
    assert.equal(keys().length, edited ? 1 : 0, `키 없음 ${plain}, 고침 ${edited}`)
    view.leave()
    K.setupKept({ storage: store = memory(), now })
  }
  // 기록 저장소가 답을 버리는 만료 뒤에도 멱등 키로 지운다(나누기 포함)
  for (const make of [(api) => api.create({ title: '글' }, { idempotencyKey: 'k9' }), (api) => api.split({ id: 's1' }, { version: 1 }, { idempotencyKey: 'k9' })]) for (const edited of [false, true]) {
    let release
    const api = client.createRecordClient({ request: () => new Promise((resolve) => { release = () => resolve({ id: 's1', version: 1 }) }), path: '/api/schedules' })
    const running = make(api)
    const stop = K.registerKept({ key: () => 'note:new:1', path: () => '/', label: () => '글', read: () => ({ data: { title: '글' }, sent: { key: 'k9', body: { title: '글' }, edited, unsure: false } }) })
    K.collectKept('u1'); stop()
    release(); await running
    assert.equal(keys().length, edited ? 1 : 0)
    K.setupKept({ storage: store = memory(), now })
  }
})

test('401로 거절된 첫 요청은 보냈다는 표시를 지우고, 결과를 모른 적이 있으면 그대로 둔다', async () => {
  for (const plain of [false, true]) for (const unsure of [false, true]) {
    await login()
    let mode = unsure ? 'lost' : 'refused'
    const send = async () => { if (mode === 'lost') { mode = 'refused'; throw offline() } if (mode === 'ok') return { id: 'n1' }; await expire(); throw Object.assign(new Error('로그인 만료'), { status: 401 }) }
    let view = await screen({ plain, send })
    view.state.title = '새 글'
    if (unsure) await view.save()
    await view.save()
    const [entry] = K.kept.entries
    assert.deepEqual([Boolean(entry.sent), entry.maybeSaved], [!plain && unsure, plain && unsure], `키 없음 ${plain}, 모름 ${unsure}`)
    const first = view.state.sentTo[0]?.[0]
    reload()
    mode = 'ok'
    view = await screen({ plain, send })
    await login(); await nextTick()
    assert.deepEqual([view.state.title, view.kept.maybeSaved.value], ['새 글', plain && unsure])
    await view.save()
    if (!plain) assert.equal(view.state.sentTo[0][0] === first, unsure)
    assert.deepEqual(keys(), [])
    view.leave()
  }
})

test('기록 저장소를 거친 저장도 거절·늦은 성공·모름을 가려 보관분을 정리한다', async () => {
  const { useRecordCollection } = await load('features/records/useRecordCollection.mjs')
  const refused = Object.assign(new Error('로그인 만료'), { status: 401 })
  // [이름, 키 없음, 보낸 뒤 고침, 실패, 남는 항목 수, 보냈다는 표시]
  for (const [name, plain, edited, error, left, marked] of [
    ['키 있는 401', false, false, refused, 1, false], ['키 없는 401', true, false, refused, 1, false],
    ['키 없는 늦은 성공', true, false, null, 0], ['키 없는 늦은 성공 뒤 고침', true, true, null, 1, true],
    ['키 있는 늦은 성공', false, false, null, 0], ['키 있는 늦은 성공 뒤 고침', false, true, null, 1, true],
    ['끊김', true, false, offline(), 1, true],
  ]) {
    await login()
    let answer
    const request = (path, options) => (options?.method === 'POST' ? new Promise((resolve, reject) => { answer = () => (error ? reject(error) : resolve({ id: 'n1', version: 1 })) }) : Promise.resolve({ items: [], total: 0 }))
    const rows = useRecordCollection(client.createRecordClient({ request, path: '/api/notes', paged: true }), { owner: () => auth.session.userId })
    const view = await screen({ plain, classify: (cause) => resend.saveResult(cause, { keyed: !plain }), send: (body, idempotencyKey) => rows.create(body, { idempotencyKey }) })
    view.state.title = '새 글'
    const saving = view.save()
    await settle()
    if (edited) view.state.title = '더 고친 글'
    await expire()
    answer()
    assert.equal((await saving).kind, 'stale', name)
    assert.equal(keys().length, left, name)
    if (left) assert.equal(Boolean(K.kept.entries[0].sent || K.kept.entries[0].maybeSaved), marked, name)
    view.leave()
    K.setupKept({ storage: store = memory(), now })
  }
})

test('로그인하지 않은 상태의 저장은 보관분을 지우지 않는다', async () => {
  await login()
  const view = await screen()
  view.state.title = '적던 글'
  await expire()
  await view.save()
  assert.equal(keys().length, 1)
})

test('창이 닫힌 화면은 항목이 하나면 열어 채우고, 여럿이면 고른 것을 채운다. 지워진 기록은 채우지 않고 표시한다', async () => {
  await login()
  const [a, b] = [await screen({ id: 'r1' }), await screen({ id: 'r2' })]
  a.state.title = '하나'; b.state.title = '둘'
  await expire()
  reload()
  let view = await screen({ closed: true })
  await login(); await nextTick()
  assert.deepEqual([view.state.id, view.state.fills], [undefined, 0])
  assert.equal(K.openKept('note:r2'), '/notes'); await nextTick()
  assert.deepEqual([view.state.id, view.state.title, K.kept.opening], ['r2', '둘', ''])
  K.dropKept('note:r2'); view.leave()
  view = await screen({ closed: true }); await nextTick()
  assert.deepEqual([view.state.id, view.state.title], ['r1', '하나'])
  view.leave()
  view = await screen({ closed: true, exists: () => false }); await nextTick()
  assert.deepEqual([view.state.fills, K.kept.entries[0].gone, keys()], [0, true, ['note:r1']])
})

test('앱·데스크톱은 저장소에 쓰지 않고, 웹에서 쓰지 못하면 메모리에 둔다', async () => {
  for (const [name, options] of Object.entries({ 앱: { storage: store, persistent: false }, '쓰기 실패': { storage: { ...memory(), setItem() { throw new Error('QuotaExceededError') } } } })) {
    K.setupKept({ ...options, now })
    await login()
    const view = await screen()
    view.state.title = '적던 글'
    await expire()
    assert.deepEqual([keys().length, store.map.size, K.kept.persistent], [1, 0, false], name)
    view.leave(); auth.clearSession()
  }
})

test('깨진 보관분은 없는 것으로 보고, 가장 최근 항목의 주소를 준다', () => {
  for (const broken of ['{', '[]', '{"userId":"u1","entries":[{"key":1}]}', '{"entries":[]}']) {
    store.setItem(K.KEPT_KEY, broken); K.setupKept({ storage: store, now })
    assert.deepEqual([keys(), K.kept.userId, K.keptPath()], [[], '', ''])
  }
  const row = (key, path, at) => ({ key, path, label: '글', at, data: {} })
  store.setItem(K.KEPT_KEY, JSON.stringify({ userId: 'u1', entries: [row('note:1', '/a', now()), row('note:2', '/b', now() - 5)] }))
  K.setupKept({ storage: store, now })
  assert.equal(K.keptPath(), '/a')
})

test('나가기 확인은 이 도우미가 달고, 보관됐거나 이 창에서 로그아웃했으면 묻지 않는다. 버리면 항목도 지운다', async () => {
  await login()
  let view = await screen({ guard: true })
  view.state.title = '적던 글'
  const go = async (answer) => { const moving = view.router.push('/other'); await settle(); const asked = confirmState.open; if (asked) confirmState.resolve(answer); await moving; return [asked, view.router.currentRoute.value.path] }
  assert.deepEqual(await go(false), [true, '/notes'])
  await expire()
  assert.deepEqual(await go(), [false, '/other'], '보관됐으면 묻지 않는다')
  assert.equal(keys().length, 1)
  await login(); await view.router.push('/notes'); await nextTick()
  assert.equal(view.state.title, '적던 글')
  assert.deepEqual([await go(true), keys()], [[true, '/other'], []])
  view.leave()
  view = await screen({ guard: true })
  view.state.title = '적던 글'
  await auth.logout()
  assert.deepEqual(await go(), [false, '/other'])
})

test('채운 뒤 고쳐 저장하면 처음 요청을 확인하고 고친 내용까지 저장돼야 항목을 지운다', async () => {
  let broken = true
  const amended = [], options = { send: async (body) => ({ id: 'n1', ...body }), amend: async (row, body) => { amended.push(body.title); if (broken) throw offline(); return { ...row, ...body } } }
  await login()
  const first = await screen({ send: async () => { throw offline() } })
  first.state.title = '새 글'
  await first.save()
  await expire(); reload()
  const view = await screen(options)
  await login(); await nextTick()
  view.state.title = '고친 글'
  await view.save()
  assert.deepEqual([keys().length, amended], [1, ['고친 글']])
  broken = false
  await view.save()
  assert.deepEqual([keys(), amended, new Set(view.state.sentTo.map(([key]) => key)).size], [[], ['고친 글', '고친 글'], 1])
})

test('한 화면에 도우미가 여럿이어도 나갈 때 한 번만 묻고, 버리면 모두 지운다', async () => {
  await login()
  let asked = 0
  const stop = watch(() => confirmState.open, (open) => { if (open) { asked++; queueMicrotask(() => confirmState.resolve(true)) } }, { flush: 'sync' })
  const parts = ['note', 'other'], texts = reactive({ note: '하나', other: '둘' }), drafts = []
  const setup = () => { for (const name of parts) drafts.push(helper.useKeptDraft(name, { id: () => null, path: () => '/two', label: () => name, guard: true, read: () => (texts[name] ? { data: { body: texts[name] } } : null), fill: () => true })); return () => null }
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/two', component: { setup } }, { path: '/:p(.*)*', component: { render: () => null } }] })
  await router.push('/two')
  const app = mountRoutes(router)
  K.collectKept('u1')
  assert.equal(keys().length, 2)
  await router.push('/other')
  stop()
  assert.deepEqual([asked, router.currentRoute.value.path, keys()], [1, '/other', []])
  apps.push(app)
})

test('로그인이 끝나 비워진 화면의 새 글은 앞 글과 다른 기록이 되고, 이어 적거나 다시 저장한 글은 한 기록이 된다', async () => {
  for (const [name, next, titles] of [['비워진 뒤의 새 글', '둘째 글', ['첫 글', '둘째 글']], ['같은 글', '첫 글', ['첫 글']], ['보낸 뒤 고친 글', '첫 글 고침', ['첫 글 고침']]]) {
    const { useRecordCollection } = await load('features/records/useRecordCollection.mjs')
    const made = new Map()
    let answer
    const request = (path, options) => {
      if (options?.method !== 'POST') return Promise.resolve({ items: [], total: 0 })
      const key = options.headers['Idempotency-Key'], reply = () => { if (!made.has(key)) made.set(key, { id: 'n' + (made.size + 1), version: 1, ...JSON.parse(options.body) }); return made.get(key) }
      return answer ? Promise.resolve(reply()) : new Promise((resolve) => { answer = () => resolve(reply()) })
    }
    await login()
    const rows = useRecordCollection(client.createRecordClient({ request, path: '/api/notes', paged: true }), { owner: () => auth.session.userId })
    const view = await screen({ send: (body, idempotencyKey) => rows.create(body, { idempotencyKey }), amend: async (row, body) => { for (const each of made.values()) if (each.id === row.id) Object.assign(each, body); return row } })
    view.state.title = '첫 글'
    const saving = view.save()
    await settle()
    if (name === '보낸 뒤 고친 글') view.state.title = next
    await expire()
    if (name === '비워진 뒤의 새 글') view.state.title = ''
    await nextTick()
    answer(); await saving
    await login(); await nextTick()
    view.state.title = next
    await view.save()
    assert.deepEqual([...made.values()].map((row) => row.title), titles, name)
    view.leave()
  }
})

test('만료된 뒤 이어 적은 글이 있으면 떠날 때 묻고, 버려도 처음 보관한 글은 다시 채워진다', async () => {
  await login()
  const view = await screen({ guard: true })
  view.state.title = '글'
  await expire()
  assert.equal(view.kept.wasKept(), true)
  view.state.title = '글 이어서'
  assert.equal(view.kept.wasKept(), false)
  const moving = view.router.push('/other'); await settle()
  assert.equal(confirmState.open, true)
  confirmState.resolve(true); await moving
  assert.equal(keys().length, 1)
  view.state.title = ''
  await login(); await view.router.push('/notes'); await nextTick()
  assert.equal(view.state.title, '글')
})

test('채우지 않은 보관분은 같은 기록의 저장·버리기에 지워지지 않고, 열기는 묻고 나서 채운다', async () => {
  for (const act of ['save', 'discard', 'open']) {
    await login()
    let view = await screen({ id: 'n7' })
    view.state.title = '보관한 긴 글'
    await expire(); reload()
    view = await screen({ id: 'n7', ready: false })
    await login()
    view.state.title = '짧은 글'; view.state.ready = true; await nextTick()
    assert.equal(view.kept.restored.value, false)
    if (act === 'save') await view.save()
    if (act === 'discard') view.kept.discard()
    if (act === 'open') {
      for (const yes of [false, true]) {
        K.openKept('note:n7'); await settle()
        assert.equal(confirmState.open, true)
        confirmState.resolve(yes); await settle()
        assert.deepEqual([view.state.title, view.kept.restored.value], yes ? ['보관한 긴 글', true] : ['짧은 글', false])
      }
    }
    assert.deepEqual(keys(), ['note:n7'], act)
    view.leave(); K.setupKept({ storage: store = memory(), now }); auth.clearSession()
  }
})

test('채운 화면에서 다른 보관분을 열면 묻고 나서 바꾸고, 앞 항목은 줄로 남는다', async () => {
  store.setItem(K.KEPT_KEY, JSON.stringify({ userId: 'u1', entries: ['a', 'b'].map((at, i) => ({ key: 'note:new:' + at, path: '/' + at, label: at, at: now() + i, data: { title: at, body: '' }, base: { version: 1 } })) }))
  K.setupKept({ storage: store, now })
  const view = await screen({ path: '/a' })
  await login(); await nextTick()
  assert.equal(view.state.title, 'a')
  for (const yes of [false, true]) {
    K.openKept('note:new:b'); await settle()
    assert.equal(confirmState.open, true)
    confirmState.resolve(yes); await settle()
    assert.deepEqual([view.state.title, K.kept.filled], yes ? ['b', ['note:new:b']] : ['a', ['note:new:a']])
  }
  await view.save()
  assert.deepEqual(keys(), ['note:new:a'])
})

test('줄의 열기는 버릴지 한 번만 묻고 고른 글을 채운다. 남기를 고르면 적던 글이 그대로다', async () => {
  for (const [guard, path] of [[true, '/notes?d=b'], [false, '/notes?d=b'], [true, '/other']]) {
    store.setItem(K.KEPT_KEY, JSON.stringify({ userId: 'u1', entries: [{ key: 'note:new:b', path, label: 'b', at: now(), data: { title: '보관한 글', body: '' }, base: { version: 1 } }] }))
    K.setupKept({ storage: store, now })
    const view = await screen({ guard, ready: false })
    await login()
    view.state.title = '적던 글'; view.state.ready = true; await nextTick()
    const at = () => view.router.currentRoute.value.fullPath
    for (const yes of [false, true]) {
      let asked = 0
      const opening = helper.openWaiting('note:new:b', view.router)
      await settle()
      while (confirmState.open) { asked++; confirmState.resolve(yes); await settle() }
      await opening; await nextTick()
      assert.equal(asked, 1, `${guard} ${path} ${yes}`)
      if (!yes) assert.deepEqual([view.state.title, at(), K.kept.opening], ['적던 글', guard ? '/notes' : path, ''])
      else if (path === '/other') assert.deepEqual([at(), K.kept.opening, keys()], [path, 'note:new:b', ['note:new:b']])
      else assert.deepEqual([view.state.title, at(), K.kept.filled], ['보관한 글', path, ['note:new:b']])
    }
    view.leave(); auth.clearSession()
  }
})

test('채운 글을 고치다 다시 만료되면, 로그인하지 않은 채 버려도 보관한 글은 남아 다시 채워진다', async () => {
  await login()
  const view = await screen()
  view.state.title = '글'
  await expire(); view.state.title = ''; await login(); await nextTick()
  assert.deepEqual([view.state.title, view.kept.restored.value], ['글', true])
  view.state.title = '글 고침'
  await expire()
  view.state.title = '글 고침 이어서'
  view.kept.discard(); view.state.title = ''; await nextTick()
  assert.equal(keys().length, 1)
  await login(); await nextTick()
  assert.deepEqual([view.state.title, view.kept.restored.value, keys().length], ['글 고침', true, 1])
})

test('로그인이 끝난 뒤에도 남은 화면에서 이어 적은 글을 저장하거나 버리면, 그 화면에서 보관한 항목도 지운다', async () => {
  for (const id of [null, 'n7']) for (const act of ['save', 'discard']) {
    await login()
    const view = await screen({ id })
    view.state.title = '글'
    await expire()
    view.state.title = '글 이어서'; await nextTick()
    assert.equal(keys().length, 1)
    await login(); await nextTick()
    assert.deepEqual([view.state.title, keys().length], ['글 이어서', 1])
    if (act === 'save') await view.save()
    else view.kept.discard()
    assert.deepEqual(keys(), [], `${id} ${act}`)
    view.leave(); auth.clearSession()
  }
})

test('로그인이 끝나 비워졌거나 다른 기록에 다녀온 화면에 새로 적은 글을 저장해도, 앞에서 보관한 항목은 남는다', async () => {
  for (const moved of [false, true]) {
    await login()
    const view = await screen({ id: 'n7' })
    view.state.title = '보관한 글'
    await expire()
    if (moved) view.state.title = '보관한 글 이어서'
    else { view.state.title = ''; view.state.ready = false }
    await nextTick()
    await login()
    if (moved) { Object.assign(view.state, { id: 'n8', title: '', ready: false }); await nextTick(); view.state.id = 'n7'; await nextTick() }
    view.state.title = '새 글'; view.state.ready = true; await nextTick()
    await view.save()
    assert.deepEqual([view.kept.restored.value, keys()], [false, ['note:n7']], `${moved}`)
    view.leave(); K.setupKept({ storage: store = memory(), now }); auth.clearSession()
  }
})

test('담을 칸이 정해지지 않았거나 남는 칸이 없으면 보관하지 못했다고 알린다', () => {
  for (const [key, data] of [['없는이름:1', { title: '글' }], ['note:1', { unknown: '글' }]]) {
    K.setupKept({ storage: store = memory(), now })
    const stop = K.registerKept({ key: () => key, path: () => '/', label: () => '글', read: () => ({ data }) })
    K.collectKept('u1'); stop()
    assert.deepEqual([keys(), K.endNotices(false, { ended: true })], [[], ['keptMissed', 'sessionEnded']])
  }
})

test('화면에 채운 항목만 기한이 지나면 지웠다고 알리지 않는다', () => {
  store.setItem(K.KEPT_KEY, JSON.stringify({ userId: 'u1', entries: [{ key: 'note:r1', path: '/', label: '글', at: now(), data: { title: '글' } }] }))
  K.setupKept({ storage: store, now }); K.keptAccount('u1'); K.kept.filled.push('note:r1')
  late += K.KEPT_MS; K.keptAccount('u1')
  assert.deepEqual([keys(), K.kept.notices.expired], [[], false])
})

test('주소의 # 뒤만 바뀌는 이동에서는 묻지 않고, 기록을 고르는 질의가 바뀌면 묻는다', async () => {
  await login()
  const view = await screen({ guard: true })
  view.state.title = '적던 글'
  await view.router.push('/notes#part')
  assert.deepEqual([Boolean(confirmState.open), view.router.currentRoute.value.fullPath], [false, '/notes#part'])
  const moving = view.router.push('/notes?id=2'); await settle()
  assert.equal(confirmState.open, true)
  confirmState.resolve(false); await moving
  assert.equal(view.router.currentRoute.value.fullPath, '/notes#part')
})
