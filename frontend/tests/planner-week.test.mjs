// 주간 플래너의 실제 기록 시간표와 월간·연간의 남은 수치(FD-11): 블록 자리, 늦은 응답, 실패와 다시 시도, 로그인한 사람에게 예시를 보이지 않는지 검사한다.
import test, { before, after, afterEach } from 'node:test'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { effectScope, h, ref } from 'vue'
import { startSsr, stopSsr, load, drawn } from './helpers/ssr.mjs'

process.env.TZ = 'Asia/Seoul'

const MON = '2026-12-28', TUE = '2026-12-29', THU = '2026-12-31', FRI = '2027-01-01', SUN = '2027-01-03'
const iso = (date, time) => new Date(`${date}T${time}:00+09:00`).toISOString()
const record = (id, date, from, to, more = {}) => ({ id, title: id, state: 'COMPLETED', startedAt: iso(date, from), endedAt: iso(more.endDate ?? date, to), pauses: [], ...more })
const event = (id, date, from, to, more = {}) => ({ occurrenceKey: id + date, sourceId: id, title: id, category: '업무', startDate: date, endDate: date, startTime: from, endTime: to, ...more })
const tick = async () => { for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve)) }
const later = () => { let done; const promise = new Promise((resolve) => { done = resolve }); return { promise, done } }

let week, session, date, boundary, views = [], sent = [], original = globalThis.fetch
before(async () => {
  await startSsr()
  globalThis.document = { activeElement: null, body: {}, addEventListener() {} }
  week = await load('features/planner/weekData.js')
  ;({ session } = await load('features/auth/session.js'))
  date = await load('store/plannerDate.js')
  ;({ dayBoundary: boundary } = await load('features/records/dayBoundary.mjs'))
})
after(async () => { delete globalThis.document; globalThis.fetch = original; await stopSsr() })
afterEach(async () => {
  views.splice(0).forEach((view) => view.app.unmount())
  session.userId = ''; session.accessToken = ''
  await tick()
})

// ── 순수 계산 ──

const lay = (days, options) => week.weekLayout(days, options)
const one = (more, options) => lay([{ date: MON, ...more }], options)

test('시간축은 08~23시이고, 그 밖의 항목이 있으면 넓혀서 빠지는 항목이 없다', () => {
  assert.deepEqual(one({}).hours, Array.from({ length: 15 }, (_, i) => 8 + i))
  const early = one({ records: [record('a', MON, '06:10', '07:00')], events: [event('b', MON, '23:00', '23:30')] })
  assert.deepEqual([early.hours[0], early.hours.at(-1)], [6, 23])
  assert.equal(early.days[0].items.length, 2)
  for (const { style } of early.days[0].items) {
    assert.ok(parseFloat(style.top) >= 0, style.top)
    assert.ok(parseFloat(style.top) + parseFloat(style.height) <= 100.001, style.top + style.height)
  }
})

test('자정을 넘긴 기록은 두 날에 각자의 몫만 그리고, 읽는 시각은 원래 시각이다', () => {
  const night = record('밤', MON, '23:00', '01:00', { endDate: TUE })
  const { days, hours } = lay([{ date: MON, records: [night] }, { date: TUE, records: [night] }])
  assert.deepEqual([hours[0], hours.at(-1)], [0, 23])
  const [first, next] = days.map((d) => d.items[0])
  assert.deepEqual([first.from, first.to, next.from, next.to], ['23:00', '01:00', '23:00', '01:00'])
  assert.equal(first.style.top, (23 / 24) * 100 + '%')
  assert.equal(next.style.top, '0%')
  assert.equal(next.style.height, (1 / 24) * 100 + '%')
  assert.deepEqual(next.link, { path: '/planner/daily', query: { date: TUE, recording: '밤' } })
})

test('하루 시작이 4시면 새벽 2시 일정은 전날 열 아래쪽에 있다', () => {
  const late = event('새벽', TUE, '02:00', '03:00')
  const { days, hours } = one({ events: [late] }, { startHour: 4 })
  assert.equal(hours[0], 8)
  assert.equal(hours.at(-1), 2)
  assert.equal(days[0].items[0].style.top, (18 / 19) * 100 + '%')
})

