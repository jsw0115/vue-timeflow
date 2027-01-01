// 통계 보드 포틀릿과 갓생 리포트가 고른 기간의 실제 기록만 보이는지, 점수·골든타임 기준이 맞는지 확인한다(FD-41).
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { createMemoryHistory, createRouter } from 'vue-router'
import { h } from 'vue'
import { drawn, load, startSsr, stopSsr } from './helpers/ssr.mjs'

const originalFetch = globalThis.fetch
let lib, session, db
before(async () => {
  await startSsr()
  lib = await load('features/stats/godlife.mjs')
  ;({ session } = await load('features/auth/session.js'))
})
after(async () => { globalThis.fetch = originalFetch; await stopSsr() })

const BOARD = 'views/stats/StatsBoardView.vue'
const REPORT = 'views/stats/StatsGodlifeView.vue'
const settle = async () => { for (let i = 0; i < 40; i++) await new Promise(setImmediate) }
const stats = (from, to, extra = {}) => ({
  from, to, timeZone: 'Asia/Seoul', dayStartHour: 0, plannedMinutes: 0, actualMinutes: 0, focusMinutes: 0, completedTasks: 0, totalTasks: 0,
  categories: [], ...extra, sources: { planned: [], actual: [], focus: [], tasks: [], ...extra.sources },
})
const row = (date, minutes) => ({ kind: 'recording', id: date, recordId: date, title: '', date, minutes })
const day = (date, status) => ({ date, status, completed: status === 'done' })
const record = (from, to, extra = {}) => ({ state: 'COMPLETED', startedAt: from, endedAt: to, ...extra })

test('루틴 달성률은 루틴마다 완료÷(완료+놓침)이고 쉬는 날·아직 안 지난 날·기간 밖은 뺀다', () => {
  const histories = [
    { id: 'a', title: '가', items: [day('2026-12-20', 'missed'), day('2026-12-21', 'done'), day('2026-12-22', 'missed'), day('2026-12-23', 'skipped'), day('2026-12-27', 'pending')] },
    { id: 'b', title: '나', items: [day('2026-12-21', 'done')] },
    { id: 'c', title: '다', items: [day('2026-12-27', 'pending'), day('2026-12-22', 'skipped')] },
  ]
  assert.deepEqual(lib.routineRates(histories, '2026-12-21', '2026-12-27').map((r) => [r.id, r.done, r.missed, r.rate]), [['b', 1, 0, 1], ['a', 1, 1, 0.5]])
  assert.equal(lib.allDone(histories, '2026-12-21', '2026-12-21'), true)
  assert.equal(lib.allDone(histories, '2026-12-21', '2026-12-27'), false)
  assert.equal(lib.allDone(histories, '2026-12-23', '2026-12-23'), false, '쉬는 날뿐이면 달성한 것이 없다')
})

const full = stats('2026-12-21', '2026-12-27', { totalTasks: 2, completedTasks: 1, focusMinutes: 450, sources: { focus: [row('2026-12-21', 450)] } })
const half = [{ id: 'a', title: '가', items: [day('2026-12-21', 'done'), day('2026-12-22', 'missed')] }]

test('점수: 비중 40·35·25, 주간 집중 목표 900분, 자료 없는 항목은 빼고 100점을 다시 계산하지 않는다', () => {
  const score = lib.godlifeScore(full, half)
  assert.deepEqual([score.routine, score.task, score.focus, score.total, score.missing], [20, 18, 13, 51, []])
  assert.equal(lib.godlifeScore(full, half, lib.FOCUS_WEEKS.month).focus, 3)
  assert.equal(lib.godlifeScore({ ...full, focusMinutes: 5000 }, half).focus, 25)
  const some = lib.godlifeScore({ ...full, totalTasks: 0, completedTasks: 0 }, half)
  assert.deepEqual([some.task, some.total, some.missing], [null, 33, ['task']])
  const none = lib.godlifeScore(stats('2026-12-21', '2026-12-27'), [])
  assert.deepEqual([none.total, none.missing], [null, ['routine', 'task', 'focus']])
  // 셀 자료가 있는데 하나도 못 했으면 0점이지 "기록 없음"이 아니다
  assert.equal(lib.godlifeScore({ ...full, completedTasks: 0 }, half).task, 0)
  assert.equal(lib.scoreChange(score, { total: 60, missing: [] }), -9)
  assert.equal(lib.scoreChange(score, some), null, '빠진 항목이 다르면 비교하지 않는다')
  assert.equal(lib.scoreChange(none, none), null)
})

