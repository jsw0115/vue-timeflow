// 사이드바 즐겨찾기 상태. 이 브라우저에만 저장한다(PR-19 UF-131). 계정 서버 저장은 아니다.
// router를 직접 불러오지 않는다(설정 검색 → 설정 화면 → 이 파일 경로로 router가 끌려오면 순환·Node 렌더 실패가 생긴다).
// 메뉴 목록은 App.vue가 initNavFavorites(navGroups)로 넘긴다. 더보기 화면도 router 대신 menuGroups()로 읽는다.
import { reactive, watch } from 'vue'
import { LEGACY_PATHS, MAX_FAVORITES, NOT_PINNABLE, cleanFavorites, moveFavorite, pinnableItems, toggleFavorite } from '../features/nav/favorites.mjs'

const KEY = 'timeflow.nav.favorites'
// /events/dday는 메뉴에서 빠졌지만 화면은 남았다. 고정해 둔 사용자는 그 화면으로 가는 링크가 있는 /dday로 옮긴다
const ALIASES = { ...LEGACY_PATHS, '/events/dday': '/dday' }
let groupsGiven = []
let pinnable = []
let keepable = []
/** App.vue가 넘긴 메뉴 묶음(navGroups). router를 불러오지 않고 메뉴를 그려야 하는 화면이 쓴다. */
export const menuGroups = () => groupsGiven
/** 새로 고정할 수 있는 메뉴(숨긴 화면 제외). */
export const pinnableMenus = () => pinnable
/** 이미 고정해 둔 값으로 남길 수 있는 메뉴(숨긴 화면 포함). */
export const keepableMenus = () => keepable
/** 저장된 내 메뉴를 다듬는다. 옛 경로는 새 경로로 옮기고, 숨긴 화면(D6·D10)은 버리지 않고 남긴다(보이지만 않는다). */
export const cleanMenuPaths = (raw) => cleanFavorites(raw, keepable.map((item) => item.path), MAX_FAVORITES, ALIASES)
/** 사이드바 묶음 이름(순서대로). App.vue가 넘긴 메뉴 목록에서 얻는다. */
export const navGroupLabels = () => pinnable.map((item) => item.group).filter((label, index, list) => list.indexOf(label) === index)

export const navFavorites = reactive({ paths: [], ready: false })

export function initNavFavorites(groups) {
  if (navFavorites.ready || !groups) return
  groupsGiven = groups
  pinnable = pinnableItems(groups)
  keepable = groups.flatMap((group) => group.items.filter((item) => !NOT_PINNABLE.includes(item.path)).map((item) => ({ ...item, group: group.label })))
  let raw = []
  try { raw = JSON.parse(localStorage.getItem(KEY) ?? '[]') } catch { raw = [] }
  navFavorites.paths = cleanMenuPaths(raw)
  // 처음 다듬은 값은 watch가 보지 못하므로 바뀌었으면 여기서 같은 키에 다시 쓴다
  if (JSON.stringify(navFavorites.paths) !== JSON.stringify(raw)) {
    try { localStorage.setItem(KEY, JSON.stringify(navFavorites.paths)) } catch { /* 저장할 수 없는 환경이면 이 창에서만 유지 */ }
  }
  navFavorites.ready = true
  watch(() => [...navFavorites.paths], (paths) => {
    try { localStorage.setItem(KEY, JSON.stringify(paths)) } catch { /* 저장할 수 없는 환경이면 이 창에서만 유지 */ }
  })
}

/** 사이드바·더보기에 보일 내 메뉴(숨긴 화면 제외). */
export const favoriteMenus = () => navFavorites.paths.map((path) => pinnableMenus().find((item) => item.path === path)).filter(Boolean)
/** 저장된 내 메뉴 전부(숨긴 화면 포함). 내 메뉴 설정이 개수·순서를 저장값과 맞춰 보일 때 쓴다. */
export const pinnedMenus = () => navFavorites.paths.map((path) => keepable.find((item) => item.path === path)).filter(Boolean)
export const isFavorite = (path) => navFavorites.paths.includes(path)
export function toggleMenuFavorite(path) { navFavorites.paths = toggleFavorite(navFavorites.paths, path) }
export function moveMenuFavorite(path, delta) { navFavorites.paths = moveFavorite(navFavorites.paths, path, delta) }
