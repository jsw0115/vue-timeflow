// 일간·카테고리·비교 통계가 내 계정의 실제 기록만, 계정의 오늘 기준 기간으로 보이는지 검사한다(FD-40).
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile, h } from 'vue'
import { createRouter, createMemoryHistory } from 'vue-router'
import postcss from 'postcss'
import { startSsr, stopSsr, load, drawn } from './helpers/ssr.mjs'
import { compareRange, categoryRange, isOpen } from '../src/features/stats/periods.mjs'

before(startSsr)
after(stopSsr)

const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((resolve) => setTimeout(resolve, 1)) }
const DAILY = 'views/stats/StatsDailyView.vue', CATEGORY = 'views/stats/StatsCategoryView.vue', COMPARE = 'views/stats/StatsCompareView.vue'
const days = (from, to) => (Date.parse(to) - Date.parse(from)) / 86400000

test('비교 기간은 계정 오늘에서 끝나고 월 말·윤년에도 367일을 넘지 않는다', () => {
  assert.deepEqual(compareRange('day', '2026-12-23'), { from: '2026-12-10', to: '2026-12-23' })
  assert.deepEqual(compareRange('week', '2026-12-23'), { from: '2026-11-02', to: '2026-12-23' })
  assert.deepEqual(compareRange('month', '2026-12-23'), { from: '2026-07-01', to: '2026-12-23' })
  assert.equal(compareRange('month', '2028-02-29').from, '2027-09-01')
  assert.equal(compareRange('month', '2027-03-31').from, '2026-10-01')
  assert.deepEqual(categoryRange('2026-12-23'), { from: '2026-11-02', to: '2026-12-23', previousFrom: '2026-09-07', previousTo: '2026-10-28' })
  for (let date = '2027-12-25'; date <= '2029-01-05'; date = new Date(Date.parse(date) + 86400000).toISOString().slice(0, 10)) {
    for (const unit of ['day', 'week', 'month']) assert.ok(days(compareRange(unit, date).from, date) < 366, unit + date)
    assert.ok(days(categoryRange(date).previousFrom, date) < 366, date)
  }
})

test('오늘이 든 날·주·달만 진행 중이다', () => {
  assert.equal(isOpen('day', '2026-12-23', '2026-12-23'), true)
  assert.equal(isOpen('day', '2026-12-22', '2026-12-23'), false)
  assert.equal(isOpen('week', '2026-12-21', '2026-12-27'), true)
  assert.equal(isOpen('week', '2026-12-14', '2026-12-21'), false)
  assert.equal(isOpen('month', '2026-12-01', '2026-12-31'), true)
  assert.equal(isOpen('month', '2026-11-01', '2026-12-01'), false)
})

// ---- 화면 ----
const source = (file) => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
/** 자식 화면 조각도 가짜 DOM에 그리도록 template을 다시 컴파일한다(drawn은 맨 위 화면만 해 준다) */
async function client(file) {
  const sfc = (await load(file)).default, text = source(file)
  const setup = sfc.setup && ((props, context) => { const { __isScriptSetup, ...state } = Object.getOwnPropertyDescriptors(sfc.setup(props, context)); return Object.defineProperties({}, state) })
  return { ...sfc, ssrRender: undefined, setup, render: compile(text.slice(text.indexOf('<template>') + 10, text.lastIndexOf('</template>'))) }
}
async function open(file) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }] })
  return drawn(file, {}, {
    ShareSignIn: await client('components/share/ShareSignIn.vue'),
    ReportTable: await client('components/workreport/ReportTable.vue'),
    StatsBars: await client('features/stats/StatsBars.vue'),
    RouterLink: { props: ['to'], render() { return h('a', { href: this.to }, this.$slots.default?.()) } },
    AppIcon: { render: () => null },
  }, [router])
}
const nodes = (el) => [el, ...el.kids.flatMap(nodes)]
const textOf = (el) => nodes(el).map((node) => node.text).join('')
const button = (view, name) => view.find('button').find((el) => el['aria-label'] === name || textOf(el).trim() === name)
const links = (view) => view.find('a').map((el) => el.href)
const click = async (el) => { el.on.click({ preventDefault() {} }); await settle() }

