// 사용자 유형별 첫 화면(설계 18, DEC-53~57): 유형을 적용·되돌리고, 유형·내 메뉴·홈 위젯 배치를 계정과 맞춘다. 로그아웃 상태에서 고른 값만 이 브라우저에 둔다(store/startLocal, DEC-101·DEC-102).
import { nextTick, reactive, watch } from 'vue'
import { onSignOut, session } from '../features/auth/session.js'
import { apiRequest } from '../features/auth/apiRequest.js'
import { MAX_FAVORITES } from '../features/nav/favorites.mjs'
import { cleanPersona, composeMenus, personaLayout, personaOf } from '../features/start/personas.mjs'
import { onOutboxClear, onSendPending, settingsStorage } from '../features/offline/offlineQueue.js'
import { START_PATH, TAKEN_NOTE, WAITING_NOTE, cleanPart, cleanStart, createStartAccount, leftFate, partKey, startErrorText } from '../features/start/startAccount.mjs'
import { cleanMenuPaths, keepableMenus, localMenus, navFavorites } from './navFavorites.js'
import { WIDGET_CATALOG, dashboardState, isTemplateDefault, localLayout, readLayout, withCatalog, writeLayout } from './dashboard.js'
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
 * resend는 저장하지 못해 이 기기에 남겨 둔 값이 있으면 waiting(다시 보낼 예정)·sending(보내는 중)이다(DEC-62).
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
  resend: '',
  hintDismissed: hintClosed(),
})
watch(() => ({ persona: personaStart.persona, expandAll: personaStart.expandAll }), (value) => writeLocalJson(LOCAL_KEYS.start, value, localStart()))

