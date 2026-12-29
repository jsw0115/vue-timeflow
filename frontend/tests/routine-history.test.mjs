// 루틴 히스토리(DEC-261)의 날짜 자리 배치·월별 요약과 화면 상태를 검증한다.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test, { after, before } from 'node:test'
import { createMemoryHistory, createRouter } from 'vue-router'
import { h } from 'vue'
import { historyWeeks, monthlyHistory } from '../src/features/records/routineHistory.mjs'
import { addDays } from '../src/features/work/workSummary.mjs'
import { drawn, load, render, startSsr, stopSsr } from './helpers/ssr.mjs'

before(startSsr)
after(stopSsr)

test('회차를 순서가 아니라 날짜 자리에 놓고 나머지는 없음·기간 밖으로 가른다', () => {
  // 2026-12-01은 화요일이다. 격일 루틴
  const items = [['2026-12-01', 'done'], ['2026-12-03', 'missed'], ['2026-12-05', 'skipped'], ['2026-12-07', 'pending']].map(([date, status]) => ({ date, status }))
  const weeks = historyWeeks(items, '2026-12-01', '2026-12-08')
  assert.deepEqual(weeks.map((week) => week.map((day) => day.status)), [
    ['outside', 'done', 'none', 'missed', 'none', 'skipped', 'none'],
    ['pending', 'none', 'outside', 'outside', 'outside', 'outside', 'outside'],
  ])
  assert.deepEqual([weeks[0][0].date, weeks[0][1].date, weeks[1][0].date], ['2026-11-30', '2026-12-01', '2026-12-07'])
})

test('365일은 시작 요일과 관계없이 53주다', () => {
  for (let shift = 0; shift < 7; shift++) {
    const to = addDays('2026-12-29', shift), weeks = historyWeeks([], addDays(to, -364), to)
    assert.equal(weeks.length, 53, to)
    assert.ok(weeks.every((week) => week.length === 7))
    assert.equal(weeks.flat().filter((day) => day.status !== 'outside').length, 365)
  }
})

test('월별 요약은 최신 달이 먼저고 합계가 회차 수와 맞는다', () => {
  const items = [['2026-11-29', 'done'], ['2026-11-30', 'missed'], ['2026-12-01', 'done'], ['2026-12-02', 'skipped'], ['2026-12-03', 'done'], ['2026-12-04', 'pending']].map(([date, status]) => ({ date, status }))
  const months = monthlyHistory(items)
  assert.deepEqual(months, [{ month: '2026-12', total: 2, done: 2, missed: 0, skipped: 1 }, { month: '2026-11', total: 2, done: 1, missed: 1, skipped: 0 }])
  assert.equal(months.reduce((sum, month) => sum + month.total + month.skipped, 0) + items.filter((item) => item.status === 'pending').length, items.length)
  assert.deepEqual(monthlyHistory([]), [])
})

// 화면 시험. 계정의 루틴 목록과 이력 API를 흉내 낸다
const VIEW = 'views/routines/RoutineHistoryView.vue', PANEL = 'components/routines/RoutineHistoryPanel.vue'
const row = (id, title, extra = {}) => ({ id, title, body: '', category: '건강', startDate: '2026-01-01', time: '07:00', duration: 10, days: [0, 1, 2, 3, 4, 5, 6], paused: false, version: 1, ...extra })
const HISTORY = { items: [{ date: '2026-12-01', status: 'done' }, { date: '2026-12-02', status: 'missed' }, { date: '2026-12-03', status: 'skipped' }], done: 6, total: 7, skipped: 2, rate: 86, streak: 12, best: 28 }
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise((resolve) => setTimeout(resolve, 1)) }
const plain = (html) => html.replace(/<!--.*?-->| data-v-[0-9a-f]+/g, '')
const reject = (status) => { throw Object.assign(new Error(String(status)), { status }) }

