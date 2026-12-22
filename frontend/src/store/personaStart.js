// 사용자 유형별 첫 화면(설계 18, DEC-53~57): 유형을 적용·되돌리고, 유형·내 메뉴·홈 위젯 배치를 계정과 맞춘다. 로그아웃 상태에서 고른 값만 이 브라우저에 둔다(store/startLocal, DEC-101·DEC-102).
import { nextTick, reactive, watch } from 'vue'
import { session } from '../features/auth/session.js'
import { apiRequest } from '../features/auth/apiRequest.js'
import { MAX_FAVORITES } from '../features/nav/favorites.mjs'
import { cleanPersona, composeMenus, personaLayout, personaOf } from '../features/start/personas.mjs'
import { START_PATH, cleanStart, createStartAccount, startErrorText } from '../features/start/startAccount.mjs'
import { cleanMenuPaths, keepableMenus, localMenus, navFavorites } from './navFavorites.js'
import { WIDGET_CATALOG, dashboardState, isTemplateDefault, localLayout, readLayout, templateFor, writeLayout } from './dashboard.js'
import { careerGoal, chooseCareerGoal } from './careerGoal.js'
import { LOCAL_KEYS, MOVED_NOTE, confirmUpload, heldByOther, readLocalJson, removeLocal, startLocal, startUpload, writeLocalJson } from './startLocal.js'

const HINT_KEY = 'timeflow.start.hintDismissed'
/** 2단계 시작 구성(분류 → 목표)을 쓰던 때의 키. 유형 하나로 바뀌어 이어 쓰지 않는다 */
const LEGACY_KEYS = ['timeflow.start.category', 'timeflow.start.undo']

try { for (const key of LEGACY_KEYS) localStorage.removeItem(key) } catch { /* 무시 */ }
function hintClosed() { try { return localStorage.getItem(HINT_KEY) === 'true' } catch { return false } }
/** 로그아웃 상태에서 고른 유형과 펼치기. */
function localStart() {
  const { persona, expandAll } = cleanStart(readLocalJson(LOCAL_KEYS.start))
  return { persona, expandAll }
}

/**
 * persona가 null이면 유형을 아직 고르지 않았다는 뜻이다. 사이드바는 예전처럼 모든 묶음을 보이고 홈에 고르기 안내를 둔다.
 * expandAll은 '모든 메뉴 항상 펼치기'다. undo는 마지막 적용 직전 구성(한 번 되돌리기)이고, 로그인 중에는 이 창에만 둔다.
 * syncError는 화면의 값이 계정에 없다는 안내다. 저장되면 비운다.
 * loading은 계정 값을 기다리는 동안 참이다. 아직 모르는 유형을 '고르지 않았다'고 보이지 않게 한다.
 */
export const personaStart = reactive({
  persona: null,
  expandAll: false,
  status: 'idle',
  message: '',
  dropped: [],
  undo: null,
  loading: false,
  syncError: '',
  hintDismissed: hintClosed(),
})
watch(() => ({ persona: personaStart.persona, expandAll: personaStart.expandAll }), (value) => writeLocalJson(LOCAL_KEYS.start, value, localStart()))

// 계정이 바뀔 때마다 올린다. 앞 계정이 시작한 불러오기·저장·적용은 이 값이 달라진 것을 보고 멈춘다
let generation = 0
const account = createStartAccount({
  owner: () => generation,
  request(path, options) {
    if (options?.method === 'POST') moving[path === START_PATH ? 'start' : 'layout']?.sending()
    return apiRequest(path, options)
  },
})
// 숨긴 화면을 고정해 둔 값도 남긴다(한도 초과로 빠졌다고 알리지 않는다). 유형 메뉴에는 숨긴 화면이 없다
const validMenus = () => keepableMenus().map((item) => item.path)
// 화면 값을 코드가 바꾸는 중이면 0보다 크다(자동 저장하지 않는다)
let applying = 0
let loaded = false
// 로그아웃 상태에서 고른 값을 이 계정에 올려야 하면, 그 올리기다(startUpload). 다음 계정에 다시 올리지 않게 한다
let moving = {}
// 계정에 저장하지 못한 구역(start·layout)
const unsaved = new Set()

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

/** 화면 값을 바꾸고, 그 변경을 감시하는 쪽이 다 볼 때까지 자동 저장을 막는다. */
async function quietly(change) {
  applying++
  try { change(); await nextTick() } finally { applying-- }
}

