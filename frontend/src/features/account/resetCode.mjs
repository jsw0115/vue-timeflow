// 비밀번호 재설정 코드를 받아 두었는지 읽고, 코드를 받는다(DEC-346). 코드는 여기에 두지 않고 부른 화면에 바로 준다.
import { computed, reactive, ref, watch } from 'vue'
import { session } from '../auth/session.js'
import { apiRequest } from '../auth/apiRequest.js'

const PATH = '/api/user/password-reset-code'
/** 홈 안내를 닫은 계정과 그때의 changedAt. 코드를 써서 지워지면 changedAt이 달라져 다시 보인다. 이 브라우저에만 둔다. */
const HINT_KEY = 'timeflow.resetCode.hint'
const blank = () => ({ status: 'idle', issued: false, changedAt: null })
/** status는 idle(로그인 전)·loading·ready·error다. ready가 아니면 나머지 값은 모르는 것이다. */
export const resetCode = reactive(blank())
let turn = 0 // 읽기는 마지막에 시작한 것만 답을 쓴다

/** 관리자 계정은 재설정 코드를 쓰지 않는다. */
export const usesResetCode = computed(() => Boolean(session.userId) && session.role !== 'ADMIN')

/** 읽지 못했거나 모양이 다르면 받지 않음이 아니라 error다. */
export async function loadResetCode() {
  if (!usesResetCode.value) return
  const mine = ++turn
  if (resetCode.status !== 'ready') resetCode.status = 'loading'
  const data = await apiRequest(PATH).catch(() => null)
  if (mine === turn) Object.assign(resetCode, blank(), typeof data?.issued === 'boolean' ? { status: 'ready', issued: data.issued, changedAt: data.changedAt } : { status: 'error' })
}
/** 발급의 실패를 보고, 서버가 발급했는지 모르면 true. 답이 없거나 깨졌거나 서버 오류다. 503은 서버가 하지 않은 것이다. */
export const issueUnsure = ({ status }) => !status || status < 400 || (status >= 500 && status !== 503)
/** 코드를 받는다. 예전 코드는 못 쓰게 된다. 그사이 계정이 바뀌었으면 null이고, 실패하면 던진다. */
export async function issueResetCode(body) {
  const owner = session.userId
  const { resetCode: code } = await apiRequest(PATH, { method: 'POST', body: JSON.stringify(body) }).catch((error) => {
    if (owner === session.userId && issueUnsure(error)) void loadResetCode()
    throw error
  })
  if (owner !== session.userId) return null
  void loadResetCode()
  return code
}

function closedHints() {
  try { return JSON.parse(localStorage.getItem(HINT_KEY)) ?? {} } catch { return {} }
}
const closed = ref(closedHints())
/** 코드가 없는 사람에게 홈에서 알릴까. 상태를 모르면 알리지 않는다. */
export const resetCodeHint = computed(() => usesResetCode.value && resetCode.status === 'ready' && !resetCode.issued && closed.value[session.userId] !== (resetCode.changedAt ?? ''))
export function dismissResetCodeHint() {
  closed.value = { ...closedHints(), [session.userId]: resetCode.changedAt ?? '' }
  try { localStorage.setItem(HINT_KEY, JSON.stringify(closed.value)) } catch { /* 이번 실행에서만 숨긴다 */ }
}

// 바로(sync) 비워 앞 계정의 상태가 다음 계정에 한 순간도 보이지 않게 한다
watch(() => session.userId, () => { turn++; Object.assign(resetCode, blank()) }, { flush: 'sync' })
