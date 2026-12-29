// 계정이 바뀔 때 앞 계정의 내 메뉴·유형·홈 배치·커리어 목표가 다음 계정의 서버·화면이나 브라우저 저장소에 남지 않는지 검사한다(IMP-042 (7)).
import test, { before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer, createServerModuleRunner } from 'vite'
import vue from '@vitejs/plugin-vue'

const START = '/api/settings/start', DASHBOARD = '/api/settings/dashboard', CAREER = '/api/settings/career'
const LOCAL = ['timeflow.start.v2', 'timeflow.start.undo.v2', 'timeflow.nav.favorites', 'timeflow.dashboard.v3', 'timeflow.career.goal']
const MARK = 'timeflow.start.local'
const GROUPS = [{ label: '전체', items: ['/', '/planner', '/tasks', '/events', '/money', '/diary', '/memo', '/routines', '/focus', '/career', '/career/applications', '/career/activities', '/work/career', '/work/wbs', '/work/wiki', '/community'].map((path) => ({ path, name: path })) }]
const disk = new Map(), tab = new Map(), rows = new Map(), sent = []
let vite, gate = null, broken = null
const originals = {}
const storage = (map) => ({ getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, String(value)), removeItem: (key) => map.delete(key) })
const reply = (status, data) => new Response(JSON.stringify({ success: status < 400, data, message: '실패' }), { status, headers: { 'Content-Type': 'application/json' } })
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const settle = async () => { for (let i = 0; i < 10; i++) await sleep(1) }
/** 요청이 실제로 누구의 토큰으로 갔는지로 계정을 정한다. */
async function serve(url, options = {}) {
  const path = String(url).replace(/^https?:\/\/[^/]+/, ''), who = options.headers?.Authorization?.slice(7), method = options.method ?? 'GET'
  if (path === '/api/auth/logout') return reply(200, null)
  if (path === '/api/auth/refresh') return reply(200, { accessToken: JSON.parse(options.body).refreshToken, refreshToken: JSON.parse(options.body).refreshToken })
  if (![START, DASHBOARD, CAREER].includes(path)) return reply(200, [])
  const asked = [who, method, path, options.body ?? '']
  await gate?.(...asked)
  if (broken?.(...asked)) return reply(broken(...asked))
  const key = who + path, row = rows.get(key)
  if (method === 'GET') return reply(200, row ?? { value: null, version: 0 })
  const body = JSON.parse(options.body)
  sent.push({ who, path, value: body.value })
  if ((row?.version ?? 0) !== (body.version ?? 0)) return reply(409)
  rows.set(key, { value: body.value, version: (row?.version ?? 0) + 1 })
  return reply(200, rows.get(key))
}
// 새로 고침마다 새 실행기를 쓴다. invalidateAll은 같은 밀리초에 만든 변환 결과를 버려 session 모듈이 둘로 갈렸다(IMP-054)
let page
async function freshPage() {
  await page?.close()
  page = createServerModuleRunner(vite.environments.ssr, { hmr: false, sourcemapInterceptor: false })
}
/** 지금 열린 앱과 같은 모듈을 읽는다. */
const load = (path) => page.import(path)
// 멈추면 실패로 끝낸다. Vite 서버가 이벤트 루프를 붙들어 시험별 timeout만으로는 프로세스가 남는다(IMP-054)
setTimeout(() => { console.error('account-switch-start.test.mjs가 600초 안에 끝나지 않았어요'); process.exit(1) }, 600_000).unref()
before(async () => {
  for (const key of ['localStorage', 'sessionStorage', 'fetch']) originals[key] = Object.getOwnPropertyDescriptor(globalThis, key)
  const define = (key, value) => Object.defineProperty(globalThis, key, { value, configurable: true, writable: true })
  define('localStorage', storage(disk)); define('sessionStorage', storage(tab)); define('fetch', serve)
  vite = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), configFile: false, plugins: [vue()], optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' })
})
after(async () => {
  await page?.close()
  await vite.close()
  for (const [key, descriptor] of Object.entries(originals)) if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]
})
beforeEach(() => { disk.clear(); tab.clear(); rows.clear(); sent.length = 0; gate = null; broken = null })

const layoutOf = (...on) => ['events', 'career', 'routine', 'tasksProgress', 'routineRate', 'eventsCount', 'streak'].map((id) => ({ id, size: 'sm', visible: on.includes(id) }))
const give = (who, { persona = null, menu = [], expandAll = false, layout, goal }) => {
  rows.set(who + START, { value: { persona, menu, expandAll }, version: 1 })
  if (layout) rows.set(who + DASHBOARD, { value: { layout }, version: 1 })
  if (goal) rows.set(who + CAREER, { value: { goal }, version: 1 })
}
const giveA = () => give('a', { persona: 'job-seeker', menu: ['/money', '/diary'], expandAll: true, layout: layoutOf('streak'), goal: 'job-seeker' })
/** 막을 요청을 고르면 그 응답이 열 때까지 늦게 온다. */
function hold(match) {
  let open
  const wait = new Promise((resolve) => { open = resolve })
  gate = (...args) => (match(...args) ? wait : null)
  return () => { gate = null; open() }
}
/** 새로 고친 앱. 토큰을 먼저, userId를 마지막에 넣는 실제 로그인 순서를 지킨다. */
async function openApp({ as } = {}) {
  if (as) tab.set('timeflow.session.v1', JSON.stringify({ userId: as, accessToken: as, refreshToken: as }))
  await freshPage()
  const start = await load('/src/store/personaStart.js')
  const nav = await load('/src/store/navFavorites.js')
  const home = await load('/src/store/dashboard.js')
  const { careerGoal, chooseCareerGoal } = await load('/src/store/careerGoal.js')
  const { session, clearSession, authorizedFetch, logout } = await load('/src/features/auth/session.js')
  nav.initNavFavorites(GROUPS)
  await settle()
  const { settingsStorage, sendPending, outbox } = await load('/src/features/offline/offlineQueue.js')
  const enter = (id) => { session.accessToken = id; session.refreshToken = id; session.userId = id }
  return {
    ...start, ...nav, ...home, settingsStorage, sendPending, outbox, kept: (id) => settingsStorage.list(id), careerGoal, chooseCareerGoal, session, authorizedFetch, enter, signOut: logout,
    login: async (id) => { enter(id); await settle() }, logout: async () => { clearSession(); await settle() },
    screen: () => ({ persona: start.personaStart.persona, expandAll: start.personaStart.expandAll, menu: [...nav.navFavorites.paths], on: home.readLayout().filter((w) => w.visible).map((w) => w.id), goal: careerGoal.goal }),
  }
}
const EMPTY = { persona: null, expandAll: false, menu: [], on: ['events', 'planActual', 'career', 'routine', 'tasksProgress', 'routineRate'], goal: null }
const SCREEN_A = { persona: 'job-seeker', expandAll: true, menu: ['/money', '/diary'], on: ['streak'], goal: 'job-seeker' }
const sentBy = (who) => sent.filter((entry) => entry.who === who)
const onDisk = () => LOCAL.filter((key) => disk.has(key))

test('A가 로그아웃하면 화면이 비고, 저장값 없는 B에게 A의 값을 보이거나 올리지 않는다', async () => {
  giveA()
  const app = await openApp()
  await app.login('a')
  assert.deepEqual(app.screen(), SCREEN_A)
  assert.deepEqual(onDisk(), [], '계정 값은 브라우저 저장소에 쓰지 않는다')
  await app.logout()
  assert.deepEqual(app.screen(), EMPTY)
  await app.login('b')
  assert.deepEqual(app.screen(), EMPTY)
  await sleep(850)
  assert.deepEqual(sent, [])
  assert.deepEqual(onDisk(), [])
})

test('로그아웃을 거치지 않고 A에서 B로 바뀌면 B의 응답을 기다리는 동안에도 A의 값이 남지 않는다', async () => {
  giveA()
  const app = await openApp()
  await app.login('a')
  app.toggleMenuFavorite('/tasks')
  const open = hold((who) => who === 'b')
  app.enter('b')
  assert.deepEqual(app.screen(), EMPTY)
  await sleep(850)
  open(); await settle()
  assert.deepEqual(app.screen(), EMPTY)
  assert.deepEqual(sent, [], 'A에서 기다리던 0.8초 뒤 저장이 B에게 가지 않는다')
})

test('로그아웃 상태에서 고른 값은 처음 로그인한 빈 계정에 한 번만 올리고 브라우저에서 비운다', async () => {
  let app = await openApp()
  assert.equal(await app.applyPersona('job-changer'), true)
  app.setExpandAll(true); await settle()
  const picked = app.screen()
  assert.equal(picked.persona, 'job-changer')
  app = await openApp()
  assert.deepEqual(app.screen(), picked, '새로 고쳐도 남는다')
  await app.login('b')
  assert.deepEqual(app.screen(), picked)
  assert.deepEqual(sentBy('b').map((entry) => entry.path).sort(), [CAREER, DASHBOARD, START])
  assert.equal(rows.get('b' + START).value.persona, 'job-changer')
  assert.equal(rows.get('b' + CAREER).value.goal, 'job-changer')
  assert.deepEqual(onDisk(), [])
  assert.equal(app.personaStart.undo, null)
  await app.logout()
  assert.deepEqual(app.screen(), EMPTY)
  await app.login('c')
  assert.deepEqual(app.screen(), EMPTY)
  assert.deepEqual(sentBy('c'), [])
})

test('홈 배치만 고른 경우에도 빈 계정에 올린다', async () => {
  const app = await openApp()
  app.toggleVisible('streak'); await settle()
  await app.login('b')
  assert.deepEqual(sent.map((entry) => entry.path), [DASHBOARD])
  assert.ok(app.screen().on.includes('streak'))
  assert.deepEqual(onDisk(), [])
})

