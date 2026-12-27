// 통계 보드와 갓생 리포트의 수치를 서버 집계·루틴 이력·끝낸 실제 기록에서 계산한다(FD-41).
import { shallowReactive, watch } from 'vue'
import { createStatsClient } from './statsClient.mjs'
import { addDays, wallClock } from '../quickInput/parseQuickInput.mjs'
import { dayRange } from '../records/dayBoundary.mjs'
import { createRecordClient } from '../records/recordClient.mjs'

export const WEIGHTS = { routine: 40, task: 35, focus: 25 }
export const WEEK_FOCUS_TARGET = 900
/** 기간의 집중 목표는 주간 목표에 이 주 수를 곱한다. */
export const FOCUS_WEEKS = { week: 1, month: 4, year: 52 }
export const ITEM_LABELS = { routine: '루틴 달성', task: '할 일 완료', focus: '집중 시간' }
export const GOLDEN_MIN_DAYS = 3
export const GOLDEN_MIN_MINUTES = 180

const within = (items, from, to) => items.filter((item) => item.date >= from && item.date <= to)

/** 루틴마다 기간 안에서 끝난 회차(완료·놓침)의 완료 비율. 쉬는 날과 아직 지나지 않은 날은 빼고, 셀 회차가 없는 루틴은 뺀다. */
export function routineRates(routines, from, to) {
  return routines.flatMap(({ id, title, items }) => {
    const inside = within(items, from, to)
    const done = inside.filter((item) => item.status === 'done').length
    const missed = inside.filter((item) => item.status === 'missed').length
    return done + missed ? [{ id, title, done, missed, rate: done / (done + missed) }] : []
  }).sort((a, b) => b.rate - a.rate)
}

/** 기간의 회차(쉬는 날 제외)를 하나도 남기지 않고 완료했는가. */
export function allDone(routines, from, to) {
  const planned = routines.flatMap(({ items }) => within(items, from, to)).filter((item) => item.status !== 'skipped')
  return planned.length > 0 && planned.every((item) => item.status === 'done')
}

/**
 * 갓생 점수. 셀 자료가 없는 항목은 null이고 missing에 이름을 담는다. 남은 항목으로 100점을 다시 계산하지 않는다.
 * 셀 자료가 하나도 없으면 total도 null이다.
 */
export function godlifeScore(stats, routines, weeks = FOCUS_WEEKS.week) {
  const rates = routineRates(routines, stats.from, stats.to)
  const ratios = {
    routine: rates.length ? rates.reduce((sum, row) => sum + row.rate, 0) / rates.length : null,
    task: stats.totalTasks ? stats.completedTasks / stats.totalTasks : null,
    focus: stats.focusMinutes ? Math.min(1, stats.focusMinutes / (WEEK_FOCUS_TARGET * weeks)) : null,
  }
  const result = { total: null, missing: [] }
  for (const [key, max] of Object.entries(WEIGHTS)) {
    if (ratios[key] === null) { result[key] = null; result.missing.push(key); continue }
    result[key] = Math.round(ratios[key] * max)
    result.total = (result.total ?? 0) + result[key]
  }
  return result
}

/** 앞 기간과의 점수 차이. 한쪽에 점수가 없거나 셈에 든 항목이 다르면 빠진 항목이 떨어진 것처럼 보이므로 비교하지 않는다. */
export function scoreChange(current, previous) {
  if (current.total === null || previous.total === null || current.missing.join() !== previous.missing.join()) return null
  return current.total - previous.total
}

/**
 * 끝낸 실제 기록을 계정 시간대의 시각(0~23시)별 분으로 나눈다. 일시정지는 빼고, 기간(from~to, 하루 시작 시각 기준) 밖은 자른다.
 * days는 기록이 있는 계정 날짜 수다.
 */
