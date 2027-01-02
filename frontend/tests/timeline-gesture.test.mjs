// 타임라인의 확대, 빈 칸·"계획 추가", 마우스·터치 끌기를 검사한다(DEC-376·378). 요소 크기는 흉내 낸 값이다.
import test, { before, after, afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { h, nextTick, watch } from 'vue'
import { drawn, load, render, startSsr, stopSsr } from './helpers/ssr.mjs'

before(startSsr)
after(stopSsr)

const DAY = '2026-12-18', NEXT = '2026-12-19'
const DT = 'features/planner/DayTimeline.vue'
const ZOOM_KEY = 'timebar.planner.timelineZoom.v1'
const blockRow = (over = {}) => ({ id: 7, version: 1, type: 'TASK', title: '보고서', category: '', date: DAY, startTime: '09:00:00', endTime: '10:00:00', status: 'TODO', note: '메모', ...over })
const shownBlock = (over) => { const row = blockRow(over); return { id: row.id, title: row.title, date: row.date, startTime: row.startTime.slice(0, 5), endTime: row.endTime.slice(0, 5), category: row.category, item: row } }

const sent = []
const settle = async () => { for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve)); await nextTick() }
let view, windowOn

beforeEach(async () => {
  localStorage.clear()
  windowOn = {}
  globalThis.window = { addEventListener: (name, run) => { windowOn[name] = run }, removeEventListener: (name, run) => { if (windowOn[name] === run) delete windowOn[name] } }
  globalThis.document = { activeElement: null, body: null, visibilityState: 'visible', addEventListener() {}, removeEventListener() {} }
  const { session } = await load('features/auth/session.js')
  sent.length = 0
  globalThis.fetch = async (url, options = {}) => {
    const method = options.method ?? 'GET', body = options.body ? JSON.parse(options.body) : null
    if (method !== 'GET') sent.push(body)
    const data = method === 'PUT' ? { ...body, version: body.version + 1 } : []
    return new Response(JSON.stringify({ success: true, data }), { headers: { 'Content-Type': 'application/json' } })
  }
  session.accessToken = 'token'
  session.userId = 'u1'
})
afterEach(async () => {
  view?.app.unmount(); view = null
  const { session } = await load('features/auth/session.js')
  session.accessToken = ''; session.userId = ''
  const { composer } = await load('store/appState.js')
  composer.value = false
  delete globalThis.window
})

const text = (el) => el.text + el.kids.map(text).join('')
const all = (el) => [el, ...el.kids.flatMap(all)]
/** DayTimeline을 그리고 눈금 본문과 스크롤 상자에 크기를 준다. 24시간 64px이면 본문은 1536px이다 */
async function timeline(props = {}) {
  const seen = { opened: 0 }
  const capture = (name) => ({ inheritAttrs: false, setup: (_, { attrs }) => () => { seen[name] = attrs; return h('i') } })
  const button = { setup: (_, { slots }) => () => h('button', slots.default?.()) }
  const icon = { inheritAttrs: false, setup: (_, { attrs }) => () => h('button', { ...attrs, 'data-icon': attrs.icon }) }
  view = await drawn(DT, { date: DAY, fullDay: true, blocks: [shownBlock()], ...props }, { PlanSheet: capture('sheet'), TbToast: capture('toast'), TbButton: button, TbIconButton: icon, RouterLink: capture('link') })
  const byClass = (name) => all(view.root).find((el) => String(el.class ?? '').split(' ').includes(name))
  const root = byClass('tl'), body = byClass('tl-body'), scroller = byClass('tl-scroll')
  const zoom = () => Number(root['data-zoom'])
  const hours = (props.fullDay ?? true) ? 24 : 15
  Object.assign(scroller, { scrollTop: 0, clientHeight: 2000, getBoundingClientRect: () => ({ top: 0, bottom: 2000, left: 0, width: 400, height: 2000 }) })
  body.getBoundingClientRect = () => ({ top: -scroller.scrollTop, left: 0, width: 400, height: hours * zoom() })
  const block = () => byClass('tl-open')
  const handle = (edge) => byClass('tl-handle-' + edge)
  const click = (name) => view.find('button').find((el) => el['data-icon'] === name || text(el) === name).on.click({})
  return { seen, root, body, scroller, byClass, zoom, block, handle, click }
}
const ev = (over = {}) => {
  const e = { button: 0, pointerType: 'mouse', clientX: 10, clientY: 0, prevented: false, preventDefault() { e.prevented = true }, stopPropagation() {}, target: { closest: () => null }, ...over }
  return e
}
const Y = (hour, minute = 0) => (hour * 60 + minute) / 60 * 64
/** 마우스로 el을 from에서 to까지 끈다. release를 끄면 놓지 않는다 */
async function drag(el, from, to, { release = true } = {}) {
  el.on.pointerdown(ev({ clientY: from }))
  windowOn.pointermove?.(ev({ clientY: to }))
  await nextTick()
  if (release) { windowOn.pointerup?.(ev({ clientY: to })); await settle() }
}
const times = () => sent.map((body) => [body.date, body.startTime.slice(0, 5), body.endTime.slice(0, 5)])

