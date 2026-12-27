// 409 뒤의 "내 내용으로 다시 저장"과 삭제가 실제로 보낸 요청(방법·주소·version·본문)을 version을 검사하는 가짜 서버로 확인한다(UF-84).
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile, createRenderer, h, ref, ssrContextKey } from 'vue'
import { createMemoryHistory, createRouter, RouterView, useRoute } from 'vue-router'
import { drawn, load, mount, startSsr, stopSsr } from './helpers/ssr.mjs'
import { translate } from '../src/features/i18n/translate.mjs'

const originalFetch = globalThis.fetch
let api, session, confirmState
/** 한 자원(base)의 목록·조회·생성·수정·삭제. 그 자원의 쓰기는 sent에 남는다. fail(method, path)이 status를 주면 그 요청은 실패한다. */
function fakeServer(base, rows) {
  const db = new Map(rows.map((row) => [row.id, { version: 1, ...row }]))
  let made = 0
  const server = {
    db, sent: [], checklist: [], fail: () => 0,
    /** 다른 기기가 고친다. */
    change(id, patch) { const row = db.get(id); db.set(id, { ...row, ...patch, version: row.version + 1 }) },
    take() { return server.sent.splice(0) },
    async answer(method, path, body) {
      const [route, query] = path.split('?'), id = route.startsWith(base + '/') ? route.slice(base.length + 1).split('/')[0] : ''
      const version = body?.version ?? Number(new URLSearchParams(query).get('version') ?? NaN)
      if (method !== 'GET' && route.startsWith(base)) server.sent.push({ method, id, version, body })
      const forced = await server.fail(method, path)
      if (forced) return [forced]
      if (route.endsWith('/checklist-items')) return [200, server.checklist]
      if (route === base && method === 'GET') { const items = [...db.values()]; return [200, query ? { items, total: items.length } : items] }
      if (route === base) { const row = { ...body, id: 'n' + ++made, version: 1 }; db.set(row.id, row); return [201, row] }
      if (!id) return [200, query?.includes('page=') ? { items: [], total: 0 } : []]
      const row = db.get(id)
      if (!row) return [404]
      if (method === 'GET') return [200, row]
      if (version !== row.version) return [409]
      if (method === 'DELETE') { db.delete(id); return [200] }
      db.set(id, { ...row, ...body, version: row.version + 1 })
      return [200, db.get(id)]
    },
  }
  return server
}
globalThis.fetch = async (url, options = {}) => {
  const [status, data] = await api.answer(options.method ?? 'GET', String(url).replace(/^[a-z]+:\/\/[^/]+/, ''), options.body && JSON.parse(options.body))
  return new Response(JSON.stringify({ success: status < 400, data, message: '안내' }), { status })
}
const flush = async () => { for (let i = 0; i < 30; i++) await new Promise(setImmediate) }
/** 계정을 다시 넣어 저장소들이 이 서버의 목록을 새로 읽게 한다. */
async function signIn(base, rows) {
  session.userId = null
  api = fakeServer(base, rows)
  Object.assign(session, { accessToken: 'a', refreshToken: 'r', userId: 'u1' })
  await flush()
  return api
}
before(async () => {
  await startSsr()
  ;({ session } = await load('features/auth/session.js'))
  ;({ confirmState } = await load('design-system/components/tbConfirm.js'))
})
after(async () => { globalThis.fetch = originalFetch; await stopSsr() })

/* ---------- "이 회차부터" 저장의 충돌 뒤 "내 내용으로 다시 저장" ---------- */
const DAY = '2026-12-24'
const daily = (extra = {}) => ({ frequency: 'daily', interval: 1, weekdays: [], endMode: 'count', until: '', count: 10, ...extra })
const SERIES = { title: '회의', body: '', category: '업무', startDate: '2026-12-21', endDate: '2026-12-21', startTime: '09:00', endTime: '10:00', recurrence: daily() }
const cut = { recurrence: daily({ endMode: 'until', until: '2026-12-23' }) }
const GONE = '원래 반복이 바뀌어 이 회차부터 나눌 수 없어 저장하지 않았으니, 목록에서 원래 일정을 확인해 주세요.'
const brief = ({ method, id, version }) => (id ? `${method} ${id} ${version}` : method)
let seriesNo = 0
/** 일정 하나를 date 회차(없으면 전체)로 열고 scope로 제목을 고쳐 저장한다. 그 전에 다른 기기가 change대로 고쳐 두었다. */
async function saveEvent({ change, scope = 'following', date = DAY, series = {}, fail } = {}) {
  // 남은 새 일정은 저장소가 원래 일정 id로 기억하므로 시험마다 다른 id를 쓴다
  const id = 'e' + ++seriesNo
  const server = await signIn('/api/schedules', [{ ...SERIES, ...series, id }])
  if (fail) server.fail = fail
  const { vm } = await mount('views/events/EventListView.vue', {}, '/events')
  vm.activeId = id
  vm.openDetail(date)
  if (scope !== vm.scope) vm.selectScope(scope)
  vm.detailDraft.title = '바꾼 회의'
  if (change) server.change(id, change)
  vm.saveDetail()
  await flush()
  return { vm, server, id, row: () => server.db.get(id) }
}

test('다른 기기가 원래 반복을 바꿔 이 회차부터 나눌 수 없으면, "내 내용으로 다시 저장"이 원래 일정을 덮지 않고 이유를 알린다', async () => {
  const changes = {
    '이 회차 앞에서 끝남': cut,
    '이 회차가 없는 간격': { recurrence: daily({ interval: 2 }) },
    '이 회차를 건너뜀': { recurrence: daily({ exceptions: [{ date: DAY, action: 'skip' }] }) },
    '시작을 이 회차 뒤로 옮김': { startDate: '2026-12-28', endDate: '2026-12-28' },
    '시작을 이 회차로 옮김': { startDate: DAY, endDate: DAY },
    '반복을 없앰': { recurrence: { frequency: 'none' } },
  }
  for (const [name, change] of Object.entries(changes)) {
    const { vm, server, id, row } = await saveEvent({ change })
    assert.deepEqual(server.take().map(brief), ['POST', `PUT ${id} 1`, 'DELETE n1 1'], name)
    assert.ok(vm.conflict, name)
    const before = row()
    vm.keepMine()
    await flush()
    assert.deepEqual([server.take(), row()], [[], before], `${name}: 원래 일정을 덮지 않는다`)
    assert.deepEqual([vm.splitMessage, vm.scopeNote, vm.showDetailModal, vm.detailDraft.title], [GONE, '', true, '바꾼 회의'], `${name}: 입력을 남기고 알린다`)
    vm.saveDetail()
    vm.retryAction()
    await flush()
    assert.deepEqual([server.take(), vm.splitMessage], [[], GONE], `${name}: 다시 눌러도 보내지 않는다`)
  }
  assert.doesNotMatch(translate(GONE, 'en'), /[가-힣]/)
})

test('나누기의 새 일정을 다시 불러와 지운 뒤 다시 저장해 충돌해도 앞 회차를 지우지 않는다', async () => {
  let failing = true
  const { vm, server, id, row } = await saveEvent({ change: cut, fail: (method) => (failing && method === 'DELETE' ? 500 : 0) })
  failing = false
  await vm.recheckSplit()
  assert.equal(vm.splitLeft, undefined, '새 일정이 지워져 저장이 풀렸다')
  server.take()
  vm.saveDetail()
  await flush()
  assert.deepEqual(server.take().map(brief), ['POST', `PUT ${id} 1`, 'DELETE n2 1'])
  vm.keepMine()
  await flush()
  assert.deepEqual([server.take(), row().startDate, row().recurrence.until, vm.splitMessage], [[], '2026-12-21', '2026-12-23', GONE])
})

test('이 회차가 없어진 최신 내용을 쓰거나 "이 회차부터"를 다시 골라도 첫 회차로 보고 전체를 고치지 않는다', async () => {
  const { vm, server, row } = await saveEvent({ change: cut })
  server.take()
  vm.useLatest()
  for (const again of [() => {}, () => { vm.selectScope('this'); vm.selectScope('following') }]) {
    again()
    vm.detailDraft.title = '또 바꾼 회의'
    vm.saveDetail()
    await flush()
    assert.deepEqual([server.take(), row().title, vm.splitMessage], [[], '회의', GONE])
    assert.notEqual(vm.scopeNote, '첫 회차라 반복 전체를 바꿔요.')
  }
  // 전체 반복을 골라 저장하는 것은 막지 않는다. 보내지 못한 "이 회차부터"의 입력은 버릴지 묻는다(IMP-080 ①)
  vm.selectScope('all')
  assert.equal(vm.splitMessage, '')
  vm.detailDraft.title = '모두 바꾼 회의'
  vm.saveDetail()
  await flush()
  confirmState.resolve(true)
  await flush()
  assert.deepEqual([server.take().map(brief), row().title, vm.showDetailModal], [[`PUT ${row().id} 2`], '모두 바꾼 회의', false])
})

test('최신 원래 일정에 이 회차가 있으면 "내 내용으로 다시 저장"은 지금처럼 최신 일정을 나눈다', async () => {
  const { vm, server, id, row } = await saveEvent({ change: { title: '남의 제목' } })
  server.take()
  vm.keepMine()
  await flush()
  const [post, put] = server.take()
  assert.deepEqual([brief(post), post.body.startDate, post.body.title], ['POST', DAY, '바꾼 회의'])
  assert.deepEqual([brief(put), put.body.startDate, put.body.title, put.body.recurrence.until], [`PUT ${id} 2`, '2026-12-21', '남의 제목', '2026-12-23'])
  assert.deepEqual([vm.showDetailModal, row().version], [false, 3])
})

test('첫 회차의 "이 회차부터"·전체 반복·반복이 아닌 일정은 지금처럼 최신 version으로 전체를 저장한다', async () => {
  // 월·수 반복의 첫 회차는 시작일(화)이 아니라 수요일이다
  const weekly = { startDate: '2026-12-22', endDate: '2026-12-22', recurrence: daily({ frequency: 'weekly', weekdays: [1, 3] }) }
  const cases = {
    '첫 회차부터': { date: '2026-12-21' },
    '시작일이 아닌 첫 회차부터': { date: '2026-12-23', series: weekly },
    '전체 반복': { scope: 'all' },
    '전체 반복(그 회차가 없어짐)': { scope: 'all', change: cut },
    '반복이 아닌 일정': { scope: 'all', date: '', series: { recurrence: { frequency: 'none' } } },
  }
  for (const [name, options] of Object.entries(cases)) {
    const { vm, server, id, row } = await saveEvent({ change: { body: '남의 내용' }, ...options })
    assert.deepEqual(server.take().map(brief), [`PUT ${id} 1`], name)
    vm.keepMine()
    await flush()
    assert.deepEqual([server.take().map(brief), row().title, vm.showDetailModal, vm.splitMessage], [[`PUT ${id} 2`], '바꾼 회의', false, ''], name)
  }
})

test('로그인 전의 "이 회차부터"는 지금처럼 이 브라우저 목록에서 나누고, 첫 회차면 전체를 고친다', async () => {
  session.userId = null
  await flush()
  const { events } = await load('store/appState.js')
  const backup = events.value
  try {
    for (const [date, expected] of [[DAY, [['2026-12-24', '바꾼 회의'], ['2026-12-21', '회의']]], ['2026-12-21', [['2026-12-21', '바꾼 회의']]]]) {
      events.value = [{ ...SERIES, id: 1, date: '2026-12-21 09:00' }]
      const { vm } = await mount('views/events/EventListView.vue', {}, '/events')
      vm.activeId = 1
      vm.openDetail(date)
      vm.selectScope('following')
      vm.detailDraft.title = '바꾼 회의'
      vm.saveDetail()
      await flush()
      assert.deepEqual([events.value.map((row) => [row.startDate, row.title]), vm.showDetailModal], [expected, false], date)
    }
  } finally { events.value = backup }
})

test('나누는 중에 로그아웃되거나 계정이 바뀌면 다시 시도나 비교 화면 없이 그 사실을 알린다', async () => {
  // 원래 일정을 고치는 중에 바뀌거나, 409로 거절된 뒤 새 일정을 지우는 중에 바뀐다
  for (const [during, change] of [['PUT', undefined], ['DELETE', cut]]) {
    for (const next of [null, 'u2']) {
      const { vm } = await saveEvent({ change, fail: (method) => { if (method === during) session.userId = next; return 0 } })
      const name = `${during} 중 ${next ?? '로그아웃'}`
      assert.deepEqual([vm.splitMessage, vm.saving.state.status, vm.conflict, vm.showDetailModal, vm.detailDraft.title], ['계정이 바뀌어 저장 결과를 반영하지 않았어요.', 'idle', null, true, '바꾼 회의'], name)
    }
  }
})

const LEFT = '이 회차부터 저장하는 중 문제가 생겼어요. 새 일정이 남아 있을 수 있어 저장을 막았으니, 지우기 전에 목록을 다시 불러와 확인해 주세요.'
test('나누는 중 로그아웃했다가 같은 계정으로 돌아오면 저장을 막은 이유를 보인다', async () => {
  const { vm, server } = await saveEvent({ fail: (method) => { if (method === 'PUT') session.userId = null; return 0 } })
  assert.equal(vm.splitMessage, '계정이 바뀌어 저장 결과를 반영하지 않았어요.')
  server.fail = () => 0
  session.userId = 'u1'
  await flush()
  server.take()
  vm.saveDetail()
  await flush()
  assert.deepEqual([server.take(), Boolean(vm.splitLeft), vm.splitMessage], [[], true, LEFT])
})

test('새 일정이 남아 막힌 채 "이 회차부터"로 다시 저장해도 막은 이유와 다시 확인한 결과를 가리지 않는다', async () => {
  const { vm, server, id } = await saveEvent({ change: cut, fail: (method, path) => (method === 'DELETE' && path.includes('/n') ? 500 : 0) })
  const again = async () => {
    vm.selectScope('all')
    const job = vm.removeActive()
    await flush()
    confirmState.resolve(true)
    await job
    vm.selectScope('following')
    return () => { vm.keepMine(); return flush() }
  }
  await (await again())()
  assert.deepEqual([Boolean(vm.splitLeft), vm.splitMessage], [true, LEFT])
  // 새 일정이 다른 곳에서 바뀌어 지우지 않은 결과는 막힘도 함께 알리므로 그대로 둔다
  server.change(id, { body: '또 남의 내용' })
  const keep = await again()
  server.change('n1', { title: '남의 뒷부분' })
  await vm.recheckSplit()
  assert.match(vm.splitMessage, /저장은 계속 막아 뒀어요/)
  await keep()
  assert.match(vm.splitMessage, /저장은 계속 막아 뒀어요/)
})

/* ---------- 409로 막힌 삭제 ---------- */
const BLOCKED = '다른 곳에서 먼저 고쳐서 삭제하지 않았어요. 최신 내용을 확인한 뒤 다시 삭제해 주세요.'
const SCREENS = {
  일정: { base: '/api/schedules', row: SERIES, file: 'views/events/EventListView.vue', url: '/events', open: (vm) => { vm.activeId = 'd1'; vm.openDetail() }, draft: 'detailDraft', held: 'base', remove: 'removeActive', save: 'saveDetail' },
  '할 일': { base: '/api/tasks', row: { title: '회의', status: 'TODO' }, file: 'views/tasks/TaskDetailView.vue', url: '/tasks/d1', props: { id: 'd1' }, open: () => {}, draft: 'draft', held: 'base', remove: 'remove', save: 'save' },
  메모: { base: '/api/memos', row: { title: '회의', body: '' }, file: 'views/memo/MemoInboxView.vue', url: '/memos', open: (vm) => vm.openEdit(vm.visibleMemos[0]), draft: 'editDraft', held: 'editing', remove: 'removeMemo', save: 'saveEdit' },
  'D-Day': { base: '/api/ddays', row: { title: '회의', date: '2026-12-31', category: '개인', body: '' }, file: 'views/home/DdayDetailView.vue', url: '/dday/d1', open: () => {}, draft: 'draft', held: 'base', remove: 'remove', save: 'save' },
}
const forEachScreen = async (run) => {
  for (const [name, screen] of Object.entries(SCREENS)) {
    const server = await signIn(screen.base, [{ ...screen.row, id: 'd1' }])
    server.checklist = [{ id: 'c1', version: 1, title: '항목', completed: false }]
    const { vm } = await mount(screen.file, screen.props, screen.url)
    await flush()
    screen.open(vm)
    vm[screen.draft].title = '내 제목'
    /** 확인 창에 '예'를 누르며 삭제를 끝까지 돌리고, 그동안 보낸 쓰기 요청을 돌려준다. */
    const remove = async () => {
      const job = vm[screen.remove]()
      await flush()
      confirmState.resolve?.(true)
      await job
      return server.take().map(brief)
    }
    await run({ name, vm, server, remove, held: () => vm[screen.held]?.version, draft: () => vm[screen.draft].title, save: () => vm[screen.save]() })
  }
}

test('삭제가 409로 막히면 비교 화면에 최신 내용을 보이고, 다시 삭제하면 확인한 version으로 지운다. 그사이 또 바뀌면 다시 막힌다', () => forEachScreen(async ({ name, vm, server, remove, held }) => {
  server.change('d1', { title: '남의 제목' })
  assert.deepEqual(await remove(), ['DELETE d1 1'], name)
  assert.deepEqual([vm.conflict?.latest.title, vm.compareRows[0], vm.removeMessage, held()], ['남의 제목', { label: '제목', mine: '내 제목', latest: '남의 제목' }, BLOCKED, 1], name)
  server.change('d1', { title: '또 남의 제목' })
  assert.deepEqual(await remove(), ['DELETE d1 2'], name)
  assert.deepEqual([vm.conflict.latest.title, server.db.has('d1'), held()], ['또 남의 제목', true, 1], name)
  // 409가 아닌 실패는 비교 화면과 확인한 version을 그대로 둔다
  server.fail = (method) => (method === 'DELETE' ? 500 : 0)
  assert.deepEqual(await remove(), ['DELETE d1 3'], name)
  assert.deepEqual([vm.conflict.latest.title, vm.removeMessage], ['또 남의 제목', '삭제하지 못했어요. 잠시 뒤 다시 시도해 주세요.'], name)
  server.fail = () => 0
  assert.deepEqual([await remove(), server.db.has('d1')], [['DELETE d1 3'], false], name)
}))

test('할 일·D-Day를 지우는 중에 나가려 하면, 지우지 못한 까닭을 버릴지 묻는 창에 보인다', () => forEachScreen(async ({ name, vm, server }) => {
  if (!['할 일', 'D-Day'].includes(name)) return
  let release
  const held = new Promise((resolve) => { release = resolve })
  server.fail = async (method) => { if (method !== 'DELETE') return 0; await held; return 500 }
  const job = vm.remove()
  await flush()
  confirmState.resolve(true)
  await flush()
  const leaving = vm.mayLeave()
  await flush()
  assert.equal(confirmState.open, false, name)
  release()
  await job
  await flush()
  assert.equal(confirmState.opts.description, '삭제하지 못했어요. 잠시 뒤 다시 시도해 주세요. 지금까지 입력한 내용은 저장되지 않아요.', name)
  confirmState.resolve(false)
  assert.equal(await leaving, false, name)
  // 이미 본 까닭은 다음에 나갈 때 다시 붙이지 않는다
  const again = vm.mayLeave()
  await flush()
  assert.equal(confirmState.opts.description, '지금까지 입력한 내용은 저장되지 않아요.', name)
  confirmState.resolve(false)
  await again
}))

test('삭제 409는 저장 기준을 올리지 않는다. 고르기 전의 저장은 옛 version이라 다시 막힌다', () => forEachScreen(async ({ name, vm, server, remove, save }) => {
  server.change('d1', { title: '남의 제목' })
  await remove()
  save()
  await flush()
  assert.deepEqual([server.take().map(brief), server.db.get('d1').title, vm.conflict?.latest.title], [['PUT d1 1'], '남의 제목', '남의 제목'], name)
}))

test('삭제 409 뒤 "내 내용으로 다시 저장"을 고르면 최신 version으로 내 입력을 저장한다', () => forEachScreen(async ({ name, vm, server, remove }) => {
  server.change('d1', { title: '남의 제목' })
  await remove()
  vm.keepMine()
  await flush()
  assert.deepEqual([server.take().map(brief), server.db.get('d1').title, vm.removeMessage], [['PUT d1 2'], '내 제목', ''], name)
}))

test('삭제 409 뒤 서버 내용을 쓰면 입력과 기준이 최신이 되고, 삭제도 그 version으로 보낸다', () => forEachScreen(async ({ name, vm, server, remove, held, draft }) => {
  server.change('d1', { title: '남의 제목' })
  await remove()
  vm.useLatest()
  assert.deepEqual([vm.conflict, draft(), held(), vm.removeMessage], [null, '남의 제목', 2, ''], name)
  assert.deepEqual([await remove(), server.db.has('d1')], [['DELETE d1 2'], false], name)
}))

test('409가 아닌 삭제 실패와 최신 값을 못 읽은 충돌은 지금처럼 비교 화면 없이 알린다', () => forEachScreen(async ({ name, vm, server, remove }) => {
  server.fail = (method) => (method === 'DELETE' ? 500 : 0)
  assert.deepEqual([await remove(), await remove(), vm.conflict], [['DELETE d1 1'], ['DELETE d1 1'], null], name)
  assert.equal(vm.removeMessage, '삭제하지 못했어요. 잠시 뒤 다시 시도해 주세요.', name)
  server.change('d1', { title: '남의 제목' })
  server.fail = (method) => (method === 'GET' ? 500 : 0)
  assert.deepEqual([await remove(), vm.conflict], [['DELETE d1 1'], null], name)
  assert.match(vm.removeMessage, /최신 내용을 불러오지 못했으니/, name)
}))

test('저장하는 중에 누른 삭제는 보지 못한 최신 내용을 지우지 않는다. 409가 온 뒤 확인을 눌러도 같고, 비교 화면을 본 뒤에 누르면 그 version으로 지운다', () => forEachScreen(async ({ name, vm, server, remove, save }) => {
  server.change('d1', { title: '남의 제목' })
  const release = holdOne(server, 'PUT'), saved = save()
  await flush()
  const pressed = vm[SCREENS[name].remove]()
  await flush()
  // 묻지도 않고 막는다
  assert.equal(confirmState.open, false, name)
  release()
  await saved
  await flush()
  confirmState.resolve?.(true)
  await pressed
  assert.deepEqual([server.take().map(brief), vm.conflict?.latest.title, vm.removeMessage === BLOCKED], [['PUT d1 1'], '남의 제목', false], name)
  assert.deepEqual([await remove(), server.db.has('d1')], [['DELETE d1 2'], false], name)
}))

test('할 일의 완료 표시를 보내는 중에 누른 삭제는 받지 않는다. 내 변경을 다른 곳의 변경이라고 하지 않는다', async () => {
  const server = await signIn('/api/tasks', [{ ...SCREENS['할 일'].row, id: 'd1' }])
  const { vm } = await mount(SCREENS['할 일'].file, { id: 'd1' }, '/tasks/d1')
  await flush()
  let release
  server.fail = (method) => (method === 'GET' ? 0 : new Promise((resolve) => { server.fail = () => 0; release = () => resolve(0) }))
  const toggled = vm.toggleDone()
  await flush()
  const pressed = vm.remove()
  await flush()
  assert.equal(confirmState.open, false)
  release()
  await toggled
  confirmState.resolve?.(true)
  await pressed
  server.take()
  const job = vm.remove()
  await flush()
  confirmState.resolve(true)
  await job
  assert.deepEqual([server.take().map(brief), server.db.has('d1'), vm.removeMessage], [['DELETE d1 2'], false, ''])
})

test('할 일의 삭제 단추는 저장하는 동안 포커스를 받은 채 막히고 까닭을 알린다', async (t) => {
  const body = {}
  Object.assign(globalThis, { document: { body, activeElement: body }, Document: class {}, ShadowRoot: class {} })
  t.after(() => { for (const name of ['document', 'Document', 'ShadowRoot']) delete globalThis[name] })
  const server = await signIn('/api/tasks', [{ ...SCREENS['할 일'].row, id: 'd1' }])
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: { render: () => null } }] })
  await router.push('/tasks/d1')
  const none = () => null, names = ['ChecklistEditor', 'ConflictCompare', 'EditPresence', 'LinkedRecords', 'SaveStatus', 'StorageNote', 'TagMentionInput', 'TbPageHeader', 'TbStateView']
  const TbButton = await whole('design-system/components/TbButton.vue', { RouterLink: slot, AppIcon: none })
  const view = await drawn(SCREENS['할 일'].file, { id: 'd1', embedded: true }, { ...Object.fromEntries(names.map((name) => [name, none])), TbButton }, [router])
  await flush()
  const button = () => view.find('button').find((el) => el.class?.includes('task-detail-remove'))
  const state = () => { const el = button(); return [el['aria-disabled'], el.disabled, view.find('span').filter((span) => span.id && span.id === el['aria-describedby']).map(textOf).join()] }
  assert.deepEqual(state(), [undefined, undefined, ''])
  const vm = view.app._instance.setupState
  vm.draft.title = '내 제목'
  const release = holdOne(server, 'PUT'), saved = vm.save()
  await flush()
  assert.deepEqual(state(), ['true', undefined, '저장이 끝나면 지울 수 있어요.'])
  release()
  await saved
  await flush()
  assert.deepEqual(state(), [undefined, undefined, ''])
  view.app.unmount()
})

test('할 일 삭제 409는 최신 체크리스트도 비교하고, 못 읽으면 비교 화면 대신 못 읽었다고 알린다', async () => {
  const server = await signIn('/api/tasks', [{ id: 'd1', title: '회의', status: 'TODO' }])
  const { vm } = await mount('views/tasks/TaskDetailView.vue', { id: 'd1' }, '/tasks/d1')
  await flush()
  const remove = async () => { const job = vm.remove(); await flush(); confirmState.resolve(true); await job }
  server.change('d1', { title: '남의 제목' })
  server.checklist = [{ id: 'c1', version: 1, title: '남의 항목', completed: true }]
  server.fail = (method, path) => (path.endsWith('/checklist-items') ? 500 : 0)
  await remove()
  assert.equal(vm.conflict, null)
  assert.match(vm.removeMessage, /최신 내용을 불러오지 못했으니/)
  server.fail = () => 0
  await remove()
  assert.deepEqual([vm.compareRows.find((row) => row.label === '체크리스트')], [{ label: '체크리스트', mine: '', latest: '완료 · 남의 항목' }])
  // 고르기 전에는 화면의 체크리스트와 기준을 바꾸지 않는다
  assert.deepEqual([vm.draft.subtasks.length, vm.baseline.length], [0, 0])
})

