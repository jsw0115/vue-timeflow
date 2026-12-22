// 오늘 화면의 '계획 대비 실제' 위젯: 하루 합계 규칙, 사실대로 적는 상태, 저장된 배치에는 꺼서 더하는 규칙을 검사한다.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startSsr, stopSsr, load, render } from './helpers/ssr.mjs'

const read = (path) => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
before(startSsr)
after(stopSsr)

const DAY = '2026-12-18', NEXT = '2026-12-19'
const iso = (date, time) => new Date(`${date}T${time}:00`).toISOString()
const event = (from, to, more = {}) => ({ occurrenceKey: from + to, title: '회의', startDate: DAY, endDate: DAY, startTime: from, endTime: to, ...more })
const block = (from, to) => ({ id: from, title: '블록', startTime: from, endTime: to })
const record = (from, to, more = {}) => ({ id: from + to, title: '작업', state: 'COMPLETED', startedAt: iso(DAY, from), endedAt: iso(DAY, to), pauses: [], ...more })
const totals = async (props) => (await load('features/planner/dayData.js')).dayTotals({ date: DAY, events: [], blocks: [], records: [], ...props })
const startAt = async (hour) => { (await load('features/records/dayBoundary.mjs')).dayBoundary.state.startHour = hour }

test('합계: 일정과 계획 블록, 실제 기록에서 겹치는 시간은 한 번만 센다', async () => {
  assert.deepEqual(await totals({}), { plan: 0, actual: 0 })
  assert.deepEqual(await totals({ events: [event('09:00', '11:00'), event('09:30', '10:00')], blocks: [block('10:30', '12:00'), block('13:00', '13:30')], records: [record('09:00', '10:00'), record('09:30', '10:20')] }), { plan: 210, actual: 80 })
})
test('합계: 일시정지는 빼고, 자정을 넘는 기록과 일정은 그 날짜 몫만 센다', async () => {
  const paused = record('09:00', '10:00', { pauses: [{ from: iso(DAY, '09:30'), to: iso(DAY, '09:40') }, { from: iso(DAY, '09:10'), to: iso(DAY, '09:15') }] })
  assert.equal((await totals({ records: [paused] })).actual, 45)
  const night = { ...record('23:00', '23:30'), endedAt: iso(NEXT, '01:00'), pauses: [{ from: iso(NEXT, '00:10'), to: iso(NEXT, '00:30') }] }
  const late = event('23:30', '00:45', { endDate: NEXT })
  assert.deepEqual(await totals({ events: [late], records: [night] }), { plan: 30, actual: 60 })
  assert.deepEqual(await totals({ date: NEXT, events: [late], records: [night] }), { plan: 45, actual: 40 })
})
test('합계: 하루 시작 시각이 4시면 다음 날 새벽 3시까지가 그 하루다', async () => {
  await startAt(4)
  try {
    const night = { ...record('23:00', '23:30'), endedAt: iso(NEXT, '05:00') }
    assert.equal((await totals({ records: [night] })).actual, 300)
    assert.equal((await totals({ date: NEXT, records: [night] })).actual, 60)
    assert.equal((await totals({ events: [event('02:00', '06:00')] })).plan, 120)
  } finally { await startAt(0) }
})
test('합계: 로그아웃 시연 일정은 세지 않는다', async () => {
  assert.equal((await totals({ events: [event('11:00', '12:00', { origin: 'demo' }), event('14:00', '14:30')] })).plan, 30)
})

