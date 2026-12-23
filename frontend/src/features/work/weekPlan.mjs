// 차주 계획에 넘길 항목과 후보를 지난 계획·업무일지에서 모은다(설계 4-3).
import { isSecretLine } from './secrets.mjs'
import { addDays, byDate, taskKey } from './workSummary.mjs'

// "예정", "(예정)", "예정."으로 끝나는 세부 줄
const PLANNED_LINE = /\s*[([]?예정[)\]]?[\s.]*$/
const TITLE_LIMIT = 200

/**
 * known에 든 일들 사이의 '같은 일' 키를 준다. 하위 구분을 비운 일은 프로젝트·제목이 같은 하위 구분이 하나뿐일 때 그 일로 본다.
 * 둘 이상이면 어느 것인지 알 수 없어 따로 둔다(합치면 남은 일이 말없이 사라진다). taskKey는 분류 옮김에 저장하는 값이라 바꾸지 않는다.
 */
export function sameTaskKey(known) {
  const subs = new Map()
  const parts = (item) => { const [projectId, sub, title] = JSON.parse(taskKey(item)); return { projectId, sub, title, name: JSON.stringify([projectId, title]) } }
  for (const { name, sub } of known.map(parts)) if (sub) subs.set(name, (subs.get(name) ?? new Set()).add(sub))
  return (item) => {
    const { projectId, sub, title, name } = parts(item), found = [...(subs.get(name) ?? [])]
    return JSON.stringify([projectId, sub || (found.length === 1 ? found[0] : ''), title])
  }
}

/**
 * plan은 그 주에 저장한 계획(없으면 null), previous는 그 전에 마지막으로 저장한 계획이다.
 * logs는 weekStart 56일 전부터 넘기면 된다. 볼 범위는 여기서 거른다.
 * 저장한 계획의 항목은 손대지 않는다(빼면 다음 저장 때 지워진다). 새로 모으는 것만 비밀번호를 거른다.
 * known은 여기서 본 하위 구분 있는 일이다. 화면이 그 뒤에 더한 일을 후보와 같은 기준(sameTaskKey)으로 견줄 때 쓴다.
 */
export function carryOver({ plan, previous, logs, weekStart }) {
  const floor = addDays(weekStart, -56)
  let since = previous?.date ?? addDays(weekStart, -28)
  if (since < floor) since = floor

  // 적힌 그대로의 작업별 마지막 상태. 보고에서 뺀 항목도 완료 표시에는 쓴다
  const written = new Map(), lines = []
  for (const log of byDate(logs)) {
    if (log.date < since || log.date >= weekStart) continue
    for (const item of log.items ?? []) {
      const key = taskKey(item)
      const entry = written.get(key) ?? written.set(key, { task: item }).get(key)
      entry.status = item.status
      entry.date = log.date
      if (item.excluded) continue
      entry.item = item
      ;(item.details ?? []).forEach((line, index) => {
        const title = PLANNED_LINE.test(line) ? String(line).replace(PLANNED_LINE, '').trim().slice(0, TITLE_LIMIT) : ''
        if (title && !isSecretLine(line)) lines.push({ item, index, title })
      })
    }
  }

  const known = [...(plan?.items ?? []), ...(previous?.items ?? []), ...[...written.values()].map((entry) => entry.task), ...lines.map(({ item, title }) => ({ ...item, title }))]
    .filter(({ sub, title }) => sub && !isSecretLine(sub) && !isSecretLine(title))
    .map(({ projectId, sub, title }) => ({ projectId, sub, title }))
  const keyOf = sameTaskKey(known)
  // 하위 구분을 비운 것과 적은 것을 합친다. 늦게 적은 쪽, 같은 날이면 끝나지 않은 쪽의 상태를 따르고 하위 구분이 있는 항목을 남긴다
  const latest = new Map()
  for (const entry of written.values()) {
    const key = keyOf(entry.task), other = latest.get(key)
    if (!other) { latest.set(key, entry); continue }
    const [last, rest] = entry.date > other.date || (entry.date === other.date && other.status === 'done') ? [entry, other] : [other, entry]
    const [named, blank] = taskKey(entry.task) === key ? [entry, other] : [other, entry]
    // 끝난 뒤에 보고에서 뺀 항목만 이어졌으면 일지에서 새로 넘길 것이 없다. 상태는 늦은 쪽을 두어 지난 계획에 남은 일은 지킨다
    const over = !last.item && last.status !== 'done' && rest.status === 'done'
    latest.set(key, { ...last, item: over ? undefined : named.item ?? blank.item })
  }

  const used = new Set([...(plan?.items ?? []), ...(previous?.items ?? [])].map((item) => item.id))
  const freshId = (base) => {
    let id = base
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`
    used.add(id)
    return id
  }
  // 지난 계획에서 완료로 둔 작업은 그 주 뒤의 일지에 다시 나올 때만 되살린다
  const closed = new Set((previous?.items ?? []).filter((item) => item.state === 'done').map(keyOf))
  const finished = (key) => latest.get(key)?.status === 'done' || (closed.has(key) && !(latest.get(key)?.date > addDays(previous.date, 6)))
  const derived = (item, title, state, idBase) => {
    if (isSecretLine(item.title) || isSecretLine(title)) return null
    const sub = isSecretLine(item.sub) ? '' : item.sub ?? ''
    return { id: freshId(idBase), projectId: item.projectId, projectName: item.projectName, sub, title, state, carried: 0 }
  }

  const open = (previous?.items ?? []).filter((item) => item.state !== 'done' && latest.get(keyOf(item))?.status !== 'done' && !isSecretLine(item.title))
  const carried = open
    // 하위 구분을 비운 것과 적은 것을 두 줄로 저장해 둔 계획(IMP-061 (10))은 적은 쪽만 넘긴다. 상태는 더 진행된 것, 이월 횟수는 큰 것을 남긴다
    .filter((item) => item.sub || !open.some((other) => other.sub && keyOf(other) === keyOf(item)))
    .map((item) => {
      const rows = open.filter((other) => other === item || (item.sub && !other.sub && keyOf(other) === keyOf(item)))
      const state = ['doing', 'todo', 'hold'].find((name) => rows.some((row) => row.state === name)) ?? item.state
      return { ...item, sub: isSecretLine(item.sub) ? '' : item.sub, state, carried: Math.max(...rows.map((row) => row.carried ?? 0)) + 1 }
    })
  const seen = new Set((plan?.items ?? carried).map(keyOf))
  const unseen = (item) => item && !seen.has(keyOf(item)) && Boolean(seen.add(keyOf(item)))

  const ongoing = [...latest]
    .filter(([key, entry]) => entry.item && (entry.status === 'planned' || entry.status === 'doing') && !finished(key))
    .map(([, entry]) => derived(entry.item, entry.item.title, entry.status === 'doing' ? 'doing' : 'todo', entry.item.id))
    .filter(unseen)
  const noted = lines.filter(({ item, title }) => !finished(keyOf({ ...item, title })))
    .map(({ item, index, title }) => derived(item, title, 'todo', `${item.id}-${index}`))
    .filter(unseen)

  return plan ? { items: plan.items, candidates: [...ongoing, ...noted], known } : { items: [...carried, ...ongoing], candidates: noted, known }
}