/** server.rows가 목록이고 server.history(id)가 1년 이력이다. calls에는 화면이 부른 1년 이력의 id만, lists에는 목록을 읽은 횟수를 남긴다 */
async function signedIn(server, run) {
  const original = globalThis.fetch, calls = []
  const seen = { calls, lists: 0 }
  globalThis.fetch = async (url) => {
    const { pathname, searchParams } = new URL(String(url), 'http://x')
    const reply = (status, data) => new Response(JSON.stringify({ success: status < 400, data, message: '실패' }), { status, headers: { 'Content-Type': 'application/json' } })
    try {
      if (pathname === '/api/user/profile') return reply(200, { nickname: 'n', timeZone: 'Asia/Seoul', extra: {} })
      if (pathname === '/api/routine-records') { seen.lists++; return reply(200, { items: server.rows, page: 0, size: 100, total: server.rows.length }) }
      const id = pathname.match(/^\/api\/routine-records\/([^/]+)\/history$/)?.[1]
      if (id && searchParams.get('from') === addDays(searchParams.get('to'), -364)) { calls.push(id); return reply(200, await server.history(id)) }
      return reply(200, { items: [], streak: 0, best: 0 })
    } catch (error) { return reply(error.status ?? 500, null) }
  }
  const { session } = await load('features/auth/session.js')
  try {
    session.accessToken = 't'; session.userId = 'u' + Math.random(); await settle()
    calls.length = 0 // 저장소가 목록을 읽으며 부른 이력은 세지 않는다
    return await run(seen)
  } finally { session.userId = ''; session.accessToken = ''; await settle(); globalThis.fetch = original }
}
/** 패널을 흉내 낸 요소에 그린다. 하위 컴포넌트는 받은 값을 그대로 보이는 요소로 바꾼다 */
async function panel(url = '/routines/history') {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }] })
  await router.push(url)
  const show = (tag, props) => ({ props, render() { return h(tag, { ...this.$props }, this.$slots.default?.()) } })
  const view = await drawn(PANEL, {}, {
    TbStateView: show('state', ['state', 'title', 'body', 'action']), TbButton: show('go', ['to', 'variant']), TbBadge: show('badge', ['label', 'tone', 'variant']),
    ListLoadState: show('pending', ['store', 'loading', 'failed']), ReportTable: show('sheet', ['caption', 'columns', 'rows']),
  }, [router])
  await settle()
  const one = (tag) => view.find(tag)[0]
  return { ...view, router, one, choose: async (id) => { one('select').on.change({ target: { value: id } }); await settle() } }
}

test('로그아웃이면 로그인 안내만 있고 요청하지 않는다', async () => {
  const original = globalThis.fetch
  let asked = 0
  globalThis.fetch = async () => { asked++; throw new Error('no') }
  try {
    const html = plain(await render(VIEW))
    assert.match(html, /data-state="login"/)
    assert.match(html, /href="\/auth\/login"/)
    assert.doesNotMatch(html, /<select|role="img"/)
    assert.equal(asked, 0)
  } finally { globalThis.fetch = original }
})

test('주소의 ?id 루틴을 고르고, 없거나 모르는 id면 첫 루틴이다. 고르면 주소가 따라온다', async () => {
  const server = { rows: [row('r1', '산책'), row('r2', '독서')], history: () => HISTORY }
  for (const [url, id] of [['/routines/history?id=r2', 'r2'], ['/routines/history', 'r1'], ['/routines/history?id=zz', 'r1']]) await signedIn(server, async ({ calls }) => {
    const view = await panel(url)
    assert.deepEqual(calls, [id], url)
    if (id === 'r1') {
      await view.choose('r2')
      assert.deepEqual(calls, ['r1', 'r2'])
      assert.equal(view.router.currentRoute.value.query.id, 'r2')
    }
    view.app.unmount()
  })
})

test('달성률·현재 연속·최장 연속은 서버 값 그대로다', async () => {
  await signedIn({ rows: [row('r1', '산책')], history: () => HISTORY }, async () => {
    const view = await panel()
    assert.deepEqual(view.find('b').map((el) => el.kids.map((kid) => kid.text).join('') || el.text), ['86%', '12일', '28일'])
    assert.match(view.text(), /지금의 반복 규칙으로 계산해요/)
    assert.deepEqual(view.one('sheet').rows.map(({ total, done, missed, skipped }) => [total, done, missed, skipped]), [[2, 1, 1, 1]])
    view.app.unmount()
  })
})

test('total이 0이면 달성률은 기록 없음이고 0%가 아니다', async () => {
  await signedIn({ rows: [row('r1', '산책')], history: () => ({ items: [], done: 0, total: 0, skipped: 0, rate: 0, streak: 0, best: 0 }) }, async () => {
    const view = await panel()
    assert.equal(view.find('b')[0].text || view.find('b')[0].kids[0].text, '기록 없음')
    assert.doesNotMatch(view.text(), /0%/)
    view.app.unmount()
  })
})

