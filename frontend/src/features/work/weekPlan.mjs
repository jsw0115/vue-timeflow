// 차주 계획에 넘길 항목과 후보를 지난 계획·업무일지에서 모은다(설계 4-3).
import { isSecretLine } from './secrets.mjs'
import { addDays, byDate, taskKey } from './workSummary.mjs'

// "예정", "(예정)", "예정."으로 끝나는 세부 줄
const PLANNED_LINE = /\s*[([]?예정[)\]]?[\s.]*$/
const TITLE_LIMIT = 200

/**
 * plan은 그 주에 저장한 계획(없으면 null), previous는 그 전에 마지막으로 저장한 계획이다.
 * logs는 weekStart 56일 전부터 넘기면 된다. 볼 범위는 여기서 거른다.
 * 저장한 계획의 항목은 손대지 않는다(빼면 다음 저장 때 지워진다). 새로 모으는 것만 비밀번호를 거른다.
 */
export function carryOver({ plan, previous, logs, weekStart }) {
  const floor = addDays(weekStart, -56)
  let since = previous?.date ?? addDays(weekStart, -28)
  if (since < floor) since = floor

  // 작업별 마지막 상태. 보고에서 뺀 항목도 완료 표시에는 쓴다
  const latest = new Map(), lines = []
  for (const log of byDate(logs)) {
    if (log.date < since || log.date >= weekStart) continue
    for (const item of log.items ?? []) {
      const key = taskKey(item)
      const entry = latest.get(key) ?? latest.set(key, {}).get(key)
      entry.status = item.status
      entry.date = log.date
      if (item.excluded) continue
      entry.item = item
      ;(item.details ?? []).forEach((line, index) => { if (PLANNED_LINE.test(line)) lines.push({ item, line, index }) })
    }
  }

  const used = new Set([...(plan?.items ?? []), ...(previous?.items ?? [])].map((item) => item.id))
  const freshId = (base) => {
    let id = base
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`
    used.add(id)
    return id
  }
  // 지난 계획에서 완료로 둔 작업은 그 주 뒤의 일지에 다시 나올 때만 되살린다
  const closed = new Set((previous?.items ?? []).filter((item) => item.state === 'done').map(taskKey))
  const finished = (key) => latest.get(key)?.status === 'done' || (closed.has(key) && !(latest.get(key)?.date > addDays(previous.date, 6)))
  const derived = (item, title, state, idBase) => {
    if (isSecretLine(item.title) || isSecretLine(title)) return null
    const sub = isSecretLine(item.sub) ? '' : item.sub ?? ''
    return { id: freshId(idBase), projectId: item.projectId, projectName: item.projectName, sub, title, state, carried: 0 }
  }

  const carried = (previous?.items ?? [])
    .filter((item) => item.state !== 'done' && latest.get(taskKey(item))?.status !== 'done' && !isSecretLine(item.title))
    .map((item) => ({ ...item, sub: isSecretLine(item.sub) ? '' : item.sub, carried: (item.carried ?? 0) + 1 }))
  const seen = new Set((plan?.items ?? carried).map(taskKey))
  const unseen = (item) => item && !seen.has(taskKey(item)) && Boolean(seen.add(taskKey(item)))

  const ongoing = [...latest]
    .filter(([key, entry]) => entry.item && (entry.status === 'planned' || entry.status === 'doing') && !finished(key))
    .map(([, entry]) => derived(entry.item, entry.item.title, entry.status === 'doing' ? 'doing' : 'todo', entry.item.id))
    .filter(unseen)
  const noted = lines.map(({ item, line, index }) => {
    const title = String(line).replace(PLANNED_LINE, '').trim().slice(0, TITLE_LIMIT)
    if (!title || isSecretLine(line) || finished(taskKey({ ...item, title }))) return null
    return derived(item, title, 'todo', `${item.id}-${index}`)
  }).filter(unseen)

  return plan ? { items: plan.items, candidates: [...ongoing, ...noted] } : { items: [...carried, ...ongoing], candidates: noted }
}
