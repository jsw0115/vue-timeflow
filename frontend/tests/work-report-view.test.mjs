// 업무 리포트 화면(설계 5-2·6·11-2~11-6): 탭 4개, 주간보고 글과 계획, 공수·단가, 실적 분류, 점검, 계정·기간이 바뀔 때의 늦은 응답을 검사한다.
// 한계: 가짜 DOM이 없어 포커스 이동·표 쌓기·눌림 영역은 브라우저에서 확인한다. 상태는 effectScope에서 만들고 패널은 SSR 문자열로 본다.
import test, { before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { effectScope, nextTick } from 'vue'
import { startSsr, stopSsr, load, render, mount, drawn } from './helpers/ssr.mjs'
import { renderWeekly, DEFAULT_TEMPLATE } from '../src/features/work/weeklyReport.mjs'
import { renderCost } from '../src/features/work/costReport.mjs'
import { classify } from '../src/features/work/classify.mjs'
import { summarize, taskKey } from '../src/features/work/workSummary.mjs'

const DIR = new URL('../src/components/workreport/', import.meta.url)
const read = (file) => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
const TODAY = '2026-12-23', W = '2026-12-14', NEXT = '2026-12-21'
const NAMES = { a: 'A프로젝트', b: 'B프로젝트' }
const item = (projectId, title, over = {}) => ({ id: `${projectId}-${title}`, projectId, projectName: NAMES[projectId], sub: '', title, details: [], status: 'done', excluded: false, ...over })
const log = (date, items, over = {}) => ({ date, items, shares: [], ...over })
const plan = (id, title, over = {}) => ({ id, projectId: 'a', projectName: 'A프로젝트', sub: '', title, state: 'todo', carried: 0, ...over })

// ── 가짜 서버: 기록마다 version을 확인하고, hold가 있으면 답을 붙잡는다 ──
let logs, leaves, holidays, holidayYears, store, calls, hold, broken
const LEGACY = '비번 abc123!'
beforeEach(async () => {
  logs = [
    log('2026-12-14', [item('a', '목록 화면 구현', { sub: '예약', details: ['검색 조건 반영'] })]),
    log('2026-12-15', [item('a', '목록 화면 구현', { sub: '예약' }), item('b', '설정 화면 정리')]),
    log('2026-12-16', [item('b', '설정 화면 정리', { details: ['응답 속도 확인 예정', LEGACY] })]),
  ]
  leaves = []; holidays = []; holidayYears = [2026]; store = {}; calls = []; hold = null; broken = new Set()
  const { session } = await load('features/auth/session.js')
  const { dayBoundary } = await load('features/records/dayBoundary.mjs')
  dayBoundary.today = () => TODAY
  Object.assign(session, { userId: 'user-1', nickname: '홍길동', accessToken: 't' })
  localStorage.clear()
  await dayBoundary.settled()
  calls.length = 0
})
const reply = (status, data, message = '') => ({ status, ok: status < 400, json: async () => ({ success: status < 400, data, message }) })
globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
  const { pathname, searchParams } = new URL(String(url), 'http://test')
  const sent = body ? JSON.parse(body) : undefined
  calls.push({ method, path: pathname, query: Object.fromEntries(searchParams), body: sent })
  if (hold && method === 'GET') await hold(pathname, searchParams)
  if (broken.has(pathname)) return reply(broken.status ?? 500, null, '')
  if (pathname === '/api/user/profile') return reply(200, { nickname: '홍길동', timeZone: 'Asia/Seoul', extra: {} })
  if (pathname === '/api/work/days') {
    const from = searchParams.get('from'), to = searchParams.get('to')
    return reply(200, { logs: logs.filter((entry) => entry.date >= from && entry.date <= to), leaves, holidays, holidayYears })
  }
  if (!pathname.startsWith('/api/work/') || pathname.includes('/wbs/')) return reply(200, { items: [], total: 0 })
  const saved = store[pathname] ?? null
  if (method === 'DELETE') { if (saved && String(saved.version) !== searchParams.get('version')) return reply(409, null); delete store[pathname]; return { status: 204, ok: true } }
  if (method === 'PUT') {
    if ((saved?.version ?? undefined) !== sent.version) return reply(409, null)
    return reply(200, (store[pathname] = { ...sent, id: 'r', version: (saved?.version ?? 0) + 1 }))
  }
  if (pathname.startsWith('/api/work/weeks/')) {
    const monday = pathname.slice(-10)
    const previous = Object.entries(store).filter(([key]) => key.startsWith('/api/work/weeks/') && key.slice(-10) < monday).sort().pop()?.[1] ?? null
    return reply(200, { plan: saved, previous })
  }
  return reply(200, saved)
}
const puts = () => calls.filter((call) => call.method !== 'GET')
const flush = async () => { for (let n = 0; n < 12; n++) { await new Promise((done) => setImmediate(done)); await nextTick() } }
const scopes = []
async function make(name, ...args) {
  const { apiRequest } = await load('features/auth/apiRequest.js')
  const { createWorkDaysClient } = await load('features/work/workDaysClient.mjs')
  const mod = await load(`components/workreport/${name}.mjs`)
  const scope = effectScope(); scopes.push(scope)
  const value = scope.run(() => mod[name](createWorkDaysClient(apiRequest), ...args))
  return Object.assign(value, { $stop: () => scope.stop() })
}
async function weekly(date = W) { const w = await make('useWeekly'); await w.load(date); return w }
async function period(from = '2026-12-01', to = '2026-12-18') { const p = await make('usePeriod', 'user-1'); await p.setRange(from, to); return p }
const records = () => make('useRecords')
const panel = (name, props) => render(`components/workreport/${name}.vue`, props)
const answer = async (value) => { const { confirmState } = await load('design-system/components/tbConfirm.js'); assert.equal(confirmState.open, true, '확인 창이 열려야 한다'); confirmState.resolve(value) }
const text = (html) => html.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/\s+/g, ' ')
const wbs = async (nodes) => { const { wbsStore } = await load('store/wbs.js'); await flush(); Object.assign(wbsStore.state, { items: nodes, loaded: true, loading: false, error: null }) }

before(startSsr)
after(async () => { scopes.forEach((scope) => scope.stop()); await stopSsr() })

// ── 화면 ──
test('로그아웃이면 업무 요청 없이 로그인 안내만 보인다', async () => {
  const { session } = await load('features/auth/session.js')
  Object.assign(session, { userId: undefined, nickname: undefined, accessToken: undefined })
  const html = await render('views/work/WorkReportView.vue')
  assert.match(text(html), /로그인하면 업무일지로/)
  assert.doesNotMatch(html, /role="tab"|예시/)
  await flush()
  assert.deepEqual(calls.filter((call) => /work\/(days|weeks|rates|classify|report)/.test(call.path)), [])
})