test('계정에 저장값이 있으면 로그아웃 상태에서 고른 값을 올리지 않고, 로그아웃하면 그 값으로 돌아온다', async () => {
  giveA()
  const app = await openApp()
  await app.applyPersona('records'); await settle()
  const picked = app.screen(), kept = onDisk()
  await app.login('a')
  assert.deepEqual(app.screen(), SCREEN_A)
  assert.equal(app.personaStart.undo, null, '로그아웃 상태의 되돌리기를 계정에 쓰지 않는다')
  assert.deepEqual(sent, [])
  app.toggleMenuFavorite('/tasks'); app.toggleVisible('events'); await sleep(850); await settle()
  assert.deepEqual(rows.get('a' + START).value.menu, ['/money', '/diary', '/tasks'])
  await app.logout()
  assert.deepEqual(app.screen(), picked)
  assert.ok(app.personaStart.undo)
  assert.deepEqual(onDisk(), kept)
})

test('예전 버전이 브라우저에 남긴 값은 누구 것인지 몰라 로그인하면 올리지 않고 지운다', async () => {
  disk.set(LOCAL[0], JSON.stringify({ persona: 'job-seeker', expandAll: true })); disk.set(LOCAL[1], JSON.stringify({ persona: null, favorites: ['/money'], layout: [], at: '2026-12-01T00:00:00Z' }))
  disk.set(LOCAL[2], JSON.stringify(['/money'])); disk.set(LOCAL[3], JSON.stringify(layoutOf('streak'))); disk.set(LOCAL[4], 'job-seeker')
  let app = await openApp()
  assert.deepEqual(app.screen().menu, ['/money'], '로그아웃 상태로만 쓰던 화면은 그대로다')
  app.toggleMenuFavorite('/diary'); await settle()
  app = await openApp()
  assert.deepEqual(app.screen().menu, ['/money', '/diary'])
  await app.login('b')
  assert.deepEqual(app.screen(), EMPTY)
  assert.deepEqual(sent, [])
  assert.deepEqual(onDisk(), [])
  assert.ok(disk.get(MARK))
})

test('같은 계정으로 다시 로그인하거나 새로 고치면 계정 값이 그대로 보인다', async () => {
  giveA()
  let app = await openApp()
  await app.login('a'); await app.logout(); await app.login('a')
  assert.deepEqual(app.screen(), SCREEN_A)
  app = await openApp({ as: 'a' })
  assert.deepEqual(app.screen(), SCREEN_A)
  assert.deepEqual(sent, [])
  assert.deepEqual(onDisk(), [])
})

test('늦게 온 A의 응답은 B의 화면에 들어가지 않는다', async () => {
  giveA()
  const app = await openApp()
  const open = hold((who) => who === 'a')
  app.enter('a'); await settle()
  await app.login('b')
  open(); await settle()
  assert.deepEqual(app.screen(), EMPTY)
  assert.equal(app.personaStart.message, '')
  assert.deepEqual(sent, [])
})

test('A의 저장이 읽기와 쓰기 사이에 있을 때 B로 바뀌면 A의 값을 B에게 쓰지 않고, 적용 전 구성도 B의 화면에 넣지 않는다', async () => {
  giveA()
  for (const path of [START, DASHBOARD, CAREER]) {
    sent.length = 0
    const app = await openApp({ as: 'a' })
    const open = hold((who, method, at) => who === 'a' && method === 'GET' && at === path)
    const applied = app.applyPersona('employee'); await settle()
    app.enter('b'); await settle()
    open()
    assert.equal(await applied, false, path)
    await settle()
    assert.deepEqual(sentBy('b'), [], path)
    assert.deepEqual(app.screen(), EMPTY, path)
    assert.deepEqual([app.personaStart.status, app.personaStart.message, app.personaStart.undo, app.careerGoal.status], ['idle', '', null, 'idle'], path)
    giveA()
  }
})

test('A의 요청이 401을 받은 사이 B로 바뀌면 A의 본문을 B의 토큰으로 다시 보내지 않는다', async () => {
  const app = await openApp({ as: 'a' })
  const open = hold((who, method) => who === 'a' && method === 'POST')
  broken = (who, method) => (who === 'a' && method === 'POST' ? 401 : 0)
  const late = app.authorizedFetch(START, { method: 'POST', body: JSON.stringify({ value: { menu: ['/money'] } }) })
  await settle()
  app.enter('b'); await settle()
  open()
  assert.equal((await late).status, 401)
  assert.deepEqual(sentBy('b'), [])
})

test('올리기나 불러오기가 실패하면 로그아웃 상태에서 고른 값을 브라우저에 그대로 둔다', async () => {
  const app = await openApp()
  await app.applyPersona('job-changer'); await settle()
  const picked = app.screen(), kept = onDisk()
  broken = (who, method) => (method === 'POST' ? 500 : 0)
  await app.login('b')
  assert.match(app.personaStart.message, /계정에 저장하지 못했어요/)
  assert.deepEqual(onDisk(), kept)
  await app.logout()
  assert.deepEqual(app.screen(), picked)
  sent.length = 0; broken = () => 500
  await app.login('b')
  assert.match(app.personaStart.message, /불러오지 못/)
  assert.doesNotMatch(app.personaStart.message, /이 브라우저 값/)
  assert.deepEqual([sent, onDisk()], [[], kept])
  // 다시 되면 올리고 비운다
  await app.logout(); broken = null
  await app.login('b')
  assert.equal(rows.get('b' + START).value.persona, 'job-changer')
  assert.deepEqual(onDisk(), [])
})

test('올리기가 실패했어도 그 뒤 저장이 되면 다음 계정에 다시 올리지 않는다', async () => {
  const app = await openApp()
  app.toggleMenuFavorite('/money'); app.toggleVisible('streak'); await settle()
  broken = (who, method) => (method === 'POST' ? 500 : 0)
  await app.login('b')
  broken = null
  app.toggleMenuFavorite('/diary'); app.toggleVisible('eventsCount'); await sleep(850); await settle()
  assert.deepEqual(rows.get('b' + START).value.menu, ['/money', '/diary'])
  assert.deepEqual(onDisk(), [])
  await app.logout(); await app.login('c')
  assert.deepEqual(sentBy('c'), [])
})

test('로그인 중에는 유형 적용·되돌리기·목표 고르기도 브라우저 저장소에 쓰지 않는다', async () => {
  giveA()
  const app = await openApp({ as: 'a' })
  assert.equal(await app.applyPersona('employee'), true)
  assert.ok(app.personaStart.undo)
  assert.deepEqual(onDisk(), [])
  assert.equal(await app.undoPersona(), true)
  assert.equal(await app.chooseCareerGoal('project-member'), true)
  await sleep(850); await settle()
  assert.deepEqual(app.screen(), { ...SCREEN_A, goal: 'project-member' })
  assert.deepEqual(onDisk(), [])
})

/** 아무것도 그리지 않는 렌더러로 화면을 붙여 감시를 실제로 돌리고 setupState를 준다. */
async function attach(path) {
  const { createRenderer, h, ssrContextKey } = await import('vue')
  const { createRouter, createMemoryHistory } = await import('vue-router')
  const node = () => ({})
  const { createApp } = createRenderer({ insert() {}, remove() {}, createElement: node, createText: node, createComment: node, setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null, patchProp() {}, querySelector: () => null })
  const component = (await load(path)).default
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: { render: () => null } }] })
  let vm
  const app = createApp({ render: () => h(component) }).use(router)
  app.mixin({ created() { if (this.$.type === component) vm = this.$.setupState } })
  app.config.warnHandler = () => {} // SSR로 불러온 SFC에는 클라이언트 render가 없다는 경고뿐이다
  app.provide(ssrContextKey, {})
  app.mount({})
  return { vm, close: () => app.unmount() }
}
test('열어 둔 화면 구성 설정은 계정이 바뀌면 앞 계정의 배치 사본을 버린다', async () => {
  giveA()
  const app = await openApp({ as: 'a' })
  const { vm, close } = await attach('/src/views/settings/SettingsFormStyleView.vue')
  const on = () => vm.homeLayout.filter((w) => w.visible).map((w) => w.id)
  assert.deepEqual(on(), ['streak'])
  await app.logout()
  assert.deepEqual(on(), EMPTY.on)
  vm.toggleHome('eventsCount'); await settle()
  assert.deepEqual(JSON.parse(disk.get(LOCAL[3])).filter((w) => w.visible).map((w) => w.id), [...EMPTY.on, 'eventsCount'], '한 번 눌러도 A의 배치가 로그아웃 상태의 값이 되지 않는다')
  close()
})
test('열어 둔 유형 고르기는 계정이 바뀌면 앞 계정이 고른 유형을 비운다', async () => {
  giveA()
  for (const [path, field] of [['/src/views/settings/SettingsEnvView.vue', 'personaChoice'], ['/src/views/auth/OnboardingView.vue', 'persona']]) {
    const app = await openApp({ as: 'a' })
    const { vm, close } = await attach(path)
    assert.equal(vm[field], 'job-seeker', path)
    vm[field] = 'employee'
    await app.logout()
    assert.equal(vm[field], '', path)
    close()
  }
})
test('계정 값을 기다리는 동안에는 유형을 고르지 않았다고 알리지 않는다', async () => {
  giveA()
  const open = hold((who) => who === 'a')
  const app = await openApp({ as: 'a' })
  assert.equal(app.personaStart.loading, true)
  open(); await settle()
  assert.equal(app.personaStart.loading, false)
  const { readFileSync } = await import('node:fs')
  const read = (file) => readFileSync(new URL('../src/views/' + file, import.meta.url), 'utf8')
  assert.match(read('home/HomeView.vue'), /v-if="!personaStart\.loading && !personaStart\.persona && !personaStart\.hintDismissed"/)
  assert.match(read('settings/SettingsEnvView.vue'), /personaStart\.loading \? tr\('계정 설정을 불러오는 중이에요\.'\)/)
})

