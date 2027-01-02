// 프로젝트 캔버스가 로그인하면 계정에, 로그아웃이면 이 브라우저에 저장되고 충돌·실패·계정 전환에서 보드를 잃거나 섞지 않는지 검사한다(IMP-045).
import test, { before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createServer, createServerModuleRunner } from 'vite'
import vue from '@vitejs/plugin-vue'
import { EN } from '../src/features/i18n/dictionary.mjs'

const KEY = 'timeflow.canvas.v1', PATH = '/api/planner/canvas'
const disk = new Map(), tab = new Map(), sent = [], accounts = new Map(), broken = {}
let vite, hold = null, user = null
const originals = {}
const storage = (map) => ({ getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: (key) => map.delete(key) })
const reply = (status, data) => new Response(JSON.stringify({ success: status < 400, data, message: '실패' }), { status, headers: { 'Content-Type': 'application/json' } })
const board = (title, version = 1) => ({ columns: [{ id: 'todo', title: '할 일', wip: 0 }], cards: [{ id: '7', columnId: 'todo', title, priority: 'normal', order: 1 }], version })
/** 서버의 validateBoard처럼 문자열 ID와 정수 WIP만 받는다. */
const valid = ({ columns, cards }) => columns.length > 0 && columns.every((c) => typeof c.id === 'string' && Number.isInteger(c.wip) && c.wip >= 0 && c.wip <= 500)
  && cards.every((c) => typeof c.id === 'string' && columns.some((col) => col.id === c.columnId) && c.title && Number.isInteger(c.order))
// 새로 고침마다 새 실행기를 쓴다. invalidateAll은 같은 밀리초에 만든 변환 결과를 버려 session 모듈이 둘로 갈렸다(IMP-054)
let page
async function freshPage() {
  await page?.close()
  page = createServerModuleRunner(vite.environments.ssr, { hmr: false, sourcemapInterceptor: false })
}
/** 지금 열린 앱과 같은 모듈을 읽는다. */
const load = (path) => page.import(path)
// 멈추면 실패로 끝낸다. Vite 서버가 이벤트 루프를 붙들어 시험별 timeout만으로는 프로세스가 남는다(IMP-054)
setTimeout(() => { console.error('canvas-account.test.mjs가 120초 안에 끝나지 않았어요'); process.exit(1) }, 120_000).unref()
before(async () => {
  for (const key of ['localStorage', 'sessionStorage', 'fetch']) originals[key] = Object.getOwnPropertyDescriptor(globalThis, key)
  const define = (key, value) => Object.defineProperty(globalThis, key, { value, configurable: true, writable: true })
  define('localStorage', storage(disk)); define('sessionStorage', storage(tab))
  define('fetch', async (url, options = {}) => {
    if (!String(url).endsWith(PATH)) return reply(200, String(url).includes('/api/tasks') ? [] : { items: [], total: 0 })
    const method = options.method ?? 'GET', body = options.body ? JSON.parse(options.body) : undefined, who = user
    sent.push({ method, body })
    if (hold) await hold
    if (broken[method] === 'network') throw new TypeError('Failed to fetch')
    if (broken[method]) return reply(broken[method])
    const saved = accounts.get(who)
    if (method === 'GET') return reply(200, saved ?? { columns: [], cards: [], version: 0 })
    if (!valid(body)) return reply(400)
    if (saved && saved.version !== body.version) return reply(409)
    accounts.set(who, { columns: body.columns, cards: body.cards, version: (saved?.version ?? 0) + 1 })
    return reply(200, accounts.get(who))
  })
  vite = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), configFile: false, plugins: [vue()], optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' })
})
after(async () => {
  await page?.close()
  await vite.close()
  for (const [key, descriptor] of Object.entries(originals)) if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]
})
beforeEach(() => { disk.clear(); tab.clear(); sent.length = 0; accounts.clear(); hold = null; user = null; for (const key of Object.keys(broken)) delete broken[key] })
const settle = async () => { for (let i = 0; i < 8; i++) await new Promise((resolve) => setTimeout(resolve, 2)) }
const block = () => { let open; hold = new Promise((resolve) => { open = () => { hold = null; resolve() } }); return open }
const puts = () => sent.filter((entry) => entry.method === 'PUT')
async function openApp() {
  await freshPage()
  // 저장소를 먼저 읽어야 저장소가 쓰는 세션과 같은 모듈을 받는다
  const canvas = await load('/src/store/canvas.js')
  const { session } = await load('/src/features/auth/session.js')
  return { ...canvas, login: async (id = 'a') => { user = id; session.userId = id; await settle() }, logout: async () => { user = null; delete session.userId; await settle() }, session }
}
const titles = (app) => app.board.cards.map((card) => card.title)
const add = (app, title) => app.addCard({ columnId: app.board.columns[0].id, title })

