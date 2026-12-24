// 로그인 계정의 기록이 검색·태그 색인을 거쳐 브라우저 저장소에 남지 않는지, 검색과 로그아웃 상태의 저장은 그대로인지 검사한다(IMP-044).
import test, { before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { createServer, createServerModuleRunner } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath } from 'node:url'
import { effectScope, nextTick, watch } from 'vue'

const KEY = 'timeflow.demo.v1.post-index'
const SECRET = '계정에만 있는 본문'
const disk = new Map(), writes = [], tab = new Map()
const originals = {}
let server
const storage = (map, log) => ({
  getItem: (key) => map.get(key) ?? null,
  setItem: (key, value) => { map.set(key, value); log?.push({ key, value }) },
  removeItem: (key) => map.delete(key),
})
const row = (id, more) => ({ id, version: 1, title: `계정 ${id}`, body: `${SECRET} #계정태그`, ...more })
const LISTS = {
  '/api/tasks': [row('task-1', { status: 'TODO', note: SECRET })],
  '/api/diaries': [row('diary-1', { date: '2026-12-01' })],
  '/api/work/wbs/nodes': [row('node-1', { md: 1, progress: 0 })],
  '/api/planner/reviews': [row('2026-12-21', { date: '2026-12-21', title: undefined, createdAt: '2026-12-22T03:00:00Z' })],
}
// 새로 고침마다 새 실행기를 쓴다. invalidateAll은 같은 밀리초에 만든 변환 결과를 버려 session 모듈이 둘로 갈렸다(IMP-054)
let page
async function freshPage() {
  await page?.close()
  page = createServerModuleRunner(server.environments.ssr, { hmr: false, sourcemapInterceptor: false })
}
/** 지금 열린 앱과 같은 모듈을 읽는다. */
const load = (path) => page.import(path)
// 멈추면 실패로 끝낸다. Vite 서버가 이벤트 루프를 붙들어 시험별 timeout만으로는 프로세스가 남는다(IMP-054)
setTimeout(() => { console.error('post-index-privacy.test.mjs가 120초 안에 끝나지 않았어요'); process.exit(1) }, 120_000).unref()
before(async () => {
  for (const key of ['localStorage', 'sessionStorage', 'fetch']) originals[key] = Object.getOwnPropertyDescriptor(globalThis, key)
  const define = (key, value) => Object.defineProperty(globalThis, key, { value, configurable: true, writable: true })
  define('localStorage', storage(disk, writes))
  define('sessionStorage', storage(tab))
  define('fetch', async (url) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, '').split('?')[0]
    const items = LISTS[path] ?? []
    const data = path === '/api/tasks' ? items : { items, total: items.length }
    return new Response(JSON.stringify({ success: true, data }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  })
  server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), configFile: false, plugins: [vue()], optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' })
})
after(async () => {
  await page?.close()
  await server.close()
  for (const [key, descriptor] of Object.entries(originals)) if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]
})
beforeEach(() => { disk.clear(); tab.clear(); writes.length = 0 })

const settle = async () => { for (let i = 0; i < 8; i++) await new Promise((resolve) => setTimeout(resolve, 2)) }
const stored = () => JSON.parse(disk.get(KEY) ?? '[]')
const leaked = () => writes.filter((entry) => entry.key === KEY && entry.value.includes(SECRET)).length
/** 앱을 새로 연 것처럼 모듈을 처음부터 다시 읽는다. userId가 있으면 로그인이 남아 있는 탭이다. */
async function openApp(userId) {
  if (userId) tab.set('timeflow.session.v1', JSON.stringify({ userId, accessToken: 't' })); else tab.delete('timeflow.session.v1')
  await freshPage()
  const src = (path) => load('/src/' + path)
  await src('store/postIndex.js')
  const app = { ...(await src('store/tagging.js')), ...(await src('features/auth/session.js')), ...(await src('store/wbs.js')), ...(await src('store/plannerReviews.js')), ...(await src('store/writing.js')) }
  await settle()
  return app
}
/** WbsView.vue와 같은 연결을 화면이 떠 있는 동안만 둔다. */
function visitWbs(app) {
  const scope = effectScope(true)
  scope.run(() => watch(app.wbsNodes, (rows) => app.syncPostCollection('wbs', rows, 'WBS', '/work/wbs'), { deep: true, immediate: true }))
  return () => scope.stop()
}
const login = async (app, userId = 'u1') => { app.session.userId = userId; await settle() }
const logout = async (app) => { app.clearSession(); await settle() }
const find = (app, key) => app.posts.value.find((post) => post.sourceKey === key)