test('일정 삭제 409의 "내 내용으로 다시 저장"은 앞서 실패한 회차 동작이 아니라 지금 고른 범위를 저장한다', async () => {
  for (const [scope, expected] of [['all', { title: '내 제목', exceptions: [] }], ['this', { title: '회의', exceptions: [{ date: DAY, action: 'override', title: '내 회차 제목' }] }]]) {
    const server = await signIn('/api/schedules', [{ ...SERIES, id: 'd1' }])
    const { vm } = await mount('views/events/EventListView.vue', {}, '/events')
    vm.activeId = 'd1'
    vm.openDetail(DAY)
    server.fail = (method) => (method === 'PUT' ? 500 : 0)
    vm.skipOccurrence()
    await flush()
    server.fail = () => 0
    vm.selectScope('all')
    server.change('d1', { body: '남의 내용' })
    const job = vm.removeActive()
    await flush()
    confirmState.resolve(true)
    await job
    if (scope === 'this') vm.selectScope('this')
    vm.detailDraft.title = '내 제목'
    vm.occurrenceDraft.title = '내 회차 제목'
    server.take()
    vm.keepMine()
    await flush()
    const [put, ...rest] = server.take()
    assert.deepEqual([brief(put), put.body.title, put.body.recurrence.exceptions ?? [], rest], ['PUT d1 2', expected.title, expected.exceptions, []], scope)
  }
})

test('일정 삭제가 비교 화면 뒤에 시간 초과여도 다시 읽어 없어졌으면 창을 닫는다', async () => {
  const server = await signIn('/api/schedules', [{ ...SERIES, id: 'd1' }])
  const { eventStore } = await load('store/appState.js')
  const { vm } = await mount('views/events/EventListView.vue', {}, '/events')
  vm.activeId = 'd1'
  vm.openDetail()
  server.change('d1', { title: '남의 제목' })
  const remove = async () => { const job = vm.removeActive(); await flush(); confirmState.resolve(true); await job }
  await remove()
  const send = eventStore.remove
  eventStore.remove = async (record) => { assert.equal(record.version, 2); server.db.delete(record.id); throw Object.assign(new Error('시간 초과'), { status: 504, timeout: true }) }
  try { await remove() } finally { eventStore.remove = send }
  assert.equal(vm.showDetailModal, false)
})

test('일정을 지우는 중에 다른 일정을 열면, 늦게 온 409의 비교 화면을 그 창에 띄우지 않는다', async () => {
  const server = await signIn('/api/schedules', [{ ...SERIES, id: 'd1' }, { ...SERIES, id: 'd2', title: '다른 일정' }])
  const { vm } = await mount('views/events/EventListView.vue', {}, '/events')
  vm.activeId = 'd1'
  vm.openDetail()
  server.change('d1', { title: '남의 제목' })
  let release
  server.fail = (method) => (method === 'DELETE' ? new Promise((resolve) => { release = () => resolve(0) }) : 0)
  const job = vm.removeActive()
  await flush()
  confirmState.resolve(true)
  await flush()
  vm.activeId = 'd2'
  vm.openDetail()
  vm.detailDraft.title = '다른 일정의 내 입력'
  release()
  await job
  const shown = vm.conflict?.latest.id
  if (shown) { vm.keepMine(); await flush() }
  assert.deepEqual([server.db.get('d1').title, shown, vm.base.id, vm.detailDraft.title], ['남의 제목', undefined, 'd2', '다른 일정의 내 입력'])
})

/** 화면을 아무것도 그리지 않는 렌더러로 붙인다. 주소가 바뀔 때 감시를 실제로 돌린다(앱은 같은 화면을 다시 쓴다). */
async function live(file, url, props) {
  const component = (await load(file)).default, node = () => ({})
  const router = createRouter({ history: createMemoryHistory(), routes: ['/dday/:id', '/tasks/:id', '/:p(.*)*'].map((path) => ({ path, component: { render: () => null } })) })
  await router.push(url)
  const { createApp } = createRenderer({ insert() {}, remove() {}, createElement: node, createText: node, createComment: node, setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null, patchProp() {} })
  let vm
  const left = ref(false)
  const app = createApp({ render: () => (left.value ? null : h(component, props)) }).use(router).provide(ssrContextKey, {})
  app.mixin({ created() { if (this.$.type === component) vm = this.$.setupState } })
  app.config.warnHandler = () => {} // SSR로 불러온 SFC에는 클라이언트 render가 없다는 경고뿐이다
  app.mount({})
  const go = async (to) => { await router.push(to); await flush() }
  return { app, vm, router, go, /** 다른 화면으로 옮긴다. app.unmount()는 라우터의 지금 주소까지 지운다. */ leave: async (to) => { left.value = true; await go(to) } }
}
const liveDday = () => live('views/home/DdayDetailView.vue', '/dday/d1')
/** method 요청 하나를 붙잡는다. 돌려준 함수가 놓아주고, 그 뒤 요청은 바로 답한다. */
function holdOne(server, method) {
  let release
  server.fail = (sent) => (sent === method ? new Promise((resolve) => { server.fail = () => 0; release = () => resolve(0) }) : 0)
  return () => release()
}
/** D-Day 상세의 삭제를 누르고 확인 창에 '예'를 누른다. job은 삭제까지 끝나면 풀린다. */
async function pressDelete(vm) {
  const job = vm.remove()
  await flush()
  confirmState.resolve?.(true)
  await flush()
  return { job }
}

test('D-Day 삭제가 409로 막힌 뒤나 막히기 전에 다른 D-Day로 옮기면, 비교 화면이 따라가 앞 D-Day를 덮지 않는다', async () => {
  for (const when of ['막힌 뒤', '막히기 전']) {
    const row = SCREENS['D-Day'].row
    const server = await signIn('/api/ddays', [{ ...row, id: 'd1' }, { ...row, id: 'd2', title: '다른 날' }])
    const { app, vm, go } = await liveDday()
    server.change('d1', { title: '남의 제목' })
    let release = () => {}
    if (when === '막히기 전') server.fail = (method) => (method === 'DELETE' ? new Promise((resolve) => { release = () => resolve(0) }) : 0)
    const { job } = await pressDelete(vm)
    await go('/dday/d2')
    vm.draft.title = '다른 날의 내 입력'
    release()
    await job
    const shown = vm.conflict?.latest.id
    if (shown) { vm.keepMine(); await flush() }
    assert.deepEqual([server.take().map(brief), server.db.get('d1').title, shown, vm.base.id, vm.draft.title], [['DELETE d1 1'], '남의 제목', undefined, 'd2', '다른 날의 내 입력'], when)
    app.unmount()
  }
})

test('D-Day 저장이 409로 막힌 뒤 다른 D-Day로 옮겨도 비교 화면이 따라가지 않는다', async () => {
  const row = SCREENS['D-Day'].row
  const server = await signIn('/api/ddays', [{ ...row, id: 'd1' }, { ...row, id: 'd2', title: '다른 날' }])
  const { app, vm, go } = await liveDday()
  server.change('d1', { title: '남의 제목' })
  await vm.save()
  assert.equal(vm.conflict?.latest.id, 'd1')
  await go('/dday/d2')
  if (vm.conflict) { vm.keepMine(); await flush() }
  assert.deepEqual([server.take().map(brief), server.db.get('d1').title, vm.conflict, vm.base.id], [['PUT d1 1'], '남의 제목', null, 'd2'])
  app.unmount()
})

const twoDdays = () => signIn('/api/ddays', [{ ...SCREENS['D-Day'].row, id: 'd1' }, { ...SCREENS['D-Day'].row, id: 'd2', title: '다른 날' }])

test('D-Day를 저장하는 중에 다른 D-Day로 옮긴 뒤 409가 와도 비교 화면이 뜨지 않고, 이어서 저장·삭제한 요청은 옮긴 D-Day로 간다', async () => {
  const server = await twoDdays()
  const { app, vm, go } = await liveDday()
  server.change('d1', { title: '남의 제목' })
  const release = holdOne(server, 'PUT'), job = vm.save()
  await flush()
  await go('/dday/d2')
  vm.draft.title = '다른 날의 내 입력'
  // 앞 저장이 끝나기 전에 누른 저장은 겹쳐 보내지 않고, 오류 없이 입력과 진행 상태를 그대로 둔다
  await vm.save()
  assert.deepEqual([server.take().map(brief), vm.saving.state.status, vm.draft.title], [['PUT d1 1'], 'saving', '다른 날의 내 입력'])
  release()
  await job
  assert.deepEqual([vm.conflict, vm.base.id, vm.draft.title, vm.saving.state.status], [null, 'd2', '다른 날의 내 입력', 'idle'])
  await vm.save()
  await (await pressDelete(vm)).job
  assert.deepEqual([server.take().map(brief), server.db.get('d1')?.title, server.db.has('d2')], [['PUT d2 1', 'DELETE d2 2'], '남의 제목', false])
  app.unmount()
})

test('D-Day 저장 409가 다른 D-Day로 옮긴 뒤 와도, 거기서 누른 "내 내용으로 다시 저장"이나 삭제가 앞 D-Day로 가지 않는다', async () => {
  for (const press of ['keepMine', 'remove']) {
    const server = await twoDdays()
    const { app, vm, go } = await liveDday()
    server.change('d1', { title: '남의 제목' })
    const release = holdOne(server, 'PUT'), job = vm.save()
    await flush()
    await go('/dday/d2')
    vm.draft.title = '다른 날의 내 입력'
    release()
    await job
    server.take()
    if (press === 'remove') await (await pressDelete(vm)).job
    else if (vm.conflict) await vm[press]()
    await flush()
    assert.deepEqual([server.take().map(brief), server.db.get('d1')?.title], [press === 'remove' ? ['DELETE d2 1'] : [], '남의 제목'], press)
    app.unmount()
  }
})

test('D-Day를 저장하는 중에 다른 D-Day로 옮긴 뒤 저장이 끝나도 옮긴 D-Day의 입력과 기준이 남는다', async () => {
  const server = await twoDdays()
  const { app, vm, go } = await liveDday()
  vm.draft.title = '첫 날의 내 입력'
  const release = holdOne(server, 'PUT'), job = vm.save()
  await flush()
  await go('/dday/d2')
  vm.draft.title = '다른 날의 내 입력'
  release()
  await job
  await flush()
  assert.deepEqual([server.db.get('d1').title, vm.base.id, vm.draft.title, vm.saving.state.status], ['첫 날의 내 입력', 'd2', '다른 날의 내 입력', 'idle'])
  app.unmount()
})

test('D-Day를 저장하는 중에 다른 곳에 갔다 돌아오면, 저장 전 내용으로 채운 입력이 방금 저장한 내용을 모르고 덮지 않는다', async () => {
  const server = await twoDdays()
  const { app, vm, go } = await liveDday()
  vm.draft.title = '첫 날의 내 입력'
  const release = holdOne(server, 'PUT'), job = vm.save()
  await flush()
  await go('/dday/d2')
  await go('/dday/d1')
  release()
  await job
  await vm.save()
  assert.deepEqual([vm.draft.title, server.db.get('d1').title, vm.conflict?.latest.title], ['회의', '첫 날의 내 입력', '첫 날의 내 입력'])
  app.unmount()
})

test('D-Day 고정이 다른 D-Day로 옮긴 뒤 끝나도, 옮긴 D-Day의 저장은 자기 version을 보낸다', async () => {
  const server = await twoDdays()
  const { app, vm, go } = await liveDday()
  const release = holdOne(server, 'PUT'), job = vm.pin()
  await flush()
  await go('/dday/d2')
  release()
  await job
  await vm.save()
  assert.deepEqual([server.take().map(brief), server.db.get('d1').pinned, vm.base.id, vm.conflict], [['PUT d1 1', 'PUT d2 1'], true, 'd2', null])
  app.unmount()
})

test('할 일을 저장·삭제하는 중에 다른 할 일로 옮긴 뒤 409가 와도 비교 화면이 뜨지 않고, 이어서 저장한 요청은 옮긴 할 일로 간다', async () => {
  for (const [method, action] of [['PUT', 'save'], ['DELETE', 'remove']]) {
    const server = await signIn('/api/tasks', [{ ...SCREENS['할 일'].row, id: 'd1' }, { ...SCREENS['할 일'].row, id: 'd2', title: '다른 일' }])
    const { app, vm, go } = await live('views/tasks/TaskDetailView.vue', '/tasks/d1')
    await flush()
    vm.draft.title = '첫 일의 내 입력'
    server.change('d1', { title: '남의 제목' })
    const release = holdOne(server, method), job = vm[action]()
    await flush()
    confirmState.resolve?.(true)
    await flush()
    await go('/tasks/d2')
    vm.draft.title = '다른 일의 내 입력'
    release()
    await job
    assert.deepEqual([server.take().map(brief), vm.conflict, vm.base.id, vm.draft.title], [[`${method} d1 1`], null, 'd2', '다른 일의 내 입력'], action)
    await vm.save()
    assert.deepEqual([server.take().map(brief), server.db.get('d1').title, server.db.get('d2').title], [['PUT d2 1'], '남의 제목', '다른 일의 내 입력'], action)
    app.unmount()
  }
})

test('할 일을 저장하는 중에 다른 곳에 갔다 돌아오면, 저장 전 내용으로 채운 입력이 방금 저장한 내용을 모르고 덮지 않는다', async () => {
  const server = await signIn('/api/tasks', [{ ...SCREENS['할 일'].row, id: 'd1' }, { ...SCREENS['할 일'].row, id: 'd2', title: '다른 일' }])
  const { app, vm, go } = await live('views/tasks/TaskDetailView.vue', '/tasks/d1')
  await flush()
  vm.draft.title = '첫 일의 내 입력'
  const release = holdOne(server, 'PUT'), job = vm.save()
  await flush()
  await go('/tasks/d2')
  await go('/tasks/d1')
  release()
  await job
  assert.deepEqual([vm.draft.title, vm.saving.state.status], ['회의', 'idle'])
  vm.draft.body = '돌아와 적은 내용'
  await vm.save()
  assert.deepEqual([server.db.get('d1').title, vm.conflict?.latest.title, vm.draft.body], ['첫 일의 내 입력', '첫 일의 내 입력', '돌아와 적은 내용'])
  app.unmount()
})

/* ---------- 저장·삭제하는 중에 주소가 바뀌어 다른 일정이 열릴 때 ---------- */
/** /events?id=d2에서 /events?id=d1로 와 d1을 열어 둔다. back()은 뒤로 가기로 d2를 다시 연다. */
async function liveEvents() {
  const server = await signIn('/api/schedules', [{ ...SERIES, id: 'd1' }, { ...SERIES, id: 'd2', title: '다른 일정' }])
  const screen = await live('views/events/EventListView.vue', '/events?id=d2')
  await screen.go('/events?id=d1')
  assert.equal(screen.vm.base.id, 'd1')
  screen.vm.detailDraft.title = '첫 일정의 내 입력'
  return { ...screen, server, back: async () => { screen.router.back(); await flush(); assert.equal(screen.vm.base.id, 'd2') } }
}
/** d2의 창이 열린 채 상태 문구·비교 화면 없이 풀려 있고, 이어서 저장하면 d2로 간다. */
async function savesSecond(vm, server, d1Title) {
  assert.deepEqual([vm.showDetailModal, vm.base?.id, vm.activeId, vm.conflict, vm.locked, vm.saving.state.status, vm.removing.state.status, vm.splitMessage], [true, 'd2', 'd2', null, false, 'idle', 'idle', ''])
  server.take()
  vm.detailDraft.title = '다른 일정의 내 입력'
  vm.saveDetail()
  await flush()
  assert.deepEqual([server.take().map(brief), server.db.get('d1')?.title, server.db.get('d2').title], [['PUT d2 1'], d1Title, '다른 일정의 내 입력'])
}

test('일정을 저장하는 중에 뒤로 가기로 다른 일정이 열리면, 늦은 저장 409가 그 창에 비교 화면을 띄우거나 앞 일정을 덮지 않는다', async () => {
  const { app, vm, server, back } = await liveEvents()
  server.change('d1', { title: '남의 제목' })
  const release = holdOne(server, 'PUT')
  vm.saveDetail()
  await flush()
  await back()
  // 앞 저장이 끝나기 전에는 새 창의 저장을 겹쳐 보내지 않는다
  vm.saveDetail()
  await flush()
  assert.deepEqual([server.take().map(brief), vm.locked], [['PUT d1 1'], true])
  release()
  await flush()
  if (vm.conflict) { vm.detailDraft.title = '다른 일정의 내 입력'; vm.keepMine(); await flush() }
  assert.deepEqual([server.take().map(brief), server.db.get('d1').title], [[], '남의 제목'])
  await savesSecond(vm, server, '남의 제목')
  app.unmount()
})

test('일정을 저장하는 중에 뒤로 가기로 다른 일정이 열리면, 저장이 끝나도 그 창을 닫지 않는다', async () => {
  const { app, vm, server, router, back } = await liveEvents()
  const release = holdOne(server, 'PUT')
  vm.saveDetail()
  await flush()
  await back()
  release()
  await flush()
  assert.equal(router.currentRoute.value.fullPath, '/events?id=d2')
  await savesSecond(vm, server, '첫 일정의 내 입력')
  app.unmount()
})

test('일정을 지우는 중에 뒤로 가기로 다른 일정이 열리면, 삭제가 끝나거나 막혀도 그 창을 닫거나 문구를 남기지 않는다', async () => {
  for (const outcome of ['성공', '409', '500']) {
    const { app, vm, server, back } = await liveEvents()
    if (outcome === '409') server.change('d1', { title: '남의 제목' })
    let release
    server.fail = (method) => (method === 'DELETE' ? new Promise((resolve) => { release = () => resolve(outcome === '500' ? 500 : 0) }) : 0)
    vm.removeActive()
    await flush()
    confirmState.resolve(true)
    await flush()
    await back()
    release()
    await flush()
    await savesSecond(vm, server, { 성공: undefined, 409: '남의 제목', 500: '회의' }[outcome])
    app.unmount()
  }
})

test('일정 삭제를 확인하는 사이 뒤로 가기로 다른 일정이 열리면, 확인 창이 닫히고 어느 일정도 지우지 않는다', async () => {
  const { app, vm, server, back } = await liveEvents()
  vm.removeActive()
  await flush()
  await back()
  assert.equal(confirmState.open, false)
  confirmState.resolve?.(true)
  await flush()
  assert.deepEqual([server.take().map(brief), [...server.db.keys()]], [[], ['d1', 'd2']])
  app.unmount()
})

test('나누는 중에 뒤로 가기로 다른 일정이 열린 뒤 새 일정이 남으면, 그 창은 그대로 두고 앞 일정만 계속 막는다', async () => {
  const { app, vm, server, go, back } = await liveEvents()
  await go('/events?id=d1&occurrence=' + DAY)
  vm.closeDetail()
  await flush()
  await go('/events?id=d2')
  await go('/events?id=d1&occurrence=' + DAY)
  vm.selectScope('following')
  vm.detailDraft.title = '바꾼 회의'
  let release
  server.fail = (method, path) => (method === 'PUT' ? new Promise((resolve) => { release = () => resolve(500) }) : method === 'DELETE' && path.includes('/n') ? 500 : 0)
  vm.saveDetail()
  await flush()
  await back()
  release()
  await flush()
  server.fail = () => 0
  await savesSecond(vm, server, '회의')
  await go('/events?id=d1')
  vm.detailDraft.title = '다시 저장'
  vm.saveDetail()
  await flush()
  assert.deepEqual([vm.base.id, Boolean(vm.splitLeft), vm.splitMessage, server.take()], ['d1', true, LEFT, []])
  app.unmount()
  // 남은 새 일정은 저장소가 d1로 기억하므로 뒤 시험을 막지 않게 정리한다
  assert.equal(await (await load('store/appState.js')).eventStore.recheckSplit('d1'), 'removed')
})

/* ---------- 삭제가 끝나기 전에 창이나 목록이 바뀔 때 ---------- */
/** 삭제를 누르고 확인까지 한다. 붙잡은 삭제면 진행 중인 채로 돌아온다. */
async function startRemove(vm) {
  vm.removeActive()
  await flush()
  confirmState.resolve(true)
  await flush()
}
/** 서버에는 반영됐을 수 있지만 답을 못 받은 요청의 오류(session.js withTimeout과 같은 모양). */
const timedOut = () => Object.assign(new Error('시간 초과 문구'), { status: 504, timeout: true })
/** 창이 가리키는 일정. 창·기준·기록을 붙일 일정이 어긋나지 않는지 본다. */
const shown = (vm) => [vm.showDetailModal, vm.base?.id, vm.active?.id]

test('일정을 지우는 중에 다른 일정에 갔다 돌아와도, 삭제가 끝나면 지워진 일정의 창을 닫고 409면 비교 화면을 보인다', async () => {
  for (const outcome of ['성공', '409']) {
    const { app, vm, server, router, go, back } = await liveEvents()
    if (outcome === '409') server.change('d1', { title: '남의 제목' })
    const release = holdOne(server, 'DELETE')
    await startRemove(vm)
    await back()
    await go('/events?id=d1')
    release()
    await flush()
    assert.deepEqual(server.take().map(brief), ['DELETE d1 1'], outcome)
    if (outcome === '성공') assert.deepEqual([vm.showDetailModal, vm.active?.id, router.currentRoute.value.fullPath], [false, 'd2', '/events'])
    else assert.deepEqual([...shown(vm), vm.conflict?.latest.title, vm.removeMessage], [true, 'd1', 'd1', '남의 제목', BLOCKED])
    app.unmount()
  }
})

test('일정 삭제가 시간 초과한 뒤 다른 일정의 창에는 앞 문구가 보이지 않고, 앞 일정을 다시 읽는 동안 난 그 일정의 삭제 실패 문구가 남는다', async () => {
  const { app, vm, server, back } = await liveEvents()
  let expire, read
  server.fail = (method) => (method === 'DELETE' ? new Promise((resolve, reject) => { expire = () => reject(timedOut()) }) : 0)
  await startRemove(vm)
  await back()
  server.fail = (method) => (method === 'GET' ? new Promise((resolve) => { read = () => resolve(0) }) : method === 'DELETE' ? 500 : 0)
  expire()
  await flush()
  assert.deepEqual([...shown(vm), vm.removeMessage, vm.locked, Boolean(read)], [true, 'd2', 'd2', '', false, true])
  await startRemove(vm)
  assert.equal(vm.removeMessage, '삭제하지 못했어요. 잠시 뒤 다시 시도해 주세요.')
  read()
  await flush()
  assert.deepEqual([...shown(vm), vm.removeMessage, server.take().map(brief)], [true, 'd2', 'd2', '삭제하지 못했어요. 잠시 뒤 다시 시도해 주세요.', ['DELETE d1 1', 'DELETE d2 1']])
  app.unmount()
})

test('시간 초과한 삭제가 반영됐는지 다시 읽는 동안 저장을 눌러도, 창이 가리키는 일정이 다른 일정으로 바뀌지 않는다', async () => {
  const { app, vm, server } = await liveEvents()
  let read, put
  server.fail = (method) => {
    if (method === 'DELETE') { server.db.delete('d1'); throw timedOut() }
    if (method === 'GET') return new Promise((resolve) => { read = () => resolve(0) })
    return method === 'PUT' ? new Promise((resolve) => { put = () => resolve(0) }) : 0
  }
  await startRemove(vm)
  assert.deepEqual([...shown(vm), vm.removeMessage], [true, 'd1', 'd1', '시간 초과 문구'])
  vm.saveDetail()
  await flush()
  read()
  await flush()
  assert.deepEqual([shown(vm), vm.events.map((row) => row.id)], [[true, 'd1', 'd1'], ['d2']], '저장하는 중')
  put()
  await flush()
  assert.deepEqual([...shown(vm), vm.saving.state.message, vm.detailDraft.title], [true, 'd1', 'd1', '다른 곳에서 삭제되어 저장하지 못했어요.', '첫 일정의 내 입력'])
  vm.closeDetail()
  await flush()
  assert.deepEqual([vm.showDetailModal, vm.active?.id], [false, 'd2'], '창을 닫으면 남은 일정을 고른다')
  app.unmount()
})

test('일정을 지우는 중에 비교 화면의 단추가 불려도 잠금이 풀리거나 저장을 보내지 않는다', async () => {
  for (const press of ['keepMine', 'useLatest']) {
    const { app, vm, server } = await liveEvents()
    server.change('d1', { title: '남의 제목' })
    await startRemove(vm)
    const release = holdOne(server, 'DELETE')
    await startRemove(vm)
    vm[press]()
    await flush()
    assert.deepEqual([vm.locked, server.take().map(brief)], [true, ['DELETE d1 1', 'DELETE d1 2']], press)
    release()
    await flush()
    assert.deepEqual([vm.showDetailModal, vm.locked, server.db.has('d1')], [false, false, false], press)
    app.unmount()
  }
})

/* ---------- 나누기가 저장된 것을 나중에 알았을 때 ---------- */
const LATER = '나누기는 저장됐지만 그 뒤에 고친 내용은 저장되지 않았어요. 목록에서 나뉜 새 일정을 열어 다시 고쳐 주세요.'
const REOPEN = '창을 닫고 일정을 다시 열면 이어서 고칠 수 있어요.'
/** "이 회차부터" 저장이 반영됐지만 답도 목록도 못 받아 막힌 창. 이제부터 서버는 정상이다. */
async function lostSplit() {
  let put = false
  const screen = await saveEvent({ fail: (method, path) => {
    if (method === 'PUT') { put = true; api.change(path.split('/')[3], cut); return 500 }
    return put && method === 'GET' ? 500 : 0
  } })
  screen.server.fail = () => 0
  screen.server.take()
  assert.equal(screen.vm.splitMessage, LEFT)
  return screen
}

test('나누기가 저장된 것을 다시 불러와 알았을 때, 보낸 뒤에 고친 입력이 있으면 창과 입력을 두고 알리고, 이어서 저장하지 않는다', async () => {
  const edits = {
    '같은 창에서 더 적음': (vm) => { vm.detailDraft.body = '막힌 뒤 적은 내용' },
    '보낸 제목을 연 때의 제목으로 되돌림': (vm) => { vm.detailDraft.title = '회의' },
    '창을 다시 열어 적음': (vm, id) => { vm.closeDetail(); vm.activeId = id; vm.openDetail(); vm.detailDraft.title = '다시 연 창의 제목' },
    '회차 창을 다시 열어 적음': (vm, id) => { vm.closeDetail(); vm.activeId = id; vm.openDetail('2026-12-22'); vm.occurrenceDraft.title = '다시 연 회차의 제목' },
  }
  for (const [name, edit] of Object.entries(edits)) {
    const { vm, server, id, row } = await lostSplit()
    edit(vm, id)
    const input = vm.snapshot()
    await vm.recheckSplit()
    assert.deepEqual([...shown(vm), vm.splitMessage, Boolean(vm.splitLeft), vm.snapshot() === input, server.take()], [true, id, id, `${LATER} ${REOPEN}`, false, true, []], name)
    // 이 창의 입력은 나뉘기 전 일정의 것이라, 나뉜 원래 일정과 새 일정에 쓰지 않는다
    const before = JSON.stringify([...server.db.values()])
    const save = () => (vm.scope === 'this' ? vm.saveOccurrence() : vm.saveDetail())
    save()
    await flush()
    assert.deepEqual([JSON.stringify([...server.db.values()]), row().recurrence.until, vm.conflict, server.take()], [before, '2026-12-23', null, []], name)
  }
})

