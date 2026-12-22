// 로그아웃 상태에서 고른 첫 화면 값(유형·내 메뉴·홈 배치·커리어 목표)만 이 브라우저에 둔다. 로그인 중의 계정 값은 쓰지 않는다(IMP-042, DEC-101·DEC-102).
import { session } from '../features/auth/session.js'
import { GOAL_STORAGE_KEY } from '../features/career/careerGoalAccount.mjs'

export const LOCAL_KEYS = { start: 'timeflow.start.v2', undo: 'timeflow.start.undo.v2', menu: 'timeflow.nav.favorites', layout: 'timeflow.dashboard.v3', goal: GOAL_STORAGE_KEY }
/** 이 표시가 없으면 계정 값도 같은 키에 쓰던 예전 버전의 값이다. 누구 것인지 몰라 계정에 올리지 않고 처음 로그인할 때 지운다. */
const MARK = 'timeflow.start.local'

function settleLegacy() {
  if (localStorage.getItem(MARK)) return
  const keys = Object.values(LOCAL_KEYS)
  if (!session.userId && keys.some((key) => localStorage.getItem(key) !== null)) return
  for (const key of keys) localStorage.removeItem(key)
  localStorage.setItem(MARK, '1')
}
/** 저장된 글자 그대로 준다. 저장소를 쓸 수 없으면 null이다. */
export function readLocal(key) {
  try { settleLegacy(); return localStorage.getItem(key) } catch { return null }
}
export function readLocalJson(key) {
  try { return JSON.parse(readLocal(key) ?? 'null') } catch { return null }
}
/** shown은 저장된 값으로 되돌려 보인 화면 값이다. 그대로면 새로 고른 것이 아니라 쓰지 않는다. */
export function writeLocalJson(key, value, shown) {
  if (session.userId || JSON.stringify(value) === JSON.stringify(shown)) return
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* 저장할 수 없는 환경이면 이 창에서만 유지 */ }
}
/** 지금 값을 계정에 올린 뒤 지우는 함수를 준다. 그 사이 로그아웃해 하나라도 새로 골랐으면 함께 쓰는 값이라 모두 남긴다. */
export function clearAfterUpload(...keys) {
  const before = keys.map(readLocal)
  return () => { if (keys.every((key, index) => readLocal(key) === before[index])) removeLocal(...keys) }
}
export function removeLocal(...keys) {
  try { for (const key of keys) localStorage.removeItem(key) } catch { /* 무시 */ }
}