// 구역마다 한 번에 하나만 보낸다. 겹치면 스스로 409를 내거나 늦은 성공이 뒤의 실패를 가린다
let turns = {}
function inTurn(part, send) {
  const asked = generation
  const mine = Promise.resolve(turns[part]).then(() => (asked === generation ? send() : undefined))
  turns[part] = mine.catch(() => {})
  return mine
}
const saveNow = (part, save) => () => inTurn(part, async () => {
  const move = moving, asked = generation
  try { await save() } catch (error) { move[part]?.failed(error); throw error }
  move[part]?.done(); move[part] = null
  if (asked === generation) settled(part)
})
const saveStartNow = saveNow('start', () => account.saveStart({ persona: personaStart.persona, menu: navFavorites.paths, expandAll: personaStart.expandAll }))
const saveLayoutNow = saveNow('layout', () => account.saveLayout(readLayout()))
function fail(text) { personaStart.syncError = personaStart.message = text }
function settled(part) {
  unsaved.delete(part)
  if (unsaved.size || !personaStart.syncError) return
  if (personaStart.message === personaStart.syncError) personaStart.message = ''
  personaStart.syncError = ''
}
/** 자동 저장과 올리기. 실패하면 그 값이 어디에 있는지 사실대로 알린다. */
async function sync(part, task, uploading = false) {
  const asked = generation
  try { await task() } catch (error) {
    if (asked !== generation) return
    // 다른 탭이 그 값을 먼저 다른 계정에 올리기 시작했다. 화면에서 빼고 다시 불러온다
    if (error?.kind === 'stale') { void reload(); return }
    unsaved.add(part)
    fail(uploading && error?.status !== 409 ? '계정에 저장하지 못했어요. 로그아웃 상태에서 고른 값은 이 브라우저에 남아 있고 새로 고치면 다시 올려요.' : startErrorText(error))
  }
}
function canSync() { return Boolean(session.userId) && loaded && !applying }
function debounce(part, task) {
  let timer
  return () => {
    if (!canSync()) return
    clearTimeout(timer)
    const asked = generation
    timer = setTimeout(() => { if (asked === generation && canSync()) void sync(part, task) }, 800)
  }
}
const queueStart = debounce('start', saveStartNow)
const queueLayout = debounce('layout', saveLayoutNow)
watch(() => [[...navFavorites.paths], personaStart.persona, personaStart.expandAll], () => queueStart())
watch(() => dashboardState.layout, () => queueLayout(), { deep: true })

/** 앞 계정의 값을 모두 비우고 로그아웃 상태에서 고른 값(없으면 기본값)을 보인다. */
function showLocal(signedIn) {
  Object.assign(personaStart, localStart(), { status: 'idle', message: '', syncError: '', dropped: [], undo: signedIn ? null : readLocalJson(LOCAL_KEYS.undo), loading: signedIn })
  // 메뉴 목록을 받기 전이면 initNavFavorites가 읽는다
  if (navFavorites.ready) navFavorites.paths = localMenus()
  writeLayout(localLayout())
}

watch(() => startLocal.emptied, () => { if (!session.userId) showLocal(false) }, { flush: 'sync' })

/** 로그인하면 계정 값을 쓴다. 계정에 값이 없고 로그아웃 상태에서 고른 값이 있으면 한 번 올리고 브라우저에서 비운다(설계 18 5절, DEC-101). */
async function follow(id) {
  const asked = ++generation
  loaded = false
  moving = {}
  turns = {}
  unsaved.clear()
  // 앞 계정에 올리던 값은 화면에 보이지 않으므로, 그동안 바뀐 값은 이 계정에서 직접 고른 것이다
  const own = { start: heldByOther('start'), layout: heldByOther('layout') }
  showLocal(Boolean(id))
  if (!id) return
  let saved
  try { saved = await account.load() } catch {
    if (asked !== generation) return
    personaStart.loading = false
    fail('계정의 메뉴 설정을 불러오지 못했어요. 지금 바꾸는 값은 계정에 저장되지 않으니 화면을 새로 고쳐 주세요.')
    return
  }
  await menusReady()
  if (asked !== generation) return
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  confirmUpload('start', saved.start && same([personaStart.persona, personaStart.expandAll, navFavorites.paths], [saved.start.persona, saved.start.expandAll, cleanMenuPaths(saved.start.menu ?? [])]))
  confirmUpload('layout', saved.layout && same(readLayout(), withCatalog(saved.layout)))
  await quietly(() => {
    if (saved.start) {
      personaStart.persona = saved.start.persona
      personaStart.expandAll = saved.start.expandAll
      navFavorites.paths = cleanMenuPaths(saved.start.menu ?? [])
    }
    if (saved.layout) writeLayout(withCatalog(saved.layout))
  })
  if (asked !== generation) return
  loaded = true
  personaStart.loading = false
  // 화면은 위에서 로그아웃 상태의 값으로 되돌렸으므로 앞 계정의 값이 섞이지 않는다
  const send = { start: !saved.start && (personaStart.persona || personaStart.expandAll || navFavorites.paths.length), layout: !saved.layout && !isTemplateDefault() }
  for (const part of ['start', 'layout']) if (send[part] && !own[part]) moving[part] = startUpload(part)
  if (send.start) await sync('start', saveStartNow, !own.start)
  if (asked === generation && send.layout) await sync('layout', saveLayoutNow, !own.layout)
}
let following = Promise.resolve()
/** 계정 값을 다시 불러오고, 화면에서 뺀 변경이 있을 수 있다고 알린다. 그 사이 계정이 바뀌거나 유형을 다시 적용하고 있으면 false를 돌려준다. */
async function reload() {
  following = follow(session.userId)
  const asked = generation
  await following
  if (asked === generation && loaded && !personaStart.syncError) fail(MOVED_NOTE)
  return asked === generation && personaStart.status !== 'saving'
}
watch(() => session.userId, (id) => { following = follow(id) }, { immediate: true, flush: 'sync' })

