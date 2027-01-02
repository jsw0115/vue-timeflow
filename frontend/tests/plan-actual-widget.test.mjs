// 오늘 화면의 '계획 대비 실제' 위젯: 하루 합계 규칙, 사실대로 적는 상태, 저장된 배치에는 꺼서 더하는 규칙을 검사한다.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { effectScope, nextTick, reactive, ref } from 'vue'
import { startSsr, stopSsr, load, mount, render, drawn } from './helpers/ssr.mjs'

const read = (path) => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
before(startSsr)
after(stopSsr)

const DAY = '2026-12-18', NEXT = '2026-12-19'
const iso = (date, time) => new Date(`${date}T${time}:00`).toISOString()
const event = (from, to, more = {}) => ({ occurrenceKey: from + to, title: '회의', startDate: DAY, endDate: DAY, startTime: from, endTime: to, ...more })
const block = (from, to) => ({ id: from, title: '블록', date: DAY, startTime: from, endTime: to })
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

test('계획 블록: 다시 읽기는 성패를 돌려주고 실패하면 앞 값을 남기며, 저장 응답 행은 바로 반영한다', async () => {
  const { useDayData } = await load('features/planner/dayData.js')
  const answers = { [BLOCKS]: [row(DAY, '초안')] }
  await signedIn(answers, async () => {
    const scope = effectScope(), day = scope.run(() => useDayData(ref(DAY)))
    try {
      await settle()
      assert.equal(await day.reloadBlocks(), true)
      answers[BLOCKS] = fail
      assert.equal(await day.reloadBlocks(), false)
      assert.equal(day.blocksStatus.value, 'error')
      assert.deepEqual(day.blocks.value.map((b) => b.title), ['초안'])
      day.applyBlock({ ...row(DAY, '초안'), startTime: '11:00:00', endTime: '12:00:00', version: 1 })
      assert.deepEqual([day.blocks.value[0].startTime, day.blocks.value[0].item.version], ['11:00', 1])
      const held = []
      answers[BLOCKS] = () => new Promise((resolve, reject) => held.push({ resolve, reject }))
      const old = day.reloadBlocks(); await settle()
      const newest = day.reloadBlocks(); await settle()
      held[0].reject(new Error('늦은 실패')); held[1].resolve([row(DAY, '새 값')])
      assert.deepEqual(await Promise.all([old, newest]), [true, true])
      // 밀린 호출은 가장 새 읽기가 끝난 뒤에 그 결과를 돌려준다
      held.length = 0
      let done = false
      const first = day.reloadBlocks(); first.then(() => { done = true }); await settle()
      const second = day.reloadBlocks(); await settle()
      held[0].resolve([row(DAY, '옛 값')]); await settle()
      assert.equal(done, false)
      held[1].resolve([row(DAY, '새 값')])
      assert.deepEqual(await Promise.all([first, second]), [true, true])
    } finally { scope.stop() }
  })
})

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
      held[DAY].reject(new Error('늦은 실패')); await settle()
      assert.equal(day.blocksStatus.value, 'loading', '앞 날짜의 늦은 실패가 지금 날짜의 상태가 되지 않는다')
      held[NEXT].resolve([row(NEXT, '다음 날')]); await settle()
      assert.equal(await again, true, '밀려난 호출은 새 읽기의 결과를 받는다')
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

