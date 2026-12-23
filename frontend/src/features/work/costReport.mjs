// 공수 집계 표와 복사 글을 만든다(설계 6-6). 단가를 켠 사용자에게만 단가·금액을 넣는다.
import { cents, mdText, weekLabel, weekStart } from './workSummary.mjs'

const dot = (date) => date.replace(/-/g, '.')
// 한글은 두 칸으로 쳐서 고정폭 글꼴에서 열을 맞춘다
const width = (text) => Array.from(text).reduce((total, char) => total + (char.charCodeAt(0) >= 0x1100 ? 2 : 1), 0)
function table(rows) {
  const widths = rows[0].map((_, column) => Math.max(...rows.map((row) => width(row[column]))))
  return rows.map((row) => row.map((cell, column) => cell + ' '.repeat(widths[column] - width(cell) + 2)).join('').trimEnd())
}
const percent = (ratio) => (ratio == null ? '-' : `${ratio.toFixed(1)}%`)
const won = (amount) => (amount == null ? '-' : `${amount.toLocaleString('ko-KR')}원`)

/** 월요일별 프로젝트 MD와 연차. 일도 연차도 없는 주말만 있는 주는 뺀다. */
function weekRows(days, projects) {
  const weeks = new Map()
  for (const day of days) {
    const monday = weekStart(day.date)
    const week = weeks.get(monday) ?? weeks.set(monday, []).get(monday)
    week.push(day)
  }
  return [...weeks].filter(([, list]) => list.some((day) => day.kind !== 'weekend' || day.shares.length)).map(([monday, list]) => [
    weekLabel(monday),
    ...projects.map((project) => mdText(list.reduce((total, day) => total + cents(day.shares.find((share) => share.projectId === project.projectId)?.md ?? 0), 0) / 100)),
    mdText(list.reduce((total, day) => total + (day.kind === 'leave' ? 1 : day.kind === 'half' ? 0.5 : 0), 0)),
  ])
}

export function renderCost({ summary, from, to, rates }) {
  const priced = rates?.enabled === true
  const rateOf = new Map((priced ? rates.rates ?? [] : []).map((entry) => [entry.projectId, entry.rate]))
  const rows = summary.projects.map(({ projectId, name, md, ratioAll, ratioWorked }) => {
    const row = { projectId, name, md, ratioAll, ratioWorked }
    if (!priced) return row
    const rate = rateOf.get(projectId) ?? null
    return { ...row, rate, amount: rate == null ? null : Math.round((cents(md) * rate) / 100) }
  })
  const amounts = rows.map((row) => row.amount).filter((amount) => amount != null)
  const total = amounts.length ? amounts.reduce((sum, amount) => sum + amount, 0) : null

  const counts = [
    `근무일 ${summary.workdays}일`,
    `연차 ${mdText(summary.leaveDays)}일`,
    ...[['미확인', summary.unknown], ['비율 필요', summary.needsSplit], ['남은 근무일', summary.remaining]].filter(([, n]) => n).map(([label, n]) => `${label} ${n}일`),
  ]
  const worked = summary.projects.filter((project) => project.md > 0)
  const lines = [
    `[공수 집계] ${dot(from)} ~ ${from.slice(0, 4) === to.slice(0, 4) ? dot(to.slice(5)) : dot(to)}`,
    counts.join(' · '),
    ...(summary.total == null ? [] : [`총 공수 ${mdText(summary.total)} (직접 입력)`]),
    ...(summary.missingHolidayYears.length ? [`공휴일 자료 없음: ${summary.missingHolidayYears.map((year) => `${year}년`).join(', ')}`] : []),
    '',
    ...table([['주차', ...worked.map((project) => project.name), '연차'], ...weekRows(summary.days, worked)]),
    '',
    ...table([
      ['프로젝트', 'MD', '전체(연차 포함)', '실투입(연차 제외)', ...(priced ? ['단가', '금액'] : [])],
      ...rows.map((row) => [row.name, mdText(row.md), percent(row.ratioAll), percent(row.ratioWorked), ...(priced ? [won(row.rate), won(row.amount)] : [])]),
    ]),
    ...(total == null ? [] : [`합계 ${won(total)}${amounts.length < rows.length ? ' (단가를 넣은 프로젝트만)' : ''}`]),
    ...summary.projects.filter((project) => project.titles.length).flatMap((project) => ['', `[${project.name}] 주요 작업`, ...project.titles.map((title) => ` - ${title}`)]),
  ]
  return { rows, total, text: lines.join('\n'), removedLines: summary.removedLines }
}
