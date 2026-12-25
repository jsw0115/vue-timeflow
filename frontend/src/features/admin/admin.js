// 관리자 화면이 함께 쓰는 서버 클라이언트, 권한 확인, 2단계 인증 상태. 로그인 토큰을 붙이는 apiRequest로 부른다(PR-10 5단계).
import { reactive, watch } from 'vue'
import { apiRequest } from '../auth/apiRequest.js'
import { replaceTokens, session, sessionNotice } from '../auth/session.js'
import { checkAdminAccess, checkAdminRole, createAdminClient } from './adminClient.mjs'

/** 코드를 한 번 더 확인하는 창(AdminApp.vue). done은 이번에 연 창에서 확인을 마쳤다는 것이다. 428의 까닭을 보이던 화면은 이때 지운다. */
export const adminVerify = reactive({ open: false, done: false })
/**
 * 관리자 화면의 요청. 코드를 확인한 지 오래돼 서버가 428을 주면 그 창을 열고 오류는 그대로 던진다.
 * 다시 보내지는 않는다. 화면은 쓰던 내용을 그대로 두고, 확인한 사용자가 다시 누른다.
 */
export async function adminRequest(path, options) {
  try { return await apiRequest(path, options) } catch (error) {
    if (error.status === 428) adminVerify.open = true
    throw error
  }
}
export const adminClient = createAdminClient({ request: adminRequest })

/** 셸이 한 번 확인한 권한 상태. 지표 화면은 확인할 때 받은 지표를 그대로 쓴다. */
export const adminAccess = reactive({ state: 'checking', metrics: null, roles: [] })
let pending = 0
export async function refreshAdminAccess(signedIn) {
  const ticket = ++pending
  adminAccess.state = 'checking'
  const result = await checkAdminAccess(apiRequest, signedIn)
  if (ticket !== pending) return
  adminAccess.state = result.state
  adminAccess.metrics = result.metrics ?? null
  adminAccess.roles = result.roles ?? []
}

/**
 * 사용자 화면의 관리자 콘솔 버튼 표시. 같은 계정이면 다시 묻지 않는다(IMP-021).
 * 확인하지 못했으면(연결 실패·서버 오류) 버튼을 숨기고, 다음 화면 이동 때 다시 확인한다.
 */
export const adminButton = reactive({ visible: false })
let roleFor
let roleTicket = 0
export async function refreshAdminButton(userId) {
  if (userId === roleFor) return
  roleFor = userId
  const ticket = ++roleTicket
  adminButton.visible = false
  const result = await checkAdminRole(apiRequest, Boolean(userId))
  if (ticket !== roleTicket) return
  adminButton.visible = result === true
  if (result === null) roleFor = undefined
}

/** 내 2단계 인증 상태. enabled가 거짓이면(기능을 끈 서버) 2단계 인증 단추와 사용자 관리의 표시를 숨긴다. state는 loading·ready·error다. */
export const twoFactorStatus = reactive({ state: 'loading', enabled: false, recoveryLeft: null })
export async function loadTwoFactor() {
  const userId = session.userId
  Object.assign(twoFactorStatus, { state: 'loading', enabled: false, recoveryLeft: null })
  const next = await adminRequest('/api/admin/2fa').then(({ enabled, recoveryLeft }) => ({ state: 'ready', enabled, recoveryLeft }), () => ({ state: 'error' }))
  if (session.userId === userId) Object.assign(twoFactorStatus, next)
}

/**
 * [2단계 인증] 창(MyTwoFactor.vue). codes는 아직 저장했다고 표시하지 않은 복구 코드다. 메모리에만 둔다.
 * pending은 앱을 바꿨는지 모르는 동안이다. 둘 가운데 하나라도 있으면 창은 닫히지 않고, 서버가 로그인을 끝내도 남는다.
 */
export const myTwoFactor = reactive({ open: false, pending: false, codes: [] })
// 복구 코드를 기다리는 요청과 그것을 보낸 계정. 답을 보일 화면이 없어지면 turn을 비워 늦게 온 답을 버린다
let turn = null, owner
function begin() { owner = session.userId; return (turn = {}) }
function forget() { turn = null; Object.assign(myTwoFactor, { open: false, pending: false, codes: [] }) }
function showCodes(mine, codes) {
  if (turn !== mine) return
  Object.assign(myTwoFactor, { open: true, pending: false, codes })
  twoFactorStatus.recoveryLeft = codes.length
}
// 서버가 로그인을 끝낸 뒤 다른 계정으로 로그인했으면 앞 계정의 복구 코드를 보이지 않는다
watch(() => session.userId, (id) => { if (id && id !== owner) forget() }, { flush: 'sync' })
// 직접 로그아웃했으면 지운다. 관리자 셸이 그려지지 않은 때(뒤로 가기로 사용자 화면에 있을 때)도 지우려고 여기서 본다. session.js가 로그인을 비운 뒤에 ended를 켜므로 sync로 하지 않는다
watch(() => session.userId, (id) => { if (!id && !sessionNotice.ended) forget() })

/** 새 인증 앱의 코드를 보낸다. 거절되면 refused(status, message)를 부른다. 바뀌었는지 모르면 pending을 켠 채 두고, 늦게 온 답도 반영한다. */
export async function changeApp(code, refused) {
  const mine = begin()
  myTwoFactor.pending = true
  const read = ({ status, message, data }) => {
    if (turn !== mine || ![200, 400, 403, 409, 428].includes(status)) return
    if (status === 200) { showCodes(mine, data.recoveryCodes); return }
    myTwoFactor.pending = false
    if (status === 428) adminVerify.open = true
    refused(status, message)
  }
  const answer = await replaceTokens('/api/admin/2fa/confirm', { method: 'POST', body: JSON.stringify({ code }) }).catch((error) => error)
  answer.late?.then(read, () => {})
  read(answer)
}
/** 복구 코드를 새로 받는다. 예전 코드는 모두 못 쓰게 된다. */
export async function renewRecoveryCodes(password) {
  const mine = begin()
  const { recoveryCodes } = await adminRequest('/api/admin/2fa/recovery-codes', { method: 'POST', body: JSON.stringify({ password }) })
  showCodes(mine, recoveryCodes)
}

function closeAdminWindow() { if (globalThis.window?.opener) window.close() }
/**
 * 로그인이 끝나면 사용자 창이 연 관리자 창을 닫는다. 다만 서버가 끝낸 것이고 복구 코드를 아직 적지 못했으면 그대로 둔다. 닫으면 다시 볼 수 없다.
 * 직접 로그아웃했으면 복구 코드는 위의 감시가 지운다. 주소로 연 창은 닫히지 않아 함께 쓰는 컴퓨터에 남는다.
 */
export function closeWithSession(userId, previous) {
  if (userId || !previous) return
  adminVerify.open = false
  if (sessionNotice.ended && (myTwoFactor.pending || myTwoFactor.codes.length)) return
  forget()
  closeAdminWindow()
}
/** 복구 코드나 안내를 확인했다. 그사이 로그인이 끝났으면 미뤄 둔 창 닫기를 한다. */
export function finishCodes() {
  forget()
  if (!session.userId) closeAdminWindow()
}
