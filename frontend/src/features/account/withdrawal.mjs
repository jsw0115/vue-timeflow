// 탈퇴 신청 상태 하나를 보안 · 계정 화면과 셸 안내 줄이 함께 쓴다(탈퇴 설계 4절). 상태는 서버가 정하고 이 브라우저에는 남기지 않는다.
import { reactive, watch } from 'vue'
import { session } from '../auth/session.js'
import { discardKept } from '../auth/keptDrafts.mjs'
import { apiRequest } from '../auth/apiRequest.js'
import { formatDate } from '../i18n/locale.mjs'
import { dayBoundary } from '../records/dayBoundary.mjs'
import { bodyLocale } from '../../store/locale.js'

const PATH = '/api/user/withdrawal'
const blank = () => ({ status: 'idle', closesAt: null, busy: false })
/** status는 idle(로그인 전)·loading·ready·error다. closesAt은 유예 중일 때만 있고, busy는 신청·취소를 보내는 중이다. */
export const withdrawal = reactive(blank())
let account = 0 // 계정이 바뀔 때마다 올린다
let turn = 0 // 요청을 시작하거나 계정이 바뀔 때마다 올린다. 읽기는 마지막에 시작한 요청일 때만 답을 쓴다

/** 읽지 못하면 unread로 둔다. 기본은 '모름'이다. */
async function read(unread = { status: 'error', closesAt: null }) {
  const mine = ++turn
  if (withdrawal.status !== 'ready') withdrawal.status = 'loading'
  let next = unread
  try { next = { status: 'ready', closesAt: (await apiRequest(PATH)).closesAt } } catch { /* unread로 둔다 */ }
  if (mine === turn) Object.assign(withdrawal, next)
}
/** 상태를 다시 읽는다. 이미 아는 상태는 읽지 못해도 지우지 않는다. 신청·취소를 보내는 중이면 그 결과가 더 새것이라 읽지 않는다. */
export async function loadWithdrawal() {
  if (session.userId && !withdrawal.busy && withdrawal.status !== 'loading') await read(withdrawal.status === 'ready' ? {} : undefined)
}

/** 신청하거나 취소하고, 실패하면 화면에 보일 { status, message }를 돌려준다. 성공했거나 계정이 바뀌었으면 null이다. */
async function change(options, applied) {
  if (withdrawal.busy) return null
  const owner = account
  turn++
  withdrawal.busy = true
  let failure = null
  try {
    const { closesAt } = await apiRequest(PATH, options)
    if (owner === account) Object.assign(withdrawal, { status: 'ready', closesAt })
  } catch (error) {
    failure = error.status ? error : { message: '서버에 연결하지 못했습니다. 잠시 후 다시 시도해주세요.' }
    // 4xx만 확실한 거절이다. 시간 초과·연결 끊김·5xx는 반영됐는지 모르므로 다시 읽어 확인한다
    if (owner === account && !(error.status < 500)) {
      await read()
      // 바라던 상태면 성공이다. 읽지도 못했으면 화면이 읽기 실패를 알린다
      if (withdrawal.status === 'error' || applied(withdrawal.closesAt)) failure = null
    }
  }
  if (owner !== account) return null
  withdrawal.busy = false
  return failure
}
/** 2단계 인증을 쓰면 proof에 code나 recoveryCode를 받는다(codeBody). */
export async function requestWithdrawal(password, proof) {
  const userId = session.userId, failure = await change({ method: 'POST', body: JSON.stringify({ password, ...proof }) }, (closesAt) => !!closesAt)
  // 신청이 받아들여졌으면 이 기기의 보관분도 남기지 않는다
  if (!failure && session.userId === userId) discardKept(userId)
  return failure
}
export const cancelWithdrawal = () => change({ method: 'DELETE' }, (closesAt) => !closesAt)

/** 닫히는 날짜를 계정 시간대로 쓴다. 계정 정보를 불러오기 전에는 이 브라우저 시간대다. */
export const closesText = (options) => formatDate(withdrawal.closesAt, bodyLocale.value, { year: 'numeric', month: 'long', day: 'numeric', ...options, timeZone: dayBoundary.state.timeZone || undefined })

// 바로(sync) 비워 앞 계정의 상태가 다음 계정에 한 순간도 보이지 않게 한다
watch(() => session.userId, () => {
  account++
  turn++
  Object.assign(withdrawal, blank())
  void loadWithdrawal()
}, { immediate: true, flush: 'sync' })
