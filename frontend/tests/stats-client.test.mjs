// 통계 수치의 기간·시간대·기록 수 문구와 원본 목록 합계를 검사한다(PR-10 6단계, UT-200·UT-201).
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  EMPTY_TEXT, figureSummary, sourceRows, sourceTotal, formatMinutes, zoneText, periodText, sourcePath, createStatsClient,
  categoryShares, groupRows, periodChange,
} from '../src/features/stats/statsClient.mjs'

const week = {
  from: '2026-11-16', to: '2026-11-22', timeZone: 'Asia/Seoul', dayStartHour: 0,
  actualMinutes: 85, plannedMinutes: 90, focusMinutes: 25, completedTasks: 1, totalTasks: 2,
  sources: {
    actual: [
      { kind: 'planner', id: '2', recordId: '2', title: '보고서 작성', date: '2026-11-18', minutes: 45, category: '업무' },
      { kind: 'recording', id: 'a@2026-11-18', recordId: 'a', title: '독서', date: '2026-11-18', minutes: 30, category: '미분류' },
      { kind: 'recording', id: 'b@2026-11-22', recordId: 'b', title: '밤 산책', date: '2026-11-22', minutes: 10, category: '미분류' },
    ],
    planned: [{ kind: 'schedule', id: 's:2026-11-18', recordId: 's', title: '회의', date: '2026-11-18', minutes: 90, category: '업무' }],
    focus: [{ kind: 'focus', id: 'f', recordId: 'f', title: '집중', date: '2026-11-18', minutes: 25, category: '미분류' }],
    tasks: [{ kind: 'task', id: 't1', recordId: 't1', title: '보고', date: '2026-11-18', done: true }, { kind: 'task', id: 't2', recordId: 't2', title: '정리', date: null, done: false }],
  },
}

test('UT-200 실제 시간 수치의 원본 합계가 수치와 같고, 기간·시간대·기록 수가 함께 나온다', () => {
  const figure = figureSummary(week, 'actual')
  assert.equal(figure.text, '1시간 25분')
  assert.equal(figure.count, 3)
  assert.equal(figure.period, '2026-11-16 ~ 2026-11-22')
  assert.equal(figure.zone, 'Asia/Seoul 기준')
  assert.equal(sourceTotal(sourceRows(week, 'actual'), 'actual'), week.actualMinutes)
  for (const key of ['planned', 'focus']) assert.equal(sourceTotal(sourceRows(week, key), key), week[key + 'Minutes'])
})

test('하루 경계로 나뉜 기록은 여러 행이어도 한 건으로 세고, 반복 일정은 회차마다 센다', () => {
  const row = (kind, recordId, date, id = `${recordId}@${date}`) => ({ kind, id, recordId, title: 'x', date, minutes: 30, category: '업무' })
  const split = { ...week, sources: { ...week.sources,
    actual: [row('recording', 'a', '2026-11-18'), row('recording', 'a', '2026-11-19'), row('planner', 'a', '2026-11-18'), row('planner', 'a', '2026-11-19')],
    focus: [row('focus', 'f', '2026-11-18'), row('focus', 'f', '2026-11-19')],
    planned: [row('schedule', 's', '2026-11-18', 's:2026-11-18'), row('schedule', 's', '2026-11-19', 's:2026-11-19'), row('planner', 'p', '2026-11-18', 'p')] } }
  assert.deepEqual(['actual', 'focus', 'planned', 'tasks'].map((key) => figureSummary(split, key).count), [2, 1, 3, 1])
  assert.equal(sourceRows(split, 'actual').length, 4, '원본 목록에는 날짜별 행을 모두 보인다')
})

test('여러 날 일정 회차는 날짜마다 행이 있어도 한 건으로 센다(IMP-109 ②)', () => {
  const row = (date) => ({ kind: 'schedule', id: `s1:2026-11-18@${date}`, recordId: 's1', title: '워크숍', date, minutes: 60, category: '업무' })
  const planned = [row('2026-11-18'), row('2026-11-19'), { ...row('2026-11-20'), id: 's1:2026-11-25' }]
  assert.equal(figureSummary({ ...week, plannedMinutes: 180, sources: { ...week.sources, planned } }, 'planned').count, 2)
})

test('할 일 수치는 완료한 할 일만 원본으로 센다', () => {
  assert.equal(sourceTotal(sourceRows(week, 'tasks'), 'tasks'), week.completedTasks)
  assert.equal(figureSummary(week, 'tasks').text, '1개')
})

test('UT-201 원본이 없는 수치는 0 대신 "기록이 아직 없어요"를 보인다', () => {
  const empty = { ...week, actualMinutes: 0, sources: { actual: [], planned: [], focus: [], tasks: [] } }
  const figure = figureSummary(empty, 'actual')
  assert.equal(figure.empty, true)
  assert.equal(figure.text, EMPTY_TEXT)
  assert.doesNotMatch(figure.text, /0분|약|예상|추정/)
})