/* ---------------- 리뷰에서 재현한 것 ---------------- */
test('목표 올리기가 실패했어도 그 뒤 그 계정에 저장되면 다음 계정에 올리지 않는다', async () => {
  for (const again of [(app) => app.chooseCareerGoal('employee'), (app) => app.applyPersona('job-seeker')]) {
    disk.clear(); rows.clear(); sent.length = 0
    const app = await openApp()
    await app.applyPersona('job-seeker'); await settle()
    broken = (who, method) => (method === 'POST' ? 500 : 0)
    await app.login('a')
    broken = null
    assert.equal(await again(app), true)
    assert.ok(rows.get('a' + CAREER), '화면의 목표가 같아도 계정에 없으면 저장한다')
    assert.ok(!disk.has(LOCAL[4]))
    await app.logout(); await app.login('b')
    assert.equal(rows.get('b' + CAREER), undefined)
    await app.logout()
  }
})
test('열어 둔 목표 바꾸기는 계정이 바뀌면 닫히고 앞 계정의 목표를 비운다', async () => {
  giveA()
  const app = await openApp({ as: 'a' })
  const { vm, close } = await attach('/src/views/career/CareerDashboardView.vue')
  vm.choosing = true; vm.draftGoal = 'job-seeker'
  await app.logout()
  assert.equal(vm.choosing, false)
  assert.equal(vm.draftGoal, vm.goal.id)
  close()
})
test('계정 값을 불러오는 중에 고른 목표와 유형은 늦게 온 응답에 덮이지 않는다', async () => {
  for (const local of [true, false]) {
    disk.clear(); rows.clear(); sent.length = 0
    const app = await openApp()
    if (local) await app.chooseCareerGoal('job-seeker')
    const open = hold((who, method) => who === 'a' && method === 'GET')
    app.enter('a')
    const chosen = app.chooseCareerGoal('employee'); await settle()
    assert.equal(app.careerGoal.status, 'saving')
    open()
    assert.equal(await chosen, true); await settle()
    assert.deepEqual([rows.get('a' + CAREER).value.goal, app.careerGoal.goal, app.careerGoal.status, disk.has(LOCAL[4])], ['employee', 'employee', 'saved', false])
  }
  rows.clear(); giveA()
  const app = await openApp()
  const open = hold((who, method) => who === 'a' && method === 'GET')
  app.enter('a')
  const applied = app.applyPersona('employee'); await settle()
  open()
  assert.equal(await applied, true); await settle()
  assert.equal(app.personaStart.message, '사용자 유형을 적용하고 계정에 저장했어요.')
  assert.equal(rows.get('a' + START).value.persona, 'employee')
  assert.equal(app.screen().persona, 'employee')
  assert.ok(app.screen().menu.includes('/money'), '계정의 내 메뉴를 받은 뒤에 합친다')
})
test('늦게 온 A의 목표 응답은 B에게 저장되거나 보이지 않는다', async () => {
  for (const method of ['GET', 'POST']) {
    disk.clear(); rows.clear(); sent.length = 0
    const app = await openApp()
    await app.chooseCareerGoal('job-seeker')
    const open = hold((who, at, path) => who === 'a' && at === method && path === CAREER)
    app.enter('a'); await settle()
    rows.set('b' + CAREER, { value: { goal: 'employee' }, version: 1 })
    await app.login('b')
    open(); await settle()
    assert.deepEqual([sentBy('b'), app.careerGoal.goal, app.careerGoal.status], [[], 'employee', 'idle'], method)
  }
})
test('올리는 중에 로그아웃해 새로 고른 값은 앞 계정의 늦은 저장 성공이 지우지 않는다', async () => {
  const app = await openApp()
  app.toggleMenuFavorite('/money'); await settle()
  const open = hold((who, method) => who === 'a' && method === 'POST')
  await app.login('a'); await app.logout()
  app.toggleMenuFavorite('/diary'); await settle()
  open(); await settle()
  assert.deepEqual(JSON.parse(disk.get(LOCAL[2])), ['/money', '/diary'])
})
test('모든 메뉴 항상 펼치기만 골라도 빈 계정에 올린다', async () => {
  const app = await openApp()
  app.setExpandAll(true); await settle()
  await app.login('b')
  assert.equal(rows.get('b' + START).value.expandAll, true)
})
test('저장하지 못한 까닭을 사실대로 알리고, 내 메뉴·위젯 설정에도 보인다', async () => {
  let app = await openApp()
  app.toggleMenuFavorite('/money'); await settle()
  broken = (who, method) => (method === 'POST' ? 500 : 0)
  await app.login('b')
  assert.equal(app.personaStart.syncError, '계정에 저장하지 못했어요. 로그아웃 상태에서 고른 값은 이 브라우저에 남아 있고 새로 고치면 다시 올려요.')
  broken = null
  app.toggleMenuFavorite('/diary'); await sleep(850); await settle()
  assert.deepEqual([app.personaStart.syncError, app.personaStart.message], ['', ''], '저장되면 지운다')
  await app.logout()
  broken = () => 500
  app = await openApp({ as: 'c' })
  assert.equal(app.personaStart.syncError, '계정의 메뉴 설정을 불러오지 못했어요. 지금 바꾸는 값은 계정에 저장되지 않으니 화면을 새로 고쳐 주세요.')
  const { createSSRApp, h } = await import('vue')
  const { renderToString } = await import('vue/server-renderer')
  for (const file of ['SettingsMenuView', 'SettingsWidgetsView']) {
    const component = (await load(`/src/views/settings/${file}.vue`)).default
    const html = await renderToString(createSSRApp({ render: () => h(component) }))
    assert.ok(html.includes(app.personaStart.syncError), file)
    assert.ok(!html.includes('로그인한 계정에 저장돼요'), file)
  }
  const { EN } = await import('../src/features/i18n/dictionary.mjs')
  const { startErrorText } = await import('../src/features/start/startAccount.mjs')
  for (const text of [startErrorText({}), startErrorText({ status: 409 }), app.personaStart.syncError, '계정에 저장하지 못했어요. 로그아웃 상태에서 고른 값은 이 브라우저에 남아 있고 새로 고치면 다시 올려요.']) assert.ok(EN[text], text)
})
test('저장이 겹쳐도 마지막 저장의 결과를 사실대로 알린다', async () => {
  for (const fails of [true, false]) {
    disk.clear(); rows.clear(); giveA()
    const app = await openApp({ as: 'a' })
    const open = hold((who, method, path, body) => method === 'POST' && path === START && !body.includes('/focus'))
    broken = (who, method, path, body) => (fails && method === 'POST' && body.includes('/focus') ? 500 : 0)
    app.toggleMenuFavorite('/tasks'); await sleep(850)
    app.toggleMenuFavorite('/focus'); await sleep(850)
    open(); await settle()
    assert.equal(rows.get('a' + START).value.menu.includes('/focus'), !fails)
    assert.equal(Boolean(app.personaStart.syncError), fails)
    broken = null
    await app.logout()
  }
})
test('올리는 중에 로그아웃해 메뉴만 바꿔도 함께 고른 유형이 지워지지 않는다', async () => {
  const app = await openApp()
  await app.applyPersona('records'); await settle()
  const open = hold((who, method) => who === 'a' && method === 'POST')
  await app.login('a'); await app.logout()
  app.toggleMenuFavorite('/focus'); await settle()
  open(); await settle()
  assert.equal(JSON.parse(disk.get(LOCAL[0]) ?? '{}').persona, 'records')
})
test('올리기가 실패한 뒤 로그인한 채 바꾼 값은 남겨 두고, 새로 고치면 올리던 값이 아니라 마지막 값을 보낸다', async () => {
  let app = await openApp()
  app.toggleMenuFavorite('/money'); await settle()
  broken = (who, method) => (method === 'POST' ? 500 : 0)
  await app.login('b')
  await edit(app, '/diary')
  assert.equal(app.personaStart.syncError, WAITING)
  broken = null
  app = await reopen(app, 'b')
  assert.deepEqual(app.screen().menu, ['/money', '/diary'])
  assert.deepEqual(sentBy('b').map((entry) => entry.value.menu), [['/money', '/diary']])
  assert.deepEqual([onDisk(), await app.kept('b')], [[], []])
  await app.logout(); await app.login('c')
  assert.deepEqual(sentBy('c'), [])
})
test('유형 적용을 계정에서 되돌리지 못하면 화면과 계정이 다르다고 알린다', async () => {
  giveA()
  const app = await openApp({ as: 'a' })
  broken = (who, method, path, body) => (method === 'POST' && (path === DASHBOARD || (path === START && !body.includes('records'))) ? 500 : 0)
  assert.equal(await app.applyPersona('records'), false)
  assert.equal(rows.get('a' + START).value.persona, 'records')
  assert.ok(app.personaStart.syncError)
})
test('A의 불러오기를 기다리는 중에 고른 목표와 유형은 B로 바뀌면 버린다', async () => {
  for (const pick of [(app) => app.chooseCareerGoal('employee'), (app) => app.applyPersona('employee')]) {
    disk.clear(); rows.clear(); sent.length = 0
    const app = await openApp()
    const open = hold((who, method) => who === 'a' && method === 'GET')
    app.enter('a')
    const picked = pick(app); await settle()
    await app.login('b')
    open()
    assert.equal(await picked, false); await settle()
    assert.deepEqual([sentBy('b'), app.careerGoal.goal, app.personaStart.persona, app.personaStart.status], [[], null, null, 'idle'])
  }
})

