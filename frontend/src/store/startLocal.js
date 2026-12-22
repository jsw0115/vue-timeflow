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
 * 일부만 바꾼 값에는 보낸 값이 섞여 있어 표시를 남긴다. 사용자가 모두 비우면 푼다(forgetLocal).
 */
const UPLOADING = 'timeflow.start.uploading'

/**
 * legacy는 예전 버전의 값이 섞여 있어 로그인하면 지워진다는 뜻이다(DEC-105). uploading은 UPLOADING의 화면용 사본이다.
 * emptied는 고른 값이 계정으로 옮겨져 브라우저에서 비워진 횟수다. 로그아웃 화면이 남은 값을 새로 고른 값으로 다시 쓰지 않게 다시 읽는다.
 */
export const startLocal = reactive({ legacy: false, uploading: readUploads(), emptied: 0 })
export const LEGACY_NOTE = '예전 버전에서 쓰던 값이 섞여 있어서, 로그인하면 이 값은 이 브라우저에서 지워져요.'
export const HELD_NOTE = '로그인해서 올리던 값이 섞여 있어서, 그때와 다른 계정에는 올라가지 않아요.'
export const MOVED_NOTE = '다른 탭에서 계정이 바뀌어 계정 값을 다시 불러왔으니, 방금 바꾼 것이 있으면 다시 골라 주세요.'
/** 로그아웃 상태에서 고른 값이 로그인한 뒤 어떻게 되는지 알려야 할 때의 안내. 없으면 빈 글자다. */
export const localNote = (part) => (session.userId ? '' : startLocal.legacy ? LEGACY_NOTE : startLocal.uploading[part] ? HELD_NOTE : '')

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
  startLocal.uploading = uploads
  try { Object.values(uploads).some(Boolean) ? localStorage.setItem(UPLOADING, JSON.stringify(uploads)) : localStorage.removeItem(UPLOADING) } catch { /* 저장소를 쓸 수 없으면 올릴 값도 없다 */ }
}
/** 이 묶음의 브라우저 값이 다른 계정에 올리던 값인가. */
export function heldByOther(part) {
  const holder = readUploads()[part]
  return Boolean(session.userId && holder && holder !== session.userId)
}
const partOf = (key) => Object.keys(PARTS).find((part) => PARTS[part].includes(key))
/** 저장된 글자 그대로 준다. 저장소를 쓸 수 없거나 다른 계정에 올리던 값이면 null이다. */
export function readLocal(key) {
  try { settleLegacy(); return heldByOther(partOf(key)) ? null : localStorage.getItem(key) } catch { return null }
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
  const keys = PARTS[part], raw = () => keys.map((key) => localStorage.getItem(key)).join('\n'), before = raw(), userId = session.userId
  let marked = false
  return {
    sending() {
      const holder = readUploads()[part]
      if (holder && holder !== userId) throw Object.assign(new Error('다른 계정에 올리는 중인 값이에요.'), { kind: 'stale' })
      if (!holder) { marked = true; markUpload(part, userId) }
    },
    done() { if (raw() === before && readUploads()[part] === userId) { removeLocal(...keys); markUpload(part); emptied() } },
    failed(error) { if (marked && error?.status >= 400 && error.status < 500 && readUploads()[part] === userId) markUpload(part); marked = false },
  }
}
/** 로그인 중이면 화면이 계정 값을 보이므로 세지 않는다. 세면 고르던 유형·목표가 앞의 값으로 돌아간다. */
function emptied() { if (!session.userId) startLocal.emptied++ }
/** 결과를 모르던 값이 같은 계정에 그대로 저장돼 있으면 올린 것으로 끝낸다. */
export function confirmUpload(part, same) {
  if (same && readUploads()[part] === session.userId) startUpload(part).done()
}
/** 로그아웃 상태에서 고른 값·되돌리기·올리기 표시를 한꺼번에 비운다. 하나씩 비우면 되돌리기나 다른 탭에 남은 값이 새로 고른 값과 섞인다. */
export function forgetLocal() {
  if (session.userId) return
  removeLocal(...Object.values(LOCAL_KEYS), UPLOADING)
  startLocal.uploading = {}
  startLocal.emptied++
}
// 다른 탭이 값을 올리고 비우면 로그아웃한 이 탭도 다시 읽는다
if (typeof window !== 'undefined') window.addEventListener?.('storage', ({ key }) => {
  if (key === UPLOADING) startLocal.uploading = readUploads()
  if (Object.values(LOCAL_KEYS).includes(key) && localStorage.getItem(key) === null) emptied()
})
export function removeLocal(...keys) {
  try { for (const key of keys) localStorage.removeItem(key) } catch { /* 무시 */ }
}
