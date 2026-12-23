// 업무일지에서 근무일·공수·비율을 계산하는 한 곳(설계 6-1·6-2)과 보고 모듈이 함께 쓰는 도구.
import { isSecretLine } from './secrets.mjs'

const utc = (date) => new Date(`${date}T00:00:00Z`)
export const addDays = (date, days) => { const d = utc(date); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10) }
export const weekStart = (date) => addDays(date, -((utc(date).getUTCDay() + 6) % 7))
/** 그 주 목요일이 속한 달의 몇 번째 목요일인지로 센다. */
export function weekLabel(monday) {
  const thursday = addDays(monday, 3)
  return `${Number(thursday.slice(5, 7))}월 ${Math.ceil(Number(thursday.slice(8)) / 7)}주차`
}

export const norm = (value) => String(value ?? '').trim().toLowerCase()
/** 같은 작업 판단(프로젝트·하위 구분·제목). 분류 옮김(moves[].key)에 저장하는 값이라 비밀번호로 보이는 하위 구분은 넣지 않는다. */
export const taskKey = (item) => JSON.stringify([String(item?.projectId ?? ''), isSecretLine(item?.sub) ? '' : norm(item?.sub), norm(item?.title)])
export const workedItems = (log) => (log?.items ?? []).filter((item) => !item.excluded && (item.status === 'done' || item.status === 'doing'))
export const byDate = (logs) => [...(logs ?? [])].sort((a, b) => String(a.date).localeCompare(String(b.date)))
/** MD는 1/100 정수로 더해 소수 오차를 없앤다. */
export const cents = (md) => Math.round(Number(md) * 100)
export const mdText = (md) => String(cents(md) / 100)

/** done·doing 항목을 작업으로 합친다. 비밀번호로 보이는 것은 빼고 removed(줄 키 → 칸 이름)에 센다. 제목이 걸리면 그 항목 전부를 뺀다. */
export function collectTasks(logs) {
  const tasks = new Map(), removed = new Map()
  for (const log of byDate(logs)) {
    for (const item of workedItems(log)) {
      const key = taskKey(item)
      const drop = (field, text) => removed.set(JSON.stringify([key, field, text]), field)
      const details = (item.details ?? []).map((line) => String(line).trim()).filter(Boolean)
      const title = String(item.title ?? '').trim()
      if (isSecretLine(title)) { drop('title', title); details.forEach((line) => drop('details', line)); continue }
      let sub = String(item.sub ?? '').trim()
      if (isSecretLine(sub)) { drop('sub', sub); sub = '' }
      const task = tasks.get(key) ?? { key, projectId: item.projectId, sub, title, details: [], dates: new Set() }
      task.projectName = item.projectName
      task.dates.add(log.date)
      for (const line of details) {
        if (isSecretLine(line)) drop('details', line)
        else if (!task.details.includes(line)) task.details.push(line)
      }
      tasks.set(key, task)
    }
  }
  return { tasks: [...tasks.values()], removed }
}

/** 날짜 → 연차 몫(0.5 단위, 하루 1까지)과 회사 휴무일. 담당자가 '나'나 빈 값이 아닌 휴가는 세지 않는다. */
function readLeaves(leaves, from, to) {
  const taken = new Map(), off = new Set()
  let skipped = 0
  for (const record of leaves ?? []) {
    if (record.status === '취소' || !['연차', '반차', '휴무'].includes(record.type)) continue
    const start = record.startDate, end = record.endDate || start
    if (end < from || start > to) continue
    const owner = String(record.owner ?? '').trim()
    if (record.type !== '휴무' && owner && owner !== '나') { skipped++; continue }
    const share = record.type === '반차' || (start === end && Number(record.leaveDays) === 0.5) ? 0.5 : 1
    for (let date = start < from ? from : start; date <= end && date <= to; date = addDays(date, 1)) {
      if (record.type === '휴무') off.add(date)
      else taken.set(date, Math.min(1, (taken.get(date) ?? 0) + share))
    }
  }
  return { taken, off, skipped }
}

/** 직접 나눈 값. 같은 프로젝트가 두 번 있으면 합친다. */
function givenShares(log) {
  const merged = new Map()
  for (const share of log?.shares ?? []) {
    if (share.projectId && cents(share.md) > 0) merged.set(share.projectId, (merged.get(share.projectId) ?? 0) + cents(share.md))
  }
  return [...merged].map(([projectId, hundredths]) => ({ projectId, md: hundredths / 100 }))
}