test('확대는 기본 64이고 모르는 저장값도 64다. 끝 단계 버튼은 비활성이고 고른 단계는 기기에 남는다', async () => {
  localStorage.setItem(ZOOM_KEY, '77')
  const s = await timeline()
  const minus = () => view.find('button').find((el) => el['data-icon'] === 'minus')
  const plus = () => view.find('button').find((el) => el['data-icon'] === 'plus')
  assert.equal(s.zoom(), 64)
  s.click('plus'); await nextTick()
  assert.deepEqual([s.zoom(), localStorage.getItem(ZOOM_KEY), plus()['aria-disabled']], [96, '96', 'true'])
  s.click('plus'); await nextTick()
  assert.equal(s.zoom(), 96)
  s.click('minus'); await nextTick(); s.click('minus'); await nextTick()
  assert.deepEqual([s.zoom(), minus()['aria-disabled'], plus()['aria-disabled']], [48, 'true', undefined])
})

test('버튼 확대는 상자 가운데의 시각을, Ctrl+휠은 포인터의 시각을 같은 자리에 남기고 휠은 200ms에 한 단계다', async () => {
  const s = await timeline()
  s.scroller.clientHeight = 480; s.scroller.scrollTop = 400
  s.click('plus'); await settle()
  assert.equal(s.scroller.scrollTop, (400 + 240) * 1.5 - 240)
  s.click('minus'); await settle()
  assert.equal(s.scroller.scrollTop, 400)

  const plain = ev({ deltaY: -100, timeStamp: 1000 })
  s.scroller.on.wheel(plain); await settle()
  assert.deepEqual([s.zoom(), plain.prevented], [64, false])
  const wheel = ev({ ctrlKey: true, deltaY: 100, clientY: 100, timeStamp: 1000 })
  s.scroller.on.wheel(wheel); await settle()
  assert.deepEqual([s.zoom(), wheel.prevented, s.scroller.scrollTop], [48, true, (400 + 100) * 0.75 - 100])
  s.scroller.on.wheel(ev({ ctrlKey: true, deltaY: -100, timeStamp: 1100 })); await settle()
  assert.equal(s.zoom(), 48)
  s.scroller.on.wheel(ev({ ctrlKey: true, deltaY: -100, timeStamp: 1300 })); await settle()
  assert.equal(s.zoom(), 64)
})

const touch = (...points) => ev({ touches: points.map(([clientX, clientY]) => ({ clientX, clientY })) })

test('두 손가락을 1.25배 벌리면 한 단계 확대하고 0.8배로 모으면 축소한다', async () => {
  const s = await timeline()
  s.scroller.on.touchstart(touch([100, 100], [100, 200]))
  const apart = touch([100, 100], [100, 230])
  s.scroller.on.touchmove(apart); await settle()
  assert.deepEqual([s.zoom(), apart.prevented], [96, true])
  s.scroller.on.touchmove(touch([100, 100], [100, 200])); await settle()
  assert.equal(s.zoom(), 64)
  s.scroller.on.touchend(touch())
})

