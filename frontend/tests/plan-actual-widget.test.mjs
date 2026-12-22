// 오늘 화면의 '계획 대비 실제' 위젯: 하루 합계 규칙, 사실대로 적는 상태, 저장된 배치에는 꺼서 더하는 규칙을 검사한다.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { effectScope, nextTick, ref } from 'vue'
import { startSsr, stopSsr, load, mount, render } from './helpers/ssr.mjs'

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
  assert.equal(words(await show({ ...plan, actualState: 'error' })), '계획 1시간 실제 확인하지 못했어요 실제 기록을 불러오지 못했어요 다시 시도')
  assert.equal(words(await show({ records: [record('09:00', '10:00')], planState: 'error' })), '계획 확인하지 못했어요 실제 1시간 계획을 불러오지 못했어요 다시 시도')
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
test('위젯: 못 읽은 이유는 한 번만 알린다. 실제 기록과 계정 정보는 화면의 다른 알림이 이미 알린다', async () => {
  const live = (html) => words(html.match(/<p[^>]*role="status"[^>]*>.*?<\/p>/s)[0])
  assert.equal(live(await show({ planState: 'error' })), '계획을 불러오지 못했어요')
  assert.equal(live(await show({ actualState: 'error' })), '')
  assert.equal(live(await show({})), '')
  const { dayBoundary } = await load('features/records/dayBoundary.mjs')
  dayBoundary.state.status = 'error'
  try {
    const failed = { planState: 'error', actualState: 'error' }, reason = '하루 시작 시각을 불러오지 못해 합계를 내지 않았어요'
    assert.equal(words(await show(failed)), `계획 확인하지 못했어요 실제 확인하지 못했어요 ${reason} 다시 시도`)
    assert.equal(live(await show(failed)), reason)
    const shared = await show({ ...failed, dayNoticeShown: true })
    assert.equal(live(shared), ''); assert.ok(words(shared).includes(reason))
  } finally { dayBoundary.state.status = 'idle' }
})
test('오늘 화면: 위젯은 시간표와 같은 자료를 받고 신호색·상태색을 쓰지 않는다', () => {
  assert.match(read('views/home/HomeView.vue'), /<PlanActualSummary :date="date" :blocks="dayBlocks" :events="dayEvents" :records="dayRecords"/)
  assert.doesNotMatch(read(SUMMARY), /signal|danger|success|#[0-9a-fA-F]{3,8}\b/)
})

// ── 가짜 응답으로 보는 불러오기 상태 ──
const BLOCKS = '/api/planner/items', EVENTS = '/api/schedules', RECORDS = '/api/planner/recordings', PROFILE = '/api/user/profile'
const settle = async () => { for (let i = 0; i < 10; i++) await new Promise((resolve) => setTimeout(resolve, 1)) }
/** 로그인한 상태로 run을 부른다. answers[경로]는 그 경로의 data이거나 data를 주는 함수(던지면 500)다. */
async function signedIn(answers, run) {
  const original = globalThis.fetch
  globalThis.fetch = async (url) => {
    const at = new URL(String(url), 'http://x'), answer = answers[at.pathname]
    const reply = (status, data) => new Response(JSON.stringify({ success: status < 400, data, message: '실패' }), { status, headers: { 'Content-Type': 'application/json' } })
    try { return reply(200, typeof answer === 'function' ? await answer(at) : answer ?? []) } catch { return reply(500, null) }
  }
  const { session } = await load('features/auth/session.js')
  try { session.accessToken = 't'; session.userId = 'u' + Math.random(); await settle(); return await run(session) }
  finally { session.userId = ''; session.accessToken = ''; await settle(); globalThis.fetch = original }
}
const fail = () => { throw new Error('500') }
const row = (date, title) => ({ id: title, type: 'EVENT', title, date, startTime: '09:00:00', endTime: '10:00:00', status: 'TODO', version: 0 })

test('계획 블록: 못 읽으면 error, 다시 읽으면 ready이고, 날짜를 바꾼 뒤 늦게 온 앞 날짜의 응답은 버린다', async () => {
  const { useDayData } = await load('features/planner/dayData.js')
  const answers = { [BLOCKS]: fail }
  await signedIn(answers, async () => {
    const scope = effectScope(), date = ref(DAY)
    const day = scope.run(() => useDayData(date))
    try {
      assert.equal(day.blocksStatus.value, 'loading')
      await settle(); assert.equal(day.blocksStatus.value, 'error')
      const held = {}
      answers[BLOCKS] = (at) => new Promise((resolve, reject) => { held[at.searchParams.get('date')] = { resolve, reject } })
      const again = day.reloadBlocks(); await settle()
      assert.equal(day.blocksStatus.value, 'loading')
      date.value = NEXT; await nextTick(); await settle()
      held[DAY].reject(new Error('늦은 실패')); await again; await settle()
      assert.equal(day.blocksStatus.value, 'loading', '앞 날짜의 늦은 실패가 지금 날짜의 상태가 되지 않는다')
      held[NEXT].resolve([row(NEXT, '다음 날')]); await settle()
      assert.equal(day.blocksStatus.value, 'ready'); assert.deepEqual(day.blocks.value.map((b) => b.title), ['다음 날'])
      const late = day.reloadBlocks(); await settle(); const first = held[NEXT]
      const newest = day.reloadBlocks(); await settle()
      held[NEXT].resolve([row(NEXT, '새 응답')]); await newest
      first.resolve([row(NEXT, '늦은 응답')]); await late
      assert.deepEqual(day.blocks.value.map((b) => b.title), ['새 응답'])
    } finally { scope.stop() }
  })
})

const PROFILE_OK = { nickname: 'n', timeZone: 'Asia/Seoul', extra: { dayStartHour: 0 } }
const CURRENT = { active: null, serverTime: new Date().toISOString() }
/** 오늘 화면을 그린 뒤 지금 상태를 돌려준다. SSR에는 마운트가 없어 실제 기록은 직접 읽는다. */
async function home(answers, run) {
  const all = { [PROFILE]: PROFILE_OK, [RECORDS + '/current']: CURRENT, ...answers }
  return signedIn(all, async () => {
    const { vm } = await mount('views/home/HomeView.vue', {}, '/?date=' + DAY)
    await vm.refreshRecords(); await settle()
    return run(vm, all)
  })
}
const states = (vm) => [vm.planState, vm.actualState]
test('오늘 화면: 계획·실제 기록·계정 정보 가운데 못 읽은 것만 error이고, 다시 시도는 그것을 다시 읽는다', async () => {
  await home({}, (vm) => { assert.deepEqual(states(vm), ['ready', 'ready']); assert.equal(vm.timelineUnknown, false) })
  for (const [path, value, expected] of [[BLOCKS, [], ['error', 'ready']], [EVENTS, [], ['error', 'ready']], [RECORDS, [], ['ready', 'error']], [PROFILE, PROFILE_OK, ['error', 'error']]]) {
    await home({ [path]: fail }, async (vm, all) => {
      assert.deepEqual(states(vm), expected, path)
      // 못 읽은 것이 있으면 시간표도 없다고 말하지 않는다
      assert.equal(vm.timelineUnknown, true, path)
      if (path === BLOCKS) { vm.filter = 'actual'; assert.equal(vm.timelineUnknown, false, '실제만 보면 계획을 못 읽은 것과 상관없다') }
      all[path] = value
      await vm.retryDay(); await settle()
      assert.deepEqual(states(vm), ['ready', 'ready'], path)
    })
  }
})
test('오늘 화면: 응답을 기다리는 동안은 loading이다', async () => {
  for (const [path, value, expected] of [[BLOCKS, [], ['loading', 'ready']], [EVENTS, [], ['loading', 'ready']], [PROFILE, PROFILE_OK, ['loading', 'loading']]]) {
    let open
    await home({ [path]: () => new Promise((resolve) => { open = () => resolve(value) }) }, async (vm) => {
      assert.deepEqual(states(vm), expected, path)
      open(); await settle()
      assert.deepEqual(states(vm), ['ready', 'ready'], path)
    })
  }
  await signedIn({ [PROFILE]: PROFILE_OK }, async (session) => {
    const { vm } = await mount('views/home/HomeView.vue', {}, '/?date=' + DAY); await settle()
    assert.equal(vm.actualState, 'loading')
    session.userId = ''; await settle()
    assert.deepEqual(states(vm), ['ready', 'login'])
  })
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
