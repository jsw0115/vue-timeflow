// 로그인 중 내 글의 작성자는 계정 닉네임이고 예시 글은 섞이지 않으며, 로그아웃 시연과 저장 내용은 그대로인지 검사한다.
import test, { before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer, createServerModuleRunner } from 'vite'
import vue from '@vitejs/plugin-vue'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createRouter, createMemoryHistory } from 'vue-router'

const KEY = 'timeflow.demo.v1.post-index'
const DIARY = { id: 'diary-1', version: 1, date: '2026-12-01', title: '계정 일기', body: '#계정태그' }
const disk = new Map(), tab = new Map()
const originals = {}
let server, page
const storage = (map) => ({ getItem: (key) => map.get(key) ?? null, setItem: (key, value) => { map.set(key, value) }, removeItem: (key) => map.delete(key) })
// Vite 서버가 이벤트 루프를 붙들면 시험별 timeout만으로는 프로세스가 남는다(IMP-054)
setTimeout(() => { console.error('post-author.test.mjs가 120초 안에 끝나지 않았어요'); process.exit(1) }, 120_000).unref()

before(async () => {
  for (const key of ['localStorage', 'sessionStorage', 'fetch']) originals[key] = Object.getOwnPropertyDescriptor(globalThis, key)
  const define = (key, value) => Object.defineProperty(globalThis, key, { value, configurable: true, writable: true })
  define('localStorage', storage(disk))
  define('sessionStorage', storage(tab))
  define('fetch', async (url) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, '').split('?')[0]
    const items = path === '/api/diaries' ? [DIARY] : []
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
beforeEach(() => { disk.clear(); tab.clear() })

const settle = async () => { for (let i = 0; i < 8; i++) await new Promise((resolve) => setTimeout(resolve, 2)) }
/** 앱을 새로 연 것처럼 모듈을 처음부터 다시 읽는다. */
async function openApp() {
  await page?.close()
  page = createServerModuleRunner(server.environments.ssr, { hmr: false, sourcemapInterceptor: false })
  const load = (path) => page.import('/src/' + path)
  await load('store/postIndex.js')
  const app = { ...(await load('store/tagging.js')), ...(await load('features/auth/session.js')), ...(await load('features/inbox/model/localEntries.js')), load }
  await settle()
  return app
}
/** session.js의 save처럼 userId를 마지막에 넣는다. */
async function login(app, userId, profile) { Object.assign(app.session, profile); app.session.userId = userId; await settle() }
async function logout(app) { app.clearSession(); await settle() }
/** 원본 없이 김지수 이름으로 남은 글, 곧 예시 글의 번호. */
const examples = (rows) => rows.filter((row) => !row.sourceKey && row.author === '김지수').map((row) => row.id).sort()
const exampleEntries = (entries) => entries.map((entry) => entry.key).filter((key) => /^post:\d+$/.test(key)).sort()
const diary = (rows) => rows.find((row) => row.sourceKey === 'diary:diary-1')

test('로그아웃 상태는 전처럼 예시 글 3건이 김지수의 글이고 저장 내용도 그대로다', async () => {
  const app = await openApp()
  assert.deepEqual(examples(app.myPosts.value), [3, 4, 6])
  assert.deepEqual(examples(JSON.parse(disk.get(KEY))), [3, 4, 6])
  assert.equal(app.myName.value, '김지수')
})

test('로그인하면 예시 글이 빠지고 내 이름이 닉네임이 되며, 로그아웃과 계정 전환을 따라간다', async () => {
  const app = await openApp()
  // 로그인 전에 한 번 읽어 두고, 같은 창에서 값이 다시 계산되는지 본다
  assert.deepEqual(examples(app.myPosts.value), [3, 4, 6])
  assert.deepEqual(exampleEntries(app.localTaggedEntries.value), ['post:3', 'post:4', 'post:6'])

  await login(app, 'u1', { nickname: '새사람' })
  assert.deepEqual(examples(app.myPosts.value), [])
  assert.deepEqual(exampleEntries(app.localTaggedEntries.value), [])
  assert.ok(!app.tagCounts.value.some((item) => item.tag === '디자인'), '예시 글의 태그는 세지 않는다')
  assert.deepEqual(app.postsByTag('디자인'), [])
  assert.equal(diary(app.myPosts.value)?.author, '새사람')
  assert.equal(app.localTaggedEntries.value.find((entry) => entry.key === 'post:diary:diary-1').author, '새사람')
  // 읽을 때만 바꾼다
  assert.deepEqual(examples(app.posts.value), [3, 4, 6])
  assert.equal(diary(app.posts.value).author, '김지수')
  assert.ok(![...disk.values()].some((value) => value.includes('새사람')))

  app.addPost({ kind: '메모', title: '남의 글', body: '@새사람 @김지수', author: '이서연' })
  assert.deepEqual(app.parseMentions('@새사람 @김지수'), ['새사람'])
  assert.deepEqual(app.tokenize('@새사람').map((part) => part.type), ['mention'])
  assert.deepEqual(app.mentions.value.map((item) => [item.title, item.from]), [['남의 글', '이서연']])

  await logout(app)
  assert.deepEqual(examples(app.myPosts.value), [3, 4, 6])
  assert.equal(app.myName.value, '김지수')

  await login(app, 'u2', { nickname: '둘째' })
  assert.equal(diary(app.myPosts.value)?.author, '둘째')
  // 로그아웃 없이 다른 계정으로 바뀌고 닉네임이 없으면 이메일이다
  await login(app, 'u3', { nickname: '', email: 'third@example.test' })
  assert.equal(diary(app.myPosts.value)?.author, 'third@example.test')
})

test('닉네임이 김지수인 계정도 예시 글을 물려받지 않고, 박민준 계정에 예시 글의 멘션이 생기지 않는다', async () => {
  const app = await openApp()
  await login(app, 'u1', { nickname: '김지수' })
  assert.deepEqual(examples(app.myPosts.value), [])
  assert.ok(diary(app.myPosts.value))
  await login(app, 'u2', { nickname: '박민준' })
  assert.deepEqual(app.mentions.value, [])
})

test('내 글 화면은 로그인 중 닉네임을 보이고 예시 글을 세지 않는다', async () => {
  const app = await openApp()
  await login(app, 'u1', { nickname: '새사람' })
  const view = (await app.load('views/tags/MyPostsView.vue')).default
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:all(.*)*', component: {} }] })
  await router.push('/my-posts')
  const html = await renderToString(createSSRApp({ render: () => h(view) }).use(router))
  assert.match(html, /새사람님이 쓴 글/)
  assert.match(html, /전체의 100%/)
  assert.doesNotMatch(html, /김지수|디자인 리뷰 아이디어/)
})

// 화면이 원본 posts나 ME를 다시 가져가면 로그인 중에도 예시 글과 김지수가 보인다. 쓰는 곳(postIndex.js)만 posts를 가져간다
test('src에서 store/tagging의 ME를 가져가는 곳은 없고 posts는 색인을 쓰는 곳만 가져간다', () => {
  const src = fileURLToPath(new URL('../src/', import.meta.url))
  const found = { ME: [], posts: [] }
  for (const file of readdirSync(src, { recursive: true }).filter((name) => /\.(vue|m?js|ts)$/.test(name))) {
    const code = readFileSync(join(src, file), 'utf8')
    for (const [, clause, from] of code.matchAll(/(?:import|export)\s*(?:[\w$]+\s*,\s*)?(\{[^}]*\}|\*(?:\s*as\s+[\w$]+)?)\s*from\s*['"]([^'"]+)['"]/g)) {
      if (resolve(src, dirname(file), from).replace(/\.js$/, '') !== join(src, 'store/tagging')) continue
      // `ME as name`은 ME로 세고, `* as`는 둘 다 가져간 것으로 센다
      const names = clause.startsWith('*') ? Object.keys(found) : clause.slice(1, -1).split(',').map((part) => part.trim().split(/\s+/)[0])
      for (const key of Object.keys(found)) if (names.includes(key)) found[key].push(file.replaceAll('\\', '/'))
    }
  }
  assert.deepEqual(found, { ME: [], posts: ['store/postIndex.js'] })
})
