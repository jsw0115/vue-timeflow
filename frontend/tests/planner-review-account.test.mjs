// 플래너 회고가 로그인하면 계정에, 로그아웃이면 이 브라우저에 저장되고 서로 섞이거나 덮어쓰지 않는지 검사한다(IMP-045).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import vue from '@vitejs/plugin-vue'
import { nextTick, ref } from 'vue'
import { EN } from '../src/features/i18n/dictionary.mjs'
import { createReviewStore } from '../src/features/records/reviewStore.mjs'

const settle = () => new Promise((resolve) => setTimeout(resolve, 5))
const fail = (status) => Object.assign(new Error('실패'), status ? { status } : {})
const DAY = '2026-12-22'

/** 계정별 회고를 서버처럼 다룬다. version 없이 이미 있는 회고를 저장하면 409다. block()은 다음 응답을 붙잡는다. */
function fakeServer(owner) {
  const accounts = new Map(), sent = [], broken = { list: 0, get: 0, put: 0 }
  let hold = null
  const rows = () => accounts.get(owner.value) ?? accounts.set(owner.value, new Map()).get(owner.value)
  async function request(path, options = {}) {
    const method = options.method ?? 'GET', mine = rows()
    const id = path.split('?')[0].split('/')[4]
    const body = options.body ? JSON.parse(options.body) : undefined
    sent.push({ method, path, body })
    if (hold) await hold
    if (method === 'GET' && !id) { if (broken.list) throw fail(broken.list < 0 ? 0 : broken.list); return { items: [...mine.values()], total: mine.size } }
    if (method === 'GET') { if (broken.get) throw fail(broken.get < 0 ? 0 : broken.get); if (!mine.has(id)) throw fail(404); return { ...mine.get(id) } }
    if (broken.put) throw fail(broken.put < 0 ? 0 : broken.put)
    const row = mine.get(id)
    if (row && row.version !== body.version) throw fail(409)
    const { version, ...fields } = body
    const saved = { ...fields, id, date: id, version: (row?.version ?? 0) + 1, createdAt: '2026-12-01T00:00:00Z' }
    mine.set(id, saved)
    return { ...saved }
  }
  return { request, sent, broken, rows, seed: (user, id, body, version = 1) => (accounts.get(user) ?? accounts.set(user, new Map()).get(user)).set(id, { id, date: id, body, version, createdAt: '2026-12-01T00:00:00Z' }), block() { let open; hold = new Promise((resolve) => { open = () => { hold = null; resolve() } }); return open } }
}
function open(user = null, localRows = []) {
  const owner = ref(user), server = fakeServer(owner), local = ref(localRows)
  const store = createReviewStore({ local, request: server.request, owner: () => owner.value })
  return { owner, server, local, store }
}

test('로그아웃 상태의 회고는 이 브라우저 목록에만 저장된다', async () => {
  const { store, server, local } = open()
  await store.save(DAY, ' 로컬 회고 ')
  await store.save(DAY, '고친 회고', store.find(DAY))
  assert.deepEqual(local.value, [{ id: DAY, title: `${DAY} 플래너 회고`, body: '고친 회고', at: DAY }])
  assert.deepEqual(server.sent, [])
})

test('로그인하면 계정에 저장하고 로컬 회고는 보이지도 바뀌지도 않는다', async () => {
  const mine = [{ id: DAY, title: `${DAY} 플래너 회고`, body: '로컬 회고', at: DAY }]
  const { store, server, local, owner } = open(null, mine)
  owner.value = 'a'
  assert.equal(store.find(DAY), undefined, '불러오는 동안에도 로컬 회고를 보이지 않는다')
  await settle()
  assert.equal(store.find(DAY), undefined)
  await store.save(DAY, '계정 회고')
  assert.deepEqual(server.sent.at(-1), { method: 'PUT', path: `/api/planner/reviews/${DAY}`, body: { body: '계정 회고' } }, 'title처럼 서버가 받지 않는 필드는 보내지 않는다')
  assert.deepEqual(store.find(DAY), { id: DAY, title: `${DAY} 플래너 회고`, body: '계정 회고', at: DAY, version: 1 }, '색인 날짜(at)는 저장한 시각이 아니라 회고 날짜다')
  await store.save(DAY, '두 번째', store.find(DAY))
  assert.equal(server.sent.at(-1).body.version, 1)
  assert.equal(store.list.value.length, 1)
  owner.value = null
  assert.equal(store.find(DAY).body, '로컬 회고')
  assert.equal(local.value.length, 1)
})