test('로그인 중에는 계정 기록이 색인에 있어도 브라우저 저장소에 쓰이지 않는다', async () => {
  const app = await openApp()
  await login(app)
  assert.match(find(app, 'diary:diary-1').body, new RegExp(SECRET), '검색 색인에는 있다')
  assert.match(find(app, 'task:task-1').body, new RegExp(SECRET))
  assert.ok(app.tagCounts.value.some((item) => item.tag === '계정태그'), '태그 모아보기에도 있다')
  assert.ok(app.myPosts.value.some((post) => post.sourceKey === 'diary:diary-1'), '내 글에도 있다')
  assert.equal(leaked(), 0)
})

test('로그아웃하는 동안에도 다른 원본의 계정 기록을 저장소에 쓰지 않는다', async () => {
  const app = await openApp()
  await login(app)
  await logout(app)
  assert.equal(leaked(), 0)
  assert.ok(!app.posts.value.some((post) => post.body.includes(SECRET)))
  assert.ok(stored().some((post) => post.sourceKey?.startsWith('memo:')), '로컬 메모는 다시 색인되고 저장된다')
})

test('WBS를 봤다가 나온 뒤 로그아웃하거나 계정을 바꿔도 앞 계정의 WBS가 남지 않는다', async () => {
  for (const leave of [logout, (app) => login(app, 'u2')]) {
    const app = await openApp()
    await login(app)
    const close = visitWbs(app)
    await settle()
    assert.match(find(app, 'wbs:node-1').body, new RegExp(SECRET))
    close()
    LISTS['/api/work/wbs/nodes'].length = 0
    await leave(app)
    assert.equal(find(app, 'wbs:node-1'), undefined)
    assert.equal(leaked(), 0)
    LISTS['/api/work/wbs/nodes'].push(row('node-1', { md: 1, progress: 0 }))
  }
})

test('로그인 중에는 WBS 화면을 다시 열지 않아도 WBS가 검색되고, 로그아웃 상태는 화면을 열어야 색인된다', async () => {
  const app = await openApp('u1')
  assert.match(find(app, 'wbs:node-1').body, new RegExp(SECRET))
  assert.equal(leaked(), 0)
  await logout(app)
  assert.ok(!app.posts.value.some((post) => post.sourceKey?.startsWith('wbs:')))
})

const legacy = [
  { id: 3, kind: '메모', title: '원본 없는 글', body: '#옛글', author: '김지수', at: '2026-09-05', link: '/memos' },
  { id: 20, kind: '다이어리', title: '계정 일기', body: SECRET, author: '김지수', at: '2026-12-01', link: '/diary', sourceKey: 'diary:diary-9' },
  { id: 21, kind: 'WBS', title: '계정 작업', body: SECRET, author: '김지수', at: '2026-12-01', link: '/work/wbs', sourceKey: 'wbs:node-9' },
]
for (const [name, userId] of [['로그인이 남은 탭', 'u1'], ['로그아웃 상태', undefined]]) {
  test(`${name}에서 앱을 열면 예전에 저장된 계정 사본을 지우고 원본 없는 글은 남긴다`, async () => {
    disk.set(KEY, JSON.stringify(legacy))
    const app = await openApp(userId)
    assert.ok(!disk.get(KEY).includes(SECRET))
    // 로그아웃 상태는 원본마다 차례로 정리하므로 이미 있던 사본이 중간 결과에 잠깐 남는다
    if (userId) assert.equal(leaked(), 0)
    assert.ok(stored().some((post) => post.title === '원본 없는 글'))
    assert.ok(!app.posts.value.some((post) => ['diary:diary-9', 'wbs:node-9'].includes(post.sourceKey)))
  })
}

test('로그인하면 로컬 회고는 검색에서 빠지고 계정 회고가 회고 날짜로 검색되며 저장소에는 쓰이지 않는다', async () => {
  const app = await openApp()
  app.plannerReviews.value.push({ id: '2026-12-20', title: '하루 회고', body: '#회고 로컬', at: '2026-12-20' })
  await settle()
  await login(app)
  assert.equal(find(app, 'planner:2026-12-20'), undefined)
  assert.equal(find(app, 'planner:2026-12-21').at, '2026-12-21')
  assert.ok(app.tagCounts.value.some((item) => item.tag === '계정태그'))
  assert.equal(leaked(), 0)
  assert.ok(![...disk.values()].some((value) => value.includes(SECRET)), '어느 저장소 키에도 계정 회고가 없다')
  await login(app, 'u2')
  assert.equal(leaked(), 0)
  await logout(app)
  assert.equal(find(app, 'planner:2026-12-21'), undefined)
  assert.equal(find(app, 'planner:2026-12-20').at, '2026-12-20')
  assert.ok(![...disk.values()].some((value) => value.includes(SECRET)))
})