test('나누기가 저장된 것을 다시 불러와 알았을 때, 보낸 뒤에 고친 것이 없으면 전처럼 창을 닫고 새 일정을 고른다', async () => {
  const views = {
    '같은 창': () => {},
    '다시 열기만 함': (vm, id) => { vm.closeDetail(); vm.activeId = id; vm.openDetail() },
    '범위만 바꿈': (vm) => vm.selectScope('all'),
  }
  for (const [name, view] of Object.entries(views)) {
    const { vm, server, id } = await lostSplit()
    view(vm, id)
    await vm.recheckSplit()
    assert.deepEqual([vm.showDetailModal, vm.activeId, server.take()], [false, 'n1', []], name)
  }
})

test('나누기 뒤에 고친 내용이 저장되지 않았다는 안내는 영어로도 나온다', () => {
  assert.match(translate(LATER, 'en'), /^The split was saved, but/)
})

/* ---------- 다른 기기가 바꾼 반복과 "내 내용으로 다시 저장" ---------- */
const skipOf = (date) => ({ date, action: 'skip' })
const skipsOf = (row) => (row?.recurrence.exceptions ?? []).filter((item) => item.action === 'skip').map((item) => item.date)
/** 일정을 열어 고친 뒤 막히게 하고 "내 내용으로 다시 저장"한다. 다른 기기는 26일을 건너뛰게 했다. */
async function keepMineAfter({ scope, edit = () => {}, by = 'save', theirs = { recurrence: daily({ exceptions: [skipOf('2026-12-26')] }) }, series }) {
  const id = 'e' + ++seriesNo
  const server = await signIn('/api/schedules', [{ ...SERIES, ...series, id }])
  const { vm } = await mount('views/events/EventListView.vue', {}, '/events')
  vm.activeId = id
  vm.openDetail(scope === 'all' ? '' : DAY)
  if (scope === 'this') vm.occurrenceDraft.title = '내 제목'
  else { vm.selectScope(scope); vm.detailDraft.title = '내 제목'; edit(vm.detailDraft) }
  server.change(id, theirs)
  if (by === 'remove') await startRemove(vm)
  else if (scope === 'this') vm.saveOccurrence()
  else vm.saveDetail()
  await flush()
  const rows = vm.compareRows.map((row) => ({ ...row }))
  const made = () => [...server.db.values()].find((row) => row.id !== id)
  server.take()
  vm.keepMine()
  await flush()
  return { vm, server, id, rows, row: () => server.db.get(id), made }
}

test('내가 반복을 바꾸지 않았으면 "내 내용으로 다시 저장"이 다른 기기가 건너뛴 회차를 되살리지 않는다', async () => {
  // 모든 회차: 저장 409와 삭제 409의 비교 화면과 결과가 같다
  const [saved, removed] = [await keepMineAfter({ scope: 'all' }), await keepMineAfter({ scope: 'all', by: 'remove' })]
  assert.deepEqual(removed.rows, saved.rows)
  for (const { vm, server, id, row } of [saved, removed]) {
    assert.deepEqual([server.take().map(brief), row().title, skipsOf(row()), row().recurrence.count, vm.showDetailModal], [[`PUT ${id} 2`], '내 제목', ['2026-12-26'], 10, false])
  }
  // 이 회차부터: 앞부분은 최신 반복으로 끝나고, 새 일정이 건너뛴 회차를 이어받는다
  const following = await keepMineAfter({ scope: 'following' })
  assert.deepEqual([following.row().title, following.row().recurrence.until, skipsOf(following.row())], ['회의', '2026-12-23', []])
  assert.deepEqual([following.made().title, following.made().startDate, skipsOf(following.made()), following.made().recurrence.count], ['내 제목', DAY, ['2026-12-26'], 7])
  // 이 회차만: 이 회차의 변경만 더한다
  const one = await keepMineAfter({ scope: 'this' })
  assert.deepEqual([one.row().title, one.row().recurrence.exceptions, one.made()], ['회의', [{ date: DAY, action: 'override', title: '내 제목' }, skipOf('2026-12-26')], undefined])
})

test('다른 기기가 간격·횟수를 바꿨어도 내가 반복을 바꾸지 않았으면 최신 반복을 쓴다', async () => {
  const theirs = { recurrence: daily({ interval: 3, count: 6 }) } // 21·24·27일…
  const all = await keepMineAfter({ scope: 'all', theirs })
  assert.deepEqual([all.row().title, all.row().recurrence.interval, all.row().recurrence.count], ['내 제목', 3, 6])
  const following = await keepMineAfter({ scope: 'following', theirs })
  assert.deepEqual([following.row().recurrence.until, following.row().recurrence.interval, following.made().title, following.made().recurrence.interval, following.made().recurrence.count], ['2026-12-23', 3, '내 제목', 3, 5])
})

test('내가 반복을 바꿨으면 "내 내용으로 다시 저장"이 전처럼 내 반복을 보낸다', async () => {
  const mine = {
    간격: (draft) => { draft.recurrence = { ...draft.recurrence, interval: 2 } },
    '회차 예외 되돌리기': (draft) => { draft.recurrence = { ...draft.recurrence, exceptions: draft.recurrence.exceptions.filter((item) => item.date !== '2026-12-28') } },
  }
  const series = { recurrence: daily({ exceptions: [skipOf('2026-12-28')] }) }
  const theirs = { recurrence: daily({ exceptions: [skipOf('2026-12-26'), skipOf('2026-12-28')] }) }
  for (const [name, edit] of Object.entries(mine)) {
    const kept = name === '간격' ? ['2026-12-28'] : [], interval = name === '간격' ? 2 : 1
    for (const by of ['save', 'remove']) {
      const { row } = await keepMineAfter({ scope: 'all', edit, series, theirs, by })
      assert.deepEqual([row().title, skipsOf(row()), row().recurrence.interval], ['내 제목', kept, interval], `${name} ${by}`)
    }
    const { row, made } = await keepMineAfter({ scope: 'following', edit, series, theirs })
    assert.deepEqual([row().recurrence.until, made().title, skipsOf(made()), made().recurrence.interval], ['2026-12-23', '내 제목', kept, interval], name)
  }
})

test('다시 저장하는 사이 다른 기기가 또 건너뛰면, 두 번째 "내 내용으로 다시 저장"도 그 회차를 되살리지 않는다', async () => {
  for (const scope of ['all', 'following']) {
    const id = 'e' + ++seriesNo
    const server = await signIn('/api/schedules', [{ ...SERIES, id }])
    const { vm } = await mount('views/events/EventListView.vue', {}, '/events')
    vm.activeId = id
    vm.openDetail(scope === 'all' ? '' : DAY)
    vm.selectScope(scope)
    vm.detailDraft.title = '내 제목'
    server.change(id, { recurrence: daily({ exceptions: [skipOf('2026-12-26')] }) })
    vm.saveDetail()
    await flush()
    server.change(id, { recurrence: daily({ exceptions: [skipOf('2026-12-26'), skipOf('2026-12-27')] }) })
    vm.keepMine()
    await flush()
    vm.keepMine()
    await flush()
    const target = scope === 'all' ? server.db.get(id) : [...server.db.values()].find((row) => row.id !== id)
    assert.deepEqual([target.title, skipsOf(target)], ['내 제목', ['2026-12-26', '2026-12-27']], scope)
  }
})

test('나누기가 저장된 뒤 다시 연 창에서 "내 내용으로 다시 저장"해도, 나뉜 원래 일정의 반복을 되살려 새 일정과 겹치지 않는다', async () => {
  const { vm, server, id, row } = await lostSplit()
  await vm.recheckSplit()
  vm.closeDetail()
  vm.activeId = id
  vm.openDetail()
  vm.detailDraft.title = '다시 연 창의 제목'
  server.change(id, { body: '남의 내용' })
  vm.saveDetail()
  await flush()
  vm.keepMine()
  await flush()
  assert.deepEqual([row().title, row().recurrence.until, server.db.get('n1').title, server.db.size], ['다시 연 창의 제목', '2026-12-23', '바꾼 회의', 2])
})

test('최신 반복과 내 시각이 맞지 않거나 이 회차부터 나눌 수 없으면, 보내지 않고 이유를 보이며 입력을 남긴다', async () => {
  const theirs = { recurrence: daily({ exceptions: [{ date: '2026-12-26', action: 'override', startTime: '09:40' }] }) }
  const early = await keepMineAfter({ scope: 'all', theirs, edit: (draft) => { draft.endTime = '09:30' } })
  assert.deepEqual([early.server.take(), early.row().title, early.vm.showDetailModal, early.vm.detailDraft.title, early.vm.detailDraft.endTime, early.vm.eventError(early.vm.detailDraft)], [[], '회의', true, '내 제목', '09:30', '2026-12-26 회차의 종료 시각은 시작 이후로 정해주세요.'])
  const gone = await keepMineAfter({ scope: 'following', theirs: cut })
  assert.deepEqual([gone.server.take(), gone.vm.splitMessage, gone.vm.detailDraft.title, gone.vm.detailDraft.recurrence.endMode], [[], GONE, '내 제목', 'count'])
})

test('이 회차 건너뛰기를 "내 내용으로" 다시 보내다 실패해도, 고친 것이 없는 창을 작성 중으로 보지 않는다', async () => {
  const { vm, server, id } = await saveEvent({ scope: 'this', change: { recurrence: daily({ exceptions: [skipOf('2026-12-26')] }) } })
  vm.useLatest()
  server.change(id, { recurrence: daily({ exceptions: [skipOf('2026-12-27')] }) })
  vm.skipOccurrence()
  await flush()
  server.fail = () => 500
  vm.keepMine()
  await flush()
  assert.deepEqual([vm.saving.state.status, vm.snapshot() === vm.pristine], ['failed', true])
})

test('다른 기기가 시작일을 옮겼으면 "내 내용으로 다시 저장"이 내 시작일과 남의 반복을 섞지 않고 내 반복을 보낸다', async () => {
  const { eventOccurrences } = await load('utils/recurrence.mjs')
  const weekly = (weekdays, extra) => daily({ frequency: 'weekly', weekdays, endMode: 'never', ...extra })
  const on = (date, recurrence) => ({ startDate: date, endDate: date, recurrence })
  const cases = {
    // 섞이면 수요일 시작 + 월요일 반복 + 12-25 종료라 회차가 하나도 없다
    '앞 요일로 옮김': { series: on('2026-12-23', weekly([3], { endMode: 'until', until: '2026-12-25' })), theirs: on('2026-12-21', weekly([1], { endMode: 'until', until: '2026-12-25' })), dates: ['2026-12-23'] },
    // 섞이면 12-23, 01-06…으로 두 사람의 것과 모두 다르다
    '격주를 다음 주 다른 요일로 옮김': { series: on('2026-12-21', weekly([1], { interval: 2 })), theirs: on('2026-12-30', weekly([3], { interval: 2 })), dates: ['2026-12-21', '2027-01-04', '2027-01-18'] },
  }
  for (const [name, { series, theirs, dates }] of Object.entries(cases)) {
    for (const by of ['save', 'remove']) {
      const { server, id, row, vm } = await keepMineAfter({ scope: 'all', series, theirs, by })
      assert.deepEqual([server.take().map(brief), row().title, eventOccurrences([row()], '2026-12-14', '2027-01-20').map((item) => item.startDate), vm.showDetailModal], [[`PUT ${id} 2`], '내 제목', dates, false], `${name} ${by}`)
    }
  }
})

test('내가 시작일을 옮겼으면 "내 내용으로 다시 저장"이 남의 반복을 섞지 않고 내 반복을 보낸다', async () => {
  const { eventOccurrences } = await load('utils/recurrence.mjs')
  const mondays = daily({ frequency: 'weekly', weekdays: [1], endMode: 'never' })
  for (const by of ['save', 'remove']) {
    const { server, id, row, vm } = await keepMineAfter({ scope: 'all', by, series: { recurrence: mondays }, theirs: { recurrence: { ...mondays, endMode: 'until', until: '2026-12-25' } }, edit: (draft) => { draft.startDate = draft.endDate = '2026-12-23' } })
    // 섞이면 수요일 시작 + 월요일 반복 + 12-25 종료라 회차가 하나도 없다
    assert.deepEqual([server.take().map(brief), row().title, row().startDate, eventOccurrences([row()], '2026-12-14', '2027-01-05').map((item) => item.startDate), vm.showDetailModal], [[`PUT ${id} 2`], '내 제목', '2026-12-23', ['2026-12-28', '2027-01-04'], false], by)
  }
})

test('다른 기기가 시작일을 옮겼어도 "이 회차부터"는 최신 반복을 나눈 뒷부분을 쓴다', async () => {
  const { row, made } = await keepMineAfter({ scope: 'following', theirs: { startDate: '2026-12-22', endDate: '2026-12-22', recurrence: daily({ exceptions: [skipOf('2026-12-26')] }) } })
  assert.deepEqual([row().startDate, row().recurrence.until, made().title, made().startDate, skipsOf(made()), made().recurrence.count], ['2026-12-22', '2026-12-23', '내 제목', DAY, ['2026-12-26'], 8])
})

/* ---------- 누른 결과 문구를 보이는 곳까지 옮기기 ---------- */
/** 일정을 열어 고치고, 창 아래쪽 문구 자리를 대신 넣는다. moved()는 그사이 보이게 옮긴 자리다. 누른 단추에서 포커스를 가져가면 그것도 남는다. */
async function openNoted({ scope = 'all', series } = {}) {
  const id = 'e' + ++seriesNo, moves = []
  const server = await signIn('/api/schedules', [{ ...SERIES, ...series, id }, { ...SERIES, id: id + 'b', title: '다른 일정' }])
  const { vm } = await mount('views/events/EventListView.vue', {}, '/events')
  const open = (which = id) => { vm.activeId = which; vm.openDetail(scope === 'all' ? '' : DAY); if (scope !== vm.scope) vm.selectScope(scope); vm.detailDraft.title = '내 제목' }
  open()
  const spot = (name) => ({ scrollIntoView: (how) => moves.push(how?.block === 'nearest' ? name : `${name} ${JSON.stringify(how)}`), focus: () => moves.push(name + ' 포커스') })
  Object.assign(vm, { splitNote: spot('막힘'), saveNote: { $el: spot('저장') }, removeNote: spot('삭제') })
  return { vm, server, id, open, moved: () => moves.splice(0), save: async () => { vm.saveDetail(); await flush() }, remove: () => startRemove(vm) }
}

test('일정 저장·삭제를 눌러 막히거나 실패하면 그 문구가 보이게 창을 옮기고, 포커스는 옮기지 않는다', async () => {
  // 나눌 수 없어 막힘. 같은 문구가 떠 있어도 다시 누르면 다시 보인다
  const gone = await openNoted({ scope: 'following' })
  gone.server.change(gone.id, cut)
  await gone.save()
  gone.vm.useLatest()
  gone.moved()
  for (const press of ['처음', '다시']) {
    await gone.save()
    assert.deepEqual([gone.vm.splitMessage, gone.moved()], [GONE, ['막힘']], press)
  }
  // 새 일정이 남아 막힘
  const left = await openNoted({ scope: 'following' })
  left.server.fail = (method, path) => (method === 'PUT' || (method === 'DELETE' && path.includes('/n')) ? 500 : 0)
  await left.save()
  assert.deepEqual([left.vm.splitMessage, left.moved()], [LEFT, ['막힘']])
  // 저장 실패와 삭제 실패. 앞의 실패 문구가 남아 있어도 방금 누른 것의 문구로 옮긴다
  const { vm, server, moved, save, remove } = await openNoted()
  server.fail = (method) => (method === 'GET' ? 0 : 500)
  await save()
  assert.deepEqual([vm.saving.state.status, moved()], ['failed', ['저장']])
  await remove()
  assert.deepEqual([Boolean(vm.removeMessage), moved()], [true, ['삭제']])
  vm.retryAction()
  await flush()
  assert.deepEqual([Boolean(vm.removeMessage), moved()], [true, ['저장']])
  server.fail = (method) => { if (method === 'DELETE') throw timedOut(); return 0 }
  await remove()
  assert.deepEqual([vm.removeMessage, moved()], ['시간 초과 문구', ['삭제']])
})

test('비교 화면이 뜰 때, 저장·삭제가 됐을 때, 창을 열거나 다른 일정으로 옮길 때는 창을 옮기지 않는다', async () => {
  for (const press of ['save', 'remove']) {
    const screen = await openNoted()
    screen.server.change(screen.id, { title: '남의 제목' })
    await screen[press]()
    assert.deepEqual([Boolean(screen.vm.conflict), screen.moved()], [true, []], `${press} 409`)
    const done = await openNoted()
    await done[press]()
    assert.deepEqual([done.vm.showDetailModal, done.moved()], [false, []], `${press} 성공`)
    // 답이 오기 전에 다른 일정으로 옮겼으면 그 창을 건드리지 않는다
    const late = await openNoted(), release = holdOne(late.server, press === 'save' ? 'PUT' : 'DELETE')
    late.server.db.delete(late.id)
    await late[press]()
    late.open(late.id + 'b')
    release()
    await flush()
    assert.deepEqual([late.vm.base.id, late.moved()], [late.id + 'b', []], `${press} 늦은 실패`)
  }
  // 새 일정이 남은 일정은 창을 열자마자 막은 이유가 있다
  const { vm, server, id, open, moved, save } = await openNoted({ scope: 'following' })
  server.fail = (method, path) => (method === 'PUT' || (method === 'DELETE' && path.includes('/n')) ? 500 : 0)
  await save()
  moved()
  for (const next of [id + 'b', id]) { open(next); await flush() }
  vm.closeDetail()
  open()
  await flush()
  assert.deepEqual([vm.splitMessage, moved()], [LEFT, []])
})

test('일정 창의 문구 자리가 실제 화면과 이어져 있고, "이 일정 기록 시작"은 "다시 불러오기"와 다른 줄에 간격을 두고 놓인다', () => {
  const source = readFileSync(new URL('../src/views/events/EventListView.vue', import.meta.url), 'utf8')
  assert.match(source, /<p v-if="splitMessage" ref="splitNote" [^>]*class="input-field-help split-note"/)
  assert.match(source, /\.split-note \{ scroll-margin-bottom: calc\(var\(--hit-min\) \+ var\(--space-lg\)\); \}/)
  assert.match(source, /<SaveStatus ref="saveNote" /)
  assert.match(source, /<p v-if="removeMessage" ref="removeNote" /)
  assert.match(source, /class="button-secondary" style="display: flex; margin-top: var\(--space-lg\)"[^\n]*tr\('이 일정 기록 시작'\)/)
})

/* ---------- 실제 template으로 그린 일정 창: 나누기 안내 뒤의 저장, 없는 회차, 비교 화면의 반복(IMP-072 (1)(12)(13)) ---------- */
const MISSING = `다른 기기에서 반복이 바뀌어 ${DAY} 회차가 없어요. 입력한 내용은 저장하지 않았어요.`
const SKIPPED = `다른 기기에서 ${DAY} 회차를 건너뛰었어요. 입력한 내용은 저장하지 않았어요.`
const KEPT = '다시 저장해도 최신 내용은 그대로 남아요.'
const KEEP = '내 내용으로 다시 저장', LATEST = '서버 내용 쓰기'
const textOf = (el) => (el.text + el.kids.map(textOf).join('')).trim()
const slot = (_, { slots }) => slots.default?.()
/** 자식까지 실제 template으로 엮은 컴포넌트. */
async function whole(file, components = {}) {
  const sfc = (await load(file)).default, source = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
  return { ...sfc, ssrRender: undefined, setup: (own, context) => ({ ...sfc.setup(own, context) }), render: compile(source.slice(source.indexOf('<template>') + 10, source.lastIndexOf('</template>'))), components }
}
/** 일정 화면을 그려 id 일정의 창을 연다. press는 브라우저처럼 단추에 포커스를 준 뒤 누른다. date가 없으면 반복 전체로 연다. */
async function eventWindow(t, { series = {}, date = DAY } = {}) {
  const id = 'e' + ++seriesNo, server = await signIn('/api/schedules', [{ ...SERIES, ...series, id }])
  const body = {}
  Object.assign(globalThis, { document: { body, activeElement: body, querySelectorAll: () => [], querySelector: () => null }, Document: class {}, ShadowRoot: class {} })
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: { render: () => null } }] })
  await router.push('/events')
  const none = () => null, TbButton = await whole('design-system/components/TbButton.vue', { RouterLink: slot, AppIcon: none })
  const TbModal = (props, { slots }) => h('dialog', { 'data-dirty': String(props.dirty) }, [slots.default?.(), slots.footer?.()])
  const stubs = Object.fromEntries(['PageActions', 'StorageNote', 'ListFilterBar', 'RichText', 'PersonTag', 'EventDateFields', 'RepeatSettings', 'TagMentionInput', 'LinkedRecords'].map((name) => [name, none]))
  const view = await drawn('views/events/EventListView.vue', {}, { ...stubs, TbModal, TbButton, ConflictCompare: await whole('components/ConflictCompare.vue'), SaveStatus: await whole('components/SaveStatus.vue') }, [router])
  let shown = true
  const unmount = () => { if (shown) view.app.unmount(); shown = false }
  t.after(() => { unmount(); for (const name of ['document', 'Document', 'ShadowRoot']) delete globalThis[name] })
  const vm = view.app._instance.setupState
  const open = async (at = date) => { vm.activeId = id; vm.openDetail(at); await flush() }
  const inside = (tag) => view.find('dialog').flatMap(function all(el) { return [el, ...el.kids.flatMap(all)] }).filter((el) => el.tag === tag)
  const button = (label) => inside('button').find((el) => textOf(el).startsWith(label))
  const press = async (label) => { const el = button(label); assert.ok(el, `"${label}" 단추가 있다`); el.focus(); el.on.click({ preventDefault() {} }); await flush() }
  const alert = () => inside('p').filter((el) => el.role === 'alert').map(textOf).join(' / ')
  /** 저장하는 단추마다 [이름, 막혔는지, 단추에 이어진 이유]. */
  const saves = () => ['저장하기', '이 회차 건너뛰기', '변경 되돌리기'].map((label) => [label, button(label)]).filter(([, el]) => el)
    .map(([label, el]) => [label, el['aria-disabled'] === 'true', inside('span').filter((span) => span.id && span.id === el['aria-describedby']).map(textOf).join()])
  const type = async (value) => { inside('input')[0].on.input({ target: Object.assign(inside('input')[0], { value }) }); await flush() }
  const remove = async () => { await press('반복 전체 삭제하기'); confirmState.resolve(true); await flush() }
  const table = () => { const [mine, latest] = inside('dl').map((dl) => dl.kids.filter((el) => el.tag === 'dt' || el.tag === 'dd').map(textOf)); return Object.fromEntries((mine ?? []).flatMap((label, i) => (i % 2 ? [] : [[label, [mine[i + 1], latest[i + 1]]]]))) }
  await open()
  return { vm, server, id, open, unmount, press, button, alert, saves, type, remove, table, inside, dirty: () => view.find('dialog')[0]['data-dirty'], row: () => server.db.get(id), focused: () => (document.activeElement === body ? 'body' : textOf(document.activeElement)), title: () => inside('input')[0].value }
}
/** "이 회차부터" 저장이 반영됐지만 답도 목록도 못 받아 막힌 창으로 만든다. 이제부터 서버는 정상이다. */
async function loseSplit({ server, press, type, alert, id }, head = cut) {
  let put = false
  server.fail = (method) => { if (method === 'PUT') { put = true; server.change(id, head); return 500 } return put && method === 'GET' ? 500 : 0 }
  await press('이 회차부터')
  await type('바꾼 회의')
  await press('저장하기')
  server.fail = () => 0
  server.take()
  assert.equal(alert(), LEFT)
}

test('나누기가 저장됐다는 안내가 뜨면 저장·건너뛰기·되돌리기가 모두 막히고 이유가 보인다. 수정 범위를 바꿔도 막혀 있고, 창을 닫고 다시 열면 풀린다', async (t) => {
  // 앞 회차(22일)에는 되돌릴 변경이 있다
  const recurrence = daily({ exceptions: [{ date: '2026-12-22', action: 'override', title: '바꾼 22일' }] })
  const view = await eventWindow(t, { series: { recurrence } })
  const { vm, server, open, press, alert, saves, type, focused, id } = view
  await loseSplit(view, { recurrence: { ...cut.recurrence, exceptions: recurrence.exceptions } })
  vm.closeDetail()
  await open('2026-12-22')
  await type('막힌 뒤 적은 제목')
  await press('다시 불러오기')
  const reason = `${LATER} ${REOPEN}`
  assert.deepEqual([alert(), focused()], [reason, reason], '누른 단추가 사라져 포커스가 안내로 간다')
  assert.deepEqual(saves(), [['저장하기', true, reason], ['이 회차 건너뛰기', true, reason], ['변경 되돌리기', true, reason]])
  for (const scope of ['전체 반복', '이 회차부터', '이 회차만']) {
    await press(scope)
    await type('또 고친 제목')
    for (const [label] of saves()) await press(label)
    vm.retryAction?.()
    await flush()
    assert.deepEqual([server.take(), alert(), saves().every(([, off]) => off)], [[], reason, true], scope)
  }
  await press('취소')
  await open('2026-12-22')
  assert.deepEqual([alert(), saves()], ['', [['저장하기', false, ''], ['이 회차 건너뛰기', false, ''], ['변경 되돌리기', false, '']]])
  await type('다시 연 창의 제목')
  await press('저장하기')
  assert.deepEqual([server.take().map(brief), vm.showDetailModal, server.db.get(id).recurrence.until], [[`PUT ${id} 2`], false, '2026-12-23'])
  assert.doesNotMatch(translate(REOPEN, 'en'), /[가-힣]/)
})

test('막힌 창에서 삭제가 409로 막혀도 "내 내용으로 다시 저장"을 내놓지 않는다. 나눈 뒤 고친 것이 없으면 저장되지 않았다는 안내 없이 창을 닫고, 고쳤으면 알린다', async (t) => {
  for (const edited of [false, true]) {
    const view = await eventWindow(t)
    const { vm, server, press, button, alert, type, remove } = view
    await loseSplit(view)
    await press('전체 반복')
    if (edited) await type('막힌 뒤 적은 제목')
    await remove()
    assert.deepEqual([Boolean(vm.conflict), Boolean(button(KEEP)), Boolean(button(LATEST))], [true, false, true])
    vm.keepMine()
    server.take()
    await press('다시 불러오기')
    assert.deepEqual([vm.showDetailModal, alert(), Boolean(button(KEEP)), server.take()], edited ? [true, `${LATER} ${REOPEN}`, false, []] : [false, '', false, []], `고침 ${edited}`)
  }
})