test('하루 시작 시각이 0시가 아니면 시간대 문구에 함께 적는다', () => {
  assert.equal(zoneText({ timeZone: 'Asia/Seoul', dayStartHour: 4 }), 'Asia/Seoul 기준 · 하루는 04:00에 시작')
  assert.equal(periodText({ from: '2026-11-18', to: '2026-11-18' }), '2026-11-18')
  assert.equal(formatMinutes(120), '2시간')
  assert.equal(formatMinutes(5), '5분')
})

test('원본 목록 주소와 대시보드 요청은 같은 기간을 가리킨다', async () => {
  assert.equal(sourcePath('actual', 'week', week), '/stats/sources?figure=actual&range=week&date=2026-11-16')
  const paths = []
  const client = createStatsClient({ request: async (path) => { paths.push(path); return week } })
  await client.dashboard('week', '2026-11-16')
  assert.deepEqual(paths, ['/api/stat/dashboard?range=week&date=2026-11-16'])
})

test('기간 조회는 plan-actual을 시작일·끝일로 부른다', async () => {
  const calls = []
  await createStatsClient({ request: async (path) => { calls.push(path); return week } }).period('2026-10-01', '2026-11-22')
  assert.deepEqual(calls, ['/api/stat/plan-actual?from=2026-10-01&to=2026-11-22'])
})

test('분류별 분과 비중을 실제 시간이 많은 순서로 주고, 합계가 0이면 비중은 null이다', () => {
  const categories = [{ category: '공부', plannedMinutes: 30, actualMinutes: 20 }, { category: '업무', plannedMinutes: 90, actualMinutes: 60 }]
  assert.deepEqual(categoryShares({ categories }), [
    { category: '업무', plannedMinutes: 90, actualMinutes: 60, plannedShare: 0.75, actualShare: 0.75 },
    { category: '공부', plannedMinutes: 30, actualMinutes: 20, plannedShare: 0.25, actualShare: 0.25 },
  ])
  assert.deepEqual(categoryShares({ categories: [{ category: '업무', plannedMinutes: 90, actualMinutes: 0 }] }),
    [{ category: '업무', plannedMinutes: 90, actualMinutes: 0, plannedShare: 1, actualShare: null }])
  assert.deepEqual(categoryShares(null), [])
})

const rows = (...pairs) => pairs.map(([date, minutes]) => ({ date, minutes }))

test('일 묶음은 빈 날을 0으로 채우고 자료 없음을 표시하며, 기간 밖 행은 세지 않는다', () => {
  assert.deepEqual(groupRows(rows(['2028-02-28', 10], ['2028-02-28', 5], ['2028-03-01', 7], ['2028-03-02', 99]), 'day', '2028-02-28', '2028-03-01'), [
    { from: '2028-02-28', to: '2028-02-28', minutes: 15, empty: false },
    { from: '2028-02-29', to: '2028-02-29', minutes: 0, empty: true },
    { from: '2028-03-01', to: '2028-03-01', minutes: 7, empty: false },
  ])
})

test('주 묶음은 월요일에 시작하고 해를 걸치며, 양끝은 조회 기간으로 자른다', () => {
  assert.deepEqual(groupRows(rows(['2026-12-31', 30], ['2027-01-03', 10], ['2027-01-04', 5]), 'week', '2026-12-30', '2027-01-12'), [
    { from: '2026-12-30', to: '2027-01-03', minutes: 40, empty: false },
    { from: '2027-01-04', to: '2027-01-10', minutes: 5, empty: false },
    { from: '2027-01-11', to: '2027-01-12', minutes: 0, empty: true },
  ])
})

test('월 묶음은 윤년 2월의 끝날을 맞춘다', () => {
  assert.deepEqual(groupRows(rows(['2028-02-29', 60]), 'month', '2027-12-01', '2028-03-31').map((b) => [b.from, b.to, b.minutes]), [
    ['2027-12-01', '2027-12-31', 0], ['2028-01-01', '2028-01-31', 0], ['2028-02-01', '2028-02-29', 60], ['2028-03-01', '2028-03-31', 0],
  ])
})

test('앞 기간과의 차이는 앞 기간이 0이면 비율이 null이다', () => {
  assert.deepEqual(periodChange(90, 60), { difference: 30, ratio: 0.5 })
  assert.deepEqual(periodChange(0, 60), { difference: -60, ratio: -1 })
  assert.deepEqual(periodChange(30, 0), { difference: 30, ratio: null })
  assert.deepEqual(periodChange(0, 0), { difference: 0, ratio: null })
})