test('시연 숫자와 인라인 style이 없고 탭 4개와 프로젝트 보고서 패널이 있다', async () => {
  const view = read('views/work/WorkReportView.vue')
  assert.doesNotMatch(view, /PERIODS = \[|412|1960|64800|타임바 리뉴얼|style="/)
  assert.match(view, /v-else :key="session\.userId">\s*<WorkReportTabs \/>\s*<ProjectReportPanel \/>/)
  const html = await render('views/work/WorkReportView.vue')
  assert.deepEqual([...html.matchAll(/role="tab"[^>]*>([^<]+)</g)].map(([, label]) => label), ['주간보고', '공수', '실적', '점검'])
  assert.match(html, /id="project-report-title"/)
  for (const file of readdirSync(DIR)) {
    const source = readFileSync(new URL(file, DIR), 'utf8')
    assert.doesNotMatch(source, /\sstyle="|:style="|#[0-9a-f]{6}\b/i, file)
    assert.match(source.replace(/^(<script[^>]*>|<!--)\s*/, ''), /^(\/\/ )?.*[가-힣]/, `${file}: 첫머리 한국어 설명`)
  }
})

// ── 주간보고 ──
test('미리보기는 모듈이 만든 글 그대로이고 이름은 계정 표시 이름이다', async () => {
  const w = await weekly()
  const days = { logs, leaves, holidays, holidayYears }
  const summary = summarize({ ...days, from: W, to: '2026-12-20', today: TODAY })
  const expected = renderWeekly({ template: null, name: '홍길동', weekStart: W, logs, summary, nextPlan: w.next.state.draft.items })
  assert.equal(w.text, expected.text)
  assert.match(w.text, /^\[ 업무보고 12\.18 \] 홍길동\n12월 3주차/)
  assert.doesNotMatch(w.text, /abc123/)
  const html = await panel('WeeklyPanel', { weekly: w })
  assert.match(text(html), /비밀번호로 보이는 1줄을 글에서 뺐어요/)
  assert.match(text(html), /미확인 2일/)
  assert.match(text(html), /비율 필요 1일/)
  assert.deepEqual(calls.filter((call) => call.path === '/api/work/days').map((call) => call.query), [{ from: '2026-10-19', to: '2026-12-20' }])
})

test('이번 주 계획의 상태를 바꿔 저장하고, 끝낸 일은 저장하지 않은 차주 계획에서 빠진다', async () => {
  store[`/api/work/weeks/${W}`] = { id: W, date: W, version: 1, items: [plan('p1', '목록 정리'), plan('p2', '문서 정리', { carried: 2 })] }
  const w = await weekly()
  assert.deepEqual(w.next.state.draft.items.map((entry) => entry.title), ['목록 정리', '문서 정리'])
  const html = await panel('WeeklyPanel', { weekly: w })
  assert.match(text(html), /이월 2회/)
  assert.match(html, /<option value="hold"[^>]*>보류</)
  w.current.state.draft.items[0].state = 'done'
  assert.equal(w.current.state.dirty, true)
  await w.current.save()
  assert.deepEqual(puts(), [{ method: 'PUT', path: `/api/work/weeks/${W}`, query: {}, body: { date: W, version: 1, items: [plan('p1', '목록 정리', { state: 'done' }), plan('p2', '문서 정리', { carried: 2 })] } }])
  assert.equal(w.current.state.dirty, false)
  assert.deepEqual(w.next.state.draft.items.map((entry) => [entry.title, entry.carried]), [['문서 정리', 3]])
  assert.doesNotMatch(w.text, /목록 정리/)
})

test('저장이 409면 적던 계획을 지우지 않고 최신 내용과 비교한 뒤 고른다', async () => {
  store[`/api/work/weeks/${W}`] = { id: W, date: W, version: 1, items: [plan('p1', '목록 정리')] }
  const w = await weekly()
  store[`/api/work/weeks/${W}`] = { id: W, date: W, version: 2, items: [plan('p1', '다른 곳에서 고침')] }
  w.current.state.draft.items[0].state = 'hold'
  assert.equal(await w.current.save(), false)
  assert.equal(w.current.state.draft.items[0].state, 'hold')
  const html = text(await panel('WeeklyPanel', { weekly: w }))
  assert.match(html, /다른 곳에서 먼저 고쳤어요/)
  assert.match(html, /다른 곳에서 고침/)
  assert.equal(await w.current.keepMine(), true)
  assert.equal(store[`/api/work/weeks/${W}`].version, 3)
  assert.equal(store[`/api/work/weeks/${W}`].items[0].title, '목록 정리')
})

test('고친 글이나 저장하지 않은 계획이 있으면 주를 바꾸거나 다시 만들기 전에 묻는다', async () => {
  const w = await weekly()
  w.text = '내가 고친 글'
  let moving = w.moveTo('2026-12-09')
  await answer(false); await moving
  assert.equal(w.state.monday, W)
  assert.equal(w.text, '내가 고친 글')
  const again = w.regenerate()
  await answer(false); await again
  assert.equal(w.text, '내가 고친 글')
  // 계획이 바뀌어도 고친 글은 그대로다
  w.next.state.draft.items.push(plan('n1', '새 계획'))
  assert.equal(w.text, '내가 고친 글')
  const fresh = w.regenerate()
  await answer(true); await fresh
  assert.match(w.text, /새 계획/)
  moving = w.moveTo('2026-12-09')
  await answer(true); await moving
  assert.equal(w.state.monday, '2026-12-07')
})

test('고친 글·저장하지 않은 계획·분류·단가가 있으면 다른 메뉴로 나가기 전에 묻는다', async () => {
  const { vm } = await mount('components/workreport/WorkReportTabs.vue')
  await vm.weekly.load(W); await vm.records.categories.load(); await vm.records.rates.load()
  assert.equal(await vm.mayLeave(), true, '고친 것이 없으면 묻지 않는다')
  const asks = async (change, undo) => {
    change()
    const leaving = vm.mayLeave()
    await answer(false)
    assert.equal(await leaving, false)
    undo()
    assert.equal(await vm.mayLeave(), true)
  }
  await asks(() => { vm.weekly.text = '내가 고친 글' }, () => { vm.weekly.state.override = null })
  await asks(() => vm.weekly.next.state.draft.items.push(plan('n1', '새 계획')), () => vm.weekly.next.state.draft.items.pop())
  await asks(() => vm.records.addCategory(), () => vm.records.categories.state.draft.categories.pop())
  await asks(() => { vm.records.rates.state.draft.rates.a = 1 }, () => { delete vm.records.rates.state.draft.rates.a })
  assert.match(read('components/workreport/WorkReportTabs.vue'), /onBeforeRouteLeave\(mayLeave\)[\s\S]*beforeunload/)
})

test('저장이 409인데 최신 내용을 못 읽으면 옛 값과 비교하지 않고, 다시 저장하면 비교한다', async () => {
  store[`/api/work/weeks/${W}`] = { id: W, date: W, version: 1, items: [plan('p1', '목록 정리')] }
  const w = await weekly()
  store[`/api/work/weeks/${W}`] = { id: W, date: W, version: 2, items: [plan('p1', '다른 곳에서 고침')] }
  w.current.state.draft.items[0].state = 'hold'
  broken.add(`/api/work/weeks/${W}`); broken.status = 409
  assert.equal(await w.current.save(), false)
  assert.equal(w.current.state.latest, null)
  assert.match(text(await panel('WeeklyPanel', { weekly: w })), /다시 저장하면 최신 내용과 비교할 수 있어요/)
  broken.clear()
  assert.equal(await w.current.save(), false)
  assert.equal(w.current.state.latest.draft.items[0].title, '다른 곳에서 고침')
  assert.equal(w.current.state.draft.items[0].state, 'hold')
})

test('시간 초과면 저장하지 못했다고 단정하지 않는다', async () => {
  const w = await weekly()
  const real = globalThis.fetch
  globalThis.fetch = async (url, options) => { if (options?.method === 'PUT') throw Object.assign(new Error('저장됐는지 확인해 주세요.'), { timeout: true }); return real(url, options) }
  try { assert.equal(await w.current.save(), false) } finally { globalThis.fetch = real }
  assert.equal(w.current.state.detail, '저장됐는지 확인해 주세요.')
})

test('늦게 온 응답은 다른 주를 덮지 않고, 계정이 바뀐 뒤에는 저장 요청도 보내지 않는다', async () => {
  const w = await make('useWeekly')
  let release
  hold = (path, query) => (query.get('to') === '2026-12-20' ? new Promise((done) => { release = done }) : null)
  const slow = w.load(W)
  await flush()
  await w.load('2026-12-07')
  release(); await slow
  assert.equal(w.state.monday, '2026-12-07')
  assert.match(w.text, /12월 2주차/)
  hold = null
  const { session } = await load('features/auth/session.js')
  const { vm } = await mount('components/workreport/WorkReportTabs.vue')
  await flush()
  assert.equal(vm.weekly.state.status, 'ready')
  session.userId = 'user-2'
  calls.length = 0
  await vm.weekly.current.save()
  assert.deepEqual(puts(), [])
})

test('양식을 저장하고 기본으로 되돌린다', async () => {
  const w = await weekly()
  w.template.state.draft.body = '{주차} {이름} 보고'
  assert.equal(w.preview.text, '12월 3주차 홍길동 보고')
  assert.match(w.text, /업무보고 12\.18/)
  await w.template.save()
  assert.equal(w.text, '12월 3주차 홍길동 보고')
  assert.deepEqual(puts()[0].body, { ...DEFAULT_TEMPLATE, body: '{주차} {이름} 보고' })
  const reset = w.resetTemplate()
  await answer(true); await reset
  assert.deepEqual([puts()[1].method, puts()[1].path, puts()[1].query], ['DELETE', '/api/work/report-template', { version: '1' }])
  assert.match(w.text, /업무보고 12\.18/)
  assert.deepEqual(w.template.state.draft, DEFAULT_TEMPLATE)
})

test('양식 되돌리기가 409면 최신 양식을 지울지 다시 묻고, 고치던 양식을 저장하는 단추는 내지 않는다', async () => {
  const PATH = '/api/work/report-template', mine = { ...DEFAULT_TEMPLATE, body: '내 양식' }, theirs = { ...DEFAULT_TEMPLATE, body: '다른 곳의 양식' }
  const start = async () => {
    store[PATH] = { ...mine, id: 'weekly', version: 1 }
    const w = await weekly()
    store[PATH] = { ...theirs, id: 'weekly', version: 2 }
    calls.length = 0
    return w
  }
  const seen = async (w) => text(await panel('TemplateDialog', { weekly: w }))
  const { confirmState } = await load('design-system/components/tbConfirm.js')

  // 다시 묻고 되돌리면 최신 version으로 지운다. 고치던 글은 어디로도 보내지 않는다
  let w = await start()
  w.template.state.draft.body = '고치던 양식'
  let reset = w.resetTemplate()
  await answer(true); await flush()
  assert.equal(w.template.state.latest, null, "'내 내용으로 다시 저장'이 있는 비교 화면을 띄우지 않는다")
  assert.doesNotMatch(await seen(w), /내 내용으로 다시 저장/)
  assert.match(confirmState.opts.description, /다른 곳에서/)
  await answer(true); await reset
  assert.deepEqual(puts().map((call) => [call.method, call.query]), [['DELETE', { version: '1' }], ['DELETE', { version: '2' }]])
  assert.equal(store[PATH], undefined)
  assert.deepEqual(w.template.state.draft, DEFAULT_TEMPLATE)
  assert.equal(w.template.state.failure, '')

  // 다시 묻는 데서 그만두면 서버도 고치던 글도 그대로다. 그 뒤의 양식 저장은 저장의 409로 견준다
  w = await start()
  w.template.state.draft.body = '고치던 양식'
  reset = w.resetTemplate()
  await answer(true); await flush(); await answer(false); await reset
  assert.equal(store[PATH].body, '다른 곳의 양식')
  assert.equal(w.template.state.draft.body, '고치던 양식')
  assert.match(await seen(w), /되돌리지 않았어요/)
  assert.doesNotMatch(await seen(w), /내 내용으로 다시 저장/)
  assert.equal(await w.template.save(), false)
  assert.match(await seen(w), /내 내용으로 다시 저장/)

  // 고친 것이 없었으면 최신 양식을 보인다
  w = await start()
  reset = w.resetTemplate()
  await answer(true); await flush(); await answer(false); await reset
  assert.equal(w.template.state.draft.body, '다른 곳의 양식')

  // 다른 곳에서 이미 지웠으면 되돌리기가 끝난 것이다
  w = await start()
  delete store[PATH]
  // 지우기는 409, 그 뒤의 읽기는 read가 정한다
  const real = globalThis.fetch
  const refuse = async (read) => {
    broken.add(PATH); broken.status = 409
    globalThis.fetch = (url, options) => { if (options?.method !== 'DELETE') read(); return real(url, options) }
    try { reset = w.resetTemplate(); await answer(true); await reset } finally { globalThis.fetch = real; broken.clear() }
  }
  await refuse(() => broken.clear())
  assert.equal(confirmState.open, false)
  assert.deepEqual([w.template.state.record, w.template.state.draft.body], [null, DEFAULT_TEMPLATE.body])

  // 최신 양식을 못 읽으면 묻지 않고 알린다. 다시 누르면 이어진다
  w = await start()
  await refuse(() => { broken.status = 500 })
  assert.equal(confirmState.open, false)
  assert.match(await seen(w), /되돌리지 않았어요/)
  assert.equal(store[PATH].version, 2)
  reset = w.resetTemplate(); await answer(true); await flush(); await answer(true); await reset
  assert.equal(store[PATH], undefined)
})

test('차주 계획 화면은 하위 구분을 비운 할 일과 같은 후보를 다시 보이지 않는다. 어느 것인지 모르면 남긴다', async () => {
  const day = (...subs) => log('2026-12-17', subs.map(([sub, status]) => item('a', '점검', { id: `i-${sub}`, sub, status })))
  const listed = async (w) => (await mount('components/workreport/WeekPlan.vue', { plan: w.next, title: '차주 계획', saveLabel: '저장' })).vm.candidates.map((entry) => entry.sub)
  const save = (items) => { store[`/api/work/weeks/${NEXT}`] = { id: NEXT, date: NEXT, version: 1, items } }
  // 후보가 보이는 채로 같은 할 일을 하위 구분 없이 직접 더한다
  logs = [day(['API', 'planned'])]; save([])
  let w = await weekly()
  assert.deepEqual(await listed(w), ['API'])
  w.next.state.draft.items.push(plan('n1', ' 점검'))
  assert.deepEqual(await listed(w), [])
  // 끝난 '알림 점검'이 있으면 비운 계획이 그것일 수 있다. 남은 'API 점검'을 숨기지 않는다
  logs = [day(['API', 'planned'], ['알림', 'done'])]; save([plan('n1', '점검')])
  w = await weekly()
  assert.deepEqual(await listed(w), ['API'])
})

test('단계는 양식에 자리가 있을 때만 읽고, 단계 시작일부터 그 주까지 센다', async () => {
  await wbs([{ id: 'a', parentId: null, title: 'A프로젝트' }, { id: 'a1', parentId: 'a', title: '설계', startDate: '2026-12-01', endDate: '2026-12-31' }])
  logs.unshift(log('2026-12-02', [item('a', '요구 정리')]))
  const w = await weekly()
  await flush()
  assert.equal(calls.filter((call) => call.path === '/api/work/days').length, 1)
  w.template.state.draft.project = '[{프로젝트}] {단계} {단계공수}'
  await flush()
  assert.deepEqual(calls.filter((call) => call.path === '/api/work/days')[1].query, { from: '2026-12-01', to: '2026-12-20' })
  assert.match(w.preview.text, /\[A프로젝트\] 설계 2/)
  await wbs([])
})

test('차주 계획이 200개를 넘으면 알리고 저장을 막는다', async () => {
  const w = await weekly()
  w.next.state.draft.items = Array.from({ length: 201 }, (_, n) => plan(`p${n}`, `일 ${n}`))
  const html = text(await panel('WeeklyPanel', { weekly: w }))
  assert.match(html, /200개까지 저장할 수 있어요/)
})

test('주간 자료를 읽지 못하면 오류와 다시 시도를 보인다', async () => {
  broken.add('/api/work/report-template')
  const w = await weekly()
  assert.equal(w.state.status, 'error')
  assert.match(text(await panel('WeeklyPanel', { weekly: w })), /불러오지 못했어요.*다시 시도/)
  broken.clear()
  await w.load()
  assert.equal(w.state.status, 'ready')
  assert.equal(w.state.monday, W)
})

test('복사는 보이는 글을 그대로 넣고, 실패하면 직접 고르라고 알린다', async () => {
  const { vm } = await mount('components/workreport/ReportText.vue', { modelValue: '고친 글\n 둘째 줄', label: '글', editable: true })
  let copied
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (value) => { copied = value } } })
  await vm.copy()
  assert.deepEqual([copied, vm.result], ['고친 글\n 둘째 줄', 'done'])
  navigator.clipboard.writeText = async () => { throw new Error('denied') }
  await vm.copy()
  assert.equal(vm.result, 'failed')
})