test('창을 연 뒤 다른 기기에서 고쳤으면 덮어쓰지 않고 최신 값을 준다. 다시 눌러도 덮어쓰지 않는다', async () => {
  const { store, server } = open('a')
  server.seed('a', DAY, '처음')
  await store.reload()
  const base = { ...store.find(DAY) }
  server.seed('a', DAY, '다른 기기', 2)
  for (let i = 0; i < 2; i++) await assert.rejects(store.save(DAY, '내 입력', base), (error) => error.kind === 'conflict' && error.latest.body === '다른 기기' && error.latest.version === 2)
  assert.equal(server.rows().get(DAY).body, '다른 기기')
  await store.save(DAY, '내 입력', store.find(DAY))
  assert.equal(server.rows().get(DAY).body, '내 입력')
})

test('목록에 없던 회고를 다른 기기가 먼저 만들었어도 충돌로 알리고 목록에 넣는다', async () => {
  const { store, server } = open('a')
  await settle()
  server.seed('a', DAY, '다른 기기')
  await assert.rejects(store.save(DAY, '내 입력'), (error) => error.kind === 'conflict' && error.latest.body === '다른 기기')
  assert.equal(store.find(DAY).body, '다른 기기')
})

test('다른 날짜로 바꿔 저장하면 앞 날짜의 version을 보내지 않는다', async () => {
  const { store, server } = open('a')
  server.seed('a', DAY, '처음'); server.seed('a', '2026-12-21', '어제')
  await store.reload()
  await assert.rejects(store.save('2026-12-21', '내 입력', store.find(DAY)), (error) => error.kind === 'conflict' && error.latest.body === '어제')
  assert.equal(server.sent.findLast((entry) => entry.method === 'PUT').body.version, undefined)
})

test('충돌한 회고의 최신 값을 못 읽으면 unread로 알리고, 다시 부르면 저장하지 않고 최신 값부터 읽는다', async () => {
  const { store, server } = open('a')
  await settle()
  server.seed('a', DAY, '다른 기기')
  server.broken.get = 503
  await assert.rejects(store.save(DAY, '내 입력'), (error) => error.kind === 'unread')
  const puts = () => server.sent.filter((entry) => entry.method === 'PUT').length
  assert.equal(puts(), 1)
  server.broken.get = 0
  await assert.rejects(store.save(DAY, '내 입력'), (error) => error.kind === 'conflict' && error.latest.body === '다른 기기')
  assert.equal(puts(), 1)
})

test('저장이 실패하면 목록을 바꾸지 않고 오류를 넘긴다', async () => {
  const { store, server } = open('a')
  await settle()
  server.broken.put = -1
  await assert.rejects(store.save(DAY, '내 입력'), (error) => error.kind === 'network')
  assert.equal(store.find(DAY), undefined)
})

test('계정이 바뀌면 앞 계정 회고가 바로 사라지고 늦은 응답은 버린다', async () => {
  const { store, server, owner, local } = open('a')
  server.seed('a', DAY, 'A의 회고')
  await store.reload()
  const base = { ...store.find(DAY) }
  const release = server.block()
  const saving = store.save(DAY, 'A의 수정', base)
  owner.value = 'b'
  assert.deepEqual(store.list.value, [])
  release()
  await assert.rejects(saving, (error) => error.kind === 'stale')
  await settle()
  assert.deepEqual(store.list.value, [])
  owner.value = null
  await nextTick()
  await assert.rejects(store.save(DAY, 'A의 수정', base), (error) => error.kind === 'stale', '로그아웃한 뒤 계정 회고를 이 브라우저에 쓰지 않는다')
  assert.deepEqual(local.value, [])
})