const SUMMARY = 'features/planner/PlanActualSummary.vue'
const show = (props) => render(SUMMARY, { date: DAY, ...props })
const words = (html) => html.replace(/<!--.*?-->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
test('위젯: 계획·실제·차이를 글자로 적고 막대는 무늬가 다르며 화면 낭독기에서는 숨긴다', async () => {
  const less = await show({ events: [event('09:00', '11:00')], records: [record('09:00', '10:20')] })
  assert.equal(words(less), '계획 2시간 실제 1시간 20분 계획보다 40분 적어요')
  const bar = (key) => less.match(new RegExp(`<i class="[^"]*tl-key-${key}[^>]*>`))[0]
  assert.match(bar('plan'), /--pa-length:100%/); assert.match(bar('actual'), /--pa-length:66\.6/)
  for (const key of ['plan', 'actual']) assert.match(bar(key), /aria-hidden="true"/)
  assert.match(words(await show({ events: [event('09:00', '10:00')], records: [record('09:00', '10:30')] })), /계획보다 30분 많아요$/)
  assert.match(words(await show({ events: [event('09:00', '10:00')], records: [record('10:00', '11:00')] })), /계획한 시간과 같아요$/)
})
test('위젯: 계획이나 기록이 없으면 0%·차이 대신 없다고 말한다', async () => {
  const noPlan = words(await show({ records: [record('09:00', '10:00')] }))
  assert.equal(noPlan, '계획 없음 실제 1시간 계획한 시간이 없어서 비교하지 않았어요')
  const noRecord = words(await show({ events: [event('09:00', '10:00')] }))
  assert.equal(noRecord, '계획 1시간 실제 없음 이 날짜에 실제 기록이 없어요')
  const none = await show({})
  assert.equal(words(none), '계획 없음 실제 없음 이 날짜에 계획한 일과 실제 기록이 없어요')
  assert.doesNotMatch(none, /tl-key/)
  for (const text of [noPlan, noRecord, words(none)]) assert.doesNotMatch(text, /%|적어요/)
})
test('위젯: 불러오는 중이거나 실패한 쪽은 없다고도, 차이가 있다고도 말하지 않는다', async () => {
  const plan = { events: [event('09:00', '10:00')] }
  assert.equal(words(await show({ ...plan, actualState: 'loading' })), '계획 1시간 실제 불러오는 중')
  assert.equal(words(await show({ ...plan, actualState: 'error' })), '계획 1시간 실제 확인하지 못했어요 실제 기록을 불러오지 못했어요')
  assert.equal(words(await show({ records: [record('09:00', '10:00')], planState: 'error' })), '계획 확인하지 못했어요 실제 1시간 계획을 불러오지 못했어요. 화면을 새로 고쳐 주세요')
})
test('위젯: 로그아웃이면 실제를 0으로 적지 않고, 예시 일정은 더하지 않았다고 알린다', async () => {
  const text = words(await show({ events: [event('11:00', '12:00', { origin: 'demo' })], actualState: 'login' }))
  assert.equal(text, '계획 없음 실제 로그인 필요 실제 기록은 로그인하면 남길 수 있어요 예시 일정은 더하지 않았어요')
})
test('위젯: 기록 중인 시간은 시간표처럼 끝낸 뒤에 더한다고 알리고, 그 기록과 겹치지 않는 날짜에는 적지 않는다', async () => {
  const recording = { startedAt: iso(DAY, '09:00') }
  assert.match(words(await show({ recording })), /기록 중인 시간은 끝낸 뒤에 더해요$/)
  assert.doesNotMatch(words(await show({ date: '2026-12-17', recording })), /기록 중/)
})
test('오늘 화면: 위젯은 시간표와 같은 자료를 받고, 계획을 못 읽은 것과 없는 것을 가른다', () => {
  const v = read('views/home/HomeView.vue')
  assert.match(v, /<PlanActualSummary :date="date" :blocks="dayBlocks" :events="dayEvents" :records="dayRecords"/)
  assert.match(v, /dayBlocksStatus\.value === 'error'/); assert.match(v, /eventStore\.state\.error/)
  assert.doesNotMatch(read(SUMMARY), /signal|danger|success|#[0-9a-fA-F]{3,8}\b/)
})

const KEY = 'timeflow.dashboard.v3'
const OLD = ['events', 'career', 'routine', 'tasksProgress', 'routineRate', 'eventsCount', 'streak'].map((id, i) => ({ id, size: 'sm', visible: i < 5 }))
const saved = (list) => list.find((w) => w.id === 'planActual')
test('배치: 고른 적이 없으면 켜고, 이 브라우저에 저장한 배치에는 끈 채 더한다. 읽기만으로 다시 쓰지 않는다', async () => {
  localStorage.clear()
  const fresh = await load('store/dashboard.js?fresh=' + Date.now())
  assert.equal(saved(fresh.dashboardState.layout).visible, true)
  assert.equal(fresh.isTemplateDefault(), true)
  assert.equal(localStorage.getItem(KEY), null)
  localStorage.setItem(KEY, JSON.stringify(OLD))
  const m = await load('store/dashboard.js?saved=' + Date.now())
  assert.deepEqual(m.dashboardState.layout.slice(0, OLD.length), OLD)
  assert.equal(saved(m.dashboardState.layout).visible, false)
  assert.equal(localStorage.getItem(KEY), JSON.stringify(OLD))
  // 예전 시연 위젯을 켜 둔 배치라도 새 위젯이 켜지지 않는다
  localStorage.setItem(KEY, JSON.stringify([...OLD, { id: 'planVsActual', size: 'md', visible: true }]))
  assert.equal(saved((await load('store/dashboard.js?legacy=' + Date.now())).dashboardState.layout).visible, false)
  localStorage.clear()
})