test('"계획 추가"는 9시나 지금 다음 15분 칸에서 시작하는 일정 창을 열고 저장 뒤 화면을 옮기지 않는다', async () => {
  const { composer, composerContext } = await load('store/appState.js')
  const s = await timeline({ loading: true })
  s.click('계획 추가')
  assert.equal(composer.value, true)
  assert.deepEqual(composerContext.value, { startDate: DAY, startTime: '09:00', endDate: DAY, endTime: '10:00', stay: true })
  view.app.unmount()
  const again = await timeline({ nowMinutes: 23 * 60 + 40 })
  again.click('계획 추가')
  assert.deepEqual(composerContext.value, { startDate: DAY, startTime: '23:45', endDate: NEXT, endTime: '00:45', stay: true })
})

test('계획 줄의 빈 곳만 15분 칸에서 시작하는 창을 연다', async () => {
  const { composer, composerContext } = await load('store/appState.js')
  const press = async (props, over) => {
    view?.app.unmount()
    composer.value = false
    const s = await timeline(props)
    s.body.on.click(ev({ clientY: Y(9, 20), ...over }))
    return composer.value
  }
  assert.equal(await press({}), true)
  assert.deepEqual(composerContext.value, { startDate: DAY, startTime: '09:15', endDate: DAY, endTime: '10:15', stay: true })
  assert.equal(await press({}, { clientX: 300 }), false, '실제 줄')
  assert.equal(await press({ filter: 'plan' }, { clientX: 300 }), true, '계획만 보면 전체 폭')
  assert.equal(await press({ filter: 'actual' }), false)
  assert.equal(await press({ loading: true }), false)
  assert.equal(await press({}, { target: { closest: () => ({}) } }), false, '블록 위')
})

test('Tab 순서는 축소·확대, "계획 추가", 타임라인 상자다', async () => {
  const html = await render(DT, { date: DAY, blocks: [shownBlock()] })
  const at = ['aria-label="타임라인 축소"', 'aria-label="타임라인 확대"', '계획 추가', 'class="tl-scroll"', 'data-key="b:7"'].map((part) => html.indexOf(part))
  assert.deepEqual(at, [...at].sort((a, b) => a - b))
  assert.ok(at[0] >= 0)
})

test('끌어 옮기면 15분에 맞춰 놓을 때 한 번 저장하고, 끌고 난 click은 시트를 열지 않는다', async () => {
  const s = await timeline()
  const block = s.block()
  await drag(block, Y(9, 30), Y(10, 40), { release: false })
  assert.match(text(s.block()), /10:15–11:15/)
  assert.equal(sent.length, 0)
  windowOn.pointerup(ev({ clientY: Y(10, 40) }))
  block.on.click(ev())
  await settle()
  assert.deepEqual(times(), [[DAY, '10:15', '11:15']])
  assert.equal(s.seen.sheet.open, false)
  assert.equal(s.seen.toast.open, true)
})

test('4px 못 움직이면 저장하지 않고 누른 것으로 시트를 연다', async () => {
  const s = await timeline()
  await drag(s.block(), Y(9, 30), Y(9, 30) + 3)
  s.block().on.click(ev()); await nextTick()
  assert.deepEqual([sent.length, s.seen.sheet.open], [0, true])
})

test('Esc와 pointercancel은 저장 없이 원래 자리로 두고, 이어지는 click은 무시한다', async () => {
  const s = await timeline()
  const place = () => s.byClass('tl-item').style['--tl-start']
  const before = place()
  await drag(s.block(), Y(9, 30), Y(12), { release: false })
  assert.notEqual(place(), before)
  const key = ev({ key: 'Escape' })
  windowOn.keydown(key); await nextTick()
  assert.deepEqual([place(), key.prevented], [before, true])
  windowOn.pointermove(ev({ clientY: Y(13) }))
  windowOn.pointerup(ev({ clientY: Y(13) }))
  s.block().on.click(ev())
  await settle()
  assert.deepEqual([sent.length, s.seen.sheet.open, place()], [0, false, before])

  await drag(s.block(), Y(9, 30), Y(12), { release: false })
  windowOn.pointercancel(ev()); await settle()
  assert.deepEqual([sent.length, place()], [0, before])
})

