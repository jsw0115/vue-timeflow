// 업무일지의 #번호로 결함·개선·스펙 건수를 센다(설계 11-3).
import { isSecretLine } from './secrets.mjs'
import { byDate } from './workSummary.mjs'

const TYPES = { 스펙: 'spec', 결함: 'defect', 개선: 'improve' }

/** picks는 사용자가 고른 유형 [{number, type}](WORK_CLASSIFY defects의 items)이다. */
export function defectStats({ logs, picks }) {
  const picked = new Map((picks ?? []).map((pick) => [String(pick.number), pick.type]))
  const found = new Map()
  for (const log of byDate(logs)) {
    for (const item of log.items ?? []) {
      // 예정은 아직 하지 않은 일이라 세지 않는다(DEC-152)
      if (item.excluded || item.status === 'planned') continue
      for (const line of [item.title, ...(item.details ?? [])].map((value) => String(value ?? ''))) {
        // 비밀번호 줄의 숫자는 번호로 보이거나 저장되지 않게 한다
        if (isSecretLine(line)) continue
        const tag = /\((스펙|결함|개선)\)/.exec(line)?.[1]
        for (const [, number] of line.matchAll(/#(\d{4,10})(?!\d)/g)) {
          const row = found.get(number) ?? found.set(number, { number, type: 'unclassified', reopened: false, first: log.date, last: log.date }).get(number)
          row.last = log.date
          if (tag) row.type = TYPES[tag]
          if (/\(reopen\)/i.test(line)) row.reopened = true
        }
      }
    }
  }
  const rows = [...found.values()]
    .map((row) => ({ ...row, type: picked.get(row.number) || row.type }))
    .sort((a, b) => a.first.localeCompare(b.first) || a.number - b.number)
  const counts = { defect: 0, improve: 0, spec: 0, unclassified: 0, reopened: 0 }
  for (const row of rows) {
    counts[row.type]++
    if (row.reopened) counts.reopened++
  }
  return { rows, counts }
}
