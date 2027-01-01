// 일정에서 시작한 실제 기록과 그 일정의 계획 시간 차이(planGaps)를 검사한다(DEC-315). 저장된 원본 연결로만 잇는다.
import test, { before, after, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { load, startSsr, stopSsr } from './helpers/ssr.mjs'

const DAY = '2026-12-18'
const DAILY = { frequency: 'daily', interval: 1, weekdays: [], endMode: 'never', until: '', count: 1, exceptions: [] }
let planGaps, eventsOn, zone
before(async () => {
  await startSsr()
  const { dayBoundary } = await load('features/records/dayBoundary.mjs')
  zone = (timeZone = 'UTC', startHour = 0) => Object.assign(dayBoundary.state, { timeZone, startHour })
  zone(); ({ planGaps, eventsOn } = await load('features/planner/dayData.js'))
})
after(stopSsr)
afterEach(() => zone())

const event = (over = {}) => ({ id: 'e1', title: '기획 회의', startDate: DAY, startTime: '09:00', endDate: DAY, endTime: '10:30', ...over })
const at = (time, day = DAY) => day + 'T' + time + ':00Z'
const record = (id, from, to, over = {}) => ({ id, title: '다른 제목', state: 'COMPLETED', sourceKind: 'schedule', sourceId: 'e1', startedAt: from.includes('T') ? from : at(from), endedAt: to.includes('T') ? to : at(to), pauses: [], ...over })
const gaps = (events, records, { recording = null, date = DAY } = {}) => planGaps({ date, events: eventsOn(events, date), records, recording })
const minutes = (...args) => gaps(...args).map((gap) => gap.minutes)

test('sums every record started from the event and compares with the full occurrence', () => {
  assert.deepEqual(gaps([event()], [record('b', '10:00', '10:20'), record('a', '09:10', '10:00')]), [{ key: `e1:${DAY}`, title: '기획 회의', minutes: -20, lastRecordId: 'b' }])
  assert.deepEqual(minutes([event()], [record('a', '09:00', '11:00')]), [30])
  assert.deepEqual(gaps([event()], []), [], '기록이 없으면 말하지 않는다')
  // 30초씩 두 번이면 1분이다. 기록마다 내리지 않는다
  assert.deepEqual(minutes([event()], [record('a', at('09:00'), DAY + 'T10:00:30Z'), record('b', at('10:10'), DAY + 'T10:10:30Z')]), [-29])
})

test('uses pauses-free seconds', () => {
  assert.deepEqual(minutes([event()], [record('a', '09:00', '10:30', { pauses: [{ from: at('09:30'), to: at('09:40') }] })]), [-10])
})

test('compares ids as text', () => {
  assert.deepEqual(minutes([event({ id: 7 })], [record('a', '09:00', '10:00', { sourceId: '7' })]), [-30])
  assert.deepEqual(minutes([event({ id: '7' })], [record('a', '09:00', '10:00', { sourceId: 7 })]), [-30])
})

test('counts a record only on the day it started, using the day start hour', () => {
  const late = [record('a', at('02:00', '2026-12-19'), at('02:30', '2026-12-19'))], night = event({ startTime: '23:00', endDate: '2026-12-19', endTime: '03:00' })
  assert.deepEqual(minutes([night], late), [], '0시에 시작하는 하루면 다음 날 기록이다')
  assert.deepEqual(minutes([night], late, { date: '2026-12-19' }), [-210])
  zone('UTC', 4)
  assert.deepEqual(minutes([night], late), [-210])
})

test('a record past midnight is not cut', () => {
  const night = event({ startTime: '23:00', endDate: '2026-12-19', endTime: '01:00' }), rows = [record('a', '23:00', at('01:30', '2026-12-19'))]
  assert.deepEqual(minutes([night], rows), [30])
  assert.deepEqual(minutes([night], rows, { date: '2026-12-19' }), [])
})

test('skips an event with two occurrences that day', () => {
  const nightly = event({ startTime: '23:00', endDate: '2026-12-19', endTime: '01:00', recurrence: DAILY })
  assert.equal(eventsOn([nightly], '2026-12-20').length, 2)
  assert.deepEqual(minutes([nightly], [record('a', at('23:00', '2026-12-20'), at('23:30', '2026-12-20'))], { date: '2026-12-20' }), [])
})

test('skips an event whose record is still running', () => {
  const live = { id: 'r', sourceKind: 'schedule', sourceId: 'e1', state: 'RUNNING', startedAt: at('10:00') }, done = [record('a', '09:00', '09:30')]
  assert.deepEqual(minutes([event()], done, { recording: live }), [])
  assert.deepEqual(minutes([event()], done, { recording: { ...live, sourceId: 'e2' } }), [-60])
})

test('skips demo events, task records and unlinked records', () => {
  assert.deepEqual(gaps([event({ origin: 'demo' })], [record('a', '09:00', '10:00')]), [])
  assert.deepEqual(gaps([event()], [record('a', '09:00', '10:00', { sourceKind: 'task' }), record('b', '09:00', '10:00', { title: '기획 회의', sourceKind: undefined, sourceId: undefined })]), [])
})

test('repeating events compare with that day only', () => {
  const daily = event({ recurrence: DAILY }), rows = [record('a', '09:00', '10:00'), record('b', at('09:00', '2026-12-19'), at('11:00', '2026-12-19'))]
  assert.deepEqual(gaps([daily], rows).map((gap) => [gap.key, gap.minutes]), [[`e1:${DAY}`, -30]])
  assert.deepEqual(gaps([daily], rows, { date: '2026-12-19' }).map((gap) => [gap.key, gap.minutes]), [['e1:2026-12-19', 30]])
})

test('says nothing about an occurrence longer than a day, on any of its dates', () => {
  const long = event({ endDate: '2026-12-20', endTime: '18:00' })
  for (const date of [DAY, '2026-12-19', '2026-12-20']) assert.deepEqual(gaps([long], [record('a', at('09:00', date), at('11:00', date))], { date }), [], date)
  assert.deepEqual(minutes([event({ endDate: '2026-12-19', endTime: '09:00' })], [record('a', '09:00', '11:00')]), [-1320], '꼭 하루는 비교한다')
})

test('equal time gives 0', () => {
  assert.deepEqual(minutes([event()], [record('a', '09:00', '10:30')]), [0])
})