test('시각별 분: 하루 시작 4시·계정 시간대로 자르고 일시정지와 기간 밖, 끝나지 않은 기록은 뺀다', () => {
  const range = { from: '2026-12-21', to: '2026-12-27', timeZone: 'Asia/Seoul', dayStartHour: 4 }
  const result = lib.hourTotals([
    // 서울 12-21 03:30~05:00. 4시 전 30분은 지난주다
    record('2026-12-20T18:30:00Z', '2026-12-20T20:00:00Z'),
    // 서울 12-28 03:00~04:30. 4시 뒤 30분은 다음 주다. 03:00대는 12-27의 하루다
    record('2026-12-27T18:00:00Z', '2026-12-27T19:30:00Z'),
    // 서울 12-22 09:50~10:30, 10:00~10:20 일시정지
    record('2026-12-22T00:50:00Z', '2026-12-22T01:30:00Z', { pauses: [{ from: '2026-12-22T01:00:00Z', to: '2026-12-22T01:20:00Z' }] }),
    record('2026-12-23T00:00:00Z', null, { state: 'RUNNING' }),
  ], range)
  assert.deepEqual(result.minutes.map((m, h) => [h, m]).filter(([, m]) => m), [[3, 60], [4, 60], [9, 10], [10, 10]])
  assert.deepEqual([result.total, result.days], [140, 3])
})

test('골든타임은 기록한 날 3일, 합계 180분부터 말한다', () => {
  const minutes = Array(24).fill(0); minutes[9] = 100; minutes[14] = 100
  assert.equal(lib.goldenHour({ minutes, days: 3, total: 180 }), 9)
  assert.equal(lib.goldenHour({ minutes, days: 2, total: 500 }), null)
  assert.equal(lib.goldenHour({ minutes, days: 7, total: 179 }), null)
})

test('가장 긴 연속 기록은 달과 해를 걸쳐 센다', () => {
  assert.equal(lib.longestRun([]), 0)
  assert.equal(lib.longestRun(['2027-01-01', '2026-12-31', '2026-12-31', '2027-01-02', '2027-01-05']), 3)
})

