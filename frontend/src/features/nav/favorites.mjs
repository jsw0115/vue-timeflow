// 사이드바 내 메뉴(예전 즐겨찾기) 규칙(PR-19 UF-131, CF-001, 설계 18). 고정·순서 변경·해제만 하고 메뉴 접근 권한과는 무관하다.

/** 내 메뉴 한도. 유형별 내 메뉴 8개에 사용자가 두 개를 더할 수 있다(설계 18). 서버 SettingsService.MAX_MENU와 같다 */
export const MAX_FAVORITES = 10
/** 내 메뉴로 둘 수 없는 메뉴: 떠 있는 대화 버튼이 따로 있는 채팅, 화면이 아니라 동작인 커뮤니티 만들기. 플래너는 내 메뉴에 둔다(설계 18) */
export const NOT_PINNABLE = ['/chat', '/community/new']

/** 메뉴 묶음에서 즐겨찾기 후보를 펼친다. */
export function pinnableItems(groups) {
  return groups.flatMap((group) => group.items.filter((item) => !NOT_PINNABLE.includes(item.path)).map((item) => ({ ...item, group: group.label })))
}

/** 저장값을 믿지 않는다. 없는 메뉴·중복·한도 초과를 빼고 순서는 지킨다. */
export function cleanFavorites(raw, validPaths, max = MAX_FAVORITES) {
  const out = []
  for (const path of Array.isArray(raw) ? raw : []) {
    if (typeof path === 'string' && validPaths.includes(path) && !out.includes(path)) out.push(path)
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
