// 타임라인에서 계획을 만들고 고치는 화면 동작을 검사한다(DEC-376~379).
import test, { before, after, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { h, nextTick, watch } from 'vue'
import { drawn, load, mount, render, startSsr, stopSsr } from './helpers/ssr.mjs'

before(startSsr)
after(stopSsr)

const DAY = '2026-12-18'
const DT = 'features/planner/DayTimeline.vue'
const event = (id, startTime, endTime, over = {}) => ({ id, sourceId: id, occurrenceKey: id + ':' + DAY, title: '일정 ' + id, category: '', startDate: DAY, startTime, endDate: DAY, endTime, ...over })
const planBlock = (id, startTime, endTime, over = {}) => ({ id, title: '블록 ' + id, date: DAY, startTime, endTime, category: '', item: { id, date: DAY, version: 1 }, ...over })
const items = (html) => html.replace(/<!--.*?-->/g, '').match(/<li class="tl-item[\s\S]*?<\/li>/g) ?? []
const of = (html, text) => items(html).find((item) => item.includes(text))

test('일정·계획 블록은 분류 이름을 접근 이름과 글자로 알리고 분류 색 막대를 둔다', async () => {
  const h = await render(DT, { date: DAY, fullDay: true, events: [event('a', '09:00', '10:00', { category: '업무' })], blocks: [planBlock('b', '13:00', '14:00')] })
  const named = of(h, '일정 a'), plain = of(h, '블록 b')
  assert.match(named, /<span class="sr-only">계획: 09:00–10:00 일정 a, 분류 업무, 열기<\/span>/)
  assert.match(named, /data-cat/); assert.match(named, /--tl-cat:/); assert.match(named, /<small class="tl-tag">업무<\/small>/)
  assert.match(plain, /블록 b, 열기/); assert.doesNotMatch(plain, /data-cat|--tl-cat|분류/)
})

test('겹치는 계획은 짧은 것이 위이고 목록 순서는 시작 순 그대로다. 계획의 높이는 실제 비율이다', async () => {
  const h = await render(DT, { date: DAY, fullDay: true, events: [event('long', '09:00', '12:00'), event('short', '10:00', '10:15')] })
  const rank = (text) => Number(of(h, text).match(/--tl-z:(\d+)/)[1])
  assert.ok(rank('일정 short') > rank('일정 long'))
  assert.deepEqual(items(h).map((item) => item.match(/일정 (long|short),/)[1]), ['long', 'short'])
  assert.match(of(h, '일정 short'), /--tl-span:1\.041/)
})

test('타임라인에서 연 만들기 창은 저장 뒤 화면을 옮기지 않고, stay는 저장 값에 남지 않는다', async () => {
  const { openPostComposer, composer, events } = await load('store/appState.js')
  const seed = { startDate: DAY, startTime: '09:00', endDate: DAY, endTime: '10:00' }
  for (const [stay, moved] of [[true, []], [undefined, ['/events']]]) {
    openPostComposer('일정', stay ? '머무는 일정' : '옮겨 가는 일정', { ...seed, ...(stay ? { stay } : {}) })
    const { vm } = await mount('components/PostComposer.vue')
    const pushed = []
    vm.router.push = async (to) => { pushed.push(to.path) }
    await vm.save()
    assert.equal(composer.value, false)
    assert.deepEqual(pushed, moved)
    assert.equal('stay' in events.value[0], false)
    assert.equal(events.value[0].startTime, '09:00')
  }
})

const settle = async () => { for (let i = 0; i < 10; i++) await new Promise((resolve) => setTimeout(resolve, 1)) }
const server = { sent: [], reply: null }
const original = globalThis.fetch, doc = globalThis.document
let view = null
afterEach(async () => {
  view?.app.unmount(); view = null
  const { session } = await load('features/auth/session.js')
  session.userId = ''; session.accessToken = ''; await settle()
  globalThis.fetch = original; globalThis.document = doc; server.sent = []; server.reply = null
})
/** 로그인하고 answers(경로·메서드·본문)로 답하는 서버를 둔다 */
async function signIn(reply) {
  server.reply = reply
  globalThis.fetch = async (url, options = {}) => {
    const at = new URL(String(url), 'http://x'), method = options.method ?? 'GET', body = options.body ? JSON.parse(options.body) : null
    if (method !== 'GET') server.sent.push({ method, path: at.pathname, body })
    const [status, data] = await server.reply(method, at.pathname, body)
    return new Response(JSON.stringify({ success: status < 400, data, message: '서버 문구' }), { status, headers: { 'Content-Type': 'application/json' } })
  }
  const { session } = await load('features/auth/session.js')
  session.accessToken = 't'; session.userId = 'u' + Math.random(); await settle()
  return session
}
const blockRow = (over = {}) => ({ id: 7, version: 1, type: 'TASK', title: '보고서', category: '업무', date: DAY, startTime: '13:00:00', endTime: '14:00:00', status: 'TODO', note: '메모', ...over })
const shownBlock = (row) => ({ id: row.id, title: row.title, date: row.date, startTime: row.startTime.slice(0, 5), endTime: row.endTime.slice(0, 5), category: row.category, item: row })
const text = (el) => el.text + el.kids.map(text).join('')
/** 일정 하나를 돌려주고 PUT은 실패하는 서버. readable이 거짓이면 일정 읽기도 실패한다 */
const serverEvents = (over, readable = () => true) => (method, path) => {
  if (method === 'PUT') return [500, null]
  if (path !== '/api/schedules') return [200, []]
  return readable() ? [200, { items: [{ title: '일정 ' + over.id, startTime: '09:00', endDate: over.startDate, endTime: '10:00', version: 1, ...over }], total: 1 }] : [500, null]
}
/** DayTimeline을 그리고 시트·토스트 자리에 넘어간 값을 잡는다 */
async function timeline(props) {
  globalThis.document = { visibilityState: 'visible', activeElement: null, body: null, addEventListener() {}, removeEventListener() {} }
  const seen = {}
  const capture = (name) => ({ inheritAttrs: false, setup: (_, { attrs }) => () => { seen[name] = { ...attrs }; return null } })
  const TbButton = { setup: (_, { slots }) => () => h('button', slots.default?.()) }
  view = await drawn(DT, { date: DAY, fullDay: true, ...props }, { PlanSheet: capture('sheet'), TbToast: capture('toast'), TbButton, TbIconButton: { render: () => null }, RouterLink: capture('link') })
  const button = (name) => view.find('button').find((el) => text(el).includes(name) && el.class?.includes('tl-open'))
  return { seen, button, open: async (name) => { button(name).on.click({}); await nextTick() }, notice: () => view.find('div').filter((el) => el.class === 'tl-notice').map(text).join(''), sheet: () => seen.sheet, toast: () => seen.toast }
}
const TIMES = { startTime: '15:00', endTime: '16:00' }

test('블록을 누르면 시트가 열리고, 저장하면 응답 행을 반영한 뒤 토스트의 되돌리기가 응답 version으로 저장한다', async () => {
  await signIn((method, path, body) => [200, method === 'PUT' ? { ...body, version: body.version + 1 } : []])
  const applied = [], s = await timeline({ blocks: [shownBlock(blockRow())], applyBlock: (row) => applied.push(row), reloadBlocks: async () => false })
  await s.open('보고서')
  assert.equal(s.sheet().open, true)
  assert.deepEqual([s.sheet().plan.editable, s.sheet().plan.startTime], [true, '13:00'])
  await s.sheet().onSave(TIMES); await nextTick()
  assert.deepEqual(server.sent[0], { method: 'PUT', path: '/api/planner/items/7', body: { ...blockRow(), startTime: '15:00', endTime: '16:00' } })
  assert.equal(applied[0].version, 2)
  assert.equal(s.sheet().open, false)
  assert.deepEqual([s.toast().open, s.toast().message, s.toast().action.label], [true, `보고서: ${DAY} 15:00–16:00로 바꿨어요`, '되돌리기'])
  await s.toast().onAction(); await settle()
  assert.deepEqual([server.sent[1].body.version, server.sent[1].body.startTime, server.sent[1].body.note], [2, '13:00:00', '메모'])
})

test('저장이 거절되면 시트 안에 문구를 남기고 토스트를 띄우지 않는다', async () => {
  await signIn((method) => (method === 'PUT' ? [400, null] : [200, []]))
  const s = await timeline({ blocks: [shownBlock(blockRow())] })
  await s.open('보고서'); await s.sheet().onSave(TIMES); await nextTick()
  assert.deepEqual([s.sheet().open, s.sheet().error.text, s.toast().open], [true, '서버 문구', false])
})

test('저장 중에는 새 시각으로 잠가 두고, 그사이 시트를 닫았으면 실패 문구를 타임라인 위에 둔다', async () => {
  let release
  await signIn((method) => (method === 'PUT' ? new Promise((resolve) => { release = () => resolve([409, null]) }) : [200, []]))
  const s = await timeline({ blocks: [shownBlock(blockRow())] })
  await s.open('보고서')
  const saved = s.sheet().onSave(TIMES); await settle()
  assert.match(text(s.button('보고서')), /15:00–16:00.*저장 중/)
  assert.equal(s.button('보고서')['aria-disabled'], 'true')
  assert.equal(s.sheet().locked, true)
  s.sheet().onClose(); await nextTick()
  await s.open('보고서'); assert.equal(s.sheet().open, false, '저장 중인 블록은 열지 않는다')
  release(); await saved; await nextTick()
  assert.match(s.notice(), /보고서 \(2026-12-18\): 다른 곳에서 먼저 바뀌었어요\. 최신 내용을 보여요\. 지금 저장된 시각은 13:00–14:00예요/)
})

test('계정이 바뀌면 떠 있는 토스트를 닫고 되돌리기를 보내지 않는다', async () => {
  const session = await signIn((method, path, body) => [200, method === 'PUT' ? { ...body, version: 2 } : []])
  const s = await timeline({ blocks: [shownBlock(blockRow())] })
  await s.open('보고서'); await s.sheet().onSave(TIMES); await nextTick()
  const act = s.toast().onAction
  session.userId = 'other'; await nextTick()
  assert.equal(s.toast().open, false)
  await act(); assert.equal(server.sent.length, 1)
})

test('셸 토스트가 떠 있으면 타임라인 토스트를 숨긴다', async () => {
  await signIn((method, path, body) => [200, method === 'PUT' ? { ...body, version: 2 } : []])
  const s = await timeline({ blocks: [shownBlock(blockRow())], toastBlocked: true })
  await s.open('보고서'); await s.sheet().onSave(TIMES); await nextTick()
  assert.equal(s.toast().open, false)
})

test('겹치는 두 계획은 시각이 같아도 시트 목록으로 모두 연다', async () => {
  const s = await timeline({ events: [event('a', '09:00', '10:00'), event('b', '09:00', '10:00')] })
  await s.open('일정 a')
  assert.deepEqual(s.sheet().others.map((o) => o.text), ['09:00–10:00 일정 b'])
  s.sheet().onOpen(s.sheet().others[0].key); await nextTick()
  assert.equal(s.sheet().plan.title, '일정 b')
  assert.deepEqual(s.sheet().others.map((o) => o.text), ['09:00–10:00 일정 a'])
})

const SHEET = 'features/planner/PlanSheet.vue'
const plan = (over = {}) => ({ id: 'e:1', kind: 'event', target: { kind: 'event', id: 1, date: DAY }, title: '회의', category: '업무', demo: false, recurring: false, editable: true, startDate: DAY, endDate: DAY, startTime: '09:00', endTime: '10:00', link: '/events?id=1', ...over })

test('시트는 종류에 따라 입력·반복 안내·일정 열기·기록 시작을 보인다', async () => {
  const show = (props) => render(SHEET, { open: true, plan: plan(), ...props })
  const own = await show({ nowMinutes: 600 })
  assert.equal((own.match(/type="time"/g) ?? []).length, 2)
  assert.match(own, /일정 열기/); assert.doesNotMatch(own, /이 회차만|겹치는 다른 계획|이 계획으로 기록 시작/, '로그아웃이면 기록 시작이 없다')
  assert.match(await show({ plan: plan({ recurring: true }) }), /이 회차만 바뀌어요/)
  const demo = await show({ plan: plan({ demo: true, editable: false }) })
  assert.match(demo, /예시/); assert.doesNotMatch(demo, /type="time"/)
  const block = await show({ plan: plan({ kind: 'block', link: undefined }) })
  assert.match(block, /블록/); assert.doesNotMatch(block, /일정 열기/)
  assert.match(await show({ others: [{ key: 'b:1', text: '09:00–10:00 초안' }] }), /겹치는 다른 계획[\s\S]*09:00–10:00 초안/)
  await signIn(() => [200, []])
  assert.match(await show({ nowMinutes: 600 }), /이 계획으로 기록 시작/)
  assert.doesNotMatch(await show({ nowMinutes: null }), /이 계획으로 기록 시작/)
})

test('시트의 시각 입력은 종료가 시작 뒤일 때만 분 단위 그대로 보낸다', async () => {
  const { vm } = await mount(SHEET, { open: true, plan: plan() })
  const sent = []
  // 서버 렌더의 emit은 받는 쪽이 없어 입력 검사 결과만 본다
  vm.times.from = '11:00'; vm.times.to = '11:00'; vm.submit()
  assert.equal(vm.rangeError, '종료 시각은 시작 이후로 정해주세요')
  vm.times.to = '11:07'; vm.submit(); sent.push(vm.rangeError)
  assert.deepEqual(sent, [''])
})

test('이 계획으로 기록 시작: 일정은 원본 ID를 출처로, 블록은 출처 없이 보내고, 기록 중이면 새로 시작하지 않는다', async () => {
  let active = null
  await signIn((method, path, body) => [200, path === '/api/planner/recordings/start' ? { id: 'r1', title: body.title, state: 'RUNNING', startedAt: new Date().toISOString(), pauses: [], version: 0 } : { active, serverTime: new Date().toISOString() }])
  for (const [over, source] of [[{}, { sourceKind: 'schedule', sourceId: '1' }], [{ kind: 'block' }, {}]]) {
    const { vm } = await mount(SHEET, { open: true, plan: plan(over), nowMinutes: 600 })
    await vm.record()
    const { requestId, timeZone, title, ...rest } = server.sent.at(-1).body
    assert.deepEqual(rest, source)
    assert.equal(vm.recordNote, '')
  }
  active = { id: 'r0', title: '앞 기록', state: 'RUNNING', startedAt: new Date().toISOString(), pauses: [] }
  const { vm } = await mount(SHEET, { open: true, plan: plan(), nowMinutes: 600 })
  await vm.record()
  assert.equal(vm.recordNote, '이미 기록 중이에요')
  assert.equal(server.sent.length, 2)
})

test('로그아웃 일정은 이 브라우저 목록에 저장하고 되돌리면 앞 시각이 돌아온다', async () => {
  const { events } = await load('store/appState.js'), before = events.value
  const row = { id: 91, title: '로컬 회의', startDate: DAY, startTime: '09:00', endDate: DAY, endTime: '10:00', time: '09:00', date: DAY + ' 09:00' }
  events.value = [row]
  try {
    const s = await timeline({ events: [event(91, '09:00', '10:00', { title: '로컬 회의' })] })
    await s.open('로컬 회의'); await s.sheet().onSave(TIMES); await nextTick()
    assert.deepEqual([events.value[0].startTime, events.value[0].time, events.value[0].date], ['15:00', '15:00', DAY + ' 15:00'])
    assert.equal(s.toast().message, '이 브라우저에 저장했어요')
    await s.toast().onAction()
    assert.deepEqual([events.value[0].startTime, events.value[0].date], ['09:00', DAY + ' 09:00'])
  } finally { events.value = before }
})

test('저장 중인 입력은 읽기 전용이라 포커스를 지키고, 안내 영역은 비어 있어도 남는다', async () => {
  const html = await render(SHEET, { open: true, plan: plan(), locked: true })
  const inputs = html.match(/<input[^>]*type="time"[^>]*>/g)
  assert.equal(inputs.length, 2)
  for (const input of inputs) { assert.match(input, /\sreadonly/); assert.doesNotMatch(input, /\sdisabled/) }
  assert.match(html, /role="status"/)
  assert.doesNotMatch(readFileSync(new URL('../src/' + SHEET, import.meta.url), 'utf8'), /:empty\s*\{[^}]*display:\s*none/)
})

test('시트에 적던 시각은 목록을 다시 읽어도 남고, 다른 계획으로 바꾸면 새로 채운다', async () => {
  const doc = globalThis.document
  globalThis.document = { activeElement: null, body: null, addEventListener() {}, removeEventListener() {} }
  // v-model의 갱신 훅이 보는 전역
  globalThis.Document ??= class {}; globalThis.ShadowRoot ??= class {}
  const TbBottomSheet = { setup: (_, { slots }) => () => h('section', slots.default?.()) }
  const sheet = await drawn(SHEET, { open: true, plan: plan() }, { TbBottomSheet, TbButton: { render: () => null }, TbField: { render: () => null }, RouterLink: { render: () => null } })
  try {
    const vm = sheet.app._instance.setupState, show = async (next) => { sheet.app._instance.props.plan = next; await nextTick() }
    vm.times.from = '11:30'; vm.times.to = '12:30'
    // 충돌 뒤 다시 읽으면 같은 계획이 새 객체·새 시각으로 온다
    await show(plan({ startTime: '11:00', endTime: '12:00' }))
    assert.deepEqual([vm.times.from, vm.times.to], ['11:30', '12:30'])
    await show(plan({ id: 'b:1', kind: 'block', startTime: '14:00', endTime: '15:00' }))
    assert.deepEqual([vm.times.from, vm.times.to], ['14:00', '15:00'])
  } finally { sheet.app.unmount(); globalThis.document = doc }
})

const held = () => { let release; return { wait: new Promise((resolve) => { release = resolve }), release: () => release() } }

test('저장이 끝나면 블록으로 포커스를 돌리되, 화면 밖 다른 곳에 있는 포커스는 옮기지 않는다', async () => {
  let gate = held()
  await signIn(async (method, path, body) => { if (method !== 'PUT') return [200, []]; await gate.wait; return [200, { ...body, version: body.version + 1 }] })
  const s = await timeline({ blocks: [shownBlock(blockRow())] })
  await s.open('보고서')
  let saved = s.sheet().onSave(TIMES); await settle()
  gate.release(); await saved; await nextTick()
  // 가짜 노드는 서로를 가리켜 assert.equal의 차이 출력이 끝나지 않는다. ===로 본다
  assert.ok(document.activeElement === s.button('보고서'), '시트에서 저장하면 블록으로 돌아온다')

  gate = held()
  await s.open('보고서')
  saved = s.sheet().onSave(TIMES); await settle()
  s.sheet().onClose(); await nextTick()
  const outside = { tag: 'input' }
  document.activeElement = outside
  gate.release(); await saved; await nextTick()
  assert.ok(document.activeElement === outside, '바깥 포커스는 그대로다')
})

test('같은 항목을 다시 저장하기 시작하면 앞 저장의 되돌리기 토스트를 닫는다', async () => {
  let gate = null
  await signIn(async (method, path, body) => { if (method !== 'PUT') return [200, []]; await gate?.wait; return [200, { ...body, version: body.version + 1 }] })
  const s = await timeline({ blocks: [shownBlock(blockRow())] })
  await s.open('보고서'); await s.sheet().onSave(TIMES); await nextTick()
  assert.equal(s.toast().open, true)
  gate = held()
  await s.open('보고서')
  const saved = s.sheet().onSave({ startTime: '17:00', endTime: '18:00' }); await settle()
  assert.equal(s.toast().open, false)
  gate.release(); await saved
})

test('저장 결과 404·못 읽음·확인 못 함은 시트에 각각의 문구를 남기고, 다시 불러오기는 일정 실패에만 있다', async () => {
  const rows = [
    [404, {}, /^이미 지워졌어요$/, false],
    [500, {}, /^저장됐는지 확인하지 못했어요$/, false],
    [409, { reloadBlocks: async () => false }, /^최신 내용을 불러오지 못했어요$/, false],
  ]
  for (const [status, props, said, reload] of rows) {
    await signIn((method) => (method === 'PUT' ? [status, null] : [200, []]))
    const s = await timeline({ blocks: [shownBlock(blockRow())], ...props })
    await s.open('보고서'); await s.sheet().onSave(TIMES); await nextTick()
    assert.match(s.sheet().error.text, said, String(status))
    assert.equal(s.sheet().error.reload, reload)
    assert.deepEqual([s.sheet().open, s.toast().open], [true, false])
    view.app.unmount(); view = null
  }
  let reads = 0
  await signIn(serverEvents({ id: 5, startDate: DAY }, () => reads++ === 0))
  await (await load('store/appState.js')).eventStore.reload()
  const s = await timeline({ events: [event(5, '09:00', '10:00')] })
  await s.open('일정 5'); await s.sheet().onSave(TIMES); await settle()
  assert.deepEqual([s.sheet().error.text, s.sheet().error.reload], ['저장됐는지 확인하지 못했어요', true])
})

/** 일정 5를 한 행으로 둔 서버. version이 다르면 409이고, 화면의 일정은 부모처럼 목록에서 그날 것만 내려준다 */
async function oneEvent() {
  const row = { id: 5, version: 1, title: '점검', startDate: DAY, startTime: '09:00', endDate: DAY, endTime: '10:00' }
  const world = { row, readOne: true }
  await signIn((method, path, body) => {
    if (method === 'PUT') return body.version === row.version ? [200, Object.assign(row, body, { version: row.version + 1 })] : [409, null]
    if (path === '/api/schedules/5') return world.readOne ? [200, { ...row }] : [500, null]
    return [200, path === '/api/schedules' ? { items: [{ ...row }], total: 1 } : []]
  })
  const { events, eventStore } = await load('store/appState.js'), { eventsOn } = await load('features/planner/dayData.js')
  await eventStore.reload()
  const s = await timeline({ events: eventsOn(events.value, DAY) })
  const stop = watch(eventStore.list, () => { if (view) view.app._instance.props.events = eventsOn(events.value, DAY) }, { deep: true, flush: 'sync' })
  return { ...s, world, stop }
}
const ELSEWHERE = { startDate: '2026-12-19', startTime: '14:00', endDate: '2026-12-19', endTime: '15:00', version: 2 }
const LONGER = { startTime: '09:00', endTime: '10:30' }

test('시트를 연 동안 다른 날짜로 옮겨진 일정은 다시 저장해도 보내지 않고 이 날짜에 없다고 알린다', async () => {
  for (const readOne of [true, false]) {
    const s = await oneEvent()
    try {
      await s.open('점검')
      Object.assign(s.world.row, ELSEWHERE); s.world.readOne = readOne
      await s.sheet().onSave(LONGER); await settle()
      assert.match(s.sheet().error.text, readOne ? /^다른 곳에서 먼저 바뀌었어요/ : /^최신 내용을 불러오지 못했어요$/)
      if (!readOne) {
        assert.equal(s.sheet().error.reload, true)
        await s.sheet().onReload(); await settle()
        assert.equal(s.sheet().error, null)
      }
      await s.sheet().onSave(LONGER); await settle()
      assert.equal(server.sent.length, 1, '처음 거절된 요청뿐이다')
      assert.deepEqual([s.sheet().open, s.sheet().error.text, s.toast().open], [true, '이 날짜에 없어요', false])
      assert.deepEqual([s.world.row.startDate, s.world.row.startTime], ['2026-12-19', '14:00'])
    } finally { s.stop(); view.app.unmount(); view = null; server.sent = [] }
  }
})

test('시트를 연 동안 지워진 일정은 다시 저장해도 지워졌다고 알린다', async () => {
  const { eventStore } = await load('store/appState.js')
  const s = await oneEvent()
  try {
    await s.open('점검')
    const reply = server.reply
    server.reply = (method, path, body) => (path === '/api/schedules' ? [200, { items: [], total: 0 }] : reply(method, path, body))
    await eventStore.reload(); await nextTick()
    await s.sheet().onSave(LONGER); await settle()
    assert.deepEqual([server.sent.length, s.sheet().error.text], [0, '이미 지워졌어요'])
  } finally { s.stop() }
})

test('시트를 연 동안 다른 날짜로 옮겨진 계획 블록도 다시 저장하면 보내지 않고 이 날짜에 없다고 알린다', async () => {
  for (const readable of [true, false]) {
    await signIn((method) => (method === 'PUT' ? [409, null] : [200, []]))
    const gone = () => { view.app._instance.props.blocks = [] }
    const s = await timeline({ blocks: [shownBlock(blockRow())], reloadBlocks: async () => { if (readable) gone(); return readable } })
    await s.open('보고서'); await s.sheet().onSave(TIMES); await nextTick()
    assert.match(s.sheet().error.text, readable ? /^다른 곳에서 먼저 바뀌었어요/ : /^최신 내용을 불러오지 못했어요$/)
    // 화면의 오류 상자에서 다시 불러온 뒤
    gone(); await nextTick()
    await s.sheet().onSave(TIMES); await nextTick()
    assert.deepEqual([server.sent.length, s.sheet().error.text], [1, '이 날짜에 없어요'])
    view.app.unmount(); view = null; server.sent = []
  }
})

test('타임라인 위 안내에서 다시 불러오면 포커스가 타임라인으로 가고, 시트에서 부르거나 실패하면 옮기지 않는다', async () => {
  let readable = false
  await signIn(serverEvents({ id: 5, startDate: DAY }, () => readable))
  readable = true; await (await load('store/appState.js')).eventStore.reload(); readable = false
  const s = await timeline({ events: [event(5, '09:00', '10:00')] })
  // 브라우저처럼 포커스를 쥔 버튼이 사라지면 body로 풀리게 한다
  document.body = {}
  const retry = () => view.find('button').find((el) => text(el).includes('다시 불러오기'))
  await s.open('일정 5')
  const saved = s.sheet().onSave(TIMES)
  s.sheet().onClose(); await saved; await settle()
  const button = retry(); button.focus()
  await button.on.click({}); await settle()
  assert.ok(retry() && document.activeElement === retry(), '실패하면 버튼에 남는다')
  readable = true
  await retry().on.click({}); await settle()
  assert.equal(retry(), undefined)
  assert.ok(document.activeElement?.class === 'tl-scroll', '타임라인 상자')

  readable = false
  await s.open('일정 5'); await s.sheet().onSave(TIMES); await settle()
  const inSheet = { tag: 'section' }
  document.activeElement = inSheet; readable = true
  await s.sheet().onReload(); await settle()
  assert.ok(document.activeElement === inSheet, '시트 안의 포커스는 그대로다')
  document.activeElement = document.body
  await s.sheet().onReload(); await settle()
  assert.ok(document.activeElement === document.body, '시트가 열려 있으면 뒤 화면으로 보내지 않는다')
})

test('아직 보내지 않은 변경이 있다는 안내는 영어 사전에도 있다', async () => {
  const { offlineOnlyError } = await load('features/records/syncedCollection.mjs')
  const { EN } = await load('features/i18n/dictionary.mjs')
  assert.ok(EN[offlineOnlyError().message])
})

test('참석자 확인에서 취소하면 요청이 없고 시트가 그대로다', async () => {
  await signIn(serverEvents({ id: 6, startDate: '2999-01-01', attendeeIds: ['u2'] }))
  await (await load('store/appState.js')).eventStore.reload()
  const { confirmState } = await load('design-system/components/tbConfirm.js')
  const s = await timeline({ events: [event(6, '09:00', '10:00')] })
  await s.open('일정 6')
  const saved = s.sheet().onSave(TIMES); await settle()
  assert.equal(confirmState.opts.title, '참석자가 있는 일정이에요. 시간을 바꿀까요?')
  confirmState.resolve(false); await saved; await nextTick()
  assert.deepEqual([server.sent.length, s.sheet().open, s.sheet().error, s.toast().open], [0, true, null, false])
})

/** PlanSheet를 실제 입력·버튼과 함께 그린다 */
async function sheetView(props) {
  globalThis.document = { activeElement: null, body: null, addEventListener() {}, removeEventListener() {} }
  // v-model의 갱신 훅이 보는 전역
  globalThis.Document ??= class {}; globalThis.ShadowRoot ??= class {}
  const TbBottomSheet = { setup: (_, { slots }) => () => h('section', slots.default?.()) }
  const TbField = { setup: (_, { slots }) => () => h('div', slots.default?.({ id: 'f' })) }
  const TbButton = { setup: (_, { slots }) => () => h('button', slots.default?.()) }
  view = await drawn(SHEET, { open: true, plan: plan(), ...props }, { TbBottomSheet, TbButton, TbField, RouterLink: { render: () => null } })
  const vm = view.app._instance.setupState
  return { vm, set: async (key, value) => { view.app._instance.props[key] = value; await nextTick() } }
}

test('시트는 손대지 않은 시각만 새 값을 따라가고 고친 시각은 남긴다', async () => {
  const s = await sheetView()
  s.vm.times.to = '10:30'
  await s.set('plan', plan({ startTime: '09:30', endTime: '11:00' }))
  assert.deepEqual([s.vm.times.from, s.vm.times.to], ['09:30', '10:30'])
  s.vm.times.from = '08:00'; s.vm.times.to = '11:30'
  await s.set('plan', plan({ startTime: '12:00', endTime: '13:00' }))
  assert.deepEqual([s.vm.times.from, s.vm.times.to], ['08:00', '11:30'], '앞 값과 다르게 둔 입력은 남는다')
})

test('범위 오류는 종료 입력으로, 다시 불러오기는 시트 본문으로 포커스를 옮긴다', async () => {
  const s = await sheetView({ error: { text: '최신 내용을 불러오지 못했어요', reload: true } })
  s.vm.times.to = '08:00'; s.vm.submit()
  assert.ok(document.activeElement === view.inputs()[1], '종료 입력')
  view.find('button').find((el) => text(el).includes('다시 불러오기')).on.click({})
  assert.ok(document.activeElement?.class === 'plan-sheet', '시트 본문')
})

test('겹치는 계획의 긴 제목은 줄을 바꿔 시트 폭 안에 남는다', () => {
  const source = readFileSync(new URL('../src/' + SHEET, import.meta.url), 'utf8')
  assert.match(source, /\.plan-sheet \{[^}]*grid-template-columns: minmax\(0, 1fr\)/)
  assert.match(source, /\.plan-sheet-others \.tb-button \{[^}]*white-space: normal/)
})