test('손잡이는 그 끝만 움직이고 최소 15분이다', async () => {
  const s = await timeline()
  await drag(s.handle('end'), Y(10), Y(10, 30))
  assert.deepEqual(times(), [[DAY, '09:00', '10:30']])
  sent.length = 0
  await drag(s.handle('start'), Y(9), Y(12))
  assert.deepEqual(times(), [[DAY, '09:45', '10:00']])
})

test('높이 24px 미만과 실제 기록에는 손잡이가 없다', async () => {
  const s = await timeline({ blocks: [shownBlock({ endTime: '09:15:00' })], records: [{ id: 'r', title: '기록', startedAt: DAY + 'T01:00:00Z', endedAt: DAY + 'T03:00:00Z', pauses: [] }] })
  assert.equal(s.handle('start'), undefined)
  s.click('plus'); await nextTick()
  assert.ok(s.handle('start'), '96px이면 15분이 24px이다')
  assert.equal(all(view.root).filter((el) => String(el.class).includes('tl-handle-start')).length, 1)
})

test('불러오는 중에는 끌 수 없다', async () => {
  const s = await timeline({ loading: true })
  assert.equal(s.handle('end'), undefined)
  await drag(s.block(), Y(9, 30), Y(12))
  assert.equal(sent.length, 0)
})

test('보이는 시간에서 잘린 블록은 옮기지 못하고 보이는 끝만 조절한다', async () => {
  const s = await timeline({ fullDay: false, blocks: [shownBlock({ startTime: '07:00:00', endTime: '09:00:00' })] })
  assert.equal(s.handle('start'), undefined)
  const y = (hour) => (hour - 8) * 64
  await drag(s.block(), y(8.5), y(11))
  assert.equal(sent.length, 0)
  await drag(s.handle('end'), y(9), y(10))
  assert.deepEqual(times(), [[DAY, '07:00', '10:00']])
})

test('하루 시작이 4시면 자정 너머로 옮긴 블록은 다음 날짜로 저장하고, 되돌리면 날짜까지 돌아온다', async () => {
  const { dayBoundary } = await load('features/records/dayBoundary.mjs')
  dayBoundary.state.startHour = 4
  try {
    const s = await timeline({ blocks: [shownBlock({ startTime: '22:00:00', endTime: '23:00:00' })] })
    const y = (hour) => (hour - 4) * 64
    await drag(s.block(), y(22), y(25))
    assert.deepEqual(times(), [[NEXT, '01:00', '02:00']])
    assert.match(s.seen.toast.message, /2026-12-19 01:00–02:00/)
    await s.seen.toast.onAction(); await settle()
    assert.deepEqual(times().at(-1), [DAY, '22:00', '23:00'])
    assert.match(s.seen.toast.message, /2026-12-18 22:00–23:00/)
  } finally { dayBoundary.state.startHour = 0 }
})

test('상자 아래 32px에 닿으면 스크롤하고 블록도 따라간다', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  const s = await timeline()
  s.scroller.getBoundingClientRect = () => ({ top: 0, bottom: 700, left: 0, width: 400, height: 700 })
  await drag(s.block(), Y(9, 30), 690, { release: false })
  t.mock.timers.tick(160)
  await nextTick()
  assert.ok(s.scroller.scrollTop > 0)
  windowOn.pointerup(ev({ clientY: 690 })); await settle()
  assert.equal(sent.length, 1)
  assert.ok(sent[0].startTime > '10:15', sent[0].startTime)
})