test('로그아웃 상태의 보드는 전처럼 시연 카드로 시작하고 이 브라우저에만 저장된다', async () => {
  const app = await openApp()
  assert.equal(app.board.cards.length, 8)
  const card = add(app, '로컬 카드')
  assert.equal(card.id, 9, '로컬 카드 ID는 지금처럼 숫자다')
  assert.equal(JSON.parse(disk.get(KEY)).cards.length, 9)
  assert.equal(app.boardStatus.value, 'ready')
  assert.deepEqual(sent, [])
})

test('로그인하면 로컬 보드·시연 카드를 보이거나 올리지 않고 빈 보드의 기본 컬럼만 보인다', async () => {
  const app = await openApp()
  add(app, '로컬 카드')
  const before = disk.get(KEY), open = block()
  user = 'a'; app.session.userId = 'a'
  assert.equal(app.boardStatus.value, 'loading')
  assert.deepEqual(titles(app), [])
  open(); await settle()
  assert.equal(app.boardStatus.value, 'ready')
  assert.deepEqual(titles(app), [])
  assert.deepEqual(app.board.columns.map((c) => c.title), ['할 일', '진행중', '검토', '완료'])
  assert.deepEqual(puts(), [], '바꾸기 전에는 저장하지 않는다')
  assert.equal(disk.get(KEY), before)
})

test('계정 보드는 문자열 ID로 저장되고 브라우저 저장소에 쓰이지 않으며 다시 열어도 그대로다', async () => {
  let app = await openApp()
  await app.login()
  const card = add(app, '계정 카드')
  await settle()
  assert.equal(card.id, '1')
  assert.equal(puts()[0].body.version, undefined)
  app.setWip('doing', '2.6')
  await settle()
  assert.equal(puts()[1].body.version, 1)
  assert.equal(accounts.get('a').columns[1].wip, 3)
  assert.equal(app.boardSaving.value.state.status, 'saved')
  assert.ok(![...disk.values()].some((value) => value.includes('계정 카드')))
  app = await openApp()
  await app.login()
  assert.deepEqual(titles(app), ['계정 카드'])
  assert.ok(app.moveCard('1', 'doing'))
  assert.equal(add(app, '두 번째').id, '2')
})

test('선택 값이 빠진 서버 카드도 목록과 거르기에서 쓸 수 있다', async () => {
  const app = await openApp()
  accounts.set('a', board('최소 카드'))
  await app.login()
  app.filters.value = { ...app.filters.value, label: '기획' }
  assert.deepEqual(app.cardsOf('todo'), [])
  assert.deepEqual(app.checklistOf(app.board.cards[0]), { done: 0, total: 0 })
})

test('빠르게 여러 번 바꿔도 요청은 한 번에 하나이고 마지막 상태를 한 번 더 보낸다', async () => {
  const app = await openApp()
  await app.login()
  const open = block()
  for (const title of ['하나', '둘', '셋', '넷']) add(app, title)
  await settle()
  assert.equal(puts().length, 1)
  open(); await settle()
  assert.equal(puts().length, 2)
  assert.deepEqual(accounts.get('a').cards.map((c) => c.title), ['하나', '둘', '셋', '넷'])
  assert.equal(app.boardSaving.value.state.status, 'saved')
})

test('저장이 실패하면 보드의 변경을 남기고 다시 시도하면 저장한다. 화면을 다시 열어도 덮어쓰지 않는다', async () => {
  const app = await openApp()
  await app.login()
  broken.PUT = 'network'
  add(app, '남을 카드')
  await settle()
  assert.equal(app.boardSaving.value.state.status, 'failed')
  assert.match(app.boardSaving.value.state.message, /연결을 확인/)
  await app.loadBoard()
  assert.deepEqual(titles(app), ['남을 카드'])
  delete broken.PUT
  await app.saveBoard()
  assert.equal(accounts.get('a').cards[0].title, '남을 카드')
})