// 계정이 바뀔 때마다 올린다. 앞 계정이 시작한 불러오기·저장·적용은 이 값이 달라진 것을 보고 멈춘다
let generation = 0
const account = createStartAccount({
  owner: () => generation,
  request(path, options) {
    if (options?.method === 'POST') {
      const part = path === START_PATH ? 'start' : 'layout', mine = seen[part]
      moving[part]?.sending()
      // 보내는 값(tried)도 남겨 둔 값에 적는다. 없으면 답 받기 전에 새로 고쳤을 때 이 값을 다른 곳의 변경으로 본다
      if (mine.unsent && mine.item) mine.backup = keep({ ...mine.item, tried: [...mine.tried] }, generation)
    }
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
// 계정에 저장하지 못한 구역(start·layout)과 그 안내
const unsaved = new Map()
/** 구역마다 이 창이 아는 계정 상태. base는 마지막으로 본 version, tried는 보냈지만 결과를 모르는 값, left는 다시 보낼 값(inBrowser가 아니면 이 기기에도 남긴다), unsent는 아직 저장되지 않은 변경을 고친 때고, item·backup은 그 변경을 이 기기에 남긴 값과 남기는 작업이다. */
const unseen = () => ({ start: { base: 0, tried: [], left: null, unsent: 0 }, layout: { base: 0, tried: [], left: null, unsent: 0 } })
let seen = unseen()
// '지우고 로그아웃'을 고른 계정과 그때의 generation. 다시 로그인하기 전의 값은 보내던 요청이 뒤늦게 실패해도 이 기기에 남기지 않는다
let wiped = {}

/** 메뉴 목록은 App.vue가 initNavFavorites로 넘긴다. 그 전에는 경로를 검사할 수 없어 기다린다. */
function menusReady() {
  if (navFavorites.ready) return Promise.resolve()
  return new Promise((resolve) => { const stop = watch(() => navFavorites.ready, (ready) => { if (ready) { stop(); resolve() } }) })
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
const screen = {
  start: () => ({ persona: personaStart.persona, menu: [...navFavorites.paths], expandAll: personaStart.expandAll }),
  layout: () => ({ layout: readLayout() }),
}
/** 로그아웃 상태에서 고른 값을 아직 보내지 않았으면 그 값은 브라우저에 남아 다음 계정에 올라간다. 여기에도 남기면 두 계정에 저장된다(DEC-106). */
const inBrowser = (part, move, owner) => move[part] && startLocal.uploading[part] !== owner
/** keeping이면 결과를 모르는 실패(연결 끊김·시간 초과·서버 오류·로그인 만료)에서 값을 고친 계정의 것으로 이 기기에 남긴다(DEC-62). */
const saveNow = (part, keeping = false) => inTurn(part, async () => {
  const move = moving, asked = generation, mine = seen[part], owner = session.userId, queuedAt = Date.now(), body = screen[part]()
  // 보내는 동안 다시 고친 값은 이 저장이 끝나도 아직 보내지 않은 것이고, 계정이 바뀌며 남겨 둔 것(keepUnsent)이면 지우지 않는다
  const sent = () => { if (mine.unsent <= queuedAt) mine.unsent = 0 }
  // 이 저장을 시작하기 전에 남긴 것만 지운다. 아직 남기는 중인 것은 기다려야 뒤늦게 남지 않는다
  const dropLeft = async () => { await mine.backup; await drop({ owner, seq: part, queuedAt }) }
  let row
  try { row = await account.save(part, body, mine) } catch (error) {
    move[part]?.failed(error)
    // 읽고 쓰는 사이에 계정이 바뀐 것(stale)도 고친 계정에는 아직 저장되지 않은 것이다
    const stale = error?.kind === 'stale' && asked === generation
    // 4xx는 저장하지 않은 것이 확실한 거절이라 다시 보내지 않는다. 401은 로그인이 끝난 것이라 다시 로그인하면 보낸다
    const unknown = !stale && !(error?.status >= 400 && error.status < 500 && error.status !== 401)
    const item = keeping ? { owner, seq: part, body, queuedAt } : mine.left
    if (unknown && item) {
      const left = { ...item, base: mine.base, tried: [...mine.tried] }
      // 기기에 남기지 않는 값은 아직 보내지 않은 것으로 두어, 연결이 돌아오거나 로그아웃할 때 다시 보낸다
      if (inBrowser(part, move, owner)) { mine.left = left; throw error }
      mine.left = await keep(left, asked)
    } else if (keeping && !stale) { await dropLeft(); mine.left = null }
    if (keeping && !stale) sent()
    throw error
  }
  move[part]?.done(); move[part] = null
  sent()
  await dropLeft()
  Object.assign(mine, { base: row?.version ?? 0, tried: [], left: null })
  if (asked === generation) settled(part)
})
/** 늦게 실패한 옛 저장은 그 뒤에 남긴 새 값을 덮지 않는다. 기기에 남기지 못하면 null을 돌려준다. */
async function keep(item, asked) {
  if (item.owner === wiped.owner && asked <= wiped.generation) return null
  try {
    if (!(await settingsStorage.list(item.owner)).some((row) => row.seq === item.seq && row.queuedAt > item.queuedAt)) await settingsStorage.put(item)
    return item
  } catch { return null }
}
/** 남겨 둔 값을 지운다. 그 뒤에 다른 탭이 남긴 새 값은 두고, 지우지 못해도 다음에 읽을 때 이미 저장된 값으로 정리된다. */
async function drop(item) {
  if (!item) return
  try { if ((await settingsStorage.list(item.owner)).some((row) => row.seq === item.seq && row.queuedAt <= item.queuedAt)) await settingsStorage.remove(item.owner, item.seq) } catch { /* 위 설명 */ }
}
const leftParts = () => Object.keys(seen).filter((part) => seen[part].left)
function fail(text) { personaStart.syncError = personaStart.message = text }
/** 이 구역의 값이 계정에 없다고 알린다. */
function unsettled(part, text) { unsaved.delete(part); unsaved.set(part, text); fail(text) }
function settled(part) {
  unsaved.delete(part)
  if (personaStart.resend === 'waiting' && !leftParts().length) personaStart.resend = ''
  if (!personaStart.syncError) return
  const rest = [...unsaved.values()].pop() ?? ''
  if (personaStart.message === personaStart.syncError) personaStart.message = rest
  personaStart.syncError = rest
}
/** 자동 저장과 올리기. 실패하면 그 값이 어디에 있는지 사실대로 알린다. */
async function sync(part, { uploading = false, keeping = !uploading } = {}) {
  const asked = generation
  try { await saveNow(part, keeping) } catch (error) {
    if (asked !== generation) return
    // 다른 탭이 그 값을 먼저 다른 계정에 올리기 시작했다. 화면에서 빼고 다시 불러온다
    if (error?.kind === 'stale') { void reload(); return }
    unsettled(part, seen[part].left && !inBrowser(part, moving, session.userId) ? WAITING_NOTE : uploading && error?.status !== 409 ? '계정에 저장하지 못했어요. 로그아웃 상태에서 고른 값은 이 브라우저에 남아 있고 새로 고치면 다시 올려요.' : startErrorText(error))
    if (personaStart.resend !== 'sending') personaStart.resend = leftParts().length ? 'waiting' : ''
  }
}
/** 남겨 둔 값이 있는 구역만 지금 화면 값으로 다시 보낸다. 연결 복구·화면 복귀·로그인 때와 '지금 보내기'에서 부른다. */
export async function resendStart() {
  if (!canSync() || personaStart.status === 'saving' || personaStart.resend === 'sending' || !leftParts().length) return
  const asked = generation
  personaStart.resend = 'sending'
  for (const part of leftParts()) if (asked === generation && seen[part].left) await sync(part)
  if (asked === generation) personaStart.resend = leftParts().length ? 'waiting' : ''
}
onSendPending(resendStart)
onOutboxClear((owner) => {
  wiped = { owner, generation }
  // seen은 지금 계정의 것이다. 앞 계정의 것을 지울 때는 두어 지금 계정의 변경이 보내지게 한다
  if (owner === session.userId) for (const mine of Object.values(seen)) Object.assign(mine, { left: null, unsent: 0 })
})
function canSync() { return Boolean(session.userId) && loaded && !applying }
function debounce(part) {
  let timer
  return () => {
    if (!canSync()) return
    const mine = seen[part]
    mine.unsent = Date.now()
    // 0.8초 안에 새로 고치거나 창을 닫아도 남게 바로 이 기기에 남기고, 저장되면 지운다(IMP-065 (4))
    mine.item = unsentItem(part, session.userId)
    if (mine.item) mine.backup = keep(mine.item, generation)
    clearTimeout(timer)
    const asked = generation
    timer = setTimeout(() => { if (asked === generation && canSync()) void sync(part) }, 800)
  }
}
/** 로그아웃하기 전에 진행 중인 저장을 기다리고, 0.8초를 기다리던 값은 바로 보낸다. */
onSignOut(() => Promise.all(Object.keys(seen).map((part) => Promise.resolve(turns[part]).then(() => (seen[part].unsent && canSync() ? sync(part) : undefined)))))
/** 고친 계정의 것으로 이 기기에 남길 값. 저장됐거나 브라우저에 남아 올라갈 값이면 null이다. */
function unsentItem(part, owner) {
  const mine = seen[part]
  if (!owner || !mine.unsent || inBrowser(part, moving, owner)) return null
  return { owner, seq: part, body: screen[part](), queuedAt: mine.unsent, base: mine.base, tried: [...mine.tried] }
}
/** 계정이 바뀌기 직전에 부른다(화면은 아직 앞 계정의 값이다). 저장됐는지 모르는 변경을 고친 계정의 것으로 이 기기에 남긴다. */
function keepUnsent(owner) {
  for (const [part, mine] of Object.entries(seen)) {
    const item = unsentItem(part, owner)
    if (!item) continue
    mine.left = item
    void keep(item, generation)
  }
}
const queueStart = debounce('start')
const queueLayout = debounce('layout')
watch(() => [[...navFavorites.paths], personaStart.persona, personaStart.expandAll], () => queueStart())
watch(() => dashboardState.layout, () => queueLayout(), { deep: true })

/** 앞 계정의 값을 모두 비우고 로그아웃 상태에서 고른 값(없으면 기본값)을 보인다. */
function showLocal(signedIn) {
  Object.assign(personaStart, localStart(), { status: 'idle', message: '', syncError: '', resend: '', dropped: [], undo: signedIn ? null : readLocalJson(LOCAL_KEYS.undo), loading: signedIn })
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
  const mine = seen = unseen()
  // 앞 계정에 올리던 값은 화면에 보이지 않으므로, 그동안 바뀐 값은 이 계정에서 직접 고른 것이다
  const own = { start: heldByOther('start'), layout: heldByOther('layout') }
  showLocal(Boolean(id))
  if (!id) return
  let saved, kept
  // 남겨 둔 값을 읽지 못하면 계정 값만 보인다
  try { [saved, kept] = await Promise.all([account.load(), settingsStorage.list(id).catch(() => [])]) } catch {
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
  for (const part of ['start', 'layout']) {
    mine[part].base = saved.rows[part]?.version ?? 0
    const item = kept.find((row) => row.seq === part)
    if (!item) continue
    const fate = leftFate(part, saved.rows[part], item)
    // 화면은 아직 로그아웃 상태에서 고른 값이다. 그 값까지 이 계정에 보냈던 것이면 브라우저에서 비운다
    const uploaded = item.tried.includes(partKey(part, screen[part]()))
    if (fate === 'send') {
      Object.assign(mine[part], { tried: item.tried, left: item })
      saved[part] = cleanPart(part, item.body)
      if (uploaded && startLocal.uploading[part] === id) moving[part] = startUpload(part)
      continue
    }
    confirmUpload(part, fate === 'saved' && uploaded)
    if (fate === 'conflict') unsettled(part, TAKEN_NOTE)
    void drop(item)
  }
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
  for (const part of leftParts()) { unsettled(part, WAITING_NOTE); personaStart.resend = 'waiting' }
  personaStart.loading = false
  // 화면은 위에서 로그아웃 상태의 값으로 되돌렸으므로 앞 계정의 값이 섞이지 않는다
  const send = { start: !saved.start && (personaStart.persona || personaStart.expandAll || navFavorites.paths.length), layout: !saved.layout && !isTemplateDefault() }
  for (const part of ['start', 'layout']) if (send[part] && !own[part]) moving[part] = startUpload(part)
  void resendStart()
  if (send.start) await sync('start', { uploading: !own.start })
  if (asked === generation && send.layout) await sync('layout', { uploading: !own.layout })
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
watch(() => session.userId, (id, before) => { keepUnsent(before); following = follow(id) }, { immediate: true, flush: 'sync' })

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
      await saveNow('start'); startSaved = true
      if (asked === generation) await saveNow('layout')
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
      if (startSaved) await sync('start', { keeping: false })
      if (asked !== generation) return false
      // 시간 초과는 서버에 저장됐을 수 있어 못 했다고 하지 않는다. notApplied면 저장되지 않은 것이 확실하다
      const message = error?.timeout && !error.notApplied
        ? '30초 동안 응답이 없어 사용자 유형이 계정에 저장됐는지 알 수 없어요. 화면은 이전 구성으로 돌렸어요. 화면을 새로 고쳐 확인해 주세요.'
        : ['사용자 유형을 계정에 저장하지 못해 이전 구성으로 돌렸어요.', error?.status === 409 ? '다른 기기에서 설정이 바뀌었어요. 화면을 새로 고친 뒤 다시 해 주세요.' : '잠시 뒤 다시 해 주세요.'].join(' ')
      Object.assign(personaStart, { status: 'failed', message })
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