/** 보이는 높이 700px에 11시 계획 하나. y에서 길게 누르거나(touch) 집고, 이어서 moves로 움직인 뒤 1.6초 기다렸다 놓는다 */
async function edge(t, { scrollTop, y, moves = [], by }) {
  const s = await timeline({ blocks: [shownBlock({ startTime: '11:00:00', endTime: '12:00:00' })] })
  s.scroller.getBoundingClientRect = () => ({ top: 0, bottom: 700, left: 0, width: 400, height: 700 })
  s.scroller.scrollTop = scrollTop
  sent.length = 0
  const last = moves.at(-1) ?? y
  if (by === 'touch') {
    s.block().on.touchstart(touch([10, y]))
    t.mock.timers.tick(400)
    for (const at of moves) s.scroller.on.touchmove(touch([10, at]))
  } else {
    s.block().on.pointerdown(ev({ clientY: y }))
    for (const at of moves) windowOn.pointermove(ev({ clientY: at }))
  }
  t.mock.timers.tick(1600)
  const scrolled = s.scroller.scrollTop - scrollTop
  if (by === 'touch') s.scroller.on.touchend(ev({ touches: [] }))
  else windowOn.pointerup(ev({ clientY: last }))
  await settle()
  const saved = times()
  view.app.unmount(); view = null
  return { scrolled, saved }
}
// 계획이 상자의 위·아래 끝에 걸치는 스크롤 자리
const AT_TOP = { scrollTop: 690, y: 20 }, AT_BOTTOM = { scrollTop: 60, y: 684 }

test('가장자리에서 집어도 그쪽으로 움직이지 않으면 스크롤하지 않고 제자리에 둔다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const still = { scrolled: 0, saved: [] }
  assert.deepEqual(await edge(t, { ...AT_BOTTOM, by: 'touch' }), still, '아래 끝을 길게 누르고 그대로 뗌')
  assert.deepEqual(await edge(t, { ...AT_TOP, by: 'touch' }), still, '위 끝을 길게 누르고 그대로 뗌')
  assert.deepEqual(await edge(t, { ...AT_BOTTOM, moves: [690], by: 'touch' }), still, '누르는 동안의 손가락 흔들림')
  assert.deepEqual(await edge(t, { ...AT_TOP, moves: [14], by: 'touch' }), still, '누르는 동안의 손가락 흔들림')
  assert.deepEqual(await edge(t, { ...AT_TOP, moves: [26], by: 'mouse' }), still, '위 끝에서 안쪽으로 6px')
  assert.deepEqual(await edge(t, { ...AT_BOTTOM, moves: [678], by: 'mouse' }), still, '아래 끝에서 안쪽으로 6px')
})

test('가장자리에서 집어 그쪽으로 끌면 스크롤하고 블록도 따라간다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  for (const by of ['touch', 'mouse']) {
    const up = await edge(t, { ...AT_TOP, moves: [8], by }), down = await edge(t, { ...AT_BOTTOM, moves: [696], by })
    assert.ok(up.scrolled < 0 && up.saved[0][1] < '11:00', by + ' 위로')
    assert.ok(down.scrolled > 0 && down.saved[0][1] > '11:00', by + ' 아래로')
  }
})

test('끄는 중에 다른 포인터가 움직이거나 놓여도 집은 포인터만 따른다', async () => {
  const s = await timeline()
  const mine = (over) => ev({ pointerId: 1, ...over }), other = (over) => ev({ pointerId: 2, pointerType: 'touch', ...over })
  s.block().on.pointerdown(mine({ clientY: Y(9, 30) }))
  windowOn.pointermove(mine({ clientY: Y(10, 30) }))
  windowOn.pointermove(other({ clientY: Y(13) }))
  windowOn.pointermove(other({ clientY: Y(13), buttons: 0 }))
  windowOn.pointerup(other({ clientY: Y(13) }))
  windowOn.pointercancel(other())
  await settle()
  assert.equal(sent.length, 0)
  windowOn.pointerup(mine({ clientY: Y(10, 30) })); await settle()
  assert.deepEqual(times(), [[DAY, '10:00', '11:00']])
})

test('펜을 떼는 신호를 못 받았어도 다시 댄 펜은 새로 집는다', async () => {
  const s = await timeline()
  const pen = (pointerId, over) => ev({ pointerId, pointerType: 'pen', ...over })
  s.block().on.pointerdown(pen(5, { clientY: Y(9, 30) }))
  windowOn.pointermove(pen(5, { clientY: Y(12) }))
  s.block().on.pointerdown(pen(6, { clientY: Y(9, 30) }))
  windowOn.pointermove(pen(6, { clientY: Y(10, 30) }))
  windowOn.pointerup(pen(6, { clientY: Y(10, 30) })); await settle()
  assert.deepEqual(times(), [[DAY, '10:00', '11:00']])
})