/* ---------- 작성 창과 하루 화면 ---------- */
const src = (file) => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
async function withApp(run) {
  const names = ['localStorage', 'sessionStorage', 'fetch'], originals = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name))
  const disk = new Map(), tab = new Map(), calls = []
  const storage = (map) => ({ getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: (key) => map.delete(key) })
  const reply = { put: () => ({ status: 200, data: { id: DAY, date: DAY, body: '서버 회고', version: 1 } }) }
  const define = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
  define('localStorage', storage(disk)); define('sessionStorage', storage(tab))
  define('fetch', async (url, options = {}) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, '')
    calls.push({ path, method: options.method ?? 'GET', body: options.body })
    const { status, data } = options.method === 'PUT' ? reply.put() : { status: 200, data: path.startsWith('/api/tasks') ? [] : { items: [], total: 0 } }
    return new Response(JSON.stringify({ success: status < 400, data, message: '실패' }), { status, headers: { 'Content-Type': 'application/json' } })
  })
  const vite = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), configFile: false, plugins: [vue()], optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' })
  try { await run({ load: (file) => vite.ssrLoadModule('/src/' + file), disk, calls, reply }) } finally {
    await vite.close()
    names.forEach((name, i) => (originals[i] ? Object.defineProperty(globalThis, name, originals[i]) : delete globalThis[name]))
  }
}

test('작성 창은 회고를 계정에 저장하고 성공 응답을 받은 뒤에만 끝난다', () => withApp(async ({ load, disk, calls, reply }) => {
  const { savePostDraft, makePostDraft, postStorageMode } = await load('store/postComposer.js')
  const { session } = await load('features/auth/session.js')
  assert.equal(postStorageMode('회고'), 'local')
  session.userId = 'u1'
  await settle()
  assert.equal(postStorageMode('회고'), 'server')
  const draft = { ...makePostDraft('회고'), date: DAY, body: '계정 회고' }
  assert.equal(await savePostDraft('회고', draft), true)
  assert.equal(calls.filter((call) => call.method === 'PUT').length, 1)
  reply.put = () => ({ status: 503 })
  await assert.rejects(savePostDraft('회고', { ...draft, body: '실패할 회고', base: { id: DAY, version: 1 } }))
  assert.equal(JSON.parse(calls.findLast((call) => call.method === 'PUT').body).version, 1, '창을 열 때 본 version을 보낸다')
  assert.ok(![...disk.values()].some((value) => /계정 회고|서버 회고|실패할 회고/.test(value)))
}))