/* ---------------- 올리는 중 계정 전환(IMP-047 (6), DEC-106) ---------------- */
const pickAll = async (app) => { await app.applyPersona('job-changer'); await settle(); return app.screen() }
test('올리는 중에 로그아웃하고 저장값 없는 B로 로그인하면 B에 올리지도 보이지도 않고, A에는 저장된다', async () => {
  const app = await openApp()
  await pickAll(app)
  const open = hold((who, method) => who === 'a' && method === 'POST')
  await app.login('a'); await app.logout(); await app.login('b')
  assert.deepEqual([app.screen().persona, app.screen().menu, app.screen().goal], [null, [], null])
  app.toggleMenuFavorite('/focus'); await sleep(850); await settle()
  assert.deepEqual(rows.get('b' + START).value, { persona: null, menu: ['/focus'], expandAll: false }, 'B가 고른 값만 저장한다')
  open(); await settle()
  assert.equal(rows.get('a' + START).value.persona, 'job-changer')
  assert.equal(rows.get('a' + CAREER).value.goal, 'job-changer')
  assert.equal(rows.has('b' + CAREER), false)
  assert.ok(!onDisk().includes(LOCAL[0]) && !onDisk().includes(LOCAL[4]), '저장된 값은 브라우저에서 비운다')
  assert.equal(app.screen().persona, null)
})
test('올린 결과를 모르면(5xx·연결 끊김) 다른 계정에는 올리지 않고 브라우저에 남기며, 그 계정에는 다시 올린다', async () => {
  for (const how of ['500', 'network']) {
    disk.clear(); tab.clear(); rows.clear(); sent.length = 0; gate = broken = null
    const app = await openApp()
    const picked = await pickAll(app), kept = onDisk()
    if (how === '500') broken = (who, method) => (method === 'POST' ? 500 : 0)
    else gate = (who, method) => (method === 'POST' ? Promise.reject(new TypeError('Failed to fetch')) : null)
    await app.login('a')
    gate = broken = null
    await app.logout()
    assert.deepEqual(app.screen(), picked, how + ': 로그아웃 상태에서는 그대로 보인다')
    await app.login('b'); await sleep(850)
    assert.deepEqual(sentBy('b'), [], how)
    assert.deepEqual(app.screen(), EMPTY, how)
    assert.deepEqual(onDisk(), kept, how)
    await app.logout(); await app.login('a')
    assert.deepEqual(app.screen(), picked, how)
    assert.equal(rows.get('a' + START).value.persona, 'job-changer', how)
    assert.deepEqual(onDisk(), [], how)
    await app.logout()
  }
})
test('올리는 중에 창을 새로 고쳐도 이미 보낸 값은 다른 계정에 올리지 않고, 보내지 않은 값만 올린다', async () => {
  let app = await openApp()
  await pickAll(app)
  gate = (who, method) => (method === 'POST' ? new Promise(() => {}) : null)
  await app.login('a')
  gate = null; tab.clear()
  const closed = app
  app = await openApp()
  // 앞 창은 닫힌 것이다. 끝내지 않으면 30초 제한 뒤에 홈 배치를 이어서 보내 다른 시험에 섞인다
  await closed.logout(); tab.clear()
  assert.equal(app.screen().persona, 'job-changer')
  await app.login('b')
  // 홈 배치는 유형·내 메뉴가 저장된 뒤에 보낸다. A에 보내지 않은 것이 확실하다
  assert.deepEqual(sentBy('b').map((entry) => entry.path), [DASHBOARD])
  assert.deepEqual([app.screen().persona, app.screen().menu, app.screen().goal], [null, [], null])
  await app.logout(); await app.login('a')
  assert.deepEqual([rows.get('a' + START).value.persona, rows.get('a' + CAREER).value.goal], ['job-changer', 'job-changer'])
  assert.deepEqual(onDisk(), [])
})
test('A에 저장됐지만 응답만 잃었으면, A로 다시 로그인해 같은 값을 확인한 뒤 브라우저에서 비운다', async () => {
  const app = await openApp()
  await pickAll(app)
  const plain = globalThis.fetch
  globalThis.fetch = async (url, options) => { const response = await plain(url, options); if (options?.method === 'POST') throw new TypeError('Failed to fetch'); return response }
  try { await app.login('a') } finally { globalThis.fetch = plain }
  assert.equal(rows.get('a' + START).value.persona, 'job-changer')
  await app.logout(); await app.login('a')
  assert.deepEqual(onDisk(), [])
  await app.logout()
  assert.deepEqual(app.screen(), EMPTY)
})
test('서버가 저장을 거절한 것이 확실하면(4xx) 고른 값을 다음 계정에 올린다', async () => {
  const app = await openApp()
  await pickAll(app)
  broken = (who, method) => (who === 'a' && method === 'POST' ? 400 : 0)
  await app.login('a'); await app.logout(); await app.login('b')
  assert.equal(rows.get('b' + START).value.persona, 'job-changer')
  assert.equal(rows.get('b' + CAREER).value.goal, 'job-changer')
  assert.deepEqual(onDisk(), [])
})
test('A의 요청이 아직 저장을 보내지 않았으면 고른 값은 B에만 저장된다', async () => {
  const app = await openApp()
  await pickAll(app)
  const open = hold((who) => who === 'a')
  await app.login('a'); await app.logout(); await app.login('b')
  open(); await settle()
  assert.equal(rows.get('b' + START).value.persona, 'job-changer')
  assert.deepEqual(sentBy('a'), [])
})
test('올리는 중에 로그아웃해 일부만 바꾸면, 바꾼 조합도 다른 계정에 올리지 않고 브라우저에 남긴다', async () => {
  const app = await openApp()
  await pickAll(app)
  const open = hold((who, method) => who === 'a' && method === 'POST')
  await app.login('a'); await app.logout()
  app.toggleMenuFavorite('/focus'); await settle()
  open(); await settle()
  await app.login('b'); await sleep(850)
  assert.deepEqual(sentBy('b').filter((entry) => entry.path === START), [])
  await app.logout()
  assert.equal(app.screen().persona, 'job-changer')
  assert.ok(app.screen().menu.includes('/focus'))
})