/** 최신 일정에 DAY 회차가 없는 변경과 그때의 안내. 자정을 넘기는 일정은 전날 회차가 DAY까지 이어져도 DAY 회차가 아니다. */
const NIGHT = { startDate: '2026-12-21', endDate: '2026-12-22', startTime: '22:00', endTime: '06:00' }
const LOST = {
  '이 회차 앞에서 끝남': [cut, MISSING],
  '이 회차가 없는 간격': [{ recurrence: daily({ interval: 2 }) }, MISSING],
  '반복 요일이 바뀜': [{ recurrence: daily({ frequency: 'weekly', weekdays: [1, 5] }) }, MISSING],
  '반복을 없앰': [{ recurrence: { frequency: 'none' } }, MISSING],
  // 반복이 없어도 일정의 날짜는 첫 회차의 날짜와 같다
  '첫 회차에서 반복을 없앰': [{ recurrence: { frequency: 'none' } }, MISSING, { startDate: DAY, endDate: DAY }],
  '시작을 이 회차 뒤로 옮김': [{ startDate: '2026-12-28', endDate: '2026-12-28' }, MISSING],
  '이 회차를 건너뜀': [{ recurrence: daily({ exceptions: [skipOf(DAY)] }) }, SKIPPED],
  '자정을 넘기는 이 회차를 건너뜀': [{ recurrence: daily({ exceptions: [skipOf(DAY)] }) }, SKIPPED, NIGHT],
}

test('가지고 있는 최신 일정에 이 회차가 없으면 "이 회차만"의 저장·건너뛰기를 보내지 않고 이유를 보이며, 입력은 남는다', async (t) => {
  for (const [name, [change, message, series]] of Object.entries(LOST)) {
    const { vm, server, press, alert, saves, type, remove, title, row } = await eventWindow(t, { series })
    // 삭제 409에서 최신 내용을 고르면 이 창은 새 일정을 들고 있다
    await press('전체 반복')
    server.change(vm.activeId, change)
    await remove()
    await press(LATEST)
    await press('이 회차만')
    await type('내 회차 제목')
    server.take()
    const before = row()
    for (const [label] of saves()) await press(label)
    assert.deepEqual([server.take(), row(), alert(), title(), vm.showDetailModal], [[], before, message, '내 회차 제목', true], name)
    // 다른 범위는 막지 않는다
    await press('전체 반복')
    assert.deepEqual([alert(), saves()], ['', [['저장하기', false, '']]], name)
  }
  for (const text of ['다른 기기에서 반복이 바뀌어 {date} 회차가 없어요. 입력한 내용은 저장하지 않았어요.', '다른 기기에서 {date} 회차를 건너뛰었어요. 입력한 내용은 저장하지 않았어요.']) assert.doesNotMatch(translate(text, 'en', { date: DAY }), /[가-힣]/)
})

test('409로 받은 최신 일정에 이 회차가 없으면 저장·건너뛰기·되돌리기 모두 "내 내용으로 다시 저장"을 내놓지 않고, 다시 눌러도 보내지 않는다', async (t) => {
  const mine = { date: DAY, action: 'override', title: '전에 바꾼 제목' }
  for (const label of ['저장하기', '이 회차 건너뛰기', '변경 되돌리기']) {
    for (const [name, [change, message, times]] of Object.entries(LOST)) {
      const { vm, server, id, press, button, alert, saves, type, title, row, focused } = await eventWindow(t, { series: { ...times, recurrence: daily({ exceptions: [mine] }) } })
      await type('내 회차 제목')
      server.change(id, change)
      const before = row()
      await press(label)
      assert.deepEqual([server.take().map(brief), row(), alert(), Boolean(button(KEEP)), title(), vm.base.version], [[`PUT ${id} 1`], before, message, false, '내 회차 제목', 1], `${label}: ${name}`)
      // 최신 일정에 되돌릴 변경이 없으면 누른 되돌리기 단추가 사라지므로 포커스가 이유로 간다
      assert.ok(focused().startsWith(button(label) ? label : message), `${label}: ${name}: ${focused()}`)
      for (const [again] of saves()) await press(again)
      assert.deepEqual([server.take(), saves().every(([, off, why]) => off && why === message)], [[], true], `${label}: ${name} 다시`)
    }
  }
})

test('"이 회차만"의 동작이 막힌 뒤 범위를 바꿔 다시 저장하면, 앞 동작을 되풀이하지 않고 지금 보이는 입력을 저장한다', async (t) => {
  const mine = { date: DAY, action: 'override', title: '전에 바꾼 제목' }
  for (const label of ['저장하기', '이 회차 건너뛰기', '변경 되돌리기']) {
    for (const [name, [change, message, times]] of Object.entries(LOST)) {
      const { server, id, press, alert, type, row, vm } = await eventWindow(t, { series: { ...times, recurrence: daily({ exceptions: [mine] }) } })
      await type('내 회차 제목')
      server.change(id, change)
      const latest = row()
      await press(label)
      assert.equal(alert(), message)
      server.take()
      // 첫 회차부터는 나눌 것이 없어 전체와 같다
      const first = times?.startDate === DAY
      if (!first) {
        await press('이 회차부터')
        await press(KEEP)
        assert.deepEqual([server.take(), row(), alert()], [[], latest, GONE], `${label}: ${name}: 이 회차부터`)
      }
      await press('전체 반복')
      await type('내 전체 제목')
      await press(first ? KEEP : '저장하기')
      await answer(true)
      assert.deepEqual([row().title, row().recurrence.exceptions ?? [], vm.showDetailModal], ['내 전체 제목', latest.recurrence.exceptions ?? [], false], `${label}: ${name}: 전체 반복`)
    }
  }
})

test('"이 회차만"의 동작이 실패한 뒤 수정 범위를 고르면 그 "다시 시도"가 사라져 하지 않은 일을 한 것처럼 창이 닫히지 않고, 돌아와 다시 누르면 저장된다', async (t) => {
  const mine = { date: DAY, action: 'override', title: '전에 바꾼 제목' }, FAILED = '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.'
  const done = { '저장하기': [{ ...mine, title: '내 회차 제목' }], '이 회차 건너뛰기': [skipOf(DAY)], '변경 되돌리기': [] }
  for (const [label, exceptions] of Object.entries(done)) {
    for (const scope of [null, '전체 반복', '이 회차부터', '이 회차만']) {
      const { vm, server, id, press, button, type, inside, row } = await eventWindow(t, { series: { recurrence: daily({ exceptions: [mine] }) } })
      const failure = () => inside('div').filter((el) => el.role === 'status').map(textOf).join()
      await type('내 회차 제목')
      const before = row()
      server.fail = (method) => (method === 'PUT' ? 500 : 0)
      await press(label)
      server.fail = () => 0
      server.take()
      assert.deepEqual([failure(), row(), vm.showDetailModal], [`${FAILED}다시 시도`, before, true], `${label}: 실패를 먼저 알린다`)
      if (!scope) await press('다시 시도')
      else {
        await press(scope)
        assert.deepEqual([Boolean(button('다시 시도')), failure(), server.take(), row(), vm.showDetailModal], [false, '', [], before, true], `${label}: ${scope}`)
        if (scope !== '이 회차만') await press('이 회차만')
        if (label === '저장하기') await type('내 회차 제목')
        await press(label)
      }
      assert.deepEqual([server.take().map(brief), row().recurrence.exceptions, vm.showDetailModal], [[`PUT ${id} 1`], exceptions, false], `${label}: ${scope} 다시`)
    }
  }
})

test('회차의 시각만 바뀌었거나 자정을 넘기는 일정이면 그 회차가 있으므로 전처럼 비교하고, 다시 저장하는 사이 회차가 없어지면 포커스가 이유로 간다', async (t) => {
  for (const series of [{}, NIGHT]) {
    const { vm, server, id, press, alert, type, table, focused, row } = await eventWindow(t, { series })
    await type('내 회차 제목')
    server.change(id, { recurrence: daily({ exceptions: [{ date: DAY, action: 'override', startTime: '05:00', endTime: '05:30' }] }) })
    await press('저장하기')
    assert.deepEqual([alert(), table()['이 회차 시간'][1]], ['', '05:00~05:30'])
    server.change(id, { recurrence: daily({ exceptions: [skipOf(DAY)] }) })
    server.take()
    await press(KEEP)
    assert.deepEqual([server.take().map(brief), alert(), focused(), Boolean(vm.conflict), skipsOf(row())], [[`PUT ${id} 2`], SKIPPED, SKIPPED, true, [DAY]])
  }
})

/** scope로 연 창에서 제목과 edit를 고치는 사이 다른 기기가 change를 저장해, 저장이 409로 막힌 창. */
async function conflicted(t, scope, change, edit, series) {
  const view = await eventWindow(t, { date: scope === '전체' ? '' : DAY, series })
  if (scope !== '전체') await view.press(scope)
  await view.type('내 제목')
  if (edit) { edit(view.vm.detailDraft); await flush() }
  view.server.change(view.id, change)
  await view.press('저장하기')
  return view
}

test('비교 표에 반복과 건너뛴 날짜가 사람이 읽는 말로 나오고, 내가 반복을 고치지 않았으면 최신 것이 남는다고 알린다. 같으면 나오지 않는다', async (t) => {
  const mondays = daily({ frequency: 'weekly', weekdays: [5, 1], interval: 2, endMode: 'until', until: '2027-01-29', exceptions: [skipOf('2027-01-15'), skipOf('2026-12-25')] })
  const theirs = { recurrence: daily({ count: 8, exceptions: [skipOf('2026-12-26'), skipOf('2026-12-22')] }) }
  const texts = ({ 반복: rule, '건너뛴 날짜': skips }) => [rule, skips]
  const compare = (...args) => conflicted(t, ...args)
  // 고치지 않은 반복: 최신 것이 남는다. "이 회차부터"는 나눈 뒷부분끼리 비교한다(횟수 7·5, 22일은 앞부분)
  const expected = {
    전체: [[`매일 · 10회\n${KEPT}`, '매일 · 8회'], [`비어 있음\n${KEPT}`, '2026-12-22, 2026-12-26']],
    '이 회차부터': [[`매일 · 7회\n${KEPT}`, '매일 · 5회'], [`비어 있음\n${KEPT}`, '2026-12-26']],
    '이 회차만': [[`매일 · 10회\n${KEPT}`, '매일 · 8회'], [`비어 있음\n${KEPT}`, '2026-12-22, 2026-12-26']],
  }
  for (const [scope, rows] of Object.entries(expected)) {
    const { table, press, row, server, id } = await compare(scope, theirs)
    assert.deepEqual(texts(table()), rows, scope)
    await press(KEEP)
    const tail = [...server.db.values()].find((item) => item.id !== id)
    assert.deepEqual([(tail ?? row()).recurrence.count, skipsOf(tail ?? row()).sort()], scope === '이 회차부터' ? [5, ['2026-12-26']] : [8, ['2026-12-22', '2026-12-26']], `${scope}: 표에 알린 대로 최신 반복이 남는다`)
  }
  // 내가 고친 반복: 표에 보인 내 것이 저장된다
  const mine = await compare('전체', theirs, (draft) => { draft.recurrence = mondays })
  assert.deepEqual(texts(mine.table()), [['2주마다 월·금 · 2027-01-29까지', '매일 · 8회'], ['2026-12-25, 2027-01-15', '2026-12-22, 2026-12-26']])
  await mine.press(KEEP)
  assert.deepEqual([mine.row().recurrence.interval, mine.row().recurrence.until, skipsOf(mine.row())], [2, '2027-01-29', ['2027-01-15', '2026-12-25']])
  // 한쪽이 시작일을 옮겼으면 반복을 고치지 않았어도 내 것이 저장된다
  const moved = await compare('전체', { ...theirs, startDate: '2026-12-20', endDate: '2026-12-20' })
  assert.deepEqual(texts(moved.table()), [['매일 · 10회', '매일 · 8회'], ['비어 있음', '2026-12-22, 2026-12-26']])
  await moved.press(KEEP)
  assert.deepEqual([moved.row().recurrence.count, skipsOf(moved.row())], [10, []])
  // 다른 말로 보이는 것만 다르게 나온다: 반복 안 함, 끝이 없는 매주
  const none = await compare('전체', { recurrence: { frequency: 'none' } }), forever = await compare('전체', { recurrence: daily({ frequency: 'weekly', weekdays: [3], endMode: 'never' }) })
  assert.deepEqual([none.table()['반복'][1], forever.table()['반복'][1], none.table()['건너뛴 날짜']], ['반복 안 함', '매주 수', undefined])
  // 반복이 같으면(쓰지 않는 값·순서만 다른 것 포함) 줄이 없다
  for (const scope of Object.keys(expected)) {
    const same = await compare(scope, { body: '남의 내용', title: '남의 제목', recurrence: daily({ until: '2030-01-01', weekdays: [2], exceptions: [] }) })
    assert.deepEqual(texts(same.table()), [undefined, undefined], scope)
  }
})

test('비교 표의 "바꾼 회차"에 양쪽이 다르게 바꾼 회차만 날짜와 함께 나오고, 표에 알린 쪽이 저장된다. 같으면 나오지 않는다', async (t) => {
  const changed = (date, patch) => ({ date, action: 'override', ...patch })
  const same = changed('2026-12-22', { title: '같은 22일' }), on26 = changed('2026-12-26', { title: '남의 26일' })
  const theirs = (...more) => ({ recurrence: daily({ exceptions: [same, ...more] }) })
  const open = (scope, change, edit, exceptions = [same]) => conflicted(t, scope, change, edit, { recurrence: daily({ exceptions }) })
  const shorter = (draft) => { draft.recurrence = { ...draft.recurrence, count: 6 } }
  const row = (view) => view.table()['바꾼 회차']
  const saved = (item) => [...(item.recurrence.exceptions ?? [])].sort((a, b) => a.date.localeCompare(b.date))

  // 내가 반복을 고쳤으면 남이 바꾼 회차를 덮는다
  const edited = await open('전체', theirs(on26, changed('2026-12-25', { startTime: '09:30' })), shorter)
  assert.deepEqual(row(edited), ['비어 있음', '2026-12-25 시간 09:30~10:00\n2026-12-26 제목 "남의 26일"'])
  await edited.press(KEEP)
  assert.deepEqual(saved(edited.row()), [same])
  // 남이 시작일을 옮겼으면 반복을 고치지 않았어도 덮는다
  const moved = await open('전체', { ...theirs(on26), startDate: '2026-12-20', endDate: '2026-12-20' })
  assert.deepEqual(row(moved), ['비어 있음', '2026-12-26 제목 "남의 26일"'])
  await moved.press(KEEP)
  assert.deepEqual(saved(moved.row()), [same])
  // 고치지 않았으면 최신 것이 남는다. 같은 날짜를 다르게 바꿨으면 양쪽에 나온다
  const both = await open('전체', theirs(on26), undefined, [same, changed('2026-12-26', { title: '전의 26일', endTime: '11:00' })])
  assert.deepEqual(row(both), [`2026-12-26 제목 "전의 26일", 시간 09:00~11:00\n${KEPT}`, '2026-12-26 제목 "남의 26일"'])
  await both.press(KEEP)
  assert.deepEqual(saved(both.row()), [same, on26])
  // "이 회차만"이 고치는 회차는 그 회차의 줄에 이미 있고, 내 것이 저장된다
  const single = await open('이 회차만', theirs(changed(DAY, { title: '남의 24일' }), on26))
  assert.deepEqual([row(single), single.table()['이 회차 제목']], [[`비어 있음\n${KEPT}`, '2026-12-26 제목 "남의 26일"'], ['내 제목', '남의 24일']])
  await single.press(KEEP)
  assert.deepEqual(saved(single.row()), [same, changed(DAY, { title: '내 제목' }), on26])
  // "이 회차부터"는 뒷부분만 덮는다. 앞 회차의 변경은 원래 일정에 남아 나오지 않는다
  const tail = await open('이 회차부터', theirs(changed('2026-12-23', { title: '남의 23일' }), on26), shorter)
  assert.deepEqual(row(tail), ['비어 있음', '2026-12-26 제목 "남의 26일"'])
  await tail.press(KEEP)
  const made = [...tail.server.db.values()].find((item) => item.id !== tail.id)
  assert.deepEqual([saved(tail.row()).map((x) => x.date), saved(made)], [['2026-12-22', '2026-12-23'], []])
  // 바꾼 회차가 같으면 내가 일정의 시각을 고쳤어도 줄이 없다
  const partial = changed('2026-12-26', { startTime: '09:30' })
  for (const scope of ['전체', '이 회차부터', '이 회차만']) {
    const equal = await open(scope, { ...theirs(partial), body: '남의 내용' }, (draft) => { draft.endTime = '11:00' }, [partial, same])
    assert.equal(row(equal), undefined, scope)
  }
})

test('비교 표의 색상은 양쪽이 다를 때만 색 이름으로 나오고, 견본에 없는 색은 직접 고른 색이라고 적는다', async (t) => {
  const BLUE = 'var(--c-cat-slate)', PINK = 'var(--c-cat-rose)'
  const row = (view) => view.table()['색상']
  for (const scope of ['전체', '이 회차부터']) {
    const names = async (mine, theirs) => row(await conflicted(t, scope, { color: theirs }, undefined, { color: mine }))
    assert.deepEqual(await names(BLUE, PINK), ['파랑', '핑크'], scope)
    assert.deepEqual(await names('', BLUE), ['비어 있음', '파랑'], scope)
    assert.deepEqual(await names('#112233', '#445566'), ['직접 고른 색 (#112233)', '직접 고른 색 (#445566)'], scope)
    for (const color of [BLUE, '', '#112233']) assert.equal(row(await conflicted(t, scope, { body: '남의 내용' }, undefined, { color })), undefined, scope)
    // 내가 고른 색도 이름으로 나오고, 표에 보인 내 것이 저장된다
    const mine = await conflicted(t, scope, { color: PINK }, (draft) => { draft.color = 'var(--c-cat-teal)' }, { color: BLUE })
    assert.deepEqual(row(mine), ['청록', '핑크'], scope)
    await mine.press(KEEP)
    assert.equal([...mine.server.db.values()].at(-1).color, 'var(--c-cat-teal)', scope)
  }
  // "이 회차만"은 색을 저장하지 않는다
  const single = await conflicted(t, '이 회차만', { color: PINK }, undefined, { color: BLUE })
  assert.equal(row(single), undefined)
  await single.press(KEEP)
  assert.equal(single.row().color, PINK)
  assert.doesNotMatch(translate('직접 고른 색 ({color})', 'en', { color: '' }), /[가-힣]/)
})

test('비교 표의 반복은 영어 화면에서 영어로 나온다', async (t) => {
  const { setBodyLocale } = await load('store/locale.js')
  const view = await eventWindow(t, { date: '' })
  view.vm.detailDraft.recurrence = daily({ frequency: 'weekly', weekdays: [1, 5], endMode: 'until', until: '2027-01-29' })
  view.server.change(view.id, { recurrence: daily({ interval: 3, exceptions: [skipOf('2026-12-26'), { date: '2026-12-27', action: 'override', title: 'Standup' }] }) })
  await view.press('저장하기')
  try {
    setBodyLocale('en')
    await flush()
    const table = view.table()
    assert.deepEqual([table.Repeat, table['Skipped dates'], table['Changed occurrences']], [['Weekly Mon·Fri · Until 2027-01-29', 'Every 3 days · 10×'], ['(empty)', '2026-12-26'], ['(empty)', '2026-12-27 Title "Standup"']])
  } finally { setBodyLocale('ko') }
  assert.doesNotMatch(translate(KEPT, 'en'), /[가-힣]/)
})

test('비교 화면에서 고른 최신 반복으로 저장할 수 없으면 이유가 보이고 포커스가 그 안내로 간다. 입력이 모자라서면 그 까닭만 말한다', async (t) => {
  const misfit = (reason) => `최신 반복이 이 창의 날짜·시간과 맞지 않아 저장하지 않았어요. ${reason}`
  assert.doesNotMatch(translate('최신 반복이 이 창의 날짜·시간과 맞지 않아 저장하지 않았어요. {reason}', 'en', { reason: '' }), /[가-힣]/)
  const cases = {
    '서버 내용 쓰기, 화면이 다룰 수 없는 반복': { change: { recurrence: daily({ frequency: 'weekly' }) }, choice: LATEST, message: misfit('반복할 요일을 하나 이상 선택해주세요.'), title: '회의' },
    '서버 내용 쓰기, 나눌 수 없는 회차부터': { date: DAY, change: cut, choice: LATEST, message: GONE, title: '회의' },
    '내 내용, 남의 반복과 내 시각이 맞지 않음': { change: { recurrence: daily({ exceptions: [{ date: '2026-12-26', action: 'override', startTime: '09:40' }] }) }, edit: (draft) => { draft.endTime = '09:30' }, choice: KEEP, message: misfit('2026-12-26 회차의 종료 시각은 시작 이후로 정해주세요.'), title: '내 제목' },
    '내 내용, 비교하는 사이 제목을 지움': { change: { body: '남의 내용' }, before: (draft) => { draft.title = '' }, choice: KEEP, message: '제목을 입력해주세요.', title: '' },
  }
  for (const [name, { date = '', change, edit, before, choice, message, title }] of Object.entries(cases)) {
    const view = await eventWindow(t, { date })
    if (date) await view.press('이 회차부터')
    await view.type('내 제목')
    edit?.(view.vm.detailDraft)
    view.server.change(view.id, change)
    await view.press('저장하기')
    before?.(view.vm.detailDraft)
    await flush()
    view.server.take()
    await view.press(choice)
    assert.deepEqual([view.alert(), view.focused(), view.server.take(), view.title(), view.vm.showDetailModal], [message, message, [], title, true], name)
  }
  // 맞는 최신 내용을 고르면 앞의 안내가 남지 않는다. API로 만든 null 반복은 반복 안 함이다
  const { vm, server, id, press, alert, type } = await eventWindow(t, { date: '' })
  await type('내 제목')
  server.change(id, { recurrence: null })
  await press('저장하기')
  await press(LATEST)
  assert.deepEqual([alert(), vm.detailDraft.title, vm.detailDraft.recurrence.frequency, vm.snapshot() === vm.pristine], ['', '회의', 'none', true])
})

/* ---------- 저장하는 중에 옮긴 뒤 실패한 저장은 위쪽 알림이 맡는다(DEC-177, IMP-072 (2)) ---------- */
const failures = () => load('features/records/failedSaves.mjs')
const PLACE = { 일정: ['event', '/events?id='], '할 일': ['task', '/tasks/'], 'D-Day': ['dday', '/dday/'], 메모: ['memo', '/memos'] }
const STORE = { 일정: ['store/appState.js', 'eventStore'], '할 일': ['store/appState.js', 'taskStore'], 'D-Day': ['store/ddays.js', 'ddayStore'], 메모: ['store/writing.js', 'memoStore'] }
const storeFor = async (name) => (await load(STORE[name][0]))[STORE[name][1]]
/** 옮기는 길. 메모 창은 저장하는 동안 잠겨 다른 메모로는 못 가지만, 뒤로 가기로 화면을 떠날 수 있다. */
const WAYS = Object.keys(PLACE).flatMap((name) => (name === '메모' ? ['다른 화면'] : ['다른 기록', '갔다 돌아옴', '다른 화면']).map((way) => [name, way]))
/** d1에 '내 제목'을 적어 저장을 누르고, 답(answer가 주는 status나 던지는 오류)이 오기 전에 옮긴 뒤 답을 받는다. */
async function leftSaving(name, way, { answer = () => 500, row = {}, change, edit = (vm) => { vm[SCREENS[name].draft].title = '내 제목' }, save = (vm) => vm[SCREENS[name].save](), before = () => {} } = {}) {
  const screen = SCREENS[name], [, at] = PLACE[name]
  const server = await signIn(screen.base, [{ ...screen.row, ...row, id: 'd1' }, { ...screen.row, id: 'd2', title: '다른 기록' }])
  before(server)
  const view = await live(screen.file, name === '메모' ? at : at + 'd1')
  await flush()
  if (name === '메모') screen.open(view.vm)
  await edit(view.vm, view)
  if (change) server.change('d1', change)
  let release
  server.fail = (method) => (method === 'PUT' ? new Promise((resolve, reject) => { server.fail = () => 0; release = async () => { try { resolve(await answer(server)) } catch (error) { reject(error) } } }) : 0)
  save(view.vm)
  await flush()
  // 옮겨 간 화면도 id를 주소에 쓸 수 있다
  if (way === '다른 화면') await view.leave('/elsewhere?id=d1')
  else await view.go(at + 'd2')
  if (way === '갔다 돌아옴') await view.go(at + 'd1')
  const late = await failures()
  return { ...view, ...late, server, key: PLACE[name][0] + ':d1', shown: () => late.failedSaves.map((item) => [item.key, item.name, item.reason]), answer: async () => { server.take(); await release(); await flush() },
    /** 알림의 단추로 그 기록을 연다. 떠난 화면이면 옮겨 간 주소에서 새로 그린다. */
    async open() {
      // 저장됐는지 모르면 첫 번째는 다시 읽기만 한다
      const presses = late.failedSaves[0].reason === 'unknown' ? 2 : 1
      for (let i = 0; i < presses; i++) { await late.openFailedSave(PLACE[name][0] + ':d1'); await flush() }
      if (way !== '다른 화면') return view
      const next = await live(screen.file, view.router.currentRoute.value.fullPath)
      await flush()
      return next
    } }
}
const mineOf = (name, vm) => vm[SCREENS[name].draft].title
const heldOf = (name, vm) => [vm[SCREENS[name].held].id, vm[SCREENS[name].held].version]

test('저장하는 중에 옮긴 뒤 저장이 실패하면 위쪽 알림이 어느 기록인지 알리고 옮긴 창에는 아무것도 뜨지 않는다. "다시 저장"은 남겨 둔 입력을 한 번 보내고 되면 알림이 사라진다', async () => {
  for (const [name, way] of WAYS) {
    const at = `${name}: ${way}`, { app, vm, server, key, shown, answer, retryFailedSave } = await leftSaving(name, way)
    assert.deepEqual(shown(), [], at)
    await answer()
    assert.deepEqual(shown(), [[key, '회의', 'failed']], at)
    if (way !== '다른 화면') assert.deepEqual([vm.saving.state.status, vm.conflict, mineOf(name, vm), ...heldOf(name, vm)], ['idle', null, way === '다른 기록' ? '다른 기록' : '회의', way === '다른 기록' ? 'd2' : 'd1', 1], at)
    await retryFailedSave(key)
    assert.deepEqual([server.take().map(brief), server.db.get('d1').title, server.db.get('d2').title, shown()], [['PUT d1 1'], '내 제목', '다른 기록', []], at)
    app.unmount()
  }
})

test('저장하는 중에 옮긴 뒤 저장이 되면 알리지 않고, 떠난 화면이 지금 화면의 주소나 창을 바꾸지 않는다', async () => {
  for (const [name, way] of WAYS) {
    const { app, server, shown, answer, router } = await leftSaving(name, way, { answer: () => 0 }), url = router.currentRoute.value.fullPath
    await answer()
    assert.deepEqual([shown(), server.db.get('d1').title, router.currentRoute.value.fullPath], [[], '내 제목', url], `${name}: ${way}`)
    app.unmount()
  }
})