const row = (date, minutes, category = '업무') => ({ date, minutes, category, kind: 'recording', id: date + category, recordId: date + category })
/** 서버 InsightService가 주는 모양. 요청한 기간의 행만 준다 */
function statsOf(data, from, to) {
  const inside = (rows = []) => rows.filter((item) => item.date >= from && item.date <= to)
  const planned = inside(data.planned), actual = inside(data.actual), focus = inside(data.focus)
  const tasks = inside(data.tasks).map((task) => ({ kind: 'task', done: true, ...task }))
  const sum = (rows) => rows.reduce((total, item) => total + item.minutes, 0)
  const names = [...new Set([...planned, ...actual].map((item) => item.category))]
  return {
    from, to, timeZone: 'Asia/Seoul', dayStartHour: data.startHour ?? 0,
    plannedMinutes: sum(planned), actualMinutes: sum(actual), focusMinutes: sum(focus), completedTasks: tasks.filter((t) => t.done).length, totalTasks: tasks.length,
    categories: names.map((category) => ({ category, plannedMinutes: sum(planned.filter((i) => i.category === category)), actualMinutes: sum(actual.filter((i) => i.category === category)) })),
    sources: { planned, actual, focus, tasks },
  }
}
/** 계정·시각·자료를 정하고 화면 하나를 연다. asked는 서버에 요청한 통계 기간이다 */
async function withAccount(t, { file, data = {}, now = '2026-12-23T12:00:00+09:00', user = 'stats-1', reply }, run) {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(now) })
  const { session } = await load('features/auth/session.js')
  const asked = []
  t.mock.method(globalThis, 'fetch', async (url) => {
    const ok = (body) => ({ ok: true, status: 200, json: async () => ({ success: true, data: body }) })
    if (String(url).includes('/api/user/profile')) return data.noProfile ? { ok: false, status: 500, json: async () => ({ success: false }) } : ok({ id: session.userId, timeZone: 'Asia/Seoul', extra: { dayStartHour: data.startHour ?? 0 } })
    const address = new URL(String(url), 'http://localhost')
    if (!address.pathname.endsWith('/api/stat/plan-actual')) throw new Error('offline')
    const from = address.searchParams.get('from'), to = address.searchParams.get('to')
    asked.push([from, to])
    const answer = await reply?.(session.userId, asked.length)
    if (answer === 'fail') return { ok: false, status: 500, json: async () => ({ success: false, message: '잠시 뒤 다시 시도해 주세요.' }) }
    return ok(statsOf(answer ?? data, from, to))
  })
  let view
  try {
    session.userId = user ?? undefined
    await settle()
    view = await open(file)
    await settle()
    await run({ view, asked, session })
  } finally {
    view?.app.unmount()
    session.userId = undefined
    await settle()
  }
}

