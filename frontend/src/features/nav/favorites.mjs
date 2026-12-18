// 사이드바 내 메뉴(예전 즐겨찾기) 규칙(PR-19 UF-131, CF-001, 설계 18). 고정·순서 변경·해제만 하고 메뉴 접근 권한과는 무관하다.
import { isHiddenPath } from '../start/personas.mjs'

/** 내 메뉴 한도. 유형별 내 메뉴 8개에 사용자가 두 개를 더할 수 있다(설계 18). 서버 SettingsService.MAX_MENU와 같다 */
export const MAX_FAVORITES = 10
/** 내 메뉴로 둘 수 없는 메뉴: 더보기 목록에 안 읽음 배지와 함께 따로 있는 채팅, 화면이 아니라 동작인 커뮤니티 만들기. 플래너는 내 메뉴에 둔다(설계 18) */
export const NOT_PINNABLE = ['/chat', '/community/new']

/** 리다이렉트로 옮긴 옛 경로 → 새 경로. 저장된 고정 항목을 새 경로로 옮길 때 쓴다 */
export const LEGACY_PATHS = { '/chat/mentions': '/mentions', '/chat/tags': '/tags' }

/** 메뉴 묶음에서 새로 고정할 수 있는 후보를 펼친다. 숨긴 화면(D6·D10)은 후보가 아니다. */
export function pinnableItems(groups) {
  return groups.flatMap((group) => group.items.filter((item) => !NOT_PINNABLE.includes(item.path) && !isHiddenPath(item.path)).map((item) => ({ ...item, group: group.label })))
}

/** 저장값을 믿지 않는다. 옛 경로는 aliases로 바꾸고, 없는 메뉴·중복·한도 초과를 빼고 순서는 지킨다. */
export function cleanFavorites(raw, validPaths, max = MAX_FAVORITES, aliases = {}) {
  const valid = new Set(validPaths)
  const out = []
  for (const entry of Array.isArray(raw) ? raw : []) {
    const path = typeof entry === 'string' && Object.prototype.hasOwnProperty.call(aliases, entry) ? aliases[entry] : entry
    if (typeof path === 'string' && valid.has(path) && !out.includes(path)) out.push(path)
    if (out.length >= max) break
  }
  return out
}

/** 있으면 빼고 없으면 끝에 더한다. 한도가 차면 그대로 돌려준다(화면이 이유를 보인다). */
export function toggleFavorite(list, path, max = MAX_FAVORITES) {
  if (list.includes(path)) return list.filter((entry) => entry !== path)
  return list.length >= max ? list : [...list, path]
}

/** 한 칸 위(-1)·아래(+1)로 옮긴다. 끝을 넘으면 그대로다. */
export function moveFavorite(list, path, delta) {
  const from = list.indexOf(path)
  const to = from + delta
  if (from < 0 || to < 0 || to >= list.length) return list
  const next = [...list]
  next.splice(from, 1)
  next.splice(to, 0, path)
  return next
}