test('옮긴 뒤 409면 알림에서 그 기록의 비교 화면이 내 입력과 최신 내용으로 열리고, 고르기 전에는 덮지 않는다', async () => {
  for (const [name, way] of WAYS) {
    const at = `${name}: ${way}`, { app, server, key, shown, answer, open } = await leftSaving(name, way, { answer: () => 0, change: { title: '남의 제목' } })
    await answer()
    assert.deepEqual(shown(), [[key, '회의', 'conflict']], at)
    const { app: opened, vm } = await open()
    assert.deepEqual([vm.compareRows[0], heldOf(name, vm), server.take(), server.db.get('d1').title, shown()], [{ label: '제목', mine: '내 제목', latest: '남의 제목' }, ['d1', 1], [], '남의 제목', []], at)
    vm.keepMine()
    await flush()
    assert.deepEqual([server.take().map(brief), server.db.get('d1').title], [['PUT d1 2'], '내 제목'], at)
    opened.unmount()
    if (opened !== app) app.unmount()
  }
})

test('옮긴 뒤 "다시 저장"이 409로 막히면 알림이 비교하기로 바뀌고 덮지 않는다', async () => {
  for (const [name, way] of WAYS) {
    const { app, server, key, shown, answer, retryFailedSave } = await leftSaving(name, way)
    await answer()
    server.change('d1', { title: '남의 제목' })
    await retryFailedSave(key)
    assert.deepEqual([server.take().map(brief), server.db.get('d1').title, shown()], [['PUT d1 1'], '남의 제목', [[key, '회의', 'conflict']]], `${name}: ${way}`)
    app.unmount()
  }
})

const READ = '최신 내용을 불러왔어요. 열어서 확인해 주세요.', CHANGED = '그 뒤에 이 기록이 바뀌었어요.'
test('옮긴 뒤 시간 초과면 모른다고 하고, 확인하면 다시 읽기만 한다. 저장되지 않았으면 "다시 저장"으로 바뀌고, 달라졌으면 한 번 더 눌러 저장된 내용이나 비교 화면을 연다. 어느 때도 스스로 보내지 않는다', async () => {
  const outcomes = {
    저장됨: { apply: (server) => server.change('d1', { title: '내 제목' }), version: 2 },
    '저장 안 됨': { apply: () => {} },
    '남이 고침': { apply: (server) => server.change('d1', { title: '남의 제목' }), version: 1, latest: '남의 제목' },
  }
  for (const [name, way] of WAYS) {
    for (const [outcome, { apply, version, latest }] of Object.entries(outcomes)) {
      const at = `${name}: ${way}: ${outcome}`
      const { app, router, server, key, shown, answer, open, failedSaves, openFailedSave, retryFailedSave } = await leftSaving(name, way, { answer: (server) => { apply(server); throw timedOut() } })
      await answer()
      assert.deepEqual(shown(), [[key, '회의', 'unknown']], at)
      const url = router.currentRoute.value.fullPath
      await openFailedSave(key)
      await flush()
      assert.deepEqual([router.currentRoute.value.fullPath, server.take(), failedSaves.length], [url, [], 1], at)
      if (outcome === '저장 안 됨') {
        assert.deepEqual([shown(), failedSaves[0].action], [[[key, '회의', 'failed']], 'retry'], at)
        await retryFailedSave(key)
        assert.deepEqual([server.take().map(brief), server.db.get('d1').title, shown()], [['PUT d1 1'], '내 제목', []], at)
        app.unmount()
        continue
      }
      assert.deepEqual([shown(), failedSaves[0].notes, failedSaves[0].busy], [[[key, '회의', 'unknown']], [READ], false], at)
      const gets = []
      server.fail = (method, path) => { if (method === 'GET' && !path.endsWith('/checklist-items')) gets.push(path); return 0 }
      const { app: opened, vm } = await open()
      assert.deepEqual([mineOf(name, vm), heldOf(name, vm), vm.saving.state.status, vm.conflict?.latest.title, server.take(), shown()], ['내 제목', ['d1', version], 'idle', latest, [], []], at)
      if (way !== '다른 화면') assert.deepEqual(gets, [], at)
      opened.unmount()
      if (opened !== app) app.unmount()
    }
  }
})

/** GET을 붙잡는다. 돌려준 함수가 놓아준다. */
const holdList = (server, put = () => 0) => { let go; const wait = new Promise((resolve) => { go = resolve }); server.fail = (method) => (method === 'GET' ? wait.then(() => 0) : method === 'PUT' ? put() : 0); return go }
test('확인하려고 다시 읽는 사이 다른 기록에 적거나 저장하고 있으면, 그 창과 입력과 결과를 건드리지 않고 알림만 바뀐다', async () => {
  for (const name of Object.keys(PLACE)) {
    for (const act of ['적는 중', '저장하는 중', '저장하는 중 409']) {
      const at = `${name}: ${act}`, screen = SCREENS[name]
      const left = await leftSaving(name, '다른 화면', { answer: (server) => { server.change('d1', { title: '남의 제목' }); throw timedOut() } })
      await left.answer()
      const { server, key, shown, openFailedSave, failedSaves } = left
      const { app, vm, router } = await live(screen.file, PLACE[name][1] + (name === '메모' ? '' : 'd2'))
      await flush()
      let answerPut
      const go = holdList(server, () => new Promise((resolve) => { answerPut = () => resolve(0) }))
      const pressed = openFailedSave(key)
      await flush()
      if (name === '메모') vm.openEdit(vm.visibleMemos.find((memo) => memo.id === 'd2'))
      vm[screen.draft].title = '둘째에 적은 것'
      if (act === '저장하는 중 409') server.change('d2', { title: '남이 고친 둘째' })
      if (act !== '적는 중') { vm[screen.save](); await flush() }
      const url = router.currentRoute.value.fullPath
      go()
      await pressed
      await flush()
      assert.deepEqual([heldOf(name, vm)[0], mineOf(name, vm), router.currentRoute.value.fullPath, shown(), failedSaves[0]?.notes], ['d2', '둘째에 적은 것', url, [[key, '회의', 'unknown']], [READ]], at)
      if (act !== '적는 중') { answerPut(); await flush() }
      assert.deepEqual([server.db.get('d1').title, server.db.get('d2').title, vm.conflict?.latest.id, shown()], ['남의 제목', { '적는 중': '다른 기록', '저장하는 중': '둘째에 적은 것', '저장하는 중 409': '남이 고친 둘째' }[act], act === '저장하는 중 409' ? 'd2' : undefined, [[key, '회의', 'unknown']]], at)
      app.unmount()
      left.app.unmount()
      session.userId = null
    }
  }
})

test('메모를 저장하는 사이 창이 다른 메모로 바뀌었으면 그 결과를 지금 창에 넣지 않는다', async () => {
  for (const [status, latest] of [[0, null], [0, '남의 제목'], [500, null]]) {
    const server = await signIn('/api/memos', [{ title: '회의', body: '', id: 'd1' }, { title: '다른 기록', body: '', id: 'd2' }])
    const { app, vm } = await live(SCREENS.메모.file, '/memos')
    await flush()
    const { failedSaves } = await failures(), open = (id) => vm.openEdit(vm.visibleMemos.find((memo) => memo.id === id))
    open('d1')
    vm.editDraft.title = '내 제목'
    if (latest) server.change('d1', { title: latest })
    let release
    server.fail = (method) => (method === 'PUT' ? new Promise((resolve) => { release = () => resolve(status) }) : 0)
    vm.saveEdit()
    await flush()
    open('d2')
    vm.editDraft.title = '둘째에 적은 것'
    release()
    await flush()
    assert.deepEqual([vm.editing?.id, vm.editDraft.title, vm.conflict, vm.saving.state.status, failedSaves.map((item) => item.key)], ['d2', '둘째에 적은 것', null, 'idle', latest || status ? ['memo:d1'] : []], `${status} ${latest}`)
    app.unmount()
  }
})

test('실패가 남은 기록을 나중에 저장하거나 최신 목록에서 달라졌으면, 알림이 "비교하기"로 바뀌고 옛 입력을 다시 보내지 않는다. 옛 입력은 비교 화면에 남아 있다', async () => {
  for (const [name, way] of WAYS.filter(([, way]) => way !== '다른 기록')) {
    const at = `${name}: ${way}`, screen = SCREENS[name], view = await leftSaving(name, way), { server, key, shown, failedSaves, retryFailedSave } = view
    await view.answer()
    server.take()
    if (way === '다른 화면') { server.change('d1', { title: '나중 제목' }); const next = await live(screen.file, '/elsewhere'); await (await storeFor(name)).reload(); await flush(); next.app.unmount() }
    else { view.vm[screen.draft].title = '나중 제목'; view.vm[screen.save](); await flush(); assert.deepEqual(server.take().map(brief), ['PUT d1 1'], at) }
    assert.deepEqual([shown(), failedSaves[0].action, failedSaves[0].notes], [[[key, '회의', 'changed']], 'open', [CHANGED]], at)
    await retryFailedSave(key)
    assert.deepEqual([server.take(), server.db.get('d1').title], [[], '나중 제목'], at)
    if (name === '일정') view.vm.closeDetail?.()
    const { app, vm } = await view.open()
    assert.deepEqual([vm.compareRows[0], server.take(), shown()], [{ label: '제목', mine: '내 제목', latest: '나중 제목' }, [], []], at)
    app.unmount()
    if (app !== view.app) view.app.unmount()
  }
})

test('할 일의 실패가 남은 채 연결 없이 새 제목을 저장했으면, 옛 입력이 대기열에 들어가 새 제목을 덮지 않는다', async () => {
  const queue = await load('features/offline/offlineQueue.js')
  const { app, vm, server, key, shown, answer, openFailedSave, retryFailedSave } = await leftSaving('할 일', '갔다 돌아옴')
  await answer()
  vm.draft.title = '나중 제목'
  const online = globalThis.fetch
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch') }
  await vm.save()
  await flush()
  const waiting = () => queue.outbox.state.items.map((item) => item.body.title)
  const before = [waiting(), shown()]
  await retryFailedSave(key)
  globalThis.fetch = online
  assert.deepEqual([waiting(), before], [['나중 제목'], [['나중 제목'], [[key, '회의', 'changed']]]])
  // 아직 보내기 전에 열어도 바뀌지 않은 것으로 보지 않는다
  await openFailedSave(key)
  await flush()
  assert.deepEqual([waiting(), vm.compareRows[0], shown()], [['나중 제목'], { label: '제목', mine: '내 제목', latest: '나중 제목' }, []])
  server.take()
  await queue.sendPending()
  await flush()
  assert.deepEqual([server.take().map(brief), server.db.get('d1').title], [['PUT d1 1'], '나중 제목'])
  app.unmount()
})

/** 체크리스트 항목 추가를 받는 서버. lose면 저장하고도 답을 잃는다. */
const takesItems = (server) => {
  const { answer } = server
  server.answer = async (method, path, body) => {
    if (method !== 'POST' || !path.endsWith('/checklist-items')) return answer(method, path, body)
    const forced = await server.fail('PUT', path)
    if (forced) return [forced]
    const row = { id: 'c' + (server.checklist.length + 1), version: 1, title: body.title, completed: false, assigneeId: null }
    server.checklist = [...server.checklist, row]
    if (server.lose) throw timedOut()
    return [201, row]
  }
}
test('할 일의 실패가 남은 채 같은 체크리스트 항목을 다시 적어 저장했으면, "다시 저장"이 항목을 하나 더 만들지 않는다. 저장된 답을 잃었어도 같다', async () => {
  for (const lost of [false, true]) {
    const { app, vm, server, key, shown, answer, open, retryFailedSave } = await leftSaving('할 일', '갔다 돌아옴', {
      before: takesItems,
      edit: (vm) => { vm.draft.subtasks.push({ id: 'local-1', title: '우유 사기', done: false, assigneeId: null }) },
    })
    await answer()
    assert.deepEqual([shown(), server.checklist], [[[key, '회의', 'failed']], []])
    server.lose = lost
    vm.draft.subtasks.push({ id: 'local-9', title: '우유 사기', done: false, assigneeId: null })
    await vm.save()
    await flush()
    server.lose = false
    const before = shown()
    await retryFailedSave(key)
    await flush()
    // 할 일의 version은 그대로다. 저장된 것을 알면 바로 바뀌고, 답을 잃었으면 다시 보내기 전에 읽어 안다
    assert.deepEqual([server.checklist.map((item) => item.title), before, shown()], [['우유 사기'], [[key, '회의', lost ? 'failed' : 'changed']], [[key, '회의', 'changed']]], String(lost))
    await open()
    // 답을 잃은 저장은 창에 적은 채 남아 있어 버릴지 묻는다
    confirmState.resolve?.(true)
    await flush()
    assert.deepEqual([vm.conflict, vm.draft.subtasks.map((item) => item.id), shown()], [null, ['c1'], []], '같은 항목이 이미 있으면 다시 묻지 않는다')
    app.unmount()
  }
})

test('제목만 고친 할 일의 실패는 그 뒤에 체크리스트만 바뀌었으면 서로 겹치지 않아 그대로 "다시 저장"한다', async () => {
  const { app, vm, server, key, shown, answer, retryFailedSave } = await leftSaving('할 일', '갔다 돌아옴', { before: takesItems })
  await answer()
  vm.draft.subtasks.push({ id: 'local-9', title: '우유 사기', done: false, assigneeId: null })
  await vm.save()
  await flush()
  assert.deepEqual(shown(), [[key, '회의', 'failed']])
  await retryFailedSave(key)
  assert.deepEqual([server.db.get('d1').title, server.checklist.map((item) => item.title), shown()], ['내 제목', ['우유 사기'], []])
  app.unmount()
})

test('할 일의 "다시 저장"은 체크리스트를 고쳤을 때만 최신 체크리스트를 먼저 읽고, 읽지 못하면 보내지 않고 알림을 남긴다. 제목만 고쳤으면 연결이 없을 때 전처럼 대기열에 넣는다', async () => {
  const { app, server, key, shown, answer, failedSaves, retryFailedSave } = await leftSaving('할 일', '다른 기록', { edit: (vm) => { vm.draft.subtasks.push({ id: 'local-1', title: '우유 사기', done: false, assigneeId: null }) }, save: (vm) => { vm.draft.title = '내 제목'; return vm.save() } })
  await answer()
  // 보내기 전에 멈췄으므로 504여도 저장됐는지 모른다고 하지 않는다
  for (const status of [500, 504]) {
    server.fail = (method, path) => (path.endsWith('/checklist-items') ? status : 0)
    await retryFailedSave(key)
    assert.deepEqual([server.take(), shown(), failedSaves[0].action, failedSaves[0].busy], [[], [[key, '회의', 'failed']], 'retry', false], String(status))
  }
  app.unmount()
  session.userId = null
  const queue = await load('features/offline/offlineQueue.js'), titleOnly = await leftSaving('할 일', '다른 기록')
  await titleOnly.answer()
  const online = globalThis.fetch
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch') }
  await titleOnly.retryFailedSave(key)
  globalThis.fetch = online
  assert.deepEqual([queue.outbox.state.items.map((item) => [item.body.title, item.baseVersion]), titleOnly.shown()], [[['내 제목', 1]], []])
  await queue.sendPending()
  assert.equal(titleOnly.server.db.get('d1').title, '내 제목')
  titleOnly.app.unmount()
})

/** 할 일의 체크리스트 읽기를 부른 차례대로 붙잡는다. */
const holdChecklists = (server) => { const gates = []; server.fail = (method, path) => (method === 'GET' && path.endsWith('/checklist-items') ? new Promise((resolve) => { gates.push(() => resolve(0)) }) : 0); return gates }
test('할 일의 체크리스트를 읽는 중에 알림에서 열어도 남겨 둔 체크리스트 입력이 서버 값으로 덮이지 않는다. 답의 순서는 상관없다', async () => {
  const item = { id: 'c1', version: 1, title: '항목', completed: false, assigneeId: null }
  // 둘째 자리는 처음 연 화면과, 다른 할 일을 보다가 옮긴 화면이다
  for (const [order, from] of [[[0, 1], 'd1'], [[1, 0], 'd1'], [[0, 1], 'd2']]) {
    const left = await leftSaving('할 일', '다른 화면', { before: (server) => { server.checklist = [item] }, edit: (vm) => { vm.draft.title = '내 제목'; vm.draft.subtasks[0].title = '내 항목' }, answer: () => 0, change: { title: '남의 제목' } })
    await left.answer()
    let gates = holdChecklists(left.server)
    const { app, vm, go } = await live(SCREENS['할 일'].file, '/tasks/' + from)
    await flush()
    if (from === 'd2') { gates[0](); await flush(); gates = holdChecklists(left.server); await go('/tasks/d1') }
    await left.openFailedSave(left.key)
    await flush()
    // 앞에서 보던 할 일의 체크리스트를 새로 적은 것으로 보고 버릴지 묻지 않는다
    assert.deepEqual([gates.length, confirmState.open], [2, false], from)
    for (const at of order) { gates[at](); await flush() }
    assert.deepEqual([vm.draft.title, vm.draft.subtasks.map((row) => row.title), vm.baseline.map((row) => row.title), vm.conflict?.latest.title, left.shown()], ['내 제목', ['내 항목'], ['항목'], '남의 제목', []], `${order} ${from}`)
    app.unmount()
    left.app.unmount()
  }
})

test('알림에서 연 할 일이 체크리스트를 읽는 사이, 새로 적은 것이 있으면 버릴지 묻고 화면을 떠났으면 입력을 알림에 남긴다', async () => {
  for (const discard of [false, true]) {
    const { app, vm, server, key, shown, answer, openFailedSave } = await leftSaving('할 일', '갔다 돌아옴', { answer: () => 0, change: { title: '남의 제목' } })
    await answer()
    const gates = holdChecklists(server)
    await openFailedSave(key)
    await flush()
    vm.draft.title = '읽는 사이 적은 것'
    gates[0]()
    await flush()
    assert.deepEqual([confirmState.open, vm.draft.title], [true, '읽는 사이 적은 것'])
    confirmState.resolve(discard)
    await flush()
    assert.deepEqual([vm.draft.title, vm.checklist.status, shown().length], discard ? ['내 제목', 'ready', 0] : ['읽는 사이 적은 것', 'ready', 1])
    app.unmount()
    session.userId = null
  }
  // 화면을 열어 체크리스트를 읽는 사이 먼저 적고 알림을 눌렀을 때도 한 번만 묻고, 고른 대로 된다
  for (const discard of [false, true]) {
    const left = await leftSaving('할 일', '다른 화면', { answer: () => 0, change: { title: '남의 제목' } })
    await left.answer()
    const gates = holdChecklists(left.server), { app, vm } = await live(SCREENS['할 일'].file, '/tasks/d1')
    await flush()
    vm.draft.title = '읽는 사이 적은 것'
    await left.openFailedSave(left.key)
    await flush()
    for (const go of gates) go()
    await flush()
    assert.deepEqual([confirmState.open, vm.draft.title], [true, '읽는 사이 적은 것'])
    confirmState.resolve(discard)
    await flush()
    assert.deepEqual([confirmState.open, vm.draft.title, vm.checklist.status, left.shown().length], discard ? [false, '내 제목', 'ready', 0] : [false, '읽는 사이 적은 것', 'ready', 1], `버리기 ${discard}`)
    app.unmount()
    left.app.unmount()
    session.userId = null
  }
  // 목록 화면은 id를 넘겨 그린다. 떠난 뒤에도 그 id가 남아 있다
  const left = await leftSaving('할 일', '다른 화면', { answer: () => 0, change: { title: '남의 제목' } })
  await left.answer()
  const gates = holdChecklists(left.server), view = await live(SCREENS['할 일'].file, '/tasks/d1', { id: 'd1', embedded: true })
  await left.openFailedSave(left.key)
  await flush()
  await view.leave('/memos')
  for (const go of gates) go()
  await flush()
  assert.deepEqual(left.shown(), [[left.key, '회의', 'conflict']])
  view.app.unmount()
  left.app.unmount()
})

test('D-Day의 날짜만 바꾼 저장이 시간 초과했어도, 확인해 보니 저장돼 있으면 비교 화면을 띄우지 않는다. 연도만 달라도 저장된 것으로 보지 않는다', async () => {
  for (const [saved, conflict] of [['2027-01-08', false], ['2028-01-08', true]]) {
    const { app, vm, answer, open } = await leftSaving('D-Day', '다른 기록', { edit: (vm) => { vm.draft.date = '2027-01-08' }, answer: (server) => { server.change('d1', { date: saved }); throw timedOut() } })
    await answer()
    await open()
    assert.deepEqual([vm.base.isoDate, vm.draft.date, Boolean(vm.conflict)], conflict ? ['2026-12-31', '2027-01-08', true] : ['2027-01-08', '', false], saved)
    app.unmount()
  }
})

test('알림에서 열 기록에 새로 적던 내용이 있으면 버릴지 먼저 묻는다. 버리지 않으면 입력도 알림도 그대로이고, 묻는 사이 계정이 바뀌면 아무것도 열지 않는다', async () => {
  const { confirmState } = await load('design-system/components/tbConfirm.js')
  // 일정·메모는 창이 열려 있는 동안 알림을 누를 수 없다
  for (const name of ['할 일', 'D-Day']) {
    const { app, vm, server, key, shown, answer, openFailedSave } = await leftSaving(name, '갔다 돌아옴', { answer: () => 0, change: { title: '남의 제목' } })
    await answer()
    vm.draft.title = '돌아와 새로 적은 제목'
    for (const [discard, title, left] of [[false, '돌아와 새로 적은 제목', [[key, '회의', 'conflict']]], [true, '내 제목', []]]) {
      await openFailedSave(key)
      await flush()
      assert.deepEqual([confirmState.open, vm.draft.title], [true, '돌아와 새로 적은 제목'], name)
      confirmState.resolve(discard)
      await flush()
      assert.deepEqual([vm.draft.title, shown(), Boolean(vm.conflict), server.take()], [title, left, discard, []], `${name}: ${discard}`)
    }
    app.unmount()
    const other = await leftSaving(name, '갔다 돌아옴', { answer: () => 0, change: { title: '남의 제목' } })
    await other.answer()
    other.vm.draft.title = '돌아와 새로 적은 제목'
    await other.openFailedSave(key)
    await flush()
    session.userId = 'u2'
    confirmState.resolve(true)
    await flush()
    assert.deepEqual([other.shown(), other.vm.draft.title === '내 제목', other.vm.conflict], [[], false, null], name)
    other.app.unmount()
  }
})

test('확인하려고 다시 읽는 데 실패하면 알림이 남고, 그사이 지워졌으면 입력을 보여 주며 알린다', async () => {
  for (const [name, way] of WAYS) {
    const at = `${name}: ${way}`, { app, server, key, shown, answer, failedSaves, openFailedSave } = await leftSaving(name, way, { answer: () => { throw timedOut() } })
    await answer()
    server.fail = (method) => (method === 'GET' ? 500 : 0)
    await openFailedSave(key)
    assert.deepEqual([shown(), failedSaves[0].notes, failedSaves[0].busy], [[[key, '회의', 'unknown']], ['최신 내용을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.'], false], at)
    server.fail = () => 0
    server.db.delete('d1')
    await openFailedSave(key)
    assert.deepEqual([shown(), failedSaves[0].notes, failedSaves[0].action, failedSaves[0].typed.split('\n')[0], server.take()], [[[key, '회의', 'failed']], ['다른 곳에서 삭제되어 저장하지 못했어요.'], '', '내 제목', []], at)
    app.unmount()
  }
})

test('서버가 받지 않은 입력은 그대로 다시 보내지 않고, 알림에서 그 기록을 열어 까닭과 함께 고치게 한다', async () => {
  for (const [name, way] of WAYS) {
    const at = `${name}: ${way}`, { server, shown, key, answer, open, failedSaves } = await leftSaving(name, way, { answer: () => 400 })
    await answer()
    assert.deepEqual([shown(), failedSaves[0].notes, failedSaves[0].action], [[[key, '회의', 'failed']], ['안내'], 'open'], at)
    const { app, vm } = await open()
    assert.deepEqual([mineOf(name, vm), vm.saving.state.message, server.take()], ['내 제목', '저장하지 못했어요. 안내', []], at)
    app.unmount()
  }
})

test('답이 오기 전에 로그아웃하거나 계정이 바뀌면 앞 계정의 실패와 입력을 남기지 않는다', async () => {
  const { eventStore } = await load('store/appState.js')
  const split = { edit: async (vm, { go }) => { vm.closeDetail(); await flush(); await go('/events?id=d1&occurrence=' + DAY); vm.selectScope('following'); vm.detailDraft.title = '내 제목' } }
  for (const next of [null, 'u2']) {
    for (const [name, way] of WAYS) {
      const { app, shown, answer } = await leftSaving(name, way)
      session.userId = next
      await answer()
      assert.deepEqual(shown(), [], `${name}: ${way}: ${next}`)
    app.unmount()
    }
    // 할 일의 비교용 체크리스트를 읽거나 나누기를 되돌리는 사이에 바뀌어도 같다
    for (const [name, options] of [['할 일', { change: { title: '남의 제목' }, answer: () => 0 }], ['일정', split]]) {
      const { app, server, shown, answer } = await leftSaving(name, '다른 기록', options)
      let hit = 0
      const answered = answer()
      server.fail = (method, path) => { if (path.endsWith('/checklist-items') || (method === 'GET' && path.startsWith('/api/schedules'))) { hit++; session.userId = next } return 0 }
      await answered
      await flush()
      assert.deepEqual([hit > 0, shown()], [true, []], `${name}: ${next}`)
      app.unmount()
      server.fail = () => 0
      session.userId = 'u1'
      await flush()
      if (name === '일정') assert.equal(await eventStore.recheckSplit('d1'), 'removed')
    }
  }
})

test('할 일을 저장하다 일부만 저장된 채 옮겼으면 무엇이 저장됐는지 함께 알리고, "다시 저장"은 남은 변경만 새 version으로 보낸다', async () => {
  const item = { id: 'c1', version: 1, title: '항목', completed: false }
  const { app, server, key, shown, answer, failedSaves, retryFailedSave } = await leftSaving('할 일', '다른 기록', {
    before: (server) => { server.checklist = [item] }, edit: (vm) => { vm.draft.title = '내 제목'; vm.draft.subtasks[0].title = '내 항목' }, answer: () => 0,
  })
  const answered = answer()
  server.fail = (method, path) => (method === 'PUT' && path.includes('/checklist-items/') ? 500 : 0)
  await answered
  await flush()
  assert.deepEqual([shown(), failedSaves[0].notes, server.db.get('d1').title], [[[key, '내 제목', 'failed']], ['할 일 내용은 저장했지만 체크리스트 일부를 저장하지 못했어요.'], '내 제목'])
  server.take()
  const sent = []
  server.fail = (method, path) => { if (method === 'PUT') sent.push(path); return 0 }
  await retryFailedSave(key)
  assert.deepEqual(sent, ['/api/tasks/d1/checklist-items/c1'])
  app.unmount()
})

