import { reactive } from 'vue'
import { apiEndpoint } from './apiEndpoint.mjs'

const key = 'timeflow.session.v1'
function restore() {
  try { return JSON.parse(sessionStorage.getItem(key) || 'null') || {} } catch { return {} }
}
export const session = reactive(restore())
/** 서버가 세션을 끝냈을 때(정지·강제 로그아웃·refresh 만료) 화면에 알리기 위한 표시. 사용자가 로그아웃하면 켜지 않는다(BUG-015) */
// lostBoard: 묻지 못하고 로그인이 끝나거나 계정이 바뀌어 저장하지 못한 캔버스 변경이 사라졌다(store/canvas가 계정이 바뀔 때마다 켜고 끈다). 내용은 남기지 않는다(IMP-046, DEC-103)
// lostDraft: 같은 일로 저장하지 않은 업무일지·업무 리포트 내용이 사라졌다. 로그아웃된 뒤 다시 로그인하면 끈다
export const sessionNotice = reactive({ ended: false, lostBoard: false, lostDraft: false })
/** 이 창의 로그아웃 단추로 끝내는 중인가. 저장하지 못한 변경은 단추를 누를 때 이미 물었다. */
export const ownSignOut = { active: false }
let refreshing
function save(value) {
  // 기록 저장소는 userId를 동기로 감시해 바로 목록을 부른다. 토큰을 먼저 넣고 userId를 마지막에 넣어야 첫 요청에 토큰이 실린다.
  // 같은 계정의 토큰 갱신은 userId를 지웠다 다시 넣지 않아 목록을 비우고 다시 부르지 않는다(BUG-003)
  for (const field of Object.keys(session)) if (!(field in value)) delete session[field]
  const { userId, ...rest } = value, before = session.userId
  Object.assign(session, rest)
  if ('userId' in value) session.userId = userId
  if (userId) sessionNotice.ended = false
  if (userId && !before) sessionNotice.lostDraft = false
  sessionStorage.setItem(key, JSON.stringify(value))
}
export function clearSession() { save({}) }
// 같은 기기의 다른 창에도 로그아웃을 알린다. window.open으로 연 관리자 창은 토큰이 든 sessionStorage 사본을 따로 갖고,
// 먼저 갱신했다면 이 창이 모르는 refresh 토큰을 들고 있다. 알림을 받은 창은 자기 토큰을 서버에서 폐기한 뒤 지운다
const authChannel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('timeflow.auth.v1')
authChannel?.unref?.()
if (authChannel) authChannel.onmessage = ({ data }) => {
  if (data?.type === 'logout' && data.userId && data.userId === session.userId) endSession().catch(() => {})
}
const REQUEST_TIMEOUT_MS = 30000
/**
 * run(signal)이 30초 안에 끝나지 않으면 요청을 끊고 시간 초과(status 504, timeout)로 던진다(IMP-058 (7)).
 * status가 없으면 연결 끊김으로 보고 대기열이 새 요청으로 다시 보내고, 4xx면 저장되지 않은 것이 확실하다고 읽힌다. 504는 결과를 모른다는 뜻이다.
 */
export async function withTimeout(run, method = 'GET') {
  const abort = new AbortController()
  let timer
  try {
    // signal만으로는 부족하다. 401 뒤 토큰 갱신을 기다리는 동안은 끊을 요청이 없다
    return await Promise.race([run(abort.signal), new Promise((_, reject) => {
      timer = setTimeout(() => {
        const message = ['GET', 'HEAD'].includes(method) ? '30초 동안 응답이 없어 요청을 끝냈어요. 잠시 뒤 다시 시도해 주세요.' : '30초 동안 응답이 없어 서버에 반영됐는지 알 수 없어요. 이미 반영됐는지 확인한 뒤 다시 시도해 주세요.'
        reject(Object.assign(new Error(message), { status: 504, timeout: true }))
        abort.abort()
      }, REQUEST_TIMEOUT_MS)
    })])
  } finally { clearTimeout(timer) }
}
async function publicRequest(path, body, signal) {
  let response
  try {
    response = await fetch(apiEndpoint(`/api/auth/${path}`), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal })
  } catch {
    // 네트워크가 끊겼거나 서버가 꺼져 있다. 브라우저 영문 오류('Failed to fetch')를 그대로 보이지 않는다
    throw new Error('서버에 연결하지 못했습니다. 잠시 후 다시 시도해주세요.')
  }
  const payload = await response.json().catch(() => ({}))
  // 서버가 답했지만 JSON 안내가 없으면(허용되지 않은 출처 403, 프록시 502 등) 연결 실패가 아니라 상태 코드로 알린다
  if (!response.ok || !payload.success) throw new Error(payload.message || `서버가 요청을 처리하지 못했어요(HTTP ${response.status}). 잠시 후 다시 시도해주세요.`)
  return payload.data
}
export async function login(email, password) { save(await publicRequest('login', { email, password })) }
export async function signup(body) { return publicRequest('signup', body) }
async function endSession() {
  try { await authorizedFetch('/api/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken: session.refreshToken }) }) }
  finally { clearSession() }
}
export async function logout() {
  const userId = session.userId
  ownSignOut.active = true
  try { await endSession() }
  finally { ownSignOut.active = false; authChannel?.postMessage({ type: 'logout', userId }) }
}
async function refresh() {
  if (!session.refreshToken) return false
  if (!refreshing) {
    const original = session.refreshToken
    refreshing = withTimeout((signal) => publicRequest('refresh', { refreshToken: original }, signal)).then(tokens => {
      if (session.refreshToken !== original) return false
      save({ ...session, ...tokens }); return true
    }).catch((error) => {
      // 응답이 없는 것은 로그인이 끝난 것이 아니다. 서버가 이미 토큰을 바꿨다면 다음 갱신이 401을 받아 다시 로그인하게 된다
      if (error.timeout) throw error
      if (session.refreshToken === original) { clearSession(); sessionNotice.ended = true }
      return false
    }).finally(() => { refreshing = null })
  }
  return refreshing
}
export async function authorizedFetch(url, options = {}) {
  const contentHeaders = typeof FormData !== 'undefined' && options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }
  const run = () => fetch(apiEndpoint(url), { ...options, headers: { ...contentHeaders, ...options.headers, ...(session.accessToken ? { Authorization: `Bearer ${session.accessToken}` } : {}) } })
  const owner = session.userId
  let response = await run()
  // 답을 기다리는 사이 계정이 바뀌었으면 앞 계정의 요청을 새 계정의 토큰으로 다시 보내지 않는다(IMP-042)
  if (response.status === 401 && session.userId === owner && await refresh() && session.userId === owner) response = await run()
  return response
}