for (const file of [DAILY, CATEGORY, COMPARE]) {
  test(`${file}: 로그아웃이면 로그인 안내만 보이고 통계를 부르지 않는다`, async (t) => {
    await withAccount(t, { file, user: null }, async ({ view, asked }) => {
      assert.match(view.text(), /로그인하면/)
      assert.deepEqual(asked, [])
      assert.equal(view.find('table').length, 0)
      assert.equal(view.find('svg').length, 0)
      assert.doesNotMatch(view.text(), /예시|\d시간|\d분|%/)
    })
  })

  test(`${file}: 기록이 없으면 0이나 예시 대신 없다고 알린다`, async (t) => {
    await withAccount(t, { file }, async ({ view, asked }) => {
      assert.ok(asked.length > 0)
      assert.match(view.text(), /기록이 아직 없어요/)
      assert.equal(view.find('svg').length, 0)
      assert.doesNotMatch(view.text(), /NaN|Infinity|0분/)
    })
  })

  test(`${file}: 계정이 바뀌면 앞 계정 값을 바로 비우고 늦게 온 앞 계정 응답은 버린다. 실패하면 다시 시도할 수 있다`, async (t) => {
    const mine = { actual: [row('2026-12-23', 75, '앞계정분류')] }
    let release, mode = 'ok'
    await withAccount(t, {
      file,
      reply: (user) => {
        if (mode === 'fail') return 'fail'
        if (user !== 'stats-1') return {}
        return mode === 'hang' ? new Promise((resolve) => { release = () => resolve(mine) }) : mine
      },
    }, async ({ view, session }) => {
      assert.match(view.text(), /앞계정분류/)
      session.userId = 'stats-2'
      await settle()
      assert.doesNotMatch(view.text(), /앞계정분류/)
      mode = 'hang'
      session.userId = 'stats-1'
      await settle()
      mode = 'ok'
      session.userId = 'stats-2'
      await settle()
      release()
      await settle()
      assert.doesNotMatch(view.text(), /앞계정분류/)
      mode = 'fail'
      session.userId = 'stats-1'
      await settle()
      assert.match(view.text(), /잠시 뒤 다시 시도해 주세요/)
      assert.doesNotMatch(view.text(), /앞계정분류|기록이 아직 없어요/)
      mode = 'ok'
      await click(button(view, '다시 시도'))
      assert.match(view.text(), /앞계정분류/)
    })
  })
}

test('계정 정보를 못 불러오면 통계를 부르지 않고, 다시 시도하면 불러온다', async (t) => {
  const data = { noProfile: true, actual: [row('2026-12-23', 75)] }
  await withAccount(t, { file: DAILY, data, user: 'stats-profile' }, async ({ view, asked }) => {
    assert.match(view.text(), /계정 정보를 불러오지 못했어요/)
    assert.deepEqual(asked, [])
    data.noProfile = false
    await click(button(view, '다시 시도'))
    assert.match(view.text(), /1시간 15분/)
    assert.equal(asked.length, 1)
  })
})

test('일간: 고른 날의 계획·실제·집중 시간, 완료한 할 일, 분류별 표를 보이고 날짜를 옮긴다', async (t) => {
  const data = {
    planned: [row('2026-12-23', 120), row('2026-12-23', 30, '업무시간')],
    actual: [row('2026-12-23', 90), row('2026-12-22', 45, '공부')],
    focus: [row('2026-12-23', 25)],
    tasks: [{ date: '2026-12-23', id: 1, recordId: 1 }],
  }
  await withAccount(t, { file: DAILY, data }, async ({ view, asked }) => {
    assert.deepEqual(asked.at(-1), ['2026-12-23', '2026-12-23'])
    const text = view.text()
    for (const shown of ['2시간 30분', '1시간 30분', '25분', '1개', '업무시간', '계획보다 30분 적어요', 'Asia/Seoul 기준', '2026-12-23']) assert.ok(text.includes(shown), shown)
    // 원본 목록은 하루를 받지 못하므로 잇지 않는다
    assert.deepEqual(links(view), [])
    await click(button(view, '이전 날'))
    assert.deepEqual(asked.at(-1), ['2026-12-22', '2026-12-22'])
    assert.match(view.text(), /45분/)
    await click(button(view, '다음 날'))
    assert.deepEqual(asked.at(-1), ['2026-12-23', '2026-12-23'])
    const [input] = view.inputs()
    input.on.change({ target: { value: '2026-11-01' } })
    await settle()
    assert.deepEqual(asked.at(-1), ['2026-11-01', '2026-11-01'])
    await click(button(view, '오늘'))
    assert.deepEqual(asked.at(-1), ['2026-12-23', '2026-12-23'])
  })
})

