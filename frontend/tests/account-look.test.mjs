// 계정이 바뀔 때 앞 계정의 언어·테마가 로그아웃 화면·다음 계정·브라우저 저장소에 남지 않는지 검사한다(IMP-047 (1), DEC-104).
import test, { before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createServer, createServerModuleRunner } from 'vite'
import vue from '@vitejs/plugin-vue'
import { EN } from '../src/features/i18n/dictionary.mjs'

const GENERAL = '/api/settings/general', LOOK = '/api/settings/appearance'
const THEME_KEY = 'timeflow.theme.v1', LOCALE_KEY = 'timeflow.locale'
const disk = new Map(), tab = new Map(), rows = new Map(), posts = []
let vite, gate = null, broken = null
const originals = {}
const storage = (map) => ({ getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, String(value)), removeItem: (key) => map.delete(key) })
const reply = (status, data) => new Response(JSON.stringify({ success: status < 400, data, message: '실패' }), { status, headers: { 'Content-Type': 'application/json' } })
const settle = async () => { for (let i = 0; i < 10; i++) await new Promise((resolve) => setTimeout(resolve, 1)) }
async function serve(url, options = {}) {
  const path = String(url).replace(/^https?:\/\/[^/]+/, ''), who = options.headers?.Authorization?.slice(7), method = options.method ?? 'GET'
  if (![GENERAL, LOOK].includes(path)) return reply(200, [])
  if (gate) await gate(who, method, path)
  if (broken?.(who, method, path)) return reply(500)
  const row = rows.get(who + path) ?? { value: {}, version: 0 }
  if (method === 'GET') return reply(200, row)
  const body = JSON.parse(options.body)
  posts.push({ who, path, value: body.value })
  rows.set(who + path, { value: body.value, version: row.version + 1 })
  return reply(200, rows.get(who + path))
}
// 멈추면 실패로 끝낸다. Vite 서버가 이벤트 루프를 붙들어 시험별 timeout만으로는 프로세스가 남는다(IMP-054)
setTimeout(() => { console.error('account-look.test.mjs가 60초 안에 끝나지 않았어요'); process.exit(1) }, 60_000).unref()
before(async () => {
  for (const key of ['localStorage', 'sessionStorage', 'fetch']) originals[key] = Object.getOwnPropertyDescriptor(globalThis, key)
  const define = (key, value) => Object.defineProperty(globalThis, key, { value, configurable: true, writable: true })
  define('localStorage', storage(disk)); define('sessionStorage', storage(tab)); define('fetch', serve)
  vite = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), configFile: false, plugins: [vue()], optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' })
})
after(async () => {
  await vite.close()
  for (const [key, descriptor] of Object.entries(originals)) if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]
})
beforeEach(() => { disk.clear(); tab.clear(); rows.clear(); posts.length = 0; gate = null; broken = null })

const DARK = { theme: 'dark', followSystem: false }, LIGHT = { theme: 'light', followSystem: false }, PASTEL = { theme: 'pastel', followSystem: false }
const give = (who, theme, locale) => { rows.set(who + LOOK, { value: { theme }, version: 1 }); rows.set(who + GENERAL, { value: { locale }, version: 1 }) }
const token = (id) => JSON.stringify({ userId: id, accessToken: id, refreshToken: id })
/** 새로 고친 앱. wait가 거짓이면 계정 응답을 기다리지 않은 첫 화면이다. */
async function openApp({ as, wait = true } = {}) {
  if (as) tab.set('timeflow.session.v1', token(as))
  // 새로 고침마다 새 실행기를 쓴다. invalidateAll은 같은 밀리초에 만든 변환 결과를 버려 session 모듈이 둘로 갈렸다(IMP-054)
  const page = createServerModuleRunner(vite.environments.ssr, { hmr: false, sourcemapInterceptor: false })
  const locale = await page.import('/src/store/locale.js')
  const theme = await page.import('/src/store/theme.js')
  const { session, clearSession } = await page.import('/src/features/auth/session.js')
  await page.close() // 다 읽은 뒤 닫아 실행기의 리스너가 쌓이지 않게 한다
  if (wait) await settle()
  const enter = (id) => { session.accessToken = id; session.refreshToken = id; session.userId = id }
  return {
    ...locale, ...theme, session, enter, leave: clearSession,
    login: async (id) => { enter(id); await settle() }, logout: async () => { clearSession(); await settle() },
    look: () => [{ theme: theme.themeState.theme, followSystem: theme.themeState.followSystem }, locale.localeState.locale],
  }
}
const heldBy = () => [...disk.values(), ...tab.values()].join(' ')