test('계획 블록: 끝낸 블록도 계획이고, 하루 시작이 4시면 다음 날 새벽 블록이 이 날에 들어온다(IMP-052 (1)(2))', async () => {
  const { useDayData, dayTotals } = await load('features/planner/dayData.js')
  const asked = []
  const at = (date, title, startTime, endTime, status = 'TODO') => ({ ...row(date, title), startTime, endTime, status })
  const rows = {
    [DAY]: [at(DAY, '전날 새벽', '01:00', '02:00'), at(DAY, '경계', '03:00', '05:00'), at(DAY, '끝낸 일', '09:00', '10:00', 'DONE'), at(DAY, '취소', '11:00', '12:00', 'CANCELLED')],
    [NEXT]: [at(NEXT, '다음 날 새벽', '01:30', '02:30'), at(NEXT, '다음 날 아침', '09:00', '10:00')],
  }
  const answers = { [BLOCKS]: (url) => { const date = url.searchParams.get('date'); asked.push(date); return rows[date] ?? [] } }
  const read = async (hour) => signedIn({ ...answers, [PROFILE]: { ...PROFILE_OK, extra: { dayStartHour: hour } } }, async () => {
    const scope = effectScope()
    const day = scope.run(() => useDayData(ref(DAY)))
    try {
      await settle()
      const blocks = day.blocks.value
      return { titles: blocks.map((b) => b.title), plan: dayTotals({ date: DAY, events: [], blocks, records: [] }).plan, html: await render('features/planner/DayTimeline.vue', { date: DAY, blocks, fullDay: true }) }
    } finally { scope.stop() }
  })
  const midnight = await read(0)
  assert.deepEqual(midnight.titles, ['전날 새벽', '경계', '끝낸 일'])
  assert.deepEqual([...new Set(asked.splice(0))], [DAY], '0시 시작이면 그 날짜만 읽는다')
  const four = await read(4)
  assert.deepEqual(four.titles, ['경계', '끝낸 일', '다음 날 새벽'])
  assert.deepEqual([...new Set(asked)].sort(), [DAY, NEXT])
  assert.equal(four.plan, 180, '경계를 넘는 블록은 4시 뒤 몫만 센다')
  assert.match(four.html, /계획 블록: 01:30–02:30 다음 날 새벽/)
})

test('홈 편집: 위젯을 옮기거나 숨겨도 포커스가 본문으로 빠지지 않는다(IMP-052 (4))', async () => {
  localStorage.clear()
  const { dashboardState, resetLayout } = await load('store/dashboard.js')
  resetLayout()
  dashboardState.editing = true
  const focused = []
  try {
    const { vm, html } = await mount('views/home/HomeView.vue')
    // 포커스를 옮길 자리가 실제로 그려진다. 편집 막대의 첫째·둘째 단추가 앞으로·뒤로다
    assert.match(html, /<article[^>]*data-widget="events"[\s\S]*?class="widget-editbar"[^>]*>(?:(?!<button)[\s\S])*<button[^>]*aria-label="오늘의 흐름 앞으로 이동"(?:(?!<button)[\s\S])*<button[^>]*aria-label="오늘의 흐름 뒤로 이동"/)
    assert.match(html, /data-edit="manage"/)
    globalThis.document = {
      querySelector: (selector) => ({ focus: () => focused.push(selector) }),
      querySelectorAll: (selector) => ['prev', 'next'].map((name) => ({ focus: () => focused.push(`${selector} ${name}`) })),
    }
    const shown = () => dashboardState.layout.filter((w) => w.visible).map((w) => w.id)
    const button = (id, name) => `[data-widget="${id}"] .widget-editbar button ${name}`
    const [first, second] = shown()
    await vm.shiftWidget(first, 1)
    assert.deepEqual(shown().slice(0, 2), [second, first])
    assert.deepEqual(focused.splice(0), [button(first, 'next')])
    await vm.shiftWidget(first, -1)
    assert.deepEqual(focused.splice(0), [button(first, 'prev')])
    // 숨기면 다음 위젯, 마지막을 숨기면 앞 위젯, 다 숨기면 위젯 관리로 간다. 숨기기 단추는 이름에 위젯이 없고 다시 누르면 또 숨겨져 이동 단추로 간다
    await vm.hideWidget(first)
    assert.deepEqual(focused.splice(0), [button(second, 'prev')])
    const last = shown().at(-1), before = shown().at(-2)
    await vm.hideWidget(last)
    assert.deepEqual(focused.splice(0), [button(before, 'prev')])
    for (const id of shown()) await vm.hideWidget(id)
    assert.equal(focused.at(-1), '[data-edit="manage"]')
  } finally { delete globalThis.document; dashboardState.editing = false; resetLayout(); localStorage.clear() }
})

