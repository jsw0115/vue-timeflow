import { reactive, ref, watch } from 'vue'
import { cleanTheme, wasSepia, THEME_DEFAULT } from '../features/settings/themeAccount.mjs'

/**
 * 테마 — 라이트·다크·고대비·파스텔 네 모드와 "시스템 설정 따르기"만 둔다(D4). 색 값은 design-system/tokens.css의 모드 블록에 고정돼 있고,
 * 여기서는 html의 data-theme 속성만 바꾼다. 이전 판 저장값(세피아·강조색)은 읽을 때 새 모양으로 옮긴다(DESIGN_SYSTEM 12-2).
 */
export const STORAGE_KEY = 'timeflow.theme.v1'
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
export const themeState = reactive(cleanTheme(stored) ?? { ...THEME_DEFAULT })
/** 세피아를 쓰던 사용자에게 바뀐 모드를 한 번 알린다. 닫으면 다시 보이지 않는다. */
export const themeMigrationNotice = ref(wasSepia(stored) && !noticeSeen())

export function dismissThemeMigrationNotice() {
  themeMigrationNotice.value = false
  try { localStorage.setItem(SEPIA_NOTICE_KEY, 'seen') } catch { /* 이번 실행에서만 숨긴다 */ }
}

export function effectiveTheme() {
  if (!themeState.followSystem) return themeState.theme
  const prefersDark = typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)')?.matches
  return prefersDark ? 'dark' : 'light'
}

export function applyTheme() {
  if (typeof document === 'undefined') return
  document.documentElement.dataset.theme = effectiveTheme()
}

watch(
  themeState,
  () => {
    applyTheme()
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ theme: themeState.theme, followSystem: themeState.followSystem }))
    } catch {
      // 저장할 수 없는 환경 — 세션 내 상태만 유지
    }
  },
  { deep: true },
)

/** 시스템 설정을 따를 때, OS 테마가 바뀌면 즉시 반영한다 */
export function watchSystemTheme() {
  if (typeof window === 'undefined' || !window.matchMedia) return
  const mq = window.matchMedia('(prefers-color-scheme: dark)')
  mq.addEventListener?.('change', () => {
    if (themeState.followSystem) applyTheme()
  })
}