test('다른 기기에서 먼저 고쳤으면 덮어쓰지 않고 고르게 한다', async () => {
  for (const pick of ['keepMyBoard', 'useLatestBoard']) {
    accounts.clear(); sent.length = 0
    const app = await openApp()
    accounts.set('a', board('처음'))
    await app.login()
    accounts.set('a', board('다른 기기', 2))
    add(app, '내 카드')
    await settle()
    assert.equal(app.boardConflict.value.latest.cards[0].title, '다른 기기')
    add(app, '비교 중에 더한 카드')
    await settle()
    assert.equal(puts().length, 1, '고르기 전에는 보내지 않는다')
    assert.equal(accounts.get('a').cards[0].title, '다른 기기')
    await app[pick]()
    await settle()
    assert.equal(app.boardConflict.value, null)
    if (pick === 'keepMyBoard') assert.deepEqual(accounts.get('a').cards.map((c) => c.title), ['처음', '내 카드', '비교 중에 더한 카드'])
    else {
      assert.deepEqual(titles(app), ['다른 기기'])
      add(app, '이어서'); await settle()
      assert.equal(accounts.get('a').version, 3, '최신 version을 기준으로 이어서 저장한다')
    }
  }
})

test('빈 보드에서 시작했는데 다른 기기가 먼저 만들었어도 충돌로 알린다', async () => {
  const app = await openApp()
  await app.login()
  accounts.set('a', board('다른 기기'))
  add(app, '내 카드')
  await settle()
  assert.equal(app.boardConflict.value.latest.cards[0].title, '다른 기기')
})

test('충돌했는데 최신 보드를 못 읽으면 그 사실을 알리고, 다시 시도하면 저장 대신 최신 보드부터 읽는다', async () => {
  const app = await openApp()
  accounts.set('a', board('처음'))
  await app.login()
  accounts.set('a', board('다른 기기', 2))
  broken.GET = 503
  add(app, '내 카드')
  await settle()
  assert.equal(app.boardSaving.value.state.error.kind, 'unread')
  delete broken.GET
  await app.saveBoard()
  assert.equal(puts().length, 1)
  assert.equal(app.boardConflict.value.latest.cards[0].title, '다른 기기')
  assert.deepEqual(titles(app), ['처음', '내 카드'])
})

test('보드를 못 불러오면 빈 보드로 보이지 않고, 다시 불러오면 열린다', async () => {
  const app = await openApp()
  accounts.set('a', board('계정 카드'))
  broken.GET = 503
  await app.login()
  assert.equal(app.boardStatus.value, 'failed')
  delete broken.GET
  await app.loadBoard()
  assert.equal(app.boardStatus.value, 'ready')
  assert.deepEqual(titles(app), ['계정 카드'])
})

test('계정이 바뀌거나 로그아웃하면 앞 계정의 보드·저장 상태·필터가 사라지고 늦은 응답을 버린다', async () => {
  const app = await openApp()
  add(app, '로컬 카드')
  const localDisk = disk.get(KEY)
  accounts.set('a', board('A의 카드'))
  await app.login('a')
  app.filters.value = { ...app.filters.value, query: 'A의' }
  const open = block()
  add(app, 'A가 저장 중인 카드')
  user = 'b'; app.session.userId = 'b'
  assert.deepEqual(titles(app), [])
  assert.equal(app.filters.value.query, '')
  open(); await settle()
  assert.deepEqual(titles(app), [])
  assert.equal(app.boardSaving.value.state.status, 'idle')
  add(app, 'B의 카드')
  await settle()
  assert.deepEqual(accounts.get('b').cards.map((c) => c.title), ['B의 카드'])
  await app.logout()
  assert.equal(app.board.cards.length, 9)
  assert.equal(titles(app).at(-1), '로컬 카드')
  assert.equal(disk.get(KEY), localDisk)
})

test('처음 상태로: 로그인하면 시연 카드 없이 기본 컬럼만, 로그아웃이면 전처럼 예시 보드가 된다', async () => {
  const app = await openApp()
  await app.login()
  add(app, '지울 카드')
  await settle()
  app.resetBoard()
  await settle()
  assert.deepEqual(accounts.get('a').cards, [])
  assert.equal(accounts.get('a').columns.length, 4)
  await app.logout()
  app.resetBoard()
  assert.equal(app.board.cards.length, 8)
})

test('지연은 고정된 날짜가 아니라 오늘을 기준으로 센다', async () => {
  const app = await openApp()
  const day = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return new Intl.DateTimeFormat('en-CA').format(d) }
  assert.equal(app.isOverdue({ due: day(-1), columnId: 'todo' }), true)
  assert.equal(app.isOverdue({ due: day(0), columnId: 'todo' }), false)
  assert.equal(app.isOverdue({ due: day(1), columnId: 'todo' }), false)
  assert.equal(app.isOverdue({ due: day(-1), columnId: 'done' }), false)
})