test('오늘 화면: 위젯을 끈 사람에게만 못 읽은 계획의 이유와 다시 시도를 타임라인 위에 보인다(IMP-052 (6))', async () => {
  localStorage.clear()
  const { resetLayout, toggleVisible } = await load('store/dashboard.js')
  const box = /data-state="error"[\s\S]*계획을 불러오지 못했어요[\s\S]*다시 시도/
  const see = (path, hidden, run) => {
    const all = { [PROFILE]: PROFILE_OK, [RECORDS + '/current']: CURRENT, ...(path && { [path]: fail }) }
    return signedIn(all, async () => {
      resetLayout(); if (hidden) toggleVisible('planActual')
      const { vm, html } = await mount('views/home/HomeView.vue', {}, '/?date=' + DAY); await settle()
      await run(vm, html.slice(html.indexOf('class="today-main"'), html.indexOf('class="today-side"')), all)
    })
  }
  try {
    for (const path of [EVENTS, BLOCKS]) await see(path, true, async (vm, main, all) => {
      assert.equal(vm.planNotice, true, path)
      // 일정 목록은 처음 그릴 때부터 실패가 보인다. 계획 블록은 그린 뒤에 읽는다
      if (path === EVENTS) assert.match(main, box)
      all[path] = []
      vm.retryNotice(); await settle()
      assert.equal(vm.planFailed, false, path); assert.equal(vm.planState, 'ready', path)
    })
    await see(EVENTS, false, (vm, main) => { assert.equal(vm.planNotice, false); assert.doesNotMatch(main, box) })
    await see(null, true, (vm) => assert.equal(vm.planNotice, false))
    await see(PROFILE, true, (vm) => assert.equal(vm.planNotice, false, '하루 시작 시각만 못 읽은 것은 계획 실패가 아니다'))
  } finally { resetLayout(); localStorage.clear() }
  const source = read('views/home/HomeView.vue')
  assert.match(source, /<TbStateView v-if="noticeTitle" ref="planError" state="error" :title="noticeTitle"[\s\S]*<DayTimeline ref="timeline"/)
  assert.match(source, /tl-scroll[\s\S]{0,80}focus\(\)/, '다시 읽어 안내가 사라지면 시간표로 포커스를 옮긴다')
})

/** 로그인한 오늘 화면을 flip 위젯의 보이기를 뒤집어 그린다. main·side는 주석과 scoped 표시를 뺀 타임라인 열과 보조 열이다. */
async function today(failing, flip, run, answers = {}) {
  const { resetLayout, toggleVisible } = await load('store/dashboard.js')
  const all = { [PROFILE]: PROFILE_OK, [RECORDS + '/current']: CURRENT, ...Object.fromEntries(failing.map((path) => [path, fail])), ...answers }
  localStorage.clear()
  try {
    return await signedIn(all, async () => {
      resetLayout(); flip.forEach(toggleVisible)
      const draw = async () => {
        const { vm, html } = await mount('views/home/HomeView.vue', {}, '/?date=' + DAY)
        const clean = html.replace(/<!--.*?-->| data-v-[0-9a-f]+/g, '')
        return { vm, main: clean.slice(clean.indexOf('class="today-main"'), clean.indexOf('class="today-side"')), side: clean.slice(clean.indexOf('class="today-side"')) }
      }
      const first = await draw(); await settle()
      return run(first, all, draw)
    })
  } finally { resetLayout(); localStorage.clear() }
}
const boxes = (html) => (html.match(/<div class="tb-state"[^>]*data-state="error"/g) ?? []).length

test('오늘 화면: 계정 정보를 못 읽었는데 그것을 알리는 위젯을 모두 끄면 타임라인 위에서 알린다(IMP-059 (1))', async () => {
  const reason = /계정 정보\(시간대·하루 시작 시각\)를 불러오지 못해/
  await today([PROFILE], ['planActual', 'routine'], ({ main }) => assert.match(main, reason))
  // 위젯이 하나라도 있으면 그 위젯이 알리므로 겹쳐 알리지 않는다
  for (const hidden of [['planActual'], ['routine'], []]) await today([PROFILE], hidden, ({ main }) => assert.doesNotMatch(main, reason, hidden.join()))
  await today([], ['planActual', 'routine'], ({ main }) => assert.doesNotMatch(main, reason))
  // 계획 오류 상자가 있으면 그 다시 시도가 계정 정보도 다시 읽으므로 두 알림을 쌓지 않는다
  await today([PROFILE, EVENTS], ['planActual', 'routine'], ({ main }) => { assert.equal(boxes(main), 1); assert.doesNotMatch(main, reason) })
})

