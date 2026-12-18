// 사용자 유형별 첫 화면(설계 18, DEC-53~57): 유형을 적용·되돌리고, 유형·내 메뉴·홈 위젯 배치를 계정과 맞춘다. 로그아웃이면 이 브라우저에 둔다.
import { nextTick, reactive, watch } from 'vue'
import { session } from '../features/auth/session.js'
import { apiRequest } from '../features/auth/apiRequest.js'
import { MAX_FAVORITES } from '../features/nav/favorites.mjs'
import { cleanPersona, composeMenus, personaLayout, personaOf } from '../features/start/personas.mjs'
import { cleanStart, createStartAccount, startErrorText } from '../features/start/startAccount.mjs'
import { cleanMenuPaths, keepableMenus, navFavorites } from './navFavorites.js'
import { WIDGET_CATALOG, dashboardState, readLayout, templateFor, writeLayout } from './dashboard.js'
import { careerGoal, chooseCareerGoal } from './careerGoal.js'

const KEY = 'timeflow.start.v2'
const UNDO_KEY = 'timeflow.start.undo.v2'
const HINT_KEY = 'timeflow.start.hintDismissed'
/** 2단계 시작 구성(분류 → 목표)을 쓰던 때의 키. 유형 하나로 바뀌어 이어 쓰지 않는다 */
const LEGACY_KEYS = ['timeflow.start.category', 'timeflow.start.undo']

const readJson = (key) => { try { return JSON.parse(localStorage.getItem(key) ?? 'null') } catch { return null } }
const writeJson = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* 저장할 수 없는 환경이면 이 창에서만 유지 */ } }
try { for (const key of LEGACY_KEYS) localStorage.removeItem(key) } catch { /* 무시 */ }

const local = cleanStart(readJson(KEY))
/**
 * persona가 null이면 유형을 아직 고르지 않았다는 뜻이다. 사이드바는 예전처럼 모든 묶음을 보이고 홈에 고르기 안내를 둔다.
 * expandAll은 '모든 메뉴 항상 펼치기'다. undo는 마지막 적용 직전 구성(한 번 되돌리기)이다.
 */
export const personaStart = reactive({
  persona: local.persona,
  expandAll: local.expandAll,
  status: 'idle',
  message: '',
  dropped: [],
  undo: readJson(UNDO_KEY),
  hintDismissed: readJson(HINT_KEY) === true,
})
watch(() => [personaStart.persona, personaStart.expandAll], ([persona, expandAll]) => writeJson(KEY, { persona, expandAll }))

const account = createStartAccount({ request: apiRequest })
// 숨긴 화면을 고정해 둔 값도 남긴다(한도 초과로 빠졌다고 알리지 않는다). 유형 메뉴에는 숨긴 화면이 없다
const validMenus = () => keepableMenus().map((item) => item.path)
let applying = false
let loadedFor = null

/** 메뉴 목록은 App.vue가 initNavFavorites로 넘긴다. 그 전에는 경로를 검사할 수 없어 기다린다. */
function menusReady() {
  if (navFavorites.ready) return Promise.resolve()
  return new Promise((resolve) => { const stop = watch(() => navFavorites.ready, (ready) => { if (ready) { stop(); resolve() } }) })
}
/** 계정에서 온 배치에 없는 새 위젯은 기본 배치 값으로 보충한다(dashboard.js loadLayout과 같은 규칙). */
function withCatalog(layout) {
  const known = layout.filter((w) => WIDGET_CATALOG[w.id])
  return [...known, ...templateFor().filter((d) => !known.some((w) => w.id === d.id))]
}

async function saveStartNow() {
  await account.saveStart({ persona: personaStart.persona, menu: navFavorites.paths, expandAll: personaStart.expandAll })
}
async function saveLayoutNow() {
  await account.saveLayout(readLayout())
}
function canSync() { return Boolean(session.userId) && loadedFor === session.userId && !applying }
function debounce(task) {
  let timer
  return () => {
    if (!canSync()) return
    clearTimeout(timer)
    timer = setTimeout(async () => {
      if (!canSync()) return
      try { await task() } catch (error) { personaStart.message = startErrorText(error) }
    }, 800)
  }
}
const queueStart = debounce(saveStartNow)
const queueLayout = debounce(saveLayoutNow)
watch(() => [[...navFavorites.paths], personaStart.persona, personaStart.expandAll], () => queueStart())
watch(() => dashboardState.layout, () => queueLayout(), { deep: true })

/** 로그인하면 계정 값을 쓴다. 계정에 값이 없고 이 브라우저에 있으면 한 번 올려 보낸다(설계 18 5절). */
watch(() => session.userId, async (id) => {
  loadedFor = null
  if (!id) return
  try {
    const saved = await account.load()
    if (session.userId !== id) return
    await menusReady()
    applying = true
    if (saved.start) {
      personaStart.persona = saved.start.persona
      personaStart.expandAll = saved.start.expandAll
      if (saved.start.menu) navFavorites.paths = cleanMenuPaths(saved.start.menu)
    }
    if (saved.layout) writeLayout(withCatalog(saved.layout))
    await nextTick()
    applying = false
    loadedFor = id
    if (!saved.start && (personaStart.persona || navFavorites.paths.length)) await saveStartNow()
    if (!saved.layout && personaStart.persona) await saveLayoutNow()
  } catch {
    applying = false
    if (session.userId === id) personaStart.message = '계정의 메뉴 설정을 불러오지 못했어요. 이 브라우저 값을 보여 드려요.'
  }
}, { immediate: true })