test('로컬 보드를 옮길 때 고치지 않은 시연 카드는 빼고, 옮긴 카드만 이 브라우저에서 지운다', async () => {
  const app = await openApp()
  add(app, '옮길 카드')
  app.updateCard(2, { title: '고친 시연 카드' })
  await app.login()
  const entry = app.canvasMigration
  assert.equal(entry.count(), 2)
  assert.equal(entry.overlaps(), false)
  await entry.adopt()
  assert.deepEqual(accounts.get('a').cards.map((c) => c.title), ['고친 시연 카드', '옮길 카드'])
  assert.deepEqual(titles(app), ['고친 시연 카드', '옮길 카드'])
  assert.equal(entry.local.value.length, 0)
  assert.equal(JSON.parse(disk.get(KEY)).cards.length, 7)
})

test('계정에 이미 보드가 있으면 계정 것도 로컬 것도 바꾸지 않는다', async () => {
  const app = await openApp()
  add(app, '로컬 카드')
  const localDisk = disk.get(KEY)
  await app.login()
  accounts.set('a', board('다른 기기'))
  await assert.rejects(app.canvasMigration.adopt(), (error) => error.kind === 'kept')
  assert.equal(app.canvasMigration.overlaps(), true)
  assert.equal(accounts.get('a').cards[0].title, '다른 기기')
  assert.deepEqual(titles(app), ['다른 기기'])
  assert.equal(disk.get(KEY), localDisk)
})

test('응답만 잃은 이전을 다시 해도 겹침으로 보지 않고 옮긴 것으로 끝낸다', async () => {
  const app = await openApp()
  add(app, '옮길 카드')
  await app.login()
  const real = globalThis.fetch
  globalThis.fetch = async (...args) => { const response = await real(...args); if (args[1]?.method === 'PUT') { globalThis.fetch = real; throw new TypeError('Failed to fetch') } return response }
  await assert.rejects(app.canvasMigration.adopt())
  assert.equal(app.canvasMigration.count(), 1)
  await app.canvasMigration.adopt()
  assert.equal(app.canvasMigration.count(), 0)
  assert.equal(accounts.get('a').version, 1)
})