test('올리는 중에 로그아웃한 뒤 저장이 끝나면 화면에서도 비워, 이어서 고친 값에 A의 값이 섞이지 않는다', async () => {
  for (const change of ['expand', 'menu', 'layout']) {
    disk.clear(); tab.clear(); rows.clear(); sent.length = 0
    const app = await openApp()
    await pickAll(app)
    const open = hold((who, method) => who === 'a' && method === 'POST')
    await app.login('a'); await app.logout()
    open(); await settle(); await settle()
    assert.equal(rows.get('a' + START).value.persona, 'job-changer')
    assert.deepEqual([app.screen().persona, app.screen().menu, app.screen().goal], [null, [], null], change)
    if (change === 'expand') app.setExpandAll(true)
    if (change === 'menu') app.toggleMenuFavorite('/focus')
    if (change === 'layout') app.dashboardState.layout.find((w) => w.id === 'streak').visible = true
    await settle(); await app.login('b')
    assert.equal(rows.get('b' + START)?.value.persona ?? null, null, change)
    assert.ok((rows.get('b' + START)?.value.menu ?? []).length <= 1, change)
    assert.ok(!rows.has('b' + CAREER), change)
    await app.logout()
  }
})
test('다른 탭이 값을 올리고 비우면 로그아웃한 이 탭의 화면도 비운다. 로그인 중인 탭은 바꾸지 않는다', async () => {
  const listeners = []
  globalThis.window = { addEventListener: (type, fn) => type === 'storage' && listeners.push(fn), removeEventListener() {} }
  try {
    const app = await openApp()
    await pickAll(app)
    for (const key of LOCAL) disk.delete(key)
    for (const fn of listeners) fn({ key: LOCAL[0] })
    await settle()
    assert.deepEqual(app.screen(), EMPTY)
    app.setExpandAll(true); await settle(); await app.login('b')
    assert.equal(rows.get('b' + START).value.persona, null)
    give('c', { persona: 'records', menu: ['/diary'] })
    await app.login('c')
    for (const fn of listeners) fn({ key: LOCAL[0] })
    await settle()
    assert.equal(app.screen().persona, 'records')
  } finally { delete globalThis.window }
})
/** A에 올렸지만 결과를 모른 채 로그아웃한다. saved면 서버에는 저장됐고 응답만 잃었다. */
async function loseAnswer(app, { saved = true } = {}) {
  const plain = globalThis.fetch
  if (saved) globalThis.fetch = async (url, options) => { const response = await plain(url, options); if (options?.method === 'POST') throw new TypeError('Failed to fetch'); return response }
  else broken = (who, method) => (method === 'POST' ? 500 : 0)
  try { await app.login('a') } finally { globalThis.fetch = plain; broken = null }
  await app.logout()
}
test('결과를 모르는 값이 남으면 그렇다고 알리고, 비우기를 누르면 고른 값과 되돌리기를 모두 지워 새로 고른 값만 올린다', async () => {
  const app = await openApp()
  await pickAll(app); await loseAnswer(app)
  const { localNote, forgetLocal, HELD_NOTE } = await load('/src/store/startLocal.js')
  for (const part of ['start', 'layout', 'goal']) assert.equal(localNote(part), HELD_NOTE, part)
  forgetLocal(); await settle()
  assert.deepEqual(app.screen(), EMPTY); assert.equal(app.personaStart.undo, null)
  assert.deepEqual([onDisk(), disk.has('timeflow.start.uploading')], [[], false])
  for (const part of ['start', 'layout', 'goal']) assert.equal(localNote(part), '', part)
  await app.applyPersona('job-changer'); await settle(); await app.login('c')
  assert.deepEqual([rows.get('c' + START).value.persona, rows.get('c' + CAREER).value.goal], ['job-changer', 'job-changer'], '비운 뒤에는 같은 유형도 새로 고른 값이다')
  assert.ok(rows.has('c' + DASHBOARD))
})
test('비우기를 누르지 않으면 하나씩 바꾸거나 되돌려도 다른 계정에 올리지 않는다', async () => {
  const app = await openApp()
  await pickAll(app); await loseAnswer(app); sent.length = 0
  await app.applyPersona('employee'); await settle()
  app.resetLayout(); await settle(); await app.undoPersona(); await settle()
  app.navFavorites.paths = []; await settle(); app.toggleMenuFavorite('/focus'); await settle()
  await app.login('b'); await sleep(850)
  assert.deepEqual(sentBy('b'), [])
  assert.deepEqual(app.screen(), EMPTY)
})
test('앞 계정에 올리던 값이 남은 브라우저에서도 B가 고른 값은 불러오는 중이든 뒤든 B에 저장된다', async () => {
  const app = await openApp()
  await pickAll(app); await loseAnswer(app, { saved: false })
  const kept = onDisk(), open = hold((who, method) => who === 'b' && method === 'GET')
  app.enter('b'); app.toggleMenuFavorite('/focus'); app.dashboardState.layout.find((w) => w.id === 'streak').visible = true
  open(); await settle()
  assert.deepEqual(rows.get('b' + START).value, { persona: null, menu: ['/focus'], expandAll: false })
  assert.ok(rows.get('b' + DASHBOARD).value.layout.find((w) => w.id === 'streak').visible)
  app.toggleMenuFavorite('/money'); await sleep(850)
  assert.deepEqual(rows.get('b' + START).value.menu, ['/focus', '/money'])
  assert.equal(app.personaStart.syncError, '')
  assert.deepEqual(onDisk(), kept)
})
test('다른 탭이 값을 먼저 다른 계정에 올려 다시 불러오면 알리고, 유형과 목표는 다시 고르면 저장된다', async () => {
  const app = await openApp()
  const { MOVED_NOTE } = await load('/src/store/startLocal.js')
  const moved = () => disk.set('timeflow.start.uploading', JSON.stringify({ start: 'a', layout: 'a', goal: 'a' }))
  await pickAll(app)
  broken = (who, method) => (method === 'POST' ? 400 : 0)
  await app.login('b'); broken = null
  moved(); app.toggleMenuFavorite('/focus'); await sleep(850)
  assert.deepEqual([app.personaStart.syncError, app.personaStart.message], [MOVED_NOTE, MOVED_NOTE], '바꾼 값이 사라졌다고 알린다')
  app.toggleMenuFavorite('/focus'); await sleep(850)
  assert.deepEqual([rows.get('b' + START).value.menu, app.personaStart.syncError], [['/focus'], ''])
  await app.logout()

  disk.clear(); rows.clear(); await app.logout()
  const { forgetLocal } = await load('/src/store/startLocal.js')
  forgetLocal(); await settle(); await pickAll(app)
  broken = (who, method) => (method === 'POST' ? 400 : 0)
  await app.login('b'); broken = null; moved()
  assert.equal(await app.applyPersona('job-changer'), false)
  assert.deepEqual([app.personaStart.status, app.personaStart.message], ['failed', MOVED_NOTE])
  assert.equal(await app.applyPersona('job-changer'), true, '다시 누르면 저장된다')
  assert.deepEqual([rows.get('b' + START).value.persona, rows.get('b' + CAREER).value.goal], ['job-changer', 'job-changer'])
})
const PICKERS = [['/src/views/settings/SettingsEnvView.vue', 'personaChoice'], ['/src/views/auth/OnboardingView.vue', 'persona'], ['/src/views/career/CareerDashboardView.vue', 'draftGoal']]
test('로그인 중에 고르던 유형·목표는 올리기가 끝나거나 다른 탭이 값을 비워도 그대로다', async () => {
  const listeners = []
  globalThis.window = { addEventListener: (type, fn) => type === 'storage' && listeners.push(fn), removeEventListener() {} }
  try {
    for (const [path, field] of PICKERS) {
      disk.clear(); rows.clear()
      const app = await openApp()
      await pickAll(app)
      const { vm, close } = await attach(path)
      const open = hold((who, method) => who === 'b' && method === 'POST')
      await app.login('b')
      if ('choosing' in vm) vm.choosing = true
      vm[field] = 'employee'
      open(); await settle()
      assert.ok(rows.get('b' + START) && rows.get('b' + CAREER) && !onDisk().length, '올리기가 끝났다')
      assert.equal(vm[field], 'employee', path + ': 올리기가 끝난 뒤')
      for (const fn of listeners) fn({ key: LOCAL[0] })
      await settle()
      assert.equal(vm[field], 'employee', path + ': 다른 탭이 비운 뒤')
      close(); await app.logout()
    }
  } finally { delete globalThis.window }
})
test('유형 적용이 다시 불러오는 중에 계정이 바뀌면 다음 화면을 실패로 바꾸지 않는다', async () => {
  // 목표에서 멈추는 길과 유형·메뉴 저장에서 멈추는 길
  for (const parts of [{ start: 'a', layout: 'a', goal: 'a' }, { start: 'a' }]) for (const next of [null, 'c', '못 불러온 c']) {
    disk.clear(); rows.clear(); give('c', { persona: 'records', menu: ['/diary'], goal: 'employee' })
    const app = await openApp()
    await pickAll(app)
    broken = (who, method) => (method === 'POST' ? 400 : 0)
    await app.login('b'); broken = null
    disk.set('timeflow.start.uploading', JSON.stringify(parts))
    let reading = false
    const open = hold((who, method, path) => who === 'b' && method === 'GET' && path === START && (reading = true))
    // 저장 직전의 읽기는 지나가게 하고 다시 불러오기만 붙잡는다
    const wait = gate; gate = (...args) => (app.personaStart.loading ? wait(...args) : null)
    const applying = app.applyPersona('job-changer')
    await settle()
    assert.ok(reading, '다시 불러오는 중이다')
    if (next !== 'c') broken = (who, method) => (who === 'c' && method === 'GET' ? 500 : 0)
    if (next) await app.login('c'); else await app.logout()
    const before = [app.personaStart.status, app.personaStart.message]
    open(); assert.equal(await applying, false); await settle()
    assert.deepEqual([app.personaStart.status, app.personaStart.message], before, JSON.stringify([parts, next]))
    assert.notEqual(app.personaStart.status, 'failed')
    broken = null; await app.logout()
  }
})
test('다른 탭이 먼저 다른 계정에 올리기 시작했으면 보내지 않는다', async () => {
  const app = await openApp()
  await pickAll(app)
  const open = hold((who, method) => who === 'b' && method === 'GET')
  await app.login('b')
  disk.set('timeflow.start.uploading', JSON.stringify({ start: 'a', layout: 'a', goal: 'a' }))
  open(); await settle()
  assert.deepEqual(sentBy('b'), [])
  assert.deepEqual(JSON.parse(disk.get('timeflow.start.uploading')), { start: 'a', layout: 'a', goal: 'a' })
  assert.deepEqual(app.screen(), EMPTY, '그 값은 이제 A의 것이라 B의 화면에서 뺀다')
  app.toggleMenuFavorite('/focus'); await sleep(850)
  assert.deepEqual(rows.get('b' + START).value.menu, ['/focus'], '그 뒤에 B가 고른 값은 저장된다')
})
test('A로 다시 로그인하면 멈춰 있던 앞 요청이 목표를 다시 보내지 않는다', async () => {
  const app = await openApp()
  await app.chooseCareerGoal('employee')
  let gets = 0, open
  const wait = new Promise((resolve) => { open = resolve })
  gate = (who, method, path) => (path === CAREER && method === 'GET' && ++gets === 2 ? wait : null)
  await app.login('a'); await app.logout(); gate = null
  await app.login('a')
  open(); await settle()
  assert.equal(sentBy('a').filter((entry) => entry.path === CAREER).length, 1)
})

/* ---------------- 예전 버전의 값(IMP-047 (3), DEC-105) ---------------- */
test('예전 버전의 값이 있는 브라우저에서는 로그인하면 지워진다고 알리고, 그 밖에는 알리지 않는다', async () => {
  const NOTE = '예전 버전에서 쓰던 값이 섞여 있어서, 로그인하면 이 값은 이 브라우저에서 지워져요.'
  const { createSSRApp, h } = await import('vue')
  const { renderToString } = await import('vue/server-renderer')
  const { createRouter, createMemoryHistory } = await import('vue-router')
  const draw = async (file) => {
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:all(.*)*', component: {} }] })
    const component = (await load(file)).default
    return renderToString(createSSRApp({ render: () => h(component) }).use(router))
  }
  const files = ['/src/views/settings/SettingsEnvView.vue', '/src/views/settings/SettingsMenuView.vue', '/src/views/settings/SettingsWidgetsView.vue', '/src/views/auth/OnboardingView.vue']
  disk.set(LOCAL[2], JSON.stringify(['/money']))
  let app = await openApp()
  assert.equal(await app.applyPersona('job-changer'), true)
  assert.ok(!(app.personaStart.message + app.careerGoal.message).includes(NOTE), '같은 화면의 안내와 겹쳐 알리지 않는다')
  for (const file of files) assert.equal((await draw(file)).split(NOTE).length, 2, file + ': 한 번만 보인다')
  await app.login('b'); await app.logout()
  assert.deepEqual(onDisk(), [], '누구 것인지 몰라 지운다')
  for (const file of files) assert.ok(!(await draw(file)).includes(NOTE), file)
  const { EN } = await import('../src/features/i18n/dictionary.mjs')
  assert.ok(EN[NOTE])
})

test('새 위젯은 배치를 저장한 계정에 꺼진 채 보이고 저장 요청이 나가지 않으며, 유형을 새로 적용하면 켜서 저장한다', async () => {
  giveA()
  const app = await openApp()
  await app.login('a')
  assert.equal(app.readLayout().find((w) => w.id === 'planActual').visible, false)
  await sleep(850)
  assert.deepEqual(sent, [])
  assert.equal(await app.applyPersona('job-seeker'), true)
  assert.ok(app.screen().on.includes('planActual'))
  assert.equal(rows.get('a' + DASHBOARD).value.layout.find((w) => w.id === 'planActual').visible, true)
})