// ── 공수 ──
test('단가는 기본 꺼짐이고 화면과 복사 글 어디에도 단가·금액이 없다. 켜면 열이 나온다', async () => {
  store['/api/work/rates'] = { id: 'rates', version: 4, enabled: false, rates: [{ projectId: 'a', rate: 300000 }] }
  const p = await period(), r = await records()
  await r.rates.load()
  let html = await panel('EffortPanel', { period: p, records: r })
  assert.match(html, /role="switch"[^>]*aria-checked="false"/)
  assert.doesNotMatch(text(html).replace('금액도 보기', ''), /단가|금액|300000|300,000/)
  const args = { summary: p.summary, from: p.state.from, to: p.state.to }
  assert.ok(html.includes(renderCost({ ...args, rates: null }).text.split('\n')[0]))
  await r.toggleAmounts()
  assert.deepEqual(puts()[0].body, { enabled: true, rates: [{ projectId: 'a', rate: 300000 }], version: 4 })
  html = await panel('EffortPanel', { period: p, records: r })
  assert.match(text(html), /300,000원/)
  assert.ok(text(html).includes(renderCost({ ...args, rates: r.rates.state.record }).text.split('\n').find((line) => line.startsWith('합계'))))
  // 끌 때 다른 곳에서 먼저 저장했어도 최신 단가를 두고 끈다
  store['/api/work/rates'] = { id: 'rates', version: 9, enabled: true, rates: [{ projectId: 'b', rate: 1 }] }
  await r.toggleAmounts()
  assert.deepEqual([store['/api/work/rates'].enabled, store['/api/work/rates'].rates], [false, [{ projectId: 'b', rate: 1 }]])
  assert.doesNotMatch(text(await panel('EffortPanel', { period: p, records: r })).replace('금액도 보기', ''), /단가|금액/)
})