/** total은 사용자가 적은 총 공수(선택)다. 적으면 비율의 분모가 된다. */
export function summarize({ from, to, today, logs, leaves, holidays, holidayYears, total }) {
  const red = new Set((holidays ?? []).map((holiday) => holiday.date))
  const { taken, off, skipped } = readLeaves(leaves, from, to)
  const logOf = new Map((logs ?? []).map((log) => [log.date, log]))
  const days = [], leaveDates = [], effort = new Map()
  let workdays = 0, leaveHundredths = 0, unknown = 0, needsSplit = 0, remaining = 0

  for (let date = from; date <= to; date = addDays(date, 1)) {
    const weekday = utc(date).getUTCDay()
    const rest = red.has(date) ? 'holiday' : off.has(date) ? 'off' : weekday === 0 || weekday === 6 ? 'weekend' : null
    const leave = rest ? 0 : taken.get(date) ?? 0
    const capacity = rest ? 0 : 1 - leave
    if (!rest) {
      workdays++
      if (leave) { leaveHundredths += cents(leave); leaveDates.push({ date, half: leave < 1 }) }
    }
    const log = logOf.get(date)
    const shares = givenShares(log)
    let state = 'ok', mismatch = false
    if (shares.length) {
      // 비근무일에 적은 값은 하루 몫과 견주지 않는다
      mismatch = !rest && shares.reduce((total, share) => total + cents(share.md), 0) !== cents(capacity)
    } else if (!capacity) {
      state = 'none'
    } else {
      const projects = [...new Set(workedItems(log).map((item) => item.projectId))]
      if (projects.length === 1) shares.push({ projectId: projects[0], md: capacity })
      else if (projects.length) { state = 'needsSplit'; needsSplit++ }
      else if (date < today) { state = 'unknown'; unknown++ }
      else { state = 'remaining'; remaining++ }
    }
    days.push({ date, kind: rest ?? (leave >= 1 ? 'leave' : leave ? 'half' : 'work'), capacity, shares, state, mismatch })
    for (const share of shares) effort.set(share.projectId, (effort.get(share.projectId) ?? 0) + cents(share.md))
  }

  const names = new Map()
  for (const log of byDate(logs)) for (const item of log.items ?? []) if (item.projectName) names.set(item.projectId, item.projectName)
  const { tasks, removed } = collectTasks((logs ?? []).filter((log) => log.date >= from && log.date <= to))
  const titles = new Map()
  for (const task of tasks) {
    if (!effort.has(task.projectId)) effort.set(task.projectId, 0)
    const list = titles.get(task.projectId) ?? titles.set(task.projectId, new Map()).get(task.projectId)
    const entry = list.get(norm(task.title)) ?? list.set(norm(task.title), { title: task.title, dates: new Set() }).get(norm(task.title))
    task.dates.forEach((date) => entry.dates.add(date))
  }

  const sum = [...effort.values()].reduce((total, hundredths) => total + hundredths, 0)
  const given = Number(total) > 0 ? Number(total) : null
  const all = given == null ? sum + leaveHundredths : cents(given)
  const ratio = (hundredths, base) => (sum > 0 && base > 0 ? Math.round((hundredths * 1000) / base) / 10 : null)
  const projects = [...effort].map(([projectId, hundredths]) => ({
    projectId,
    name: names.get(projectId) ?? projectId,
    md: hundredths / 100,
    ratioAll: ratio(hundredths, all),
    ratioWorked: ratio(hundredths, all - leaveHundredths),
    titles: [...(titles.get(projectId)?.values() ?? [])].sort((a, b) => b.dates.size - a.dates.size).map((entry) => entry.title),
  })).sort((a, b) => b.md - a.md)

  const known = new Set((holidayYears ?? []).map(Number))
  const missingHolidayYears = []
  for (let year = Number(from.slice(0, 4)); year <= Number(to.slice(0, 4)); year++) if (!known.has(year)) missingHolidayYears.push(year)

  return {
    days, projects, total: given, totalTooSmall: given != null && all < sum + leaveHundredths, workdays, leaveDays: leaveHundredths / 100, leaveDates, unknown, needsSplit, remaining,
    skippedLeaves: skipped, missingHolidayYears, removedLines: [...removed.values()].filter((field) => field === 'title').length,
  }
}
