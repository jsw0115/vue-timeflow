// 로그아웃 상태에서 고른 첫 화면 값(유형·내 메뉴·홈 배치·커리어 목표)만 이 브라우저에 둔다. 로그인 중의 계정 값은 쓰지 않는다(IMP-042, DEC-101·DEC-102).
import { reactive } from 'vue'
import { session } from '../features/auth/session.js'
import { GOAL_STORAGE_KEY } from '../features/career/careerGoalAccount.mjs'

export const LOCAL_KEYS = { start: 'timeflow.start.v2', undo: 'timeflow.start.undo.v2', menu: 'timeflow.nav.favorites', layout: 'timeflow.dashboard.v3', goal: GOAL_STORAGE_KEY }
/** 이 표시가 없으면 계정 값도 같은 키에 쓰던 예전 버전의 값이다. 누구 것인지 몰라 계정에 올리지 않고 처음 로그인할 때 지운다. */
const MARK = 'timeflow.start.local'
/** 함께 올리는 값의 묶음. */
const PARTS = { start: [LOCAL_KEYS.start, LOCAL_KEYS.menu, LOCAL_KEYS.undo], layout: [LOCAL_KEYS.layout], goal: [LOCAL_KEYS.goal] }
/**
 * 묶음별로 올리기를 보냈지만 저장됐는지 확인하지 못한 계정. 다른 계정에는 그 값을 보이거나 올리지 않는다(IMP-047, DEC-106).
 * shortcut: 표시가 남은 동안 로그아웃 상태에서 새로 고른 값도 그 계정에만 올린다. 자주 겪으면 보낸 값을 함께 적어 새 값과 가른다.
 */
const UPLOADING = 'timeflow.start.uploading'

/** legacy는 예전 버전의 값이 섞여 있어 로그인하면 지워진다는 뜻이다(DEC-105). */
export const startLocal = reactive({ legacy: false })
export const LEGACY_NOTE = '예전 버전에서 쓰던 값이 섞여 있어서, 로그인하면 이 값은 이 브라우저에서 지워져요.'

function settleLegacy() {
  const keys = Object.values(LOCAL_KEYS), marked = localStorage.getItem(MARK)
  startLocal.legacy = !marked && !session.userId && keys.some((key) => localStorage.getItem(key) !== null)
  if (marked || startLocal.legacy) return
  for (const key of keys) localStorage.removeItem(key)
  localStorage.setItem(MARK, '1')
}
function readUploads() {
  try { return JSON.parse(localStorage.getItem(UPLOADING)) ?? {} } catch { return {} }
}
function markUpload(part, userId) {
  const uploads = { ...readUploads(), [part]: userId }
  try { Object.values(uploads).some(Boolean) ? localStorage.setItem(UPLOADING, JSON.stringify(uploads)) : localStorage.removeItem(UPLOADING) } catch { /* 저장소를 쓸 수 없으면 올릴 값도 없다 */ }
}
function heldByOther(key) {
  const holder = readUploads()[Object.keys(PARTS).find((part) => PARTS[part].includes(key))]
  return Boolean(session.userId && holder && holder !== session.userId)
}
/** 저장된 글자 그대로 준다. 저장소를 쓸 수 없거나 다른 계정에 올리던 값이면 null이다. */
export function readLocal(key) {
  try { settleLegacy(); return heldByOther(key) ? null : localStorage.getItem(key) } catch { return null }
}
export function readLocalJson(key) {
  try { return JSON.parse(readLocal(key) ?? 'null') } catch { return null }
}
/** shown은 저장된 값으로 되돌려 보인 화면 값이다. 그대로면 새로 고른 것이 아니라 쓰지 않는다. */
export function writeLocalJson(key, value, shown) {
  if (session.userId || JSON.stringify(value) === JSON.stringify(shown)) return
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* 저장할 수 없는 환경이면 이 창에서만 유지 */ }
}
/**
 * 지금 값을 계정에 올리기 시작한다. sending은 저장 요청을 보내기 직전에, done·failed는 결과를 안 뒤에 부른다.
 * 그 사이 로그아웃해 하나라도 새로 골랐으면 함께 쓰는 값이라 모두 남긴다. 바꾸지 않은 값은 이미 저장됐으므로 다른 계정에 올리지 않게 표시도 남긴다.
 * 거절(4xx)이 아닌 실패는 저장됐는지 알 수 없다. 앞선 요청의 결과를 모르면 뒤 요청이 거절돼도 표시를 지우지 않는다.
 */
export function startUpload(part) {
  const keys = PARTS[part], raw = () => keys.map((key) => localStorage.getItem(key)).join('\n'), before = raw()
  let marked = false
  return {
    sending() { if (!readUploads()[part]) { marked = true; markUpload(part, session.userId) } },
    done() { if (raw() === before) { removeLocal(...keys); markUpload(part) } },
    failed(error) { if (marked && error?.status >= 400 && error.status < 500) markUpload(part); marked = false },
  }
}
/** 결과를 모르던 값이 같은 계정에 그대로 저장돼 있으면 올린 것으로 끝낸다. */
export function confirmUpload(part, same) {
  if (same && readUploads()[part] === session.userId) startUpload(part).done()
}
export function removeLocal(...keys) {
  try { for (const key of keys) localStorage.removeItem(key) } catch { /* 무시 */ }
}
