import { ref } from 'vue'

export const plannerViews = [
  { id: 'daily', label: '일간', path: '/planner/daily' },
  { id: 'weekly', label: '주간', path: '/planner/weekly' },
  { id: 'monthly', label: '월간', path: '/planner/monthly' },
  { id: 'yearly', label: '연간', path: '/planner/yearly' },
]
const key = 'timebar.planner.default-view'
const migratedKey = 'timebar.planner.default-view.migrated'

/**
 * 기본 보기를 월간으로 바꾼 이관(D9)을 한 번만 한다. 이관 전 저장값 daily(이전 기본값)와 빈 값·잘못된 값은 monthly가 되고,
 * 이관 뒤에는 사용자가 다시 고른 daily도 그대로 둔다.
 */
export function resolveDefaultView(saved, migrated) {
  const valid = plannerViews.some(view => view.id === saved)
  if (migrated === '2') return { view: valid ? saved : 'monthly', migrated: '2' }
  return { view: valid && saved !== 'daily' ? saved : 'monthly', migrated: '2' }
}

let saved = null, migrated = null
try { saved = localStorage.getItem(key); migrated = localStorage.getItem(migratedKey) } catch { /* Use the monthly view. */ }
const initial = resolveDefaultView(saved, migrated)
try { localStorage.setItem(key, initial.view); localStorage.setItem(migratedKey, initial.migrated) } catch { /* Keep this session's preference. */ }
export const defaultPlannerView = ref(initial.view)
export function plannerLanding() { return plannerViews.find(view => view.id === defaultPlannerView.value)?.path || '/planner/monthly' }
export function setDefaultPlannerView(id) {
  if (!plannerViews.some(view => view.id === id)) return
  defaultPlannerView.value = id
  try { localStorage.setItem(key, id) } catch { /* Keep this session's preference. */ }
}
