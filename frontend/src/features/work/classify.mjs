// 기간의 작업을 분류(옮김 > 키워드 > 프로젝트 > 이름 > 미분류)하고 복사 글을 만든다(설계 11-4).
import { collectTasks, norm } from './workSummary.mjs'

const namesOf = (category) => (category?.names ?? []).filter((name) => name.trim())

/** config는 WORK_CLASSIFY categories 기록({categories, moves})이나 null이다. */
export function classify({ logs, config }) {
  const categories = config?.categories ?? []
  const moves = new Map((config?.moves ?? []).map((move) => [move.key, move.categoryId]))
  const groups = categories.map((category) => ({ categoryId: category.id, name: category.name, items: [], missingNames: [] }))
  const rest = { categoryId: null, name: '미분류', items: [], missingNames: [] }

  for (const { dates, ...task } of collectTasks(logs).tasks) {
    const haystack = [task.title, task.sub, ...task.details, task.projectName].join('\n').toLowerCase()
    // 빈 낱말은 모든 글에 들어 있다고 나오므로 뺀다
    const mentioned = (word) => norm(word) !== '' && haystack.includes(norm(word))
    const category = categories.find((entry) => entry.id === moves.get(task.key))
      ?? categories.find((entry) => (entry.keywords ?? []).some(mentioned))
      ?? categories.find((entry) => (entry.projectIds ?? []).includes(task.projectId))
      ?? categories.find((entry) => namesOf(entry).some(mentioned))
    const group = category ? groups[categories.indexOf(category)] : rest
    group.items.push({ ...task, names: namesOf(category).filter(mentioned) })
  }
  categories.forEach((category, index) => {
    groups[index].missingNames = namesOf(category).filter((name) => !groups[index].items.some((item) => item.names.includes(name)))
  })

  const line = (item) => ` - ${item.title}`
  const all = rest.items.length ? [...groups, rest] : groups
  const text = all.filter((group) => group.items.length || group.missingNames.length).map((group) => [
    `[${group.name}]`,
    ...group.items.filter((item) => !item.names.length).map(line),
    ...namesOf(categories.find((category) => category.id === group.categoryId)).flatMap((name) => {
      const matched = group.items.filter((item) => item.names.includes(name))
      return matched.length ? [`(${name})`, ...matched.map(line)] : [`(${name}) 기록 없음`]
    }),
  ].join('\n')).join('\n\n')
  return { groups: all, text }
}
