// 루틴 히스토리(DEC-261)의 날짜 자리 배치·월별 요약과 화면 상태를 검증한다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { historyWeeks, monthlyHistory } from '../src/features/records/routineHistory.mjs'
import { addDays } from '../src/features/work/workSummary.mjs'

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