test('겹치는 블록과 붙어 있는 짧은 블록은 줄을 나눠 서로 덮지 않고, 계획 줄이 실제 줄보다 왼쪽이다', () => {
  const { days } = one({
    events: [event('a', MON, '09:00', '10:00'), event('b', MON, '09:30', '10:30')],
    blocks: [{ id: 'c', title: 'c', date: MON, startTime: '14:00', endTime: '14:15' }, { id: 'd', title: 'd', date: MON, startTime: '14:15', endTime: '14:30' }],
    records: [record('r', MON, '09:00', '10:00')],
  })
  const at = Object.fromEntries(days[0].items.map((i) => [i.title, i]))
  assert.equal(days[0].lanes, 3)
  assert.notEqual(at.a.lane, at.b.lane)
  assert.notEqual(at.c.lane, at.d.lane)
  assert.equal(at.r.lane, 2)
  assert.equal(at.r.style.left, (2 / 3) * 100 + '%')
  assert.equal(at.r.style.width, (1 / 3) * 100 + '%')
  assert.equal(at.a.link, '/events?id=a')
  assert.deepEqual(at.c.link, { path: '/planner/daily', query: { date: MON } })
})

test('최장 연속 기록은 실제 기록이 있는 날이 이어진 가장 긴 일수다', () => {
  const days = [1, 0, 3, 4, 5, 0, 1, 1].map((actualMinutes) => ({ actualMinutes }))
  assert.equal(week.longestStreak(days), 3)
  assert.equal(week.longestStreak([]), 0)
})

test('계정 조회: 기간이나 계정이 바뀌면 바로 비우고 늦은 응답을 버리며, 실패하면 다시 읽을 수 있다', async () => {
  const key = ref('1'), calls = [], scope = effectScope()
  let store
  session.userId = 'q-a'
  scope.run(() => { store = week.useAccountData(() => key.value, () => { const call = later(); calls.push(call); return call.promise }) })
  key.value = '2'; await tick()
  calls[1].done('두 번째'); await tick()
  calls[0].done('늦은 첫 번째'); await tick()
  assert.equal(store.state.data, '두 번째')
  session.userId = 'q-b'; await tick()
  assert.deepEqual([store.state.data, store.state.loaded, store.state.loading], [null, false, true])
  calls[2].done(Promise.reject(new Error('x'))); await tick()
  assert.equal(store.state.error, true)
  void store.reload(); calls[3].done('다시'); await tick()
  assert.deepEqual([store.state.data, store.state.error], ['다시', false])
  session.userId = ''; await tick()
  assert.deepEqual([store.state.data, store.state.loading, calls.length], [null, false, 4])
  scope.stop()
})

// ── 화면 ──

const reply = (data) => new Response(JSON.stringify({ success: true, data }), { status: 200, headers: { 'Content-Type': 'application/json' } })
const failure = () => new Response(JSON.stringify({ success: false, message: '실패' }), { status: 500, headers: { 'Content-Type': 'application/json' } })
const execution = (totals = {}, days = []) => ({ days, totals: { plannedMinutes: 600, executedMinutes: 300, actualMinutes: 420, rate: 50, ...totals } })
const stats = (categories = [], more = {}) => ({ categories, focusMinutes: 0, sources: { planned: [], actual: [], focus: [], tasks: [] }, ...more })
const row = (category, plannedMinutes, actualMinutes) => ({ category, plannedMinutes, actualMinutes })

/** 경로별 응답. answers의 값은 (url) => Response | Promise<Response> */
function serve(answers = {}) {
  sent = []
  globalThis.fetch = async (input) => {
    const url = new URL(String(input), 'http://x')
    sent.push(url.pathname + url.search)
    const custom = answers[url.pathname]?.(url)
    if (custom !== undefined) return custom
    if (url.pathname === '/api/user/profile') return reply({ nickname: 'n', timeZone: 'Asia/Seoul', extra: {} })
    if (url.pathname === '/api/schedules') return reply({ items: [], total: 0 })
    if (url.pathname === '/api/planner/recordings/current') return reply({ active: null, serverTime: new Date().toISOString() })
    if (url.pathname === '/api/planner/recordings' || url.pathname === '/api/planner/items') return reply([])
    if (url.pathname === '/api/stat/execution') return reply(execution())
    if (url.pathname === '/api/stat/plan-actual') return reply(stats())
    if (url.pathname === '/api/settings/categories') return reply({ version: 0, value: {} })
    return reply({})
  }
}
let users = 0
async function login() {
  session.accessToken = 't'; session.userId = 'week-' + ++users
  await boundary.settled()
  await tick()
}