test('오늘 화면: 일정을 못 읽었거나 읽는 중이면 일정이 없다거나 0개라고 말하지 않는다(IMP-059 (2))', async () => {
  const none = /오늘 예정된 일정이 없어요|등록된 일정이 없어요/
  const count = (side) => side.match(/<dt>오늘 일정<\/dt><dd class="num">([\s\S]*?)<\/dd>/)[1]
  const widget = (side) => side.match(/<article[^>]*data-widget="eventsCount"[\s\S]*?<\/article>/)[0]
  // eventsCount는 기본이 꺼짐이라 켠다
  await today([EVENTS], ['eventsCount'], ({ side }) => {
    assert.doesNotMatch(side, none)
    assert.equal(count(side), '<small>확인하지 못했어요</small>')
    assert.match(widget(side), /확인하지 못했어요/); assert.doesNotMatch(widget(side), /<b>0/)
    assert.match(side.match(/<article[^>]*data-widget="events"[\s\S]*?<\/article>/)[0], /확인하지 못했어요/)
  })
  await today([], ['eventsCount'], ({ side }) => { assert.match(side, /오늘 예정된 일정이 없어요/); assert.equal(count(side), '0'); assert.match(widget(side), /<b>0[\s\S]*등록된 일정이 없어요/) })
  await today([], ['eventsCount'], ({ side }) => {
    assert.doesNotMatch(side, none); assert.equal(count(side), '<small>불러오는 중</small>'); assert.match(widget(side), /불러오는 중/)
  }, { [EVENTS]: () => new Promise(() => {}) })
})