/** 지금 구성(되돌리기 기록용). */
function snapshot() {
  return { persona: personaStart.persona, favorites: [...navFavorites.paths], layout: readLayout(), expandAll: personaStart.expandAll, goal: careerGoal.goal }
}
/** 기록해 둔 구성으로 화면 값을 돌린다(자동 저장은 하지 않는다). 커리어 목표는 다를 때만 다시 저장하고 성공 여부를 돌려준다. */
async function restore(snap) {
  applying = true
  personaStart.persona = cleanPersona(snap.persona)
  personaStart.expandAll = snap.expandAll === true
  navFavorites.paths = cleanMenuPaths(snap.favorites)
  if (Array.isArray(snap.layout) && snap.layout.length) writeLayout(withCatalog(snap.layout))
  await nextTick()
  applying = false
  return !(snap.goal && snap.goal !== careerGoal.goal && !(await chooseCareerGoal(snap.goal)))
}

/** 적용 전 미리 보기: 유형의 내 메뉴와 켜질 위젯. */
export function planPersona(id) {
  const persona = personaOf(id)
  if (!persona) return null
  const { menus, dropped } = composeMenus(id, { current: navFavorites.paths, valid: validMenus(), max: MAX_FAVORITES })
  return { persona, menus, dropped, widgets: persona.widgets.filter((w) => WIDGET_CATALOG[w]) }
}

/**
 * 유형을 적용한다. 커리어 목표가 있는 유형은 목표를 먼저 저장하고, 저장이 실패하면 아무것도 바꾸지 않는다.
 * 내 메뉴는 공통 → 유형 → 지금 내 메뉴 순서로 한도까지 두고, 홈은 유형 위젯만 켠다. 적용 직전 구성은 한 번 되돌릴 수 있다.
 * 로그인 상태에서 계정 저장이 실패하면 화면을 적용 전 구성으로 돌리고 알린다(설계 18 6절 4번).
 */
export async function applyPersona(id) {
  const plan = planPersona(id)
  if (!plan || personaStart.status === 'saving') return false
  const before = snapshot()
  const previousUndo = personaStart.undo
  personaStart.status = 'saving'; personaStart.message = ''
  if (plan.persona.goal && careerGoal.goal !== plan.persona.goal && !(await chooseCareerGoal(plan.persona.goal))) {
    Object.assign(personaStart, { status: 'failed', message: careerGoal.message })
    return false
  }
  applying = true
  navFavorites.paths = plan.menus
  writeLayout(personaLayout(readLayout(), plan.widgets))
  personaStart.persona = id
  await nextTick()
  applying = false
  if (session.userId && loadedFor === session.userId) {
    let startSaved = false
    try {
      await saveStartNow(); startSaved = true
      await saveLayoutNow()
    } catch (error) {
      await restore(before)
      personaStart.undo = previousUndo
      // 유형·내 메뉴만 먼저 저장됐으면 계정도 적용 전 값으로 돌려 둔다(실패해도 화면은 이미 돌렸다)
      if (startSaved) { try { await saveStartNow() } catch { /* 다음 자동 저장 때 다시 보낸다 */ } }
      Object.assign(personaStart, { status: 'failed', message: ['사용자 유형을 계정에 저장하지 못해 이전 구성으로 돌렸어요.', error?.status === 409 ? '다른 기기에서 설정이 바뀌었어요. 화면을 새로 고친 뒤 다시 해 주세요.' : '잠시 뒤 다시 해 주세요.'].join(' ') })
      return false
    }
  }
  const undo = { ...before, at: new Date().toISOString() }
  personaStart.undo = undo; writeJson(UNDO_KEY, undo)
  personaStart.dropped = plan.dropped
  const message = !session.userId ? '사용자 유형을 적용했어요. 로그아웃 상태라 이 브라우저에 저장했어요.'
    : loadedFor === session.userId ? '사용자 유형을 적용하고 계정에 저장했어요.'
      : '사용자 유형을 적용했어요. 계정 설정을 아직 불러오지 못해 이 브라우저에만 저장했어요.'
  Object.assign(personaStart, { status: 'saved', message })
  return true
}

/** 마지막 적용 직전 구성으로 돌린다. 커리어 목표는 그때 고른 값이 있을 때만 다시 저장한다. */
export async function undoPersona() {
  const undo = personaStart.undo
  if (!undo || personaStart.status === 'saving') return false
  const note = (await restore(undo)) ? '' : ' 커리어 목표는 되돌리지 못했어요.'
  personaStart.undo = null
  try { localStorage.removeItem(UNDO_KEY) } catch { /* 무시 */ }
  personaStart.dropped = []
  queueStart(); queueLayout()
  Object.assign(personaStart, { status: 'saved', message: '이전 구성으로 되돌렸어요.' + note })
  return true
}

/** 유형 없이 예전처럼 모든 묶음을 보인다. 내 메뉴와 홈 배치는 그대로 둔다. */
export function clearPersona() {
  personaStart.persona = null
  Object.assign(personaStart, { status: 'saved', message: '유형 없이 모든 메뉴를 보여요.' })
}

export function setExpandAll(value) { personaStart.expandAll = value === true }
export function dismissPersonaHint() { personaStart.hintDismissed = true; writeJson(HINT_KEY, true) }