test('끄는 중에 그 계획이 목록에서 사라지면 자동 스크롤을 멈춘다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const s = await timeline()
  s.scroller.getBoundingClientRect = () => ({ top: 0, bottom: 700, left: 0, width: 400, height: 700 })
  s.block().on.touchstart(touch([10, Y(9, 30)]))
  t.mock.timers.tick(400)
  s.scroller.on.touchmove(touch([10, 690]))
  t.mock.timers.tick(160)
  assert.ok(s.scroller.scrollTop > 0)
  view.app._instance.props.blocks = []; await nextTick()
  const stopped = s.scroller.scrollTop
  t.mock.timers.tick(1600)
  assert.equal(s.scroller.scrollTop, stopped)
  const next = touch([10, 300])
  s.scroller.on.touchmove(next)
  assert.equal(next.prevented, false, '다음 손가락은 스크롤할 수 있다')
  assert.equal(sent.length, 0)
})

test('터치는 400ms 전에 8px 넘게 움직이면 스크롤이고, 길게 눌러 집은 뒤에는 옮긴다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const s = await timeline()
  const start = (y) => { s.block().on.touchstart(touch([10, y])); s.scroller.on.touchstart(touch([10, y])) }
  start(Y(9, 30))
  const scroll = touch([10, Y(9, 30) - 20])
  s.scroller.on.touchmove(scroll)
  t.mock.timers.tick(500)
  s.scroller.on.touchmove(touch([10, Y(12)]))
  s.scroller.on.touchend(touch())
  await settle()
  assert.deepEqual([sent.length, scroll.prevented], [0, false])

  start(Y(9, 30))
  s.block().on.touchstart(touch([10, Y(9, 30)]))
  t.mock.timers.tick(400)
  const move = touch([10, Y(10, 30)])
  s.scroller.on.touchmove(move)
  const end = ev({ touches: [], changedTouches: [{ clientX: 10, clientY: Y(10, 30) }] })
  s.scroller.on.touchend(end)
  await settle()
  assert.deepEqual([move.prevented, end.prevented], [true, true])
  assert.deepEqual(times(), [[DAY, '10:00', '11:00']])
})

test('터치 취소와 두 번째 손가락은 저장 없이 집기를 버린다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const s = await timeline()
  const grab = () => { s.block().on.touchstart(touch([10, Y(9, 30)])); t.mock.timers.tick(400); s.scroller.on.touchmove(touch([10, Y(11)])) }
  grab()
  s.scroller.on.touchcancel(touch())
  grab()
  s.scroller.on.touchstart(touch([10, Y(11)], [100, Y(11)]))
  s.scroller.on.touchend(touch())
  await settle()
  assert.equal(sent.length, 0)
})

test('놓기 신호 없이 끝난 집기는 남지 않아 다음 끌기를 막지 않는다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const s = await timeline()
  // 마우스: 버튼을 뗀 채 움직이면(메뉴가 놓기를 가로챈 경우) 집기를 버린다
  s.block().on.pointerdown(ev({ clientY: Y(9, 30) }))
  windowOn.pointermove(ev({ clientY: Y(11), buttons: 0 }))
  assert.equal(windowOn.pointermove, undefined)
  // 터치: touchend가 오지 않았어도 새로 누르면 새로 집는다
  s.block().on.touchstart(touch([10, Y(9, 30)]))
  t.mock.timers.tick(400)
  s.block().on.touchstart(touch([10, Y(9, 30)]))
  t.mock.timers.tick(400)
  s.scroller.on.touchmove(touch([10, Y(10, 30)]))
  s.scroller.on.touchend(ev({ touches: [] }))
  await settle()
  assert.deepEqual(times(), [[DAY, '10:00', '11:00']])
})