test('루틴을 바꾸면 늦게 온 앞 응답을 버린다', async () => {
  let release
  const server = { rows: [row('r1', '산책'), row('r2', '독서')], history: (id) => (id === 'r1' ? new Promise((resolve) => { release = () => resolve({ ...HISTORY, rate: 11 }) }) : HISTORY) }
  await signedIn(server, async () => {
    const view = await panel()
    assert.equal(view.one('state').state, 'loading')
    await view.choose('r2')
    release(); await settle()
    assert.match(view.text(), /86%/)
    assert.doesNotMatch(view.text(), /11%/)
    view.app.unmount()
  })
})

test('이력이 404면 목록을 한 번 다시 읽고 첫 루틴을 고른다', async () => {
  const server = { rows: [row('r1', '산책'), row('r2', '독서')], history: (id) => (id === 'r2' ? reject(404) : HISTORY) }
  await signedIn(server, async (seen) => {
    const before = seen.lists
    server.rows = [row('r1', '산책')]
    const view = await panel('/routines/history?id=r2')
    assert.deepEqual(seen.calls, ['r2', 'r1'])
    assert.equal(seen.lists, before + 1)
    assert.match(view.text(), /86%/)
    view.app.unmount()
  })
})

test('다시 고른 루틴도 404면 되풀이하지 않고 오류와 다시 시도를 보인다', async () => {
  let gone = true
  const server = { rows: [row('r1', '산책')], history: () => (gone ? reject(404) : HISTORY) }
  await signedIn(server, async ({ calls }) => {
    const view = await panel()
    assert.deepEqual(calls, ['r1', 'r1'])
    assert.equal(view.one('state').state, 'error')
    gone = false
    view.one('state').action.onClick(); await settle()
    assert.deepEqual(calls, ['r1', 'r1', 'r1'])
    assert.match(view.text(), /86%/)
    view.app.unmount()
  })
})

test('이력을 못 읽으면 오류와 다시 시도가 있다', async () => {
  let broken = true
  await signedIn({ rows: [row('r1', '산책')], history: () => (broken ? reject(500) : HISTORY) }, async ({ calls }) => {
    const view = await panel()
    assert.equal(view.one('state').state, 'error')
    assert.equal(view.one('state').action.label, '다시 시도')
    assert.equal(view.find('b').length, 0)
    broken = false
    view.one('state').action.onClick(); await settle()
    assert.equal(calls.length, 2)
    assert.equal(view.find('b').length, 3)
    view.app.unmount()
  })
})

test('루틴이 없으면 /routines로 가는 루틴 만들기가 있다', async () => {
  await signedIn({ rows: [], history: () => HISTORY }, async ({ calls }) => {
    const view = await panel()
    assert.equal(view.one('state').state, 'empty')
    assert.deepEqual({ ...view.one('state').action }, { label: '루틴 만들기', to: '/routines' })
    assert.deepEqual(calls, [])
    view.app.unmount()
  })
})

test('중지한 루틴은 고를 수 있고 중지 배지가 있다', async () => {
  await signedIn({ rows: [row('r1', '산책'), row('r2', '독서', { paused: true })], history: () => HISTORY }, async () => {
    const view = await panel()
    assert.equal(view.find('badge').length, 0)
    await view.choose('r2')
    assert.equal(view.one('badge').label, '중지됨')
    assert.match(view.text(), /86%/)
    view.app.unmount()
  })
})

test('칸 영역은 role=img와 수행·놓침·쉼 수의 이름을 갖고 키보드로 스크롤된다', async () => {
  await signedIn({ rows: [row('r1', '산책')], history: () => HISTORY }, async () => {
    const view = await panel()
    const cells = view.find('div').find((el) => el.role === 'img')
    assert.equal(cells['aria-label'], '수행 6, 놓침 1, 쉼 2')
    assert.equal(cells.tabindex, '0')
    assert.equal(view.find('i').filter((el) => el['data-status'] && el['data-status'] !== 'outside' && el.up.up === cells).length, 365)
    for (const word of ['수행', '놓침', '쉼', '아직', '빈칸은 회차가 아닌 날']) assert.ok(view.text().includes(word), word)
    view.app.unmount()
  })
})

test('예시 문구와 고정 수치가 없다', () => {
  const text = [VIEW, PANEL].map((file) => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')).join('')
  assert.doesNotMatch(text, /시연용|예시 데이터|아침 스트레칭|<b>\d/)
  assert.doesNotMatch(text, /\s:?style="/)
})
