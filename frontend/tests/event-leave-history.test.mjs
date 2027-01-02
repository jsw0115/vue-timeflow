// 일정 창에서 요청(기록 시작·삭제)을 보낸 사이 뒤로 가도 주소와 화면이 함께 움직이는지 검사한다. 실제 화면과 확인 창 자리(TbConfirmHost), Vue Router의 web history를 돌린다.
// 한계: window.history는 흉내이고 화면 요소는 그리지 않는다.
import test, { after, afterEach, before } from 'node:test'
import assert from 'node:assert/strict'
import { createRenderer, h, ssrContextKey } from 'vue'
import { createRouter, createWebHistory, RouterView } from 'vue-router'
import { load, startSsr, stopSsr } from './helpers/ssr.mjs'
import { fakeWindow } from './helpers/web-history.mjs'

const REASON = '삭제하지 못했어요. 잠시 뒤 다시 시도해 주세요.'
const DISCARD = '지금까지 입력한 내용은 저장되지 않아요.'
const ROW = { id: 'e1', version: 1, title: '회의', body: '', category: '업무', startDate: '2026-12-21', endDate: '2026-12-21', startTime: '09:00', endTime: '10:00', recurrence: { frequency: 'none' } }

// 붙잡은 요청은 release(status)가 답한다
let gates = {}, held = [], sent = [], rows = []
const originalFetch = globalThis.fetch
globalThis.fetch = async (url, options = {}) => {
  const method = options.method ?? 'GET', path = String(url).replace(/^[a-z]+:\/\/[^/]+/, '').split('?')[0]
  if (method !== 'GET') sent.push(`${method} ${path}`)
  const status = (await gates[method]) || 200
  if (status >= 400) return new Response(JSON.stringify({ success: false, message: '안내' }), { status })
  const paged = String(url).includes('?')
  let data = paged ? { items: [], total: 0 } : []
  if (path === '/api/schedules') data = paged ? { items: rows, total: rows.length } : rows
  if (method === 'DELETE') { rows = []; data = null }
  if (path.endsWith('/current')) data = { active: null }
  if (path.endsWith('/start')) data = { id: 'r1' }
  return new Response(JSON.stringify({ success: true, data }), { status: 200 })
}
const hold = (method) => { let release; gates[method] = new Promise((done) => { release = done }); held.push(release); return release }
const settle = async () => { for (let i = 0; i < 40; i += 1) await new Promise((done) => setTimeout(done, 0)) }
const node = () => ({})
const { createApp } = createRenderer({ insert() {}, remove() {}, createElement: node, createText: node, createComment: node, setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null, patchProp() {} })

let session, confirmState, holdWhileAsking, Events, Host, app
before(async () => {
  await startSsr()
  ;({ session } = await load('features/auth/session.js'))
  ;({ confirmState } = await load('design-system/components/tbConfirm.js'))
  ;({ holdWhileAsking } = await load('router/holdWhileAsking.mjs'))
  Events = (await load('views/events/EventListView.vue')).default
  Host = (await load('design-system/components/TbConfirmHost.vue')).default
})
after(async () => { session.userId = null; await settle(); globalThis.fetch = originalFetch; await stopSsr() })
// 실패한 시험이 붙잡은 요청을 남기면 저장소의 다음 요청이 그 뒤에 선다
afterEach(async () => { app?.unmount(); app = undefined; confirmState.resolve?.(false); held.splice(0).forEach((release) => release()); gates = {}; await settle(); delete globalThis.window; delete globalThis.document })