/** 주소 앞부분이 맞는 응답을 돌려주는 가짜 서버. 값이 함수면 그 결과(Promise 가능)를 쓴다 */
function serve(routes) {
  const asked = []
  db = routes
  globalThis.fetch = async (url) => {
    const path = String(url).replace(/^[a-z]+:\/\/[^/]+/, '')
    asked.push(path)
    const key = Object.keys(db).find((prefix) => path.startsWith(prefix))
    let data = key === undefined ? undefined : db[key]
    if (typeof data === 'function') data = await data(path)
    const status = data === undefined ? 500 : 200
    return new Response(JSON.stringify({ success: status < 400, data, message: '안내' }), { status })
  }
  return asked
}
const week = stats('2026-12-21', '2026-12-27', {
  actualMinutes: 690, focusMinutes: 450, totalTasks: 1, completedTasks: 1,
  categories: [{ category: '업무', plannedMinutes: 120, actualMinutes: 420 }, { category: '휴식', plannedMinutes: 0, actualMinutes: 180 }, { category: '독서', plannedMinutes: 60, actualMinutes: 90 }],
  sources: { actual: [row('2026-12-21', 420), row('2026-12-22', 180), row('2026-12-23', 90)], focus: [row('2026-12-21', 450)], tasks: [{ id: 't', date: '2026-12-25', done: true }] },
})
const lastWeek = stats('2026-12-14', '2026-12-20', { totalTasks: 2, completedTasks: 1, focusMinutes: 900, sources: { focus: [row('2026-12-14', 900)] } })
const month = stats('2026-12-01', '2026-12-31', { actualMinutes: 60, categories: [{ category: '공부', plannedMinutes: 0, actualMinutes: 60 }], sources: { actual: [row('2026-12-02', 60)] } })
const routines = { items: [{ id: 'r1', title: '우리집 루틴', version: 1 }], total: 1 }
const history = { items: [day('2026-12-14', 'done'), day('2026-12-21', 'done'), day('2026-12-22', 'missed')] }
const records = [
  record('2026-12-21T00:00:00Z', '2026-12-21T02:00:00Z'),
  record('2026-12-22T00:00:00Z', '2026-12-22T01:00:00Z'),
  record('2026-12-23T00:00:00Z', '2026-12-23T01:00:00Z'),
]
const server = (over = {}) => serve({
  '/api/stat/dashboard?range=week': week,
  '/api/stat/dashboard?range=month': month,
  '/api/stat/dashboard?range=year': stats('2026-01-01', '2026-12-31'),
  '/api/stat/plan-actual?from=2026-12-14&to=2026-12-20': lastWeek,
  '/api/routine-records?': routines,
  '/api/routine-records/r1/history': history,
  '/api/planner/recordings': records,
  ...over,
})
const signIn = (userId = 'u1') => Object.assign(session, { accessToken: 'a', refreshToken: 'r', userId })
// 로그인 버튼이 어디로 가는지 보려고 TbButton만 링크 모양으로 그린다
const buttons = { install: (app) => app.component('TbButton', { props: ['to'], setup: (props, { slots }) => () => h('a', { to: props.to }, slots.default?.()) }) }
const loginLink = (view) => view.find('a').find((a) => a.to === '/auth/login')
async function open(file) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }] })
  await router.push('/')
  const view = await drawn(file, {}, ['AppIcon', 'HelpPopover', 'RouterLink', 'TbModal', 'PageActions'], [router, buttons])
  await settle()
  return { ...view, vm: view.app._instance.setupState, close: () => { view.app.unmount(); session.userId = null } }
}

test('갓생 리포트: 내 기록으로 점수·지난주 차이·골든타임·뱃지를 보이고 예시 값이 없다', async () => {
  signIn(); const asked = server()
  const view = await open(REPORT)
  // 이번 주 20+35+13=68, 지난주 40+18+25=83
  assert.equal(view.vm.total, 68)
  assert.match(view.text(), /지난주 대비 -15점/)
  assert.match(view.text(), /2026-12-21 ~ 2026-12-27/)
  assert.match(view.text(), /9시에 기록이 가장 많았어요/)
  assert.match(view.text(), /주간 집중 목표는 900분/)
  assert.match(view.text(), /업무 카테고리의 할 일·루틴·집중 시간은 점수에 들어가요/)
  // 주간 메일 카드는 보이지 않는다(DEC-337)
  assert.doesNotMatch(view.text(), /메일/)
  assert.doesNotMatch(view.text(), /예시|MVP|12일 연속|82/)
  // 뱃지는 고른 기간으로 판단한다. 이번 주: 3일 연속·아침형(모두 9~11시), 놓친 루틴이 있어 모두 완료는 아니다
  assert.match(view.text(), /획득 뱃지 2\/3/)
  assert.ok(asked.includes('/api/routine-records/r1/history?from=2026-12-14&to=2026-12-27'), '이번 주는 지난주 이력까지 읽는다')
  view.vm.range = '지난주'; await settle()
  assert.equal(view.vm.total, 83)
  assert.match(view.text(), /획득 뱃지 1\/3/)
  assert.doesNotMatch(view.text(), /지난주 대비/)
  view.vm.range = '이번 달'; await settle()
  assert.match(view.text(), /2026-12-01 ~ 2026-12-31/)
  assert.doesNotMatch(view.text(), /지난주 대비/)
  view.close()
})

test('갓생 리포트: 빠진 항목은 0점 대신 "기록 없음"으로 알리고, 빠진 항목이 다르면 지난주와 비교하지 않는다', async () => {
  signIn(); server({ '/api/stat/dashboard?range=week': { ...week, totalTasks: 0, completedTasks: 0 } })
  const view = await open(REPORT)
  assert.equal(view.vm.total, 33)
  assert.match(view.text(), /할 일 완료 기록이 없어 점수에서 빠졌어요/)
  assert.match(view.text(), /기록 없음/)
  assert.doesNotMatch(view.text(), /지난주 대비/)
  view.close()
})