test('일간: 도넛과 범례는 같은 조각 결과를 쓰고, 사용자가 지은 분류 이름은 옮기지 않는다', async (t) => {
  const { donutBackground, groupSlices } = await load('design-system/donut.mjs')
  const { setBodyLocale } = await load('store/locale.js')
  const data = { actual: [row('2026-12-23', 90), row('2026-12-23', 30, '계획')] }
  setBodyLocale('en')
  try {
    await withAccount(t, { file: DAILY, data }, async ({ view }) => {
      const slices = groupSlices([{ label: '업무', value: 90 }, { label: '계획', value: 30 }])
      assert.equal(view.find('strong')[0].style.background, donutBackground(slices))
      assert.deepEqual(view.find('i').filter((el) => el.style?.background).map((el) => el.style.background), slices.map((s) => s.mark))
      // '계획'은 사전에 있는 낱말이지만 분류 이름으로는 그대로 둔다
      assert.ok(view.find('li').some((el) => textOf(el).startsWith('계획')))
    })
  } finally { setBodyLocale('ko') }
})

test('하루 시작 시각 전이면 전날이 오늘이다', async (t) => {
  await withAccount(t, { file: DAILY, data: { startHour: 5 }, now: '2026-12-23T04:59:00+09:00', user: 'stats-early' }, async ({ view, asked }) => {
    assert.deepEqual(asked.at(-1), ['2026-12-22', '2026-12-22'])
    assert.match(view.text(), /기록이 아직 없어요/)
  })
})

// 서버 합계도 오늘 화면처럼 겹친 시간을 한 번만 센다(DEC-250). 분류는 먼저 시작한 쪽이다
for (const file of [DAILY, COMPARE, CATEGORY]) test(`${file}: 겹친 시간은 한 번만 센다고 알린다`, async (t) => {
  const twice = [row('2026-12-23', 60), row('2026-12-23', 60)]
  const data = { planned: twice, actual: twice }
  await withAccount(t, { file, data }, async ({ view }) => {
    assert.match(view.text(), /2시간/)
    assert.match(view.text(), /겹친 시간은 먼저 시작한 쪽에 한 번만 넣어요\./)
  })
})

test('카테고리: 8주 추이와 앞 8주(같은 길이)와의 차이를 보이고 이번 주는 진행 중이다', async (t) => {
  const data = { actual: [row('2026-12-22', 60), row('2026-12-15', 120), row('2026-12-08', 30), row('2026-10-27', 90), row('2026-10-30', 500), row('2026-12-16', 40, '공부')] }
  await withAccount(t, { file: CATEGORY, data }, async ({ view, asked }) => {
    assert.deepEqual(asked, [['2026-09-07', '2026-12-23']])
    const text = view.text()
    // 이번 8주의 업무 210분, 앞 8주의 같은 길이(9/7~10/28) 90분. 10/30은 어느 쪽에도 넣지 않는다
    for (const shown of ['3시간 30분', '앞 기간보다 2시간 많아요', '진행 중', '+1시간 30분', '2026-11-02 ~ 2026-12-23']) assert.ok(text.includes(shown), shown)
    assert.doesNotMatch(text, /8시간 20분|목표|확률/)
    // 끝난 주의 전체 실제 기록만 원본에 잇는다
    assert.deepEqual(links(view).sort(), ['2026-12-07', '2026-12-14'].map((date) => `/stats/sources?figure=actual&range=week&date=${date}`))
    await click(view.find('button').find((el) => textOf(el).trim() === '공부'))
    assert.match(view.text(), /앞 기간에 기록이 없어 비교하지 않았어요/)
    assert.doesNotMatch(view.text(), /Infinity|NaN/)
  })
})

