// 내 계정의 2단계 인증 상태를 읽고 켜기·바꾸기·끄기를 보낸다(DEC-270). 키와 복구 코드는 여기에 두지 않고 부른 창에 바로 준다.
import { reactive, watch } from 'vue'
import { replaceTokens, session } from '../auth/session.js'
import { apiRequest } from '../auth/apiRequest.js'
import { loadLoginSessions } from './loginSessions.mjs'

const PATH = '/api/user/2fa'
const unread = () => ({ enrolled: false, required: false, available: false, managedByAdmin: false, recoveryLeft: 0, locked: false })
const blank = () => ({ status: 'idle', ...unread(), busy: false })
/** status는 idle(로그인 전)·loading·ready·error다. ready가 아니면 나머지 값은 모르는 것이다. busy는 켜기·끄기의 답이 아직 오지 않은 것이라 그동안 또 보내지 않는다. */
export const accountTwoFactor = reactive(blank())
let account = 0 // 계정이 바뀔 때마다 올린다
let turn = 0 // 읽기는 마지막에 시작한 것만 답을 쓴다
let reading = null

/** 이미 읽는 중이면 그 답을 함께 기다린다. 읽지 못했거나 모양이 다르면 꺼짐이 아니라 error다. */
export function loadAccountTwoFactor() {
  if (!session.userId) return Promise.resolve()
  if (!reading) {
    const mine = ++turn
    if (accountTwoFactor.status !== 'ready') accountTwoFactor.status = 'loading'
    reading = apiRequest(PATH).catch(() => null).then((data) => {
      if (mine !== turn) return
      reading = null
      Object.assign(accountTwoFactor, unread(), typeof data?.enrolled === 'boolean' ? { status: 'ready', ...data } : { status: 'error' })
    })
  }
  return reading
}
/** 바꾼 뒤에는 앞에 시작한 읽기의 답을 쓰지 않고 새로 읽는다. */
function reload(known) {
  turn++
  reading = null
  Object.assign(accountTwoFactor, known)
  void loadAccountTwoFactor()
}

const post = (path, body) => [PATH + path, { method: 'POST', body: JSON.stringify(body) }]
/** 등록을 시작한다. 이미 켜져 있으면 본문에 코드도 넣는다. 확인하기 전까지는 예전 앱이 그대로 통한다. */
export const startSetup = (body) => apiRequest(...post('/setup', body))
/** 복구 코드를 새로 받는다. 예전 코드는 모두 못 쓰게 된다. */
export async function renewCodes(body) {
  const owner = account, { recoveryCodes } = await apiRequest(...post('/recovery-codes', body))
  if (owner === account) reload({ recoveryLeft: recoveryCodes.length })
  return recoveryCodes
}

/**
 * 토큰이 바뀌는 요청을 보낸다. { status: 'done', recoveryCodes }, { status: 'refused', code, message }, { status: 'unknown', late } 가운데 하나를 준다.
 * late는 그 요청이 정말 끝날 때 같은 모양으로 끝난다. 그사이 계정이 바뀌었거나 앞의 답을 기다리는 중이면 null이다.
 */
async function change(path, body, known) {
  if (accountTwoFactor.busy) return null
  const owner = account
  accountTwoFactor.busy = true
  // 4xx와 까닭을 밝힌 503만 확실한 거절이다. 그 밖의 오류와 연결 끊김은 반영됐는지 모른다
  const read = ({ status, message, data }) => {
    if (status === 200) return { status: 'done', recoveryCodes: data.recoveryCodes }
    return (status >= 400 && status < 500) || (status === 503 && message) ? { status: 'refused', code: status, message } : { status: 'unknown' }
  }
  const settle = (result) => {
    // 거절은 반영되지 않은 것이 확실해 로그인이 끝난 뒤에도 알린다
    if (owner !== account) return result.status === 'refused' ? result : null
    accountTwoFactor.busy = false
    if (result.status === 'done') { reload(known(result)); void loadLoginSessions() } else if (result.status === 'unknown') reload()
    return result
  }
  let answer
  // 던져진 것은 로그인을 갱신하지 못해 보내지 않은 것이다
  try { answer = await replaceTokens(...post(path, body)) } catch (error) { return settle({ status: 'refused', code: error.status, message: error.message }) }
  if (!answer.late) return settle(read(answer))
  return owner === account ? { status: 'unknown', late: answer.late.then(read, () => ({ status: 'unknown' })).then(settle) } : null
}
/** 새 앱의 코드를 확인해 켜거나 앱을 바꾼다. */
export const confirmSetup = (code) => change('/confirm', { code }, ({ recoveryCodes }) => ({ enrolled: true, required: true, locked: false, recoveryLeft: recoveryCodes.length }))
export const turnOff = (body) => change('/disable', body, () => ({ enrolled: false, required: false, locked: false, recoveryLeft: 0 }))

// 바로(sync) 비워 앞 계정의 상태가 다음 계정에 한 순간도 보이지 않게 한다
watch(() => session.userId, () => { account++; turn++; reading = null; Object.assign(accountTwoFactor, blank()) }, { flush: 'sync' })