test('갓생 리포트: 아무 자료도 없으면 점수와 골든타임을 지어내지 않는다', async () => {
  signIn(); server({ '/api/stat/dashboard?range=week': stats('2026-12-21', '2026-12-27'), '/api/stat/plan-actual?from=2026-12-14&to=2026-12-20': stats('2026-12-14', '2026-12-20'), '/api/routine-records?': { items: [], total: 0 }, '/api/planner/recordings': [] })
  const view = await open(REPORT)
  assert.equal(view.vm.total, null)
  assert.equal(view.find('strong').length, 0)
  assert.match(view.text(), /이 기간에 끝낸 실제 기록이 없어요/)
  assert.doesNotMatch(view.text(), /지난주 대비|가장 많았어요/)
  view.close()
})

test('갓생 리포트: 루틴 이력을 못 읽으면 "기록 없음"이 아니라 오류와 다시 시도를 보인다', async () => {
  signIn(); server({ '/api/routine-records/r1/history': undefined })
  const view = await open(REPORT)
  assert.doesNotMatch(view.text(), /기록 없음/)
  const retry = view.find('button').find((b) => b.text === '다시 시도')
  assert.ok(retry)
  server()
  retry.on.click(); await settle()
  assert.equal(view.vm.total, 68)
  view.close()
})

test('갓생 리포트: 로그아웃이면 로그인 안내만, 늦게 온 앞 기간과 앞 계정의 값은 버린다', async () => {
  session.userId = null
  const asked = server()
  let view = await open(REPORT)
  assert.match(view.text(), /로그인하면/)
  assert.doesNotMatch(view.text(), /점수 구성|골든 타임 존/)
  assert.ok(loginLink(view))
  assert.equal(asked.length, 0)
  view.close()

  let release
  signIn(); server({ '/api/stat/dashboard?range=week': () => new Promise((resolve) => { release = () => resolve(week) }) })
  view = await open(REPORT)
  view.vm.range = '이번 달'; await settle()
  assert.match(view.text(), /2026-12-01 ~ 2026-12-31/)
  release(); await settle()
  assert.match(view.text(), /2026-12-01 ~ 2026-12-31/)
  server({ '/api/stat/dashboard?range=month': () => new Promise(() => {}) })
  signIn('u2'); await settle()
  assert.doesNotMatch(view.text(), /2026-12-01/)
  assert.match(view.text(), /불러오는 중/)
  view.close()
})

async function openBoard() {
  const { statsState, statsTemplateFor } = await load('store/statsPortlets.js')
  statsState.portlets = statsTemplateFor().map((p) => ({ ...p, visible: true }))
  return open(BOARD)
}