test('단가 칸을 비우면 지우고, 정수가 아니면 저장하지 않는다', async () => {
  store['/api/work/rates'] = { id: 'rates', version: 1, enabled: true, rates: [{ projectId: 'a', rate: 300000 }, { projectId: 'old', rate: 5 }] }
  const r = await records()
  await r.rates.load()
  r.rates.state.draft.rates.b = '12.5'
  assert.match(r.rateProblem(), /정수/)
  Object.assign(r.rates.state.draft.rates, { a: '', b: 200000 })
  assert.equal(r.rateProblem(), '')
  await r.rates.save()
  assert.deepEqual(store['/api/work/rates'].rates, [{ projectId: 'old', rate: 5 }, { projectId: 'b', rate: 200000 }])
})

test('공수 표와 복사 글이 모듈 값과 같고, 총 공수는 저장하지 않으며 기간을 바꾸면 비운다', async () => {
  logs.push(log('2026-12-17', [item('a', '알림 정리', { sub: '알림' }), item('a', '목록 화면 구현', { sub: '예약' })], { features: [{ projectId: 'a', sub: '예약', md: 0.3 }] }))
  leaves = [{ type: '연차', owner: '나', status: '승인', startDate: '2026-12-11', endDate: '2026-12-11', leaveDays: 1 }, { type: '연차', owner: '동료', status: '승인', startDate: '2026-12-10', endDate: '2026-12-10' }]
  await wbs([{ id: 'a', parentId: null, title: 'A프로젝트' }, { id: 'a1', parentId: 'a', title: '설계', startDate: '2026-12-14', endDate: '2026-12-15' }])
  const p = await period(), r = await records()
  await r.rates.load()
  p.state.total = 20
  const expected = renderCost({ summary: p.summary, from: '2026-12-01', to: '2026-12-18', rates: null }).text
  const { html, vm } = await mount('components/workreport/EffortPanel.vue', { period: p, records: r })
  assert.equal(vm.cost.text, expected)
  assert.match(expected, /총 공수 20 \(직접 입력\)/)
  const seen = text(html)
  for (const word of ['기능별 공수', '예약', '나누지 않음 0.7', '단계별 공수', '설계', '단계 밖', '주요 작업', '세지 않은 휴가 1건', '근무일 14일', '연차 1일']) assert.ok(seen.includes(word), word)
  // 주차별 표의 값은 복사 글의 줄과 같다
  const weekLines = expected.split('\n').filter((line) => /^\d+월 \d주차/.test(line)).map((line) => line.split(/\s{2,}/))
  assert.deepEqual(vm.weekRows.map((row) => [row.week, ...vm.worked.map((project) => row[project.projectId]), row.leave]), weekLines)
  p.state.total = 1
  assert.match(text(await panel('EffortPanel', { period: p, records: r })), /적은 총 공수가 기록보다 작아요/)
  await p.setRange('2026-12-07', '2026-12-18')
  assert.equal(p.state.total, '')
  assert.deepEqual(puts(), [])
  await wbs([])
})