test('할 일의 비교하기는 체크리스트만 달라졌어도 비교 화면을 열고, 담당자만 다른 내 입력을 저장된 것으로 보지 않는다', async () => {
  const item = { id: 'c1', version: 1, title: '항목', completed: false, assigneeId: null }
  for (const [theirs, task] of [[{ title: '남의 항목' }, {}], [{ assigneeId: 'u1' }, { note: '내 내용', version: 2 }]]) {
    const { app, vm, server, answer, open } = await leftSaving('할 일', '다른 기록', {
      before: (server) => { server.checklist = [item] }, edit: (vm) => { vm.draft.body = '내 내용' }, answer: () => { throw timedOut() },
    })
    await answer()
    server.db.set('d1', { ...server.db.get('d1'), ...task })
    server.checklist = [{ ...item, ...theirs, version: 2 }]
    await open()
    assert.deepEqual([Boolean(vm.conflict), vm.draft.subtasks[0].title, vm.baseline[0].version, server.take()], [true, '항목', 1, []], JSON.stringify(theirs))
    app.unmount()
  }
})

test('알림에서 할 일을 열다 체크리스트를 읽지 못하면 알림이 남고, 같은 단추를 다시 누르면 열린다', async () => {
  for (const way of ['다른 기록', '갔다 돌아옴']) {
    const { app, vm, server, key, shown, answer, openFailedSave } = await leftSaving('할 일', way, { answer: () => 0, change: { title: '남의 제목' } })
    await answer()
    server.fail = (method, path) => (path.endsWith('/checklist-items') ? 500 : 0)
    await openFailedSave(key)
    await flush()
    assert.deepEqual([shown(), vm.checklist.status, vm.conflict], [[[key, '회의', 'conflict']], 'error', null], way)
    server.fail = () => 0
    await openFailedSave(key)
    await flush()
    assert.deepEqual([shown(), vm.draft.title, vm.conflict?.latest.title], [[], '내 제목', '남의 제목'], way)
    app.unmount()
  }
})

/* 일정의 관문: 없는 회차, 건너뛰기, 남은 새 일정 */
const onOccurrence = (then) => async (vm, { go }) => { vm.closeDetail(); await flush(); await go('/events?id=d1&occurrence=' + DAY); assert.equal(vm.scope, 'this'); await then(vm) }

test('남겨 둔 "이 회차만" 입력의 회차가 그사이 없어졌으면, 알림에서 열어도 이유를 보이고 회차를 되살리지 않는다', async (t) => {
  globalThis.document = { querySelectorAll: () => [], querySelector: () => null }
  t.after(() => { delete globalThis.document })
  for (const [name, [change, message, series]] of Object.entries(LOST)) {
    for (const [act, save] of [['save', (vm) => vm.saveOccurrence()], ['skip', (vm) => vm.skipOccurrence()]]) {
      // 상대도 건너뛰었으면 내가 하려던 건너뛰기는 이미 되어 있다
      if (act === 'skip' && message === SKIPPED) continue
      const { app, vm, server, key, shown, answer, open } = await leftSaving('일정', '다른 기록', { row: series, change, answer: () => 0, edit: onOccurrence((vm) => { vm.occurrenceDraft.title = '내 회차 제목' }), save })
      await answer()
      assert.deepEqual(shown(), [[key, '회의', 'conflict']], name)
      const before = server.db.get('d1')
      await open()
      assert.deepEqual([vm.scope, vm.occurrenceDate, vm.blocked, vm.occurrenceDraft.title], ['this', DAY, message, '내 회차 제목'], `${name}: ${act}`)
      vm.keepMine()
      vm.saveOccurrence()
      vm.skipOccurrence()
      vm.retryAction()
      await flush()
      assert.deepEqual([server.take(), server.db.get('d1')], [[], before], `${name}: ${act}`)
      app.unmount()
    }
  }
})

test('남겨 둔 회차 저장·건너뛰기·되돌리기는 알림의 "다시 저장"과 비교 화면에서 그 동작 그대로 저장되고, 이미 되어 있으면 다시 묻지 않는다', async () => {
  const mine = { date: DAY, action: 'override', title: '전에 바꾼 제목' }, row = { recurrence: daily({ exceptions: [mine] }) }
  const acts = {
    saveOccurrence: [{ ...mine, title: '내 회차 제목' }],
    skipOccurrence: [skipOf(DAY)],
    revertOccurrence: [],
  }
  const exceptionsOf = (server) => server.db.get('d1').recurrence.exceptions ?? []
  const edit = onOccurrence((vm) => { vm.occurrenceDraft.title = '내 회차 제목' })
  for (const [act, exceptions] of Object.entries(acts)) {
    const save = (vm) => vm[act]()
    const again = await leftSaving('일정', '다른 기록', { row, edit, save })
    await again.answer()
    await again.retryFailedSave(again.key)
    assert.deepEqual([again.server.take().map(brief), exceptionsOf(again.server), again.shown()], [['PUT d1 1'], exceptions, []], `${act}: 다시 저장`)
    again.app.unmount()
    const compared = await leftSaving('일정', '다른 화면', { row, edit, save, change: { body: '남의 내용' }, answer: () => 0 })
    await compared.answer()
    const { app, vm } = await compared.open()
    assert.deepEqual([vm.conflict?.latest.body, vm.occurrenceDraft.title], ['남의 내용', '내 회차 제목'], act)
    vm.keepMine()
    await flush()
    assert.deepEqual([compared.server.take().map(brief), exceptionsOf(compared.server), vm.showDetailModal], [['PUT d1 2'], exceptions, false], `${act}: 비교하기`)
    app.unmount()
    const done = await leftSaving('일정', '다른 기록', { row, edit, save, answer: (server) => { server.change('d1', { recurrence: daily({ exceptions }) }); throw timedOut() } })
    await done.answer()
    await done.open()
    assert.deepEqual([done.vm.showDetailModal, done.vm.base.id, done.vm.base.version, done.vm.conflict, done.vm.blocked, done.server.take()], [true, 'd1', 2, null, '', []], `${act}: 이미 됨`)
    done.app.unmount()
  }
})

test('나누다 새 일정이 남았으면 알림이 다시 나누지 않고, 열면 막은 이유를 보인다', async () => {
  const { eventStore } = await load('store/appState.js')
  const edit = onOccurrence((vm) => { vm.selectScope('following'); vm.detailDraft.title = '내 제목' })
  const { app, vm, server, key, shown, answer, open, failedSaves } = await leftSaving('일정', '다른 기록', { edit })
  const answered = answer()
  server.fail = (method) => (method === 'DELETE' ? 500 : 0)
  await answered
  await flush()
  server.fail = () => 0
  assert.deepEqual([shown(), failedSaves[0].action], [[[key, '회의', 'unknown']], 'open'])
  server.take()
  await open()
  // 다시 저장하라는 문구나 비교 화면은 함께 내지 않는다
  assert.deepEqual([vm.base.id, vm.scope, vm.detailDraft.title, vm.splitMessage, vm.saving.state.status, vm.conflict, server.take(), server.db.size], ['d1', 'following', '내 제목', LEFT, 'idle', null, [], 3])
  app.unmount()
  assert.equal(await eventStore.recheckSplit('d1'), 'removed')
})

test('새 일정이 남아 막힌 일정은 앞서 남은 알림의 "다시 저장"으로도 저장되지 않는다', async () => {
  const { eventStore } = await load('store/appState.js')
  const { app, vm, server, key, answer, go, retryFailedSave, shown } = await leftSaving('일정', '다른 기록')
  await answer()
  await go('/events?id=d1&occurrence=' + DAY)
  vm.selectScope('following')
  vm.detailDraft.title = '바꾼 회의'
  server.fail = (method, path) => (method === 'PUT' || (method === 'DELETE' && path.includes('/n')) ? 500 : 0)
  vm.saveDetail()
  await flush()
  assert.equal(vm.splitMessage, LEFT)
  server.fail = () => 0
  server.take()
  await retryFailedSave(key)
  assert.deepEqual([server.take(), shown()], [[], [[key, '회의', 'unknown']]])
  app.unmount()
  assert.equal(await eventStore.recheckSplit('d1'), 'removed')
})

test('나누기의 새 일정을 만들다 시간 초과했으면, 다시 읽은 뒤에도 저장하지 못했다고 잘라 말하지 않는다', async () => {
  const edit = onOccurrence((vm) => { vm.selectScope('following'); vm.detailDraft.title = '내 제목' })
  const { app, vm, server, answer, open } = await leftSaving('일정', '다른 기록', { edit, before: (server) => { const { answer } = server; server.answer = async (method, path, body) => { if (method === 'POST' && path === '/api/schedules') { await server.fail('PUT', path); throw timedOut() } return answer(method, path, body) } } })
  await answer()
  await open()
  assert.deepEqual([vm.detailDraft.title, vm.saving.state.message, server.db.size], ['내 제목', '시간 초과 문구', 2])
  app.unmount()
})

/* ---------- 막힌 동작 뒤에 수정 범위를 바꿨을 때 ---------- */
const DROPPED = '수정 범위를 바꾸기 전의 변경은 저장하지 않았어요. 필요하면 원래 범위를 골라 다시 해 주세요.'
test('"이 회차만"의 동작이 409로 막힌 뒤 범위를 바꾸면 그 동작은 저장하지 않았다고 알리고, 아무것도 고치지 않은 "내 내용으로 다시 저장"이 저장된 것처럼 창을 닫지 않는다', async (t) => {
  const mine = { date: DAY, action: 'override', title: '전에 바꾼 제목' }
  for (const label of ['이 회차 건너뛰기', '변경 되돌리기', '저장하기']) {
    for (const scope of ['전체 반복', '이 회차부터', '이 회차만']) {
      const at = `${label}: ${scope}`, { vm, server, id, press, alert, type, focused, row } = await eventWindow(t, { series: { recurrence: daily({ exceptions: [mine] }) } })
      if (label === '저장하기') await type('내 회차 제목')
      server.change(id, { body: '남의 내용' })
      const latest = row()
      await press(label)
      assert.deepEqual([Boolean(vm.conflict), alert()], [true, ''], at)
      server.take()
      await press(scope)
      assert.equal(alert(), DROPPED, at)
      // 글을 적은 범위를 다시 골랐으면 적던 것이 남아 있어, 다시 저장이 그것을 보낸다(IMP-076 (1))
      if (label === '저장하기' && scope === '이 회차만') {
        await press(KEEP)
        assert.deepEqual([server.take().map(brief), row().body, row().recurrence.exceptions.map((x) => x.title), vm.showDetailModal], [[`PUT ${id} 2`], '남의 내용', ['내 회차 제목'], false], at)
        continue
      }
      await press(KEEP)
      assert.deepEqual([server.take(), row(), vm.showDetailModal, vm.conflict, alert(), focused(), vm.base.version], [[], latest, true, null, DROPPED, DROPPED, 2], at)
      // 그 자리에서 이어 고치면 최신 version으로 저장된다
      await type('새로 적은 제목')
      await press('저장하기')
      await answer(true)
      assert.deepEqual([vm.showDetailModal, [...server.db.values()].some((item) => item.title === '새로 적은 제목' || item.recurrence.exceptions?.some((x) => x.title === '새로 적은 제목'))], [false, true], at)
    }
  }
  assert.doesNotMatch(translate(DROPPED, 'en'), /[가-힣]/)
})

test('실패한 건너뛰기 뒤나 건너뛰는 중에 범위를 바꾸면, 그 뒤의 삭제 409나 늦은 실패에서 다시 저장해도 건너뛰기를 되풀이하지 않는다', async (t) => {
  const sentSkips = (server) => [...server.db.values()].some((item) => item.recurrence.exceptions?.length)
  // 건너뛰기 500 → 범위 바꾸기 → 그 회차가 없어짐 → 삭제 409 → 내 내용으로 다시 저장
  const deleted = await eventWindow(t)
  deleted.server.fail = (method) => (method === 'PUT' ? 500 : 0)
  await deleted.press('이 회차 건너뛰기')
  deleted.server.fail = () => 0
  await deleted.press('전체 반복')
  deleted.server.change(deleted.id, { recurrence: daily({ frequency: 'weekly', weekdays: [1, 5] }) })
  await deleted.remove()
  assert.equal(Boolean(deleted.vm.conflict), true)
  await deleted.press(KEEP)
  assert.equal(sentSkips(deleted.server), false)
  // 건너뛰는 중에 범위 바꾸기 → 늦은 500 → 다시 시도
  const { vm, server } = await eventWindow(t)
  let release
  server.fail = (method) => (method === 'PUT' ? new Promise((resolve) => { release = () => resolve(500) }) : 0)
  vm.skipOccurrence()
  await flush()
  vm.selectScope('all')
  release()
  await flush()
  server.fail = () => 0
  vm.retryAction()
  await flush()
  assert.equal(sentSkips(server), false)
})

/* ---------- 할 일·메모·D-Day의 저장·삭제 실패 문구가 보이는 곳에 있게 한다(IMP-072 (14)) ---------- */
test('할 일·메모·D-Day도 저장·삭제가 실패하면 그 문구가 보이게 옮기고 포커스는 옮기지 않는다. 되거나 비교 화면이 뜨면 옮기지 않는다', async () => {
  await forEachScreen(async ({ name, vm, server, remove, save }) => {
    if (name === '일정') return
    const moves = [], spot = (at) => ({ scrollIntoView: (how) => moves.push(`${at} ${how?.block}`), focus: () => moves.push(at + ' 포커스') })
    Object.assign(vm, { saveNote: { $el: spot('저장') }, removeNote: spot('삭제') })
    server.fail = (method) => (method === 'GET' ? 0 : 500)
    save()
    await flush()
    assert.deepEqual(moves.splice(0), ['저장 nearest'], name)
    await remove()
    await flush()
    assert.deepEqual([Boolean(vm.removeMessage), moves.splice(0)], [true, ['삭제 nearest']], name)
    server.fail = () => 0
    server.change('d1', { title: '남의 제목' })
    save()
    await flush()
    assert.deepEqual([Boolean(vm.conflict), moves], [true, []], name)
    vm.keepMine()
    await flush()
    assert.deepEqual([server.db.get('d1').title, moves], ['내 제목', []], name)
  })
  for (const name of ['할 일', '메모', 'D-Day']) {
    const source = readFileSync(new URL('../src/' + SCREENS[name].file, import.meta.url), 'utf8')
    assert.match(source, /<SaveStatus ref="saveNote" /, name)
    assert.match(source, /<p v-if="removeMessage" ref="removeNote" /, name)
  }
})

/* ---------- 관리자 공지·콘텐츠의 409 뒤 삭제 ---------- */
const AGAIN = '다른 곳에서 먼저 고쳐서 삭제하지 않았어요. 최신 내용을 확인한 뒤 다시 삭제해 주세요.'
const ALREADY = '다른 곳에서 이미 지웠어요.'
const UNREAD_DELETE = '삭제하지 않았어요. 최신 내용을 불러오지 못했으니 다시 시도해 주세요.'
const ADMIN = {
  // narrow는 지금 거르기·탭을 그 행이 보이게 두고, moved는 다른 관리자가 그 행을 거르기 밖으로 옮기는 변경이다
  공지: { base: '/api/admin/notices', file: 'views/admin/AdminNoticesView.vue', row: { title: '점검', body: '내용', published: true, popup: false }, list: 'notices', narrow: (vm) => { vm.filter = 'live' }, moved: { published: false } },
  콘텐츠: { base: '/api/admin/content', file: 'views/admin/AdminContentView.vue', row: { title: '점검', body: '내용', kind: '명언', live: false }, list: 'rows', narrow: (vm) => { vm.tab = '명언'; vm.query = '점검' }, moved: { kind: '스티커팩' } },
}
const forEachAdmin = async (run) => {
  for (const [name, screen] of Object.entries(ADMIN)) {
    const server = await signIn(screen.base, [{ ...screen.row, id: 'd1' }])
    const { vm } = await mount(screen.file)
    await vm.load()
    screen.narrow(vm)
    /** 확인 창에 '예'를 누르며 목록의 그 행을 지우고, 그동안 보낸 쓰기 요청을 돌려준다. */
    const remove = async (row = vm[screen.list][0]) => {
      const job = vm.remove(row)
      await flush()
      confirmState.resolve?.(true)
      await job
      await flush()
      assert.equal(confirmState.open, false, `${name}: 스스로 다시 묻거나 지우지 않는다`)
      return server.take().map(brief)
    }
    await run({ name, vm, server, remove, screen, rows: () => vm[screen.list].map(({ title, version }) => [title, version]) })
  }
}

test('delete after a conflict uses what the admin has seen: 최신 목록을 보이고 다시 확인받아야 그 version으로 지운다', () => forEachAdmin(async ({ name, vm, server, remove, rows }) => {
  server.change('d1', { title: '남의 점검' })
  assert.deepEqual(await remove(), ['DELETE d1 1'], name)
  assert.deepEqual([rows(), vm.listMessage, server.db.has('d1'), vm.status], [[['남의 점검', 2]], AGAIN, true, 'ready'], name)
  assert.deepEqual(await remove(), ['DELETE d1 2'], name)
  assert.deepEqual([rows(), vm.listMessage, server.db.has('d1')], [[], '', false], name)
}))

test('delete after a conflict uses what the admin has seen: 최신 행이 지금 거르기 밖이면 보이게 푼다', () => forEachAdmin(async ({ name, vm, server, remove, screen }) => {
  assert.equal(vm.visible.length, 1, name)
  server.change('d1', screen.moved)
  await remove()
  assert.deepEqual(vm.visible.map((row) => [row.id, row.version]), [['d1', 2]], name)
}))

test('delete after a conflict that is already gone: 이미 지웠다고 알리고 목록에서 뺀다', async () => {
  // 실제 서버는 없는 기록의 삭제에 404를 준다
  await forEachAdmin(async ({ name, vm, server, remove, rows }) => {
    server.db.delete('d1')
    assert.deepEqual(await remove(), ['DELETE d1 1'], name)
    assert.deepEqual([rows(), vm.listMessage], [[], ALREADY], name)
  })
  // 409를 받은 뒤 다시 읽는 사이에 지워져도 같다
  await forEachAdmin(async ({ name, vm, server, remove, rows }) => {
    server.fail = (method) => { if (method !== 'DELETE') return 0; server.db.delete('d1'); return 409 }
    await remove()
    assert.deepEqual([rows(), vm.listMessage], [[], ALREADY], name)
  })
})

test('관리자 삭제가 409·404로 막히면 그 행만 최신으로 바꾸거나 뺀다. 보지 못한 다른 행의 변경은 넣지 않는다', () => forEachAdmin(async ({ name, vm, server, remove, screen, rows }) => {
  server.db.set('d2', { ...screen.row, id: 'd2', version: 1, title: '다른 행' })
  await vm.load()
  const target = () => vm[screen.list].find((row) => row.id === 'd1')
  server.change('d1', { title: '남이 고친 제목' })
  server.change('d2', { title: '남이 고친 다른 행' })
  server.db.set('d3', { ...screen.row, id: 'd3', version: 1, title: '새 행' })
  assert.deepEqual([await remove(target()), rows(), vm.listMessage], [['DELETE d1 1'], [['남이 고친 제목', 2], ['다른 행', 1]], AGAIN], name)
  server.db.delete('d1')
  assert.deepEqual([await remove(target()), rows(), vm.listMessage], [['DELETE d1 2'], [['다른 행', 1]], ALREADY], name)
}))

test('관리자 삭제 409 뒤 목록을 못 읽으면 못 읽었다고만 알리고 목록을 그대로 둔다. 409·404가 아닌 실패는 다시 읽지 않는다', () => forEachAdmin(async ({ name, vm, server, remove, rows }) => {
  server.change('d1', { title: '남의 점검' })
  server.fail = (method) => (method === 'GET' ? 500 : 0)
  assert.deepEqual(await remove(), ['DELETE d1 1'], name)
  assert.deepEqual([rows(), vm.listMessage, vm.status], [[['점검', 1]], UNREAD_DELETE, 'ready'], name)
  // 내부 경로를 잃으면 운영 프록시가 삭제와 목록 모두 404를 준다. 다른 사람이 고쳤다고 하지 않는다
  server.fail = () => 404
  await remove()
  assert.deepEqual([rows(), vm.listMessage], [[['점검', 1]], UNREAD_DELETE], name)
  server.fail = (method) => (method === 'DELETE' ? 500 : 0)
  await remove()
  assert.deepEqual([rows(), vm.listMessage], [[['점검', 1]], '안내'], name)
}))

test('관리자 삭제 409 뒤 다시 읽은 행이 자리를 옮겨 포커스를 놓치면 같은 행의 삭제 단추로 되돌린다', (t) => {
  t.after(() => { delete globalThis.document })
  return forEachAdmin(async ({ name, vm, server, remove, screen }) => {
    server.change('d1', { title: '남의 점검' })
    const asked = [], doc = { body: {}, querySelector: () => null }, button = { focus() { doc.activeElement = this } }
    // 브라우저는 옮긴 요소의 포커스를 놓는다. 화면이 삭제 단추를 센 바로 뒤에 놓인 것처럼 만든다
    doc.querySelectorAll = (selector) => { if (!asked.length) queueMicrotask(() => { doc.activeElement = doc.body }); asked.push(selector); return [button] }
    doc.activeElement = button
    globalThis.document = doc
    await remove()
    delete globalThis.document
    const cls = screen.list === 'notices' ? '.notice-delete' : '.content-delete'
    assert.deepEqual([asked[0], asked.at(-1), doc.activeElement === button], [cls, `${cls}[data-id="d1"]`, true], name)
    assert.match(readFileSync(new URL('../src/' + screen.file, import.meta.url), 'utf8'), new RegExp(`class="review ${cls.slice(1)}"[^>]*:data-id="(n|row)\\.id"`), name)
  })
})

test('이미 지웠다는 안내와 업무일지 삭제 확인의 입력 안내는 영어로도 나온다', () => {
  for (const key of [ALREADY, AGAIN, UNREAD_DELETE, '저장하지 않은 입력도 함께 사라져요.']) assert.doesNotMatch(translate(key, 'en'), /[가-힣]/, key)
})

/* ---------- 관리자 공지 노출·콘텐츠 공개 전환의 409 뒤(IMP-076 (15)) ---------- */
const FLIP_AGAIN = '다른 곳에서 먼저 고쳐서 바꾸지 않았어요. 최신 내용을 확인한 뒤 필요하면 다시 눌러 주세요.'
const FLIP_GONE = '다른 곳에서 이미 지워서 바꾸지 않았어요.'
const FLIP_UNREAD = '바꾸지 않았어요. 최신 내용을 불러오지 못했으니 다시 시도해 주세요.'
const FLIP = { 공지: { run: 'togglePublished', field: 'published', cls: '.notice-toggle', add: '.notice-add' }, 콘텐츠: { run: 'toggleLive', field: 'live', cls: '.content-toggle', add: '.content-add' } }
const forEachFlip = (check) => forEachAdmin((ctx) => {
  const flip = FLIP[ctx.name]
  const press = async (row = ctx.vm[ctx.screen.list][0]) => {
    await ctx.vm[flip.run](row)
    await flush()
    return ctx.server.take()
  }
  return check({ ...ctx, ...flip, press })
})

test('toggle after a conflict: 한 번만 보내고 최신 행을 보인 뒤, 다시 누르면 남의 변경을 담은 새 version으로 바꾼다', () => forEachFlip(async ({ name, vm, server, press, rows, screen, field }) => {
  const before = vm[screen.list][0][field]
  server.change('d1', { title: '남의 점검' })
  assert.deepEqual((await press()).map(brief), ['PUT d1 1'], name)
  assert.deepEqual([rows(), vm.listMessage, server.db.get('d1')[field], vm.status], [[['남의 점검', 2]], FLIP_AGAIN, before, 'ready'], name)
  const [put] = await press()
  assert.deepEqual([brief(put), put.body.title, put.body[field], rows(), vm.listMessage], ['PUT d1 2', '남의 점검', !before, [['남의 점검', 3]], ''], name)
}))

test('toggle after a conflict: 최신 행이 지금 거르기 밖이면 보이게 푼다', () => forEachFlip(async ({ name, vm, server, press, screen }) => {
  server.change('d1', screen.moved)
  await press()
  assert.deepEqual(vm.visible.map((row) => [row.id, row.version]), [['d1', 2]], name)
}))

test('toggle after a conflict that is already gone: 이미 지워 바꾸지 않았다고 알리고 목록에서 뺀다', async () => {
  await forEachFlip(async ({ name, vm, server, press, rows }) => {
    server.db.delete('d1')
    assert.deepEqual((await press()).map(brief), ['PUT d1 1'], name)
    assert.deepEqual([rows(), vm.listMessage], [[], FLIP_GONE], name)
  })
  await forEachFlip(async ({ name, vm, server, press, rows }) => {
    server.fail = (method) => { if (method !== 'PUT') return 0; server.db.delete('d1'); return 409 }
    await press()
    assert.deepEqual([rows(), vm.listMessage], [[], FLIP_GONE], name)
  })
})

test('관리자 전환 409 뒤 목록을 못 읽으면 못 읽었다고만 알린다. 409·404가 아닌 실패는 다시 읽지 않는다', () => forEachFlip(async ({ name, vm, server, press, rows }) => {
  server.change('d1', { title: '남의 점검' })
  server.fail = (method) => (method === 'GET' ? 500 : 0)
  await press()
  assert.deepEqual([rows(), vm.listMessage], [[['점검', 1]], FLIP_UNREAD], name)
  let reads = 0
  server.fail = (method) => { if (method === 'GET') reads++; return method === 'PUT' ? 500 : 0 }
  await press()
  assert.deepEqual([rows(), vm.listMessage, reads], [[['점검', 1]], '안내', 0], name)
}))

test('관리자 전환이 막혀 행이 바뀌거나 사라지면 포커스를 같은 행(없으면 다음 행)의 전환 단추로 되돌린다', async (t) => {
  t.after(() => { delete globalThis.document })
  for (const gone of [false, true]) {
    await forEachFlip(async ({ name, vm, server, press, screen, cls, add }) => {
      server.db.set('d2', { ...screen.row, id: 'd2', version: 1, title: '다른 행' })
      await vm.load()
      if (gone) server.db.delete('d1')
      else server.change('d1', { title: '남의 점검' })
      const asked = [], doc = { body: {}, querySelector: () => null }
      const buttons = Object.fromEntries(['d1', 'd2'].map((id) => [id, { id, focus() { doc.activeElement = this } }]))
      // 브라우저는 옮기거나 지운 요소의 포커스를 놓는다. 화면이 전환 단추를 센 바로 뒤에 놓인 것처럼 만든다
      doc.querySelectorAll = (selector) => {
        if (!asked.length) queueMicrotask(() => { doc.activeElement = doc.body })
        asked.push(selector)
        return vm[screen.list].filter((row) => !selector.includes('data-id') || selector.includes(`"${row.id}"`)).map((row) => buttons[row.id])
      }
      doc.activeElement = buttons.d1
      globalThis.document = doc
      await press(vm[screen.list].find((row) => row.id === 'd1'))
      delete globalThis.document
      assert.deepEqual([asked[0], asked.includes(`${cls}[data-id="d1"]`), doc.activeElement?.id], [cls, true, gone ? 'd2' : 'd1'], `${name} ${gone}`)
      const source = readFileSync(new URL('../src/' + screen.file, import.meta.url), 'utf8')
      assert.match(source, new RegExp(`class="review ${cls.slice(1)}"[^>]*:data-id="(n|row)\\.id"`), name)
      assert.ok(source.includes(`listFocus(`) && source.includes(`'${add}'`), name)
    })
  }
})

