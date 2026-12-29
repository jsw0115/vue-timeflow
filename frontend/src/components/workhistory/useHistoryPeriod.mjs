// 업무 히스토리와 인계 창의 기간, 그 기간의 업무일지 집계(DEC-258). /work의 기간과 저장 키를 나눠 서로 덮지 않는다.
import { computed, onScopeDispose, reactive } from 'vue'
import { problemOf } from '../workreport/usePeriod.mjs'
import { dayBoundary } from '../../features/records/dayBoundary.mjs'
import { addDays, summarize } from '../../features/work/workSummary.mjs'

export const HISTORY_PERIODS = [
  { id: 'past-year', label: '최근 12개월' },
  { id: 'this-year', label: '올해' },
  { id: 'custom', label: '직접 고르기' },
]
// 직접 고른 마지막 기간의 날짜 둘만 둔다. 업무 내용은 브라우저에 두지 않는다
const RANGE_KEY = 'timeflow.work.history.range'
function keptRange(userId) {
  try {
    const kept = JSON.parse(localStorage.getItem(RANGE_KEY) ?? 'null')
    return kept?.userId === userId && !problemOf(kept) ? { from: kept.from, to: kept.to } : null
  } catch { return null }
}
function keepRange(userId, { from, to }) {
  try { localStorage.setItem(RANGE_KEY, JSON.stringify({ userId, from, to })) } catch { /* 저장할 수 없으면 다음에 다시 고른다 */ }
}

/** start({ from, to, summary })를 주면 이미 읽은 그 기간에서 시작하고, 고른 기간을 브라우저에 남기지 않는다(인계 창). */
export function useHistoryPeriod(client, userId, start = null) {
  const state = reactive({ id: 'past-year', from: '', to: '', status: 'idle', problem: '', summary: null, ...(start && { id: 'custom', status: 'ready', ...start }) })
  let run = 0

  async function load() {
    const at = ++run
    Object.assign(state, { status: 'loading', problem: '', summary: null })
    await dayBoundary.settled()
    if (at !== run) return
    const today = dayBoundary.today()
    if (state.id === 'past-year') Object.assign(state, { from: addDays(today, -364), to: today })
    if (state.id === 'this-year') Object.assign(state, { from: today.slice(0, 4) + '-01-01', to: today })
    const { from, to } = state
    state.problem = problemOf(state)
    if (state.problem) { state.status = 'invalid'; return }
    try {
      const days = await client.days(from, to)
      if (at === run) Object.assign(state, { status: 'ready', summary: summarize({ ...days, from, to, today }) })
    } catch {
      if (at === run) state.status = 'error'
    }
  }
  function pick(id) {
    state.id = id
    if (id === 'custom') Object.assign(state, keptRange(userId))
    return load()
  }
  function setRange(from, to) {
    Object.assign(state, { id: 'custom', from, to })
    if (!start && !problemOf(state)) keepRange(userId, state)
    return load()
  }

  onScopeDispose(() => { run++ })
  return reactive({ state, summary: computed(() => state.summary), load, pick, setRange })
}