/** 지금 구성(되돌리기 기록용). */
function snapshot() {
  return { persona: personaStart.persona, favorites: [...navFavorites.paths], layout: readLayout(), expandAll: personaStart.expandAll, goal: careerGoal.goal }
}
/** 기록해 둔 구성으로 화면 값을 돌린다(자동 저장은 하지 않는다). 커리어 목표는 다를 때만 다시 저장하고 성공 여부를 돌려준다. */
async function restore(snap) {
  const asked = generation
  await quietly(() => {
    personaStart.persona = cleanPersona(snap.persona)
    personaStart.expandAll = snap.expandAll === true
    navFavorites.paths = cleanMenuPaths(snap.favorites)
    if (Array.isArray(snap.layout) && snap.layout.length) writeLayout(withCatalog(snap.layout))
  })
  if (asked !== generation) return false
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
 * 로그인 상태에서 계정 저장이 실패하면 화면을 적용 전 구성으로 돌리고 알린다(설계 18 6절 4번). 그 사이 계정이 바뀌면 아무것도 되돌리거나 알리지 않는다.
 */
export async function applyPersona(id) {
  if (!personaOf(id) || personaStart.status === 'saving') return false
  const asked = generation
  personaStart.status = 'saving'; personaStart.message = ''
  // 불러오는 중이면 계정 값을 받은 뒤에 적용한다. 먼저 적용하면 늦은 응답이 덮는다
  await following
  if (asked !== generation) return false
  const plan = planPersona(id)
  const before = snapshot()
  const previousUndo = personaStart.undo
  // 화면의 목표가 같아도 아직 계정에 없으면(불러오기·올리기 실패) 저장한다
  if (plan.persona.goal && (careerGoal.goal !== plan.persona.goal || (session.userId && careerGoal.source !== 'server')) && !(await chooseCareerGoal(plan.persona.goal))) {
    if (asked !== generation) return false
    // 목표를 다시 불러왔으면 유형·홈 배치도 같은 사정일 수 있어 함께 다시 불러온다
    if (careerGoal.message === MOVED_NOTE && !(await reload())) return false
    Object.assign(personaStart, { status: 'failed', message: careerGoal.message })
    return false
  }
  if (asked !== generation) return false
  await quietly(() => {
    navFavorites.paths = plan.menus
    writeLayout(personaLayout(readLayout(), plan.widgets))
    personaStart.persona = id
  })
  if (asked !== generation) return false
  if (session.userId && loaded) {
    let startSaved = false
    try {
      await saveStartNow(); startSaved = true
      if (asked === generation) await saveLayoutNow()
    } catch (error) {
      if (asked !== generation) return false
      if (error?.kind === 'stale') {
        if (await reload() && personaStart.message) personaStart.status = 'failed'
        return false
      }
      await restore(before)
      if (asked !== generation) return false
      personaStart.undo = previousUndo
      // 유형·내 메뉴만 먼저 저장됐으면 계정도 적용 전 값으로 돌려 둔다. 실패하면 syncError로 알린다
      if (startSaved) await sync('start', saveStartNow)
      if (asked !== generation) return false
      Object.assign(personaStart, { status: 'failed', message: ['사용자 유형을 계정에 저장하지 못해 이전 구성으로 돌렸어요.', error?.status === 409 ? '다른 기기에서 설정이 바뀌었어요. 화면을 새로 고친 뒤 다시 해 주세요.' : '잠시 뒤 다시 해 주세요.'].join(' ') })
      return false
    }
  }
  if (asked !== generation) return false
  const undo = { ...before, at: new Date().toISOString() }
  personaStart.undo = undo; writeLocalJson(LOCAL_KEYS.undo, undo)
  personaStart.dropped = plan.dropped
  const message = !session.userId ? '사용자 유형을 적용했어요. 로그아웃 상태라 이 브라우저에 저장했어요.'
    : loaded ? '사용자 유형을 적용하고 계정에 저장했어요.'
      : '사용자 유형을 적용했어요. 계정 설정을 불러오지 못해 유형·내 메뉴·홈 위젯은 지금 화면에만 있고 새로 고치면 사라져요.'
  Object.assign(personaStart, { status: 'saved', message })
  return true
}

/** 마지막 적용 직전 구성으로 돌린다. 커리어 목표는 그때 고른 값이 있을 때만 다시 저장한다. */
export async function undoPersona() {
  const undo = personaStart.undo
  if (!undo || personaStart.status === 'saving') return false
  const asked = generation
  const note = (await restore(undo)) ? '' : ' 커리어 목표는 되돌리지 못했어요.'
  if (asked !== generation) return false
  personaStart.undo = null
  if (!session.userId) removeLocal(LOCAL_KEYS.undo)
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
export function dismissPersonaHint() { personaStart.hintDismissed = true; try { localStorage.setItem(HINT_KEY, 'true') } catch { /* 이 창에서만 닫는다 */ } }