test('관리자 전환이 막힌 안내는 영어로도 나온다', () => {
  for (const key of [FLIP_AGAIN, FLIP_GONE, FLIP_UNREAD]) assert.doesNotMatch(translate(key, 'en'), /[가-힣]/, key)
})

/* ---------- D-Day 상세의 삭제(IMP-076 (13)(14)) ---------- */
test('D-Day를 지우는 중에 다른 화면으로 가면, 지워진 뒤 D-Day 목록으로 끌려가지 않는다', async () => {
  for (const [to, expected] of [['/stats', '/stats'], [null, '/dday']]) {
    const server = await twoDdays()
    const { app, vm, router, leave } = await liveDday()
    const release = holdOne(server, 'DELETE'), { job } = await pressDelete(vm)
    if (to) await leave(to)
    release()
    await job
    await flush()
    assert.deepEqual([server.db.has('d1'), router.currentRoute.value.path], [false, expected])
    app.unmount()
  }
})

test('D-Day를 저장하는 중의 삭제 단추는 포커스를 받은 채 막혀 까닭을 알리고, 눌러도 지우지 못했다고 하지 않는다', async (t) => {
  const body = {}
  Object.assign(globalThis, { document: { body, activeElement: body }, Document: class {}, ShadowRoot: class {} })
  t.after(() => { for (const name of ['document', 'Document', 'ShadowRoot']) delete globalThis[name] })
  const server = await twoDdays()
  const router = createRouter({ history: createMemoryHistory(), routes: ['/dday/:id', '/:p(.*)*'].map((path) => ({ path, component: { render: () => null } })) })
  await router.push('/dday/d1')
  const none = () => null, names = ['AppIcon', 'TagMentionInput', 'ConflictCompare', 'SaveStatus', 'StorageNote']
  const TbButton = await whole('design-system/components/TbButton.vue', { RouterLink: slot, AppIcon: none })
  const view = await drawn('views/home/DdayDetailView.vue', {}, { ...Object.fromEntries(names.map((name) => [name, none])), TbButton }, [router])
  await flush()
  const button = () => view.find('button').find((el) => el.class?.includes('dday-remove'))
  const state = () => { const el = button(); return [el['aria-disabled'], el.disabled, view.find('span').filter((span) => span.id && span.id === el['aria-describedby']).map(textOf).join()] }
  assert.deepEqual(state(), [undefined, undefined, ''])
  const vm = view.app._instance.setupState
  vm.draft.title = '내 제목'
  server.take()
  const release = holdOne(server, 'PUT'), saved = vm.save()
  await flush()
  assert.deepEqual(state(), ['true', undefined, '저장이 끝나면 지울 수 있어요.'])
  await vm.remove()
  assert.deepEqual([server.take().map(brief), vm.removeMessage], [['PUT d1 1'], ''])
  release()
  await saved
  await flush()
  assert.deepEqual(state(), [undefined, undefined, ''])
  await (await pressDelete(vm)).job
  assert.deepEqual([server.take().map(brief), server.db.has('d1')], [['DELETE d1 2'], false])
  view.app.unmount()
})

/* ---------- 나누기를 다시 확인하는 사이 삭제를 시작했을 때(IMP-076 (6)) ---------- */
test('나누기를 다시 확인하는 사이 삭제를 시작해도, 나누기가 저장됐으면 삭제가 실패한 창에서 잘린 원래 일정에 저장하지 않는다', async () => {
  const REOPEN = '창을 닫고 일정을 다시 열면 이어서 고칠 수 있어요.'
  for (const [name, edit, notice] of [['고친 것 없음', () => {}, '나누기는 저장됐어요. ' + REOPEN], ['더 고침', (vm) => { vm.detailDraft.title = '막힌 뒤 고친 제목' }, LATER + ' ' + REOPEN]]) {
    const { vm, server, row } = await lostSplit()
    vm.selectScope('all') // 삭제 단추는 전체 반복에만 있다
    edit(vm)
    const read = holdOne(server, 'GET'), checking = vm.recheckSplit()
    await flush()
    const removed = holdOne(server, 'DELETE'), removing = vm.removeActive()
    await flush()
    confirmState.resolve(true)
    await flush()
    read()
    await checking
    removed()
    await removing
    await flush()
    const before = JSON.stringify(row())
    assert.ok(vm.conflict, name) // 삭제는 옛 version이라 409로 막힌다
    server.take()
    vm.keepMine()
    vm.saveDetail()
    await flush()
    assert.deepEqual([server.take(), JSON.stringify(row()), vm.showDetailModal, vm.splitMessage], [[], before, true, notice], name)
  }
  for (const text of ['나누기는 저장됐어요.', REOPEN]) assert.doesNotMatch(translate(text, 'en'), /[가-힣]/, text)
})

/* ---------- 저장하지 않고 떠날 때(IMP-076 (2)) ---------- */
/** 실제 화면을 RouterView 안에서 돌린다. 나가기 확인은 RouterView가 그린 화면에만 붙는다. */
async function routed(t, url) {
  const [Task, Dday] = await Promise.all(['views/tasks/TaskDetailView.vue', 'views/home/DdayDetailView.vue'].map(async (file) => (await load(file)).default))
  const unload = new Set()
  globalThis.window = { addEventListener: (name, run) => { if (name === 'beforeunload') unload.add(run) }, removeEventListener: (name, run) => { if (name === 'beforeunload') unload.delete(run) } }
  // 앱처럼 /tasks/:id는 목록 화면이 id를 넘겨 그려, 할 일끼리는 같은 화면을 다시 쓴다
  const TaskHost = { setup() { const route = useRoute(); return () => h(Task, { id: route.params.id, embedded: true }) } }
  const blank = { render: () => null }
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/tasks/:id', component: TaskHost }, { path: '/dday/:id', component: Dday }, { path: '/:p(.*)*', component: blank }] })
  const node = () => ({})
  const { createApp } = createRenderer({ insert() {}, remove() {}, createElement: node, createText: node, createComment: node, setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null, patchProp() {} })
  const app = createApp({ render: () => h(RouterView) }).use(router).provide(ssrContextKey, {})
  const screen = { router }
  app.mixin({ created() { if (this.$.type === Task || this.$.type === Dday) screen.vm = this.$.setupState } })
  app.config.warnHandler = () => {}
  await router.push(url)
  app.mount({})
  t.after(() => { app.unmount(); confirmState.resolve?.(false); delete globalThis.window })
  await flush()
  const at = () => router.currentRoute.value.path
  /** 옮겨 본다. 물으면 answer로 답한다. 물었는지와 그 뒤의 주소를 돌려준다. */
  const move = async (to, answer = false) => {
    const moving = router.push(to)
    await flush()
    const asked = confirmState.open
    if (asked) confirmState.resolve(answer)
    await moving
    await flush()
    assert.equal(confirmState.open, false, `${to}: 두 번 묻지 않는다`)
    return [asked, at()]
  }
  /** 새로 고치거나 닫을 때 브라우저의 확인을 띄우는가. */
  const warns = () => { let stopped = false; for (const run of unload) run({ preventDefault() { stopped = true } }); return stopped }
  return Object.assign(screen, { at, move, warns })
}
const DETAILS = {
  '할 일': { ...SCREENS['할 일'], list: '/tasks', one: (id) => '/tasks/' + id },
  'D-Day': { ...SCREENS['D-Day'], list: '/dday', one: (id) => '/dday/' + id },
}
/** 할 일·D-Day 두 화면에서 d1을 열어 둔다. */
const forEachDetail = async (t, run) => {
  for (const [name, detail] of Object.entries(DETAILS)) {
    await t.test(name, async (t) => {
      const server = await signIn(detail.base, [{ ...detail.row, id: 'd1' }, { ...detail.row, id: 'd2', title: '다른 것' }])
      const screen = await routed(t, detail.one('d1'))
      await run({ name, detail, server, screen, title: () => screen.vm.draft.title, type: (value) => { screen.vm.draft.title = value } })
    })
  }
}

test('할 일·D-Day 상세는 적던 내용이 있으면 다른 기록·목록·화면으로 가기 전과 새로 고치기 전에 묻는다', (t) => forEachDetail(t, async ({ detail, screen, title, type }) => {
  assert.equal(screen.warns(), false)
  assert.deepEqual(await screen.move('/other'), [false, '/other'], '적은 것이 없으면 묻지 않는다')
  await screen.move(detail.one('d1'))
  type('적던 제목')
  assert.equal(screen.warns(), true)
  assert.deepEqual(await screen.move(detail.one('d1') + '?from=here'), [false, detail.one('d1')], '같은 기록 안에서는 묻지 않는다')
  for (const to of [detail.one('d2'), detail.list, '/other']) assert.deepEqual([await screen.move(to), title()], [[true, detail.one('d1')], '적던 제목'], to)
  assert.deepEqual(await screen.move(detail.one('d2'), true), [true, detail.one('d2')])
  assert.deepEqual([title(), screen.warns(), await screen.move(detail.list)], ['다른 것', false, [false, detail.list]])
}))

test('저장한 뒤에는 묻지 않고, 누른 그대로 저장하는 중에도 묻지 않는다. 누른 뒤에 더 적었으면 묻는다', (t) => forEachDetail(t, async ({ detail, server, screen, type }) => {
  // 저장하면서 다듬는 앞뒤 빈칸은 고친 것으로 치지 않는다
  type('  내 제목  ')
  await screen.vm.save()
  await flush()
  assert.deepEqual([screen.warns(), await screen.move(detail.list)], [false, [false, detail.list]])
  await screen.move(detail.one('d1'))
  type('보낸 제목')
  let release = holdOne(server, 'PUT'), saved = screen.vm.save()
  await flush()
  // 새로 고치면 메모리에 남길 곳이 없어 저장하는 중에도 묻는다
  assert.equal(screen.warns(), true)
  assert.deepEqual(await screen.move(detail.list), [false, detail.list])
  release()
  await saved
  await flush()
  await screen.move(detail.one('d1'))
  type('또 보낸 제목')
  release = holdOne(server, 'PUT'), saved = screen.vm.save()
  await flush()
  type('누른 뒤에 더 적은 제목')
  assert.deepEqual(await screen.move(detail.list), [true, detail.one('d1')])
  release()
  await saved
}))

test('할 일의 마감일을 지우고 저장하면 남은 마감 시각 때문에 묻지 않는다', async (t) => {
  await signIn('/api/tasks', [{ id: 'd1', title: '회의', status: 'TODO', due: '2026-12-31', dueTime: '10:00' }])
  const screen = await routed(t, '/tasks/d1')
  screen.vm.draft.date = ''
  await screen.vm.save()
  await flush()
  assert.deepEqual(await screen.move('/tasks'), [false, '/tasks'])
})

test('이 창의 로그아웃 단추로 끝냈거나 다른 계정으로 바뀌었으면 묻지 않고, 로그인이 만료됐으면 묻는다', async (t) => {
  const { ownSignOut } = await load('features/auth/session.js')
  const ways = {
    '로그아웃 단추': [() => { ownSignOut.active = true; session.userId = null; ownSignOut.active = false }, false],
    '다른 계정': [() => { session.userId = 'u2' }, false],
    '로그인 만료': [() => { session.userId = null }, true],
  }
  for (const [way, [leave, asks]] of Object.entries(ways)) {
    await t.test(way, (t) => forEachDetail(t, async ({ detail, screen, type }) => {
      type('적던 제목')
      leave()
      await flush()
      assert.deepEqual([screen.warns(), (await screen.move('/other'))[0]], [asks, asks])
    }))
  }
})

test('적던 내용이 있어도 삭제한 뒤 목록으로 갈 때는 묻지 않는다', (t) => forEachDetail(t, async ({ detail, screen, type }) => {
  type('적던 제목')
  const removing = screen.vm.remove()
  await flush()
  confirmState.resolve(true)
  await removing
  await flush()
  assert.deepEqual([confirmState.open, screen.at()], [false, detail.list])
}))

test('로그인 전의 기록은 적은 것이 없으면 묻지 않고, 적던 중에 삭제해도 묻지 않는다', async (t) => {
  session.userId = null
  await flush()
  const { tasks } = await load('store/appState.js')
  const backup = tasks.value
  t.after(() => { tasks.value = backup })
  tasks.value = [{ id: 1, title: '회의', category: '업무' }]
  // 예전 기록에는 우선순위(할 일)·ISO 날짜와 내용(D-Day)이 없다. 화면이 채운 기본값은 고친 것이 아니다
  for (const [url, list] of [['/tasks/1', '/tasks'], ['/dday/5', '/dday']]) {
    await t.test(url, async (t) => {
      const screen = await routed(t, url)
      assert.deepEqual([screen.warns(), (await screen.move('/other'))[0]], [false, false])
      await screen.move(url)
      screen.vm.draft.title = '적던 제목'
      assert.equal(screen.warns(), true)
      const removing = screen.vm.remove()
      await flush()
      confirmState.resolve(true)
      await removing
      await flush()
      assert.deepEqual([confirmState.open, screen.at()], [false, list])
    })
  }
})

test('위쪽 알림에서 다른 기록을 열 때도 한 번만 묻고, 버리지 않으면 알림과 적던 내용이 남는다', (t) => forEachDetail(t, async ({ name, detail, server, screen, title, type }) => {
  const late = await load('features/records/failedSaves.mjs')
  // 다른 기록의 저장이 옮긴 뒤 실패해 알림이 남았다
  await screen.move(detail.one('d2'))
  type('보내지 못한 제목')
  server.fail = (method) => (method === 'PUT' ? new Promise((resolve) => setImmediate(() => { server.fail = () => 0; resolve(500) })) : 0)
  const saved = screen.vm.save()
  await screen.move(detail.one('d1'))
  await saved
  await flush()
  assert.equal(late.failedSaves.length, 1, name)
  type('지금 적던 제목')
  const press = async (answer) => {
    const opening = late.openFailedSave(late.failedSaves[0].key)
    await flush()
    assert.equal(confirmState.open, true)
    confirmState.resolve(answer)
    await opening
    await flush()
    assert.equal(confirmState.open, false, '두 번 묻지 않는다')
  }
  await press(false)
  assert.deepEqual([screen.at(), title(), late.failedSaves.length, late.opening.value], [detail.one('d1'), '지금 적던 제목', 1, ''])
  await press(true)
  assert.deepEqual([screen.at(), title(), late.failedSaves.length], [detail.one('d2'), '보내지 못한 제목', 0])
}))

/* ---------- 수정 범위를 바꿔도 적던 입력(IMP-076 (1)) ---------- */
const SCOPE_LABELS = ['이 회차만', '이 회차부터', '전체 반복']
/** 저장된 일정(나뉜 새 일정·회차 변경 포함)에 그 제목이 있는가. */
const titled = (server, title) => [...server.db.values()].some((item) => item.title === title || item.recurrence.exceptions?.some((x) => x.title === title))

test('저장이 409로 막힌 뒤 수정 범위를 바꿨다 돌아오면 적던 입력이 남고, "내 내용으로 다시 저장"이 그 입력을 보낸다', async (t) => {
  for (const from of SCOPE_LABELS) {
    for (const to of SCOPE_LABELS.filter((label) => label !== from)) {
      const at = `${from} → ${to}`, { vm, server, id, press, type, title } = await eventWindow(t)
      if (from !== '이 회차만') await press(from)
      await type('내가 적은 제목')
      server.change(id, { body: '남의 내용' })
      await press('저장하기')
      assert.equal(Boolean(vm.conflict), true, at)
      await press(to)
      assert.equal(title(), '회의', at)
      await press(from)
      assert.equal(title(), '내가 적은 제목', at)
      await press(KEEP)
      assert.deepEqual([titled(server, '내가 적은 제목'), vm.showDetailModal], [true, false], at)
    }
  }
})

test('돌아온 입력은 적던 때의 일정을 기준으로 저장해, 그 사이 다른 범위에서 서버 내용을 골랐어도 남의 변경을 모르고 덮지 않는다', async (t) => {
  const { vm, server, id, press, type, title, row } = await eventWindow(t)
  await press('전체 반복')
  await type('내가 적은 제목')
  server.change(id, { body: '남의 내용' })
  await press('저장하기')
  await press('이 회차만')
  await press(LATEST)
  await press('전체 반복')
  assert.equal(title(), '내가 적은 제목')
  const latest = row()
  server.take()
  await press('저장하기')
  assert.deepEqual([server.take().map((r) => r.body?.version), row(), Boolean(vm.conflict), vm.showDetailModal], [[1], latest, true, true])
})

test('다른 범위에 적어 둔 입력이 있으면 창을 닫기 전에 묻고, 적은 것이 없으면 묻지 않는다', async (t) => {
  for (const [typed, expected] of [[true, 'true'], [false, 'false']]) {
    const { press, type, dirty, title } = await eventWindow(t)
    if (typed) await type('내가 적은 제목')
    await press('전체 반복')
    assert.deepEqual([dirty(), title()], [expected, '회의'])
  }
})

test('나누기가 저장된 것을 알았을 때, 다른 수정 범위에 적어 둔 입력이 있으면 창을 닫지 않고 알린다', async (t) => {
  const screen = await eventWindow(t)
  await loseSplit(screen)
  const { vm, press, type, title, alert } = screen
  await press('전체 반복')
  await type('다른 범위에 적은 제목')
  await press('이 회차부터')
  assert.equal(title(), '바꾼 회의')
  await press('다시 불러오기')
  assert.equal(vm.showDetailModal, true)
  assert.ok(alert().startsWith(LATER), alert())
  await press('전체 반복')
  assert.equal(title(), '다른 범위에 적은 제목')
})

/* ---------- 다른 수정 범위에 적은 입력이 있을 때의 저장(IMP-080 ①) ---------- */
const DISCARD = '다른 범위에 적은 내용을 버릴까요?'
/** 떠 있는 확인 창의 제목·설명·확인 단추. 없으면 null이다. */
const asking = () => (confirmState.open ? [confirmState.opts.title, confirmState.opts.description, confirmState.opts.confirmLabel] : null)
const discardOf = (...labels) => [DISCARD, `${labels.map((label) => `‘${label}’`).join(', ')}에 적은 내용은 저장되지 않아요.`, '버리고 계속']
const answer = async (yes) => { confirmState.resolve?.(yes); await flush() }
/** 전체 반복에 적어 두고 "이 회차만"으로 돌아온 창. */
async function pendingAll(t, options) {
  const view = await eventWindow(t, options)
  await view.press('전체 반복')
  await view.type('전체에 적은 제목')
  await view.press('이 회차만')
  view.server.take()
  return view
}

test('다른 범위에 저장 안 한 입력이 있으면 저장 전에 묻는다. 취소하면 보내지 않고 두 입력이 남으며, 확인하면 지금 범위만 저장한다', async (t) => {
  for (const from of SCOPE_LABELS) {
    for (const to of SCOPE_LABELS.filter((label) => label !== from)) {
      const at = `${from} → ${to}`, { vm, server, press, type, title } = await eventWindow(t)
      await press(from)
      await type('앞 범위 제목')
      await press(to)
      await type('지금 범위 제목')
      server.take()
      await press('저장하기')
      assert.deepEqual([asking(), server.take(), vm.locked], [discardOf(from), [], false], at)
      await answer(false)
      assert.deepEqual([server.take(), vm.showDetailModal, title()], [[], true, '지금 범위 제목'], at)
      await press(from)
      assert.equal(title(), '앞 범위 제목', at)
      await press(to)
      await press('저장하기')
      assert.deepEqual(asking(), discardOf(from), at)
      await answer(true)
      assert.deepEqual([titled(server, '지금 범위 제목'), titled(server, '앞 범위 제목'), vm.showDetailModal, asking()], [true, false, false, null], at)
    }
  }
})

test('"이 회차 건너뛰기"·"변경 되돌리기"도 다른 범위의 입력을 버릴지 먼저 묻는다', async (t) => {
  const recurrence = daily({ exceptions: [{ date: DAY, action: 'override', title: '전에 바꾼 제목' }] })
  for (const label of ['이 회차 건너뛰기', '변경 되돌리기']) {
    const { vm, server, id, press, title } = await pendingAll(t, { series: { recurrence } })
    await press(label)
    assert.deepEqual([asking(), server.take()], [discardOf('전체 반복'), []], label)
    await answer(false)
    await press('전체 반복')
    assert.deepEqual([server.take(), vm.showDetailModal, title()], [[], true, '전체에 적은 제목'], label)
    await press('이 회차만')
    await press(label)
    await answer(true)
    assert.deepEqual([server.take().map(brief), vm.showDetailModal], [[`PUT ${id} 1`], false], label)
  }
})

test('두 범위에 적은 것이 있으면 두 이름을 함께 알린다', async (t) => {
  const { press, type } = await eventWindow(t)
  await type('회차 제목')
  await press('전체 반복')
  await type('전체 제목')
  await press('이 회차부터')
  await press('저장하기')
  assert.deepEqual(asking(), discardOf('이 회차만', '전체 반복'))
  await answer(false)
})

test('"내 내용으로 다시 저장"은 비교 화면을 지우기 전에 한 번만 묻고, 취소하면 비교 화면과 기준이 그대로다', async (t) => {
  const { vm, server, id, press, type, title, remove, button } = await eventWindow(t)
  await type('회차에 적은 제목')
  await press('전체 반복')
  await type('전체에 적은 제목')
  server.change(id, { body: '남의 내용' })
  await remove()
  server.take()
  await press(KEEP)
  assert.deepEqual([asking(), server.take()], [discardOf('이 회차만'), []])
  await answer(false)
  assert.deepEqual([server.take(), Boolean(vm.conflict), Boolean(button(KEEP)), vm.base.version, title()], [[], true, true, 1, '전체에 적은 제목'])
  await press(KEEP)
  await answer(true)
  assert.deepEqual([asking(), server.take().map(brief), vm.showDetailModal], [null, [`PUT ${id} 2`], false])
})

test('저장이 실패하거나 409로 막혀도 다른 범위의 입력은 남고, "다시 시도"·"내 내용으로 다시 저장"은 누를 때 한 번 묻는다', async (t) => {
  for (const [label, outcome] of [['다시 시도', 500], [KEEP, 409]]) {
    const { vm, server, id, press, type, title } = await pendingAll(t)
    await type('회차에 적은 제목')
    if (outcome === 409) server.change(id, { body: '남의 내용' })
    else server.fail = (method) => (method === 'PUT' ? 500 : 0)
    await press('저장하기')
    await answer(true)
    server.fail = () => 0
    server.take()
    await press(label)
    assert.deepEqual([asking(), server.take()], [discardOf('전체 반복'), []], label)
    await answer(false)
    assert.deepEqual([server.take(), vm.showDetailModal], [[], true], label)
    await press('전체 반복')
    assert.equal(title(), '전체에 적은 제목', label)
    await press('이 회차만')
    // 범위를 바꾸면 "다시 시도"는 사라지므로 저장을 다시 눌러 실패시킨다
    if (outcome === 500) {
      server.fail = (method) => (method === 'PUT' ? 500 : 0)
      await press('저장하기')
      await answer(true)
      server.fail = () => 0
      server.take()
    }
    await press(label)
    await answer(true)
    assert.deepEqual([asking(), server.take().map((sent) => sent.method), vm.showDetailModal], [null, ['PUT'], false], label)
  }
})

test('다른 범위에 적은 것이 없거나 처음 값으로 돌렸으면 묻지 않고 저장한다', async (t) => {
  for (const [name, edit] of Object.entries({ '적지 않음': async () => {}, '처음 값으로 돌림': async (type) => { await type('바꾼 제목'); await type('회의') } })) {
    const { vm, press, type } = await eventWindow(t)
    await press('전체 반복')
    await edit(type)
    await press('이 회차만')
    await press('저장하기')
    assert.deepEqual([asking(), vm.showDetailModal], [null, false], name)
  }
})

test('삭제는 삭제 확인만 띄우고, 보낼 것이 없는 "내 내용으로 다시 저장"은 묻지 않는다', async (t) => {
  const deleted = await pendingAll(t)
  await deleted.press('전체 반복')
  await deleted.press('반복 전체 삭제하기')
  assert.equal(confirmState.opts.confirmLabel, '일정 삭제')
  await answer(true)
  assert.deepEqual([asking(), deleted.server.take().map(brief), deleted.vm.showDetailModal], [null, [`DELETE ${deleted.id} 1`], false])
  // 건너뛰기가 409로 막힌 뒤 아무것도 고치지 않은 범위에서는 저장할 내 내용이 없다
  const { vm, server, id, press, alert } = await pendingAll(t)
  server.change(id, { body: '남의 내용' })
  await press('이 회차 건너뛰기')
  await answer(true)
  await press('이 회차부터')
  server.take()
  await press(KEEP)
  assert.deepEqual([asking(), server.take(), vm.showDetailModal, alert()], [null, [], true, DROPPED])
})

test('확인 창이 떠 있는 사이 창·일정·계정이 바뀌거나 저장·삭제가 시작되면 보내지 않고, 두 번 눌러도 한 번만 보낸다', async (t) => {
  const { eventStore } = await load('store/appState.js')
  const ways = {
    '창 닫기': ({ vm }) => vm.closeDetail(),
    '화면을 떠남': ({ unmount }) => unmount(),
    '같은 일정 다시 열기': ({ vm, open }) => { vm.closeDetail(); return open() },
    '다른 일정 열기': async ({ vm, server }) => { server.db.set('other', { ...SERIES, id: 'other', version: 1 }); await eventStore.reload(); vm.activeId = 'other'; vm.openDetail() },
    '다른 계정': () => { session.userId = 'u2' },
    '저장·삭제 시작': ({ vm }) => { void vm.removing.run(() => new Promise(() => {})) },
  }
  for (const [name, change] of Object.entries(ways)) {
    for (const press of ['저장하기', KEEP]) {
      const view = await pendingAll(t)
      if (press === KEEP) {
        view.server.change(view.id, { body: '남의 내용' })
        await view.press('저장하기')
        await answer(true)
        view.server.take()
      }
      await view.press(press)
      assert.deepEqual(asking(), discardOf('전체 반복'), `${name} ${press}`)
      await change(view)
      await flush()
      await answer(true)
      assert.deepEqual(view.server.take(), [], `${name} ${press}`)
    }
  }
  // 삭제를 누르면 그 확인 창이 앞의 확인을 취소한다
  const removed = await pendingAll(t)
  await removed.press('저장하기')
  const removing = removed.vm.removeActive()
  await flush()
  await answer(true)
  await removing
  await flush()
  assert.deepEqual(removed.server.take().map(brief), [`DELETE ${removed.id} 1`])
  const twice = await pendingAll(t)
  await twice.press('저장하기')
  await twice.press('저장하기')
  await answer(true)
  assert.deepEqual([twice.server.take().map(brief), asking()], [[`PUT ${twice.id} 1`], null])
  for (const key of [DISCARD, '{scopes}에 적은 내용은 저장되지 않아요.', '버리고 계속']) assert.doesNotMatch(translate(key, 'en', { scopes: 'x' }), /[가-힣]/, key)
})