test('끄는 중에 불러오는 중이 되면 저장하지 않고, 놓을 때의 누름도 시트나 창을 열지 않는다', async (t) => {
  const { composer } = await load('store/appState.js')
  const s = await timeline()
  const block = s.block()
  await drag(block, Y(9, 30), Y(12), { release: false })
  view.app._instance.props.loading = true; await nextTick()
  await new Promise((resolve) => setTimeout(resolve, 5))
  windowOn.pointerup?.(ev({ clientY: Y(12) }))
  block.on.click(ev())
  s.body.on.click(ev({ clientY: Y(12) }))
  await settle()
  assert.deepEqual([sent.length, s.seen.sheet.open, composer.value], [0, false, false])

  view.app._instance.props.loading = false; await nextTick()
  t.mock.timers.enable({ apis: ['setTimeout'] })
  s.block().on.touchstart(touch([10, Y(9, 30)]))
  t.mock.timers.tick(400)
  view.app._instance.props.loading = true; await nextTick()
  const end = ev({ touches: [] })
  s.scroller.on.touchend(end)
  assert.deepEqual([end.prevented, sent.length], [true, 0])
})

test('자정 너머로 옮긴 일정은 되돌리는 동안에도 저장 중으로 보이고 새 키의 블록에 포커스가 간다', async () => {
  const { dayBoundary } = await load('features/records/dayBoundary.mjs')
  const { eventStore } = await load('store/appState.js')
  const row = { id: 5, version: 1, title: '점검', startDate: DAY, startTime: '22:00', endDate: DAY, endTime: '23:00' }
  let hold = null
  globalThis.fetch = async (url, options = {}) => {
    const body = options.body ? JSON.parse(options.body) : null
    if (options.method === 'PUT') { sent.push(body); await hold; Object.assign(row, body, { version: row.version + 1 }) }
    const data = options.method === 'PUT' ? { ...row } : String(url).startsWith('/api/schedules') ? { items: [{ ...row }], total: 1 } : []
    return new Response(JSON.stringify({ success: true, data }), { headers: { 'Content-Type': 'application/json' } })
  }
  const shown = () => [{ ...row, sourceId: 5, occurrenceKey: '5:' + row.startDate, date: row.startDate + ' ' + row.startTime }]
  dayBoundary.state.startHour = 4
  // 브라우저처럼 포커스를 쥔 블록이 새 키로 바뀌면 포커스가 body로 풀리게 한다
  document.body = {}
  try {
    await eventStore.reload()
    const s = await timeline({ blocks: [], events: shown() })
    const y = (hour) => (hour - 4) * 64
    // 부모처럼 목록이 바뀌면 새 회차 키의 행을 내려준다
    const stop = watch(eventStore.list, () => { view.app._instance.props.events = shown() }, { deep: true, flush: 'sync' })
    await drag(s.block(), y(22), y(25))
    assert.ok(document.activeElement === s.block(), '옮긴 블록에 포커스')
    assert.deepEqual(sent.map((b) => [b.startDate, b.startTime, b.endDate, b.endTime]), [[NEXT, '01:00', NEXT, '02:00']])
    let release; hold = new Promise((resolve) => { release = resolve })
    const undone = s.seen.toast.onAction(); await nextTick()
    assert.match(text(s.block()), /저장 중/)
    assert.match(text(s.block()), /점검/)
    release(); await undone; await settle()
    stop()
    assert.ok(document.activeElement === s.block(), '되돌린 블록에 포커스')
    assert.deepEqual([sent.at(-1).startDate, sent.at(-1).startTime], [DAY, '22:00'])
  } finally { dayBoundary.state.startHour = 0 }
})

test('시트를 연 동안에는 타임라인 토스트를 숨겨 시트의 버튼을 가리지 않고, 닫으면 다시 보인다', async () => {
  const s = await timeline()
  await drag(s.block(), Y(9, 30), Y(11))
  assert.equal(s.seen.toast.open, true)
  s.block().on.click(ev()); await nextTick()
  await new Promise((resolve) => setTimeout(resolve, 5))
  s.block().on.click(ev()); await nextTick()
  assert.deepEqual([s.seen.sheet.open, s.seen.toast.open], [true, false])
  s.seen.sheet.onClose(); await nextTick()
  assert.equal(s.seen.toast.open, true)
})
