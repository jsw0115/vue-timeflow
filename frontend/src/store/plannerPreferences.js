// 플래너 기본 보기: 로그아웃이면 이 브라우저에, 로그인이면 계정(/api/planner/preferences)에 저장한다(FD-14).
import { computed, ref, watch } from 'vue'
import { session } from '../features/auth/session.js'
import { apiRequest } from '../features/auth/apiRequest.js'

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
// 로그아웃 상태의 값. 계정 값은 브라우저 저장소에 쓰지 않는다
let browserView = initial.view
export const defaultPlannerView = ref(browserView)
export function plannerLanding() { return plannerViews.find(view => view.id === defaultPlannerView.value)?.path || '/planner/monthly' }

const API = '/api/planner/preferences'
// 계정에 저장된 설정의 version. 0은 저장한 적이 없거나 아직 읽지 못했다는 뜻이라 브라우저 값을 쓴다
const version = ref(0)
/** 지금 기본 보기가 이대로 저장돼 있는가. 로그인했는데 계정에 저장한 적이 없으면 같은 보기도 저장할 수 있어야 한다 */
export const plannerViewStored = computed(() => !session.userId || version.value > 0)
// 계정이 바뀌거나 저장에 성공하면 올린다. 그 전에 시작한 읽기의 늦은 응답은 버린다
let generation = 0

function apply(data) {
  const id = String(data?.defaultView).toLowerCase()
  if (!(data?.version > 0) || !plannerViews.some(view => view.id === id)) return
  version.value = data.version
  defaultPlannerView.value = id
}
/** 읽지 못해도 던지지 않는다. 플래너는 지금 값으로 계속 쓴다. */
async function read() {
  const asked = generation
  try {
    const data = await apiRequest(API)
    if (asked !== generation) return false
    apply(data)
    return true
  } catch { return false }
}
// 로그인은 토큰을 먼저 넣고 userId를 마지막에 넣으므로 바로 읽어도 토큰이 실린다
watch(() => session.userId, (userId) => {
  generation += 1
  version.value = 0
  defaultPlannerView.value = browserView
  if (userId) void read()
}, { immediate: true, flush: 'sync' })

/**
 * 로그아웃이면 바로 이 브라우저에 저장한다('local'). 로그인이면 서버가 저장한 뒤에만 바꾼다('saved').
 * 409면 덮지 않고 최신 값을 읽는다('conflict'). 그 사이 계정이 바뀌면 null, 그 밖의 실패는 던진다.
 */
export async function setDefaultPlannerView(id) {
  if (!plannerViews.some(view => view.id === id)) return null
  const userId = session.userId
  if (!userId) {
    browserView = defaultPlannerView.value = id
    try { localStorage.setItem(key, id) } catch { /* Keep this session's preference. */ }
    return 'local'
  }
  try {
    const data = await apiRequest(API, { method: 'PUT', body: JSON.stringify({ defaultView: id.toUpperCase(), version: version.value }) })
    if (session.userId !== userId) return null
    generation += 1
    apply(data)
    return 'saved'
  } catch (error) {
    if (session.userId !== userId) return null
    if (error.status === 409 && await read()) return 'conflict'
    // 시간 초과는 서버에 반영됐을 수 있어 다시 읽고, 고른 값이 저장돼 있으면 성공이다
    if (error.timeout && await read() && version.value > 0 && defaultPlannerView.value === id) return 'saved'
    if (session.userId !== userId) return null
    throw error
  }
}
