// 타임라인의 기록 중 블록(자리·문구·자람·정착)과 지금선 맥동을 검사한다(DESIGN.md 4장 Plan and Actual, 시그니처 모션).
import test, { before, after, afterEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse } from '@vue/compiler-sfc'
import { effectScope, nextTick, ref } from 'vue'
import { drawn, load, render, startSsr, stopSsr } from './helpers/ssr.mjs'

const DT = 'features/planner/DayTimeline.vue', DAY = '2026-12-18'
const read = (path) => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
const at = (time, day = DAY) => day + 'T' + time + ':00Z', ms = (time, day) => Date.parse(at(time, day))
const running = (over = {}) => ({ id: 'r1', title: '자료 정리', state: 'RUNNING', startedAt: at('10:00'), endedAt: null, pauses: [], ...over })
const paused = (from, over = {}) => running({ state: 'PAUSED', pauses: [{ from: at(from), to: null }], ...over })
const finish = (endedAt, id = 'r1') => ({ kind: 'finish', id, body: { endedAt } })
const number = (html, name) => Number(html.match(new RegExp(`--tl-${name}:([\\d.]+)%`))?.[1])
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.01, `${actual} ≠ ${expected}`)

let zone, recordingOn, view = null
before(async () => {
  await startSsr()
  const { dayBoundary } = await load('features/records/dayBoundary.mjs')
  zone = (timeZone = 'UTC', startHour = 0) => Object.assign(dayBoundary.state, { timeZone, startHour })
  zone(); recordingOn = (await load('features/planner/dayData.js')).recordingOn
})
after(stopSsr)
afterEach(() => { view?.app.unmount(); view = null; mock.timers.reset(); delete globalThis.document; zone() })

/** 화면처럼 recordingOn의 결과를 넘겨 그린다. */
const draw = async ({ recording, pending = null, now, ...props }) => (await render(DT, { date: DAY, fullDay: true, ...recordingOn({ date: props.date ?? DAY, recording, pending, now }), ...props })).replace(/<!--.*?-->/g, '')

test('a running record is drawn from start to now with its label', async () => {
  const h = await draw({ recording: running(), now: ms('10:25') })
  assert.match(h, /<li class="tl-item tl-recording"/); assert.match(h, /<span class="sr-only">기록 중: 자료 정리, 25분 경과<\/span>/)
  assert.match(h, /aria-hidden="true"><small class="tl-tag">기록 중<\/small><b>자료 정리<\/b>/)
  near(number(h, 'start'), 10 / 24 * 100); near(number(h, 'span'), Math.max(2, 25 / 1440 * 100))
  assert.doesNotMatch(await render(DT, { date: DAY, fullDay: true }), /tl-recording/)
})

test('a paused record stops at the pause and says 일시정지', async () => {
  const h = await draw({ recording: paused('12:00'), now: ms('15:00') })
  assert.match(h, /일시정지: 자료 정리, 2시간 경과/); assert.match(h, /<small class="tl-tag">일시정지<\/small>/); near(number(h, 'span'), 2 / 24 * 100)
  // 끝낸 일시정지는 자리에는 들어가고 경과에서는 빠진다
  const again = await draw({ recording: running({ pauses: [{ from: at('11:00'), to: at('12:00') }] }), now: ms('13:00') })
  assert.match(again, /기록 중: 자료 정리, 2시간 경과/); near(number(again, 'span'), 3 / 24 * 100)
})

test('a kept finish draws until its endedAt', async () => {
  near(number(await draw({ recording: running(), pending: finish(at('12:00')), now: ms('18:00') }), 'span'), 2 / 24 * 100)
  near(number(await draw({ recording: running(), pending: finish(at('09:00'), 'other'), now: ms('16:00') }), 'span'), 6 / 24 * 100)
  near(number(await draw({ recording: running(), pending: { kind: 'start', body: {} }, now: ms('16:00') }), 'span'), 6 / 24 * 100)
  // 멈춘 채 끝낸 기록도 종료 시각까지 그린다. 경과는 멈춘 때까지다
  const kept = await draw({ recording: paused('12:00'), pending: finish(at('14:00')), now: ms('18:00') })
  near(number(kept, 'span'), 4 / 24 * 100); assert.match(kept, /일시정지: 자료 정리, 2시간 경과/)
})

