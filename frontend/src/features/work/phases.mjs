// WBS 최상위 프로젝트의 바로 아래 항목(시작일·종료일이 있는 것)을 단계로 보고 MD를 나눈다(설계 11-6).
import { cents } from './workSummary.mjs'

const phasesOf = (wbs, projectId) => (wbs ?? [])
  .filter((node) => String(node.parentId) === String(projectId) && node.startDate && node.endDate)
  .sort((a, b) => a.startDate.localeCompare(b.startDate))
const running = (phases, date) => phases.filter((phase) => phase.startDate <= date && date <= phase.endDate)

/** 그 날짜에 진행 중인 단계. 겹치면 가장 늦게 시작한 것, 없으면 null. */
export const currentPhase = (wbs, projectId, date) => running(phasesOf(wbs, projectId), date).pop() ?? null

export function phaseTotals({ summary, wbs }) {
  const sums = new Map()
  let outside = 0, overlap = 0
  for (const day of summary.days) {
    for (const { projectId, md } of day.shares) {
      const hit = running(phasesOf(wbs, projectId), day.date)
      if (hit.length === 1) sums.set(hit[0].id, (sums.get(hit[0].id) ?? 0) + cents(md))
      else if (hit.length) overlap += cents(md)
      else outside += cents(md)
    }
  }
  const rows = summary.projects.flatMap(({ projectId }) => phasesOf(wbs, projectId)
    .filter((phase) => sums.has(phase.id))
    .map((phase) => ({ projectId, phaseId: phase.id, title: phase.title, md: sums.get(phase.id) / 100 })))
  return { rows, outside: outside / 100, overlap: overlap / 100 }
}
