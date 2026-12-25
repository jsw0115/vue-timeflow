import { computed, reactive, ref, watch } from 'vue'
import { session } from '../features/auth/session.js'
import { apiRequest } from '../features/auth/apiRequest.js'
import { cleanTheme, createThemeAccount, wasSepia, THEME_DEFAULT } from '../features/settings/themeAccount.mjs'
import { CONTRAST_HINT_KEY, PREFERS_MORE_CONTRAST, shouldSuggestContrast } from '../features/settings/contrastHint.mjs'
import { readTabCopy, writeTabCopy } from './tabCopy.js'

/**
 * 테마 — 라이트·다크·고대비·파스텔 네 모드와 "시스템 설정 따르기"만 둔다(D4). 색 값은 design-system/tokens.css의 모드 블록에 고정돼 있고,
 * 여기서는 html의 data-theme 속성만 바꾼다. 이전 판 저장값(세피아·강조색)은 읽을 때 새 모양으로 옮긴다(DESIGN_SYSTEM 12-2).
 * 브라우저에는 로그아웃 상태에서 고른 테마만 둔다. 로그인하면 계정 테마를 쓰고, 계정이 바뀌면 로그인 전 테마로 돌아간다(IMP-047, DEC-104).
 */
export const STORAGE_KEY = 'timeflow.theme.v1'
const TAB_KEY = 'timeflow.theme.account'
const SEPIA_NOTICE_KEY = 'timeflow.theme.sepiaNotice'

function readStored() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}
function noticeSeen() {
  try { return localStorage.getItem(SEPIA_NOTICE_KEY) !== null } catch { return true }
}

const stored = readStored()
const signedOutTheme = () => cleanTheme(readStored()) ?? { ...THEME_DEFAULT }
export const themeState = reactive(cleanTheme(readTabCopy(TAB_KEY)) ?? signedOutTheme())
/** 세피아를 쓰던 사용자에게 바뀐 모드를 한 번 알린다. 닫으면 다시 보이지 않는다. */
export const themeMigrationNotice = ref(wasSepia(stored) && !noticeSeen())

export function dismissThemeMigrationNotice() {
  themeMigrationNotice.value = false
  try { localStorage.setItem(SEPIA_NOTICE_KEY, 'seen') } catch { /* 이번 실행에서만 숨긴다 */ }
}

const readPrefersMore = () => typeof window !== 'undefined' && window.matchMedia?.(PREFERS_MORE_CONTRAST)?.matches === true
function hintSeenStored() {
  try { return localStorage.getItem(CONTRAST_HINT_KEY) !== null } catch { return true }
}
/** 시스템이 높은 대비를 원하는지. 실행 중에 바뀌면 watchSystemTheme이 갱신한다. */
export const prefersMoreContrast = ref(readPrefersMore())
const contrastHintSeen = ref(hintSeenStored())
/** 고대비를 제안하는 안내를 보일지(DESIGN.md 2장 Theme modes). 모드를 자동으로 바꾸지 않고, 닫으면 이 브라우저에서 다시 보이지 않는다. */
export const contrastHintVisible = computed(() => shouldSuggestContrast({ prefersMore: prefersMoreContrast.value, theme: themeState.theme, followSystem: themeState.followSystem, seen: contrastHintSeen.value }))

export function dismissContrastHint() {
  contrastHintSeen.value = true
  try { localStorage.setItem(CONTRAST_HINT_KEY, 'seen') } catch { /* 이번 실행에서만 숨긴다 */ }
}

export function effectiveTheme() {
  if (!themeState.followSystem) return themeState.theme
  const prefersDark = typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)')?.matches
  return prefersDark ? 'dark' : 'light'
}

/** 화면에 적용된 모드. 시스템만 바뀌어도 함께 바뀐다. */
export const shownTheme = ref('')
export function applyTheme() {
  if (typeof document === 'undefined') return
  document.documentElement.dataset.theme = shownTheme.value = effectiveTheme()
}

watch(
  themeState,
  () => {
    applyTheme()
    // 고대비를 직접 고른 사용자에게는 나중에 다른 모드로 돌아가도 다시 권하지 않는다
    if (prefersMoreContrast.value && themeState.theme === 'contrast' && !themeState.followSystem) dismissContrastHint()
    if (session.userId) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ theme: themeState.theme, followSystem: themeState.followSystem }))
    } catch {
      // 저장할 수 없는 환경 — 세션 내 상태만 유지
    }
  },
  { deep: true, flush: 'sync' }, // 고른 직후 로그인해도 어느 쪽 값인지 섞이지 않게 바로 쓴다
)

const account = createThemeAccount({ request: apiRequest, owner: () => session.userId })
// 저장이 끝날 때마다 올린다. 그 전에 시작한 불러오기의 늦은 응답은 버린다
let saves = 0
// 저장을 시작할 때마다 올린다. 시간 초과 뒤 다시 읽는 동안 새로 저장하기 시작하면 그 읽기를 버린다
let tries = 0
/** 계정 테마를 읽어 적용한다. 그사이 계정이 바뀌었거나 저장했으면 버린다. */
async function load(id, stale = () => false) {
  const asked = saves
  try {
    const saved = await account.load()
    if (session.userId !== id || asked !== saves || stale()) return
    writeTabCopy(TAB_KEY, saved)
    Object.assign(themeState, saved ?? signedOutTheme())
  } catch { /* 불러오지 못하면 지금 테마를 그대로 쓴다 */ }
}
watch(() => session.userId, (id) => {
  const copy = cleanTheme(readTabCopy(TAB_KEY))
  Object.assign(themeState, copy ?? signedOutTheme())
  if (!copy) writeTabCopy(TAB_KEY, null)
  if (id) void load(id)
}, { immediate: true, flush: 'sync' })

/** 로그인 상태면 계정 저장이 성공한 뒤에만 적용한다. 실패하면 던지고, 그 사이 계정이 바뀌었으면 적용하지 않고 false를 준다. */
export async function saveTheme(next) {
  const id = session.userId
  if (id) {
    const turn = ++tries
    try { await account.save(next) } catch (error) {
      if (session.userId !== id) return false
      // 시간 초과는 서버에 반영됐을 수 있다. 다시 읽어 화면을 계정 값에 맞춘다(IMP-065 (9))
      if (error.timeout) void load(id, () => turn !== tries)
      throw error
    }
    if (session.userId !== id) return false
    saves++
    writeTabCopy(TAB_KEY, next)
  }
  Object.assign(themeState, next)
  return true
}

/** 시스템 설정을 따를 때, OS 테마가 바뀌면 즉시 반영한다 */
export function watchSystemTheme() {
  if (typeof window === 'undefined' || !window.matchMedia) return
  const mq = window.matchMedia('(prefers-color-scheme: dark)')
  mq.addEventListener?.('change', () => {
    if (themeState.followSystem) applyTheme()
  })
  // 시스템이 높은 대비를 원하는지는 실행 중에도 바뀔 수 있다. 바뀌어도 모드는 건드리지 않고 안내를 보일지만 다시 정한다
  const more = window.matchMedia(PREFERS_MORE_CONTRAST)
  prefersMoreContrast.value = more.matches === true
  more.addEventListener?.('change', () => { prefersMoreContrast.value = more.matches === true })
}