test('a record from the previous day starts at the day start, one outside the day is not drawn', async () => {
  const late = running({ startedAt: at('23:00', '2026-12-17') })
  const h = await draw({ recording: late, now: ms('03:00') })
  assert.equal(number(h, 'start'), 0); near(number(h, 'span'), 3 / 24 * 100); assert.match(h, /4시간 경과/)
  near(number(await draw({ date: '2026-12-17', recording: late, now: ms('03:00') }), 'span'), 1 / 24 * 100)
  for (const [date, recording] of [['2026-12-16', late], ['2026-12-19', late], [DAY, null], [DAY, undefined]]) assert.equal(recordingOn({ date, recording, pending: null, now: ms('03:00') }).recording, null)
  // 전날 멈춰 둔 기록은 오늘에 나오지 않는다. 하루 시작에 꼭 맞춰 시작한 기록은 0분이어도 나온다
  assert.equal(recordingOn({ date: DAY, recording: paused('23:30', { startedAt: at('23:00', '2026-12-17'), pauses: [{ from: at('23:30', '2026-12-17'), to: null }] }), pending: null, now: ms('03:00') }).recording, null)
  assert.match(await draw({ recording: running({ startedAt: at('00:00') }), now: ms('00:00') }), /tl-recording/)
})

test('the block follows the account time zone, not the browser', async () => {
  const before = process.env.TZ; process.env.TZ = 'America/Los_Angeles'; zone('Asia/Seoul', 4)
  try {
    // 서울 12-18 09:00~11:00, 하루 시작 04시
    const h = await draw({ recording: running({ startedAt: at('00:00') }), now: ms('02:00') })
    near(number(h, 'start'), 5 / 24 * 100); near(number(h, 'span'), 2 / 24 * 100)
    // 서울 12-19 03:00은 아직 12-18의 하루다
    assert.ok(recordingOn({ date: DAY, recording: running({ startedAt: at('18:00') }), pending: null, now: ms('18:10') }).recording)
  } finally { if (before === undefined) delete process.env.TZ; else process.env.TZ = before }
})

test('outside 08~23 it counts as hidden, and the plan filter hides it', async () => {
  const early = { recording: running({ startedAt: at('06:00') }), now: ms('07:00') }
  const hidden = await draw({ ...early, fullDay: false })
  assert.doesNotMatch(hidden, /tl-recording/); assert.match(hidden, /보이는 시간 밖에 1개가 있어요/)
  assert.doesNotMatch(await draw({ ...early, filter: 'plan' }), /tl-recording/)
  assert.match(await draw({ ...early, filter: 'actual' }), /tl-recording/)
})

test('now earlier than the start still draws one line', async () => {
  const h = await draw({ recording: running(), now: ms('09:00') })
  assert.match(h, /기록 중: 자료 정리, 0분 경과/); near(number(h, 'start'), 10 / 24 * 100); assert.equal(number(h, 'span'), 2)
})

/** 살아 있는 화면으로 그린다. set은 부모처럼 속성을 바꾸고, back은 화면이 다시 보이게 한다. */
async function live(props, now = at('10:00')) {
  const heard = {}
  globalThis.document = { body: {}, activeElement: null, visibilityState: 'visible', addEventListener(type, run) { heard[type] = run }, removeEventListener(type) { delete heard[type] } }
  await load(DT); mock.timers.enable({ apis: ['Date'], now: Date.parse(now) })
  view = await drawn(DT, { date: DAY, fullDay: true, nowMinutes: 600, nowMs: Date.parse(now), ...props })
  await nextTick()
  const line = () => view.find('div').find((el) => el.class === 'tl-now')
  return {
    heard, line, items: () => view.find('li'), pulses: () => line()['data-pulse'] !== undefined, grows: () => view.find('li').some((el) => el['data-grow'] !== undefined),
    set: async (next) => { Object.assign(view.app._instance.props, next); await nextTick() },
    back: async (state = 'visible') => { document.visibilityState = state; heard.visibilitychange(); await nextTick() },
  }
}

