// 기능(하위 구분)별 누적 MD를 모은다(설계 11-2).
import { isSecretLine } from './secrets.mjs'
import { cents, norm, workedItems } from './workSummary.mjs'

const NONE = '하위 구분 없음'

export function featureTotals({ summary, logs }) {
  const logOf = new Map((logs ?? []).map((log) => [log.date, log]))
  const nameOf = new Map(summary.projects.map((project) => [project.projectId, project.name]))
  const rows = new Map(), over = new Set()
  let unsplit = 0
  const add = (sub, projectId, hundredths) => {
    const text = String(sub ?? '').trim()
    const label = !text || isSecretLine(text) ? NONE : text
    const key = label === NONE ? '' : norm(label)
    const row = rows.get(key) ?? rows.set(key, { sub: label, hundredths: 0, projects: new Map() }).get(key)
    row.hundredths += hundredths
    row.projects.set(projectId, (row.projects.get(projectId) ?? 0) + hundredths)
  }

  for (const day of summary.days) {
    const log = logOf.get(day.date)
    for (const { projectId, md } of day.shares) {
      const whole = cents(md), subs = new Map()
      for (const item of workedItems(log)) if (item.projectId === projectId && !subs.has(norm(item.sub))) subs.set(norm(item.sub), item.sub)
      if (subs.size === 1) { add([...subs.values()][0], projectId, whole); continue }
      // 그 날 작업에 없는 하위 구분을 적은 값(고치기 전의 것)은 세지 않는다
      const picked = subs.size ? (log.features ?? []).filter((feature) => feature.projectId === projectId && subs.has(norm(feature.sub))) : []
      const given = picked.reduce((total, feature) => total + cents(feature.md), 0)
      if (given > whole) { over.add(day.date); unsplit += whole; continue }
      for (const feature of picked) add(subs.get(norm(feature.sub)), projectId, cents(feature.md))
      unsplit += whole - given
    }
  }

  return {
    rows: [...rows.values()].sort((a, b) => b.hundredths - a.hundredths).map((row) => ({
      sub: row.sub,
      md: row.hundredths / 100,
      projects: [...row.projects].sort((a, b) => b[1] - a[1]).map(([projectId, hundredths]) => ({ projectId, name: nameOf.get(projectId) ?? projectId, md: hundredths / 100 })),
    })),
    unsplit: unsplit / 100,
    over: [...over],
  }
}