test('로그아웃 상태의 색인은 전처럼 저장되고 다시 열어도 처음 색인한 날짜를 지킨다', async () => {
  let app = await openApp()
  app.memos.value.unshift({ id: 'local-1', title: '로컬 메모', body: '#로컬태그' })
  await nextTick()
  const close = visitWbs(app)
  await settle()
  close()
  const saved = stored()
  assert.ok(saved.some((post) => post.sourceKey === 'memo:local-1'))
  const wbs = saved.filter((post) => post.sourceKey?.startsWith('wbs:')).length
  assert.ok(wbs > 0)
  disk.set(KEY, JSON.stringify(saved.map((post) => (post.sourceKey === 'memo:local-1' ? { ...post, at: '2026-01-02' } : post))))
  app = await openApp()
  assert.equal(find(app, 'memo:local-1').at, '2026-01-02')
  assert.equal(app.posts.value.filter((post) => post.sourceKey?.startsWith('wbs:')).length, wbs, '로컬 WBS 색인은 지우지 않는다')
})

const wbsCount = (list) => list.filter((post) => post.sourceKey?.startsWith('wbs:')).length
test('색인돼 있던 로컬 WBS는 로그인 중에 검색에서 빠졌다가 로그아웃하면 돌아온다', async () => {
  const app = await openApp()
  const close = visitWbs(app)
  await settle()
  close()
  const count = wbsCount(app.posts.value)
  assert.ok(count > 0)
  await login(app)
  assert.deepEqual(app.posts.value.filter((post) => post.sourceKey?.startsWith('wbs:')).map((post) => post.sourceKey), ['wbs:node-1'], '로그인 중에는 계정 WBS만 검색된다')
  await login(app, 'u2')
  await logout(app)
  assert.equal(wbsCount(app.posts.value), count)
  assert.equal(wbsCount(stored()), count)
  assert.equal(leaked(), 0)
})
test('로그인이 남은 탭에서 앱을 열었다 닫아도 로컬 WBS 색인은 저장소에 남는다', async () => {
  let app = await openApp()
  const close = visitWbs(app)
  await settle()
  close()
  const count = wbsCount(stored())
  app = await openApp('u1')
  assert.equal(wbsCount(stored()), count)
  assert.ok(!app.posts.value.some((post) => post.sourceKey === 'wbs:1'), '로그인 중 검색에는 로컬 WBS가 없다')
  app = await openApp()
  assert.equal(wbsCount(app.posts.value), count)
  assert.equal(leaked(), 0)
})
test('로그인 중에 계정으로 옮긴 로컬 WBS는 저장소의 색인에도 남지 않는다', async () => {
  const app = await openApp()
  app.wbsStore.local.value.push({ id: 'mine', title: '내 작업', body: '옮길 본문', md: 1, progress: 0 })
  const close = visitWbs(app)
  await settle()
  close()
  await login(app)
  assert.ok(disk.get(KEY).includes('옮길 본문'))
  app.wbsStore.forgetLocal(app.wbsStore.local.value.find((node) => node.id === 'mine'))
  await settle()
  assert.ok(!disk.get(KEY).includes('옮길 본문'))
  await logout(app)
  assert.equal(find(app, 'wbs:mine'), undefined)
})
test('로그인 중에 쓴 회고의 색인 번호가 따로 둔 로컬 WBS와 겹치지 않는다', async () => {
  const app = await openApp()
  const close = visitWbs(app)
  await settle()
  close()
  await login(app)
  // 로그인하면 번호를 작은 값부터 다시 쓴다. 따로 둔 WBS의 번호 범위를 지나도록 넉넉히 넣는다
  app.plannerReviews.value.push(...Array.from({ length: 60 }, (_, i) => ({ id: `회고-${i}`, title: `회고 ${i}`, body: '' })))
  await settle()
  await logout(app)
  const ids = app.posts.value.map((post) => post.id)
  assert.equal(new Set(ids).size, ids.length)
})