test('active and completed share one item', async () => {
  const s = await live({ recording: running() }), [before] = s.items()
  assert.equal(before.class, 'tl-item tl-recording')
  const done = running({ state: 'COMPLETED', endedAt: at('11:00') })
  await s.set({ recording: null, records: [done] })
  assert.equal(s.items().length, 1); assert.equal(s.items()[0], before); assert.equal(before.class, 'tl-item tl-actual')
  // 진행 중 기록과 목록을 따로 읽는 사이 끝난 기록은 한 번만 그린다
  await s.set({ recording: running() }); assert.equal(s.items().length, 1); assert.equal(s.items()[0].class, 'tl-item tl-actual')
})

test('totals ignore the running record', async () => {
  const { dayTotals, useDayData } = await load('features/planner/dayData.js'), { useRecording } = await load('features/recording/useRecording.js')
  const { records } = useRecording(), before = records.value, scope = effectScope()
  records.value = [running(), running({ id: 'r2', state: 'COMPLETED', endedAt: at('10:30') })]
  try {
    const day = scope.run(() => useDayData(ref(DAY)))
    assert.deepEqual(day.records.value.map((r) => r.id), ['r2'])
    assert.equal(dayTotals({ date: DAY, events: [], blocks: [], records: day.records.value }).actual, 30)
  } finally { records.value = before; scope.stop() }
})

test('grows only within two seconds of the start', async () => {
  const s = await live({}, at('10:00'))
  assert.equal(s.grows(), false)
  await s.set({ recording: running() }); assert.equal(s.grows(), true)
  s.items()[0].on.animationend(); await nextTick(); assert.equal(s.grows(), false, '다시 그려도 자라지 않는다')
  await s.set({ recording: null }); await s.set({ recording: running() }); assert.equal(s.grows(), false, '되돌린 같은 기록')
  await s.set({ recording: running({ id: 'r2', startedAt: new Date(ms('10:00') - 2001).toISOString() }) }); assert.equal(s.grows(), false)
  await s.set({ filter: 'plan' }); await s.set({ recording: running({ id: 'r3' }) }); await s.set({ filter: 'all' }); assert.equal(s.grows(), false, '숨긴 동안 시작했으면 나중에 자라지 않는다')
})

test('the now line pulses twice after a start and when the page is shown again, not when paused or after resume', async () => {
  const s = await live({ recording: running() })
  assert.equal(s.pulses(), true, '기록 중인 화면을 처음 열 때')
  const first = s.line()
  await s.set({ recording: running({ version: 2 }), nowMs: ms('10:01') }); assert.equal(s.line(), first, '다시 읽어도 새로 뛰지 않는다')
  await s.back('hidden'); assert.equal(s.line(), first)
  await s.back(); assert.notEqual(s.line(), first, '요소가 바뀌어야 움직임이 처음부터 돈다'); assert.equal(s.pulses(), true)
  await s.set({ recording: paused('10:01') }); assert.equal(s.pulses(), false)
  await s.back(); assert.equal(s.pulses(), false)
  await s.set({ recording: running() }); assert.equal(s.pulses(), false, '다시 시작')
  await s.set({ recording: running({ id: 'r2' }) }); assert.equal(s.pulses(), true, '새 기록')
  view.app.unmount(); view = null; assert.deepEqual(Object.keys(s.heard), [])
  const css = parse(read(DT)).descriptor.styles.map((x) => x.content).join('\n')
  assert.match(css, /\.tl-now\[data-pulse\]::before\s*\{\s*animation:\s*tl-pulse 2s var\(--ease-standard\) 2;?\s*\}/)
  assert.match(css, /@keyframes tl-pulse\s*\{\s*50%\s*\{\s*opacity:\s*\.4;?\s*\}\s*\}/)
})