test('공휴일 자료가 없는 연도를 화면과 글에 적는다', async () => {
  const p = await period('2027-12-27', '2028-01-07'), r = await records()
  await r.rates.load()
  assert.match(text(await panel('EffortPanel', { period: p, records: r })), /공휴일 자료 없음: 2027, 2028/)
  assert.match(text(await panel('CheckPanel', { period: p })), /공휴일 자료 없음: 2027, 2028/)
})

test('직접 고른 마지막 기간만 계정별로 기억하고, 400일이 넘거나 거꾸로면 요청하지 않는다', async () => {
  const p = await period('2026-04-20', '2026-05-20')
  assert.deepEqual(JSON.parse(localStorage.getItem('timeflow.work.report.range')), { userId: 'user-1', from: '2026-04-20', to: '2026-05-20' })
  await p.pick('this-month')
  assert.deepEqual([p.state.from, p.state.to], ['2026-12-01', '2026-12-31'])
  const again = await make('usePeriod', 'user-1')
  await again.pick('custom')
  assert.deepEqual([again.state.from, again.state.to], ['2026-04-20', '2026-05-20'])
  const other = await make('usePeriod', 'user-2')
  await other.ensure()
  await other.pick('custom')
  assert.deepEqual([other.state.from, other.state.to], ['2026-12-01', '2026-12-31'])
  calls.length = 0
  await p.setRange('2025-01-01', '2026-12-31')
  assert.equal(p.summary, null)
  assert.match(text(await panel('CheckPanel', { period: p })), /400일까지/)
  await p.setRange('2026-12-31', '2026-12-01')
  assert.match(text(await panel('CheckPanel', { period: p })), /끝 날짜는 시작 날짜와 같거나 뒤여야/)
  assert.deepEqual(calls, [])
})

test('기간을 바꾸는 사이 늦게 온 응답과 계정이 바뀐 뒤의 응답은 버린다', async () => {
  const p = await make('usePeriod', 'user-1')
  let release
  hold = (path, query) => (query.get('from') === '2026-12-01' ? new Promise((done) => { release = done }) : null)
  const slow = p.setRange('2026-12-01', '2026-12-18')
  await flush()
  await p.setRange('2026-12-14', '2026-12-14')
  release(); await slow
  assert.equal(p.summary.workdays, 1)
  hold = () => new Promise((done) => { release = done })
  const late = p.setRange('2026-12-15', '2026-12-15')
  await flush()
  p.$stop(); release(); await late
  assert.equal(p.summary, null)
})

// ── 실적 ──
const CATEGORIES = { categories: [{ id: 'c1', name: '화면 개발', projectIds: [], keywords: ['화면'], names: [] }, { id: 'c2', name: '고객사', projectIds: ['b'], keywords: [], names: ['가상사'] }], moves: [] }
test('양식 되돌리기의 409 뒤에 최신 양식을 읽는 동안 화면을 떠나면, 다른 화면에서 다시 묻거나 지우지 않는다', async () => {
  const PATH = '/api/work/report-template'
  const { confirmState } = await load('design-system/components/tbConfirm.js')
  const { createWorkDaysClient } = await load('features/work/workDaysClient.mjs')
  const { apiRequest } = await load('features/auth/apiRequest.js')
  const { useWeekly } = await load('components/workreport/useWeekly.mjs')
  store[PATH] = { ...DEFAULT_TEMPLATE, id: 'weekly', version: 1 }
  const client = createWorkDaysClient(apiRequest), read = client.template
  const scope = effectScope(), w = scope.run(() => useWeekly(client))
  await w.load('2026-12-14'); await flush()
  store[PATH] = { ...DEFAULT_TEMPLATE, body: '다른 곳의 양식', id: 'weekly', version: 2 }
  let release
  client.template = async () => { await new Promise((done) => { release = done }); return read() }
  const reset = w.resetTemplate()
  await answer(true); await flush()
  scope.stop(); release(); await flush()
  const asked = confirmState.open
  if (asked) await answer(true)
  await reset
  assert.equal(asked, false)
  assert.equal(store[PATH]?.body, '다른 곳의 양식')
})

test('분류를 옮기고 자동 배정으로 되돌리며, 복사 글이 모듈 출력과 같다', async () => {
  store['/api/work/classify/categories'] = { id: 'categories', version: 1, ...CATEGORIES }
  const p = await period(), r = await records()
  await r.categories.load(); await r.defects.load()
  const props = { period: p, records: r }
  const { html, vm } = await mount('components/workreport/ResultPanel.vue', props)
  assert.equal(vm.result.text, classify({ logs: p.state.days.logs, config: CATEGORIES }).text)
  assert.match(text(html), /가상사.*기록 없음/)
  const key = taskKey(logs[2].items[0])
  r.move(key, 'c2')
  assert.deepEqual(r.categories.state.draft.moves, [{ key, categoryId: 'c2' }])
  assert.deepEqual(vm.result.groups[1].items.map((entry) => entry.title), ['설정 화면 정리'])
  r.move(key, 'c1'); r.move(key, '')
  assert.deepEqual(r.categories.state.draft.moves, [])
  r.move(key, 'c2')
  r.removeCategory('c2')
  assert.deepEqual([r.categories.state.draft.categories.map((entry) => entry.id), r.categories.state.draft.moves], [['c1'], []])
  await r.categories.save()
  assert.deepEqual(puts()[0].body, { categories: [CATEGORIES.categories[0]], moves: [], version: 1 })
})