test('작성 창은 회고 충돌을 비교해 고르게 하고, 로그아웃하면 앞 계정 회고를 비운다', () => {
  const composer = src('components/PostComposer.vue')
  assert.match(composer, /<ConflictCompare v-if="reviewConflict"[^>]*@keep-mine="keepMyReview" @use-latest="useLatestReview" \/>/)
  assert.match(composer, /watch\(\(\) => session\.userId, \(_, before\) => \{/)
})

test('하루 화면은 회고를 불러오는 중·실패를 알리고 그동안 "회고 작성"을 보이지 않는다', () => {
  const daily = src('views/planner/PlannerDailyView.vue')
  assert.match(daily, /<ListLoadState :store="reviewStore" loading="회고를 불러오는 중이에요\." failed="회고를 불러오지 못했어요\. 연결을 확인하고 다시 시도해 주세요\." \/>/)
  assert.match(daily, /<template v-if="!listPending\(reviewStore\)">[\s\S]*회고 작성/)
  for (const text of ['회고를 불러오는 중이에요.', '회고를 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.', '이 날짜에 이미 저장한 회고가 있어요']) assert.ok(text in EN, text)
})

test('로컬 회고를 옮길 때 같은 날짜가 계정에 있으면 둘 다 그대로 두고, 같은 내용이면 옮긴 것으로 끝낸다', async () => {
  const rows = ['2026-12-19', '2026-12-20', '2026-12-21'].map((id) => ({ id, title: `${id} 플래너 회고`, body: '로컬 ' + id, at: id }))
  const { store, server, local } = open('a', rows)
  server.seed('a', '2026-12-20', '계정 회고'); server.seed('a', '2026-12-21', '로컬 2026-12-21')
  await store.reload()
  const entry = store.migrationEntry({ label: '회고' })
  assert.deepEqual(rows.map((row) => entry.overlaps(row)), [false, true, false])
  await entry.adopt(local.value[0])
  assert.equal(server.rows().get('2026-12-19').body, '로컬 2026-12-19')
  await entry.adopt(local.value.at(-1))
  assert.deepEqual(local.value.map((row) => row.id), ['2026-12-20'])
  await assert.rejects(entry.adopt(local.value[0]), (error) => error.kind === 'kept')
  assert.equal(server.rows().get('2026-12-20').body, '계정 회고')
  assert.equal(local.value.length, 1)
  const localMigrationKinds = src('store/migration.js')
  assert.match(localMigrationKinds, /reviewStore\.migrationEntry\(\{ label: '회고' \}\)/)
  assert.match(localMigrationKinds, /canvasMigration,/)
  assert.ok(entry.keptText in EN)
})

test('앞 계정에서 못 읽은 충돌이 다음 계정의 같은 날짜 저장을 막지 않는다', async () => {
  const { store, server, owner } = open('a')
  server.seed('a', DAY, '남의 회고', 2)
  server.broken.get = 500
  await assert.rejects(store.save(DAY, '내 회고'), { kind: 'unread' })
  server.broken.get = 0
  owner.value = 'b'; await settle()
  await store.save(DAY, 'B의 회고')
  assert.equal(server.rows().get(DAY).body, 'B의 회고')
})
test('같은 회고를 저장하는 중에 다시 저장하면 응답 전에 저장했다고 하지 않는다', async () => {
  const { store, server } = open('a')
  await settle()
  const release = server.block(), first = store.save(DAY, '회고')
  await assert.rejects(store.save(DAY, '회고'), { kind: 'busy' })
  release(); await first
  assert.equal(store.find(DAY).body, '회고')
})

test('앞 계정의 저장이 끝나기 전에 계정이 바뀌어도 같은 날짜를 저장할 수 있다', async () => {
  const { store, server, owner } = open('a')
  await settle()
  const release = server.block(), first = store.save(DAY, 'A의 회고').catch((error) => error)
  owner.value = 'b'
  assert.equal(store.isPending({ id: DAY }), false)
  const second = store.save(DAY, 'B의 회고')
  // 앞 계정의 늦은 결과가 지금 계정의 겹친 저장 보호를 풀지 않는다
  await assert.rejects(store.save(DAY, 'B의 다른 회고'), { kind: 'busy' })
  release(); await first; await second
  assert.equal(store.find(DAY).body, 'B의 회고')
  assert.equal(store.isPending({ id: DAY }), false)
})
test('앞 계정으로 돌아오면 그 계정의 진행 중 저장과 겹치지 않게 막는다', async () => {
  const { store, server, owner } = open('a')
  await settle()
  const release = server.block(), first = store.save(DAY, 'A의 회고').catch((error) => error)
  owner.value = 'b'; owner.value = 'a'
  await assert.rejects(store.save(DAY, 'A의 다른 회고'), { kind: 'busy' })
  release(); await first
})
