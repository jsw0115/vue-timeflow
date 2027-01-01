// 공수·실적·점검 탭이 함께 쓰는 기간과 그 기간의 업무일지 집계(설계 5-2·6-2·11-2·11-6).
import { computed, onScopeDispose, reactive } from 'vue'
import { dayBoundary } from '../../features/records/dayBoundary.mjs'
import { featureTotals } from '../../features/work/featureTotals.mjs'
import { phaseTotals } from '../../features/work/phases.mjs'
import { periodRange } from '../../features/work/projectReport.mjs'
import { addDays, summarize, weekLabel, weekStart } from '../../features/work/workSummary.mjs'
import { wbsNodes } from '../../store/wbs'

// 직접 고른 마지막 기간의 날짜 둘만 둔다. 업무 내용은 브라우저에 두지 않는다
const RANGE_KEY = 'timeflow.work.report.range'
const MAX_DAYS = 400
function keptRange(userId) {
  try {
    const kept = JSON.parse(localStorage.getItem(RANGE_KEY) ?? 'null')
    return kept?.userId === userId && !problemOf(kept) ? { from: kept.from, to: kept.to } : null
  } catch { return null }
}
function keepRange(userId, { from, to }) {
  try { localStorage.setItem(RANGE_KEY, JSON.stringify({ userId, from, to })) } catch { /* 저장할 수 없으면 다음에 다시 고른다 */ }
}
export function problemOf({ from, to }) {
  if (![from, to].every((date) => /^\d{4}-\d{2}-\d{2}$/.test(date ?? ''))) return 'empty'
  if (to < from) return 'order'
  return addDays(from, MAX_DAYS - 1) < to ? 'long' : ''
}

export function usePeriod(client, userId) {
  // total은 사용자가 적는 총 공수다. 저장하지 않고 기간을 바꾸면 비운다
  const state = reactive({ id: 'this-month', from: '', to: '', today: '', status: 'idle', problem: '', days: null, total: '' })
  let run = 0

  async function load() {
    const at = ++run
    Object.assign(state, { status: 'loading', problem: '', days: null, total: '' })
    await dayBoundary.settled()
    if (at !== run) return
    state.today = dayBoundary.today()
    if (state.id !== 'custom') Object.assign(state, periodRange(state.id, state.today))
    const { from, to } = state
    state.problem = problemOf(state)
    if (state.problem) { state.status = 'invalid'; return }
    try {
      const days = await client.days(from, to)
      if (at === run) Object.assign(state, { days, status: 'ready' })
    } catch {
      if (at === run) state.status = 'error'
    }
  }
  const ensure = () => (state.status === 'idle' || state.status === 'error' ? load() : undefined)
  function pick(id) {
    state.id = id
    if (id === 'custom') Object.assign(state, keptRange(userId))
    return load()
  }
  function setRange(from, to) {
    Object.assign(state, { id: 'custom', from, to })
    if (!problemOf(state)) keepRange(userId, state)
    return load()
  }

  const ready = computed(() => state.status === 'ready')
  const between = (from, to, total) => summarize({ ...state.days, from, to, today: state.today, total })
  const summary = computed(() => (ready.value ? between(state.from, state.to, state.total) : null))
  const features = computed(() => (ready.value ? featureTotals({ summary: summary.value, logs: state.days.logs }) : null))
  const phases = computed(() => (ready.value ? phaseTotals({ summary: summary.value, wbs: wbsNodes.value }) : null))
  // 주마다 같은 계산을 기간 안으로 잘라 부른다. 복사 글처럼 일도 연차도 없는 주말만 있는 주는 뺀다
  const weeks = computed(() => {
    const out = []
    if (!ready.value) return out
    for (let monday = weekStart(state.from); monday <= state.to; monday = addDays(monday, 7)) {
      const sunday = addDays(monday, 6)
      const week = between(monday < state.from ? state.from : monday, sunday > state.to ? state.to : sunday)
      if (week.days.some((day) => day.kind !== 'weekend' || day.shares.length)) out.push({ key: monday, label: weekLabel(monday), summary: week })
    }
    return out
  })

  onScopeDispose(() => { run++ })
  return reactive({ state, summary, features, phases, weeks, load, ensure, pick, setRange })
}