// DEC-62: 내 메뉴·위젯을 직접 고친 값의 자동 저장이 실패하면 이 기기에 남겨 두고 나중에 다시 보낸다
const WAITING = '아직 계정에 저장됐는지 확인하지 못했어요. 바꾼 값은 이 기기에 남겨 두었고, 연결이 돌아오거나 이 창을 다시 열면 보내요.'
const TAKEN = '이 기기에서 보내지 못한 변경이 있었지만, 그 사이 다른 곳에서 먼저 바꿔 저장하지 않았어요. 필요하면 다시 바꿔 주세요.'
const failPosts = (status = 500) => { broken = (who, method) => (method === 'POST' ? status : 0) }
const edit = async (app, path) => { app.toggleMenuFavorite(path); await sleep(850); await settle() }
/** 새로 고친 창. 기기 저장소(IndexedDB)는 남으므로 앞 창이 남긴 것을 옮긴다. */
async function reopen(app, id, owners = [id]) {
  const rowsLeft = (await Promise.all(owners.map((owner) => app.kept(owner)))).flat()
  tab.clear()
  const next = await openApp()
  for (const row of rowsLeft) await next.settingsStorage.put(row)
  sent.length = 0
  await next.login(id)
  return next
}
test('자동 저장이 실패하면 마지막 값 하나만 남겨 두었다가 연결이 돌아오면 한 번 보낸다', async () => {
  giveA()
  const app = await openApp({ as: 'a' })
  // IndexedDB처럼 복제할 수 없는 값(반응형 프록시 등)이면 던진다
  const { put } = app.settingsStorage
  app.settingsStorage.put = (item) => put(structuredClone(item))
  gate = () => Promise.reject(new TypeError('Failed to fetch'))
  await edit(app, '/tasks'); await edit(app, '/focus')
  app.toggleVisible('career'); await sleep(850); await settle()
  assert.deepEqual([app.personaStart.syncError, app.personaStart.resend], [WAITING, 'waiting'])
  assert.deepEqual((await app.kept('a')).map((row) => row.seq).sort(), ['layout', 'start'])
  assert.deepEqual(app.outbox.state.items, [], '보내지 않은 기록 목록과 건수에는 넣지 않는다')
  assert.deepEqual(sent, [])
  gate = null
  await Promise.all([app.sendPending(), app.sendPending(), app.resendStart()])
  assert.deepEqual(sentBy('a').map((entry) => entry.path).sort(), [DASHBOARD, START], '겹쳐 불러도 한 번만 보낸다')
  assert.deepEqual(rows.get('a' + START).value, { persona: 'job-seeker', menu: ['/money', '/diary', '/tasks', '/focus'], expandAll: true })
  assert.deepEqual(rows.get('a' + DASHBOARD).value.layout.filter((w) => w.visible).map((w) => w.id), ['career', 'streak'])
  assert.deepEqual([app.personaStart.syncError, app.personaStart.message, app.personaStart.resend, await app.kept('a')], ['', '', '', []])
  await app.sendPending()
  assert.equal(sent.length, 2)
})
test('남겨 둔 값이 있을 때 다시 고치면 새 값만 보내고, 다시 보내는 중이라고 알리며 그 사이 고친 값도 저장한다', async () => {
  giveA()
  const app = await openApp({ as: 'a' })
  failPosts(); await edit(app, '/memo')
  broken = null; await edit(app, '/memo')
  assert.deepEqual([sent, app.personaStart.syncError, app.personaStart.resend, await app.kept('a')], [[], '', '', []], '되돌려 계정 값과 같아졌으면 보내지 않는다')
  failPosts(); await edit(app, '/memo')
  broken = null; await edit(app, '/routines')
  assert.deepEqual([sent.map((entry) => entry.value.menu), app.personaStart.resend, await app.kept('a')], [[['/money', '/diary', '/memo', '/routines']], '', []])
  failPosts(); await edit(app, '/tasks')
  broken = null; sent.length = 0
  const open = hold((who, method) => method === 'POST')
  const sending = app.resendStart(); await settle()
  assert.equal(app.personaStart.resend, 'sending')
  app.toggleMenuFavorite('/focus'); await sleep(850)
  open(); await sending; await settle()
  assert.deepEqual(sent.map((entry) => entry.value.menu.length), [5, 6])
  assert.deepEqual(rows.get('a' + START).value.menu, ['/money', '/diary', '/memo', '/routines', '/tasks', '/focus'])
  assert.deepEqual([app.personaStart.syncError, app.personaStart.resend, await app.kept('a')], ['', '', []])
})
test('새로 고치거나 다시 로그인하면 남겨 둔 값을 화면에 다시 보이고 보낸다', async () => {
  giveA()
  let app = await openApp({ as: 'a' })
  failPosts(503); await edit(app, '/tasks')
  app = await reopen(app, 'a')
  assert.deepEqual(app.screen().menu, ['/money', '/diary', '/tasks'], '아직 보내지 못해도 고른 값이 보인다')
  assert.deepEqual([app.personaStart.syncError, app.personaStart.resend], [WAITING, 'waiting'])
  broken = null
  app = await reopen(app, 'a')
  assert.deepEqual(app.screen(), { ...SCREEN_A, menu: ['/money', '/diary', '/tasks'] })
  assert.deepEqual(rows.get('a' + START), { value: { persona: 'job-seeker', menu: ['/money', '/diary', '/tasks'], expandAll: true }, version: 2 })
  assert.deepEqual([app.personaStart.syncError, await app.kept('a')], ['', []])
})
test('응답만 잃어 이미 저장된 값은 다시 보내지 않고, 이어서 고친 값을 다른 기기의 변경으로 보지 않는다', async () => {
  giveA()
  let app = await openApp({ as: 'a' })
  const plain = globalThis.fetch
  let lose = 1
  globalThis.fetch = async (url, options) => { const response = await plain(url, options); if (options?.method === 'POST' && lose-- > 0) throw new TypeError('Failed to fetch'); return response }
  try {
    await edit(app, '/tasks')
    assert.equal(rows.get('a' + START).version, 2)
    assert.equal(app.personaStart.syncError, WAITING)
    await app.sendPending()
    assert.deepEqual([rows.get('a' + START).version, app.personaStart.syncError, await app.kept('a')], [2, '', []])
    lose = 1; await edit(app, '/focus')
    gate = () => Promise.reject(new TypeError('Failed to fetch')); await edit(app, '/routines'); gate = null
    app = await reopen(app, 'a')
    assert.equal(app.personaStart.syncError, '')
    assert.deepEqual(rows.get('a' + START), { value: { persona: 'job-seeker', menu: ['/money', '/diary', '/tasks', '/focus', '/routines'], expandAll: true }, version: 4 })
  } finally { globalThis.fetch = plain }
})
test('그 사이 다른 기기가 바꿨으면 덮지 않는다. 화면을 연 채면 새로 고치라고, 다시 로그인하면 계정 값을 보이고 알린다', async () => {
  for (const reload of [false, true]) {
    disk.clear(); rows.clear(); sent.length = 0; giveA()
    let app = await openApp({ as: 'a' })
    failPosts(); await edit(app, '/tasks')
    broken = null; sent.length = 0
    const other = { value: { persona: 'records', menu: ['/career'], expandAll: false }, version: 2 }
    rows.set('a' + START, other)
    if (reload) app = await reopen(app, 'a'); else await app.sendPending()
    assert.deepEqual([rows.get('a' + START), sent, await app.kept('a')], [other, [], []])
    assert.equal(app.personaStart.syncError, reload ? TAKEN : '다른 기기에서 설정이 바뀌었어요. 화면을 새로 고친 뒤 다시 해 주세요.')
    assert.equal(app.personaStart.resend, '')
    if (reload) assert.deepEqual(app.screen().menu, ['/career'])
    await app.logout()
  }
})
test('서버가 거절한 값(400·403·422)은 남기지 않고, 기기에 남기지 못했으면 화면에만 있다고 알린다', async () => {
  giveA()
  let app = await openApp({ as: 'a' })
  const only = '계정에 저장하지 못했어요. 바뀐 값은 지금 화면에만 있고 새로 고치면 사라져요.'
  for (const status of [400, 403, 422]) {
    failPosts(status); await edit(app, '/tasks')
    assert.deepEqual([app.personaStart.syncError, app.personaStart.resend, await app.kept('a')], [only, '', []], String(status))
  }
  failPosts(500); await edit(app, '/focus')
  assert.equal(app.personaStart.resend, 'waiting')
  failPosts(400); await app.sendPending()
  assert.deepEqual([app.personaStart.syncError, app.personaStart.resend, await app.kept('a')], [only, '', []], '다시 보내다 거절되면 더 보내지 않는다')
  failPosts(500); app.settingsStorage.put = () => Promise.reject(new Error('저장소 없음'))
  await edit(app, '/routines')
  assert.deepEqual([app.personaStart.syncError, app.personaStart.resend], [only, ''])
})
test('로그아웃하거나 다른 계정으로 바꾸면 남겨 둔 값을 보이거나 보내지 않고, 그 계정으로 돌아오면 보낸다', async () => {
  giveA()
  const app = await openApp({ as: 'a' })
  failPosts(); await edit(app, '/tasks')
  broken = null; sent.length = 0
  await app.logout(); await app.sendPending()
  assert.deepEqual([app.screen(), sent, app.personaStart.resend], [EMPTY, [], ''])
  await app.login('b'); await app.sendPending(); await sleep(850)
  assert.deepEqual([app.screen(), sent, app.personaStart.syncError], [EMPTY, [], ''])
  assert.equal((await app.kept('a')).length, 1)
  app.enter('a'); await settle()
  assert.deepEqual(sent.map((entry) => [entry.who, entry.value.menu]), [['a', ['/money', '/diary', '/tasks']]])
  assert.deepEqual(await app.kept('a'), [])
})
test('저장하는 중에 로그아웃하거나 로그인이 끝나(401) 실패한 변경도 고친 계정의 것으로 남긴다', async () => {
  for (const how of ['로그아웃', '읽은 뒤 로그아웃', '세션 끝']) {
    disk.clear(); rows.clear(); sent.length = 0; giveA()
    const app = await openApp({ as: 'a' })
    const plain = globalThis.fetch
    let open = () => {}
    if (how === '로그아웃') { let fail; const late = new Promise((_, reject) => { fail = () => reject(new TypeError('Failed to fetch')) }); late.catch(() => {}); gate = (who, method) => (who === 'a' && method === 'POST' ? late : null); open = () => { gate = null; fail() } }
    if (how === '읽은 뒤 로그아웃') open = hold((who, method, path) => who === 'a' && method === 'GET' && path === START)
    if (how === '세션 끝') { broken = (who) => (who === 'a' ? 401 : 0); globalThis.fetch = async (url, options) => (String(url).endsWith('/refresh') ? reply(401) : plain(url, options)) }
    try {
      await edit(app, '/tasks')
      // 갱신을 보내기 전에 200ms, 로그인을 끝내기 전에 1초 동안 다른 창의 답을 기다린다
      if (how === '세션 끝') { await sleep(1200); assert.equal(app.session.userId, undefined) } else app.enter('b')
      await settle(); open(); await settle()
    } finally { globalThis.fetch = plain; broken = null; gate = null }
    assert.deepEqual((await app.kept('a')).map((row) => row.body.menu), [['/money', '/diary', '/tasks']], how)
    assert.deepEqual([sentBy('b'), app.screen().menu], [[], []], how)
    await app.login('a')
    assert.deepEqual(rows.get('a' + START).value.menu, ['/money', '/diary', '/tasks'], how)
    await app.logout()
  }
})
test('늦게 실패한 옛 저장은 나중에 남긴 새 값을 덮지 않는다', async () => {
  giveA()
  const app = await openApp({ as: 'a' })
  let fail
  const late = new Promise((_, reject) => { fail = () => reject(new TypeError('Failed to fetch')) }); late.catch(() => {})
  gate = (who, method) => (method === 'POST' ? late : null)
  await edit(app, '/tasks')
  await app.logout(); await app.login('a')
  gate = null; failPosts(); await edit(app, '/focus')
  fail(); await settle()
  // 답을 기다리던 /tasks도 로그아웃할 때 남겨 두어 다시 로그인하면 화면에 돌아온다. 그 위에 고친 값이 가장 새 값이다
  assert.deepEqual((await app.kept('a')).map((row) => row.body.menu), [['/money', '/diary', '/tasks', '/focus']])
})
test('유형을 새로 적용해 저장하면 남겨 둔 값을 버리고, 보내지 않은 기록을 지우고 로그아웃하면 함께 지운다', async () => {
  giveA()
  const app = await openApp({ as: 'a' })
  failPosts(); await edit(app, '/tasks'); app.toggleVisible('career'); await sleep(850); await settle()
  broken = null
  assert.equal(await app.applyPersona('records'), true)
  assert.deepEqual([await app.kept('a'), app.personaStart.resend, app.personaStart.syncError], [[], '', ''])
  sent.length = 0; await app.sendPending()
  assert.deepEqual(sent, [])
  failPosts(); await edit(app, '/focus')
  assert.equal((await app.kept('a')).length, 1)
  await app.outbox.clear()
  assert.deepEqual(await app.kept('a'), [])
})
test('남겨 둔 값이 있을 때 유형 적용의 응답만 잃으면, 돌려 놓은 화면의 남긴 값을 계정에 다시 보낸다', async () => {
  giveA()
  let app = await openApp({ as: 'a' })
  failPosts(); await edit(app, '/tasks')
  broken = null
  const plain = globalThis.fetch
  globalThis.fetch = async (url, options) => { const response = await plain(url, options); if (options?.method === 'POST' && String(url).endsWith(START)) throw new TypeError('Failed to fetch'); return response }
  try { assert.equal(await app.applyPersona('records'), false) } finally { globalThis.fetch = plain }
  assert.deepEqual([rows.get('a' + START).value.persona, app.screen().persona, app.personaStart.syncError, app.personaStart.resend], ['records', 'job-seeker', WAITING, 'waiting'])
  app = await reopen(app, 'a')
  assert.deepEqual(rows.get('a' + START).value, { persona: 'job-seeker', menu: ['/money', '/diary', '/tasks'], expandAll: true })
  assert.deepEqual([app.personaStart.syncError, await app.kept('a')], ['', []])
})
const PICKED_MENU = ['/money', '/diary', '/tasks'], menuOf = (row) => row?.value.menu
test('고친 뒤 0.8초 안에 로그아웃하면 기다리던 값을 바로 저장한 뒤 끝낸다. 다른 창에서 로그아웃해도 같다', async () => {
  for (const how of ['단추', '다른 창']) {
    disk.clear(); rows.clear(); sent.length = 0; giveA()
    const app = await openApp({ as: 'a' })
    app.toggleMenuFavorite('/tasks'); app.toggleVisible('career'); await settle()
    assert.deepEqual(sent, [], how)
    if (how === '단추') await app.signOut()
    else {
      const peer = new BroadcastChannel('timeflow.auth.v1')
      try { peer.postMessage({ type: 'logout', userId: 'a' }); await sleep(100) } finally { peer.close() }
    }
    assert.equal(app.session.userId, undefined, how)
    assert.deepEqual(menuOf(rows.get('a' + START)), PICKED_MENU, how)
    assert.deepEqual(rows.get('a' + DASHBOARD).value.layout.filter((w) => w.visible).map((w) => w.id), ['career', 'streak'], how)
    assert.deepEqual([app.screen(), await app.kept('a'), onDisk()], [EMPTY, [], []], how)
    await app.login('b'); await sleep(850)
    assert.deepEqual([app.screen(), sentBy('b')], [EMPTY, []], how)
    await app.logout()
  }
})
test('서버가 답하지 않으면 로그아웃을 붙잡지 않고, 기다리던 값을 고친 계정의 것으로 남겼다가 그 계정으로 돌아오면 보낸다', async () => {
  giveA()
  const app = await openApp({ as: 'a' })
  gate = () => new Promise(() => {})
  app.toggleMenuFavorite('/tasks'); app.toggleVisible('career'); await settle()
  const started = Date.now()
  await app.signOut().catch(() => {})
  assert.ok(Date.now() - started < 4000, '30초를 기다리지 않는다')
  assert.deepEqual([app.session.userId, app.screen()], [undefined, EMPTY])
  // 답이 없는 요청이 끝나기를(30초) 기다리지 않고 바로 남긴다. 그 전에 창을 닫아도 남아 있다
  await settle()
  assert.deepEqual((await app.kept('a')).map((row) => [row.owner, row.seq]).sort(), [['a', 'layout'], ['a', 'start']])
  gate = null
  await app.login('b'); await sleep(850)
  assert.deepEqual([app.screen(), sent], [EMPTY, []])
  await app.logout(); await app.login('a')
  assert.deepEqual([app.screen().menu, app.screen().on, menuOf(rows.get('a' + START)), await app.kept('a')], [PICKED_MENU, ['career', 'streak'], PICKED_MENU, []])
})
test('앞 계정의 것을 지워도 지금 계정이 다시 보내려던 설정은 남아 있다가 보내지고, 앞 계정의 늦은 실패는 남지 않는다', async () => {
  giveA(); give('b', { persona: 'job-seeker', menu: ['/money'], layout: layoutOf('streak') })
  const app = await openApp({ as: 'a' })
  let fail; const late = new Promise((_, reject) => { fail = () => reject(new TypeError('Failed to fetch')) }); late.catch(() => {})
  gate = (who, method) => (who === 'a' && method === 'POST' ? late : null)
  await edit(app, '/tasks')
  await app.logout(); await app.login('b')
  failPosts(); await edit(app, '/focus')
  assert.deepEqual([(await app.kept('a')).length, (await app.kept('b')).length, app.personaStart.resend], [1, 1, 'waiting'])
  await app.outbox.clear('a')
  fail(); await settle()
  assert.deepEqual([(await app.kept('a')).length, (await app.kept('b')).length], [0, 1])
  gate = null; broken = null; await app.sendPending(); await settle()
  assert.deepEqual([menuOf(rows.get('b' + START)), await app.kept('b')], [['/money', '/focus'], []])
})
test('저장이 멈춘 채 보내지 않은 기록을 지우고 로그아웃하면, 보내던 설정도 기기에 다시 남기지 않는다', async () => {
  giveA()
  const app = await openApp({ as: 'a' })
  let fail; const late = new Promise((_, reject) => { fail = () => reject(new TypeError('Failed to fetch')) }); late.catch(() => {})
  gate = (who, method) => (who === 'a' && method === 'POST' ? late : null)
  await edit(app, '/tasks')
  await app.outbox.clear(); await app.logout(); await settle()
  assert.deepEqual(await app.kept('a'), [], '로그아웃할 때')
  fail(); await settle()
  assert.deepEqual(await app.kept('a'), [], '보내던 요청이 뒤늦게 실패했을 때')
})
test('저장 중에 다시 고친 값은 지우고 로그아웃한 뒤에 보내다 실패해도 기기에 남기지 않는다. 다시 로그인해 고친 값은 남긴다', async () => {
  giveA()
  const app = await openApp({ as: 'a' })
  let fail, posts = 0; const late = new Promise((_, reject) => { fail = () => reject(new TypeError('Failed to fetch')) }); late.catch(() => {})
  gate = (who, method) => (method === 'POST' ? (++posts === 1 ? late : Promise.resolve().then(net)) : null)
  await edit(app, '/tasks'); await edit(app, '/focus')
  await app.outbox.clear()
  const out = app.signOut().catch(() => {})
  await sleep(50); fail(); await out; await settle()
  assert.equal(posts, 2, '뒤 저장도 지운 뒤에 시작했다')
  assert.deepEqual(await app.kept('a'), [])
  await app.login('a'); await edit(app, '/focus')
  assert.equal((await app.kept('a')).length, 1)
})
test('저장 중에 다시 고친 값은 앞 저장이 끝난 뒤 0.8초 안에 로그아웃해도 보낸다', async () => {
  giveA()
  const app = await openApp({ as: 'a' })
  const open = hold((who, method) => who === 'a' && method === 'POST')
  await edit(app, '/tasks')
  app.toggleMenuFavorite('/focus'); await settle()
  open(); await settle()
  await app.signOut(); await settle()
  assert.deepEqual(menuOf(rows.get('a' + START)), [...PICKED_MENU, '/focus'])
})
test('로그아웃 상태에서 고른 값을 올리지 못한 채 로그아웃 단추를 누르면, 그 값은 브라우저에만 남아 한 계정에만 저장된다', async () => {
  const app = await openApp()
  app.toggleMenuFavorite('/memo'); await settle()
  let fail, asked = 0; const late = new Promise((_, reject) => { fail = () => reject(new TypeError('Failed to fetch')) }); late.catch(() => {})
  gate = (who, method, path) => (who === 'a' && path === START && app.personaStart.loading === false ? (++asked === 1 ? late : Promise.resolve().then(net)) : null)
  await app.login('a')
  app.toggleMenuFavorite('/tasks'); await settle()
  const out = app.signOut().catch(() => {})
  await sleep(50); fail(); await out; await settle()
  gate = null
  assert.deepEqual(await app.kept('a'), [])
  await app.login('b'); await sleep(50); await app.logout(); await app.login('a'); await sleep(50)
  assert.deepEqual([menuOf(rows.get('b' + START)), menuOf(rows.get('a' + START))], [['/memo'], undefined])
})
test('올리지 못한 채 다시 고친 값은 화면에만 있다고 알리고, 연결이 돌아오거나 로그아웃할 때 다시 보낸다', async () => {
  for (const again of ['sendPending', 'signOut']) {
    disk.clear(); rows.clear(); sent.length = 0
    const app = await openApp()
    app.toggleMenuFavorite('/memo'); await settle()
    gate = (who, method, path) => (who === 'a' && path === START && app.personaStart.loading === false ? Promise.resolve().then(net) : null)
    await app.login('a'); await edit(app, '/tasks')
    assert.match(app.personaStart.syncError, /지금 화면에만 있고/, again)
    assert.deepEqual(await app.kept('a'), [], again)
    gate = null
    await app[again](); await settle()
    assert.deepEqual([menuOf(rows.get('a' + START)), await app.kept('a'), disk.has('timeflow.nav.favorites')], [['/memo', '/tasks'], [], false], again)
    if (again === 'sendPending') { assert.equal(app.personaStart.syncError, ''); await app.logout() }
  }
})
test('로그아웃한 뒤에 저장이 끝난 값은 기기에 남긴 것도 지우고, 그 뒤에 고친 값은 지우지 않는다', async () => {
  for (const again of [false, true]) {
    disk.clear(); rows.clear(); sent.length = 0; giveA()
    const app = await openApp({ as: 'a' })
    const open = hold((who, method) => who === 'a' && method === 'POST')
    await edit(app, '/tasks')
    if (again) { app.toggleMenuFavorite('/focus'); await settle() }
    await app.logout()
    assert.equal((await app.kept('a')).length, 1)
    open(); await settle()
    assert.deepEqual([menuOf(rows.get('a' + START)), (await app.kept('a')).map((row) => row.body.menu)], [PICKED_MENU, again ? [[...PICKED_MENU, '/focus']] : []])
    await app.login('a')
    assert.deepEqual([menuOf(rows.get('a' + START)), app.personaStart.syncError, await app.kept('a')], [again ? [...PICKED_MENU, '/focus'] : PICKED_MENU, '', []])
    await app.logout()
  }
})
test('묻지 않고 계정이 바뀌거나 로그인이 끝나도, 아직 보내지 않은 값을 고친 계정의 것으로 남긴다', async () => {
  for (const how of ['계정 전환', '세션 끝', '앞 저장을 기다리는 중']) {
    disk.clear(); rows.clear(); sent.length = 0; giveA()
    const app = await openApp({ as: 'a' })
    let open = () => {}
    if (how === '앞 저장을 기다리는 중') { open = hold((who, method) => who === 'a' && method === 'POST'); await edit(app, '/focus'); await edit(app, '/focus') }
    app.toggleMenuFavorite('/tasks'); await settle()
    if (how === '앞 저장을 기다리는 중') await sleep(850)
    if (how === '세션 끝') await app.logout(); else app.enter('b')
    await settle(); open(); await settle(); await sleep(850)
    assert.deepEqual([app.screen(), sentBy('b')], [EMPTY, []], how)
    assert.deepEqual((await app.kept('a')).map((row) => [row.owner, row.seq, row.body.menu]), [['a', 'start', PICKED_MENU]], how)
    await app.login('a')
    assert.deepEqual([app.screen().menu, menuOf(rows.get('a' + START)), await app.kept('a')], [PICKED_MENU, PICKED_MENU, []], how)
    await app.logout()
  }
})
test('로그아웃 상태에서 고른 값을 아직 올리지 못했는데 계정이 바뀌면, 이어 고친 값을 남기지 않아 두 계정에 저장되지 않는다', async () => {
  const app = await openApp()
  app.toggleMenuFavorite('/memo'); await settle()
  const open = hold((who, method, path) => who === 'a' && method === 'GET' && path === START && app.personaStart.loading === false)
  await app.login('a')
  app.toggleMenuFavorite('/tasks'); await settle()
  await app.logout(); open(); await settle()
  await app.login('b')
  assert.deepEqual([menuOf(rows.get('b' + START)), await app.kept('a'), rows.get('a' + START)], [['/memo'], [], undefined])
})
test('내 메뉴·위젯 설정은 다시 보낼 예정·보내는 중을 알리고 지금 보낼 수 있게 한다', async () => {
  const { createSSRApp, h } = await import('vue')
  const { renderToString } = await import('vue/server-renderer')
  tab.set('timeflow.session.v1', JSON.stringify({ userId: 'a', accessToken: 'a', refreshToken: 'a' }))
  for (const file of ['SettingsMenuView', 'SettingsWidgetsView']) {
    await freshPage()
    // 화면이 쓰는 상태를 그대로 바꾸려고 화면을 먼저 불러온다
    const component = (await load(`/src/views/settings/${file}.vue`)).default
    const { personaStart } = await load('/src/store/personaStart.js')
    const render = async (state) => { Object.assign(personaStart, state); return renderToString(createSSRApp({ render: () => h(component) })) }
    let html = await render({ syncError: WAITING, resend: 'waiting' })
    assert.ok(html.includes(WAITING) && html.includes('지금 보내기</button>') && !html.includes('data-state="error"'), file)
    assert.ok(!html.includes('로그인한 계정에 저장돼요'), file)
    html = await render({ resend: 'sending' })
    assert.ok(html.includes('남겨 둔 값을 계정에 보내는 중이에요.') && html.includes('aria-disabled="true">보내는 중</button>') && !html.includes(WAITING), file)
    html = await render({ syncError: '', resend: '' })
    assert.ok(html.includes('로그인한 계정에 저장돼요') && !html.includes('지금 보내기'), file)
    html = await render({ syncError: TAKEN })
    assert.ok(html.includes(TAKEN) && html.includes('data-state="error"') && !html.includes('지금 보내기'), file)
  }
})