const slot = (tag) => ({ props: ['to'], render() { return h(tag, { to: this.to }, this.$slots.default?.()) } })
const ListLoadState = {
  props: ['store', 'loading', 'failed'],
  render() {
    const s = this.store.state
    return s.error && !s.loading ? h('button', { retry: this.failed, onClick: () => this.store.reload() }, this.failed) : s.loading ? h('p', this.loading) : null
  },
}
async function open(name) {
  const view = await drawn(`views/planner/Planner${name}View.vue`, {}, { RouterLink: slot('a'), ListLoadState, AccountDayNotice: { render: () => null } })
  views.push(view)
  await tick()
  return view
}
const text = (view) => view.text().replace(/\s+/g, ' ')
const blocks = (view) => view.find('a').filter((a) => String(a.class).includes('week-block'))
const SAMPLE = /예시|팀회의|78%|76%|612|23일|9일째/

test('주간: 해를 걸친 주에 반복 일정 회차, 계획 블록, 자정을 넘긴 실제 기록을 놓고 누르면 원본으로 간다', async () => {
  const schedule = { id: 's1', version: 1, title: '아침 회의', category: '업무', startDate: MON, endDate: MON, startTime: '09:00', endTime: '10:00', recurrence: { frequency: 'daily', interval: 1, endMode: 'never' } }
  serve({
    '/api/schedules': () => reply({ items: [schedule], total: 1 }),
    '/api/planner/items': (url) => reply(url.searchParams.get('date') === FRI ? [{ id: 7, title: '새해 계획', date: FRI, startTime: '11:00:00', endTime: '12:00:00', status: 'PLANNED' }] : []),
    '/api/planner/recordings': () => reply([record('밤샘', THU, '23:30', '00:30', { endDate: FRI })]),
    '/api/stat/plan-actual': () => reply(stats([row('업무', 420, 90), row('미분류', 0, 30)])),
    '/api/stat/execution': () => reply(execution()),
  })
  date.openDate(THU)
  await login()
  const view = await open('Weekly')
  const titles = blocks(view).map((a) => a.title)
  assert.equal(titles.filter((t) => t === '계획: 09:00–10:00 아침 회의').length, 7)
  assert.ok(titles.includes('계획 블록: 11:00–12:00 새해 계획'))
  assert.equal(titles.filter((t) => t === '실제: 23:30–00:30 밤샘, 1시간').length, 2)
  assert.deepEqual(blocks(view).filter((a) => a.title.startsWith('실제')).map((a) => a.to.query), [{ date: THU, recording: '밤샘' }, { date: FRI, recording: '밤샘' }])
  // 그린 높이는 최소 한 시간이라 실제 시각은 블록 안에 글자로도 보인다(터치에는 title이 없다)
  const inner = (node) => node.text + node.kids.map(inner).join('')
  const shown = view.find('span').filter((el) => el.class === 'week-text').map(inner)
  assert.equal(shown.filter((words) => words.includes('23:30–00:30') && words.includes('실제') && words.includes('밤샘')).length, 2, shown.join(' / '))
  assert.ok(sent.includes(`/api/stat/plan-actual?from=${MON}&to=${SUN}`), sent.join())
  assert.ok(sent.includes(`/api/stat/execution?from=${MON}&to=${SUN}`))
  const words = text(view)
  assert.match(words, /업무.*실제 1시간 30분.*계획 7시간/)
  assert.match(words, /미분류.*실제 30분/)
  assert.match(words, /50%/)
  assert.match(words, /겹친 시간은 한 번만 세요/)
  assert.match(words, /먼저 시작한 쪽에 한 번만 넣어요/)
  assert.doesNotMatch(words, SAMPLE)
})

test('주간: 하루의 블록을 못 읽으면 그 날에 적고, 다시 시도하면 못 읽은 날만 다시 읽는다', async () => {
  let broken = true
  serve({ '/api/planner/items': (url) => (broken && url.searchParams.get('date') === TUE ? failure() : reply([])) })
  date.openDate(THU)
  await login()
  const view = await open('Weekly')
  const notes = () => view.find('li').filter((li) => li.class === 'week-note').length
  assert.equal(notes(), 1)
  assert.doesNotMatch(text(view), /계획한 일과 실제 기록이 없어요/)
  const retry = view.find('button').find((b) => b.retry === '계획을 불러오지 못했어요')
  assert.ok(retry, text(view))
  broken = false; sent = []
  retry.on.click(); await tick()
  assert.equal(notes(), 0)
  assert.deepEqual(sent.filter((path) => path.startsWith('/api/planner/items')), [`/api/planner/items?date=${TUE}`])
  assert.match(text(view), /이 주에는 계획한 일과 실제 기록이 없어요/)
})