test('통계 보드: 모든 포틀릿이 고른 기간의 내 기록을 보인다', async () => {
  const { donutBackground, groupSlices, REST_STRIPE } = await load('design-system/donut.mjs')
  signIn(); const asked = server()
  const view = await openBoard()
  const slices = groupSlices([{ label: '업무', value: 420 }, { label: '휴식', value: 180 }, { label: '독서', value: 90 }])
  const donut = view.find('div').find((el) => el.class === 'donut')
  assert.equal(donut.style.background, donutBackground(slices))
  assert.ok(donut.style.background.includes(REST_STRIPE))
  assert.deepEqual(view.find('i').map((el) => el.style?.background).filter(Boolean), slices.map((s) => s.mark))
  const text = view.text()
  assert.match(text, /계획 2시간 · 실제 기록 7시간/)
  assert.match(text, /우리집 루틴/)
  assert.match(text, /50%/)
  assert.match(text, /9시에 기록이 가장 많았어요/)
  assert.match(text, /68/)
  // 차트는 요약 aria-label과 눈으로도 펼쳐 볼 수 있는 값 목록을 함께 둔다(DESIGN.md §8)
  const labels = view.find('div').filter((el) => el.role === 'img').map((el) => el['aria-label'])
  assert.equal(labels.length, 4)
  for (const label of labels) assert.match(label, / · (합계 |\d+개)/)
  assert.equal(view.find('details').length, 4)
  assert.match(text, /집중 시간 7시간 30분 \/ 목표 15시간/)
  assert.doesNotMatch(text, /시연|예시|물 2L|(?<!추)이월/) // '집중 시간 추이' 뒤의 요일 '월'은 이월이 아니다
  assert.ok(asked.includes('/api/routine-records/r1/history?from=2026-12-21&to=2026-12-27'))

  view.vm.range = '이번 달'; await settle()
  assert.match(view.text(), /목표 60시간/)
  assert.ok(asked.includes('/api/routine-records/r1/history?from=2026-12-01&to=2026-12-31'))
  assert.equal(view.find('div').find((el) => el.class === 'donut').style.background, donutBackground(groupSlices([{ label: '공부', value: 60 }])))
  assert.doesNotMatch(view.text(), /계획 2시간 · 실제 기록 7시간|독서/)

  view.vm.range = '올해'; await settle()
  assert.match(view.text(), /이 기간에 실제 기록이 없어요/)
  assert.match(view.text(), /목표 780시간/)
  assert.equal(view.find('div').find((el) => el.class === 'donut'), undefined)
  view.close()
})

test('통계 보드: 로그아웃은 안내만, 계정이 바뀌면 앞 값을 바로 비우고, 모르는 저장 ID는 버린다', async () => {
  session.userId = null; const asked = server()
  let view = await openBoard()
  assert.match(view.text(), /로그인하면/)
  assert.equal(view.find('section').length, 1)
  assert.ok(loginLink(view))
  assert.equal(asked.length, 0)
  view.close()

  signIn(); server()
  view = await openBoard()
  server({ '/api/stat/dashboard?range=week': () => new Promise(() => {}) })
  signIn('u2'); await settle()
  assert.doesNotMatch(view.text(), /우리집 루틴|7시간/)
  assert.match(view.text(), /불러오는 중/)
  view.close()

  globalThis.localStorage = { getItem: () => JSON.stringify([{ id: 'gone', visible: true }, { id: 'streak', visible: true }]), setItem() {}, removeItem() {} }
  try {
    const { statsState } = await import('../src/store/statsPortlets.js?unknown')
    assert.ok(statsState.portlets.every((p) => p.id !== 'gone'))
    assert.equal(statsState.portlets[0].id, 'streak')
  } finally { delete globalThis.localStorage }
})

test('골든타임·아침형은 초 단위까지 더한 뒤 분으로 버린다(시각 칸마다 버리지 않는다)', async () => {
  const straddle = ['21', '22', '23'].map((d) => record(`2026-12-${d}T09:00:30+09:00`, `2026-12-${d}T10:00:30+09:00`))
  const range = { from: '2026-12-21', to: '2026-12-27', timeZone: 'Asia/Seoul' }
  const totals = lib.hourTotals(straddle, range)
  assert.equal(totals.total, 180)
  assert.equal(lib.goldenHour(totals), 9)
  // 오전 180분, 오후 180분: 정확히 절반이면 아침형이다
  const afternoon = ['21', '22', '23'].map((d) => record(`2026-12-${d}T13:00:00+09:00`, `2026-12-${d}T14:00:00+09:00`))
  signIn(); server({ '/api/planner/recordings': [...straddle, ...afternoon] })
  const view = await open(REPORT)
  assert.match(view.text(), /획득 뱃지 2\/3/)
  view.close()
})

test('통계 보드: 1%가 안 되는 분류는 0%가 아니라 "1% 미만"이다(월간 플래너와 같은 표기)', async () => {
  signIn(); server({ '/api/stat/dashboard?range=week': { ...week, actualMinutes: 1000, categories: [{ category: '업무', plannedMinutes: 0, actualMinutes: 998 }, { category: '독서', plannedMinutes: 0, actualMinutes: 2 }] } })
  const view = await openBoard()
  assert.match(view.text(), /독서 1% 미만/)
  view.close()
})