test('A의 언어·테마는 로그아웃하면 사라지고 저장값 없는 B의 화면에도 남지 않으며, A로 다시 로그인하면 보인다', async () => {
  give('a', DARK, 'en')
  const app = await openApp()
  await app.login('a')
  assert.deepEqual(app.look(), [DARK, 'en'])
  assert.deepEqual([disk.get(THEME_KEY), disk.get(LOCALE_KEY)], [undefined, undefined], '계정 값을 브라우저에 쓰지 않는다')
  await app.logout()
  assert.deepEqual(app.look(), [LIGHT, 'ko'])
  assert.doesNotMatch(heldBy(), /dark|"en"/)
  await app.login('b')
  assert.deepEqual(app.look(), [LIGHT, 'ko'])
  await app.logout(); await app.login('a')
  assert.deepEqual(app.look(), [DARK, 'en'])
  assert.deepEqual(posts, [])
})
test('로그아웃 상태에서 고른 언어·테마는 로그인과 로그아웃을 거쳐도 그대로다', async () => {
  give('a', DARK, 'en')
  let app = await openApp()
  Object.assign(app.themeState, PASTEL); await app.chooseLocale('en'); await app.chooseLocale('ko'); await settle()
  await app.login('a'); await app.logout()
  assert.deepEqual(app.look(), [PASTEL, 'ko'])
  app = await openApp()
  assert.deepEqual(app.look(), [PASTEL, 'ko'], '새로 고쳐도 남는다')
  await app.login('b')
  assert.deepEqual(app.look(), [PASTEL, 'ko'], '저장값 없는 계정에는 로그인 전 값이 보인다')
  assert.deepEqual(posts, [], '묻지 않고 계정에 올리지 않는다')
})
test('로그아웃 없이 B로 바뀌면 B의 응답을 기다리는 동안에도 A의 언어·테마가 보이지 않는다', async () => {
  give('a', DARK, 'en')
  const app = await openApp()
  await app.login('a')
  let open; gate = () => new Promise((resolve) => { open = resolve })
  app.enter('b')
  assert.deepEqual(app.look(), [LIGHT, 'ko'])
  gate = null; open?.(); await settle()
  assert.deepEqual(app.look(), [LIGHT, 'ko'])
})
test('로그인한 채 새로 고치면 계정 응답 전부터 계정의 언어·테마로 시작한다', async () => {
  give('a', DARK, 'en')
  await (await openApp()).login('a')
  tab.set('timeflow.session.v1', token('a'))
  const app = await openApp({ wait: false })
  assert.deepEqual(app.look(), [DARK, 'en'])
  broken = () => true
  assert.deepEqual((await openApp({ as: 'a' })).look(), [DARK, 'en'], '불러오지 못해도 이 탭의 값을 쓴다')
  assert.deepEqual((await openApp({ as: 'b', wait: false })).look(), [LIGHT, 'ko'], '다른 계정의 사본은 쓰지 않는다')
})
test('A의 언어·테마 저장이 끝나기 전에 B로 바뀌면 B의 화면에 넣지도, B의 계정에 쓰지도 않는다', async () => {
  for (const held of ['GET', 'POST']) {
    const app = await openApp()
    await app.login('a')
    const waits = []
    gate = (who, method) => (who === 'a' && method === held ? new Promise((resolve) => waits.push(resolve)) : null)
    const saving = [app.chooseLocale('en'), app.saveTheme(DARK).catch(() => false)]
    await settle()
    app.enter('b'); gate = null; waits.forEach((go) => go())
    await Promise.all(saving); await settle()
    assert.deepEqual(app.look(), [LIGHT, 'ko'], held)
    assert.deepEqual([app.localeState.status, app.localeState.message], ['idle', ''], held)
    assert.ok(posts.every((entry) => entry.who === 'a'), held)
    app.leave(); rows.clear(); posts.length = 0
  }
})
test('테마 설정은 저장된 뒤에만 바꾸고, 저장 위치를 사실대로 적는다', async () => {
  const app = await openApp()
  await app.login('a')
  assert.equal(await app.saveTheme(DARK), true)
  assert.deepEqual([app.look()[0], rows.get('a' + LOOK).value.theme], [DARK, DARK])
  broken = (who, method) => method === 'POST'
  await assert.rejects(app.saveTheme(PASTEL))
  assert.deepEqual(app.look()[0], DARK)
  const view = readFileSync(new URL('../src/views/settings/SettingsThemeView.vue', import.meta.url), 'utf8')
  const text = '적용하면 계정 환경설정에 저장돼요. 로그아웃하면 로그인하기 전에 쓰던 테마로 돌아가요.'
  assert.ok(view.includes(text) && EN[text])
  assert.ok(!view.includes('이 브라우저에도 함께 저장해'))
})
test('새로 고친 앱은 시계가 같은 밀리초에 머물러도 session 모듈 하나만 본다(IMP-054)', async (t) => {
  await openApp() // 모듈 그래프를 먼저 채운다
  const now = Date.now()
  t.mock.method(Date, 'now', () => now)
  give('a', DARK, 'en')
  const app = await openApp()
  await app.login('a')
  assert.deepEqual(app.look(), [DARK, 'en'])
})
test('늦게 온 불러오기 응답이 방금 저장한 테마·언어를 되돌리지 않는다', async () => {
  give('a', 'pastel', 'ko')
  const app = await openApp()
  let open, held = 0
  const wait = new Promise((resolve) => { open = resolve })
  // 응답 값은 보낼 때 정해진다. 첫 불러오기 두 건만 늦춘다
  const real = globalThis.fetch
  globalThis.fetch = async (url, options) => { const answer = await real(url, options); if ((options?.method ?? 'GET') === 'GET' && held < 2 && /settings/.test(String(url))) { held++; await wait } return answer }
  try {
    app.enter('a'); await settle()
    assert.equal(held, 2, '첫 불러오기 두 건이 잡혀 있어야 한다') // 아니면 아래 저장의 읽기가 잡혀 끝나지 않는다
    assert.equal(await app.saveTheme(DARK), true); assert.equal(await app.chooseLocale('en'), true)
    open(); await settle()
    assert.deepEqual(app.look(), [DARK, 'en'])
  } finally { globalThis.fetch = real }
})
test('테마 저장이 시간 초과하면 다시 읽어 계정에 반영된 값을 보이고, 늦은 읽기는 그 뒤에 저장한 값을 덮지 않는다(IMP-065 (9))', async () => {
  give('a', 'pastel', 'ko')
  const app = await openApp()
  await app.login('a')
  const real = globalThis.fetch
  let lose = true, hold = false, open
  const wait = new Promise((resolve) => { open = resolve })
  globalThis.fetch = async (url, options) => {
    const answer = await real(url, options)
    if (options?.method === 'POST' && lose) {
      hold = JSON.parse(options.body).value.theme.theme === 'light' // 이 저장 뒤의 다시 읽기를 늦춘다
      throw Object.assign(new Error('응답 없음'), { status: 504, timeout: true })
    }
    if (hold && /appearance/.test(String(url))) { hold = false; await wait }
    return answer
  }
  try {
    await assert.rejects(app.saveTheme(DARK), /응답 없음/)
    await settle()
    assert.deepEqual(app.look()[0], DARK)
    await assert.rejects(app.saveTheme(LIGHT), /응답 없음/)
    await settle()
    assert.equal(hold, false, '다시 읽기를 잡아 둔 상태다')
    lose = false
    assert.equal(await app.saveTheme(PASTEL), true)
    open(); await settle()
    assert.deepEqual(app.look()[0], PASTEL)
  } finally { globalThis.fetch = real }
})