test('주간: 주를 옮기면 앞 주의 늦은 응답이 섞이지 않고, 계정을 바꾸면 앞 계정의 값이 바로 사라진다', async () => {
  const slow = later()
  serve({ '/api/stat/execution': (url) => (url.searchParams.get('from') === MON ? slow.promise : reply(execution({ rate: 11 }))) })
  date.openDate(THU)
  await login()
  const view = await open('Weekly')
  date.shift('week', 1); await tick()
  slow.done(reply(execution({ rate: 99 }))); await tick()
  assert.match(text(view), /11%/)
  assert.doesNotMatch(text(view), /99%/)
  const next = later()
  serve({ '/api/stat/execution': () => next.promise })
  session.userId = 'week-other'
  await tick()
  assert.doesNotMatch(text(view), /11%/)
  next.done(reply(execution({ rate: 22 }))); await tick()
})

test('주간: 로그아웃이면 이 브라우저의 일정만 그리고 시연 일정에 예시를 붙이며 서버를 부르지 않는다', async () => {
  serve()
  date.goToday()
  const view = await open('Weekly')
  const words = text(view)
  assert.match(words, /시연용 예시 데이터/)
  assert.match(words, /계획 블록과 실제 기록은 로그인하면 보여요/)
  assert.ok(blocks(view).some((a) => a.title === '계획(예시): 11:00–12:00 디자인 싱크 미팅'), words)
  assert.match(words, /로그인하면 계정 기록으로 계산해요/)
  assert.doesNotMatch(words, /팀회의|78%|32시간/)
  assert.deepEqual(sent, [])
})

test('월간: 로그인하면 불러오는 중이나 실패에도 예시 수치를 보이지 않는다', async () => {
  serve({ '/api/stat/execution': () => failure(), '/api/stat/plan-actual': () => failure() })
  date.openDate(THU)
  await login()
  const view = await open('Monthly')
  assert.doesNotMatch(text(view), /76%|12일|9일째|42%|예시/)
  assert.equal(view.find('button').filter((b) => b.retry).length, 2)
  assert.equal(view.find('small').filter((s) => s.class === 'heat-dots').length, 0)
})

test('월간: 분류 비중은 그 달의 실제 기록으로 계산하고, 1%보다 작으면 0%라고 하지 않는다', async () => {
  serve({ '/api/stat/plan-actual': () => reply(stats([row('업무', 100, 996), row('미분류', 0, 4), row('공부', 500, 0)])) })
  date.openDate(THU)
  await login()
  const view = await open('Monthly')
  assert.ok(sent.includes('/api/stat/plan-actual?from=2026-12-01&to=2026-12-31'), sent.join())
  const legend = view.find('li').filter((li) => view.find('ul').some((ul) => ul.class === 'donut-legend' && ul.contains(li)))
  const words = legend.map((li) => li.kids.map(function read(n) { return n.text + n.kids.map(read).join('') }).join(''))
  assert.deepEqual(words, ['업무100%', '미분류1% 미만'])
})

test('월간: 실제 기록이 없으면 계획으로 대신하지 않고 없다고 알린다', async () => {
  serve({ '/api/stat/plan-actual': () => reply(stats([row('업무', 100, 0)])) })
  date.openDate(THU)
  await login()
  const view = await open('Monthly')
  assert.match(text(view), /이 달은 실제 기록이 없어요/)
  assert.equal(view.find('ul').filter((ul) => ul.class === 'donut-legend').length, 0)
})

test('연간: 집중 시간은 서버 합계, 연속 기록은 실제 기록이 있는 날이며 D-Day 카드는 없다', async () => {
  const days = [1, 1, 0, 5, 5, 5].map((actualMinutes, i) => ({ date: `2026-01-0${i + 1}`, actualMinutes, rate: null }))
  serve({
    '/api/stat/execution': () => reply(execution({ rate: 64 }, days)),
    '/api/stat/plan-actual': () => reply(stats([], { focusMinutes: 135, sources: { planned: [], actual: [], tasks: [], focus: [{ kind: 'focus', id: 'f', recordId: 'f', minutes: 135 }] } })),
  })
  date.openDate(THU)
  await login()
  const view = await open('Yearly')
  assert.ok(sent.includes('/api/stat/plan-actual?from=2026-01-01&to=2026-12-31'), sent.join())
  const words = text(view)
  assert.match(words, /2026년 집중 시간.*2시간 15분/)
  assert.match(words, /연간 실행률.*64%/)
  assert.match(words, /최장 연속 기록.*3일/)
  assert.doesNotMatch(words, /D-Day|612|23일|예시/)
})