/** 새로 고치거나 닫은 창의 타이머와 아직 보내지 않은 요청은 사라진다. 남아 도는 옛 모듈의 요청은 계정에 닿지 않게 한다. */
const gone = (app) => { app.session.accessToken = 'gone' }
test('고친 뒤 0.8초 안에 새로 고치거나 창을 닫아도 남고, 다시 열면 보낸다(IMP-065 (4))', async () => {
  giveA()
  let app = await openApp({ as: 'a' })
  app.toggleMenuFavorite('/tasks'); app.toggleVisible('career'); await settle()
  gone(app)
  app = await reopen(app, 'a')
  assert.deepEqual(app.screen().menu, ['/money', '/diary', '/tasks'])
  assert.deepEqual(rows.get('a' + START).value.menu, ['/money', '/diary', '/tasks'])
  assert.deepEqual(rows.get('a' + DASHBOARD).value.layout.filter((w) => w.visible).map((w) => w.id), ['career', 'streak'])
  assert.deepEqual([app.personaStart.syncError, await app.kept('a')], ['', []])
})
test('저장을 보내는 동안 다시 고치고 새로 고쳐도 마지막 값이 남는다(IMP-065 (4))', async () => {
  giveA()
  let app = await openApp({ as: 'a' })
  const openRead = hold((who, method) => method === 'GET')
  app.toggleMenuFavorite('/tasks'); await sleep(850)
  app.toggleMenuFavorite('/focus'); await settle()
  openRead()
  const openWrite = hold((who, method) => method === 'POST')
  await settle()
  gone(app)
  const next = reopen(app, 'a')
  openWrite() // 이미 떠난 첫 저장은 서버에 반영된다
  app = await next
  assert.deepEqual(rows.get('a' + START).value.menu, ['/money', '/diary', '/tasks', '/focus'])
  assert.deepEqual([app.screen().menu.length, app.personaStart.syncError, await app.kept('a')], [4, '', []])
})
test('저장했거나 서버가 거절한 값은 기기에 남기지 않는다(IMP-065 (4))', async () => {
  giveA()
  const app = await openApp({ as: 'a' })
  app.toggleMenuFavorite('/tasks'); await sleep(850); await settle()
  assert.deepEqual(await app.kept('a'), [])
  broken = (who, method) => (method === 'POST' ? 409 : 0)
  app.toggleMenuFavorite('/focus'); await sleep(850); await settle()
  assert.deepEqual(await app.kept('a'), [])
})
/** 서버에는 match가 고른 저장이 반영되고 답만 잃는다. lost가 거짓이면 반영 전에 잃는다. */
async function losing(match, run, lost = true, onLost = () => {}) {
  const real = globalThis.fetch
  globalThis.fetch = async (url, options) => {
    if (options?.method !== 'POST' || !match(String(url))) return real(url, options)
    if (lost) await real(url, options)
    onLost()
    throw Object.assign(new Error('응답 없음'), { status: 504, timeout: true })
  }
  try { return await run() } finally { globalThis.fetch = real }
}
test('유형 적용의 저장이 시간 초과하면 저장하지 못했다고 단정하지 않는다(IMP-065 (7))', async () => {
  giveA()
  const app = await openApp({ as: 'a' })
  assert.equal(await losing((url) => url.endsWith(START), () => app.applyPersona('records')), false)
  assert.match(app.personaStart.message, /계정에 저장됐는지 알 수 없어요/)
  assert.doesNotMatch(app.personaStart.message, /저장하지 못해/)
  assert.equal(app.screen().persona, 'job-seeker', '화면은 이전 구성이다')
})
test('커리어 목표 저장이 시간 초과하면 안내는 두고 계정 값을 다시 읽는다. 그 뒤에 다시 고른 목표는 덮지 않는다(IMP-065 (9))', async () => {
  giveA()
  const app = await openApp({ as: 'a' })
  assert.equal(await losing((url) => url.endsWith(CAREER), () => app.chooseCareerGoal('employee')), false)
  await settle()
  assert.deepEqual([app.careerGoal.goal, app.careerGoal.status, app.careerGoal.message], ['employee', 'failed', '응답 없음'])
  let open
  // 답을 잃은 뒤의 다시 읽기를 늦춘다
  const late = () => { gate = (who, method, path) => (method === 'GET' && path === CAREER ? new Promise((resolve) => { open = resolve; gate = null }) : null) }
  assert.equal(await losing((url) => url.endsWith(CAREER), () => app.chooseCareerGoal('project-member'), false, late), false)
  await settle()
  assert.equal(await app.chooseCareerGoal('job-changer'), true)
  open(); await settle()
  assert.deepEqual([app.careerGoal.goal, app.careerGoal.status], ['job-changer', 'saved'])
})