test('no pulse without a running record, and pausing or finishing clears it', async () => {
  const s = await live({})
  assert.equal(s.pulses(), false); await s.back(); assert.equal(s.pulses(), false)
  await s.set({ recording: running() }); assert.equal(s.pulses(), true)
  await s.set({ recording: null }); assert.equal(s.pulses(), false)
  await s.set({ recording: running() }); assert.equal(s.pulses(), false, '되돌린 같은 기록')
})

test('both reduced-motion rules cover ::before and ::after', () => {
  const app = read('styles.css').match(/([^{}\n]*data-reduce-motion='on'\][^{}]*)\{([^}]*animation-duration[^}]*)\}/)
  const on = ":root[data-reduce-motion='on'] *"
  assert.deepEqual(app[1].split(',').map((s) => s.trim()), [on, on + '::before', on + '::after'])
  const system = read('design-system/components.css')
  assert.match(system, /prefers-reduced-motion: reduce\)\s*\{\s*\*,\s*\*::before,\s*\*::after\s*\{[^}]*animation-duration/)
})

test('styles: signal tint, 2px left line, settle over --dur-state, no new values', () => {
  const css = parse(read(DT)).descriptor.styles.map((s) => s.content).join('\n'), rule = css.match(/\n\.tl-recording\s*\{([^}]*)\}/)[1]
  assert.match(rule, /background:\s*var\(--c-signal-tint\)/); assert.match(rule, /border-left:\s*2px solid var\(--c-signal\)/); assert.match(rule, /color:\s*var\(--c-ink\)/)
  assert.match(rule, /min-height:\s*calc\(var\(--t-label-line\) \+ var\(--sp-2\) \* 2\)/); assert.match(rule, /top:\s*min\(var\(--tl-start\), calc\(100% - /)
  assert.match(css, /\.tl\[data-filter="all"\] \.tl-actual, \.tl\[data-filter="all"\] \.tl-recording\s*\{\s*left:/)
  assert.match(css.match(/\n\.tl-item\s*\{([^}]*)\}/)[1], /transition:\s*background-color var\(--dur-state\)[^;]*, border-color var\(--dur-state\)[^;]*, color var\(--dur-state\)/)
  assert.match(css, /\.tl-item\[data-grow\]\s*\{\s*animation:\s*tl-grow var\(--dur-enter\) var\(--ease-standard\)/)
  assert.match(css, /@keyframes tl-grow\s*\{\s*from\s*\{\s*clip-path:\s*inset\(0 0 100% 0\);?\s*\}\s*to\s*\{\s*clip-path:\s*inset\(0\);?\s*\}\s*\}/, '끝 값이 없으면 none과는 이어지지 않는다')
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/)
})

test('the now line passes behind the recording text, not through it', () => {
  const css = parse(read(DT)).descriptor.styles.map((s) => s.content).join('\n')
  // 최소 높이 블록은 지금보다 아래까지 내려가서, 글자가 지금선 위에 있지 않으면 시작 10~35분에 선이 글자를 긋는다
  assert.match(css, /\n\.tl-recording \.tl-text\s*\{\s*position:\s*relative;\s*z-index:\s*1;\s*background:\s*var\(--c-signal-tint\);?\s*\}/)
  assert.doesNotMatch(css.match(/\n\.tl-now\s*\{([^}]*)\}/)[1], /z-index/)
})
test('both views pass the running record through recordingOn', () => {
  for (const file of ['views/home/HomeView.vue', 'views/planner/PlannerDailyView.vue']) {
    const source = read(file)
    assert.match(source, /recordingOn\(\{ date: \w+\.value, recording: recording\.value, pending: pending\.value, now: now\.value \}\)/, file)
    assert.match(source, /<DayTimeline[^>]*:recording="live\.recording" :now-ms="live\.nowMs"/, file)
  }
})