const view = readFileSync(new URL('../src/views/planner/ProjectCanvasView.vue', import.meta.url), 'utf8')
test('화면은 불러오는 중·실패·저장 상태·충돌을 보이고 저장 위치에 맞는 문구를 쓴다', () => {
  assert.match(view, /<TbStateView v-if="boardStatus === 'loading'" state="loading"/)
  assert.match(view, /<TbStateView v-else-if="boardStatus === 'failed'" state="error".*loadBoard\(\)/)
  assert.match(view, /<ConflictCompare v-if="boardConflict && !editing && !showColumns"/, '창이 열려 있는 동안 포커스를 빼앗지 않는다')
  assert.match(view, /<SaveStatus [^>]*@retry="saveBoard"/)
  assert.doesNotMatch(view, /deleteScopeText\('local'\)/)
  for (const text of ['보드를 불러오는 중이에요', '보드를 불러오지 못했어요', '보드는 계정에 저장돼서 다른 기기에서도 볼 수 있어요.', '지금까지 만든 카드와 컬럼이 모두 사라지고 기본 컬럼만 남아요.']) {
    assert.ok(view.includes(text), text)
    assert.ok(text in EN, text)
  }
})
test('계정이 바뀌면 열린 카드 창·컬럼 창·확인 창을 닫는다', () => {
  assert.match(view, /watch\(\(\) => session\.userId, \(\) => \{\s*confirmState\.resolve\?\.\(false\)\s*editing\.value = null\s*showColumns\.value = false\s*\}/)
})

/* ---------- 검토에서 찾은 문제(IMP-045) ---------- */
test('저장하지 못한 보드 변경이 있으면 로그아웃하기 전에 묻는다', async () => {
  const app = await openApp()
  await app.login()
  assert.equal(app.boardUnsaved.value, false)
  broken.PUT = 'network'; add(app, '못 보낸 카드'); await settle()
  assert.equal(app.boardUnsaved.value, true)
  delete broken.PUT; await app.saveBoard()
  assert.equal(app.boardUnsaved.value, false)
  const done = block(); add(app, '보내는 중')
  assert.equal(app.boardUnsaved.value, true, '보내는 중에도 아직 저장되지 않았다')
  done(); await settle()
  await app.logout()
  assert.equal(app.boardUnsaved.value, false)
  const { confirmBoardSignOut } = await load('/src/store/canvas.js')
  assert.equal(await confirmBoardSignOut(), true, '저장된 보드면 묻지 않는다')
  for (const file of ['components/SignOutSection.vue', 'features/chat/views/ChatWorkspace.vue']) {
    assert.match(readFileSync(new URL('../src/' + file, import.meta.url), 'utf8'), /async function signOut\(\) \{ if \(!\(await confirmBoardSignOut\(\)\)\) return;?\s/, file)
  }
})

test('묻는 창에서 취소하면 로그아웃하지 않고, 계속하면 로그아웃한다', async () => {
  const app = await openApp()
  const { confirmState } = await load('/src/design-system/components/tbConfirm.js')
  await app.login(); broken.PUT = 'network'; add(app, '못 보낸 카드'); await settle()
  for (const answer of [false, true]) {
    const asked = app.confirmBoardSignOut(); await settle()
    assert.ok(confirmState.resolve, '창이 열린다'); confirmState.resolve(answer)
    assert.equal(await asked, answer)
  }
})

test('옮긴 응답만 잃고 앱을 다시 열면 남겨 둔 것으로 알리지 않고 옮긴 것으로 끝낸다', async () => {
  const first = await openApp()
  add(first, '내 카드')
  await first.login()
  const moving = { columns: first.canvasMigration && JSON.parse(disk.get(KEY)).columns, cards: JSON.parse(disk.get(KEY)).cards.filter((card) => card.title === '내 카드').map((card) => ({ ...card, id: String(card.id) })), version: 1 }
  accounts.set('a', moving)
  await first.logout()
  const app = await openApp()
  await app.login()
  const [item] = app.canvasMigration.local.value
  assert.equal(app.canvasMigration.overlaps(item), false)
  await app.canvasMigration.adopt(item)
  assert.equal(app.canvasMigration.local.value.length, 0)
  assert.deepEqual(accounts.get('a').cards.map((card) => card.title), ['내 카드'])
})

test('옮기기 전에 계정 보드가 새로 생겼으면 덮어쓰지 않는다', async () => {
  const app = await openApp()
  add(app, '로컬 카드')
  await app.login()
  const [item] = app.canvasMigration.local.value
  add(app, '계정 카드'); await settle()
  await assert.rejects(app.canvasMigration.adopt(item), { kind: 'kept' })
  assert.deepEqual(accounts.get('a').cards.map((card) => card.title), ['계정 카드'])
})

test('컬럼 관리 창에서 충돌하면 창 안에서 알리고, 비교 행은 제목이 같은 카드도 따로 구분한다', () => {
  const view = readFileSync(new URL('../src/views/planner/ProjectCanvasView.vue', import.meta.url), 'utf8')
  const notice = '다른 곳에서 먼저 고쳤어요. 이 창을 닫고 어느 내용을 쓸지 골라 주세요.'
  assert.ok(view.slice(view.indexOf('<TbModal v-if="showColumns"')).includes(notice))
  assert.ok(notice in EN)
  assert.match(view, /key: 'card:' \+/)
  assert.equal([...readFileSync(new URL('../src/components/ConflictCompare.vue', import.meta.url), 'utf8').matchAll(/:key="row\.key \?\? row\.label"/g)].length, 2)
})

test('계정 보드를 아직 저장하지 못했으면 남겨 뒀다고 하지 않고 옮기지 못했다고 알린다', async () => {
  const app = await openApp()
  add(app, '로컬 카드')
  await app.login()
  const [item] = app.canvasMigration.local.value
  broken.PUT = 'network'; add(app, '계정 카드'); await settle()
  await assert.rejects(app.canvasMigration.adopt(item), (error) => error.kind !== 'kept')
  assert.ok(titles(app).includes('계정 카드'))
  assert.equal(app.canvasMigration.count(), 1)
})

/* ---------------- 묻지 않고 끝난 로그인과 탭 닫기(IMP-046 (2)) ---------------- */
const failedCard = async () => {
  const app = await openApp()
  const auth = await load('/src/features/auth/session.js')
  await app.login(); broken.PUT = 'network'; add(app, '못 보낸 카드'); await settle()
  return { app, auth }
}
test('세션 만료·다른 창 로그아웃으로 저장하지 못한 변경이 사라지면 내용은 남기지 않고 사실만 알린다', async () => {
  const { app, auth } = await failedCard()
  auth.clearSession(); user = null; await settle()
  assert.equal(auth.sessionNotice.lostBoard, true)
  assert.ok(![...disk.values(), ...tab.values()].some((value) => value.includes('못 보낸 카드')), '계정 본문을 브라우저에 쓰지 않는다')
  assert.ok(!titles(app).includes('못 보낸 카드'))
})
test('저장하지 못한 변경이 없거나 로그아웃 단추로 이미 물었으면 사라졌다고 알리지 않는다', async () => {
  const saved = await openApp()
  const auth = await load('/src/features/auth/session.js')
  await saved.login(); add(saved, '저장한 카드'); await settle()
  auth.clearSession(); await settle()
  assert.equal(auth.sessionNotice.lostBoard, false)
  const asked = await failedCard()
  await asked.auth.logout().catch(() => {}); await settle()
  assert.equal(asked.app.session.userId, undefined)
  assert.equal(asked.auth.sessionNotice.lostBoard, false)
})
test('다시 로그인하면 사라졌다는 안내를 지운다', async () => {
  const { auth } = await failedCard()
  auth.clearSession(); assert.equal(auth.sessionNotice.lostBoard, true)
  const plain = globalThis.fetch
  globalThis.fetch = async (url, options) => (String(url).endsWith('/api/auth/login') ? reply(200, { userId: 'a', accessToken: 't', refreshToken: 'r' }) : plain(url, options))
  try { await auth.login('a@example.test', 'password') } finally { globalThis.fetch = plain }
  assert.equal(auth.sessionNotice.lostBoard, false)
})
test('저장하지 못한 변경이 있을 때만 탭을 닫거나 새로 고칠 때 브라우저가 묻는다', async () => {
  globalThis.window = new EventTarget()
  try {
    const app = await openApp()
    const leaves = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
    assert.equal(leaves(), true, '로그아웃 상태')
    add(app, '로컬 카드')
    assert.equal(leaves(), true, '이 브라우저에 이미 저장했다')
    await app.login()
    const open = block(); add(app, '보내는 중')
    assert.equal(leaves(), false, '보내는 중')
    open(); await settle()
    assert.equal(leaves(), true, '저장됨')
    broken.PUT = 'network'; add(app, '못 보낸 카드'); await settle()
    assert.equal(leaves(), false, '실패')
    delete broken.PUT; await app.saveBoard()
    assert.equal(leaves(), true, '다시 저장됨')
    accounts.set('a', { ...accounts.get('a'), version: 99 }); add(app, '충돌 카드'); await settle()
    assert.equal(leaves(), false, '충돌')
    await app.logout()
    assert.equal(leaves(), true, '로그아웃하면 잃을 것이 없다')
  } finally { delete globalThis.window }
})
test('사라졌다는 안내는 앱 안내 한 줄과 로그인 화면에 두 언어로 보인다', () => {
  const read = (file) => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
  const app = read('App.vue')
  assert.equal(app.match(/session-ended/g).length, 2, '로그아웃 상태와 로그인 상태에 하나씩이라 함께 보이지 않는다')
  assert.match(app, /v-if="endLines\.length && !session\.userId" class="callout session-ended" role="alert"/)
  assert.match(read('features/auth/keptDrafts.mjs'), /lostBoard && \(signedIn \? 'boardLostSwitched' : 'boardLost'\)/)
  const text = '로그인이 끝나서, 저장을 확인하지 못한 프로젝트 캔버스 변경이 사라졌어요. 다시 로그인하면 마지막으로 저장된 보드를 볼 수 있어요.'
  assert.ok(read('views/auth/LoginView.vue').includes(`v-if="sessionNotice.lostBoard && !session.userId"`))
  assert.ok(read('views/auth/LoginView.vue').includes(text))
  assert.ok(read('features/i18n/messages.mjs').includes(text))
  assert.ok(EN[text])
})
test('데스크톱 앱도 이탈을 물어 창이 말없이 닫히지 않는 일을 막는다', () => {
  assert.match(readFileSync(new URL('../electron/main.cjs', import.meta.url), 'utf8'), /'will-prevent-unload'/)
})
// main.cjs를 가짜 electron으로 돌려 확인 창의 문구와 답에 따른 동작을 본다
const desktop = async (answer) => {
  const contents = {}, ipc = {}, shown = []
  const window = { webContents: { on: (name, fn) => { contents[name] = fn }, setWindowOpenHandler() {}, ipc: { on: (name, fn) => { ipc[name] = fn }, handle() {} } }, on() {}, loadURL() {}, loadFile() {} }
  let options, opened
  const electron = {
    app: { isPackaged: false, whenReady: () => ({ then: (fn) => { opened = fn() } }), on() {}, getPath: () => '/data', setName() {}, setPath() {}, requestSingleInstanceLock: () => true },
    BrowserWindow: Object.assign(function (value) { options = value; return window }, { getAllWindows: () => [window] }),
    dialog: { showMessageBoxSync: (_, value) => { shown.push(value); return answer } }, shell: {},
    protocol: { registerSchemesAsPrivileged() {}, handle() {} },
    session: { defaultSession: { on() {} } },
  }
  const source = readFileSync(new URL('../electron/main.cjs', import.meta.url), 'utf8')
  new Function('require', '__dirname', source)((name) => (name === 'electron' ? electron : { join: (...parts) => parts.join('/'), mkdirSync() {}, openLogin() {} }), '/app')
  // 창은 로그인 저장소를 연 다음에 만든다(IMP-105)
  await opened
  const leave = () => { let left = false; contents['will-prevent-unload']({ preventDefault: () => { left = true } }); return left }
  return { shown, leave, options, send: (channel, value) => ipc[channel]({}, value), language: (value) => ipc['timeflow:language']({}, value) }
}
test('데스크톱 화면은 표시 언어를 처음과 바뀔 때마다 이탈 확인 창이 듣는 채널로 보낸다(IMP-047 (4))', async () => {
  const sent = [], root = { lang: 'en' }; let ready, changed
  const electron = { contextBridge: { exposeInMainWorld() {} }, ipcRenderer: { send: (...args) => sent.push(args) } }
  const source = readFileSync(new URL('../electron/preload.cjs', import.meta.url), 'utf8')
  new Function('require', 'process', 'window', 'document', 'MutationObserver', source)(() => electron, { platform: 'test' }, { location: { protocol: 'timebar:' }, addEventListener: (_, fn) => { ready = fn } }, { documentElement: root }, class { constructor(fn) { changed = fn } observe() {} })
  ready(); root.lang = 'ko'; changed()
  const app = await desktop(1)
  for (const [channel, value] of sent) { app.send(channel, value); app.leave() }
  assert.deepEqual(app.shown.map((box) => box.buttons[0]), ['Leave', '나가기'])
})
test('데스크톱 이탈 확인 창은 화면의 표시 언어를 따르고, 취소가 기본이며 보안 설정을 풀지 않는다(IMP-047 (4))', async () => {
  const app = await desktop(1)
  assert.equal(app.leave(), false, '취소하면 창에 남는다')
  assert.deepEqual([app.shown[0].message, app.shown[0].buttons], ['저장하지 못한 변경이 있어요. 나갈까요?', ['나가기', '취소']])
  app.language('en'); app.leave()
  assert.deepEqual([app.shown[1].message, app.shown[1].buttons], ['Some changes were not saved. Leave anyway?', ['Leave', 'Cancel']])
  assert.doesNotMatch(app.shown[1].detail, /[가-힣]/)
  for (const other of ['ko', 'fr', 'constructor', null, { toString: () => 'en' }]) { app.language('en'); app.language(other); app.leave(); assert.match(app.shown.at(-1).message, /[가-힣]/) }
  for (const box of app.shown) assert.deepEqual([box.defaultId, box.cancelId], [1, 1])
  assert.equal((await desktop(0)).leave(), true, '나가기를 고르면 닫는다')
  const { contextIsolation, nodeIntegration, sandbox } = app.options.webPreferences
  assert.deepEqual([contextIsolation, nodeIntegration, sandbox], [true, false, true])
})

/* ---------------- 로그아웃 없이 바뀐 계정과 컬럼만 고친 보드(IMP-047 (2)·IMP-046 (3), DEC-107) ---------------- */
const signInAs = async (auth, id) => {
  const plain = globalThis.fetch
  globalThis.fetch = async (url, options) => (String(url).endsWith('/api/auth/login') ? reply(200, { userId: id, accessToken: 't-' + id, refreshToken: 'r-' + id }) : plain(url, options))
  user = id
  try { await auth.login(id + '@example.test', 'password') } finally { globalThis.fetch = plain }
  await settle()
}
test('로그아웃 없이 다른 계정으로 로그인해도 저장하지 못한 캔버스 변경이 사라졌다고 알린다', async () => {
  const { app, auth } = await failedCard()
  delete broken.PUT
  await signInAs(auth, 'b')
  assert.equal(auth.sessionNotice.lostBoard, true)
  assert.ok(!titles(app).includes('못 보낸 카드'))
  assert.ok(![...disk.values(), ...tab.values()].some((value) => value.includes('못 보낸 카드')))
  // 같은 계정의 토큰 갱신은 아직 읽지 않은 안내를 지우지 않는다
  const plain = globalThis.fetch
  let first = true
  globalThis.fetch = async (url, options) => {
    if (String(url).endsWith('/api/auth/refresh')) return reply(200, { userId: 'b', accessToken: 'new', refreshToken: 'new' })
    if (first) { first = false; return reply(401) }
    return plain(url, options)
  }
  try { await auth.authorizedFetch(PATH) } finally { globalThis.fetch = plain }
  assert.equal(auth.session.accessToken, 'new')
  assert.equal(auth.sessionNotice.lostBoard, true)
  await auth.logout().catch(() => {}); await settle()
  assert.equal(auth.sessionNotice.lostBoard, false, '잃을 것 없이 로그아웃하면 앞 안내가 남지 않는다')
})
test('저장된 보드에서 바로 바꾸거나 로그아웃 단추로 이미 물었으면 다음 계정에서 알리지 않는다', async () => {
  const app = await openApp()
  const auth = await load('/src/features/auth/session.js')
  await app.login(); add(app, '저장한 카드'); await settle()
  await signInAs(auth, 'b')
  assert.equal(auth.sessionNotice.lostBoard, false)
  const asked = await failedCard()
  await asked.auth.logout().catch(() => {}); await settle()
  await signInAs(asked.auth, 'b')
  assert.equal(asked.auth.sessionNotice.lostBoard, false)
})
test('바로 바뀐 계정의 안내는 로그인하라고 하지 않고, 앞 계정을 적지 않으며, 닫을 수 있다', async () => {
  const { SHELL } = await import('../src/features/i18n/messages.mjs')
  assert.equal(SHELL.boardLostSwitched.ko, '계정이 바뀌어서, 저장을 확인하지 못한 프로젝트 캔버스 변경이 사라졌어요.')
  assert.ok(SHELL.boardLostSwitched.en)
  const app = readFileSync(new URL('../src/App.vue', import.meta.url), 'utf8')
  const line = app.split('\n').find((text) => text.includes('endLines.length && session.userId'))
  assert.match(line, /role="alert"/)
  assert.match(line, /@click="closeEnd"/)
  assert.match(app, /if \(session\.userId\) everywhere\.failure = ''\n\s+sessionNotice\.ended = sessionNotice\.lostBoard = sessionNotice\.lostDraft = sessionNotice\.changeUnknown = false/)
  assert.doesNotMatch(line, /auth\/login/)
})
test('컬럼만 고친 로컬 보드도 옮기기 창에 나오고, 옮기면 다시 묻지 않는다', async () => {
  const app = await openApp()
  app.renameColumn('doing', '하는 중'); app.setWip('doing', 5)
  await app.login()
  const entry = app.canvasMigration, [item] = entry.local.value
  assert.deepEqual([entry.label, entry.count(item), entry.overlaps(item)], ['프로젝트 캔버스 컬럼 구성', 1, false])
  await entry.adopt(item)
  assert.deepEqual(accounts.get('a').columns.map((c) => c.title), ['할 일', '하는 중', '검토', '완료'])
  assert.deepEqual(accounts.get('a').cards, [], '시연 카드는 옮기지 않는다')
  assert.deepEqual(app.board.columns.map((c) => c.title), ['할 일', '하는 중', '검토', '완료'])
  assert.equal(entry.local.value.length, 0)
  assert.deepEqual(JSON.parse(disk.get(KEY)).columns.map((c) => [c.title, c.wip]), [['할 일', 0], ['진행중', 3], ['검토', 2], ['완료', 0]])
  await app.logout()
  assert.equal(app.board.cards.length, 8)
})
test('카드와 컬럼을 함께 고친 보드는 카드 수로 세고, 옮긴 뒤 컬럼 구성만 다시 묻지 않는다', async () => {
  const app = await openApp()
  app.renameColumn('doing', '하는 중'); add(app, '내 카드')
  await app.login()
  const entry = app.canvasMigration
  assert.deepEqual([entry.label, entry.count()], ['프로젝트 캔버스 카드', 1])
  await entry.adopt()
  assert.equal(entry.local.value.length, 0)
})
test('계정에 보드가 있으면 컬럼 구성은 옮기지 않고 그대로 뒀다고 알린다', async () => {
  const app = await openApp()
  app.renameColumn('doing', '하는 중')
  const before = disk.get(KEY)
  accounts.set('a', board('계정 카드'))
  await app.login()
  const entry = app.canvasMigration, [item] = entry.local.value
  assert.equal(entry.overlaps(item), true)
  assert.equal(entry.keptText, '계정에 이미 보드가 있어서 프로젝트 캔버스 컬럼 구성은 옮기지 않고 이 브라우저에 그대로 둬요.')
  assert.ok(EN[entry.keptText] && EN[entry.label])
  await assert.rejects(entry.adopt(item), { kind: 'kept' })
  assert.equal(disk.get(KEY), before)
})
test('고치지 않은 기본 보드는 옮기기 창에 나오지 않는다', async () => {
  const app = await openApp()
  await app.login()
  assert.equal(app.canvasMigration.local.value.length, 0)
})