/** 캘린더에서 url로 온 일정 화면. 일정 창이 열려 있고 제목을 고쳤다. */
async function open(url, list = [ROW]) {
  sent = []
  rows = list.map((row) => ({ ...row }))
  globalThis.window = fakeWindow()
  globalThis.document = { visibilityState: 'visible', activeElement: null, body: {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {}, removeEventListener() {} }
  session.userId = null
  Object.assign(session, { accessToken: 'a', refreshToken: 'r', userId: 'u1' })
  await settle()
  const router = createRouter({ history: createWebHistory(), routes: [{ path: '/events', component: Events }, { path: '/:p(.*)*', component: { render: () => null } }] })
  holdWhileAsking(router)
  let vm
  app = createApp({ render: () => h('div', [h(RouterView), h(Host)]) }).use(router)
  app.mixin({ created() { if (this.$.type === Events) vm = this.$.setupState } })
  app.config.warnHandler = () => {} // SSR로 불러온 SFC에는 클라이언트 render가 없다는 경고뿐이다
  app.provide(ssrContextKey, {})
  app.mount({})
  for (const to of ['/a', '/calendar', url]) await router.push(to)
  await settle()
  if (!vm.showDetailModal) { vm.activeId = 'e1'; vm.openDetail() }
  vm.detailDraft.title = '적던 제목'
  const start = window.history.state.position
  const at = () => ({ url: window.location.pathname + window.location.search, screen: router.currentRoute.value.fullPath, position: window.history.state.position, asking: confirmState.open })
  const back = async () => { window.history.back(); await settle() }
  const answer = async (value) => { confirmState.resolve(value); await settle() }
  return { vm, router, start, at, back, answer }
}
const there = (url, position) => ({ url, screen: url, position, asking: false })

test('기록 시작을 보낸 사이 뒤로 가서 묻는 중에 플래너로 옮기면, 다음 뒤로 가기 한 번이 주소와 화면을 함께 캘린더로 보낸다', async () => {
  const { vm, start, at, back, answer } = await open('/events')
  const release = hold('POST'), job = vm.startRecord()
  await settle()
  await answer(true)
  await back()
  assert.equal(at().asking, true, '뒤로 가기는 다시 묻는다')
  release()
  await settle()
  await job
  assert.deepEqual(at(), there('/planner/daily', start))
  await back()
  assert.deepEqual(at(), there('/calendar', start - 1))
})

/** 삭제를 확인해 보낸 사이 뒤로 간다. */
async function removing(url) {
  const screen = await open(url)
  const release = hold('DELETE'), job = screen.vm.removeActive()
  await settle()
  await screen.answer(true)
  await screen.back()
  assert.equal(screen.at().asking, false, '삭제하는 중에는 결과를 기다린다')
  return { ...screen, finish: async (status) => { release(status); await settle(); await job } }
}

for (const url of ['/events?id=e1', '/events']) {
  test(`${url}: 삭제를 보낸 사이 뒤로 가면, 지워진 뒤 묻지 않고 캘린더로 가고 캘린더 기록이 남는다`, async () => {
    const { start, at, back, finish } = await removing(url)
    await finish()
    assert.deepEqual(at(), there('/calendar', start - 1))
    assert.deepEqual(sent, ['DELETE /api/schedules/e1'])
    await back()
    assert.deepEqual(at(), there('/a', start - 2))
  })

  for (const discard of [true, false]) {
    test(`${url}: 삭제가 실패하면 까닭을 붙여 묻고, ${discard ? '버리기면 캘린더로 간다' : '취소면 창과 입력이 남는다'}`, async () => {
      const { vm, start, at, back, answer, finish } = await removing(url)
      await finish(500)
      assert.equal(at().asking, true)
      assert.equal(confirmState.opts.description, `${REASON} ${DISCARD}`)
      await answer(discard)
      assert.deepEqual(at(), discard ? there('/calendar', start - 1) : there(url, start))
      if (discard) return
      assert.deepEqual([vm.showDetailModal, vm.detailDraft.title], [true, '적던 제목'])
      await back()
      assert.equal(confirmState.opts.description, DISCARD, '삭제가 끝난 뒤의 물음에는 까닭을 붙이지 않는다')
      await answer(true)
      assert.deepEqual(at(), there('/calendar', start - 1))
    })
  }
}

test('뒤로 가서 묻는 사이 창이 닫히면 잃을 입력이 없어 가려던 캘린더로 간다', async () => {
  const { vm, start, at, back } = await open('/events')
  await back()
  assert.equal(at().asking, true)
  vm.showDetailModal = false
  await settle()
  assert.deepEqual(at(), there('/calendar', start - 1))
})

/* ---------- 창을 둔 채 같은 화면의 다른 일정 주소로 갈 때(IMP-083 ③) ---------- */
const OTHER = { ...ROW, id: 'e2', title: '점심' }
async function switching() {
  const screen = await open('/events?id=e1', [ROW, OTHER])
  const go = async (url) => { const job = screen.router.push(url); await settle(); return { job } }
  const shown = () => [screen.vm.activeId, screen.vm.showDetailModal, screen.vm.detailDraft.title]
  return { ...screen, go, shown }
}

for (const discard of [true, false]) {
  test(`적던 일정 창에서 다른 일정 주소로 가면 묻고, ${discard ? '버리기면 그 일정을 연다' : '취소면 주소와 입력이 그대로다'}`, async () => {
    const { start, at, answer, go, shown } = await switching()
    await go('/events?id=e2')
    assert.deepEqual([at().asking, confirmState.opts.description, shown()], [true, DISCARD, ['e1', true, '적던 제목']])
    await answer(discard)
    assert.deepEqual([at(), shown()], discard
      ? [there('/events?id=e2', start + 1), ['e2', true, '점심']]
      : [there('/events?id=e1', start), ['e1', true, '적던 제목']])
    assert.deepEqual(sent, [])
  })
}

test('같은 일정의 주소로 가거나 창을 닫으며 주소의 id를 지울 때는 묻지 않는다', async () => {
  const { vm, at, go, shown } = await switching()
  await go('/events?id=e1&occurrence=2026-12-21')
  assert.deepEqual([at().asking, shown()], [false, ['e1', true, '적던 제목']])
  vm.closeDetail()
  await settle()
  assert.deepEqual([at().asking, at().url, vm.showDetailModal], [false, '/events', false])
})

test('저장하는 중에 다른 일정 주소로 가면 결과를 보고, 실패했으면 묻는다', async () => {
  for (const status of [200, 500]) {
    const { vm, at, answer, go, shown } = await switching()
    const release = hold('PUT'), saving = vm.saveDetail()
    await settle()
    await go('/events?id=e2')
    assert.deepEqual([at().asking, vm.activeId], [false, 'e1'], '결과를 기다린다')
    release(status)
    await settle()
    await saving
    assert.equal(at().asking, status === 500)
    if (status === 500) { assert.deepEqual(shown(), ['e1', true, '적던 제목']); await answer(true) }
    assert.deepEqual([at().url, shown()], ['/events?id=e2', ['e2', true, '점심']])
    app.unmount(); app = undefined
  }
})

/* ---------- 주소의 일정이 나중에 목록에 들어올 때(IMP-083 ③) ---------- */
/** 목록에 없는 일정의 주소로 간 뒤, 다시 읽은 목록에 그 일정이 들어온다. */
async function arriving(typed) {
  const screen = await open('/events?id=e1')
  if (!typed) screen.vm.detailDraft.title = ROW.title
  void screen.router.push('/events?id=e2')
  await settle()
  assert.deepEqual([screen.at(), screen.vm.activeId], [there('/events?id=e2', screen.start + 1), 'e1'])
  rows = [ROW, OTHER].map((row) => ({ ...row }))
  await screen.vm.eventStore.reload()
  await settle()
  assert.equal(screen.vm.events.length, 2)
  return [screen.vm.activeId, screen.vm.showDetailModal, screen.vm.detailDraft.title, screen.at().asking]
}
test('적던 입력이 있으면 주소의 일정이 목록에 들어와도 창과 입력을 그대로 둔다', async () => {
  assert.deepEqual(await arriving(true), ['e1', true, '적던 제목', false])
})
test('적던 입력이 없으면 주소의 일정이 목록에 들어왔을 때 연다', async () => {
  assert.deepEqual(await arriving(false), ['e2', true, '점심', false])
})
test('창을 열지 않은 화면에서는 주소의 일정이 나중에 목록에 들어와도 연다', async () => {
  const { vm } = await open('/events?id=e1')
  vm.closeDetail()
  await settle()
  void vm.router.push('/events?id=e2')
  await settle()
  assert.equal(vm.showDetailModal, false)
  rows = [ROW, OTHER].map((row) => ({ ...row }))
  await vm.eventStore.reload()
  await settle()
  assert.deepEqual([vm.activeId, vm.showDetailModal, vm.detailDraft.title], ['e2', true, '점심'])
})

test('다른 일정 주소로 가며 묻는 사이 창이 닫히면 잃을 입력이 없어 그 일정을 연다', async () => {
  const { vm, start, at, go, shown } = await switching()
  await go('/events?id=e2')
  assert.equal(at().asking, true)
  vm.showDetailModal = false
  await settle()
  assert.deepEqual([at(), shown()], [there('/events?id=e2', start + 1), ['e2', true, '점심']])
})
