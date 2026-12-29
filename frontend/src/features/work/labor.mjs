// 공수 계산표의 입력 정리·검사와 산정·합계, 단가 채우기, 업무일지 공수 불러오기를 계산한다(DEC-259).
import { cents } from './workSummary.mjs'

export const MAX_ROWS = 100
const FIELDS = ['id', 'title', 'role', 'projectId', 'people', 'days', 'ratio', 'rate', 'actualMd']
const text = (value) => String(value ?? '').trim()
const amount = (value) => (Number.isFinite(value) ? value : 0)

/** 화면에서 고치는 값. 칸 순서를 고정하고 없는 값은 빈 칸으로 둔다. */
export const toDraft = (record) => ({ items: (record?.items ?? []).map((item) => Object.fromEntries(FIELDS.map((key) => [key, item[key] ?? '']))) })

export const toBody = (draft) => ({
  items: draft.items.map((row) => ({
    id: row.id, title: text(row.title), ...(text(row.role) ? { role: text(row.role) } : {}), ...(row.projectId ? { projectId: row.projectId } : {}),
    people: row.people, days: row.days, ratio: row.ratio, ...(row.rate === '' ? {} : { rate: row.rate }), actualMd: row.actualMd,
  })),
})
export const sameItems = (a, b) => JSON.stringify(toBody(a)) === JSON.stringify(toBody(b))

const whole = (value, min, max) => Number.isInteger(value) && value >= min && value <= max
/** 서버 한도(FeatureInput.validateLabor)와 같은 규칙으로 고쳐야 할 칸을 찾는다. */
export function rowProblems(row) {
  const ok = {
    title: text(row.title) && text(row.title).length <= 200,
    role: text(row.role).length <= 100,
    people: whole(row.people, 1, 100),
    days: whole(row.days, 1, 31),
    ratio: whole(row.ratio, 1, 100),
    rate: row.rate === '' || whole(row.rate, 0, 100_000_000),
    actualMd: Number.isFinite(row.actualMd) && row.actualMd >= 0 && row.actualMd <= 3100 && Math.abs(row.actualMd * 100 - cents(row.actualMd)) < 1e-6,
  }
  return new Set(Object.keys(ok).filter((key) => !ok[key]))
}

export function plannedMd(row) {
  const problems = rowProblems(row)
  return ['people', 'days', 'ratio'].some((key) => problems.has(key)) ? null : row.people * row.days * row.ratio / 100
}
/** 실제 − 산정. 산정이나 실제 칸을 고쳐야 하면 없다. */
export function diffMd(row) {
  const planned = plannedMd(row)
  return planned === null || rowProblems(row).has('actualMd') ? null : (cents(row.actualMd) - cents(planned)) / 100
}
/** 0.5 MD보다 작은 편차는 일치로 본다. */
export const offPlan = (row) => Math.abs(diffMd(row) ?? 0) >= 0.5
export const costOf = (row) => Math.round(cents(amount(row.actualMd)) * amount(row.rate) / 100)

export function totals(rows) {
  let planned = 0, actual = 0, cost = 0
  for (const row of rows) { planned += cents(plannedMd(row) ?? 0); actual += cents(amount(row.actualMd)); cost += costOf(row) }
  return { planned: planned / 100, actual: actual / 100, diff: (actual - planned) / 100, cost, pending: rows.filter(offPlan).length, ratio: planned ? Math.round(actual / planned * 100) : null }
}

/** 프로젝트를 고른 행은 projectId로, 없는 행은 제목으로 묶는다. */
export function byProject(rows) {
  const groups = new Map()
  for (const row of rows) {
    const key = JSON.stringify([row.projectId, row.projectId ? '' : text(row.title)])
    groups.set(key, [...(groups.get(key) ?? []), row])
  }
  return [...groups].map(([key, list]) => ({ key, projectId: list[0].projectId, title: text(list[0].title), ...totals(list) }))
}

/** 단가가 비어 있을 때만 그 프로젝트의 단가를 채운다. 적은 0은 빈 값이 아니다. */
export function withRate(row, rates) {
  const found = row.rate === '' && (rates ?? []).find((rate) => rate.projectId === row.projectId)
  return found ? { ...row, rate: found.rate } : row
}

/** 업무일지 요약에서 이 행의 프로젝트 공수를 찾는다. overlap은 같은 프로젝트의 다른 행에 실제 MD가 있는지, left는 합계에서 빠진 날 수다. */
export function logEffort(summary, row, rows) {
  const md = summary.projects.find((project) => project.projectId === row.projectId)?.md ?? 0
  const kind = !md ? 'none' : md === row.actualMd ? 'same' : amount(row.actualMd) ? 'replace' : 'fill'
  const overlap = rows.some((other) => other.id !== row.id && other.projectId === row.projectId && amount(other.actualMd) > 0)
  return { md, kind, overlap, left: summary.needsSplit + summary.unknown }
}