test('비교: 일 14일·주 8주·월 6개월의 계획과 실제, 분류별 차이를 보이고 끝난 주·달만 원본에 잇는다', async (t) => {
  const data = { planned: [row('2026-12-15', 120), row('2026-11-10', 60)], actual: [row('2026-12-15', 100), row('2026-12-22', 50), row('2026-11-11', 0, '휴식')] }
  await withAccount(t, { file: COMPARE, data }, async ({ view, asked }) => {
    assert.deepEqual(asked.at(-1), ['2026-11-02', '2026-12-23'])
    let text = view.text()
    for (const shown of ['3시간', '2시간 30분', '계획보다 30분 적어요', '진행 중', '비교할 계획 없음', 'Asia/Seoul 기준']) assert.ok(text.includes(shown), shown)
    assert.doesNotMatch(text, /목표|확률|추세|%/)
    // 끝난 주의 실제 기록만 잇는다
    assert.deepEqual(links(view), ['/stats/sources?figure=actual&range=week&date=2026-12-14'])
    await click(button(view, '일별'))
    assert.deepEqual(asked.at(-1), ['2026-12-10', '2026-12-23'])
    assert.deepEqual(links(view), [])
    await click(button(view, '월별'))
    assert.deepEqual(asked.at(-1), ['2026-07-01', '2026-12-23'])
    assert.deepEqual(links(view), [])
  })
})

// ---- 숫자 자리의 빈 안내와 도넛 가운데 ----
const metrics = (view) => view.find('article').map((card) => card.kids.find((kid) => kid.tag === 'b')).map((value) => [textOf(value), value.class])
test('일간: 값이 없는 지표는 숫자 글씨 대신 빈 안내 모양으로 보인다', async (t) => {
  await withAccount(t, { file: DAILY, data: { actual: [row('2026-12-23', 75)] } }, async ({ view }) => {
    assert.deepEqual(metrics(view), [['1시간 15분', 'figure'], ['기록이 아직 없어요.', 'figure-empty'], ['기록이 아직 없어요.', 'figure-empty'], ['기록이 아직 없어요.', 'figure-empty']])
  })
})

test('비교: 없음·비교할 계획 없음은 빈 안내 모양이다', async (t) => {
  await withAccount(t, { file: COMPARE, data: { actual: [row('2026-12-22', 50)] } }, async ({ view }) => {
    assert.deepEqual(metrics(view), [['없음', 'figure-empty'], ['50분', 'figure'], ['비교할 계획 없음', 'figure-empty']])
  })
})

const rule = (file, selector) => {
  const found = {}
  postcss.parse(source(file)).walkRules((r) => { if (r.selector === selector && r.parent.type === 'root') r.walkDecls((d) => { found[d.prop] = d.value }) })
  return found
}
test('빈 안내는 큰 숫자 글씨 규칙보다 앞서는 본문 크기·흐린 색이고, 연간 플래너·원본 화면도 같은 모양을 쓴다', () => {
  const empty = rule('typography.css', '.metrics b.figure-empty')
  assert.equal(empty.color, 'var(--color-muted)')
  assert.equal(empty['font-size'], 'var(--type-body-size)')
  assert.match(source('views/planner/PlannerYearlyView.vue'), /'figure-empty': focus\.empty[\s\S]*'figure-empty': !streak/)
  assert.match(source('views/stats/StatsSourcesView.vue'), /summary\.empty \? 'figure-empty'[\s\S]*rows\.length \? 'figure' : 'figure-empty'[\s\S]*\.source-figures b\.figure-empty/)
})

test('도넛 가운데 글은 구멍(고리 안쪽) 너비를 넘지 않고 낱말 안에서는 줄을 바꾸지 않는다', () => {
  const hole = 100 - 2 * parseFloat(rule('styles.css', '.cat>strong::before').inset)
  const text = rule('styles.css', '.cat>strong')
  assert.ok(parseFloat(text['grid-template-columns']) <= hole, `글 칸 ${text['grid-template-columns']}, 구멍 ${hole}%`)
  assert.equal(text['word-break'], 'keep-all')
  assert.equal(text['text-align'], 'center')
})
