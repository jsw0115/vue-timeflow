// 업무일지와 차주 계획을 사용자의 양식에 넣어 주간보고 글과 일일 보고 글을 만든다(설계 4-5·6-5, 가져오기 설계 8-5).
import { isSecretLine } from './secrets.mjs'
import { addDays, collectTasks, mdText, norm, weekLabel } from './workSummary.mjs'

export const DEFAULT_TEMPLATE = {
  body: '[ 업무보고 {날짜} ] {이름}\n{주차}\n연차 : {연차}\n공수 : {공수}\n\n{작업}\n\n<차주 작업 예정>\n{차주}',
  project: '[{프로젝트}]',
  sub: '({하위})',
  item: ' - {작업}',
  detail: '   . {세부}',
}

/** 줄마다 아는 자리표시만 한 번에 바꾼다. 그 줄의 값이 모두 비면 줄을 뺀다. 모르는 {…}는 남긴다. */
function fill(template, values) {
  if (!template) return []
  return String(template).split('\n').flatMap((line) => {
    let known = 0, filled = 0
    const out = line.replace(/\{([^{}]*)\}/g, (raw, name) => {
      if (!Object.prototype.hasOwnProperty.call(values, name)) return raw
      known++
      const value = values[name] ?? ''
      if (value !== '') filled++
      return value
    })
    return known && !filled ? [] : [out.trimEnd()]
  })
}

/** 프로젝트 → 하위 구분 → 작업. 하위 구분이 없는 작업을 먼저 둬야 앞의 (하위) 아래로 보이지 않는다. */
function block(tasks, template, phases) {
  const projects = new Map()
  for (const task of tasks) {
    const project = projects.get(task.projectId) ?? projects.set(task.projectId, { subs: new Map() }).get(task.projectId)
    project.name = task.projectName
    const group = project.subs.get(norm(task.sub)) ?? project.subs.set(norm(task.sub), { label: task.sub, tasks: [] }).get(norm(task.sub))
    group.tasks.push(task)
  }
  return [...projects].map(([projectId, project]) => [
    ...fill(template.project, { 프로젝트: project.name, 단계: phases?.[projectId]?.title ?? '', 단계공수: phases?.[projectId] ? mdText(phases[projectId].md) : '' }),
    ...[...project.subs].sort(([a], [b]) => Number(a !== '') - Number(b !== '')).flatMap(([key, group]) => [
      ...(key ? fill(template.sub, { 하위: group.label }) : []),
      ...group.tasks.flatMap((task) => [
        ...fill(template.item, { 작업: task.title }),
        ...(task.details ?? []).flatMap((line) => fill(template.detail, { 세부: line })),
      ]),
    ]),
  ].join('\n')).join('\n\n')
}

/** 차주 계획 가운데 글에 넣을 것. 완료·보류는 예정이 아니다. */
function upcoming(plan, removed) {
  return (plan ?? []).flatMap((item, index) => {
    if (item.state === 'done' || item.state === 'hold') return []
    if (isSecretLine(item.title)) { removed.set(`plan-${index}-title`, 'title'); return [] }
    if (!isSecretLine(item.sub)) return [item]
    removed.set(`plan-${index}-sub`, 'sub')
    return [{ ...item, sub: '' }]
  })
}

const monthDay = (date) => `${date.slice(5, 7)}.${date.slice(8, 10)}`

/** summary는 그 주(weekStart부터 7일)를 summarize한 것, nextPlan은 차주 계획의 items, phases(선택)는 { [projectId]: { title, md } }다. */
export function renderWeekly({ template, name, weekStart, logs, summary, nextPlan, phases }) {
  const shape = { ...DEFAULT_TEMPLATE, ...(template ?? {}) }
  const inWeek = (date) => date >= weekStart && date <= addDays(weekStart, 6)
  const { tasks, removed } = collectTasks((logs ?? []).filter((log) => inWeek(log.date)))
  const effort = [
    ...summary.projects.filter((project) => project.md > 0).map((project) => `${project.name} ${mdText(project.md)}`),
    summary.unknown ? `미확인 ${summary.unknown}` : '',
    summary.needsSplit ? `비율 필요 ${summary.needsSplit}` : '',
  ].filter(Boolean)
  const text = fill(shape.body, {
    날짜: monthDay(addDays(weekStart, 4)),
    이름: name ?? '',
    주차: weekLabel(weekStart),
    연차: summary.leaveDates.filter((leave) => inWeek(leave.date)).map((leave) => monthDay(leave.date) + (leave.half ? '(반차)' : '')).join(', '),
    공수: effort.join(', '),
    작업: block(tasks, shape, phases),
    차주: block(upcoming(nextPlan, removed), shape, phases),
  }).join('\n')
  const missing = summary.missingHolidayYears.map((year) => `${year}년`).join(', ')
  return { text: missing ? `${text}\n\n공휴일 자료 없음: ${missing}` : text, removedLines: removed.size }
}

/** 일일 기본 양식. 머리에 연도를 남겨야 다시 가져올 때 같은 날이 된다(가져오기 설계 8-5). */
export const DAILY_TEMPLATE = { ...DEFAULT_TEMPLATE, body: '[ 업무보고 {날짜} ] {이름}\n연차 : {연차}\n공수 : {공수}\n\n{작업}\n\n<예정>\n{예정}' }

/** log는 적고 있는 업무일지(toLog 모양), day는 그 날을 summarize한 것이다. */
export function renderDaily({ template, name, log, day }) {
  const shape = { ...DAILY_TEMPLATE, ...(template ?? {}) }
  // 제목이 없으면 세부 줄이 앞 작업의 것으로, 프로젝트가 없으면 앞 프로젝트의 것으로 읽힌다
  const items = (log.items ?? []).filter((item) => String(item.title ?? '').trim())
    .sort((a, b) => Boolean(a.projectId) - Boolean(b.projectId))
  // 예정은 따로 모은다. 한 번에 모으면 제목이 같은 한 일과 합쳐진다
  const done = collectTasks([{ ...log, items }])
  const planned = collectTasks([{ ...log, items: items.filter((item) => item.status === 'planned').map((item) => ({ ...item, status: 'done' })) }])
  const names = new Map((log.items ?? []).map((item) => [item.projectId, item.projectName]))
  const text = fill(shape.body, {
    날짜: log.date.split('-').join('.'),
    이름: name ?? '',
    연차: day.kind === 'leave' ? monthDay(log.date) : day.kind === 'half' ? `${monthDay(log.date)}(반차)` : '',
    공수: day.shares.map((share) => `${names.get(share.projectId) ?? share.projectId} ${mdText(share.md)}`).join(', '),
    작업: block(done.tasks, shape),
    예정: block(planned.tasks, shape),
  }).join('\n')
  return { text, removedLines: new Map([...done.removed, ...planned.removed]).size }
}