test('오늘 화면: 할 일·루틴을 못 읽었거나 읽는 중이면 0이나 없다고 말하지 않고, 실패하면 다시 시도할 수 있다(IMP-064 (2))', async () => {
  const TASKS = '/api/tasks', ROUTINES = '/api/routine-records', FAILED = '확인하지 못했어요', WAITING = '불러오는 중'
  const count = (side, name) => words(side.match(new RegExp(`<dt>${name}</dt><dd class="num">([\\s\\S]*?)</dd>`))[1])
  const widget = (side, id) => words(side.match(new RegExp(`<article[^>]*data-widget="${id}"[\\s\\S]*?</article>`))[0]).replace(/&#39;/g, "'")
  const seen = (side) => [count(side, '남은 할 일'), count(side, '오늘 루틴'), ...['routine', 'tasksProgress', 'routineRate', 'streak'].map((id) => widget(side, id).replace(/^오늘의 루틴 작은 반복이 하루를 만들어요 전체 보기 → /, ''))]
  // streak은 기본이 꺼짐이라 켠다
  await today([TASKS, ROUTINES], ['streak'], async ({ side }, all, draw) => {
    assert.deepEqual(seen(side), [FAILED, FAILED, FAILED, `할 일 진행 ${FAILED}`, `루틴 달성률 ${FAILED}`, `연속 기록 ${FAILED}`])
    assert.match(words(side), /할 일을 불러오지 못했어요 다시 시도 루틴을 불러오지 못했어요\. 연결을 확인하고 다시 시도해 주세요\. 다시 시도/)
    all[TASKS] = []; all[ROUTINES] = []
    const { taskStore, routineStore } = await load('store/appState.js')
    await Promise.all([taskStore.reload(), routineStore.reload()])
    const again = await draw()
    assert.deepEqual(seen(again.side), ['0', '0 /0', "오늘 예정된 루틴이 없어요. '전체 보기'에서 루틴을 만들거나 쉬는 날을 확인해 보세요.", '할 일 진행 0 % 0/0 완료', '루틴 달성률 0 % 0/0 완료', '연속 기록 0 일 가장 긴 루틴 · 최고 0일'])
    assert.doesNotMatch(words(again.side), /불러오지 못했어요/)
  })
  const never = () => new Promise(() => {})
  await today([], ['streak'], ({ side }) => assert.deepEqual(seen(side), [WAITING, WAITING, WAITING, `할 일 진행 ${WAITING}`, `루틴 달성률 ${WAITING}`, `연속 기록 ${WAITING}`]), { [TASKS]: never, [ROUTINES]: never })
  // 목록은 읽었는데 이력을 못 읽은 루틴은 완료·연속을 0이라고 하지 않는다. 숫자 자리에 루틴 목록과 같은 '–'를 쓴다
  const daily = { id: 'r1', title: '물 마시기', time: '08:00', days: [], version: 0 }
  await today([ROUTINES + '/r1/history'], ['streak'], ({ side }) => {
    assert.equal(count(side, '오늘 루틴'), '– /1')
    assert.match(widget(side, 'routine'), /물 마시기 08:00 · –일 연속/)
    assert.equal(widget(side, 'routineRate'), '루틴 달성률 – –/1 완료')
    assert.equal(widget(side, 'streak'), '연속 기록 – 가장 긴 루틴 · 최고 –일')
  }, { [ROUTINES]: { items: [daily], total: 1 } })
})

test('목록 다시 시도: 다시 읽는 동안 같은 단추를 남기고, 성공하면 포커스를 목록 영역으로 옮긴다. 홈은 처음 읽는 중에는 말하지 않는다', async () => {
  const original = globalThis.document
  try {
    for (const quiet of [false, true]) {
      const state = reactive({ loaded: false, loading: true, error: null }), body = {}
      let reloads = 0
      globalThis.document = { activeElement: body }
      const store = { mode: 'server', state, reload: () => { reloads++; Object.assign(state, { loading: true, error: null }); return new Promise(() => {}) } }
      const list = await drawn('components/ListLoadState.vue', { store, loading: '불러오는 중이에요', failed: '불러오지 못했어요', quiet })
      const button = () => list.find('button')[0], settle = async (over) => { Object.assign(state, { loading: false, ...over }); await nextTick(); await nextTick() }
      assert.equal(list.text().includes('불러오는 중이에요'), !quiet, '처음 읽는 중')
      await settle({ error: new Error('x') })
      const first = button()
      first.focus(); first.on.click(); first.on.click(); await nextTick()
      assert.equal(reloads, 1, '두 번 눌러도 한 번 읽는다')
      assert.equal(button(), first, '같은 단추라 포커스를 잃지 않는다')
      assert.match(list.text(), /불러오는 중이에요/)
      await settle({ error: new Error('x') })
      assert.equal(button(), first)
      assert.match(list.text(), /불러오지 못했어요/)
      // 부른 요청의 끝이 아니라 목록 상태를 따른다(사이에 계정이 바뀌면 앞 요청은 늦게 끝난다)
      first.on.click(); await nextTick()
      await settle({ error: null, loaded: true })
      assert.equal(button(), undefined)
      assert.equal(document.activeElement, list.root, '단추가 사라지면 목록을 담은 영역으로 옮긴다')
      // 사용자가 다른 곳으로 옮겼으면 빼앗지 않는다
      await settle({ loaded: false, error: new Error('x') })
      button().on.click(); document.activeElement = body
      await nextTick(); await settle({ error: null })
      assert.equal(document.activeElement, body)
      list.app.unmount()
    }
  } finally { globalThis.document = original }
  const home = readFileSync(new URL('../src/views/home/HomeView.vue', import.meta.url), 'utf8')
  for (const name of ['taskStore', 'routineStore']) assert.match(home, new RegExp(`<ListLoadState quiet :store="${name}"`))
})

test('오늘 화면: 실제 기록과 계획을 모두 못 읽으면 오류 상자 하나로 말하고 둘 다 다시 읽는다(IMP-059 (3))', async () => {
  const cases = [
    [[EVENTS, RECORDS], ['planActual'], '계획과 실제 기록을 불러오지 못했어요'],
    [[RECORDS], ['planActual'], '실제 기록을 불러오지 못했어요'],
    [[EVENTS], ['planActual'], '계획을 불러오지 못했어요'],
    // 위젯이 있으면 계획 실패는 위젯이 알린다
    [[EVENTS, RECORDS], [], '실제 기록을 불러오지 못했어요'],
  ]
  for (const [failing, hidden, title] of cases) {
    await today(failing, hidden, async (first, all, draw) => {
      await first.vm.refreshRecords(); await settle()
      const { vm, main } = await draw()
      assert.equal(boxes(main), 1, title)
      assert.equal(vm.noticeTitle, title)
      assert.ok(main.includes(`<p class="tb-state-title">${title}</p>`), title)
      for (const path of failing) all[path] = []
      vm.retryNotice()
      // 다시 읽기 시작하면 실패 표시가 먼저 사라지므로 제목은 누른 때의 것을 붙잡는다
      assert.equal(vm.noticeTitle, title)
      await settle()
      if (hidden.length) assert.equal(vm.planFailed, false, title)
      assert.equal(vm.recordsFailed, false, title)
    })
  }
})

const DAILY = 'views/planner/PlannerDailyView.vue'
test('플래너 일간: 계획 블록·일정을 못 읽으면 없다고 말하지 않고 이유와 다시 시도를 보인다(IMP-052 (5))', async () => {
  for (const path of [BLOCKS, EVENTS]) {
    const all = { [PROFILE]: PROFILE_OK, [path]: fail }
    await signedIn(all, async () => {
      const { vm, html } = await mount(DAILY, {}, '/?date=' + DAY); await settle()
      assert.equal(vm.planState, 'error', path); assert.equal(vm.planFailed, true, path); assert.equal(vm.timelineUnknown, true, path)
      // 일정 목록은 화면 밖 저장소라 처음 그릴 때부터 실패가 보인다. 계획 블록은 그린 뒤에 읽는다
      if (path === EVENTS) assert.match(html, /role="alert"[^>]*data-state="error"[\s\S]*계획을 불러오지 못했어요[\s\S]*다시 시도/)
      all[path] = []
      vm.retry(); await settle()
      assert.equal(vm.planState, 'ready', path); assert.equal(vm.planFailed, false, path)
    })
  }
  const source = read(DAILY)
  assert.match(source, /<TbStateView v-if="planFailed \|\| retrying" ref="planError" state="error" :title="tr\('계획을 불러오지 못했어요'\)"/)
  assert.match(source, /tl-scroll[\s\S]{0,80}focus\(\)/, '다시 읽어 안내가 사라지면 시간표로 포커스를 옮긴다')
})
test('플래너 일간: 하루 시작 시각을 못 읽으면 0시 기준으로 그린다고 알리고, 시간표와 기록 목록은 없다고 말하지 않는다(IMP-052 (5))', async () => {
  await signedIn({ [PROFILE]: fail, [RECORDS + '/current']: CURRENT }, async () => {
    const { vm, html } = await mount(DAILY, {}, '/?date=' + DAY); await vm.refreshRecords(); await settle()
    assert.match(html, /하루 시작 시각을 불러오지 못해 타임바를 0시 기준으로 그려요\./)
    assert.match(html, /다시 불러오기/)
    assert.equal(vm.dayUnknown, true); assert.equal(vm.timelineUnknown, true)
    assert.equal(vm.planFailed, false, '계획을 못 읽었다고 겹쳐 말하지 않는다')
    vm.view = 'Actual'; assert.equal(vm.timelineUnknown, true, '실제만 봐도 그날 몫을 자를 기준을 모른다')
  })
  assert.match(read(DAILY), /v-if="!recording && !dayRecords\.length && recordLoaded && !dayUnknown"/)
  await signedIn({ [PROFILE]: PROFILE_OK, [RECORDS + '/current']: CURRENT }, async () => {
    const { vm } = await mount(DAILY, {}, '/?date=' + DAY); await settle()
    assert.equal(vm.timelineUnknown, true, '실제 기록을 아직 못 읽었다')
    await vm.refreshRecords(); await settle()
    assert.equal(vm.dayUnknown, false); assert.equal(vm.timelineUnknown, false)
  })
})

test('계획 블록: 계정이 바뀌면 새 계정의 응답을 기다리는 동안 이전 계정의 블록을 남기지 않는다', async () => {
  const { useDayData } = await load('features/planner/dayData.js')
  const answers = { [BLOCKS]: (at) => [row(at.searchParams.get('date'), '앞 계정 계획')] }
  await signedIn(answers, async (session) => {
    const scope = effectScope()
    const day = scope.run(() => useDayData(ref(DAY)))
    try {
      await settle(); assert.ok(day.blocks.value.length > 0)
      answers[BLOCKS] = () => new Promise(() => {})
      session.userId = 'other'; await nextTick()
      assert.deepEqual(day.blocks.value, [])
      assert.equal(day.blocksStatus.value, 'loading')
    } finally { scope.stop() }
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