test('거절된 저장·건너뛰기의 입력은 저장된 것이 아니라, 범위를 바꿔 저장하기 전에 묻는다. 취소하면 보내지 않고 두 입력이 남는다', async (t) => {
  for (const [name, from, send, status, resolve] of [
    ['저장 500', '전체 반복', '저장하기', 500],
    ['건너뛰기 500', '이 회차만', '이 회차 건너뛰기', 500],
    ['저장 409 뒤 내 내용', '전체 반복', '저장하기', 409, KEEP],
    ['저장 409 뒤 서버 내용', '전체 반복', '저장하기', 409, LATEST],
  ]) {
    const to = from === '전체 반복' ? '이 회차만' : '전체 반복', { vm, server, id, press, type, title } = await eventWindow(t)
    await press(from)
    await type('거절된 제목')
    if (status === 409) server.change(id, { body: '남의 내용' })
    else server.fail = (method) => (method === 'PUT' ? status : 0)
    await press(send)
    server.fail = () => 0
    await press(to)
    if (resolve === LATEST) await press(LATEST)
    await type('지금 범위 제목')
    server.take()
    await press(resolve === KEEP ? KEEP : '저장하기')
    assert.deepEqual([asking(), server.take()], [discardOf(from), []], name)
    await answer(false)
    assert.deepEqual([server.take(), vm.showDetailModal, title()], [[], true, '지금 범위 제목'], name)
    await press(from)
    assert.equal(title(), '거절된 제목', name)
  }
})

test('나누기의 입력을 다른 범위에 둔 창이 막혀 있으면(저장됐을 수 있음·저장된 것을 앎) 버릴지 묻지 않고 보내지도 않는다', async (t) => {
  const screen = await eventWindow(t)
  await loseSplit(screen)
  const { vm, server, press, type, alert } = screen
  await press('전체 반복')
  await type('다른 범위에 적은 제목')
  server.take()
  vm.saveDetail()
  await flush()
  assert.deepEqual([asking(), server.take()], [null, []])
  await press('다시 불러오기')
  assert.ok(alert().startsWith(LATER), alert())
  server.take()
  vm.saveDetail()
  await flush()
  assert.deepEqual([asking(), server.take()], [null, []])
})

/* ---------- D-Day 상세의 삭제 확인(DESIGN.md: 화면의 삭제는 확인 대화상자 안에서 실행) ---------- */
test('D-Day 상세의 삭제는 확인 창에서 누른 뒤에만 지운다', async () => {
  const server = await twoDdays()
  const { app, vm, router } = await liveDday()
  const job = vm.remove()
  await flush()
  assert.deepEqual([confirmState.open, confirmState.opts?.tone, confirmState.opts?.title, confirmState.opts?.confirmLabel, server.take()], [true, 'destructive', '‘회의’ D-Day를 삭제할까요?', 'D-Day 삭제', []])
  assert.equal(confirmState.opts.description, '계정에서 지워져 다른 기기에서도 사라지고 되돌릴 수 없어요.')
  confirmState.resolve(false)
  await job
  await flush()
  assert.deepEqual([server.take(), server.db.has('d1'), router.currentRoute.value.path, vm.removing.state.status], [[], true, '/dday/d1', 'idle'])
  app.unmount()
})

test('D-Day 삭제 확인 창이 떠 있는 동안 화면이나 계정이 바뀌면 지우지 않는다', async () => {
  const ways = { '다른 D-Day': (screen) => screen.go('/dday/d2'), '다른 화면': (screen) => screen.leave('/stats'), '다른 계정': () => { session.userId = 'u2' }, '로그아웃': () => { session.userId = null } }
  for (const [way, change] of Object.entries(ways)) {
    const server = await twoDdays()
    const screen = await liveDday()
    const job = screen.vm.remove()
    await flush()
    await change(screen)
    await flush()
    confirmState.resolve?.(true)
    await job
    await flush()
    assert.deepEqual([server.take(), server.db.size], [[], 2], way)
    screen.app.unmount()
  }
})

/* ---------- 삭제 요청 중에 떠날 때 ---------- */
/** 적던 채로 삭제를 확인하고 DELETE의 답을 붙잡는다. 돌려준 함수가 status로 답하고 삭제가 끝나길 기다린다. */
async function deleting({ server, screen, type }, status = 0) {
  type('적던 제목')
  let release
  server.fail = (method) => (method === 'DELETE' ? new Promise((resolve) => { server.fail = () => 0; release = () => resolve(status) }) : 0)
  const removing = screen.vm.remove()
  await flush()
  confirmState.resolve(true)
  await flush()
  return async () => { release(); await removing; await flush() }
}

test('삭제 요청 중에 다른 화면으로 가면 확인 창 없이 기다렸다가, 지워지면 목록이 아니라 가려던 곳으로 간다', (t) => forEachDetail(t, async (context) => {
  const { detail, server, screen } = context
  const finish = await deleting(context)
  const moving = screen.router.push('/other')
  await flush()
  assert.deepEqual([confirmState.open, screen.at()], [false, detail.one('d1')])
  await finish()
  await moving
  await flush()
  assert.deepEqual([confirmState.open, screen.at(), server.db.has('d1')], [false, '/other', false])
}))

test('삭제 요청 중에 떠나려 했는데 삭제가 실패하면 그때 묻고, 적던 글과 그 뒤의 나가기 확인이 그대로다', (t) => forEachDetail(t, async (context) => {
  const { detail, server, screen, title } = context
  const finish = await deleting(context, 500)
  const moving = screen.router.push('/other')
  await flush()
  assert.equal(confirmState.open, false)
  await finish()
  assert.deepEqual([confirmState.open, screen.at()], [true, detail.one('d1')])
  confirmState.resolve(false)
  await moving
  await flush()
  assert.deepEqual([screen.at(), title(), server.db.has('d1')], [detail.one('d1'), '적던 제목', true])
  assert.deepEqual(await screen.move('/other'), [true, detail.one('d1')])
  // 떠나려던 일이 남지 않아, 다시 지우면 전처럼 목록으로 간다
  const removing = screen.vm.remove()
  await flush()
  confirmState.resolve(true)
  await removing
  await flush()
  assert.deepEqual([confirmState.open, screen.at()], [false, detail.list])
}))

test('삭제 요청 중에 다른 기록으로 가면 지운 뒤 그 기록을 보이고, 거기서도 나가기 확인이 듣는다', (t) => forEachDetail(t, async (context) => {
  const { detail, screen, title, type } = context
  const finish = await deleting(context)
  const moving = screen.router.push(detail.one('d2'))
  await flush()
  await finish()
  await moving
  await flush()
  assert.deepEqual([confirmState.open, screen.at(), title()], [false, detail.one('d2'), '다른 것'])
  type('새로 적은 제목')
  assert.deepEqual([screen.warns(), await screen.move('/other')], [true, [true, detail.one('d2')]])
}))

/* ---------- 삭제 확인이 떠 있는 사이 바뀐 것(IMP-080 ⑬) ---------- */
const deletes = (server) => server.take().filter((sent) => sent.method === 'DELETE').map(brief)

test('삭제 확인이 떠 있는 사이 창을 닫거나, 다른 일정을 열거나, 계정이 바뀌거나, 저장이 시작되면 확인 창이 닫히고 삭제를 보내지 않는다', async (t) => {
  // 붙잡은 저장은 끝에 놓아 준다. 두면 요청의 시간 제한 타이머가 시험 프로세스를 붙든다
  let release = () => {}
  const changes = {
    '창을 닫음': ({ vm }) => vm.closeDetail(),
    '창을 다시 엶': ({ vm }) => vm.openDetail(),
    '계정이 바뀜': () => { session.userId = 'u2' },
    '저장이 시작됨': ({ vm, server }) => { release = holdOne(server, 'PUT'); vm.saveDetail() },
    '화면이 사라짐': ({ unmount }) => unmount(),
  }
  for (const [name, change] of Object.entries(changes)) {
    const view = await eventWindow(t, { date: '' })
    view.server.take()
    await view.press('반복 전체 삭제하기')
    assert.equal(confirmState.open, true, name)
    change(view)
    await flush()
    // 앱에서는 화면이 사라질 때 확인 창의 호스트(TbConfirmHost)가 경로를 보고 닫는다. 여기는 호스트가 없어 '확인'을 눌러 본다
    if (name !== '화면이 사라짐') assert.equal(confirmState.open, false, `${name}: 확인 창이 남지 않는다`)
    confirmState.resolve?.(true)
    await flush()
    assert.deepEqual([deletes(view.server), view.server.db.has(view.id)], [[], true], name)
    release()
    release = () => {}
    await flush()
  }
})

test('나누기를 다시 불러오는 사이 삭제를 눌렀는데 저장된 것으로 확인돼 창이 닫히면 확인 창도 닫힌다', async (t) => {
  const screen = await eventWindow(t)
  await loseSplit(screen)
  const { vm, server, press } = screen
  await press('전체 반복')
  const release = holdOne(server, 'GET'), checking = vm.recheckSplit()
  await flush()
  await press('반복 전체 삭제하기')
  assert.equal(confirmState.open, true)
  release()
  await checking
  await flush()
  assert.deepEqual([vm.showDetailModal, confirmState.open], [false, false])
  confirmState.resolve?.(true)
  await flush()
  assert.deepEqual(deletes(server), [])
})

/* ---------- 일정 창에서 다른 화면으로 나가기(IMP-080 ⑫) ---------- */
const LEAVE = ['작성 중인 내용을 버릴까요?', '지금까지 입력한 내용은 저장되지 않아요.', '버리기']
const START = 'POST /api/planner/recordings/start'

/** 일정 화면을 RouterView 안에서 돌려 창을 연다. 나가기 확인은 RouterView가 그린 화면에만 붙는다. */
async function routedEvent(t, date = DAY) {
  const id = 'e' + ++seriesNo, server = await signIn('/api/schedules', [{ ...SERIES, id }])
  localStorage.clear()
  const requests = []
  server.fail = (method, path) => { requests.push(`${method} ${path}`); return 0 }
  const Events = (await load('views/events/EventListView.vue')).default
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/events', component: Events }, { path: '/:p(.*)*', component: { render: () => null } }] })
  const node = () => ({})
  const { createApp } = createRenderer({ insert() {}, remove() {}, createElement: node, createText: node, createComment: node, setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null, patchProp() {} })
  const app = createApp({ render: () => h(RouterView) }).use(router).provide(ssrContextKey, {})
  let vm
  app.mixin({ created() { if (this.$.type === Events) vm = this.$.setupState } })
  app.config.warnHandler = () => {}
  await router.push('/events')
  app.mount({})
  t.after(() => { app.unmount(); confirmState.resolve?.(false) })
  await flush()
  vm.activeId = id
  vm.openDetail(date)
  const at = () => router.currentRoute.value.path
  /** 링크처럼 옮겨 본다. 물으면 yes로 답한다. 물은 내용과 그 뒤의 주소를 돌려준다. */
  const move = async (to, yes = false) => {
    const moving = router.push(to)
    await flush()
    const asked = asking()
    if (asked) await reply(yes)
    await moving
    await flush()
    return [asked, at()]
  }
  return { vm, server, id, requests, at, move, started: () => requests.filter((r) => r === START).length }
}
const reply = answer

test('일정 창에 적은 것이 있으면 연결 기록으로 옮기기 전에 묻는다. 취소하면 창과 입력이 남는다', async (t) => {
  const { vm, move } = await routedEvent(t, '')
  vm.detailDraft.title = '적던 제목'
  assert.deepEqual(await move('/tasks/t1'), [LEAVE, '/events'])
  assert.deepEqual([vm.showDetailModal, vm.detailDraft.title], [true, '적던 제목'])
  assert.deepEqual(await move('/planner/daily', true), [LEAVE, '/planner/daily'])
})

test('다른 수정 범위에만 적은 것이 있어도 묻고, 취소하면 그 입력이 남는다', async (t) => {
  const { vm, move } = await routedEvent(t)
  vm.occurrenceDraft.title = '회차에 적은 제목'
  vm.selectScope('all')
  assert.deepEqual(await move('/tasks/t1'), [LEAVE, '/events'])
  vm.selectScope('this')
  assert.equal(vm.occurrenceDraft.title, '회차에 적은 제목')
})

test('적은 것이 없거나, 처음 값으로 돌렸거나, 적던 창을 닫았으면 옮길 때와 기록을 시작할 때 묻지 않는다', async (t) => {
  for (const [name, edit] of Object.entries({
    '적지 않음': () => {},
    '처음 값으로 돌림': (vm) => { vm.detailDraft.title = '바꾼 제목'; vm.detailDraft.title = '회의' },
    '적던 창을 닫음': (vm) => { vm.detailDraft.title = '바꾼 제목'; vm.closeDetail() },
  })) {
    const { vm, move } = await routedEvent(t, '')
    edit(vm)
    assert.deepEqual(await move('/tasks/t1'), [null, '/tasks/t1'], name)
  }
  const { vm, at, started } = await routedEvent(t, '')
  await vm.startRecord()
  assert.deepEqual([asking(), started(), at()], [null, 1, '/planner/daily'])
})

test('적은 것이 있으면 기록 시작 전에 한 번만 묻는다. 취소하면 보내지 않고 창과 입력이 남는다', async (t) => {
  const { vm, at, started, requests } = await routedEvent(t, '')
  vm.detailDraft.title = '적던 제목'
  requests.length = 0
  let job = vm.startRecord()
  await flush()
  assert.deepEqual([asking(), requests], [LEAVE, []])
  await answer(false)
  await job
  assert.deepEqual([started(), at(), vm.showDetailModal, vm.detailDraft.title], [0, '/events', true, '적던 제목'])
  job = vm.startRecord()
  await flush()
  await answer(true)
  assert.deepEqual([asking(), started(), at()], [null, 1, '/planner/daily'])
  await job
})

test('기록 시작을 묻는 사이 창을 닫거나 계정이 바뀌면 보내지 않는다', async (t) => {
  for (const [name, change] of Object.entries({ '창을 닫음': (vm) => vm.closeDetail(), '계정이 바뀜': () => { session.userId = 'u2' } })) {
    const { vm, started } = await routedEvent(t, '')
    vm.detailDraft.title = '적던 제목'
    const job = vm.startRecord()
    await flush()
    change(vm)
    await flush()
    assert.equal(confirmState.open, false, name)
    await job
    assert.equal(started(), 0, name)
  }
})

test('기록을 시작하지 못했거나 진행 중인 기록이 있으면 입력이 남고, 다음에 옮길 때 다시 묻는다', async (t) => {
  for (const [name, fail] of Object.entries({ '시작 실패': (path) => (path === '/api/planner/recordings/start' ? 500 : 0), '진행 중인 기록이 있음': null })) {
    const { vm, server, move, at } = await routedEvent(t, '')
    if (fail) server.fail = (method, path) => fail(path)
    // 진행 중인 기록: 현재 기록 조회가 active를 돌려준다
    const answerOf = server.answer
    if (!fail) server.answer = async (method, path, body) => (path === '/api/planner/recordings/current' ? [200, { active: { id: 'r1' } }] : answerOf(method, path, body))
    vm.detailDraft.title = '적던 제목'
    const job = vm.startRecord()
    await flush()
    await answer(true)
    await job
    assert.deepEqual([at(), vm.showDetailModal, vm.detailDraft.title], ['/events', true, '적던 제목'], name)
    assert.deepEqual(await move('/tasks/t1'), [LEAVE, '/events'], name)
  }
})

test('기록을 시작하는 요청이 가는 중에 더 적으면, 플래너로 옮기기 전에 다시 묻는다', async (t) => {
  const { vm, server, at } = await routedEvent(t, '')
  vm.detailDraft.title = '적던 제목'
  const release = holdOne(server, 'POST'), job = vm.startRecord()
  await flush()
  await answer(true)
  vm.detailDraft.title = '요청 중에 더 적은 제목'
  release()
  await flush()
  assert.deepEqual([asking(), at()], [LEAVE, '/events'])
  await answer(false)
  await job
  assert.deepEqual([at(), vm.detailDraft.title], ['/events', '요청 중에 더 적은 제목'])
})

/* ---------- 삭제하는 중에 옮긴 뒤 실패한 삭제도 위쪽 알림이 맡는다(IMP-076 (12)) ---------- */
/** 옮기는 길. 같은 화면에 갔다 돌아온 것은 화면에 있는 것이라 알림을 쓰지 않아 따로 본다. */
const AWAY = WAYS.filter(([, way]) => way !== '갔다 돌아옴')
/** d1의 삭제를 누르고 확인한 뒤, 답(answer가 주는 status나 던지는 오류)이 오기 전에 옮긴다. 입력은 적지 않는다(적으면 이동을 붙잡는다). */
async function leftDeleting(name, way, { answer = () => 500 } = {}) {
  const screen = SCREENS[name], [kind, at] = PLACE[name]
  const server = await signIn(screen.base, [{ ...screen.row, id: 'd1' }, { ...screen.row, id: 'd2', title: '다른 기록' }])
  const view = await live(screen.file, name === '메모' ? at : at + 'd1')
  await flush()
  if (name === '메모') screen.open(view.vm)
  let release
  server.fail = (method) => (method === 'DELETE' ? new Promise((resolve, reject) => { server.fail = () => 0; release = async () => { try { resolve(await answer(server)) } catch (error) { reject(error) } } }) : 0)
  view.vm[screen.remove]()
  await flush()
  confirmState.resolve(true)
  await flush()
  if (way === '다른 화면') await view.leave('/elsewhere?id=d1')
  else await view.go(at + 'd2')
  if (way === '갔다 돌아옴') await view.go(at + 'd1')
  const late = await failures(), key = `remove:${kind}:d1`
  return { ...view, ...late, server, key, shown: () => late.failedSaves.map((item) => [item.key, item.name, item.reason, item.action]), answer: async () => { server.take(); await release(); await flush() },
    /** 알림의 "다시 삭제"를 누르고 확인 창에 답한다. */
    async retry(ok = true) {
      const job = late.retryFailedSave(key)
      await flush()
      confirmState.resolve?.(ok)
      await job
      await flush()
    },
    /** 알림의 "확인하기"를 누른다. 떠난 화면이면 옮겨 간 주소에서 새로 그린다. */
    async open() {
      await late.openFailedSave(key)
      await flush()
      if (way !== '다른 화면') return view
      const next = await live(screen.file, view.router.currentRoute.value.fullPath)
      await flush()
      return next
    },
  }
}

test('삭제하는 중에 옮긴 뒤 삭제가 실패하면 위쪽 알림이 알리고, "다시 삭제"는 확인을 받아 본 version으로 한 번 지운다', async () => {
  for (const [name, way] of AWAY) {
    const at = `${name}: ${way}`, { app, vm, server, key, shown, answer, retry, router } = await leftDeleting(name, way), url = router.currentRoute.value.fullPath
    await answer()
    assert.deepEqual([shown(), router.currentRoute.value.fullPath], [[[key, '회의', 'failed', 'retry']], url], at)
    if (way !== '다른 화면') assert.deepEqual([vm.removing.state.status, vm.conflict], ['idle', null], at)
    await retry(false)
    assert.deepEqual([server.take(), shown().length], [[], 1], at)
    await retry()
    assert.deepEqual([server.take().map(brief), server.db.has('d1'), server.db.has('d2'), shown()], [['DELETE d1 1'], false, true, []], at)
    app.unmount()
  }
})

test('옮긴 뒤 삭제가 됐거나 이미 지워져 있으면 알리지 않고, 떠난 화면이 지금 화면의 주소를 바꾸지 않는다', async () => {
  for (const [name, way] of AWAY) {
    for (const answer of [() => 0, (server) => { server.db.delete('d1'); return 404 }]) {
      const view = await leftDeleting(name, way, { answer }), url = view.router.currentRoute.value.fullPath
      await view.answer()
      assert.deepEqual([view.shown(), view.router.currentRoute.value.fullPath], [[], url], `${name}: ${way}`)
      view.app.unmount()
    }
  }
})

test('옮긴 뒤 409면 지우지 않고, "확인하기"로 연 최신 기록에서 다시 확인한 뒤에야 그 version으로 지운다', async () => {
  for (const [name, way] of AWAY) {
    const at = `${name}: ${way}`, { app, server, key, shown, answer, open } = await leftDeleting(name, way, { answer: (server) => { server.change('d1', { title: '남의 제목' }); return 0 } })
    await answer()
    assert.deepEqual([shown(), server.take()], [[[key, '회의', 'conflict', 'open']], []], at)
    const { app: opened, vm } = await open()
    assert.deepEqual([mineOf(name, vm), heldOf(name, vm), server.take(), shown()], ['남의 제목', ['d1', 2], [], []], at)
    vm[SCREENS[name].remove]()
    await flush()
    confirmState.resolve(true)
    await flush()
    assert.deepEqual([server.take().map(brief), server.db.has('d1')], [['DELETE d1 2'], false], at)
    opened.unmount()
    if (opened !== app) app.unmount()
  }
})

const timeoutAfter = (apply) => (server) => { apply(server); throw timedOut() }

test('옮긴 뒤 삭제가 시간 초과면 다시 읽고 알린다. 지워졌으면 조용하고, 남아 있으면 "다시 삭제", 달라졌으면 열어 확인하게 한다', async () => {
  const outcomes = [
    [(server) => server.db.delete('d1'), () => []],
    [() => {}, (key) => [[key, '회의', 'failed', 'retry']]],
    [(server) => server.change('d1', { title: '남의 제목' }), (key) => [[key, '회의', 'changed', 'open']]],
  ]
  for (const [name, way] of AWAY) {
    for (const [apply, expected] of outcomes) {
      const { app, server, key, shown, answer } = await leftDeleting(name, way, { answer: timeoutAfter(apply) })
      await answer()
      assert.deepEqual([shown(), server.take()], [expected(key), []], `${name}: ${way}`)
      app.unmount()
    }
  }
})

test('시간 초과 뒤 다시 읽지 못하면 삭제됐는지 모른다고 하고, "확인하기"가 다시 읽어 판정한다. 그동안 삭제를 보내지 않는다', async () => {
  for (const [name, way] of AWAY) {
    const at = `${name}: ${way}`
    const { app, server, key, shown, answer, failedSaves, openFailedSave } = await leftDeleting(name, way, { answer: timeoutAfter((server) => { server.fail = (method) => (method === 'GET' ? 500 : 0) }) })
    await answer()
    assert.deepEqual([shown(), failedSaves[0].notes], [[[key, '회의', 'unknown', 'open']], []], at)
    await openFailedSave(key)
    assert.deepEqual([shown(), failedSaves[0].notes, failedSaves[0].busy], [[[key, '회의', 'unknown', 'open']], ['최신 내용을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.'], false], at)
    server.fail = () => 0
    await openFailedSave(key)
    assert.deepEqual([shown(), server.take()], [[[key, '회의', 'failed', 'retry']], []], at)
    app.unmount()
  }
})

test('"다시 삭제"의 답이 404면 알림이 사라지고, 시간 초과면 다시 읽어 확인하고, 409면 열어 확인하게 한다', async () => {
  const outcomes = [
    [(server) => (method) => { if (method !== 'DELETE') return 0; server.db.delete('d1'); return 404 }, () => []],
    [(server) => (method) => { if (method !== 'DELETE') return 0; server.db.delete('d1'); throw timedOut() }, () => []],
    [() => (method) => { if (method !== 'DELETE') return 0; throw timedOut() }, (key) => [[key, '회의', 'failed', 'retry']]],
    [(server) => (method) => { if (method === 'DELETE') server.change('d1', { title: '남의 제목' }); return 0 }, (key) => [[key, '회의', 'conflict', 'open']]],
  ]
  for (const [name, way] of AWAY) {
    for (const [fail, expected] of outcomes) {
      const { app, server, key, shown, answer, retry, dismissFailedSave } = await leftDeleting(name, way)
      await answer()
      server.fail = fail(server)
      await retry()
      assert.deepEqual(shown(), expected(key), `${name}: ${way}`)
      dismissFailedSave(key)
      app.unmount()
    }
  }
})

test('삭제하는 중에 같은 화면에서 갔다 돌아오면 지금처럼 그 화면에 실패를 보이고 위쪽 알림은 없다', async () => {
  for (const [name, way] of WAYS.filter(([, way]) => way === '갔다 돌아옴')) {
    const { app, vm, shown, answer } = await leftDeleting(name, way)
    await answer()
    assert.deepEqual([shown(), vm.removeMessage], [[], '삭제하지 못했어요. 잠시 뒤 다시 시도해 주세요.'], `${name}: ${way}`)
    app.unmount()
  }
})

test('할 일·D-Day에 돌아와 있는 사이 기록이 바뀌면 "확인하기"가 최신 내용으로 다시 채운다. 적던 것이 있으면 먼저 묻고, 버리지 않으면 알림이 남는다', async () => {
  for (const name of ['할 일', 'D-Day']) {
    const { app, vm, go, server, key, shown, answer, openFailedSave } = await leftDeleting(name, '다른 기록')
    await answer()
    await go(PLACE[name][1] + 'd1')
    vm.draft.title = '적던 제목'
    server.change('d1', { title: '남의 제목' })
    await (await storeFor(name)).reload()
    await flush()
    assert.deepEqual(shown(), [[key, '회의', 'changed', 'open']], name)
    for (const discard of [false, true]) {
      const job = openFailedSave(key)
      await flush()
      confirmState.resolve(discard)
      await job
      await flush()
      assert.deepEqual([vm.draft.title, vm.base.version, shown().length, server.take()], discard ? ['남의 제목', 2, 0, []] : ['적던 제목', 1, 1, []], `${name} ${discard}`)
    }
    app.unmount()
  }
})

test('옮긴 뒤 409인데 최신 값을 못 읽으면 "다시 삭제"를 주지 않는다. "확인하기"는 목록을 다시 읽은 뒤에 최신 기록을 열고, 그동안 지우지 않는다', async () => {
  for (const [name, way] of AWAY) {
    const at = `${name}: ${way}`
    const { app, server, key, shown, answer, open, failedSaves, openFailedSave, router } = await leftDeleting(name, way, { answer: (server) => { server.change('d1', { title: '남의 제목' }); server.fail = (method) => (method === 'GET' ? 500 : 0); return 0 } })
    const url = router.currentRoute.value.fullPath, notice = [[key, '회의', 'conflict', 'open']]
    await answer()
    assert.deepEqual([shown(), server.take()], [notice, []], at)
    await openFailedSave(key)
    assert.deepEqual([shown(), failedSaves[0].notes, failedSaves[0].busy, router.currentRoute.value.fullPath], [notice, ['최신 내용을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.'], false, url], at)
    server.fail = () => 0
    await openFailedSave(key)
    assert.deepEqual([shown(), failedSaves[0].notes, router.currentRoute.value.fullPath], [notice, ['최신 내용을 불러왔어요. 열어서 확인해 주세요.'], url], at)
    const { app: opened, vm } = await open()
    assert.deepEqual([mineOf(name, vm), heldOf(name, vm), server.take(), shown()], ['남의 제목', ['d1', 2], [], []], at)
    opened.unmount()
    if (opened !== app) app.unmount()
  }
})
