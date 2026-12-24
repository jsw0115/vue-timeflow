// 플래너의 '오늘'이 오늘 화면처럼 하루 시작 시각을 따르고, 사용자가 옮긴 날짜는 건드리지 않는지 검사한다(IMP-064 (1)).
import test, { before, after, afterEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { effectScope, nextTick, reactive } from 'vue'
import { startSsr, stopSsr, load, mount, render } from './helpers/ssr.mjs'

const DAY = '2026-12-18', NEXT = '2026-12-19'
let store, boundary, localDate
before(async () => {
  await startSsr()
  store = await load('store/plannerDate.js')
  boundary = (await load('features/records/dayBoundary.mjs')).dayBoundary
  localDate = (await load('utils/postValidation.mjs')).localDate
})
after(stopSsr)
afterEach(() => { mock.timers.reset(); Object.assign(boundary.state, { startHour: 0, timeZone: '' }); store.goToday() })

// zone을 주면 바깥 TZ와 상관없는 순간이다
const at = (date, time, zone = '') => { mock.timers.reset(); mock.timers.enable({ apis: ['Date'], now: +new Date(`${date}T${time}:00${zone}`) }) }
const shown = () => localDate(store.cursor.value)
/** 지금 시각에 플래너를 연다. 기간 막대는 앱이 플래너 네 보기 위에 늘 그린다. */
const open = (url = '/planner/daily') => mount('components/PlannerViewSettings.vue', {}, url)
const plain = (html) => html.replace(/<!--.*?-->| data-v-[0-9a-f]+/g, '')

test('하루를 4시에 시작하면 새벽 2시에 연 플래너와 오늘 버튼은 전날이고, 4시부터 그날이다', async () => {
  boundary.state.startHour = 4
  at(NEXT, '02:00'); store.goToday()
  assert.equal(shown(), DAY)
  at(NEXT, '03:59'); await open()
  assert.equal(shown(), DAY)
  at(NEXT, '04:00'); await open()
  assert.equal(shown(), NEXT, '날짜를 옮기지 않았으면 하루 시작 시각을 넘을 때 따라간다')
})

test('하루 시작 시각이 늦게 오면 날짜를 옮기지 않은 동안에만 기준 날짜를 맞춘다', async () => {
  at(NEXT, '02:00'); store.goToday()
  assert.equal(shown(), NEXT, '아직 모르거나 로그아웃이면 달력 날짜다')
  boundary.state.startHour = 4
  assert.equal(shown(), DAY)
  boundary.state.startHour = 0
  store.shift('day', 3)
  boundary.state.startHour = 4
  assert.equal(shown(), '2026-12-22', '옮긴 날짜는 그대로다')
  at('2026-12-20', '12:00'); await open()
  assert.equal(shown(), '2026-12-22', '하루가 지나도 그대로다')
  store.goToday()
  assert.equal(shown(), '2026-12-20')
})

test('달·해 이동은 넘치지 않는다. 옮긴 달에 그 날이 없으면 마지막 날이고, 일·주 이동은 날 수 그대로다', () => {
  const go = (from, unit, delta) => { store.openDate(from); store.shift(unit, delta); return shown() }
  for (const [from, unit, delta, to] of [
    ['2027-01-31', 'month', 1, '2027-02-28'], ['2027-03-31', 'month', -1, '2027-02-28'], ['2028-01-31', 'month', 1, '2028-02-29'],
    ['2026-12-31', 'month', 2, '2027-02-28'], ['2026-12-15', 'month', 1, '2027-01-15'],
    ['2028-02-29', 'year', 1, '2029-02-28'], ['2028-02-29', 'year', -1, '2027-02-28'], ['2028-02-29', 'year', 4, '2032-02-29'],
    ['2027-01-31', 'day', 1, '2027-02-01'], ['2027-01-31', 'week', 1, '2027-02-07'],
  ]) assert.equal(go(from, unit, delta), to, `${from} ${unit} ${delta}`)
})

test('주소의 ?date=는 고른 날짜라 하루 시작 시각이 늦게 와도 그대로다', async () => {
  at(NEXT, '02:00'); store.goToday()
  await open('/planner/daily?date=' + NEXT)
  boundary.state.startHour = 4
  assert.equal(shown(), NEXT)
})

test('보기를 바꾸는 링크는 고른 날짜만 주소에 싣는다. 오늘을 실으면 늦게 온 하루 시작 시각을 따르지 못한다', async () => {
  at(NEXT, '02:00'); store.goToday()
  assert.doesNotMatch((await open()).html, /date=/)
  store.shift('day', -1)
  assert.equal((await open()).html.match(/date=2026-12-18/g).length, 4)
  // 주소에 date가 남은 채 '오늘'을 누르면 링크에서 지운다
  assert.match(readFileSync(new URL('../src/components/PlannerViewSettings.vue', import.meta.url), 'utf8'), /date: moved \? localDate\(cursor\) : undefined/)
})

test('주·월·연 화면도 ?date=를 연다. 뒤로 가기로 돌아와도 주소의 날짜다', async () => {
  at(NEXT, '10:00')
  for (const view of ['weekly', 'monthly', 'yearly']) {
    store.goToday()
    await open(`/planner/${view}?date=2026-12-10`)
    assert.equal(shown(), '2026-12-10', view)
  }
})

test('?date=는 보기와 날짜를 함께 보고, 플래너 밖 주소의 date는 무시한다', () => {
  at(NEXT, '10:00'); store.goToday()
  const route = reactive({ path: '/planner/monthly', query: { date: '2026-12-10' } }), scope = effectScope()
  try {
    scope.run(() => store.followDateQuery(route))
    assert.equal(shown(), '2026-12-10')
    store.shift('day', 3)
    route.path = '/planner/daily'
    assert.equal(shown(), '2026-12-10', '주소의 날짜가 같아도 보기가 바뀌면 다시 연다')
    route.path = '/diary'; route.query = { date: '2026-12-01' }
    assert.equal(shown(), '2026-12-10')
    route.query = { date: 'x' }; route.path = '/planner/weekly'
    assert.equal(shown(), '2026-12-10', '날짜가 아니면 무시한다')
  } finally { scope.stop() }
})

test('일간: 새벽 2시에도 지금 선이 전날 시간표에 있다. 계정 시간대가 브라우저와 다르면 그 시간대의 날짜와 시각이다(DEC-163)', async () => {
  const previous = process.env.TZ
  process.env.TZ = 'Asia/Seoul'
  try {
    boundary.state.startHour = 4
    at(NEXT, '02:00')
    // 서울 12-19 02:00은 뉴욕 12-18 12:00이다
    for (const [timeZone, minutes] of [['', 26 * 60], ['America/New_York', 12 * 60], ['Asia/Tokyo', 26 * 60]]) {
      boundary.state.timeZone = timeZone
      store.goToday()
      const { vm } = await mount('views/planner/PlannerDailyView.vue', {}, '/planner/daily')
      assert.equal(vm.reviewDate, DAY, timeZone)
      assert.equal(vm.nowMin, minutes, timeZone)
      assert.equal((await mount('views/home/HomeView.vue')).vm.date, DAY, timeZone)
    }
  } finally {
    if (previous === undefined) delete process.env.TZ
    else process.env.TZ = previous
  }
})

test('주간·월간·연간: 오늘 칸과 진행 중인 달이 하루 시작 시각을 따른다', async () => {
  boundary.state.startHour = 4
  at('2027-01-01', '02:00'); store.goToday()
  const cells = (html) => [...html.matchAll(/<div [^>]*class="[^"]*\btoday\b[^"]*"[^>]*>([\s\S]*?)<\/b>/g)].map(([, inner]) => inner.replace(/<[^>]+>/g, ' ').trim())
  const week = plain(await render('views/planner/PlannerWeeklyView.vue'))
  assert.match(cells(week)[0], /^목 · 오늘\s+31$/)
  const month = plain(await render('views/planner/PlannerMonthlyView.vue'))
  assert.deepEqual(cells(month), ['31'])
  const year = plain(await render('views/planner/PlannerYearlyView.vue'))
  assert.match(year, /<li [^>]*aria-current="date"[^>]*><span[^>]*>12월/)
})

test('템플릿을 오늘에 넣기: 하루 시작 시각을 안 뒤 그 하루의 날짜로 보낸다', async () => {
  const { session } = await load('features/auth/session.js')
  const original = globalThis.fetch, sent = []
  let answer
  const reply = (data) => new Response(JSON.stringify({ success: true, data }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  globalThis.fetch = async (url, options) => {
    const { pathname } = new URL(String(url), 'http://x')
    if (pathname === '/api/user/profile') { await new Promise((resolve) => { answer = resolve }); return reply({ nickname: 'n', timeZone: 'Asia/Seoul', extra: { dayStartHour: 4 } }) }
    if (pathname.endsWith('/apply')) sent.push(JSON.parse(options.body))
    return reply([])
  }
  try {
    at(NEXT, '02:00', '+09:00') // 프로필의 계정 시간대(서울) 새벽 2시
    session.accessToken = 't'; session.userId = 'u-template'
    const { vm } = await mount('views/planner/PlannerTemplatesView.vue')
    const done = vm.applyToday({ id: 't1', title: '세트', blocks: [] })
    for (let i = 0; i < 20 && !answer; i++) await new Promise((resolve) => setImmediate(resolve))
    answer()
    await done
    assert.deepEqual(sent, [{ date: DAY }])
  } finally { session.userId = ''; session.accessToken = ''; await new Promise((resolve) => setImmediate(resolve)); globalThis.fetch = original }
})

test('새벽에 전날의 하루 마무리를 열면 메뉴의 현재 위치도 오늘이다', async () => {
  boundary.state.startHour = 4
  at(NEXT, '02:00')
  const place = async (date) => (await mount('shell/AppNav.vue', {}, '/planner/daily?date=' + date)).vm.current
  assert.equal(await place(DAY), 'today')
  assert.equal(await place(NEXT), 'planner')
})

test('템플릿을 오늘에 넣기: 계정 정보를 못 읽었으면 다시 읽고, 그래도 모르면 날짜를 어림해 보내지 않는다', async () => {
  const { session } = await load('features/auth/session.js')
  const original = globalThis.fetch, sent = []
  let broken = true
  const reply = (data) => new Response(JSON.stringify({ success: true, data }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  globalThis.fetch = async (url, options) => {
    const { pathname } = new URL(String(url), 'http://x')
    if (pathname === '/api/user/profile') { if (broken) throw new TypeError('Failed to fetch'); return reply({ nickname: 'n', timeZone: 'Asia/Seoul', extra: { dayStartHour: 4 } }) }
    if (pathname.endsWith('/apply')) sent.push(JSON.parse(options.body))
    return reply([])
  }
  try {
    at(NEXT, '02:00', '+09:00') // 프로필의 계정 시간대(서울) 새벽 2시
    session.accessToken = 't'; session.userId = 'u-template-2'
    const { vm } = await mount('views/planner/PlannerTemplatesView.vue'), template = { id: 't1', title: '세트', blocks: [] }
    await vm.applyToday(template)
    assert.deepEqual(sent, [])
    assert.match(vm.failure, /계정 정보를 불러오지 못해/)
    broken = false
    const first = vm.applyToday(template)
    assert.equal(vm.applying, 't1')
    await Promise.all([first, vm.applyToday(template)])
    assert.deepEqual([sent, vm.failure, vm.applying], [[{ date: DAY }], '', ''], '기다리는 동안 다시 눌러도 한 번만 넣는다')
  } finally { session.userId = ''; session.accessToken = ''; await new Promise((resolve) => setImmediate(resolve)); globalThis.fetch = original }
})

test('고른 날짜는 플래너를 떠나거나 계정이 바뀌면 남지 않고, 플래너 안에서 화면을 옮기면 유지된다(IMP-066 (3))', async () => {
  const { session } = await load('features/auth/session.js')
  const original = globalThis.fetch
  globalThis.fetch = async () => new Response(JSON.stringify({ success: true, data: [] }), { status: 200 })
  const route = reactive({ path: '/planner/daily' }), scope = effectScope()
  try {
    at(NEXT, '10:00'); store.goToday()
    scope.run(() => store.forgetDateOnLeave(route))
    store.openDate('2026-12-01')
    for (const path of ['/planner/weekly', '/planner/monthly', '/planner/yearly', '/planner', '/planner/daily']) {
      route.path = path; await nextTick()
      assert.equal(shown(), '2026-12-01', path)
    }
    route.path = '/tasks'; await nextTick()
    assert.equal(shown(), NEXT, '다른 화면으로 나가면 오늘로 돌아간다')
    // 로그아웃 상태에서 로그인(세션 복원)은 주소로 연 날짜를 지우지 않는다
    store.openDate('2026-12-01'); session.userId = 'planner-a'
    assert.equal(shown(), '2026-12-01')
    session.userId = ''
    assert.equal(shown(), NEXT, '계정이 바뀌면 앞 계정이 고른 날짜를 남기지 않는다')
    // 셸 밖 화면(로그인·약관)에서는 내비게이션이 사라진다. 늘 떠 있는 App이 경로를 지켜본다
    assert.match(readFileSync(new URL('../src/App.vue', import.meta.url), 'utf8'), /forgetDateOnLeave\(route\)/)
    assert.doesNotMatch(readFileSync(new URL('../src/shell/AppNav.vue', import.meta.url), 'utf8'), /forgetDateOnLeave/)
  } finally { scope.stop(); session.userId = ''; globalThis.fetch = original }
})

test('일간: 할 일을 읽는 중이거나 못 읽었으면 없다고 말하지 않고, 실패하면 다시 시도할 수 있다(IMP-066 (4))', async () => {
  const { session } = await load('features/auth/session.js')
  const original = globalThis.fetch
  const settle = async () => { for (let i = 0; i < 10; i++) await new Promise((resolve) => setTimeout(resolve, 1)) }
  const reply = (status) => new Response(JSON.stringify({ success: status < 400, data: [], message: '실패' }), { status, headers: { 'Content-Type': 'application/json' } })
  const view = async (tasks) => {
    globalThis.fetch = async (url) => (new URL(String(url), 'http://x').pathname === '/api/tasks' ? tasks() : reply(200))
    session.accessToken = 't'; session.userId = 'planner-tasks-' + Math.random(); await settle()
    try { return plain(await render('views/planner/PlannerDailyView.vue', {}, '/planner/daily')) } finally { session.userId = ''; session.accessToken = ''; await settle() }
  }
  try {
    const failed = await view(() => reply(500))
    assert.doesNotMatch(failed, /할 일이 없어요/)
    assert.match(failed, /할 일을 불러오지 못했어요<\/p><button[^>]*>다시 시도</)
    const loading = await view(() => new Promise(() => {}))
    assert.doesNotMatch(loading, /할 일이 없어요/)
    assert.match(loading, /할 일을 불러오는 중이에요/)
    assert.match(await view(() => reply(200)), /할 일이 없어요/)
  } finally { globalThis.fetch = original }
})