test('키워드는 적는 동안 바로 나누고(칸을 벗어날 때 바꾸면 저장 단추가 밀려 첫 클릭이 사라진다), 저장할 때 빈 줄과 겹친 말을 뺀다', async () => {
  store['/api/work/classify/categories'] = { id: 'categories', version: 1, ...CATEGORIES }
  const p = await period(), r = await records()
  await r.categories.load()
  const { vm } = await mount('components/workreport/CategoryEditor.vue', { period: p, records: r })
  const category = r.categories.state.draft.categories[0]
  category.keywords = vm.lines({ target: { value: '정리\n' } })
  assert.equal(category.keywords.join('\n'), '정리\n', '적던 줄바꿈이 사라지지 않는다')
  category.keywords = vm.lines({ target: { value: ' 정리 \n\n예약\n정리' } })
  await r.categories.save()
  assert.deepEqual(puts()[0].body.categories[0].keywords, ['정리', '예약'])
  assert.doesNotMatch(read('components/workreport/CategoryEditor.vue'), /<textarea[^>]*@change/)
})

test('분류 순서를 단추로 바꾸면 먼저 맞는 분류와 저장 순서가 바뀌고, 옮긴 결과를 알리며 포커스를 남긴다', async () => {
  const both = { id: 'c3', name: '설정 담당', projectIds: [], keywords: ['설정'], names: [] }
  store['/api/work/classify/categories'] = { id: 'categories', version: 1, categories: [...CATEGORIES.categories, both], moves: [] }
  const p = await period(), r = await records()
  await r.categories.load(); await r.defects.load()
  const props = { period: p, records: r }
  const groupOf = async () => (await mount('components/workreport/ResultPanel.vue', props)).vm.result.groups.find((group) => group.items.some((entry) => entry.title === '설정 화면 정리')).name
  assert.equal(await groupOf(), '화면 개발')
  const { vm, html } = await mount('components/workreport/CategoryEditor.vue', props)
  const buttons = [...html.matchAll(/<button[^>]*data-move="(up|down)"[^>]*>/g)].map(([tag, way]) => [way, /aria-label="([^"]+)"/.exec(tag)[1], /\sdisabled/.test(tag)])
  assert.deepEqual(buttons, [
    ['up', '화면 개발 위로 옮기기', true], ['down', '화면 개발 아래로 옮기기', false],
    ['up', '고객사 위로 옮기기', false], ['down', '고객사 아래로 옮기기', false],
    ['up', '설정 담당 위로 옮기기', false], ['down', '설정 담당 아래로 옮기기', true],
  ])
  assert.match(text(html), /같은 기준에 맞는 분류가 여럿이면 위에 있는 분류/)
  // 가짜 DOM이 없어 목록만 흉내 낸다: 줄마다 두 단추, 처음과 끝은 막힌다
  let focused = ''
  vm.list = { querySelectorAll: () => r.categories.state.draft.categories.map((entry, index, all) => ({ querySelector: (selector) => { const way = /up|down/.exec(selector)[0]; return { disabled: index === (way === 'up' ? 0 : all.length - 1), focus: () => { focused = `${entry.name} ${way}` } } } })) }
  await vm.move(2, -1)
  assert.deepEqual([vm.announce, focused], ['‘설정 담당’ 순서를 2번째로 바꿨어요.', '설정 담당 up'])
  await vm.move(1, -1)
  assert.deepEqual([vm.announce, focused], ['‘설정 담당’ 순서를 1번째로 바꿨어요.', '설정 담당 down'], '맨 위에 닿으면 막히지 않은 단추로 옮긴다')
  assert.equal(await groupOf(), '설정 담당')
  // 순서는 같은 기준 안에서만 이긴다. 아래에 있어도 키워드가 프로젝트보다 앞선다
  Object.assign(r.categories.state.draft.categories[0], { keywords: [], projectIds: ['a'] })
  assert.equal(await groupOf(), '화면 개발')
  assert.equal(r.categories.state.dirty, true)
  await r.categories.save()
  assert.deepEqual(puts()[0].body.categories.map((entry) => entry.id), ['c3', 'c1', 'c2'])
  await r.categories.load()
  assert.deepEqual(r.categories.state.draft.categories.map((entry) => entry.id), ['c3', 'c1', 'c2'])
})

test('분류 이름이 비면 저장을 막고, 분류를 읽지 못하면 다시 시도만 보인다', async () => {
  const p = await period(), r = await records()
  await r.categories.load(); await r.defects.load()
  r.addCategory()
  assert.match(r.categoryProblem(), /이름/)
  r.categories.state.draft.categories[0].name = '개발'
  assert.equal(r.categoryProblem(), '')
  broken.add('/api/work/classify/categories'); broken.status = 404
  await r.categories.load()
  const html = await panel('ResultPanel', { period: p, records: r })
  assert.match(text(html), /분류를 불러오지 못했어요.*다시 시도/)
  assert.doesNotMatch(html, /분류 저장/)
})

test('결함·개선 유형을 고르고 자동으로 되돌린다', async () => {
  logs = [log('2026-12-14', [item('a', '#1001 (스펙) 확인', { details: ['#1002 (reopen)', '#1003 수정'] })])]
  const p = await period(), r = await records()
  await r.categories.load(); await r.defects.load()
  r.pickDefect('1003', 'improve')
  const seen = text(await panel('ResultPanel', { period: p, records: r }))
  assert.match(seen, /결함 0건 · 개선 1건 · 스펙 1건 · 미분류 1건 · 재오픈 1건/)
  await r.defects.save()
  assert.deepEqual(puts()[0], { method: 'PUT', path: '/api/work/classify/defects', query: {}, body: { items: [{ number: '1003', type: 'improve' }] } })
  r.pickDefect('1003', '')
  assert.deepEqual(r.defects.state.draft.items, [])
  // 예정에만 번호가 있으면 '번호가 없다'고 하지 않고 세지 않는 까닭을 알린다
  logs = [log('2026-12-14', [item('a', '#1001 확인', { status: 'planned' })])]
  await p.load()
  assert.match(text(await panel('ResultPanel', { period: p, records: r })), /예정인 작업의 번호는 세지 않아요/)
})