export function hourTotals(records, { from, to, timeZone, dayStartHour = 0 }) {
  const first = dayRange(from, dayStartHour, timeZone).start, last = dayRange(to, dayStartHour, timeZone).end
  const ms = Array(24).fill(0), days = new Set()
  // 15분 경계로 잘라 조각마다 벽시계 시각을 읽는다. 30·45분 단위 시간대와 서머타임도 맞는다
  const add = (start, end) => {
    for (let at = Math.max(start, first); at < Math.min(end, last);) {
      const next = Math.min(end, last, (Math.floor(at / 900000) + 1) * 900000)
      const wall = wallClock(at, timeZone)
      ms[new Date(wall).getUTCHours()] += next - at
      days.add(new Date(wall - dayStartHour * 3600000).toISOString().slice(0, 10))
      at = next
    }
  }
  for (const record of records) {
    if (record.state !== 'COMPLETED') continue
    const end = Date.parse(record.endedAt)
    let cursor = Date.parse(record.startedAt)
    for (const pause of [...(record.pauses ?? [])].sort((a, b) => Date.parse(a.from) - Date.parse(b.from))) {
      add(cursor, Math.min(Date.parse(pause.from), end))
      cursor = Math.max(cursor, pause.to ? Date.parse(pause.to) : end)
    }
    add(cursor, end)
  }
  const minutes = ms.map((value) => Math.floor(value / 60000))
  // 합계는 ms를 더한 뒤 버린다. 칸마다 버린 값을 더하면 분 경계에 걸친 기록이 모자라게 세진다
  return { ms, minutes, total: Math.floor(ms.reduce((sum, value) => sum + value, 0) / 60000), days: days.size }
}

/** 기록이 가장 많은 시각. 기록한 날이나 시간이 모자라면 말하지 않는다(null). */
export function goldenHour({ minutes, total, days }) {
  return days >= GOLDEN_MIN_DAYS && total >= GOLDEN_MIN_MINUTES ? minutes.indexOf(Math.max(...minutes)) : null
}

/** 날짜 목록에서 가장 긴 연속일. */
export function longestRun(dates) {
  let best = 0, run = 0, before = ''
  for (const date of [...new Set(dates)].sort()) {
    run = before && addDays(before, 1) === date ? run + 1 : 1
    best = Math.max(best, run)
    before = date
  }
  return best
}

/** 원본 행의 분을 요일(월요일부터)별로 더한다. */
export function weekdayTotals(rows) {
  const totals = Array(7).fill(0)
  for (const row of rows) totals[(new Date(row.date + 'T00:00:00Z').getUTCDay() + 6) % 7] += row.minutes
  return totals
}

/** 내 루틴과 기간(최대 367일)의 날짜별 이력. 이력 하나라도 못 읽으면 전체가 실패다(빠진 루틴을 "기록 없음"으로 보이지 않는다). */
export async function routinesWithHistory(request, from, to) {
  const rows = await createRecordClient({ request, path: '/api/routine-records', paged: true }).list()
  return Promise.all(rows.map(async ({ id, title }) => ({ id, title, items: (await request(`/api/routine-records/${encodeURIComponent(id)}/history?from=${from}&to=${to}`)).items })))
}

/**
 * 갓생 리포트 한 기간('week' | 'lastWeek' | 'month')의 자료. 기간의 날짜는 서버가 계정 기준으로 정한 것을 쓴다.
 * 이번 주만 지난주를 함께 읽어 previous에 담는다.
 */
export async function readReport(request, range) {
  const client = createStatsClient({ request })
  let current, previous = null
  if (range === 'month') current = await client.dashboard('month')
  else {
    const week = await client.dashboard('week')
    const last = await client.period(addDays(week.from, -7), addDays(week.from, -1))
    if (range === 'week') [current, previous] = [week, last]
    else current = last
  }
  const [routines, records] = await Promise.all([
    routinesWithHistory(request, (previous ?? current).from, current.to),
    request('/api/planner/recordings'),
  ])
  return { current, previous, routines, records, weeks: range === 'month' ? FOCUS_WEEKS.month : FOCUS_WEEKS.week }
}

/**
 * key가 바뀔 때마다 다시 읽는다. 앞 값(다른 계정·기간)은 바로 비우고 늦게 온 앞 응답은 버린다. key가 비면 읽지 않는다.
 */
export function useLoad(key, read) {
  let asked = 0
  const state = shallowReactive({ data: null, error: null, loading: false, reload })
  async function reload() {
    const mine = ++asked, wanted = Boolean(key())
    Object.assign(state, { data: null, error: null, loading: wanted })
    if (!wanted) return
    try {
      const data = await read()
      if (mine === asked) Object.assign(state, { data, loading: false })
    } catch (error) {
      if (mine === asked) Object.assign(state, { error, loading: false })
    }
  }
  watch(key, reload, { immediate: true })
  return state
}
