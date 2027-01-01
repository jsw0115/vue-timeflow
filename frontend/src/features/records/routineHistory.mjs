// 루틴 이력(회차인 날만 온다)을 달력 칸과 월별 요약으로 바꾼다(DEC-261).
import { addDays, weekStart } from '../work/workSummary.mjs'

/** 월요일부터 7일씩 묶은 주들. 회차가 아닌 날은 none, 기간 밖은 outside다. */
export function historyWeeks(items, from, to) {
  const statusOf = new Map(items.map((item) => [item.date, item.status]))
  const weeks = []
  for (let monday = weekStart(from); monday <= to; monday = addDays(monday, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, index) => {
      const date = addDays(monday, index)
      return { date, status: date < from || date > to ? 'outside' : statusOf.get(date) ?? 'none' }
    }))
  }
  return weeks
}

/** 최신 달 먼저. total은 서버의 total처럼 수행과 놓침만 센다. */
export function monthlyHistory(items) {
  const months = new Map()
  for (const { date, status } of items) {
    const month = date.slice(0, 7)
    const row = months.get(month) ?? { month, total: 0, done: 0, missed: 0, skipped: 0 }
    if (status in row) row[status]++
    row.total = row.done + row.missed
    months.set(month, row)
  }
  return [...months.values()].sort((a, b) => b.month.localeCompare(a.month))
}