// ── 점검 ──
test('점검에 기록 없음·비율 필요·합 불일치·뺀 항목·비밀번호 줄과 세지 않은 휴가가 나온다', async () => {
  logs.push(
    log('2026-12-17', [item('a', '반만 적은 날'), item('b', '빼 둔 일', { excluded: true })], { shares: [{ projectId: 'a', md: 0.5 }] }),
    log('2026-12-18', [item('a', '하나', { sub: '예약' }), item('a', '둘', { sub: '알림' })], { features: [{ projectId: 'a', sub: '예약', md: 0.8 }, { projectId: 'a', sub: '알림', md: 0.8 }] }),
  )
  logs.push({ date: '2026-12-11' }) // 서버는 items 없는 일지도 받는다
  leaves = [{ type: '연차', owner: '동료', status: '승인', startDate: '2026-12-11', endDate: '2026-12-11' }]
  const p = await period('2026-12-11', '2026-12-18')
  const html = await panel('CheckPanel', { period: p }), seen = text(html)
  for (const word of ['근무일인데 기록 없음', '비율 필요', '직접 나눈 합이 하루 몫과 다름', '보고에서 뺀 항목', '빼 둔 일', '비밀번호로 보이는 줄', '기능별 공수가 그날 공수를 넘음', '세지 않은 휴가 1건']) assert.ok(seen.includes(word), word)
  assert.doesNotMatch(html, /abc123/)
  for (const date of ['2026-12-11', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18']) assert.ok(html.includes(`/work/log?date=${date}`), date)
})

test('기록이 없는 기간은 빈 상태, 오류면 다시 시도를 보인다', async () => {
  logs = []
  const p = await period(), r = await records()
  await r.rates.load()
  assert.match(text(await panel('EffortPanel', { period: p, records: r })), /이 기간에 센 공수가 없어요/)
  broken.add('/api/work/days')
  await p.load()
  assert.match(text(await panel('CheckPanel', { period: p })), /불러오지 못했어요.*다시 시도/)
})

test('날짜를 키보드로 치는 동안은 기다렸다가 칸을 떠나거나 Enter를 누를 때 옮기고, 달력에서 고르면 바로 옮긴다', async () => {
  const { dateInput } = await load('components/workreport/dateInput.mjs')
  const sent = [], on = dateInput((event) => sent.push(event.target.value)), at = (value, key) => ({ key, target: { value } })
  // Chrome은 연도 한 글자마다 change를 낸다
  for (const [key, value] of [['2', '0002-12-21'], ['0', '0020-12-21'], ['2', '0202-12-21'], ['6', '2026-12-21']]) { on.keydown(at(value, key)); on.change(at(value)) }
  assert.deepEqual(sent, [])
  on.keydown(at('2026-12-21', 'Tab')); on.blur(at('2026-12-21'))
  assert.deepEqual(sent, ['2026-12-21'])
  on.blur(at('2026-12-21'))
  assert.equal(sent.length, 1, '친 것이 없으면 떠나도 옮기지 않는다')
  on.keydown(at('2026-12-22', 'ArrowUp')); on.change(at('2026-12-22')); on.keydown(at('2026-12-22', 'Enter')); on.blur(at('2026-12-22'))
  assert.deepEqual(sent.slice(1), ['2026-12-22'], 'Enter 뒤에 떠나도 한 번이다')
  on.change(at('2026-12-01'))
  assert.equal(sent.at(-1), '2026-12-01')
  for (const file of ['WeeklyPanel.vue', 'PeriodPicker.vue']) {
    assert.doesNotMatch(read('components/workreport/' + file), /type="date"[^>]*@change/, file)
    // max가 없으면 Chrome이 연도를 6자리까지 받아 월이 연도에 붙는다
    assert.doesNotMatch(read('components/workreport/' + file), /type="date"(?! max="9999-12-31")/, file)
  }
})

/** 브라우저가 하는 순서: keydown → 값이 바뀜 → input → change. 사이사이 Vue가 다시 그린다. */
async function strike(input, key, value) {
  input.on.keydown({ key, target: input }); await nextTick()
  input.value = value
  input.on.input?.({ target: input }); input.on.change({ target: input }); await nextTick()
}

test('자료를 읽는 동안 날짜를 치기 시작해도 다 읽었을 때 치던 글자가 지워지지 않는다', async () => {
  let release
  const wait = () => { hold = (path) => (path === '/api/work/days' ? new Promise((done) => { release = done }) : null) }
  const p = await period('2026-12-01', '2026-12-18')
  const picker = await drawn('components/workreport/PeriodPicker.vue', { period: p }, ['TbStateView'])
  const [from, to] = picker.inputs()
  assert.deepEqual([from.value, to.value], ['2026-12-01', '2026-12-18'])
  // 시작 날짜를 치고 넘어가면 읽기 시작한다. 그 사이 끝 날짜를 친다
  await strike(from, '2', '2026-12-02')
  assert.equal(p.state.from, '2026-12-01', '치는 동안에는 옮기지 않는다')
  wait()
  from.on.blur({ target: from }); await flush()
  assert.equal(p.state.status, 'loading')
  await strike(to, '2', '0002-12-18')
  await strike(to, 'Backspace', '') // 덜 친 날짜의 value는 빈 글자다
  await strike(to, '2', '0002-12-18')
  hold = null; release(); await flush()
  assert.equal(p.state.status, 'ready')
  assert.equal(to.value, '0002-12-18')
  await strike(to, '0', '0020-12-18'); await strike(to, '2', '0202-12-18'); await strike(to, '6', '2026-12-18')
  assert.equal(p.state.to, '2026-12-18')
  await strike(to, '7', '2026-12-17')
  to.on.blur({ target: to }); await flush()
  assert.deepEqual([p.state.from, p.state.to, p.state.status], ['2026-12-02', '2026-12-17', 'ready'])
  // 달력에서 고르면 바로 옮기고, 그 뒤로는 저장된 값을 따른다
  to.value = '2026-12-16'; to.on.change({ target: to }); await flush()
  assert.equal(p.state.to, '2026-12-16')
  await p.setRange('2026-12-03', '2026-12-04'); await flush()
  assert.deepEqual([from.value, to.value], ['2026-12-03', '2026-12-04'])
  picker.app.unmount()

  // 주 고르기도 같다. 앞서 고른 주를 읽는 사이 다시 친다
  const w = await weekly()
  const week = await drawn('components/workreport/WeeklyPanel.vue', { weekly: w }, ['ReportNotes', 'ReportText', 'TemplateDialog', 'WeekPlan', 'TbButton', 'TbIconButton', 'TbStateView'])
  const [date] = week.inputs()
  await strike(date, '9', '2026-12-09')
  wait()
  date.on.keydown({ key: 'Enter', target: date }); await flush()
  assert.equal(w.state.monday, '2026-12-07')
  await strike(date, '2', '0002-12-07')
  hold = null; release(); await flush()
  assert.equal(w.state.status, 'ready')
  assert.equal(date.value, '0002-12-07')
  await strike(date, '6', '2026-12-10')
  date.on.blur({ target: date }); await flush()
  assert.equal(date.value, '2026-12-07', '같은 주의 날짜를 치면 그 주 월요일로 보인다')
  week.app.unmount()
})

test('차주 계획에 적다 만 할 일은 탭을 옮겨도 남고, 나가기 전에 묻는다', async () => {
  const weekly = await make('useWeekly')
  await weekly.load(W); await flush()
  assert.equal(weekly.unsaved, false)
  weekly.next.own.title = '적다 만 일'
  assert.equal(weekly.unsaved, true)
  assert.match(await render('components/workreport/WeekPlan.vue', { plan: weekly.next, title: '차주 계획', saveLabel: '저장' }), /value="적다 만 일"/)
  await weekly.load(NEXT); await flush()
  assert.equal(weekly.next.own.title, '', '주를 옮기면 비운다')
})

test('고친 글이 있는 채로 로그인이 끝나면 사라졌다고 알리고, 다시 로그인하면 안내를 지운다', async () => {
  const { session, sessionNotice, clearSession } = await load('features/auth/session.js')
  const tabs = read('components/workreport/WorkReportTabs.vue')
  assert.match(tabs, /onBeforeUnmount\(\(\) => \{ if \(session\.userId !== owner && unsaved\(\) && !keptDraft\.wasKept\(\)\) sessionNotice\.lostDraft = true \}\)/)
  const { endNotices } = await load('features/auth/keptDrafts.mjs'), login = read('views/auth/LoginView.vue')
  assert.match(read('App.vue'), /\.\.\.endNotices\(Boolean\(session\.userId\), sessionNotice\)/)
  assert.deepEqual([false, true].map((signedIn) => endNotices(signedIn, { lostDraft: true })), [['draftLost'], ['draftLostSwitched']])
  assert.match(login, /v-if="sessionNotice\.lostDraft && !session\.userId"/)
  sessionNotice.lostDraft = true
  clearSession()
  assert.equal(sessionNotice.lostDraft, true, '로그인이 끝난 뒤에도 안내가 남는다')
  const { login: signIn } = await load('features/auth/session.js'), real = globalThis.fetch
  globalThis.fetch = async () => reply(200, { userId: 'user-1', accessToken: 't', refreshToken: 'r' })
  try { await signIn('a@example.test', 'x') } finally { globalThis.fetch = real }
  assert.equal(session.userId, 'user-1')
  assert.equal(sessionNotice.lostDraft, false)
})

// ── 일일 보고 양식 ──
const DAILY_PATH = '/api/work/daily-template', WEEKLY_PATH = '/api/work/report-template'
async function daily(over = {}) {
  const { createWorkDaysClient } = await load('features/work/workDaysClient.mjs')
  const { apiRequest } = await load('features/auth/apiRequest.js')
  const { useDaily } = await load('components/workreport/useDaily.mjs')
  const log = { date: TODAY, items: [item('a', '오늘 한 일')], shares: [] }
  const scope = effectScope(); scopes.push(scope)
  const value = scope.run(() => useDaily(createWorkDaysClient(apiRequest), () => ({ name: '홍길동', log, day: { kind: 'work', shares: [] }, ...over })))
  await flush()
  return Object.assign(value, { $stop: () => scope.stop() })
}

test('일일 양식은 주간 양식과 따로 저장하고 되돌린다', async () => {
  store[WEEKLY_PATH] = { ...DEFAULT_TEMPLATE, body: '주간 {작업}', id: 'weekly', version: 3 }
  const d = await daily()
  assert.match(d.report.text, /^\[ 업무보고 2026\.12\.23 \] 홍길동\n/)
  d.template.state.draft.body = '일일 {작업}'
  assert.match(d.preview.text, /^일일 \[A프로젝트\]/)
  assert.doesNotMatch(d.report.text, /^일일/, '저장하기 전의 글은 저장된 양식을 쓴다')
  await d.template.save()
  assert.match(d.report.text, /^일일 /)
  assert.deepEqual([store[DAILY_PATH].body, store[WEEKLY_PATH].body], ['일일 {작업}', '주간 {작업}'])
  assert.equal('version' in puts()[0].body, false)
  const reset = d.resetTemplate()
  await answer(true); await reset
  assert.deepEqual([store[DAILY_PATH], store[WEEKLY_PATH].version], [undefined, 3])
  assert.match(d.template.state.draft.body, /<예정>/)
  assert.match(d.report.text, /^\[ 업무보고 /)
})

test('일일 양식 되돌리기가 409면 최신 양식을 지울지 다시 묻는다', async () => {
  store[DAILY_PATH] = { ...DEFAULT_TEMPLATE, id: 'daily', version: 1 }
  const d = await daily()
  store[DAILY_PATH] = { ...DEFAULT_TEMPLATE, body: '다른 곳의 양식', id: 'daily', version: 2 }
  const reset = d.resetTemplate()
  await answer(true); await flush(); await answer(false); await reset
  assert.equal(store[DAILY_PATH].version, 2)
  assert.equal(d.template.state.draft.body, '다른 곳의 양식')
})

test('일일 양식 창은 일일 칸만 보이고, 읽지 못하면 기본 양식으로 글을 만들지 않고 다시 시도를 보인다', async () => {
  const d = await daily()
  const { DAILY_FIELDS } = await load('components/workreport/useDaily.mjs')
  const html = text(await panel('TemplateDialog', { weekly: d, title: '일일 보고 양식', fields: DAILY_FIELDS }))
  assert.match(html, /일일 보고 양식/)
  assert.match(html, /\{예정\}/)
  assert.doesNotMatch(html, /\{차주\}|\{단계\}|\{주차\}/)
  broken.add(DAILY_PATH)
  const failed = await daily()
  assert.deepEqual([failed.template.state.status, failed.report.text], ['error', ''])
})

test('고치던 일일 양식이 있는 채로 계정이 바뀌면 보관하지 않고 사라졌다고만 알린다', async () => {
  const { session, sessionNotice } = await load('features/auth/session.js')
  for (const [edit, told] of [[false, false], [true, true]]) {
    session.userId = 'user-1'; sessionNotice.lostDraft = false
    const d = await daily()
    if (edit) d.template.state.draft.body = '고치던 글'
    session.userId = null
    d.$stop()
    assert.equal(sessionNotice.lostDraft, told)
  }
  session.userId = 'user-1'; sessionNotice.lostDraft = false
})

test('양식 되돌리기의 둘째 확인 중에 화면을 떠나면 지우지 않는다', async () => {
  const { resetTemplate } = await load('components/workreport/workRecord.mjs')
  let gone = false, asked = 0, removed = 0
  const template = { state: { record: { version: 1 }, dirty: false }, submit: async (send) => { try { await send(1); return true } catch { return false } }, open() {} }
  await resetTemplate(template, {
    read: async () => ({ version: 2 }),
    remove: async () => { removed++; throw Object.assign(new Error(), { status: 409 }) },
    blank: {}, tr: (value) => value, moved: () => false, left: () => gone,
    confirm: async () => { if (++asked === 2) gone = true; return true },
  })
  assert.deepEqual([asked, removed], [2, 1])
})