test('연간: 자료가 없으면 없다고 하고, 불러오는 중에는 예시 수치를 보이지 않는다', async () => {
  const slow = later()
  serve({ '/api/stat/execution': () => slow.promise })
  date.openDate(THU)
  await login()
  const view = await open('Yearly')
  assert.doesNotMatch(text(view), /612|71%|23일|예시|낮음 \d/)
  assert.match(text(view), /기록이 아직 없어요/) // 집중 시간
  slow.done(reply(execution({ rate: null }, []))); await tick()
  assert.match(text(view), /최장 연속 기록 ?기록이 아직 없어요/)
})

// 가짜 DOM은 배치를 계산하지 않아, 7일(하루 1줄)이 들어갈 카드 폭이 CSS에 남아 있는지만 본다
test('주간 배치: 시간표 카드는 7일 폭을 먼저 차지하고, 모자라면 옆 카드가 아래로 내려간다', () => {
  const source = readFileSync(new URL('../src/views/planner/PlannerWeeklyView.vue', import.meta.url), 'utf8')
  const basis = Number(source.match(/\.planner-week > \.card \{ flex: 999 1 (\d+)px/)?.[1])
  assert.ok(basis >= 48 + 7 * 88 + 7 * 4 + 42, String(basis)) // 시각 열 + 7일 + 간격 + 카드 여백·테두리
  assert.match(source, /\.planner-week \{ display: flex; flex-wrap: wrap;/)
  assert.doesNotMatch(source, /@media/)
})

test('주간: 이번 주를 열면 오늘 열이 보이게 가로 위치만 맞추고, 사용자가 옮긴 뒤에는 따라가지 않는다(IMP-110 ①)', async () => {
  let items = []
  serve({ '/api/planner/recordings': () => reply(items) })
  date.goToday()
  const view = await open('Weekly')
  const box = view.find('div').find((el) => el.class === 'week-scroll')
  // 가짜 DOM은 배치를 계산하지 않아 오늘 열의 자리를 넣어 준다
  const head = { offsetLeft: 724, offsetWidth: 88, parentElement: { offsetLeft: 24 } }
  let shownLeft = head.offsetLeft
  Object.assign(box, { clientWidth: 342, scrollLeft: 0, querySelector: () => (view.find('div').some((el) => el.class === 'week-day-head today') ? { ...head, offsetLeft: shownLeft } : null) })
  date.shift('week', 1); await tick()
  assert.equal(box.scrollLeft, 0, '오늘이 없는 주는 처음부터 보인다')
  date.shift('week', -1); await tick()
  assert.equal(box.scrollLeft, 700 + 88 - 342)
  // 자료가 들어와 열 폭이 달라지면 다시 맞춘다
  const day = date.today.value
  shownLeft = 812
  items = [record('a', day, '09:00', '11:00'), record('b', day, '10:00', '12:00')]
  await login()
  assert.equal(box.scrollLeft, 788 + 88 - 342)
  box.scrollLeft = 10
  shownLeft = 900
  items = [...items, record('c', day, '10:30', '11:30')]
  const { useRecording } = await load('features/recording/useRecording.js')
  await useRecording().refresh(); await tick()
  assert.equal(box.scrollLeft, 10)
  // 상자보다 넓은 열은 왼쪽 끝이 보인다
  head.offsetWidth = 500
  date.shift('week', 1); await tick()
  date.shift('week', -1); await tick()
  assert.equal(box.scrollLeft, 900 - 24)
})

test('주간: 기록이 끝나거나 바뀌면 옆 카드 둘을 다시 읽고, 처음 읽을 때와 진행 중일 때는 한 번만 읽는다(IMP-110 ②)', async () => {
  let items = [record('a', THU, '09:00', '10:00', { version: 1 })]
  serve({ '/api/planner/recordings': () => reply(items) })
  date.openDate(THU)
  await login()
  await open('Weekly')
  const { useRecording } = await load('features/recording/useRecording.js')
  const asked = () => ['/api/stat/plan-actual', '/api/stat/execution'].map((path) => sent.filter((url) => url.startsWith(path)).length)
  const again = async (next) => { items = next; await useRecording().refresh(); await tick(); return asked() }
  assert.deepEqual(asked(), [1, 1])
  const running = record('b', THU, '11:00', '12:00', { state: 'RUNNING', endedAt: null, version: 1 })
  assert.deepEqual(await again([...items, running]), [1, 1])
  assert.deepEqual(await again([items[0], record('b', THU, '11:00', '12:00', { version: 2 })]), [2, 2])
  assert.deepEqual(await again([items[0], record('b', THU, '11:00', '12:00', { version: 2 })]), [2, 2])
  assert.deepEqual(await again([record('a', THU, '09:00', '10:30', { version: 2 }), items[1]]), [3, 3])
  assert.deepEqual(await again([items[0]]), [4, 4])
})
